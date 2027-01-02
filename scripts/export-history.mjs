import postgres from "postgres";
import { open } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function exportHistory(db, org, write) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(org)) throw Error("Invalid organization");
  await db.begin("isolation level repeatable read read only", async tx => {
    const [found] = await tx`SELECT id FROM hub_organization WHERE id=${org}`;
    if (!found) throw Error("Unknown organization");
    const rows = tx`
      SELECT 'owner' AS source,id,happened_at,org_id,actor,target,action,product_id,
        previous_role,next_role,session_ref,details FROM hub_owner_event WHERE org_id=${org}
      UNION ALL
      SELECT 'operator',id,happened_at,org_id,NULL::uuid,account_id,action,NULL::uuid,
        NULL::text,NULL::text,NULL::uuid,jsonb_build_object('operator',operator_name)
        FROM hub_operator_event WHERE org_id=${org}
      ORDER BY happened_at,source,id`;
    for await (const batch of rows.cursor(250))
      for (const row of batch) await write(JSON.stringify(row) + "\n");
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL || !process.argv[3]) throw Error("Expected organization-uuid new-file");
  const file = await open(process.argv[3],"wx",0o600);
  const db = postgres(process.env.DATABASE_URL);
  try {
    await exportHistory(db,process.argv[2],line => file.writeFile(line));
    await file.sync();
  } finally { await file.close(); await db.end(); }
}
