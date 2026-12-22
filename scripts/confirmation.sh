#!/usr/bin/env bash
set -euo pipefail
: "${TLA2TOOLS:?Set TLA2TOOLS to the absolute path of TLC 1.7.4}"
echo "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88  $TLA2TOOLS" | shasum -a 256 -c -
root=$(pwd)
dir=$(mktemp -d)
echo "Evidence in $dir"
cp openspec/models/confirmation/Confirmation.{tla,cfg} "$dir"
cd "$dir"
"$root"/.claude/skills/statechart/scripts/statechart Confirmation.tla --out chart
sed 's/Serialize = TRUE/Serialize = FALSE/' Confirmation.cfg > Race.cfg
if java -cp "$TLA2TOOLS" tlc2.TLC -workers 1 -config Race.cfg Confirmation > race.log 2>&1; then
  echo "Expected the unlocked model to exceed capacity" >&2
  exit 1
fi
grep 'Invariant CapacityHeld is violated' race.log
