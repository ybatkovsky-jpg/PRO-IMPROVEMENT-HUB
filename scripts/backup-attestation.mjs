import { createHash, sign, verify, createPrivateKey, createPublicKey } from "node:crypto";

export function canonicalManifestBytes(manifest) {
  const stable = value => Array.isArray(value) ? value.map(stable) :
    value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
  return Buffer.from(JSON.stringify(stable(manifest)), "utf8");
}
export function artifactDigest(bytes) { return createHash("sha256").update(bytes).digest("hex"); }

const algorithm = "Ed25519";
const validId = value => typeof value === "string" && value.length > 0 && value.trim() === value;
const signatureBytes = (keyId, payload) => canonicalManifestBytes({
  domain: "PRO-IMPROVEMENT-HUB/OFFLINE-BACKUP-ATTESTATION/v2",
  algorithm, keyId, payload: payload.toString("base64")
});
function decodeBase64(value) {
  if (typeof value !== "string" || !value) return null;
  const bytes = Buffer.from(value, "base64");
  return bytes.toString("base64") === value ? bytes : null;
}
function parseEd25519PublicKey(pem) {
  if (typeof pem !== "string") return null;
  try {
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== "ed25519") return null;
    // createPublicKey also accepts private keys and some concatenated PEM inputs.
    // The injected bundle must contain exactly a public SPKI PEM, not either.
    const normalized = pem.replace(/\r\n/g, "\n").trim();
    return key.export({ type: "spki", format: "pem" }).trim() === normalized ? key : null;
  } catch { return null; }
}

export function signSyntheticAttestation(manifest, artifact, keyId, privateKeyPem) {
  if (!validId(keyId)) throw Error("invalid key ID");
  const key = createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw Error("Ed25519 private key required");
  const payload = canonicalManifestBytes({ manifest, artifactDigest: artifactDigest(artifact) });
  return { algorithm, keyId, payload: payload.toString("base64"), signature: sign(null, signatureBytes(keyId, payload), key).toString("base64") };
}

export function verifyAttestation({ manifest, artifact, envelope, resolveTrustBundle, sequencePolicy }) {
  try {
    if (!envelope || envelope.algorithm !== algorithm || !validId(envelope.keyId)) return { ok:false, reason:"MALFORMED_ENVELOPE" };
    const keyId = envelope.keyId;
    const supplied = decodeBase64(envelope.payload);
    const signature = decodeBase64(envelope.signature);
    if (!supplied || !signature || signature.length !== 64) return { ok:false, reason:"MALFORMED_ENVELOPE" };
    if (typeof resolveTrustBundle !== "function") return { ok:false, reason:"TRUST_BUNDLE_UNAVAILABLE" };
    const bundle = resolveTrustBundle();
    if (!bundle || !Array.isArray(bundle.keys)) return { ok:false, reason:"TRUST_BUNDLE_UNAVAILABLE" };
    const keys = new Map();
    for (const entry of bundle.keys) {
      if (!entry || !validId(entry.keyId) || !["active","revoked"].includes(entry.status) || keys.has(entry.keyId)) return { ok:false, reason:"MALFORMED_TRUST_BUNDLE" };
      const publicKey = parseEd25519PublicKey(entry.publicKeyPem);
      if (!publicKey) return { ok:false, reason:"MALFORMED_TRUST_BUNDLE" };
      keys.set(entry.keyId, { status: entry.status, publicKey });
    }
    const key = keys.get(keyId);
    if (!key) return { ok:false, reason:"UNKNOWN_KEY" };
    if (key.status === "revoked") return { ok:false, reason:"REVOKED_KEY" };
    const expected = canonicalManifestBytes({ manifest, artifactDigest: artifactDigest(artifact) });
    if (!supplied.equals(expected)) return { ok:false, reason:"PAYLOAD_MISMATCH" };
    if (!verify(null, signatureBytes(keyId, expected), key.publicKey, signature)) return { ok:false, reason:"BAD_SIGNATURE" };

    // Derive the capability only from the authenticated byte snapshot. Never
    // read the caller's mutable manifest again, even during commit.
    const snapshot = JSON.parse(expected.toString("utf8")).manifest;
    if (!snapshot || !validId(snapshot.sourceClusterId) || !Number.isSafeInteger(snapshot.sequence) || snapshot.sequence < 0) return { ok:false, reason:"MALFORMED_MANIFEST" };
    const { sourceClusterId, sequence } = snapshot;
    if (!sequencePolicy || typeof sequencePolicy.minimumForSource !== "function" || typeof sequencePolicy.commit !== "function") return { ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" };
    const commit = sequencePolicy.commit.bind(sequencePolicy);
    const minimum = sequencePolicy.minimumForSource(sourceClusterId);
    if (!Number.isSafeInteger(minimum) || minimum < -1 || sequence <= minimum) return { ok:false, reason:"STALE_SEQUENCE" };
    const requireCommit = result => {
      if (result === false) throw Error("sequence commit rejected");
      return result;
    };
    return { ok:true, identity: Object.freeze({ sourceClusterId, sequence, tenantId: snapshot.tenantId, keyId }), commitSequence: () => {
      const result = commit(sourceClusterId, sequence);
      return result && typeof result.then === "function" ? Promise.resolve(result).then(requireCommit) : requireCommit(result);
    } };
  } catch { return { ok:false, reason:"TRUST_OR_POLICY_UNAVAILABLE" }; }
}
