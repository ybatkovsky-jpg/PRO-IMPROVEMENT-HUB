import {afterAll,describe,it,expect} from "vitest";
import {randomUUID} from "node:crypto";
import postgres from "postgres";
import {confirmRepositoryBinding,readRepositoryContext,readRepositoryHistory,type BindingCommand} from "./repository-binding";
import {executeIdempotent} from "./workflow-service";

const url=process.env.HUB_TEST_DATABASE_URL;
if(!url||new URL(url).hostname!=="127.0.0.1"||new URL(url).pathname!=="/hub_test"||
   new URL(url).username!=="postgres"||new URL(url).port!=="5432") throw Error("Disposable loopback hub_test required");
const db=postgres(url,{max:4});
const runtime=new URL(url);
runtime.username="hub_ci_web";
runtime.password="disposable";
const web=postgres(runtime.href,{max:4});
afterAll(async()=>{await Promise.all([db.end(),web.end()]);});

async function fixture(label:string) {
 const orgId=randomUUID(),productId=randomUUID();
 const [owner]=await db`INSERT INTO hub_account(login,password_hash) VALUES (${"sp4j_"+orgId.slice(0,8)},'fixture') RETURNING id`;
 const actorId=String(owner.id);
 await db`INSERT INTO hub_organization(id,name) VALUES (${orgId},${label})`;
 await db`INSERT INTO hub_membership(account_id,org_id,is_owner) VALUES (${actorId},${orgId},true)`;
 await db`INSERT INTO hub_product(org_id,id,name) VALUES (${orgId},${productId},${label})`;
 return {orgId,productId,actorId};
}
type Scope=Awaited<ReturnType<typeof fixture>>;
function command(expectedVersion:number,branch:string):BindingCommand {
 return {expectedVersion,configuration:{owner:"fixture",repository:"repo",allowedBranches:[branch]}};
}
function request(scope:Scope,cmd:BindingCommand,key=randomUUID()) {
 const input={...scope,idempotencyKey:key,operation:"repository.confirm",payload:{productId:scope.productId,...cmd}};
 return {input,run:(fault?:"throw"|"disconnect",client=web)=>executeIdempotent(client,input,async tx=>{
  const binding=await confirmRepositoryBinding(tx,scope,cmd);
  if(fault==="throw") throw Error("SP04J injected rollback");
  if(fault==="disconnect"){
   const [backend]=await tx`SELECT pg_backend_pid() AS pid`;
   const [terminated]=await db`SELECT pg_terminate_backend(${backend.pid},5000) AS ok`;
   expect(terminated.ok).toBe(true);
   await tx`SELECT 1`;
   throw Error("terminated backend unexpectedly usable");
  }
  return {status:201,body:{binding}};
 })};
}
async function snapshot(scope:Scope) {
 const {orgId,productId,actorId}=scope;
 return {
  history:await db`SELECT * FROM hub_repository_binding WHERE org_id=${orgId} AND product_id=${productId} ORDER BY version`,
  audit:await db`SELECT * FROM hub_audit_event WHERE org_id=${orgId} AND product_id=${productId} AND target_type='repository_binding' ORDER BY id`,
  idem:await db`SELECT * FROM hub_idempotency WHERE org_id=${orgId} AND actor_id=${actorId} ORDER BY id`,
  context:await readRepositoryContext(web,orgId,productId),
 };
}

