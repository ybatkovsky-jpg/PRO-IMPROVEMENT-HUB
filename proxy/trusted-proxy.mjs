import { createHmac } from "node:crypto";
import { request as upstreamRequest } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { isIP } from "node:net";

const protectedRoutes = new Map([
  ["/api/session","login"],
  ["/api/access","access"],
  ["/api/owner","owner"],
]);
const bodyLimit = 16 * 1024;
const blockedHeaders = /^(?:x-hub-.*|x-forwarded-.*|forwarded$|x-real-ip$|x-original-url$|x-rewrite-url$|connection$|keep-alive$|proxy-connection$|transfer-encoding$|upgrade$|te$|trailer$)$/i;

export function normalizePeerAddress(address) {
  if (typeof address !== "string") return null;
  const normalized = address.startsWith("::ffff:") ? address.slice(7) : address;
  return isIP(normalized) ? normalized.toLowerCase() : null;
}

export function deriveSourceTag(address, sourceKey) {
  const peer = normalizePeerAddress(address);
  if (!peer || !/^[a-f0-9]{64}$/.test(sourceKey)) throw new Error("Invalid proxy peer or source key");
  return createHmac("sha256",Buffer.from(sourceKey,"hex"))
    .update("hub-source-v1\n" + peer).digest("hex");
}

export function signProxyAssertion(route, timestamp, tag, signingKey) {
  if (![...protectedRoutes.values(),"feedback","requests","workItems"].includes(route) ||
      !/^\d{10}$/.test(String(timestamp)) || !/^[a-f0-9]{64}$/.test(tag) ||
      !/^[a-f0-9]{64}$/.test(signingKey)) throw new Error("Invalid proxy assertion input");
  return createHmac("sha256",Buffer.from(signingKey,"hex"))
    .update([route,String(timestamp),tag].join(".")).digest("hex");
}

export function classifyProxyRoute(method,path) {
  return method==="GET" && /^\/api\/v1\/products\/[^/]+\/repository\/history$/.test(path) ? "requests"
    : method==="POST" && /^\/api\/v1\/products\/[^/]+\/repository$/.test(path) ? "owner"
    : /^\/api\/v1\/(work-items|requests\/[^/]+\/work-items)(\/|$)/.test(path) ? "workItems"
    : /^\/api\/v1\/(requests|audit-events)(\/|$)/.test(path) ? "requests"
    : /^\/api\/v1\/feedback(\/|$)/.test(path) ? "feedback"
    : method==="POST" ? protectedRoutes.get(path) : undefined;
}

export function sanitizeClientHeaders(input) {
  const output = {};
  for (const [name,value] of Object.entries(input)) {
    if (blockedHeaders.test(name)) continue;
    if (value !== undefined) output[name] = value;
  }
  return output;
}

export function createTrustedProxyServer({
  tlsKey, tlsCert, upstreamHost = "127.0.0.1", upstreamPort,
  signingKey, sourceKey, externalHost, maxBodyBytes = bodyLimit,
}) {
  if (!tlsKey || !tlsCert || !Number.isInteger(upstreamPort) || upstreamPort < 1 || upstreamPort > 65535 ||
      !isIP(upstreamHost) || !["127.0.0.1","::1"].includes(upstreamHost) ||
      !/^[a-f0-9]{64}$/.test(signingKey) || !/^[a-f0-9]{64}$/.test(sourceKey) ||
      signingKey === sourceKey || !externalHost || maxBodyBytes !== bodyLimit) {
    throw new Error("Invalid trusted proxy configuration");
  }
  const server = createHttpsServer({
    key: tlsKey, cert: tlsCert, minVersion: "TLSv1.2",
    requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 5000,
    maxHeaderSize: 16 * 1024,
  },(req,res) => {
    const noStore = {"cache-control":"no-store","x-content-type-options":"nosniff","strict-transport-security":"max-age=31536000"};
    const respond = (status) => {
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(status,{...noStore,"connection":"close"});
      res.end();
      res.once("finish",() => req.socket.destroy());
    };
    if (req.headers.host !== externalHost) return respond(421);
    const path = new URL(req.url ?? "/", "https://" + externalHost).pathname;
    const route = classifyProxyRoute(req.method,path);
    const headers = sanitizeClientHeaders(req.headers);
    headers.host = upstreamHost + ":" + upstreamPort;
    headers["x-content-type-options"] = "nosniff";
    if (route) {
      let tag;
      try { tag = deriveSourceTag(req.socket.remoteAddress,sourceKey); }
      catch { return respond(403); }
      const time = String(Math.floor(Date.now()/1000));
      headers["x-hub-source"] = tag;
      headers["x-hub-time"] = time;
      headers["x-hub-signature"] = signProxyAssertion(route,time,tag,signingKey);
    }
    const target = upstreamRequest({
      host:upstreamHost,port:upstreamPort,method:req.method,path:req.url,
      headers,timeout:10000,
    },upstream => {
      const responseHeaders = {};
      for (const [name,value] of Object.entries(upstream.headers)) {
        if (!blockedHeaders.test(name) && value !== undefined) responseHeaders[name] = value;
      }
      res.writeHead(upstream.statusCode ?? 502,{...responseHeaders,...noStore});
      upstream.pipe(res);
    });
    let timedOut = false;
    target.on("timeout",() => { timedOut = true; target.destroy(new Error("upstream timeout")); });
    target.on("error",() => { if (!res.headersSent) respond(timedOut ? 504 : 502); else res.destroy(); });
    req.on("aborted",() => target.destroy());
    if (route) {
      const declared = req.headers["content-length"];
      if (declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > maxBodyBytes)) {
        target.destroy();
        return respond(413);
      }
      const chunks = [];
      let size = 0;
      let oversized = false;
      req.on("data",chunk => {
        if (oversized) return;
        size += chunk.length;
        if (size > maxBodyBytes) {
          oversized = true;
          chunks.length = 0;
          target.destroy();
          return respond(413);
        }
        chunks.push(chunk);
      });
      req.on("end",() => { if (!oversized) target.end(Buffer.concat(chunks)); });
      req.on("error",() => target.destroy());
    } else {
      req.pipe(target);
    }
  });
  server.on("connect",(_req,socket) => socket.end("HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n"));
  server.on("upgrade",(_req,socket) => socket.end("HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\n\r\n"));
  return server;
}
