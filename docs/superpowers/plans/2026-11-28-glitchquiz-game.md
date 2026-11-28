# GlitchQuiz — Plan 1: playable game (local) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A complete GlitchQuiz game (three modes, rooms, reconnect, snapshots) that four people can
play from phones and browsers on a locally run server, with a small seed question set.

**Architecture:** One Node server holds all game state in memory as plain `Room` objects, changed only
by pure engine functions (`applyAction`), and pushes a per-player `PublicView` over Socket.IO after
every change. Rooms are snapshotted (debounced) to a `SnapshotStore` (file locally, GCS in the cloud)
and restored on restart. A Vite + React client renders the view and sends actions.

**Tech Stack:** TypeScript, Node 24, pnpm workspaces, Socket.IO 4.8, React 19, Vite 8, Vitest 5,
tsx, @google-cloud/storage 9 (versions checked on npm 2026-11-28). TypeScript 7 is current; if it
breaks Vite/Vitest/tsx tooling, pin `typescript@5.9` and note it in `errors.md`.

**Spec:** `docs/superpowers/specs/2026-11-28-glitchquiz-design.md`

**Out of scope (later plans):** Plan 2 — full ~500-question bank + fact-check pass. Plan 3 — GCP
projects (`lz-new-app`), Terraform + CI, Firebase Hosting on `quiz.glitch-cloud.com`
(`deploy-workload`).

## Global Constraints

- All UI text in Bulgarian. No countdown timers anywhere; no speed bonus.
- Phone first: answer buttons full width, ≥ 56 px high, large type, high contrast.
- Room code: 5 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`; input normalized (trim, uppercase, strip spaces).
- Creating a room requires the passcode from env `QUIZ_PASSCODE`; joining needs only code + name.
- Server is the only source of truth; the client never sees a correct answer before reveal.
- A disconnected player never blocks progress; host passes on after 60 s away.
- Rooms expire 12 h after last activity.
- Server CORS: only origins in env `ALLOWED_ORIGINS` (comma separated); dev allows `http://localhost:5173`.
- Private repo; trunk + feature branches; conventional commits ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Files under ~300 lines.

## Review Focus

1. **Same name joins while the original is connected** → rejected with „Това име вече е заето“, never takes over the connected player. (Task 3 test)
2. **Server restarts mid-question with everyone disconnected** → restored room resumes the same question; all players marked disconnected until they rejoin. (Task 8 test)
3. **Host drops after everyone else answered** → reveal still happens automatically; after 60 s host moves to a connected player who can tap Напред. (Task 4 test)
4. **Duplicate or out-of-phase actions** (double tap, `next` during question, answer after reveal, non-host `reveal`) → rejected with an error, state unchanged, no crash. (Task 4 test)
5. **Number answers typed Bulgarian-style** („1,5“, „ 1 200 “, empty) → client parses comma decimals and spaces; server rejects non-finite values. (Tasks 4 and 11 tests)

---

## File structure

```
package.json, pnpm-workspace.yaml, tsconfig.base.json, .nvmrc (24)
shared/src/types.ts            all shared types (below) + message names
server/src/questions/bank.ts   validate/load/draw questions
server/src/room/codes.ts       room code generation + normalize
server/src/room/players.ts     create room, join/reconnect, connection state, host transfer
server/src/game/engine.ts      applyAction dispatcher, lobby actions, finishing, evening wins
server/src/game/quiz.ts        Mode 1 + 2 rules (shared "question round" logic)
server/src/game/scoring.ts     pure scoring functions
server/src/game/ladder.ts      Mode 3 rules
server/src/view.ts             Room → PublicView per player
server/src/persist/store.ts    SnapshotStore, FileStore, GcsStore, debounced saver
server/src/server.ts           Socket.IO wiring, env, sweeps
server/test/*.test.ts          Vitest
questions/*.json               seed questions per category
scripts/check-questions.ts     CLI validator
client/src/…                   React app (Tasks 10–12)
```

## Shared types (`shared/src/types.ts`) — the contract every task uses

