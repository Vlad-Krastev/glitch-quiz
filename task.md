# task.md — GlitchQuiz Task Tracking

> Read before starting any task. Update status immediately upon completion or blocking.

| Task | Status | Notes |
|---|---|---|
| Project initialisation | done | Workspace scaffolded; task.md and project.md created |
| Design doc | done | `docs/superpowers/specs/2026-11-28-glitchquiz-design.md`, approved 2026-11-28 |
| Plan 1 — playable game (local) | done | review fixes in; awaiting Vlad playtest + merge of PR #1 |
| Plan 2 — full question bank | done | 598 questions (≈100/category), written by 6 parallel writers, validated; Vlad spot-checks |
| Plan 3 — GCP + CI + domain | in-progress | dev live: https://glitch-quiz-dev-play.web.app (2026-11-29); prod deploy awaits approval |
| Private GitHub repo `Vlad-Krastev/glitch-quiz` | done | PR #1 open: feature/game-core → main |
| Game server core (rooms, reconnect, snapshots) | done | |
| Mode 1 — Всички наведнъж | done | |
| Mode 2 — Двойка срещу двойка | done | |
| Mode 3 — Стани богат | done | |
| Client UI (Bulgarian, mobile first, TV view) | done | needs a real phone playtest by Vlad |
| Question bank (~500 BG questions + checks) | done | see Plan 2 |
| GCP projects via lz-new-app (`glitch-quiz-dev/-prod`) | done | glitch-lz #38 applied; Firebase added by hand (ERR-004) |
| GitHub environments + passcode secret | done | repo made public (ERR-002) |
| DNS for dev.quiz / quiz.glitch-cloud.com at SuperHosting | pending | dev: CNAME dev.quiz → glitch-quiz-dev-play.web.app (Vlad); prod after prod deploy |
| Terraform + CI (Cloud Run, GCS, Firebase Hosting, domain) | pending | deploy-workload skill; `quiz.glitch-cloud.com` |
| Product catalog / wiki workload page | pending | add GlitchQuiz to `workloads/product-catalog.md` |
| Chill questions: Купон category + easy general/music | done | playtest feedback: too hard; 829 questions (party 150, general +39, music +42) |
| More chill questions (all but history/literature) | done | PR #7 merged after game night |
| Question batch 3 (hard/medium choice for Стани богат) | done | 1438 questions; hard choice 107 → 243 |
