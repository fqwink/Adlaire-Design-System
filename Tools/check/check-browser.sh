#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
browser=${BROWSER_BIN:-"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"}
docker=${DOCKER_BIN:-docker}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
image=$(ruby -rjson -e 'puts JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("denoValidation").fetch("dockerReference")')
"$docker" run --network none --rm -v "$PWD:/workspace:ro" -w /workspace --entrypoint sh "$image" -ec '
  export DENO_DIR=/tmp/compiler
  deno cache --no-check --no-npm TypeScript/Tests/browser.ts
  cat "$DENO_DIR/gen/file/workspace/TypeScript/Tests/browser.ts.js"
' >"$tmp/browser.js"
ruby -rcgi -ruri -e '
  path=File.expand_path("Samples/design/index.html")
  base=CGI.escapeHTML("file://"+URI::DEFAULT_PARSER.escape(path))
  puts File.read(path).sub("<head>") { %Q{<head><base href="#{base}"><script>#{File.read(ARGV[0])}</script>} }
' "$tmp/browser.js" >"$tmp/test.html"
for width in 320 375 480 481 768 769 1024 1440; do
  printf '<!doctype html><iframe width="%s" height="1440" src="test.html"></iframe><script>window.onmessage=e=>{if(e.source===document.querySelector("iframe").contentWindow){const out=document.createElement("pre");out.id="results";out.textContent=JSON.stringify(e.data);document.body.appendChild(out)}}</script>' "$width" >"$tmp/frame.html"
  set --
  if [ "$width" = 768 ]; then set -- --force-prefers-reduced-motion; fi
  if [ "$width" = 1024 ]; then set -- --force-high-contrast; fi
  "$browser" --headless --disable-gpu --no-first-run --disable-background-networking --disable-sync \
    --user-data-dir="$tmp/profile" --virtual-time-budget=4000 "$@" --dump-dom "file://$tmp/frame.html" >"$tmp/result.html"
  ruby -rjson -rcgi -e '
    payload=File.read(ARGV[0])[/<pre id="results">(.*?)<\/pre>/m,1] or abort("Missing browser report")
    data=JSON.parse(CGI.unescapeHTML(payload))
    abort(data.inspect) unless data.fetch("width")==ARGV[1].to_i && data.fetch("errors").empty?
    puts "browser-ok #{ARGV[1]}px"
  ' "$tmp/result.html" "$width"
done
