#!/usr/bin/env bash
# Prints, as a JSON array, the apps to deploy to Cloudflare.
#
# An app is deployable once its folder has a wrangler.jsonc and its
# package.json has a "deploy" script. Until then it is skipped, so apps can be
# moved to Cloudflare one at a time.
#
# Usage:
#   deployable-apps.sh all            every deployable app
#   deployable-apps.sh <app>          just that app (fails if it isn't deployable)
#   deployable-apps.sh <base> <head>  deployable apps changed between two commits;
#                                     a change to a root file counts for every app
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

is_deployable() {
  [[ -f "$1/wrangler.jsonc" && -f "$1/package.json" ]] &&
    node -e 'process.exit(require(process.argv[1]).scripts?.deploy ? 0 : 1)' "./$1/package.json"
}

all_deployable() {
  for dir in */; do
    dir="${dir%/}"
    if is_deployable "$dir"; then echo "$dir"; fi
  done
}

to_json() {
  node -e 'const l=require("fs").readFileSync(0,"utf8").split("\n").filter(Boolean);console.log(JSON.stringify(l))'
}

if [[ $# -eq 1 && "$1" == "all" ]]; then
  all_deployable | to_json
  exit 0
fi

if [[ $# -eq 1 ]]; then
  if ! is_deployable "$1"; then
    echo "$1 is not set up for Cloudflare yet (needs wrangler.jsonc and a deploy script)." >&2
    exit 1
  fi
  echo "[\"$1\"]"
  exit 0
fi

base="$1"
head="$2"

# First push of a branch, or a base we don't have: deploy everything deployable.
if [[ -z "$base" || "$base" =~ ^0+$ ]] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  all_deployable | to_json
  exit 0
fi

changed="$(git diff --name-only "$base" "$head")"

# Root files that affect every app's build.
if grep -qxE 'package-lock\.json|package\.json|turbo\.json|tsconfig\.base\.json|libs/.*' <<<"$changed"; then
  all_deployable | to_json
  exit 0
fi

all_deployable | while read -r app; do
  if grep -q "^$app/" <<<"$changed"; then echo "$app"; fi
done | to_json
