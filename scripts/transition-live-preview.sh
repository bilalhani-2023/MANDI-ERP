#!/usr/bin/env bash
# PM-018: one controlled transition inside the original private Codespace.
set -euo pipefail
umask 077
[[ "${CODESPACES:-}" == true && "${CODESPACE_NAME:-}" == urban-waddle-r4xv9vx444q7h54q6 ]]
root="$(git rev-parse --show-toplevel)"; cd "$root"
[[ "$(git remote get-url origin)" =~ (^|[:/])bilalhani-2023/MANDI-ERP(\.git)?$ ]]
[[ -z "$(git status --porcelain --untracked-files=no)" ]]
data="$root/Data/Development"; state="$root/.git/mandi-live"
[[ -d "$data" && ! -L "$root/Data" && ! -L "$data" && -f "$data/.mandi-development" && ! -L "$data/.mandi-development" && "$(cat "$data/.mandi-development")" == synthetic-codespace-only ]]
[[ -z "$(find "$data" -type l -print -quit)" && -z "$(git ls-files -- Data/Development)" ]]
[[ "$(gh codespace ports -c "$CODESPACE_NAME" --json sourcePort,visibility --jq '.[] | select(.sourcePort == 15994) | .visibility')" == private ]]
mkdir -p "$state"
exec 8>"$state/launch.lock"; flock -n 8
git fetch --no-tags origin preview/live-integration
target="$(git rev-parse FETCH_HEAD)"
# Fetch checker from this exact candidate; enforce all four existing workflow IDs.
tmp="$(mktemp -d "$state/transition-XXXXXX")"; trap 'rm -rf -- "$tmp"' EXIT
git show "$target:scripts/check-live-acceptance.cjs" > "$tmp/check.cjs"
node "$tmp/check.cjs" --self-test
gh api --method GET repos/bilalhani-2023/MANDI-ERP/actions/runs -f head_sha="$target" -f event=push -f per_page=100 > "$tmp/tests.json"
node "$tmp/check.cjs" "$target" "$tmp/tests.json" || { echo 'Candidate not admitted; existing server untouched.'; exit 1; }
# Explicit owner invocation is required; do not guess or kill arbitrary processes.
if ! flock -n "$state/lock" true; then
  echo 'Stop the existing supervisor gracefully with Ctrl+C in its own terminal (not tail -f), then rerun this one-time command.'
  exit 1
fi
[[ -z "$(ss -H -ltn 'sport = :15994')" ]] || { echo 'Port occupied; no migration performed.'; exit 1; }
# Retain original checkout and all untracked data; no reset, clean, seeding or rebuild of Codespace.
if git show-ref --verify --quiet refs/heads/preview/live-integration; then
  git switch preview/live-integration
  git merge --ff-only "$target"
else
  git switch -c preview/live-integration "$target"
fi
[[ "$(git rev-parse HEAD)" == "$target" ]]
exec 8>&-
bash scripts/auto-start-private-preview.sh
