import type { NextRequest } from "next/server";
import { parseRepositoryHistoryQuery, readRepositoryHistory } from "@/domain/repository-binding";
import { WorkflowError } from "@/domain/workflow";
import { apiError,apiSuccess,authenticateApi,authorizeProduct,invalidInput } from "@/security/api";
import { guarded } from "@/security/request-window";

type Context={params:Promise<{productId:string}>};
export function GET(request:NextRequest,context:Context) {
  return guarded("requests",request,async()=>{
    const auth=await authenticateApi(request);
    if(!auth.ok) return auth.response;
    const {productId}=await context.params;
    // Unlike the live-state endpoint, scoped history is readable on archived products.
    const access=await authorizeProduct(auth.value,productId,"profile:manage");
    if(!access.ok) return access.response;
    const query=parseRepositoryHistoryQuery(new URL(request.url).searchParams);
    if(!query) return invalidInput(auth.value,"Only limit (1–50) and positive beforeVersion are accepted");
    try {
      const history=await readRepositoryHistory(auth.value.db,{
        orgId:auth.value.principal.organizationId,productId,actorId:auth.value.principal.userId,
      },query);
      return apiSuccess(auth.value,200,history);
    } catch(error) {
      if(error instanceof WorkflowError && error.code==="OWNER_REQUIRED") return apiError(auth.value.requestId,403,error.code,error.message);
      return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
    }
  });
}