```ts
export type Category = 'general' | 'history' | 'movies' | 'music' | 'geography' | 'literature';
export type QuestionType = 'choice' | 'number' | 'truefalse';
export interface Question {
  id: string; category: Category; difficulty: 1 | 2 | 3; type: QuestionType;
  text: string;
  options?: string[];      // choice: exactly 4
  answer: number;          // choice: option index 0-3; truefalse: 1 = вярно, 0 = невярно; number: value
  unit?: string;           // number only, e.g. "км"
  explanation?: string;
}
export type Mode = 'all' | 'teams' | 'ladder';
export interface Player { id: string; token: string; name: string; connected: boolean;
  lastSeen: number; waiting: boolean /* joined mid-game */; }
export interface Team { id: string; name: string; playerIds: string[]; }
export interface GameSettings { mode: Mode; questionCount: 10 | 15 | 20; categories: Category[]; }

export interface QuizRound {            // modes 'all' and 'teams'
  questions: Question[]; index: number; phase: 'question' | 'reveal';
  answers: Record<string, number>;      // key: playerId ('all') or teamId ('teams')
  suggestions: Record<string, Record<string, number>>; // teams: teamId → playerId → value
  locked: string[];                     // teams that locked
  scores: Record<string, number>;       // playerId or teamId → points
  lastPoints: Record<string, number>;   // points from the last revealed question
}
export interface LadderRun { playerId: string; questions: Question[]; index: number;
  lifelinesUsed: ('fifty' | 'audience' | 'friend')[]; removedOptions: number[];
  audienceVotes: Record<string, number>; friendId?: string;
  status: 'playing' | 'won' | 'lost' | 'walked'; winnings: number; }
export interface LadderGame { queue: string[] /* playerIds, current first */; runs: Record<string, LadderRun>;
  phase: 'question' | 'reveal'; lastAnswer?: number;
  sideAnswers: Record<string, number>; sideScores: Record<string, number>; }

export interface GameResult { mode: Mode; winners: string[] /* playerIds */; summary: string; }
export interface Room {
  code: string; createdAt: number; lastActivity: number; hostId: string;
  players: Player[]; teams: Team[]; settings: GameSettings; usedQuestionIds: string[];
  game: null | { mode: 'all' | 'teams'; round: QuizRound } | { mode: 'ladder'; ladder: LadderGame };
  results: GameResult[];                // evening history
}

export type ClientAction =
  | { type: 'updateSettings'; settings: Partial<GameSettings> }
  | { type: 'setTeams'; teams: { name: string; playerIds: string[] }[] }
  | { type: 'startGame' }
  | { type: 'answer'; value: number }
  | { type: 'lock' }
  | { type: 'reveal' } | { type: 'next' }
  | { type: 'lifeline'; kind: 'fifty' | 'audience' | 'friend'; friendId?: string }
  | { type: 'walkAway' } | { type: 'skipTurn' } | { type: 'backToLobby' };

export interface JoinRequest { code?: string; name: string; token?: string; passcode?: string }
export type JoinResult = { ok: true; token: string; playerId: string; code: string } | { ok: false; error: string };
export type ActionResult = { ok: true } | { ok: false; error: string };
// Socket events: client→server 'join'(JoinRequest, ack), 'action'(ClientAction, ack);
// server→client 'state'(PublicView). PublicView is defined in Task 7.
```

---

### Task 1: Repo and workspace scaffold

**Files:** Create `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc`,
`shared/package.json`, `shared/src/types.ts`, `server/package.json`, `server/tsconfig.json`,
`server/vitest.config.ts`, `server/test/smoke.test.ts`.

**Interfaces:** Produces the shared types above, importable as `@glitchquiz/shared`.

- [ ] **Step 1:** `git init -b main` in `/home/meow/trivia`; first commit the existing docs, `.gitignore`, `task.md`, `project.md`, `errors.md` (`chore: initial project docs`). Then `git checkout -b feature/game-core`.
- [ ] **Step 2:** Create the pnpm workspace (`shared`, `server`, `client`) with root scripts `test` (`pnpm -r test`), `dev` (server + client in parallel), `check:questions`. Write `shared/src/types.ts` exactly as above.
- [ ] **Step 3:** Smoke test `server/test/smoke.test.ts` imports a type and asserts `true`. Run `pnpm install && pnpm test` → 1 passed.
- [ ] **Step 4:** Commit `chore: scaffold pnpm workspace and shared types`.

