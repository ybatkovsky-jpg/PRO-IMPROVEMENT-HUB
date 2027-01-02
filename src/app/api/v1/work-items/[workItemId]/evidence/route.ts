import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { executeIdempotent,recordEvidenceInTransaction } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
const evidenceTypes=["TEST","BUILD","LINT","TYPECHECK","BROWSER","MANUAL","DOCUMENT"] as const;
const provenanceTypes=["MACHINE_VERIFIED","MANUAL_ASSERTION"] as const;
function stringArray(value:unknown) {
  return Array.isArray(value)&&value.length<=50&&value.every(x=>typeof x==="string"&&x.length<=1000);
}
async function get(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  const scope=await authorizeWorkItem(auth.value,workItemId,"product:read"); if(!scope.ok) return scope.response;
  try {
    const after=readCursor(request.url);
    if(after===false)return invalidInput(auth.value,"Invalid cursor");
    const items=await auth.value.db`SELECT created_at::text AS page_time,id,work_item_id,evidence_type,provenance_type,actor_id,tool_name,tool_version,
      source_uri,command_or_scenario,target_commit_sha,environment_id,exit_code,artifact_sha256,limitations,created_at
      FROM hub_evidence_record WHERE work_item_id=${scope.value.workItemId}
        AND org_id=${auth.value.principal.organizationId} AND product_id=${scope.value.productId}
      AND (${after?.time??null}::timestamptz IS NULL OR (created_at,id) > (${after?.time??null}::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at,id LIMIT 101`;
    return apiSuccess(auth.value,200,recordPage(items,100));
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const scope=await authorizeWorkItem(auth.value,workItemId,"evidence:attach"); if(!scope.ok) return scope.response;
  const parsed=await readApiBody(auth.value,request); if(!parsed.ok) return parsed.response;
  const allowed=["evidenceType","provenanceType","toolName","toolVersion","sourceUri","commandOrScenario",
    "targetCommitSha","environmentId","exitCode","artifactSha256","limitations"];
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,allowed)) return invalidInput(auth.value,"Unsupported evidence fields");
  const body=parsed.value;
  const evidenceType=body.evidenceType,provenanceType=body.provenanceType;
  const toolName=body.toolName??null,toolVersion=body.toolVersion??null,sourceUri=body.sourceUri??null;
  const commandOrScenario=body.commandOrScenario??null,targetCommitSha=body.targetCommitSha??null;
  const environmentId=body.environmentId??null,exitCode=body.exitCode??null,artifactSha256=body.artifactSha256??null;
  const limitations=body.limitations??[];
  if(typeof evidenceType!=="string"||!evidenceTypes.includes(evidenceType as typeof evidenceTypes[number])||
    typeof provenanceType!=="string"||!provenanceTypes.includes(provenanceType as typeof provenanceTypes[number])||
    (toolName!==null&&(typeof toolName!=="string"||toolName.length<1||toolName.length>120))||
    (toolVersion!==null&&(typeof toolVersion!=="string"||toolVersion.length>80))||
    (sourceUri!==null&&(typeof sourceUri!=="string"||sourceUri.length>2000||!/^https:\/\//.test(sourceUri)))||
    (commandOrScenario!==null&&(typeof commandOrScenario!=="string"||commandOrScenario.length<1||commandOrScenario.length>4000))||
    (targetCommitSha!==null&&(typeof targetCommitSha!=="string"||!(/^[a-f0-9]{40}$|^[a-f0-9]{64}$/i).test(targetCommitSha)))||
    (environmentId!==null&&(typeof environmentId!=="string"||environmentId.length>200))||
    (exitCode!==null&&(!Number.isSafeInteger(exitCode)||typeof exitCode!=="number"))||
    (artifactSha256!==null&&(typeof artifactSha256!=="string"||!/^[a-f0-9]{64}$/i.test(artifactSha256)))||
    !stringArray(limitations))
    return invalidInput(auth.value,"Evidence fields are invalid");
  if(provenanceType==="MACHINE_VERIFIED"&&(!toolName||!commandOrScenario||!environmentId||typeof exitCode!=="number"))
    return invalidInput(auth.value,"Machine-verified evidence requires tool, command, environment and exitCode");
  const key=request.headers.get("idempotency-key")??"";
  if(!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={
    orgId:auth.value.principal.organizationId,productId:scope.value.productId,actorId:auth.value.principal.userId,
    workItemId:scope.value.workItemId,evidenceType:evidenceType as typeof evidenceTypes[number],
    provenanceType:provenanceType as typeof provenanceTypes[number],toolName:toolName??undefined,
    toolVersion:toolVersion??undefined,sourceUri:sourceUri??undefined,commandOrScenario:commandOrScenario??undefined,
    targetCommitSha:targetCommitSha??undefined,environmentId:environmentId??undefined,exitCode:exitCode as number|null,
    artifactSha256:artifactSha256 as string|null,limitations:limitations as unknown[],
  };
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"evidence.record",payload:input,
    },async tx=>{
      const item=await recordEvidenceInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,409,error.code,error.message);
    if(process.env.CI) console.error("Evidence mutation failed",{
      name:error&&typeof error==="object"&&"name" in error?String(error.name):"Error",
      code:error&&typeof error==="object"&&"code" in error?String(error.code):"unknown",
    });
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export async function GET(request:NextRequest,context:RouteContext) {
  const {workItemId}=await context.params; return get(request,workItemId);
}
export function POST(request:NextRequest,context:RouteContext) {
  return guarded("workItems",request,async()=>{
    const {workItemId}=await context.params; return post(request,workItemId);
  });
}
