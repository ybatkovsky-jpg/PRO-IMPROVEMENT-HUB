import { describe,it,expect } from "vitest";
import { buildBackupManifest,manifestSha256,verifyBackupArtifact,restoreAfterPreflight,sha256Hex } from "./backup-manifest.mjs";

const artifact=Buffer.from("synthetic-pg-custom-format-backup:v1:tenant-A");
const tables=[
 {name:"hub_account",rowCount:2,digest:sha256Hex("accounts")},
 {name:"hub_repository_binding",rowCount:4,digest:sha256Hex("bindings")},
];
const base=()=>buildBackupManifest({artifact,sourceClusterId:"ci-source-A",sequence:12,createdAt:"2027-01-02T10:00:00.000Z",schemaVersion:"015",tenantId:"tenant-A",tables});
const verify=(a=artifact,m=base(),opts={})=>verifyBackupArtifact({artifact:a,manifest:m,expectedManifestSha256:opts.anchorDigest??manifestSha256(base()),expectedSourceClusterId:"ci-source-A",expectedTenantId:"tenant-A",expectedSchemaVersion:"015",minimumSequence:12,expectedTables:["hub_account","hub_repository_binding"],...opts});

describe("SP-04L offline backup manifest",()=>{
 it("canonicalizes inventory order and binds exact artifact bytes",()=>{
  const a=base();
  const b=buildBackupManifest({artifact,sourceClusterId:"ci-source-A",sequence:12,createdAt:"2027-01-02T10:00:00Z",schemaVersion:"015",tenantId:"tenant-A",tables:[...tables].reverse()});
  expect(manifestSha256(a)).toBe(manifestSha256(b));
  expect(verify().ok).toBe(true);
 });
 it("rejects byte tamper and truncation",()=>{
  expect(verify(Buffer.from(artifact.subarray(0,-2))).reason).toBe("ARTIFACT_DIGEST");
  expect(verify(Buffer.concat([artifact,Buffer.from("x")])).reason).toBe("ARTIFACT_DIGEST");
  expect(verify(Buffer.from("substituted")).reason).toBe("ARTIFACT_DIGEST");
 });
 it("rejects manifest tamper, source, tenant, schema and rollback",()=>{
  const m=base();
  expect(verify(artifact,{...m,sequence:13},{anchorDigest:manifestSha256(m)}).reason).toBe("MANIFEST_DIGEST");
  expect(verify(artifact,m,{expectedSourceClusterId:"other"}).reason).toBe("SOURCE_CLUSTER_MISMATCH");
  expect(verify(artifact,m,{expectedTenantId:"tenant-B"}).reason).toBe("TENANT_MISMATCH");
  expect(verify(artifact,m,{expectedSchemaVersion:"016"}).reason).toBe("SCHEMA_MISMATCH");
  expect(verify(artifact,m,{minimumSequence:13}).reason).toBe("STALE_SEQUENCE");
 });
 it("rejects missing and extra table inventory",()=>{
  const m=base();
  expect(verify(artifact,{...m,tables:m.tables.slice(1)},{anchorDigest:manifestSha256(m)}).reason).toBe("MANIFEST_DIGEST");
  const extra={...m,tables:[...m.tables,{name:"hub_extra",rowCount:0,digest:sha256Hex("")}]};
  expect(verify(artifact,extra,{anchorDigest:manifestSha256(m)}).reason).toBe("MANIFEST_DIGEST");
  expect(verify(artifact,m,{expectedTables:["hub_account"]}).reason).toBe("TABLE_INVENTORY_MISMATCH");
 });
 it("requires nonempty artifact, unique table names and valid sequence",()=>{
  expect(()=>buildBackupManifest({artifact:Buffer.alloc(0),sourceClusterId:"s",sequence:1,createdAt:"2027-01-02",schemaVersion:"1",tenantId:"t",tables})).toThrow();
  expect(()=>buildBackupManifest({artifact,sourceClusterId:"s",sequence:0,createdAt:"2027-01-02",schemaVersion:"1",tenantId:"t",tables})).toThrow();
  expect(()=>buildBackupManifest({artifact,sourceClusterId:"s",sequence:1,createdAt:"2027-01-02",schemaVersion:"1",tenantId:"t",tables:[...tables,tables[0]]})).toThrow();
 });
 it("preflights before mutation and leaves target unchanged on every rejected artifact",async()=>{
  const target={version:7,rows:["sentinel"]};
  const before=structuredClone(target);
  let mutations=0;
  const result=await restoreAfterPreflight({verify:async()=>verify(Buffer.from("tampered")),mutateTarget:async()=>{mutations++;target.version++;target.rows=[];}});
  expect(result).toEqual({restored:false,reason:"ARTIFACT_DIGEST"});
  expect(target).toEqual(before);
  expect(mutations).toBe(0);
 });
 it("does not claim authenticity without an independently supplied manifest digest",()=>{
  const m=base();
  expect(verifyBackupArtifact({artifact,manifest:m,expectedSourceClusterId:"ci-source-A",expectedTenantId:"tenant-A",expectedSchemaVersion:"015",minimumSequence:1,expectedTables:["hub_account","hub_repository_binding"]}).reason).toBe("MANIFEST_DIGEST");
 });
});
