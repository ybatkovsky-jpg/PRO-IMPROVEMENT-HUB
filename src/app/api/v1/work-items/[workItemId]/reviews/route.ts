import type { NextRequest } from "next/server";
import { digest,executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
const verdicts=["ACCEPTED","CHANGES_REQUIRED","BLOCKED","NOT_VERIFIABLE"] as const;
const sha=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{40}$/i.test(v);
async function load(request:NextRequest,id:string,action:"product:read"|"review:record") {
  const auth=await authenticateApi(request);if(!auth.ok)return auth;
  const scope=await authorizeWorkItem(auth.value,id,action);if(!scope.ok)return scope;
  return {ok:true as const,value:{...auth.value,scope:scope.value}};
}
export async function GET(request:NextRequest,context:RouteContext) {
  const {workItemId}=await context.params;const loaded=await load(request,workItemId,"product:read");if(!loaded.ok)return loaded.response;
  try {
    const rows=await loaded.value.db`SELECT id,work_item_id,reviewer_id,verdict,findings,evidence_snapshot,reviewed_commit_sha,created_at
      FROM hub_work_review WHERE work_item_id=${workItemId} AND org_id=${loaded.value.principal.organizationId}
        AND product_id=${loaded.value.scope.productId} ORDER BY created_at DESC,id DESC LIMIT 100`;
    return apiSuccess(loaded.value,200,{reviews:rows});
  }catch{return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");}
}
async function post(request:NextRequest,workItemId:string) {
  const loaded=await load(request,workItemId,"review:record");if(!loaded.ok)return loaded.response;
  if(!mutationHeadersAllowed(request))return apiError(loaded.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(loaded.value,request);if(!parsed.ok)return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["verdict","findings","evidenceSnapshot","reviewedCommitSha"]))
    return invalidInput(loaded.value,"Review body contains unsupported fields");
  const b=parsed.value;
  if(typeof b.verdict!=="string"||!verdicts.includes(b.verdict as typeof verdicts[number])||
    (b.findings!==undefined&&(!Array.isArray(b.findings)||b.findings.length>100))||
    !Array.isArray(b.evidenceSnapshot)||b.evidenceSnapshot.length>100||
    (b.reviewedCommitSha!==undefined&&!sha(b.reviewedCommitSha)))
    return invalidInput(loaded.value,"Review fields are invalid");
  if(b.verdict==="ACCEPTED"&&(!sha(b.reviewedCommitSha)||b.evidenceSnapshot.length===0))
    return invalidInput(loaded.value,"Accepted review requires reviewed commit SHA and evidence snapshot");
  const verdict=b.verdict as typeof verdicts[number];
  const findings=JSON.parse(JSON.stringify(b.findings??[]));
  const evidenceSnapshot=JSON.parse(JSON.stringify(b.evidenceSnapshot));
  const reviewedCommitSha=b.reviewedCommitSha as string|undefined;
  const key=request.headers.get("idempotency-key")??"";if(!keyPattern.test(key))return invalidInput(loaded.value,"A valid Idempotency-Key header is required");
  try{
    const result=await executeIdempotent(loaded.value.db,{
      orgId:loaded.value.principal.organizationId,productId:loaded.value.scope.productId,actorId:loaded.value.principal.userId,
      idempotencyKey:key,operation:"work_item.review",payload:{workItemId,...b},
    },async tx=>{
      const [row]=await tx`INSERT INTO hub_work_review(work_item_id,org_id,product_id,reviewer_id,verdict,findings,evidence_snapshot,reviewed_commit_sha)
        VALUES (${workItemId},${loaded.value.principal.organizationId},${loaded.value.scope.productId},${loaded.value.principal.userId},
          ${verdict},${tx.json(findings)}::jsonb,${tx.json(evidenceSnapshot)}::jsonb,${reviewedCommitSha??null}) RETURNING *`;
      await tx`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id,after_digest,reason)
        VALUES (${row.org_id},${row.product_id},'USER',${loaded.value.principal.userId},'work_item.review','work_item',${workItemId},${digest(row)},'')`;
      return {status:201,body:{review:row}};
    });
    return apiSuccess(loaded.value,result.status,result.body);
  }catch(error){
    const code=error&&typeof error==="object"&&"code" in error?String(error.code):"";
    if(code==="42501"||code==="23514"||code==="23503")return apiError(loaded.value.requestId,409,"REVIEW_REJECTED","Review requires REVIEW state, reviewer authority and independence");
    return apiError(loaded.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest,context:RouteContext){
  return guarded("workItems",request,async()=>{const {workItemId}=await context.params;return post(request,workItemId);});
}
