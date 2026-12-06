#!/usr/bin/env bash
# Start on user attach, not via a keep-alive service. Never seed or replace existing data.
set -euo pipefail
umask 077
[[ "${CODESPACES:-}" == true && "${CODESPACE_NAME:-}" == urban-waddle-r4xv9vx444q7h54q6 ]] || exit 0
root="$(git rev-parse --show-toplevel)"
cd "$root"
[[ "$(git remote get-url origin)" =~ (^|[:/])bilalhani-2023/MANDI-ERP(\.git)?$ ]] || exit 1
[[ "$(git branch --show-current)" == p0/first-update-internal ]] || exit 1
[[ -f "$root/Data/Development/.mandi-development" && "$(cat "$root/Data/Development/.mandi-development")" == synthetic-codespace-only ]] || { echo 'Existing synthetic data not confirmed; refusing startup.'; exit 1; }
state="$root/.git/mandi-live"
mkdir -p "$state"
# Serialize attach invocations; actual supervisor also owns its independent lock.
exec 8>"$state/launch.lock"
flock -n 8 || exit 0
if ! flock -n "$state/lock" true; then echo 'MANDI supervisor already running'; exit 0; fi
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || { echo 'Local tracked changes; refusing startup.'; exit 1; }
[[ -z "$(ss -H -ltn 'sport = :15994')" ]] || { echo 'Port already occupied; refusing duplicate startup.'; exit 1; }
# The existing supervisor enforces private port before binding and throughout operation.
export MANDI_PREVIEW_NO_SEED=1
nohup bash "$root/scripts/mandi-live.sh" </dev/null >>"$state/supervisor.log" 2>&1 8>&- &
echo 'MANDI startup requested. Logs: .git/mandi-live/supervisor.log'
