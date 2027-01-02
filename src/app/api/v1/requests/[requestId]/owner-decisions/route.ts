import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { executeIdempotent,recordOwnerDecisionInTransaction } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,isUuid,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{requestId:string}>};
const decisions=["APPROVE_SCOPE","ACCEPT","ACCEPT_WITH_CONDITIONS","RETURN","REJECT","DEFER"] as const;
async function get(request:NextRequest,requestId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(auth.value.principal.organizationRole!=="owner") return apiError(auth.value.requestId,403,"OWNER_REQUIRED","Owner access is required");
  const url=new URL(request.url),productId=url.searchParams.get("productId");
  if(!productId||!isUuid(productId)) return invalidInput(auth.value,"A valid productId query parameter is required");
  const [requestRow]=await auth.value.db`SELECT id FROM hub_improvement_request
    WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId} AND product_id=${productId}`;
  if(!requestRow) return apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found");
  const scope=await authorizeProduct(auth.value,productId,"product:read");
  if(!scope.ok) return scope.response;
  try {
    const after=readCursor(request.url);
    if(after===false)return invalidInput(auth.value,"Invalid cursor");
    const items=await auth.value.db`SELECT created_at::text AS page_time,id,request_id,requirement_version_id,decision_type,rationale,actor_id,created_at
      FROM hub_owner_decision WHERE request_id=${requestId}
        AND org_id=${auth.value.principal.organizationId} AND product_id=${scope.value.productId}
      AND (${after?.time??null}::timestamptz IS NULL OR (created_at,id) > (${after?.time??null}::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at,id LIMIT 101`;
    return apiSuccess(auth.value,200,recordPage(items,100));
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest,requestId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(auth.value,request); if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["workItemId","requirementVersionId","decisionType","rationale"])||
    typeof parsed.value.workItemId!=="string"||!isUuid(parsed.value.workItemId)||
    typeof parsed.value.requirementVersionId!=="string"||!isUuid(parsed.value.requirementVersionId))
    return invalidInput(auth.value,"workItemId and requirementVersionId are required");
  const body=parsed.value;
  const workItemId=body.workItemId as string;
  const requirementVersionId=body.requirementVersionId as string;
  const decisionType=body.decisionType as typeof decisions[number];
  const rationale=body.rationale as string;
  if(typeof decisionType!=="string"||!decisions.includes(decisionType)||
    typeof rationale!=="string"||rationale.trim().length<1||rationale.length>10000)
    return invalidInput(auth.value,"Owner decision fields are invalid");
  const scope=await authorizeWorkItem(auth.value,workItemId,"owner:accept");
  if(!scope.ok) return scope.response;
  if(scope.value.requestId!==requestId) return apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found");
  if(decisionType==="ACCEPT"||decisionType==="ACCEPT_WITH_CONDITIONS"){
    const implementers=await auth.value.db`SELECT implementer_id FROM hub_work_item
      WHERE request_id=${requestId} AND org_id=${auth.value.principal.organizationId}
        AND product_id=${scope.value.productId} ORDER BY id`;
    if(!implementers.length||implementers.some(item=>!item.implementer_id||item.implementer_id===auth.value.principal.userId))
      return apiError(auth.value.requestId,403,"OWNER_IMPLEMENTER_SEPARATION","Owner acceptance requires every work item to have a different implementer");
  }
  const [version]=await auth.value.db`SELECT id FROM hub_requirement_version WHERE id=${requirementVersionId}
    AND request_id=${requestId} AND org_id=${auth.value.principal.organizationId}
    AND product_id=${scope.value.productId}`;
  if(!version) return apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found");
  const key=request.headers.get("idempotency-key")??"";
  if(!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={orgId:auth.value.principal.organizationId,productId:scope.value.productId,
    actorId:auth.value.principal.userId,requestId,requirementVersionId,
    decisionType:decisionType as typeof decisions[number],rationale:rationale.trim()};
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"request.owner_decision",payload:input,
    },async tx=>{
      const item=await recordOwnerDecisionInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,409,error.code,error.message);
    if(error&&typeof error==="object"&&"code" in error&&String(error.code)==="23505")
      return apiError(auth.value.requestId,409,"OWNER_DECISION_CONFLICT","Owner decision conflicts with an existing record");
    if(process.env.CI) console.error("Owner decision failed",{
      name:error&&typeof error==="object"&&"name" in error?String(error.name):"Error",
      code:error&&typeof error==="object"&&"code" in error?String(error.code):"unknown",
    });
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export async function GET(request:NextRequest,context:RouteContext) {
  const {requestId}=await context.params; return get(request,requestId);
}
export function POST(request:NextRequest,context:RouteContext) {
  return guarded("requests",request,async()=>{
    const {requestId}=await context.params; return post(request,requestId);
  });
}
