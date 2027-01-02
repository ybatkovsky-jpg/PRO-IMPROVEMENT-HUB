import { describe, it, expect } from "vitest";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import postgres from "postgres";
import { signSyntheticAttestation } from "./backup-attestation.mjs";
import { createOfflineSequenceStore, verifyAttestationWithStore } from "./backup-sequence-postgres.mjs";

const url = process.env.HUB_TEST_DATABASE_URL;
if (process.env.CI === "true" && !url) throw Error("SP-04Q requires the disposable CI database");
if (url) {
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) || parsed.hostname !== "127.0.0.1" || parsed.port !== "5432" || parsed.pathname !== "/hub_test" || parsed.username !== "postgres") throw Error("SP-04Q must use disposable loopback hub_test");
}

async function fixture(run) {
  const schema = "sp04q_" + randomUUID().replaceAll("-", "");
  const a = postgres(url, { max: 1 }), b = postgres(url, { max: 1 });
  const sqlTable = '"' + schema + '".sequence_state';
  let closedB = false;
  try {
    await a.unsafe('CREATE SCHEMA "' + schema + '"');
    await a.unsafe("CREATE TABLE " + sqlTable + " (source_id text PRIMARY KEY, last_sequence bigint NOT NULL CHECK(last_sequence BETWEEN -1 AND 9007199254740991))");
    await a.unsafe("INSERT INTO " + sqlTable + " VALUES ('source-A',11), ('source-B',11)");
    const storeA = createOfflineSequenceStore(a, schema), storeB = createOfflineSequenceStore(b, schema);
    const key = generateKeyPairSync("ed25519");
    const artifact = Buffer.from("SP-04Q synthetic only");
    const publicKeyPem = key.publicKey.export({ type: "spki", format: "pem" });
    const privateKeyPem = key.privateKey.export({ type: "pkcs8", format: "pem" });
    const make = (sourceClusterId = "source-A", sequence = 12) => {
      const manifest = { sourceClusterId, tenantId: "tenant-A", sequence, schemaVersion: "16", tables: [] };
      return { manifest, artifact, envelope: signSyntheticAttestation(manifest, artifact, "fixture", privateKeyPem), resolveTrustBundle: () => ({ keys: [{ keyId: "fixture", status: "active", publicKeyPem }] }) };
    };
    const snapshot = () => a.unsafe("SELECT source_id, last_sequence FROM " + sqlTable + " ORDER BY source_id");
    const closeB = async () => { await b.end(); closedB = true; };
    await run({ a, b, schema, sqlTable, storeA, storeB, make, snapshot, closeB });
  } finally {
    try { if (!closedB) await b.end(); }
    finally { try { await a.unsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE'); } finally { await a.end(); } }
  }
}

describe.skipIf(!url)("SP-04Q disposable PostgreSQL sequence policy", () => {
  it("uses separate DB sessions and allows exactly one same-sequence commit, independent source advancement", async () => {
    await fixture(async f => {
      const [pa] = await f.a`SELECT pg_backend_pid() AS pid`, [pb] = await f.b`SELECT pg_backend_pid() AS pid`;
      expect(pa.pid).not.toBe(pb.pid);
      const before = await f.snapshot();
      const [a, b] = await Promise.all([verifyAttestationWithStore(f.make(), f.storeA), verifyAttestationWithStore(f.make(), f.storeB)]);
      expect(a.ok && b.ok).toBe(true);
      expect(await f.snapshot()).toEqual(before);
      const results = await Promise.allSettled([a.commitSequence(), b.commitSequence()]);
      expect(results.filter(x => x.status === "fulfilled" && x.value === true)).toHaveLength(1);
      expect(results.filter(x => x.status === "rejected" && x.reason.message === "sequence commit rejected")).toHaveLength(1);
      expect(await f.storeA.minimumForSource("source-A")).toBe(12);
      expect(await f.storeA.minimumForSource("source-B")).toBe(11);
      expect(await verifyAttestationWithStore(f.make(), f.storeB)).toMatchObject({ ok:false, reason:"STALE_SEQUENCE" });
      const other = await verifyAttestationWithStore(f.make("source-B"), f.storeB);
      expect(other.ok).toBe(true);
      expect(await other.commitSequence()).toBe(true);
      expect(await f.storeA.minimumForSource("source-B")).toBe(12);
      console.log("SP-04Q_PG_ATOMIC_COMPARE_ADVANCE_PASS");
    });
  });

  it("preserves the floor across client reconnect and refuses unknown sources, stale or invalid attestations", async () => {
    await fixture(async f => {
      const input = f.make("source-A", 15);
      const accepted = await verifyAttestationWithStore(input, f.storeB);
      expect(accepted.ok).toBe(true);
      input.manifest.sourceClusterId = "source-B";
      input.manifest.sequence = 999;
      expect(await accepted.commitSequence()).toBe(true);
      await f.closeB();
      const reconnect = postgres(url, { max: 1 });
      try {
        const store = createOfflineSequenceStore(reconnect, f.schema);
        expect(await store.minimumForSource("source-A")).toBe(15);
        expect(await store.minimumForSource("source-B")).toBe(11);
        const before = await f.snapshot();
        for (const n of [12, 15]) expect(await verifyAttestationWithStore(f.make("source-A", n), store)).toMatchObject({ ok:false, reason:"STALE_SEQUENCE" });
        expect(await verifyAttestationWithStore(f.make("unregistered", 16), store)).toMatchObject({ ok:false, reason:"UNKNOWN_SOURCE" });
        expect(await store.compareAndAdvance("unregistered", 16)).toBe(false);
        const bad = f.make("source-A", 16);
        bad.envelope.signature = Buffer.alloc(64).toString("base64");
        expect(await verifyAttestationWithStore(bad, store)).toMatchObject({ ok:false, reason:"BAD_SIGNATURE" });
        expect(await f.snapshot()).toEqual(before);
      } finally { await reconnect.end(); }
      console.log("SP-04Q_PG_RECONNECT_REPLAY_UNKNOWN_PASS");
    });
  });

  it("fails closed on database read/commit failure and rolls back transactional sequence mutations", async () => {
    await fixture(async f => {
      const before = await f.snapshot();
      await expect(f.a.begin(async tx => {
        const store = createOfflineSequenceStore(tx, f.schema);
        const trial = await verifyAttestationWithStore(f.make(), store);
        expect(trial.ok).toBe(true);
        expect(await trial.commitSequence()).toBe(true);
        expect(await store.minimumForSource("source-A")).toBe(12);
        throw Error("synthetic transaction interruption");
      })).rejects.toThrow("synthetic transaction interruption");
      expect(await f.snapshot()).toEqual(before);
      const trial = await verifyAttestationWithStore(f.make(), f.storeB);
      expect(trial.ok).toBe(true);
      await f.closeB();
      expect(await verifyAttestationWithStore(f.make(), f.storeB)).toMatchObject({ ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" });
      await expect(trial.commitSequence()).rejects.toThrow();
      expect(await f.snapshot()).toEqual(before);
      const retry = await verifyAttestationWithStore(f.make(), f.storeA);
      expect(retry.ok).toBe(true);
      expect(await retry.commitSequence()).toBe(true);
      expect(await f.storeA.minimumForSource("source-A")).toBe(12);
      console.log("SP-04Q_PG_ROLLBACK_OUTAGE_RETRY_PASS");
    });
  });
});
