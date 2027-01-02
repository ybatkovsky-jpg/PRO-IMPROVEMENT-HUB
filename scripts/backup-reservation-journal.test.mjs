import { describe, it, expect } from "vitest";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import postgres from "postgres";
import { signSyntheticAttestation } from "./backup-attestation.mjs";
import { createOfflineReservationJournalForAttestation, prepareOfflineJournalReservation } from "./backup-reservation-journal.mjs";

const url=process.env.HUB_TEST_DATABASE_URL;
if(process.env.CI==="true"&&!url) throw Error("SP-04T requires disposable CI database");
if(url){
  const u=new URL(url);
  if(!["postgres:","postgresql:"].includes(u.protocol)||u.hostname!=="127.0.0.1"||u.port!=="5432"||u.pathname!=="/hub_test"||u.username!=="postgres") throw Error("SP-04T uses disposable loopback hub_test only");
}
async function fixture(run){
  const schema="sp04t_"+randomUUID().replaceAll("-","");
  const a=postgres(url,{max:1}),b=postgres(url,{max:1});
  const seq='"'+schema+'".sequence_state',journal='"'+schema+'".reservation_journal';
  let closed=false;
  try{
    await a.unsafe('CREATE SCHEMA "'+schema+'"');
    await a.unsafe("CREATE TABLE "+seq+"(source_id text PRIMARY KEY,last_sequence bigint NOT NULL CHECK(last_sequence BETWEEN -1 AND 9007199254740991))");
    await a.unsafe("INSERT INTO "+seq+" VALUES ('A',11),('B',11)");
    await a.unsafe("CREATE TABLE "+journal+"(operation_id text PRIMARY KEY,source_id text NOT NULL REFERENCES "+seq+"(source_id),sequence bigint NOT NULL,tenant_id text NOT NULL,key_id text NOT NULL,payload_sha256 text NOT NULL,UNIQUE(source_id,sequence))");
    const key=generateKeyPairSync("ed25519");
    const artifact=Buffer.from("SP-04T synthetic bytes");
    const publicKeyPem=key.publicKey.export({type:"spki",format:"pem"});
    const privateKeyPem=key.privateKey.export({type:"pkcs8",format:"pem"});
    const make=(operationId,sourceClusterId="A",sequence=12,tenantId="T",variant="base")=>{
      const manifest={sourceClusterId,tenantId,sequence,variant,tables:[]};
      const envelope=signSyntheticAttestation(manifest,artifact,"key",privateKeyPem);
      const input={manifest,artifact,envelope,resolveTrustBundle:()=>({keys:[{keyId:"key",status:"active",publicKeyPem}]})};
      return {input,operationId};
    };
    const scope=()=>({generation:1,grants:["A","B"].map(sourceClusterId=>({keyId:"key",sourceClusterId,tenantId:"T"}))});
    const makeStore=(candidate,sql=a)=>createOfflineReservationJournalForAttestation(sql,schema,candidate.operationId,candidate.input);
    const verify=(candidate,sql=a)=>prepareOfflineJournalReservation(sql,schema,candidate.operationId,candidate.input,scope);
    const snapshot=async()=>({floors:await a.unsafe("SELECT * FROM "+seq+" ORDER BY source_id"),journal:await a.unsafe("SELECT * FROM "+journal+" ORDER BY operation_id")});
    const closeB=async()=>{await b.end();closed=true;};
    await run({a,b,schema,make,makeStore,verify,snapshot,closeB});
  }finally{
    try{if(!closed) await b.end();}
    finally{try{await a.unsafe('DROP SCHEMA IF EXISTS "'+schema+'" CASCADE');}finally{await a.end();}}
  }
}
describe.skipIf(!url)("SP-04T disposable reservation journal",()=>{
  it("atomically reserves and records exactly one competing signed attempt",async()=>{
    await fixture(async f=>{
      const x=f.make("op-A1"),y=f.make("op-A2"),sx=f.makeStore(x),sy=f.makeStore(y,f.b);
      const [pa]=await f.a`SELECT pg_backend_pid() AS pid`, [pb]=await f.b`SELECT pg_backend_pid() AS pid`;
      expect(pa.pid).not.toBe(pb.pid);
      const digest=createHash("sha256").update(Buffer.from(x.input.envelope.payload,"base64")).digest("hex");
      const before=await f.snapshot();
      const tampered=f.make("bad");tampered.input.envelope.signature=Buffer.alloc(64).toString("base64");
      expect(()=>f.makeStore(tampered)).toThrow("BAD_SIGNATURE");
      expect(await f.snapshot()).toEqual(before);
      const [a,b]=await Promise.all([f.verify(x),f.verify(y,f.b)]);
      expect(a.ok&&b.ok).toBe(true);
      expect(await f.snapshot()).toEqual(before);
      // Both prepared commands own the original authenticated bytes; mutate the
      // caller-owned manifest/envelope only after verification.
      for(const candidate of [x,y]) {
        candidate.input.manifest.sourceClusterId="B";
        candidate.input.manifest.tenantId="mutated";
        candidate.input.manifest.sequence=999;
        candidate.input.envelope.payload="mutated";
      }
      const result=await Promise.allSettled([a.commitSequence(),b.commitSequence()]);
      expect(result.filter(x=>x.status==="fulfilled"&&x.value===true)).toHaveLength(1);
      expect(result.filter(x=>x.status==="rejected")).toHaveLength(1);
      const receipts=await Promise.all([sx.reconcileReservation(),sy.reconcileReservation()]);
      expect(receipts.filter(x=>x.state==="RESERVATION_CONFIRMED")).toHaveLength(1);
      expect(receipts.filter(x=>x.state==="RESERVATION_UNCONFIRMED")).toHaveLength(1);
      expect(receipts.every(x=>x.target==="UNKNOWN")).toBe(true);
      const after=await f.snapshot();
      expect(after.journal).toHaveLength(1);
      const receipt=after.journal[0];
      const winningId=result[0].status==="fulfilled"?"op-A1":"op-A2";
      expect(receipt).toMatchObject({operation_id:winningId,source_id:"A",tenant_id:"T",key_id:"key",payload_sha256:digest});
      expect(Number(receipt.sequence)).toBe(12);
      expect(await sx.minimumForSource("A")).toBe(12);
      // Probe the distinct source/sequence UNIQUE constraint directly in the
      // disposable fixture, separate from the conditional floor comparison.
      const journal='"'+f.schema+'".reservation_journal';
      await expect(f.a.unsafe("INSERT INTO "+journal+" (operation_id,source_id,sequence,tenant_id,key_id,payload_sha256) VALUES ($1,$2,$3,$4,$5,$6)",["duplicate", "A",12,"T","key",digest])).rejects.toMatchObject({code:"23505"});
      expect(await f.snapshot()).toEqual(after);
      console.log("SP-04T_SQL_SESSION_BINDING_UNIQUE_PASS");
      const other=f.make("op-B","B"),s=f.makeStore(other);
      const approved=await f.verify(other);expect(approved.ok).toBe(true);expect(await approved.commitSequence()).toBe(true);
      expect(await s.minimumForSource("B")).toBe(12);
      // Directly exercise the SQL CTE on both already-verified fixture
      // candidates so a pre-commit read cannot substitute for the CAS proof.
      const z=f.make("op-A3","A",13),w=f.make("op-A4","A",13);
      const [vz,vw]=await Promise.all([f.verify(z),f.verify(w,f.b)]);
      expect(vz.ok&&vw.ok).toBe(true);
      const sz=f.makeStore(z),sw=f.makeStore(w,f.b);
      const direct=await Promise.all([sz.compareAndAdvance("A",13),sw.compareAndAdvance("A",13)]);
      expect(direct.sort()).toEqual([false,true]);
      expect(await sz.minimumForSource("A")).toBe(13);
      const directReceipts=await Promise.all([sz.reconcileReservation(),sw.reconcileReservation()]);
      expect(directReceipts.filter(x=>x.state==="RESERVATION_CONFIRMED")).toHaveLength(1);
      expect(directReceipts.filter(x=>x.state==="RESERVATION_UNCONFIRMED")).toHaveLength(1);
      const unknown=f.makeStore(f.make("op-unknown","C",12));
      const final=await f.snapshot();
      expect(await unknown.minimumForSource("C")).toBeNull();
      expect(await unknown.compareAndAdvance("C",12)).toBe(false);
      expect(await f.snapshot()).toEqual(final);
      console.log("SP-04T_DIRECT_CTE_RACE_UNKNOWN_SOURCE_PASS");
      console.log("SP-04T_ATOMIC_RESERVATION_RECEIPT_PASS");
    });
  });
  it("reconciles an exact committed binding after reconnect, never infers target completion, rejects conflicting operation ID atomically",async()=>{
    await fixture(async f=>{
      const x=f.make("op-one"),sx=f.makeStore(x,f.b);
      const accepted=await f.verify(x,f.b);expect(accepted.ok).toBe(true);
      await accepted.commitSequence(); // deliberately discard acknowledgement
      await f.closeB();
      const c=postgres(url,{max:1});
      try{
        expect(await f.makeStore(x,c).reconcileReservation()).toEqual({state:"RESERVATION_CONFIRMED",target:"UNKNOWN"});
        const changedPayload=f.make("op-one","A",12,"T","different");
        expect(await f.makeStore(changedPayload,c).reconcileReservation()).toEqual({state:"RESERVATION_CONFLICT",target:"UNKNOWN"});
        const conflicting=f.make("op-one","A",13),sc=f.makeStore(conflicting,c);
        expect(await sc.reconcileReservation()).toEqual({state:"RESERVATION_CONFLICT",target:"UNKNOWN"});
        const before=await f.snapshot(),v=await f.verify(conflicting,c);
        expect(v.ok).toBe(true);
        await expect(v.commitSequence()).rejects.toMatchObject({code:"23505"});
        expect(await f.snapshot()).toEqual(before);
        expect(await sc.minimumForSource("A")).toBe(12);
      }finally{await c.end();}
      expect(await sx.reconcileReservation()).toEqual({state:"RESERVATION_UNAVAILABLE",target:"UNKNOWN"});
      console.log("SP-04T_RECONNECT_EXACT_BINDING_CONFLICT_PASS");
    });
  });
  it("rolls back both floor and journal together on an interrupted actual database transaction",async()=>{
    await fixture(async f=>{
      const x=f.make("interrupted"),before=await f.snapshot();
      await expect(f.a.begin(async tx=>{
        const store=f.makeStore(x,tx),verified=await f.verify(x,tx);
        expect(verified.ok).toBe(true);expect(await verified.commitSequence()).toBe(true);
        expect(await store.reconcileReservation()).toEqual({state:"RESERVATION_CONFIRMED",target:"UNKNOWN"});
        throw Error("synthetic transaction interruption");
      })).rejects.toThrow("synthetic transaction interruption");
      expect(await f.snapshot()).toEqual(before);
      expect(await f.makeStore(x).reconcileReservation()).toEqual({state:"RESERVATION_UNCONFIRMED",target:"UNKNOWN"});
      console.log("SP-04T_ROLLBACK_FLOOR_AND_JOURNAL_PASS");
    });
  });
});
