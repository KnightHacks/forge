#!/usr/bin/env bash
# Called by forge:verify for mapped test files, or forge:browser for Blade.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${1:-} == browser ]]; then
  shift
  app=apps/blade
  mode=browser
  if [[ $# == 0 ]]; then
    set -- hacker-management.spec.ts admin-hackathon-analytics.spec.ts hackathon-events.spec.ts
  fi
  for spec in "$@"; do
    [[ "$spec" =~ ^[a-z0-9-]+\.spec\.ts$ && -f "$app/src/tests/e2e/$spec" ]] || exit 2
  done
else
  mode=test
  [[ ${1:-} =~ ^(apps|packages)/[a-z0-9-]+/src/tests/ ]] || exit 2
  app=${1%%/src/tests/*}
  for test in "$@"; do
    [[ "$test" == "$app"/src/tests/*.test.ts* && -f "$test" ]] || exit 2
  done
fi
for dir in . "$app" packages/db; do
  for file in "$dir"/.env*; do
    if [[ -f "$file" && "$file" != *.example ]]; then
      echo "Use a clean checkout for isolated tests. Found $file." >&2
      exit 1
    fi
  done
done
pw=$(openssl rand -hex 16)
cid=$(docker run -d --rm -e POSTGRES_PASSWORD="$pw" -p 127.0.0.1::5432 postgres:16)
trap 'docker stop -t 1 "$cid" >/dev/null' EXIT
port=$(docker port "$cid" 5432/tcp | cut -d: -f2)
[[ "$port" =~ ^[0-9]+$ ]]
for ((i=0;i<60;i++)); do
  if docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres
run_fixture() {
  local dir=$1
  shift
  env -i PATH="$PATH" HOME="$HOME" CI=true NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL="postgresql://postgres:$pw@127.0.0.1:$port/postgres" \
    pnpm --dir "$dir" exec dotenv -e ../../.env.example -- "$@"
}
if [[ "$mode" == browser ]]; then
  run_fixture packages/db drizzle-kit migrate
  run_fixture "$app" env NODE_ENV=development PLAYWRIGHT_BASE_URL=http://localhost:3100 pnpm e2e "$@"
else
  run_fixture "$app" env NODE_ENV=test vitest run "${@#"$app"/}"
fi
