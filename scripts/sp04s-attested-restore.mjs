import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import postgres from "postgres";
import { buildBackupManifest, sha256Hex } from "./backup-manifest.mjs";
import { signSyntheticAttestation } from "./backup-attestation.mjs";
import { createOfflineSequenceStore } from "./backup-sequence-postgres.mjs";
import { restoreWithReservedSequence } from "./backup-restore-reservation.mjs";

if (process.env.GITHUB_ACTIONS !== "true" || process.env.CI !== "true") throw Error("disposable CI only");
const container = process.env.RESTORE_CONTAINER;
if (!/^[a-f0-9]{64}$/.test(container ?? "") || container === process.env.PG_CONTAINER) throw Error("isolated restore service required");
const url = new URL(process.env.HUB_TEST_DATABASE_URL);
if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/hub_test" || url.username !== "postgres") throw Error("disposable sequence DB required");

const run = (args,input) => execFileSync("docker",["exec","-i",container,...args],{input,maxBuffer:8*1024*1024,stdio:["pipe","pipe","pipe"]});
const sql = (db,statement) => run(["psql","-XAt","-U","postgres","-d",db,"-v","ON_ERROR_STOP=1","-c",statement]).toString().trim();
const names=[];
const create = label => { const name="sp04s_" + label + "_" + randomUUID().replaceAll("-","").slice(0,12); run(["createdb","-U","postgres",name]); names.push(name); return name; };
const restore = (db,bytes) => run(["pg_restore","-U","postgres","--exit-on-error","--single-transaction","-d",db],bytes);
const inventory = db => sql(db,"SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").split("\n").filter(Boolean).map(name=>{
  assert.match(name,/^[a-z_]+$/);
  const rows=sql(db,'SELECT row_to_json(t)::text FROM public."'+name+'" t ORDER BY row_to_json(t)::text COLLATE "C"');
  return {name,rowCount:Number(sql(db,'SELECT count(*) FROM public."'+name+'"')),digest:sha256Hex(rows)};
});
const schema="sp04q_"+randomUUID().replaceAll("-","");
const table='"'+schema+'".sequence_state';
const db=postgres(url.toString(),{max:3});
try {
  await db.unsafe('CREATE SCHEMA "'+schema+'"');
  await db.unsafe("CREATE TABLE "+table+"(source_id text PRIMARY KEY,last_sequence bigint NOT NULL CHECK(last_sequence BETWEEN -1 AND 9007199254740991))");
  await db.unsafe("INSERT INTO "+table+" VALUES ('synthetic-S',11)");
  const store=createOfflineSequenceStore(db,schema);
  const source=create("source");
  sql(source,"CREATE TABLE public.identity (source text, tenant text, migration integer); INSERT INTO public.identity VALUES ('synthetic-S','tenant-S',16); CREATE TABLE public.records (id integer PRIMARY KEY,value text); INSERT INTO public.records VALUES (1,'alpha'),(2,'beta');");
  const artifact=run(["pg_dump","-U","postgres","-Fc",source]);
  const expected=[
    {name:"identity",rowCount:1,digest:sha256Hex('{"source":"synthetic-S","tenant":"tenant-S","migration":16}')},
    {name:"records",rowCount:2,digest:sha256Hex('{"id":1,"value":"alpha"}\n{"id":2,"value":"beta"}')}
  ];
  assert.deepEqual(inventory(source),expected);
  const key=generateKeyPairSync("ed25519");
  const publicKeyPem=key.publicKey.export({type:"spki",format:"pem"});
  const privateKeyPem=key.privateKey.export({type:"pkcs8",format:"pem"});
  const resolveTrustBundle=()=>({keys:[{keyId:"synthetic-S",status:"active",publicKeyPem}]});
  const resolveScopePolicy=()=>({generation:1,grants:[{keyId:"synthetic-S",sourceClusterId:"synthetic-S",tenantId:"tenant-S"}]});
  const make=(sequence,bytes=artifact,tables=expected,schemaVersion="16")=>{
    const manifest=buildBackupManifest({artifact:bytes,sourceClusterId:"synthetic-S",tenantId:"tenant-S",sequence,createdAt:"2027-01-03T00:00:00Z",schemaVersion,tables});
    return {manifest,artifact:bytes,envelope:signSyntheticAttestation(manifest,bytes,"synthetic-S",privateKeyPem),resolveTrustBundle};
  };
  const makeTarget=()=>{const t=create("target");sql(t,"CREATE TABLE public.sentinel (id integer); INSERT INTO public.sentinel VALUES (42)");return t;};
  let targetInvocations=0;
  let stageInvocations=0;
  const verifyStage=({artifact:bytes,manifest})=>{
    stageInvocations++;
    assert.equal(manifest.format,"pro-improvement-hub-backup-v1");
    assert.equal(manifest.sourceClusterId,"synthetic-S");
    assert.equal(manifest.tenantId,"tenant-S");
    assert.equal(manifest.schemaVersion,"16");
    assert.equal(manifest.artifactBytes,bytes.length);
    assert.equal(manifest.artifactSha256,sha256Hex(bytes));
    const stage=create("stage");
    restore(stage,bytes);
    assert.deepEqual(inventory(stage),expected);
    assert.deepEqual(inventory(stage),manifest.tables);
    assert.equal(sql(stage,"SELECT source||':'||tenant||':'||migration FROM public.identity"),"synthetic-S:tenant-S:16");
    return true;
  };
  const perform=(input,target,stage=verifyStage)=>restoreWithReservedSequence({input,store,resolveScopePolicy,stage,restore:({artifact:bytes})=>{
    targetInvocations++; restore(target,bytes); return true;
  }});
  const t=makeTarget(), before=inventory(t);
  const tampered=make(12); tampered.artifact=Buffer.from("tampered");
  const denied=await perform(tampered,t);
  assert.equal(denied.reason,"PAYLOAD_MISMATCH");
  assert.equal(stageInvocations,0); assert.equal(targetInvocations,0); assert.equal(await store.minimumForSource("synthetic-S"),11);
  assert.deepEqual(inventory(t),before);
  // A genuinely signed changed archive must nevertheless fail independent
  // staging inventory, before durable reservation or target invocation.
  sql(source,"UPDATE public.records SET value='wrong' WHERE id=1");
  const altered=run(["pg_dump","-U","postgres","-Fc",source]);
  const contentDenied=await perform(make(12,altered),t);
  assert.equal(contentDenied.reason,"STAGING_DENIED");
  assert.equal(targetInvocations,0); assert.equal(await store.minimumForSource("synthetic-S"),11);
  assert.deepEqual(inventory(t),before);
  const schemaDenied=await perform(make(12,artifact,expected,"wrong"),t);
  assert.equal(schemaDenied.reason,"STAGING_DENIED");
  assert.equal(targetInvocations,0); assert.equal(await store.minimumForSource("synthetic-S"),11);
  assert.deepEqual(inventory(t),before);
  console.log("SP-04S_REAL_PREFLIGHT_ZERO_TARGET_MUTATION_PASS");

  // Both independent staged candidates are ready before reservation.
  let arrived=0, release;
  const both=new Promise(resolve=>{release=resolve;});
  const barrier=async candidate=>{
    verifyStage(candidate); arrived++; if(arrived===2)release();
    let timer;
    try { await Promise.race([both,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("staging barrier timeout")),10000);})]); }
    finally { clearTimeout(timer); }
    return true;
  };
  const results=await Promise.all([perform(make(12),t,barrier),perform(make(12),t,barrier)]);
  assert.equal(results.filter(x=>x.restored===true).length,1);
  assert.equal(results.filter(x=>x.reason==="RESERVATION_UNCONFIRMED"&&x.target==="NOT_INVOKED").length,1);
  assert.equal(targetInvocations,1);
  assert.equal(await store.minimumForSource("synthetic-S"),12);
  assert.deepEqual(inventory(t),[...expected,...before].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0));
  console.log("SP-04S_REAL_COMPETING_RESTORE_SINGLE_TARGET_PASS");

  const broken=makeTarget();
  sql(broken,"CREATE TABLE public.records(id integer PRIMARY KEY,value text); INSERT INTO public.records VALUES (99,'sentinel')");
  const brokenBefore=inventory(broken);
  const failed=await perform(make(13),broken);
  assert.equal(failed.reason,"RESTORE_FAILED_AFTER_RESERVATION");
  assert.equal(failed.reservation,"CONFIRMED");
  assert.equal(failed.target,"UNVERIFIED");
  assert.equal(await store.minimumForSource("synthetic-S"),13);
  assert.deepEqual(inventory(broken),brokenBefore);
  const count=targetInvocations;
  const replay=await perform(make(13),broken);
  assert.equal(replay.reason,"STALE_SEQUENCE");
  assert.equal(targetInvocations,count);
  assert.deepEqual(inventory(broken),brokenBefore);
  const retry=makeTarget(), retryBefore=inventory(retry);
  assert.equal((await perform(make(14),retry)).restored,true);
  assert.equal(await store.minimumForSource("synthetic-S"),14);
  assert.deepEqual(inventory(retry),[...expected,...retryBefore].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0));
  console.log("SP-04S_REAL_RESTORE_ROLLBACK_CONSUMED_RESERVATION_PASS");
} finally {
  try { await db.unsafe('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE'); }
  finally { await db.end(); for(const name of names.reverse()) run(["dropdb","-U","postgres","--if-exists",name]); }
}
