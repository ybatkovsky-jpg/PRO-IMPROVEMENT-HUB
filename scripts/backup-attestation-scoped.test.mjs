import { describe, it, expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { signSyntheticAttestation } from "./backup-attestation.mjs";
import { verifyAuthorizedAttestationWithStore } from "./backup-attestation-scoped.mjs";

function fixture() {
  const key = generateKeyPairSync("ed25519");
  const artifact = Buffer.from("SP-04R synthetic");
  const privateKeyPem = key.privateKey.export({ type: "pkcs8", format: "pem" });
  const publicKeyPem = key.publicKey.export({ type: "spki", format: "pem" });
  const bundle = { keys: [{ keyId: "key-A", status: "active", publicKeyPem }, { keyId: "key-B", status: "active", publicKeyPem }] };
  const grant = { keyId: "key-A", sourceClusterId: "source-A", tenantId: "tenant-A" };
  const policy = { generation: 3, grants: [grant] };
  const floors = new Map([["source-A", 11], ["source-B", 11]]);
  let reads = 0;
  const writes = [];
  const store = {
    minimumForSource: async id => { reads++; return floors.get(id) ?? null; },
    compareAndAdvance: async (id, n) => {
      if (n <= (floors.get(id) ?? Infinity)) return false;
      floors.set(id, n);
      writes.push([id, n]);
      return true;
    }
  };
  const make = ({ keyId = "key-A", sourceClusterId = "source-A", tenantId = "tenant-A", sequence = 12 } = {}) => {
    const manifest = { sourceClusterId, tenantId, sequence, schemaVersion: "16", tables: [] };
    return { manifest, artifact: Buffer.from(artifact), envelope: signSyntheticAttestation(manifest, artifact, keyId, privateKeyPem), resolveTrustBundle: () => bundle };
  };
  const check = (input = make(), resolver = () => policy) => verifyAuthorizedAttestationWithStore(input, store, resolver);
  return { bundle, grant, policy, floors, writes, store, make, check, reads: () => reads };
}

describe("SP-04R offline scoped attestation authorization", () => {
  it("allows only exact key/source/tenant scope and denies signed cross-scope candidates before DB reads", async () => {
    const f = fixture();
    for (const override of [{ keyId:"key-B" }, { sourceClusterId:"source-B" }, { tenantId:"tenant-B" }]) {
      expect(await f.check(f.make(override))).toMatchObject({ ok:false, reason:"SOURCE_SCOPE_DENIED" });
    }
    expect(f.reads()).toBe(0);
    expect(f.writes).toEqual([]);
    const exact = await f.check();
    expect(exact.ok).toBe(true);
    expect(exact.identity).toMatchObject({ keyId:"key-A", sourceClusterId:"source-A", tenantId:"tenant-A", sequence:12 });
    expect(f.writes).toEqual([]);
    expect(await exact.commitSequence()).toBe(true);
    expect(f.writes).toEqual([["source-A", 12]]);
    expect(f.floors.get("source-B")).toBe(11);
  });

  it("fails closed for missing, unavailable, duplicate, malformed and wildcard policy entries", async () => {
    const f = fixture();
    expect(await f.check(f.make(), null)).toMatchObject({ ok:false, reason:"SCOPE_POLICY_UNAVAILABLE" });
    expect(await f.check(f.make(), () => { throw Error("offline"); })).toMatchObject({ ok:false, reason:"SCOPE_POLICY_UNAVAILABLE" });
    for (const policy of [
      { generation: -1, grants:[f.grant] },
      { generation: 3, grants:[f.grant, { ...f.grant }] },
      { generation: 3, grants:[f.grant, { ...f.grant, tenantId:"*" }] },
      { generation: 3, grants:[f.grant, { ...f.grant, sourceClusterId:"" }] }
    ]) expect(await f.check(f.make(), () => policy)).toMatchObject({ ok:false, reason:"MALFORMED_SCOPE_POLICY" });
    expect(await f.check(f.make({ tenantId:"" }))).toMatchObject({ ok:false, reason:"MALFORMED_SCOPE_IDENTITY" });
    expect(f.reads()).toBe(0);
    expect(f.writes).toEqual([]);
  });

  it("observes revoked or removed trust keys before commit", async () => {
    const f = fixture();
    const a = await f.check(), b = await f.check();
    expect(a.ok && b.ok).toBe(true);
    f.bundle.keys[0].status = "revoked";
    await expect(a.commitSequence()).rejects.toThrow("REVOKED_KEY");
    f.bundle.keys = f.bundle.keys.filter(k => k.keyId !== "key-A");
    await expect(b.commitSequence()).rejects.toThrow("UNKNOWN_KEY");
    expect(f.writes).toEqual([]);
  });

  it("rejects observed scope removal, outage and generation rollback before any write", async () => {
    const f = fixture();
    let unavailable = false;
    const resolver = () => { if (unavailable) throw Error("offline"); return f.policy; };
    const a = await f.check(f.make(), resolver), b = await f.check(f.make(), resolver), c = await f.check(f.make(), resolver);
    expect(a.ok && b.ok && c.ok).toBe(true);
    f.policy.grants = [];
    await expect(a.commitSequence()).rejects.toThrow("SOURCE_SCOPE_DENIED");
    f.policy.grants = [f.grant];
    unavailable = true;
    await expect(b.commitSequence()).rejects.toThrow("SCOPE_POLICY_UNAVAILABLE");
    unavailable = false;
    f.policy.generation = 2;
    await expect(c.commitSequence()).rejects.toThrow("STALE_SCOPE_POLICY");
    expect(f.writes).toEqual([]);
  });

  it("owns the authenticated snapshot and store methods across caller mutation", async () => {
    const f = fixture();
    const input = f.make();
    const verified = await f.check(input);
    expect(verified.ok).toBe(true);
    input.manifest.sourceClusterId = "source-B";
    input.manifest.tenantId = "tenant-B";
    input.manifest.sequence = 999;
    input.artifact.fill(0);
    input.envelope.keyId = "key-B";
    input.resolveTrustBundle = () => null;
    f.store.compareAndAdvance = () => { throw Error("replacement"); };
    expect(await verified.commitSequence()).toBe(true);
    expect(f.writes).toEqual([["source-A", 12]]);
  });

  it("allows a newer scope generation with the same grant and rechecks sequence replay", async () => {
    const f = fixture();
    const a = await f.check(), b = await f.check();
    expect(a.ok && b.ok).toBe(true);
    f.policy.generation++;
    expect(await a.commitSequence()).toBe(true);
    await expect(b.commitSequence()).rejects.toThrow("STALE_SEQUENCE");
    expect(f.writes).toEqual([["source-A", 12]]);
  });
});
