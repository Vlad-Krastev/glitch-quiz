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
