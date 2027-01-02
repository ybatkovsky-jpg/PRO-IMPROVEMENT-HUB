import postgres from "postgres";
import { pathToFileURL } from "node:url";
import { assertRetentionTarget } from "./operator-preflight.mjs";

export async function retention(db, days, apply = false) {
  if (!Number.isInteger(days) || days < 1 || days > 3650 || typeof apply !== "boolean")
    throw Error("Expected 1..3650 days");
  return db.begin(async tx => {
    const report = { days, apply };
    for (const [table,column] of [["hub_source_window","minute"],["hub_request_window","minute"],["hub_denial","happened_at"]]) {
      const pick = tx`SELECT ctid FROM ${tx(table)}
        WHERE ${tx(column)} < now() - ${days}::integer * interval '24 hours'
        ORDER BY ${tx(column)} LIMIT 10000`;
      const [row] = apply
        ? await tx`WITH removed AS (DELETE FROM ${tx(table)} WHERE ctid IN (${pick}) RETURNING 1)
          SELECT count(*) AS total FROM removed`
        : await tx`SELECT count(*) AS total FROM (${pick}) candidates`;
      report[table] = Number(row.total);
    }
    return report;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , days, mode] = process.argv;
  if (!process.env.DATABASE_URL || process.argv.length > 4 || (mode && mode !== "--apply") || !process.stdout.isTTY)
    throw Error("Expected interactive terminal, days [--apply] and DATABASE_URL");
  const db = postgres(process.env.DATABASE_URL);
  try {
    await assertRetentionTarget(db,process.env);
    console.log(JSON.stringify(await retention(db,Number(days),mode === "--apply")));
  } finally { await db.end(); }
}
