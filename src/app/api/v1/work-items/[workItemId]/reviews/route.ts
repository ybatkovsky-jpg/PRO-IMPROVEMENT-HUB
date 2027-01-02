import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { executeIdempotent,recordWorkReviewInTransaction } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,isUuid,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
const verdicts=["ACCEPTED","CHANGES_REQUIRED","BLOCKED","NOT_VERIFIABLE"] as const;
function uuidArray(value:unknown):value is string[] {
  return Array.isArray(value)&&value.length<=100&&value.every(x=>typeof x==="string"&&isUuid(x));
}
function textArray(value:unknown):value is string[] {
  return Array.isArray(value)&&value.length<=100&&value.every(x=>typeof x==="string"&&x.length<=4000);
}
async function get(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  const scope=await authorizeWorkItem(auth.value,workItemId,"product:read"); if(!scope.ok) return scope.response;
  try {
    const after=readCursor(request.url);
    if(after===false)return invalidInput(auth.value,"Invalid cursor");
    const items=await auth.value.db`SELECT created_at::text AS page_time,id,work_item_id,reviewer_id,verdict,findings,evidence_snapshot,reviewed_commit_sha,created_at
      FROM hub_work_review WHERE work_item_id=${scope.value.workItemId}
        AND org_id=${auth.value.principal.organizationId} AND product_id=${scope.value.productId}
      AND (${after?.time??null}::timestamptz IS NULL OR (created_at,id) > (${after?.time??null}::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at,id LIMIT 101`;
    return apiSuccess(auth.value,200,recordPage(items,100));
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const scope=await authorizeWorkItem(auth.value,workItemId,"review:record"); if(!scope.ok) return scope.response;
  const parsed=await readApiBody(auth.value,request); if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["verdict","findings","evidenceSnapshot","reviewedCommitSha"]))
    return invalidInput(auth.value,"Unsupported review fields");
  const body=parsed.value,findings=body.findings??[],snapshot=body.evidenceSnapshot;
  const reviewedCommitSha=body.reviewedCommitSha??null;
  if(typeof body.verdict!=="string"||!verdicts.includes(body.verdict as typeof verdicts[number])||
    !textArray(findings)||!uuidArray(snapshot)||
    (reviewedCommitSha!==null&&(typeof reviewedCommitSha!=="string"||!(/^[a-f0-9]{40}$|^[a-f0-9]{64}$/i).test(reviewedCommitSha))))
    return invalidInput(auth.value,"Review fields are invalid");
  if(snapshot.length){
    const rows=await auth.value.db`SELECT id FROM hub_evidence_record WHERE work_item_id=${scope.value.workItemId}
      AND org_id=${auth.value.principal.organizationId} AND product_id=${scope.value.productId}
      AND id=ANY(${snapshot})`;
    if(rows.length!==snapshot.length) return apiError(auth.value.requestId,404,"EVIDENCE_NOT_FOUND","Evidence snapshot contains an out-of-scope record");
  }
  const key=request.headers.get("idempotency-key")??"";
  if(!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={orgId:auth.value.principal.organizationId,productId:scope.value.productId,
    actorId:auth.value.principal.userId,workItemId:scope.value.workItemId,
    verdict:body.verdict as typeof verdicts[number],findings,evidenceSnapshot:snapshot,reviewedCommitSha:reviewedCommitSha as string|null};
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"work_item.review",payload:input,
    },async tx=>{
      const item=await recordWorkReviewInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,409,error.code,error.message);
    if(error&&typeof error==="object"&&"code" in error&&String(error.code)==="23505")
      return apiError(auth.value.requestId,409,"REVIEW_CONFLICT","A review already exists for this work item");
    if(process.env.CI) console.error("Work review failed",{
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