### Task 2: Question bank

**Files:** Create `server/src/questions/bank.ts`, `scripts/check-questions.ts`,
`questions/{general,history,movies,music,geography,literature}.json`, `server/test/bank.test.ts`.

**Interfaces:**
- Produces: `validateQuestions(qs: unknown[]): { valid: Question[]; errors: string[] }`,
  `loadBank(dir: string): Question[]` (throws listing all errors),
  `drawQuestions(bank: Question[], opts: { count: number; categories: Category[]; types: QuestionType[]; exclude: Set<string>; difficulty?: 1|2|3 }, random?: () => number): Question[]`.

- [ ] **Step 1: Failing tests** in `bank.test.ts`:
  - `validateQuestions` reports: duplicate id; choice without exactly 4 options; choice `answer` outside 0–3; truefalse `answer` not 0/1; number with non-finite answer; unknown category; empty text. Each error string contains the question id.
  - `drawQuestions` returns only requested categories/types, never an excluded id, no duplicates, and returns fewer than `count` (all available) when the pool is short.
  - `drawQuestions` with `difficulty: 1` returns only difficulty 1.
- [ ] **Step 2:** Run `pnpm --filter server test bank` → FAIL (module missing).
- [ ] **Step 3:** Implement in `bank.ts`. Draw = filter then Fisher–Yates shuffle with the injected `random`.
- [ ] **Step 4:** Write seed questions: per category 10 easy questions (mix: 6 choice, 2 truefalse, 2 number; difficulty spread 1–3 so a ladder can draw 5/5/5 across categories). Bulgarian, easy, unambiguous, every answer double-checked against a reliable source; no trick questions. `scripts/check-questions.ts` runs `loadBank('questions')` and prints counts per category/type/difficulty, exit 1 on errors.
- [ ] **Step 5:** `pnpm test` and `pnpm check:questions` → pass, 60 questions listed.
- [ ] **Step 6:** Commit `feat: question bank loader, validator and seed questions`.

### Task 3: Rooms, players, reconnect

**Files:** Create `server/src/room/codes.ts`, `server/src/room/players.ts`, `server/test/players.test.ts`.

**Interfaces:**
- Produces: `normalizeCode(input: string): string`, `generateCode(taken: Set<string>, random?): string`,
  `createRoom(code: string, hostName: string, now: number): { room: Room; player: Player }`,
  `joinRoom(room: Room, req: { name: string; token?: string }, now: number): { player: Player } | { error: string }`,
  `setConnected(room: Room, playerId: string, connected: boolean, now: number): void`,
  `transferHostIfAway(room: Room, now: number): boolean` (true if host changed).
  Default settings on create: `{ mode: 'all', questionCount: 15, categories: all six }`.
  Ids and tokens from `crypto.randomUUID()`.

