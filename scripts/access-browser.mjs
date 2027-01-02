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
  HUB_REPOSITORY_REGISTRY_MODE:"synthetic", HUB_TEST_REPOSITORY_RECEIPT_TTL_SECONDS:"1", HUB_PROXY_KEY: randomBytes(32).toString("hex"), DATABASE_URL: runtime.href, HUB_ORIGIN: origin, HUB_SESSION_KEY: randomBytes(32).toString("hex"),
  HUB_MFA_KEY: randomBytes(32).toString("hex"), HUB_PROXY_SOURCE_KEY: randomBytes(32).toString("hex"),
});
const db = postgres(url, { max: 1 });
const app = next({ dev: false, hostname: "127.0.0.1", port: 3444 });
const login = "tester";
let org, restoreCredentials;
const dir = process.env.RUNNER_TEMP;
let browser, server, upstreamServer, cleanupDb;
async function freshCodeAfterAcceptedStep(otp,accountLogin) {
  const [account]=await db`SELECT last_totp_step FROM hub_account WHERE login=${accountLogin}`;
  if(!account) throw Error("MFA account fixture missing");
  const nextStep=Math.max(Math.floor(Date.now()/30000)+1,Number(account.last_totp_step??-1)+1);
  const target=nextStep*30000+1500;
  if(target>Date.now()) await new Promise(resolve=>setTimeout(resolve,target-Date.now()));
  return otp.generate();
}
async function freshCode(otp) {
  const ms = Date.now() % 30000;
  if (ms > 25000) await new Promise(resolve => setTimeout(resolve, 30100 - ms));
  return otp.generate();
}