describe("SP-04J actual repository transaction",()=>{
 it("rolls back history, derived projection, audit and retry record; serializes replay and distinct commands",async()=>{
  const a=await fixture("SP-04J fixture A"),b=await fixture("SP-04J fixture B");
  const [identity]=await web`SELECT current_user AS role,current_database() AS database`;
  expect(identity).toEqual({role:"hub_ci_web",database:"hub_test"});
  const first=request(a,command(0,"feature/test"));
  const before=await snapshot(a),otherBefore=await snapshot(b);
  expect(before.history).toHaveLength(0);
  expect(before.audit).toHaveLength(0);
  expect(before.idem).toHaveLength(0);
  expect(before.context.version).toBe(0);
  // Real SQL permission failures at each write boundary. No trigger/schema mutation.
  for(const table of ["hub_repository_binding","hub_audit_event","hub_idempotency"]){
   const [priv]=await db`SELECT has_table_privilege('hub_ci_web',${table},'INSERT') AS allowed`;
   expect(priv.allowed).toBe(true);
   await db`REVOKE INSERT ON ${db(table)} FROM hub_ci_web`;
   try {
    await expect(first.run()).rejects.toMatchObject({code:"42501"});
    expect(await snapshot(a)).toEqual(before);
    expect(await snapshot(b)).toEqual(otherBefore);
   } finally {
    await db`GRANT INSERT ON ${db(table)} TO hub_ci_web`;
   }
  }
  await expect(first.run("throw")).rejects.toThrow("SP04J injected rollback");
  expect(await snapshot(a)).toEqual(before);
  // Disconnect the actual transaction backend after history/audit append, before receipt/commit.
  const disconnectClient=postgres(runtime.href,{max:1});
  try {
   await expect(first.run("disconnect",disconnectClient)).rejects.toMatchObject({code:expect.stringMatching(/^(57P01|CONNECTION_(CLOSED|DESTROYED))$/)});
  } finally {
   // postgres.js can retain a reserved slot after a deliberately terminated transaction;
   // dispose this isolated fault-injection pool rather than polluting the normal runtime pool.
   await disconnectClient.end({timeout:2});
  }
  expect(await snapshot(a)).toEqual(before);
  const results=await Promise.all([first.run(),first.run()]);
  expect(results.map(x=>x.replayed).sort()).toEqual([false,true]);
  expect(results[0].body).toEqual(results[1].body);
  const after=await snapshot(a);
  expect([after.history.length,after.audit.length,after.idem.length]).toEqual([1,1,1]);
  expect(after.context).toEqual(results[0].body.binding);
  await expect(executeIdempotent(web,{...first.input,payload:{different:true}},async()=>{throw Error("must not execute");})).rejects.toMatchObject({code:"IDEMPOTENCY_CONFLICT"});
  expect(await snapshot(a)).toEqual(after);

  // The key namespace is tenant/actor scoped, not global.
  const secondTenant=await request(b,command(0,"feature/tenant-b"),first.input.idempotencyKey).run();
  expect(secondTenant.replayed).toBe(false);
  expect(await snapshot(a)).toEqual(after);
  expect((await snapshot(b)).context).toEqual(secondTenant.body.binding);
  expect((await readRepositoryContext(web,b.orgId,a.productId)).version).toBe(0);
  expect(await readRepositoryHistory(web,{...a,orgId:b.orgId,actorId:b.actorId},{limit:20,beforeVersion:null})).toBeNull();
  await expect(readRepositoryHistory(web,{...a,actorId:b.actorId},{limit:20,beforeVersion:null})).rejects.toMatchObject({code:"OWNER_REQUIRED"});
  await expect(request({...a,actorId:b.actorId},command(1,"feature/denied")).run()).rejects.toMatchObject({code:"OWNER_REQUIRED"});
  expect(await snapshot(a)).toEqual(after);

  const cmds=[command(1,"feature/race-a"),command(1,"feature/race-b")];
  const attempts=cmds.map(cmd=>request(a,cmd));
  const race=await Promise.allSettled(attempts.map(x=>x.run()));
  const loser=race.findIndex(x=>x.status==="rejected");
  expect(race.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  expect(loser).toBeGreaterThanOrEqual(0);
  const rejected=race[loser];
  if(rejected.status!=="rejected") throw Error("Expected stale transaction");
  expect(rejected.reason).toMatchObject({code:"STALE_VERSION"});
  const mid=await snapshot(a);
  expect([mid.history.length,mid.audit.length,mid.idem.length]).toEqual([2,2,2]);
  expect(mid.idem.some(x=>x.idempotency_key===attempts[loser].input.idempotencyKey)).toBe(false);
  const corrected=request(a,{...cmds[loser],expectedVersion:2},attempts[loser].input.idempotencyKey);
  expect((await corrected.run()).replayed).toBe(false);
  expect((await request(a,{expectedVersion:3,configuration:null}).run()).replayed).toBe(false);
  const final=await snapshot(a);
  expect(final.history.map(x=>x.version)).toEqual([1,2,3,4]);
  expect(new Set(final.history.map(x=>x.idempotency_key)).size).toBe(4);
  expect([final.audit.length,final.idem.length]).toEqual([4,4]);
  expect(final.context).toMatchObject({state:"NOT_CONFIGURED",version:4,liveAccess:false,executionAuthorized:false});
  expect((await first.run()).body).toEqual(results[0].body);
  expect(await snapshot(a)).toEqual(final);
  console.log("SP-04J_TRANSACTION_ROLLBACK_REPLAY_PASS");
  console.log("SP-04J_SQL_FAULT_DISCONNECT_TENANT_CONCURRENCY_PASS");
 },60000);
});