- [ ] **Step 1: Failing tests:**
  - `normalizeCode(' ko te4 ')` → `'KOTE4'`; `generateCode` output matches `/^[A-HJKMNP-Z2-9]{5}$/` and avoids `taken`.
  - Token match → same player, `connected` true, regardless of name typed.
  - No token, name matches (case-insensitive, trimmed) a **disconnected** player → that player (keeps score/id), new token not issued (same token returned).
  - No token, name matches a **connected** player → `{ error: 'Това име вече е заето' }`.
  - New name in lobby → new player; new name while `room.game` is set → new player with `waiting: true`.
  - Empty/whitespace name or > 20 chars → `{ error: 'Въведи име (до 20 знака)' }`.
  - Max 8 players → `{ error: 'Стаята е пълна' }`.
  - `transferHostIfAway`: host disconnected 59 s → false; 61 s → host = first connected player in join order; no connected players → false.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: rooms, join and reconnect rules`.

### Task 4: Engine + Mode 1 (Всички наведнъж)

**Files:** Create `server/src/game/engine.ts`, `server/src/game/quiz.ts`, `server/src/game/scoring.ts`,
`server/test/scoring.test.ts`, `server/test/mode-all.test.ts`.

**Interfaces:**
- Consumes: Task 2 `drawQuestions`, Task 3 room functions.
- Produces: `applyAction(room: Room, playerId: string, action: ClientAction, ctx: { bank: Question[]; now: number; random?: () => number }): ActionResult` (mutates `room` only on success; sets `lastActivity`),
  `scoreChoice(answers: Record<string, number>, correct: number): Record<string, number>` (1000 for correct, 0 otherwise),
  `scoreNumber(answers: Record<string, number>, correct: number): Record<string, number>`,
  `quizCompetitors(room: Room): string[]` (connected non-waiting playerIds for 'all'; teams with ≥1 connected member for 'teams'),
  `maybeAutoReveal(room: Room): void` (call after answers and after any disconnect).

`scoreNumber` rule (spec): rank by `|value − correct|`; everyone at the smallest distance gets 1000,
everyone at the next distinct distance gets 500, others 0; an exact answer gets +500 on top.

- [ ] **Step 1: Failing tests `scoring.test.ts`:** `scoreNumber({a:100,b:120,c:90,d:300}, 100)` → `{a:1500,b:500,c:500,d:0}`; ties `{a:95,b:105}` vs 100 → both 1000; single answer → 1000.
- [ ] **Step 2: Failing tests `mode-all.test.ts`** (4-player room, seeded bank of 20 questions):
  - Non-host `startGame` → error „Само домакинът може да направи това“. Host `startGame` → `game.round` with `questionCount` questions, phase `question`, ids added to `usedQuestionIds`; a second game never repeats them.
  - Answers can be changed before reveal (last one counts). When all **connected** players answered → phase `reveal`, `scores`/`lastPoints` updated.
  - One player disconnected (`setConnected` false) + the other three answered → auto reveal (call path: `setConnected` → `maybeAutoReveal`). **Review Focus 3:** host is the disconnected one → still reveals.
  - Host `reveal` with missing answers → reveal; missing players get 0.
  - **Review Focus 4:** `next` during `question`, `answer` during `reveal`, `answer` with `NaN`/`Infinity`, choice answer 4 → each returns `{ ok: false }` and a deep copy of the room before equals the room after.
  - `next` on the last question → game finishes: `room.game` = null, `results` gets `{ mode: 'all', winners: [top scorer(s)], summary }`, `waiting` flags cleared.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement (`engine.ts` dispatches by action type and mode; lobby actions `updateSettings`, `setTeams`, `backToLobby` (host only, ends the game without a result) live in `engine.ts`; question logic in `quiz.ts`). `summary` is Bulgarian, e.g. „Всички наведнъж — победител: Влад (9000 т.)“. Number questions only in modes `all`/`teams`.
- [ ] **Step 5:** Run → PASS. **Step 6:** Commit `feat: game engine and everyone-at-once mode`.

### Task 5: Mode 2 (Двойка срещу двойка)

**Files:** Modify `server/src/game/quiz.ts`, `server/src/game/engine.ts`; create `server/test/mode-teams.test.ts`.

**Interfaces:** Same `applyAction`. `setTeams` validates every connected player is in exactly one team, 2–4 teams, names ≤ 20 chars. Default teams when none set: split players in join order into two teams named „Отбор 1“/„Отбор 2“.

- [ ] **Step 1: Failing tests:**
  - `startGame` in `teams` mode with invalid teams → error „Разпредели всички играчи в отбори“.
  - `answer` from a team member writes `suggestions[teamId][playerId]` and sets `answers[teamId]` to that value; partner sees it in the room state.
  - `lock` → team in `locked`; after lock, member `answer` → error „Отговорът е заключен“.
  - All teams with a connected member locked → reveal; scores keyed by teamId.
  - Host `reveal` with an unlocked team that has a suggestion → that suggestion counts.
  - Finish → `winners` = all playerIds of the winning team(s).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: couples-vs-couples mode`.