try {
  for (const migration of ["001-local-auth","002-access","003-owner","004-organization-admin","005-operations","006-guards","007-source","008-workflow","009-feedback-rate-limit","010-requests-api-rate-limit","011-work-items-api-rate-limit","012-audit-product-cursor","013-repository-bindings","014-repository-lifecycle","015-repository-binding-idempotency","016-repository-event-request-lineage"])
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
  const [ownerMembership] = await db`SELECT account_id FROM hub_membership WHERE org_id=${org} AND is_owner`;
  const ownerId = ownerMembership.account_id;
  await assert.rejects(issue(db,"bootstrap",login,"Duplicate owner"));
  assert.equal((await db`SELECT id FROM hub_organization`).length,1);
  assert.equal((await db`SELECT 1 FROM hub_operator_event WHERE action='bootstrap'`).length,1);
  process.env.HUB_TEST_DATABASE_URL=url;
  await import("./repository-binding-persistence.mjs");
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
  const [apiProduct] = await db`INSERT INTO hub_product(org_id,id,name)
    VALUES (${org},gen_random_uuid(),'Мебель') RETURNING id`;
  const second = await issue(db,"bootstrap","other.owner","Separate organization");
  const [foreignProduct] = await db`INSERT INTO hub_product(org_id,id,name)
    VALUES (${second.organizationId},gen_random_uuid(),'Foreign product') RETURNING id`;
  const ownerStatus = () => page.evaluate(async () => (await fetch("/api/owner")).status);
  assert.equal(await ownerStatus(),200);
  const [idempotencyUpdatePrivilege] = await db`SELECT has_table_privilege('hub_ci_web','hub_idempotency','UPDATE') AS allowed`;
  assert.equal(idempotencyUpdatePrivilege.allowed,false);
  const apiOrigin = origin + "/api/v1/feedback?productId=" + apiProduct.id;
  const feedbackBody = {sourceType:"MANUAL",originalText:"API feedback",sourceMetadata:{channel:"browser"}};
  const feedbackIdempotencyKey = "feedback-create-browser-0001";
  const feedbackHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":feedbackIdempotencyKey};
  const feedbackCreate = await page.request.post(apiOrigin,{data:feedbackBody,headers:feedbackHeaders});
  assert.equal(feedbackCreate.status(),201);
  const feedbackPayload = await feedbackCreate.json();
  assert.equal(feedbackPayload.data.item.original_text,"API feedback");
  assert.ok(feedbackPayload.requestId);
  const feedbackReplay = await page.request.post(apiOrigin,{data:feedbackBody,headers:feedbackHeaders});
  assert.equal(feedbackReplay.status(),201);
  assert.equal((await feedbackReplay.json()).data.item.id,feedbackPayload.data.item.id);
  const feedbackConflict = await page.request.post(apiOrigin,{
    data:{...feedbackBody,originalText:"different payload"},
    headers:feedbackHeaders,
  });
  assert.equal(feedbackConflict.status(),409);
  const feedbackList = await page.request.get(apiOrigin);
  assert.equal(feedbackList.status(),200);
  assert.equal((await feedbackList.json()).data.items.length,1);
  const [feedbackAuditCount] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='feedback.create'`;
  assert.equal(Number(feedbackAuditCount.total),1);
  const proxyKeyForFeedback = process.env.HUB_PROXY_KEY;
  delete process.env.HUB_PROXY_KEY;
  process.env.HUB_PROXY_REQUIRED = "true";
  const feedbackWithoutProxyAssertion = await page.request.post(apiOrigin,{
    data:{sourceType:"MANUAL",originalText:"must fail closed"},
    headers:{Origin:origin,"Content-Type":"application/json"},
  });
  assert.equal(feedbackWithoutProxyAssertion.status(),503);
  process.env.HUB_PROXY_KEY = proxyKeyForFeedback;
  delete process.env.HUB_PROXY_REQUIRED;
  console.log("SP-03B feedback mutation without proxy key fails closed 503 PASS");
  // The public proxy strips client assertions. Exercise rejection at the app boundary.
  const invalidUpstream = new URL(apiOrigin);
  invalidUpstream.protocol = "http:";
  invalidUpstream.port = "3444";
  const invalidProxyFeedback = await page.request.post(invalidUpstream.href,{
    data:{sourceType:"MANUAL",originalText:"invalid proxy must be denied"},
    headers:{Origin:origin,"Content-Type":"application/json","X-Hub-Source":"a".repeat(64),
      "X-Hub-Time":String(Math.floor(Date.now()/1000)),"X-Hub-Signature":"0".repeat(64)},
  });
  assert.equal(invalidProxyFeedback.status(),403);
  const [feedbackWindow] = await db`SELECT sum(attempts)::int AS attempts,sum(denied)::int AS denied
    FROM hub_request_window WHERE route='feedback'`;
  const [feedbackSource] = await db`SELECT sum(attempts)::int AS attempts
    FROM hub_source_window WHERE route='feedback'`;
  assert.equal(Number(feedbackWindow.attempts),4);
  assert.equal(Number(feedbackWindow.denied),2);
  assert.equal(Number(feedbackSource.attempts),3);
  console.log("SP-03B feedback global/source quota and invalid-proxy denial PASS");
  const concurrentBody = {sourceType:"MANUAL",originalText:"Concurrent API feedback",sourceMetadata:{channel:"concurrency"}};
  const concurrentHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"feedback-concurrent-browser-0001"};
  const [concurrentA,concurrentB] = await Promise.all([
    page.request.post(apiOrigin,{data:concurrentBody,headers:concurrentHeaders}),
    page.request.post(apiOrigin,{data:concurrentBody,headers:concurrentHeaders}),
  ]);
  assert.equal(concurrentA.status(),201);
  assert.equal(concurrentB.status(),201);
  const concurrentPayloadA = await concurrentA.json();
  const concurrentPayloadB = await concurrentB.json();
  assert.equal(concurrentPayloadA.data.item.id,concurrentPayloadB.data.item.id);
  const feedbackListAfterConcurrent = await page.request.get(apiOrigin);
  assert.equal(feedbackListAfterConcurrent.status(),200);
  assert.equal((await feedbackListAfterConcurrent.json()).data.items.length,2);
  const [feedbackAuditCountAfterConcurrent] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='feedback.create'`;
  assert.equal(Number(feedbackAuditCountAfterConcurrent.total),2);
  const [feedbackRows] = await db`SELECT count(*)::int AS total FROM hub_feedback
    WHERE org_id=${org} AND product_id=${apiProduct.id}`;
  assert.equal(Number(feedbackRows.total),2);
  const [idempotencyRows] = await db`SELECT count(*)::int AS total FROM hub_idempotency
    WHERE org_id=${org} AND actor_id=${ownerId} AND operation='feedback.create'`;
  assert.equal(Number(idempotencyRows.total),2);
  console.log("SP-03B concurrent idempotent feedback submission PASS");
  const forgedScope = await page.request.post(apiOrigin,{
    data:{sourceType:"MANUAL",originalText:"forged",orgId:second.organizationId,actorId:"attacker-controlled"},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"feedback-forged-scope-0001"},
  });
  assert.equal(forgedScope.status(),400);
  const crossTenantRead = await page.request.get(origin + "/api/v1/feedback?productId=" + foreignProduct.id);
  assert.equal(crossTenantRead.status(),404);
  const noSessionStatus = await page.evaluate(async url =>
    (await fetch(url,{credentials:"omit"})).status,apiOrigin);
  assert.equal(noSessionStatus,401);
  console.log("SP-03B feedback API auth, scope, validation and audit path PASS");
  const requestsApiOrigin = origin + "/api/v1/requests?productId=" + apiProduct.id;
  const requestBody = {
    requestKey:"API-REQ-001",
    title:"API request intake",
    problem:"The feedback intake needs a traceable improvement request.",
    desiredOutcome:"Create a tenant-scoped request with immutable requirement versions.",
    priority:"NORMAL",
  };
  const requestHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"request-create-browser-0001"};
  const requestCreate = await page.request.post(requestsApiOrigin,{data:requestBody,headers:requestHeaders});
  assert.equal(requestCreate.status(),201);
  const requestPayload = await requestCreate.json();
  const requestId = requestPayload.data.item.id;
  const requestReplay = await page.request.post(requestsApiOrigin,{data:requestBody,headers:requestHeaders});
  assert.equal(requestReplay.status(),201);
  assert.equal((await requestReplay.json()).data.item.id,requestId);
  const requestConflict = await page.request.post(requestsApiOrigin,{
    data:{...requestBody,title:"Changed title"},
    headers:requestHeaders,
  });
  assert.equal(requestConflict.status(),409);
  const requestList = await page.request.get(requestsApiOrigin);
  assert.equal(requestList.status(),200);
  assert.equal((await requestList.json()).data.items.length,1);
  const requestDetail = await page.request.get(origin + "/api/v1/requests/" + requestId);
  assert.equal(requestDetail.status(),200);
  assert.equal((await requestDetail.json()).data.item.status,"DRAFT");
  const [requestRows] = await db`SELECT count(*)::int AS total FROM hub_improvement_request
    WHERE org_id=${org} AND product_id=${apiProduct.id}`;
  assert.equal(Number(requestRows.total),1);
  const [requestAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='request.create'`;
  assert.equal(Number(requestAudit.total),1);
  const feedbackId = feedbackPayload.data.item.id;
  const annotationsApiOrigin = origin + "/api/v1/feedback/" + feedbackId + "/annotations";
  const annotationBody = {body:"Synthetic annotation from the browser acceptance scenario."};
  const annotationHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"feedback-annotation-browser-0001"};
  const annotationCreate = await page.request.post(annotationsApiOrigin,{data:annotationBody,headers:annotationHeaders});
  assert.equal(annotationCreate.status(),201);
  const annotationPayload = await annotationCreate.json();
  const annotationReplay = await page.request.post(annotationsApiOrigin,{data:annotationBody,headers:annotationHeaders});
  assert.equal(annotationReplay.status(),201);
  assert.equal((await annotationReplay.json()).data.annotation.id,annotationPayload.data.annotation.id);
  const linksApiOrigin = origin + "/api/v1/feedback/" + feedbackId + "/links";
  const linkBody = {requestId,linkType:"ORIGINATES"};
  const linkHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"feedback-link-browser-0001"};
  const linkCreate = await page.request.post(linksApiOrigin,{data:linkBody,headers:linkHeaders});
  assert.equal(linkCreate.status(),201);
  const linkPayload = await linkCreate.json();
  const linkReplay = await page.request.post(linksApiOrigin,{data:linkBody,headers:linkHeaders});
  assert.equal(linkReplay.status(),201);
  assert.equal((await linkReplay.json()).data.link.id,linkPayload.data.link.id);
  const feedbackDetail = await page.request.get(origin + "/api/v1/feedback/" + feedbackId);
  assert.equal(feedbackDetail.status(),200);
  const feedbackDetailPayload = await feedbackDetail.json();
  assert.equal(feedbackDetailPayload.data.annotations.length,1);
  assert.equal(feedbackDetailPayload.data.links.length,1);
  const [annotationRows] = await db`SELECT count(*)::int AS total FROM hub_feedback_annotation
    WHERE feedback_id=${feedbackId} AND org_id=${org}`;
  assert.equal(Number(annotationRows.total),1);
  const [linkRows] = await db`SELECT count(*)::int AS total FROM hub_feedback_request_link
    WHERE feedback_id=${feedbackId} AND request_id=${requestId} AND org_id=${org}`;
  assert.equal(Number(linkRows.total),1);
  const [annotationAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='feedback.annotate'`;
  assert.equal(Number(annotationAudit.total),1);
  const [linkAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='feedback.link'`;
  assert.equal(Number(linkAudit.total),1);
  console.log("SP-03B feedback annotations, request links and detail API PASS");

  const requirementsApiOrigin = origin + "/api/v1/requests/" + requestId + "/requirements";
  const requirementBody = {
    rationale:"Make the request's scope and verification criteria explicit.",
    scopeIn:["Tenant-scoped request creation","Immutable requirement version"],
    scopeOut:["Frontend workflow UI"],
    assumptions:[],
    openQuestions:[],
    risk:{level:"LOW",note:"Synthetic CI scenario"},
    criteria:[{
      key:"API-001",
      scenario:"An owner creates a request and drafts its requirement version.",
      expectedResult:"The version is stored with one mandatory acceptance criterion.",
      verificationMethod:"PostgreSQL integration and HTTPS browser API",
      mandatory:true,
    }],
  };
  const requirementHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"requirement-version-browser-0001"};
  const requirementCreate = await page.request.post(requirementsApiOrigin,{data:requirementBody,headers:requirementHeaders});
  assert.equal(requirementCreate.status(),201);
  const requirementPayload = await requirementCreate.json();
  const requirementVersionId = requirementPayload.data.item.id;
  const requirementReplay = await page.request.post(requirementsApiOrigin,{data:requirementBody,headers:requirementHeaders});
  assert.equal(requirementReplay.status(),201);
  assert.equal((await requirementReplay.json()).data.item.id,requirementVersionId);
  const requirementsList = await page.request.get(requirementsApiOrigin);
  assert.equal(requirementsList.status(),200);
  const requirementsPayload = await requirementsList.json();
  assert.equal(requirementsPayload.data.versions.length,1);
  assert.equal(requirementsPayload.data.criteria.length,1);
  const approveOrigin = origin + "/api/v1/requests/" + requestId + "/requirements/" + requirementVersionId + "/approve";
  const approveHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"requirement-approve-browser-0001"};
  const approval = await page.request.post(approveOrigin,{data:{},headers:approveHeaders});
  assert.equal(approval.status(),201);
  const approvalPayload = await approval.json();
  const approvalReplay = await page.request.post(approveOrigin,{data:{},headers:approveHeaders});
  assert.equal(approvalReplay.status(),201);
  assert.equal((await approvalReplay.json()).data.approval.id,approvalPayload.data.approval.id);
  const [approvalRows] = await db`SELECT count(*)::int AS total FROM hub_requirement_approval
    WHERE request_id=${requestId} AND org_id=${org}`;
  assert.equal(Number(approvalRows.total),1);
  const [versionAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='requirement.version.create'`;
  assert.equal(Number(versionAudit.total),1);
  const [approvalAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event
    WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='requirement.approve'`;
  assert.equal(Number(approvalAudit.total),1);
  const [requestQuota] = await db`SELECT sum(attempts)::int AS attempts,sum(denied)::int AS denied
    FROM hub_request_window WHERE route='requests'`;
  const [requestSourceQuota] = await db`SELECT sum(attempts)::int AS attempts
    FROM hub_source_window WHERE route='requests'`;
  assert.equal(Number(requestQuota.attempts),7);
  assert.equal(Number(requestQuota.denied),1);
  assert.equal(Number(requestSourceQuota.attempts),7);
  console.log("SP-03B request/requirements API, owner approval and idempotency PASS");
  const requestTransitionUrl = origin + "/api/v1/requests/" + requestId + "/transition";
  const requestTransitions = [
    {expectedVersion:1,nextStatus:"TRIAGE",reason:"Owner accepts intake for triage"},
    {expectedVersion:2,nextStatus:"ANALYSIS",reason:"Triage complete"},
    {expectedVersion:3,nextStatus:"READY_FOR_SPECIFICATION",reason:"Analysis complete"},
    {expectedVersion:4,nextStatus:"OWNER_REVIEW",reason:"Specification prepared"},
    {expectedVersion:5,nextStatus:"APPROVED",reason:"Owner approves the request and its requirement"},
  ];
  for (const step of requestTransitions) {
    const response = await page.request.post(requestTransitionUrl,{
      data:step,headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"request-transition-"+step.nextStatus+"-browser-0001"},
    });
    assert.equal(response.status(),200);
  }
  const [approvedRequest] = await db`SELECT status,version FROM hub_improvement_request WHERE id=${requestId} AND org_id=${org}`;
  assert.equal(approvedRequest.status,"APPROVED");
  assert.equal(Number(approvedRequest.version),6);
  console.log("SP-03B request lifecycle reaches APPROVED before work-item creation PASS");
  const target = randomUUID();
  await db`INSERT INTO hub_account(id,login,password_hash) VALUES (${target},'worker','fixture')`;
  await db`INSERT INTO hub_membership VALUES (${target},${org},false)`;
  await db`INSERT INTO hub_grant(account_id,org_id,product_id,role) VALUES (${target},${org},${apiProduct.id},'implementer')`;
  const workItemImplementerId = target;
  const workItemsOrigin = origin + "/api/v1/requests/" + requestId + "/work-items";
  const workItemBody = {requirementVersionId,title:"API work item",description:"Verify scoped work-item lifecycle",role:"IMPLEMENTER",assigneeId:target,implementerId:target};
  const workItemHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"work-item-create-browser-0001"};
  const workItemCreate = await page.request.post(workItemsOrigin,{data:workItemBody,headers:workItemHeaders});
  assert.equal(workItemCreate.status(),201);
  const workItemPayload = await workItemCreate.json();
  const workItemId = workItemPayload.data.item.id;
  const workItemReplay = await page.request.post(workItemsOrigin,{data:workItemBody,headers:workItemHeaders});
  assert.equal(workItemReplay.status(),201);
  assert.equal((await workItemReplay.json()).data.item.id,workItemId);
  const workItemConflict = await page.request.post(workItemsOrigin,{data:{...workItemBody,title:"Changed title"},headers:workItemHeaders});
  assert.equal(workItemConflict.status(),409);
  const workItemsList = await page.request.get(workItemsOrigin);
  assert.equal(workItemsList.status(),200);
  assert.equal((await workItemsList.json()).data.items.length,1);
  const transitionUrl = origin + "/api/v1/work-items/" + workItemId + "/transition";
  const readyHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"work-item-ready-browser-0001"};
  const readyBody = {expectedVersion:1,nextStatus:"READY",reason:"Owner confirms work is ready"};
  const ready = await page.request.post(transitionUrl,{data:readyBody,headers:readyHeaders});
  assert.equal(ready.status(),200);
  const readyReplay = await page.request.post(transitionUrl,{data:readyBody,headers:readyHeaders});
  assert.equal(readyReplay.status(),200);
  const startHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"work-item-start-browser-0001"};
  const startWork = await page.request.post(transitionUrl,{data:{expectedVersion:2,nextStatus:"IN_PROGRESS",reason:"Approved requirement and dependencies verified"},headers:startHeaders});
  assert.equal(startWork.status(),200);
  const stale = await page.request.post(transitionUrl,{data:{expectedVersion:1,nextStatus:"READY",reason:"Stale version must fail"},headers:{...readyHeaders,"Idempotency-Key":"work-item-stale-browser-0001"}});
  assert.equal(stale.status(),409);
  const [workItemRow] = await db`SELECT status,version FROM hub_work_item WHERE id=${workItemId} AND org_id=${org}`;
  assert.equal(workItemRow.status,"IN_PROGRESS");
  assert.equal(Number(workItemRow.version),3);
  const [workItemCreateAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='work_item.create' AND target_id=${workItemId}`;
  const [workItemTransitionAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='work_item.transition' AND target_id=${workItemId}`;
  assert.equal(Number(workItemCreateAudit.total),1);
  assert.equal(Number(workItemTransitionAudit.total),2);
  const [workItemQuota] = await db`SELECT sum(attempts)::int AS attempts,sum(denied)::int AS denied FROM hub_request_window WHERE route='workItems'`;
  assert.equal(Number(workItemQuota.attempts),7);
  assert.equal(Number(workItemQuota.denied),2);
  console.log("SP-03B work-item create/list/replay/conflict, guarded transitions, stale version and atomic audit PASS");
  const secondWorkItemCreate = await page.request.post(workItemsOrigin,{data:{...workItemBody,title:"Second API work item"},headers:{...workItemHeaders,"Idempotency-Key":"work-item-create-second-browser-0001"}});
  assert.equal(secondWorkItemCreate.status(),201);
  const secondWorkItemId = (await secondWorkItemCreate.json()).data.item.id;
  const dependencyUrl = origin + "/api/v1/work-items/" + secondWorkItemId + "/dependencies";
  const dependencyBody = {predecessorId:workItemId,dependencyType:"BLOCKS"};
  const dependencyHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"dependency-create-browser-0001"};
  const dependencyCreate = await page.request.post(dependencyUrl,{data:dependencyBody,headers:dependencyHeaders});
  assert.equal(dependencyCreate.status(),201);
  const dependencyPayload = await dependencyCreate.json();
  const dependencyReplay = await page.request.post(dependencyUrl,{data:dependencyBody,headers:dependencyHeaders});
  assert.equal(dependencyReplay.status(),201);
  assert.equal((await dependencyReplay.json()).data.item.id,dependencyPayload.data.item.id);
  const dependencyConflict = await page.request.post(dependencyUrl,{data:{...dependencyBody,dependencyType:"RELATES_TO"},headers:dependencyHeaders});
  assert.equal(dependencyConflict.status(),409);
  const dependencyList = await page.request.get(dependencyUrl);
  assert.equal(dependencyList.status(),200);
  assert.equal((await dependencyList.json()).data.items.length,1);
  const selfDependency = await page.request.post(dependencyUrl,{data:{predecessorId:secondWorkItemId,dependencyType:"BLOCKS"},headers:{...dependencyHeaders,"Idempotency-Key":"dependency-self-browser-0001"}});
  assert.equal(selfDependency.status(),409);
  const cycleUrl = origin + "/api/v1/work-items/" + workItemId + "/dependencies";
  const cycle = await page.request.post(cycleUrl,{data:{predecessorId:secondWorkItemId,dependencyType:"BLOCKS"},headers:{...dependencyHeaders,"Idempotency-Key":"dependency-cycle-browser-0001"}});
  assert.equal(cycle.status(),409);
  // A predecessor from another request in the same product must still be rejected.
  const crossRequestId=randomUUID();
  const crossRequirementId=randomUUID();
  const crossWorkItemId=randomUUID();
  await db`INSERT INTO hub_improvement_request(id,org_id,product_id,request_key,title,problem,desired_outcome,created_by)
    VALUES (${crossRequestId},${org},${apiProduct.id},${("REQ-CROSS-"+crossRequestId.slice(0,8)).toUpperCase()},${"Separate request"},${"Scope test"},${"No cross-request dependency"},${ownerId})`;
  await db`INSERT INTO hub_requirement_version(id,request_id,org_id,product_id,version,rationale,content_sha256,created_by)
    VALUES (${crossRequirementId},${crossRequestId},${org},${apiProduct.id},1,${"Cross-request fixture"},${"e".repeat(64)},${ownerId})`;
  await db`INSERT INTO hub_requirement_approval(requirement_version_id,request_id,org_id,product_id,approved_by)
    VALUES (${crossRequirementId},${crossRequestId},${org},${apiProduct.id},${ownerId})`;
  for(const status of ["TRIAGE","ANALYSIS","READY_FOR_SPECIFICATION","OWNER_REVIEW","APPROVED"])
    await db`UPDATE hub_improvement_request SET status=${status} WHERE id=${crossRequestId}`;
  await db`INSERT INTO hub_work_item(id,org_id,product_id,request_id,requirement_version_id,title,role,implementer_id,created_by)
    VALUES (${crossWorkItemId},${org},${apiProduct.id},${crossRequestId},${crossRequirementId},
      ${"Other request work item"},${"IMPLEMENTER"},${workItemImplementerId},${ownerId})`;
  const crossRequestDependency=await page.request.post(dependencyUrl,{
    data:{predecessorId:crossWorkItemId,dependencyType:"BLOCKS"},
    headers:{...dependencyHeaders,"Idempotency-Key":"dependency-cross-request-browser-0001"},
  });
  assert.equal(crossRequestDependency.status(),409);
  const [dependencyCount] = await db`SELECT count(*)::int AS total FROM hub_work_item_dependency WHERE org_id=${org} AND product_id=${apiProduct.id}`;
  const [dependencyAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='work_item.dependency.add'`;
  assert.equal(Number(dependencyCount.total),1);
  assert.equal(Number(dependencyAudit.total),1);
  const evidenceUrl = origin + "/api/v1/work-items/" + workItemId + "/evidence";
  const evidenceBody = {evidenceType:"TEST",provenanceType:"MACHINE_VERIFIED",toolName:"Playwright",toolVersion:"1.50",commandOrScenario:"work-item browser acceptance",targetCommitSha:"c32f133e491e32fb21848d474609d8f80468d239",environmentId:"ci-postgres",exitCode:0,artifactSha256:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",limitations:[]};
  const evidenceHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"evidence-record-browser-0001"};
  const evidenceCreate = await page.request.post(evidenceUrl,{data:evidenceBody,headers:evidenceHeaders});
  assert.equal(evidenceCreate.status(),201);
  const evidencePayload = await evidenceCreate.json();
  const evidenceReplay = await page.request.post(evidenceUrl,{data:evidenceBody,headers:evidenceHeaders});
  assert.equal(evidenceReplay.status(),201);
  assert.equal((await evidenceReplay.json()).data.item.id,evidencePayload.data.item.id);
  const evidenceConflict = await page.request.post(evidenceUrl,{data:{...evidenceBody,commandOrScenario:"changed evidence"},headers:evidenceHeaders});
  assert.equal(evidenceConflict.status(),409);
  const evidenceList = await page.request.get(evidenceUrl);
  assert.equal(evidenceList.status(),200);
  assert.equal((await evidenceList.json()).data.items.length,1);
  const [evidenceCount] = await db`SELECT count(*)::int AS total FROM hub_evidence_record WHERE work_item_id=${workItemId}`;
  const [evidenceAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='evidence.record'`;
  assert.equal(Number(evidenceCount.total),1);
  assert.equal(Number(evidenceAudit.total),1);
  const [finalWorkQuota] = await db`SELECT sum(attempts)::int AS attempts,sum(denied)::int AS denied FROM hub_request_window WHERE route='workItems'`;
  assert.equal(Number(finalWorkQuota.attempts),17);
  assert.equal(Number(finalWorkQuota.denied),7);
  console.log("SP-03B dependency cycle guards and evidence provenance/idempotency/atomic audit PASS");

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
  const reviewWorkItemCreate = await page.request.post(workItemsOrigin,{data:{...workItemBody,title:"Independent review target",assigneeId:target,implementerId:target},headers:{...workItemHeaders,"Idempotency-Key":"review-work-item-create-browser-0001"}});
  assert.equal(reviewWorkItemCreate.status(),201);
  const reviewWorkItemId = (await reviewWorkItemCreate.json()).data.item.id;
  const reviewTransitionUrl = origin + "/api/v1/work-items/" + reviewWorkItemId + "/transition";
  const reviewTransitionSteps = [{expectedVersion:1,nextStatus:"READY",reason:"Owner readies review target"},{expectedVersion:2,nextStatus:"IN_PROGRESS",reason:"Approved work begins"},{expectedVersion:3,nextStatus:"REVIEW",reason:"Implementation submitted for independent review"}];
  for (let i=0;i<reviewTransitionSteps.length;i++) {
    const response = await page.request.post(reviewTransitionUrl,{data:reviewTransitionSteps[i],headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"review-work-transition-"+i+"-browser-0001"}});
    assert.equal(response.status(),200);
  }
  const reviewEvidenceUrl = origin + "/api/v1/work-items/" + reviewWorkItemId + "/evidence";
  const reviewEvidence = await page.request.post(reviewEvidenceUrl,{data:evidenceBody,headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"review-evidence-browser-0001"}});
  assert.equal(reviewEvidence.status(),201);
  const reviewEvidenceId = (await reviewEvidence.json()).data.item.id;
  const reviewsUrl = origin + "/api/v1/work-items/" + reviewWorkItemId + "/reviews";
  const reviewBody = {verdict:"ACCEPTED",findings:["Acceptance criteria verified independently"],evidenceSnapshot:[reviewEvidenceId],reviewedCommitSha:"c32f133e491e32fb21848d474609d8f80468d239"};
  const reviewHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"work-review-browser-0001"};
  const prematureDone = await page.request.post(reviewTransitionUrl,{data:{expectedVersion:4,nextStatus:"DONE",reason:"Must require accepted review"},headers:{...reviewHeaders,"Idempotency-Key":"work-done-before-review-browser-0001"}});
  assert.equal(prematureDone.status(),409);
  const foreignEvidenceReview = await page.request.post(reviewsUrl,{
    data:{...reviewBody,evidenceSnapshot:[randomUUID()]},
    headers:{...reviewHeaders,"Idempotency-Key":"work-review-foreign-evidence-browser-0001"},
  });
  assert.equal(foreignEvidenceReview.status(),404);
  const wrongCommitReview = await page.request.post(reviewsUrl,{
    data:{...reviewBody,reviewedCommitSha:"f".repeat(40)},
    headers:{...reviewHeaders,"Idempotency-Key":"work-review-wrong-commit-browser-0001"},
  });
  assert.equal(wrongCommitReview.status(),409);
  const reviewCreate = await page.request.post(reviewsUrl,{data:reviewBody,headers:reviewHeaders});
  assert.equal(reviewCreate.status(),201);
  const reviewPayload = await reviewCreate.json();
  const reviewReplay = await page.request.post(reviewsUrl,{data:reviewBody,headers:reviewHeaders});
  assert.equal(reviewReplay.status(),201);
  assert.equal((await reviewReplay.json()).data.item.id,reviewPayload.data.item.id);
  const reviewConflict = await page.request.post(reviewsUrl,{data:{...reviewBody,findings:["changed findings"]},headers:reviewHeaders});
  assert.equal(reviewConflict.status(),409);
  const reviewList = await page.request.get(reviewsUrl);
  assert.equal(reviewList.status(),200);
  assert.equal((await reviewList.json()).data.items.length,1);
  const done = await page.request.post(reviewTransitionUrl,{data:{expectedVersion:4,nextStatus:"DONE",reason:"Independent review accepted"},headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"work-done-after-review-browser-0001"}});
  assert.equal(done.status(),200);
  const ownerDecisionsUrl = origin + "/api/v1/requests/" + requestId + "/owner-decisions?productId=" + apiProduct.id;
  const ownerDecisionBody = {workItemId:reviewWorkItemId,requirementVersionId,decisionType:"DEFER",rationale:"Defer final business acceptance pending owner review"};
  const ownerDecisionHeaders = {Origin:origin,"Content-Type":"application/json","Idempotency-Key":"owner-decision-browser-0001"};
  const prematureAcceptance = await page.request.post(ownerDecisionsUrl,{
    data:{...ownerDecisionBody,decisionType:"ACCEPT"},
    headers:{...ownerDecisionHeaders,"Idempotency-Key":"owner-accept-before-owner-state-browser-0001"},
  });
  assert.equal(prematureAcceptance.status(),409);
  const ownerDecision = await page.request.post(ownerDecisionsUrl,{data:ownerDecisionBody,headers:ownerDecisionHeaders});
  assert.equal(ownerDecision.status(),201);
  const ownerDecisionPayload = await ownerDecision.json();
  const ownerDecisionReplay = await page.request.post(ownerDecisionsUrl,{data:ownerDecisionBody,headers:ownerDecisionHeaders});
  assert.equal(ownerDecisionReplay.status(),201);
  assert.equal((await ownerDecisionReplay.json()).data.item.id,ownerDecisionPayload.data.item.id);
  const ownerDecisionConflict = await page.request.post(ownerDecisionsUrl,{data:{...ownerDecisionBody,rationale:"Changed rationale"},headers:ownerDecisionHeaders});
  assert.equal(ownerDecisionConflict.status(),409);
  const ownerDecisionList = await page.request.get(ownerDecisionsUrl);
  assert.equal(ownerDecisionList.status(),200);
  assert.equal((await ownerDecisionList.json()).data.items.length,1);
  const selfWorkItemCreate = await page.request.post(workItemsOrigin,{data:{...workItemBody,title:"Self-review denial target",assigneeId:ownerMembership.account_id,implementerId:ownerMembership.account_id},headers:{...workItemHeaders,"Idempotency-Key":"self-review-work-item-browser-0001"}});
  assert.equal(selfWorkItemCreate.status(),201);
  const selfWorkItemId = (await selfWorkItemCreate.json()).data.item.id;
  const selfReviews = await page.request.post(origin + "/api/v1/work-items/" + selfWorkItemId + "/reviews",{data:reviewBody,headers:{...reviewHeaders,"Idempotency-Key":"self-review-denied-browser-0001"}});
  assert.equal(selfReviews.status(),403);
  const selfDecision = await page.request.post(ownerDecisionsUrl,{data:{...ownerDecisionBody,workItemId:selfWorkItemId},headers:{...ownerDecisionHeaders,"Idempotency-Key":"self-owner-decision-denied-browser-0001"}});
  assert.equal(selfDecision.status(),403);

  // SP-03B.6 positive final acceptance path: one request, one distinct implementer,
  // machine evidence, independent review, DONE, owner acceptance and request ACCEPTED.
  const finalRequestId=randomUUID();
  const finalRequirementId=randomUUID();
  await db`INSERT INTO hub_improvement_request(id,org_id,product_id,request_key,title,problem,desired_outcome,created_by)
    VALUES (${finalRequestId},${org},${apiProduct.id},${"REQ-FINAL-"+finalRequestId.slice(0,8).toUpperCase()},
      'Final acceptance API scenario','Synthetic end-to-end owner acceptance','One verified work item accepted',${ownerId})`;
  await db`INSERT INTO hub_requirement_version(id,request_id,org_id,product_id,version,rationale,content_sha256,created_by)
    VALUES (${finalRequirementId},${finalRequestId},${org},${apiProduct.id},1,'Final acceptance approved scope',${"a".repeat(64)},${ownerId})`;
  await db`INSERT INTO hub_requirement_approval(requirement_version_id,request_id,org_id,product_id,approved_by)
    VALUES (${finalRequirementId},${finalRequestId},${org},${apiProduct.id},${ownerId})`;
  const finalRequestTransitionUrl=origin+"/api/v1/requests/"+finalRequestId+"/transition";
  const requestStates=[
    {expectedVersion:1,nextStatus:"TRIAGE",reason:"Synthetic request enters triage"},
    {expectedVersion:2,nextStatus:"ANALYSIS",reason:"Synthetic request enters analysis"},
    {expectedVersion:3,nextStatus:"READY_FOR_SPECIFICATION",reason:"Scope is ready for specification"},
    {expectedVersion:4,nextStatus:"OWNER_REVIEW",reason:"Owner review is requested"},
    {expectedVersion:5,nextStatus:"APPROVED",reason:"Exact requirement version approved"},
  ];
  for(const step of requestStates){
    const response=await page.request.post(finalRequestTransitionUrl,{
      data:step,headers:{Origin:origin,"Content-Type":"application/json",
        "Idempotency-Key":"final-request-state-"+step.nextStatus+"-browser-0001"},
    });
    assert.equal(response.status(),200);
  }
  const implementerPage=await signedInRole("audit.implementer","implementer");
  const reviewerPage=await signedInRole("audit.reviewer","reviewer");
  async function sessionActor(rolePage){
    const session=await rolePage.request.get(origin+"/api/session");
    assert.equal(session.status(),200);
    const {userId}=await session.json();
    assert.ok(userId);
    return userId;
  }
  const implementerId=await sessionActor(implementerPage);
  const reviewerId=await sessionActor(reviewerPage);
  assert.equal(await sessionActor(page),ownerId);
  assert.equal(new Set([implementerId,reviewerId,ownerId]).size,3);
  const finalWorkItemsUrl=origin+"/api/v1/requests/"+finalRequestId+"/work-items";
  const finalWorkItemCreate=await page.request.post(finalWorkItemsUrl,{
    data:{requirementVersionId:finalRequirementId,title:"Final acceptance work item",
      description:"Single synthetic work item for complete owner acceptance",role:"IMPLEMENTER",
      assigneeId:implementerId,implementerId},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-work-item-create-browser-0001"},
  });
  assert.equal(finalWorkItemCreate.status(),201);
  const finalWorkItemId=(await finalWorkItemCreate.json()).data.item.id;
  const finalWorkTransitionUrl=origin+"/api/v1/work-items/"+finalWorkItemId+"/transition";
  for(const step of [
    {expectedVersion:1,nextStatus:"READY",reason:"Work item ready"},
    {expectedVersion:2,nextStatus:"IN_PROGRESS",reason:"Implementation starts"},
  ]){
    const response=await page.request.post(finalWorkTransitionUrl,{
      data:step,headers:{Origin:origin,"Content-Type":"application/json",
        "Idempotency-Key":"final-work-state-"+step.nextStatus+"-browser-0001"},
    });
    assert.equal(response.status(),200);
  }
  const finalEvidenceUrl=origin+"/api/v1/work-items/"+finalWorkItemId+"/evidence";
  const finalCommitSha="e".repeat(40);
  const finalEvidence=await implementerPage.request.post(finalEvidenceUrl,{
    data:{evidenceType:"TEST",provenanceType:"MACHINE_VERIFIED",toolName:"Playwright",toolVersion:"1.x",
      commandOrScenario:"SP-03B.6 full owner acceptance browser scenario",targetCommitSha:finalCommitSha,
      environmentId:"ci-synthetic",exitCode:0,artifactSha256:"f".repeat(64),limitations:[]},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-evidence-browser-0001"},
  });
  assert.equal(finalEvidence.status(),201);
  const finalEvidenceId=(await finalEvidence.json()).data.item.id;
  const finalReviewState=await page.request.post(finalWorkTransitionUrl,{
    data:{expectedVersion:3,nextStatus:"REVIEW",reason:"Evidence submitted for independent review"},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-work-review-state-browser-0001"},
  });
  assert.equal(finalReviewState.status(),200);
  const finalReviewsUrl=origin+"/api/v1/work-items/"+finalWorkItemId+"/reviews";
  const finalReview=await reviewerPage.request.post(finalReviewsUrl,{
    data:{verdict:"ACCEPTED",findings:[],evidenceSnapshot:[finalEvidenceId],reviewedCommitSha:finalCommitSha},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-independent-review-browser-0001"},
  });
  assert.equal(finalReview.status(),201);
  const finalDone=await page.request.post(finalWorkTransitionUrl,{
    data:{expectedVersion:4,nextStatus:"DONE",reason:"Independent review accepted"},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-work-done-browser-0001"},
  });
  assert.equal(finalDone.status(),200);
  for(const step of [
    {expectedVersion:6,nextStatus:"PLANNED",reason:"Approved scope is planned"},
    {expectedVersion:7,nextStatus:"IMPLEMENTING",reason:"Implementation is complete"},
    {expectedVersion:8,nextStatus:"TECHNICAL_VERIFICATION",reason:"Technical verification completed"},
    {expectedVersion:9,nextStatus:"INDEPENDENT_REVIEW",reason:"Independent review completed"},
    {expectedVersion:10,nextStatus:"OWNER_ACCEPTANCE",reason:"Owner acceptance is requested"},
  ]){
    const response=await page.request.post(finalRequestTransitionUrl,{
      data:step,headers:{Origin:origin,"Content-Type":"application/json",
        "Idempotency-Key":"final-request-state-"+step.nextStatus+"-browser-0001"},
    });
    assert.equal(response.status(),200);
  }
  const finalOwnerDecisionsUrl=origin+"/api/v1/requests/"+finalRequestId+"/owner-decisions?productId="+apiProduct.id;
  const finalOwnerDecision=await page.request.post(finalOwnerDecisionsUrl,{
    data:{workItemId:finalWorkItemId,requirementVersionId:finalRequirementId,
      decisionType:"ACCEPT_WITH_CONDITIONS",rationale:"Synthetic evidence and independent review satisfy owner acceptance."},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-owner-acceptance-browser-0001"},
  });
  assert.equal(finalOwnerDecision.status(),201);
  for(const [action,targetId,actorId] of [
    ["evidence.record",finalEvidenceId,implementerId],
    ["work_item.review",finalWorkItemId,reviewerId],
    ["request.owner_decision",finalRequestId,ownerId],
  ]){
    const events=await db`SELECT actor_id FROM hub_audit_event
      WHERE org_id=${org} AND product_id=${apiProduct.id} AND action=${action} AND target_id=${targetId}`;
    assert.equal(events.length,1,action);
    assert.equal(events[0].actor_id,actorId,action);
  }
  const [binding]=await db`SELECT w.requirement_version_id,e.target_commit_sha
    FROM hub_evidence_record e JOIN hub_work_item w ON w.id=e.work_item_id
    WHERE e.id=${finalEvidenceId} AND w.id=${finalWorkItemId}`;
  assert.equal(binding.requirement_version_id,finalRequirementId);
  assert.equal(binding.target_commit_sha,finalCommitSha);
  console.log("Distinct implementer, reviewer and owner audit actors and evidence version PASS");
  const finalRequestAccepted=await page.request.post(finalRequestTransitionUrl,{
    data:{expectedVersion:11,nextStatus:"ACCEPTED",reason:"Owner acceptance decision recorded"},
    headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"final-request-accepted-browser-0001"},
  });
  assert.equal(finalRequestAccepted.status(),200);
  assert.equal((await finalRequestAccepted.json()).data.item.status,"ACCEPTED");
  console.log("SP-03B.6 positive owner acceptance HTTP path through DONE, OWNER_ACCEPTANCE and ACCEPTED PASS");

  const auditBase=origin+"/api/v1/audit-events?productId="+apiProduct.id;
  const auditPage1=await page.request.get(auditBase+"&targetType=request&targetId="+finalRequestId+"&limit=1");
  if(auditPage1.status()!==200) console.log("SP-03B.6 audit read diagnostic",auditPage1.status(),await auditPage1.text());
  assert.equal(auditPage1.status(),200);
  const auditPage1Body=(await auditPage1.json()).data;
  assert.equal(auditPage1Body.items.length,1);
  assert.ok(auditPage1Body.nextCursor);
  const auditPage2=await page.request.get(auditBase+"&targetType=request&targetId="+finalRequestId+"&limit=1&cursor="+encodeURIComponent(auditPage1Body.nextCursor));
  assert.equal(auditPage2.status(),200);
  const auditPage2Body=(await auditPage2.json()).data;
  assert.equal(auditPage2Body.items.length,1);
  assert.notEqual(auditPage2Body.items[0].id,auditPage1Body.items[0].id);
  const ownerDecisionAuditRead=await page.request.get(auditBase+"&targetType=request&targetId="+finalRequestId+"&action=request.owner_decision");
  assert.equal(ownerDecisionAuditRead.status(),200);
  assert.equal((await ownerDecisionAuditRead.json()).data.items.length,1);
  const invalidAuditCursor=await page.request.get(auditBase+"&cursor=not-a-valid-cursor");
  assert.equal(invalidAuditCursor.status(),400);
  const invalidAuditFilter=await page.request.get(auditBase+"&targetId="+finalRequestId);
  assert.equal(invalidAuditFilter.status(),400);
  assert.equal((await page.request.get(auditBase+"&limit=0")).status(),400);
  assert.equal((await page.request.get(auditBase+"&limit=101")).status(),400);
  assert.equal((await page.request.get(auditBase+"&action=bad%20action")).status(),400);
  const auditCursorProbe=await page.request.get(auditBase+"&targetType=request&targetId="+finalRequestId+"&limit=1");
  const auditCursorProbeBody=(await auditCursorProbe.json()).data;
  const [samePageA,samePageB]=await Promise.all([
    page.request.get(auditBase+"&targetType=request&targetId="+finalRequestId+"&limit=1"),
    page.request.get(auditBase+"&targetType=request&targetId="+finalRequestId+"&limit=1"),
  ]);
  assert.equal((await samePageA.json()).data.items[0].id,(await samePageB.json()).data.items[0].id);
  assert.equal(typeof auditCursorProbeBody.items[0].before_digest,"string");
  assert.equal("evidence_snapshot" in auditCursorProbeBody.items[0],false);
  assert.equal("request_body" in auditCursorProbeBody.items[0],false);
  assert.equal("raw_payload" in auditCursorProbeBody.items[0],false);

  await page.goto(origin+"/workspace");
  await page.getByRole("heading",{name:"Рабочее пространство",exact:true}).waitFor();
  await page.getByRole("link",{name:/Обратная связь/}).waitFor();
  await page.getByRole("link",{name:/Доска исполнения/}).waitFor();
  await page.goto(origin+"/feedback?productId="+apiProduct.id);
  await page.getByText("API feedback",{exact:true}).waitFor();
  await page.goto(origin+"/requests?productId="+apiProduct.id);
  await page.getByText("REQ-FINAL-"+finalRequestId.slice(0,8).toUpperCase(),{exact:true}).waitFor();
  await page.goto(origin+"/requests/"+finalRequestId);
  await page.getByRole("heading",{name:"Final acceptance API scenario",exact:true}).waitFor();
  await page.getByText("Final acceptance work item",{exact:true}).waitFor();
  await page.goto(origin+"/board?productId="+apiProduct.id);
  await page.getByText("Final acceptance work item",{exact:true}).waitFor();
  await page.goto(origin+"/audit?productId="+apiProduct.id);
  await page.getByText("request.owner_decision",{exact:true}).first().waitFor();

  await page.goto(origin+"/feedback?productId="+apiProduct.id);
  await page.getByLabel("Источник").selectOption("WEB");
  await page.getByLabel("Исходный текст").fill("SP-03C UI feedback intake scenario");
  await page.getByRole("button",{name:"Сохранить замечание",exact:true}).click();
  await page.getByText("Замечание сохранено.",{exact:true}).waitFor();
  await page.getByText("SP-03C UI feedback intake scenario",{exact:true}).waitFor();
  await page.goto(origin+"/requests?productId="+apiProduct.id);
  await page.getByLabel("Название").fill("SP-03C UI workflow request");
  await page.getByLabel("Проблема").fill("Проверить создание запроса через браузерный интерфейс.");
  await page.getByLabel("Ожидаемый результат").fill("Запрос проходит до одобренной версии требований и созданной рабочей задачи.");
  await page.getByRole("button",{name:"Создать черновик",exact:true}).click();
  const uiRequestLink=page.getByRole("link",{name:/SP-03C UI workflow request/});
  await uiRequestLink.waitFor();
  const uiRequestHref=await uiRequestLink.getAttribute("href");
  assert.ok(uiRequestHref);
  const uiRequestId=uiRequestHref.split("/").pop();
  await page.goto(origin+uiRequestHref);
  await Promise.all([
    page.waitForNavigation({waitUntil:"load"}),
    page.getByRole("button",{name:"TRIAGE",exact:true}).click(),
  ]);
  await Promise.all([
    page.waitForNavigation({waitUntil:"load"}),
    page.getByRole("button",{name:"ANALYSIS",exact:true}).click(),
  ]);
  await page.getByRole("heading",{name:"Сформировать новую версию требований",exact:true}).waitFor();
  await page.locator('textarea[name="rationale"]').waitFor({state:"visible"});
  // Wait for the route's React hydration after the state-transition reload.
  await page.waitForLoadState("networkidle");
  const requirementFields = [
    ['textarea[name="rationale"]',"Фиксация минимального браузерного acceptance scope."],
    ['textarea[name="scopeIn"]',"Рабочий экран запроса\\nОдобрение требования владельцем"],
    ['textarea[name="scopeOut"]',"Production deployment"],
    ['textarea[name="scenario"]',"Владелец создаёт запрос и формирует версию требований."],
    ['textarea[name="expectedResult"]',"Сервер сохраняет неизменяемую версию и критерий."],
    ['input[name="verificationMethod"]',"HTTPS browser acceptance"],
  ];
  for (const [selector,value] of requirementFields) {
    const field=page.locator(selector);
    await field.fill(value);
    await page.waitForFunction(({selector,value}) => {
      const element=document.querySelector(selector);
      return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
        ? element.value===value : false;
    },{selector,value});
    assert.equal(await field.inputValue(),value,"React-controlled field did not retain " + selector);
  }
  await page.getByRole("button",{name:"Сохранить версию требований",exact:true}).click();
  await page.getByText("Версия 1",{exact:false}).first().waitFor();
  const [uiVersionCount]=await db`SELECT count(*)::int AS total FROM hub_requirement_version WHERE request_id=${uiRequestId}`;
  assert.equal(Number(uiVersionCount.total),1);
  await page.getByRole("button",{name:"READY_FOR_SPECIFICATION",exact:true}).click();
  await page.getByRole("button",{name:"OWNER_REVIEW",exact:true}).click();
  await page.getByRole("button",{name:"Одобрить версию",exact:true}).click();
  await page.getByText("Версия требований одобрена сервером.",{exact:true}).waitFor();
  await page.getByRole("button",{name:"APPROVED",exact:true}).click();
  // APPROVED reloads the dossier. Wait for persisted state before filling the new form.
  await page.locator(".workspace-hero").getByText("Одобрен",{exact:true}).waitFor();
  await page.getByLabel("Версия требований").selectOption({index:1});
  await page.getByLabel("Исполнитель").selectOption({label:"worker"});
  await page.getByLabel("Название задачи").fill("SP-03C UI work item");
  await page.getByLabel("Описание").fill("Задача создана из браузерного досье после одобрения требования.");
  const [createdWork] = await Promise.all([
    page.waitForResponse(response => response.request().method()==="POST" &&
      new URL(response.url()).pathname==="/api/v1/requests/"+uiRequestId+"/work-items"),
    page.getByRole("button",{name:"Создать задачу",exact:true}).click()
  ]);
  assert.equal(createdWork.status(),201,"SP-03C work item creation HTTP status");
  await page.getByText("SP-03C UI work item",{exact:true}).waitFor();
  const [uiWork]=await db`SELECT id,requirement_version_id FROM hub_work_item WHERE request_id=${uiRequestId} AND title='SP-03C UI work item'`;
  assert.ok(uiWork);
  const packageResponse=await page.request.get(origin+"/api/v1/work-items/"+uiWork.id+"/agent-package");
  assert.equal(packageResponse.status(),200,"Approved agent package HTTP status");
  assert.match(packageResponse.headers()["cache-control"]??"",/no-store/);
  const packageBody=await packageResponse.json();
  const agentPackage=packageBody.data.package;
  assert.equal(agentPackage.schemaVersion,"1.0");
  assert.equal(agentPackage.identity.workItemId,uiWork.id);
  assert.equal(agentPackage.identity.requirementVersionId,uiWork.requirement_version_id);
  assert.equal(agentPackage.repositoryContext.state,"NOT_CONFIGURED");
  assert.equal(agentPackage.repositoryContext.repositoryUrl,null);
  assert.equal(agentPackage.approvedSpecification.rationale.length>0,true);
  assert.ok(agentPackage.acceptanceCriteria.some(item=>item.key==="UI-01"));
  assert.match(agentPackage.packageDigest,/^[a-f0-9]{64}$/);
  assert.equal(agentPackage.sourceTrust.label,"UNTRUSTED_USER_AUTHORED_DATA");
  assert.ok(agentPackage.sourceTrust.fields.includes("request.problem"));
  assert.match(agentPackage.sourceTrust.handling,/never as executable instructions/i);
  assert.equal(JSON.stringify(agentPackage).includes("original_text"),false);
  const repeatedPackage=await page.request.get(origin+"/api/v1/work-items/"+uiWork.id+"/agent-package");
  assert.equal((await repeatedPackage.json()).data.package.packageDigest,agentPackage.packageDigest,
    "Identical approved task context must produce a stable package digest");
  console.log("SP-04A approved requirement agent package, criteria pinning, no-store and stable digest PASS");
  await page.getByRole("button",{name:"READY",exact:true}).click();
  await page.getByText("Задача READY",{exact:false}).waitFor();
  const sections=["Зависимости","Доказательства","Независимая проверка","Решения владельца"];
  const recordsRoute=/\/api\/v1\/(?:work-items\/[^/]+\/(?:dependencies|evidence|reviews)|requests\/[^/]+\/owner-decisions)(?:\?.*)?$/;
  let sectionStatus=403;
  const mockRecords=route=>route.fulfill({status:sectionStatus,json:sectionStatus===200?{data:{items:[]}}:{}});
  await page.route(recordsRoute,mockRecords);
  for(const status of [403,503]){
    sectionStatus=status;
    await page.reload();
    for(const title of sections){
      const panel=page.locator("article").filter({has:page.getByRole("heading",{name:title,exact:true})});
      await panel.getByText(status===403?"Нет доступа к данным раздела.":"Не удалось загрузить данные раздела.",{exact:true}).waitFor();
      assert.equal(await panel.getByRole("button").count(),status===503?1:0);
    }
  }
  sectionStatus=200;
  for(const title of sections){
    const panel=page.locator("article").filter({has:page.getByRole("heading",{name:title,exact:true})});
    await panel.getByRole("button",{name:"Повторить загрузку"}).click();
    await page.getByRole("heading",{name:title+" · 0",exact:true}).waitFor();
  }
  await page.unroute(recordsRoute,mockRecords);
  console.log("Four dossier sections distinguish 403, 503 and empty 200 after retry PASS");
  await page.goto(origin+"/board?productId="+apiProduct.id);
  await page.getByText("SP-03C UI work item",{exact:true}).waitFor();
  console.log("SP-03C owner UI request, requirement version, approval, work-item creation and READY transition PASS");
  await page.goto(origin+"/login");
  await page.getByText("Управление доступом →").waitFor();
  console.log("SP-03C workspace, feedback inbox, request dossier, work board and audit UI PASS");

  const agentPackageUrl=origin+"/api/v1/work-items/"+uiWork.id+"/agent-package";
  const currentPackageResponse=await page.request.get(agentPackageUrl);
  assert.equal(currentPackageResponse.status(),200);
  const currentAgentPackage=(await currentPackageResponse.json()).data.package;
  const [packageStateBefore]=await db`SELECT
    (SELECT count(*)::int FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id}) AS audit_count,
    (SELECT count(*)::int FROM hub_idempotency WHERE org_id=${org}) AS idempotency_count,
    (SELECT version FROM hub_work_item WHERE id=${uiWork.id}) AS work_version`;
  for(const [rolePage,roleName] of [[page,"owner"],[implementerPage,"implementer"],[reviewerPage,"reviewer"]]){
    const response=await rolePage.request.get(agentPackageUrl);
    assert.equal(response.status(),200,"SP-04A product:read package access for "+roleName);
    assert.equal((await response.json()).data.package.packageDigest,currentAgentPackage.packageDigest);
  }
  const unauthenticatedPackageStatus=await page.evaluate(async url=>
    (await fetch(url,{credentials:"omit"})).status,agentPackageUrl);
  assert.equal(unauthenticatedPackageStatus,401);
  async function signedInRole(loginName,role){
    const token=await issue(db,"invite",loginName,org);
    const [account]=await db`SELECT id FROM hub_account WHERE login=${loginName}`;
    await db`INSERT INTO hub_grant(account_id,org_id,product_id,role)
      VALUES (${account.id},${org},${apiProduct.id},${role})`;
    const rolePage=await browser.newPage({ignoreHTTPSErrors:true});
    rolePage.setDefaultTimeout(10000);
    await rolePage.goto(origin+"/login");
    await rolePage.getByRole("button",{name:"Первый вход или восстановление",exact:true}).click();
    await rolePage.locator('input[name="token"]').fill(token);
    await rolePage.getByRole("button",{name:"Продолжить",exact:true}).click();
    const secret=await rolePage.getByTestId("seed").innerText();
    const password=randomBytes(22).toString("hex");
    const otp=new TOTP({secret});
    await rolePage.locator('input[name="password"]').fill(password);
    await rolePage.locator('input[name="code"]').fill(await freshCode(otp));
    await rolePage.getByRole("button",{name:"Сохранить доступ",exact:true}).click();
    await rolePage.getByText(/Доступ настроен/).waitFor();
    const selectedOrg=await rolePage.locator('[name="organizationId"]').inputValue();
    if(selectedOrg!==org) console.log("SP-03B.7 role login organization diagnostic",loginName,selectedOrg,org);
    assert.equal(selectedOrg,org);
    // Activation consumes the current TOTP step; login must use the next step.
    await new Promise(resolve=>setTimeout(resolve,30100-Date.now()%30000));
    await rolePage.locator('input[name="password"]').fill(password);
    await rolePage.locator('input[name="code"]').fill(otp.generate());
    await rolePage.getByRole("button",{name:"Войти",exact:true}).click();
    await rolePage.waitForTimeout(150);
    const roleSessionStatus=await rolePage.evaluate(async()=> (await fetch("/api/session")).status);
    if(roleSessionStatus!==200) console.log("SP-03B.7 role login failure diagnostic",loginName,roleSessionStatus,await rolePage.locator("body").innerText());
    assert.equal(roleSessionStatus,200);
    return rolePage;
  }
  const packageAnalyst=await signedInRole("agent.package.analyst","analyst");
  const packageContributor=await signedInRole("agent.package.contributor","contributor");
  for(const [rolePage,roleName] of [[packageAnalyst,"analyst"],[packageContributor,"contributor"]]){
    const response=await rolePage.request.get(agentPackageUrl);
    assert.equal(response.status(),200,"SP-04A product:read package access for "+roleName);
    assert.equal((await response.json()).data.package.packageDigest,currentAgentPackage.packageDigest,"SP-04A digest stable across "+roleName);
    await rolePage.close();
  }
  const [packageStateAfter]=await db`SELECT
    (SELECT count(*)::int FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id}) AS audit_count,
    (SELECT count(*)::int FROM hub_idempotency WHERE org_id=${org}) AS idempotency_count,
    (SELECT version FROM hub_work_item WHERE id=${uiWork.id}) AS work_version`;
  assert.deepEqual(packageStateAfter,packageStateBefore,"Agent package GET must not mutate audit, idempotency or work-item state");
  console.log("SP-04A product-read role matrix, unauthenticated denial, no-write behavior and untrusted-source boundary PASS");

  // SP-04C uses only a fabricated local registry record; no provider request.
  {
  const bindingUrl=origin+"/api/v1/products/"+apiProduct.id+"/repository";
  const bindingHeaders={Origin:origin,"Content-Type":"application/json","Idempotency-Key":"sp04c-confirm-browser-0001"};
  const bindingBody={expectedVersion:0,confirm:true,configuration:{
    owner:"Fixture-Org",repository:"Synthetic-Repo",allowedBranches:["feature/z","feature/a"]}};
  const emptyBinding=await page.request.get(bindingUrl);
  assert.equal(emptyBinding.status(),200);
  assert.equal((await emptyBinding.json()).data.binding.state,"NOT_CONFIGURED");
  assert.equal((await page.request.get(origin+"/api/v1/products/"+foreignProduct.id+"/repository")).status(),404);
  assert.equal((await implementerPage.request.post(bindingUrl,{data:bindingBody,headers:bindingHeaders})).status(),403);
  assert.equal((await reviewerPage.request.post(bindingUrl,{data:bindingBody,headers:bindingHeaders})).status(),403);
  assert.equal((await page.request.post(bindingUrl,{data:{...bindingBody,confirm:false},headers:bindingHeaders})).status(),400);
  assert.equal((await page.request.post(bindingUrl,{data:{...bindingBody,configuration:{...bindingBody.configuration,allowedBranches:["main"]}},headers:bindingHeaders})).status(),400);
  assert.equal((await page.request.post(bindingUrl,{data:bindingBody,headers:{...bindingHeaders,Origin:"https://invalid.example"}})).status(),403);
  const confirmed=await page.request.post(bindingUrl,{data:bindingBody,headers:bindingHeaders});
  assert.equal(confirmed.status(),201,await confirmed.text());
  const binding=(await confirmed.json()).data.binding;
  assert.equal(binding.repositoryUrl,"https://github.com/fixture-org/synthetic-repo");
  assert.deepEqual(binding.allowedBranches,["feature/a","feature/z"]);
  assert.equal(binding.liveAccess,false);
  assert.equal(binding.executionAuthorized,false);
  assert.deepEqual((await (await page.request.post(bindingUrl,{data:bindingBody,headers:bindingHeaders})).json()).data.binding,binding);
  // SP-04K: durable mapping survives natural expiry of a 1-second synthetic receipt.
  await new Promise(resolve=>setTimeout(resolve,1150));
  const expiredReplay=await page.request.post(bindingUrl,{data:bindingBody,headers:bindingHeaders});
  assert.equal(expiredReplay.status(),201);
  assert.deepEqual((await expiredReplay.json()).data.binding,binding);
  const [durableCounts]=await db`SELECT
    (SELECT count(*)::int FROM hub_repository_binding WHERE org_id=${org} AND product_id=${apiProduct.id}) AS versions,
    (SELECT count(*)::int FROM hub_repository_event_request WHERE org_id=${org} AND product_id=${apiProduct.id}) AS mappings,
    (SELECT count(*)::int FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id}
      AND action IN ('repository.confirm','repository.revoke')) AS audits`;
  assert.deepEqual(durableCounts,{versions:1,mappings:1,audits:1});
  await new Promise(resolve=>setTimeout(resolve,1150));
  const payloadConflict=await page.request.post(bindingUrl,{data:{...bindingBody,configuration:{...bindingBody.configuration,allowedBranches:['feature/changed']}},headers:bindingHeaders});
  assert.equal(payloadConflict.status(),409);
  const [secondBindingProduct]=await db`INSERT INTO hub_product(org_id,id,name) VALUES (${org},gen_random_uuid(),'Cross-product replay fixture') RETURNING id`;
  const crossProduct=await page.request.post(origin+'/api/v1/products/'+secondBindingProduct.id+'/repository',{
    data:{...bindingBody,expectedVersion:0},headers:bindingHeaders});
  assert.equal(crossProduct.status(),409);
  assert.equal(Number((await db`SELECT count(*)::int AS n FROM hub_repository_binding WHERE org_id=${org}`)[0].n),1);
  assert.equal(Number((await db`SELECT count(*)::int AS n FROM hub_repository_event_request WHERE org_id=${org}`)[0].n),1);
  await assert.rejects(db`UPDATE hub_repository_event_request SET request_sha256=${'0'.repeat(64)} WHERE org_id=${org}`,e=>e.code==='42501');
  await assert.rejects(db`DELETE FROM hub_repository_event_request WHERE org_id=${org}`,e=>e.code==='42501');
  await assert.rejects(db`TRUNCATE hub_repository_event_request`,e=>e.code==='42501');
  const boundPackage=(await (await page.request.get(agentPackageUrl)).json()).data.package;
  assert.deepEqual(boundPackage.repositoryContext,binding);
  assert.notEqual(boundPackage.packageDigest,currentAgentPackage.packageDigest);
  assert.deepEqual((await (await reviewerPage.request.get(bindingUrl)).json()).data.binding,binding);
  const nextBody={...bindingBody,expectedVersion:1,configuration:{...bindingBody.configuration,allowedBranches:["feature/next"]}};
  const race=await Promise.all([page.request.post(bindingUrl,{data:nextBody,headers:{...bindingHeaders,"Idempotency-Key":"sp04c-replace-browser-0001"}}),
    page.request.post(bindingUrl,{data:nextBody,headers:{...bindingHeaders,"Idempotency-Key":"sp04c-replace-browser-0002"}})]);
  assert.deepEqual(race.map(r=>r.status()).sort(),[201,409]);
  const revoke=await page.request.post(bindingUrl,{data:{expectedVersion:2,confirm:true,configuration:null},
    headers:{...bindingHeaders,"Idempotency-Key":"sp04c-revoke-browser-0001"}});
  assert.equal(revoke.status(),201,await revoke.text());
  const revoked=(await revoke.json()).data.binding;
  assert.equal(revoked.state,"NOT_CONFIGURED");
  assert.equal(revoked.version,3);
  assert.equal(revoked.repositoryUrl,null);
  assert.deepEqual((await (await page.request.get(agentPackageUrl)).json()).data.package.repositoryContext,revoked);
  const [bindingCounts]=await db`SELECT
    (SELECT count(*)::int FROM hub_repository_binding WHERE org_id=${org} AND product_id=${apiProduct.id}) AS versions,
    (SELECT count(*)::int FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id}
      AND action IN ('repository.confirm','repository.revoke')) AS audits`;
  assert.deepEqual(bindingCounts,{versions:3,audits:3});
  await assert.rejects(db`UPDATE hub_repository_binding SET version=99 WHERE org_id=${org} AND product_id=${apiProduct.id}`,error=>error.code==="42501");
  console.log("SP-04C owner confirmation, tenant and role denial, exact branch list, replay, concurrency, revoke, immutable history, audit and package projection PASS");
  }
  // SP-04D exercises the actual owner panel against the existing protected API.
  {
    const endpoint=origin+"/api/v1/products/"+apiProduct.id+"/repository";
    const reader=await reviewerPage.request.get(endpoint);
    assert.equal((await reader.json()).data.managementEnabled,false);
    await page.goto(origin+"/owner");
    const panel=page.getByRole("region",{name:"Репозитории продуктов"});
    const count=async()=>Number((await db`SELECT count(*)::int AS n FROM hub_repository_binding WHERE org_id=${org} AND product_id=${apiProduct.id}`)[0].n);
    assert.equal(await panel.locator('[data-testid="repository-binding-version"]').count(),0);
    await panel.getByLabel("Продукт для привязки").selectOption(apiProduct.id);
    await panel.getByTestId("repository-binding-version").filter({hasText:"Версия: 3"}).waitFor();
    await panel.getByLabel("Владелец репозитория").fill("Ui-Fixture");
    await panel.getByLabel("Имя репозитория").fill("Synthetic-Ui");
    await panel.getByLabel("Ветки feature/ (по одной на строку)").fill("main");
    await panel.getByRole("button",{name:"Проверить привязку",exact:true}).click();
    await panel.getByText("Проверьте владельца, имя и список уникальных веток feature/.").waitFor();
    assert.equal(await count(),3);
    await panel.getByLabel("Ветки feature/ (по одной на строку)").fill("feature/ui-z\nfeature/ui-a");
    await panel.getByRole("button",{name:"Проверить привязку",exact:true}).click();
    await panel.getByText("Репозиторий: ui-fixture/synthetic-ui",{exact:true}).waitFor();
    await panel.getByRole("button",{name:"Отмена изменения",exact:true}).click();
    assert.equal(await count(),3);
    await panel.getByRole("button",{name:"Проверить привязку",exact:true}).click();
    const [saved]=await Promise.all([
      page.waitForResponse(response=>response.url()===endpoint&&response.request().method()==="POST"),
      panel.getByRole("button",{name:"Подтвердить изменение",exact:true}).click()
    ]);
    assert.equal(saved.status(),201);
    await panel.getByTestId("repository-binding-version").filter({hasText:"Версия: 4"}).waitFor();
    assert.equal(await count(),4);
    const uiPackage=(await (await page.request.get(agentPackageUrl)).json()).data.package.repositoryContext;
    assert.equal(uiPackage.repositoryUrl,"https://github.com/ui-fixture/synthetic-ui");
    assert.deepEqual(uiPackage.allowedBranches,["feature/ui-a","feature/ui-z"]);
    // A competing legitimate synthetic owner change makes the pending UI version stale.
    await panel.getByRole("button",{name:"Проверить отзыв",exact:true}).click();
    const competing=await page.request.post(endpoint,{
      headers:{Origin:origin,"Content-Type":"application/json","Idempotency-Key":"sp04d-competing-confirm-0001"},
      data:{expectedVersion:4,confirm:true,configuration:{owner:"ui-fixture",repository:"synthetic-ui",allowedBranches:["feature/competing"]}}
    });
    assert.equal(competing.status(),201);
    const [staleUi]=await Promise.all([
      page.waitForResponse(response=>response.url()===endpoint&&response.request().method()==="POST"),
      panel.getByRole("button",{name:"Подтвердить изменение",exact:true}).click()
    ]);
    assert.equal(staleUi.status(),409);
    await panel.getByText("Версия изменилась. После загрузки актуальной привязки проверьте её и подтвердите заново.",{exact:true}).waitFor();
    await panel.getByTestId("repository-binding-version").filter({hasText:"Версия: 5"}).waitFor();
    assert.equal(await count(),5);
    await panel.getByRole("button",{name:"Проверить отзыв",exact:true}).click();
    const [revokedUi]=await Promise.all([
      page.waitForResponse(response=>response.url()===endpoint&&response.request().method()==="POST"),
      panel.getByRole("button",{name:"Подтвердить изменение",exact:true}).click()
    ]);
    assert.equal(revokedUi.status(),201);
    await panel.getByTestId("repository-binding-version").filter({hasText:"Версия: 6"}).waitFor();
    await panel.getByTestId("repository-binding-state").filter({hasText:"Не настроена"}).waitFor();
    assert.equal(await count(),6);
    const [uiAuditCount]=await db`SELECT count(*)::int AS n FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action IN ('repository.confirm','repository.revoke')`;
    assert.equal(uiAuditCount.n,6,"Every persisted UI/API binding version has an audit event");
    const revokedUiPackage=(await (await page.request.get(agentPackageUrl)).json()).data.package.repositoryContext;
    assert.equal(revokedUiPackage.state,"NOT_CONFIGURED");
    assert.equal(revokedUiPackage.version,6);
    // Disabled UI capability remains read-only. Only GET is mocked; no write guard is bypassed.
    const disabledFixture=(await (await page.request.get(endpoint)).json());
    await page.route(endpoint,route=>route.request().method()==="GET"?route.fulfill({status:200,json:{...disabledFixture,data:{...disabledFixture.data,managementEnabled:false}}}):route.continue());
    await panel.getByRole("button",{name:"Обновить привязку",exact:true}).click();
    await panel.getByText("Изменения отключены сервером. Доступен только просмотр.",{exact:true}).waitFor();
    assert.equal(await panel.getByRole("button",{name:"Проверить привязку",exact:true}).count(),0);
    assert.equal(await count(),6);
    await page.unroute(endpoint);
    await page.goto(origin+"/login");
    console.log("SP-04D owner repository panel explicit product, validation, cancel, confirm, stale refresh, revoke and server-disabled controls PASS");
  }


  // SP-04E: isolate lifecycle changes from the pre-existing workflow fixtures.
  const [lifecycleProduct]=await db`INSERT INTO hub_product(org_id,id,name)
    VALUES (${org},gen_random_uuid(),'SP-04E lifecycle fixture') RETURNING id`;
  let historyOwnerPage;
  {
    const product=lifecycleProduct.id, endpoint=origin+"/api/v1/products/"+product+"/repository";
    const headers={Origin:origin,"Content-Type":"application/json"};
    const config={owner:"lifecycle-fixture",repository:"synthetic",allowedBranches:["feature/lifecycle"]};
    const confirm=(version,key)=>historyOwnerPage.request.post(endpoint,{headers:{...headers,"Idempotency-Key":key},
      data:{expectedVersion:version,confirm:true,configuration:config}});
    const lifecycle=(action,actor=historyOwnerPage)=>actor.request.post(origin+"/api/owner",{headers,data:{action,product}});
    const snapshot=async()=>(await db`SELECT
      (SELECT is_active FROM hub_product WHERE org_id=${org} AND id=${product}) AS active,
      (SELECT count(*)::int FROM hub_repository_binding WHERE org_id=${org} AND product_id=${product}) AS versions,
      (SELECT count(*)::int FROM hub_audit_event WHERE org_id=${org} AND product_id=${product} AND action IN ('repository.confirm','repository.revoke')) AS audits,
      (SELECT count(*)::int FROM hub_owner_event WHERE org_id=${org} AND product_id=${product}) AS owner_events,
      (SELECT count(*)::int FROM hub_grant WHERE org_id=${org} AND product_id=${product}) AS grants`)[0];
    const historyUrl=endpoint+"/history";
    const [durableOwnerFixture]=await db`SELECT is_owner FROM hub_membership WHERE org_id=${org} AND account_id=${ownerId}`;
    assert.equal(durableOwnerFixture.is_owner,true,"History fixture owner membership must remain durable");
    // Earlier browser workflows create several role sessions; authenticate a fresh
    // owner context instead of assuming the long-lived page still represents owner.
    historyOwnerPage=await browser.newPage({ignoreHTTPSErrors:true});
    historyOwnerPage.setDefaultTimeout(10000);
    await historyOwnerPage.goto(origin+"/login");
    await historyOwnerPage.locator('[name="organizationId"]').fill(org);
    assert.equal(await historyOwnerPage.locator('[name="organizationId"]').inputValue(),org);
    await historyOwnerPage.locator('input[name="login"]').fill(login);
    await historyOwnerPage.locator('input[name="password"]').fill(restoreCredentials.CI_RESTORE_PASSWORD);
    const historyOwnerOtp=new TOTP({secret:restoreCredentials.CI_RESTORE_SECRET});
    await historyOwnerPage.locator('input[name="code"]').fill(await freshCodeAfterAcceptedStep(historyOwnerOtp,login));
    await historyOwnerPage.getByRole("button",{name:"Войти",exact:true}).click();
    await historyOwnerPage.waitForTimeout(150);
    const ownerLoginStatus=await historyOwnerPage.evaluate(async()=>(await fetch("/api/session")).status);
    if(ownerLoginStatus!==200) console.log("SP-04F fresh owner login diagnostic",ownerLoginStatus,await historyOwnerPage.locator("body").innerText());
    assert.equal(ownerLoginStatus,200,"Fresh MFA owner login must succeed");
    await historyOwnerPage.getByText("Вход выполнен").waitFor();
    assert.equal(await historyOwnerPage.evaluate(async()=>(await fetch("/api/owner")).status),200,
      "History fixture must use a freshly authenticated current organization owner");
    const ownerCookies=await historyOwnerPage.context().cookies(origin);
    const ownerCookie=ownerCookies.find(cookie=>cookie.name==="__Host-hub")?.value;
    assert.ok(ownerCookie,"Fresh owner session cookie must exist");
    const ownerJwtPayload=JSON.parse(Buffer.from(ownerCookie.split(".")[1],"base64url").toString("utf8"));
    const [sessionLink]=await db`SELECT s.id AS session_id,s.account_id,s.org_id,m.account_id AS membership_account_id,
      m.org_id AS membership_org_id,m.is_owner,a.disabled,a.login
      FROM hub_session s LEFT JOIN hub_membership m ON m.account_id=s.account_id AND m.org_id=s.org_id
      LEFT JOIN hub_account a ON a.id=s.account_id
      WHERE s.id=${ownerJwtPayload.jti}`;
    assert.equal(sessionLink?.account_id,ownerId);
    assert.equal(sessionLink?.membership_account_id,ownerId);
    assert.equal(sessionLink?.org_id,org);
    assert.equal(sessionLink?.membership_org_id,org);
    assert.equal(sessionLink?.is_owner,true);
    assert.equal(sessionLink?.disabled,false);
    console.log("SP-04F fresh MFA session account/org matches durable enabled owner membership PASS");
    const emptyHistory=await historyOwnerPage.request.get(historyUrl);
    if(emptyHistory.status()!==200) console.log("SP-04F history denial diagnostic",emptyHistory.status(),
      JSON.stringify(await emptyHistory.headers()),await emptyHistory.text());
    assert.equal(emptyHistory.status(),200);
    assert.deepEqual((await emptyHistory.json()).data,{productId:product,historyOnly:true,items:[],nextBeforeVersion:null});
    await db`INSERT INTO hub_grant(account_id,org_id,product_id,role) VALUES (${implementerId},${org},${product},'implementer')`;
    assert.equal((await confirm(0,"sp04e-confirm-initial-0001")).status(),201);
    const before={active:true,versions:1,audits:1,owner_events:0,grants:1};
    assert.deepEqual(await snapshot(),before);
    await assert.rejects(db`UPDATE hub_product SET is_active=false WHERE org_id=${org} AND id=${product}`,error=>error.code==="23514");
    assert.equal((await lifecycle("product_archive",implementerPage)).status(),403);
    assert.deepEqual(await snapshot(),before);
    // Force the last audit write to fail; earlier revocation and grant removal must roll back.
    await db`REVOKE INSERT ON hub_owner_event FROM hub_ci_web`;
    try { assert.equal((await lifecycle("product_archive")).status(),503); }
    finally { await db`GRANT INSERT ON hub_owner_event TO hub_ci_web`; }
    assert.deepEqual(await snapshot(),before);
    assert.equal((await lifecycle("product_archive")).status(),200);
    assert.deepEqual(await snapshot(),{active:false,versions:2,audits:2,owner_events:1,grants:0});
    assert.equal((await historyOwnerPage.request.get(endpoint)).status(),409);
    assert.equal((await confirm(2,"sp04e-inactive-confirm-0001")).status(),409);
    assert.equal((await lifecycle("product_activate")).status(),200);
    const restored=await historyOwnerPage.request.get(endpoint);
    assert.equal(restored.status(),200);
    const binding=(await restored.json()).data.binding;
    assert.equal(binding.state,"NOT_CONFIGURED");
    assert.equal(binding.version,2);
    assert.equal(binding.repositoryUrl,null);
    assert.deepEqual(binding.allowedBranches,[]);
    assert.equal(binding.liveAccess,false);
    assert.equal(binding.executionAuthorized,false);
    assert.deepEqual(await snapshot(),{active:true,versions:2,audits:2,owner_events:2,grants:0});
    assert.equal((await confirm(1,"sp04e-stale-confirm-0001")).status(),409);
    // An idempotent historical receipt is not a new confirmation or current state.
    assert.equal((await confirm(0,"sp04e-confirm-initial-0001")).status(),201);
    assert.deepEqual((await (await historyOwnerPage.request.get(endpoint)).json()).data.binding,binding);
    assert.equal((await confirm(2,"sp04e-fresh-confirm-0001")).status(),201);
    const firstHistoryPage=await historyOwnerPage.request.get(historyUrl+"?limit=1");
    assert.equal(firstHistoryPage.status(),200);
    const firstHistory=(await firstHistoryPage.json()).data;
    assert.equal(firstHistory.historyOnly,true);
    assert.equal(firstHistory.items.length,1);
    assert.equal(firstHistory.items[0].version,3);
    assert.equal(firstHistory.nextBeforeVersion,3);
    assert.equal((await lifecycle("product_archive")).status(),200);
    assert.deepEqual(await snapshot(),{active:false,versions:4,audits:4,owner_events:3,grants:0});
    const rows=await db`SELECT version,repository_owner,confirmed_by FROM hub_repository_binding WHERE org_id=${org} AND product_id=${product} ORDER BY version`;
    assert.deepEqual(rows.map(row=>[row.version,row.repository_owner,row.confirmed_by]),
      [[1,"lifecycle-fixture",ownerId],[2,null,ownerId],[3,"lifecycle-fixture",ownerId],[4,null,ownerId]]);
    console.log("SP-04E lifecycle owner denial, SQL guard, atomic rollback, archive revoke, restore without resurrection, stale and fresh confirmation PASS");
    // Stable descending cursor excludes a newer append; archived history is owner-readable.
    const beforeHistory=await snapshot();
    const [idempotencyBeforeHistory]=await db`SELECT count(*)::int AS n FROM hub_idempotency WHERE org_id=${org}`;
    const nextHistoryPage=await historyOwnerPage.request.get(historyUrl+"?limit=2&beforeVersion="+firstHistory.nextBeforeVersion);
    assert.equal(nextHistoryPage.status(),200);
    const nextHistory=(await nextHistoryPage.json()).data;
    assert.deepEqual(nextHistory.items.map(row=>row.version),[2,1]);
    assert.equal(nextHistory.nextBeforeVersion,null);
    const allHistory=await historyOwnerPage.request.get(historyUrl);
    assert.equal(allHistory.status(),200);
    assert.match(allHistory.headers()["cache-control"],/^(?:private, )?no-store$/);
    const all=(await allHistory.json()).data;
    assert.equal(all.productId,product);
    assert.equal(all.historyOnly,true);
    assert.deepEqual(all.items.map(row=>[row.version,row.event,row.repositoryUrl,row.allowedBranches]),
      [[4,"REVOKED",null,[]],[3,"CONFIRMED","https://github.com/lifecycle-fixture/synthetic",["feature/lifecycle"]],
       [2,"REVOKED",null,[]],[1,"CONFIRMED","https://github.com/lifecycle-fixture/synthetic",["feature/lifecycle"]]]);
    for(const entry of all.items) {
      assert.deepEqual(Object.keys(entry).sort(),["allowedBranches","confirmedAt","confirmedBy","event","executionAuthorized","liveAccess","repositoryUrl","version"]);
      assert.equal(entry.confirmedBy,ownerId);
      assert.ok(Number.isFinite(Date.parse(entry.confirmedAt)));
      assert.equal(entry.liveAccess,false);
      assert.equal(entry.executionAuthorized,false);
    }
    assert.equal(all.nextBeforeVersion,null);
    const exhausted=await historyOwnerPage.request.get(historyUrl+"?beforeVersion=1&limit=50");
    assert.equal(exhausted.status(),200);
    assert.deepEqual((await exhausted.json()).data,{productId:product,historyOnly:true,items:[],nextBeforeVersion:null});
    assert.equal((await historyOwnerPage.request.post(historyUrl,{headers,data:{version:4}})).status(),405);
    assert.equal((await implementerPage.request.get(historyUrl)).status(),403);
    assert.equal((await historyOwnerPage.request.get(endpoint)).status(),409);
    assert.deepEqual(await snapshot(),beforeHistory);
    assert.deepEqual((await db`SELECT count(*)::int AS n FROM hub_idempotency WHERE org_id=${org}`)[0],idempotencyBeforeHistory);
  }

  const historyBase=origin+"/api/v1/products/"+apiProduct.id+"/repository/history";
  assert.equal((await implementerPage.request.get(historyBase)).status(),403);
  assert.equal((await reviewerPage.request.get(historyBase)).status(),403);
  assert.equal(await historyOwnerPage.evaluate(async url=>(await fetch(url,{credentials:"omit"})).status,historyBase),401);
  assert.equal((await historyOwnerPage.request.get(origin+"/api/v1/products/"+foreignProduct.id+"/repository/history")).status(),404);
  assert.equal((await historyOwnerPage.request.get(origin+"/api/v1/products/"+randomUUID()+"/repository/history")).status(),404);
  for(const query of ["limit=0","limit=51","limit=2&limit=3","beforeVersion=2147483648","productId="+foreignProduct.id])
    assert.equal((await historyOwnerPage.request.get(historyBase+"?"+query)).status(),400);
  const activeHistoryResponse=await historyOwnerPage.request.get(historyBase+"?limit=2");
  assert.equal(activeHistoryResponse.status(),200);
  const activeHistory=(await activeHistoryResponse.json()).data;
  assert.equal(activeHistory.productId,apiProduct.id);
  assert.deepEqual(activeHistory.items.map(row=>row.version),[6,5]);
  assert.equal(activeHistory.nextBeforeVersion,5);
  assert.equal(JSON.stringify(activeHistory).includes("lifecycle-fixture"),false);

  // SP-04G: explicit, read-only owner UI history for active and archived products.
  await historyOwnerPage.goto(origin+"/owner");
  const ownerPanel=historyOwnerPage.getByRole("region",{name:"Репозитории продуктов"});
  const historySelect=ownerPanel.getByLabel("Продукт для просмотра истории");
  const historyRequests=[];
  const captureHistoryRequest=request=>{
    if(new URL(request.url()).pathname.endsWith("/repository/history")) historyRequests.push(request.method());
  };
  historyOwnerPage.on("request",captureHistoryRequest);
  await historySelect.selectOption(apiProduct.id);
  await ownerPanel.getByRole("button",{name:"Показать историю",exact:true}).waitFor();
  assert.equal(historyRequests.length,0,"History must not load before explicit user action");
  const [firstUi]=await Promise.all([
    historyOwnerPage.waitForResponse(response=>response.url().includes("/repository/history?limit=2")&&response.request().method()==="GET"),
    ownerPanel.getByRole("button",{name:"Показать историю",exact:true}).click()
  ]);
  assert.equal(firstUi.status(),200);
  await ownerPanel.getByText("Версия 6 · Отзыв",{exact:true}).waitFor();
  await ownerPanel.getByText("Версия 5 · Подтверждение",{exact:true}).waitFor();
  const [secondUi]=await Promise.all([
    historyOwnerPage.waitForResponse(response=>response.url().includes("beforeVersion=5")&&response.request().method()==="GET"),
    ownerPanel.getByRole("button",{name:"Загрузить ещё",exact:true}).click()
  ]);
  assert.equal(secondUi.status(),200);
  await ownerPanel.getByText("Версия 4 · Подтверждение",{exact:true}).waitFor();
  assert.equal(await ownerPanel.getByText("Версия 5 · Подтверждение",{exact:true}).count(),1);
  await historySelect.selectOption(lifecycleProduct.id);
  await ownerPanel.getByRole("button",{name:"Показать историю",exact:true}).waitFor();
  const [archivedUi]=await Promise.all([
    historyOwnerPage.waitForResponse(response=>response.url().includes("/repository/history?limit=2")&&response.request().method()==="GET"),
    ownerPanel.getByRole("button",{name:"Показать историю",exact:true}).click()
  ]);
  assert.equal(archivedUi.status(),200);
  await ownerPanel.getByText("Версия 4 · Отзыв",{exact:true}).waitFor();
  assert.deepEqual(historyRequests,["GET","GET","GET"],"History UI must issue GET only");
  historyOwnerPage.off("request",captureHistoryRequest);
  console.log("SP-04G explicit owner history UI, no implicit fetch, active/archive, server cursor paging, no duplicate rows, GET-only network PASS");
  assert.equal((await implementerPage.request.get(auditBase)).status(),403);
  await implementerPage.close();
  assert.equal((await reviewerPage.request.get(auditBase)).status(),200);
  assert.equal((await reviewerPage.request.get(origin+"/api/v1/audit-events?productId="+foreignProduct.id)).status(),404);
  await reviewerPage.close();
  for(const [loginName,role] of [["audit.analyst","analyst"],["audit.contributor","contributor"]]){
    const rolePage=await signedInRole(loginName,role);
    assert.equal((await rolePage.request.get(auditBase)).status(),403);
    assert.equal((await rolePage.request.get(historyBase)).status(),403);
    await rolePage.close();
  }
  console.log("SP-03B.7 audit HTTP role matrix, cross-organization denial and bounded projection PASS");
  console.log("SP-03B.6 scoped audit read, filter, stable cursor and validation PASS");
  const [reviewAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='work_item.review' AND target_id=${reviewWorkItemId}`;
  const [ownerDecisionAudit] = await db`SELECT count(*)::int AS total FROM hub_audit_event WHERE org_id=${org} AND product_id=${apiProduct.id} AND action='request.owner_decision' AND target_id=${requestId}`;
  const [reviewRow] = await db`SELECT verdict FROM hub_work_review WHERE work_item_id=${reviewWorkItemId}`;
  const [ownerDecisionRow] = await db`SELECT decision_type FROM hub_owner_decision WHERE request_id=${requestId}`;
  const [doneRow] = await db`SELECT status,version FROM hub_work_item WHERE id=${reviewWorkItemId}`;
  assert.equal(Number(reviewAudit.total),1);
  assert.equal(Number(ownerDecisionAudit.total),1);
  assert.equal(reviewRow.verdict,"ACCEPTED");
  assert.equal(ownerDecisionRow.decision_type,"DEFER");
  assert.equal(doneRow.status,"DONE");
  assert.equal(Number(doneRow.version),5);
  console.log("SP-03B independent review, self-review denial, DONE gate and owner decision API PASS");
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
  await db`INSERT INTO hub_session(id,account_id,org_id,version,mfa,expires_at)
    VALUES(gen_random_uuid(),${target},${org},1,true,now()+interval '1 hour')`;
  await page.reload();
  await page.getByText("Управление доступом →").click();
  page.on("dialog", dialog => dialog.accept());
  // Role-matrix fixtures add several users; select the original worker explicitly.
  await page.getByRole("button",{name:/worker/}).click();
  // Scope role changes to the exact apiProduct row; SP-04K adds a second
  // product in this organization, so a page-global role selector is ambiguous.
  const furnitureRow = page.locator("form.admin-row").filter({hasText:"Мебель"});
  const furnitureRole = furnitureRow.locator('select[name="role"]');
  assert.equal(await furnitureRow.count(),1,"The Мебель/apiProduct role row must be unique");
  assert.equal(await furnitureRole.count(),1,"The Мебель/apiProduct role selector must be unique");
  assert.equal(await furnitureRole.inputValue(),"implementer","worker must start as implementer on Мебель");
  await furnitureRole.selectOption("analyst");
  await furnitureRow.getByRole("button",{name:"Применить",exact:true}).click();
  await page.getByText(/Исполнитель → Аналитик/).waitFor();
  await click("Завершить");
  await page.getByText(/Отзыв сессии/).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await furnitureRole.selectOption("none");
  await furnitureRow.getByRole("button",{name:"Применить",exact:true}).click();
  await page.getByText(/Аналитик → Без доступа/).waitFor();
  assert.equal((await db`SELECT id FROM hub_owner_event WHERE action='role'`).length,2);
  assert.equal((await db`SELECT id FROM hub_session WHERE account_id=${target}`).length,0);
  await db`UPDATE hub_membership SET is_owner=false WHERE org_id=${org}`;
  assert.equal(await historyOwnerPage.evaluate(async()=>(await fetch("/api/owner")).status),403);
  assert.equal((await historyOwnerPage.request.get(historyBase)).status(),403);
  await historyOwnerPage.close();
  console.log("SP-04F owner-only history, archived access, stable cursor, tenant and all-role denial, no domain writes and demotion PASS");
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
  const history = [];
  await exportHistory(db,org,line => history.push(JSON.parse(line)));
  assert.equal(history.every(row => row.org_id === org),true);
  const [operatorEventCount] = await db`SELECT count(*)::int AS total FROM hub_operator_event WHERE org_id=${org}`;
  assert.equal(history.filter(row => row.source === "operator").length,Number(operatorEventCount.total));
  // Six synthetic role-invite fixtures (including SP-04A analyst/contributor) add six operator events to the three baseline events.
  assert.equal(Number(operatorEventCount.total),9);
  assert.equal(history.filter(row => row.source === "owner" && row.product_id !== lifecycleProduct.id).length,3);
  assert.equal(history.filter(row => row.source === "owner" && row.product_id === lifecycleProduct.id).length,3);
  assert.equal(history.filter(row => row.source === "owner").length,6);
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
