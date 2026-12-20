#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
browser=${BROWSER_BIN:-"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"}
if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
for executable in "$DOCKER_BIN" "$browser"; do
  path=$(command -v "$executable" 2>/dev/null || true)
  if [ ! -f "$path" ] || [ ! -x "$path" ]; then
    echo "[Browser check] executable unavailable: $executable" >&2
    exit 1
  fi
done
DOCKER_BIN=$(command -v "$DOCKER_BIN")
PATH="$(dirname "$DOCKER_BIN"):$PATH"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
image=$(ruby -rjson -e 'puts JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("denoValidation").fetch("dockerReference")')
"$DOCKER_BIN" run --network none --rm -v "$PWD:/workspace:ro" -w /workspace --entrypoint sh "$image" -ec '
  deno run --no-npm --allow-read --allow-run=deno TypeScript/JavaScript/generate.ts browser-js
' >"$tmp/browser.js"
ruby -rcgi -ruri -e '
  path=File.expand_path("Samples/design/index.html")
  base=CGI.escapeHTML("file://"+URI::DEFAULT_PARSER.escape(path))
  puts File.read(path).sub("<head>") { %Q{<head><base href="#{base}"><script>#{File.read(ARGV[0])}</script>} }
' "$tmp/browser.js" >"$tmp/test.html"
for width in 320 375 480 481 768 769 1024 1440; do
  printf '<!doctype html><iframe width="%s" height="1440" src="test.html"></iframe><script>window.onmessage=e=>{if(e.source===document.querySelector("iframe").contentWindow){const out=document.createElement("pre");out.id="results";out.textContent=JSON.stringify({report:e.data,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches,forced:matchMedia("(forced-colors: active)").matches});document.body.appendChild(out)}}</script>' "$width" >"$tmp/frame.html"
  set --
  if [ "$width" = 768 ]; then set -- --force-prefers-reduced-motion; fi
  if [ "$width" = 1024 ]; then set -- --force-high-contrast; fi
  # The virtual time budget cannot stop a hung browser. Limit this profile only.
  ruby -rtimeout -e '
    width = ARGV.shift
    pid = Process.spawn(*ARGV, pgroup: true)
    begin
      _, status = Timeout.timeout(45) { Process.wait2(pid) }
      abort("[Browser check] #{width}px browser failed: #{status}") unless status.success?
    rescue Timeout::Error
      abort("[Browser check] #{width}px exceeded 45 seconds")
    ensure
      unless status
        begin
          Process.kill("KILL", -pid)
        rescue Errno::ESRCH
        end
        Process.wait(pid) rescue nil
      end
    end
  ' "$width" "$browser" --headless --disable-gpu --no-first-run --disable-background-networking --disable-sync \
    --user-data-dir="$tmp/profile" --virtual-time-budget=4000 "$@" --dump-dom "file://$tmp/frame.html" >"$tmp/result.html"
  ruby -rjson -rcgi -e '
    payload=File.read(ARGV[0])[/<pre id="results">(.*?)<\/pre>/m,1] or abort("Missing browser report")
    result=JSON.parse(CGI.unescapeHTML(payload))
    data=result.fetch("report")
    setting = { "768" => "reduced", "1024" => "forced" }[ARGV[1]]
    abort("[Browser check] #{setting} not active at #{ARGV[1]}px") if setting && !result.fetch(setting)
    abort(data.inspect) unless data.fetch("width")==ARGV[1].to_i && data.fetch("errors").empty?
    measured = data.fetch("measured")
    untested = data.fetch("untested")
    abort("Missing interaction coverage") if measured.empty? || !(measured & untested).empty?
    states = data.fetch("stateChecks")
    abort("Missing state checks") if states.empty? || !(states - measured).empty?
    puts "states #{ARGV[1]} #{states.join(",")}"
    puts "events #{measured.join(",")} remaining #{untested.join(",")}" if ARGV[1]=="1440"
    puts "browser-ok #{ARGV[1]}px elements=#{data.fetch("layoutCount")} grids=#{data.fetch("gridCount")} events=#{measured.size} remaining=#{untested.size} reduced-motion=#{result.fetch("reduced")} forced-colors=#{result.fetch("forced")}"
  ' "$tmp/result.html" "$width"
done