### Task 6: Mode 3 (Стани богат)

**Files:** Create `server/src/game/ladder.ts`, `server/test/mode-ladder.test.ts`; modify `engine.ts`.

**Interfaces:** Produces `LADDER_AMOUNTS = [100,200,300,500,1000,2000,4000,8000,16000,32000,64000,125000,250000,500000,1000000]`, `SAFE_INDEXES = [4, 9]` (safe amounts €1000 and €32 000).

Rules: queue = connected players in join order. Each run draws 15 `choice` questions: 5 of
difficulty 1, 5 of 2, 5 of 3 (fall back to any difficulty when short), excluding used ids.
Active player's `answer` is final → phase `reveal`. Correct: `winnings = LADDER_AMOUNTS[index]`;
on index 14 → status `won`. Wrong: `winnings` = highest safe amount reached, status `lost`.
`walkAway` (active player, phase `question`) → status `walked`, keeps current winnings.
Other players' `answer` during `question` → `sideAnswers` (never waited for); on reveal each correct
side answer +100 in `sideScores`. `next` (host or active player) → next question, or next player
when the run ended. Lifelines once per run: `fifty` → `removedOptions` = two random wrong indexes;
`audience` → other connected players' `answer` go to `audienceVotes` instead of `sideAnswers`
until reveal; `friend` requires `friendId` of another player → stored for the UI banner.
`skipTurn` (host) → current player moved to the end of the queue with the run kept; the run
continues when their turn comes again. Game ends when every queued run is finished;
winners = highest winnings (ties share).

- [ ] **Step 1: Failing tests:** correct answers climb amounts; wrong at index 7 → winnings 1000; wrong at index 12 → 32000; wrong at index 2 → 0; walk away at index 6 (before answering q7) → 2000; each lifeline twice → second is error „Жокерът е използван“; `fifty` never removes the correct index; watcher side score +100; `skipTurn` keeps index and lifelines; game ends with correct winners and `summary` like „Стани богат — Влад спечели €32 000“; active player disconnected → nothing auto-advances, host `skipTurn` works.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: money-ladder mode`.

### Task 7: Per-player view

**Files:** Create `server/src/view.ts`, `server/test/view.test.ts`; add `PublicView` to `shared/src/types.ts`.

**Interfaces:** Produces `toView(room: Room, playerId: string | null /* null = TV view */): PublicView`.
`PublicView` = room code, me (`{ id, name, isHost, teamId? }` or null), players (`id, name, connected, waiting`, no tokens), teams, settings, results, evening wins per player (count of `results` won), and `game` as the round/ladder with these redactions:
`Question` without `answer`/`explanation` while phase is `question` (and `options` with `removedOptions` blanked as `null` in ladder);
in mode `all`, `answers` replaced by `answeredIds: string[]` until reveal, plus `myAnswer`; in `teams`, only your own team's `suggestions`/answer before reveal; `audienceVotes` as tallies only.

- [ ] **Step 1: Failing tests:** no `token` anywhere in `JSON.stringify(view)`; during `question` the string `"answer"` key of the question is absent and other players' values are absent; after reveal they are present; TV view has `me: null` and sees the same as a non-player.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: per-player redacted view`.

### Task 8: Snapshots

**Files:** Create `server/src/persist/store.ts`, `server/test/store.test.ts`; add `@google-cloud/storage` to server.

**Interfaces:** Produces
`interface SnapshotStore { save(room: Room): Promise<void>; load(code: string): Promise<Room | null>; loadAll(): Promise<Room[]>; remove(code: string): Promise<void> }`,
`class FileStore(dir: string)` (writes `<dir>/<code>.json` atomically via temp file + rename),
`class GcsStore(bucket: string)` (objects `rooms/<code>.json`),
`createSaver(store: SnapshotStore, delayMs = 500): { schedule(room: Room): void; flush(): Promise<void> }` (debounced per room code; save errors are logged, never thrown),
`restoreRoom(room: Room): Room` (all players `connected: false`),
`isExpired(room: Room, now: number): boolean` (`now − lastActivity > 12 h`).

