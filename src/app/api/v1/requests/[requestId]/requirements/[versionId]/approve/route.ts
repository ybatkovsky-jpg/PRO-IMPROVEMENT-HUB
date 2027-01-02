import type { NextRequest } from "next/server";
import { WorkflowError } from "@/domain/workflow";
import { approveRequirementVersionInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys, invalidInput,
  isRecord, isUuid, mutationHeadersAllowed, readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type RouteContext={params:Promise<{requestId:string;versionId:string}>};
const keyPattern=/^[A-Za-z0-9._:-]{16,128}$/;

function mutationFailure(requestId:string,error:unknown) {
  if(error instanceof WorkflowError) return apiError(requestId,409,error.code,error.message);
  if(error && typeof error==="object" && "code" in error && String(error.code)==="23505")
    return apiError(requestId,409,"ALREADY_APPROVED","Requirement version is already approved");
  return apiError(requestId,503,"UNAVAILABLE","Service unavailable");
}

async function post(request:NextRequest,requestId:string,versionId:string) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  if(!isUuid(requestId)||!isUuid(versionId)) return apiError(auth.value.requestId,400,"INVALID_ID","Valid request and version IDs are required");
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
  const [item]=await auth.value.db`SELECT id,org_id,product_id FROM hub_improvement_request
    WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId}`;
  if(!item) return apiError(auth.value.requestId,404,"NOT_FOUND","Request not found");
  const access=await authorizeProduct(auth.value,item.product_id,"request:approve",true);
  if(!access.ok) return access.response;
  const parsed=await readApiBody(auth.value,request);
  if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,[])) return invalidInput(auth.value,"Approval body must be empty");
  const idempotencyKey=request.headers.get("idempotency-key")??"";
  if(!keyPattern.test(idempotencyKey)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:auth.value.principal.organizationId,productId:item.product_id,
      actorId:auth.value.principal.userId,idempotencyKey,operation:"requirement.approve",
      payload:{requestId,requirementVersionId:versionId},
    },async tx=>{
      const approval=await approveRequirementVersionInTransaction(tx,{
        orgId:auth.value.principal.organizationId,productId:item.product_id,
        actorId:auth.value.principal.userId,requestId,requirementVersionId:versionId,
      });
      return {status:201,body:{approval}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    return mutationFailure(auth.value.requestId,error);
  }
}

export function POST(request:NextRequest,context:RouteContext) {
  return guarded("requests",request,async()=>{
    const {requestId,versionId}=await context.params;
    return post(request,requestId,versionId);
  });
}
