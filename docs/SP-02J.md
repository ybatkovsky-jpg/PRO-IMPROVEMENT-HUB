# SP-02J. Лимиты по источникам и хранение телеметрии

**Статус: технический пилот; HOLD до независимого ревью и решения владельца.** Реализация поверх SP-02I, PR #13. Синтетическая среда. Production, рабочие учётные записи и инфраструктура не затрагиваются.

## Контракт

- POST endpoints: `/api/session`, `/api/access`, `/api/owner`.
- Установка: 60 / 30 / 180 запросов в минуту соответственно.
- Источник при настроенном `HUB_PROXY_KEY`: короткоживущая HMAC-SHA256 подпись маршрута, времени и 64-символьной hex-метки источника; допустимое отклонение времени — 30 секунд.
- Лимиты источника: 10 / 8 / 60 запросов в минуту соответственно.
- Без `HUB_PROXY_KEY` действует только общий лимит установки. При настроенном ключе отсутствие/ошибка подписи отклоняется.
- `HUB_PROXY_REQUIRED=true` принудительно включает proxy mode: при отсутствующем/некорректном ключе `/api/ready` возвращает 503, а POST-маршруты не обслуживаются. Для публичного размещения за reverse proxy это обязательная настройка. `false` оставляет direct mode для локальной разработки и тестов.
- Метка должна формироваться доверенным reverse proxy как стабильный псевдоним источника (например, HMAC отдельным proxy-side секретом и адресом клиента). Не передавать IP как метку и не принимать пользовательский заголовок без подписи.
- Записи отказов содержат только маршрут, HTTP-статус, категорию причины и необратимую псевдонимную метку. Сырые IP, тела запросов, токены, пароли и MFA-коды не сохраняются.

## Защита от исчерпания ресурсов

Общий счётчик увеличивается до проверки подписи и лимита источника. Поэтому неверная подпись не может обходить общий лимит. Отказы по неверной подписи агрегируются в минутном счётчике; в журнал сохраняется не более одной репрезентативной записи на маршрут за минуту. Для источника сохраняется не более одной записи превышения на маршрут/источник/минуту. Общие превышения также дают не более одной записи на маршрут/минуту. Отказы обработчика ограничены общим лимитом.

## Хранение

`scripts/retention.mjs` принимает срок 1–3650 дней. По умолчанию выполняет только preview. Флаг `--apply` удаляет не более 10 000 устаревших строк из каждой из трёх таблиц за запуск: `hub_source_window`, `hub_request_window`, `hub_denial`. Повторный запуск безопасен. Журналы владельца и оператора не затрагиваются. Автоматического планировщика нет; срок хранения и частоту запуска должен утвердить владелец.

Для выполнения используется отдельная роль `hub_retention_operator`, выдающая только SELECT/DELETE на три telemetry-таблицы. DBA один раз выполняет `scripts/provision-retention-role.sql` после миграций, затем создаёт отдельную login-роль и выдаёт ей членство: `GRANT hub_retention_operator TO <operator_login>`. Секреты login-роли не хранятся в репозитории. Веб-роль не получает членство и не может выполнять очистку. Не запускать retention с веб-учётными данными, владельцем схемы или суперпользователем.

## Проверки

- HMAC подпись, привязка к маршруту и возраст подписи.
- Раздельные лимиты источника и установки.
- Некорректная подпись учитывается в общем лимите.
- Повторные отказы не создают неограниченный поток строк журнала.
- Preview, ограниченная очистка, повторный запуск и защита от недопустимого срока.
- npm audit, lint, typecheck, unit, production build, HTTPS Chrome и restore на отдельный PostgreSQL.

## Открытые ограничения

- CI подтверждает синтетический сценарий, а не корректность конфигурации реального reverse proxy.
- Нет доказательства защиты от распределённой атаки на уровне сети/WAF.
- Нет автоматического запуска retention; владелец должен определить срок, исполнителя, журналирование и процедуру восстановления.
- HMAC source key должен быть отдельным секретом reverse proxy; ротация и безопасное распространение требуют отдельного runbook.
- Независимая оценка, регион хранения, закрытая сеть, резервные копии/ключи и разрешение пилота остаются открытыми.


## Доказательства CI

Первое исправление: `8e460e3eece84d1831548eb94f86037def189611`, CI #59. Финальный кандидат после усиления DB-role и CI harness: `e1d5876fcf77a5ced2e97b4b3bb196f3394c096f`. [GitHub Actions CI #64](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53005010300) — SUCCESS.

