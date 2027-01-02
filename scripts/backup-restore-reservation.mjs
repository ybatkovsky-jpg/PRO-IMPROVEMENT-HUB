// SP-04S: offline-only reservation-before-restore orchestration.
import { canonicalManifestBytes } from "./backup-attestation.mjs";
import { verifyAuthorizedAttestationWithStore } from "./backup-attestation-scoped.mjs";

export async function restoreWithReservedSequence({ input, store, resolveScopePolicy, stage, restore }) {
  if (typeof stage !== "function" || typeof restore !== "function") return { restored:false, reason:"RESTORE_BOUNDARY_UNAVAILABLE", reservation:"NOT_ATTEMPTED", target:"NOT_INVOKED" };
  let snapshot;
  try {
    if (!input || !(input.artifact instanceof Uint8Array) || !input.envelope) throw Error("malformed candidate");
    snapshot = {
      manifest: JSON.parse(canonicalManifestBytes(input.manifest).toString("utf8")),
      artifact: Buffer.from(input.artifact),
      envelope: { ...input.envelope },
      resolveTrustBundle: input.resolveTrustBundle
    };
  } catch { return { restored:false, reason:"MALFORMED_CANDIDATE", reservation:"NOT_ATTEMPTED", target:"NOT_INVOKED" }; }

  const verified = await verifyAuthorizedAttestationWithStore(snapshot, store, resolveScopePolicy);
  if (!verified.ok) return { restored:false, reason:verified.reason, reservation:"NOT_ATTEMPTED", target:"NOT_INVOKED" };
  const candidateCopy = () => ({
    manifest: JSON.parse(canonicalManifestBytes(snapshot.manifest).toString("utf8")),
    artifact: Buffer.from(snapshot.artifact)
  });
  // Only an isolated stage callback is authorized here; the runtime target
  // is never invoked before stage success and confirmed sequence reservation.
  try {
    if (await stage(candidateCopy()) !== true) throw Error("staging denied");
  } catch { return { restored:false, reason:"STAGING_DENIED", reservation:"NOT_ATTEMPTED", target:"NOT_INVOKED" }; }
  try {
    if (await verified.commitSequence() !== true) throw Error("reservation not confirmed");
  } catch { return { restored:false, reason:"RESERVATION_UNCONFIRMED", reservation:"UNCONFIRMED", target:"NOT_INVOKED" }; }

  try {
    if (await restore(candidateCopy()) !== true) throw Error("restore not confirmed");
    return { restored:true, reason:"RESTORE_CONFIRMED_BY_CALLBACK", reservation:"CONFIRMED", target:"CALLBACK_CONFIRMED" };
  } catch {
    // Never lower the reserved floor or blindly retry. The callback's actual
    // transaction/target state requires separate evidence.
    return { restored:false, reason:"RESTORE_FAILED_AFTER_RESERVATION", reservation:"CONFIRMED", target:"UNVERIFIED" };
  }
}
