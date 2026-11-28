# GlitchQuiz — design

Status: approved by Vlad · 2026-11-28 (no timers; custom domain added)

## Intent

A Bulgarian-language trivia game for four people: Vlad and his wife in Sofia, his brother and his
brother's wife in Malta. They play together over a Discord call, usually with a drink, so the game is
a light party game rather than a serious quiz. It runs on phones and in browsers, and one dropped
connection must never break the evening.

Success: they open a link, are playing within a minute, and nobody waits or gets stuck because of a
bad connection.

## Goals

- One app, three modes chosen in the lobby: **Всички наведнъж** (everyone answers at once),
  **Двойка срещу двойка** (couples vs couples), **Стани богат** (money ladder).
- One room code per game. A player who drops reconnects with the same code and name, back at the
  current question with their score intact.
- Fully Bulgarian UI and questions. Easy questions in general knowledge, Bulgarian history, movies,
  music, geography and literature.
- Mobile first: big buttons, large text. **No countdown timers anywhere** — nobody is rushed.
- The evening's scores carry across games played in the same room.

## Non-goals (v1)

- Accounts, sign-up, chat, voice or reactions (the Discord call covers the social side).
- Running as a Discord Activity (possible later by wrapping the same web app).
- An in-app question editor or a "how well do you know us" round with player-written questions
  (later; v1 questions live in JSON files in the repo).
- More than ~8 players, public matchmaking, persistent history across evenings.

## Anti-goals (a failure even if it technically works)

- The game freezes or blocks everyone while one player is disconnected.
- Text or buttons too small to hit on a phone after a couple of drinks.
- Trick questions or ones that need specialist knowledge.
- Wrong "correct" answers (especially Bulgarian history): factual errors kill the fun.

## Constraints

- Runs in the GlitchLZ org: project via the factory (`lz-new-app`), Terraform + CI deploy with the
  glitch-modules `cloud-run-service` module, region `europe-west3`, EU only, CMEK (Autokey), no SA keys.
- Cost target well under the org's ≤ $10/month total; hard cap `max_instances = 1`.
- Public repo: no secrets, no real org/billing IDs or emails.
- Verified (Google Developer Knowledge, Cloud Run docs): a WebSocket is a long-running request,
  cut at the request timeout (max 60 min) → clients must reconnect. An open connection keeps the
  instance alive; with no connections it scales to zero and in-memory state is lost. Instances can
  also be restarted by deploys or the platform.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | Plain website + one small authoritative game server (WebSockets) on Cloud Run | Simplest; full control over reconnects and timers. Players share a link in Discord. |
| B | Discord Activity (game embedded in the call) | Slickest launch, but Discord app registration, OAuth, testing inside Discord's mobile app. Can be added later on top of A. |
| C | No server; clients sync through Firebase/hosted realtime DB | Nothing to run, but timers/turns/scoring need a referee; GlitchLZ policies make Firebase setup fiddly. |

Vlad picked **A**.

## Design

### Architecture

```mermaid
flowchart LR
  P1[Phone / browser<br/>Sofia ×2] -- WebSocket --> CR
  P2[Phone / browser<br/>Malta ×2] -- WebSocket --> CR
  FH[Firebase Hosting<br/>quiz.glitch-cloud.com · static client] -. page load .-> P1 & P2
  CR[Cloud Run · 1 instance<br/>Node game server] -- snapshot on change --> GCS[(GCS bucket<br/>room snapshots, CMEK)]
  CR -- reads at start --> QB[Question bank<br/>JSON in image]
```

- **Firebase Hosting** serves the static client; **one container** runs the WebSocket game server. The server is the
  only source of truth: rooms, players, current question, scores. Clients only render state
  and send actions (join, answer, lock, use lifeline, next).
- **State survives restarts:** after each state change the room is written (debounced) as a JSON
  snapshot to a GCS bucket; on startup or on a join to an unknown room the server loads it.
  A restored room simply resumes where it was (there are no timers). Rooms expire 12 h after
  the last activity (bucket lifecycle rule plus an in-memory sweep).
  *Proposal — rejected alternative: Memorystore/Redis (the documented reference pattern) costs far
  more than this whole game should.*

### Rooms, players, reconnecting

- The creator enters a **family passcode** (one shared secret, set as a Secret Manager value) to
  create a room. This keeps strangers from creating rooms on a public URL. Joining only needs the
  room code + a name.
- Room code: 5 characters, no lookalikes (no 0/O, 1/I/L). Join link `…/?room=KOTE4` to paste in Discord.
- On join each player gets a random **session token** stored in `localStorage`. Reconnect order:
  1. token matches a player → that player, silently;
  2. no token (new phone, cleared browser) but the name matches a player who is **currently
     disconnected** → take over that player;
  3. otherwise a new player (lobby only; mid-game joiners wait for the next game).
- The client auto-reconnects with backoff and shows a small "свързване…" banner; on reconnect the
  server sends the full room state.
- The first player to create the room is host (starts games, picks mode, skips). If the host is gone
  for more than 60 s, host passes to the next connected player.
