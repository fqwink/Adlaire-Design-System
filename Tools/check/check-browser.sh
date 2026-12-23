#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
initial_state=$(sh Tools/check/generate.sh --inspect-contract)
browser=${BROWSER_BIN:-"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"}
if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
for executable in "$DOCKER_BIN" "$browser"; do
  path=$(command -v "$executable" 2>/dev/null || true)
  if [ ! -f "$path" ] || [ ! -x "$path" ]; then
    echo "[QA08] browser preparation expected executable, unavailable: $executable" >&2
    exit 1
  fi
done
DOCKER_BIN=$(command -v "$DOCKER_BIN")
PATH="$(dirname "$DOCKER_BIN"):$PATH"
tmp=$(mktemp -d)
profile_dir=
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM

# Derive the expected reports from the contract, independently of the loop input.
viewport_plan() {
  ruby -rjson - "$@" <<'RUBY'
contract = JSON.parse(File.read("Tools/check/adlaire-design-contracts.json"))
plan = contract.fetch("contractCoverage").fetch("browserViewports")
widths = plan.fetch("widths")
approved_widths = [320, 321, 360, 375, 480, 481, 768, 769, 1024, 1440]
abort("[V07] expected #{approved_widths.inspect} with reduced=768 forced=1024, got #{plan.inspect}") unless
  widths.eql?(approved_widths) && plan.values_at("reducedMotionWidth", "forcedColorsWidth").eql?([768,1024])
reduced, forced = plan.values_at("reducedMotionWidth", "forcedColorsWidth")
abort("[Browser check] invalid viewport widths: #{widths.inspect}") unless
  widths.is_a?(Array) && widths.size == 10 && widths.all? { |w| w.is_a?(Integer) && w.positive? } &&
  widths.uniq == widths
abort("[Browser check] invalid display conditions") unless
  reduced != forced && ([reduced, forced] - widths).empty?
baseline = contract.fetch("visualBaseline")
procedure = baseline.fetch("procedure")
reference_width, height = procedure.values_at("viewportWidth", "viewportHeight")
abort("[D08] expected one reference viewport matching the PNG dimensions") unless
  reference_width.is_a?(Integer) && widths.count(reference_width) == 1 &&
  height.is_a?(Integer) && height.positive? &&
  [reference_width, height].eql?(baseline.values_at("width", "height"))
state = procedure.fetch("initialState")
fields = %w[deviceScale zoom scrollY fonts pendingImages brokenImages modals dialog drawer notifications feedbackInOrder]
abort("[D08] missing or unexpected initialState fields") unless
  state.is_a?(Hash) && state.keys.sort == fields.sort
planned = widths.map { |width| "#{width} #{width == reduced} #{width == forced}" }
if ARGV.empty?
  planned.each { |row| puts "#{row} #{height}" }
else
  observed = File.readlines(ARGV.fetch(0), chomp: true)
  duplicates = observed.group_by(&:itself).select { |_, rows| rows.size > 1 }.keys
  unless duplicates.empty? && observed.sort == planned.sort
    abort("[Browser check] viewport coverage missing=#{planned - observed}, extra=#{observed - planned}, duplicate=#{duplicates}")
  end
  puts "viewport-coverage-ok #{observed.size}"
end
RUBY
}
viewport_plan >"$tmp/viewports"
: >"$tmp/observed"

image=${initial_state% *}
"$DOCKER_BIN" run --network none --rm -v "$PWD:/workspace:ro" -w /workspace --entrypoint sh "$image" -ec '
  deno run --no-npm --allow-read --allow-run=deno TypeScript/JavaScript/generate.ts browser-js
