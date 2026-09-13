# Active ride chat

An accepted trip has a **Chat with rider** button on the partner dashboard and a **Chat with partner** button on the rider’s trip and checkout views. Chat messages are saved to the trip and update every 2.5 seconds while the panel is open. The latest 100 messages are retained. Chat closes when the trip is completed or cancelled.

The AI panel offers three replies based on the saved pickup, destination, vehicle type and latest 12 messages. Selecting a reply fills the composer so it can be reviewed and edited; only Send (or Enter) sends it. Shift+Enter adds a line break. Refresh generates another set; Hide suggestions hides the panel. If Gemini fails, times out or returns unusable content, clearly labelled quick replies keep chat usable.

## Configuration

Use `GEMINI_API_KEY` in `front/.env.local` (already configured in this workspace). The optional server variable `GEMINI_MODEL` overrides the default `gemini-3.6-flash`. Restart the Next.js process after environment changes. Neither variable needs a `NEXT_PUBLIC_` prefix. No Gemini dependency or socket-server change is needed.

The server uses Google’s [Generate Content structured output API](https://ai.google.dev/gemini-api/docs/generate-content/structured-output). Requests time out after 12 seconds. Provider response bodies and credentials are not logged or returned. Synthetic input is used for the opt-in live Gemini test.

## Access and limits

`GET /api/rides/:id/chat` loads the conversation. `POST` accepts `{ id: <UUID v4>, text: <1–1000 characters> }`. Sender identity comes from the session and stored trip membership. A conditional database update prevents sending after completion and duplicate delivery on retries; each participant can send once a second. These chat fields are omitted from normal ride and admin list responses.

`POST /api/rides/:id/chat/suggestions` accepts no client-supplied conversation or role. Each participant can request suggestions once every 10 seconds, enforced atomically in MongoDB across tabs and server instances. The browser observes `Retry-After`. Only the assigned participants can access either endpoint. The Gemini prompt treats conversation text as untrusted data and prohibits unsupported arrival or ETA claims. Account, phone, payment and coordinate fields are excluded from the generated context, although any personal information typed into a chat message is part of that conversation context.

## Verification

- `npx vitest run tests/ride-chat-ui.test.tsx tests/ride-chat-suggestions.test.tsx`
- Set `RUN_CHAT_DB_TESTS=1` to run `tests/ride-chat-db.test.tsx` against a uniquely named disposable database on the configured MongoDB server.
- Set `RUN_GEMINI_SMOKE=1` to include a live synthetic Gemini check in `tests/ride-chat-suggestions.test.tsx`.
- `npm run typecheck`
