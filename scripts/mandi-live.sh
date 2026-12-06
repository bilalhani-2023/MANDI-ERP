#!/usr/bin/env bash
# Private synthetic development only; never a release mechanism.
set -euo pipefail
umask 077
# These integrity helpers are shared with the isolated regression below.
slot_manifest() {
  (cd "$state/slot$1" && find . -type f ! -name .mandi-checksums -print0 | sort -z | xargs -0 -r sha256sum)
}
slot_ok() {
  [[ "$1" =~ ^[01]$ && "$2" =~ ^[0-9a-f]{40}$ ]] || return 1
  [[ -s "$state/slot$1/ManagerServer.dll" && -f "$state/slot$1/.mandi-commit" && "$(cat "$state/slot$1/.mandi-commit")" == "$2" ]] || return 1
  [[ -z "$(find "$state/slot$1" -type l -print -quit)" ]] || return 1
  slot_manifest "$1" | cmp -s - "$state/slot$1/.mandi-checksums"
}
remember_good() {
  printf "%s %s\n" "$1" "$2" > "$state/last-good.tmp"
  mv -f "$state/last-good.tmp" "$state/last-good.txt"
}
# Hash the stopped isolated data tree. Never restore stale data over user transactions.
data_manifest() {
  [[ -z "$(find "$root/Data/Development" -type l -print -quit)" ]] || return 1
  (cd "$root/Data/Development" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum)
}

recovery_safe() {
  local previous_slot="$1" previous_commit="$2" before="$3"
  slot_ok "$previous_slot" "$previous_commit" || return 1
  [[ -f "$before" ]] || return 1
  data_manifest | cmp -s - "$before"
}
if [[ "${1:-}" == --self-test-recovery ]]; then
  root="$(mktemp -d)"
  trap 'rm -rf -- "$root"' EXIT
  state="$root/state"
  mkdir -p "$state/slot0" "$state/slot1" "$root/Data/Development"
  old="$(printf 'a%.0s' {1..40})"
  candidate="$(printf 'b%.0s' {1..40})"
  printf 'old binary' > "$state/slot0/ManagerServer.dll"
  printf '%s\n' "$old" > "$state/slot0/.mandi-commit"
  slot_manifest 0 > "$state/slot0/.mandi-checksums"
  remember_good 0 "$old"
  printf 'committed synthetic sale and image' > "$root/Data/Development/synthetic.manager"
  data_manifest > "$state/before.sha256"
  slot_ok 0 "$old"
  ! slot_ok 0 "$candidate"
  # Failed build leaves the inactive slot incomplete; previous accepted slot is intact.
  printf 'partial failed build' > "$state/slot1/ManagerServer.dll"
  ! slot_ok 1 "$candidate"
  recovery_safe 0 "$old" "$state/before.sha256"
  [[ "$(cat "$state/last-good.txt")" == "0 $old" ]]
  # Failed startup with unchanged data may recover, but changed data must never be overwritten.
  printf 'new transaction' >> "$root/Data/Development/synthetic.manager"
  ! recovery_safe 0 "$old" "$state/before.sha256"
  [[ "$(cat "$root/Data/Development/synthetic.manager")" == 'committed synthetic sale and imagenew transaction' ]]
  printf 'corruption' >> "$state/slot0/ManagerServer.dll"
  ! slot_ok 0 "$old"
  echo 'PASS recovery integrity policy: incomplete build, wrong commit, unchanged/changed data and corrupted last-good slot'
  exit 0
fi
root="$(git rev-parse --show-toplevel)"
cd "$root"
[[ "${CODESPACES:-}" == true && -n "${CODESPACE_NAME:-}" ]]
[[ "$(git remote get-url origin)" =~ (^|[:/])bilalhani-2023/MANDI-ERP(\.git)?$ ]]
[[ "$(git branch --show-current)" == preview/live-integration ]]
state="$root/.git/mandi-live"
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || { echo 'Live supervisor already running'; exit 0; }
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || { echo "Tracked changes present; startup refused." >&2; exit 1; }
printf "%s preparing\n" "$(date -Is)" > "$state/status.txt"
if ! MANDI_PREVIEW_NO_SEED=1 bash scripts/prepare-private-preview.sh; then
  printf "%s preparation-failed\n" "$(date -Is)" > "$state/status.txt"
  exit 1
