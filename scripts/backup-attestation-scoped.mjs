// SP-04R: optional offline scoped authorization boundary; no operational anchor.
import { canonicalManifestBytes, verifyAttestation } from "./backup-attestation.mjs";
import { verifyAttestationWithStore } from "./backup-sequence-postgres.mjs";

const validId = value => typeof value === "string" && value.length > 0 && value.trim() === value && value !== "*";

function authorize(identity, resolveScopePolicy) {
  if (!validId(identity.keyId) || !validId(identity.sourceClusterId) || !validId(identity.tenantId)) return { ok:false, reason:"MALFORMED_SCOPE_IDENTITY" };
  if (typeof resolveScopePolicy !== "function") return { ok:false, reason:"SCOPE_POLICY_UNAVAILABLE" };
  try {
    const policy = resolveScopePolicy();
    if (!policy) return { ok:false, reason:"SCOPE_POLICY_UNAVAILABLE" };
    const { generation, grants } = policy;
    if (!Number.isSafeInteger(generation) || generation < 0 || !Array.isArray(grants)) return { ok:false, reason:"MALFORMED_SCOPE_POLICY" };
    const seen = new Set();
    for (const grant of grants) {
      if (!grant || !validId(grant.keyId) || !validId(grant.sourceClusterId) || !validId(grant.tenantId)) return { ok:false, reason:"MALFORMED_SCOPE_POLICY" };
      const tuple = JSON.stringify([grant.keyId, grant.sourceClusterId, grant.tenantId]);
      if (seen.has(tuple)) return { ok:false, reason:"MALFORMED_SCOPE_POLICY" };
      seen.add(tuple);
    }
    const candidate = JSON.stringify([identity.keyId, identity.sourceClusterId, identity.tenantId]);
    if (!seen.has(candidate)) return { ok:false, reason:"SOURCE_SCOPE_DENIED" };
    return { ok:true, generation };
  } catch { return { ok:false, reason:"SCOPE_POLICY_UNAVAILABLE" }; }
}

function inspect(input, resolveScopePolicy) {
  // Authenticate the signed scope before consulting any sequence state.
  const verified = verifyAttestation({ ...input, sequencePolicy: {
    minimumForSource: () => -1,
    commit: () => { throw Error("scope inspection is non-mutating"); }
  } });
  if (!verified.ok) return verified;
  const decision = authorize(verified.identity, resolveScopePolicy);
  return decision.ok ? { ok:true, identity: verified.identity, generation: decision.generation } : decision;
}

export async function verifyAuthorizedAttestationWithStore(input, store, resolveScopePolicy) {
  let snapshot;
  try {
    if (!input || !(input.artifact instanceof Uint8Array) || !input.envelope) return { ok:false, reason:"MALFORMED_ENVELOPE" };
    // Own the exact candidate bytes and signed fields across async policy/DB
    // calls. A later caller mutation cannot change the approved command.
    snapshot = {
      manifest: JSON.parse(canonicalManifestBytes(input.manifest).toString("utf8")),
      artifact: Buffer.from(input.artifact),
      envelope: { ...input.envelope },
      resolveTrustBundle: input.resolveTrustBundle
    };
  } catch { return { ok:false, reason:"MALFORMED_ENVELOPE" }; }
  const decision = inspect(snapshot, resolveScopePolicy);
  if (!decision.ok) return decision;
  if (!store || typeof store.minimumForSource !== "function" || typeof store.compareAndAdvance !== "function") return { ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" };
  const capturedStore = { minimumForSource: store.minimumForSource.bind(store), compareAndAdvance: store.compareAndAdvance.bind(store) };
  const checked = await verifyAttestationWithStore(snapshot, capturedStore);
  if (!checked.ok) return checked;
  return { ok:true, identity: decision.identity, commitSequence: async () => {
    // Re-read injected trust and authorization at the observed commit boundary.
    // This is NOT an atomic transaction spanning trust, policy and the DB.
    const current = inspect(snapshot, resolveScopePolicy);
    if (!current.ok) throw Error(current.reason);
    if (current.generation < decision.generation) throw Error("STALE_SCOPE_POLICY");
    const fresh = await verifyAttestationWithStore(snapshot, capturedStore);
    if (!fresh.ok) throw Error(fresh.reason);
    return fresh.commitSequence();
  } };
}
