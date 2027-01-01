# SP-02L — доверенный reverse proxy, псевдонимизация источника и ротация ключей

**Статус:** IN PROGRESS. Отдельная ветка `spike/sp-02l-trusted-proxy-key-rotation`, Draft PR #15 поверх SP-02K / PR #14. База: `5249b974e3a712bd7b506e2e7417eaba0fd4b29b`. Только синтетическая среда.

## Цель

SP-02K гарантирует fail-closed режим приложения, но предыдущий CI создавал HMAC-заголовки внутри HTTPS harness. Это не доказывало, что отдельная reverse-proxy граница удаляет поддельные клиентские заголовки и сама вычисляет псевдоним источника. SP-02L выносит эту функцию в отдельный edge proxy, через который проходят браузерные и restore-проверки.

## Объём

1. Отдельный HTTPS reverse-proxy процесс с фиксированным loopback upstream; никакого динамического proxy target.
2. Удаление входящих `x-hub-*`, `x-forwarded-*`, `forwarded`, `x-real-ip`, `x-original-url` и hop-by-hop headers. Proxy не доверяет переданным клиентом IP-заголовкам.
3. Source pseudonym = HMAC-SHA256(`HUB_PROXY_SOURCE_KEY`, normalized socket peer IP + versioned context). Исходный IP не передаётся приложению, не сохраняется и не журналируется.
4. Assertion = HMAC-SHA256(`HUB_PROXY_KEY`, route + timestamp + source pseudonym). Timestamp/replay window сохраняет приложение.
5. Раздельные ключи подписи и псевдонимизации; валидация формата и запрет совпадения с session/MFA keys.
6. Ротация подписи с overlap: app принимает current и optional previous key; proxy подписывает только current. Порядок переключения и grace window документируются. Source pseudonym salt ротируется отдельной процедурой, поскольку это меняет ключи агрегации rate-limit.
7. Ограничение тела до 16 KiB на edge для трёх защищённых POST routes, включая chunked request без Content-Length.
8. Browser and post-restore login CI проходят через отдельный HTTPS proxy процесс; тесты подделывают forwarding/assertion headers и проверяют, что upstream видит только proxy-generated assertion.
9. Proxy errors fail closed: неизвестный Host → 421; oversized body → 413; upstream failure/timeout → 502/504; недоступный upstream не приводит к прямому fallback.
10. Runbook для конфигурации, запуска, graceful shutdown, key overlap/rotation/revocation и ограничений доверенной сетевой границы.

## Acceptance criteria

- [x] Unit: IPv4, IPv4-mapped IPv6, IPv6 validation; deterministic source pseudonym; different source/key produces different tag; raw IP never appears in emitted assertion/log.
- [x] Unit: header allow/deny list; client-supplied forged `x-hub-*` and `x-forwarded-for` are never forwarded.
- [x] Unit: current signing key accepted; previous key accepted only during overlap; malformed, duplicate or session/MFA-equal keys rejected; retired key rejected.
- [x] Integration: HTTPS client sends spoofed headers; proxy strips and overwrites them; upstream sees valid proxy assertion and correct route-bound signature.
- [x] Integration: wrong Host → 421; body >16 KiB via Content-Length and chunked stream → 413; upstream failure → 502; no open proxy or fallback.
- [x] Integration: session/access/owner POST browser flows and fresh MFA login after restore use the proxy process, not in-process header injection.
- [x] Security: proxy binds fixed loopback upstream only; no trust in arbitrary XFF; no IP/body/token/key logging; signing and pseudonym keys are distinct.
- [x] CI: npm audit, lint, typecheck, unit, production build, HTTPS Chrome, two-PostgreSQL restore, restored-cluster MFA login; exact counts and markers recorded.
- [x] Docs: deployment contract and key-rotation runbook; explicitly mark external perimeter/WAF and independent security review as OPEN until actually performed.

## Out of scope / gates

- No live deployment, production DNS/certificates, live credentials, main merge, or owner approval inferred.
- No claim that a reference proxy is equivalent to a production WAF, DDoS protection or managed load balancer.
- External security review of PR #6–15 remains a release gate, not a blocker to isolated engineering.
- Hosting/data region, off-site encrypted backups/RPO/RTO, DBA retention schedule and operational ownership remain separate decisions.


## Implementation notes

- The edge proxy is a separate Node HTTPS process (`proxy/server.mjs`) with fixed loopback upstream. It is not an open proxy and refuses non-loopback upstream targets.
- It does not trust `Forwarded`, `X-Forwarded-For`, `X-Real-IP` or any client `X-Hub-*` header. The peer address is taken only from the TCP socket; IPv4-mapped IPv6 is normalized.
- The proxy derives a one-way source pseudonym with a dedicated salt and signs route/time/tag with the separate signing key. Neither source address nor secrets are added to application headers/logs.
- Protected POST bodies are bounded to 16 KiB at the edge as well as in the application. This is a hard cap, not a configurable soft limit.
- Application accepts current signing key and optional previous key during overlap. Rotation order: deploy application with new current + old previous; switch edge to new current; wait longer than the 30-second assertion window plus rollout/clock-skew margin; remove previous key from all app instances. Never change source salt in the same rollout as signing-key rotation. Source-salt rotation intentionally resets source-window pseudonym continuity.
- External TLS termination/load balancer must not be placed in front of this proxy unless its source-address trust contract is explicitly designed and separately reviewed. The reference process itself must be the first trusted network hop; arbitrary forwarded headers are never accepted.