fi
pid=
stop() {
  [[ -n "$pid" ]] || return 0
  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid" || return 1
    for i in {1..30}; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -0 "$pid" 2>/dev/null && return 1
  fi
  local exit_code=0
  wait "$pid" || exit_code=$?
  printf "%s process-exit pid=%s code=%s\n" "$(date -Is)" "$pid" "$exit_code"
  pid=
}
trap 'stop || true' EXIT
trap 'exit 0' TERM INT
active="$(git rev-parse HEAD)"
failed=
slot=0
binary_commit="$active"
last_started=unknown
# Pin the policy code for this supervisor invocation; updates require a controlled restart.
cp -- scripts/check-live-acceptance.cjs "$state/acceptance-check.cjs"
node "$state/acceptance-check.cjs" --self-test
status() {
  printf '%s %s target=%s active=%s checkout=%s last_update=%s\n' "$(date -Is)" "$1" "$2" "${binary_commit:-none}" "$active" "$last_started" | tee "$state/status.tmp"
  mv -f "$state/status.tmp" "$state/status.txt"
}
privacy() {
  [[ "$(gh codespace ports -c "$CODESPACE_NAME" --json sourcePort,visibility --jq '.[] | select(.sourcePort == 15994) | .visibility')" == private ]]
}
ci_admitted() {
  local commit="$1"
  rm -f "$state/accepted.txt" "$state/tests.tmp"
  if ! gh api --method GET "repos/bilalhani-2023/MANDI-ERP/actions/runs" -f head_sha="$commit" -f event=push -f per_page=100 > "$state/tests.tmp"; then
    rm -f "$state/tests.tmp" "$state/tests.json"; return 1
  fi
  mv -f "$state/tests.tmp" "$state/tests.json"
  node "$state/acceptance-check.cjs" "$commit" "$state/tests.json" || return 1
  printf "%s\n" "$commit" > "$state/accepted.tmp"
  mv -f "$state/accepted.tmp" "$state/accepted.txt"
}
build() {
  local slot_id="$1" commit="$2" work
  work="$(mktemp -d "$state/build-XXXXXX")" || return 1
  if ! git worktree add --detach "$work" "$commit"; then return 1; fi
  local ok=0
  # Exact clean tracked source, isolated from the user's working tree and business files.
  if [[ "$(git -C "$work" rev-parse HEAD)" == "$commit" ]] &&
     (cd "$work" && dotnet build Source/ManagerServer/ManagerServer.csproj -c Debug -p:MandiBuildCommit="$commit") &&
     mkdir -p "$state/slot$slot_id" &&
     rsync -a --delete "$work/Source/ManagerServer/bin/Debug/net10.0/" "$state/slot$slot_id/" &&
     printf '%s\n' "$commit" > "$state/slot$slot_id/.mandi-commit" &&
     slot_manifest "$slot_id" > "$state/slot$slot_id/.mandi-checksums" &&
     slot_ok "$slot_id" "$commit"; then ok=1; fi
  git worktree remove --force "$work" || return 1
  [[ "$ok" == 1 ]]
}
probe() {
  local expected="$1" headers code actual
  headers="$(curl -s --max-time 3 -D - -o /dev/null http://127.0.0.1:15994/)" || return 1
  code="$(printf '%s\n' "$headers" | awk '/^HTTP\// {code=$2} END {print code}')"
  actual="$(printf '%s\n' "$headers" | awk 'tolower($1)=="x-mandi-running-commit:" {gsub(/\r/,"",$2); print $2}')"
  [[ "$code" =~ ^[23][0-9][0-9]$ && "$actual" == "$expected" ]] || return 1
  printf '%s' "$code"
}
start() {
  slot_ok "$1" "$2" || return 1
  privacy || return 1
  [[ -z "$(ss -H -ltn 'sport = :15994')" ]] || return 1
  env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 MANDI_DEV_MODE=1 MANDI_DEV_ROOT="$root" MANDI_RUNNING_COMMIT="$2" DOTNET_CLI_TELEMETRY_OPTOUT=1 dotnet "$state/slot$1/ManagerServer.dll" --urls http://127.0.0.1:15994 --path "$root/Data/Development" 9>&- &
  pid=$!
  for i in {1..30}; do
    kill -0 "$pid" 2>/dev/null || return 1
    code="$(probe "$2" || true)"
    if [[ "$code" =~ ^[23][0-9][0-9]$ ]]; then last_started="$(date -Is)"; return 0; fi
    sleep 1
  done
  return 1
}
# Only the separately authorized preview ref is eligible. A local checkout alone is not approval.
git fetch --no-tags origin preview/live-integration || { status acceptance-unavailable "$active"; exit 1; }
target="$(git rev-parse FETCH_HEAD)"
printf "%s\n" "$target" > "$state/latest.txt"
git merge-base --is-ancestor "$active" "$target" || { status non-fast-forward "$target"; exit 1; }
# Admission is checked before any build or checkout advancement; a pending head must not prevent recovery.
if [[ -f "$state/last-good.txt" ]]; then
  read -r old_slot old_commit < "$state/last-good.txt"
  if slot_ok "$old_slot" "$old_commit" && ci_admitted "$old_commit"; then slot="$old_slot"; binary_commit="$old_commit"; fi
fi
if [[ "$binary_commit" == "$active" ]] && slot_ok "$slot" "$active" && ci_admitted "$active"; then
  start "$slot" "$active" || { status startup-failed "$active"; exit 1; }
  status running "$active"
