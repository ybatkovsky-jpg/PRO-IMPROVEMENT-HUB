import { describe,expect,it } from "vitest";
import { decodeRegistryView,draftFromBinding,prepareRegistryCommand } from "./repository-panel-model";
const binding={state:"OWNER_CONFIRMED",version:3,repositoryUrl:"https://github.com/fixture-org/synthetic-repo",defaultBranch:null,
  allowedBranches:["feature/a","feature/b"],liveAccess:false,executionAuthorized:false};
const payload=(data:unknown)=>({data});
const enabled=decodeRegistryView(payload({binding,managementEnabled:true}))!;
const draft={owner:"Fixture-Org",repository:"Synthetic-Repo",branches:"feature/b\nfeature/a"};
describe("SP-04D repository editor state",()=>{
  it("uses only the server snapshot and exact version",()=>{
    expect(draftFromBinding(enabled.binding)).toEqual({owner:"fixture-org",repository:"synthetic-repo",branches:"feature/a\nfeature/b"});
    expect(prepareRegistryCommand(enabled,draft)).toEqual({expectedVersion:3,confirm:true,configuration:{
      owner:"fixture-org",repository:"synthetic-repo",allowedBranches:["feature/a","feature/b"]}});
    expect(prepareRegistryCommand(enabled,null)).toEqual({expectedVersion:3,confirm:true,configuration:null});
  });
  it("fails closed on disabled or malformed capability, live flags, URL and branch shapes",()=>{
    const disabled=decodeRegistryView(payload({binding,managementEnabled:false}))!;
    expect(prepareRegistryCommand(disabled,draft)).toBeNull();
    expect(prepareRegistryCommand(disabled,null)).toBeNull();
    for(const bad of [{binding},{binding,managementEnabled:"true"},{binding:{...binding,liveAccess:true},managementEnabled:true},
      {binding:{...binding,executionAuthorized:true},managementEnabled:true},{binding:{...binding,defaultBranch:"main"},managementEnabled:true},
      {binding:{...binding,repositoryUrl:"https://evil.example/fixture/repo"},managementEnabled:true},
      {binding:{...binding,allowedBranches:["main"]},managementEnabled:true},{binding:{...binding,version:-1},managementEnabled:true}])
      expect(decodeRegistryView(payload(bad))).toBeNull();
  });
  it("rejects protected or duplicate branches, URLs and empty input before confirmation",()=>{
    for(const invalid of [{...draft,branches:"main"},{...draft,branches:"feature/a\nfeature/a"},
      {...draft,branches:"feature/*"},{...draft,branches:""},{...draft,owner:"https://github.com/x"},
      {...draft,owner:"K"},{...draft,repository:"a/b"}])
      expect(prepareRegistryCommand(enabled,invalid)).toBeNull();
  });
  it("requires a real existing binding for revoke, no implicit defaults",()=>{
    const empty=decodeRegistryView(payload({binding:{...binding,state:"NOT_CONFIGURED",version:0,repositoryUrl:null,allowedBranches:[]},managementEnabled:true}))!;
    expect(draftFromBinding(empty.binding)).toEqual({owner:"",repository:"",branches:""});
    expect(prepareRegistryCommand(empty,null)).toBeNull();
    expect(prepareRegistryCommand(empty,draft)?.expectedVersion).toBe(0);
  });
});
