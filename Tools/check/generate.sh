#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
image=$(ruby -rjson -e 'puts JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("denoValidation").fetch("dockerReference")')
if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
DOCKER_BIN=$(command -v "$DOCKER_BIN") || { echo "Docker executable unavailable" >&2; exit 1; }
PATH="$(dirname "$DOCKER_BIN"):$PATH"
"$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace" -w /workspace --entrypoint sh "$image" -ec '
  deno run --no-npm --allow-run=deno --allow-read --allow-write=Tokens,UI,EditorUI,Tools/check TypeScript/JavaScript/generate.ts generate-all
  deno run --no-npm --allow-read TypeScript/CSS/index.ts check-generated-css
  deno run --no-npm --allow-read TypeScript/JavaScript/index.ts check-generated-js
  deno run --no-npm --allow-read --allow-run=deno TypeScript/JavaScript/generate.ts check-js
'
