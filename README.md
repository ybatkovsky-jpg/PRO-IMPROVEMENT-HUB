# PRO Improvement Hub

Универсальный центр управления улучшениями программных и операционных продуктов.

## Принцип работы

1. Зафиксировать исходное замечание или идею.
2. Сформировать проверяемое требование и критерии приёмки.
3. Разбить работу на задачи и контролировать исполнение.
4. Проверить результат по доказательствам и принять отдельным решением.

Универсальный процесс отделён от профиля конкретного продукта. Исходные замечания и история решений сохраняются.

## Текущий этап

SP-02L/02M — изолированный HTTPS proxy и синтетическая многопроцессная проверка лимитов приняты с условиями. PR #16 CI #92 PASS; PR #18 CI #106/#108 PASS. Production merge/deploy запрещены до независимого внешнего security review, real perimeter/WAF и owner operational gates.

SP-03A schema/domain services — **ACCEPTED WITH CONDITIONS** для изолированного синтетического прототипа. PR #17 exact HEAD `ceb6456651a7b2c89113238b8af37989fb972aec`, CI #126 / run 53025503299 SUCCESS (78/78 unit, 2/2 service integration, PostgreSQL invariants, HTTPS Chrome, 26/26 restore and restored MFA). Parent PR #15 exact HEAD `21f74a669d5916de0fc85daf462a062dd2d62cc1`, CI #125 / run 53025193677 SUCCESS. PR #15/#17 remain Draft; main and production are untouched.

SP-03B — API and resource authorization, Draft PR #21. Feedback GET/POST vertical slice ACCEPTED WITH CONDITIONS on exact HEAD `6d4f17ad4f2aa6513e4eeccdafb7d8045a730fdd`, CI #140 / run `53029504099` SUCCESS (85 unit tests, 3 service integration, auth/scope/idempotency/proxy/quota browser checks, 26/26 restore). Feedback, request collection/detail and requirement version/owner approval APIs are ACCEPTED WITH CONDITIONS on exact HEAD 02cd1a1f, CI #160 / run 53033053059 SUCCESS (85 unit tests, 3 service integration, browser idempotency/scope/audit, 26/26 restore). Feedback annotations and request links passed exact-head CI #165 / run 53033971030 on 93deb809: 85/85 unit, 3/3 PostgreSQL integration, proxy/scope/idempotency browser markers, restore 26/26 and MFA. Work-item list/create/transition in Draft PR #24 is ACCEPTED WITH CONDITIONS on exact HEAD c32f133e, CI #181 / run 53035735890 SUCCESS (85 unit tests, 3 service integration, request approval precondition, idempotent work-item create/transitions, stale-version denial, 26/26 restore). Dependency, evidence, independent review and owner decision API is the active follow-on Draft PR #26; audit read APIs remain OPEN. Contract: [SP-03B](docs/SP-03B.md). No production data or live integrations.
## Требования

- Node.js 22+
- npm

## Локальный запуск

```bash
npm ci
cp .env.example .env
npm run dev
```

## Проверки

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Endpoints

- `GET /api/health` — проверка процесса.
- `GET /api/ready` — проверка конфигурации, доступности таблиц и отдельных прав роли приложения. HTTP 200 означает техническую готовность по этим проверкам. HTTP 503 требует проверки конфигурации и базы.

## Безопасность

- Не добавлять секреты в репозиторий или продуктовые профили.
- Не использовать production-данные в техническом прототипе.
- GitHub-интеграция MVP остаётся read-only.
- Не считать наличие endpoint доказательством реальной доступности зависимости.

## Документация

- `docs/PRODUCT_VISION.md`
- `docs/ARCHITECTURE.md`
- `docs/DELIVERY_PROTOCOL.md`
- `docs/MVP-01-REQUIREMENTS.md`
- `docs/PH-02-TECHNICAL-SPIKE.md`
- `docs/PH-02-DATA-MODEL.md`
- `docs/PH-02-API-CONTRACT.md`
- `docs/SECURITY-THREAT-MODEL.md`
- `docs/STATE.md`
