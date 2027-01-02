export type RegistryBinding = {
  state: "OWNER_CONFIRMED" | "NOT_CONFIGURED";
  version: number;
  repositoryUrl: string | null;
  allowedBranches: string[];
  liveAccess: false;
  executionAuthorized: false;
};
export type RegistryView = { binding: RegistryBinding; managementEnabled: boolean };
export type RegistryConfiguration = { owner: string; repository: string; allowedBranches: string[] };
export type RegistryCommand = { expectedVersion: number; confirm: true; configuration: RegistryConfiguration | null };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
const repositoryUrl = /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9][a-z0-9._-]{0,99})$/;
const branchName = /^feature\/[A-Za-z0-9](?:[A-Za-z0-9_/-]*[A-Za-z0-9_-])?$/;
export function decodeRegistryView(value: unknown): RegistryView | null {
  if (!record(value) || !record(value.data) || !record(value.data.binding)) return null;
  const {binding,managementEnabled} = value.data;
  if (typeof managementEnabled !== "boolean" || typeof binding.version !== "number" ||
      !Number.isSafeInteger(binding.version) || binding.version<0 || binding.version>=2147483647 ||
      binding.liveAccess!==false || binding.executionAuthorized!==false || binding.defaultBranch!==null ||
      !Array.isArray(binding.allowedBranches) || binding.allowedBranches.length>20 ||
      !binding.allowedBranches.every(b=>typeof b==="string" && b.length<=120 && branchName.test(b) && !b.includes("//") && !/\s/.test(b)) ||
      new Set(binding.allowedBranches).size!==binding.allowedBranches.length) return null;
  if (binding.state==="OWNER_CONFIRMED") {
    if (binding.version===0 || typeof binding.repositoryUrl!=="string" || /\s/.test(binding.repositoryUrl) ||
        !repositoryUrl.test(binding.repositoryUrl) || !binding.allowedBranches.length) return null;
  } else if (binding.state!=="NOT_CONFIGURED" || binding.repositoryUrl!==null || binding.allowedBranches.length) return null;
  return {managementEnabled,binding:{
    state:binding.state,version:binding.version,repositoryUrl:binding.repositoryUrl as string|null,
    allowedBranches:[...binding.allowedBranches],liveAccess:false,executionAuthorized:false,
  }};
}
export function draftFromBinding(binding: RegistryBinding): {owner:string;repository:string;branches:string} {
  const match=binding.repositoryUrl?.match(repositoryUrl);
  return {owner:match?.[1]??"",repository:match?.[2]??"",branches:binding.allowedBranches.join("\n")};
}
/** A UI convenience, not an authorization or server validation boundary. */
export function prepareRegistryCommand(view: RegistryView, draft: {owner:string;repository:string;branches:string} | null): RegistryCommand | null {
  if (!view.managementEnabled) return null;
  if (draft===null) return view.binding.state==="OWNER_CONFIRMED"
    ? {expectedVersion:view.binding.version,confirm:true,configuration:null} : null;
  const allowedBranches=draft.branches.split(/\r?\n/).map(b=>b.trim()).filter(Boolean).sort();
  const rawOwner=draft.owner.trim(),rawRepository=draft.repository.trim();
  if(!/^[A-Za-z0-9-]+$/.test(rawOwner)||!/^[A-Za-z0-9._-]+$/.test(rawRepository))return null;
  const owner=rawOwner.toLowerCase(),repository=rawRepository.toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(owner) ||
      !/^[a-z0-9](?:[a-z0-9._-]{0,98}[a-z0-9])?$/.test(repository) ||
      !allowedBranches.length || allowedBranches.length>20 ||
      !allowedBranches.every(b=>b.length<=120 && branchName.test(b) && !b.includes("//") && !/\s/.test(b)) ||
      new Set(allowedBranches).size!==allowedBranches.length) return null;
  return {expectedVersion:view.binding.version,confirm:true,configuration:{owner,repository,allowedBranches}};
}
