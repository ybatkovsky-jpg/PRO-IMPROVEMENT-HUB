import {afterAll,describe,expect,it} from "vitest";
import postgres from "postgres";
import {readRepositoryContext,readRepositoryHistory,repositoryContext} from "./repository-binding";
import {digest} from "./workflow-service";
import {verifyHistoryIntegrity,type RetentionEvent} from "./history-retention";

const url=process.env.HUB_TEST_DATABASE_URL;
if(!url||new URL(url).hostname!=="127.0.0.1"||new URL(url).port!=="5432"||
 new URL(url).pathname!=="/hub_test"||new URL(url).username!=="postgres") throw Error("Disposable loopback hub_test required");
const sourceUrl=new URL(url);
sourceUrl.username="hub_ci_web";
sourceUrl.password="disposable";
const restoreUrl=new URL(sourceUrl);
restoreUrl.port="5433";
restoreUrl.pathname="/hub_restore";
const source=postgres(sourceUrl.href,{max:2});
const restored=postgres(restoreUrl.href,{max:2});
afterAll(async()=>{await Promise.all([source.end(),restored.end()]);});

type Db=typeof source;
type Scope={orgId:string;productId:string;actorId:string};
async function scopes(db:Db) {
 return db<(Scope & {name:string})[]>`SELECT p.org_id AS "orgId",p.id AS "productId",m.account_id AS "actorId",p.name
 FROM hub_product p JOIN hub_membership m ON m.org_id=p.org_id AND m.is_owner
 WHERE p.name IN ('SP-04J fixture A','SP-04J fixture B') ORDER BY p.name`;
}
async function evidence(db:Db,scope:Scope,versions:number[]) {
 const {orgId,productId,actorId}=scope;
 const rows=await db<NonNullable<Parameters<typeof repositoryContext>[0]>[]>`
  SELECT * FROM hub_repository_binding WHERE org_id=${orgId} AND product_id=${productId} ORDER BY version`;
 const raw=await db`SELECT * FROM hub_repository_binding WHERE org_id=${orgId} AND product_id=${productId} ORDER BY version`;
 const audit=await db`SELECT * FROM hub_audit_event WHERE org_id=${orgId} AND product_id=${productId} AND target_type='repository_binding' ORDER BY id`;
 const receipts=await db`SELECT * FROM hub_idempotency WHERE org_id=${orgId} AND actor_id=${actorId} ORDER BY id`;
 const context=await readRepositoryContext(db,orgId,productId);
 const history=await readRepositoryHistory(db,scope,{limit:20,beforeVersion:null});
 if(!history) throw Error("Expected fixture history");
 expect(history.nextBeforeVersion).toBeNull();
 expect(history.historyOnly).toBe(true);
 expect(rows.map(r=>r.version)).toEqual(versions);
 expect(history.items.map(r=>r.version)).toEqual([...versions].reverse());
 expect(new Set(raw.map(r=>r.idempotency_key)).size).toBe(versions.length);
 expect(new Set(receipts.map(r=>r.idempotency_key)).size).toBe(versions.length);
 expect(raw.every(r=>r.org_id===orgId&&r.product_id===productId&&r.confirmed_by===actorId)).toBe(true);
 expect(audit).toHaveLength(versions.length);
 expect(receipts).toHaveLength(versions.length);
 let previous=repositoryContext(undefined);
 for(let i=0;i<rows.length;i++){
  const current=repositoryContext(rows[i]);
  expect(audit[i]).toMatchObject({org_id:orgId,product_id:productId,actor_id:actorId,target_id:productId,
   action:current.state==="OWNER_CONFIRMED"?"repository.confirm":"repository.revoke",
   before_digest:digest(previous),after_digest:digest(current)});
  const matches=receipts.filter(r=>r.response_body?.binding?.version===current.version);
  expect(matches).toHaveLength(1);
  expect(matches[0]).toMatchObject({org_id:orgId,actor_id:actorId,response_status:201,
   operation:"repository.confirm",response_body:{binding:current}});
  previous=current;
 }
 expect(context).toEqual(previous);
 const events=history.items.map((item):RetentionEvent=>{
  if((item.event!=="CONFIRMED"&&item.event!=="REVOKED")||item.liveAccess!==false||item.executionAuthorized!==false)
   throw Error("Invalid history event");
  return {...item,event:item.event,liveAccess:false,executionAuthorized:false};
 });
 return {raw,audit,receipts,context,events};
}

describe("SP-04J restored repository recovery parity",()=>{
 it("preserves scoped history, audit chain, retry receipts and derived projection, and detects invalid parity",async()=>{
  for(const [db,name] of [[source,"hub_test"],[restored,"hub_restore"]] as const){
   const [identity]=await db`SELECT current_user AS role,current_database() AS database`;
   expect(identity).toEqual({role:"hub_ci_web",database:name});
  }
  const tenants=await scopes(source);
  expect(tenants.map(t=>t.name)).toEqual(["SP-04J fixture A","SP-04J fixture B"]);
  expect(new Set(tenants.map(t=>t.orgId)).size).toBe(2);
  expect(await scopes(restored)).toEqual(tenants);
  for(let i=0;i<tenants.length;i++){
   const scope=tenants[i],foreign=tenants[1-i];
   const expected=await evidence(source,scope,i===0?[1,2,3,4]:[1]);
   const actual=await evidence(restored,scope,i===0?[1,2,3,4]:[1]);
   expect(actual).toEqual(expected);
   expect(actual.context.state).toBe(i===0?"NOT_CONFIGURED":"OWNER_CONFIRMED");
   expect(verifyHistoryIntegrity(expected.events,actual.events)).toBe(true);
   expect(verifyHistoryIntegrity(expected.events,actual.events.slice(1))).toBe(false);
   expect(verifyHistoryIntegrity(expected.events,[...actual.events,{...actual.events[0]}])).toBe(false);
   expect(verifyHistoryIntegrity(expected.events,actual.events.map((e,j)=>j===0?{...e,confirmedBy:foreign.actorId}:e))).toBe(false);
   if(i===0) expect(verifyHistoryIntegrity(expected.events,[...actual.events].reverse())).toBe(false);
   expect((await readRepositoryContext(restored,foreign.orgId,scope.productId)).version).toBe(0);
   expect(await readRepositoryHistory(restored,{...scope,orgId:foreign.orgId,actorId:foreign.actorId},{limit:20,beforeVersion:null})).toBeNull();
   await expect(readRepositoryHistory(restored,{...scope,actorId:foreign.actorId},{limit:20,beforeVersion:null})).rejects.toMatchObject({code:"OWNER_REQUIRED"});
  }
  console.log("SP-04J_RESTORE_ORDER_UNIQUENESS_TENANT_AUDIT_RECEIPT_PARITY_PASS");
 },30000);
});
