import { createApprovedRepositoryBinding } from "@/integrations/github/read-only";

export const CONFIRM_REPOSITORY = "CONFIRM_REPOSITORY_BINDING";
export const REVOKE_REPOSITORY = "REVOKE_REPOSITORY_BINDING";
const protectedSegment = /^(main|master|production|prod|release|stable|trunk)$/i;
export function isAllowedBranchName(value: unknown): value is string {
  return typeof value === "string" && value.length <= 120 && !/\s/.test(value) &&
    /^[A-Za-z0-9][A-Za-z0-9_-]*(\/[A-Za-z0-9][A-Za-z0-9_-]*)*$/.test(value) &&
    !value.split("/").some(part => protectedSegment.test(part));
}

export function parseRepositoryCommand(command: Record<string, unknown>) {
  const { action, product, expectedVersion, confirmation } = command;
  if (typeof product !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(product) ||
      typeof expectedVersion !== "number" || !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 0 || expectedVersion >= 2147483647) return null;
  if (action === "repository_revoke" && confirmation === REVOKE_REPOSITORY &&
      Object.keys(command).every(key => ["action","product","expectedVersion","confirmation"].includes(key))) {
    return { action, product, expectedVersion } as const;
  }
  if (action !== "repository_confirm" || confirmation !== CONFIRM_REPOSITORY ||
      !Object.keys(command).every(key => ["action","product","expectedVersion","confirmation","owner","repository","allowedBranches"].includes(key))) return null;
  const { owner, repository, allowedBranches } = command;
  if (typeof owner !== "string" || typeof repository !== "string" ||
      !Array.isArray(allowedBranches) || allowedBranches.length < 1 || allowedBranches.length > 20 ||
      !allowedBranches.every(isAllowedBranchName) || new Set(allowedBranches).size !== allowedBranches.length) return null;
  try {
    if (!/^[A-Za-z0-9-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repository) || /\s/.test(owner+repository)) return null;
    const checked = createApprovedRepositoryBinding(owner, repository);
    const identity = {owner:checked.owner.toLowerCase(),repository:checked.repository.toLowerCase()};
    return { action, product, expectedVersion, ...identity, allowedBranches: [...allowedBranches].sort() as string[] } as const;
  } catch { return null; }
}

export type RepositoryRevision = { version: number; status: string; owner: string | null;
  repository: string | null; allowed_branches: string[]; };

export function repositoryContext(revision: RepositoryRevision | undefined, active: boolean) {
  if (!active || !revision || revision.status !== "CONFIRMED" || !revision.owner || !revision.repository) {
    return {state:"NOT_CONFIGURED",repositoryUrl:null,defaultBranch:null,allowedBranches:[] as string[],
      bindingVersion: revision?.version ?? null,liveAccess:false};
  }
  return {state:"OWNER_CONFIRMED",repositoryUrl:`https://github.com/${revision.owner}/${revision.repository}`,
    defaultBranch:null,allowedBranches:[...revision.allowed_branches],bindingVersion:revision.version,liveAccess:false};
}

/** Exact branch membership only. Metadata is never authority for a live operation. */
export function branchPermitted(revision: RepositoryRevision | undefined, active: boolean, branch: unknown): boolean {
  return active && revision?.status === "CONFIRMED" && isAllowedBranchName(branch) &&
    revision.allowed_branches.includes(branch);
}
