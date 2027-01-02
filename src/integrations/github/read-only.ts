export type ApprovedRepositoryBinding = Readonly<{
  owner: string;
  repository: string;
}>;

export type GitHubCommitProjection = Readonly<{
  sha: string;
  url: string;
  authoredAt: string | null;
  authorLogin: string | null;
}>;

export type GitHubPullRequestProjection = Readonly<{
  number: number;
  state: "open" | "closed";
  draft: boolean;
  url: string;
  headSha: string;
  baseSha: string;
  updatedAt: string;
}>;

export type GitHubReadOnlyErrorCode =
  | "INVALID_BINDING"
  | "INVALID_COMMIT_SHA"
  | "INVALID_PULL_REQUEST_NUMBER"
  | "UPSTREAM_UNAVAILABLE"
  | "UPSTREAM_REJECTED"
  | "UPSTREAM_INVALID_RESPONSE"
  | "UPSTREAM_RESPONSE_TOO_LARGE";

export class GitHubReadOnlyError extends Error {
  constructor(readonly code: GitHubReadOnlyErrorCode) {
    super(code);
    this.name = "GitHubReadOnlyError";
  }
}

const API_ORIGIN = "https://api.github.com";
const WEB_ORIGIN = "https://github.com";
const MAX_RESPONSE_BYTES = 128 * 1024;
const REQUEST_TIMEOUT_MS = 5_000;
const COMMIT_SHA = /^[a-f0-9]{40}$/i;
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/;

function invalid(code: GitHubReadOnlyErrorCode): never {
  throw new GitHubReadOnlyError(code);
}

export function createApprovedRepositoryBinding(
  owner: string,
  repository: string,
): ApprovedRepositoryBinding {
  if (
    typeof owner !== "string" ||
    typeof repository !== "string" ||
    owner.length > 39 ||
    repository.length > 100 ||
    !OWNER.test(owner) ||
    !REPOSITORY.test(repository) ||
    repository === "." ||
    repository === ".."
  ) {
    return invalid("INVALID_BINDING");
  }
  return Object.freeze({ owner, repository });
}

function assertBinding(binding: ApprovedRepositoryBinding): void {
  if (
    !binding ||
    typeof binding.owner !== "string" ||
    typeof binding.repository !== "string" ||
    !OWNER.test(binding.owner) ||
    !REPOSITORY.test(binding.repository)
  ) {
    invalid("INVALID_BINDING");
  }
}

function trustedWebUrl(value: unknown, binding: ApprovedRepositoryBinding): string {
  if (typeof value !== "string") invalid("UPSTREAM_INVALID_RESPONSE");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  const expectedPrefix = `/${binding.owner}/${binding.repository}/`;
  if (
    url.protocol !== "https:" ||
    url.origin !== WEB_ORIGIN ||
    !url.pathname.startsWith(expectedPrefix) ||
    url.username ||
    url.password
  ) {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  return url.toString();
}

async function readBoundedJson(response: Response): Promise<Record<string, unknown>> {
  if (!response.body) invalid("UPSTREAM_INVALID_RESPONSE");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        invalid("UPSTREAM_RESPONSE_TOO_LARGE");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  return parsed as Record<string, unknown>;
}

async function getPublicJson(
  binding: ApprovedRepositoryBinding,
  resourcePath: string,
  fetcher: typeof fetch,
): Promise<Record<string, unknown>> {
  assertBinding(binding);
  let response: Response;
  try {
    response = await fetcher(`${API_ORIGIN}/repos/${encodeURIComponent(binding.owner)}/${encodeURIComponent(binding.repository)}${resourcePath}`, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return invalid("UPSTREAM_UNAVAILABLE");
  }
  if (response.status !== 200) invalid("UPSTREAM_REJECTED");
  return readBoundedJson(response);
}

export async function readPublicCommit(
  binding: ApprovedRepositoryBinding,
  sha: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubCommitProjection> {
  assertBinding(binding);
  if (typeof sha !== "string" || !COMMIT_SHA.test(sha)) {
    invalid("INVALID_COMMIT_SHA");
  }
  const payload = await getPublicJson(binding, `/commits/${sha.toLowerCase()}`, fetcher);
  const commit = payload.commit;
  if (!commit || typeof commit !== "object" || Array.isArray(commit)) {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  const commitRecord = commit as Record<string, unknown>;
  const author = commitRecord.author;
  const authorRecord = author && typeof author === "object" && !Array.isArray(author)
    ? author as Record<string, unknown>
    : {};
  const apiSha = payload.sha;
  if (typeof apiSha !== "string" || !COMMIT_SHA.test(apiSha) || apiSha.toLowerCase() !== sha.toLowerCase()) {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  const authoredAt = typeof authorRecord.date === "string" && !Number.isNaN(Date.parse(authorRecord.date))
    ? new Date(authorRecord.date).toISOString()
    : null;
  const account = payload.author;
  const accountRecord = account && typeof account === "object" && !Array.isArray(account)
    ? account as Record<string, unknown>
    : {};
  const authorLogin = typeof accountRecord.login === "string" && /^[A-Za-z0-9-]{1,39}$/.test(accountRecord.login)
    ? accountRecord.login
    : null;
  return Object.freeze({
    sha: apiSha.toLowerCase(),
    url: trustedWebUrl(payload.html_url, binding),
    authoredAt,
    authorLogin,
  });
}

export async function readPublicPullRequest(
  binding: ApprovedRepositoryBinding,
  number: number,
  fetcher: typeof fetch = fetch,
): Promise<GitHubPullRequestProjection> {
  assertBinding(binding);
  if (!Number.isSafeInteger(number) || number < 1 || number > 1_000_000) {
    invalid("INVALID_PULL_REQUEST_NUMBER");
  }
  const payload = await getPublicJson(binding, `/pulls/${number}`, fetcher);
  const head = payload.head;
  const base = payload.base;
  if (!head || typeof head !== "object" || Array.isArray(head) ||
      !base || typeof base !== "object" || Array.isArray(base)) {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  const headSha = (head as Record<string, unknown>).sha;
  const baseSha = (base as Record<string, unknown>).sha;
  if (
    payload.number !== number ||
    (payload.state !== "open" && payload.state !== "closed") ||
    typeof payload.draft !== "boolean" ||
    typeof headSha !== "string" || !COMMIT_SHA.test(headSha) ||
    typeof baseSha !== "string" || !COMMIT_SHA.test(baseSha) ||
    typeof payload.updated_at !== "string" || Number.isNaN(Date.parse(payload.updated_at))
  ) {
    return invalid("UPSTREAM_INVALID_RESPONSE");
  }
  return Object.freeze({
    number,
    state: payload.state,
    draft: payload.draft,
    url: trustedWebUrl(payload.html_url, binding),
    headSha: headSha.toLowerCase(),
    baseSha: baseSha.toLowerCase(),
    updatedAt: new Date(payload.updated_at).toISOString(),
  });
}
