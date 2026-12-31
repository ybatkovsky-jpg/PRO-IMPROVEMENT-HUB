import type { HubPrincipal, ProductGrant } from "./authorization";

export interface VerifiedExternalIdentity {
  issuer: string;
  subject: string;
  authenticationMethods: readonly string[];
  emailVerified?: boolean;
}

/**
 * Adapter contract: implementations must validate token signature, issuer,
 * audience, expiry and relevant protocol claims before returning an identity.
 * Decoding an unsigned token is not verification.
 */
export interface IdentityProviderAdapter {
  verifyAccessToken(accessToken: string): Promise<VerifiedExternalIdentity | null>;
}

export interface UserIdentityLinkRepository {
  findInternalUserId(identity: Pick<VerifiedExternalIdentity, "issuer" | "subject">): Promise<string | null>;
}

export interface OrganizationMembershipSnapshot {
  organizationRole?: "owner";
  productGrants: readonly ProductGrant[];
}

export interface MembershipRepository {
  getMembership(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMembershipSnapshot | null>;
}

export type AuthenticationBoundaryErrorCode =
  | "INVALID_INPUT"
  | "INVALID_CREDENTIAL"
  | "IDENTITY_NOT_LINKED"
  | "ORGANIZATION_MEMBERSHIP_REQUIRED";

export class AuthenticationBoundaryError extends Error {
  constructor(public readonly code: AuthenticationBoundaryErrorCode) {
    super(code);
    this.name = "AuthenticationBoundaryError";
  }
}

/**
 * Resolves a trusted internal principal from a provider-verified identity and
 * server-side membership records. Never accepts user IDs, roles or grants
 * from browser-controlled request fields.
 */
export class AuthenticationBoundary {
  constructor(
    private readonly identityProvider: IdentityProviderAdapter,
    private readonly identityLinks: UserIdentityLinkRepository,
    private readonly memberships: MembershipRepository,
  ) {}

  async resolvePrincipal(
    accessToken: string,
    organizationId: string,
  ): Promise<HubPrincipal> {
    if (!accessToken.trim() || !organizationId.trim()) {
      throw new AuthenticationBoundaryError("INVALID_INPUT");
    }

    const externalIdentity = await this.identityProvider.verifyAccessToken(accessToken);
    if (
      !externalIdentity ||
      !externalIdentity.issuer.trim() ||
      !externalIdentity.subject.trim()
    ) {
      throw new AuthenticationBoundaryError("INVALID_CREDENTIAL");
    }

    const userId = await this.identityLinks.findInternalUserId({
      issuer: externalIdentity.issuer,
      subject: externalIdentity.subject,
    });
    if (!userId) {
      throw new AuthenticationBoundaryError("IDENTITY_NOT_LINKED");
    }

    const membership = await this.memberships.getMembership(userId, organizationId);
    if (!membership) {
      throw new AuthenticationBoundaryError("ORGANIZATION_MEMBERSHIP_REQUIRED");
    }

    return {
      userId,
      organizationId,
      ...(membership.organizationRole
        ? { organizationRole: membership.organizationRole }
        : {}),
      productGrants: [...membership.productGrants],
    };
  }
}
