import { describe, it, expect } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { canonicalManifestBytes, artifactDigest, signSyntheticAttestation, verifyAttestation } from "./backup-attestation.mjs";

const pem = key => key.export({ type: key.type === "private" ? "pkcs8" : "spki", format: "pem" });
function fixture() {
  const key = generateKeyPairSync("ed25519");
  const artifact = Buffer.from("SP-04P synthetic bytes");
  const manifest = { sourceClusterId: "source-A", tenantId: "tenant-A", sequence: 12, schemaVersion: "16", tables: [] };
  const makeEnvelope = (m = manifest, keyId = "active") => signSyntheticAttestation(m, artifact, keyId, pem(key.privateKey));
  const entry = { keyId: "active", status: "active", publicKeyPem: pem(key.publicKey) };
  const floors = new Map([["source-A", 11], ["source-B", 11]]);
  const commits = [];
  const policy = {
    minimumForSource: id => floors.get(id) ?? -1,
    commit: (id, n) => {
      if (n <= (floors.get(id) ?? -1)) throw Error("stale/replay");
      floors.set(id, n);
      commits.push([id, n]);
      return true;
    }
  };
  const check = (overrides = {}) => verifyAttestation({
    manifest, artifact, envelope: makeEnvelope(), resolveTrustBundle: () => ({ keys: [entry] }), sequencePolicy: policy, ...overrides
  });
  return { key, artifact, manifest, makeEnvelope, entry, floors, commits, policy, check };
}

describe("SP-04P offline attestation verified identity", () => {
  it("commits exactly the signed source and sequence after caller mutation", () => {
    const f = fixture();
    const verified = f.check();
    expect(verified.ok).toBe(true);
    expect(f.commits).toEqual([]);
    f.manifest.sourceClusterId = "source-B";
    f.manifest.sequence = 999;
    f.policy.commit = () => { throw Error("replacement"); };
    expect(verified.commitSequence()).toBe(true);
    expect(f.commits).toEqual([["source-A", 12]]);
    expect(f.floors.get("source-B")).toBe(11);
  });

  it("snapshots the signed identity before the policy callback can mutate input", () => {
    const f = fixture();
    const envelope = f.makeEnvelope();
    f.policy.minimumForSource = id => {
      f.manifest.sourceClusterId = "source-B";
      f.manifest.sequence = 999;
      return f.floors.get(id);
    };
    const verified = f.check({ envelope });
    expect(verified.ok).toBe(true);
    expect(verified.commitSequence()).toBe(true);
    expect(f.commits).toEqual([["source-A", 12]]);
  });

  it("advances two independent source identities and rejects replay only for that source", () => {
    const f = fixture();
    const other = { ...f.manifest, sourceClusterId: "source-B" };
    const a = f.check(), b = f.check({ manifest: other, envelope: f.makeEnvelope(other) });
    expect(a.ok && b.ok).toBe(true);
    a.commitSequence();
    expect(f.floors.get("source-B")).toBe(11);
    b.commitSequence();
    expect(f.commits).toEqual([["source-A", 12], ["source-B", 12]]);
    expect(f.check()).toMatchObject({ ok: false, reason: "STALE_SEQUENCE" });
    expect(f.check({ manifest: other, envelope: f.makeEnvelope(other) })).toMatchObject({ ok: false, reason: "STALE_SEQUENCE" });
  });

  it("binds the key ID in the signed domain even when key aliases share the same public key", () => {
    const f = fixture();
    const bundle = { keys: [f.entry, { ...f.entry, keyId: "alias" }] };
    const check = envelope => f.check({ envelope, resolveTrustBundle: () => bundle });
    expect(check({ ...f.makeEnvelope(), keyId: "alias" })).toMatchObject({ ok: false, reason: "BAD_SIGNATURE" });
    expect(check(f.makeEnvelope(f.manifest, "alias")).ok).toBe(true);
    expect(f.commits).toEqual([]);
  });

  it("rejects legacy unbound signatures, noncanonical base64 and wrong signature lengths", () => {
    const f = fixture();
    const envelope = f.makeEnvelope();
    const payload = canonicalManifestBytes({ manifest: f.manifest, artifactDigest: artifactDigest(f.artifact) });
    const legacy = { ...envelope, signature: sign(null, payload, f.key.privateKey).toString("base64") };
    expect(f.check({ envelope: legacy })).toMatchObject({ ok: false, reason: "BAD_SIGNATURE" });
    for (const bad of [{ ...envelope, payload: envelope.payload + "\n" }, { ...envelope, signature: envelope.signature + "!" }, { ...envelope, signature: Buffer.alloc(63).toString("base64") }]) {
      expect(f.check({ envelope: bad })).toMatchObject({ ok: false, reason: "MALFORMED_ENVELOPE" });
    }
    expect(f.commits).toEqual([]);
  });

  it("rejects the entire malformed bundle, including unrelated or revoked bad key material", () => {
    const f = fixture();
    const other = generateKeyPairSync("x25519");
    const wrongEd = generateKeyPairSync("ed448");
    for (const publicKeyPem of ["not a PEM", pem(other.publicKey), pem(wrongEd.publicKey), pem(f.key.privateKey), f.entry.publicKeyPem + f.entry.publicKeyPem]) {
      for (const status of ["active", "revoked"]) {
        expect(f.check({ resolveTrustBundle: () => ({ keys: [f.entry, { keyId: "other", status, publicKeyPem }] }) })).toMatchObject({ ok: false, reason: "MALFORMED_TRUST_BUNDLE" });
      }
    }
    expect(() => signSyntheticAttestation(f.manifest, f.artifact, "wrong", pem(wrongEd.privateKey))).toThrow("Ed25519");
    expect(f.commits).toEqual([]);
  });

  it("rejects signed invalid source identities and sequences before consulting the sequence policy", () => {
    const f = fixture();
    let reads = 0;
    const sequencePolicy = { ...f.policy, minimumForSource: () => { reads++; return -1; } };
    for (const changes of [{ sourceClusterId: "" }, { sourceClusterId: " A " }, { sourceClusterId: 123 }, { sequence: -1 }, { sequence: 1.5 }, { sequence: Number.MAX_SAFE_INTEGER + 1 }]) {
      const manifest = { ...f.manifest, ...changes };
      expect(f.check({ manifest, envelope: f.makeEnvelope(manifest), sequencePolicy })).toMatchObject({ ok:false, reason:"MALFORMED_MANIFEST" });
    }
    expect(reads).toBe(0);
    expect(f.commits).toEqual([]);
  });

  it("does not treat explicit sync or async policy rejection as a successful commit", async () => {
    const f = fixture();
    const base = { minimumForSource: () => 11 };
    const sync = f.check({ sequencePolicy: { ...base, commit: () => false } });
    const asyncResult = f.check({ sequencePolicy: { ...base, commit: async () => false } });
    expect(sync.ok && asyncResult.ok).toBe(true);
    expect(() => sync.commitSequence()).toThrow("sequence commit rejected");
    await expect(asyncResult.commitSequence()).rejects.toThrow("sequence commit rejected");
    expect(f.commits).toEqual([]);
  });
});
