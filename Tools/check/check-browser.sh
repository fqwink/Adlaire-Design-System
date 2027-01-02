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

# Run separately from D08. Use a fresh profile and an anonymous pipe so
# platform font queries cannot attach to an existing browser session.
if [ "$#" -gt 0 ]; then
  if [ "$#" -ne 2 ] || [ "$1" != --typography ]; then
    echo "usage: sh Tools/check/check-browser.sh [--typography Work/typography-XXXXXXXX/fonts]" >&2
    exit 1
  fi
  generation=$(sh Tools/check/generate.sh --check-trial "${2%/fonts}")
  image=${initial_state% *}
  "$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace:ro" -w /workspace "$image" \
    eval --no-npm 'import {proofRuns,renderProofLine} from "./TypeScript/Typography/index.ts"; console.log("(()=>{const proofRuns=("+proofRuns.toString()+");return ("+renderProofLine.toString()+")})()")' > "$tmp/proof-runs.js"
  result=0
  ruby -rjson -rdigest -rtimeout -ruri -rtmpdir - "$browser" "$tmp" "$2" "$initial_state" "$generation" <<'RUBY' || result=$?
browser, tmp, dir = ARGV
proof_runs = File.read(File.join(tmp, "proof-runs.js"))
$stdout.sync = true
abort("[TF15] expected a saved trial") unless dir.match?(%r{\AWork/typography-[a-zA-Z0-9]{8}/fonts\z}) &&
  File.realpath(dir) == File.expand_path(dir)
inventory = JSON.parse(File.read("Tools/check/adlaire-design-contracts.json")).fetch("assetInventory").fetch("typography")
fonts = inventory.fetch("trialFonts")
rows = File.readlines("Docs/Master_Spec", chomp: true).grep(/^\| \d+ \| U\+/)
abort("[TF15] wrong ledger") unless Digest::SHA256.hexdigest(rows.join("\n")) == inventory.fetch("ledgerSha256")
pairs = rows.map { |row| row.split(" | ")[1].delete_prefix("U+").hex.chr("UTF-8") }
  .select { |char| char.unicode_normalize(:nfd).length == 2 }
names = %w[Sans-400 Round-400 Serif-400 Mono-400 Display-800].map { |face| "Adlaire#{face}.ttf" }
abort("[TF15] expected 305 pairs and five fonts") unless pairs.size == 305 &&
  fonts.map { |f| f.fetch("filename") } == names && Dir.children(dir).sort == names.sort
fonts.each do |record|
  name, size, hash = record.values_at("filename", "bytes", "sha256")
  path = File.join(dir, name)
  abort("[TF15] invalid font #{name}") unless File.lstat(path).file? && File.lstat(path).nlink == 1
  data = File.binread(path)
  abort("[TF15] changed #{name}") unless data.bytesize == size && Digest::SHA256.hexdigest(data) == hash
  File.binwrite(File.join(tmp, name), data)
end
File.write(File.join(tmp,"frame.html"), "<!doctype html><meta charset=utf-8><body></body>")
sample = "AV To Wa |éééé|がパ|議機響鬱≠がパé。"
lines = {"original" => sample}
{"eeee"=>"eeee","accent1"=>"éeee","accent2"=>"eéee","accent4"=>"eeeé"}.each do |key,word|
  lines[key] = sample.sub("éééé",word)
end
lines["spaces"] = sample.tr("|"," ")
lines["slashes"] = sample.tr("|","/")
lines.transform_values! { |line| line * 2 }
abort("[TF06] incomplete line controls") unless lines.values.uniq.size == 7
lines.merge!(lines.transform_keys { |k| "brackets-"+k }.transform_values { |line|
  line.gsub("議機響鬱≠","「議機響鬱」、≠")
})
marks = inventory.fetch("markDonors").keys.map { |code| code.hex.chr("UTF-8") }
sizes,widths,zooms = inventory.fetch("assessment").values_at("sizes","widths","zoomPercent")
abort("[TF06] incomplete trial plan") unless lines.values.uniq.size == 14 && marks.uniq.size == 19 &&
  sizes == [12,14,16,24,48] && widths.uniq.size == 15 && ([120,320]-widths).empty? &&
  zooms == [100,125,150,200,400]