- [ ] **Step 1: Failing tests (FileStore in a temp dir):** save → load round-trip deep-equals; `loadAll` returns all; five `schedule` calls within 500 ms → one write (fake timers); **Review Focus 2:** room saved mid-question, `restoreRoom` → same `game.round.index` and phase, every player disconnected, rejoin by token works (Task 3 `joinRoom`). `isExpired` at 12 h − 1 s false, 12 h + 1 s true.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. GcsStore has no unit test (thin wrapper; exercised in Plan 3).
- [ ] **Step 4:** PASS. **Step 5:** Commit `feat: room snapshots (file and GCS)`.

### Task 9: Socket server

**Files:** Create `server/src/server.ts`, `server/src/config.ts`, `server/test/socket.test.ts`.

**Interfaces:**
- Consumes: everything above.
- Produces: `startServer(opts: { port: number; passcode: string; allowedOrigins: string[]; store: SnapshotStore; bank: Question[]; now?: () => number }): Promise<{ url: string; close(): Promise<void> }>`.
  `config.ts` reads env: `PORT` (default 8080), `QUIZ_PASSCODE` (required; exit with a clear message if missing), `ALLOWED_ORIGINS`, `SNAPSHOT_BUCKET` (→ GcsStore, else FileStore `.data/rooms`), `QUESTIONS_DIR` (default `questions`).
  Health endpoint `GET /healthz` → 200.

Behavior: `join` without `code` = create (needs passcode; wrong → „Грешна парола“); with `code`:
normalize, look up in memory then `store.load`, unknown → „Няма такава стая“. Each socket is bound to
`{code, playerId}` and joins the Socket.IO room `code`. After every successful action, join or
disconnect: `maybeAutoReveal`, `saver.schedule(room)`, then emit `state` with `toView` to each socket
in the room (TV sockets join with `name: ''` and `tv: true` → `playerId: null`, no player created).
A player connected from two sockets stays connected until both close. Intervals: every 10 s
`transferHostIfAway` (broadcast on change); every 10 min drop expired rooms (memory + store).
On startup `loadAll` → `restoreRoom`, dropping expired ones.

- [ ] **Step 1: Failing integration tests** (real server on port 0, `socket.io-client`, FileStore in temp dir, fake `now`):
  - Create with wrong passcode → error; right passcode → code + token; second client joins; both receive `state` with 2 players.
  - Client disconnects mid-game → others' state shows `connected: false`; reconnects with token → same playerId and score, receives current question.
  - Server `close()` then new `startServer` on the same store → rejoin with token restores the game.
  - Origin not in `allowedOrigins` → connection refused.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `feat: socket.io game server`.

### Task 10: Client — connection, join, lobby

**Files:** Create `client/` (Vite React TS app): `client/src/main.tsx`, `client/src/App.tsx`,
`client/src/net/socket.ts`, `client/src/net/session.ts`, `client/src/screens/Join.tsx`,
`client/src/screens/Lobby.tsx`, `client/src/ui/theme.css`, `client/src/net/session.test.ts`.

**Interfaces:**
- Produces: `useGame(): { view: PublicView | null; status: 'connecting' | 'online' | 'offline'; join(req): Promise<JoinResult>; act(a: ClientAction): Promise<ActionResult> }` in `socket.ts`;
  `session.ts`: `saveSession(code, token, name)`, `loadSession(): { code; token; name } | null` (localStorage wrapped in try/catch), `codeFromUrl(): string | null` (`?room=`).
  Server URL: `import.meta.env.VITE_SERVER_URL`, default same origin; Vite dev proxy `/socket.io` → `localhost:8080`.

