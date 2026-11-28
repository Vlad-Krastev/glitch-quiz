#!/usr/bin/env bash
# One-time per project: add Firebase as yourself (deployers can't — ERR-004); Terraform imports it.
# Run: bash scripts/add-firebase.sh glitch-quiz-dev glitch-quiz-prod
set -euo pipefail
token=$(gcloud auth print-access-token)
for project in "$@"; do
  echo "== $project"
  curl -sS -X POST "https://firebase.googleapis.com/v1beta1/projects/$project:addFirebase" \
    -H "Authorization: Bearer $token" -H "x-goog-user-project: $project" \
    -H "Content-Type: application/json" -d '{}' | grep -E '"name"|"done"|"message"' || true
done
echo "Check (after ~30 s): curl -s -H \"Authorization: Bearer \$(gcloud auth print-access-token)\" https://firebase.googleapis.com/v1beta1/projects/<project> | grep displayName"
