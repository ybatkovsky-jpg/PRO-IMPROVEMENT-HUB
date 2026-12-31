import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { Sql } from "postgres";
import { authorize, type HubAction, type HubPrincipal } from "./authorization";
import { config } from "./access-db";
import { service } from "./session-service";
import { readJsonBody } from "./request-body";

export type ApiContext = {
  db: Sql;
  principal: HubPrincipal;
  requestId: string;
};

export type ApiResult<T> = { ok: true; value: T } | { ok: false; response: NextResponse };

export function apiError(requestId: string, status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message, requestId } }, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Request-ID": requestId },
  });
}

export function apiSuccess(context: ApiContext, status: number, data: unknown) {
  return NextResponse.json({ data, requestId: context.requestId }, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Request-ID": context.requestId },
  });
}

export async function authenticateApi(request: NextRequest): Promise<ApiResult<ApiContext>> {
  const requestId = randomUUID();
  try {
    const env = config();
    const sessions = service();
    if (!env || !sessions) return { ok: false, response: apiError(requestId,503,"UNAVAILABLE","Service unavailable") };
    const principal = await sessions.resolve(request.cookies.get("__Host-hub")?.value ?? "");
    if (!principal) return { ok: false, response: apiError(requestId,401,"UNAUTHENTICATED","Authentication required") };
    return { ok: true, value: { db: env.db, principal, requestId } };
  } catch {
    return { ok: false, response: apiError(requestId,503,"UNAVAILABLE","Service unavailable") };
  }
}

export function mutationHeadersAllowed(request: Request, origin = process.env.HUB_ORIGIN): boolean {
  return !!origin && request.headers.get("origin") === origin &&
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
}

export async function readApiBody(context: ApiContext, request: Request): Promise<ApiResult<unknown>> {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return { ok: false, response: apiError(context.requestId,parsed.status,
      parsed.status === 413 ? "BODY_TOO_LARGE" : "INVALID_JSON",
      parsed.status === 413 ? "Request body is too large" : "Invalid JSON body") };
  }
  return { ok: true, value: parsed.value };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every(key => allowed.includes(key));
}

export function isUuid(value: string | null): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function authorizeProduct(
  context: ApiContext,
  productId: string | null,
  action: HubAction,
  activeOnly = false,
): Promise<ApiResult<{ productId: string }>> {
  if (!isUuid(productId)) {
    return { ok: false, response: apiError(context.requestId,400,"INVALID_PRODUCT_ID","A valid productId is required") };
  }
  try {
    const [product] = await context.db`SELECT id,is_active FROM hub_product
      WHERE id=${productId} AND org_id=${context.principal.organizationId}`;
    // Same response for nonexistent and cross-organization product IDs.
    if (!product) return { ok: false, response: apiError(context.requestId,404,"NOT_FOUND","Resource not found") };
    if (activeOnly && !product.is_active) {
      return { ok: false, response: apiError(context.requestId,409,"PRODUCT_INACTIVE","Product is inactive") };
    }
    const decision = authorize(context.principal,action,{
      organizationId:context.principal.organizationId,productId,
    });
    if (!decision.allowed) {
      return { ok: false, response: apiError(context.requestId,403,"FORBIDDEN","Action is not permitted") };
    }
    return { ok: true, value: { productId } };
  } catch {
    return { ok: false, response: apiError(context.requestId,503,"UNAVAILABLE","Service unavailable") };
  }
}

export function invalidInput(context: ApiContext, message = "Request validation failed") {
  return apiError(context.requestId,400,"INVALID_INPUT",message);
}


export async function authorizeWorkItem(
  context: ApiContext,
  workItemId: string | null,
  action: HubAction,
): Promise<ApiResult<{
  workItemId:string; productId:string; requestId:string;
  assignedToUserId:string|null; implementedByUserId:string|null;
}>> {
  if (!isUuid(workItemId)) return {ok:false,response:apiError(context.requestId,400,"INVALID_WORK_ITEM_ID","A valid workItemId is required")};
  try {
    const [item]=await context.db`SELECT id,org_id,product_id,request_id,assignee_id,implementer_id
      FROM hub_work_item WHERE id=${workItemId} AND org_id=${context.principal.organizationId}`;
    if (!item) return {ok:false,response:apiError(context.requestId,404,"NOT_FOUND","Resource not found")};
    const [product]=await context.db`SELECT id FROM hub_product
      WHERE id=${item.product_id} AND org_id=${context.principal.organizationId}`;
    if (!product) return {ok:false,response:apiError(context.requestId,404,"NOT_FOUND","Resource not found")};
    // Evaluate the action once with the complete work-item assignment context.
    // Calling authorizeProduct first would incorrectly deny reviewer and assigned-implementer
    // actions because those policies require workItemId/implementerId to be present.
    const decision=authorize(context.principal,action,{
      organizationId:context.principal.organizationId,productId:item.product_id,workItemId:item.id,
      assignedToUserId:item.assignee_id,implementedByUserId:item.implementer_id,
    });
    if (!decision.allowed) return {ok:false,response:apiError(context.requestId,403,"FORBIDDEN","Action is not permitted")};
    return {ok:true,value:{workItemId:item.id,productId:item.product_id,requestId:item.request_id,
      assignedToUserId:item.assignee_id,implementedByUserId:item.implementer_id}};
  } catch {
    return {ok:false,response:apiError(context.requestId,503,"UNAVAILABLE","Service unavailable")};
  }
}
