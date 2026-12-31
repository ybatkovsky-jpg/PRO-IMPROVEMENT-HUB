import type { NextRequest } from "next/server";
import { apiError, apiSuccess, authenticateApi, authorizeProduct, isUuid } from "@/security/api";

type RouteContext={params:Promise<{feedbackId:string}>};

export async function GET(request:NextRequest,context:RouteContext) {
  const auth=await authenticateApi(request);
  if(!auth.ok) return auth.response;
  const {feedbackId}=await context.params;
  if(!isUuid(feedbackId)) return apiError(auth.value.requestId,400,"INVALID_FEEDBACK_ID","A valid feedbackId is required");
  try {
    const [item]=await auth.value.db`SELECT id,org_id,product_id,source_type,original_text,reporter_id,source_metadata,created_at
      FROM hub_feedback WHERE id=${feedbackId} AND org_id=${auth.value.principal.organizationId}`;
    if(!item) return apiError(auth.value.requestId,404,"NOT_FOUND","Feedback not found");
    const access=await authorizeProduct(auth.value,item.product_id,"product:read");
    if(!access.ok) return access.response;
    const annotations=await auth.value.db`SELECT id,body,author_id,created_at FROM hub_feedback_annotation
      WHERE feedback_id=${feedbackId} AND org_id=${auth.value.principal.organizationId}
        AND product_id=${item.product_id} ORDER BY created_at,id`;
    const links=await auth.value.db`SELECT l.id,l.link_type,l.request_id,l.created_by,l.created_at,r.request_key,r.title
      FROM hub_feedback_request_link l JOIN hub_improvement_request r
        ON r.id=l.request_id AND r.org_id=l.org_id AND r.product_id=l.product_id
      WHERE l.feedback_id=${feedbackId} AND l.org_id=${auth.value.principal.organizationId}
        AND l.product_id=${item.product_id} ORDER BY l.created_at,l.id`;
    return apiSuccess(auth.value,200,{item,annotations,links});
  } catch {
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}
