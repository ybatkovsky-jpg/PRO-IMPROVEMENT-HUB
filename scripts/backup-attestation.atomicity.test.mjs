import { describe,it,expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { signSyntheticAttestation,verifyAttestation } from "./backup-attestation.mjs";
const pair=()=>generateKeyPairSync("ed25519");
const pem=k=>k.export({type:k.type==="private"?"pkcs8":"spki",format:"pem"});
function setup(){
 const key=pair(),artifact=Buffer.from("synthetic"),manifest={sourceClusterId:"cluster-A",tenantId:"tenant-A",sequence:12,schemaVersion:"16",tables:[]};
 const envelope=signSyntheticAttestation(manifest,artifact,"known",pem(key.privateKey));
 const bundle={keys:[{keyId:"known",status:"active",publicKeyPem:pem(key.publicKey)}]};
 let minimum=11,tail=Promise.resolve();
 const policy={minimumForSource:id=>id==="cluster-A"?minimum:0,commit:(id,n)=>{
  const result=tail.then(()=>{if(id!=="cluster-A"||n<=minimum)throw Error("stale/replay");minimum=n;return true;});
  tail=result.catch(()=>{});return result;
 }};
 return {key,artifact,manifest,envelope,bundle,policy};
}
describe("SP-04O offline sequence atomicity",()=>{
 it("distinguishes unknown from revoked and malformed key entries",()=>{
  const f=setup();
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:{...f.envelope,keyId:"unknown"},resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"UNTRUSTED_KEY"});
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:f.envelope,resolveTrustBundle:()=>({keys:[{keyId:"known",status:"revoked",publicKeyPem:pem(f.key.publicKey)}]}),sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"UNTRUSTED_KEY"});
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:f.envelope,resolveTrustBundle:()=>({keys:[{keyId:"known",status:"active",publicKeyPem:pem(f.key.publicKey)},{keyId:"known",status:"active",publicKeyPem:pem(f.key.publicKey)}]}),sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"TRUST_OR_POLICY_UNAVAILABLE"});
 });
 it("allows exactly one concurrent commit for the same source sequence",async()=>{
  const f=setup(),a=verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:f.envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy}),b=verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:f.envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy});
  expect(a.ok&&b.ok).toBe(true);
  const settled=await Promise.allSettled([a.commitSequence(),b.commitSequence()]);
  expect(settled.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  expect(settled.filter(x=>x.status==="rejected")).toHaveLength(1);
 });
 it("isolates source sequences and fails closed on commit failure",async()=>{
  const f=setup(),other={...f.manifest,sourceClusterId:"cluster-B"};
  const env=signSyntheticAttestation(other,f.artifact,"known",pem(f.key.privateKey));
  const result=verifyAttestation({manifest:other,artifact:f.artifact,envelope:env,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy});
  expect(result.ok).toBe(true);if(result.ok)await expect(result.commitSequence()).rejects.toThrow("stale/replay");
  const unavailable=verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:f.envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:{minimumForSource:()=>11,commit:()=>Promise.reject(Error("offline"))}});
  expect(unavailable.ok).toBe(true);if(unavailable.ok)await expect(unavailable.commitSequence()).rejects.toThrow("offline");
 });
});
