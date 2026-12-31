# PRO Improvement Hub

Универсальный центр управления улучшениями программных и операционных продуктов.

## Принцип работы

1. Зафиксировать исходное замечание или идею.
2. Сформировать проверяемое требование и критерии приёмки.
3. Разбить работу на задачи и контролировать исполнение.
4. Проверить результат по доказательствам и принять отдельным решением.

Универсальный процесс отделён от профиля конкретного продукта. Исходные замечания и история решений сохраняются.

## Текущий этап

SP-02C–K — изолированный прототип локальной аутентификации, MFA, управления доступом, лимитов, retention и защиты операторских команд. SP-02K CI #80 прошёл: 68/68 тестов, npm audit 0, HTTPS Chrome, restricted operator/retention roles, 12/12 restore и MFA login после восстановления. PR #6–14 остаются Draft, без merge/deploy. Эксплуатационный пилот HOLD до реального trusted proxy, утверждённых operational policies, независимой внешней проверки и решения владельца.

Следующий этап — SP-03 transactional workflow. Parent plan: [PR #15](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/pull/15); SP-03A implementation: [PR #17](https://github.com/ybatkovsky-jpg/PRO-IMPROVEMENT-HUB/pull/17). SP-03A remains on HOLD until exact-head CI is green and the stacked PR is mergeable. Production и main не затрагиваются.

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
