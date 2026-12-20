#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
image=$(ruby -rjson -e 'puts JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("denoValidation").fetch("dockerReference")')
"${DOCKER_BIN:-docker}" run --rm --network none -v "$PWD:/workspace" -w /workspace --entrypoint sh "$image" -ec '
  deno run --no-npm --allow-read --allow-write=Tokens,UI,EditorUI TypeScript/CSS/index.ts generate-css
  deno run --no-npm --allow-run=deno --allow-read --allow-write=UI,EditorUI,Tools/check/adlaire-design-contracts.json TypeScript/JavaScript/generate.ts generate-js
'
