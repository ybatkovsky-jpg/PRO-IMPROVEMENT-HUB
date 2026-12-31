import { describe, expect, it } from "vitest";
import { digest } from "./workflow-service";

describe("workflow canonical digest", () => {
  it("is stable regardless of object key order", () => {
    expect(digest({a:1,b:{c:2,d:3}})).toBe(digest({b:{d:3,c:2},a:1}));
  });
  it("changes when a meaningful value changes", () => {
    expect(digest({status:"DRAFT"})).not.toBe(digest({status:"APPROVED"}));
  });
});
