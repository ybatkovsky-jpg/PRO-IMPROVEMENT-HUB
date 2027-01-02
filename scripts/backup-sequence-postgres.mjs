// SP-04Q: injected PostgreSQL client for disposable offline fixtures only.
// No runtime connection, migration, key custody or external service.
import { verifyAttestation } from "./backup-attestation.mjs";

const validSource = value => typeof value === "string" && value.length > 0 && value.trim() === value;
const validSequence = value => Number.isSafeInteger(value) && value >= 0;

export function createOfflineSequenceStore(sql, schema) {
  if (!sql || typeof sql.unsafe !== "function" || typeof schema !== "string" || !/^sp04q_[a-f0-9]{32}$/.test(schema)) throw Error("disposable SP-04Q fixture required");
  const table = '"' + schema + '".sequence_state';
  return {
    async minimumForSource(source) {
      if (!validSource(source)) throw Error("invalid source");
      const rows = await sql.unsafe("SELECT last_sequence FROM " + table + " WHERE source_id = $1", [source]);
      if (rows.length === 0) return null;
      const stored = rows[0].last_sequence;
      if (typeof stored !== "number" && (typeof stored !== "string" || !/^-?\d+$/.test(stored))) throw Error("invalid stored floor");
      const minimum = Number(stored);
      if (rows.length !== 1 || !Number.isSafeInteger(minimum) || minimum < -1) throw Error("invalid stored floor");
      return minimum;
    },
    async compareAndAdvance(source, sequence) {
      if (!validSource(source) || !validSequence(sequence)) throw Error("invalid sequence identity");
      // One SQL statement, no check-then-write, no registration by a claimant.
      const rows = await sql.unsafe("UPDATE " + table + " SET last_sequence = $2 WHERE source_id = $1 AND last_sequence < $2 RETURNING last_sequence", [source, sequence]);
      if (rows.length === 0) return false;
      if (rows.length !== 1 || Number(rows[0].last_sequence) !== sequence) throw Error("unexpected sequence write result");
      return true;
    }
  };
}

export async function verifyAttestationWithStore(input, store) {
  if (!store || typeof store.minimumForSource !== "function" || typeof store.compareAndAdvance !== "function") return { ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" };
  const read = store.minimumForSource.bind(store);
  const commit = store.compareAndAdvance.bind(store);
  // This floor is purely an internal handoff: the signed identity is extracted
  // by the SP-04P verifier, then the actual durable floor is mandatory.
  const verified = verifyAttestation({ ...input, sequencePolicy: { minimumForSource: () => -1, commit } });
  if (!verified.ok) return verified;
  const { sourceClusterId, sequence } = verified.identity;
  try {
    const floor = await read(sourceClusterId);
    if (floor === null) return { ok:false, reason:"UNKNOWN_SOURCE" };
    if (!Number.isSafeInteger(floor) || floor < -1) return { ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" };
    if (sequence <= floor) return { ok:false, reason:"STALE_SEQUENCE" };
    return verified;
  } catch { return { ok:false, reason:"SEQUENCE_POLICY_UNAVAILABLE" }; }
}
