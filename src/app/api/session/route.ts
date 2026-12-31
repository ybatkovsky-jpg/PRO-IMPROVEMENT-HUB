import { NextRequest, NextResponse } from "next/server";
import postgres from "postgres";
import { LocalSessions, lifetime } from "@/security/local-session";

const name = "__Host-hub";
const options = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" };
let sessions: LocalSessions | undefined;

function service() {
  const { HUB_ORIGIN, HUB_SESSION_KEY, HUB_TOTP_SECRETS, DATABASE_URL } = process.env;
  if (!HUB_ORIGIN?.startsWith("https://") || !DATABASE_URL || !HUB_TOTP_SECRETS ||
      !HUB_SESSION_KEY || !/^[a-f0-9]{64}$/.test(HUB_SESSION_KEY)) return null;
  if (!sessions) {
    const secrets = JSON.parse(HUB_TOTP_SECRETS);
    sessions = new LocalSessions(postgres(DATABASE_URL, { max: 5 }),
      Buffer.from(HUB_SESSION_KEY, "hex"), id => secrets[id]);
  }
  return sessions;
}

function reply(status: number, data: unknown = { ok: false }) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function handle(request: NextRequest) {
  try {
    const auth = service();
    if (!auth) return reply(503);
    const token = request.cookies.get(name)?.value ?? "";
    if (request.method === "GET") {
      const principal = await auth.resolve(token);
      return principal ? reply(200, principal) : reply(401);
    }
    if (request.headers.get("origin") !== process.env.HUB_ORIGIN) return reply(403);
    const response = reply(200, { ok: true });
    if (request.method === "DELETE") {
      await auth.logout(token);
      response.cookies.set(name, "", { ...options, maxAge: 0 });
      return response;
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(415);
    const body = await request.json().catch(() => null);
    if (!body || !["login", "password", "organizationId", "code"].every(k => typeof body[k] === "string")) {
      return reply(400);
    }
    const jwt = await auth.login(body.login, body.password, body.organizationId, body.code);
    if (!jwt) return reply(401);
    await auth.logout(token);
    response.cookies.set(name, jwt, { ...options, maxAge: lifetime });
    return response;
  } catch {
    return reply(503);
  }
}

export { handle as GET, handle as POST, handle as DELETE };
