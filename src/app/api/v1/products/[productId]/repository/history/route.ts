import type { NextRequest } from "next/server";
import { parseRepositoryHistoryQuery, readRepositoryHistory } from "@/domain/repository-binding";
import { WorkflowError } from "@/domain/workflow";
import { apiError,apiSuccess,authenticateApi,invalidInput,isUuid } from "@/security/api";
import { guarded } from "@/security/request-window";

type Context={params:Promise<{productId:string}>};
export function GET(request:NextRequest,context:Context) {
  return guarded("requests",request,async()=>{
    const auth=await authenticateApi(request);
    if(!auth.ok) return auth.response;
    const {productId}=await context.params;
    if(!isUuid(productId)) return invalidInput(auth.value,"A valid productId is required");
    const query=parseRepositoryHistoryQuery(new URL(request.url).searchParams);
    if(!query) return invalidInput(auth.value,"Only limit (1–50) and positive beforeVersion are accepted");
    try {
      // Product scope and current owner membership are checked together in the
      // read transaction. This deliberately permits archived products without
      // relying on a potentially stale session role projection.
      const history=await readRepositoryHistory(auth.value.db,{
        orgId:auth.value.principal.organizationId,productId,actorId:auth.value.principal.userId,
      },query);
      if(history===null) return apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found");
      return apiSuccess(auth.value,200,history);
    } catch(error) {
      if(error instanceof WorkflowError && error.code==="OWNER_REQUIRED") return apiError(auth.value.requestId,403,error.code,error.message);
      return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
    }
  });
}
