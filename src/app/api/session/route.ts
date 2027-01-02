import { guarded } from "@/security/request-window";
import type { NextRequest } from "next/server";
import { service } from "@/security/session-service";
import { sessionHttp } from "@/security/session-http";

function handle(request: NextRequest) {
  return sessionHttp(request, service, process.env.HUB_ORIGIN);
}

function post(request: NextRequest) {
  return guarded("login", request, () => handle(request));
}

export { handle as GET, post as POST, handle as DELETE };
