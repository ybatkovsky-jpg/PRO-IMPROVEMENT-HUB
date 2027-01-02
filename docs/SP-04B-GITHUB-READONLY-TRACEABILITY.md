# SP-04B — owner-bound GitHub read-only traceability

## Purpose

Add a narrowly scoped, read-only provider adapter so a future approved repository binding can resolve immutable GitHub commit and pull-request metadata for an SP-04A work package. This stage does not invoke agents or mutate GitHub.

## v1 boundary

- Repository identity must come from an explicit owner-approved binding. Never infer it from task text, branch names, URLs supplied in feedback, or the current working repository.
- Only public repositories on the fixed `api.github.com` origin are supported. No private repository access, GitHub token, App installation, credential, cookie or secret.
- Only GET is permitted. No create/update/merge/review/comment/status/check-run/ref/content write methods.
- The adapter validates owner/repository segments, immutable 40-hex commit SHAs and positive bounded PR numbers. It constructs URLs itself; caller-supplied URLs are not accepted.
- Redirects are rejected. Requests use no-store and a fixed timeout. Response bodies are size-bounded before JSON parsing; non-2xx, malformed, oversized, timeout and redirect failures fail closed.
- Project only allowlisted metadata fields. Do not return raw GitHub API payloads, patch/diff, file contents, comments, commit messages beyond a bounded display excerpt, user emails or arbitrary embedded text.
- The adapter is a pure integration module, not an API route. No production route invokes it in this stage. Synthetic tests use an injected fetch implementation; CI must not make live GitHub requests.
- Repository registration, product-to-repository mapping, any live external call, and package enrichment remain blocked pending explicit owner approval and independent security review.

## Acceptance

1. Valid owner/repo + 40-hex SHA resolves a minimal commit projection from a mocked 200 response.
2. Valid positive PR number resolves a minimal PR projection from a mocked 200 response.
3. Reject malformed owner/repo, URL/path injection, invalid SHA and out-of-range PR number before fetch.
4. Assert every request is GET, fixed API host, no Authorization header, redirect error, no-store, bounded timeout.
5. Reject redirects, 4xx/5xx, malformed JSON, oversized response and timeout; no fallback to another host or transport.
6. Verify projection excludes raw payload fields, email addresses, patches and comments.
7. No database migration, new permission, endpoint, persisted repository configuration, agent execution, GitHub write or production behavior.

## Gates

SP-04A remains a Draft prerequisite. Independent security review and owner approval are required before registering a real repository or enabling live lookups. External production perimeter, hosting/data region, key custody/rotation, off-site backup/RPO/RTO, DBA retention/provisioning and operational/release approvals remain OPEN. AUTH-01 Windows/PostgreSQL remains external PENDING.


## CI integration note

The shared CI workflow must run for stacked Draft PRs whose base is another feature branch. SP-04A updates `.github/workflows/ci.yml` to include `feature/**` as an allowed pull-request base pattern. SP-04B's own full CI run is still required on its exact final HEAD.
