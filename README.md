# GlitchQuiz

Bulgarian family trivia for phones and browsers: three modes (Всички наведнъж, Двойка срещу двойка,
Стани богат), one room code per game, reconnect-safe. Design: `docs/superpowers/specs/`.

## Run locally

```bash
pnpm install
QUIZ_PASSCODE=your-family-password pnpm dev
```

- Client: http://localhost:5173 (Vite, also on your LAN IP: phones on the same Wi-Fi can open
  `http://<your-pc-ip>:5173`. From WSL, phones need Windows port forwarding to reach it).
- Game server: http://localhost:8080 (`/healthz`), snapshots in `.data/rooms/`.
- Big-screen view for screen-sharing: `http://localhost:5173/?view=tv&room=КОД`.

## Checks

```bash
pnpm test              # server + client unit/integration tests
pnpm check:questions   # validate the question bank
pnpm smoke             # start both servers and play a round through the dev proxy
```

## Server environment

| Variable | Meaning |
|---|---|
| `QUIZ_PASSCODE` | Family password needed to create a room (local) |
| `QUIZ_PASSCODE_SHA256` | Cloud: the SHA-256 hex of that password instead, so the password is in no config |
| `SOCKET_URL` | Cloud: URL browsers open the WebSocket to (served to the page as `/config.js`) |
| `STATIC_DIR` | Built client to serve (the image sets it) |
| `ALLOWED_ORIGINS` | Comma-separated client origins (default `http://localhost:5173`) |
| `SNAPSHOT_BUCKET` | GCS bucket for room snapshots; unset = local files |
| `PORT` | Default 8080 |
| `QUESTIONS_DIR` | Default `questions/` |

## Deploy

CI (`.github/workflows/`) builds one image (server + client + questions) and applies `infra/`:
dev on every merge to `main`, prod after approval. Firebase Hosting serves the custom domain by
rewriting to Cloud Run; the WebSocket goes straight to the Cloud Run URL (Hosting rewrites time out
after 60 s, and Cloud Run domain mappings aren't available in europe-west3).