- npm audit: 0 vulnerabilities.
- Unit: 56/56, 6 test files.
- Lint, TypeScript, production build: PASS.
- HTTPS Chrome: bootstrap, recovery, роли, отзыв сессии, понижение владельца, logout, MFA rotation: PASS.
- Readiness при изменении прав/триггеров: ожидаемые 200/503/503/200.
- Retention: preview, bounded cleanup, повторный запуск: PASS.
- Restore в отдельный PostgreSQL 16: совпадение 12/12 таблиц; новый HTTPS MFA login после восстановления: PASS.

Это подтверждение CI на синтетических данных, не независимая приёмка и не разрешение на пилот. Скрипт retention использует переданный `DATABASE_URL`; provisioning ограниченной роли описан в `scripts/provision-retention-role.sql`. Реальная эксплуатация всё ещё требует создания отдельной login-роли, выдачи членства и безопасного хранения её секрета. До этого operational pilot заблокирован.


## Дополнительная проверка retention-role

`scripts/provision-retention-role.sql` создаёт NOLOGIN-группу с SELECT/DELETE только на `hub_source_window`, `hub_request_window`, `hub_denial`. Отдельный операторский login должен быть создан DBA и включён в эту группу. CI создаёт временную роль-члена; проверяет, что web-role не может удалять telemetry, а retention-role не может удалять `hub_account`, `hub_owner_event` или `hub_operator_event`.

В CI #62 обнаружена ложноположительная ситуация: GitHub Actions отметил job SUCCESS, хотя в логе был AssertionError из-за фиксированного ожидания 3 operator audit rows при фактических 6. Next.js зарегистрировал обработчик `uncaughtException`, из-за чего процесс не завершился с ненулевым кодом. Поэтому CI #62 не считается доказательством. В `21bc9d1` добавлены обработчики uncaughtException/unhandledRejection с `process.exitCode=1` и сравнение фактических счётчиков audit rows до/после очистки. CI #64 на финальном кандидате подтвердил успешное выполнение всех шагов, включая `Denial records, retention preview, bounded cleanup and audit preservation PASS`, 12/12 таблиц restore и свежий MFA login после восстановления. CI #62 исключён из evidence.


## Внутреннее ревью финального кандидата e1d5876

Проверены `request-window.ts`, все три POST route wrappers, миграция 007, retention CLI, provisioning SQL для ограниченной роли, CI harness и документация.

**Подтверждено по коду и CI**
- Все три POST-маршрута проходят через общий счётчик до вызова обработчика.
- Подпись привязана к маршруту, timestamp и псевдонимному source tag; проверка HMAC использует constant-time compare.
- Общий счётчик применяется также к некорректным proxy assertion; отказ закрывает запрос без unmetered fallback.
- Записи denial не содержат IP, тела запросов, токены или секреты; повторные отказы агрегируются, остальные записи ограничены общим quota.
- Retention preview является режимом по умолчанию; очистка ограничена 10 000 строками на таблицу за запуск и выполняется транзакционно.
- Retention login получает права через отдельную NOLOGIN-группу только на три telemetry-таблицы; тесты подтверждают запрет удаления аккаунтов и обоих audit logs.
- CI #64: 56/56 tests, npm audit 0, lint/typecheck/build, HTTPS Chrome, 12/12 table restore, MFA login после восстановления.

**Остаточные риски / HOLD**
1. Для production необходимо выставлять `HUB_PROXY_REQUIRED=true`. Реализован fail-closed gate: при отсутствии или некорректном proxy key readiness становится 503. В текущем CI проверена логика helper, но ещё требуется полноценный HTTP/readiness сценарий с env matrix.
2. Реальная reverse-proxy конфигурация, доверенная передача source tag и его псевдонимизация не реализованы/не проверены в live environment.
3. Нет runbook ротации `HUB_PROXY_KEY`, безопасного распространения и аварийной смены ключа.
4. Retention schedule, утверждённый срок, DBA-created login, секрет-хранилище и подтверждение резервного копирования до очистки не настроены.
5. Нет WAF/network-level DDoS защиты; application quotas не заменяют сетевую защиту.
6. Review выполнен в рамках текущей инженерной проверки; независимого внешнего security reviewer на PR #13 нет.

**Вердикт:** SP-02J implementation + synthetic CI evidence ACCEPTED WITH CONDITIONS as an isolated prototype. Operational pilot, merge to main and production deployment remain HOLD pending independent review and closure of the above gates.


## SP-02J proxy-required hardening

Финальный кандидат `3bbf8de` имел эксплуатационный риск: отсутствие `HUB_PROXY_KEY` переводило приложение в direct mode, даже если его планировали публиковать за доверенным proxy. Добавлен явный `HUB_PROXY_REQUIRED=true`:
- при отсутствии/невалидности ключа readiness должна возвращать 503;
- guarded POST не обслуживает запросы, если обязательный proxy key не настроен;
- неизвестное значение переменной трактуется как некорректная конфигурация (fail closed);
- `false` оставляет direct mode для локальной разработки/тестов.

