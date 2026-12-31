import type { NextRequest } from "next/server";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, isUuid } from "@/security/api";

type RouteContext={params:Promise<{requestId:string}>};

export async function GET(request:NextRequest,context:RouteContext) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  const {requestId}=await context.params;
  if(!isUuid(requestId)) return apiError(auth.value.requestId,400,"INVALID_REQUEST_ID","A valid requestId is required");
  try {
    const [item]=await auth.value.db`SELECT * FROM hub_improvement_request
      WHERE id=${requestId} AND org_id=${auth.value.principal.organizationId}`;
    if(!item) return apiError(auth.value.requestId,404,"NOT_FOUND","Request not found");
    const access=await authorizeProduct(auth.value,item.product_id,"product:read");
    if(!access.ok) return access.response;
    const requirementVersions=await auth.value.db`SELECT id,version,scope_in,scope_out,assumptions,open_questions,risk,
      rationale,content_sha256,created_by,created_at
      FROM hub_requirement_version WHERE request_id=${requestId}
        AND org_id=${auth.value.principal.organizationId} AND product_id=${item.product_id}
      ORDER BY version DESC`;
    return apiSuccess(auth.value,200,{item,requirementVersions});
  } catch {
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
