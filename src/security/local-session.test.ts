import { ownerPanel } from "./owner";
import { activate, unseal } from "./access";
import { createHash } from "node:crypto";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hash } from "@node-rs/argon2";
import { Secret, TOTP } from "otpauth";
import postgres from "postgres";
import { NextRequest } from "next/server";
import { sessionHttp } from "./session-http";
import { afterAll, afterEach, beforeEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LocalSessions } from "./local-session";

const url = process.env.HUB_TEST_DATABASE_URL;
describe.skipIf(!url)("local sessions on disposable PostgreSQL", () => {
  const schema = "test_" + randomBytes(8).toString("hex");
  const db = postgres(url ?? "postgres://localhost/hub_test", { max: 1 });
  const org = randomUUID();
  const otp = new TOTP({ secret: new Secret() });
  const auth = new LocalSessions(db, randomBytes(32), () => otp.secret.base32);
  const password = randomUUID();
  let digest: string;

  beforeEach(() => {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  beforeAll(async () => {
    await db`CREATE SCHEMA ${db(schema)}`;
    await db`SET search_path TO ${db(schema)}`;
    await db.unsafe(await readFile("db/001-local-auth.sql", "utf8"));
    await db.unsafe(await readFile("db/002-access.sql", "utf8"));
    await db.unsafe(await readFile("db/003-owner.sql", "utf8"));
    digest = await hash(password);
  });

  afterAll(async () => {
    try { await db`DROP SCHEMA IF EXISTS ${db(schema)} CASCADE`; }
    finally { await db.end(); }
  });

  async function account() {
    const login = randomUUID();
    await db`INSERT INTO hub_account (id, login, password_hash) VALUES (${login}, ${login}, ${digest})`;
    await db`INSERT INTO hub_membership VALUES (${login}, ${org}, true)`;
    return login;
  }

  async function enter(login: string) {
    const token = await auth.login(login, password, org, otp.generate());
    expect(token).toBeTruthy();
    return token!;
  }

  const key = randomBytes(32);
  async function pending(expired = false) {
    const id = await account();
    const token = randomBytes(32).toString("base64url");
    const fingerprint = createHash("sha256").update(token).digest("hex");
    await db`INSERT INTO hub_activation(account_id, org_id, version, digest, expires_at)
      VALUES (${id},${org},1,${fingerprint},now()+${expired ? "-1 minute" : "15 minutes"}::interval)`;
    return { id, token, action: "start" };
  }

  it("rejects expired activation and blocks old credentials during recovery", async () => {
    const request = await pending(true);
    expect(await activate(db, key, request)).toBeNull();
    expect(await auth.login(request.id, password, org, otp.generate())).toBeNull();
  });

  it("rejects activation after account disable and re-enable", async () => {
    const request = await pending();
    await db`UPDATE hub_account SET disabled=true WHERE id=${request.id}`;
    await db`UPDATE hub_account SET disabled=false WHERE id=${request.id}`;
    expect(await activate(db, key, request)).toBeNull();
  });

  it("binds MFA to the account, consumes both tickets and rejects code reuse", async () => {
    const request = await pending();
    const setup = await activate(db, key, request);
    if (!setup || !("secret" in setup) || !setup.secret) throw Error("No enrollment");
    expect(await activate(db, key, request)).toBeNull();
    const code = new TOTP({ secret: setup.secret }).generate();
    const form = { action: "finish", token: setup.ticket, password, code };
    expect(await activate(db, key, { ...form, password: "short" })).toBeNull();
    expect(await activate(db, key, { ...form, code: code === "000000" ? "000001" : "000000" })).toBeNull();
    expect(await activate(db, key, form)).toEqual({ ok: true });
    expect(await activate(db, key, form)).toBeNull();
    const [row] = await db`SELECT totp_box FROM hub_account WHERE id=${request.id}`;
    await expect(unseal(randomUUID(), row.totp_box, key)).rejects.toThrow();
    const active = new LocalSessions(db, randomBytes(32), (id, box) => unseal(id, box!, key));
    expect(await active.login(request.id, password, org, code)).toBeNull();
  });

  async function panelFixture() {
    const owner = await account();
    const sid = (await auth.sessionId(await enter(owner)))!;
    const target = await account();
    await db`UPDATE hub_membership SET is_owner=false WHERE account_id=${target}`;
    const product = randomUUID();
    await db`INSERT INTO hub_product VALUES (${org},${product},'test')`;
    return { sid, owner, target, product };
  }

  it("denies foreign users, foreign products, owner edits and privilege escalation", async () => {
    const {sid, owner, target, product} = await panelFixture();
    const stranger = await account();
    const foreign = randomUUID();
    await db`UPDATE hub_membership SET org_id=${foreign},is_owner=false WHERE account_id=${stranger}`;
    const other = randomUUID();
    await db`INSERT INTO hub_product VALUES (${foreign},${other},'foreign')`;
    const cmd = {action:"role",target,product,role:"analyst"};
    for (const patch of [{target:owner},{target:stranger},{product:other},{role:"owner"}]) {
      expect(await ownerPanel(db,sid,{...cmd,...patch})).toBeNull();
    }
    const panel = await ownerPanel(db,sid);
    expect(JSON.stringify(panel)).not.toContain(stranger);
    expect(JSON.stringify(panel)).not.toContain(sid);
    expect(panel?.events.filter(e=>e.actor===owner)).toHaveLength(0);
  });

  it("updates live grants and revokes only the matched session", async () => {
    const {sid,target,product} = await panelFixture();
    const token = await enter(target);
    const panel = await ownerPanel(db,sid,{action:"role",target,product,role:"reviewer"});
    expect((await auth.resolve(token))?.productGrants[0].role).toBe("reviewer");
    const ref = panel?.sessions.find(s=>s.account_id===target)?.public_ref;
    const cmd = {action:"revoke",target,ref};
    expect(await ownerPanel(db,sid,{...cmd,target:randomUUID()})).toBeNull();
    expect((await ownerPanel(db,sid,cmd))?.events[0].action).toBe("revoke");
    expect(await auth.resolve(token)).toBeNull();
    expect(await ownerPanel(db,sid,cmd)).toBeNull();
  });

  it("rechecks the actor role on every call", async () => {
    const {sid,owner} = await panelFixture();
    expect(await ownerPanel(db,sid)).toBeTruthy();
    await db`UPDATE hub_membership SET is_owner=false WHERE account_id=${owner}`;
    expect(await ownerPanel(db,sid)).toBeNull();
  });

  it("denies wrong password, missing MFA and unrelated organizations", async () => {
    const login = await account();
    expect(await auth.login(login, "bad", org, otp.generate())).toBeNull();
    expect(await auth.login(login, password, org, "")).toBeNull();
    expect(await auth.login(login, password, randomUUID(), otp.generate())).toBeNull();
  });

  it("issues only one session for concurrent use of the same code", async () => {
    const login = await account();
    const code = otp.generate();
    const results = await Promise.all([1, 2].map(() => auth.login(login, password, org, code)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("rechecks grants and rejects tampering and logout replay", async () => {
    const login = await account();
    const token = await enter(login);
    expect(await auth.resolve(token)).toMatchObject({ userId: login, organizationRole: "owner" });
    expect(await auth.resolve("x" + token)).toBeNull();
    await db`UPDATE hub_membership SET is_owner = false WHERE account_id = ${login}`;
    await db`INSERT INTO hub_grant VALUES (${login}, ${org}, gen_random_uuid(), 'analyst')`;
    const actor = await auth.resolve(token);
    expect(actor?.organizationRole).toBeUndefined();
    expect(actor?.productGrants[0].role).toBe("analyst");
    await auth.logout(token);
    expect(await auth.resolve(token)).toBeNull();
  });

  it("checks Origin, ignores claimed roles, sets a secure cookie and invalidates it", async () => {
    const login = await account();
    const origin = "https://hub.example.test";
    const body = JSON.stringify({ login, password, code: otp.generate(), organizationId: org,
      userId: "forged", productGrants: [{ role: "analyst" }] });
    function request(method: string, cookie = "", source = origin) {
      return sessionHttp(new NextRequest(origin + "/api/session", {
        method, headers: { origin: source, cookie, "content-type": "application/json" },
        ...(method === "POST" ? { body } : {}),
      }), () => auth, origin);
    }
    expect((await request("POST", "", "https://other.example.test")).status).toBe(403);
    const response = await request("POST");
    expect(response.status).toBe(200);
    const header = response.headers.get("set-cookie")!;
    expect(header).toMatch(/^__Host-hub=/);
    for (const flag of ["HttpOnly", "Secure", "SameSite=strict", "Path=/"]) {
      expect(header.toLowerCase()).toContain(flag.toLowerCase());
    }
    const cookie = header.split(";")[0];
    const current = await request("GET", cookie);
    expect(current.headers.get("cache-control")).toBe("no-store");
    expect(await current.json()).toMatchObject({ userId: login, productGrants: [] });
    expect((await request("DELETE", cookie, "https://other.example.test")).status).toBe(403);
    expect((await request("DELETE", cookie)).status).toBe(200);
    expect((await request("GET", cookie)).status).toBe(401);
  });

  it("locks the account after five wrong passwords", async () => {
    const login = await account();
    for (let i = 0; i < 5; i++) await auth.login(login, "wrong", org, otp.generate());
    expect(await auth.login(login, password, org, otp.generate())).toBeNull();
  });

  for (const reason of ["expiry", "disable", "membership", "password"]) {
    it("revokes on " + reason, async () => {
      const login = await account();
      const token = await enter(login);
      expect(await auth.resolve(token)).toBeTruthy();
      if (reason === "expiry") await db`UPDATE hub_session SET expires_at = now() WHERE account_id = ${login}`;
      if (reason === "disable") {
        await db`UPDATE hub_account SET disabled = true WHERE id = ${login}`;
        await db`UPDATE hub_account SET disabled = false WHERE id = ${login}`;
      }
      if (reason === "membership") await db`DELETE FROM hub_membership WHERE account_id = ${login}`;
      if (reason === "password") await db`UPDATE hub_account SET password_hash = 'changed' WHERE id = ${login}`;
      expect(await auth.resolve(token)).toBeNull();
    });
  }
});
