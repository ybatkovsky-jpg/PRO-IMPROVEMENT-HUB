import {afterAll,describe,it,expect} from "vitest";
import {randomUUID} from "node:crypto";
import postgres from "postgres";
import {confirmRepositoryBinding,readRepositoryContext} from "./repository-binding";
import {executeIdempotent} from "./workflow-service";
const url=process.env.HUB_TEST_DATABASE_URL;
if(!url||new URL(url).hostname!=="127.0.0.1"||new URL(url).pathname!=="/hub_test") throw Error("Disposable loopback hub_test required");
const db=postgres(url,{max:4});
afterAll(async()=>{await db.end();});
describe("SP-04J actual repository transaction",()=>{
 it("rolls back history, derived projection, audit and retry record; serializes replay",async()=>{
  const orgId=randomUUID(),productId=randomUUID();
  const [owner]=await db`INSERT INTO hub_account(login,password_hash) VALUES (${"sp4j_"+orgId.slice(0,8)},'fixture') RETURNING id`;
  const actorId=String(owner.id);
  await db`INSERT INTO hub_organization(id,name) VALUES (${orgId},'SP-04J fixture')`;
  await db`INSERT INTO hub_membership(account_id,org_id,is_owner) VALUES (${actorId},${orgId},true)`;
  await db`INSERT INTO hub_product(org_id,id,name) VALUES (${orgId},${productId},'SP-04J fixture')`;
  const scope={orgId,productId,actorId};
  const command={expectedVersion:0,configuration:{owner:"fixture",repository:"repo",allowedBranches:["feature/test"]}};
  const input={...scope,idempotencyKey:randomUUID(),operation:"repository.confirm",payload:{productId,...command}};
  const snapshot=async()=>{
   const [counts]=await db`SELECT
    (SELECT count(*)::int FROM hub_repository_binding WHERE org_id=${orgId} AND product_id=${productId}) AS history,
    (SELECT count(*)::int FROM hub_audit_event WHERE org_id=${orgId} AND product_id=${productId} AND target_type='repository_binding') AS audit,
    (SELECT count(*)::int FROM hub_idempotency WHERE org_id=${orgId} AND actor_id=${actorId}) AS idem`;
   return {counts,context:await readRepositoryContext(db,orgId,productId)};
  };
  const before=await snapshot();
  const run=(fault=false)=>executeIdempotent(db,input,async tx=>{
   const binding=await confirmRepositoryBinding(tx,scope,command);
   if(fault) throw Error("SP04J injected rollback");
   return {status:201,body:{binding}};
  });
  await expect(run(true)).rejects.toThrow("SP04J injected rollback");
  expect(await snapshot()).toEqual(before);
  const results=await Promise.all([run(),run()]);
  expect(results.map(x=>x.replayed).sort()).toEqual([false,true]);
  expect(results[0].body).toEqual(results[1].body);
  const after=await snapshot();
  expect(after.counts).toEqual({history:1,audit:1,idem:1});
  expect(after.context).toEqual(results[0].body.binding);
  expect((await readRepositoryContext(db,randomUUID(),productId)).version).toBe(0);
  await expect(executeIdempotent(db,{...input,payload:{different:true}},async()=>{throw Error("must not execute");})).rejects.toMatchObject({code:"IDEMPOTENCY_CONFLICT"});
  expect(await snapshot()).toEqual(after);
  console.log("SP-04J_TRANSACTION_ROLLBACK_REPLAY_PASS");
 },30000);
});
