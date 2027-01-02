import { describe,expect,it } from "vitest";
import { parseBindingCommand,repositoryContext,syntheticRegistryEnabled,parseRepositoryHistoryQuery } from "./repository-binding";
const configuration={owner:"Fixture-Org",repository:"Synthetic-Repo",allowedBranches:["feature/z","feature/a"]};
const command={expectedVersion:0,confirm:true,configuration};
describe("SP-04C explicit repository registration",()=>{
  it("normalizes explicit identity and sorts exact branches",()=>{
    expect(parseBindingCommand(command)).toEqual({expectedVersion:0,configuration:{
      owner:"fixture-org",repository:"synthetic-repo",allowedBranches:["feature/a","feature/z"],
    }});
    expect(parseBindingCommand({expectedVersion:1,confirm:true,configuration:null})).toEqual({expectedVersion:1,configuration:null});
  });
  it.each([undefined,false,"true"])("rejects non-explicit confirmation %s",confirm=>{
    expect(parseBindingCommand({...command,confirm})).toBeNull();
  });
  it.each(["main","master","production","feature/*","feature/a..b","feature/a//b","feature/a/","feature/a\n","refs/heads/feature/a","feature/a@{1}","feature/ a"])("rejects branch %s",branch=>{
    expect(parseBindingCommand({...command,configuration:{...configuration,allowedBranches:[branch]}})).toBeNull();
  });
  it("rejects task-derived or forged fields, URLs, duplicates and invalid limits",()=>{
    for(const input of [{...command,task:"https://github.com/x/y"},{...command,actorId:"owner"},
      {...command,configuration:{...configuration,owner:"https://github.com/x"}},
      {...command,configuration:{...configuration,repository:"repo\n"}},
      {...command,configuration:{...configuration,allowedBranches:["feature/a","feature/a"]}},
      {...command,configuration:{...configuration,allowedBranches:[]}},
      {...command,configuration:{...configuration,allowedBranches:Array.from({length:21},(_,i)=>"feature/x"+i)}},
      {...command,expectedVersion:-1},{...command,expectedVersion:0.5}]) expect(parseBindingCommand(input)).toBeNull();
  });
  it("defaults to disabled and requires disposable loopback database",()=>{
    const env={HUB_REPOSITORY_REGISTRY_MODE:"synthetic",DATABASE_URL:"postgres://hub_ci_web:fixture@127.0.0.1:5432/hub_test"};
    expect(syntheticRegistryEnabled(env)).toBe(true);
    for(const invalid of [{...env,HUB_REPOSITORY_REGISTRY_MODE:"live"},{...env,DATABASE_URL:env.DATABASE_URL.replace("hub_test","production")},
      {...env,DATABASE_URL:env.DATABASE_URL.replace("127.0.0.1","db.example")},{}]) expect(syntheticRegistryEnabled(invalid)).toBe(false);
  });
  it("never derives repository or grants access from data",()=>{
    expect(repositoryContext(undefined)).toMatchObject({state:"NOT_CONFIGURED",version:0,repositoryUrl:null,allowedBranches:[],liveAccess:false,executionAuthorized:false});
    expect(repositoryContext({version:1,repository_owner:"fixture-org",repository_name:"synthetic-repo",
      allowed_branches:["feature/a"],confirmed_by:"owner",confirmed_at:"2027-01-02T00:00:00Z"})).toMatchObject({
      state:"OWNER_CONFIRMED",version:1,repositoryUrl:"https://github.com/fixture-org/synthetic-repo",defaultBranch:null,
      allowedBranches:["feature/a"],liveAccess:false,executionAuthorized:false});
    expect(repositoryContext({version:2,repository_owner:null,repository_name:null,allowed_branches:[],
      confirmed_by:"owner",confirmed_at:"2027-01-02T00:00:00Z"})).toMatchObject({state:"NOT_CONFIGURED",version:2,repositoryUrl:null,allowedBranches:[]});
  });
});

describe("SP-04F repository history query",()=>{
  it("uses a bounded default and accepts only canonical version cursors",()=>{
    expect(parseRepositoryHistoryQuery(new URLSearchParams())).toEqual({limit:20,beforeVersion:null});
    expect(parseRepositoryHistoryQuery(new URLSearchParams("limit=1&beforeVersion=1"))).toEqual({limit:1,beforeVersion:1});
    expect(parseRepositoryHistoryQuery(new URLSearchParams("limit=50&beforeVersion=2147483647"))).toEqual({limit:50,beforeVersion:2147483647});
  });
  it.each(["limit=0","limit=51","limit=2.0","limit=01","limit=1e1","limit=","limit=2&limit=3",
    "beforeVersion=0","beforeVersion=-1","beforeVersion=2147483648","beforeVersion=1.5","beforeVersion=",
    "beforeVersion=4&beforeVersion=3","productId=another","includeSecrets=true","limit=%201"])("rejects malformed or unknown query %s",query=>{
    expect(parseRepositoryHistoryQuery(new URLSearchParams(query))).toBeNull();
  });
});
