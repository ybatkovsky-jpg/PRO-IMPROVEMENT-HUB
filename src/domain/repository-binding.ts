import type { Sql } from "postgres";
import { createApprovedRepositoryBinding } from "../integrations/github/read-only";
import { digest } from "./workflow-service";
import { deriveRepositoryEventKey } from "./repository-event-key";
import { WorkflowError } from "./workflow";

type Config = Readonly<{ owner:string; repository:string; allowedBranches:readonly string[] }>;
export type BindingCommand = Readonly<{ expectedVersion:number; configuration:Config|null }>;
type BindingRow = { version:number; repository_owner:string|null; repository_name:string|null;
  allowed_branches:string[]; confirmed_by:string; confirmed_at:Date|string };

const BRANCH = /^feature\/[A-Za-z0-9](?:[A-Za-z0-9_/-]*[A-Za-z0-9_-])?$/;
function record(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value);
}
export function parseBindingCommand(value:unknown):BindingCommand|null {
  if(!record(value) || Object.keys(value).some(k=>!["expectedVersion","confirm","configuration"].includes(k)) ||
     value.confirm!==true || typeof value.expectedVersion!=="number" ||
     !Number.isInteger(value.expectedVersion) || value.expectedVersion<0 || value.expectedVersion>=2147483647) return null;
  if(value.configuration===null) return {expectedVersion:value.expectedVersion,configuration:null};
  const c=value.configuration;
  if(!record(c) || Object.keys(c).some(k=>!["owner","repository","allowedBranches"].includes(k)) ||
     typeof c.owner!=="string" || typeof c.repository!=="string" || !Array.isArray(c.allowedBranches) ||
     c.allowedBranches.length<1 || c.allowedBranches.length>20) return null;
  if(!/^[A-Za-z0-9-]+$/.test(c.owner) || !/^[A-Za-z0-9._-]+$/.test(c.repository) || /[\r\n]/.test(c.owner+c.repository)) return null;
  try { createApprovedRepositoryBinding(c.owner,c.repository); } catch { return null; }
  const branches:unknown[]=c.allowedBranches;
  if(!branches.every((b):b is string=>typeof b==="string" && b.length<=120 && BRANCH.test(b) && !b.includes("//") && !/[\r\n]/.test(b)) ||
     new Set(branches).size!==branches.length) return null;
  return {expectedVersion:value.expectedVersion, configuration:{
    owner:c.owner.toLowerCase(),repository:c.repository.toLowerCase(),allowedBranches:[...branches].sort(),
  }};
}
export function syntheticRegistryEnabled(env:{HUB_REPOSITORY_REGISTRY_MODE?:string;DATABASE_URL?:string}= {HUB_REPOSITORY_REGISTRY_MODE:process.env.HUB_REPOSITORY_REGISTRY_MODE,DATABASE_URL:process.env.DATABASE_URL}):boolean {
  if(env.HUB_REPOSITORY_REGISTRY_MODE!=="synthetic" || !env.DATABASE_URL) return false;
  try {
    const url=new URL(env.DATABASE_URL);
    return ["postgres:","postgresql:"].includes(url.protocol) && url.hostname==="127.0.0.1" &&
      url.pathname==="/hub_test" && url.username==="hub_ci_web" && !url.search && !url.hash;
  } catch { return false; }
}
export function repositoryContext(row:BindingRow|undefined) {
  const configured=!!row?.repository_owner && !!row.repository_name;
  return {
    state:configured?"OWNER_CONFIRMED": "NOT_CONFIGURED",
    version:row?.version??0,
    repositoryUrl:configured ? "https://github.com/"+row.repository_owner+"/"+row.repository_name : null,
    defaultBranch:null,
    allowedBranches:configured ? [...row.allowed_branches] : [],
    confirmedBy:row?.confirmed_by??null,
    confirmedAt:row ? new Date(row.confirmed_at).toISOString() : null,
    liveAccess:false, executionAuthorized:false,
  };
}
export async function readRepositoryContext(db:Sql,orgId:string,productId:string) {
  const [row]=await db<BindingRow[]>`SELECT version,repository_owner,repository_name,allowed_branches,confirmed_by,confirmed_at
    FROM hub_repository_binding WHERE org_id=${orgId} AND product_id=${productId} ORDER BY version DESC LIMIT 1`;
  return repositoryContext(row);
}
export async function confirmRepositoryBinding(tx:Sql,scope:{orgId:string;productId:string;actorId:string},command:BindingCommand) {
  const {orgId,productId,actorId}=scope;
  const [product]=await tx`SELECT id FROM hub_product WHERE org_id=${orgId} AND id=${productId} AND is_active FOR UPDATE`;
  if(!product) throw new WorkflowError("INVALID_TRANSITION","Active product required");
  const [owner]=await tx`SELECT m.account_id FROM hub_membership m JOIN hub_account a ON a.id=m.account_id
    WHERE m.org_id=${orgId} AND m.account_id=${actorId} AND m.is_owner AND NOT a.disabled FOR SHARE OF m,a`;
  if(!owner) throw new WorkflowError("OWNER_REQUIRED","Current organization owner required");
  const before=await readRepositoryContext(tx,orgId,productId);
  if(before.version!==command.expectedVersion) throw new WorkflowError("STALE_VERSION","Reload binding before confirming");
  if(!command.configuration && before.state==="NOT_CONFIGURED") throw new WorkflowError("INVALID_TRANSITION","No active binding to revoke");
  const c=command.configuration;
  const [row]=await tx<BindingRow[]>`INSERT INTO hub_repository_binding
    (org_id,product_id,version,repository_owner,repository_name,allowed_branches,confirmed_by)
    VALUES (${orgId},${productId},${before.version+1},${c?.owner??null},${c?.repository??null},
      ${tx.array(c?[...c.allowedBranches]:[])}::text[],${actorId})
    RETURNING version,repository_owner,repository_name,allowed_branches,confirmed_by,confirmed_at`;
  const after=repositoryContext(row);
  await tx`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id,before_digest,after_digest)
    VALUES (${orgId},${productId},'USER',${actorId},${c?"repository.confirm":"repository.revoke"},
      'repository_binding',${productId},${digest(before)},${digest(after)})`;
  return after;
}