extended = {
  "triple" => "前『「（A）」』末",
  "cjk-single" => "前「漢」後『字』",
  "cjk-double" => "前「『が』」末【パ】",
  "cjk-nfd" => "前「『か\u3099』」末【ハ\u309a】",
  "nested-space" => "「『A』」 「『B』」",
  "punct-tail" => "文「é」。次『A』、末",
  "number-triple" => "【〔〈1〉〕】　【〔〈2〉〕】",
  "mixed-single" => "前「『É』」末（漢）「あ」",
  "paired-one" => "前「Á」末『A』  後",
  "number-stop" => "議機  12。34、56。末",
  "end-close" => "/éééé」末  |éééé。次",
  "open-space" => "『é』 「Ȧ」 〈Å〉",
  "boundary" => "前 「A」末 『á』末",
  "slash-stop" => "A/é。末|é、後  ",
  "double-close" => "前「『Á』」末「『é』」",
  "ideographic-space" => "A /éééé　後 |ȧÁ　末",
  "latin-plain" => "éééé  éééé A がパ  úÀÈÉȧ",
  "latin-space" => "前 |éééé 後 /éééé 末",
  "accents" => "áéíóú  ȧÁȦ  ÓȮ",
  "mixed" => "議機 「ÁȦ」『éééé』 がパ",
  "symbols" => "㋓㋥㋷ ①③⑤ ⑮⑱⑲",
  "punct" => "前［「議機」］末〈『響鬱』〉",
  "word-tail" => "éééé/éééé。 末",
  "trailing" => "aȧÁȦÓȮ  ǏİĬ  ",
  "latin-collision" => "/ÌÍİ/ /ĺḡȯ/",
  "circled" => "①③⑤ ⑮⑱⑲ ㋓㋥㋷",
  "adjacent" => "AV  é　　かが  末",
  "tabs" => "A\té\t議機",
  "break" => "前がパ\n次é  A",
  "quotes" => "「「議機」」「響鬱」。",
  "clusters" => "「『がパ』」  /é/が/",
  "separators" => "A/\u0301é|\u0301が  A　A",
  "angles" => "〈《議機》〉〔［がパ］〕",
  "ring" => "uů /u\u030A/ uů",
  "kana" => "エコヨ ニユロ　 がパ",
  "edge-spaces" => "  A　B  ",
  "url" => "https://example.org/"+("Adlaire0123/"*4)+"é",
}
abort("[TF06] duplicate or missing proof inputs") unless
  extended.size == 37 && (lines.keys + extended.keys).uniq.size == 51 &&
  (lines.values + extended.values).uniq.size == 51
failed = 0
pixel_failures = 0
compact_failures = 0
abort("[TF06] invalid Work directory") if File.symlink?("Work")
report_dir = Dir.mktmpdir("layout-", "Work")
puts "layout-report #{report_dir}"
# Keep the identity from the open descriptor. A final hash alone cannot
# distinguish a replaced file containing the same bytes.
def report_identity(stat)
  # macOS can attach provenance after close and change ctime without
  # changing the content. Verify the bytes and the modification time.
  [stat.dev, stat.ino, stat.size, stat.mtime]
end

def verify_reports(dir, records)
  abort("[TF06] report directory changed") unless File.realpath(dir) == File.expand_path(dir) &&
    Dir.children(dir).sort == records.keys.sort
  records.each do |name,(identity,sha)|
    path = File.join(dir,name)
    stat = File.lstat(path)
    abort("[TF06] saved report changed #{name}") unless stat.file? && stat.nlink == 1 &&
      report_identity(stat) == identity && Digest::SHA256.file(path).hexdigest == sha &&
      report_identity(File.lstat(path)) == identity
  end
end

reports = {}
def seal_report(records, io, sha)
  io.fsync
  name = File.basename(io.path)
  abort("[TF06] repeated report #{name}") if records.key?(name)
  records[name] = [report_identity(io.stat),sha]
end

details_path = File.join(report_dir, "Layout.md")
details = File.open(details_path, "wx")
hash = Digest::SHA256.new
write = lambda do |line|
  bytes = line + "\n"
  hash.update(bytes)
  details.write(bytes)
end
write.call("# Adlaire-Design-System 組版検査\n")
write.call("検査入力 #{ARGV.fetch(3)}")
metadata = File.readlines(File.join(File.dirname(dir),"Generation.md"),chomp:true).grep(/^対象コミット /)
abort("[TF04] missing candidate identity") unless metadata.size == 1
metadata << "生成記録 SHA-256 #{ARGV.fetch(4)}"
metadata << "測定環境 #{RUBY_PLATFORM} / #{File.basename(browser)}"
metadata << "区分 組版再試験。正式検収は別途照合"
metadata.each { |line| write.call(line) }
write.call("比較元 #{dir}")
fonts.each { |f| write.call("- #{f['filename']} SHA-256 #{f['sha256']}") }
write.call("\n矩形差は先頭の番号、文字、両矩形、最初の行差の番号、以降の全差。行差なしは -1。各表現は横超過 px、行頭句読点、行頭閉じ括弧、行末開き括弧。左右端は合成形・分解形の順。選択結果は原文と異なる場合だけ保存する。")
write.call("\n| 測定 ID | 矩形差 | 合成形 | 分解形 | 組版 | 左右超過 px | 選択差 | 判定 |\n| --- | --- | --- | --- | --- | --- | --- | --- |")
selections = Hash.new(0)
mark_rows = ["# 連続する結合記号", "", "検査入力 #{ARGV.fetch(3)}", "",
  *metadata, "", "| 書体 | 倍率 | px | 記号 | 単独と連続が同形 | q 付きで同形 |","| --- | --- | --- | --- | --- | --- |"]
