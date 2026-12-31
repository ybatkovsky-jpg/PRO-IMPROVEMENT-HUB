import { describe, expect, it } from "vitest";
import { authorize, type HubPrincipal } from "./authorization";

const context = {
  organizationId: "org-a",
  productId: "product-a",
};

function principal(
  role: "owner" | "analyst" | "implementer" | "reviewer" | "contributor",
  overrides: Partial<HubPrincipal> = {},
): HubPrincipal {
  if (role === "owner") {
    return {
      userId: "user-1",
      organizationId: "org-a",
      organizationRole: "owner",
      productGrants: [],
      ...overrides,
    };
  }

  return {
    userId: "user-1",
    organizationId: "org-a",
    productGrants: [{ productId: "product-a", role }],
    ...overrides,
  };
}

describe("authorize", () => {
  it("denies cross-organization access before evaluating roles", () => {
    const result = authorize(principal("owner"), "product:read", {
      ...context,
      organizationId: "org-b",
    });
    expect(result).toEqual({ allowed: false, reasonCode: "ORGANIZATION_MISMATCH" });
  });

  it("denies access to products without an explicit grant", () => {
    const result = authorize(principal("contributor"), "product:read", {
      ...context,
      productId: "product-b",
    });
    expect(result).toEqual({ allowed: false, reasonCode: "PRODUCT_ACCESS_REQUIRED" });
  });

  it("allows contributors to submit feedback but not draft requirements", () => {
    expect(authorize(principal("contributor"), "feedback:create", context).allowed).toBe(true);
    expect(authorize(principal("contributor"), "request:draft", context)).toEqual({
      allowed: false,
      reasonCode: "ROLE_NOT_PERMITTED",
    });
  });

  it("allows analysts to draft requests but not approve them", () => {
    expect(authorize(principal("analyst"), "request:draft", context).allowed).toBe(true);
    expect(authorize(principal("analyst"), "request:approve", context)).toEqual({
      allowed: false,
      reasonCode: "OWNER_ROLE_REQUIRED",
    });
  });

  it("requires implementers to be assigned to the exact work item", () => {
    const actor = principal("implementer", {
      productGrants: [{
        productId: "product-a",
        role: "implementer",
        assignedWorkItemIds: ["work-1"],
      }],
    });
    expect(authorize(actor, "work:update", {
      ...context,
      workItemId: "work-1",
      assignedToUserId: "user-1",
    }).allowed).toBe(true);
    expect(authorize(actor, "work:update", {
      ...context,
      workItemId: "work-2",
      assignedToUserId: "user-1",
    })).toEqual({ allowed: false, reasonCode: "WORK_ITEM_NOT_ASSIGNED" });
  });

  it("prevents an implementer from reviewing their own work", () => {
    const actor = principal("reviewer");
    expect(authorize(actor, "review:record", {
      ...context,
      implementedByUserId: "user-1",
    })).toEqual({ allowed: false, reasonCode: "SELF_REVIEW_FORBIDDEN" });
  });

  it("allows an independent reviewer and an owner to accept work", () => {
    expect(authorize(principal("reviewer"), "review:record", {
      ...context,
      implementedByUserId: "user-2",
    }).allowed).toBe(true);
    expect(authorize(principal("owner"), "owner:accept", { ...context, implementedByUserId: "user-2" }).allowed).toBe(true);
  });

  it("rejects unknown runtime actions even for owners", () => {
    expect(authorize(principal("owner"), "unknown" as never, context).allowed).toBe(false);
  });

  for (const action of ["owner:accept", "review:record"] as const) {
    it(`requires a known independent implementer for ${action}`, () => {
      for (const implementedByUserId of [undefined, " ", "user-1", " user-1 "]) {
        expect(authorize(principal("owner"), action, { ...context, implementedByUserId }).allowed).toBe(false);
      }
    });
  }

  it("rejects incomplete review context", () => {
    expect(authorize(principal("reviewer"), "review:record", context).reasonCode).toBe("IMPLEMENTER_REQUIRED");
  });

  it("denies owner-only actions to product-level roles", () => {
    expect(authorize(principal("reviewer"), "profile:manage", context)).toEqual({
      allowed: false,
      reasonCode: "OWNER_ROLE_REQUIRED",
    });
  });
  it("allows only owners and reviewers to read scoped audit events", () => {
    expect(authorize(principal("owner"), "audit:read", context).allowed).toBe(true);
    expect(authorize(principal("reviewer"), "audit:read", context).allowed).toBe(true);
    for (const role of ["analyst","implementer","contributor"] as const) {
      expect(authorize(principal(role), "audit:read", context)).toEqual({
        allowed:false,reasonCode:"ROLE_NOT_PERMITTED",
      });
    }
  });

  it("denies by default for unknown or missing product grants", () => {
    const actor = principal("analyst", { productGrants: [] });
    expect(authorize(actor, "repository:read", context)).toEqual({
      allowed: false,
      reasonCode: "PRODUCT_ACCESS_REQUIRED",
    });
  });
});