/** New API requests only: durable request mapping and binding/audit append share the caller transaction. */
export async function executeRepositoryBindingCommand(
 tx:Sql,scope:{orgId:string;productId:string;actorId:string},command:BindingCommand,idempotencyKey:string,payload:unknown,expiredReceipt=false
):Promise<{status:number;body:{binding:ReturnType<typeof repositoryContext>}}> {
 const requestSha=digest(payload);
 const eventKey=deriveRepositoryEventKey({...scope,idempotencyKey});
 if(!eventKey) throw new WorkflowError("IDEMPOTENCY_CONFLICT","Invalid durable repository request identity");
 const [prior]=await tx`SELECT product_id,request_sha256,response_status,response_body
   FROM hub_repository_event_request
   WHERE org_id=${scope.orgId} AND actor_id=${scope.actorId}
     AND idempotency_key=${idempotencyKey} AND operation='repository.confirm'`;
 if(prior){
  if(prior.product_id!==scope.productId || prior.request_sha256!==requestSha)
   throw new WorkflowError("IDEMPOTENCY_CONFLICT","Repository request key is permanently bound to another product or payload");
  return {status:Number(prior.response_status),body:prior.response_body as {binding:ReturnType<typeof repositoryContext>}};
 }
 if(expiredReceipt)
  throw new WorkflowError("IDEMPOTENCY_CONFLICT","Expired legacy receipt has no durable event mapping; request is LEGACY_UNKNOWN");
 const binding=await confirmRepositoryBinding(tx,scope,command);
 const [audit]=await tx`SELECT id FROM hub_audit_event
   WHERE org_id=${scope.orgId} AND product_id=${scope.productId} AND actor_id=${scope.actorId}
     AND action=${command.configuration?"repository.confirm":"repository.revoke"}
     AND target_type='repository_binding' AND target_id=${scope.productId}
     AND after_digest=${digest(binding)}
   ORDER BY id DESC LIMIT 1`;
 if(!audit) throw new Error("Repository binding audit event missing");
 const responseBody={binding};
 await tx`INSERT INTO hub_repository_event_request(
   org_id,actor_id,idempotency_key,operation,product_id,request_sha256,command_kind,
   binding_version,event_key,audit_event_id,response_status,response_body
 ) VALUES (
   ${scope.orgId},${scope.actorId},${idempotencyKey},'repository.confirm',${scope.productId},${requestSha},
   ${command.configuration?"CONFIRM":"REVOKE"},${binding.version},${eventKey},${audit.id},
   201,${tx.json(responseBody)}::jsonb
 )`;
 return {status:201,body:responseBody};
}

