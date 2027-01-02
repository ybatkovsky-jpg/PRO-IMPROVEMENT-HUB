import {readCursor,recordPage} from "@/domain/record-page";
import type { NextRequest } from "next/server";
import { guarded } from "@/security/request-window";
import { createFeedbackInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { WorkflowError } from "@/domain/workflow";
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
    const after=readCursor(request.url);
    if(after===false)return invalidInput(auth.value,"Invalid cursor");
    const items=await auth.value.db`SELECT created_at::text AS page_time,id,source_type,original_text,reporter_id,source_metadata,created_at
      FROM hub_feedback WHERE org_id=${auth.value.principal.organizationId}
        AND product_id=${access.value.productId}
      AND (${after?.time??null}::text::timestamptz IS NULL OR (created_at,id) < (${after?.time??null}::text::timestamptz,${after?.id??null}::uuid))
      ORDER BY created_at DESC,id DESC LIMIT 51`;
    return apiSuccess(auth.value,200,recordPage(items,50));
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
  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey || !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return invalidInput(auth.value,"A valid Idempotency-Key header (16-128 safe characters) is required");
  }
  try {
    const result = await executeIdempotent(auth.value.db,{
      orgId:auth.value.principal.organizationId,
      productId:access.value.productId,
      actorId:auth.value.principal.userId,
      idempotencyKey,
      operation:"feedback.create",
      payload:{productId:access.value.productId,sourceType,originalText:originalText.trim(),sourceMetadata},
    },async tx => {
      const item = await createFeedbackInTransaction(tx,{
        orgId:auth.value.principal.organizationId,
        productId:access.value.productId,
        actorId:auth.value.principal.userId,
        sourceType:sourceType as typeof SOURCE_TYPES[number],
        originalText:originalText.trim(),
        sourceMetadata,
      });
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch (error) {
    if (error instanceof WorkflowError) {
      return apiError(auth.value.requestId,409,error.code,error.message);
    }
    if (process.env.CI) {
      const detail = error && typeof error === "object"
        ? { name: "name" in error ? String(error.name) : "Error", code: "code" in error ? String(error.code) : "unknown",
            message: "message" in error ? String(error.message) : "unknown" }
        : { name: "UnknownError" };
      console.error("Feedback API mutation failed",detail);
    }
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}


export function POST(request: NextRequest) {
  return guarded("feedback",request,() => post(request));
}
