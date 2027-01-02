import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import type { Sql } from "postgres";
import { parseRepositoryCommand } from "@/domain/repository-registry";

const id = (v: unknown): v is string => typeof v === "string" &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().length <= max ? v.trim() : "" : "";
const tokenDigest = (v: string) => createHash("sha256").update(v).digest("hex");

export async function ownerPanel(db: Sql, sid: string, command?: Record<string, unknown>) {
  const inviteToken = command?.action === "invite" ? randomBytes(32).toString("base64url") : null;
  return db.begin(async tx => {
    const [actor] = await tx`SELECT s.account_id, s.org_id FROM hub_session s
      JOIN hub_account a ON a.id=s.account_id
      JOIN hub_membership m USING(account_id,org_id)
      WHERE s.id=${sid} AND s.mfa AND s.expires_at>clock_timestamp()
      AND a.auth_version=s.version AND NOT a.disabled AND m.is_owner
      FOR SHARE OF s,a,m`;
    if (!actor) return null;
    const org = actor.org_id;
    let invite: { login: string; token: string } | null = null;

    if (command) {
      const { action } = command;
      if (action === "repository_confirm" || action === "repository_revoke") {
        const parsed = parseRepositoryCommand(command);
        if (!parsed) return null;
        const [product] = await tx`SELECT id FROM hub_product WHERE org_id=${org} AND id=${parsed.product} AND is_active FOR UPDATE`;
        if (!product) return null;
        const [previous] = await tx`SELECT version,status,owner,repository,allowed_branches FROM hub_repository_revision
          WHERE org_id=${org} AND product_id=${parsed.product} ORDER BY version DESC LIMIT 1`;
        if ((previous?.version ?? 0) !== parsed.expectedVersion) return null;
        if (parsed.action === "repository_revoke") {
          if (previous?.status !== "CONFIRMED") return null;
          await tx`INSERT INTO hub_repository_revision(org_id,product_id,version,status,allowed_branches,actor_id)
            VALUES (${org},${parsed.product},${parsed.expectedVersion+1},'REVOKED',ARRAY[]::text[],${actor.account_id})`;
        } else {
          await tx`INSERT INTO hub_repository_revision(org_id,product_id,version,status,owner,repository,allowed_branches,actor_id)
            VALUES (${org},${parsed.product},${parsed.expectedVersion+1},'CONFIRMED',${parsed.owner},${parsed.repository},
              ${parsed.allowedBranches}::text[],${actor.account_id})`;
        }
      } else if (action === "role" || action === "revoke") {
        const { target, product, role, ref } = command;
        if (!id(target) || target === actor.account_id) return null;
        const [member] = await tx`SELECT account_id FROM hub_membership
          WHERE org_id=${org} AND account_id=${target} AND NOT is_owner FOR UPDATE`;
        if (!member) return null;
        if (action === "role" && id(product) && typeof role === "string" &&
            ["analyst","implementer","reviewer","contributor","none"].includes(role)) {
          const [item] = await tx`SELECT id FROM hub_product WHERE org_id=${org}
            AND id=${product} AND is_active FOR SHARE`;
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
      } else if (action === "org_update") {
        const name = clean(command.name,120);
        if (name.length < 2) return null;
        const [old] = await tx`SELECT name FROM hub_organization WHERE id=${org} FOR UPDATE`;
        if (!old || old.name === name) return null;
        await tx`UPDATE hub_organization SET name=${name},updated_at=clock_timestamp() WHERE id=${org}`;
        await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,details)
          VALUES (${org},${actor.account_id},${actor.account_id},'org_update',
            jsonb_build_object('before',${old.name}::text,'after',${name}::text))`;
      } else if (action === "product_create") {
        const name = clean(command.name,80);
        if (name.length < 2) return null;
        const product = randomUUID();
        const [created] = await tx`INSERT INTO hub_product(org_id,id,name)
          VALUES (${org},${product},${name}) ON CONFLICT DO NOTHING RETURNING id`;
        if (!created) return null;
        await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,product_id,details)
          VALUES (${org},${actor.account_id},${actor.account_id},'product_create',${product},
            jsonb_build_object('name',${name}::text))`;
      } else if (action === "product_update" || action === "product_archive" || action === "product_activate") {
        const product = command.product;
        if (!id(product)) return null;
        const [old] = await tx`SELECT name,is_active FROM hub_product
          WHERE org_id=${org} AND id=${product} FOR UPDATE`;
        if (!old) return null;
        if (action === "product_update") {
          const name = clean(command.name,80);
          if (name.length < 2 || name === old.name) return null;
          const [duplicate] = await tx`SELECT id FROM hub_product WHERE org_id=${org}
            AND lower(trim(name))=lower(trim(${name})) AND id<>${product}`;
          if (duplicate) return null;
          await tx`UPDATE hub_product SET name=${name},updated_at=clock_timestamp()
            WHERE org_id=${org} AND id=${product}`;
          await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,product_id,details)
            VALUES (${org},${actor.account_id},${actor.account_id},'product_update',${product},
              jsonb_build_object('before',${old.name}::text,'after',${name}::text))`;
        } else {
          const active = action === "product_activate";
          if (old.is_active === active) return null;
          if (!active) {
            const [binding] = await tx`SELECT version,status FROM hub_repository_revision WHERE org_id=${org}
              AND product_id=${product} ORDER BY version DESC LIMIT 1`;
            if (binding?.status === "CONFIRMED") await tx`INSERT INTO hub_repository_revision
              (org_id,product_id,version,status,allowed_branches,actor_id)
              VALUES (${org},${product},${binding.version+1},'REVOKED',ARRAY[]::text[],${actor.account_id})`;
          }
          await tx`UPDATE hub_product SET is_active=${active},updated_at=clock_timestamp()
            WHERE org_id=${org} AND id=${product}`;
          if (!active) await tx`DELETE FROM hub_grant WHERE org_id=${org} AND product_id=${product}`;
          await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,product_id,details)
            VALUES (${org},${actor.account_id},${actor.account_id},${action},${product},
              jsonb_build_object('name',${old.name}::text))`;
        }
      } else if (action === "invite") {
        const login = clean(command.login,100).toLowerCase();
        if (!/^[a-z0-9._@+-]{2,100}$/.test(login) || !inviteToken) return null;
        const placeholderHash = await hash(randomBytes(32));
        const [created] = await tx`INSERT INTO hub_account(login,password_hash)
          VALUES (${login},${placeholderHash}) ON CONFLICT(login) DO NOTHING RETURNING id,auth_version`;
        if (!created) return null;
        await tx`INSERT INTO hub_membership(account_id,org_id,is_owner)
          VALUES (${created.id},${org},false)`;
        await tx`INSERT INTO hub_activation(account_id,org_id,version,digest,expires_at,purpose)
          VALUES (${created.id},${org},${created.auth_version},${tokenDigest(inviteToken)},clock_timestamp()+interval '15 minutes','invite')`;
        await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,details)
          VALUES (${org},${actor.account_id},${created.id},'invite',jsonb_build_object('login',${login}::text))`;
        invite = { login, token: inviteToken };
      } else if (action === "invite_cancel" || action === "member_remove") {
        const target = command.target;
        if (!id(target) || target === actor.account_id) return null;
        const [member] = await tx`SELECT m.account_id,m.is_owner,a.login,
          EXISTS(SELECT 1 FROM hub_activation x WHERE x.account_id=m.account_id AND x.org_id=m.org_id AND x.purpose='invite') AS pending
          FROM hub_membership m JOIN hub_account a ON a.id=m.account_id
          WHERE m.org_id=${org} AND m.account_id=${target} FOR UPDATE OF m,a`;
        if (!member || member.is_owner || (action === "invite_cancel" && !member.pending)) return null;
        const [protectedTicket] = await tx`SELECT 1 FROM hub_activation
          WHERE account_id=${target} AND org_id=${org} AND purpose<>'invite' FOR UPDATE`;
        if (protectedTicket) return null;
        await tx`INSERT INTO hub_owner_event(org_id,actor,target,action,details)
          VALUES (${org},${actor.account_id},${target},${action}::text,
            jsonb_build_object('login',${member.login}::text))`;
        await tx`DELETE FROM hub_membership WHERE org_id=${org} AND account_id=${target}`;
        await tx`DELETE FROM hub_account WHERE id=${target}
          AND NOT EXISTS (SELECT 1 FROM hub_membership WHERE account_id=${target})`;
      } else return null;
    }

    const [organization] = await tx`SELECT id,name FROM hub_organization WHERE id=${org}`;
    const users = await tx`SELECT a.id,a.login,m.is_owner,a.disabled,
      EXISTS(SELECT 1 FROM hub_activation b WHERE b.account_id=a.id AND b.org_id=m.org_id AND b.purpose='invite') AS pending,
      EXISTS(SELECT 1 FROM hub_activation b WHERE b.account_id=a.id AND b.org_id=m.org_id AND b.purpose<>'invite') AS protected_access
      FROM hub_membership m JOIN hub_account a ON a.id=m.account_id
      WHERE m.org_id=${org} ORDER BY a.login`;
    const products = await tx`SELECT id,name,is_active,updated_at FROM hub_product
      WHERE org_id=${org} ORDER BY name`;
    const grants = await tx`SELECT account_id,product_id,role FROM hub_grant WHERE org_id=${org}`;
    const sessions = await tx`SELECT s.account_id,s.public_ref,s.expires_at FROM hub_session s
      JOIN hub_account a ON a.id=s.account_id WHERE s.org_id=${org} AND s.mfa
      AND s.version=a.auth_version AND NOT a.disabled AND s.expires_at>clock_timestamp() ORDER BY s.expires_at DESC`;
    const events = await tx`SELECT e.id,e.happened_at,e.actor,e.target,e.action,e.product_id,
      e.previous_role,e.next_role,e.session_ref,e.details,
      aa.login AS actor_login,ta.login AS target_login
      FROM hub_owner_event e LEFT JOIN hub_account aa ON aa.id=e.actor
      LEFT JOIN hub_account ta ON ta.id=e.target
      WHERE e.org_id=${org} ORDER BY e.id DESC LIMIT 100`;
    const repositories = await tx`SELECT DISTINCT ON (product_id) product_id,version,status,owner,repository,
      allowed_branches,actor_id,confirmed_at FROM hub_repository_revision WHERE org_id=${org}
      ORDER BY product_id,version DESC`;
    return { org, organization, users, products, grants, sessions, events, invite, repositories };
  });
}