/** Owner-only local history; a historical confirmation is never current authorization. */
export type RepositoryHistoryQuery = Readonly<{limit:number;beforeVersion:number|null}>;
export function parseRepositoryHistoryQuery(params:URLSearchParams):RepositoryHistoryQuery|null {
  for(const key of params.keys()) if(!["limit","beforeVersion"].includes(key)||params.getAll(key).length!==1) return null;
  const parse=(key:string,max:number):number|null=>{
    const value=params.get(key);
    if(value===null||!/^[1-9][0-9]{0,9}$/.test(value)) return null;
    const number=Number(value);
    return Number.isSafeInteger(number)&&number<=max?number:null;
  };
  const limit=params.has("limit")?parse("limit",50):20;
  const beforeVersion=params.has("beforeVersion")?parse("beforeVersion",2147483647):null;
  if(limit===null||(params.has("beforeVersion")&&beforeVersion===null)) return null;
  return {limit,beforeVersion};
}
export async function readRepositoryHistory(db:Sql,scope:{orgId:string;productId:string;actorId:string},query:RepositoryHistoryQuery) {
  const {orgId,productId,actorId}=scope;
  return db.begin(async tx=>{
    // Product existence, tenant scope and archived-product access share this read transaction.
    const [product]=await tx`SELECT id FROM hub_product WHERE org_id=${orgId} AND id=${productId} FOR SHARE`;
    if(!product) return null;
    // Recheck the durable owner grant under lock; demotion cannot race the history read.
    const [owner]=await tx`SELECT m.account_id FROM hub_membership m JOIN hub_account a ON a.id=m.account_id
      WHERE m.org_id=${orgId} AND m.account_id=${actorId} AND m.is_owner AND NOT a.disabled FOR SHARE OF m,a`;
    if(!owner) throw new WorkflowError("OWNER_REQUIRED","Current organization owner required");
    const rows=await tx<BindingRow[]>`SELECT version,repository_owner,repository_name,allowed_branches,confirmed_by,confirmed_at
      FROM hub_repository_binding WHERE org_id=${orgId} AND product_id=${productId}
      AND (${query.beforeVersion}::integer IS NULL OR version<${query.beforeVersion}::integer)
      ORDER BY version DESC LIMIT ${query.limit+1}`;
    const items=rows.slice(0,query.limit).map(row=>{
      const {version,repositoryUrl,allowedBranches,confirmedBy,confirmedAt,liveAccess,executionAuthorized}=repositoryContext(row);
      return {version,event:row.repository_owner?"CONFIRMED":"REVOKED",repositoryUrl,allowedBranches,confirmedBy,confirmedAt,
        liveAccess,executionAuthorized};
    });
    return {productId,historyOnly:true,items,nextBeforeVersion:rows.length>query.limit?items[items.length-1].version:null};
  });
}
