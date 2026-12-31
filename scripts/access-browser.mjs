import { readFile } from "node:fs/promises";
import { createServer } from "node:https";
import { randomBytes, randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import { chromium } from "playwright-core";
import postgres from "postgres";
import { TOTP } from "otpauth";
import next from "next";
import { issue } from "./issue-access.mjs";

const url = process.env.HUB_TEST_DATABASE_URL;
if (!url || new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/hub_test")
  throw Error("Disposable loopback hub_test required");
const origin = "https://127.0.0.1:3443";
Object.assign(process.env, {
  DATABASE_URL: url, HUB_ORIGIN: origin, HUB_SESSION_KEY: randomBytes(32).toString("hex"),
  HUB_MFA_KEY: randomBytes(32).toString("hex"),
});
const db = postgres(url, { max: 1 });
const app = next({ dev: false, hostname: "127.0.0.1", port: 3443 });
const login = "tester";
const org = randomUUID();
const dir = process.env.RUNNER_TEMP;
let browser, server;
async function freshCode(otp) {
  const ms = Date.now() % 30000;
  if (ms > 25000) await new Promise(resolve => setTimeout(resolve, 30100 - ms));
  return otp.generate();
}

try {
  for (const migration of ["001-local-auth","002-access"])
    await db.unsafe(await readFile("db/" + migration + ".sql", "utf8"));
  await app.prepare();
  server = createServer({
    key: await readFile(dir + "/key.pem"), cert: await readFile(dir + "/cert.pem"),
  }, app.getRequestHandler());
  await new Promise(resolve => server.listen(3443, "127.0.0.1", resolve));
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  page.setDefaultTimeout(10000);
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const fill = (name, value) => page.locator('input[name="' + name + '"]').fill(value);
  const status = () => page.evaluate(async () => (await fetch("/api/session")).status);
  for (const mode of ["invite", "recover"]) {
    const password = randomBytes(22).toString("hex");
    const token = await issue(db, mode, login, org);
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
    console.log(mode + " Chrome HTTPS PASS");
  }
  await click("Выйти");
  await page.getByText("Первый вход или восстановление").waitFor();
  assert.equal(await status(), 401);
  console.log("Logout PASS");
} finally {
  await browser?.close();
  server?.close();
  await app.close();
  await db.end();
}
