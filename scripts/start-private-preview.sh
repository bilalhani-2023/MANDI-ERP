#!/usr/bin/env bash
# Synthetic browser development only. No production access, installer, signing or release.
set -euo pipefail
umask 077
[[ "${CODESPACES:-}" == true && -n "${CODESPACE_NAME:-}" ]] || { echo 'Run only inside the private GitHub Codespace.' >&2; exit 1; }
root="$(git rev-parse --show-toplevel)"
cd "$root"
[[ "$(git remote get-url origin)" =~ (^|[:/])bilalhani-2023/MANDI-ERP(\.git)?$ ]] || { echo 'Unexpected repository.' >&2; exit 1; }
[[ "$(git branch --show-current)" == p0/first-update-internal ]] || { echo 'Unexpected development branch.' >&2; exit 1; }
command -v gh >/dev/null
command -v dotnet >/dev/null
dotnet --list-sdks | grep -q '^10\.'
# Fail closed if a private port cannot be confirmed. No public port.
gh codespace ports visibility 15994:private -c "$CODESPACE_NAME"
visibility="$(gh codespace ports -c "$CODESPACE_NAME" --json sourcePort,visibility --jq '.[] | select(.sourcePort == 15994) | .visibility')"
[[ "$visibility" == private ]] || { echo 'Private port verification failed. No server started.' >&2; exit 1; }
# Exclude only generated data locally; never stage fixtures or any .manager file.
exclude="$(git rev-parse --git-path info/exclude)"
grep -qxF '/Data/Development/' "$exclude" || printf '\n/Data/Development/\n' >> "$exclude"
data="$root/Data/Development"
[[ ! -L "$root/Data" && ! -L "$data" ]] || exit 1
mkdir -p "$root/Data"
if [[ ! -e "$data" ]]; then
  mkdir "$data"
  # Generate only synthetic businesses using the existing real persistence test.
  MANDI_CI_FIXTURE_EXPORT="$data" dotnet run --project Source/MandiTests/InventoryPersistence/InventoryPersistence.csproj -c Debug
  printf 'synthetic-codespace-only\n' > "$data/.mandi-development"
fi
[[ -f "$data/.mandi-development" && ! -L "$data/.mandi-development" && "$(cat "$data/.mandi-development")" == synthetic-codespace-only ]] || { echo 'Unknown or incomplete data directory; do not import real data.' >&2; exit 1; }
[[ -z "$(find "$data" -type l -print -quit)" ]] || exit 1
[[ -z "$(git ls-files -- Data/Development)" ]] || { echo 'Tracked data forbidden.' >&2; exit 1; }
# Seed only a new, separately named synthetic business, never overwrite existing data.
if ss -H -ltn 'sport = :15994' | grep -q .; then
  echo 'Preview already listening on 15994. Stop the existing preview gracefully before restarting.' >&2
  exit 1
fi
if [[ ! -e "$data/Businesses/MANDI-DEMO-100.manager" ]]; then
  scratch="$(mktemp -d)"
  trap 'rm -rf -- "$scratch"' EXIT
  MANDI_PREVIEW_CATALOG=1 MANDI_CI_FIXTURE_EXPORT="$scratch" dotnet run --project Source/MandiTests/InventoryPersistence/InventoryPersistence.csproj -c Debug
  sourceFile="$scratch/Businesses/MANDI-DEMO-100.manager"
  [[ -f "$sourceFile" && ! -L "$sourceFile" && -s "$sourceFile" ]] || { echo 'Synthetic catalog missing' >&2; exit 1; }
  mkdir -p "$data/Businesses"
  [[ ! -L "$data/Businesses" ]] || exit 1
  # Hard-link publication is exclusive and atomic; cross-device copy is staged locally.
  staged="$(mktemp "$data/.catalog-XXXXXX")"
  cp -- "$sourceFile" "$staged"
  ln -- "$staged" "$data/Businesses/MANDI-DEMO-100.manager" || { rm -f -- "$staged"; exit 1; }
  rm -f -- "$staged"
  rm -rf -- "$scratch"
  trap - EXIT
fi
# Keep restore/build caches; only allowlisted CSS/JS assets are live from source.
dotnet build Source/ManagerServer/ManagerServer.csproj -c Debug
# Do not inherit telemetry, storage or credential environment variables into the server.
exec env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 MANDI_DEV_MODE=1 MANDI_DEV_ROOT="$root" DOTNET_CLI_TELEMETRY_OPTOUT=1 \
  dotnet "$root/Source/ManagerServer/bin/Debug/net10.0/ManagerServer.dll" --urls http://127.0.0.1:15994 --path "$data"
