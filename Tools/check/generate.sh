#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."

# All three shell entry points inspect the raw contract before choosing Docker.
inspect_contract() {
  ruby -rjson -rdigest - "$1" <<'RUBY'
class UniqueKeys < Hash
  def []=(key, value)
    abort("[Contract manifest] duplicate JSON key: #{key}") if key?(key)
    super
  end
end

def check_state(mode)
  markers = %w[Tokens/.adlaire-generation.lock Tokens/.adlaire-recovery.json.pending]
  unless mode == "--recover"
    markers << "Tokens/.adlaire-recovery.json"
    markers.concat(Dir.glob("{Tokens,UI,EditorUI,Tools/check}/*.tmp.previous", File::FNM_DOTMATCH))
  end
  markers.each do |path|
    abort("[Generation] generation or recovery pending: #{path}") if File.exist?(path) || File.symlink?(path)
  end
end

# V02: include untracked inputs and tests. Never follow a link outside this checkout.
def snapshot(dir, digest)
  Dir.children(dir).sort.each do |entry|
    next if entry == ".DS_Store" || (dir == "." && %w[.git Work].include?(entry))
    path = File.join(dir, entry)
    stat = File.lstat(path)
    if stat.directory?
      snapshot(path, digest)
    elsif stat.file?
      digest.update(path).update("\0").update(Digest::SHA256.file(path).digest)
    else
      abort("[V02] expected a regular file or directory, got #{stat.ftype}: #{path}")
    end
  end
end

mode = ARGV.fetch(0)
check_state(mode)
raw = File.binread("Tools/check/adlaire-design-contracts.json")
contract = JSON.parse(raw, object_class: UniqueKeys)
deno = contract.fetch("denoValidation")
image = deno.fetch("dockerReference")
abort("[GN05] Unsupported Deno compiler image") unless image == "denoland/deno:2.1.4@sha256:3bf75873714baa410dcf7fabaf76d806d20f0ac8a7579df11577b4ed97416e34"
abort("[Contract manifest] invalid Docker reference") unless image.match?(/\Adenoland\/deno:[0-9.]+@sha256:[0-9a-f]{64}\z/) &&
  image == "#{deno.fetch("dockerImage")}@#{deno.fetch("dockerDigest")}"
if mode == "--inspect-contract"
  digest = Digest::SHA256.new.update(raw)
  inventory = contract.fetch("repositoryInventory")
  paths = inventory.fetch("generatedCss") + inventory.fetch("generatedJavaScript") +
    inventory.fetch("typescriptSources").values.flatten
  paths.each do |path|
    abort("[Generation] unexpected path: #{path}") unless path.match?(%r{\A(?:UI|EditorUI|Tokens|TypeScript)/(?:[\w-]+/)*[\w-]+(?:\.test)?\.(?:ts|css|js)\z}) && File.lstat(path).file?
  end
  snapshot(".", digest)
  check_state(mode)
  puts "#{image} #{digest.hexdigest}"
else
  puts "#{image} #{Digest::SHA256.hexdigest(raw)}"
end
RUBY
}

case "${1:-}" in
  --inspect-contract) inspect_contract "$1"; exit ;;
  --recover) mode=recover ;;
  --typography) mode=typography ;;
  --check-trial) mode=verify ;;
  "") mode=generate-all ;;
  *) echo "usage: sh Tools/check/generate.sh [--recover|--typography|--check-trial Work/typography-XXXXXXXX]" >&2; exit 1 ;;