- [ ] **Step 1: Failing test `session.test.ts`:** save/load round trip; load returns null when localStorage throws.
- [ ] **Step 2:** Implement session + socket hook: on (re)connect, if a session exists, auto-`join` with it; show „Свързване…“ banner when not online.
- [ ] **Step 3:** Join screen: tabs „Влез в стая“ (code + name, prefilled from URL/session) and „Нова стая“ (name + парола). Lobby: room code large + „Копирай линк“ button (`…/?room=CODE`), player list with online dots and 🏆 evening wins, host-only mode picker (three big buttons with the spec's names and emoji), question count 10/15/20, category toggles (Обща култура, История на България, Филми, Музика, География, Литература), team editor when mode is `teams` (tap a player to move them between teams), „Започни“. Non-hosts see the settings read-only.
- [ ] **Step 4:** `pnpm --filter client test` → PASS; `pnpm dev`, open two browser windows, create + join, both lobbies update live.
- [ ] **Step 5:** Commit `feat: client join and lobby`.

### Task 11: Client — Mode 1 and 2 screens

**Files:** Create `client/src/screens/Question.tsx`, `client/src/screens/Reveal.tsx`,
`client/src/screens/GameOver.tsx`, `client/src/ui/AnswerButtons.tsx`, `client/src/ui/NumberInput.tsx`,
`client/src/ui/parseNumber.ts`, `client/src/ui/parseNumber.test.ts`.

**Interfaces:** Produces `parseNumber(input: string): number | null`.

- [ ] **Step 1: Failing test (Review Focus 5):** `parseNumber('1,5')` → 1.5; `' 1 200 '` → 1200; `'1 200,5'` → 1200.5; `''`, `'abc'`, `'1,2,3'` → null.
- [ ] **Step 2:** Implement `parseNumber`; PASS.
- [ ] **Step 3:** Question screen: category chip, „Въпрос 3 от 15“, text, then by type: four full-width buttons (А/Б/В/Г), „Вярно“/„Невярно“, or number input + „Изпрати“ (disabled when `parseNumber` is null). Selected answer highlighted, changeable. Status line „Отговориха 2 от 4“ with names. Host button „Покажи отговора“. Teams: partner's suggestion shown („Жена предлага: Б“) and „Заключи“; after lock „Заключено ✓“.
- [ ] **Step 4:** Reveal screen: correct answer highlighted, who answered what, explanation, `lastPoints`, standings; host „Напред“. Game over: winner, final standings, evening 🏆 table, host „Към лобито“.
- [ ] **Step 5:** Manual check with 3 windows (one on a phone-size viewport 375 px): full 10-question game in each mode; close one window mid-question → others reveal without it; reopen → back in. Commit `feat: client quiz and teams screens`.

### Task 12: Client — Стани богат screen and TV view

**Files:** Create `client/src/screens/Ladder.tsx`, `client/src/screens/TvView.tsx`, `client/src/ui/LadderSteps.tsx`.

- [ ] **Step 1:** Ladder screen for the active player: question, four buttons, tap selects then „Окончателен отговор“ confirms (prevents mis-taps), lifeline buttons (50/50, Публиката, Приятел → pick a player), „Отказвам се“ with the amount, ladder steps (safe steps highlighted, current step bold, amounts as €). Watchers: same question, side-answer buttons („Познай и ти“), audience vote mode with bars after voting, friend banner „Влад пита Брат“. Host: „Пропусни“ when the active player is offline.
- [ ] **Step 2:** TV view (`?view=tv&room=CODE`, joins as TV): large question, answered-status, reveal, standings/ladder; no controls.
- [ ] **Step 3:** Manual check: two-player ladder game end to end, each lifeline once, walk away, a wrong answer after a safe step, skip an offline player and have them come back; TV view follows along. Commit `feat: client money-ladder and TV view`.

### Task 13: Local playtest and wrap-up

- [ ] **Step 1:** `pnpm test` (all green) and `pnpm check:questions`. Paste the output into the PR description.
- [ ] **Step 2:** README: `QUIZ_PASSCODE=… pnpm dev`, how to play locally on a phone on the same Wi-Fi (`vite --host`).
- [ ] **Step 3:** Update `task.md` (game tasks done, Plan 2 and Plan 3 pending), log any errors hit in `errors.md`. Commit `docs: readme and task status`.
