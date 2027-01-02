import { describe, it, expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { signSyntheticAttestation, verifyAttestation, artifactDigest } from "./backup-attestation.mjs";

const pair=()=>generateKeyPairSync("ed25519");
const pem=k=>k.export({type:k.type==="private"?"pkcs8":"spki",format:"pem"});
function fixture(sequence=8){
 const old=pair(), next=pair(), artifact=Buffer.from("synthetic-pg-dump-bytes");
 const manifest={sourceClusterId:"synthetic-cluster-A",tenantId:"tenant-A",sequence,schemaVersion:"16",tables:[{name:"records",rowCount:2,digest:"fixture-digest"}]};
 const bundle={keys:[{keyId:"old",status:"active",publicKeyPem:pem(old.publicKey)},{keyId:"next",status:"active",publicKeyPem:pem(next.publicKey)}]};
 let minimum=7;
 const policy={minimumForSource:id=>id==="synthetic-cluster-A"?minimum:-1,commit:(id,n)=>{if(id!=="synthetic-cluster-A"||n<=minimum)throw Error("replay");minimum=n;}};
 return {old,next,artifact,manifest,bundle,policy};
}
describe("SP-04N offline synthetic attestation",()=>{
 it("verifies independently supplied key and commits monotonic sequence",()=>{
  const f=fixture(), envelope=signSyntheticAttestation(f.manifest,f.artifact,"old",pem(f.old.privateKey));
  const result=verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy});
  expect(result.ok).toBe(true); if(result.ok)result.commitSequence();
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"STALE_SEQUENCE"});
 });
 it("rejects payload, artifact, key-id and signature substitution",()=>{
  const f=fixture(), envelope=signSyntheticAttestation(f.manifest,f.artifact,"old",pem(f.old.privateKey));
  expect(verifyAttestation({manifest:{...f.manifest,tenantId:"tenant-B"},artifact:f.artifact,envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"PAYLOAD_MISMATCH"});
  expect(verifyAttestation({manifest:f.manifest,artifact:Buffer.from("substituted"),envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"PAYLOAD_MISMATCH"});
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:{...envelope,keyId:"next"},resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"BAD_SIGNATURE"});
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:{...envelope,signature:Buffer.alloc(64).toString("base64")},resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"BAD_SIGNATURE"});
 });
 it("enforces key rotation and revocation without trusting removed keys",()=>{
  const f=fixture(), old=signSyntheticAttestation(f.manifest,f.artifact,"old",pem(f.old.privateKey));
  const fresh=signSyntheticAttestation(f.manifest,f.artifact,"next",pem(f.next.privateKey));
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:old,resolveTrustBundle:()=>f.bundle,sequencePolicy:f.policy}).ok).toBe(true);
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:fresh,resolveTrustBundle:()=>({keys:[{keyId:"next",status:"active",publicKeyPem:pem(f.next.publicKey)}]}),sequencePolicy:f.policy}).ok).toBe(true);
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope:old,resolveTrustBundle:()=>({keys:[{keyId:"old",status:"revoked",publicKeyPem:pem(f.old.publicKey)}]}),sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"UNTRUSTED_KEY"});
 });
 it("fails closed without independent trust bundle or sequence policy; sidecar digest is not trust",()=>{
  const f=fixture(), envelope=signSyntheticAttestation(f.manifest,f.artifact,"old",pem(f.old.privateKey));
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope,resolveTrustBundle:()=>{throw Error("offline")},sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"TRUST_OR_POLICY_UNAVAILABLE"});
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope,resolveTrustBundle:null,sequencePolicy:f.policy})).toMatchObject({ok:false,reason:"TRUST_BUNDLE_UNAVAILABLE"});
  expect(verifyAttestation({manifest:f.manifest,artifact:f.artifact,envelope,resolveTrustBundle:()=>f.bundle,sequencePolicy:null})).toMatchObject({ok:false,reason:"SEQUENCE_POLICY_UNAVAILABLE"});
  expect(artifactDigest(f.artifact)).toMatch(/^[a-f0-9]{64}$/);
 });
});
