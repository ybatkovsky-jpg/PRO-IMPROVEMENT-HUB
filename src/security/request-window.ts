import type { Sql } from "postgres";
import { config } from "./access-db";

const limits = { login: 60, access: 30, owner: 180 };
type Route = keyof typeof limits;

export async function counted(db: Sql, route: Route, run: () => Promise<Response>) {
  const [window] = await db`INSERT INTO hub_request_window(minute,route)
    VALUES (date_trunc('minute',clock_timestamp()),${route})
    ON CONFLICT (minute,route) DO UPDATE SET attempts=hub_request_window.attempts+1
    RETURNING minute,attempts`;
  const result = Number(window.attempts) > limits[route]
    ? new Response(null, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } })
    : await run();
  if (result.status >= 400 && result.status < 500)
    await db`UPDATE hub_request_window SET denied=denied+1
      WHERE minute=${window.minute} AND route=${route}`;
  return result;
}

export async function guarded(route: Route, run: () => Promise<Response>) {
  try {
    const env = config();
    if (env) return await counted(env.db, route, run);
  } catch { /* No fallback to unmetered access. */ }
  return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
}
