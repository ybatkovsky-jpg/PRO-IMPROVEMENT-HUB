import type { NextRequest } from "next/server";
import { parseBindingCommand, readRepositoryContext, executeRepositoryBindingCommand, syntheticRegistryEnabled } from "@/domain/repository-binding";
import { WorkflowError } from "@/domain/workflow";
import { executeIdempotent } from "@/domain/workflow-service";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,invalidInput,mutationHeadersAllowed,readApiBody } from "@/security/api";
import { guarded } from "@/security/request-window";

type Context={params:Promise<{productId:string}>};
export async function GET(request:NextRequest,context:Context) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  const {productId}=await context.params;
  const access=await authorizeProduct(auth.value,productId,"repository:read",true);
  if(!access.ok) return access.response;
  try {
    return apiSuccess(auth.value,200,{binding:await readRepositoryContext(auth.value.db,auth.value.principal.organizationId,productId),
      managementEnabled:auth.value.principal.organizationRole==="owner" && syntheticRegistryEnabled()});
  } catch { return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable"); }
}
export function POST(request:NextRequest,context:Context) {
  return guarded("owner",request,async()=>{
    const auth=await authenticateApi(request);
    if(!auth.ok) return auth.response;
    const {productId}=await context.params;
    if(!mutationHeadersAllowed(request)) return apiError(auth.value.requestId,403,"ORIGIN_DENIED","Mutation origin is not allowed");
    const access=await authorizeProduct(auth.value,productId,"profile:manage",true);
    if(!access.ok) return access.response;
    if(!syntheticRegistryEnabled()) return apiError(auth.value.requestId,403,"REGISTRY_DISABLED","Repository registration is not enabled");
    const parsed=await readApiBody(auth.value,request);
    if(!parsed.ok) return parsed.response;
    const command=parseBindingCommand(parsed.value);
    const key=request.headers.get("idempotency-key")??"";
    if(!command||!/^[A-Za-z0-9._:-]{16,128}$/.test(key))
      return invalidInput(auth.value,"Explicit confirmation, exact binding, expected version and valid idempotency key required");
    const scope={orgId:auth.value.principal.organizationId,productId,actorId:auth.value.principal.userId};
    try {
      const payload={productId,...command};
      const syntheticReceiptTtl=syntheticRegistryEnabled() && process.env.HUB_TEST_REPOSITORY_RECEIPT_TTL_SECONDS==="1" ? 1 : undefined;
      const result=await executeIdempotent(auth.value.db,{...scope,idempotencyKey:key,operation:"repository.confirm",
        payload,receiptTtlSeconds:syntheticReceiptTtl},(tx,receipt)=>executeRepositoryBindingCommand(tx,scope,command,key,payload,receipt.expiredReceipt));
      return apiSuccess(auth.value,result.status,result.body);
    } catch(error) {
      if(error instanceof WorkflowError) return apiError(auth.value.requestId,error.code==="OWNER_REQUIRED"?403:409,error.code,error.message);
      return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
    }
  });
}
