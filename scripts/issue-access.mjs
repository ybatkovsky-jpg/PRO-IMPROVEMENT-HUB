import { randomUUID, randomBytes, createHash } from "node:crypto";
import { hash } from "@node-rs/argon2";
import postgres from "postgres";
import { verifyOperatorTarget } from "./operator-preflight.mjs";

export async function issue(db, mode, login, org) {
  const bootstrap = mode === "bootstrap";
  const name = bootstrap ? org?.trim() : null;
  if (bootstrap && (!name || name.length < 2 || name.length > 120)) throw Error("Invalid organization name");
  if (bootstrap) org = randomUUID();
  if (!["bootstrap", "invite", "recover"].includes(mode) || !/^[a-z0-9._@+-]{2,100}$/.test(login ?? "") || !org)
    throw Error("Expected bootstrap login name or invite|recover login organization-uuid");
  const token = randomBytes(32).toString("base64url");
  const digest = createHash("sha256").update(token).digest("hex");
  await db.begin(async tx => {
    if (bootstrap) await tx`INSERT INTO hub_organization(id,name) VALUES (${org},${name})`;
    if (bootstrap || mode === "invite") {
      const placeholder = await hash(randomBytes(32));
      const [row] = await tx`INSERT INTO hub_account(login,password_hash)
        VALUES (${login},${placeholder}) RETURNING id`;
      await tx`INSERT INTO hub_membership(account_id,org_id,is_owner) VALUES (${row.id},${org},${bootstrap})`;
    }
    const [user] = await tx`UPDATE hub_account a SET auth_version=auth_version+1
      WHERE login=${login} AND NOT disabled AND EXISTS
        (SELECT 1 FROM hub_membership WHERE account_id=a.id AND org_id=${org})
      RETURNING id,auth_version`;
    if (!user) throw Error("No eligible account");
    await tx`DELETE FROM hub_activation WHERE account_id=${user.id}`;
    await tx`INSERT INTO hub_activation(account_id,org_id,version,digest,expires_at,purpose)
      VALUES (${user.id},${org},${user.auth_version},${digest},now()+interval '15 minutes',${mode})`;
    await tx`INSERT INTO hub_operator_event(org_id,account_id,action) VALUES (${org},${user.id},${mode})`;
  });
  return bootstrap ? { organizationId: org, token } : token;
}

if (process.argv[1]?.endsWith("/issue-access.mjs")) {
  if (!process.env.DATABASE_URL || !process.stdout.isTTY) throw Error("Use an interactive terminal with DATABASE_URL");
  const db = postgres(process.env.DATABASE_URL);
  try {
    const [target] = await db`SELECT current_database() AS database, r.rolsuper AS superuser,
      pg_is_in_recovery() AS recovery,
      (has_table_privilege(current_user,'hub_operator_event','INSERT')
       AND has_table_privilege(current_user,'hub_organization','INSERT')
       AND has_table_privilege(current_user,'hub_account','INSERT,UPDATE')
       AND has_table_privilege(current_user,'hub_membership','INSERT')
       AND has_table_privilege(current_user,'hub_activation','INSERT,DELETE')) AS can_execute
      FROM pg_roles r WHERE r.rolname=current_user`;
    verifyOperatorTarget(target,process.env);
    const result = await issue(db, ...process.argv.slice(2));
    process.stdout.write((typeof result === "string" ? result : JSON.stringify(result)) + "\\n");
  } finally { await db.end(); }
}
