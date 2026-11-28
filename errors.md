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

## ERR-003: dev plan fails — Cloud Resource Manager API disabled

**Context:** first `plan (dev)` in CI after the factory created `glitch-quiz-dev`.
**Error:** `Error when reading or editing Project "glitch-quiz-dev": googleapi: Error 403: Cloud Resource Manager API has not been used in project 239204627804 before or it is disabled.`
**Component:** `infra/main.tf` `data "google_project"` (used only for the project number in the Cloud Run URL).

### Failed attempts
- ❌ `data "google_project"` — needs cloudresourcemanager.googleapis.com in the app project, which the factory doesn't enable.

### Resolution
- ✅ Project number as a plain variable in `dev.tfvars` / `prod.tfvars` (from `terraform output projects` in glitch-lz 3-projects); data source removed. No new API, no factory change.

---

## ERR-004: first dev deploy — deployer can't add Firebase to the project

**Context:** first `deploy (dev)` (run 46194147347); image build and push had succeeded.
**Error:** `Error creating Project: googleapi: Error 403: The caller does not have permission` on `google_firebase_project.this`.
**Component:** `infra/main.tf` `google_firebase_project` — `addFirebase` needs service-enable permissions the deployer doesn't have (by design: don't widen deployers). GlitchOps had the same: Firebase was added outside Terraform and imported.

### Failed attempts
- ❌ Creating `google_firebase_project` as the deployer — 403.

### Resolution
- ✅ Vlad adds Firebase once per project (`addFirebase` API call as himself); `infra/main.tf` has an `import` block so Terraform adopts it on the next apply.

---

## ERR-005: `plan (dev)` fails with no output on PR #3

**Context:** PR #3 (client/server change only, no infra change); same workflow had passed on PR #2.
**Error:** step exits 1 with nothing printed — `terraform init` output goes to /dev/null and the plan's error is not matched by `grep -A15 '^Error'`.
**Component:** `.github/workflows/ci.yml` plan step.

### Failed attempts
- ❌ Re-run the failed job — same silent failure (not transient).

### Resolution
- ✅ Cause (found with `set -x`): the plan had only output changes (the `dns_records` output got its values), and then Terraform prints neither `Plan:` nor `No changes`, so the final `grep` exited 1 silently. Fix: also match `Changes to Outputs`, fall back to `tail plan.log`, and `jq` tolerates a missing `resource_changes`. Init/plan/apply errors are now printed instead of hidden.

---
