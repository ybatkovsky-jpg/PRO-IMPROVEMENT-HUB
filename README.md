# PRO Improvement Hub

Универсальный центр управления улучшениями программных и операционных продуктов.

## Принцип работы

1. Зафиксировать исходное замечание или идею.
2. Сформировать проверяемое требование и критерии приёмки.
3. Разбить работу на задачи и контролировать исполнение.
4. Проверить результат по доказательствам и принять отдельным решением.

Универсальный процесс отделён от профиля конкретного продукта. Исходные замечания и история решений сохраняются.

## Текущий этап

SP-02L/02M — изолированный HTTPS proxy и синтетическая многопроцессная проверка лимитов приняты с условиями: PR #16 CI #92 PASS; PR #18 CI #106/#108 PASS (77/77 tests, 6 workers, 300 requests, 180/120 boundary, DB fail-closed, 12/12 restore and MFA). PR #6–18 остаются Draft; production merge/deploy запрещены до независимого внешнего security review, real perimeter/WAF и owner operational gates.

SP-03A schema/domain services технически приняты с условиями: [PR #17](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/pull/17), CI #126 SUCCESS on the synchronized SP-03A HEAD (78/78 unit + 2/2 integration, PostgreSQL invariants, 26/26 restore, MFA). Remediation PR #19 интегрирован в feature branch PR #17; PR #18 — отдельный SP-02M. Следующий пакет SP-03B — API и authorization, реализация начата в ветке spike/sp-03b-api-authorization; контракт: [SP-03B](docs/SP-03B.md). PR #15/#17 остаются Draft; main и production не затрагиваются.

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
