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
      const orgId=auth.value.principal.organizationId;
      const actorId=auth.value.principal.userId;
      // CI-only comparison uses the same restricted DB connection as the request.
      // It is diagnostic only; the transaction below remains the authorization gate.
      if(process.env.CI==="true") {
        const [owner]=await auth.value.db`SELECT m.account_id FROM hub_membership m
          JOIN hub_account a ON a.id=m.account_id
          WHERE m.org_id=${orgId} AND m.account_id=${actorId} AND m.is_owner AND NOT a.disabled`;
        console.log("SP-04F route principal/durable owner diagnostic",JSON.stringify({
          actorId,orgId,durableOwnerFound:!!owner,durableOwnerAccountId:owner?.account_id??null,
        }));
      }
      const history=await readRepositoryHistory(auth.value.db,{orgId,productId,actorId},query);
      if(history===null) return apiError(auth.value.requestId,404,"NOT_FOUND","Resource not found");
      return apiSuccess(auth.value,200,history);
    } catch(error) {
      if(error instanceof WorkflowError && error.code==="OWNER_REQUIRED") return apiError(auth.value.requestId,403,error.code,error.message);
      return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
    }
  });
}
