export type RequestStatus =
  | "DRAFT" | "TRIAGE" | "ANALYSIS" | "NEEDS_CLARIFICATION"
  | "READY_FOR_SPECIFICATION" | "OWNER_REVIEW" | "APPROVED" | "PLANNED"
  | "IMPLEMENTING" | "TECHNICAL_VERIFICATION" | "INDEPENDENT_REVIEW"
  | "OWNER_ACCEPTANCE" | "ACCEPTED" | "CLOSED" | "REJECTED"
  | "DUPLICATE" | "DEFERRED" | "BLOCKED" | "RETURNED_FOR_REWORK" | "CANCELLED";

export type WorkItemStatus =
  | "TODO" | "READY" | "IN_PROGRESS" | "REVIEW" | "DONE" | "BLOCKED" | "CANCELLED";

export type WorkflowErrorCode =
  | "INVALID_TRANSITION"
  | "APPROVED_REQUIREMENT_REQUIRED"
  | "DEPENDENCIES_INCOMPLETE"
  | "REVIEW_REQUIRED"
  | "OWNER_REQUIRED"
  | "STALE_VERSION";

export class WorkflowError extends Error {
  constructor(readonly code: WorkflowErrorCode, message: string) {
    super(message);
    this.name = "WorkflowError";
  }
}

const REQUEST_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  DRAFT: ["TRIAGE","CANCELLED"],
  TRIAGE: ["ANALYSIS","DUPLICATE","DEFERRED","CANCELLED"],
  ANALYSIS: ["NEEDS_CLARIFICATION","READY_FOR_SPECIFICATION","BLOCKED","DEFERRED","CANCELLED"],
  NEEDS_CLARIFICATION: ["ANALYSIS","CANCELLED"],
  READY_FOR_SPECIFICATION: ["OWNER_REVIEW","RETURNED_FOR_REWORK","CANCELLED"],
  OWNER_REVIEW: ["APPROVED","RETURNED_FOR_REWORK","REJECTED","DEFERRED"],
  APPROVED: ["PLANNED","RETURNED_FOR_REWORK"],
  PLANNED: ["IMPLEMENTING","BLOCKED","CANCELLED"],
  IMPLEMENTING: ["TECHNICAL_VERIFICATION","BLOCKED","CANCELLED"],
  TECHNICAL_VERIFICATION: ["INDEPENDENT_REVIEW","RETURNED_FOR_REWORK","BLOCKED"],
  INDEPENDENT_REVIEW: ["OWNER_ACCEPTANCE","RETURNED_FOR_REWORK","BLOCKED"],
  OWNER_ACCEPTANCE: ["ACCEPTED","RETURNED_FOR_REWORK","DEFERRED"],
  ACCEPTED: ["CLOSED"],
  CLOSED: [],
  REJECTED: [],
  DUPLICATE: [],
  DEFERRED: ["TRIAGE","ANALYSIS","CANCELLED"],
  BLOCKED: ["ANALYSIS","PLANNED","IMPLEMENTING","CANCELLED"],
  RETURNED_FOR_REWORK: ["ANALYSIS","READY_FOR_SPECIFICATION","IMPLEMENTING","CANCELLED"],
  CANCELLED: [],
};

const WORK_TRANSITIONS: Record<WorkItemStatus, readonly WorkItemStatus[]> = {
  TODO: ["READY","CANCELLED"],
  READY: ["IN_PROGRESS","BLOCKED","CANCELLED"],
  IN_PROGRESS: ["REVIEW","BLOCKED","CANCELLED"],
  REVIEW: ["DONE","IN_PROGRESS","BLOCKED"],
  DONE: [],
  BLOCKED: ["READY","IN_PROGRESS","CANCELLED"],
  CANCELLED: [],
};

export function canTransitionRequest(from: RequestStatus, to: RequestStatus): boolean {
  return REQUEST_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionWorkItem(from: WorkItemStatus, to: WorkItemStatus): boolean {
  return WORK_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertRequestTransition(from: RequestStatus, to: RequestStatus): void {
  if (!canTransitionRequest(from,to)) {
    throw new WorkflowError("INVALID_TRANSITION",`Request transition ${from} → ${to} is not allowed`);
  }
}

export function assertWorkItemTransition(from: WorkItemStatus, to: WorkItemStatus): void {
  if (!canTransitionWorkItem(from,to)) {
    throw new WorkflowError("INVALID_TRANSITION",`Work item transition ${from} → ${to} is not allowed`);
  }
}

export function assertCanStartWork(input: {
  approvedRequirement: boolean;
  dependenciesComplete: boolean;
}): void {
  if (!input.approvedRequirement) {
    throw new WorkflowError("APPROVED_REQUIREMENT_REQUIRED","An approved requirement version is required before work starts");
  }
  if (!input.dependenciesComplete) {
    throw new WorkflowError("DEPENDENCIES_INCOMPLETE","Blocking dependencies must be complete before work starts");
  }
}

export function assertIndependentReview(input: {
  reviewerId: string;
  implementerId: string;
}): void {
  if (input.reviewerId === input.implementerId) {
    throw new WorkflowError("REVIEW_REQUIRED","A work item cannot be reviewed by its implementer");
  }
}

export function assertOwner(input: { isOwner: boolean }): void {
  if (!input.isOwner) throw new WorkflowError("OWNER_REQUIRED","An organization owner is required");
}

export function assertExpectedVersion(actual: number, expected: number): void {
  if (!Number.isSafeInteger(expected) || expected < 1 || actual !== expected) {
    throw new WorkflowError("STALE_VERSION","The record changed; reload it before retrying");
  }
}
