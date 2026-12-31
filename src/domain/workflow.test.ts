import { describe, expect, it } from "vitest";
import {
  assertCanStartWork, assertExpectedVersion, assertIndependentReview, assertOwner,
  assertRequestTransition, assertWorkItemTransition, canTransitionRequest,
  canTransitionWorkItem, WorkflowError,
} from "./workflow";

describe("request lifecycle", () => {
  it("allows only explicitly defined request transitions", () => {
    expect(canTransitionRequest("DRAFT","TRIAGE")).toBe(true);
    expect(canTransitionRequest("OWNER_REVIEW","APPROVED")).toBe(true);
    expect(canTransitionRequest("IMPLEMENTING","ACCEPTED")).toBe(false);
    expect(canTransitionRequest("CLOSED","TRIAGE")).toBe(false);
    expect(canTransitionRequest("DRAFT","DONE" as never)).toBe(false);
  });
  it("rejects invalid request transitions", () => {
    expect(() => assertRequestTransition("DRAFT","ACCEPTED")).toThrow(WorkflowError);
    expect(() => assertRequestTransition("DRAFT","ACCEPTED")).toThrow("not allowed");
  });
});

describe("work-item lifecycle", () => {
  it("keeps work completion separate from request acceptance", () => {
    expect(canTransitionWorkItem("REVIEW","DONE")).toBe(true);
    expect(canTransitionRequest("IMPLEMENTING","ACCEPTED")).toBe(false);
  });
  it("rejects invalid work transitions", () => {
    expect(() => assertWorkItemTransition("TODO","DONE")).toThrow(WorkflowError);
    expect(() => assertWorkItemTransition("DONE","IN_PROGRESS")).toThrow(WorkflowError);
  });
});

describe("workflow gates", () => {
  it("requires an approved requirement and completed blockers before starting work", () => {
    expect(() => assertCanStartWork({approvedRequirement:false,dependenciesComplete:true}))
      .toThrow("approved requirement");
    expect(() => assertCanStartWork({approvedRequirement:true,dependenciesComplete:false}))
      .toThrow("dependencies");
    expect(() => assertCanStartWork({approvedRequirement:true,dependenciesComplete:true})).not.toThrow();
  });
  it("prevents self-review", () => {
    expect(() => assertIndependentReview({reviewerId:"u1",implementerId:"u1"})).toThrow("implementer");
    expect(() => assertIndependentReview({reviewerId:"u2",implementerId:"u1"})).not.toThrow();
  });
  it("requires owner authority for owner decisions", () => {
    expect(() => assertOwner({isOwner:false})).toThrow("owner");
    expect(() => assertOwner({isOwner:true})).not.toThrow();
  });
  it("rejects stale and invalid expected versions", () => {
    expect(() => assertExpectedVersion(4,3)).toThrow(WorkflowError);
    expect(() => assertExpectedVersion(4,0)).toThrow(WorkflowError);
    expect(() => assertExpectedVersion(4,4)).not.toThrow();
  });
});
