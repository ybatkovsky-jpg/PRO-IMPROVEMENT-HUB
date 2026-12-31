import { NextRequest, NextResponse } from "next/server";
import { LocalSessions, lifetime } from "./local-session";
import { readJsonBody } from "./request-body";

const name = "__Host-hub";
const options = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" };

function reply(status: number, data: unknown = { ok: false }) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function sessionHttp(request: NextRequest, service: () => LocalSessions | null, origin: string | undefined) {
  try {
    const auth = service();
    if (!auth) return reply(503);
    const token = request.cookies.get(name)?.value ?? "";
    if (request.method === "GET") {
      const principal = await auth.resolve(token);
      return principal ? reply(200, principal) : reply(401);
    }
    if (request.headers.get("origin") !== origin) return reply(403);
    const response = reply(200, { ok: true });
    if (request.method === "DELETE") {
      await auth.logout(token);
      response.cookies.set(name, "", { ...options, maxAge: 0 });
      return response;
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(415);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return reply(parsed.status);
    const body = parsed.value;
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400);
    const data = body as Record<string, unknown>;
    if (!["login", "password", "organizationId", "code"].every(k => typeof data[k] === "string")) {
      return reply(400);
    }
    const jwt = await auth.login(data.login as string, data.password as string,
      data.organizationId as string, data.code as string);
    if (!jwt) return reply(401);
    await auth.logout(token);
    response.cookies.set(name, jwt, { ...options, maxAge: lifetime });
    return response;
  } catch {
    return reply(503);
  }
}

