import {createHash} from "node:crypto";

type Scope=Readonly<{orgId:string;productId:string;actorId:string;idempotencyKey:string}>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY=/^[A-Za-z0-9._:-]{16,128}$/;

/** Offline candidate only; not wired into persistence or used for authorization. */
export function deriveRepositoryEventKey(scope:Scope):string|null {
 const {orgId,productId,actorId,idempotencyKey}=scope;
 if(![orgId,productId,actorId].every(v=>typeof v==="string"&&v.length===36&&UUID.test(v))||
   typeof idempotencyKey!=="string"||/[\r\n]/.test(idempotencyKey)||!KEY.test(idempotencyKey)) return null;
 const hash=createHash("sha256").update(JSON.stringify([
  "hub.repository-event-key.v1","repository.confirm",
  orgId.toLowerCase(),productId.toLowerCase(),actorId.toLowerCase(),idempotencyKey
 ])).digest();
 // RFC UUID custom version/variant bits. The namespace and encoding are versioned.
 hash[6]=(hash[6]&0x0f)|0x80;
 hash[8]=(hash[8]&0x3f)|0x80;
 const x=hash.subarray(0,16).toString("hex");
 return [x.slice(0,8),x.slice(8,12),x.slice(12,16),x.slice(16,20),x.slice(20)].join("-");
}
