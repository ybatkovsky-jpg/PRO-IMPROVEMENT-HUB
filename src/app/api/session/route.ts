import type { NextRequest } from "next/server";
import postgres from "postgres";
import { LocalSessions } from "@/security/local-session";
import { sessionHttp } from "@/security/session-http";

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

function handle(request: NextRequest) {
  return sessionHttp(request, service, process.env.HUB_ORIGIN);
}

export { handle as GET, handle as POST, handle as DELETE };