else
  # Cold-start recovery can use the previously admitted, integrity-checked slot,
  # not an untested local checkout. Never replace the data directory.
  prior_valid=0
  if slot_ok "$slot" "$binary_commit" && ci_admitted "$binary_commit" && git merge-base --is-ancestor "$binary_commit" "$active"; then prior_valid=1; fi
  next=$((1-slot))
  if ! ci_admitted "$active"; then
    (( prior_valid == 1 )) || { status acceptance-blocked "$active"; exit 1; }
    start "$slot" "$binary_commit" || { status recovery-failed "$active"; exit 1; }
    status recovered "$active"
  else
    status building "$active"
    if ! build "$next" "$active" || ! ci_admitted "$active"; then
      (( prior_valid == 1 )) || { status build-or-gate-failed "$active"; exit 1; }
      start "$slot" "$binary_commit" || { status recovery-failed "$active"; exit 1; }
      status recovered "$active"
    else
      data_manifest > "$state/pre-start-data.sha256" || { status data-check-failed "$active"; exit 1; }
      if start "$next" "$active"; then
        slot="$next"; binary_commit="$active"; status running "$active"
      else
        stop || { status shutdown-failed "$active"; exit 1; }
        if (( prior_valid != 1 )) || ! recovery_safe "$slot" "$binary_commit" "$state/pre-start-data.sha256"; then
          status recovery-blocked "$active"; exit 1
        fi
        start "$slot" "$binary_commit" || { status recovery-failed "$active"; exit 1; }
        status recovered "$active"
      fi
    fi
  fi
fi
remember_good "$slot" "$binary_commit"
# Sample only the existing loopback server; no external diagnostic service or business data.
health_failures=0
last_health_recovery=0
while sleep 60; do
  privacy || { status privacy-failed "$active"; exit 1; }
  if ! kill -0 "$pid" 2>/dev/null; then
    status server-stopped "$active"
    stop || { status shutdown-failed "$active"; exit 1; }
    # Bounded recovery of the last successfully started slot; never touch business files.
    start "$slot" "$binary_commit" || { status recovery-failed "$active"; exit 1; }
    health_failures=0
    status recovered "$active"
    continue
  fi
  health_code="$(probe "$binary_commit" || true)"
  { printf "%s pid=%s binary=%s http=%s\n" "$(date -Is)" "$pid" "$binary_commit" "$health_code"; ps -p "$pid" -o pid=,stat=,pcpu=,rss=,etime= || true; } > "$state/health.tmp"
  mv -f "$state/health.tmp" "$state/health.txt"
  if [[ ! "$health_code" =~ ^[23][0-9][0-9]$ ]]; then
    health_failures=$((health_failures+1))
    status unresponsive "$active"
    cat "$state/health.txt"
    # Never interrupt a single slow request; require three separate failed probes.
    now="$(date +%s)"
    if (( health_failures >= 3 && now-last_health_recovery >= 300 )); then
      last_health_recovery="$now"
      status health-recovery "$active"
      stop || { status shutdown-failed "$active"; exit 1; }
      start "$slot" "$binary_commit" || { status recovery-failed "$active"; exit 1; }
      health_failures=0
      status recovered "$active"
    fi
    continue
  fi
  if (( health_failures > 0 )); then status running "$active"; fi
  health_failures=0
  git fetch --no-tags origin preview/live-integration || continue
  target="$(git rev-parse FETCH_HEAD)"
  printf "%s\n" "$target" > "$state/latest.tmp"
  mv -f "$state/latest.tmp" "$state/latest.txt"
  # Every activation, including assets-only changes, must have exact-commit evidence.
  if ! ci_admitted "$target"; then status acceptance-blocked "$target"; continue; fi
  [[ "$target" != "$binary_commit" && "$target" != "$failed" ]] || continue
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || continue
  git merge-base --is-ancestor "$active" "$target" || { status non-fast-forward "$target"; continue; }
  next=$((1-slot))
  status building "$target"
  if ! build "$next" "$target"; then
    failed="$target"; status build-failed "$target"; continue
  fi
  # Revalidate the approved ref and exact-commit tests after compilation.
  if ! git fetch --no-tags origin preview/live-integration ||
     [[ "$(git rev-parse FETCH_HEAD)" != "$target" ]] || ! ci_admitted "$target"; then
    status acceptance-blocked "$target"; continue
  fi
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || continue
  if ! git merge --ff-only "$target"; then status checkout-failed "$target"; continue; fi
  active="$target"
  stop || { status shutdown-failed "$target"; exit 1; }
  data_manifest > "$state/pre-start-data.sha256" || { status data-check-failed "$target"; exit 1; }
  if start "$next" "$target"; then
    slot="$next"; binary_commit="$target"; failed=; remember_good "$slot" "$binary_commit"; status running "$active"
  else
    stop || { status shutdown-failed "$target"; exit 1; }
    failed="$target"
    if ! recovery_safe "$slot" "$binary_commit" "$state/pre-start-data.sha256"; then
      status recovery-blocked-data-changed "$target"; exit 1
    fi
    start "$slot" "$binary_commit" || { status recovery-failed "$target"; exit 1; }
    status recovered "$target"
  fi
done
