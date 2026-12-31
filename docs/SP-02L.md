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

- [ ] Unit: IPv4, IPv4-mapped IPv6, IPv6 validation; deterministic source pseudonym; different source/key produces different tag; raw IP never appears in emitted assertion/log.
- [ ] Unit: header allow/deny list; client-supplied forged `x-hub-*` and `x-forwarded-for` are never forwarded.
- [ ] Unit: current signing key accepted; previous key accepted only during overlap; malformed, duplicate or session/MFA-equal keys rejected; retired key rejected.
- [ ] Integration: HTTPS client sends spoofed headers; proxy strips and overwrites them; upstream sees valid proxy assertion and correct route-bound signature.
- [ ] Integration: wrong Host → 421; body >16 KiB via Content-Length and chunked stream → 413; upstream failure → 502; no open proxy or fallback.
- [ ] Integration: session/access/owner POST browser flows and fresh MFA login after restore use the proxy process, not in-process header injection.
- [ ] Security: proxy binds fixed loopback upstream only; no trust in arbitrary XFF; no IP/body/token/key logging; signing and pseudonym keys are distinct.
- [ ] CI: npm audit, lint, typecheck, unit, production build, HTTPS Chrome, two-PostgreSQL restore, restored-cluster MFA login; exact counts and markers recorded.
- [ ] Docs: deployment contract and key-rotation runbook; explicitly mark external perimeter/WAF and independent security review as OPEN until actually performed.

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
