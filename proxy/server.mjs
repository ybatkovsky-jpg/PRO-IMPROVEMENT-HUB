import { readFile } from "node:fs/promises";
import { createTrustedProxyServer } from "./trusted-proxy.mjs";

const required = ["HUB_PROXY_KEY","HUB_PROXY_SOURCE_KEY","HUB_PROXY_TLS_KEY_FILE","HUB_PROXY_TLS_CERT_FILE","HUB_PROXY_EXTERNAL_HOST"];
for (const name of required) if (!process.env[name]) throw new Error("Missing required proxy setting: " + name);
const tlsKey = await readFile(process.env.HUB_PROXY_TLS_KEY_FILE);
const tlsCert = await readFile(process.env.HUB_PROXY_TLS_CERT_FILE);
const appHost = process.env.HUB_APP_HOST ?? "127.0.0.1";
const appPort = Number(process.env.HUB_APP_PORT ?? "3000");
const bindHost = process.env.HUB_PROXY_BIND ?? "0.0.0.0";
const bindPort = Number(process.env.HUB_PROXY_PORT ?? "443");
const server = createTrustedProxyServer({
  tlsKey,tlsCert,upstreamHost:appHost,upstreamPort:appPort,
  signingKey:process.env.HUB_PROXY_KEY,sourceKey:process.env.HUB_PROXY_SOURCE_KEY,
  externalHost:process.env.HUB_PROXY_EXTERNAL_HOST,
});
await new Promise((resolve,reject) => {
  server.once("error",reject);
  server.listen(bindPort,bindHost,resolve);
});
console.log("Trusted proxy listening on " + bindHost + ":" + bindPort);
async function stop() {
  await new Promise(resolve => server.close(resolve));
  process.exit(0);
}
process.once("SIGTERM",stop);
process.once("SIGINT",stop);
