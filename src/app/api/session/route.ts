import type { NextRequest } from "next/server";
import { service } from "@/security/session-service";
import { sessionHttp } from "@/security/session-http";

function handle(request: NextRequest) {
  return sessionHttp(request, service, process.env.HUB_ORIGIN);
}

export { handle as GET, handle as POST, handle as DELETE };
