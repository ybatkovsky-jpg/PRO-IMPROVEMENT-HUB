import postgres from "postgres";
import { CompactEncrypt, compactDecrypt } from "jose";
import { pathToFileURL } from "node:url";
import { verifyOperatorTarget } from "./operator-preflight.mjs";

export async function rotate(db, oldKey, nextKey, signing) {
  if (![oldKey,nextKey,signing].every(k => typeof k === "string" && /^[a-f0-9]{64}$/.test(k))
      || new Set([oldKey,nextKey,signing]).size !== 3) throw Error("Invalid keys");
  const source = Buffer.from(oldKey,"hex");
  const destination = Buffer.from(nextKey,"hex");
  async function rewrap(id, box) {
    const { plaintext } = await compactDecrypt(box,source,{
      keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:["A256GCM"],
    });
    const data = JSON.parse(Buffer.from(plaintext).toString());
    if (data.id !== id || !data.secret) throw Error("Invalid MFA record");
    return new CompactEncrypt(plaintext).setProtectedHeader({alg:"dir",enc:"A256GCM"}).encrypt(destination);
  }
  await db.begin(async tx => {
    await tx`LOCK TABLE hub_account,hub_activation,hub_session IN ACCESS EXCLUSIVE MODE`;
    for (const row of await tx`SELECT id,totp_box FROM hub_account WHERE totp_box IS NOT NULL`)
      await tx`UPDATE hub_account SET totp_box=${await rewrap(row.id,row.totp_box)} WHERE id=${row.id}`;
    for (const row of await tx`SELECT account_id,pending_box FROM hub_activation WHERE pending_box IS NOT NULL`)
      await tx`UPDATE hub_activation SET pending_box=${await rewrap(row.account_id,row.pending_box)}
        WHERE account_id=${row.account_id}`;
    await tx`DELETE FROM hub_session`;
    await tx`INSERT INTO hub_operator_event(action) VALUES ('rotate')`;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DATABASE_URL, HUB_MFA_KEY, HUB_NEXT_MFA_KEY, HUB_SESSION_KEY } = process.env;
  if (!DATABASE_URL || process.argv[2] !== "--offline" || !process.stdout.isTTY)
    throw Error("Stop service, use an interactive terminal and pass --offline");
  const db = postgres(DATABASE_URL);
  try {
    const [target] = await db`SELECT current_database() AS database, r.rolsuper AS superuser,
      pg_is_in_recovery() AS recovery,
      (has_table_privilege(current_user,'hub_operator_event','INSERT')
       AND has_table_privilege(current_user,'hub_account','UPDATE')
       AND has_table_privilege(current_user,'hub_activation','UPDATE')
       AND has_table_privilege(current_user,'hub_session','DELETE')) AS can_execute
      FROM pg_roles r WHERE r.rolname=current_user`;
    verifyOperatorTarget(target,process.env);
    await rotate(db,HUB_MFA_KEY,HUB_NEXT_MFA_KEY,HUB_SESSION_KEY);
  } finally { await db.end(); }
}
