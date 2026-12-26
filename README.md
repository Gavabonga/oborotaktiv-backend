# ОборотАКТИВ — backend API

Node.js + Express + PostgreSQL-совместимая схема данных.

## Локальный запуск

```bash
cd /home/user/backend
npm install
npm test
npm start
```

API доступен на `http://localhost:8001/api` (в песочнице сервер слушает `0.0.0.0:8001`).

Для локального preview frontend с реальным API во втором терминале запустите:

```bash
node preview-proxy.js
```

Откройте `http://localhost:8000`. Прокси отдаёт `../site`, подменяет `/config.js` на `{ apiUrl: '/api' }` и перенаправляет `/api` на backend. Статический `site/config.js` по-прежнему разрешает demo/localStorage-режим на GitHub Pages.

Автоматические тесты включают API-контракты, публичную анонимизацию пользователей, оплату аренды, верификацию и regression-тесты frontend-слияние переписки:

```bash
npm test
```

По умолчанию используется in-memory PostgreSQL через `pg-mem`: данные существуют только до перезапуска процесса. Это удобно для разработки и тестов. Для постоянного хранилища укажите `DATABASE_URL` со строкой подключения PostgreSQL и задайте секрет `JWT_SECRET`.

## Демо-доступ

Все демо-пользователи имеют пароль `demo1234`:

- `company@demo.ru` — верифицированная компания с пакетом Премиум;
- `individual@demo.ru` — физическое лицо;
- `partner@demo.ru` — партнёр;
- `admin@demo.ru` — администратор.

## Основные endpoint'ы

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/listings`, `GET /api/listings/:id`, `POST /api/listings`, `PATCH /api/listings/:id/status`
- `GET /api/users/public` — публичные профили без контактов и реквизитов компаний
- `POST /api/deals`, `GET /api/deals/mine`, `GET /api/deals/:id`
- `PATCH /api/deals/:id/status`, `POST /api/deals/:id/messages`
- `GET /api/rentals/mine`, `POST /api/rentals/:dealId/pay`
- `POST /api/deals/:dealId/partner-requests`
- `GET /api/partner/requests/mine`, `PATCH /api/partner/requests/:id/status`
- `GET /api/tariffs`, `POST /api/packages/activate`
- `GET /api/admin/overview`, модерация и верификация в `/api/admin`

Авторизация — JWT в заголовке `Authorization: Bearer <token>`.

## Важно для production

- GitHub Pages подходит только для статического frontend. Для backend нужен отдельный хостинг.
- Настройте PostgreSQL, HTTPS, ограниченный CORS, секреты и резервное копирование.
- Реальные платежи, загрузка файлов, PDF/ЭДО и уведомления пока не реализованы.
- Демо-пользователи и демо-платежи не должны использоваться в боевой версии.

## Production-конфигурация

В папке `backend` подготовлены `Dockerfile` и `docker-compose.yml` для запуска API вместе с PostgreSQL и постоянным volume.

1. Скопируйте `.env.production.example` в `.env` и укажите сильные `POSTGRES_PASSWORD`, `JWT_SECRET` и публичный `CORS_ORIGIN`.
2. Для frontend на GitHub Pages `CORS_ORIGIN` должен содержать origin без пути к репозиторию, например `https://username.github.io` (не `https://username.github.io/repository`).
3. Запустите связку командой `docker compose up --build` на сервере с Docker.
4. Backend будет доступен на порту `8001`; PostgreSQL данные сохраняются в volume `postgres_data`.

Docker в текущей песочнице не установлен, поэтому образ пока не собирался здесь. Конфигурация YAML проверена, тесты API проходят.

## Бесплатный прототип: Render Free + Neon Free

Подготовлены `render.yaml` и `.env.render.example` для прототипа:

- Render Free — Node.js API;
- Neon Free — постоянная PostgreSQL для прототипа;
- GitHub Pages — статический frontend.

Это не production: free web service Render засыпает после простоя, а Neon Free имеет лимиты Compute и хранилища и scale-to-zero. Подробности: [Render Free](https://render.com/docs/free) и [Neon plans](https://neon.tech/docs/introduction/free-tier).

### Что нужно сделать в панелях

1. Создай проект Neon на Free плане и скопируй connection string PostgreSQL с `sslmode=require`.
2. Загрузи backend в Git-репозиторий так, чтобы `render.yaml` находился в его корне. Если backend находится в общего монорепозитория в папке `backend`, перенеси `render.yaml` в корень репозитория и добавь service field `rootDir: backend`.
3. В Render создай Blueprint из `render.yaml` или вручную Web Service с root directory `backend`, Build Command `npm ci`, Start Command `npm start` и планом Free.
4. Заполни переменные:
   - `DATABASE_URL` — connection string Neon;
   - `CORS_ORIGIN` — origin GitHub Pages без пути, например `https://username.github.io`;
   - `JWT_SECRET` — сгенерированный Render или свой длинный случайный секрет;
   - `SEED_DEMO=false` — чистая remote-база с тарифами, без демо-пользователей.
5. После деплоя проверь `https://<service>.onrender.com/api/health`; ожидается `database: postgresql`.
6. Для frontend на GitHub Pages в `config.js` укажи публичный API, например `{ apiUrl: 'https://<service>.onrender.com/api' }`. Локальный preview продолжает подменять его на `/api`.

Для закрытого прототипа с демо-данными можно использовать отдельную Neon-базу и `SEED_DEMO=true`, но известные демо-пароли не должны попадать в production. Реальные платежи в этом варианте не подключаются.
