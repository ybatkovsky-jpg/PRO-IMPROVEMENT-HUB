# SP-02K — ограничение JSON-запросов и защита операторских CLI

**Статус:** технический пакет проверен CI; Draft PR #14; HOLD до независимого ревью и решения владельца. Основан на SP-02J / PR #13. Production, main, реальные учётные записи и инфраструктура не затрагиваются.

## Контракт JSON body

- Максимальный размер: 16 KiB для POST `/api/session`, `/api/access`, `/api/owner`.
- Сначала проверяется `Content-Length`, затем фактический размер читаемого потока; это закрывает случаи с отсутствующим или заниженным Content-Length.
- Превышение → HTTP 413; malformed JSON, некорректный UTF-8, отсутствующее тело или некорректная длина → HTTP 400.
- Поток отменяется при превышении/ошибке; тело не копируется без верхней границы.
- Все три маршрута используют общий helper `src/security/request-body.ts`.
- На reverse proxy/WAF также должен быть установлен body-size cap не выше 16 KiB. App-level ограничение не заменяет ingress limit.

## Операторские команды

Direct CLI entry points:
- `node scripts/issue-access.mjs ...`
- `node scripts/rotate-mfa.mjs --offline`
- `node scripts/retention.mjs <days> [--apply]`

До выполнения команды требуется:
1. Интерактивный TTY; для MFA rotation также `--offline`.
2. `HUB_OPERATOR_CONFIRM_DB` — точное имя целевой базы из PostgreSQL `current_database()`.
3. `HUB_OPERATOR_CONFIRM=PRO-IMPROVEMENT-HUB:<database>`.
4. Текущая роль должна быть не-superuser, подключение должно быть к primary, роль должна иметь требуемые права на затрагиваемые таблицы.
5. Retention CLI дополнительно требует членства в `hub_retention_operator`, SELECT/DELETE только на `hub_source_window`, `hub_request_window`, `hub_denial` и отсутствие DELETE на аккаунты и audit history.

Preflight проверяется до изменения данных. Неверная БД, standby, superuser, недостаточные права или отсутствующее/неверное подтверждение завершают команду отказом. Библиотечные функции остаются импортируемыми для тестов; guard применяется к прямому CLI запуску.

## Production proxy invariant

- В production proxy mode обязателен независимо от отсутствующего или `false` значения `HUB_PROXY_REQUIRED`.
- Явное значение, отличное от `true` или `false`, является ошибкой конфигурации и приводит к readiness/POST 503.
- Direct mode разрешён только вне production.
- Restored-cluster login CI harness использует синтетический HMAC-signed proxy; production gate не обходится.

## Проверки

- Unit: declared Content-Length above cap, streamed oversized body, malformed JSON, invalid UTF-8, missing body, invalid cap.
- Unit: target DB mismatch, missing confirmation, superuser, standby and insufficient privileges.
- HTTPS Chrome: oversized POST на всех трёх маршрутах возвращает 413.
- PostgreSQL integration: dedicated non-superuser operator role проходит preflight; web role/superuser/mismatched DB confirmation отвергаются; MFA table-lock доступен.
- Retention integration: dedicated retention login passes; web/superuser rejected; preview/cleanup cannot delete accounts or audit history.
- Proxy integration: production + missing key + unset/false required flag → readiness/POST 503; invalid explicit flag → 503; valid signed proxy → 200.
- Полный pipeline: npm audit, lint, typecheck, unit, build, HTTPS Chrome, DB guards, retention, cross-cluster restore and fresh MFA login.

## CI evidence

[GitHub Actions CI #80](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53012886408) на `416d15b3db0158309006468dc12ae076133f37f3` — SUCCESS:
- 68/68 tests across 8 files.
- npm audit: 0 vulnerabilities.
- lint, TypeScript, production build: PASS.
- HTTPS Chrome: production proxy-required/no-direct-fallback matrix, oversized body limits, operator and retention CLI checks: PASS.
- Retention preview/cleanup and audit preservation: PASS.
- Restore: all 12 tables match; restored-cluster HTTPS MFA login, demotion and logout: PASS.
- Parent and child harnesses explicitly propagate errors to a non-zero process exit after cleanup.

CI #73 excluded: restore target lacked `hub_ci_operator`; fixed in restore provisioning. CI #77 excluded: invalid proxy flag was masked. CI #78 excluded: restored-cluster login test did not simulate trusted proxy and logged a failed assertion despite job success. CI #79 passed signed-proxy login; CI #80 validates the explicit failure-propagation fix and passes without assertion errors.

## Остаточные ограничения

- 16 KiB — прикладной лимит. Реальная reverse proxy/WAF настройка и проверка ограничения до передачи тела приложению ещё обязательны.
- TTY + явное подтверждение базы уменьшают риск ошибки, но не предотвращают намеренное подтверждение production DB. Для live эксплуатации нужен отдельный approved change process, секрет-хранилище и разделение обязанностей.
- Независимый security review PR #6–14 ещё не выполнен.
- Регион размещения, сетевой периметр, backup/key custody, RPO/RTO и retention schedule остаются открытыми.
- Нет production migration, merge или deployment.


## Final verdict and acceptance boundary — 2027-01-01

**ACCEPTED WITH CONDITIONS — isolated technical prototype only.**

Code candidate `416d15b3db0158309006468dc12ae076133f37f3`; documentation head `77c188d1bf81478167f574816a68fc0bd6aee106`. CI #80 (run 53012886408) and CI #81 (run 53013471288) are SUCCESS. Both runs verified 68/68 tests across 8 files, zero npm audit findings, lint/typecheck/build, HTTPS Chrome, production proxy-required/no-direct-fallback, 16 KiB streamed JSON caps on all three POST routes, DB-backed operator/retention CLI preflight, retention/audit preservation, 12/12 table restore and restored-cluster HTTPS MFA login/demotion/logout.

CI #73, #77 and #78 are historical failed/invalid evidence and explicitly excluded. Corrections are covered by #79, #80 and #81.

### External security review — separate release gate

No independent external security reviewer sign-off is recorded. This remains mandatory before operational pilot, merge or release, but does not stop isolated engineering work in subsequent branches. Reviewer must inspect the full stacked diff #6–14 and evidence, not just this summary.

### Remaining operational gates

- Real reverse-proxy/WAF deployment and external-client spoofed-header/boundary tests.
- Approved hosting/data region and data-residency decision.
- Secret custody, source-pseudonym salt and HMAC key rotation/revocation runbook.
- Encrypted off-site backup, approved RPO/RTO and independent restore drill.
- Owner-approved retention schedule and DBA provisioning.
- No production migration, merge, live credential use or deployment is authorized by this verdict.
