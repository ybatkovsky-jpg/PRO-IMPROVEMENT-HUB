import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { buildBackupManifest, manifestSha256, verifyBackupArtifact, sha256Hex } from "./backup-manifest.mjs";

if (process.env.GITHUB_ACTIONS !== "true" || process.env.CI !== "true") throw Error("CI disposable services only");
const container = process.env.RESTORE_CONTAINER;
if (!/^[a-f0-9]{64}$/.test(container ?? "") || container === process.env.PG_CONTAINER) throw Error("isolated restore service required");
const run = (args,input) => execFileSync("docker",["exec","-i",container,...args],{input,maxBuffer:8*1024*1024,stdio:["pipe","pipe","pipe"]});
const sql = (db,statement) => run(["psql","-XAt","-U","postgres","-d",db,"-v","ON_ERROR_STOP=1","-c",statement]).toString().trim();
const source="sp04m_source", stage="sp04m_stage", target="sp04m_target";
const names=[source,stage,target];
for(const db of names) run(["createdb","-U","postgres",db]);
const fixture="CREATE TABLE public.identity (source text, tenant text, migration integer); INSERT INTO public.identity VALUES ('synthetic-A','tenant-A',15); CREATE TABLE public.records (id integer PRIMARY KEY, value text); INSERT INTO public.records VALUES (1,'alpha'),(2,'beta');";
const inventory=db=>{
 const tables=sql(db,"SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").split("\n").filter(Boolean);
 return tables.map(name=>{
  assert.match(name,/^[a-z_]+$/);
  const rows=sql(db,'SELECT row_to_json(t)::text FROM public."'+name+'" t ORDER BY row_to_json(t)::text COLLATE "C"');
  return {name,rowCount:Number(sql(db,'SELECT count(*) FROM public."'+name+'"')),digest:sha256Hex(rows)};
 });
};
const dump=db=>run(["pg_dump","-U","postgres","-Fc",db]);
const restore=(db,bytes)=>run(["pg_restore","-U","postgres","--exit-on-error","--single-transaction","-d",db],bytes);
sql(source,fixture);
sql(target,"CREATE TABLE public.sentinel (id integer); INSERT INTO public.sentinel VALUES (42)");
const before=inventory(target);
const artifact=dump(source);
const expected=[
 {name:"identity",rowCount:1,digest:sha256Hex('{"source":"synthetic-A","tenant":"tenant-A","migration":15}')},
 {name:"records",rowCount:2,digest:sha256Hex('{"id":1,"value":"alpha"}\n{"id":2,"value":"beta"}')}
];
assert.deepEqual(inventory(source),expected);
const manifest=buildBackupManifest({artifact,sourceClusterId:"synthetic-A",tenantId:"tenant-A",sequence:2,createdAt:"2027-01-02T00:00:00Z",schemaVersion:"15",tables:expected});
const anchor=manifestSha256(manifest);
const verify=(bytes,m,overrides={})=>verifyBackupArtifact({artifact:bytes,manifest:m,expectedManifestSha256:anchor,expectedSourceClusterId:"synthetic-A",expectedTenantId:"tenant-A",expectedSchemaVersion:"15",minimumSequence:2,expectedTables:["identity","records"],...overrides});
for(const [bytes,m,policy] of [[Buffer.from("bad"),manifest,{}],[artifact.subarray(0,-10),manifest,{}],[artifact,{...manifest,sequence:3},{}],[artifact,manifest,{minimumSequence:3}],[artifact,manifest,{expectedTenantId:"tenant-B"}],[artifact,manifest,{expectedSourceClusterId:"synthetic-B"}],[artifact,manifest,{expectedSchemaVersion:"16"}],[artifact,manifest,{expectedTables:["identity"]}]]){
 assert.equal(verify(bytes,m,policy).ok,false);
 assert.deepEqual(inventory(target),before);
}
assert.equal(verify(artifact,manifest).ok,true);
restore(stage,artifact);
assert.deepEqual(inventory(stage),expected);
const checkStage=db=>{
 assert.deepEqual(inventory(db),expected);
 assert.equal(sql(db,"SELECT source||':'||tenant||':'||migration FROM public.identity"),"synthetic-A:tenant-A:15");
 assert.equal(sql(db,"SELECT string_agg(table_name||':'||column_name||':'||data_type,',' ORDER BY table_name,ordinal_position) FROM information_schema.columns WHERE table_schema='public'"),"identity:source:text,identity:tenant:text,identity:migration:integer,records:id:integer,records:value:text");
};
checkStage(stage);
const preflight=(db,bytes,m,policy={})=>{
 const verdict=verify(bytes,m,policy);
 if(!verdict.ok) return false;
 restore(db,bytes);
 checkStage(db);
 return true;
};
const variants=[
 ["missing","DROP TABLE public.records"],
 ["extra","CREATE TABLE public.extra (id integer)"],
 ["count","INSERT INTO public.records VALUES (3,'gamma')"],
 ["digest","UPDATE public.records SET value='changed' WHERE id=1"],
 ["source","UPDATE public.identity SET source='synthetic-B'"],
 ["tenant","UPDATE public.identity SET tenant='tenant-B'"],
 ["migration","UPDATE public.identity SET migration=16"],
 ["schema","ALTER TABLE public.records ADD COLUMN extra text"]
];
for(const [label,mutation] of variants){
 const db="sp04m_bad_"+label, staging=db+"_stage";
 run(["createdb","-U","postgres",db]);
 run(["createdb","-U","postgres",staging]);
 sql(db,fixture);
 sql(db,mutation);
 const bad=dump(db);
 // Deliberately grant a synthetic digest for the altered archive: content
 // verification must still reject it independently of the byte checksum.
 const candidate=buildBackupManifest({artifact:bad,sourceClusterId:"synthetic-A",tenantId:"tenant-A",sequence:2,createdAt:"2027-01-02T00:00:00Z",schemaVersion:"15",tables:expected});
 assert.equal(verify(bad,candidate,{expectedManifestSha256:manifestSha256(candidate)}).ok,true);
 assert.throws(()=>{if(preflight(staging,bad,candidate,{expectedManifestSha256:manifestSha256(candidate)})) restore(target,bad);},assert.AssertionError);
 assert.deepEqual(inventory(target),before);
 console.log("SP-04M_CONTENT_DENIAL_"+label.toUpperCase()+"_PASS");
}
assert.equal(sql(stage,"SELECT source||':'||tenant||':'||migration FROM public.identity"),"synthetic-A:tenant-A:15");
assert.deepEqual(inventory(target),before);
assert.throws(()=>sql(target,"BEGIN; UPDATE public.sentinel SET id=99; SELECT 1/0; COMMIT;"));
assert.deepEqual(inventory(target),before);
const interrupted="sp04m_interrupted";
run(["createdb","-U","postgres",interrupted]);
sql(interrupted,"CREATE TABLE public.records (id integer PRIMARY KEY, value text); INSERT INTO public.records VALUES (99,'sentinel')");
const interruptedBefore=inventory(interrupted);
assert.throws(()=>restore(interrupted,artifact));
assert.deepEqual(inventory(interrupted),interruptedBefore);
const finalStage="sp04m_final_stage";
run(["createdb","-U","postgres",finalStage]);
assert.equal(preflight(finalStage,artifact,manifest),true);
restore(target,artifact);
assert.deepEqual(inventory(target),[...expected,...before].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0));
console.log("SP-04M_ACTUAL_ARTIFACT_STAGING_PREFLIGHT_PASS");
