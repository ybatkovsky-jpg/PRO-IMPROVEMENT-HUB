import { createHmac, timingSafeEqual } from "node:crypto";
import type { Sql } from "postgres";
import { config } from "./access-db";

const limits = { login: 60, access: 30, owner: 180, feedback: 180, requests: 180, workItems: 120 };
const perSource = { login: 10, access: 8, owner: 60, feedback: 60, requests: 60, workItems: 40 };
type Route = keyof typeof limits;

export function proxyModeValid(
  key: string | undefined,
  required: string | undefined,
  sessionKey?: string,
  mfaKey?: string,
  previousKey = process.env.HUB_PROXY_KEY_PREVIOUS,
) {
  if (required !== undefined && required !== "true" && required !== "false") return false;
  if (key === undefined) return required !== "true" && previousKey === undefined;
  if (!/^[a-f0-9]{64}$/.test(key) || key === sessionKey || key === mfaKey) return false;
  if (previousKey !== undefined &&
      (!/^[a-f0-9]{64}$/.test(previousKey) || previousKey === key ||
       previousKey === sessionKey || previousKey === mfaKey)) return false;
  return true;
}

export function proxyConfigured(
  key = process.env.HUB_PROXY_KEY,
) {
  const configured = process.env.HUB_PROXY_REQUIRED;
  // A malformed explicit value is a configuration error in every environment.
  if (configured !== undefined && configured !== "true" && configured !== "false") return false;
  // Public production deployments must never silently fall back to direct mode,
  // even when the flag is missing or explicitly set to false.
  const required = process.env.NODE_ENV === "production" ? "true" : configured;
  return proxyModeValid(key, required, process.env.HUB_SESSION_KEY, process.env.HUB_MFA_KEY,
    process.env.HUB_PROXY_KEY_PREVIOUS);
}

// null means direct mode. false means a required proxy assertion failed.
export function sourceTag(headers: Headers, route: Route, key = process.env.HUB_PROXY_KEY) {
  if (key === undefined) return null;
  const tag = headers.get("x-hub-source") ?? "";
  const time = headers.get("x-hub-time") ?? "";
  const signature = headers.get("x-hub-signature") ?? "";
  if (!proxyConfigured(key) || !/^[a-f0-9]{64}$/.test(tag) ||
      !/^[a-f0-9]{64}$/.test(signature) || !/^\d{10}$/.test(time) ||
      Math.abs(Date.now()/1000 - Number(time)) > 30) return false;
  const supplied = Buffer.from(signature,"hex");
  const keys = [key,process.env.HUB_PROXY_KEY_PREVIOUS].filter((value): value is string => value !== undefined);
  let accepted = false;
  for (const candidate of keys) {
    const expected = createHmac("sha256",Buffer.from(candidate,"hex"))
      .update([route,time,tag].join(".")).digest();
    accepted = timingSafeEqual(expected,supplied) || accepted;
  }
  return accepted ? tag : false;
}

export async function counted(db: Sql, route: Route, run: () => Promise<Response>,
  source: string | false | null = null) {
  const block = () => new Response(null,{status:429,headers:{"Retry-After":"60","Cache-Control":"no-store"}});
  async function record(response: Response, reason: string, sourceTag: string | null = null) {
    await db`INSERT INTO hub_denial(route,status,reason,source_tag)
      VALUES (${route},${response.status},${reason},${sourceTag})`;
    return response;
  }

  // Count every POST before source checks: invalid proxy assertions must not bypass
  // the installation-wide quota or create an unbounded denial-log write path.
  const [window] = await db`INSERT INTO hub_request_window(minute,route)
    VALUES (date_trunc('minute',clock_timestamp()),${route})
    ON CONFLICT (minute,route) DO UPDATE SET attempts=hub_request_window.attempts+1
    RETURNING minute,attempts`;
  const limited = Number(window.attempts) > limits[route];

  if (source === false || limited) {
    await db`UPDATE hub_request_window SET denied=denied+1
      WHERE minute=${window.minute} AND route=${route}`;
    if (limited) {
      // One representative row per route/minute; the aggregate counter retains all denials.
      if (Number(window.attempts) === limits[route] + 1)
        return record(block(),"global_limit");
      return block();
    }
    // Invalid proxy assertions are aggregated; at most one sample is persisted per minute.
    if (Number(window.attempts) === 1)
      return record(new Response(null,{status:403,headers:{"Cache-Control":"no-store"}}),"proxy");
    return new Response(null,{status:403,headers:{"Cache-Control":"no-store"}});
  }

  if (source) {
    const [row] = await db`INSERT INTO hub_source_window(minute,route,source_tag)
      VALUES (${window.minute},${route},${source})
      ON CONFLICT (minute,route,source_tag) DO UPDATE SET attempts=hub_source_window.attempts+1
      RETURNING attempts`;
    if (Number(row.attempts) > perSource[route]) {
      await db`UPDATE hub_request_window SET denied=denied+1
        WHERE minute=${window.minute} AND route=${route}`;
      // Persist only the first over-limit event for this source/minute.
      if (Number(row.attempts) === perSource[route] + 1)
        return record(block(),"source_limit",source);
      return block();
    }
  }

  const result = await run();
  if (result.status >= 400 && result.status < 500) {
    await db`UPDATE hub_request_window SET denied=denied+1
      WHERE minute=${window.minute} AND route=${route}`;
    return record(result,"handler",source || null);
  }
  return result;
}

export async function guarded(route: Route, request: Request, run: () => Promise<Response>) {
  try {
    const env = config();
    if (env && proxyConfigured()) return await counted(env.db, route, run, sourceTag(request.headers,route));
  } catch { /* No fallback to unmetered access. */ }
  return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
}
