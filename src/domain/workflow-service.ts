import { createHash } from "node:crypto";
import postgres from "postgres";
import {
  assertCanStartWork, assertExpectedVersion, assertOwner,
  assertRequestTransition, assertWorkItemTransition, type RequestStatus, type WorkItemStatus,
  WorkflowError,
} from "./workflow";

type Sql = ReturnType<typeof postgres>;
type JsonValue = null | boolean | number | string | JsonValue[] | { [key:string]: JsonValue };
function toJsonValue(value:unknown):JsonValue {
  const serialized=JSON.stringify(value);
  if(serialized===undefined) throw new TypeError("Value is not JSON serializable");
  return JSON.parse(serialized) as JsonValue;
}
type ActorScope = { orgId:string; productId:string; actorId:string };
type AuditShape = ActorScope & {
  action:string; targetType:string; targetId:string; before?:unknown; after?:unknown; reason?:string;
};
const canonical = (value:unknown):string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value==="object") {
    const record=value as Record<string,unknown>;
    return `{${Object.keys(record).sort().map(k=>JSON.stringify(k)+":"+canonical(record[k])).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};
export const digest = (value:unknown):string =>
  createHash("sha256").update(canonical(value)).digest("hex");

async function appendAudit(tx:Sql,input:AuditShape) {
  await tx`INSERT INTO hub_audit_event(
    org_id,product_id,actor_type,actor_id,action,target_type,target_id,before_digest,after_digest,reason
  ) VALUES (
    ${input.orgId},${input.productId},'USER',${input.actorId},${input.action},
    ${input.targetType},${input.targetId},
    ${input.before===undefined?null:digest(input.before)},
    ${input.after===undefined?null:digest(input.after)},${input.reason??""}
  )`;
}

export async function createFeedbackInTransaction(tx:Sql,input:ActorScope & {
  sourceType:"MANUAL"|"WEB"|"EMAIL"|"IMPORT"|"INTEGRATION";
  originalText:string; sourceMetadata?:Record<string,unknown>;
}) {
  const [row]=await tx`INSERT INTO hub_feedback(org_id,product_id,source_type,original_text,reporter_id,source_metadata)
    SELECT ${input.orgId},${input.productId},${input.sourceType},${input.originalText},${input.actorId},${tx.json(toJsonValue(input.sourceMetadata??{}))}::jsonb
    WHERE EXISTS (SELECT 1 FROM hub_product p WHERE p.org_id=${input.orgId} AND p.id=${input.productId} AND p.is_active)
    RETURNING *`;
  if(!row) throw new WorkflowError("OWNER_REQUIRED","Product is unavailable or inactive");
  await appendAudit(tx,{...input,action:"feedback.create",targetType:"feedback",targetId:row.id,after:row});
  return row;
}

export async function createFeedback(db:Sql,input:ActorScope & {
  sourceType:"MANUAL"|"WEB"|"EMAIL"|"IMPORT"|"INTEGRATION";
  originalText:string; sourceMetadata?:Record<string,unknown>;
}) {
  return db.begin(tx=>createFeedbackInTransaction(tx,input));
}

export async function annotateFeedbackInTransaction(tx:Sql,input:ActorScope & {
  feedbackId:string; body:string;
}) {
  const [row]=await tx`INSERT INTO hub_feedback_annotation(org_id,product_id,feedback_id,author_id,body)
    SELECT ${input.orgId},${input.productId},${input.feedbackId},${input.actorId},${input.body}
    WHERE EXISTS (SELECT 1 FROM hub_feedback f
      WHERE f.id=${input.feedbackId} AND f.org_id=${input.orgId} AND f.product_id=${input.productId})
    RETURNING *`;
  if(!row) throw new WorkflowError("INVALID_TRANSITION","Feedback not found in this product scope");
  await appendAudit(tx,{...input,action:"feedback.annotate",targetType:"feedback",targetId:input.feedbackId,after:row});
  return row;
}

export async function linkFeedbackToRequestInTransaction(tx:Sql,input:ActorScope & {
  feedbackId:string; requestId:string;
  linkType:"ORIGINATES"|"SUPPORTS"|"DUPLICATE_OF"|"CONTRADICTS"|"SPLIT_FROM";
}) {
  const [row]=await tx`INSERT INTO hub_feedback_request_link(org_id,product_id,feedback_id,request_id,link_type,created_by)
    SELECT ${input.orgId},${input.productId},${input.feedbackId},${input.requestId},${input.linkType},${input.actorId}
    WHERE EXISTS (SELECT 1 FROM hub_feedback f JOIN hub_improvement_request r
      ON r.org_id=f.org_id AND r.product_id=f.product_id
      WHERE f.id=${input.feedbackId} AND f.org_id=${input.orgId} AND f.product_id=${input.productId}
        AND r.id=${input.requestId})
    RETURNING *`;
  if(!row) throw new WorkflowError("INVALID_TRANSITION","Feedback or request not found in this product scope");
  await appendAudit(tx,{...input,action:"feedback.link",targetType:"feedback_request_link",targetId:row.id,after:row});
  return row;
}

export async function createRequestInTransaction(tx:Sql,input:ActorScope & {
  requestKey:string; title:string; problem:string; desiredOutcome:string;
  priority?:"LOW"|"NORMAL"|"HIGH"|"CRITICAL";
}) {
  const [row]=await tx`INSERT INTO hub_improvement_request(
    org_id,product_id,request_key,title,problem,desired_outcome,priority,created_by
  ) SELECT ${input.orgId},${input.productId},${input.requestKey},${input.title},${input.problem},
    ${input.desiredOutcome},${input.priority??"NORMAL"},${input.actorId}
    WHERE EXISTS (SELECT 1 FROM hub_product p WHERE p.org_id=${input.orgId} AND p.id=${input.productId} AND p.is_active)
    RETURNING *`;
  if(!row) throw new WorkflowError("OWNER_REQUIRED","Product is unavailable or inactive");
  await appendAudit(tx,{...input,action:"request.create",targetType:"request",targetId:row.id,after:row});
  return row;
}
export async function createRequest(db:Sql,input:ActorScope & {
  requestKey:string; title:string; problem:string; desiredOutcome:string;
  priority?:"LOW"|"NORMAL"|"HIGH"|"CRITICAL";
}) {
  return db.begin(tx=>createRequestInTransaction(tx,input));
}

export async function createRequirementVersionInTransaction(tx:Sql,input:ActorScope & {
  requestId:string; rationale:string; scopeIn:unknown[]; scopeOut:unknown[];
  assumptions?:unknown[]; openQuestions?:unknown[]; risk?:Record<string,unknown>;
  criteria:Array<{key:string;scenario:string;expectedResult:string;verificationMethod:string;mandatory?:boolean}>;
}) {
  const [request]=await tx`SELECT id,status FROM hub_improvement_request
    WHERE id=${input.requestId} AND org_id=${input.orgId} AND product_id=${input.productId} FOR UPDATE`;
  if(!request) throw new WorkflowError("INVALID_TRANSITION","Request not found in this product scope");
  if(!["DRAFT","ANALYSIS","READY_FOR_SPECIFICATION","RETURNED_FOR_REWORK"].includes(request.status))
    throw new WorkflowError("INVALID_TRANSITION","Requirement versions cannot be drafted in the current request state");
  const [versionRow]=await tx`SELECT coalesce(max(version),0)::int+1 AS version
    FROM hub_requirement_version WHERE request_id=${input.requestId}`;
  const content={scopeIn:input.scopeIn,scopeOut:input.scopeOut,assumptions:input.assumptions??[],
    openQuestions:input.openQuestions??[],risk:input.risk??{},rationale:input.rationale,criteria:input.criteria};
  const [row]=await tx`INSERT INTO hub_requirement_version(
    request_id,org_id,product_id,version,scope_in,scope_out,assumptions,open_questions,risk,rationale,content_sha256,created_by
  ) VALUES (
    ${input.requestId},${input.orgId},${input.productId},${versionRow.version},
    ${tx.json(toJsonValue(input.scopeIn))}::jsonb,${tx.json(toJsonValue(input.scopeOut))}::jsonb,
    ${tx.json(toJsonValue(input.assumptions??[]))}::jsonb,${tx.json(toJsonValue(input.openQuestions??[]))}::jsonb,
    ${tx.json(toJsonValue(input.risk??{}))}::jsonb,${input.rationale},${digest(content)},${input.actorId}
  ) RETURNING *`;
  for(let i=0;i<input.criteria.length;i++){
    const c=input.criteria[i];
    await tx`INSERT INTO hub_acceptance_criterion(
      requirement_version_id,request_id,org_id,product_id,criterion_key,scenario,expected_result,verification_method,mandatory,sort_order
    ) VALUES (${row.id},${input.requestId},${input.orgId},${input.productId},${c.key},${c.scenario},
      ${c.expectedResult},${c.verificationMethod},${c.mandatory??true},${i})`;
  }
  await appendAudit(tx,{...input,action:"requirement.version.create",targetType:"requirement_version",targetId:row.id,after:content});
  return row;
}
export async function createRequirementVersion(db:Sql,input:ActorScope & {
  requestId:string; rationale:string; scopeIn:unknown[]; scopeOut:unknown[];
  assumptions?:unknown[]; openQuestions?:unknown[]; risk?:Record<string,unknown>;
  criteria:Array<{key:string;scenario:string;expectedResult:string;verificationMethod:string;mandatory?:boolean}>;
}) {
  return db.begin(tx=>createRequirementVersionInTransaction(tx,input));
}

export async function approveRequirementVersionInTransaction(tx:Sql,input:ActorScope & {requestId:string;requirementVersionId:string}) {
  const [membership]=await tx`SELECT is_owner FROM hub_membership WHERE account_id=${input.actorId} AND org_id=${input.orgId}`;
  assertOwner({isOwner:membership?.is_owner===true});
  const [request]=await tx`SELECT id FROM hub_improvement_request
    WHERE id=${input.requestId} AND org_id=${input.orgId} AND product_id=${input.productId} FOR UPDATE`;
  if(!request) throw new WorkflowError("INVALID_TRANSITION","Request not found in this product scope");
  // Request-row FOR UPDATE serializes approval with requirement-version creation.
  // Requirement versions are immutable, so the web role does not need UPDATE/row-lock privileges on them.
  const [version]=await tx`SELECT * FROM hub_requirement_version
    WHERE id=${input.requirementVersionId} AND request_id=${input.requestId}
      AND org_id=${input.orgId} AND product_id=${input.productId}`;
  if(!version) throw new WorkflowError("INVALID_TRANSITION","Requirement version not found");
  const [latest]=await tx`SELECT max(version)::int AS version FROM hub_requirement_version WHERE request_id=${input.requestId}`;
  if(Number(latest.version)!==Number(version.version)) throw new WorkflowError("INVALID_TRANSITION","Only the latest requirement version can be approved");
  const [approval]=await tx`INSERT INTO hub_requirement_approval(
    requirement_version_id,request_id,org_id,product_id,approved_by
  ) VALUES (${input.requirementVersionId},${input.requestId},${input.orgId},${input.productId},${input.actorId})
  RETURNING *`;
  await appendAudit(tx,{...input,action:"requirement.approve",targetType:"requirement_version",targetId:version.id,after:approval});
  return approval;
}
export async function approveRequirementVersion(db:Sql,input:ActorScope & {requestId:string;requirementVersionId:string}) {
  return db.begin(tx=>approveRequirementVersionInTransaction(tx,input));
}

export async function createWorkItemInTransaction(tx:Sql,input:ActorScope & {
  requestId:string; requirementVersionId:string; title:string; description?:string;
  role:"ANALYST"|"IMPLEMENTER"|"REVIEWER"|"CONTRIBUTOR"; assigneeId?:string|null; implementerId?:string|null;
}) {
    const [row]=await tx`INSERT INTO hub_work_item(
      org_id,product_id,request_id,requirement_version_id,title,description,role,assignee_id,implementer_id,created_by
    ) VALUES (${input.orgId},${input.productId},${input.requestId},${input.requirementVersionId},
      ${input.title},${input.description??""},${input.role},${input.assigneeId??null},${input.implementerId??null},${input.actorId})
    RETURNING *`;
    await appendAudit(tx,{...input,action:"work_item.create",targetType:"work_item",targetId:row.id,after:row});
    return row;
}


export async function createWorkItem(db:Sql,input: Parameters<typeof createWorkItemInTransaction>[1]) {
  return db.begin(tx=>createWorkItemInTransaction(tx,input));
}

export async function transitionRequestInTransaction(tx:Sql,input:ActorScope & {
  requestId:string; expectedVersion:number; nextStatus:RequestStatus; reason:string;
}) {
  const [row]=await tx`SELECT * FROM hub_improvement_request
    WHERE id=${input.requestId} AND org_id=${input.orgId} AND product_id=${input.productId} FOR UPDATE`;
  if(!row) throw new WorkflowError("INVALID_TRANSITION","Request not found in this product scope");
  assertExpectedVersion(Number(row.version),input.expectedVersion);
  assertRequestTransition(row.status as RequestStatus,input.nextStatus);
  if(input.nextStatus==="APPROVED"){
    const [approval]=await tx`SELECT 1 FROM hub_requirement_approval
      WHERE request_id=${row.id} AND org_id=${input.orgId} AND product_id=${input.productId}`;
    if(!approval) throw new WorkflowError("APPROVED_REQUIREMENT_REQUIRED","Owner-approved requirement is required");
  }
  if(input.nextStatus==="ACCEPTED"){
    const [counts]=await tx`SELECT count(*)::int AS total,
      count(*) FILTER(WHERE status='DONE')::int AS done
      FROM hub_work_item WHERE request_id=${row.id} AND org_id=${input.orgId} AND product_id=${input.productId}`;
    const [decision]=await tx`SELECT 1 FROM hub_owner_decision
      WHERE request_id=${row.id} AND org_id=${input.orgId} AND product_id=${input.productId}
        AND decision_type IN ('ACCEPT','ACCEPT_WITH_CONDITIONS')`;
    if(Number(counts.total)===0||Number(counts.total)!==Number(counts.done)||!decision)
      throw new WorkflowError("OWNER_REQUIRED","All work must be reviewed and completed before owner acceptance");
  }
  const [updated]=await tx`UPDATE hub_improvement_request SET status=${input.nextStatus}
    WHERE id=${row.id} AND version=${input.expectedVersion} RETURNING *`;
  if(!updated) throw new WorkflowError("STALE_VERSION","The request changed during transition");
  await appendAudit(tx,{...input,action:"request.transition",targetType:"request",targetId:row.id,before:row,after:updated,reason:input.reason});
  return updated;
}
export async function transitionRequest(db:Sql,input:ActorScope & {
  requestId:string; expectedVersion:number; nextStatus:RequestStatus; reason:string;
}) {
  return db.begin(tx=>transitionRequestInTransaction(tx,input));
}

export async function transitionWorkItemInTransaction(tx:Sql,input:ActorScope & {
  workItemId:string; expectedVersion:number; nextStatus:WorkItemStatus; reason:string;
}) {
    const [row]=await tx`SELECT * FROM hub_work_item
      WHERE id=${input.workItemId} AND org_id=${input.orgId} AND product_id=${input.productId} FOR UPDATE`;
    if(!row) throw new WorkflowError("INVALID_TRANSITION","Work item not found in this product scope");
    assertExpectedVersion(Number(row.version),input.expectedVersion);
    assertWorkItemTransition(row.status as WorkItemStatus,input.nextStatus);
    if(input.nextStatus==="IN_PROGRESS"){
      const [approval]=await tx`SELECT 1 FROM hub_requirement_approval
        WHERE requirement_version_id=${row.requirement_version_id} AND request_id=${row.request_id}
          AND org_id=${input.orgId} AND product_id=${input.productId}`;
      const [blocking]=await tx`SELECT count(*)::int AS n FROM hub_work_item_dependency d
        JOIN hub_work_item p ON p.id=d.predecessor_id AND p.org_id=d.org_id AND p.product_id=d.product_id
        WHERE d.successor_id=${row.id} AND d.org_id=${input.orgId} AND d.product_id=${input.productId}
          AND d.dependency_type='BLOCKS' AND p.status<>'DONE'`;
      assertCanStartWork({approvedRequirement:!!approval,dependenciesComplete:Number(blocking.n)===0});
    }
    if(input.nextStatus==="DONE"){
      const [review]=await tx`SELECT 1 FROM hub_work_review
        WHERE work_item_id=${row.id} AND org_id=${input.orgId} AND product_id=${input.productId} AND verdict='ACCEPTED'`;
      if(!review) throw new WorkflowError("REVIEW_REQUIRED","An accepted independent review is required");
    }
    const [updated]=await tx`UPDATE hub_work_item SET status=${input.nextStatus}
      WHERE id=${row.id} AND version=${input.expectedVersion} RETURNING *`;
    if(!updated) throw new WorkflowError("STALE_VERSION","The work item changed during transition");
    await appendAudit(tx,{...input,action:"work_item.transition",targetType:"work_item",targetId:row.id,before:row,after:updated,reason:input.reason});
    return updated;
}


export async function transitionWorkItem(db:Sql,input: Parameters<typeof transitionWorkItemInTransaction>[1]) {
  return db.begin(tx=>transitionWorkItemInTransaction(tx,input));
}

export async function addWorkItemDependencyInTransaction(tx:Sql,input:ActorScope & {
  predecessorId:string; successorId:string; dependencyType?:"BLOCKS"|"RELATES_TO";
}) {
    // Dependencies are meaningful only within one request. Lock both scoped rows
    // in stable ID order so concurrent edge creation cannot race scope validation.
    const items=await tx`SELECT id,request_id FROM hub_work_item
      WHERE id IN (${input.predecessorId},${input.successorId})
        AND org_id=${input.orgId} AND product_id=${input.productId}
      ORDER BY id FOR UPDATE`;
    if(items.length!==2||items[0].request_id!==items[1].request_id)
      throw new WorkflowError("INVALID_TRANSITION","Dependency endpoints must belong to the same request and product");
    const [row]=await tx`INSERT INTO hub_work_item_dependency(
      org_id,product_id,predecessor_id,successor_id,dependency_type,created_by
    ) VALUES (${input.orgId},${input.productId},${input.predecessorId},${input.successorId},
      ${input.dependencyType??"BLOCKS"},${input.actorId}) RETURNING *`;
    await appendAudit(tx,{...input,action:"work_item.dependency.add",targetType:"work_item_dependency",targetId:row.id,after:row});
    return row;
}


export async function addWorkItemDependency(db:Sql,input: Parameters<typeof addWorkItemDependencyInTransaction>[1]) {
  return db.begin(tx=>addWorkItemDependencyInTransaction(tx,input));
}

export async function recordEvidenceInTransaction(tx:Sql,input:ActorScope & {
  workItemId:string; evidenceType:"TEST"|"BUILD"|"LINT"|"TYPECHECK"|"BROWSER"|"MANUAL"|"DOCUMENT";
  provenanceType:"MACHINE_VERIFIED"|"MANUAL_ASSERTION"; toolName?:string; toolVersion?:string;
  sourceUri?:string; commandOrScenario?:string; targetCommitSha?:string; environmentId?:string;
  exitCode?:number|null; artifactSha256?:string|null; limitations?:unknown[];
}) {
    const [row]=await tx`INSERT INTO hub_evidence_record(
      work_item_id,org_id,product_id,evidence_type,provenance_type,actor_id,tool_name,tool_version,
      source_uri,command_or_scenario,target_commit_sha,environment_id,exit_code,artifact_sha256,limitations
    ) VALUES (${input.workItemId},${input.orgId},${input.productId},${input.evidenceType},${input.provenanceType},
      ${input.actorId},${input.toolName??null},${input.toolVersion??null},${input.sourceUri??null},
      ${input.commandOrScenario??null},${input.targetCommitSha??null},${input.environmentId??null},
      ${input.exitCode??null},${input.artifactSha256??null},${tx.json(toJsonValue(input.limitations??[]))}::jsonb) RETURNING *`;
    await appendAudit(tx,{...input,action:"evidence.record",targetType:"evidence",targetId:row.id,after:row});
    return row;
}


export async function recordEvidence(db:Sql,input: Parameters<typeof recordEvidenceInTransaction>[1]) {
  return db.begin(tx=>recordEvidenceInTransaction(tx,input));
}

export async function recordWorkReviewInTransaction(tx:Sql,input:ActorScope & {
  workItemId:string; verdict:"ACCEPTED"|"CHANGES_REQUIRED"|"BLOCKED"|"NOT_VERIFIABLE";
  findings?:unknown[]; evidenceSnapshot:unknown[]; reviewedCommitSha?:string|null;
}) {
    const [work]=await tx`SELECT status FROM hub_work_item WHERE id=${input.workItemId}
      AND org_id=${input.orgId} AND product_id=${input.productId} FOR UPDATE`;
    if(work?.status!=="REVIEW") throw new WorkflowError("REVIEW_REQUIRED","Work item must be in REVIEW before review submission");
    if(input.verdict==="ACCEPTED"&&(!input.reviewedCommitSha||input.evidenceSnapshot.length===0))
      throw new WorkflowError("REVIEW_REQUIRED","Accepted review requires a reviewed commit and evidence snapshot");
    if(input.evidenceSnapshot.length){
      const ids=input.evidenceSnapshot.map(value=>{
        if(typeof value==="string") return value;
        if(!value||typeof value!=="object"||Array.isArray(value)) return null;
        const entry=value as Record<string,unknown>,id=entry.evidenceId??entry.id;
        return typeof id==="string"?id:null;
      });
      const validIds=ids.filter((id):id is string=>typeof id==="string"&&id.length>0);
      if(validIds.length!==ids.length||new Set(validIds).size!==validIds.length)
        throw new WorkflowError("EVIDENCE_SCOPE","Evidence snapshot must contain unique evidence IDs");
      const evidence=await tx`SELECT id,target_commit_sha FROM hub_evidence_record
        WHERE work_item_id=${input.workItemId} AND org_id=${input.orgId}
          AND product_id=${input.productId} AND id=ANY(${validIds})`;
      if(evidence.length!==validIds.length)
        throw new WorkflowError("EVIDENCE_SCOPE","Evidence snapshot contains an out-of-scope record");
      if(input.reviewedCommitSha&&evidence.some(row=>row.target_commit_sha!==input.reviewedCommitSha))
        throw new WorkflowError("REVIEW_COMMIT_MISMATCH","Evidence must target the exact commit being reviewed");
    }
    const [row]=await tx`INSERT INTO hub_work_review(
      work_item_id,org_id,product_id,reviewer_id,verdict,findings,evidence_snapshot,reviewed_commit_sha
    ) VALUES (${input.workItemId},${input.orgId},${input.productId},${input.actorId},${input.verdict},
      ${tx.json(toJsonValue(input.findings??[]))}::jsonb,${tx.json(toJsonValue(input.evidenceSnapshot))}::jsonb,${input.reviewedCommitSha??null})
    RETURNING *`;
    await appendAudit(tx,{...input,action:"work_item.review",targetType:"work_item",targetId:input.workItemId,after:row});
  return row;
}


export async function recordWorkReview(db:Sql,input: Parameters<typeof recordWorkReviewInTransaction>[1]) {
  return db.begin(tx=>recordWorkReviewInTransaction(tx,input));
}

export async function recordOwnerDecisionInTransaction(tx:Sql,input:ActorScope & {
  requestId:string; requirementVersionId:string;
  decisionType:"APPROVE_SCOPE"|"ACCEPT"|"ACCEPT_WITH_CONDITIONS"|"RETURN"|"REJECT"|"DEFER";
  rationale:string;
}) {
    const [membership]=await tx`SELECT is_owner FROM hub_membership WHERE account_id=${input.actorId} AND org_id=${input.orgId}`;
    assertOwner({isOwner:membership?.is_owner===true});
    if(input.decisionType==="ACCEPT"||input.decisionType==="ACCEPT_WITH_CONDITIONS"){
      const [request]=await tx`SELECT status FROM hub_improvement_request WHERE id=${input.requestId}
        AND org_id=${input.orgId} AND product_id=${input.productId} FOR UPDATE`;
      if(request?.status!=="OWNER_ACCEPTANCE") throw new WorkflowError("OWNER_REQUIRED","Request must be in OWNER_ACCEPTANCE before owner decision");
    }
    const [row]=await tx`INSERT INTO hub_owner_decision(
      request_id,requirement_version_id,org_id,product_id,decision_type,rationale,actor_id
    ) VALUES (${input.requestId},${input.requirementVersionId},${input.orgId},${input.productId},
      ${input.decisionType},${input.rationale},${input.actorId}) RETURNING *`;
    await appendAudit(tx,{...input,action:"request.owner_decision",targetType:"request",targetId:input.requestId,after:row});
  return row;
}


export async function recordOwnerDecision(db:Sql,input: Parameters<typeof recordOwnerDecisionInTransaction>[1]) {
  return db.begin(tx=>recordOwnerDecisionInTransaction(tx,input));
}

export async function executeIdempotent<T extends Record<string,unknown>>(db:Sql,input:ActorScope & {
  idempotencyKey:string; operation:string; payload:unknown; receiptTtlSeconds?:number;
},run:(tx:Sql,context:{expiredReceipt:boolean})=>Promise<{status:number;body:T}>) {
  const requestSha=digest(input.payload);
  const receiptTtlSeconds=input.receiptTtlSeconds??86400;
  if(!Number.isInteger(receiptTtlSeconds)||receiptTtlSeconds<1||receiptTtlSeconds>86400)
    throw new RangeError("Invalid idempotency receipt TTL");
  const lockKey=[input.orgId,input.actorId,input.idempotencyKey,input.operation].join(":");
  return db.begin(async tx=>{
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey},0))`;
    // The transaction-scoped advisory lock serializes this key. Avoid FOR UPDATE:
    // the web role intentionally has no UPDATE privilege on the idempotency table.
    const [existing]=await tx`SELECT id,request_sha256,response_status,response_body,expires_at FROM hub_idempotency
      WHERE org_id=${input.orgId} AND actor_id=${input.actorId}
        AND idempotency_key=${input.idempotencyKey} AND operation=${input.operation}`;
    const expiredReceipt=!!existing && new Date(existing.expires_at).getTime() <= Date.now();
    if(existing && !expiredReceipt) {
      if(existing.request_sha256!==requestSha) throw new WorkflowError("IDEMPOTENCY_CONFLICT","Idempotency key was already used with a different payload");
      return {status:Number(existing.response_status),body:existing.response_body as T,replayed:true};
    }
    const result=await run(tx,{expiredReceipt});
    if(existing && expiredReceipt) await tx`DELETE FROM hub_idempotency WHERE id=${existing.id}`;
    await tx`INSERT INTO hub_idempotency(
      org_id,actor_id,idempotency_key,operation,request_sha256,response_status,response_body,expires_at
    ) VALUES (${input.orgId},${input.actorId},${input.idempotencyKey},${input.operation},
      ${requestSha},${result.status},${tx.json(toJsonValue(result.body))}::jsonb,now()+(${receiptTtlSeconds} * interval '1 second'))`;
    return {...result,replayed:false};
  });
}
