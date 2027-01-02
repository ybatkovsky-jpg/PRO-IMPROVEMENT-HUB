import { createHash, sign, verify, createPrivateKey, createPublicKey } from "node:crypto";

export function canonicalManifestBytes(manifest) {
  const stable = value => Array.isArray(value) ? value.map(stable) :
    value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
  return Buffer.from(JSON.stringify(stable(manifest)), "utf8");
}
export function artifactDigest(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
export function signSyntheticAttestation(manifest, artifact, keyId, privateKeyPem) {
  const payload = canonicalManifestBytes({ manifest, artifactDigest: artifactDigest(artifact) });
  return { algorithm: "Ed25519", keyId, payload: payload.toString("base64"), signature: sign(null, payload, createPrivateKey(privateKeyPem)).toString("base64") };
}
export function verifyAttestation({ manifest, artifact, envelope, resolveTrustBundle, sequencePolicy }) {
  try {
    if (!envelope || envelope.algorithm !== "Ed25519" || typeof envelope.keyId !== "string" || typeof envelope.payload !== "string" || typeof envelope.signature !== "string") return { ok:false, reason:"MALFORMED_ENVELOPE" };
    if (typeof resolveTrustBundle !== "function") return { ok:false, reason:"TRUST_BUNDLE_UNAVAILABLE" };
    const bundle = resolveTrustBundle();
    if (!bundle || !Array.isArray(bundle.keys)) return { ok:false, reason:"TRUST_BUNDLE_UNAVAILABLE" };
    const seen = new Set();
    for (const entry of bundle.keys) {
      if (!entry || typeof entry.keyId !== "string" || !entry.keyId || !["active","revoked"].includes(entry.status) || typeof entry.publicKeyPem !== "string" || seen.has(entry.keyId)) return { ok:false, reason:"MALFORMED_TRUST_BUNDLE" };
      seen.add(entry.keyId);
    }
    const matching = bundle.keys.find(k => k.keyId === envelope.keyId);
    if (!matching) return { ok:false, reason:"UNKNOWN_KEY" };
    if (matching.status === "revoked") return { ok:false, reason:"REVOKED_KEY" };
    const key = matching;
    const expected = canonicalManifestBytes({ manifest, artifactDigest: artifactDigest(artifact) });
    const supplied = Buffer.from(envelope.payload, "base64");
    if (!supplied.equals(expected)) return { ok:false, reason:"PAYLOAD_MISMATCH" };
    if (!verify(null, expected, createPublicKey(key.publicKeyPem), Buffer.from(envelope.signature,"base64"))) return { ok:false, reason:"BAD_SIGNATURE" };
    if (!sequencePolicy || typeof sequencePolicy.minimumForSource !== "function" || typeof sequencePolicy.commit !== "function") return { ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" };
    const minimum = sequencePolicy.minimumForSource(manifest.sourceClusterId);
    if (!Number.isSafeInteger(manifest.sequence) || !Number.isSafeInteger(minimum) || manifest.sequence <= minimum) return { ok:false, reason:"STALE_SEQUENCE" };
    return { ok:true, commitSequence: () => sequencePolicy.commit(manifest.sourceClusterId, manifest.sequence) };
  } catch { return { ok:false, reason:"TRUST_OR_POLICY_UNAVAILABLE" }; }
}