Добавлены unit-проверки таблицы конфигурационных состояний и пример переменных в `.env.example`. HTTP readiness и POST при `required=true/key missing`, а также невалидном режиме проверены в HTTPS Chrome. CI #67 на head `513cfd7` — SUCCESS: 57/57 тестов, npm audit 0, lint/typecheck/build, proxy-required matrix, retention/audit, 12/12 restore tables и fresh MFA login.


## Финальный hardening evidence — CI #67

Кандидат `513cfd7f376ecad4083b82949456544cb38a2319`. [GitHub Actions CI #67](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/actions/runs/53008422480) — SUCCESS.

- 57/57 unit tests across 6 files; npm audit 0 vulnerabilities.
- Lint, TypeScript, production build: PASS.
- HTTPS Chrome: `HUB_PROXY_REQUIRED=true` + missing key → readiness 503 and POST 503; invalid mode → readiness 503; valid key → readiness 200. Marker: `Required proxy mode readiness and POST fail-closed matrix PASS`.
- Database role and readiness guards: PASS.
- Retention preview/cleanup and audit preservation: PASS.
- Restore to separate PostgreSQL 16: 12/12 tables; restored-cluster HTTPS MFA login, demotion and logout: PASS.

CI #67 is the current evidence for the SP-02J branch head. CI #62 remains explicitly excluded due to the logged AssertionError.


## SP-02K — лимит размера JSON и безопасные операторские команды

- Все три POST-маршрута (`/api/session`, `/api/access`, `/api/owner`) используют общий потоковый JSON reader с пределом 16 KiB. Проверяется Content-Length до чтения и фактический размер потока; oversized → HTTP 413, malformed/invalid UTF-8 → 400.
- Для внешнего периметра всё равно требуется такой же или меньший body-size cap на reverse proxy/WAF: приложение не заменяет ingress limit.
- `issue-access.mjs` и `rotate-mfa.mjs` требуют точного имени БД и подтверждения `PRO-IMPROVEMENT-HUB:<db>`; дополнительно проверяют primary, non-superuser и необходимые права текущей роли.
- Тесты должны покрывать три HTTP маршрута, declared/streamed oversized body, malformed JSON, invalid UTF-8 и отказ CLI на неправильной БД/роли/подтверждении.


## SP-02K CI remediation note

CI #73 validated the DB-backed operator preflight, including that the authorized non-superuser role can lock the target tables and that superuser/web roles or a mismatched DB confirmation are rejected. The run failed later during restore because the dump included ACL entries for the new disposable `hub_ci_operator` role, which the restore target had not created. The restore setup now provisions that role before `pg_restore`. CI #73 is not a pass; the corrected run is required.


## SP-02K retention operator hardening

The retention CLI requires an interactive TTY, explicit database confirmation and a non-superuser primary role that is a member of `hub_retention_operator`. Preflight verifies SELECT/DELETE on the three telemetry tables and rejects DELETE access to account and audit tables. The direct `retention(db,...)` function remains available to tests; the executable CLI is guarded. CI verifies the dedicated retention login passes and web/superuser roles are rejected.


## Production default — fail-closed proxy requirement

A second-pass review found that an omitted `HUB_PROXY_REQUIRED` could leave a production process in direct mode. The production resolver now forces required proxy mode regardless of an unset or explicitly false environment flag. With `NODE_ENV=production`, missing/invalid `HUB_PROXY_KEY` blocks readiness and guarded POST requests; direct mode is only available outside production. HTTPS Chrome verifies missing key with unset and false flags both returns 503, and restoring a valid key returns readiness 200. This is a mandatory security invariant, not an operator convention.


## Invalid proxy-mode environment values

A follow-up CI exposed that production forcing `required=true` could mask an explicitly invalid `HUB_PROXY_REQUIRED` value when a key was present. The resolver now rejects any explicit value other than `true` or `false` in every environment. Production still forces `true` when unset or false. CI #77 exposed this mismatch; it is not acceptance evidence. The corrected full CI must pass all proxy configuration permutations.


## Child-process failure propagation

The restored-cluster login harness now catches assertion and runtime errors explicitly, records a non-zero process exit after cleanup, and the parent browser harness also catches failures and sets a non-zero exit code. This closes the Next.js uncaught-exception listener false-success path seen in CI #78. CI #79 validates the signed-proxy restored login; the next full run validates explicit catch/exit propagation.


## SP-02K production proxy default and restore harness

Production always requires trusted proxy mode, even when `HUB_PROXY_REQUIRED` is unset or false. Explicit invalid values are rejected in all environments. The restored-cluster login harness simulates the trusted proxy with a disposable HMAC-signed request; it does not bypass the production proxy gate. CI #80 confirms the full scenario and failure propagation.
