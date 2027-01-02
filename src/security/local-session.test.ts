import { sourceTag, counted, proxyModeValid } from "./request-window";
import { ownerPanel } from "./owner";
import { activate, unseal } from "./access";
import { createHmac, createHash } from "node:crypto";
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

  beforeEach(() => { vi.spyOn(Date, "now").mockReturnValue(Date.now()); });
  afterEach(() => { vi.restoreAllMocks(); });

  beforeAll(async () => {
    await db`CREATE SCHEMA ${db(schema)}`;
    await db`SET search_path TO ${db(schema)}`;
    for (const migration of ["001-local-auth","002-access","003-owner","004-organization-admin","005-operations","006-guards","007-source","008-workflow","009-feedback-rate-limit","010-requests-api-rate-limit","011-work-items-api-rate-limit","012-audit-product-cursor","013-repository-bindings","014-repository-lifecycle"])
      await db.unsafe(await readFile("db/" + migration + ".sql", "utf8"));
    await db`INSERT INTO hub_organization(id,name) VALUES (${org},'Test organization')`;
    digest = await hash(password);
  });

  afterAll(async () => {
    try { await db`DROP SCHEMA IF EXISTS ${db(schema)} CASCADE`; }
    finally { await db.end(); }
  });

  it("counts denied requests and blocks excess work per route", async () => {
    let calls = 0;
    const run = async () => { calls++; return new Response(null,{status:403}); };
    await db`INSERT INTO hub_request_window(minute,route,attempts)
      SELECT date_trunc('minute',now()) + n * interval '1 minute','access',29 FROM generate_series(0,1) n`;
    expect((await counted(db,"access",run)).status).toBe(403);
    await db`UPDATE hub_request_window SET attempts=30 WHERE route='access'`;
    expect((await counted(db,"access",run)).status).toBe(429);
    expect(calls).toBe(1);
    expect((await counted(db,"login",run)).status).toBe(403);
    const [sum] = await db`SELECT sum(denied) AS total FROM hub_request_window WHERE route='access'`;
    expect(Number(sum.total)).toBe(2);
  });

  it("fails readiness closed when proxy mode is required but its key is missing or invalid", () => {
    const key = "a".repeat(64);
    expect(proxyModeValid(undefined,"true")).toBe(false);
    expect(proxyModeValid(undefined,"false")).toBe(true);
    expect(proxyModeValid(undefined,undefined)).toBe(true);
    expect(proxyModeValid(undefined,"unexpected")).toBe(false);
    expect(proxyModeValid(key,"true")).toBe(true);
    expect(proxyModeValid("bad","true")).toBe(false);
    expect(proxyModeValid(key,"true",key)).toBe(false);
  });

  it("checks source signature, scope and age", () => {
    const key = randomBytes(32).toString("hex");
    const tag = "c".repeat(64);
    const time = String(Math.floor(Date.now()/1000));
    const signature = createHmac("sha256",Buffer.from(key,"hex")).update("login."+time+"."+tag).digest("hex");
    const h = new Headers({"x-hub-source":tag,"x-hub-time":time,"x-hub-signature":signature});
    expect(sourceTag(h,"login",key)).toBe(tag);
    expect(sourceTag(h,"owner",key)).toBe(false);
    expect(sourceTag(new Headers(),"login",key)).toBe(false);
    vi.mocked(Date.now).mockReturnValue(Date.now()+31000);
    expect(sourceTag(h,"login",key)).toBe(false);
  });

  it("counts invalid proxy traffic globally and bounds denial-log writes", async () => {
    await db`DELETE FROM hub_denial`;
    await db`DELETE FROM hub_source_window`;
    await db`DELETE FROM hub_request_window`;
    const run = vi.fn(async () => new Response(null,{status:200}));
    for (let i=0;i<5;i++)
      expect((await counted(db,"login",run,false)).status).toBe(403);
    const tag = "d".repeat(64);
    for (let i=0;i<12;i++)
      expect((await counted(db,"login",run,tag)).status).toBe(i<10?200:429);
    expect(run).toHaveBeenCalledTimes(10);
    const rows = await db`SELECT reason,source_tag FROM hub_denial WHERE reason IN ('source_limit','proxy') ORDER BY id`;
    expect([...rows]).toEqual([
      {reason:"proxy",source_tag:null},
      {reason:"source_limit",source_tag:tag}
    ]);
    const [window] = await db`SELECT attempts,denied FROM hub_request_window WHERE route='login'`;
    expect(Number(window.attempts)).toBe(17);
    expect(Number(window.denied)).toBe(7);
  });

  it("protects recovery from membership deletion and cancellation across organizations", async () => {
    const actor = await account();
    const sid = (await auth.sessionId(await enter(actor)))!;
    const target = await account();
    const other = randomUUID();
    await db`UPDATE hub_membership SET is_owner=false WHERE account_id=${target}`;
    await db`INSERT INTO hub_organization(id,name) VALUES (${other},'Other')`;
    await db`INSERT INTO hub_membership VALUES (${target},${other},false)`;
    await db`INSERT INTO hub_activation(account_id,org_id,version,digest,expires_at)
      VALUES (${target},${org},1,${randomUUID()},now()+interval '1 minute')`;
    for (const action of ["invite_cancel","member_remove"])
      expect(await ownerPanel(db,sid,{action,target})).toBeNull();
    expect(await db`SELECT 1 FROM hub_membership WHERE account_id=${target}`).toHaveLength(2);
    expect(await auth.login(target,password,other,otp.generate())).toBeNull();
    expect(await ownerPanel(db,sid,{action:"invite",login:"x".repeat(101)})).toBeNull();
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
    await db`INSERT INTO hub_product(org_id,id,name) VALUES (${org},${product},${'test-' + product})`;
    return { sid, owner, target, product };
  }

  it("denies foreign users, foreign products, owner edits and privilege escalation", async () => {
    const {sid, owner, target, product} = await panelFixture();
    const stranger = await account();
    const foreign = randomUUID();
    await db`INSERT INTO hub_organization(id,name) VALUES (${foreign},'Foreign organization')`;
    await db`UPDATE hub_membership SET org_id=${foreign},is_owner=false WHERE account_id=${stranger}`;
    const other = randomUUID();
    await db`INSERT INTO hub_product(org_id,id,name) VALUES (${foreign},${other},'foreign')`;
    const cmd = {action:"role",target,product,role:"analyst"};
    for (const patch of [{target:owner},{target:stranger},{product:other},{role:"owner"}])
      expect(await ownerPanel(db,sid,{...cmd,...patch})).toBeNull();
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

  it("manages organization and product catalog with transactional audit", async () => {
    const {sid,target} = await panelFixture();
    const renamed = await ownerPanel(db,sid,{action:"org_update",name:"PRO Improvement"});
    expect(renamed?.organization.name).toBe("PRO Improvement");
    const created = await ownerPanel(db,sid,{action:"product_create",name:"PRO Climate"});
    const product = created?.products.find(p=>p.name==="PRO Climate");
    expect(product?.is_active).toBe(true);
    expect(await ownerPanel(db,sid,{action:"product_create",name:"pro climate"})).toBeNull();
    expect(await ownerPanel(db,sid,{action:"product_update",product:product?.id,name:"PRO Climate X"})).toMatchObject({
      products:expect.arrayContaining([expect.objectContaining({name:"PRO Climate X"})])
    });
    const archived = await ownerPanel(db,sid,{action:"product_archive",product:product?.id});
    expect(archived?.products.find(p=>p.id===product?.id)?.is_active).toBe(false);
    expect(await ownerPanel(db,sid,{action:"role",target,product:product?.id,role:"analyst"})).toBeNull();
    const restored = await ownerPanel(db,sid,{action:"product_activate",product:product?.id});
    expect(restored?.products.find(p=>p.id===product?.id)?.is_active).toBe(true);
    expect((await db`SELECT action FROM hub_owner_event WHERE org_id=${org}`).length).toBeGreaterThanOrEqual(5);
  });

  it("creates single-use scoped invitations and cancels pending invitations", async () => {
    const {sid} = await panelFixture();
    const result = await ownerPanel(db,sid,{action:"invite",login:"new.member@example.com"});
    expect(result?.invite?.login).toBe("new.member@example.com");
    const token = result!.invite!.token;
    expect(token).toHaveLength(43);
    const [account] = await db`SELECT id,auth_version FROM hub_account WHERE login='new.member@example.com'`;
    const [activation] = await db`SELECT digest,org_id FROM hub_activation WHERE account_id=${account.id}`;
    expect(activation.digest).toBe(createHash("sha256").update(token).digest("hex"));
    expect(activation.digest).not.toContain(token);
    expect((await db`SELECT * FROM hub_grant WHERE account_id=${account.id}`)).toHaveLength(0);
    const started = await activate(db,key,{action:"start",token});
    expect(started).toMatchObject({login:"new.member@example.com",organizationId:org});
    expect(await activate(db,key,{action:"start",token})).toBeNull();
    const another = await ownerPanel(db,sid,{action:"invite",login:"cancel.me"});
    const [pendingAccount] = await db`SELECT id FROM hub_account WHERE login='cancel.me'`;
    const cancelled = await ownerPanel(db,sid,{action:"invite_cancel",target:pendingAccount.id});
    expect(cancelled?.users.some(u=>u.id===pendingAccount.id)).toBe(false);
    expect(await db`SELECT id FROM hub_account WHERE id=${pendingAccount.id}`).toHaveLength(0);
    expect(another?.invite?.token).toHaveLength(43);
  });

  it("removes a member only from the current organization and revokes its sessions", async () => {
    const {sid,target} = await panelFixture();
    const otherOrg = randomUUID();
    await db`INSERT INTO hub_organization(id,name) VALUES (${otherOrg},'Second organization')`;
    await db`INSERT INTO hub_membership(account_id,org_id,is_owner) VALUES (${target},${otherOrg},false)`;
    const token = await enter(target);
    const removed = await ownerPanel(db,sid,{action:"member_remove",target});
    expect(removed?.users.some(u=>u.id===target)).toBe(false);
    expect(await auth.resolve(token)).toBeNull();
    expect(await db`SELECT id FROM hub_account WHERE id=${target}`).toHaveLength(1);
    expect(await db`SELECT org_id FROM hub_membership WHERE account_id=${target}`).toEqual([{org_id:otherOrg}]);
  });

  it("rechecks the actor role on every call", async () => {
    const {sid,owner} = await panelFixture();
    expect(await ownerPanel(db,sid)).toBeTruthy();
    await db`UPDATE hub_membership SET is_owner=false WHERE account_id=${owner}`;
    expect(await ownerPanel(db,sid)).toBeNull();
  });

  it("denies wrong password, missing MFA and unrelated organizations", async () => {
    const login = await account();
    expect(await auth.login(login,"bad",org,otp.generate())).toBeNull();
    expect(await auth.login(login,password,org,"")).toBeNull();
    expect(await auth.login(login,password,randomUUID(),otp.generate())).toBeNull();
  });

  it("issues only one session for concurrent use of the same code", async () => {
    const login = await account();
    const code = otp.generate();
    const results = await Promise.all([1,2].map(()=>auth.login(login,password,org,code)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("rechecks grants and rejects tampering and logout replay", async () => {
    const login = await account();
    const token = await enter(login);
    expect(await auth.resolve(token)).toMatchObject({userId:login,organizationRole:"owner"});
    expect(await auth.resolve("x"+token)).toBeNull();
    await db`UPDATE hub_membership SET is_owner=false WHERE account_id=${login}`;
    await db`INSERT INTO hub_grant VALUES (${login},${org},gen_random_uuid(),'analyst')`;
    const actor = await auth.resolve(token);
    expect(actor?.organizationRole).toBeUndefined();
    expect(actor?.productGrants[0].role).toBe("analyst");
    await auth.logout(token);
    expect(await auth.resolve(token)).toBeNull();
  });

  it("checks Origin, ignores claimed roles, sets a secure cookie and invalidates it", async () => {
    const login = await account();
    const origin = "https://hub.example.test";
    const body = JSON.stringify({login,password,code:otp.generate(),organizationId:org,userId:"forged",
      productGrants:[{role:"analyst"}]});
    function request(method:string,cookie="",source=origin) {
      return sessionHttp(new NextRequest(origin+"/api/session",{
        method,headers:{origin:source,cookie,"content-type":"application/json"},
        ...(method==="POST"?{body}:{})
      }),()=>auth,origin);
    }
    expect((await request("POST","","https://other.example.test")).status).toBe(403);
    const response=await request("POST");
    expect(response.status).toBe(200);
    const header=response.headers.get("set-cookie")!;
    expect(header).toMatch(/^__Host-hub=/);
    for(const flag of ["HttpOnly","Secure","SameSite=strict","Path=/"])
      expect(header.toLowerCase()).toContain(flag.toLowerCase());
    const cookie=header.split(";")[0];
    const current=await request("GET",cookie);
    expect(current.headers.get("cache-control")).toBe("no-store");
    expect(await current.json()).toMatchObject({userId:login,productGrants:[]});
    expect((await request("DELETE",cookie,"https://other.example.test")).status).toBe(403);
    expect((await request("DELETE",cookie)).status).toBe(200);
    expect((await request("GET",cookie)).status).toBe(401);
  });

  it("locks the account after five wrong passwords", async () => {
    const login=await account();
    for(let i=0;i<5;i++)await auth.login(login,"wrong",org,otp.generate());
    expect(await auth.login(login,password,org,otp.generate())).toBeNull();
  });

  for(const reason of ["expiry","disable","membership","password"]) {
    it("revokes on "+reason,async()=>{
      const login=await account();
      const token=await enter(login);
      expect(await auth.resolve(token)).toBeTruthy();
      if(reason==="expiry")await db`UPDATE hub_session SET expires_at=now() WHERE account_id=${login}`;
      if(reason==="disable"){await db`UPDATE hub_account SET disabled=true WHERE id=${login}`;await db`UPDATE hub_account SET disabled=false WHERE id=${login}`;}
      if(reason==="membership")await db`DELETE FROM hub_membership WHERE account_id=${login}`;
      if(reason==="password")await db`UPDATE hub_account SET password_hash='changed' WHERE id=${login}`;
      expect(await auth.resolve(token)).toBeNull();
    });
  }
});
