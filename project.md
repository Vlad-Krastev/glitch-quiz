# GlitchQuiz

> Bulgarian trivia party game for four family members (Sofia + Malta) playing over Discord — three
> modes, room codes, reconnect-safe, phone and browser.

Design: `docs/superpowers/specs/2026-11-28-glitchquiz-design.md`

## Stack

- **Language/Runtime:** TypeScript, Node 24 (server), pnpm monorepo (`server/`, `client/`, `shared/`)
- **Framework:** WebSocket game server (Socket.IO-style, verify at plan time); Vite + React client
- **Infrastructure:** GCP — region: europe-west3 · Cloud Run (max 1 instance), GCS snapshots,
  Firebase Hosting for `quiz.glitch-cloud.com`
- **Repo:** `Vlad-Krastev/glitch-quiz` (public)
- **GCP Project:** `glitch-quiz-dev` / `glitch-quiz-prod` (TBD — via lz-new-app)

## Architecture

```mermaid
flowchart LR
  P[Phones / browsers ×4] -- page load --> FH[Firebase Hosting<br/>quiz.glitch-cloud.com]
  P -- WebSocket --> CR[Cloud Run · 1 instance<br/>game server]
  CR -- snapshots --> GCS[(GCS, CMEK)]
  CR -- bundled --> QB[Question bank JSON]
```

## Key Components

| Component | Purpose | Status |
|-----------|---------|--------|
| `server/` | Authoritative game state, rooms, reconnect, modes, snapshots | planned |
| `client/` | Bulgarian mobile-first UI, TV view | planned |
| `shared/` | Message and state types | planned |
| `questions/` | ~500 easy BG questions as JSON | planned |
| `infra/` | Terraform (glitch-modules `cloud-run-service`), Firebase Hosting | planned |

## Decisions & Notes

- ADR: Branching strategy — trunk + feature branches, squash-merge to `main`; CI deploys dev on merge, prod after approval | Reason: same flow as other LZ workloads | Tradeoffs: env branches rejected
- ADR: Public repo (changed from private 2026-11-28) | Reason: GitHub Free allows required reviewers on environments only in public repos (ERR-002); same as glitch-ops | Tradeoffs: private + manual prod deploy rejected; code/questions visible — no secrets in Git, gitleaks pre-commit hook (`core.hooksPath .githooks`)
- ADR: Plain website + authoritative server (approach A) | Reason: simplest, full control of reconnect | Tradeoffs: Discord Activity (more setup, later), Firebase-only (no referee, LZ friction)
- ADR: In-memory state + debounced GCS snapshots | Reason: Cloud Run instances restart/scale to zero; ~$0 | Tradeoffs: Memorystore rejected on cost
- ADR: Firebase Hosting for the static client, WebSocket direct to Cloud Run URL | Reason: no Cloud Run domain mappings in europe-west3; Firebase rewrites time out at 60 s; LB ~$18+/mo | Tradeoffs: two origins → CORS
- ADR: No timers | Reason: Vlad — relaxed party game | Tradeoffs: no speed bonus; host can force reveal