- **No timers (Vlad's call):** a question stays open until every *connected* player (or team) has
  answered, then the answer is revealed. The host can always tap **Покажи отговора** to reveal
  early (e.g. someone went to refill a glass). Answers can be changed until the reveal.
- **Nobody blocks the game:** a disconnected player is simply not waited for and gets 0 points for
  that question.

### Lobby

Players list with online dots, mode picker, number of questions (10 / 15 / 20), categories
(all on by default), then **Започни**. After a game, everyone returns to the lobby with the evening
scoreboard. The same room can play any mode again.

### Mode 1 — Всички наведнъж

- Everyone gets the same question at once and answers in their own time.
- Scoring: correct = 1000 (no speed bonus — speed would bring back the pressure timers were removed for).
  Number questions ("closest wins"): closest answer 1000, second closest 500, exact answer +500.
- After each question: correct answer, who picked what, round standings. The host taps **Напред**
  (no auto-advance).

### Mode 2 — Двойка срещу двойка

- Teams set in the lobby (default: two teams, the host drags players; names like "София" / "Малта").
- Each partner uses their own phone. A tap is a **suggestion** shown on the partner's screen. Either
  one taps **Заключи** to lock the team answer. A host reveal before a team locks counts the last
  suggestion.
- Same scoring as Mode 1, per team. Works with one connected player per team.

### Mode 3 — Стани богат

- Players take turns, each playing one ladder of 15 questions in euros (€100 … €1 000 000) with safe
  points at question 5 and 10. Difficulty rises along the ladder, but stays "easy-ish" overall.
- Lifelines, once per ladder: **50/50**; **Питай публиката** (the other players vote on their
  phones, results shown as bars); **Обади се на приятел** (the player picks one other player to ask on Discord; that player's
  phone shows the question).
- The player can **Отказвам се** (walk away) with the current amount. Wrong answer → fall to the last
  safe point.
- **No boredom for watchers:** the others answer silently along with the player for a small side
  score, shown after each question. The result ("Влад спечели €32 000") goes into the evening
  scoreboard.
- If the active player disconnects, their ladder waits; the host can **Пропусни** to move to the next
  player, and the paused ladder resumes if they come back during the game.

### Question bank

- JSON files per category in the repo, bundled into the image. Each question has an id, category,
  difficulty (1–3), type (`choice` with 4 options, `number` with a numeric answer and unit,
  `truefalse`) and an optional short explanation shown on reveal.
- v1: ~500 questions, generated ahead of time by Claude in Bulgarian, then checked: an automated pass
  (schema, duplicates, answer among options) plus a fact-check pass on every answer, and Vlad
  spot-reviews history and literature.
- No repeats within a room's evening (the room tracks used ids). Mode 3 uses `choice` only.

### UI

- Bulgarian throughout; one screen per state (lobby, question, reveal, scoreboard, ladder).
- Phone first: answer buttons fill the screen width, ≥ 56 px high, large type, high contrast;
  works on desktop too. Optional "big screen" view (`?view=tv`) for screen-sharing the scoreboard and
  reveals in Discord.

### Hosting and cost

- New GlitchLZ app **GlitchQuiz** (`glitch-quiz-dev/-prod`) through `lz-new-app`; Terraform with
  `cloud-run-service`: `max_instances = 1`, `min_instances = 0`, request timeout 3600 s, concurrency
  high enough for all sockets on one instance, HTTP/2 end-to-end **off** (docs: don't enable it for
  WebSockets), gen2.
- Public access: the URL must be reachable without Google sign-in → invoker IAM check disabled,
  ingress all, `ingress=public` tag. The passcode is the gate for creating rooms.
- **Custom domain `quiz.glitch-cloud.com`** (Vlad wants one). Verified in Google docs: Cloud Run
  domain mappings are **not available in europe-west3**, and Firebase Hosting rewrites to Cloud Run
  have a **60 s request timeout** (so a WebSocket can't stay open through them). A global load
  balancer (~$18+/month) breaks the cost target. So: the static client is served by **Firebase
  Hosting on `quiz.glitch-cloud.com`** (same pattern as GlitchHub/GlitchOps, runbook
  `firebase-custom-domain`), and the client opens its WebSocket **directly to the Cloud Run URL**
  (CORS allows only the quiz origin). Players only ever see `quiz.glitch-cloud.com`.
- Rough cost: Cloud Run only bills while someone is connected (a few evenings × a few hours a
  month ≈ < $1); GCS snapshots, Artifact Registry and KMS keys ≈ cents to ~$0.50. **Total ≈ $1/month.**
- Local development: `pnpm dev` runs server + client locally with snapshots written to disk.

### Stack (builder's call, stated)

TypeScript end to end, pnpm monorepo (`server/`, `client/`, `shared/` types). Server: Node + a
WebSocket library with built-in reconnection support (e.g. Socket.IO). Client: Vite + React. Unit
tests for the game logic (scoring, turn order, reconnect matching, reveal-when-all-answered).

## Left to the builder

- Exact library choices and versions (verify current ones at plan time).
- Visual style within the "big, readable, fun" brief.
- Question generation and checking workflow details.

## Decided by Vlad

- Name **GlitchQuiz**. Approach A. No timers. Custom domain.
