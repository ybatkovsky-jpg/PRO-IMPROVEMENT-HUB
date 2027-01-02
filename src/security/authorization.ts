export type HubRole =
  | "owner"
  | "analyst"
  | "implementer"
  | "reviewer"
  | "contributor";

export type HubAction =
  | "product:read"
  | "feedback:create"
  | "feedback:annotate"
  | "request:draft"
  | "request:approve"
  | "work:create"
  | "work:update"
  | "evidence:attach"
  | "review:record"
  | "owner:accept"
  | "audit:read"
  | "profile:manage"
  | "repository:read";

export interface ProductGrant {
  productId: string;
  role: Exclude<HubRole, "owner">;
  assignedWorkItemIds?: readonly string[];
}

export interface HubPrincipal {
  userId: string;
  organizationId: string;
  organizationRole?: "owner";
  productGrants: readonly ProductGrant[];
}

export interface AuthorizationContext {
  organizationId: string;
  productId: string;
  workItemId?: string;
  assignedToUserId?: string;
  implementedByUserId?: string;
}

export type DenialCode =
  | "ORGANIZATION_MISMATCH"
  | "PRODUCT_ACCESS_REQUIRED"
  | "ROLE_NOT_PERMITTED"
  | "WORK_ITEM_NOT_ASSIGNED"
  | "IMPLEMENTER_REQUIRED"
  | "SELF_REVIEW_FORBIDDEN"
  | "OWNER_ROLE_REQUIRED";

export type AuthorizationDecision =
  | { allowed: true; reasonCode: "ALLOWED" }
  | { allowed: false; reasonCode: DenialCode };

const ROLE_ACTIONS: Record<Exclude<HubRole, "owner">, readonly HubAction[]> = {
  analyst: [
    "product:read",
    "feedback:create",
    "feedback:annotate",
    "request:draft",
    "repository:read",
  ],
  implementer: [
    "product:read",
    "feedback:create",
    "feedback:annotate",
    "work:update",
    "evidence:attach",
    "repository:read",
  ],
  reviewer: [
    "product:read",
    "feedback:create",
    "feedback:annotate",
    "evidence:attach",
    "review:record",
    "audit:read",
    "repository:read",
  ],
  contributor: [
    "product:read",
    "feedback:create",
    "repository:read",
  ],
};

const OWNER_ACTIONS: readonly HubAction[] = [
  "product:read",
  "feedback:create",
  "feedback:annotate",
  "request:draft",
  "request:approve",
  "work:create",
  "work:update",
  "evidence:attach",
  "review:record",
  "owner:accept",
  "audit:read",
  "profile:manage",
  "repository:read",
];

function deny(reasonCode: DenialCode): AuthorizationDecision {
  return { allowed: false, reasonCode };
}

/**
 * Pure policy function. The principal must come from a verified server-side
 * session/membership lookup; never construct it from request body fields.
 */
export function authorize(
  principal: HubPrincipal,
  action: HubAction,
  context: AuthorizationContext,
): AuthorizationDecision {
  if (principal.organizationId !== context.organizationId) {
    return deny("ORGANIZATION_MISMATCH");
  }

  if (!OWNER_ACTIONS.includes(action)) return deny("ROLE_NOT_PERMITTED");

  const isOrgOwner = principal.organizationRole === "owner";
  const grant = principal.productGrants.find(
    (item) => item.productId === context.productId,
  );

  if (!isOrgOwner && !grant) {
    return deny("PRODUCT_ACCESS_REQUIRED");
  }

  if (!isOrgOwner && ["owner:accept", "profile:manage", "request:approve", "work:create"].includes(action)) {
    return deny("OWNER_ROLE_REQUIRED");
  }

  if (action === "review:record" || action === "owner:accept") {
    const implementer = context.implementedByUserId?.trim();
    if (!implementer) return deny("IMPLEMENTER_REQUIRED");
    if (implementer === principal.userId) return deny("SELF_REVIEW_FORBIDDEN");
  }

  if (isOrgOwner) return { allowed: true, reasonCode: "ALLOWED" };

  if (!grant || !Object.hasOwn(ROLE_ACTIONS, grant.role) || !ROLE_ACTIONS[grant.role].includes(action)) {
    return deny("ROLE_NOT_PERMITTED");
  }

  if (action === "work:update" || action === "evidence:attach") {
    if (grant.role === "implementer") {
      const isAssigned =
        context.workItemId !== undefined &&
        context.assignedToUserId === principal.userId &&
        (grant.assignedWorkItemIds === undefined ||
          grant.assignedWorkItemIds.includes(context.workItemId));
      if (!isAssigned) return deny("WORK_ITEM_NOT_ASSIGNED");
    }
  }

  return { allowed: true, reasonCode: "ALLOWED" };
}
