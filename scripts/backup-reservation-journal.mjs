// SP-04T: disposable reservation evidence, not a restore completion journal.
import { createHash } from "node:crypto";
import { canonicalManifestBytes, verifyAttestation } from "./backup-attestation.mjs";
import { verifyAuthorizedAttestationWithStore } from "./backup-attestation-scoped.mjs";
const validId = value => typeof value === "string" && value.length > 0 && value.length <= 256 && value.trim() === value;
const validHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export function createOfflineReservationJournal(sql, schema, binding) {
  if (!sql || typeof sql.unsafe !== "function" || typeof schema !== "string" || !/^sp04t_[a-f0-9]{32}$/.test(schema)) throw Error("disposable SP-04T fixture required");
  if (!binding || !validId(binding.operationId) || !validId(binding.sourceClusterId) || !validId(binding.tenantId) || !validId(binding.keyId) || !Number.isSafeInteger(binding.sequence) || binding.sequence < 0 || !validHash(binding.payloadSha256)) throw Error("invalid reservation binding");
  const expected = Object.freeze({ operationId: binding.operationId, sourceClusterId: binding.sourceClusterId, tenantId: binding.tenantId, keyId: binding.keyId, sequence: binding.sequence, payloadSha256: binding.payloadSha256 });
  const sequenceTable = '"' + schema + '".sequence_state';
  const journal = '"' + schema + '".reservation_journal';
  return {
    async minimumForSource(source) {
      if (source !== expected.sourceClusterId) return null;
      const rows = await sql.unsafe("SELECT last_sequence FROM " + sequenceTable + " WHERE source_id=$1", [source]);
      if (rows.length === 0) return null;
      const raw = rows[0].last_sequence;
      if (rows.length !== 1 || (typeof raw !== "number" && (typeof raw !== "string" || !/^-?\d+$/.test(raw)))) throw Error("invalid floor");
      const floor = Number(raw);
      if (!Number.isSafeInteger(floor) || floor < -1) throw Error("invalid floor");
      return floor;
    },
    async compareAndAdvance(source, sequence) {
      if (source !== expected.sourceClusterId || sequence !== expected.sequence) throw Error("reservation binding mismatch");
      // The update and immutable-in-this-adapter receipt append are one SQL
      // statement. A unique constraint or insert failure rolls back the update.
      const rows = await sql.unsafe("WITH advanced AS (UPDATE " + sequenceTable + " SET last_sequence=$2 WHERE source_id=$1 AND last_sequence<$2 RETURNING source_id,last_sequence) INSERT INTO " + journal + " (operation_id,source_id,sequence,tenant_id,key_id,payload_sha256) SELECT $3,source_id,last_sequence,$4,$5,$6 FROM advanced RETURNING operation_id", [source,sequence,expected.operationId,expected.tenantId,expected.keyId,expected.payloadSha256]);
      if (rows.length === 0) return false;
      if (rows.length !== 1 || rows[0].operation_id !== expected.operationId) throw Error("unexpected reservation receipt");
      return true;
    },
    async reconcileReservation() {
      try {
        const rows = await sql.unsafe("SELECT operation_id,source_id,sequence,tenant_id,key_id,payload_sha256 FROM " + journal + " WHERE operation_id=$1", [expected.operationId]);
        if (rows.length === 0) return { state:"RESERVATION_UNCONFIRMED", target:"UNKNOWN" };
        const row = rows[0];
        if (rows.length !== 1 || row.operation_id !== expected.operationId || row.source_id !== expected.sourceClusterId || Number(row.sequence) !== expected.sequence || row.tenant_id !== expected.tenantId || row.key_id !== expected.keyId || row.payload_sha256 !== expected.payloadSha256) return { state:"RESERVATION_CONFLICT", target:"UNKNOWN" };
        return { state:"RESERVATION_CONFIRMED", target:"UNKNOWN" };
      } catch { return { state:"RESERVATION_UNAVAILABLE", target:"UNKNOWN" }; }
    }
  };
}

export function createOfflineReservationJournalForAttestation(sql, schema, operationId, input) {
  if (!input || !(input.artifact instanceof Uint8Array) || !input.envelope) throw Error("malformed candidate");
  const snapshot = {
    manifest: JSON.parse(canonicalManifestBytes(input.manifest).toString("utf8")),
    artifact: Buffer.from(input.artifact),
    envelope: { ...input.envelope },
    resolveTrustBundle: input.resolveTrustBundle
  };
  const verified = verifyAttestation({ ...snapshot, sequencePolicy: {
    minimumForSource: () => -1,
    commit: () => { throw Error("reservation binding derivation is non-mutating"); }
  } });
  if (!verified.ok) throw Error(verified.reason);
  const payloadSha256 = createHash("sha256").update(Buffer.from(snapshot.envelope.payload,"base64")).digest("hex");
  return createOfflineReservationJournal(sql,schema,{operationId,...verified.identity,payloadSha256});
}

export async function prepareOfflineJournalReservation(sql,schema,operationId,input,resolveScopePolicy) {
  try {
    if (!input || !(input.artifact instanceof Uint8Array) || !input.envelope) throw Error("malformed candidate");
    const snapshot={
      manifest:JSON.parse(canonicalManifestBytes(input.manifest).toString("utf8")),
      artifact:Buffer.from(input.artifact),
      envelope:{...input.envelope},
      resolveTrustBundle:input.resolveTrustBundle
    };
    const store=createOfflineReservationJournalForAttestation(sql,schema,operationId,snapshot);
    const verified=await verifyAuthorizedAttestationWithStore(snapshot,store,resolveScopePolicy);
    if(!verified.ok) return verified;
    return { ...verified, reconcileReservation:store.reconcileReservation };
  } catch(error) { return {ok:false,reason:"RESERVATION_PREPARATION_DENIED",detail:error instanceof Error?error.message:"unknown"}; }
}
