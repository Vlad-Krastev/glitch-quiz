#!/usr/bin/env bash
# One-time GitHub setup for CI deploys (auto mode can't set environments/secrets): environments
# dev + prod, their variables from the glitch-lz factory, and the passcode hash secret.
# Run from the repo root: bash scripts/setup-github-envs.sh
set -euo pipefail

REPO=Vlad-Krastev/glitch-quiz
REVIEWER_ID=$(gh api user --jq .id)

# dev: any branch (PRs plan dev). prod: main only, required reviewer.
gh api -X PUT "repos/$REPO/environments/dev" --silent
gh api -X PUT "repos/$REPO/environments/prod" --silent --input - <<JSON
{"reviewers":[{"type":"User","id":$REVIEWER_ID}],
 "deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api -X POST "repos/$REPO/environments/prod/deployment-branch-policies" -f name=main -f type=branch --silent || true

gh variable set WIF_PROVIDER --repo "$REPO" --body "projects/364574903782/locations/global/workloadIdentityPools/github/providers/github-actions"
gh variable set REGION --repo "$REPO" --body "europe-west3"

for env in dev prod; do
  gh variable set GCP_PROJECT --repo "$REPO" --env "$env" --body "glitch-quiz-$env"
  gh variable set DEPLOYER_SA --repo "$REPO" --env "$env" --body "deployer@glitch-quiz-$env.iam.gserviceaccount.com"
  gh variable set STATE_BUCKET --repo "$REPO" --env "$env" --body "glitch-tfstate-$env"
  gh variable set STATE_PREFIX --repo "$REPO" --env "$env" --body "quiz/$env"
done

# Only the SHA-256 of the family passcode goes to GitHub and Cloud Run.
if ! read -rsp "Family passcode for creating rooms: " passcode; then
  echo "No terminal to read the passcode from — run this script in a normal terminal (not via '!')." >&2
  exit 1
fi
echo
hash=$(printf %s "$passcode" | sha256sum | cut -d' ' -f1)
for env in dev prod; do
  gh secret set QUIZ_PASSCODE_SHA256 --repo "$REPO" --env "$env" --body "$hash"
done
echo "Done: environments dev/prod, variables and QUIZ_PASSCODE_SHA256 set."
