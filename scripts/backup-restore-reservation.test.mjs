import { describe, it, expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { signSyntheticAttestation } from "./backup-attestation.mjs";
import { restoreWithReservedSequence } from "./backup-restore-reservation.mjs";

function fixture() {
  const key = generateKeyPairSync("ed25519");
  const artifact = Buffer.from("SP-04S synthetic bytes");
  const publicKeyPem = key.publicKey.export({ type:"spki", format:"pem" });
  const privateKeyPem = key.privateKey.export({ type:"pkcs8", format:"pem" });
  const manifest = { sourceClusterId:"A", tenantId:"T", sequence:12, tables:[] };
  const input = { manifest, artifact, envelope:signSyntheticAttestation(manifest, artifact, "key", privateKeyPem),
    resolveTrustBundle:() => ({ keys:[{ keyId:"key",status:"active",publicKeyPem }] }) };
  let floor = 11;
  const calls = [];
  const store = { minimumForSource:async id => id === "A" ? floor : null, compareAndAdvance:async (id,n) => {
    calls.push("reserve");
    if (id !== "A" || n <= floor) return false;
    floor = n; return true;
  } };
  const resolveScopePolicy = () => ({ generation:1, grants:[{ keyId:"key",sourceClusterId:"A",tenantId:"T" }] });
  const run = (overrides = {}) => restoreWithReservedSequence({ input,store,resolveScopePolicy,
    stage:async () => { calls.push("stage"); return true; },
    restore:async () => { calls.push("target"); return true; }, ...overrides });
  return { input,store,calls,run,floor:() => floor };
}
describe("SP-04S offline restore sequence reservation", () => {
  it("does not stage or reserve unverified candidates; staging denial cannot invoke target", async () => {
    const f=fixture();
    const bad={...f.input,envelope:{...f.input.envelope,signature:Buffer.alloc(64).toString("base64")}};
    expect(await f.run({input:bad})).toMatchObject({restored:false,reason:"BAD_SIGNATURE",reservation:"NOT_ATTEMPTED",target:"NOT_INVOKED"});
    expect(f.calls).toEqual([]);
    expect(await f.run({stage:async()=>false})).toMatchObject({reason:"STAGING_DENIED",reservation:"NOT_ATTEMPTED",target:"NOT_INVOKED"});
    expect(f.calls).toEqual([]);
    expect(f.floor()).toBe(11);
  });
  it("passes independent copies of the signed input to staging and target", async () => {
    const f=fixture();
    const result=await f.run({
      stage:async candidate=>{ f.calls.push("stage"); candidate.artifact.fill(0); candidate.manifest.sequence=999; f.input.artifact.fill(0); f.input.manifest.sequence=1000; return true; },
      restore:async candidate=>{ f.calls.push("target"); expect(candidate.artifact.toString()).toBe("SP-04S synthetic bytes"); expect(candidate.manifest.sequence).toBe(12); return true; }
    });
    expect(result).toMatchObject({restored:true,reservation:"CONFIRMED",target:"CALLBACK_CONFIRMED"});
    expect(f.calls).toEqual(["stage","reserve","target"]);
    expect(f.floor()).toBe(12);
  });
  it("does not invoke target after ambiguous or explicit reservation failure", async () => {
    const f=fixture();
    for(const commit of [async()=>false,async()=>{throw Error("ambiguous connection loss");}]) {
      const result=await f.run({store:{...f.store,compareAndAdvance:commit}});
      expect(result).toMatchObject({restored:false,reason:"RESERVATION_UNCONFIRMED",reservation:"UNCONFIRMED",target:"NOT_INVOKED"});
    }
    expect(f.calls).toEqual(["stage","stage"]);
  });
  it("keeps the confirmed floor consumed on target failure and refuses same-sequence retry", async () => {
    const f=fixture();
    const result=await f.run({restore:async()=>{f.calls.push("target");throw Error("interrupted");}});
    expect(result).toMatchObject({restored:false,reason:"RESTORE_FAILED_AFTER_RESERVATION",reservation:"CONFIRMED",target:"UNVERIFIED"});
    expect(f.floor()).toBe(12);
    expect(await f.run()).toMatchObject({restored:false,reason:"STALE_SEQUENCE",reservation:"NOT_ATTEMPTED",target:"NOT_INVOKED"});
    expect(f.calls).toEqual(["stage","reserve","target"]);
  });
});
