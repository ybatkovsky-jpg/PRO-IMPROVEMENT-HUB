import { config } from "@/security/access-db";
import { unseal } from "@/security/access";
import { LocalSessions } from "@/security/local-session";


let sessions: LocalSessions | undefined;

export function service() {
  const env = config();
  if (!env) return null;
  if (!sessions) {
    const legacy = JSON.parse(process.env.HUB_TOTP_SECRETS ?? "{}");
    sessions = new LocalSessions(env.db, env.signing,
      (id, box) => box ? unseal(id, box, env.key) : legacy[id]);
  }
  return sessions;
}

