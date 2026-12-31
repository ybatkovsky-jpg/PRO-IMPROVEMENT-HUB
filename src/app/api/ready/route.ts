import { NextResponse } from "next/server";
import { readRuntimeConfig } from "@/lib/env";
import { config } from "@/security/access-db";

export const dynamic = "force-dynamic";

export async function GET() {
  let ready = false;
  try {
    readRuntimeConfig();
    const env = config();
    if (env && !process.env.HUB_TOTP_SECRETS) {
      // Resolve columns and check SELECT permissions without reading account data.
      const [row] = await env.db`SELECT
        NOT pg_is_in_recovery() AND current_setting('transaction_read_only') = 'off'
        AND has_table_privilege('hub_request_window','INSERT')
        AND has_table_privilege('hub_request_window','UPDATE')
        AND has_table_privilege('hub_owner_event','INSERT')
        AND NOT has_table_privilege('hub_owner_event','DELETE')
        AND NOT has_table_privilege('hub_owner_event','UPDATE')
        AND NOT has_table_privilege('hub_operator_event','INSERT')
        AND NOT has_table_privilege('hub_owner_event','TRUNCATE')
        AS restricted`;
      if (row?.restricted) {
        await env.db`SELECT a.totp_box,m.is_owner,s.public_ref,b.purpose,g.role,
          p.is_active,o.name,e.details,w.denied FROM hub_account a,hub_membership m,
          hub_session s,hub_activation b,hub_grant g,hub_product p,hub_organization o,
          hub_owner_event e,hub_request_window w LIMIT 0`;
        ready = true;
      }
    }
  } catch { /* Do not expose configuration or database exceptions. */ }
  return NextResponse.json({ status: ready ? "ready" : "not_ready" }, {
    status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" },
  });
}