## CI #89 implementation evidence (not final acceptance)

- CI #89 / run 53016269326 on `6b6b248a6b7adbdbe1a788ab8e53a1082f910d97` — SUCCESS: 76/76 tests across 10 files; npm audit 0; lint/typecheck/build; HTTPS browser and restored-login both use the separate proxy process; spoofed assertion/forwarding headers are stripped; source pseudonym is verified; edge body cap, operator/retention guards, 12/12 restore and fresh MFA login pass.
- CI #87 is excluded for the header-prefix regex defect. CI #88 is excluded for parent/child port collision. Fixes are included in CI #89.
- Additional edge cases (chunked body, wrong Host, upstream failure and no-open-proxy construction) are being added; SP-02L remains IN PROGRESS.


## Reference proxy runbook

### Required network layout

- Bind the application to loopback only, for example `127.0.0.1:3000`. Do not publish the Next.js app port directly.
- Run `node proxy/server.mjs` as the public HTTPS edge listener on `0.0.0.0:443`.
- Configure `HUB_PROXY_EXTERNAL_HOST` to the exact public Host including port when non-standard.
- Configure TLS key/certificate paths outside the repository. Restrict key file permissions to the proxy service account (0600 or platform-equivalent).
- The proxy's upstream host is restricted in code to loopback. Do not put an unreviewed load balancer in front of it; the TCP peer address is the source identity and forwarded headers are deliberately ignored.
- Set `NODE_ENV=production`, `HUB_PROXY_REQUIRED=true`, and the same `HUB_PROXY_KEY` on all app instances and proxy instances. Set `HUB_PROXY_SOURCE_KEY` only on proxy instances. Do not copy secrets into `.env.example`, CI artifacts, logs or support tickets.

### Generate and store keys

Generate independent 32-byte random values (64 lowercase hex characters) for:
- `HUB_PROXY_KEY` — signs route/time/source assertions.
- `HUB_PROXY_SOURCE_KEY` — pseudonymizes socket peer IP addresses.

Store them in a secret manager or protected runtime secret file. Do not reuse session/MFA keys or each other. Source salt is not a signing key.

### Planned signing-key rotation (non-emergency)

1. Generate K2 independently of K1.
2. Update every app instance to `HUB_PROXY_KEY=K2` and `HUB_PROXY_KEY_PREVIOUS=K1`. Wait until all app instances are healthy with both keys accepted.
3. Switch proxy instances to sign with K2. During a rolling proxy restart, old proxies may sign K1 and new proxies K2; the app accepts both.
4. Verify readiness and protected POSTs through the edge. Wait at least five minutes after the last K1 proxy is gone (30-second assertion window plus clock-skew and rollout margin).
5. Remove `HUB_PROXY_KEY_PREVIOUS` from all app instances and verify that K1 assertions are rejected while K2 continues to pass.
6. Record the change actor, timestamp, key version identifiers (never key material), test evidence and rollback decision.

### Emergency signing-key revocation

If K1 is suspected compromised, do not use the overlap period. Generate K2, update all proxy instances and app instances in a coordinated change, remove K1 from accepted keys, restart/roll all instances, then verify that K1 is rejected and K2 succeeds. Expect temporary denial while configurations converge; never fall back to direct mode.

### Source-pseudonym salt rotation

Rotate `HUB_PROXY_SOURCE_KEY` separately from signing-key rotation. It changes all source tags and therefore starts new per-source rate-limit buckets; the installation-wide quota remains active. Coordinate a short window, deploy the new salt to all proxy instances, verify tag consistency, and monitor for source-limit reset effects. Do not log or export raw peer addresses during the operation.

## Final verdict — 2027-01-01

**ACCEPTED WITH CONDITIONS — isolated reference proxy and synthetic boundary tests only.**

Candidate `c87bc14bf8e7d258d9b2239d6796a62526b48435`. CI #90 / run 53016827332 — SUCCESS:
- 77/77 tests across 10 files.
- npm audit: 0 vulnerabilities.
- lint, typecheck, production build: PASS.
- HTTPS browser integration uses separate HTTPS proxy process; client spoofed assertion and forwarding headers are stripped; source pseudonym is verified.
- Edge Content-Length and chunked body caps → 413; wrong Host → 421; fixed upstream connection failure → 502.
- Current/previous signing-key overlap and retired-key rejection unit tests PASS.
- Operator and retention CLI checks, retention/audit preservation PASS.
- Cross-cluster restore 12/12 tables; restored-cluster HTTPS MFA login, demotion and logout PASS.

CI #87 excluded: header-prefix stripping regex defect. CI #88 excluded: parent/restore-child port collision and child timeout. Both were corrected; CI #89 passed core proxy integration and CI #90 passed expanded boundary tests.

### Remaining gates — not completed by this package

- Real external deployment, DNS/TLS issuance, firewall/network policy and managed WAF/DDoS controls.
- Independent external security review of PR #6–16.
- Hosting/data region, off-site encrypted backup, approved RPO/RTO and DBA retention provisioning.
- A real externally reachable perimeter test from an independent network. CI's browser is a synthetic external client against the local proxy process.

No production deployment, merge, live credential use or WAF certification is claimed.