controls = %w[collapse ungrouped unadjusted unpadded]
comparisons = ["# 組版の比較実験", "", "検査入力 #{ARGV.fetch(3)}", "",
  *metadata, "", "比較元 [通常表示と試作の記録](Layout.md)。各行は compact から指定した調整だけを外した結果。選択差は両表現での不一致数。", "",
  "| 測定 ID | 矩形差 | 合成形 | 分解形 | 選択差 | 左右超過 px | 選択差の文字列 |", "| --- | --- | --- | --- | --- | --- | --- |"]
groups = Hash.new { |h,k| h[k]=Array.new(5,0) }
planned = Hash.new(0)
additional = ["# 原文保持の比較", "", "検査入力 #{ARGV.fetch(3)}", "", *metadata, "", "| 測定 ID | 矩形差 | 合成形 | 分解形 | 左右超過 | 選択差 | 判定 |", "| --- | --- | --- | --- | --- | --- | --- |"]
versions = []
ink_rows = ["# 約物の画素比較", "", "検査入力 #{ARGV.fetch(3)}", "", *metadata, "",
  "各書記素を Range の左端に合わせて Canvas に個別描画し、同じ行の隣接する2字の不透明度がともに128以上の画素を数えた。座標は CSS px。", "",
  "| 測定 ID | 表現 | 隣接位置と重複画素数 | 合計 |", "| --- | --- | --- | ---: |"]
