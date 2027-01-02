import { describe, expect, it, vi } from "vitest";
import {
  createApprovedRepositoryBinding,
  GitHubReadOnlyError,
  readPublicCommit,
  readPublicPullRequest,
} from "./read-only";

const binding = createApprovedRepositoryBinding("acme", "widget");
const sha = "a".repeat(40);
const baseSha = "b".repeat(40);

function response(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("owner-bound GitHub read-only adapter", () => {
  it("projects only minimal commit metadata and sends a fixed unauthenticated GET", async () => {
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
      response({
        sha,
        html_url: "https://github.com/acme/widget/commit/" + sha,
        commit: { author: { date: "2027-01-02T00:00:00Z" }, message: "do not project this" },
        author: { login: "reviewer", email: "private@example.test" },
        files: [{ patch: "private diff" }],
      }),
    );

    const result = await readPublicCommit(binding, sha, mockFetch as unknown as typeof fetch);
    expect(result).toEqual({
      sha,
      url: "https://github.com/acme/widget/commit/" + sha,
      authoredAt: "2027-01-02T00:00:00.000Z",
      authorLogin: "reviewer",
    });
    expect(JSON.stringify(result)).not.toContain("private@example.test");
    expect(JSON.stringify(result)).not.toContain("private diff");
    expect(JSON.stringify(result)).not.toContain("do not project");
    const [url, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/acme/widget/commits/" + sha);
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    expect(init.cache).toBe("no-store");
    expect(new Headers(init.headers).has("authorization")).toBe(false);
  });

  it("projects only minimal pull-request metadata", async () => {
    const fetcher = vi.fn(async () => response({
      number: 42,
      state: "open",
      draft: true,
      html_url: "https://github.com/acme/widget/pull/42",
      head: { sha },
      base: { sha: baseSha },
      updated_at: "2027-01-02T01:02:03Z",
      title: "untrusted title must not be projected",
      body: "untrusted body",
      user: { email: "private@example.test" },
      diff_url: "https://github.com/acme/widget/pull/42.diff",
    })) as unknown as typeof fetch;

    const result = await readPublicPullRequest(binding, 42, fetcher);
    expect(result).toEqual({
      number: 42,
      state: "open",
      draft: true,
      url: "https://github.com/acme/widget/pull/42",
      headSha: sha,
      baseSha,
      updatedAt: "2027-01-02T01:02:03.000Z",
    });
    expect(JSON.stringify(result)).not.toContain("untrusted");
    expect(JSON.stringify(result)).not.toContain("private@example.test");
    expect(JSON.stringify(result)).not.toContain(".diff");
  });

  it("rejects malformed or URL-injected repository bindings", () => {
    expect(() => createApprovedRepositoryBinding("https://evil.test", "repo"))
      .toThrowError(new GitHubReadOnlyError("INVALID_BINDING"));
    expect(() => createApprovedRepositoryBinding("owner", "../repo"))
      .toThrowError(new GitHubReadOnlyError("INVALID_BINDING"));
    expect(() => createApprovedRepositoryBinding("owner/path", "repo"))
      .toThrowError(new GitHubReadOnlyError("INVALID_BINDING"));
  });

  it("rejects malformed commit SHAs and invalid PR numbers before network access", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(readPublicCommit(binding, "not-a-sha", fetcher))
      .rejects.toMatchObject({ code: "INVALID_COMMIT_SHA" });
    await expect(readPublicPullRequest(binding, 0, fetcher))
      .rejects.toMatchObject({ code: "INVALID_PULL_REQUEST_NUMBER" });
    await expect(readPublicPullRequest(binding, 1.5, fetcher))
      .rejects.toMatchObject({ code: "INVALID_PULL_REQUEST_NUMBER" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("rejects upstream redirects and non-200 responses", async () => {
    const redirect = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { location: "https://evil.test/steal" },
    })) as unknown as typeof fetch;
    await expect(readPublicCommit(binding, sha, redirect))
      .rejects.toMatchObject({ code: "UPSTREAM_REJECTED" });

    const denied = vi.fn(async () => response({ message: "Not Found" }, 404)) as unknown as typeof fetch;
    await expect(readPublicCommit(binding, sha, denied))
      .rejects.toMatchObject({ code: "UPSTREAM_REJECTED" });
  });

  it("fails closed on malformed and oversized response bodies", async () => {
    const malformed = vi.fn(async () => new Response("{", { status: 200 })) as unknown as typeof fetch;
    await expect(readPublicCommit(binding, sha, malformed))
      .rejects.toMatchObject({ code: "UPSTREAM_INVALID_RESPONSE" });

    const oversized = vi.fn(async () => new Response("x".repeat(128 * 1024 + 1), { status: 200 }))
      as unknown as typeof fetch;
    await expect(readPublicCommit(binding, sha, oversized))
      .rejects.toMatchObject({ code: "UPSTREAM_RESPONSE_TOO_LARGE" });
  });

  it("fails closed when the provider request fails or times out", async () => {
    const unavailable = vi.fn(async () => { throw new Error("timeout"); }) as unknown as typeof fetch;
    await expect(readPublicCommit(binding, sha, unavailable))
      .rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  });

  it("rejects provider URLs outside the exact repository's GitHub web path", async () => {
    const fetcher = vi.fn(async () => response({
      sha,
      html_url: "https://evil.test/acme/widget/commit/" + sha,
      commit: { author: { date: "2027-01-02T00:00:00Z" } },
    })) as unknown as typeof fetch;
    await expect(readPublicCommit(binding, sha, fetcher))
      .rejects.toMatchObject({ code: "UPSTREAM_INVALID_RESPONSE" });
  });
});
