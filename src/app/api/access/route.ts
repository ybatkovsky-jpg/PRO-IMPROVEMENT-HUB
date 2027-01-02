import { guarded } from "@/security/request-window";
import { NextResponse } from "next/server";
import { activate } from "@/security/access";
import { config } from "@/security/access-db";
import { readJsonBody } from "@/security/request-body";

export function POST(request: Request) {
  return guarded("access", request, () => handle(request));
}

async function handle(request: Request) {
  const reply = (status: number, body: unknown = {}) =>
    NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const env = config();
    if (!env) return reply(503);
    if (request.headers.get("origin") !== process.env.HUB_ORIGIN) return reply(403);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(415);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return reply(parsed.status);
    const body = parsed.value;
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply(400);
    const result = await activate(env.db, env.key, body as Record<string, unknown>);
    return result ? reply(200, result) : reply(400);
  } catch {
    return reply(503);
  }
}
