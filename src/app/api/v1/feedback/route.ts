import type { NextRequest } from "next/server";
import { guarded } from "@/security/request-window";
import { createFeedback } from "@/domain/workflow-service";
import {
  apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys,
  isRecord, mutationHeadersAllowed, readApiBody, invalidInput,
} from "@/security/api";

const SOURCE_TYPES = ["MANUAL","WEB","EMAIL","IMPORT","INTEGRATION"] as const;

export async function GET(request: NextRequest) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return auth.response;
  const productId = new URL(request.url).searchParams.get("productId");
  const access = await authorizeProduct(auth.value,productId,"product:read");
  if (!access.ok) return access.response;
  try {
    const items = await auth.value.db`SELECT id,source_type,original_text,reporter_id,source_metadata,created_at
      FROM hub_feedback WHERE org_id=${auth.value.principal.organizationId}
        AND product_id=${access.value.productId}
      ORDER BY created_at DESC,id DESC LIMIT 50`;
    return apiSuccess(auth.value,200,{items});
  } catch {
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}

async function post(request: NextRequest) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return auth.response;
  if (!mutationHeadersAllowed(request)) {
    return apiError(auth.value.requestId,403,"ORIGIN_OR_CONTENT_TYPE","Origin or content type is not permitted");
  }
  const parsed = await readApiBody(auth.value,request);
  if (!parsed.ok) return parsed.response;
  if (!isRecord(parsed.value) || !hasOnlyKeys(parsed.value,["sourceType","originalText","sourceMetadata"])) {
    return invalidInput(auth.value,"Only sourceType, originalText and sourceMetadata are accepted");
  }
  const body = parsed.value;
  const sourceType = body.sourceType ?? "MANUAL";
  const originalText = body.originalText;
  const sourceMetadata = body.sourceMetadata ?? {};
  if (typeof sourceType !== "string" || !SOURCE_TYPES.includes(sourceType as typeof SOURCE_TYPES[number]) ||
      typeof originalText !== "string" || originalText.trim().length < 1 ||
      originalText.length > 10000 || !isRecord(sourceMetadata) ||
      JSON.stringify(sourceMetadata).length > 4096) {
    return invalidInput(auth.value);
  }
  const productId = new URL(request.url).searchParams.get("productId");
  const access = await authorizeProduct(auth.value,productId,"feedback:create",true);
  if (!access.ok) return access.response;
  try {
    const item = await createFeedback(auth.value.db,{
      orgId:auth.value.principal.organizationId,
      productId:access.value.productId,
      actorId:auth.value.principal.userId,
      sourceType:sourceType as typeof SOURCE_TYPES[number],
      originalText:originalText.trim(),
      sourceMetadata,
    });
    return apiSuccess(auth.value,201,{item});
  } catch {
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}


export function POST(request: NextRequest) {
  return guarded("feedback",request,() => post(request));
}
