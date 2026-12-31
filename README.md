# PRO Improvement Hub

Универсальный центр управления улучшениями программных и операционных продуктов.

## Принцип работы

1. Зафиксировать исходное замечание или идею.
2. Сформировать проверяемое требование и критерии приёмки.
3. Разбить работу на задачи и контролировать исполнение.
4. Проверить результат по доказательствам и принять отдельным решением.

Универсальный процесс отделён от профиля конкретного продукта. Исходные замечания и история решений сохраняются.

## Текущий этап

SP-02K — ограничение JSON-запросов и защита операторских CLI, Draft PR #14. CI #80 passed (68/68 tests, zero npm audit findings, HTTPS Chrome, restricted operator/retention roles, 12/12 restore and fresh MFA login). Production не затрагивается; независимая проверка и решение владельца ожидаются. Порядок проверок описан в [SP-02H](docs/SP-02H.md) и [SP-02I](docs/SP-02I.md), операции с учётными записями в [SP-02G](docs/SP-02G.md).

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
