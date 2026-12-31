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
- [ ] Integration: wrong Host → 421; body >16 KiB via Content-Length and chunked stream → 413; upstream timeout/error → 504/502; no open proxy or fallback.
- [ ] Integration: session/access/owner POST browser flows and fresh MFA login after restore use the proxy process, not in-process header injection.
- [ ] Security: proxy binds fixed loopback upstream only; no trust in arbitrary XFF; no IP/body/token/key logging; signing and pseudonym keys are distinct.
- [ ] CI: npm audit, lint, typecheck, unit, production build, HTTPS Chrome, two-PostgreSQL restore, restored-cluster MFA login; exact counts and markers recorded.
- [ ] Docs: deployment contract and key-rotation runbook; explicitly mark external perimeter/WAF and independent security review as OPEN until actually performed.

## Out of scope / gates

- No live deployment, production DNS/certificates, live credentials, main merge, or owner approval inferred.
- No claim that a reference proxy is equivalent to a production WAF, DDoS protection or managed load balancer.
- External security review of PR #6–15 remains a release gate, not a blocker to isolated engineering.
- Hosting/data region, off-site encrypted backups/RPO/RTO, DBA retention schedule and operational ownership remain separate decisions.
