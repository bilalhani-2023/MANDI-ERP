#!/usr/bin/env bash
# Private synthetic development only; never a release mechanism.
set -euo pipefail
umask 077
root="$(git rev-parse --show-toplevel)"
cd "$root"
[[ "${CODESPACES:-}" == true && -n "${CODESPACE_NAME:-}" ]]
[[ "$(git remote get-url origin)" =~ (^|[:/])bilalhani-2023/MANDI-ERP(\.git)?$ ]]
[[ "$(git branch --show-current)" == p0/first-update-internal ]]
state="$root/.git/mandi-live"
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || { echo 'Live supervisor already running'; exit 0; }
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || { echo "Tracked changes present; startup refused." >&2; exit 1; }
printf "%s preparing\n" "$(date -Is)" > "$state/status.txt"
if ! bash scripts/prepare-private-preview.sh; then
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
status() {
  printf '%s %s target=%s active=%s\n' "$(date -Is)" "$1" "$2" "$active" | tee "$state/status.tmp"
  mv -f "$state/status.tmp" "$state/status.txt"
}
privacy() {
  [[ "$(gh codespace ports -c "$CODESPACE_NAME" --json sourcePort,visibility --jq '.[] | select(.sourcePort == 15994) | .visibility')" == private ]]
}
build() {
  dotnet build Source/ManagerServer/ManagerServer.csproj -c Debug || return 1
  mkdir -p "$state/slot$1"
  rsync -a --delete "$root/Source/ManagerServer/bin/Debug/net10.0/" "$state/slot$1/"
}
start() {
  privacy || return 1
  [[ -z "$(ss -H -ltn 'sport = :15994')" ]] || return 1
  env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 MANDI_DEV_MODE=1 MANDI_DEV_ROOT="$root" MANDI_RUNNING_COMMIT="$2" DOTNET_CLI_TELEMETRY_OPTOUT=1 dotnet "$state/slot$1/ManagerServer.dll" --urls http://127.0.0.1:15994 --path "$root/Data/Development" 9>&- &
  pid=$!
  for i in {1..30}; do
    kill -0 "$pid" 2>/dev/null || return 1
    code="$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:15994/ || true)"
    [[ "$code" =~ ^[23][0-9][0-9]$ ]] && return 0
    sleep 1
  done
  return 1
}
status building "$active"
build "$slot" || { status build-failed "$active"; exit 1; }
start "$slot" "$binary_commit" || { status startup-failed "$active"; exit 1; }
status running "$active"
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
  health_code="$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:15994/ || true)"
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
  git fetch --no-tags origin p0/first-update-internal || continue
  target="$(git rev-parse FETCH_HEAD)"
  printf "%s\n" "$target" > "$state/latest.tmp"
  mv -f "$state/latest.tmp" "$state/latest.txt"
  # Read existing CI evidence for the exact fetched commit; never infer success from a build.
  if gh api --method GET "repos/bilalhani-2023/MANDI-ERP/actions/runs" -f head_sha="$target" -f per_page=100 --jq '{workflow_runs: [.workflow_runs[] | {name,head_sha,status,conclusion,id}]}' > "$state/tests.tmp"; then
    mv -f "$state/tests.tmp" "$state/tests.json"
  else
    rm -f "$state/tests.tmp" "$state/tests.json"
  fi
  [[ "$target" != "$active" && "$target" != "$failed" ]] || continue
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || continue
  git merge-base --is-ancestor "$active" "$target" || { status non-fast-forward "$target"; continue; }
  changes="$(git diff --name-only "$active" "$target")"
  # Only explicitly non-runtime paths may bypass compilation.
  # A mixed documentation/code change still builds normally.
  if [[ -n "$changes" ]] && ! printf '%s\n' "$changes" | grep -qEv '^(docs/|\.github/workflows/|scripts/check-feature-register\.cjs$)'; then
    git merge --ff-only "$target"
    active="$target"; failed=; status documentation-only "$active"; continue
  fi
  if [[ -z "$changes" ]]; then
    git merge --ff-only "$target"
    active="$target"; status unchanged "$active"; continue
  fi
  if ! printf '%s\n' "$changes" | grep -qEv '^Source/ManagerServer/wwwroot/resources/(custom/(mandi-catalog-v068\.(css|js)|mandi-design-system\.css)|select2vue/select2vue\.js)$'; then
    git merge --ff-only "$target"
    active="$target"; failed=; status hot-reload "$active"; continue
  fi
  # Temporarily check out candidate; do not move branch until tested.
  git checkout --detach "$target"
  next=$((1-slot))
  status building "$target"
  if ! build "$next"; then
    git checkout p0/first-update-internal
    failed="$target"; status build-failed "$target"; continue
  fi
  stop || { status shutdown-failed "$target"; exit 1; }
  if start "$next" "$target"; then
    git checkout p0/first-update-internal
    git merge --ff-only "$target"
    slot="$next"; binary_commit="$target"; active="$target"; failed=; status running "$active"
  else
    stop || exit 1
    git checkout p0/first-update-internal
    failed="$target"
    start "$slot" "$binary_commit" || { status recovery-failed "$target"; exit 1; }
    status recovered "$target"
  fi
done
