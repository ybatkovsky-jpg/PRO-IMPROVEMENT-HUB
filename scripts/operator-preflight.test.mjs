import { describe, expect, it } from "vitest";
import { verifyOperatorTarget } from "./operator-preflight.mjs";

const target = { database: "hub_ops", superuser: false, recovery: false, can_execute: true };
const env = {
  HUB_OPERATOR_CONFIRM_DB: "hub_ops",
  HUB_OPERATOR_CONFIRM: "PRO-IMPROVEMENT-HUB:hub_ops",
};

describe("operator database target guard", () => {
  it("accepts only the explicitly confirmed permitted database target", () => {
    expect(verifyOperatorTarget(target, env)).toBe(true);
  });
  it("rejects a different database name", () => {
    expect(() => verifyOperatorTarget({ ...target, database: "production" }, env)).toThrow();
  });
  it("rejects missing or mismatched confirmation", () => {
    expect(() => verifyOperatorTarget(target, {})).toThrow();
    expect(() => verifyOperatorTarget(target, { ...env, HUB_OPERATOR_CONFIRM: "YES" })).toThrow();
  });
  it("rejects superuser and standby targets", () => {
    expect(() => verifyOperatorTarget({ ...target, superuser: true }, env)).toThrow();
    expect(() => verifyOperatorTarget({ ...target, recovery: true }, env)).toThrow();
  });
  it("rejects a role without required operator table privileges", () => {
    expect(() => verifyOperatorTarget({ ...target, can_execute: false }, env)).toThrow();
  });
});
