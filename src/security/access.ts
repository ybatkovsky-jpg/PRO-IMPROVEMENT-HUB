import { createHash, randomBytes } from "node:crypto";
import { CompactEncrypt, compactDecrypt } from "jose";
import { Secret, TOTP } from "otpauth";
import { hash } from "@node-rs/argon2";
import type { Sql } from "postgres";

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function unseal(id: string, box: string, key: Buffer) {
  const { plaintext } = await compactDecrypt(box, key, {
    keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"],
  });
  const data = JSON.parse(Buffer.from(plaintext).toString());
  if (data.id !== id) throw Error("Account mismatch");
  return data.secret as string;
}

export async function activate(db: Sql, key: Buffer, body: Record<string, unknown>) {
  const { token, password, code, action } = body;
  if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null;
  return db.begin(async tx => {
    const [row] = await tx`SELECT a.id,a.login,b.pending_box,b.org_id FROM hub_account a
      JOIN hub_activation b ON a.id=b.account_id WHERE b.digest=${digest(token)}
      AND b.expires_at>clock_timestamp() AND b.version=a.auth_version AND NOT a.disabled
      FOR UPDATE OF a,b`;
    if (!row) return null;
    if (action === "start" && !row.pending_box) {
      const secret = new Secret({ size: 20 }).base32;
      const ticket = randomBytes(32).toString("base64url");
      const box = await new CompactEncrypt(Buffer.from(JSON.stringify({ id: row.id, secret })))
        .setProtectedHeader({ alg: "dir", enc: "A256GCM" }).encrypt(key);
      await tx`UPDATE hub_activation SET digest=${digest(ticket)},pending_box=${box}
        WHERE account_id=${row.id}`;
      return { secret, ticket, login: row.login, organizationId: row.org_id };
    }
    if (action !== "finish" || !row.pending_box || typeof password !== "string" ||
        password.trim().length < 15 || password.length > 512 || typeof code !== "string" ||
        !/^\d{6}$/.test(code)) return null;
    const secret = await unseal(row.id, row.pending_box, key);
    const timestamp = Date.now();
    if (new TOTP({ secret }).validate({ token: code, timestamp, window: 0 }) !== 0) return null;
    const passwordHash = await hash(password);
    await tx`UPDATE hub_account SET password_hash=${passwordHash},totp_box=${row.pending_box},
      failures=0,locked_until=NULL,last_totp_step=${Math.floor(timestamp / 30000)}
      WHERE id=${row.id}`;
    await tx`DELETE FROM hub_activation WHERE account_id=${row.id}`;
    return { ok: true };
  });
}
