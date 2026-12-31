import type { NextRequest } from "next/server";
import { guarded } from "@/security/request-window";
import { createRequestInTransaction, executeIdempotent } from "@/domain/workflow-service";
import { WorkflowError } from "@/domain/workflow";
import {
  apiError, apiSuccess, authenticateApi, authorizeProduct, hasOnlyKeys,
  isRecord, mutationHeadersAllowed, readApiBody, invalidInput,
} from "@/security/api";

const PRIORITIES = ["LOW","NORMAL","HIGH","CRITICAL"] as const;

export async function GET(request: NextRequest) {
  const auth = await authenticateApi(request);
  if (!auth.ok) return auth.response;
  const productId = new URL(request.url).searchParams.get("productId");
  const access = await authorizeProduct(auth.value,productId,"product:read");
  if (!access.ok) return access.response;
  try {
    const items = await auth.value.db`SELECT id,request_key,title,problem,desired_outcome,priority,status,version,created_by,created_at,updated_at
      FROM hub_improvement_request WHERE org_id=${auth.value.principal.organizationId}
        AND product_id=${access.value.productId}
      ORDER BY updated_at DESC,id DESC LIMIT 50`;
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
  if (!isRecord(parsed.value) || !hasOnlyKeys(parsed.value,["requestKey","title","problem","desiredOutcome","priority"])) {
    return invalidInput(auth.value,"Only requestKey, title, problem, desiredOutcome and priority are accepted");
  }
  const body = parsed.value;
  const requestKey = body.requestKey;
  const title = body.title;
  const problem = body.problem;
  const desiredOutcome = body.desiredOutcome;
  const priority = body.priority ?? "NORMAL";
  if (typeof requestKey !== "string" || !/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(requestKey) ||
      typeof title !== "string" || title.trim().length < 2 || title.length > 200 ||
      typeof problem !== "string" || problem.trim().length < 1 || problem.length > 20000 ||
      typeof desiredOutcome !== "string" || desiredOutcome.trim().length < 1 || desiredOutcome.length > 20000 ||
      typeof priority !== "string" || !PRIORITIES.includes(priority as typeof PRIORITIES[number])) {
    return invalidInput(auth.value);
  }
  const productId = new URL(request.url).searchParams.get("productId");
  const access = await authorizeProduct(auth.value,productId,"request:draft",true);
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
      operation:"request.create",
      payload:{productId:access.value.productId,requestKey,title:title.trim(),problem:problem.trim(),
        desiredOutcome:desiredOutcome.trim(),priority},
    },async tx => {
      const item = await createRequestInTransaction(tx,{
        orgId:auth.value.principal.organizationId,
        productId:access.value.productId,
        actorId:auth.value.principal.userId,
        requestKey,
        title:title.trim(),
        problem:problem.trim(),
        desiredOutcome:desiredOutcome.trim(),
        priority:priority as typeof PRIORITIES[number],
      });
      return {status:201,body:{item}};
    });
    return apiSuccess(auth.value,result.status,result.body);
  } catch (error) {
    if (error instanceof WorkflowError) {
      const status = error.code === "IDEMPOTENCY_CONFLICT" ? 409 :
        error.code === "OWNER_REQUIRED" ? 409 : 409;
      return apiError(auth.value.requestId,status,error.code,error.message);
    }
    if (process.env.CI) {
      const detail = error && typeof error === "object"
        ? { name: "name" in error ? String(error.name) : "Error", code: "code" in error ? String(error.code) : "unknown",
            message: "message" in error ? String(error.message) : "unknown" }
        : { name: "UnknownError" };
      console.error("Request API mutation failed",detail);
    }
    return apiError(auth.value.requestId,503,"UNAVAILABLE","Service unavailable");
  }
}

export function POST(request: NextRequest) {
  return guarded("request",request,() => post(request));
}
