import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { addWorkItemDependencyInTransaction,executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,isUuid,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
async function get(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  const scope=await authorizeWorkItem(auth.value,workItemId,"product:read"); if(!scope.ok) return scope.response;
  try {
    const after=readCursor(request.url);
    if(after===false)return invalidInput(auth.value,"Invalid cursor");
    const items=await auth.value.db`SELECT created_at::text AS page_time,id,predecessor_id,successor_id,dependency_type,created_by,created_at
      FROM hub_work_item_dependency WHERE org_id=${auth.value.principal.organizationId}
        AND product_id=${scope.value.productId}
        AND (predecessor_id=${scope.value.workItemId} OR successor_id=${scope.value.workItemId})
      AND (${after?.time??null}::timestamptz IS NULL OR (created_at,id) > (${after?.time??null}::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at,id LIMIT 101`;
    return apiSuccess(auth.value,200,recordPage(items,100));
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
async function post(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const scope=await authorizeWorkItem(auth.value,workItemId,"work:create"); if(!scope.ok) return scope.response;
  const parsed=await readApiBody(auth.value,request); if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["predecessorId","dependencyType"])||
    typeof parsed.value.predecessorId!=="string"||!isUuid(parsed.value.predecessorId))
    return invalidInput(auth.value,"A valid predecessorId is required");
  const predecessorId=parsed.value.predecessorId;
  const dependencyType=parsed.value.dependencyType??"BLOCKS";
  if(predecessorId===scope.value.workItemId) return apiError(auth.value.requestId,409,"DEPENDENCY_CYCLE","A work item cannot depend on itself");
  if(typeof dependencyType!=="string"||!["BLOCKS","RELATES_TO"].includes(dependencyType))
    return invalidInput(auth.value,"dependencyType must be BLOCKS or RELATES_TO");
  const key=request.headers.get("idempotency-key")??"";
  if(!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={orgId:auth.value.principal.organizationId,productId:scope.value.productId,
    actorId:auth.value.principal.userId,predecessorId,successorId:scope.value.workItemId,
    dependencyType:dependencyType as "BLOCKS"|"RELATES_TO"};
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"work_item.dependency.add",payload:input,
    },async tx=>{
      const item=await addWorkItemDependencyInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,409,error.code,error.message);
    if(error&&typeof error==="object"&&"code" in error&&String(error.code)==="23505")
      return apiError(auth.value.requestId,409,"DEPENDENCY_EXISTS","Dependency already exists");
    if(error&&typeof error==="object"&&"code" in error&&String(error.code)==="23514")
      return apiError(auth.value.requestId,409,"DEPENDENCY_CYCLE","Dependency would create a cycle");
    if(process.env.CI) console.error("Dependency mutation failed",{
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
