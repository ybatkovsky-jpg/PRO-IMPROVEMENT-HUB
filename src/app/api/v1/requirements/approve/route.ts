import type { NextRequest } from "next/server";
import { guarded } from "@/security/request-window";
import { approveRequirementVersionInTransaction,executeIdempotent } from "@/domain/workflow-service";
import { WorkflowError } from "@/domain/workflow";
import { apiError,apiSuccess,authenticateApi,authorizeRequest,hasOnlyKeys,isRecord,
  mutationHeadersAllowed,readApiBody,invalidInput,isUuid } from "@/security/api";
async function post(request:NextRequest) {
  const auth=await authenticateApi(request); if(!auth.ok) return auth.response;
  if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_OR_CONTENT_TYPE","Origin or content type is not permitted");
  const parsed=await readApiBody(auth.value,request); if(!parsed.ok) return parsed.response;
  if(!isRecord(parsed.value)||!hasOnlyKeys(parsed.value,["requirementVersionId"])||
    typeof parsed.value.requirementVersionId!=="string"||!isUuid(parsed.value.requirementVersionId))
    return invalidInput(auth.value,"A valid requirementVersionId is required");
  const url=new URL(request.url);
  const scope=await authorizeRequest(auth.value,url.searchParams.get("productId"),url.searchParams.get("requestId"),"request:approve");
  if(!scope.ok) return scope.response;
  const key=request.headers.get("idempotency-key");
  if(!key||!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) return invalidInput(auth.value,"A valid Idempotency-Key header is required");
  const input={orgId:auth.value.principal.organizationId,productId:scope.value.productId,
    actorId:auth.value.principal.userId,requestId:scope.value.requestId,requirementVersionId:parsed.value.requirementVersionId};
  try {
    const result=await executeIdempotent(auth.value.db,{
      orgId:input.orgId,productId:input.productId,actorId:input.actorId,idempotencyKey:key,
      operation:"requirement.approve",payload:input,
    },async tx=>{
      const item=await approveRequirementVersionInTransaction(tx,input);
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch(error) {
    if(error instanceof WorkflowError) return apiError(auth.value.requestId,error.code==="OWNER_REQUIRED"?403:409,error.code,error.message);
    if(error&&typeof error==="object"&&"code" in error&&error.code==="23505")
      return apiError(auth.value.requestId,409,"ALREADY_APPROVED","Requirement version has already been approved");
    if(process.env.CI) console.error("Requirement approval failed",{
      name:error&&typeof error==="object"&&"name" in error?String(error.name):"Error",
      code:error&&typeof error==="object"&&"code" in error?String(error.code):"unknown",
    });
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
export function POST(request:NextRequest) { return guarded("requirement",request,()=>post(request)); }
