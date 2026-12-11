# route-mcp на Vercel

Та же логика, что в основном Kotlin-проекте (`../src`), портированная на TypeScript
для удалённого MCP-коннектора — чтобы инструменты были доступны не только из Claude
Desktop на маке, но и из приложения Claude на телефоне (и откуда угодно ещё).

## Чем отличается от Kotlin-версии

- **Транспорт**: Streamable HTTP вместо stdio (`mcp-handler` v2) — сервер слушает
  `/api/mcp/<секрет>`, а не запускается как дочерний процесс.
- **Авторизация**: без полноценного OAuth-сервера (избыточно для личного инструмента).
  Секрет — часть пути: неверный секрет отвечает `404`, не выдавая даже факт существования
  эндпоинта.
- **Нет файловой системы между вызовами**: функция без состояния. GPX не сохраняется
  "на мак" (там просто нет мака) — весь трек только в ответе, сохраняй сам.
  `find_popular_segments`/`StravaApi` каждый раз обновляет access_token заново (лишний
  HTTP-запрос, но функция и так не работает — см. корневой README про Strava Extended Access).
- **Пресеты статичны**: `lib/presets.json` зашивается в сборку. Чтобы добавить/поменять
  маршрут — правишь файл, коммитишь, пушишь; Vercel передеплоит сам. В отличие от Mac-версии,
  живого редактирования файла на диске нет.

## Деплой

1. **Vercel → New Project** → импортировать `AlekseyChist/route-mcp` → **Root Directory: `vercel`**
   (framework определится как Next.js сам).
2. **Settings → Environment Variables**, добавить:
   - `MCP_SECRET` — любая случайная строка (например, `openssl rand -hex 24`); она же в URL коннектора.
   - `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_REFRESH_TOKEN` — опционально, если нужен `find_popular_segments`.
   - `BROUTER_URL` — опционально, свой сервер BRouter.
3. Deploy. Получишь `https://<project>.vercel.app`.
4. **Settings → Firewall → System Bypass Rules**: добавить bypass для `/api/mcp/*`.
   Vercel пишет прямо в документации, что их DDoS-защита может резать MCP-клиентов 429-ми —
   без этого правила коннектор будет рандомно отваливаться.
5. В Claude: **Settings → Connectors → Add custom connector** → имя `route-mcp`, URL:
   `https://<project>.vercel.app/api/mcp/<MCP_SECRET>`, аутентификация — **None**
   (секрет уже в самом URL). Доступен сразу и в приложении на телефоне, и в вебе —
   коннекторы привязаны к аккаунту, не к устройству.

Тот же URL с секретом — храни как обычный пароль: не вставляй в сообщения в чате,
не свети в скриншотах.

## Локальная проверка

```bash
npm install
npm run dev   # http://localhost:3000/api/mcp/<MCP_SECRET>
```

MCP Inspector:

```bash
npx @modelcontextprotocol/inspector@latest --server-url http://localhost:3000/api/mcp/<MCP_SECRET> --transport http
```
