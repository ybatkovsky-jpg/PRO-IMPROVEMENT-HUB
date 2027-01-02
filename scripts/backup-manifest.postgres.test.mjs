import { describe,it,expect } from "vitest";
import postgres from "postgres";
import { buildBackupManifest,manifestSha256,verifyBackupArtifact,restoreAfterPreflight,sha256Hex } from "./backup-manifest.mjs";

const url=process.env.HUB_TEST_DATABASE_URL;
describe.skipIf(!url)("SP-04L disposable PostgreSQL preflight/restore boundary",()=>{
 it("does not mutate target on failed preflight and rolls back interrupted restore",async()=>{
  const db=postgres(url,{max:1});
  const schema="sp04l_"+crypto.randomUUID().replaceAll("-","");
  try {
   await db.unsafe(`CREATE SCHEMA "${schema}"`);
   await db.unsafe(`CREATE TABLE "${schema}".target_state (id integer primary key, marker text not null)`);
   await db.unsafe(`INSERT INTO "${schema}".target_state VALUES (1,'before')`);
   const artifact=Buffer.from("synthetic-offline-pg-artifact");
   const manifest=buildBackupManifest({artifact,sourceClusterId:"ci-source",sequence:3,createdAt:"2027-01-02T12:00:00Z",schemaVersion:"015",tenantId:"tenant-A",tables:[{name:"target_state",rowCount:1,digest:sha256Hex("1:before")}]});
   const anchor=manifestSha256(manifest);
   const verify=async(bytes=artifact,m=manifest)=>verifyBackupArtifact({artifact:bytes,manifest:m,expectedManifestSha256:anchor,expectedSourceClusterId:"ci-source",expectedTenantId:"tenant-A",expectedSchemaVersion:"015",minimumSequence:3,expectedTables:["target_state"]});
   const before=await db.unsafe(`SELECT * FROM "${schema}".target_state ORDER BY id`);
   const rejected=await restoreAfterPreflight({verify:async()=>verify(Buffer.from("tampered")),mutateTarget:async()=>db.unsafe(`DELETE FROM "${schema}".target_state`)});
   expect(rejected.restored).toBe(false);
   expect(await db.unsafe(`SELECT * FROM "${schema}".target_state ORDER BY id`)).toEqual(before);
   await expect(restoreAfterPreflight({verify,mutateTarget:async()=>db.begin(async tx=>{
    await tx.unsafe(`UPDATE "${schema}".target_state SET marker='partial'`);
    throw Error("synthetic interrupted restore");
   })})).rejects.toThrow("synthetic interrupted restore");
   const after=await db.unsafe(`SELECT * FROM "${schema}".target_state ORDER BY id`);
   expect(after).toEqual(before);
  } finally {
   await db.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
   await db.end();
  }
 });
});
