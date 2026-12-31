import { describe, expect, it } from "vitest";
import { hasOnlyKeys, isRecord, isUuid, mutationHeadersAllowed } from "./api";

describe("versioned API boundary helpers",() => {
  it("accepts only plain JSON objects",() => {
    expect(isRecord({a:1})).toBe(true);
    expect(isRecord(Object.create(null))).toBe(true);
    expect(isRecord(null)).toBe(false);
    expect(isRecord([])).toBe(false);
    expect(isRecord("x")).toBe(false);
  });
  it("rejects unknown body fields",() => {
    expect(hasOnlyKeys({sourceType:"MANUAL",originalText:"x"},["sourceType","originalText"])).toBe(true);
    expect(hasOnlyKeys({sourceType:"MANUAL",orgId:"attacker"},["sourceType","originalText"])).toBe(false);
  });
  it("validates UUID product identifiers",() => {
    expect(isUuid("d2719a7c-5f63-4d24-9f4b-7d20d4d8a001")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
  it("requires exact same-origin JSON mutations",() => {
    const request = (origin:string,contentType:string) => new Request("https://hub.test/api/v1/feedback",{
      method:"POST",headers:{origin,"content-type":contentType},
    });
    expect(mutationHeadersAllowed(request("https://hub.test","application/json"),"https://hub.test")).toBe(true);
    expect(mutationHeadersAllowed(request("https://evil.test","application/json"),"https://hub.test")).toBe(false);
    expect(mutationHeadersAllowed(request("https://hub.test","text/plain"),"https://hub.test")).toBe(false);
  });
});
