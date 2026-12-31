import type { NextRequest } from "next/server";
import { WorkflowError,type WorkItemStatus } from "@/domain/workflow";
import { executeIdempotent,transitionWorkItemInTransaction } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeWorkItem,hasOnlyKeys,invalidInput,isRecord,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";
type RouteContext={params:Promise<{workItemId:string}>};
const statuses=["TODO","READY","IN_PROGRESS","REVIEW","DONE","BLOCKED","CANCELLED"] as const;
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;
async function post(request:NextRequest,workItemId:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const parsed=await readApiBody(auth.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["expectedVersion","nextStatus","reason"]))
    return invalidInput(auth.value,"Transition body contains unsupported fields");
  const body=parsed.value;
  const reason=body.reason;
  if(!Number.isSafeInteger(body.expectedVersion)||Number(body.expectedVersion)<1||
    typeof body.nextStatus!=="string"||!statuses.includes(body.nextStatus as typeof statuses[number])||
    typeof reason!=="string"||reason.trim().length<3||reason.length>1000)
    return invalidInput(auth.value,"Expected version, next status or reason is invalid");
  const scope=await authorizeWorkItem(auth.value,workItemId,"work:update");
  if(!scope.ok) return scope.response;
  const key=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={orgId:auth.value.principal.organizationId,productId:scope.value.productId,
    actorId:auth.value.principal.userId,workItemId:scope.value.workItemId,
    expectedVersion:Number(body.expectedVersion),nextStatus:body.nextStatus as WorkItemStatus,reason:reason.trim()};
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"work_item.transition",payload:input,
    },async tx=>{
      const item=await transitionWorkItemInTransaction(tx,input);
      return {status:200,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,409,error.code,error.message);
    if(error&&typeof error==="object"&&"code" in error&&String(error.code)==="23505")
      return apiError(auth.value.requestId,409,"CONFLICT","Work item transition conflicts with current state");
    if(process.env.CI) console.error("Work item transition failed",{
      name:error&&typeof error==="object"&&"name" in error?String(error.name):"Error",
      code:error&&typeof error==="object"&&"code" in error?String(error.code):"unknown",
    });
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest,context:RouteContext) {
  return guarded("workItems",request,async()=>{
    const {workItemId}=await context.params;
    return post(request,workItemId);
  });
}
