# Security and Data Threat Model — MVP Draft

## Assets
Original feedback and attachments; product profiles and repository metadata; requirements/decisions/approvals/audit; agent prompts/outputs/tool traces/evidence; provider credentials and grants; user identity, roles, and product membership.

## Trust boundaries
1. Browser/client ↔ Hub API.
2. Hub API ↔ database/object storage.
3. Hub ↔ AI provider.
4. Hub ↔ GitHub and other providers.
5. Hub ↔ agent execution environment.
6. User-supplied content ↔ trusted Hub instructions.
7. One product workspace ↔ another.

## Threats and controls

| Threat | Example | Required control |
|---|---|---|
| Cross-product exposure | Guess another product request ID | Server-side authorization on every object/attachment; negative tests |
| Prompt injection | README/screenshot asks agent to reveal secrets | Treat external content as data; isolate policy; tool allowlists; no secret access in model context |
| Credential theft | Token appears in prompt/log | Secret references, redaction, short-lived scoped tokens, rotation |
| Unauthorized code write | Agent pushes protected branch | Read-only GitHub in MVP; later branch-scoped grants and approval |
| Malicious attachment | Executable/parser exploit | Type allowlist, size limits, scanning, private storage, safe rendering |
| Forged evidence | Agent claims tests passed without execution | Provenance, CI references, commit binding, verifiable artifacts |
| Approval spoofing | Chat message treated as authorization | Only authenticated owner action in Hub authorizes |
| Audit tampering | Agent edits decision history | Append-only semantics, restricted DB permissions, backups, integrity monitoring |
| AI data leakage | Customer data included in prompt | Data classification, minimization/redaction, provider disclosure, AI off switch |
| Replay/duplicate calls | Retry creates duplicate work | Idempotency keys, signed webhook verification, replay window |
| Availability abuse | Intake endpoint flooded | Authentication, rate limits, request-size limits, monitoring |
| Unsafe transition | UI skips approval | Domain/API transition guards and direct API tests |

## MVP security decisions

- Start single-owner/single-organization unless a multi-user pilot is explicitly required; still enforce product-level authorization.
- GitHub integration is read-only in MVP.
- No autonomous agent tool execution in MVP.
- AI receives only explicitly selected and minimized context.
- No production credentials in product profiles.
- No production deployment or protected-branch merge capability.
- All material actions create audit events.

## Open decisions before pilot

Hosting region/data residency; identity provider and MFA; AI provider retention/data terms; attachment storage/scanning/retention/deletion; backup encryption/RPO/RTO; whether connected products contain personal, financial, or regulated data.
