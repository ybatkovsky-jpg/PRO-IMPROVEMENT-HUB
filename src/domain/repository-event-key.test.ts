import {describe,expect,it} from "vitest";
import {deriveRepositoryEventKey} from "./repository-event-key";
const scope={orgId:"11111111-1111-4111-8111-111111111111",productId:"22222222-2222-4222-8222-222222222222",
 actorId:"abcdefab-cdef-4abc-8def-abcdefabcdef",idempotencyKey:"fixture-key-00001"};
describe("SP-04K candidate durable repository event key",()=>{
 it("is deterministic and uses a custom UUID shape",()=>{
  const key=deriveRepositoryEventKey(scope);
  expect(key).toBe("96d60457-44db-8e50-a46c-00b04a618077");
  expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(deriveRepositoryEventKey({...scope})).toBe(key);
  expect(deriveRepositoryEventKey({...scope,actorId:scope.actorId.toUpperCase()})).toBe(key);
 });
 it("separates organization, product, owner and case-sensitive request key",()=>{
  const baseline=deriveRepositoryEventKey(scope);
  const variants=[
   {...scope,orgId:scope.productId},{...scope,productId:scope.orgId},
   {...scope,actorId:scope.orgId},{...scope,idempotencyKey:scope.idempotencyKey.toUpperCase()},
  ].map(deriveRepositoryEventKey);
  expect(variants.every(v=>v!==null&&v!==baseline)).toBe(true);
  expect(new Set(variants).size).toBe(4);
 });
 it("rejects malformed or out-of-contract identity and keys",()=>{
  for(const key of ["","short","a".repeat(129),"x".repeat(16)+"\n","x".repeat(16)+" ","　".repeat(16)]) {
   expect(deriveRepositoryEventKey({...scope,idempotencyKey:key})).toBeNull();
  }
  expect(deriveRepositoryEventKey({...scope,orgId:"not-a-uuid"})).toBeNull();
  expect(deriveRepositoryEventKey({...scope,idempotencyKey:"a".repeat(16)})).not.toBeNull();
  expect(deriveRepositoryEventKey({...scope,idempotencyKey:"a".repeat(128)})).not.toBeNull();
 });
});