ink_count = ink_issues = 0
additional_count = additional_issues = 0
measured = 0
zooms.each do |percent|
  totals = Hash.new { |h,k| h[k] = Array.new(7,0) }
  profile = File.join(tmp,"trial-#{percent}")
  Dir.mkdir(profile)
  Dir.mkdir(File.join(profile,"Default"))
  level = Math.log(percent/100.0) / Math.log(1.2)
  File.write(File.join(profile,"Default","Preferences"), JSON.generate(partition: {default_zoom_level: {x: level}}))
  reader, output = IO.pipe
  input, writer = IO.pipe
  pid = Process.spawn(browser, "--headless", "--disable-gpu", "--disable-background-networking",
    "--no-first-run", "--disable-sync", "--remote-debugging-pipe", "--user-data-dir=#{profile}",
    "about:blank", 3 => input, 4 => output, pgroup: true)
  input.close
  output.close
  serial = 0
  session = nil
  call = lambda do |method, params = {}|
    message = {id: serial += 1, method: method, params: params}
    message[:sessionId] = session if session
    writer.write(JSON.generate(message) + "\0")
    loop do
      event = JSON.parse(reader.readline("\0").chop)
      next unless event["id"] == serial
      abort("[TF15] #{method}: #{event['error']}") if event["error"]
      break event.fetch("result")
    end
  end
  begin
    Timeout.timeout(420) do
      product = call.call("Browser.getVersion").fetch("product")
      puts "trial-browser #{product}"
      versions << "倍率 #{percent}%   #{product}"

      target = call.call("Target.createTarget", url: "about:blank")
      session = call.call("Target.attachToTarget", target.merge(flatten: true)).fetch("sessionId")
      call.call("Page.enable")
      call.call("DOM.enable")
      call.call("CSS.enable")
      evaluate = lambda do |script|
        r = call.call("Runtime.evaluate", expression: script, awaitPromise: true, returnByValue: true)
        abort("[TF15] #{r['exceptionDetails']}") if r["exceptionDetails"]
        r.fetch("result").fetch("value")
      end
      navigate = lambda do |file|
        url = "file://" + URI::DEFAULT_PARSER.escape(File.expand_path(file))
        response = call.call("Page.navigate", url: url)
        abort("[TF15] navigation failed") if response["errorText"]
        sleep 0.05 until evaluate.call("location.href === #{url.to_json} && document.readyState === 'complete'")
      end
      call.call("Emulation.setDeviceMetricsOverride", width: 1440, height: 1440, deviceScaleFactor: 1, mobile: false)
      navigate.call("Samples/design/index.html")
      evaluate.call('document.fonts.ready.then(()=>true)')
      root = call.call("DOM.getDocument").fetch("root").fetch("nodeId")
      heading = call.call("DOM.querySelector", nodeId: root, selector: ".sample-hero h1").fetch("nodeId")
      used = call.call("CSS.getPlatformFontsForNode", nodeId: heading).fetch("fonts")
      abort("[D08] missing current heading fonts") if used.empty?
      puts "current-heading #{used.to_json} comparison=manual"
      navigate.call(File.join(tmp,"frame.html"))
      scale, visual, width = evaluate.call("[devicePixelRatio,visualViewport.scale,innerWidth]")
      puts "trial-zoom #{percent} #{scale} #{visual} #{width}"
      abort("[TF17] incorrect zoom") unless (scale*100-percent).abs < 0.01 && visual == 1 &&
        (width*scale-1440).abs < 1
      fonts.each_with_index do |font,index|
        name = font.fetch("filename")
        ps = name.sub("-400.ttf", "-Regular").sub("-800.ttf", "-ExtraBold")
        modes = %w[normal anywhere group short compact]
        modes << "system" if index.zero?
        result = evaluate.call(<<~JS)
          (async () => {
            const font = new FontFace("#{ps}",'url("./#{name}")');
            document.fonts.add(await font.load());
            const pairs = #{JSON.generate(pairs)};
            const canvas = document.createElement("canvas");
            canvas.width = 600; canvas.height = 96;
            const ctx = canvas.getContext("2d",{willReadFrequently:true});
            document.body.replaceChildren();
            const segmenter = new Intl.Segmenter("ja",{granularity:"grapheme"});
            const renderProofLine = (#{proof_runs});
            const lines = Object.entries(#{lines.to_json});
            const extra = Object.entries(#{extended.to_json});
            const extensions = [], inkPairs = [];
            // Origin and baseline stay fixed across both masks. Work in CSS
            // pixels, preserving the fractional x origin used by the Range.
            const measureInk = (result) => {
              const pairs = [];
              for (let j=1;j<result.length;j++) {
                const left=result[j-1], right=result[j];
                if(left.rect[1]!==right.rect[1] ||
                  !/[「」、。]/u.test(left.segment+right.segment)) continue;
                const mask = p => {
                  ctx.clearRect(0,0,192,96);
                  ctx.save();
                  ctx.translate(32+p.rect[0]-Math.floor(left.rect[0]),64);
                  ctx.scale(p.scale,1);
                  ctx.fillText(p.segment,0,0);
                  ctx.restore();
                  const data=ctx.getImageData(0,0,192,96).data;
                  if (!data.some(Boolean)) throw Error("empty ink "+p.segment);
                  return data;
                };
                const a=mask(left), b=mask(right);
                let common=0;
                for(let i=3;i<a.length;i+=4) if(a[i]>=128 && b[i]>=128) common++;
                pairs.push([j-1,common]);
              }
              if (!pairs.length) throw Error("missing punctuation");
              return pairs;
            };
            const observations = [], issues = [], probes = [], repeated = [];
            let blank = 0, pixelsChanged = 0, mono = 0, markBlank = 0;
            for (const px of #{sizes.to_json}) {
              ctx.font = px+'px #{ps}';
              const span = document.createElement("div");
              span.style.font = ctx.font;
              span.textContent = pairs.join("") + pairs.join("").normalize("NFD") +
                "議機響鬱AVToWa|/e。未末口日田目「」、q１２３1,024.50" + #{marks.to_json}.join("") +
                lines.map(([,line])=>line+line.normalize("NFD")).join("") +
                extra.map(([,line])=>line+line.normalize("NFD")).join("").replaceAll(String.fromCharCode(9),"").replaceAll(String.fromCharCode(10),"");
              // The specimen used to check fallback must not change the
              // origin of the boxes we measure below it.
              span.style.position = "absolute";
              span.style.top = "0";
              document.body.append(span);
              const control = document.createElement("div");
              control.style.position = "absolute"; control.style.font = ctx.font; control.textContent = "한"; document.body.append(control);
              const measure = text => ctx.measureText(text).width;
              const pixels = value => {
                ctx.clearRect(0,0,600,96);
                ctx.fillText(value,64,64);
                return ctx.getImageData(0,0,600,96).data;
              };
              const checkPixels = text => {
                const a = pixels(text), b = pixels(text.normalize("NFD"));
                if (!a.some(Boolean) || !b.some(Boolean)) { blank++; issues.push([px,text,"blank"]); }
                else if (a.some((v,i)=>v!==b[i])) { pixelsChanged++; issues.push([px,text,"pixels"]); }
              };
              for (const c of pairs) {
                if (measure(c) !== measure(c.normalize("NFD"))) throw Error("advance "+c+" "+px);
                checkPixels(c);
              }
              for (const text of ["議機響鬱","AV To Wa","未末口日田目","がパé≠","|éééé|","|がパ|"]) checkPixels(text);
              for (const mark of #{marks.to_json}) {
                const base = pixels("q");
                const samples = [mark,mark+mark,"q"+mark,"q"+mark+mark];
                const images = samples.map(pixels);
                for (const [i,text] of samples.entries()) {
                  const ink = images[i];
                  if (!ink.some(Boolean)) { markBlank++; issues.push([px,text,"mark"]); }
                  else if (text.startsWith("q") && ink.every((v,i)=>v===base[i])) issues.push([px,text,"missing mark"]);
                }
                const same = i => images[i].every((v,j)=>v===images[i+1][j]);
                repeated.push([px,mark.codePointAt(0),same(0),same(2)]);
              }
              if ("#{ps}"==="AdlaireMono-Regular") {
                const table = document.createElement("div");
                table.style.cssText="white-space:pre;tab-size:8";
                table.style.font=ctx.font;
                document.body.append(table);
                const values = ["1,024.5","-8","+17","-0.5","123","0.025"];
                const starts = ["001","１２３","é00","é00","が0","が0"].map((label,i)=>{
                  const row=document.createElement("div");
                  row.textContent=label+String.fromCharCode(9);
                  const value=document.createElement("span");
                  value.textContent=values[i];
                  const next=document.createElement("span");
                  next.textContent=i===0?"1,024.50":values[values.length-1-i];
                  row.append(value,String.fromCharCode(9),next); table.append(row);
                  return [value,next].map(cell=>cell.getBoundingClientRect().x);
                });
                if(starts.some(row=>row.some((x,i)=>x!==starts[0][i]))) { mono++; issues.push([px,starts,"mono"]); }
                table.remove();
              }
              const controls = #{controls.to_json};
              for (const width of #{widths.to_json}) for (const mode of [...#{modes.to_json}, ...controls,"proof"]) {
                const trial = mode === "proof";
                const probe = controls.includes(mode);
                const compact = mode === "compact" || probe;
                const positions = text => {
                  const {box,nodes} = trial ? renderProofLine(document,text,width,px,segmenter) :
                    { box:document.createElement("div"),nodes:[] };
                  if (!trial) {
                    box.style.width = width+"px";
                    if (compact && mode !== "collapse") box.style.whiteSpace = "break-spaces";
                    // Reserve two 1/64 px layout units for fractional advances.
                    // Keep all available space when only 2 or 3 em fit.
                    if (compact && mode !== "unpadded" && width > 3*px) {
                      box.style.boxSizing = "border-box";
                      box.style.paddingRight = ".03125px";
                    }
                    if (compact || ["group","short"].includes(mode)) box.style.overflowWrap = "anywhere";
                    if (mode === "anywhere") box.style.lineBreak = mode;
                    const add = (parent,part) => {
                      const node=document.createTextNode(part);
                      nodes.push(node); parent.append(node);
                    };
                    const word = part => {
                      const span = document.createElement("span");
                      span.style.cssText = "display:inline-block;max-width:100%;line-break:anywhere";
                      add(span,part); box.append(span);
                    };
                    const group = units => {
                      const span=document.createElement("span");
                      span.style.whiteSpace="nowrap";
                      add(span,units[0]);
                      ["margin-left:-.125em;letter-spacing:-.375em","letter-spacing:-.5em"].forEach((style,j)=>{
                        const punct=document.createElement("span");
                        punct.style.cssText=style;
                        add(punct,units[j+1]); span.append(punct);
                      });
                      box.append(span);
                    };
                    const chunks = mode === "short" || (compact && mode !== "ungrouped") ? text.split(/([|/][^ |/。、「」]+(?=[|/]))/) :
                      mode === "group" ? text.split(/([|/][^|/]+(?=[|/]))/) : [text];
                    chunks.forEach((part,i) => {
                      if (i % 2) word(part);
                      else if (compact && mode !== "unadjusted" && width<3*px) {
                        const units = Array.from(segmenter.segment(part),s=>s.segment);
                        let start=0;
                        for (let j=1;j+1<units.length;j++) {
                          if (!"」』）】".includes(units[j]) || !"、。".includes(units[j+1])) continue;
                          add(box,units.slice(start,j-1).join(""));
                          group(units.slice(j-1,j+2));
                          j+=2; start=j;
                        }
                        add(box,units.slice(start).join(""));
                      } else add(box,part);
                    });
                  }
                  box.style.font = mode === "system" ? px+"px sans-serif" : ctx.font;
                  if (box.textContent !== text) throw Error("modified input");
                  document.body.append(box);
                  const range = new Range(), result = [];
                  for (const node of nodes) {
                    for (const {index,segment} of segmenter.segment(node.data)) {
                      range.setStart(node,index); range.setEnd(node,index+segment.length);
                      const rect = range.getBoundingClientRect();
                      const scale = trial && node.parentElement.style.transform
                        ? new DOMMatrixReadOnly(getComputedStyle(node.parentElement).transform).a : 1;
                      result.push({segment,rect:[rect.x,rect.y,rect.width],scale});
                    }
                  }
                  range.selectNodeContents(box);
                  if (box.textContent !== text || range.toString()!==text) throw Error("modified selection");
                  // A DOM Range retains spaces that a visible selection can collapse.
                  const selection = window.getSelection();
                  selection.removeAllRanges();
                  selection.addRange(range);
                  const selected = selection.toString();
                  selection.removeAllRanges();
                  const bounds = box.getBoundingClientRect();
                  const starts = (p,i) => i>0 && p.rect[1]>result[i-1].rect[1];
                  const edges = [0,0];
                  for (const {rect:[x,,w]} of result) {
                    edges[0]=Math.max(edges[0],bounds.left-x);
                    edges[1]=Math.max(edges[1],x+w-bounds.right);
                  }
                  const errors = [
                    Math.max(...edges,box.scrollWidth-width),
                    result.some((p,i)=>"。、，．".includes(p.segment) && starts(p,i)),
                    result.some((p,i)=>"」』）】〉》〕］".includes(p.segment) && starts(p,i)),
                    result.some((p,i)=>"「『（【〈《〔［".includes(p.segment) && i+1<result.length && result[i+1].rect[1]>p.rect[1])
                  ];
                  box.remove();
                  return [result,errors,edges,selected===text ? null : selected];
                };
                for (const [key,line] of trial ? [...lines,...extra] : lines) {
                  const [a,ea,xa,sa] = positions(line), [b,eb,xb,sb] = positions(line.normalize("NFD"));
                  if (!a.length || a.length !== b.length ||
                      a.some((p,i) => p.segment.normalize("NFD") !== b[i].segment)) {
                    throw Error("grapheme mismatch "+key);
                  }
                  if (trial && px===48 && width<3*px &&
                      (key==="quotes" || key==="brackets-original")) {
                    inkPairs.push([width,key,measureInk(a),measureInk(b)]);
                  }
                  const diff = [];
                  a.forEach((p,i) => {
                    if (p.rect.some((v,j)=>v!==b[i].rect[j])) diff.push([i,p.segment,p.rect,b[i].rect]);
                  });
                  const detail = diff.length ? [...diff[0],
                    a.findIndex((p,i) => p.rect[1]!==b[i].rect[1]),diff.slice(1)] : null;
                  const data = [key,px,width,mode,detail,ea,eb,[xa,xb],[sa,sb]];
                  (trial ? extensions : probe ? probes : observations).push(data);
                }
              }
            }
            return [observations,issues,blank,pixelsChanged,markBlank,mono,probes,repeated,extensions,inkPairs];
          })()
      JS
        root = call.call("DOM.getDocument").fetch("root").fetch("nodeId")
        ids = call.call("DOM.querySelectorAll", nodeId: root, selector: "body > div").fetch("nodeIds")
        result, issues, blank, changed, mark_blank, mono, probes, repeated, extensions, ink = result
        abort("[TF09] incomplete ink comparison") unless
          ink.map { |row| row.take(2) } == widths.select { |w| w < 144 }.product(%w[brackets-original quotes])
        ink.each do |width,key,a,b|
          abort("[TF09] mismatched ink pairs") unless a == b && !a.empty?
          [a,b].zip(%w[合成形 分解形]).each do |pairs,form|
            id = "%s.048.%03d.%03d.%s.proof" % [name.delete_suffix(".ttf"),width,percent,key]
            count = pairs.sum(&:last)
            ink_rows << "| #{id} | #{form} | #{pairs.to_json} | #{count} |"
            ink_count += 1
            ink_issues += 1 if count > 0
          end
        end
        abort("[TF07] incomplete mark comparison") unless repeated.map { |r| r.take(2) } == sizes.product(marks.map(&:ord))
        repeated.each do |px,code,single,base|
          mark_rows << "| #{ps} | #{percent} | #{px} | U+%04X | #{single} | #{base} |" % code
          pixel_failures += 1 if single || base
        end
        pixel_failures += issues.size
        puts "pixel-issues #{ps} #{issues.to_json}" unless issues.empty?
        plan = sizes.product(widths,modes,lines.keys)
        abort("[TF06] missing or duplicate measurements for #{ps}") unless
          result.map { |key,px,width,mode,*_| [px,width,mode,key] } == plan
        abort("[TF06] incomplete comparison") unless
          probes.map { |key,px,width,mode,*_| [px,width,mode,key] } ==
          sizes.product(widths,controls,lines.keys)
        probes.each do |key,px,width,mode,detail,a,b,edges,selected|
          lost = selected.compact.size
          id = "%s.%03d.%03d.%03d.%s.%s" % [name.delete_suffix(".ttf"),px,width,percent,key,mode]
          comparisons << "| #{id} | #{detail.to_json.gsub('|','&#124;')} | #{a.to_json} | #{b.to_json} | #{lost} | #{edges.to_json} | #{selected.to_json.gsub('|','&#124;')} |"
          counts = groups[mode]
          counts[0] += 1
          counts[1] += 1 if detail
          counts[2] += 1 if a[0] > 0 || b[0] > 0
          counts[3] += 1 if a.drop(1).any? || b.drop(1).any?
          counts[4] += lost
        end
        abort("[TF06] incomplete proof comparison") unless
          extensions.map { |key,px,width,*_| [px,width,key] } == sizes.product(widths,lines.keys+extended.keys)
        extensions.each do |key,px,width,mode,detail,a,b,edges,selected|
          mismatch = detail || [a,b].any? { |v| v[0] > 0 || v.drop(1).any? } || selected.compact.any?
          additional_count += 1
          additional_issues += 1 if mismatch
          id = "%s.%03d.%03d.%03d.%s.%s" % [name.delete_suffix(".ttf"),px,width,percent,key,mode]
          cells = [detail,a,b,edges,selected].map { |v| v.to_json.gsub("|","&#124;") }
          additional << "| #{id} | #{cells.join(' | ')} | #{mismatch ? '差あり' : '一致'} |"
        end
        by_input = Hash.new { |h,k| h[k] = [0,0] }
        result.each do |key,px,width,mode,detail,a,b,edges,selected|
          problem = [!detail.nil?] + a.zip(b).map { |x,y| [x,y].any? { |v| v && v != 0 } }
          group = key.start_with?("brackets-") ? "brackets" : "base"
          measurement = "%s.%03d.%03d.%03d.%s" % [name.delete_suffix(".ttf"),px,width,percent,key]
          measurement += "." + mode unless mode == "normal"
          lost = selected.compact.size
          selections[mode] += lost
          mismatch = problem.any? || lost > 0
          write.call("| #{measurement} | #{detail.to_json.gsub('|','&#124;')} | #{a.to_json} | #{b.to_json} | #{problem.any? ? '差あり' : '一致'} | #{edges.to_json} | #{selected.to_json.gsub('|','&#124;')} | #{mismatch ? '差あり' : '一致'} |")
          measured += 1
          if mode == "normal" && group == "base"
            planned[:total] += 1
            planned[:issues] += 1 if problem.any?
            planned[:overflow] += 1 if problem[1]
            if detail && detail[4] >= 0
              planned[:line] += 1
              planned[:both] += 1 if problem[1]
              if detail[1] == " " && detail[2][2] > 0 && detail[3][2].zero? && detail[4] == detail[0]+1
                planned[:space] += 1
              elsif detail[1] == "é" && width == 96 && px == 48
                planned[:accent] += 1
              end
            end
            counts = by_input[key]
            counts[0] += 1 if detail
            counts[1] += 1 if detail && [120,320].include?(width)
          end
          ["all",([120,320].include?(width) ? "reference" : nil)].compact.each do |range|
            row = totals[[group,mode,range]]
            row[0] += 1
            problem.each_with_index { |v,i| row[i+1] += 1 if v }
            row[6] += 1 if problem.any?
          end
          next unless mismatch
          compact_failures += 1 if mode == "compact"
          failed += 1 unless %w[system compact].include?(mode)
          # Preserve the two reference widths in full precision for regression analysis.
          if [120,320].include?(width) && mode == "normal" && group == "base"
            puts "layout-detail #{percent} #{ps} #{[key,px,width,detail,a,b].to_json}"
          end
        end
        puts "layout-counts #{percent} #{ps} #{by_input.to_json}"
        abort("[TF15] missing specimen") unless ids.size == 2 * sizes.size
        ids.each_with_index do |id,i|
          used = call.call("CSS.getPlatformFontsForNode", nodeId: id).fetch("fonts")
          abort("[TF15] missing platform data") if used.empty?
          if i.odd?
            abort("[TF15] missed fallback") unless used.all? { |f| !f["isCustomFont"] && f["glyphCount"] > 0 }
            puts "fallback #{sizes[i/2]} #{used.to_json}"
          else
            abort("[TF15] #{name}: #{used.inspect}") unless used.size == 1 && used.first["isCustomFont"] &&
              used.first["postScriptName"] == ps && used.first["glyphCount"] > 0
          end
        end
        control = result.count { |row| row[3] == "system" }
        puts "trial-font #{ps} #{font['sha256']} sizes=#{sizes.size} pairs=#{pairs.size*sizes.size} pixels=#{(pairs.size+6)*sizes.size} blank=#{blank} changed=#{changed} markBlank=#{mark_blank} mono=#{mono} wraps=#{result.size-control} control=#{control}"
      end
      session = nil
      call.call("Browser.close")
      Timeout.timeout(20) { reader.read }
    end
  ensure
    writer.close
    reader.close
    begin
      Timeout.timeout(5) { Process.wait(pid) }
    rescue Timeout::Error
      Process.kill("KILL", -pid) rescue nil
      Process.wait(pid)
    end
  end
  totals.each do |(group,mode,range),values|
    expected = 7 * (mode == "system" ? 1 : fonts.size) * sizes.size * (range == "all" ? widths.size : 2)
    abort("[TF06] incomplete #{group} #{mode}") unless values[0] == expected
    puts "measurements #{percent} #{group} #{mode} #{range} #{values.join(' ')}"
  end
  abort("[TF06] incomplete matrix") unless totals.size == 24
end
abort("[TF06] proof coverage") unless additional_count == (lines.size+extended.size)*fonts.size*sizes.size*widths.size*zooms.size
write.call("\n"+versions.join("\n"))
[mark_rows,comparisons,additional,ink_rows].each { |list| list.insert(2,*versions,"") }
abort("[TF09] ink coverage") unless ink_count == fonts.size * zooms.size * 4 * 2 * 2
ink_bytes = ink_rows.join("\n")+"\n"
ink_path = File.join(report_dir,"Ink.md")
File.open(ink_path,"wx") do |io|
  io.write(ink_bytes)
  seal_report(reports,io,Digest::SHA256.hexdigest(ink_bytes))
end
abort("[TF09] ink report changed") unless File.binread(ink_path) == ink_bytes.b
puts "proof-ink #{ink_count} overlaps=#{ink_issues}"
comparisons << "\n[約物の画素比較](Ink.md) SHA-256 #{Digest::SHA256.hexdigest(ink_bytes)}"
additional_path = File.join(report_dir,"Proof.md")
additional_bytes = additional.join("\n")+"\n"
File.open(additional_path,"wx") do |io|
  io.write(additional_bytes)
  seal_report(reports,io,Digest::SHA256.hexdigest(additional_bytes))
end
abort("[TF06] proof report changed") unless File.binread(additional_path) == additional_bytes.b
puts "proof-layout #{additional_count} differences=#{additional_issues}"
comparisons << "\n[原文保持の比較](Proof.md) SHA-256 #{Digest::SHA256.hexdigest(additional_bytes)}"
seal_report(reports,details,hash.hexdigest)
details.close
abort("[TF06] invalid saved layout") unless measured == zooms.size * sizes.size * widths.size * lines.size * (fonts.size*5+1) &&
  Digest::SHA256.file(details_path).hexdigest == hash.hexdigest
puts "layout-saved #{measured} #{hash.hexdigest} compact=#{compact_failures} pixel-issues=#{pixel_failures}"
puts "selection-differences #{selections.to_json}"
mark_path = File.join(report_dir,"Marks.md")
mark_bytes = mark_rows.join("\n")+"\n"
File.open(mark_path,"wx") do |io|
  io.write(mark_bytes)
  seal_report(reports,io,Digest::SHA256.hexdigest(mark_bytes))
end
abort("[TF07] mark report changed") unless File.binread(mark_path) == mark_bytes.b
comparisons << "\nMarks.md SHA-256 #{Digest::SHA256.hexdigest(mark_bytes)}"
abort("[TF06] wrong acceptance coverage") unless %w[TF06 TF09].all? { |id|
  planned[:total] == inventory.fetch("assessment").fetch("minimumCases").fetch(id)
}
comparisons += ["", "## 再集計", "",
  "基本文の通常表示 #{planned[:total]}組中、差あり#{planned[:issues]}組。行ずれ#{planned[:line]}組、横超過#{planned[:overflow]}組、両方#{planned[:both]}組。",
  "行ずれのうち分解形の半角空白の幅が0で次の文字から行が異なるもの#{planned[:space]}組、48 px・幅96 px で é から位置が異なるもの#{planned[:accent]}組。", "",
  "| 条件 | 組数 | 矩形差 | 横超過 | 禁則違反 | 選択差 |","| --- | ---: | ---: | ---: | ---: | ---: |"]
groups.each { |mode,row| comparisons << "| #{mode} | #{row.join(' | ')} |" }
comparisons << "\nLayout.md SHA-256 #{hash.hexdigest}"
path = File.join(report_dir,"Controls.md")
bytes = comparisons.join("\n")+"\n"
File.open(path,"wx") do |io|
  io.write(bytes)
  seal_report(reports,io,Digest::SHA256.hexdigest(bytes))
end
abort("[TF06] comparison changed") unless File.binread(path) == bytes.b
puts "layout-controls #{groups.to_json} #{Digest::SHA256.hexdigest(bytes)}"
fonts.each do |record|
  path = File.join(dir,record.fetch("filename"))
  abort("[TF15] saved font changed") unless File.realpath(path) == File.expand_path(path) &&
    File.lstat(path).file? && File.stat(path).nlink == 1 &&
    Digest::SHA256.file(path).hexdigest == record.fetch("sha256")
end
abort("[TF15] inventory changed") unless Dir.children(dir).sort == names.sort
current = IO.popen(["sh","Tools/check/generate.sh","--check-trial",File.dirname(dir)], &:read).strip
abort("[TF04] generation changed") unless $?.success? && current == ARGV.fetch(4)
abort("[TF06] missing report") unless reports.keys.sort == %w[Controls.md Ink.md Layout.md Marks.md Proof.md]
verify_reports(report_dir,reports)
puts "layout-verified #{reports.size}"
abort("[TF06 TF09] #{failed} failed conditions; ink=#{ink_issues} proof=#{additional_issues} compact=#{compact_failures} pixel-issues=#{pixel_failures}; distribution blocked") unless
  failed.zero? && ink_issues.zero? && additional_issues.zero? && compact_failures.zero? && pixel_failures.zero?
RUBY
  [ "$initial_state" = "$(sh Tools/check/generate.sh --inspect-contract)" ] || exit 1
  [ "$result" -eq 0 ] || exit "$result"
  echo "trial-browser-ok"
  exit 0
fi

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
    if (editor) {
      const api = window.AdlaireEditor, instance = api.createEditor();
      const text = "𠮷😀 　か"+String.fromCharCode(0x3099,101,769,769,13,10,9)+"≠";
      const block = api.createBlock("paragraph",{text:[{type:"text",text}]},"proof");
      instance.dispatch({type:"insert-block",payload:{block}});
      const channel = new MessageChannel();
      let received = false;
      channel.port2.onmessage = ({data}) => {
        if (data.blocks.length !== 1 || data.blocks[0].id !== "proof" ||
            data.blocks[0].data.text[0].text !== text) errors.push("TF05 receive");
        received = true;
        channel.port1.close(); channel.port2.close();
        parent.postMessage({id:#{i},valid,errors,names},"*");
      };
      if (!instance.undo().changed || !instance.redo().changed ||
          instance.save().document.blocks[0].data.text[0].text !== text) errors.push("TF05 history");
      channel.port1.postMessage(instance.requestPublish().document);
      setTimeout(() => { if (!received) throw Error("TF05 delivery"); },1000);
    }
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
    if (!editor) parent.postMessage({id:#{i},valid,errors,names},"*");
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
