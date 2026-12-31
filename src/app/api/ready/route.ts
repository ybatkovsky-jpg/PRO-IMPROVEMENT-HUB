import { NextResponse } from "next/server";
import { readRuntimeConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

export function GET() {
  const config = readRuntimeConfig();
  const checks = {
    configuration: { status: "ok" as const },
    database: {
      status: "not_implemented" as const,
      detail: "Database connectivity is not part of SP-01.",
    },
  };

  return NextResponse.json(
    {
      status: "not_ready",
      service: "pro-improvement-hub",
      environment: config.nodeEnv,
      checks,
      timestamp: new Date().toISOString(),
    },
    {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
