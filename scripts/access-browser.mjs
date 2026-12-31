import { retention } from "./retention.mjs";
import { execFileSync, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { Agent as HttpAgent, createServer as createHttpServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { randomBytes, randomUUID } from "node:crypto";
import { createTrustedProxyServer, deriveSourceTag } from "../proxy/trusted-proxy.mjs";
import { strict as assert } from "node:assert";
import { chromium } from "playwright-core";
import postgres from "postgres";
import { TOTP } from "otpauth";
import next from "next";
import { exportHistory } from "./export-history.mjs";
import { rotate } from "./rotate-mfa.mjs";
import { issue } from "./issue-access.mjs";
import { assertIssueAccessTarget, assertRotateMfaTarget, assertRetentionTarget } from "./operator-preflight.mjs";

// Next.js may install an uncaught-exception listener; ensure assertion failures still fail CI.
process.on("uncaughtException", error => { console.error("Fatal uncaught exception", error); process.exitCode = 1; });
process.on("unhandledRejection", reason => { console.error("Fatal unhandled rejection", reason); process.exitCode = 1; });

const url = process.env.HUB_TEST_DATABASE_URL;
if (!url || new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/hub_test")
  throw Error("Disposable loopback hub_test required");
const origin = "https://127.0.0.1:3443";
const runtime = new URL(url);
runtime.username = "hub_ci_web";
runtime.password = "disposable";
Object.assign(process.env, {
  HUB_PROXY_KEY: randomBytes(32).toString("hex"), DATABASE_URL: runtime.href, HUB_ORIGIN: origin, HUB_SESSION_KEY: randomBytes(32).toString("hex"),
  HUB_MFA_KEY: randomBytes(32).toString("hex"), HUB_PROXY_SOURCE_KEY: randomBytes(32).toString("hex"),
});
const db = postgres(url, { max: 1 });
const app = next({ dev: false, hostname: "127.0.0.1", port: 3444 });
const login = "tester";
let org, restoreCredentials;
const dir = process.env.RUNNER_TEMP;
let browser, server, upstreamServer, cleanupDb;
async function freshCode(otp) {
  const ms = Date.now() % 30000;
  if (ms > 25000) await new Promise(resolve => setTimeout(resolve, 30100 - ms));
  return otp.generate();
}

try {
  for (const migration of ["001-local-auth","002-access","003-owner","004-organization-admin","005-operations","006-guards","007-source"])
    await db.unsafe(await readFile("db/" + migration + ".sql", "utf8"));
  await db.begin(async tx => {
    await tx.unsafe(await readFile("scripts/ci-runtime.sql","utf8"));
  });
  await db.unsafe(await readFile("scripts/provision-retention-role.sql","utf8"));
  await db`CREATE ROLE hub_ci_operator LOGIN PASSWORD 'disposable' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`;
  await db`GRANT USAGE ON SCHEMA public TO hub_ci_operator`;
  await db`GRANT SELECT,INSERT,UPDATE,DELETE ON hub_organization,hub_account,hub_membership,hub_activation,hub_operator_event TO hub_ci_operator`;
  await db`GRANT DELETE ON hub_session TO hub_ci_operator`;
  await db`GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO hub_ci_operator`;
  await db`CREATE ROLE hub_ci_retention LOGIN PASSWORD 'disposable' NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT`;
  await db`GRANT hub_retention_operator TO hub_ci_retention`;
  const retentionRuntime = new URL(url);
  retentionRuntime.username = "hub_ci_retention";
  retentionRuntime.password = "disposable";
  cleanupDb = postgres(retentionRuntime.href,{max:1});
  const first = await issue(db,"bootstrap",login,"Browser test organization");
  org = first.organizationId;
  await assert.rejects(issue(db,"bootstrap",login,"Duplicate owner"));
  assert.equal((await db`SELECT id FROM hub_organization`).length,1);
  assert.equal((await db`SELECT 1 FROM hub_operator_event WHERE action='bootstrap'`).length,1);
  await app.prepare();
  const handler = app.getRequestHandler();
  upstreamServer = createHttpServer(handler);
  await new Promise((resolve,reject) => {
    upstreamServer.once("error",reject);
    upstreamServer.listen(3444,"127.0.0.1",resolve);
  });
  server = createTrustedProxyServer({
    tlsKey:await readFile(dir + "/key.pem"),tlsCert:await readFile(dir + "/cert.pem"),
    upstreamHost:"127.0.0.1",upstreamPort:3444,
    signingKey:process.env.HUB_PROXY_KEY,sourceKey:process.env.HUB_PROXY_SOURCE_KEY,
    externalHost:"127.0.0.1:3443",
  });
  await new Promise((resolve,reject) => {
    server.once("error",reject);
    server.listen(3443,"127.0.0.1",resolve);
  });
  const tag = deriveSourceTag("127.0.0.1",process.env.HUB_PROXY_SOURCE_KEY);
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
  const spoofed = await page.request.post(origin + "/api/session",{
    data:{},
    headers:{"Origin":origin,"x-hub-source":"f".repeat(64),"x-hub-time":"0000000000",
      "x-hub-signature":"e".repeat(64),"x-forwarded-for":"203.0.113.77","x-real-ip":"203.0.113.77"},
  });
  assert.equal(spoofed.status(),400);
  const [spoofRecord] = await db`SELECT source_tag FROM hub_denial
    WHERE route='login' AND status=400 ORDER BY happened_at DESC LIMIT 1`;
  assert.equal(spoofRecord.source_tag,tag);
  const oversizedAtEdge = await page.request.post(origin + "/api/session",{
    data:"x".repeat(16*1024+1),headers:{"Origin":origin,"Content-Type":"application/json"},
  });
  assert.equal(oversizedAtEdge.status(),413);
  const chunkedAtEdge = await new Promise((resolve,reject) => {
    const req = httpsRequest(origin + "/api/session",{
      method:"POST",rejectUnauthorized:false,
      headers:{"Origin":origin,"Content-Type":"application/json","Transfer-Encoding":"chunked"},
    },response => { response.resume(); resolve(response.statusCode); });
    req.once("error",reject);
    req.write("x".repeat(9000));
    req.write("x".repeat(9000));
    req.end();
  });
  assert.equal(chunkedAtEdge,413);
  const wrongHost = await page.request.get(origin + "/api/ready",{headers:{Host:"spoofed.invalid"}});
  assert.equal(wrongHost.status(),421);
  const unavailableProxy = createTrustedProxyServer({
    tlsKey:await readFile(dir + "/key.pem"),tlsCert:await readFile(dir + "/cert.pem"),
    upstreamHost:"127.0.0.1",upstreamPort:1,
    signingKey:process.env.HUB_PROXY_KEY,sourceKey:process.env.HUB_PROXY_SOURCE_KEY,
    externalHost:"127.0.0.1:3448",
  });
  await new Promise((resolve,reject) => {
    unavailableProxy.once("error",reject);
    unavailableProxy.listen(3448,"127.0.0.1",resolve);
  });
  try {
    const upstreamFailure = await page.request.get("https://127.0.0.1:3448/api/ready",{headers:{Host:"127.0.0.1:3448"}});
    assert.equal(upstreamFailure.status(),502);
  } finally { await new Promise(resolve => unavailableProxy.close(resolve)); }
  console.log("Trusted proxy strips spoofed headers and pseudonymizes peer PASS");
  console.log("Trusted proxy fixed-length and chunked body limits PASS");
  console.log("Trusted proxy host and upstream failure guards PASS");
  const proxyKey = process.env.HUB_PROXY_KEY;
  process.env.HUB_PROXY_REQUIRED = "true";
  delete process.env.HUB_PROXY_KEY;
  await readiness(503);
  assert.equal((await page.request.post(origin + "/api/session",{data:{}})).status(),503);
  process.env.HUB_PROXY_KEY = proxyKey;
  await readiness(200);
  process.env.HUB_PROXY_REQUIRED = "invalid";
  await readiness(503);
  delete process.env.HUB_PROXY_REQUIRED;
  await readiness(200);
  // Production must require the proxy even if the operator forgot the env flag
  // or explicitly set false. Direct mode is never a production fallback.
  delete process.env.HUB_PROXY_KEY;
  process.env.HUB_PROXY_REQUIRED = "false";
  await readiness(503);
  assert.equal((await page.request.post(origin + "/api/session",{data:{}})).status(),503);
  delete process.env.HUB_PROXY_REQUIRED;
  await readiness(503);
  process.env.HUB_PROXY_KEY = proxyKey;
  await readiness(200);
  console.log("Production proxy-required default and no-direct-fallback PASS");
  console.log("Required proxy mode readiness and POST fail-closed matrix PASS");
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
  const oversizedStatuses = await page.evaluate(async () => {
    const body = "x".repeat(16 * 1024 + 1);
    const statuses = [];
    for (const path of ["/api/session","/api/access","/api/owner"]) {
      const response = await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body});
      statuses.push(response.status);
    }
    return statuses;
  });
  assert.deepEqual(oversizedStatuses,[413,413,413]);
  console.log("JSON POST body byte limits on session/access/owner PASS");
  assert.equal((await db`SELECT 1 FROM hub_operator_event WHERE action='recover'`).length,1);
  const target = randomUUID();
  await db`INSERT INTO hub_account(id,login,password_hash) VALUES (${target},'worker','fixture')`;
  await db`INSERT INTO hub_membership VALUES (${target},${org},false)`;
  const web = postgres(runtime.href,{max:1});
  const operatorRuntime = new URL(url);
  operatorRuntime.username = "hub_ci_operator";
  operatorRuntime.password = "disposable";
  const operatorDb = postgres(operatorRuntime.href,{max:1});
  const operatorEnv = {
    HUB_OPERATOR_CONFIRM_DB:"hub_test",
    HUB_OPERATOR_CONFIRM:"PRO-IMPROVEMENT-HUB:hub_test",
  };
  try {
    assert.equal(await assertIssueAccessTarget(operatorDb,operatorEnv),true);
    assert.equal(await assertRotateMfaTarget(operatorDb,operatorEnv),true);
    await assert.rejects(assertIssueAccessTarget(db,operatorEnv));
    await assert.rejects(assertRotateMfaTarget(db,operatorEnv));
    await assert.rejects(assertIssueAccessTarget(web,operatorEnv));
    await assert.rejects(assertRotateMfaTarget(web,operatorEnv));
    await operatorDb.begin(async tx => {
      await tx`LOCK TABLE hub_account,hub_activation,hub_session IN ACCESS EXCLUSIVE MODE`;
    });
    await assert.rejects(assertIssueAccessTarget(operatorDb,{...operatorEnv,HUB_OPERATOR_CONFIRM_DB:"wrong"}));
    console.log("Operator CLI database identity, role and confirmation preflight PASS");
  } finally { await operatorDb.end(); }
  assert.equal(await assertRetentionTarget(cleanupDb,operatorEnv),true);
  await assert.rejects(assertRetentionTarget(db,operatorEnv));
  await assert.rejects(assertRetentionTarget(web,operatorEnv));
  console.log("Retention CLI restricted-role and target preflight PASS");
  const denied = promise => assert.rejects(Promise.resolve(promise),{code:"42501"});
  try {
    await denied(web`DELETE FROM hub_source_window`);
    await denied(web`DELETE FROM hub_denial`);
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
  // Six independent Node processes, each on a distinct loopback peer, share one PostgreSQL minute window.
  const minuteOffset = Date.now() % 60000;
  if (minuteOffset > 45000) await new Promise(resolve => setTimeout(resolve,61000-minuteOffset));
  await db`DELETE FROM hub_source_window WHERE route='owner' AND minute=date_trunc('minute',clock_timestamp())`;
  await db`DELETE FROM hub_request_window WHERE route='owner' AND minute=date_trunc('minute',clock_timestamp())`;
  const rateStartedAt = new Date();
  const [denialsBeforeRateTest] = await db`SELECT count(*)::int AS total FROM hub_denial WHERE route='owner'`;
  async function runRateWorker(localAddress,count) {
    return await new Promise((resolve,reject) => {
      const child = spawn(process.execPath,["scripts/ci-rate-limit-worker.mjs"],{
        env:{
          PATH:process.env.PATH,
          NODE_ENV:process.env.NODE_ENV,
          HUB_RATE_TEST_ORIGIN:origin,
          HUB_RATE_TEST_LOCAL_ADDRESS:localAddress,
          HUB_RATE_TEST_COUNT:String(count),
        },
        stdio:["ignore","pipe","pipe"],
      });
      let stdout="",stderr="";
      child.stdout.on("data",chunk => { stdout += chunk; });
      child.stderr.on("data",chunk => { stderr += chunk; });
      child.once("error",reject);
      child.once("close",code => {
        if (code !== 0) return reject(new Error("rate worker failed: " + stderr));
        try { resolve(JSON.parse(stdout.trim())); }
        catch (error) { reject(new Error("invalid rate worker output: " + stdout + " " + error)); }
      });
    });
  }
  const rateWorkers = await Promise.all(
    [2,3,4,5,6,7].map(last => runRateWorker("127.0.0." + last,50)),
  );
  const rateStatuses = rateWorkers.flatMap(worker => worker.statuses);
  assert.equal(rateStatuses.length,300);
  assert.equal(rateStatuses.filter(status => status === 401).length,180);
  assert.equal(rateStatuses.filter(status => status === 429).length,120);
  assert.equal(rateStatuses.every(status => status === 401 || status === 429),true);
  const [quotaWindow] = await db`SELECT attempts,denied FROM hub_request_window
    WHERE route='owner' AND minute=date_trunc('minute',clock_timestamp())`;
  assert.equal(Number(quotaWindow.attempts),300);
  assert.equal(Number(quotaWindow.denied),300);
  const sourceWindows = await db`SELECT source_tag,attempts FROM hub_source_window
    WHERE route='owner' AND minute=date_trunc('minute',clock_timestamp())`;
  assert.equal(sourceWindows.reduce((sum,row) => sum + Number(row.attempts),0),180);
  assert.equal(sourceWindows.every(row => Number(row.attempts) <= 50),true);
  const [globalDenial] = await db`SELECT count(*)::int AS total FROM hub_denial
    WHERE route='owner' AND reason='global_limit' AND happened_at >= ${rateStartedAt}`;
  assert.equal(Number(globalDenial.total),1);
  const [denialsAfterRateTest] = await db`SELECT count(*)::int AS total FROM hub_denial WHERE route='owner'`;
  assert.equal(Number(denialsAfterRateTest.total)-Number(denialsBeforeRateTest.total),181);
  const restartWorker = await runRateWorker("127.0.0.2",1);
  assert.deepEqual(restartWorker.statuses,[429]);
  const [quotaAfterRestart] = await db`SELECT attempts,denied FROM hub_request_window
    WHERE route='owner' AND minute=date_trunc('minute',clock_timestamp())`;
  assert.equal(Number(quotaAfterRestart.attempts),301);
  assert.equal(Number(quotaAfterRestart.denied),301);
  console.log("Six-process shared global quota 180/300, six source peers and exact 401/429 boundary PASS");
  console.log("Rate-limit counters survive worker restart; denial sample remains bounded PASS");
  const loginMinuteOffset = Date.now() % 60000;
  if (loginMinuteOffset > 45000) await new Promise(resolve => setTimeout(resolve,61000-loginMinuteOffset));
  await db`DELETE FROM hub_source_window WHERE route='login' AND minute=date_trunc('minute',clock_timestamp())`;
  await db`DELETE FROM hub_request_window WHERE route='login' AND minute=date_trunc('minute',clock_timestamp())`;
  const invalidStartedAt = new Date();
  const [proxyDenialsBefore] = await db`SELECT count(*)::int AS total FROM hub_denial
    WHERE route='login' AND reason IN ('proxy','global_limit')`;
  const directAgent = new HttpAgent({keepAlive:true,maxSockets:20});
  const invalidStatuses = await Promise.all(Array.from({length:70},() => new Promise((resolve,reject) => {
    const req = httpRequest("http://127.0.0.1:3444/api/session",{
      method:"POST",agent:directAgent,
      headers:{
        Origin:origin,"Content-Type":"application/json","Content-Length":"2",
        "x-hub-source":"0".repeat(64),"x-hub-time":String(Math.floor(Date.now()/1000)),
        "x-hub-signature":"0".repeat(64),
      },
    },response => { response.resume(); resolve(response.statusCode); });
    req.once("error",reject);
    req.end("{}");
  })));
  directAgent.destroy();
  assert.equal(invalidStatuses.filter(status => status === 403).length,60);
  assert.equal(invalidStatuses.filter(status => status === 429).length,10);
  const [invalidWindow] = await db`SELECT attempts,denied FROM hub_request_window
    WHERE route='login' AND minute=date_trunc('minute',clock_timestamp())`;
  assert.equal(Number(invalidWindow.attempts),70);
  assert.equal(Number(invalidWindow.denied),70);
  const invalidSourceRows = await db`SELECT 1 FROM hub_source_window
    WHERE route='login' AND minute=date_trunc('minute',clock_timestamp())`;
  assert.equal(invalidSourceRows.length,0);
  const [proxyDenialsAfter] = await db`SELECT count(*)::int AS total FROM hub_denial
    WHERE route='login' AND reason IN ('proxy','global_limit') AND happened_at >= ${invalidStartedAt}`;
  assert.equal(Number(proxyDenialsAfter.total),2);
  const configuredDatabaseUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const noDatabaseConfig = await page.request.post(origin + "/api/session",{
      data:{},headers:{Origin:origin},
    });
    assert.equal(noDatabaseConfig.status(),503);
  } finally { process.env.DATABASE_URL = configuredDatabaseUrl; }
  await db`REVOKE INSERT,UPDATE ON hub_request_window FROM hub_ci_web`;
  try {
    const databaseDenied = await page.request.post(origin + "/api/session",{
      data:{},headers:{Origin:origin},
    });
    assert.equal(databaseDenied.status(),503);
  } finally {
    await db`GRANT SELECT,INSERT,UPDATE ON hub_request_window TO hub_ci_web`;
  }
  console.log("Invalid proxy assertions consume installation quota; DB config absence and DB permission failure fail closed PASS");
  const [ownerAuditBefore] = await db`SELECT count(*)::int AS total FROM hub_owner_event`;
  const [operatorAuditBefore] = await db`SELECT count(*)::int AS total FROM hub_operator_event`;
  await denied(cleanupDb`DELETE FROM hub_owner_event`);
  await denied(cleanupDb`DELETE FROM hub_operator_event`);
  await denied(cleanupDb`DELETE FROM hub_account`);
  await assert.rejects(retention(cleanupDb,0,true));
  await db`INSERT INTO hub_denial(happened_at,route,status,reason)
    VALUES(now()-interval '10 days','owner',403,'handler')`;
  await db`INSERT INTO hub_source_window(minute,route,source_tag)
    VALUES(now()-interval '10 days','login',${"a".repeat(64)}),(now(),'login',${"b".repeat(64)})`;
  await db`INSERT INTO hub_request_window(minute,route) VALUES(now()-interval '10 days','login')`;
  const preview = await retention(cleanupDb,7);
  assert.deepEqual(preview,{days:7,apply:false,hub_denial:1,hub_source_window:1,hub_request_window:1});
  assert.deepEqual(await retention(cleanupDb,7,true),{...preview,apply:true});
  assert.equal((await retention(cleanupDb,7,true)).hub_denial,0);
  assert.ok((await db`SELECT 1 FROM hub_denial WHERE route='access' AND status=400 AND source_tag=${tag}`).length);
  const [ownerAuditAfter] = await db`SELECT count(*)::int AS total FROM hub_owner_event`;
  const [operatorAuditAfter] = await db`SELECT count(*)::int AS total FROM hub_operator_event`;
  assert.equal(Number(ownerAuditAfter.total),Number(ownerAuditBefore.total));
  assert.equal(Number(operatorAuditAfter.total),Number(operatorAuditBefore.total));
  console.log("Denial records, retention preview, bounded cleanup and audit preservation PASS");
  // Quota-exhaustion evidence has been asserted above. Clear only synthetic minute windows
  // before the separate restore/MFA scenario so the restored login tests auth, not rate-limit carryover.
  await db`TRUNCATE hub_source_window,hub_request_window`;
  if (process.env.CI || process.env.RESTORE_CONTAINER) {
    execFileSync("bash",["scripts/ci-restore.sh"],{stdio:"inherit"});
    const childEnv = {...process.env};
    delete childEnv.HUB_PROXY_KEY;
    execFileSync(process.execPath,["scripts/ci-restored-login.mjs"],{
      stdio:"inherit",timeout:90000,
      env:{...childEnv,...restoreCredentials,CI_RESTORE_ORG:org,HUB_SESSION_KEY:randomBytes(32).toString("hex")},
    });
  }
} catch (error) {
  console.error("HTTPS access acceptance failed",error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
  upstreamServer?.close();
  await cleanupDb?.end();
  await app.close();
  await db.end();
}
