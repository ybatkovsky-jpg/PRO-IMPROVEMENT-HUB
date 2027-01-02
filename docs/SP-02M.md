# SP-02M — многопроцессная корректность лимитов запросов

**Статус:** IN PROGRESS. Ветка `spike/sp-02m-multiprocess-rate-limits`, Draft PR #17 поверх SP-02L / PR #16. База: `96b89504097fae83282e3b20622303f0af3a03b7`. Только synthetic PostgreSQL и local HTTPS proxy.

## Цель

SP-02J реализует installation-wide и per-source counters через PostgreSQL `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`. До этого доказательства выполнялись преимущественно из одного процесса. SP-02M проверяет конкурентность на независимых Node worker processes и различных loopback peer addresses, чтобы исключить зависимость от памяти одного процесса.

## Acceptance criteria

- [ ] Несколько независимых Node worker processes одновременно отправляют запросы через edge proxy; worker process не имеет доступа к signing/source secrets.
- [ ] Установка использует общую PostgreSQL quota: для owner route global cap 180/min; 6 уникальных source peers по 50 запросов каждый дают ровно 300 попыток, 180 handler responses и 120 HTTP 429.
- [ ] Per-source owner cap 60/min не срабатывает при 50 запросах от каждого источника; source counters суммируются до 180 до достижения global cap.
- [ ] `hub_request_window.attempts` и `denied` совпадают с фактическим количеством запросов; нет потерянных increments/отрицательных/дублированных окон.
- [ ] Все запросы после global cap получают 429; нет unmetered fallback. Невалидная подпись также учитывается в installation-wide quota.
- [ ] Denial telemetry ограничена: не более одной representative записи global_limit на route/minute; никаких IP, тел запросов, токенов или ключей.
- [ ] Worker restart не сбрасывает PostgreSQL counters; повторный процесс в той же минуте получает оставшийся лимит/429, а не новый лимит.
- [ ] DB/configuration failure приводит к 503/deny, не к direct/unmetered обработке.
- [ ] CI: npm audit, lint, typecheck, unit, production build, HTTPS Chrome, multi-process quota scenario, 12/12 restore, fresh MFA login.
- [ ] Документация фиксирует точные process count, source count, request count, ожидаемые статусы и SQL evidence.

## Тестовый сценарий

1. Создать чистое окно owner route в disposable DB.
2. Запустить шесть независимых Node processes; каждый отправляет 50 HTTPS POST на `/api/owner` через proxy с отдельным localAddress из 127.0.0.2–127.0.0.7.
3. Worker не подписывает заголовки: proxy удаляет клиентские assertion headers и создаёт source pseudonym/signature сам.
4. Ожидание: 300 attempts; 180 запросов доходят до handler и возвращают 401 (нет session cookie); 120 запросов получают 429 после global cap 180. Per-source лимит 60 не достигается каждым источником.
5. Сверить aggregate counters и source windows; перезапустить worker на том же окне и проверить, что лимит не сбрасывается.
6. Повторить negative scenario с invalid proxy assertion / DB failure, подтвердить accounting и fail-closed.

## Ограничения

- Только synthetic loopback peers/DB; это не production load test, DDoS test или WAF certification.
- Не менять quota values без отдельного owner approval; тест использует текущие product limits.
- Не ослаблять per-source/global caps и не менять retention policy для удобства теста.
- PR остаётся Draft до полного CI и независимого внутреннего ревью. Внешний security review — отдельный release gate.
- No production, main merge, live credentials or deployment.


## CI #100 implementation evidence (first multiprocess run)

CI #100 / run 53018367548 on `be9af04cb1e4b0557fc2e1653f90c051a0f1c13d` — SUCCESS: 77/77 tests across 10 files; npm audit 0; lint/typecheck/build; six independent worker processes and six loopback source peers; exactly 300 owner POST attempts, 180 HTTP 401 handler responses and 120 HTTP 429; PostgreSQL request attempts/denied both 300; source-window increments total 180; one global-limit denial sample; an additional worker after process restart receives 429 without counter reset; 12/12 restore and fresh MFA login. The next iteration adds direct invalid-assertion accounting and missing-DB-config fail-closed verification.


## CI #102 isolation correction

CI #102 verified all SP-02M quota assertions, including exact global cap and invalid-assertion accounting, but the subsequent restored-cluster MFA login received 429 because the restore snapshot intentionally contained the exhausted login quota created by the preceding 70-request negative test. The tests were coupled through shared disposable quota state. The harness now clears only `hub_request_window` and `hub_source_window` after asserting their evidence and before the independent restore/MFA scenario. It does not change quota values, remove denial/audit records, or weaken assertions. CI #102 is excluded; new full CI required.


## CI #104 evidence and DB failure coverage

CI #104 / run 53019354447 on `529fff4b20b89378e6846fb8d6ee316eec4c9d79` — SUCCESS: 77/77 tests across 10 files; npm audit 0; lint/typecheck/build; six-process quota exactness; invalid assertion quota accounting; missing database configuration returns 503; 12/12 restore and fresh MFA login. CI #102 is excluded because restore MFA inherited the deliberately exhausted login quota; the test harness now clears only the two disposable quota-window tables after evidence assertions and before restore. CI #104 verifies the isolation fix.


## Final verdict — 2027-01-01

**ACCEPTED WITH CONDITIONS — isolated synthetic multi-process quota verification only.**

Candidate `ace44aa6989f06b4a4636f879b3e4d2628290552`; CI #106 / run 53019875391 — SUCCESS: 77/77 tests across 10 files; npm audit 0; lint/typecheck/build; HTTPS Chrome via independent edge proxy; six independent Node workers from distinct loopback peer IPs; 300 owner-route attempts with exact 180×401 and 120×429; global attempts/denied=300; source windows total 180 and <=50 per source; one global-limit denial sample; restart persistence; invalid proxy assertions 60×403 then 10×429; missing database configuration and database privilege loss → 503; retention/audit preservation; 12/12 restore; fresh restored-cluster HTTPS MFA login, demotion and logout.

CI #102 excluded because restored login correctly hit the exhausted quota minute. CI #104 was an intermediate green test-isolation run; CI #106 is the complete green current-head evidence. This is not a production load/DDoS test or external security review. PR #18 remains Draft; no production/main merge/live credentials/owner-gate bypass.
