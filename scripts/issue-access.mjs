import { randomBytes, createHash } from "node:crypto";
import { hash } from "@node-rs/argon2";
import postgres from "postgres";

export async function issue(db, mode, login, org) {
  if (!["invite", "recover"].includes(mode) || !/^[a-z0-9._@+-]{2,100}$/.test(login ?? "") || !org)
    throw Error("Expected invite|recover login organization-uuid");
  const token = randomBytes(32).toString("base64url");
  const digest = createHash("sha256").update(token).digest("hex");
  await db.begin(async tx => {
    if (mode === "invite") {
      const placeholder = await hash(randomBytes(32));
      const [row] = await tx`INSERT INTO hub_account(login,password_hash)
        VALUES (${login},${placeholder}) RETURNING id`;
      await tx`INSERT INTO hub_membership(account_id,org_id) VALUES (${row.id},${org})`;
    }
    const [user] = await tx`UPDATE hub_account a SET auth_version=auth_version+1
      WHERE login=${login} AND NOT disabled AND EXISTS
        (SELECT 1 FROM hub_membership WHERE account_id=a.id AND org_id=${org})
      RETURNING id,auth_version`;
    if (!user) throw Error("No eligible account");
    await tx`DELETE FROM hub_activation WHERE account_id=${user.id}`;
    await tx`INSERT INTO hub_activation(account_id,org_id,version,digest,expires_at)
      VALUES (${user.id},${org},${user.auth_version},${digest},now()+interval '15 minutes')`;
  });
  return token;
}

if (process.argv[1]?.endsWith("/issue-access.mjs")) {
  if (!process.env.DATABASE_URL || !process.stdout.isTTY) throw Error("Use an interactive terminal with DATABASE_URL");
  const db = postgres(process.env.DATABASE_URL);
  try { process.stdout.write(await issue(db, ...process.argv.slice(2)) + "\n"); }
  finally { await db.end(); }
}
