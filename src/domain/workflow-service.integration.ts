import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  addWorkItemDependency, approveRequirementVersion, createFeedback, createRequest,
  createRequirementVersion, createWorkItem, executeIdempotent, recordEvidence,
  recordOwnerDecision, recordWorkReview, transitionRequest, transitionWorkItem,
} from "./workflow-service";

const url=process.env.HUB_TEST_DATABASE_URL;
if(!url) throw Error("HUB_TEST_DATABASE_URL is required for SP-03A integration tests");
const db=postgres(url,{max:4});
const scope={orgId:randomUUID(),productId:randomUUID(),actorId:""};
let ownerId="",workerId="",reviewerId="",requestId="",requirementVersionId="",workA="",workB="";
let ownerLogin="",workerLogin="",reviewerLogin="";

beforeAll(async()=>{
  ownerLogin="sp3_owner_"+scope.orgId.slice(0,8);
  workerLogin="sp3_worker_"+scope.orgId.slice(0,8);
  reviewerLogin="sp3_reviewer_"+scope.orgId.slice(0,8);
  const [owner]=await db`INSERT INTO hub_account(login,password_hash) VALUES (${ownerLogin},'fixture') RETURNING id`;
  const [worker]=await db`INSERT INTO hub_account(login,password_hash) VALUES (${workerLogin},'fixture') RETURNING id`;
  const [reviewer]=await db`INSERT INTO hub_account(login,password_hash) VALUES (${reviewerLogin},'fixture') RETURNING id`;
  ownerId=owner.id; workerId=worker.id; reviewerId=reviewer.id; scope.actorId=ownerId;
  await db`INSERT INTO hub_organization(id,name) VALUES (${scope.orgId},'SP-03A integration')`;
  await db`INSERT INTO hub_membership(account_id,org_id,is_owner) VALUES
    (${ownerId},${scope.orgId},true),(${workerId},${scope.orgId},false),(${reviewerId},${scope.orgId},false)`;
  await db`INSERT INTO hub_product(org_id,id,name) VALUES (${scope.orgId},${scope.productId},'SP-03A product')`;
  await db`INSERT INTO hub_grant(account_id,org_id,product_id,role)
    VALUES (${reviewerId},${scope.orgId},${scope.productId},'reviewer')`;
},30000);

afterAll(async()=>{ await db.end(); });

