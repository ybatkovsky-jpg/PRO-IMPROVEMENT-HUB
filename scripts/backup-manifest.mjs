import { createHash } from "node:crypto";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const stable = value => {
  if (Array.isArray(value)) return "["+value.map(stable).join(",")+"]";
  if (value && typeof value==="object") return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";
  return JSON.stringify(value);
};

export function buildBackupManifest({artifact,sourceClusterId,sequence,createdAt,schemaVersion,tenantId,tables}) {
  if (!Buffer.isBuffer(artifact) || !artifact.length) throw Error("artifact must be non-empty bytes");
  if (typeof sourceClusterId!=="string" || !sourceClusterId || typeof tenantId!=="string" || !tenantId) throw Error("source and tenant identity required");
  if (!Number.isSafeInteger(sequence) || sequence<1) throw Error("positive sequence required");
  if (!Number.isFinite(Date.parse(createdAt))) throw Error("valid creation timestamp required");
  if (typeof schemaVersion!=="string" || !schemaVersion) throw Error("schema version required");
  if (!Array.isArray(tables) || !tables.length) throw Error("complete table inventory required");
  const names=new Set();
  const inventory=tables.map(t=>{
    if(typeof t.name!=="string"||!t.name||names.has(t.name)||!Number.isSafeInteger(t.rowCount)||t.rowCount<0||!/^[a-f0-9]{64}$/.test(t.digest)) throw Error("invalid or duplicate table inventory entry");
    names.add(t.name);
    return {name:t.name,rowCount:t.rowCount,digest:t.digest};
  }).sort((a,b)=>a.name.localeCompare(b.name));
  return Object.freeze({format:"pro-improvement-hub-backup-v1",sourceClusterId,tenantId,sequence,createdAt:new Date(createdAt).toISOString(),schemaVersion,artifactBytes:artifact.length,artifactSha256:sha256(artifact),tables:inventory});
}

export function canonicalManifest(manifest) { return stable(manifest); }
export function manifestSha256(manifest) { return sha256(Buffer.from(canonicalManifest(manifest))); }

/**
 * expectedManifestSha256 is supplied by a separately trusted channel.
 * A digest stored beside the artifact is not an authenticity anchor.
 */
export function verifyBackupArtifact({artifact,manifest,expectedManifestSha256,expectedSourceClusterId,expectedTenantId,expectedSchemaVersion,minimumSequence,expectedTables}) {
  const fail=reason=>({ok:false,reason});
  if(!Buffer.isBuffer(artifact)) return fail("ARTIFACT_NOT_BYTES");
  if(!manifest||manifest.format!=="pro-improvement-hub-backup-v1") return fail("MANIFEST_FORMAT");
  if(!expectedManifestSha256||manifestSha256(manifest)!==expectedManifestSha256) return fail("MANIFEST_DIGEST");
  if(manifest.artifactBytes!==artifact.length||manifest.artifactSha256!==sha256(artifact)) return fail("ARTIFACT_DIGEST");
  if(manifest.sourceClusterId!==expectedSourceClusterId) return fail("SOURCE_CLUSTER_MISMATCH");
  if(manifest.tenantId!==expectedTenantId) return fail("TENANT_MISMATCH");
  if(manifest.schemaVersion!==expectedSchemaVersion) return fail("SCHEMA_MISMATCH");
  if(!Number.isSafeInteger(minimumSequence)||manifest.sequence<minimumSequence) return fail("STALE_SEQUENCE");
  if(!Array.isArray(expectedTables)) return fail("EXPECTED_INVENTORY_REQUIRED");
  const actual=manifest.tables;
  if(!Array.isArray(actual)||actual.length!==expectedTables.length) return fail("TABLE_INVENTORY_MISMATCH");
  const expected=[...expectedTables].sort();
  const got=actual.map(t=>t.name).sort();
  if(expected.some((name,i)=>name!==got[i])) return fail("TABLE_INVENTORY_MISMATCH");
  for(const t of actual) if(!Number.isSafeInteger(t.rowCount)||t.rowCount<0||!/^[a-f0-9]{64}$/.test(t.digest)) return fail("TABLE_METADATA_INVALID");
  return {ok:true,manifest};
}

/** Caller must complete verification before invoking mutateTarget. */
export async function restoreAfterPreflight({verify,mutateTarget}) {
  const verdict=await verify();
  if(!verdict?.ok) return {restored:false,reason:verdict?.reason??"PREFLIGHT_FAILED"};
  await mutateTarget();
  return {restored:true};
}

export function sha256Hex(value) { return sha256(value); }
