import { guarded } from "@/security/request-window";
import { NextRequest, NextResponse } from "next/server";
import { service } from "@/security/session-service";
import { config } from "@/security/access-db";
import { ownerPanel } from "@/security/owner";
import { readJsonBody } from "@/security/request-body";

async function handle(request: NextRequest) {
  const reply = (status: number, data: unknown = {}) => NextResponse.json(data,
    { status, headers: { "Cache-Control": "private, no-store" } });
  try {
    const env = config();
    const auth = service();
    if (!env || !auth) return reply(503);
    const sid = await auth.sessionId(request.cookies.get("__Host-hub")?.value ?? "");
    if (!sid) return reply(401);
    let command;
    if (request.method === "POST") {
      if (request.headers.get("origin") !== process.env.HUB_ORIGIN) return reply(403);
      if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(415);
      const parsed = await readJsonBody(request);
      if (!parsed.ok) return reply(parsed.status);
      const body = parsed.value;
      if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400);
      command = body as Record<string, unknown>;
    }
    const result = await ownerPanel(env.db, sid, command);
    return result ? reply(200, result) : reply(403);
  } catch { return reply(503); }
}
function post(request: NextRequest) {
  return guarded("owner", request, () => handle(request));
}

export { handle as GET, post as POST };
