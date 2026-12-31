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

SP-03B — API and resource authorization, Draft PR #21. First feedback API vertical slice exists on `spike/sp-03b-api-authorization`; branch is synchronized with accepted SP-03A; CI #128 exposed an operator-history fixture count and CI #130 exposed missing feedback route values in quota-table CHECK constraints. Both are corrected without weakening checks; full rerun is pending. Contract: [SP-03B](docs/SP-03B.md). No production data or live integrations.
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
