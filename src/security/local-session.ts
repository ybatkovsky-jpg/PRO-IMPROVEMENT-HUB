import { randomUUID } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { TOTP } from "otpauth";
import { SignJWT, jwtVerify } from "jose";
import type { Sql } from "postgres";
import type { HubPrincipal } from "./authorization";

const issuer = "hub-local";
const audience = "hub-web";
export const lifetime = 8 * 3600;
const dummy = () => hash(randomUUID());
let fallback: Promise<string> | undefined;

export class LocalSessions {
  constructor(
    private db: Sql,
    private key: Uint8Array,
    private secretFor: (id: string, box: string | null) => string | undefined | Promise<string | undefined>,
  ) {
    if (key.length < 32) throw new Error("Missing session key");
  }

  async login(login: string, password: string, org: string, code: string) {
    if (!login.trim() || login.length > 200 || !password || password.length > 512 ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(org) || !/^\d{6}$/.test(code)) return null;

    const [user] = await this.db`SELECT id, totp_box, password_hash, auth_version,
      locked_until > now() AS locked FROM hub_account
      WHERE login = ${login.trim().toLowerCase()} AND NOT disabled
      AND NOT EXISTS (SELECT 1 FROM hub_activation WHERE account_id=hub_account.id)`;
    if (user?.locked) return null;
    const valid = await verify(user?.password_hash ?? await (fallback ??= dummy()), password);
    if (!user) return null;
    const secret = valid ? await this.secretFor(user.id, user.totp_box) : undefined;
    const timestamp = Date.now();
    const step = Math.floor(timestamp / 30000);
    const verified = valid && secret && new TOTP({ secret, period: 30 })
      .validate({ token: code, timestamp, window: 0 }) === 0;
    if (!verified) {
      await this.db`UPDATE hub_account SET
        locked_until = CASE WHEN failures >= 4 THEN now() + interval '15 minutes' END,
        failures = (failures + 1) % 5
        WHERE id = ${user.id} AND auth_version = ${user.auth_version}
        AND (locked_until IS NULL OR locked_until <= now())`;
      return null;
    }

    const id = randomUUID();
    // Consume a time step once, including across simultaneous requests.
    const rows = await this.db`WITH accepted AS (
      UPDATE hub_account SET last_totp_step = ${step}, failures = 0, locked_until = NULL
      WHERE id = ${user.id} AND auth_version = ${user.auth_version} AND NOT disabled
        AND (last_totp_step IS NULL OR last_totp_step < ${step})
        AND (locked_until IS NULL OR locked_until <= now())
        AND EXISTS (SELECT 1 FROM hub_membership WHERE account_id = ${user.id} AND org_id = ${org})
      RETURNING id, auth_version
    ) INSERT INTO hub_session (id, account_id, org_id, version, mfa, expires_at)
      SELECT ${id}, id, ${org}, auth_version, true, now() + interval '8 hours'
      FROM accepted RETURNING id`;
    if (!rows.length) return null;
    return new SignJWT({}).setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(issuer).setAudience(audience).setJti(id).setIssuedAt()
      .setExpirationTime(Math.floor(timestamp / 1000) + lifetime).sign(this.key);
  }

  private async sessionId(token: string) {
    if (!token || token.length > 2048) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ["HS256"], issuer, audience, typ: "JWT",
        requiredClaims: ["jti", "exp", "iat"], maxTokenAge: lifetime,
      });
      return payload.jti ?? null;
    } catch {
      return null;
    }
  }

  async resolve(token: string): Promise<HubPrincipal | null> {
    const id = await this.sessionId(token);
    if (!id) return null;
    const rows = await this.db`SELECT s.account_id, s.org_id, m.is_owner, g.product_id, g.role
      FROM hub_session s JOIN hub_account a ON a.id = s.account_id
      JOIN hub_membership m USING (account_id, org_id)
      LEFT JOIN hub_grant g USING (account_id, org_id)
      WHERE s.id = ${id} AND s.expires_at > now() AND s.mfa
        AND NOT a.disabled AND a.auth_version = s.version`;
    if (!rows.length) return null;
    return {
      userId: rows[0].account_id,
      organizationId: rows[0].org_id,
      ...(rows[0].is_owner ? { organizationRole: "owner" as const } : {}),
      productGrants: rows.filter(r => r.product_id).map(r => ({ productId: r.product_id, role: r.role })),
    };
  }

  async logout(token: string) {
    const id = await this.sessionId(token);
    if (id) await this.db`DELETE FROM hub_session WHERE id = ${id}`;
  }
}