esac
preflight=$(inspect_contract "${1:-}")
image=${preflight% *}
digest=${preflight##* }
if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
DOCKER_BIN=$(command -v "$DOCKER_BIN") || { echo "Docker executable unavailable" >&2; exit 1; }
PATH="$(dirname "$DOCKER_BIN"):$PATH"
if [ "$mode" = typography ] || [ "$mode" = verify ]; then
  state=$(inspect_contract --inspect-contract)
  if [ "$mode" = verify ]; then
    [ "$#" -eq 2 ] && [ ! -L Work ] || exit 1
    trial=$2
    summary=
  else
    # Keep the reports separate from the five-file font inventory.
    [ "$#" -eq 1 ] && [ ! -L Work ] || { echo "[Typography] invalid arguments or Work directory" >&2; exit 1; }
    ROOT="$PWD" CONTRACT_MANIFEST=Tools/check/adlaire-design-contracts.json sh Tools/check/check-assets.sh
    mkdir -p Work
    trial=$(mktemp -d Work/typography-XXXXXXXX)
    mkdir "$trial/pending" "$trial/audit"
    trap 'echo "[Typography] incomplete trial retained in $trial" >&2' EXIT
    summary=$("$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace:ro" -v "$PWD/$trial/pending:/out" \
      -v "$PWD/$trial/audit:/audit" -w /workspace "$image" run --no-npm --quiet --check \
      --v8-flags=--max-old-space-size=384 --allow-read --allow-write=/out,/audit \
      TypeScript/Typography/index.ts "$digest" 2>"$trial/diagnostics.md") || {
        cat "$trial/diagnostics.md" >&2
        exit 1
      }
    [ "$state" = "$(inspect_contract --inspect-contract)" ] || {
      echo "[Typography] inputs changed; results remain pending in $trial" >&2
      exit 1
    }
  fi
  # Repeat the input check after the host readback, before accepting the rename.
  # Keep the writer's record outside the writable volume. Check the host's
  # actual files on both sides of the rename, including directory membership.
  ruby -rdigest -rjson - "$trial" "$summary" "$digest" "$state" "$mode" <<'RUBY'
trial, summary, digest, state, mode = ARGV
abort("[Typography] invalid trial directory") unless trial.match?(%r{\AWork/typography-[a-zA-Z0-9]{8}\z}) &&
  File.realpath(trial) == File.expand_path(trial) && File.lstat(trial).directory?
pending = File.join(trial, "pending")
fonts = File.join(trial, "fonts")
raw = File.binread("Tools/check/adlaire-design-contracts.json")
abort("[Typography] changed contract") unless Digest::SHA256.hexdigest(raw) == digest
inventory = JSON.parse(raw).fetch("assetInventory").fetch("typography")
records = inventory.fetch("trialFonts")
ledger = File.readlines("Docs/Master_Spec",chomp:true).grep(/^\| \d+ \| U\+/)
abort("[Typography] changed ledger") unless Digest::SHA256.hexdigest(ledger.join("\n")) == inventory.fetch("ledgerSha256")
codes = ledger.map { |row| row.split(" | ")[1].delete_prefix("U+") }
names = %w[Sans-400 Round-400 Serif-400 Mono-400 Display-800].map { |face| "Adlaire#{face}.ttf" }
abort("[Typography] invalid font inventory") unless records.is_a?(Array) && records.size == names.size
expected = names.zip(records).map do |name, record|
  size, sha = record.values_at("bytes", "sha256")
  abort("[Typography] invalid contract for #{name}") unless record["filename"] == name &&
    size.is_a?(Integer) && size > 0 && sha.is_a?(String) && sha.match?(/\A[0-9a-f]{64}\z/)
  "#{name} #{size} #{sha}"
end
abort("[Typography] output record differs from contract") unless mode == "verify" || summary == expected.join("\n")
reports = File.join(trial,"audit")
report_names = names.flat_map { |n| [n+".md",n+".contacts.md"] }.sort
abort("[Typography] incomplete audit") unless File.lstat(reports).directory? &&
  Dir.children(reports).sort == report_names
diagnostics = File.join(trial,"diagnostics.md")
def regular(path)
  info = File.lstat(path)
  abort("[Typography] invalid file: #{path}") unless info.file? && info.nlink == 1
  File.read(path,encoding:"UTF-8")
end
diagnostic_text = regular(diagnostics)
timings = diagnostic_text.lines(chomp: true).grep(/^    Adlaire/)
abort("[Typography] incomplete timings") unless timings.size == names.size
commit = IO.popen(["git","rev-parse","--verify","HEAD"],err:File::NULL, &:read).strip
commit = "未確認" unless $?.success?
clean = commit != "未確認" && IO.popen(["git","status","--porcelain","--untracked-files=all"], &:read).empty? && $?.success?
revision = clean ? commit : "#{commit}（作業版）"
report = ["# Adlaire-Design-System 書体生成記録", "", "検査入力 #{state}", "検査契約 SHA-256 #{digest}",
  "対象コミット #{revision}", "診断 SHA-256 #{Digest::SHA256.hexdigest(diagnostic_text)}",
  "", "輪郭検査の件数は校正候補の字形数。配布可否は別途判定する。", "",
  "| 書体 | バイト | SHA-256 | 生成 ms | 読込 ms | 校正候補 | 明細 SHA-256 | 接触候補 | 接触 SHA-256 |",
  "| --- | ---: | --- | ---: | ---: | ---: | --- | ---: | --- |"]
audits = {}
# Read the actual simple-glyph endpoint table, independently of the
# writer. The two empty cells still occupy slots in the sorted cmap.
def segment_limits(path, font, ledger)
  info = File.lstat(path)
  abort("[Typography] invalid font #{path}") unless info.file? && info.nlink == 1 &&
    info.size == font.fetch("bytes")
  bytes = File.binread(path)
  abort("[Typography] changed font #{path}") unless Digest::SHA256.hexdigest(bytes) == font.fetch("sha256")
  tables = {}
  bytes[4,2].unpack1("n").times do |i|
    tag,offset,length = bytes[12+16*i,16].unpack("a4x4NN")
    abort("[Typography] invalid table #{tag}") if tables.key?(tag) || offset+length > bytes.size
    tables[tag] = bytes[offset,length]
  end
  loca = tables.fetch("loca").unpack("N*")
  glyf = tables.fetch("glyf")
  abort("[Typography] invalid loca") unless tables.fetch("head")[50,2].unpack1("n") == 1 &&
    loca.size == ledger.size+2 && loca.last <= glyf.size && loca == loca.sort
  limits = {}
  ledger.sort_by(&:hex).each_with_index do |code,i|
    start,finish = loca[i+1,2]
    next if start == finish && %w[0020 3000].include?(code)
    abort("[Typography] truncated glyph #{code}") if finish-start < 10
    count = glyf[start,2].unpack1("s>")
    abort("[Typography] invalid contours #{code}") unless count > 0 && start+10+count*2 <= finish
    ends = glyf[start+10,count*2].unpack("n*")
    limits[code] = ([-1]+ends).each_cons(2).map { |a,b| b-a }
    abort("[Typography] invalid endpoints #{code}") unless limits[code].all? { |n| n >= 3 }
  end
  limits
end

def valid_segments?(entries, limits)
  seen = {}
  entries.all? do |entry|
    a,b = entry.split.values_at(1,3).map { |v| v.split(".").map(&:to_i) }
    pair = [a,b].sort
    a != b && !seen[pair] && [a,b].all? { |loop,edge|
      loop < limits.size && edge < limits[loop]
    } && (seen[pair] = true)
  end
end

# An unordered pair identifies one observation, even if its label changes.
pair = "交差 0.2 / 1.0"
abort("[Typography] invalid segment checks") unless valid_segments?([pair],[3,4]) &&
  ["交差 0.3 / 1.0","交差 0.2 / 2.0","交差 0.1 / 0.1","重複 1.0 / 0.2"].none? { |bad|
    valid_segments?([pair,bad],[3,4])
  }

def audit_rows(path, heading, labels, kinds, limits)
  data = regular(path)
  abort("[Typography] invalid heading in #{path}") unless data.valid_encoding? &&
    data.start_with?("# #{heading}\n\n| 符号位置 | #{labels} | 輪郭と線分（0始まり） |\n| --- | ---: | ---: | --- |\n")
  keys = data.lines.drop(4).map do |line|
    cells = line.chomp.split(" | ")
    abort("[Typography] invalid columns") unless cells.size == 4 && line.end_with?(" |\n")
    code, first, second, details = cells
    scalar = code[/\A\| U\+([0-9A-F]{4,6})\z/,1]
    entries = details.to_s.delete_suffix(" |").split("、",-1)
    abort("[Typography] invalid outline details") unless entries.size > 0 && entries.uniq.size == entries.size &&
      entries.all? { |v| v.match?(/\A(?:#{kinds.join('|')}) \d+\.\d+ \/ \d+\.\d+\z/) } &&
      limits.key?(scalar) && valid_segments?(entries,limits.fetch(scalar)) &&
      entries.count { |v| v.start_with?(kinds.first) }.to_s == first &&
      entries.count { |v| v.start_with?(kinds.last) }.to_s == second
    scalar
  end
  abort("[Typography] invalid code order #{path}") unless (keys - limits.keys).empty? &&
    keys.map(&:hex) == keys.map(&:hex).uniq.sort
  [keys.size.to_s,Digest::SHA256.hexdigest(data)]
end
records.each_with_index do |font,i|
  name = font.fetch("filename")
  path = File.join(reports,name+".md")
  contact = File.join(reports,name+".contacts.md")
  family = name.delete_prefix("Adlaire").split("-").first
  limits = segment_limits(File.join(mode == "verify" ? fonts : pending,name),font,codes)
  count, audits[path] = audit_rows(path,"Adlaire #{family} の輪郭検査","自己交差 | 重複線分",%w[交差 重複],limits)
  extra, audits[contact] = audit_rows(contact,"Adlaire #{family} の接触検査","部分重複 | 端点接触",%w[部分 接触],limits)
  timing = timings[i].split
  abort("[Typography] invalid audit for #{name}") unless timing.size == 7 && timing[0] == name &&
    timing[1,2].all? { |v| v.match?(/\A\d+\.\d{3}\z/) } &&
    timing.drop(3) == [count,audits[path],extra,audits[contact]]
  report << "| [#{name}](audit/#{name}.md) | #{font.fetch('bytes')} | #{font.fetch('sha256')} | #{timing[1,4].join(' | ')} | [#{extra}](audit/#{name}.contacts.md) | #{audits[contact]} |"
end
path = File.join(trial,"Generation.md")
text = report.join("\n")+"\n"
complete = File.join(trial,"Complete.md")
marker = "# 生成完了\n\nGeneration.md SHA-256 #{Digest::SHA256.hexdigest(text)}\n"
verify_audits = lambda do |stage|
  expected = %w[Generation.md audit diagnostics.md] + (stage == :pending ? ["pending"] : ["fonts"])
  expected << "Complete.md" if stage == :complete
  abort("[Typography] trial changed") unless File.realpath(trial) == File.expand_path(trial) &&
    Dir.children(trial).sort == expected.sort && File.lstat(reports).directory? &&
    Dir.children(reports).sort == report_names && regular(path) == text && regular(diagnostics) == diagnostic_text &&
    audits.all? { |file,hash| Digest::SHA256.hexdigest(regular(file)) == hash } &&
    (stage != :complete || regular(complete) == marker)
end

def verify_files(dir, records)
  abort("[Typography] invalid output directory: #{dir}") unless File.lstat(dir).directory?
  expected = records.map { |record| record.fetch("filename") }.sort
  abort("[Typography] unexpected output files: #{dir}") unless Dir.children(dir).sort == expected
  records.each do |record|
    name, size, digest = record.values_at("filename", "bytes", "sha256")
    path = File.join(dir, name)
    stat = File.lstat(path)
    abort("[Typography] invalid output: #{path}") unless stat.file? && stat.nlink == 1 &&
      stat.size == size && Digest::SHA256.file(path).hexdigest == digest
  end
end

if mode == "verify"
  verify_audits.call(:complete)
  verify_files(fonts, records)
  latest = IO.popen(["sh", "Tools/check/generate.sh", "--inspect-contract"], &:read)
  abort("[Typography] inputs changed during verification") unless $?.success? && latest.chomp == state
  verify_audits.call(:complete)
  verify_files(fonts, records)
  puts Digest::SHA256.hexdigest(text)
  exit
end
File.open(path, "wx") { |io| io.write(text); io.fsync }
verify_audits.call(:pending)
verify_files(pending, records)
abort("[Typography] output already exists in #{trial}") if File.exist?(fonts) || File.symlink?(fonts)
File.rename(pending, fonts)
begin
  verify_files(fonts, records)
  latest = IO.popen(["sh", "Tools/check/generate.sh", "--inspect-contract"], &:read)
  abort("[Typography] inputs changed during verification") unless $?.success? && latest.chomp == state
  verify_files(fonts, records)
  verify_audits.call(:promoted)
  File.open(complete, "wx") { |io| io.write(marker); io.fsync }
  verify_audits.call(:complete)
  verify_files(fonts, records)
  verified = true
ensure
  File.rename(fonts, pending) unless verified || File.exist?(pending) || File.symlink?(pending)
end
RUBY
  if [ "$mode" = verify ]; then exit 0; fi
  trap - EXIT
  printf '%s\n' "$summary"
  echo "typography-ok $trial/fonts"
  exit 0
fi
"$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace" -w /workspace "$image" \
  run --no-npm --allow-run=deno --allow-read --allow-write=Tokens,UI,EditorUI,Tools/check,Work \
  TypeScript/JavaScript/generate.ts "$mode" "$digest"