' >"$tmp/browser.js"
ruby -rcgi -ruri -e '
  path=File.expand_path("Samples/design/index.html")
  base=CGI.escapeHTML("file://"+URI::DEFAULT_PARSER.escape(path))
  puts File.read(path).sub("<head>") { %Q{<head><base href="#{base}"><script>#{File.read(ARGV[0])}</script>} }
' "$tmp/browser.js" >"$tmp/test.html"
run_browser() {
  # The virtual time budget cannot stop a hung browser. Limit this profile only.
  width=$1
  shift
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
    --user-data-dir="${profile_dir:-$tmp/profile}" --virtual-time-budget=4000 "$@" --dump-dom "file://$tmp/frame.html" >"$tmp/result.html"
}

# Exercise each script alone and then all five in the sample's load order.
ruby -rjson -ruri -rcgi - "$tmp" <<'RUBY'
dir = ARGV.fetch(0)
inventory = JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("repositoryInventory")
paths = inventory.fetch("generatedJavaScript")
ordered = inventory.fetch("sampleLoadOrder").fetch("scripts").select { |path| paths.include?(path) }
abort("Expected five distinct scripts") unless paths.size == 5 && paths.uniq == paths && ordered.sort == paths.sort
frames = (paths.map { |path| [path] } + [ordered]).each_with_index.map do |files, i|
  tags = files.map do |path|
    src = CGI.escapeHTML("file://" + URI::DEFAULT_PARSER.escape(File.expand_path(path)))
    %Q{<script src="#{src}"></script>}
  end
  File.write(File.join(dir, "single#{i}.html"), <<~HTML)
    <!doctype html><body><script>
    const errors = [], listeners = new Set();
    addEventListener("error", e => errors.push(e.message || "load failed"), true);
    const listen = document.addEventListener.bind(document);
    document.addEventListener = (type, ...args) => {
      listeners.add(type);
      listen(type, ...args);
    };
    const before = new Set(Object.getOwnPropertyNames(window));
    </script>#{tags.join}<script>
    const names = Object.getOwnPropertyNames(window).filter(k => !before.has(k));
    const files = #{JSON.generate(files)};
    const editor = files.includes("EditorUI/editor.js");
    const valid = names.join() === (editor ? "AdlaireEditor" : "") &&
      (!editor || window.AdlaireEditor.createEditor().getDocument().blocks.length === 0) &&
      (files.every(f => f === "EditorUI/editor.js") || (listeners.has("click") && listeners.has("keydown")));
    const exercise = (file, markup, result, before, after) => {
      if (!files.includes(file)) return;
      const root = document.createElement("div");
      root.innerHTML = markup;
      document.body.append(root);
      const events = [];
      for (const type of ["input", "change"]) root.addEventListener(type, () => events.push(type));
      const button = root.querySelector("button");
      for (const disabled of [true, false]) {
        button.setAttribute("aria-disabled", String(disabled));
        button.querySelector("span").click();
        const state = result(root, events);
        if (state !== (disabled ? before : after)) errors.push(file + " disabled=" + disabled + " got " + state);
      }
      root.remove();
    };
    exercise("UI/components.js", '<button data-adlaire-approval-gate-toggle aria-pressed="false"><span>toggle</span></button>',
      root => root.querySelector("button").ariaPressed, "false", "true");
    exercise("UI/forms.js", '<div data-adlaire-stepper><input type="number" value="8"><button data-adlaire-stepper-action="increment"><span>+</span></button></div>',
      (root, events) => root.querySelector("input").value + ":" + events.join(), "8:", "9:input,change");
    exercise("UI/content.js", '<table><thead><tr><th><button data-adlaire-sort="number"><span>sort</span></button></th></tr></thead><tbody><tr><td>2</td></tr><tr><td>1</td></tr></tbody></table>',
      root => root.querySelector("tbody").textContent, "21", "12");
    exercise("EditorUI/wysiwyg.js", '<div class="adlaire-wysiwyg" data-adlaire-wysiwyg-mode="edit"><button data-adlaire-wysiwyg-mode="review"><span>mode</span></button></div>',
      root => root.firstElementChild.dataset.adlaireWysiwygMode, "edit", "review");
    parent.postMessage({id:#{i},valid,errors,names},"*");
    </script>
  HTML
  %Q{<iframe src="single#{i}.html"></iframe>}
end
File.write(File.join(dir, "frame.html"), <<~HTML)
  <!doctype html><body><script>
  onmessage = ({data}) => {
    const row = document.createElement("pre");
    row.textContent = JSON.stringify(data);
    document.body.appendChild(row);
  };
  </script>#{frames.join}
HTML
RUBY
run_browser standalone
ruby -rjson -rcgi -e '
  reports = File.read(ARGV[0]).scan(%r{<pre>(.*?)</pre>}).flatten.map { |s| JSON.parse(CGI.unescapeHTML(s)) }
  abort("[Browser check] standalone scripts failed: #{reports.inspect}") unless
    reports.map { |r| r.fetch("id") }.sort == (0..5).to_a &&
    reports.all? { |r| r.fetch("valid") && r.fetch("errors").empty? }
  puts "standalone-js-ok 5"
  puts "ordered-js-ok 5"
' "$tmp/result.html"

# File integrity alone cannot establish that the current rendering matches.
ruby -rjson -rdigest -e '
  baseline=JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("visualBaseline")
  png=File.binread(baseline.fetch("reference"))
  abort("Visual baseline mismatch") unless png.start_with?("\x89PNG\r\n\x1a\n".b) &&
    png.bytesize==baseline.fetch("bytes") && Digest::SHA256.hexdigest(png)==baseline.fetch("sha256") &&
    png.byteslice(16,8).unpack("NN")==[baseline.fetch("width"),baseline.fetch("height")]
  puts "visual-file-ok #{baseline.fetch("sha256")}"
'
# Render all public names, including aliases and icons absent from the sample.
# Isolated SVG images cannot run scripts. Record per-file counts on request.
ruby -rjson -rbase64 -rdigest - "$tmp" <<'RUBY'
dir = ARGV.fetch(0)
files = Dir.glob("Icons/*.svg").sort
inventory = JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("assetInventory")
names = files.map { |path| File.basename(path) }
approved = inventory.fetch("iconSha256")
changed = files.select { |path| approved[File.basename(path)] != Digest::SHA256.file(path).hexdigest }
abort("[V01] icon digest mismatch: #{changed.inspect}") unless changed.empty? && approved.keys.sort == names
abort("[Icon drawing] unexpected file set") unless Digest::SHA256.hexdigest(names.join("\n")) == inventory.fetch("iconNamesSha256")
File.write(File.join(dir,"icons.json"), JSON.generate(names))
images = files.map { |path| Base64.strict_encode64(File.binread(path)) }
File.write(File.join(dir,"frame.html"), <<~HTML)
  <!doctype html><body><pre></pre><script>
  const images = #{JSON.generate(images)};
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext("2d", {willReadFrequently:true});
  const counts = images.map(() => []);
  for (const [index, data] of images.entries()) {
    const image = new Image();
    image.onload = () => {
      for (const size of [48,16]) {
        ctx.clearRect(0,0,48,48);
        ctx.drawImage(image,0,0,size,size);
        const pixels = ctx.getImageData(0,0,size,size).data;
        let drawn = 0;
        for (let i=3;i<pixels.length;i+=4) if (pixels[i]) drawn++;
        counts[index].push(drawn);
      }
    };
    image.src = "data:image/svg+xml;base64," + data;
  }
  window.onload = () => document.querySelector("pre").textContent = JSON.stringify(counts);
  </script>
HTML
RUBY
run_browser icons
ruby -rjson - "$tmp" <<'RUBY'
dir = ARGV.fetch(0)
names = JSON.parse(File.read(File.join(dir,"icons.json")))
counts = JSON.parse(File.read(File.join(dir,"result.html"))[/<pre>(.*?)<\/pre>/m,1] || "[]")
abort("[Icon drawing] incomplete results") unless counts.size == names.size
names.zip(counts).each do |name, pair|
  abort("[QA05] #{name}: expected 48px and 16px, got #{pair.inspect}") unless pair.size == 2
  [48,16].zip(pair).each do |size, count|
    abort("[Icon drawing] #{name} #{size}px: #{count} pixels") unless count.between?(1,size*size)
  end
  puts "icon #{name} #{pair.first}" if ENV["ADLAIRE_ICON_DETAILS"] == "1"
end
large, small = counts.transpose
puts "icon-drawing-ok #{names.size} pixels=#{large.min}..#{large.max}"
puts "QA05 16px #{names.size} pixels=#{small.min}..#{small.max} recognition=manual"
RUBY

render_frame() {
  printf '<!doctype html><iframe width="%s" height="%s" src="test.html%s"></iframe><script>window.onmessage=e=>{if(e.source===document.querySelector("iframe").contentWindow){const out=document.createElement("pre");out.id="results";out.textContent=JSON.stringify({report:e.data,outerViewport:innerWidth,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches,forced:matchMedia("(forced-colors: active)").matches});document.body.appendChild(out)}}</script>' "$width" "$height" "$1" >"$tmp/frame.html"
  set --
  if [ -n "${profile_dir:-}" ]; then set -- --window-size=1440,1100; fi
  if [ "$reduced" = true ]; then set -- --force-prefers-reduced-motion; fi
  if [ "$forced" = true ]; then set -- --force-high-contrast; fi
  run_browser "$width" "$@" </dev/null
}

while read -r width reduced forced height; do
  render_frame ""
  ruby -rjson -rcgi -rdigest - "$tmp/result.html" "$width" "$reduced" "$forced" "$tmp/observed" <<'RUBY'
    payloads=File.read(ARGV[0]).scan(/<pre id="results">(.*?)<\/pre>/m).flatten
    abort("[Browser check] expected one report") unless payloads.size == 1
    result=JSON.parse(CGI.unescapeHTML(payloads.first))
    data=result.fetch("report")
    %w[reduced forced].each_with_index do |setting, i|
      expected = ARGV.fetch(2 + i) == "true"
      abort("[Browser check] #{setting} mismatch in frame at #{ARGV[1]}px") unless
        data.fetch(setting) == expected && result.fetch(setting) == expected
    end
    abort("[Browser check] expected #{ARGV[1]}px, got #{data.fetch("width").inspect}") unless
      data.fetch("width").eql?(Integer(ARGV[1]))
    contract = JSON.parse(File.read("Tools/check/adlaire-design-contracts.json"))
    procedure = contract.fetch("visualBaseline").fetch("procedure")
    def verify_display(data, procedure)
      capture = data["capture"]
      abort("[D08] missing or invalid capture") unless capture.is_a?(Hash)
      required = procedure.fetch("initialState").merge(
        "width" => procedure.fetch("viewportWidth"), "height" => procedure.fetch("viewportHeight")
      )
      # A missing notification also breaks the visual order. Report both,
      # independently of the order of the keys in the JSON contract.
      problems = []
      required.each do |field, expected|
        if !capture.key?(field)
          problems << "missing #{field}"
        elsif !capture[field].eql?(expected)
          problems << "#{field}: expected #{expected.inspect}, got #{capture[field].inspect}"
        end
      end
      abort("[D08 V03 V04 V05] #{problems.join("; ")}") unless problems.empty?
      client = capture["clientWidth"]
      abort("[D08] invalid clientWidth: #{client.inspect}") unless
        client.is_a?(Integer) && client.between?(1, capture["width"])
      abort("[D08] scrollbarWidth inconsistent with clientWidth") unless
        capture["scrollbarWidth"].eql?(capture["width"] - client)
      abort("[D08] missing or empty font") unless capture["font"].is_a?(String) && !capture["font"].strip.empty?
      previous = 0
      %w[heroBottom navTop productTop].each do |field|
        position = capture[field]
        abort("[D08] invalid or out-of-order #{field}: #{position.inspect}") unless
          position.is_a?(Numeric) && position.finite? && position > 0 && position >= previous
        previous = position
      end
      capture
    end
    capture = verify_display(data, procedure) if data.fetch("width") == procedure.fetch("viewportWidth")
    abort("[QA08] #{ARGV[1]}px expected no browser failures, got #{data.fetch("errors").inspect}") unless data.fetch("errors").empty?
    puts "QA01 QA05 #{ARGV[1]}px #{data.fetch("observations").to_json}" if %w[375 1024 1440].include?(ARGV[1])
    # Derive expectations independently from the declaration and reviewed assignments.
    coverage = contract.fetch("contractCoverage")
    source = File.read("TypeScript/UI/interaction-contracts.ts")
    expected = source.scan(/^\s*hook:\s*"([^"]+)"/).flatten
    individual = coverage.fetch("individualInteractionHooks")
    abort("[Browser check] invalid hook inventory") unless
      expected.size >= coverage.fetch("minimumInteractionContractCount") && expected.uniq == expected &&
      individual.uniq == individual && (individual - expected).empty?
    def exact(data, key, expected)
      actual = data.fetch(key)
      unless actual.is_a?(Array) && actual.sort == expected.sort
        abort("[Browser check] #{key} mismatch, expected #{expected.size}, got #{actual.inspect}")
      end
      actual
    end
    measured = exact(data, "measured", expected)
    untested = exact(data, "untested", [])
    states = exact(data, "stateChecks", expected - individual)
    exact(data, "individualChecks", individual)
    names = data.fetch("gridNames")
    abort("[Browser check] incorrect grid identity") unless
      names.uniq == names && names.size == data.fetch("gridCount") &&
      Digest::SHA256.hexdigest(names.sort.join("\n")) == coverage.fetch("testedGridNamesSha256")
    File.open(ARGV.fetch(4), "a") { |file| file.puts data.values_at("width", "reduced", "forced").join(" ") }
    puts "individual #{ARGV[1]} #{individual.sort.join(",")}"
    puts "states #{ARGV[1]} #{states.join(",")}"
    if capture
      puts "visual-display observed=#{capture.to_json} comparison=manual"
      # The CSS family list and the visual viewport scale do not identify the
      # actual fonts, browser page zoom or environment of an earlier screenshot.
      puts "V09 保存画像 #{contract.fetch("visualBaseline").fetch("sha256")} の撮影時 SHA・実フォント・ページ倍率・撮影範囲・初期状態は未照合。目視判定は保留。"
      puts "events #{measured.join(",")} remaining #{untested.join(",")}"
    end
    puts "browser-ok #{ARGV[1]}px elements=#{data.fetch("layoutCount")} grids=#{data.fetch("gridCount")} events=#{measured.size} remaining=#{untested.size} reduced-motion=#{result.fetch("reduced")} forced-colors=#{result.fetch("forced")}"
RUBY
done <"$tmp/viewports"

viewport_plan "$tmp/observed"

# QA05: compare both color modes separately from the ten reference reports.
height=1440
reduced=false
for width in 375 1024 1440; do
  for forced in false true; do
    render_frame "#calendar"
    cp "$tmp/result.html" "$tmp/calendar-$forced.html"
  done
  ruby -rjson -rcgi - "$tmp" "$width" <<'RUBY'
width = Integer(ARGV[1])
normal, forced = [false, true].map do |mode|
  label = "[QA05] calendar #{width}px forced=#{mode}"
  page = File.read(File.join(ARGV[0], "calendar-#{mode}.html"))
  rows = page.scan(/<pre id="results">(.*?)<\/pre>/m).flatten
  abort("#{label} expected one report, got #{rows.size}") unless rows.size == 1
  frame = JSON.parse(CGI.unescapeHTML(rows.first))
  data = frame.fetch("report")
  abort("#{label} unexpected report: #{frame.inspect}") unless
    frame.fetch("forced") == mode && data.values_at("width", "forced", "errors") == [width, mode, []]
  sizes = data.fetch("dimensions")
  abort("#{label} invalid day sizes: #{sizes.inspect}") unless sizes.size == 7 &&
    sizes.all? { |pair| pair.size == 2 && pair.all? { |n| n.is_a?(Numeric) && n.positive? } }
  sizes
end
abort("[QA05] #{width}px day sizes changed: #{normal.inspect} vs #{forced.inspect}") unless normal == forced
puts "calendar-ok #{width}px normal+forced days=#{normal.size}"
RUBY
done

# V08: compare modes at the same dimensions separately from the ten contracted reports.
operation_checks() {
  kind=$1
  while read -r width height reduced forced; do
    render_frame "#operation"
    ruby -rjson -rcgi - "$tmp/result.html" "$width" "$height" "$reduced" "$forced" "$kind" <<'RUBY'
records = File.read(ARGV[0]).scan(/<pre id="results">(.*?)<\/pre>/m).flatten
abort("[V08] expected one operation report, got #{records.size}") unless records.size == 1
result = JSON.parse(CGI.unescapeHTML(records.first))
report = result.fetch("report")
expected = [ARGV[1].to_i, ARGV[2].to_i, ARGV[3]=="true", ARGV[4]=="true"]
point = report.fetch("point")
abort("[V08] expected #{expected.inspect} with decrement and reverse focus, got #{result.inspect}") unless
  report.values_at("width","height","reduced","forced").eql?(expected) &&
  result.values_at("reduced","forced") == expected.last(2) && report.fetch("errors") == [] &&
  point.fetch("client").between?(1,expected.first) && point.fetch("hit") == "decrement" && point.fetch("focus") == "sample-tab-overview"
puts "#{ARGV.fetch(5)}-ok #{expected.join(" ")} client=#{point["client"]} hit=#{point["hit"]} focus=#{point["focus"]}"
RUBY
  done
}
operation_checks operation <<'PLAN'
768 1440 false false
768 1440 true false
1024 1440 false false
1024 1440 false true
320 568 false false
667 375 false false
1025 1440 false false
PLAN

# QA04: account for each edge separately from the contracted viewport plan.
operation_checks boundary <<'PLAN'
479 1440 false false
480 1440 false false
481 1440 false false
767 1440 false false
768 1440 false false
769 1440 false false
1023 1440 false false
1024 1440 false false
1025 1440 false false
PLAN

# QA01: Chromium page zoom uses a separate disposable profile for each
# setting. Verify actual top-level viewport scaling before accepting results.
width=375
height=1440
reduced=false
forced=false
for multiplier in 1 2; do
  profile_dir="$tmp/zoom-$multiplier"
  mkdir -p "$profile_dir/Default"
  ruby -rjson -e '
    level = Math.log(Integer(ARGV[0])) / Math.log(1.2)
    puts JSON.generate(partition: {default_zoom_level: {x: level}})
  ' "$multiplier" >"$profile_dir/Default/Preferences"
  render_frame "#page-zoom"
  cp "$tmp/result.html" "$tmp/zoom-$multiplier.html"
done
ruby -rjson -rcgi - "$tmp" <<'RUBY'
widths = [1,2].map do |scale|
  rows = File.read(File.join(ARGV.first, "zoom-#{scale}.html")).scan(/<pre id="results">(.*?)<\/pre>/m).flatten
  abort("[QA01] expected one page zoom report, got #{rows.size}") unless rows.size == 1
  frame = JSON.parse(CGI.unescapeHTML(rows.first))
  data = frame.fetch("report").merge("outerViewport" => frame.fetch("outerViewport"))
  abort("[QA01] expected #{scale}x, unchanged text settings and no errors, got #{data.inspect}") unless
    data.values_at("device","visual","width","errors") == [scale,1,375,[]] &&
    data.fetch("parts").map { |part| part.fetch("font") } == ["16px"] * 3
  puts "page-zoom-ok #{scale}x #{data.to_json}"
  data.fetch("outerViewport")
end
abort("[QA01] expected a halved top-level viewport, got #{widths.inspect}") unless
  widths.min > 0 && (widths[0] - 2 * widths[1]).abs <= 2
RUBY

final_state=$(sh Tools/check/generate.sh --inspect-contract)
if [ "$initial_state" != "$final_state" ]; then
  echo "[V02] Repository inputs changed during browser validation. Expected $initial_state, got $final_state." >&2
  exit 1
fi
