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

SP-03A — НЕ ПРИНЯТ: PR #17 содержит финальную append-only TRUNCATE-проверку из PR #20 и синхронизирован с родительским коммитом PR #15 на HEAD `e8a0c3516b97981416132aad472c10e5fe378cfe`. CI #114 SUCCESS на предыдущем HEAD `8ff8fd0`, до этой проверки; на точном текущем HEAD нет подтверждённого CI run. Приёмка остаётся OPEN до полного зелёного CI на точном HEAD и проверки mergeability PR #17. PR #15/#17 остаются Draft; main и production не затрагиваются.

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
