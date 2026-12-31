import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:https";
import { randomBytes, randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import { chromium } from "playwright-core";
import postgres from "postgres";
import { TOTP } from "otpauth";
import next from "next";
import { exportHistory } from "./export-history.mjs";
import { rotate } from "./rotate-mfa.mjs";
import { issue } from "./issue-access.mjs";

const url = process.env.HUB_TEST_DATABASE_URL;
if (!url || new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/hub_test")
  throw Error("Disposable loopback hub_test required");
const origin = "https://127.0.0.1:3443";
const runtime = new URL(url);
runtime.username = "hub_ci_web";
runtime.password = "disposable";
Object.assign(process.env, {
  DATABASE_URL: runtime.href, HUB_ORIGIN: origin, HUB_SESSION_KEY: randomBytes(32).toString("hex"),
  HUB_MFA_KEY: randomBytes(32).toString("hex"),
});
const db = postgres(url, { max: 1 });
const app = next({ dev: false, hostname: "127.0.0.1", port: 3443 });
const login = "tester";
let org, restoreCredentials;
const dir = process.env.RUNNER_TEMP;
let browser, server;
async function freshCode(otp) {
  const ms = Date.now() % 30000;
  if (ms > 25000) await new Promise(resolve => setTimeout(resolve, 30100 - ms));
  return otp.generate();
}

try {
  for (const migration of ["001-local-auth","002-access","003-owner","004-organization-admin","005-operations","006-guards"])
    await db.unsafe(await readFile("db/" + migration + ".sql", "utf8"));
  await db.begin(async tx => {
    await tx.unsafe(await readFile("scripts/ci-runtime.sql","utf8"));
  });
  const first = await issue(db,"bootstrap",login,"Browser test organization");
  org = first.organizationId;
  await assert.rejects(issue(db,"bootstrap",login,"Duplicate owner"));
  assert.equal((await db`SELECT id FROM hub_organization`).length,1);
  assert.equal((await db`SELECT 1 FROM hub_operator_event WHERE action='bootstrap'`).length,1);
  await app.prepare();
  server = createServer({
    key: await readFile(dir + "/key.pem"), cert: await readFile(dir + "/cert.pem"),
  }, app.getRequestHandler());
  await new Promise(resolve => server.listen(3443, "127.0.0.1", resolve));
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  page.setDefaultTimeout(10000);
  async function readiness(expected) {
    const response = await page.request.get(origin + "/api/ready");
    assert.equal(response.status(),expected);
    assert.deepEqual(await response.json(),{status:expected === 200 ? "ready" : "not_ready"});
    assert.match(response.headers()["cache-control"],/no-store/);
  }
  await readiness(200);
  await db`REVOKE INSERT ON hub_owner_event FROM hub_ci_web`;
  await readiness(503);
  await db`GRANT INSERT ON hub_owner_event TO hub_ci_web`;
  await db`GRANT DELETE ON hub_owner_event TO hub_ci_web`;
  await readiness(503);
  await db`REVOKE DELETE ON hub_owner_event FROM hub_ci_web`;
  await readiness(200);
  console.log("Restricted database role and readiness 200/503/503/200 PASS");
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const fill = (name, value) => page.locator('input[name="' + name + '"]').fill(value);
  const status = () => page.evaluate(async () => (await fetch("/api/session")).status);
  for (const mode of ["invite", "recover"]) {
    const password = randomBytes(22).toString("hex");
    const token = mode === "invite" ? first.token : await issue(db, mode, login, org);
    if (mode === "recover") assert.equal(await status(), 401);
    await page.setViewportSize({ width: mode === "invite" ? 390 : 1280, height: 844 });
    await page.goto(origin + "/login");
    await click("Первый вход или восстановление");
    await fill("token", token);
    await click("Продолжить");
    const secret = await page.getByTestId("seed").innerText();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const replay = await page.evaluate(async token => (await fetch("/api/access", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", token }),
    })).status, token);
    assert.equal(replay, 400);
    if (mode === "recover") restoreCredentials = {CI_RESTORE_PASSWORD:password,CI_RESTORE_SECRET:secret};
    const otp = new TOTP({ secret });
    await fill("password", password);
    await fill("code", await freshCode(otp));
    await click("Сохранить доступ");
    await page.getByText(/Доступ настроен/).waitFor();
    assert.equal(await page.locator('[name="organizationId"]').inputValue(), org);
    await fill("password", password);
    await new Promise(resolve => setTimeout(resolve, 30100 - Date.now() % 30000));
    await fill("code", otp.generate());
    await click("Войти");
    await page.getByText("Вход выполнен").waitFor();
    assert.equal(await status(), 200);
    const [account] = await db`SELECT totp_box FROM hub_account WHERE login=${login}`;
    assert.equal(account.totp_box.includes(secret), false);
    console.log((mode === "invite" ? "bootstrap" : mode) + " Chrome HTTPS PASS");
  }
  const ownerStatus = () => page.evaluate(async () => (await fetch("/api/owner")).status);
  assert.equal(await ownerStatus(),200);
  assert.equal((await db`SELECT 1 FROM hub_operator_event WHERE action='recover'`).length,1);
  const target = randomUUID();
  await db`INSERT INTO hub_account(id,login,password_hash) VALUES (${target},'worker','fixture')`;
  await db`INSERT INTO hub_membership VALUES (${target},${org},false)`;
  const web = postgres(runtime.href,{max:1});
  const denied = promise => assert.rejects(Promise.resolve(promise),{code:"42501"});
  try {
    await denied(web`UPDATE hub_membership SET is_owner=true WHERE account_id=${target}`);
    await denied(web`DELETE FROM hub_membership WHERE org_id=${org} AND is_owner`);
    await denied(web`UPDATE hub_account SET disabled=true WHERE id=${target}`);
    await denied(web`INSERT INTO hub_operator_event(action) VALUES ('rotate')`);
    await denied(web`UPDATE hub_owner_event SET details='{}'`);
    await denied(db`DELETE FROM hub_operator_event`);
    await denied(db`TRUNCATE hub_owner_event`);
    await denied(db`UPDATE hub_operator_event SET action='rotate'`);
    await db`ALTER TABLE hub_membership DISABLE TRIGGER hub_membership_guard`;
    await readiness(503);
    await db`ALTER TABLE hub_membership ENABLE TRIGGER hub_membership_guard`;
    await readiness(200);
    console.log("Membership and history guards, restricted columns and readiness PASS");
  } finally { await web.end(); }
  await db`INSERT INTO hub_product(org_id,id,name) VALUES (${org},gen_random_uuid(),'Мебель')`;
  await db`INSERT INTO hub_session(id,account_id,org_id,version,mfa,expires_at)
    VALUES(gen_random_uuid(),${target},${org},1,true,now()+interval '1 hour')`;
  await page.reload();
  await page.getByText("Управление доступом →").click();
  page.on("dialog", dialog => dialog.accept());
  await page.locator("select").selectOption("analyst");
  await click("Применить");
  await page.getByText("Мебель · Без доступа → Аналитик").waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await click("Завершить");
  await page.getByText(/Отзыв сессии/).waitFor();
  await page.locator("select").selectOption("none");
  await click("Применить");
  await page.getByText("Мебель · Аналитик → Без доступа").waitFor();
  assert.equal((await db`SELECT id FROM hub_owner_event WHERE action='role'`).length,2);
  assert.equal((await db`SELECT id FROM hub_session WHERE account_id=${target}`).length,0);
  await db`UPDATE hub_membership SET is_owner=false WHERE org_id=${org}`;
  assert.equal(await ownerStatus(),403);
  await page.goto(origin+"/login");
  console.log("Owner roles, revocation, audit and demotion PASS");
  await click("Выйти");
  await page.getByText("Первый вход или восстановление").waitFor();
  assert.equal(await status(),401);
  console.log("Logout PASS");
  const old = process.env.HUB_MFA_KEY;
  const nextKey = randomBytes(32).toString("hex");
  const signing = process.env.HUB_SESSION_KEY;
  const pendingToken = await issue(db,"invite","pending.user",org);
  const started = await page.evaluate(async token => (await fetch("/api/access", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action:"start",token}),
  })).status,pendingToken);
  assert.equal(started,200);
  const [before] = await db`SELECT pending_box FROM hub_activation WHERE org_id=${org}`;
  assert.ok(before.pending_box);
  await rotate(db,old,nextKey,signing);
  const [after] = await db`SELECT pending_box FROM hub_activation WHERE org_id=${org}`;
  assert.notEqual(after.pending_box,before.pending_box);
  await assert.rejects(rotate(db,old,nextKey,signing));
  await rotate(db,nextKey,old,signing);
  assert.equal((await db`SELECT 1 FROM hub_operator_event WHERE action='rotate'`).length,2);
  console.log("MFA rotation round trip and wrong-key rollback PASS");
  const second = await issue(db,"bootstrap","other.owner","Separate organization");
  const history = [];
  await exportHistory(db,org,line => history.push(JSON.parse(line)));
  assert.equal(history.every(row => row.org_id === org),true);
  assert.equal(history.filter(row => row.source === "operator").length,3);
  assert.equal(history.filter(row => row.source === "owner").length,3);
  assert.equal(JSON.stringify(history).includes(first.token),false);
  assert.equal(JSON.stringify(history).includes(second.organizationId),false);
  assert.equal((await db`SELECT 1 FROM hub_request_window WHERE route='access' AND denied>0`).length>0,true);
  console.log("Scoped history and access denial counts PASS");
  if (process.env.CI || process.env.RESTORE_CONTAINER) {
    execFileSync("bash",["scripts/ci-restore.sh"],{stdio:"inherit"});
    execFileSync(process.execPath,["scripts/ci-restored-login.mjs"],{
      stdio:"inherit",timeout:90000,
      env:{...process.env,...restoreCredentials,CI_RESTORE_ORG:org,HUB_SESSION_KEY:randomBytes(32).toString("hex")},
    });
  }
} finally {
  await browser?.close();
  server?.close();
  await app.close();
  await db.end();
}
