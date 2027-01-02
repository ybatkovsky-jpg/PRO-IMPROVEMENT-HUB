import {describe,expect,it} from "vitest";
import {canonicalHistory,evaluateHistoryRetention,verifyHistoryIntegrity,type RetentionEvent} from "./history-retention";
const now="2027-01-02T00:00:00.000Z";
const confirmed=(version:number,confirmedAt:string):RetentionEvent=>({version,event:"CONFIRMED",repositoryUrl:"https://github.com/fixture/repo",allowedBranches:["feature/a"],confirmedBy:"owner-fixture",confirmedAt,liveAccess:false,executionAuthorized:false});
const revoked=(version:number,confirmedAt:string):RetentionEvent=>({version,event:"REVOKED",repositoryUrl:null,allowedBranches:[],confirmedBy:"owner-fixture",confirmedAt,liveAccess:false,executionAuthorized:false});
describe("SP-04H offline retention/integrity",()=>{
 it("marks expired history archive-eligible without purge",()=>expect(evaluateHistoryRetention([confirmed(2,"2026-12-01T00:00:00Z"),revoked(1,"2027-01-01T00:00:00Z")],{archiveAfterDays:30,now})).toEqual([{version:2,archiveEligible:true,purgeEligible:false,reason:"ARCHIVE_ELIGIBLE"},{version:1,archiveEligible:false,purgeEligible:false,reason:"WITHIN_RETENTION"}]));
 it("keeps the exact boundary deterministic",()=>expect(evaluateHistoryRetention([confirmed(1,"2026-12-03T00:00:00Z")],{archiveAfterDays:30,now})?.[0].archiveEligible).toBe(true));
 it("fails closed on invalid policy, timestamps, future events, duplicates and unordered versions",()=>{
  expect(evaluateHistoryRetention([confirmed(1,now)],{archiveAfterDays:0,now})).toBeNull();
  expect(evaluateHistoryRetention([confirmed(1,"bad")],{archiveAfterDays:30,now})).toBeNull();
  expect(evaluateHistoryRetention([confirmed(1,"2027-01-03T00:00:00Z")],{archiveAfterDays:30,now})).toBeNull();
  expect(evaluateHistoryRetention([confirmed(2,now),confirmed(2,now)],{archiveAfterDays:30,now})).toBeNull();
  expect(evaluateHistoryRetention([confirmed(1,now),confirmed(2,now)],{archiveAfterDays:30,now})).toBeNull();
 });
 it("never permits purge, even after expiry",()=>expect(evaluateHistoryRetention([confirmed(1,"2020-01-01T00:00:00Z")],{archiveAfterDays:1,now})?.every(x=>x.purgeEligible===false)).toBe(true));
 it("canonical digest detects ordering, omission, duplication and tampering",()=>{
  const a=[confirmed(2,"2026-12-01T00:00:00Z"),revoked(1,"2026-12-02T00:00:00Z")];
  expect(verifyHistoryIntegrity(a,[...a])).toBe(true);
  expect(verifyHistoryIntegrity(a,[...a].reverse())).toBe(false);
  expect(verifyHistoryIntegrity(a,a.slice(0,1))).toBe(false);
  expect(verifyHistoryIntegrity(a,[a[0],{...a[1],confirmedBy:"tampered"}])).toBe(false);
  expect(canonicalHistory(a)).not.toBeNull();
 });
 it("rejects event shapes that could imply live authorization",()=>expect(evaluateHistoryRetention([{...confirmed(1,now),liveAccess:true} as unknown as RetentionEvent],{archiveAfterDays:1,now})).toBeNull());
});
