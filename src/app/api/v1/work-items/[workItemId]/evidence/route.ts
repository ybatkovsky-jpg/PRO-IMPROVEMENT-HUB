import type { NextRequest } from "next/server";
import { digest,executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
const evidenceTypes=["TEST","BUILD","LINT","TYPECHECK","BROWSER","MANUAL","DOCUMENT"] as const;
const provenanceTypes=["MACHINE_VERIFIED","MANUAL_ASSERTION"] as const;
const text=(v:unknown,max:number)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
async function load(request:NextRequest,id:string,action:"product:read"|"evidence:attach") {
  const auth=await authenticateApi(request); if(!auth.ok)return auth;
  const scope=await authorizeWorkItem(auth.value,id,action); if(!scope.ok)return scope;
  return {ok:true as const,value:{...auth.value,scope:scope.value}};
}
export async function GET(request:NextRequest,context:RouteContext) {
  const {workItemId}=await context.params; const loaded=await load(request,workItemId,"product:read");
  if(!loaded.ok)return loaded.response;
  try {
    const rows=await loaded.value.db`SELECT id,work_item_id,evidence_type,provenance_type,actor_id,tool_name,tool_version,
      source_uri,command_or_scenario,target_commit_sha,environment_id,exit_code,artifact_sha256,limitations,created_at
      FROM hub_evidence_record WHERE work_item_id=${workItemId} AND org_id=${loaded.value.principal.organizationId}
        AND product_id=${loaded.value.scope.productId} ORDER BY created_at DESC,id DESC LIMIT 200`;
    return apiSuccess(loaded.value,200,{evidence:rows});
  } catch {return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");}
}
async function post(request:NextRequest,workItemId:string) {
  const loaded=await load(request,workItemId,"evidence:attach"); if(!loaded.ok)return loaded.response;
  if(!mutationHeadersAllowed(request))return apiError(loaded.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(loaded.value,request); if(!parsed.ok)return parsed.response;
  const keys=["evidenceType","provenanceType","toolName","toolVersion","sourceUri","commandOrScenario","targetCommitSha","environmentId","exitCode","artifactSha256","limitations"];
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,keys))return invalidInput(loaded.value,"Evidence body contains unsupported fields");
  const b=parsed.value;
  if(typeof b.evidenceType!=="string"||!evidenceTypes.includes(b.evidenceType as typeof evidenceTypes[number])||
    typeof b.provenanceType!=="string"||!provenanceTypes.includes(b.provenanceType as typeof provenanceTypes[number])||
    (b.toolName!==undefined&&!text(b.toolName,120))||(b.toolVersion!==undefined&&!text(b.toolVersion,80))||
    (b.sourceUri!==undefined&&(!text(b.sourceUri,2000)||!/^https:\/\//i.test(String(b.sourceUri))))||
    (b.commandOrScenario!==undefined&&!text(b.commandOrScenario,2000))||
    (b.targetCommitSha!==undefined&&(typeof b.targetCommitSha!=="string"||! /^[0-9a-f]{40}$/i.test(b.targetCommitSha)))||
    (b.environmentId!==undefined&&!text(b.environmentId,120))||
    (b.exitCode!==undefined&&(!Number.isSafeInteger(b.exitCode)||Number(b.exitCode)<-1||Number(b.exitCode)>255))||
    (b.artifactSha256!==undefined&&b.artifactSha256!==null&&(typeof b.artifactSha256!=="string"||! /^[0-9a-f]{64}$/.test(b.artifactSha256)))||
    (b.limitations!==undefined&&(!Array.isArray(b.limitations)||b.limitations.length>50||b.limitations.some(x=>typeof x!=="string"||x.length>500))))
    return invalidInput(loaded.value,"Evidence fields are invalid");
  if(b.provenanceType==="MACHINE_VERIFIED"&&(!text(b.toolName,120)||!text(b.toolVersion,80)||
    !text(b.commandOrScenario,2000)||typeof b.targetCommitSha!=="string"||! /^[0-9a-f]{40}$/i.test(b.targetCommitSha)||
    !text(b.environmentId,120)||!Number.isSafeInteger(b.exitCode)))
    return invalidInput(loaded.value,"Machine-verified evidence requires tool, scenario, commit, environment and exit code");
  if(b.provenanceType==="MANUAL_ASSERTION"&&(!Array.isArray(b.limitations)||b.limitations.length===0))
    return invalidInput(loaded.value,"Manual assertions must disclose limitations");
  const evidenceType=b.evidenceType as typeof evidenceTypes[number];
  const provenanceType=b.provenanceType as typeof provenanceTypes[number];
  const toolName=b.toolName as string|undefined, toolVersion=b.toolVersion as string|undefined;
  const sourceUri=b.sourceUri as string|undefined, commandOrScenario=b.commandOrScenario as string|undefined;
  const targetCommitSha=b.targetCommitSha as string|undefined, environmentId=b.environmentId as string|undefined;
  const exitCode=b.exitCode as number|undefined, artifactSha256=b.artifactSha256 as string|null|undefined;
  const limitations=JSON.parse(JSON.stringify(b.limitations??[]));
  const key=request.headers.get("idempotency-key")??""; if(!keyPattern.test(key))return invalidInput(loaded.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(loaded.value.db,{
      orgId:loaded.value.principal.organizationId,productId:loaded.value.scope.productId,actorId:loaded.value.principal.userId,
      idempotencyKey:key,operation:"evidence.record",payload:{workItemId,...b},
    },async tx=>{
      const [row]=await tx`INSERT INTO hub_evidence_record(work_item_id,org_id,product_id,evidence_type,provenance_type,actor_id,
        tool_name,tool_version,source_uri,command_or_scenario,target_commit_sha,environment_id,exit_code,artifact_sha256,limitations)
        VALUES (${workItemId},${loaded.value.principal.organizationId},${loaded.value.scope.productId},${evidenceType},
          ${provenanceType},${loaded.value.principal.userId},${toolName??null},${toolVersion??null},${sourceUri??null},
          ${commandOrScenario??null},${targetCommitSha??null},${environmentId??null},${exitCode??null},
          ${artifactSha256??null},${tx.json(limitations)}::jsonb) RETURNING *`;
      await tx`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id,after_digest,reason)
        VALUES (${row.org_id},${row.product_id},'USER',${loaded.value.principal.userId},'evidence.record','evidence',${row.id},${digest(row)},'')`;
      return {status:201,body:{evidence:row}};
    });
    return apiSuccess(loaded.value,result.status,result.body);
  } catch(error) {
    const code=error&&typeof error==="object"&&"code" in error?String(error.code):"";
    if(code==="23514"||code==="23503")return apiError(loaded.value.requestId,409,"EVIDENCE_REJECTED","Evidence violates workflow or scope constraints");
    return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest,context:RouteContext) {
  return guarded("workItems",request,async()=>{const {workItemId}=await context.params;return post(request,workItemId);});
}
