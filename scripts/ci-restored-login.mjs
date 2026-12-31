import { readFile } from "node:fs/promises";
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:https";
import { strict as assert } from "node:assert";
import { request } from "playwright-core";
import { TOTP } from "otpauth";
import next from "next";
import postgres from "postgres";

process.on("uncaughtException", error => { console.error("Fatal uncaught exception", error); process.exitCode = 1; });
process.on("unhandledRejection", reason => { console.error("Fatal unhandled rejection", reason); process.exitCode = 1; });

const origin = "https://127.0.0.1:3444";
const url = "postgres://hub_ci_web:disposable@127.0.0.1:5433/hub_restore";
const { RUNNER_TEMP, CI_RESTORE_PASSWORD, CI_RESTORE_SECRET, CI_RESTORE_ORG } = process.env;
if (!CI_RESTORE_SECRET || !CI_RESTORE_PASSWORD || !CI_RESTORE_ORG) throw Error("Missing test fixture");
Object.assign(process.env,{
  DATABASE_URL:url,
  HUB_ORIGIN:origin,
  HUB_PROXY_KEY:randomBytes(32).toString("hex"),
  HUB_PROXY_REQUIRED:"true",
});
const app = next({dev:false,hostname:"127.0.0.1",port:3444});
const db = postgres(url,{max:1});
let server, client;
try {
  const [state] = await db`SELECT current_database() AS name, last_totp_step FROM hub_account WHERE login='tester'`;
  assert.equal(state.name,"hub_restore");
  await app.prepare();
  const handler = app.getRequestHandler();
  const sourceTag = randomBytes(32).toString("hex");
  server = createServer({
    key:await readFile(RUNNER_TEMP+"/key.pem"),cert:await readFile(RUNNER_TEMP+"/cert.pem"),
  },(req,res) => {
    const route = req.url === "/api/session" ? "login" : null;
    if (req.method === "POST" && route) {
      const time = String(Math.floor(Date.now()/1000));
      req.headers["x-hub-source"] = sourceTag;
      req.headers["x-hub-time"] = time;
      req.headers["x-hub-signature"] = createHmac("sha256",Buffer.from(process.env.HUB_PROXY_KEY,"hex"))
        .update([route,time,sourceTag].join(".")).digest("hex");
    }
    return handler(req,res);
  });
  await new Promise(resolve => server.listen(3444,"127.0.0.1",resolve));
  client = await request.newContext({baseURL:origin,ignoreHTTPSErrors:true,extraHTTPHeaders:{Origin:origin}});
  assert.equal((await client.get("/api/ready")).status(),200);
  assert.equal((await client.get("/api/session")).status(),401);
  const delay = (Number(state.last_totp_step)+1)*30000 + 200 - Date.now();
  if (delay > 0) await new Promise(resolve => setTimeout(resolve,delay));
  if (Date.now()%30000 > 25000) await new Promise(resolve => setTimeout(resolve,30200-Date.now()%30000));
  const code = new TOTP({secret:CI_RESTORE_SECRET}).generate();
  const response = await client.post("/api/session",{data:{
    login:"tester",organizationId:CI_RESTORE_ORG,password:CI_RESTORE_PASSWORD,code,
  }});
  assert.equal(response.status(),200);
  assert.equal((await client.get("/api/session")).status(),200);
  assert.equal((await client.get("/api/owner")).status(),403);
  assert.equal((await client.delete("/api/session")).status(),200);
  assert.equal((await client.get("/api/session")).status(),401);
  console.log("Restored cluster HTTPS MFA login, demotion and logout PASS");
} catch (error) {
  console.error("Restored cluster MFA acceptance failed",error);
  process.exitCode = 1;
} finally {
  await client?.dispose();
  server?.close();
  await app.close();
  await db.end();
}
