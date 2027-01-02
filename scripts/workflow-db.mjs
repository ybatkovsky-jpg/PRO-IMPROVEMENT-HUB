import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import postgres from "postgres";

const url = process.env.HUB_TEST_DATABASE_URL;
if (!url || new URL(url).hostname !== "127.0.0.1" || new URL(url).pathname !== "/hub_test")
  throw Error("Disposable loopback hub_test database required");
const db = postgres(url,{max:4});
const hash = value => createHash("sha256").update(value).digest("hex");
async function denied(promise, codes=["42501","23514","23503","23505"]) {
  await assert.rejects(promise,error => codes.includes(error.code));
}
try {
  const org = randomUUID(), product = randomUUID();
  const [owner] = await db`INSERT INTO hub_account(login,password_hash) VALUES
    (${"owner_"+org.slice(0,8)},${"fixture"}) RETURNING id`;
  const [worker] = await db`INSERT INTO hub_account(login,password_hash) VALUES
    (${"worker_"+org.slice(0,8)},${"fixture"}) RETURNING id`;
  const [reviewer] = await db`INSERT INTO hub_account(login,password_hash) VALUES
    (${"reviewer_"+org.slice(0,8)},${"fixture"}) RETURNING id`;
  await db`INSERT INTO hub_organization(id,name) VALUES (${org},'Workflow integration')`;
  await db`INSERT INTO hub_membership(account_id,org_id,is_owner) VALUES
    (${owner.id},${org},true),(${worker.id},${org},false),(${reviewer.id},${org},false)`;
  await db`INSERT INTO hub_product(org_id,id,name) VALUES (${org},${product},'Workflow product')`;
  await db`INSERT INTO hub_grant(account_id,org_id,product_id,role)
    VALUES (${reviewer.id},${org},${product},'reviewer')`;

  const [feedback] = await db`INSERT INTO hub_feedback(org_id,product_id,source_type,original_text,reporter_id)
    VALUES (${org},${product},'MANUAL','Original report',${owner.id}) RETURNING id`;
  await db`INSERT INTO hub_feedback_annotation(feedback_id,org_id,product_id,author_id,body)
    VALUES (${feedback.id},${org},${product},${worker.id},'Additional context')`;
  await denied(db`UPDATE hub_feedback SET original_text='rewritten' WHERE id=${feedback.id}`);
  await denied(db`DELETE FROM hub_feedback WHERE id=${feedback.id}`);
  // PostgreSQL rejects TRUNCATE of a referenced parent table with SQLSTATE 0A000; verify the exact FK guard.
  // Target an unreferenced append-only table so its trigger, not an FK guard, rejects TRUNCATE.
  await denied(db`TRUNCATE hub_feedback_annotation`);

  const [request] = await db`INSERT INTO hub_improvement_request(
    org_id,product_id,request_key,title,problem,desired_outcome,created_by
  ) VALUES (${org},${product},'REQ-001','Workflow request','Problem','Outcome',${owner.id}) RETURNING id`;
  await db`INSERT INTO hub_feedback_request_link(org_id,product_id,feedback_id,request_id,link_type,created_by)
    VALUES (${org},${product},${feedback.id},${request.id},'ORIGINATES',${owner.id})`;
  const [reqVersion] = await db`INSERT INTO hub_requirement_version(
    request_id,org_id,product_id,version,rationale,content_sha256,created_by
  ) VALUES (${request.id},${org},${product},1,'Approved scope candidate',${hash('req-v1')},${owner.id}) RETURNING id`;
  const [criterion] = await db`INSERT INTO hub_acceptance_criterion(
    requirement_version_id,request_id,org_id,product_id,criterion_key,scenario,expected_result,verification_method
  ) VALUES (${reqVersion.id},${request.id},${org},${product},'AC-01','Given input','Expected output','Automated test') RETURNING id`;
  await denied(db`UPDATE hub_requirement_version SET rationale='mutated' WHERE id=${reqVersion.id}`);
  await denied(db`DELETE FROM hub_acceptance_criterion WHERE id=${criterion.id}`);

  // A work item cannot exist before the exact requirement version is owner-approved.
  await denied(db`INSERT INTO hub_work_item(org_id,product_id,request_id,requirement_version_id,title,role,implementer_id,created_by)
    VALUES (${org},${product},${request.id},${reqVersion.id},'Premature','IMPLEMENTER',${worker.id},${owner.id})`);

  const [latestVersion] = await db`INSERT INTO hub_requirement_version(
    request_id,org_id,product_id,version,rationale,content_sha256,created_by
  ) VALUES (${request.id},${org},${product},2,'Latest requirement version',${hash('req-v2')},${owner.id}) RETURNING id`;
  await db`INSERT INTO hub_acceptance_criterion(
    requirement_version_id,request_id,org_id,product_id,criterion_key,scenario,expected_result,verification_method
  ) VALUES (${latestVersion.id},${request.id},${org},${product},'AC-02','Given the latest requirement','Only latest version is approved','PostgreSQL trigger')`;
  await denied(db`INSERT INTO hub_requirement_approval(requirement_version_id,request_id,org_id,product_id,approved_by)
    VALUES (${reqVersion.id},${request.id},${org},${product},${owner.id})`);
  await db`INSERT INTO hub_requirement_approval(requirement_version_id,request_id,org_id,product_id,approved_by)
    VALUES (${latestVersion.id},${request.id},${org},${product},${owner.id})`;
  await denied(db`INSERT INTO hub_requirement_approval(requirement_version_id,request_id,org_id,product_id,approved_by)
    VALUES (${latestVersion.id},${request.id},${org},${product},${worker.id})`);

  for (const status of ["TRIAGE","ANALYSIS","READY_FOR_SPECIFICATION","OWNER_REVIEW","APPROVED"]) {
    await db`UPDATE hub_improvement_request SET status=${status} WHERE id=${request.id}`;
  }
  await denied(db`UPDATE hub_improvement_request SET status='CLOSED' WHERE id=${request.id}`);

  const [w1] = await db`INSERT INTO hub_work_item(org_id,product_id,request_id,requirement_version_id,title,role,assignee_id,implementer_id,created_by)
    VALUES (${org},${product},${request.id},${latestVersion.id},'First work','IMPLEMENTER',${worker.id},${worker.id},${owner.id}) RETURNING id`;
  const [w2] = await db`INSERT INTO hub_work_item(org_id,product_id,request_id,requirement_version_id,title,role,assignee_id,implementer_id,created_by)
    VALUES (${org},${product},${request.id},${latestVersion.id},'Second work','IMPLEMENTER',${worker.id},${worker.id},${owner.id}) RETURNING id`;
  await db`INSERT INTO hub_work_item_dependency(org_id,product_id,predecessor_id,successor_id,created_by)
    VALUES (${org},${product},${w1.id},${w2.id},${owner.id})`;
  await denied(db`INSERT INTO hub_work_item_dependency(org_id,product_id,predecessor_id,successor_id,created_by)
    VALUES (${org},${product},${w2.id},${w1.id},${owner.id})`);
  await db`UPDATE hub_work_item SET status='READY' WHERE id=${w2.id}`;
  await denied(db`UPDATE hub_work_item SET status='IN_PROGRESS' WHERE id=${w2.id}`);

  await db`UPDATE hub_work_item SET status='READY' WHERE id=${w1.id}`;
  await db`UPDATE hub_work_item SET status='IN_PROGRESS' WHERE id=${w1.id}`;
  const commitShaA = "a".repeat(40);
  const [evidenceA] = await db`INSERT INTO hub_evidence_record(work_item_id,org_id,product_id,evidence_type,provenance_type,actor_id,target_commit_sha,exit_code)
    VALUES (${w1.id},${org},${product},'TEST','MACHINE_VERIFIED',${worker.id},${commitShaA},0) RETURNING id`;
  await denied(db`INSERT INTO hub_work_review(work_item_id,org_id,product_id,reviewer_id,verdict,reviewed_commit_sha,evidence_snapshot)
    VALUES (${w1.id},${org},${product},${worker.id},'ACCEPTED',${commitShaA},jsonb_build_array(jsonb_build_object('id',${evidenceA.id}::text)))`);
  await db`UPDATE hub_work_item SET status='REVIEW' WHERE id=${w1.id}`;
  await db`INSERT INTO hub_work_review(work_item_id,org_id,product_id,reviewer_id,verdict,reviewed_commit_sha,evidence_snapshot)
    VALUES (${w1.id},${org},${product},${reviewer.id},'ACCEPTED',${commitShaA},jsonb_build_array(jsonb_build_object('id',${evidenceA.id}::text)))`;
  await db`UPDATE hub_work_item SET status='DONE' WHERE id=${w1.id}`;

  await db`UPDATE hub_work_item SET status='READY' WHERE id=${w2.id}`;
  await db`UPDATE hub_work_item SET status='IN_PROGRESS' WHERE id=${w2.id}`;
  await db`UPDATE hub_work_item SET status='REVIEW' WHERE id=${w2.id}`;
  const commitShaB = "b".repeat(40);
  const [evidenceB] = await db`INSERT INTO hub_evidence_record(work_item_id,org_id,product_id,evidence_type,provenance_type,actor_id,target_commit_sha,exit_code)
    VALUES (${w2.id},${org},${product},'TEST','MACHINE_VERIFIED',${worker.id},${commitShaB},0) RETURNING id`;
  await db`INSERT INTO hub_work_review(work_item_id,org_id,product_id,reviewer_id,verdict,reviewed_commit_sha,evidence_snapshot)
    VALUES (${w2.id},${org},${product},${reviewer.id},'ACCEPTED',${commitShaB},jsonb_build_array(jsonb_build_object('id',${evidenceB.id}::text)))`;
  await db`UPDATE hub_work_item SET status='DONE' WHERE id=${w2.id}`;

  for (const status of ["PLANNED","IMPLEMENTING","TECHNICAL_VERIFICATION","INDEPENDENT_REVIEW","OWNER_ACCEPTANCE"]) {
    await db`UPDATE hub_improvement_request SET status=${status} WHERE id=${request.id}`;
  }
  await denied(db`INSERT INTO hub_owner_decision(request_id,requirement_version_id,org_id,product_id,decision_type,rationale,actor_id)
    VALUES (${request.id},${latestVersion.id},${org},${product},'ACCEPT','Approve',${worker.id})`);
  await db`INSERT INTO hub_owner_decision(request_id,requirement_version_id,org_id,product_id,decision_type,rationale,actor_id)
    VALUES (${request.id},${latestVersion.id},${org},${product},'ACCEPT','Owner accepts verified work',${owner.id})`;
  await db`UPDATE hub_improvement_request SET status='ACCEPTED' WHERE id=${request.id}`;
  await db`UPDATE hub_improvement_request SET status='CLOSED' WHERE id=${request.id}`;

  const [audit] = await db`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id,after_digest)
    VALUES (${org},${product},'USER',${owner.id},'request.close','request',${request.id},${hash('closed')}) RETURNING id`;
  await denied(db`UPDATE hub_audit_event SET reason='tampered' WHERE id=${audit.id}`);
  await denied(db`DELETE FROM hub_audit_event WHERE id=${audit.id}`);
  // Durable repository-event lineage references audit events: PostgreSQL blocks
  // parent TRUNCATE with 0A000 before append-only triggers can run.
  await assert.rejects(db`TRUNCATE hub_audit_event`,error=>error.code==="0A000");

  const [idem] = await db`INSERT INTO hub_idempotency(org_id,actor_id,idempotency_key,operation,request_sha256,response_status,response_body,expires_at)
    VALUES (${org},${owner.id},'workflow-idempotency-0001','request.create',${hash('payload')},201,'{"ok":true}'::jsonb,now()+interval '1 hour') RETURNING id`;
  await denied(db`DELETE FROM hub_idempotency WHERE id=${idem.id}`);

  // Transaction rollback must leave both domain row and audit trail unchanged.
  const [before] = await db`SELECT title FROM hub_improvement_request WHERE id=${request.id}`;
  const [auditBefore] = await db`SELECT count(*)::int AS n FROM hub_audit_event WHERE target_id=${request.id}`;
  await assert.rejects(db.begin(async tx => {
    await tx`UPDATE hub_improvement_request SET title='must rollback' WHERE id=${request.id}`;
    await tx`INSERT INTO hub_audit_event(org_id,product_id,actor_type,actor_id,action,target_type,target_id)
      VALUES (${org},${product},'USER',${owner.id},'request.edit','request',${request.id})`;
    throw Error("rollback fixture");
  }));
  const [after] = await db`SELECT title FROM hub_improvement_request WHERE id=${request.id}`;
  const [auditAfter] = await db`SELECT count(*)::int AS n FROM hub_audit_event WHERE target_id=${request.id}`;
  assert.equal(after.title,before.title);
  assert.equal(Number(auditAfter.n),Number(auditBefore.n));

  console.log("SP-03A PostgreSQL workflow invariants PASS");
} finally {
  await db.end();
}
