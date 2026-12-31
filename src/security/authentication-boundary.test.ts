import { describe, expect, it, vi } from "vitest";
import {
  AuthenticationBoundary,
  AuthenticationBoundaryError,
  type IdentityProviderAdapter,
  type MembershipRepository,
  type UserIdentityLinkRepository,
} from "./authentication-boundary";

function setup(options?: {
  verified?: boolean;
  linkedUserId?: string | null;
  membership?: Awaited<ReturnType<MembershipRepository["getMembership"]>>;
}) {
  const identityProvider: IdentityProviderAdapter = {
    verifyAccessToken: vi.fn(async () =>
      options?.verified === false
        ? null
        : {
            issuer: "https://id.example.test",
            subject: "subject-123",
            authenticationMethods: ["pwd", "mfa"],
            emailVerified: true,
          },
    ),
  };
  const identityLinks: UserIdentityLinkRepository = {
    findInternalUserId: vi.fn(async () => options?.linkedUserId === null
      ? null
      : options?.linkedUserId ?? "internal-user-1"),
  };
  const memberships: MembershipRepository = {
    getMembership: vi.fn(async () => options?.membership === undefined
      ? {
          organizationRole: undefined,
          productGrants: [{ productId: "product-1", role: "analyst" as const }],
        }
      : options.membership),
  };
  return {
    boundary: new AuthenticationBoundary(identityProvider, identityLinks, memberships),
    identityProvider,
    identityLinks,
    memberships,
  };
}

describe("AuthenticationBoundary", () => {
  it("rejects empty credentials and organization identifiers", async () => {
    const { boundary } = setup();
    await expect(boundary.resolvePrincipal("", "org-1")).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(boundary.resolvePrincipal("token", " ")).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
  });

  it("rejects credentials that the provider adapter does not verify", async () => {
    const { boundary } = setup({ verified: false });
    await expect(boundary.resolvePrincipal("bad-token", "org-1")).rejects.toMatchObject({
      code: "INVALID_CREDENTIAL",
    });
  });

  it("rejects external identities that are not linked to an internal user", async () => {
    const { boundary } = setup({ linkedUserId: null });
    await expect(boundary.resolvePrincipal("valid-token", "org-1")).rejects.toMatchObject({
      code: "IDENTITY_NOT_LINKED",
    });
  });

  it("rejects users without membership in the requested organization", async () => {
    const { boundary } = setup({ membership: null });
    await expect(boundary.resolvePrincipal("valid-token", "org-1")).rejects.toMatchObject({
      code: "ORGANIZATION_MEMBERSHIP_REQUIRED",
    });
  });

  it("builds the principal exclusively from verified identity and server memberships", async () => {
    const { boundary, memberships } = setup({
      linkedUserId: "user-internal-9",
      membership: {
        organizationRole: "owner",
        productGrants: [{ productId: "product-1", role: "reviewer" }],
      },
    });

    const result = await boundary.resolvePrincipal("valid-token", "org-1");

    expect(result).toEqual({
      userId: "user-internal-9",
      organizationId: "org-1",
      organizationRole: "owner",
      productGrants: [{ productId: "product-1", role: "reviewer" }],
    });
    expect(memberships.getMembership).toHaveBeenCalledWith("user-internal-9", "org-1");
  });
});
