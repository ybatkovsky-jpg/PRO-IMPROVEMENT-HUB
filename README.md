# PRO Improvement Hub

Универсальный центр управления улучшениями программных и операционных продуктов.

## Принцип работы

1. Зафиксировать исходное замечание или идею.
2. Сформировать проверяемое требование и критерии приёмки.
3. Разбить работу на задачи и контролировать исполнение.
4. Проверить результат по доказательствам и принять отдельным решением.

Универсальный процесс отделён от профиля конкретного продукта. Исходные замечания и история решений сохраняются.

## Текущий этап

SP-01 — application skeleton. Каркас включает Next.js, TypeScript, базовые health/readiness endpoints, конфигурацию, структурированное логирование и CI-проверки.

Readiness намеренно возвращает HTTP 503 до реализации и проверки подключения к БД. Это не означает, что приложение готово к эксплуатации.

## Требования

- Node.js 22+
- npm

## Локальный запуск

```bash
npm install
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
- `GET /api/ready` — readiness; пока возвращает 503, поскольку database adapter ещё не реализован.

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
