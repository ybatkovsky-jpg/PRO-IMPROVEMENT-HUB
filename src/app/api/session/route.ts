import type { NextRequest } from "next/server";
import { config } from "@/security/access-db";
import { unseal } from "@/security/access";
import { LocalSessions } from "@/security/local-session";
import { sessionHttp } from "@/security/session-http";

let sessions: LocalSessions | undefined;

function service() {
  const env = config();
  if (!env) return null;
  if (!sessions) {
    const legacy = JSON.parse(process.env.HUB_TOTP_SECRETS ?? "{}");
    sessions = new LocalSessions(env.db, env.signing,
      (id, box) => box ? unseal(id, box, env.key) : legacy[id]);
  }
  return sessions;
}

function handle(request: NextRequest) {
  return sessionHttp(request, service, process.env.HUB_ORIGIN);
}

export { handle as GET, handle as POST, handle as DELETE };
