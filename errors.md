# errors.md — Known Issues & Dead Ends

> Before attempting any fix, check here first.
> After a failed attempt, log it HERE IMMEDIATELY — not after the issue is resolved.
> This prevents retry loops where the same broken approaches keep getting re-tried.

---

## ERR-001: `tsx <file>` fails with EPERM listen on a pipe

**Context:** Running `pnpm check:questions` (tsx CLI) inside the Claude Code sandbox.
**Error:** `EPERM ... syscall: 'listen', address: '/tmp/claude-1000/tsx-1000/120.pipe'`
**Component:** tsx CLI (opens an IPC pipe in the temp dir).

### Failed attempts
- ❌ `tsx ../scripts/check-questions.ts` — the sandbox blocks the IPC pipe.

### Resolution
- ✅ Use `node --import tsx <file>` (loader only, no IPC server). Use it for all scripts.

---

## ERR-002: prod environment with a required reviewer can't be created (private repo)

**Context:** `bash scripts/setup-github-envs.sh` on the private repo `Vlad-Krastev/glitch-quiz`.
**Error:** `Failed to create the environment protection rule. Please ensure the billing plan supports the required reviewers protection rule. (HTTP 422)`
**Component:** GitHub environments (plan limits for private repos).

### Failed attempts
- ❌ `PUT environments/prod` with `reviewers` — the free plan doesn't support required reviewers on private repos. The script stopped there (set -e): nothing after it was set.

### Resolution
- ✅ Repo made public (2026-11-28, Vlad's choice): reviewers work on public repos on the free plan. Then re-run the script.

---
