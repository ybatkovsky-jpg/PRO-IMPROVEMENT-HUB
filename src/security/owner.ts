import type { Sql } from "postgres";

const id = (v: unknown): v is string => typeof v === "string" &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);

export async function ownerPanel(db: Sql, sid: string, command?: Record<string, unknown>) {
  return db.begin(async tx => {
    const [actor] = await tx`SELECT s.account_id, s.org_id FROM hub_session s
      JOIN hub_account a ON a.id=s.account_id
      JOIN hub_membership m USING(account_id,org_id)
      WHERE s.id=${sid} AND s.mfa AND s.expires_at>clock_timestamp()
      AND a.auth_version=s.version AND NOT a.disabled AND m.is_owner
      FOR SHARE OF s,a,m`;
    if (!actor) return null;
    const org = actor.org_id;
    if (command) {
      const { action, target, product, role, ref } = command;
      if (!id(target) || target === actor.account_id) return null;
      const [member] = await tx`SELECT account_id FROM hub_membership
        WHERE org_id=${org} AND account_id=${target} AND NOT is_owner FOR UPDATE`;
      if (!member) return null;
      if (action === "role" && id(product) && typeof role === "string" &&
          ["analyst","implementer","reviewer","contributor","none"].includes(role)) {
        const [item] = await tx`SELECT id FROM hub_product WHERE org_id=${org} AND id=${product} FOR SHARE`;
        if (!item) return null;
        const [old] = await tx`SELECT role FROM hub_grant WHERE org_id=${org}
          AND account_id=${target} AND product_id=${product} FOR UPDATE`;
        if ((old?.role ?? "none") === role) return null;
        if (role === "none") {
          await tx`DELETE FROM hub_grant WHERE org_id=${org} AND account_id=${target} AND product_id=${product}`;
        } else {
          await tx`INSERT INTO hub_grant(account_id,org_id,product_id,role)
            VALUES (${target},${org},${product},${role})
            ON CONFLICT(account_id,org_id,product_id) DO UPDATE SET role=excluded.role`;
        }
        await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,product_id,previous_role,next_role)
          VALUES (${org},${actor.account_id},${target},'role',${product},${old?.role ?? null},${role === "none" ? null : role})`;
      } else if (action === "revoke" && id(ref)) {
        const deleted = await tx`DELETE FROM hub_session WHERE org_id=${org} AND account_id=${target}
          AND public_ref=${ref} AND expires_at>clock_timestamp() RETURNING public_ref`;
        if (!deleted.length) return null;
        await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,session_ref)
          VALUES (${org},${actor.account_id},${target},'revoke',${ref})`;
      } else return null;
    }

    const users = await tx`SELECT a.id,a.login,m.is_owner,a.disabled,
      EXISTS(SELECT 1 FROM hub_activation b WHERE b.account_id=a.id AND b.org_id=m.org_id) AS pending
      FROM hub_membership m JOIN hub_account a ON a.id=m.account_id
      WHERE m.org_id=${org} ORDER BY a.login`;
    const products = await tx`SELECT id,name FROM hub_product WHERE org_id=${org} ORDER BY name`;
    const grants = await tx`SELECT account_id,product_id,role FROM hub_grant WHERE org_id=${org}`;
    const sessions = await tx`SELECT s.account_id,s.public_ref,s.expires_at FROM hub_session s
      JOIN hub_account a ON a.id=s.account_id WHERE s.org_id=${org} AND s.mfa
      AND s.version=a.auth_version AND NOT a.disabled AND s.expires_at>clock_timestamp() ORDER BY s.expires_at DESC`;
    const events = await tx`SELECT id,happened_at,actor,target,action,product_id,previous_role,next_role,session_ref
      FROM hub_owner_event WHERE org_id=${org} ORDER BY id DESC LIMIT 50`;
    return { org, users, products, grants, sessions, events };
  });
}
