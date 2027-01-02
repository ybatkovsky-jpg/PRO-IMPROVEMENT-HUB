import { describe, expect, it } from "vitest";
import { branchPermitted, isAllowedBranchName, parseRepositoryCommand, repositoryContext, CONFIRM_REPOSITORY, REVOKE_REPOSITORY } from "./repository-registry";
const product="12345678-1234-1234-1234-123456789abc";
const valid={action:"repository_confirm",product,expectedVersion:0,confirmation:CONFIRM_REPOSITORY,
  owner:"Synthetic-Org",repository:"Synthetic-Repo",allowedBranches:["feature/b","feature/a"]};
const revision={version:1,status:"CONFIRMED",owner:"synthetic-org",repository:"synthetic-repo",allowed_branches:["feature/a"]};
describe("SP-04C explicit owner repository metadata",()=>{
  it("normalizes explicit identity and sorts exact branch names",()=>{
    expect(parseRepositoryCommand(valid)).toMatchObject({owner:"synthetic-org",repository:"synthetic-repo",allowedBranches:["feature/a","feature/b"]});
  });
  it.each(["main","MASTER","production","feature/prod","release/x","feature/*","refs/heads/main","a..b","a//b","a/b\n","-a","https://x/y","", "a ".repeat(61)])("rejects unsafe branch %s",branch=>{
    expect(isAllowedBranchName(branch)).toBe(false);
    expect(parseRepositoryCommand({...valid,allowedBranches:[branch]})).toBeNull();
  });
  it("rejects missing confirmation, unknown/task-derived inputs, duplicate branches and invalid versions",()=>{
    for(const input of [{...valid,confirmation:false},{...valid,description:"repo other/project"},
      {...valid,owner:"https://github.com/x"},{...valid,repository:"a/b"},{...valid,repository:"a\n"},
      {...valid,allowedBranches:[]},{...valid,allowedBranches:["feature/a","feature/a"]},
      {...valid,allowedBranches:Array.from({length:21},(_,i)=>"feature/v"+i)},
      {...valid,expectedVersion:-1},{...valid,expectedVersion:0.1},{...valid,expectedVersion:"0"}]){
      expect(parseRepositoryCommand(input)).toBeNull();
    }
  });
  it("requires explicit revoke confirmation and exact version",()=>{
    const command={action:"repository_revoke",product,expectedVersion:1,confirmation:REVOKE_REPOSITORY};
    expect(parseRepositoryCommand(command)).toEqual({action:"repository_revoke",product,expectedVersion:1});
    expect(parseRepositoryCommand({...command,confirmation:"yes"})).toBeNull();
  });
  it("fails closed for missing, inactive and revoked entries and does not infer a branch",()=>{
    expect(repositoryContext(undefined,true).state).toBe("NOT_CONFIGURED");
    expect(repositoryContext(revision,false).state).toBe("NOT_CONFIGURED");
    expect(repositoryContext({...revision,status:"REVOKED"},true).repositoryUrl).toBeNull();
    expect(repositoryContext(revision,true)).toEqual({state:"OWNER_CONFIRMED",repositoryUrl:"https://github.com/synthetic-org/synthetic-repo",
      defaultBranch:null,allowedBranches:["feature/a"],bindingVersion:1,liveAccess:false});
    expect(branchPermitted(revision,true,"feature/a")).toBe(true);
    for(const branch of ["feature/A","feature/a/child","feature/b","main",undefined]) expect(branchPermitted(revision,true,branch)).toBe(false);
    expect(branchPermitted(revision,false,"feature/a")).toBe(false);
    expect(branchPermitted({...revision,status:"REVOKED"},true,"feature/a")).toBe(false);
  });
});