describe("SP-03A transactional workflow service",()=>{
  it("preserves feedback, gates requirements/work, audits transitions and enforces review/owner separation",async()=>{
    const feedback=await createFeedback(db,{...scope,sourceType:"MANUAL",originalText:"Original feedback"});
    expect(feedback.id).toBeTruthy();
    const request=await createRequest(db,{...scope,requestKey:"SP03A-001",title:"Workflow request",
      problem:"A measurable problem",desiredOutcome:"A verified outcome"});
    requestId=request.id;

    const [auditBefore]=await db`SELECT count(*)::int AS n FROM hub_audit_event WHERE target_id=${requestId}`;
    await expect(transitionRequest(db,{...scope,requestId,expectedVersion:1,nextStatus:"ACCEPTED",reason:"invalid jump"}))
      .rejects.toMatchObject({code:"INVALID_TRANSITION"});
    const [auditAfterInvalid]=await db`SELECT count(*)::int AS n FROM hub_audit_event WHERE target_id=${requestId}`;
    expect(Number(auditAfterInvalid.n)).toBe(Number(auditBefore.n));

    await transitionRequest(db,{...scope,requestId,expectedVersion:1,nextStatus:"TRIAGE",reason:"triage"});
    await expect(transitionRequest(db,{...scope,requestId,expectedVersion:1,nextStatus:"ANALYSIS",reason:"stale retry"}))
      .rejects.toMatchObject({code:"STALE_VERSION"});
    await transitionRequest(db,{...scope,requestId,expectedVersion:2,nextStatus:"ANALYSIS",reason:"analysis"});

    const requirement=await createRequirementVersion(db,{...scope,requestId,rationale:"Initial requirement",
      scopeIn:["in"],scopeOut:["out"],criteria:[{key:"AC-01",scenario:"Given a request",
      expectedResult:"A valid state change",verificationMethod:"PostgreSQL integration"}]});
    await approveRequirementVersion(db,{...scope,requestId,requirementVersionId:requirement.id});
    const latest=await createRequirementVersion(db,{...scope,requestId,rationale:"Revised latest requirement",
      scopeIn:["in","revision"],scopeOut:["out"],criteria:[{key:"AC-01",scenario:"Given a revised request",
      expectedResult:"A valid revised state change",verificationMethod:"PostgreSQL integration"}]});
    requirementVersionId=latest.id;
    await expect(createWorkItem(db,{...scope,requestId,requirementVersionId:requirement.id,
      title:"Stale requirement task",role:"IMPLEMENTER",assigneeId:workerId,implementerId:workerId}))
      .rejects.toMatchObject({code:"23514"});
    await approveRequirementVersion(db,{...scope,requestId,requirementVersionId});

    await transitionRequest(db,{...scope,requestId,expectedVersion:3,nextStatus:"READY_FOR_SPECIFICATION",reason:"spec ready"});
    await transitionRequest(db,{...scope,requestId,expectedVersion:4,nextStatus:"OWNER_REVIEW",reason:"owner review"});
    await transitionRequest(db,{...scope,requestId,expectedVersion:5,nextStatus:"APPROVED",reason:"approved"});

    const first=await createWorkItem(db,{...scope,requestId,requirementVersionId,title:"First task",
      role:"IMPLEMENTER",assigneeId:workerId,implementerId:workerId});
    const second=await createWorkItem(db,{...scope,requestId,requirementVersionId,title:"Second task",
      role:"IMPLEMENTER",assigneeId:workerId,implementerId:workerId});
    workA=first.id; workB=second.id;
    await addWorkItemDependency(db,{...scope,predecessorId:workA,successorId:workB});
    await expect(addWorkItemDependency(db,{...scope,predecessorId:workB,successorId:workA}))
      .rejects.toMatchObject({code:"23514"});

    await transitionWorkItem(db,{...scope,workItemId:workB,expectedVersion:1,nextStatus:"READY",reason:"ready"});
    await expect(transitionWorkItem(db,{...scope,workItemId:workB,expectedVersion:2,nextStatus:"IN_PROGRESS",reason:"blocked"}))
      .rejects.toMatchObject({code:"DEPENDENCIES_INCOMPLETE"});

    await transitionWorkItem(db,{...scope,workItemId:workA,expectedVersion:1,nextStatus:"READY",reason:"ready"});
    await transitionWorkItem(db,{...scope,workItemId:workA,expectedVersion:2,nextStatus:"IN_PROGRESS",reason:"start"});
    const evidenceA=await recordEvidence(db,{...scope,workItemId:workA,evidenceType:"TEST",
      provenanceType:"MACHINE_VERIFIED",targetCommitSha:"a".repeat(40),exitCode:0});
    await transitionWorkItem(db,{...scope,workItemId:workA,expectedVersion:3,nextStatus:"REVIEW",reason:"submit"});
    await expect(recordWorkReview(db,{...scope,actorId:workerId,workItemId:workA,verdict:"ACCEPTED",
      evidenceSnapshot:[{id:evidenceA.id}],reviewedCommitSha:"a".repeat(40)}))
      .rejects.toMatchObject({code:"42501"});
    await recordWorkReview(db,{...scope,actorId:reviewerId,workItemId:workA,verdict:"ACCEPTED",
      evidenceSnapshot:[{id:evidenceA.id}],reviewedCommitSha:"a".repeat(40)});
    await transitionWorkItem(db,{...scope,workItemId:workA,expectedVersion:4,nextStatus:"DONE",reason:"review accepted"});

    await transitionWorkItem(db,{...scope,workItemId:workB,expectedVersion:2,nextStatus:"IN_PROGRESS",reason:"dependency done"});
    const evidenceB=await recordEvidence(db,{...scope,workItemId:workB,evidenceType:"TEST",
      provenanceType:"MACHINE_VERIFIED",targetCommitSha:"b".repeat(40),exitCode:0});
    await transitionWorkItem(db,{...scope,workItemId:workB,expectedVersion:3,nextStatus:"REVIEW",reason:"submit"});
    await recordWorkReview(db,{...scope,actorId:reviewerId,workItemId:workB,verdict:"ACCEPTED",
      evidenceSnapshot:[{id:evidenceB.id}],reviewedCommitSha:"b".repeat(40)});
    await transitionWorkItem(db,{...scope,workItemId:workB,expectedVersion:4,nextStatus:"DONE",reason:"review accepted"});

    for(const [expectedVersion,nextStatus] of [
      [6,"PLANNED"],[7,"IMPLEMENTING"],[8,"TECHNICAL_VERIFICATION"],
      [9,"INDEPENDENT_REVIEW"],[10,"OWNER_ACCEPTANCE"],
    ] as const) {
      await transitionRequest(db,{...scope,requestId,expectedVersion,nextStatus,reason:"advance"});
    }
    await expect(recordOwnerDecision(db,{...scope,actorId:workerId,requestId,requirementVersionId,
      decisionType:"ACCEPT",rationale:"not owner"})).rejects.toMatchObject({code:"OWNER_REQUIRED"});
    await recordOwnerDecision(db,{...scope,requestId,requirementVersionId,
      decisionType:"ACCEPT",rationale:"Owner accepts reviewed work"});
    await transitionRequest(db,{...scope,requestId,expectedVersion:11,nextStatus:"ACCEPTED",reason:"owner accepted"});
    await transitionRequest(db,{...scope,requestId,expectedVersion:12,nextStatus:"CLOSED",reason:"closed"});

    const [closed]=await db`SELECT status,version FROM hub_improvement_request WHERE id=${requestId}`;
    expect(closed.status).toBe("CLOSED");
    expect(Number(closed.version)).toBe(13);
    const [audit]=await db`SELECT count(*)::int AS n FROM hub_audit_event WHERE target_id=${requestId}`;
    expect(Number(audit.n)).toBeGreaterThan(5);
  },30000);

  it("replays idempotent commands once and rejects payload changes",async()=>{
    let calls=0;
    const input={...scope,idempotencyKey:"sp03a-idempotency-0001",operation:"test.once",payload:{value:1}};
    const first=await executeIdempotent(db,input,async()=>({status:201,body:{created:true}}));
    const replay=await executeIdempotent(db,input,async()=>{calls++;return {status:201,body:{created:false}};});
    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(replay.body).toEqual({created:true});
    expect(calls).toBe(0);
    await expect(executeIdempotent(db,{...input,payload:{value:2}},async()=>({status:201,body:{}})))
      .rejects.toMatchObject({code:"IDEMPOTENCY_CONFLICT"});
    const failedKey="sp03a-idempotency-failure-001";
    await expect(executeIdempotent(db,{...input,idempotencyKey:failedKey,operation:"test.rollback"},async()=>{
      throw Error("transaction must roll back");
    })).rejects.toThrow("transaction must roll back");
    const [notStored]=await db`SELECT 1 FROM hub_idempotency WHERE org_id=${scope.orgId}
      AND actor_id=${scope.actorId} AND idempotency_key=${failedKey}`;
    expect(notStored).toBeUndefined();
  },30000);

  it("reclaims an expired idempotency key before comparing payload digests",async()=>{
    const expiredKey="sp03a-idempotency-expired-001";
    await db`INSERT INTO hub_idempotency(
      org_id,actor_id,idempotency_key,operation,request_sha256,response_status,response_body,created_at,expires_at
    ) VALUES (${scope.orgId},${scope.actorId},${expiredKey},${"test.expired"},${"a".repeat(64)},201,
      ${db.json({expired:true})}::jsonb,now()-interval '2 days',now()-interval '1 day')`;
    let calls=0;
    const result=await executeIdempotent(db,{...scope,idempotencyKey:expiredKey,
      operation:"test.expired",payload:{value:"new payload"}},async()=>{
        calls++;
        return {status:201,body:{created:true}};
      });
    expect(result.replayed).toBe(false);
    expect(result.body).toEqual({created:true});
    expect(calls).toBe(1);
    const [stored]=await db`SELECT request_sha256,expires_at FROM hub_idempotency
      WHERE org_id=${scope.orgId} AND actor_id=${scope.actorId}
        AND idempotency_key=${expiredKey} AND operation='test.expired'`;
    expect(stored.request_sha256).not.toBe("a".repeat(64));
    expect(new Date(stored.expires_at).getTime()).toBeGreaterThan(Date.now());
  },30000);
});
