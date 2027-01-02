import {describe,expect,it} from "vitest";
import {decodeHistoryPage,historyHttpError} from "./repository-history-model";
const id="123e4567-e89b-42d3-a456-426614174000";
const c={version:2,event:"CONFIRMED",repositoryUrl:"https://github.com/fixture-org/synthetic",allowedBranches:["feature/a"],confirmedBy:"owner-id",confirmedAt:"2027-01-02T00:00:00Z",liveAccess:false,executionAuthorized:false};
const r={version:1,event:"REVOKED",repositoryUrl:null,allowedBranches:[],confirmedBy:"owner-id",confirmedAt:"2027-01-01T00:00:00Z",liveAccess:false,executionAuthorized:false};
const p=(items=[c,r],nextBeforeVersion:number|null=null)=>({data:{productId:id,historyOnly:true,items,nextBeforeVersion}});
describe("SP-04G history response model",()=>{
 it("decodes exact owner history shape and server cursor",()=>expect(decodeHistoryPage(p([c],2),id)).toMatchObject({productId:id,historyOnly:true,nextBeforeVersion:2}));
 it("accepts archived product history without inferring active state",()=>expect(decodeHistoryPage(p(),id)?.items).toHaveLength(2));
 it("rejects cross-product, malformed, current-state and extra fields",()=>{
  expect(decodeHistoryPage(p(),"other")).toBeNull();
  for(const item of [{...c,liveAccess:true},{...c,executionAuthorized:true},{...c,event:"RESTORE"},{...c,repositoryUrl:"https://evil.test"},{...c,extra:true}])expect(decodeHistoryPage(p([item]),id)).toBeNull();
  expect(decodeHistoryPage({data:{...p().data,historyOnly:false}},id)).toBeNull();
  expect(decodeHistoryPage({data:{...p().data,nextBeforeVersion:99}},id)).toBeNull();
  expect(decodeHistoryPage({data:{...p().data,items:[c,c]}},id)).toBeNull();
 });
 it("rejects unordered and over-limit pages",()=>{
  expect(decodeHistoryPage(p([c,{...r,version:3}]),id)).toBeNull();
  expect(decodeHistoryPage(p(Array(51).fill(c)),id)).toBeNull();
 });
 it.each([[401,"Сессия завершена"],[403,"действующему владельцу"],[404,"не найден"],[429,"лимит запросов"],[503,"недоступен"],[500,"не подтверждены"]])("maps HTTP %i to safe text",(s,m)=>expect(historyHttpError(s as number)).toContain(m as string));
});