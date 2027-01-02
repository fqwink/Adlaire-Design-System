#!/bin/sh
set -eu

TOOL_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$TOOL_DIR/../.." && pwd)
SOURCE_ROOT=$ROOT
SOURCE_TOOL_DIR=$TOOL_DIR
evidence=
snapshot_status=未照合
CONTRACT_MANIFEST=Tools/check/adlaire-design-contracts.json
RUN_RELEASE_CHECK=0

# A complete evidence set can proceed to human review. This command never
# changes a decision, promotes a prototype or overwrites the original record.
verify_typography() {
  ruby -rjson -rdigest -rdate -rtime -rtempfile - "$ROOT" "$@" <<'RUBY'
root, dir, sha, state = ARGV
spec = File.read(File.join(root, "Docs/Master_Spec"))
items = spec.lines(chomp: true).grep(/^\| TF/).map { |line| line.split(" | ").values_at(0,2,3) }
expected = (1..19).map { |i| format("| TF%02d", i) }
abort("[TF04] invalid assessment inventory") unless items.map(&:first) == expected
inventory = JSON.parse(File.read(File.join(root, "Tools/check/adlaire-design-contracts.json")))
  .fetch("assetInventory").fetch("typography")
fonts = inventory.fetch("trialFonts")
def digest(data)
  Digest::SHA256.hexdigest(data)
end
minimum = inventory.fetch("assessment").fetch("minimumCases")
abort("[TF04] missing assessment plan") unless minimum.keys == expected.map { |id| id[2..-1] } &&
  minimum.values.all? { |v| v.is_a?(Integer) && v > 0 }

# Build the ID space independently of submitted totals. Expand only one row
# at a time, including the four million glyph/size/subpixel combinations.
assessment = inventory.fetch("assessment")
faces = fonts.map { |f| f.fetch("filename").delete_suffix(".ttf") }.sort
sizes, widths, zooms = %w[sizes widths zoomPercent].map do |field|
  assessment.fetch(field).map { |n| "%03d" % n }.sort
end
rows = spec.lines(chomp:true).grep(/^\| \d+ \| U\+/)
abort("[TF04] wrong ledger") unless digest(rows.join("\n")) == inventory.fetch("ledgerSha256")
ledger = rows.map { |line| line.split(" | ")[1].delete_prefix("U+") }
codes = ledger.map { |v| "U%06X" % v.hex }.sort
pairs = codes.select { |key| key[1..-1].hex.chr("UTF-8").unicode_normalize(:nfd).length == 2 }
inputs = %w[crlf decomposed ledger lf marks spaces supplementary tabs]
wraps = [faces,sizes,widths,zooms,%w[accent1 accent2 accent4 eeee original slashes spaces]]
# Preserve the original review IDs. The appended IDs identify the new
# stage, ledger number and scalar, including the supplementary planes.
stages = assessment.fetch("reviewStageEnds")
abort("[TF18] invalid stages") unless stages.first == 64 && stages.last == ledger.size &&
  stages == stages.uniq.sort
review = ledger.take(64).sort
stages.each_cons(2) do |start,finish|
  (start+1..finish).each do |n|
    review << "S%05d.%05d.U%06X" % [finish,n,ledger.fetch(n-1).hex]
  end
end
plans = {
  "TF01"=>[faces,inventory.fetch("markDonors").keys.sort],
  "TF02"=>[faces,sizes,%w[proof standard],inputs],
  "TF03"=>[faces,sizes,%w[double single],%w[NFC NFD],%w[extract render]],
  "TF04"=>[minimum.keys], "TF05"=>[faces,codes], "TF06"=>wraps,
  "TF07"=>[faces,sizes,pairs],
  "TF08"=>[faces,sizes,codes-%w[U000020 U003000],%w[0 1 2 3],%w[0 1 2 3]],
  "TF09"=>wraps, "TF10"=>[faces,codes], "TF11"=>[minimum.keys],
  "TF12"=>[faces,%w[first restored second]], "TF13"=>[%w[D08]],
  "TF14"=>[%w[browser document]], "TF15"=>[%w[browser document]], "TF16"=>[faces],
  "TF17"=>[%w[focus selection speech touch zoom]],
  "TF18"=>[faces,review],
  "TF19"=>[%w[commercial embed redistribute use]]
}
extra = assessment.fetch("extraCases")
abort("[TF04] invalid extras") unless extra.is_a?(Hash) && (extra.keys - minimum.keys).empty?
plans.each do |id, axes|
  additions = extra.fetch(id,[])
  abort("[TF04] invalid plan #{id}") unless axes.all? { |axis| axis == axis.uniq.sort } &&
    axes.map(&:size).inject(:*) == minimum.fetch(id) &&
    additions.is_a?(Array) && additions.all? { |key| key.is_a?(String) && key.match?(/\Azz-[A-Za-z0-9._-]{1,120}\z/) } &&
    additions == additions.uniq.sort
end
def each_key(axes, prefix, index = 0, &emit)
  if index == axes.size - 1
    axes[index].each { |value| emit.call(prefix + value) }
  else
    axes[index].each { |value| each_key(axes, prefix + value + ".", index + 1, &emit) }
  end
end
keys_for = lambda do |id|
  Enumerator.new do |out|
    each_key(plans.fetch(id), id + ".") { |key| out << key }
    extra.fetch(id,[]).each { |key| out << id + "." + key }
  end
end
if dir == "--plan"
  abort("[TF04] expected TF01..TF19") unless plans.key?(sha)
  puts "# #{sha} の測定予定\n\n| 測定 ID |\n| --- |"
  keys_for.call(sha).each { |key| puts "| #{key} |" }
  exit
end

# Only visible top-level Markdown is evidence. Never normalize the bytes used
# for hashes. Ignore the entire line when an HTML comment divides a field.
def visible(text)
  fence = nil
  hidden_until = nil
  text.gsub("\r\n","\n").lines.map do |line|
    if fence
      fence = nil if line.match?(/\A {0,3}#{Regexp.escape(fence[0])}{#{fence.length},}[ \t]*\n?\z/)
      next "\n"
    end
    if !hidden_until && (opening = line[/\A {0,3}(\x60{3,}|~{3,})/,1])
      fence = opening
      next "\n"
    end
    next "\n" if !hidden_until && line.match?(/\A(?: {4}| *\t)/)
    # Inspect code delimiters only outside comments. Preserve the original
    # input line, including quoted examples, for field validation.
    hidden = !!hidden_until
    cursor = 0
    while cursor < line.length
      if hidden_until
        closing = hidden_until.match(line,cursor)
        break unless closing
        hidden_until = nil
        cursor = closing.end(0)
      else
        token = /<!--|<(pre|script|style|textarea|code|div|template)(?=[\s>])|\x60+/i.match(line,cursor)
        break unless token
        cursor = token.end(0)
        if token[0].start_with?("\x60")
          closing = /(?<!\x60)#{token[0]}(?!\x60)/.match(line,cursor)
          cursor = closing.end(0) if closing
          next
        end
        hidden = true
        hidden_until = token[1] ? /<\/#{token[1]}\s*>/i : /-->/
      end
    end
    hidden ? "\n" : line
  end.join
end

def require_line(text, prefix, value)
  lines = text.lines(chomp: true).select { |line| line.lstrip.start_with?(prefix.rstrip) }
  abort("[TF04] expected a single #{prefix}#{value}") unless lines == [prefix + value]
end

# The normal path makes one streaming pass. On a bad ID, sort a diagnostic
# copy with source line numbers. A transposition must never look like loss.
def diagnose_ids(io, id, plan, report, header_size=5, path="#{id}.md")
  io.rewind
  plan.rewind
  Tempfile.create("adlaire-ids") do |file|
    previous = nil
    io.each_line.with_index(1) do |line, n|
      next if n <= header_size
      key = line.b[/\A\| ([A-Za-z0-9][A-Za-z0-9._-]{0,127}) \| /,1]
      unless key
        report.call("#{path}:#{n} invalid row")
        next
      end
      report.call("#{path}:#{n} out of order #{key} after #{previous}") if previous && key < previous
      previous = key
      file.puts("%s %016d" % [key,n])
    end
    file.flush
    # The two fields are restricted to ASCII. Space sorts before every ID character.
    IO.popen([{"LC_ALL"=>"C"},"sort",file.path],"r") do |sorted|
      previous = nil
      expected = next_id(plan)
      position = header_size + 1
      sorted.each_line do |line|
        key, number = line.split
        if previous == key
          report.call("#{path}:#{number.to_i} duplicate #{key}")
          next
        end
        previous = key
        while expected && expected < key
          report.call("#{path}:#{position} missing #{expected}")
          position += 1
          expected = next_id(plan)
        end
        if expected == key
          position += 1
          expected = next_id(plan)
        else
          report.call("#{path}:#{number.to_i} unexpected #{key}")
        end
      end
      while expected
        report.call("#{path}:#{position} missing #{expected}")
        position += 1
        expected = next_id(plan)
      end
    end
    abort("[TF04] measurement diagnostics failed") unless $?.success?
  end
end

def measurements(io, id, sha, count, expected_hash, plan, &report)
  report ||= ->(message) { warn "[TF04] #{message}" if io.is_a?(File) }
  hash = Digest::SHA256.new
  previous = nil
  n = 0
  valid = true
  ids_match = true
  header = ["# #{id}", "対象コミット #{sha}", "", "| 測定 ID | 判定 |", "| --- | --- |"]
  io.each_line.with_index do |line, i|
    hash.update(line)
    row = line.force_encoding("UTF-8").chomp
    unless row.valid_encoding?
      report.call("#{id}.md:#{i+1} invalid UTF-8")
      return false
    end
    if i < 5
      unless row == header[i]
        report.call("#{id}.md:#{i+1} expected #{header[i]}, got #{row[0,160]}")
        valid = false
      end
      next
    end
    key = row[/\A\| ([A-Za-z0-9][A-Za-z0-9._-]{0,127}) \| /,1]
    expected = next_id(plan)
    ids_match = false unless key && key == expected && (!previous || previous < key)
    unless key && row == "| #{key} | 一致 |"
      report.call("#{id}.md:#{i+1} expected 一致, got #{row[0,160]}")
      valid = false
    end
    previous = key
    n += 1
  end
  ids_match = false if next_id(plan)
  diagnose_ids(io,id,plan,report) unless ids_match
  report.call("#{id}.md expected #{count} rows, got #{n}") unless n == count
  report.call("#{id}.md SHA-256 mismatch") unless hash.hexdigest == expected_hash
  valid && ids_match && n == count && hash.hexdigest == expected_hash
end

def next_id(plan)
  plan.next
rescue StopIteration
  nil
end

def evidence_snapshot(records)
  digest(records.map { |text| digest(text) }.join)
end

# A repeat read of a single result is not an independent acceptance run.
def independent_runs?(runs)
  return false unless runs.size == 3 && runs.all? { |r| r.size == 24 && r.none?(&:empty?) }
  # Each measurement must fall within its own run. With disjoint UTC
  # windows even one copied row, in any offset, invalidates a submission.
  windows = runs.map { |r| r.last(2).map { |n| Integer(n,10) } }
  runs.map { |r| r.take(22) }.transpose.all? { |column| column.uniq.size == 3 } &&
    windows.all? { |a,b| a <= b } && windows.each_cons(2).all? { |a,b| a.last < b.first }
end

def instant(date)
  return unless date.match?(/\A[1-9]\d{3}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)\z/) &&
    Date.valid_date?(*date[0,10].split("-").map(&:to_i),Date::GREGORIAN)
  t = Time.iso8601(date).to_i
  t if t <= Time.now.to_i
end

def missing?(value)
  compact = value.unicode_normalize(:nfkc).gsub(/[^[:alnum:]]/,"")
  compact.match?(/\A(?:確認者|担当者|入力|記録|測定|実測値)?(?:は|が|を)?(?:未割り?当(?:て)?|未指定|未着手|未決定|未確定|未選定|未回答|未登録|確認待ち|未確認|未実施|未検証|未判定|保留|不合格|未解決|未記入|不明|未定|なし|未入力|未設定|未測定|未取得|TBD|TBC|unknown|unassigned|pending)(?:です|のまま|でした|中)?\z/i)
end

# Check displayed content without changing the submitted bytes. A link target,
# a formatting tag or the digits in a blank reference cannot supply an input.
def substantive?(text)
  shown = text.gsub(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/,'\1').gsub(/<[^>]*>/,"")
    .gsub(/&(?:#(?:\d+|[xX]\h+)|[a-zA-Z]\w*);/) do |entity|
      unless entity.start_with?("&#")
        require "rdoc"
        require "rdoc/markdown"
        next RDoc::Markdown::HTML_ENTITIES.fetch(entity[1...-1],[]).pack("U*")
      end
      digits = entity[2...-1]
      number = digits.match?(/\Ax/i) ? digits[1..-1].hex : digits.to_i
      (1..0x10ffff).cover?(number) && !(0xd800..0xdfff).cover?(number) ? number.chr("UTF-8") : ""
    end
  shown.match?(/[[:alnum:]]/) && !missing?(shown)
end

# The source index and the original instrument rows must agree in both
# directions. Read contiguous rows in order and recheck each saved capture.
def measurement_value?(id, value)
  return value == "白有=一致 白無=一致 黒有=一致 黒無=一致" if id == "TF08"
  value.match?(/\A(?:一致|不一致0件|[0-9a-f]{64}|\d+ (?:件|字|バイト)|\d+(?:\.\d+)? ms|-?\d+(?:\.\d+)? (?:px|pt|%))\z/)
end

# Record the open file, not just its pathname. macOS can change ctime
# after close when attaching provenance, so check mtime and all bytes.
def capture_identity(stat)
  [stat.dev, stat.ino, stat.size, stat.mtime, stat.nlink] if stat.file? && stat.nlink == 1
end

def capture_intact?(path, original, hash)
  return false unless original && File.realpath(path) == File.expand_path(path) &&
    capture_identity(File.lstat(path)) == original
  File.open(path,"rb") do |io|
    return false unless capture_identity(io.stat) == original
    digest = Digest::SHA256.new
    while (chunk = io.read(65536))
      digest.update(chunk)
    end
    digest.hexdigest == hash && capture_identity(io.stat) == original &&
      capture_identity(File.lstat(path)) == original && File.realpath(path) == File.expand_path(path)
  end
rescue SystemCallError
  false
end

def source_identity(io, id, sha, generation, plan, expected_hash, window, directory, &report)
  header = ["# #{id} 実測","対象コミット #{sha}","生成記録 SHA-256 #{generation}","",
    "| 測定 ID | 取得日時 | 実測値 | 記録 | SHA-256 |","| --- | --- | --- | --- | --- |"]
  raw = Digest::SHA256.new
  identity = Digest::SHA256.new
  seen = {}
  record = nil
  previous = nil
  last_file = saved = stamp = nil
  captured = Digest::SHA256.new
  read_capture = lambda do
    line = record.gets
    captured.update(line) if line
    line&.chomp
  end
  complete = -> { record.eof? && captured.hexdigest == saved }
  location = "sources/#{id}.md"
  io.each_line.with_index do |line,i|
    raw.update(line)
    row = line.force_encoding("UTF-8").chomp
    return unless row.valid_encoding?
    if i < header.size
      return unless row == header[i]
      next
    end
    parts = row.split(" | ",-1)
    key = next_id(plan)
    unless key && parts[0] == "| #{key}"
      diagnose_ids(io,id,plan,report,header.size,location)
      return
    end
    return unless parts.size == 5
    _, time, value, link, hash = parts
    if previous != time
      current = instant(time)
      return unless current && window.cover?(current)
      previous = time
      stamp = current.to_s
    end
    return unless measurement_value?(id,value)
    file = link[/\A\[記録\]\(captures\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.md)\)\z/,1]
    return unless file && hash.match?(/\A[0-9a-f]{64} \|\z/)
    if file != last_file
      return if record && !complete.call
      record&.close
      return if seen[file]
      path = File.join(directory,"sources","captures",file)
      return unless File.file?(path) && File.realpath(path) == File.expand_path(path) &&
        File.lstat(path).file? && File.stat(path).nlink == 1
      record = File.open(path,"rb")
      saved = hash.delete_suffix(" |")
      original = capture_identity(record.stat)
      return unless original && original == capture_identity(File.lstat(path))
      seen[file] = [path,original,saved]
      captured.reset
      expected = ["# #{id} 取得記録","対象コミット #{sha}","生成記録 SHA-256 #{generation}",
        "実行 ID #{File.basename(directory)}","","| 測定 ID | 取得日時 | 実測値 | 判定 |","| --- | --- | --- | --- |"]
      return unless expected.all? { |v| read_capture.call == v.b }
      last_file = file
    end
    return unless hash == "#{saved} |" && read_capture.call == "| #{key} | #{time} | #{value} | 一致 |".b
    identity.update(key).update("\0").update(stamp).update("\0").update(value).update("\0")
  end
  if next_id(plan)
    diagnose_ids(io,id,plan,report,header.size,location)
    return
  end
  return unless previous && complete.call && raw.hexdigest == expected_hash
  return unless seen.values.all? { |args| capture_intact?(*args) }
  identity.hexdigest
ensure
  record&.close
end

def environment?(text,id)
  products = text.split(" / ",-1).map do |part|
    match = /\A([[:alpha:]][[:alnum:] ._+-]*?) v?(\d+(?:\.\d+)*)(?: (?:arm64|x86_64|aarch64|x64))?\z/i.match(part)
    return false unless match && match[2].match?(/[1-9]/)
    name = match[1]
    return false if name != name.split.join(" ") || name.split.any? { |w| missing?(w) || w.match?(/\A(?:v?\d+(?:\.\d+)*|arm64|x86_64|aarch64|x64)\z/i) }
    name
  end
  os = products.shift
  systems = /\b(?:macOS|Windows|iOS|iPadOS|Android|Linux|Ubuntu|Debian|Fedora|ChromeOS)\b/i
  return false unless os && os.match?(/\A(?:(?:Microsoft )?Windows(?: Server)?|macOS|iOS|iPadOS|Android|Linux|Ubuntu|Debian|Fedora|ChromeOS|Red Hat Enterprise Linux)\z/i)
  browsers = /\A(?:(?:Microsoft )?Edge|(?:Google )?Chrome|Safari(?: Technology Preview)?|(?:Mozilla )?Firefox(?: ESR)?)\z/i
  apps = /\A(?:Pages|TextEdit|(?:Microsoft )?Word(?: for Mac)?|LibreOffice Writer|OpenOffice Writer|WordPad|Acrobat(?: Reader)?|Preview)\z/i
  return false if products.any? { |p|
    p.match?(systems) ||
      (!p.match?(browsers) && p.match?(/\b(?:Edge|Chrome|Safari|Firefox)\b/i))
  }
  return false if os.match?(/Windows/i) && products.any? { |v| v.match?(/\A(?:Pages|TextEdit|Preview|Safari.*|.* for Mac)\z/i) }
  return false if os.casecmp?("macOS") && products.any? { |v| v.casecmp?("WordPad") }
  return false if id == "TF14" && !os.match?(/Windows/i)
  return false if id == "TF15" && os != "macOS"
  return true unless %w[TF14 TF15].include?(id)
  # Each named product identifies one installed version per observation.
  seen = {}
  products.each do |name|
    canonical = name.downcase.sub(/\A(?:microsoft|mozilla|google) /,"").sub(/ for mac\z/,"")
    return false if canonical.match?(/\A(?:not available|not specified|not assigned|to be confirmed)\z/) || seen[canonical]
    seen[canonical] = true
  end
  products.any? { |p| p.match?(browsers) } && products.any? { |p| p.match?(apps) }
end

def valid_details?(details, sha, id, minimum)
  labels = %w[対象コミット 確認者 日時 環境 入力 期待値 実測値 明細]
  fields = {}
  details.each do |line|
    next if line.strip.empty?
    label, value = line.delete_prefix("- ").split(/ /,2)
    return false unless line.start_with?("- ") && labels.include?(label) && !fields.key?(label) &&
      value && value.strip == value && value.match?(/[[:alnum:]]/)
    fields[label] = value
  end
  return false unless fields.keys == labels && fields["対象コミット"] == sha
  reviewer = fields["確認者"]
  # Link targets, paths and titles cannot identify a reviewer. Keep a
  # visible reviewer label, and validate that label on its own.
  if reviewer.include?("[") || reviewer.include?("]")
    label = reviewer[/\A\[([^\[\]]+)\]\([^()\s]+\)\z/,1]
    return false unless label && label == label.strip
    reviewer = label
  end
  status = reviewer.unicode_normalize(:nfkc).gsub(/[^[:alnum:]]/,"")
  return false if status.match?(/\A(?:確認者|担当者)?(?:は|が)?(?:未承認|調整中|審査中|判定待ち|募集(?:中)?|仮担当|未審査|未選任|確認中|選定中|notassigned|notavailable|tobeassigned|tobeconfirmed)(?:です)?\z/i)
  return false if reviewer.match?(/[&<>\x60\p{Cf}]/) || !reviewer.match?(/[[:alpha:]]/) ||
    missing?(reviewer) || reviewer.unicode_normalize(:nfkc).match?(/\bN\s*\/\s*A\b/i) ||
    reviewer.scan(/[[:alnum:]]+/).any? { |v| missing?(v) }
  return false unless substantive?(fields["入力"]) && environment?(fields["環境"],id) && instant(fields["日時"])
  count = fields["期待値"][/\A([1-9][0-9]{0,11})件\z/,1]
  hash = fields["明細"][/\A\[#{id}\]\(#{id}\.md\) SHA-256 ([0-9a-f]{64})\z/,1]
  return false unless count && count.to_i >= minimum && hash &&
    fields["実測値"] == "一致 #{count}件 不一致 0件 未判定 0件"
  yield(id, count.to_i, hash)
end

def unresolved(rows, items, evidence, sha, minimum, &verify)
  return ["inventory"] unless rows.size == items.size
  doc = visible(evidence)
  return ["sections"] unless doc.lines(chomp:true).grep(/\A[[:blank:]]*#+[[:blank:]]*TF/i) ==
    items.map { |id,*_| "## #{id[2..-1]}" }
  preamble = doc.partition(/^## /).first.lines(chomp:true).reject { |l| l.strip.empty? }
  allowed = /\A(?:# 書体検収|対象コミット [a-f0-9]{40}|未解決 ID なし|測定区分 実測|(?:検査記録|生成記録|原稿|台帳|測定元) SHA-256 [a-f0-9]{64}|原稿版 \d+|実行(?:開始|終了) [0-9T:Z+-]+|\| 書体 \| バイト \| SHA-256 \| 保存先 \||\| --- \| ---:? \| --- \| --- \||\| Adlaire[A-Za-z]+-\d+\.ttf \| \d+ \| [a-f0-9]{64} \| Work\/typography-[a-zA-Z0-9]{8}\/fonts \|)\z/
  return ["preamble"] unless preamble.uniq == preamble && preamble.all? { |line| line.match?(allowed) }
  sections = doc.split(/^## /).drop(1).map { |s| s.lines(chomp: true) }
  return ["sections"] unless sections.map(&:first) == items.map { |id,*_| id[2..-1] }
  items.each_with_index.map do |(key, name, related), i|
    id = key[2..-1]
    row = "#{key} | #{name} | #{related} | 合格 | [実測](Acceptance.md##{id.downcase}) | なし |"
    next if rows[i] == row && valid_details?(sections[i].drop(1),sha,id,minimum.fetch(id),&verify)
    key
  end.compact
end

if dir == "--self-test" && ARGV.size == 2
  require "stringio"
  sha = "a" * 40
  rows = items.map { |id,n,r| "#{id} | #{n} | #{r} | 合格 | [実測](Acceptance.md##{id[2..-1].downcase}) | なし |" }
  samples = {}
  # Exercise the real floor values without creating millions of fictitious rows.
  proof = minimum.map do |id,count|
    samples[id] = "# #{id}\n対象コミット #{sha}\n\n| 測定 ID | 判定 |\n| --- | --- |\n| a | 一致 |\n| b | 一致 |\n"
    env = {"TF14"=>"Windows 11 / Edge 159 / Word 16","TF15"=>"macOS 27 / Safari 26 / Pages 15"}.fetch(id,"macOS 27")
    "## #{id}\n- 対象コミット #{sha}\n- 確認者 校正者\n- 日時 2026-12-30T10:00:00+09:00\n" +
      "- 環境 #{env}\n- 入力 画面の「未確認」ラベル\n- 期待値 #{count}件\n" +
      "- 実測値 一致 #{count}件 不一致 0件 未判定 0件\n- 明細 [#{id}](#{id}.md) SHA-256 #{digest(samples[id])}\n"
  end.join
  assess = lambda do |doc,table=rows|
    unresolved(table,items,doc,sha,minimum) do |id,count,hash|
      count == minimum.fetch(id) && hash == digest(samples.fetch(id))
    end
  end
  [proof,proof.sub("macOS 27","macOS 27 / Safari Technology Preview 200"),proof.sub("画面の「未確認」ラベル","&eacute;"),proof.gsub("\n","\r\n"),"<!--\n#{proof}-->\n"+proof,"~~~\n#{proof}~~~\n"+proof,
   proof.sub("macOS 27","Ubuntu 24.04 / Firefox 147 / LibreOffice Writer 25"),
   proof.sub("校正者","やまなし太郎"),proof.sub("校正者","A. Lee"),
   proof.sub("macOS 27 / Safari 26 / Pages 15","macOS 27.2.1 / Edge 159 / TextEdit 1.21"),
   proof.sub("Windows 11 / Edge 159 / Word 16","Windows 11 / Edge 159 / Firefox 147 / Word 16"),proof.sub("校正者","Na Lee"),proof.sub("校正者","[山田 太郎](reviewer.md)"),proof.sub("macOS 27","macOS 27.2 arm64 / Edge 159.0"),
   proof.sub("画面の","文字参照 &#32; と画面の"),proof.sub("macOS 27","Windows 11 x64 / Microsoft Edge 159.0"),
   proof.sub("画面の「未確認」ラベル","&#x41;"),proof.sub("画面の「未確認」ラベル","&#65;"),
   proof.sub("macOS 27","Windows Server 2025 / Edge 159"),
   proof.sub("画面の","入力に \x60<!-- 見出し -->\x60 を含む"),proof.sub("画面の","\x60<!--\x60 ")].each do |doc|
    abort("[TF04] valid control failed") unless assess.call(doc).empty?
  end
  [rows.drop(1),rows.reverse,rows+[rows.first],rows.map { |s| s.sub("合格","未実施") },
   rows.map { |s| s.sub("なし","TF02") },rows.map { |s| s.sub("#tf01","#tf02") }].each do |bad|
    abort("[TF04] accepted invalid assessment") if assess.call(proof,bad).empty?
  end
  ["総合判定 不合格\n"+proof,"# 判定 不合格\n"+proof,proof.sub("校正者","確認者は未定"),
   proof.sub("校正者","担当者未決定"),
   *["確認者未選任","未審査","確認中","選定中","Not available","To be assigned","[未審査](member.md)"].map { |v| proof.sub("校正者",v) },
   *["Ubuntu 24","Fedora 41","Debian 12","Not  Available 2","Microsoft  Word 15 / Word 16"].map { |v| proof.sub("Pages 15","Pages 15 / "+v) },
   *["担当者調整中","担当者は調整中","未承認","審査中","[担当者募集](entry.md)","仮担当","判定待ち","To be confirmed","Not assigned"].map { |v| proof.sub("校正者",v) },
   *["macOS 27 / Safari 26 / Pages 15 / Not Available 99","macOS 0 / Safari 26 / Pages 15","macOS 27 / Safari 0.0 / Pages 15","macOS 27 / Safari 26 / Pages 0",
     "macOS 27 / Safari 26 / Pages 15 / Pages 16","macOS 27 / Edge 159 / Microsoft Edge 158 / TextEdit 1.21",
     "macOS 27 / Safari 26 / Word 16 / Microsoft Word for Mac 15"].map { |v| proof.sub("macOS 27 / Safari 26 / Pages 15",v) },
   *["未割当","未割り当て","未指定","担当者未割当て","Pending","[ ](reviewer.md)","[未定です](notes.md)","[担当者は未定](notes.md)","[校正者](x) 未定"].map { |v| proof.sub("校正者",v) },
   proof.sub("画面の「未確認」ラベル","[ ](file(name)tail.md)"),
   proof.sub("Pages 15","WordPad 16"),proof.sub("画面の「未確認」ラベル","未記入です"),
   proof.sub("Windows 11","macOS 27"),proof.sub(" / Word 16",""),proof.sub("macOS 27","macOS 27 / Pages Safari 18"),
   proof.sub("2026-12-30","2999-12-30"),proof+proof,proof.sub("## TF01","## TF02"),proof.sub(sha,"b"*40),
   proof.sub("校正者","確認者未定"),proof.sub("macOS 27","Microsoft Windows Edge 159"),
   proof.sub("macOS 27","Edge 159"),"**判定** 不合格\n"+proof,"- __実測値__ 不一致\n"+proof,
   *["入力未検証","未実施","記録なし","<br>","[ ](example.md)","&#x3000;","&#xD800;"].map { |v| proof.sub("画面の「未確認」ラベル",v) },
   "### TF01\n"+proof,"- 実測値 不一致 1件\n"+proof,"<pre>\n"+proof+"    </pre>\n",
   "<div hidden>\n"+proof+"</div>\n", "<code>\n"+proof+"</code>\n",
   proof.sub("校正者","確認待ち"),proof.sub("校正者","&#32;"),proof.sub("校正者","&nbsp;"),
   proof.sub("校正者","確認待ち。"),proof.sub("校正者","（未確認）"),proof.sub("校正者","T.B.D."),proof.sub("校正者","Ｎ／Ａ"),
   proof.sub("画面の「未確認」ラベル","&#32;"),proof.sub("画面の「未確認」ラベル","&nbsp; &#x20;"),
   proof.sub("macOS 27","macOS Edge 159"),proof.sub("macOS 27","macOS 27 Edge 159"),
   "実測値 不一致 1件\n"+proof,"### 補足\n"+proof,
   proof.sub("macOS 27","macOS arm64"),proof.sub("macOS 27","macOS 27 / Edge"),
   proof.sub(/(- 実測値 .+\n)(- 明細 .+\n)/,'\2\1'),
   proof.sub("確認者 校正者","確認者 -"),proof.sub("環境 macOS 27","環境 未確認"),
   proof.sub("環境 macOS 27","環境 macOS"),proof.sub("校正者","なし"),
   proof.sub("校正者","校正者\n- 確 認 者 別人"),proof.sub("校正者","校正者\n- 確認者：他"),
   proof.sub("2026-12-30","2026-02-30"),proof.sub("10:00:00","25:00:00"),
   proof.sub("## TF04","- 明細 100件中75件不一致\n## TF04"),proof.gsub(/\d+件/,"1件"),
   proof.sub("TF01.md","TF02.md"),proof.sub(/^- 明細 .+\n/,""),
   "<!--\n#{proof}-->", "~~~markdown\n#{proof}~~~", "\x60\x60\x60\n#{proof}",
   proof.gsub(/^/,"    "), proof.sub("## TF04","## その他\n- 実測値 失敗\n## TF04")].each do |bad|
    abort("[TF04] accepted missing evidence") if assess.call(bad).empty?
  end
  total = minimum.fetch("TF01")
  measured = "一致 #{total}件 不一致 0件 未判定 0件"
  reduced = proof.gsub("#{total}件","1件")
  abort("[TF04] count floor") if unresolved(rows,items,reduced,sha,minimum) { true }.empty?
  ["一致 99件 不一致 0件 未判定 1件","一致 25件 不一致 75件 未判定 0件",
   "一致 99件 不一致 0件 未判定 0件","失敗 26件","差異あり","75件不一致","-","保留","未実施","",
   measured+"\n- 実測値 "+measured,measured+" 失敗"].each do |value|
    abort("[TF04] failed to isolate invalid counts") unless assess.call(proof.sub(measured,value)) == ["| TF01"]
  end
  sample = samples.fetch("TF01")
  [sample,sample.gsub("\n","\r\n")].each do |s|
    abort("[TF04] rejected valid detail") unless measurements(StringIO.new(s),"TF01",sha,2,digest(s),%w[a b].each)
  end
  [sample.sub(" b "," a "),sample.sub(" b "," A "),sample.sub(" b "," c "),sample.sub("一致","不一致"),
   sample.sub(sha,"b"*40),sample.sub("一致","未判定"),sample.sub("TF01","TF02"),sample.lines[0...-1].join].each do |s|
    abort("[TF04] accepted invalid detail") if measurements(StringIO.new(s),"TF01",sha,2,digest(s),%w[a b].each)
  end
  abort("[TF04] accepted changed detail") if measurements(StringIO.new(sample),"TF01",sha,2,"a"*64,%w[a b].each)
  abort("[TF04] missed omitted condition") if measurements(StringIO.new(sample),"TF01",sha,2,digest(sample),%w[a b c].each)
  [[%w[a c c x e],["8 duplicate c","7 missing b","9 missing d","9 unexpected x","10 out of order e after x"]],
   [%w[a c b d e],["8 out of order b after c"]]].each do |keys, errors|
    data = sample.lines.take(5).join + keys.map { |v| "| #{v} | 一致 |\n" }.join
    found = []
    ok = measurements(StringIO.new(data),"TF01",sha,5,digest(data),%w[a b c d e].each) { |v| found << v }
    abort("[TF04] wrong diagnostics #{found}") unless !ok && found.sort == errors.map { |v| "TF01.md:"+v }.sort
  end
  records = ["release","output",proof,rows.join("\n")]
  generation = digest("測定結果")
  time = "2026-12-30T10:00:00Z"
  window = instant(time)..instant("2026-12-30T11:00:00Z")
  Dir.mktmpdir do |tmp|
    tmp = File.realpath(tmp)
    Dir.mkdir(tmp+"/sources")
    Dir.mkdir(tmp+"/sources/captures")
    capture = "# TF01 取得記録\n対象コミット #{sha}\n生成記録 SHA-256 #{generation}\n実行 ID #{File.basename(tmp)}\n\n" +
      "| 測定 ID | 取得日時 | 実測値 | 判定 |\n| --- | --- | --- | --- |\n" +
      %w[a b].map { |key| "| #{key} | #{time} | 12 px | 一致 |\n" }.join
    source = "# TF01 実測\n対象コミット #{sha}\n生成記録 SHA-256 #{generation}\n\n" +
      "| 測定 ID | 取得日時 | 実測値 | 記録 | SHA-256 |\n| --- | --- | --- | --- | --- |\n" +
      %w[a b].map { |key| "| #{key} | #{time} | 12 px | [記録](captures/a.md) | #{digest(capture)} |\n" }.join
    errors = []
    check_source = lambda do |data, original=capture, hash=nil|
      File.binwrite(tmp+"/sources/captures/a.md",original)
      bytes = data.gsub(digest(capture),digest(original))
      source_identity(StringIO.new(bytes),"TF01",sha,generation,%w[a b].each,hash || digest(bytes),window,tmp) { |v| errors << v }
    end
    good = check_source.call(source)
    abort("[TF04] measured source identity") unless good &&
      good == check_source.call(source.gsub("\n","\r\n"),capture.gsub("\n","\r\n")) &&
      good == check_source.call(source.gsub("10:00:00Z","19:00:00+09:00"),capture.gsub("10:00:00Z","19:00:00+09:00")) &&
      check_source.call(source.gsub("10:00","11:00"),capture.gsub("10:00","11:00")) &&
      check_source.call(source.gsub("12 px","不一致0件"),capture.gsub("12 px","不一致0件"))
    # Mutate the first capture after the second descriptor has been read.
    files = %w[a b].map { |key| tmp+"/sources/captures/#{key}.md" }
    captures = %w[a b].map { |key| capture.lines.take(7).join + capture.lines.find { |l| l.start_with?("| #{key} |") } }
    split = source.lines.take(6).join + source.lines.last(2).each_with_index.map { |line,i|
      line.sub("captures/a.md","captures/#{File.basename(files[i])}").sub(digest(capture),digest(captures[i]))
    }.join
    [:same,:replace,:rewrite,:link,:remove].each do |action|
      files.each_with_index { |path,i| File.binwrite(path,captures[i]) }
      path = files.first
      plan = Enumerator.new do |out|
        out << "a"
        out << "b"
        case action
        when :replace
          File.binwrite(path+".new",captures.first)
          File.rename(path+".new",path)
        when :rewrite
          stamp = File.mtime(path)
          File.binwrite(path,captures.first.sub("12 px","13 px"))
          File.utime(stamp,stamp,path)
        when :link then File.link(path,path+".alias")
        when :remove then File.unlink(path)
        end
      end
      result = source_identity(StringIO.new(split),"TF01",sha,generation,plan,digest(split),window,tmp)
      abort("[TF04] capture recheck #{action}") unless action == :same ? result == good : !result
      File.unlink(path+".alias") if action == :link
    end
    [source.lines.take(3).join+"未測定\n",source.lines.take(7).join,source+source.lines.last,
     source.sub("| a |","| b |"),source.sub(sha,"b"*40),source.sub("12-30","02-30"),
     source.sub("12 px","13 px"),source.sub("captures/a.md","captures/../a.md"),
     source.sub("captures/a.md","captures/b.md"),source.sub("#{digest(capture)} |","#{'b'*64} |")].each do |bad|
      abort("[TF04] accepted invalid source") if check_source.call(bad)
    end
    abort("[TF04] missing source row diagnostics") unless errors.any? { |v|v.include?("sources/TF01.md:8 missing b") }
    abort("[TF04] accepted changed capture hash") if check_source.call(source.gsub(digest(capture),"c"*64))
    ["   \n",capture.sub("一致","不一致"),capture+capture.lines.last,capture.sub("12 px","13 px"),
     capture.sub(File.basename(tmp),"other")].each do |bad|
      abort("[TF04] accepted invalid capture") if check_source.call(source,bad)
    end
    ["0 件","1 字","12 バイト","0.25 ms","-0.5 px","-1.5 pt","400 %"].each do |valid|
      abort("[TF04] valid measurement") unless check_source.call(source.sub("12 px",valid),capture.sub("12 px",valid))
    end
    ["-3 件","-1 字","-1 バイト","1.5 件","2.5 字","1.5 バイト","-0.1 ms",
     "12 px 不一致","判定保留","取得失敗","未測定","不一致 1件","　"].each do |bad|
      abort("[TF04] failed observation") if check_source.call(source.sub("12 px",bad),capture.sub("12 px",bad))
    end
    abort("[TF04] accepted row outside run") if check_source.call(source.sub("10:00","09:00"),capture.sub("10:00","09:00"))
    abort("[TF04] accepted source substitution") if check_source.call(source,capture,"c"*64)
    abort("[TF08] missing raster variant") if measurement_value?("TF08","白有=一致 白無=一致 黒有=一致")
  end
  attempts = (1..3).map { |n| ["fonts#{n}","snapshot#{n}","run#{n}"] + minimum.keys.map { |id| "#{id}-#{n}" } + [(10*n).to_s,(10*n+5).to_s] }
  abort("[TF04] rejected separate trials") unless independent_runs?(attempts)
  attempts.first.take(22).each_index do |i|
    repeated = attempts.map(&:dup)
    repeated.last[i] = repeated.first[i]
    abort("[TF04] counted duplicate run") if independent_runs?(repeated)
  end
  overlap = attempts.map(&:dup)
  overlap[1][-2] = overlap[0][-1]
  abort("[TF04] counted overlapping runs") if independent_runs?(overlap)
  records.each_index do |i|
    changed = records.dup
    changed[i] += "\n"
    abort("[TF04] missed record change") if evidence_snapshot(records) == evidence_snapshot(changed)
  end
  exit
end

if dir == "--runs"
  abort("[TF04] repeated trial, record, execution or measurement source") unless
    independent_runs?(ARGV.drop(2).map(&:split))
  exit
end

abort("[TF04] wrong release directory") unless dir.match?(/\AWork\/release-#{sha}\.[a-zA-Z0-9]{8}\z/) &&
  File.realpath(dir) == File.expand_path(dir)
records = %w[release.md output.md Acceptance.md Review.md].map do |file|
  path = File.join(dir,file)
  abort("[TF04] invalid #{file}") unless File.file?(path) && File.lstat(path).file? && File.stat(path).nlink == 1
  text = File.binread(path).force_encoding("UTF-8")
  abort("[TF04] invalid UTF-8 in #{file}") unless text.valid_encoding?
  text
end
release, log, acceptance, review = records
release, acceptance, review = [release, acceptance, review].map { |doc| visible(doc) }
require_line(release,"対象コミット ",sha)
require_line(release,"| 検査入力 | ",state+" |")
require_line(release,"| 検査の終了値 | ","0 |")
require_line(release,"| main と backup/main の同期・作業ツリー・Git 設定 | ","開始時と終了時に一致 |")
require_line(acceptance,"測定区分 ","実測")
start_at,finish_at = %w[実行開始 実行終了].map do |label|
  value = acceptance[/^#{label} (\S+)$/,1]
  abort("[TF04] missing #{label}") unless value
  require_line(acceptance,label+" ",value)
  instant(value)
end
abort("[TF04] invalid execution time") unless start_at && finish_at && start_at <= finish_at
window = start_at..finish_at
abort("[TF04] review outside run") unless acceptance.scan(/^- 日時 (\S+)$/).flatten.all? { |v|
  t = instant(v)
  t && window.cover?(t)
}
%w[通常検査 ブラウザ検査].each { |label| require_line(release,"| #{label} | ","合格 |") }
require_line(release,"| 実行記録 | ","[標準出力・標準エラー](output.md)（SHA-256 #{digest(log)}） |")
abort("[TF04] missing release output") unless log.lines.last&.chomp == "    adlaire-design-release-check-ok"
[acceptance,review].each do |text|
  require_line(text,"対象コミット ",sha)
  require_line(text,"未解決 ID ","なし")
end
require_line(review,"検収 SHA-256 ",digest(records[2]))
require_line(acceptance,"検査記録 SHA-256 ",digest(records[0]))
require_line(acceptance,"原稿版 ",inventory.fetch("revision").to_s)
require_line(acceptance,"原稿 SHA-256 ",inventory.fetch("sha256"))
require_line(acceptance,"台帳 SHA-256 ",inventory.fetch("ledgerSha256"))
rows = acceptance.lines(chomp: true).grep(/^\| Adlaire.*\.ttf /)
abort("[TF04] expected five saved fonts") unless rows.size == 5 && fonts.size == 5
abort("[TF04] mixed trial directories") unless rows.map { |row| row.split(" | ")[3] }.uniq.size == 1
fonts.each_with_index do |font,i|
  name, size, hash = font.values_at("filename","bytes","sha256")
  fields = rows[i].split(" | ")
  folder = fields[3].to_s.delete_suffix(" |")
  abort("[TF04] wrong saved font #{name}") unless
    folder.match?(%r{\AWork/typography-[a-zA-Z0-9]{8}/fonts\z}) &&
    name.match?(/\AAdlaire[A-Za-z]+-\d+\.ttf\z/) &&
    rows[i] == "| #{name} | #{size} | #{hash} | #{folder} |"
  path = File.join(folder,name)
  abort("[TF04] changed font #{name}") unless File.realpath(path) == File.expand_path(path) &&
    File.lstat(path).file? && File.stat(path).nlink == 1 && File.size(path) == size &&
    Digest::SHA256.file(path).hexdigest == hash
end
pending = unresolved(review.lines(chomp: true).grep(/\A[[:blank:]]*\|[[:blank:]]*TF/),items,records[2],sha,minimum) do |id,count,hash|
  path = File.join(dir, id + ".md")
  next false unless File.file?(path) && File.lstat(path).file? && File.stat(path).nlink == 1
  File.open(path, "rb") { |io| measurements(io,id,sha,count,hash,keys_for.call(id)) }
end
pending.each do |key|
  n = items.map(&:first).index(key)
  next unless n
  line = acceptance.lines.index { |s| s.chomp == "## #{key[2..-1]}" }
  warn "[TF04] Acceptance.md:#{line.to_i+1} #{key} expected #{minimum.fetch(key[2..-1])} or registered extras, check fields and Review.md row #{n+1}"
end
abort("[TF04] incomplete: #{pending.join(', ')}") unless pending.empty?
folder = rows.first.split(" | ")[3].delete_suffix(" |")
abort("[TF04] unexpected trial files") unless Dir.children(folder).sort == fonts.map { |f| f.fetch("filename") }.sort
generation = IO.popen(["sh","Tools/check/generate.sh","--check-trial",File.dirname(folder)], &:read).strip
abort("[TF04] unverified generation") unless $?.success? && generation.match?(/\A[a-f0-9]{64}\z/)
record = File.read(File.join(File.dirname(folder),"Generation.md"),encoding:"UTF-8")
abort("[TF04] changed generation record") unless digest(record) == generation
require_line(record,"対象コミット ",sha)
require_line(record,"検査入力 ",state)
require_line(acceptance,"生成記録 SHA-256 ",generation)
# Record the native measurement sources independently of the derived TF tables.
source_index = File.join(dir,"Sources.md")
abort("[TF04] missing Sources.md") unless File.file?(source_index) &&
  File.lstat(source_index).file? && File.stat(source_index).nlink == 1
index_bytes = File.binread(source_index).force_encoding("UTF-8")
abort("[TF04] invalid Sources.md") unless index_bytes.valid_encoding?
require_line(acceptance,"測定元 SHA-256 ",digest(index_bytes))
lines = index_bytes.lines(chomp:true)
abort("[TF04] wrong source index") unless lines.shift(5) ==
  ["# 測定元","対象コミット #{sha}","","| 項目 | 記録 | SHA-256 |","| --- | --- | --- |"] &&
  lines.size == minimum.size
source_hashes = minimum.keys.each_with_index.map do |id,i|
  label = "sources/#{id}.md"
  path = File.join(dir,label)
  abort("[TF04] missing source #{label}") unless File.file?(path) && File.lstat(path).file? &&
    File.realpath(path) == File.expand_path(path) && File.stat(path).nlink == 1
  value = Digest::SHA256.file(path).hexdigest
  abort("[TF04] Sources.md:#{i+6} wrong record for #{id}") unless
    lines[i] == "| #{id} | [#{id}](#{label}) | #{value} |"
  identity = File.open(path,"rb") do |io|
    result = source_identity(io,id,sha,generation,keys_for.call(id),value,window,dir) do |message|
      warn "[TF04] #{message}"
    end
    abort("[TF04] #{label}:#{io.lineno} invalid or incomplete measurement source") unless result
    result
  end
  abort("[TF04] changed #{label}") unless value == Digest::SHA256.file(path).hexdigest
  identity
end
puts [folder,evidence_snapshot(records),digest(log),*source_hashes,start_at,finish_at].join(" ")
RUBY
}

typography_evidence=
case "${1:-}" in
  "--verify-typography")
    { [ "$#" -eq 2 ] || [ "$#" -eq 4 ]; } && [ -n "$2" ] || exit 1
    cd "$ROOT"
    shift
    typography_evidence=$1
    RELEASE_SHA=$(git -C "$SOURCE_ROOT" rev-parse HEAD)
    ;;
  "--typography-plan")
    [ "$#" -eq 2 ] || exit 1
    verify_typography --plan "$2"
    exit ;;
  "")
    ;;
  "--release-check")
    RUN_RELEASE_CHECK=1
    RELEASE_SHA=$(git -C "$SOURCE_ROOT" rev-parse HEAD)
    if [ -L "$SOURCE_ROOT/Work" ]; then echo "[QA10] Work must be a local directory" >&2; exit 1; fi
    mkdir -p "$SOURCE_ROOT/Work"
    evidence=$(mktemp -d "$SOURCE_ROOT/Work/release-$RELEASE_SHA.XXXXXXXX")
    exec 3>&1 4>&2
    echo "[Release readiness] checking $RELEASE_SHA, recording $evidence/release.md"
    exec >"$evidence/output.md" 2>&1
    ;;
  *)
    echo "usage: sh Tools/check/check-adlaire-design.sh [--release-check | --typography-plan TFxx | --verify-typography RUN1 [RUN2 RUN3]]" >&2
    exit 1
    ;;
esac

# V13: keep the exit code separate from the release decision.
release_record() {
  result=$1
  [ "$RUN_RELEASE_CHECK" -eq 1 ] || return 0
  decision=保留
  if [ "$result" -ne 0 ]; then decision=配布不可; fi
  cat <<MARKDOWN

## Adlaire-Design-System リリース検査

対象コミット $RELEASE_SHA

| 項目 | 判定 |
| --- | --- |
| 検査の終了値 | $result |
| 検査入力 | ${initial_state:-取得失敗} |
| 固定コピーと原本 | ${snapshot_status}。照合の合間の原本変更は未監視 |
| 実行記録 | [標準出力・標準エラー](output.md)（SHA-256 ${output_sha}） |
| 通常検査 | $normal |
| ブラウザ検査 | $browser_status |
| main と backup/main の同期・作業ツリー・Git 設定 | $sync_status |
| PR のマージと対象 SHA | 保留。GitHub で同一 SHA の確認が必要 |
| GitHub の保護設定 | 保留。設定の照合記録が必要 |
| D08 目視比較 | 保留。画像の照合値、撮影時の版、実フォント、倍率、撮影範囲、初期状態を確認 |
| 5書体の検収 | 保留。TF01〜TF19 の判定と証拠を同じ SHA で照合するまで配布しない |
| 既知の未解決不具合 | 未確認。件数と根拠を記録 |
| 未解決 ID | 未確認 |
| 外部照合の根拠 | 同一 SHA の確認者、日時、対象と結果を追記 |
| 保留理由 | 目視・実機・GitHub の確認記録が未添付 |
| 未検証範囲 | 実機、支援技術、外部連携を含む検査対象外の環境 |
| 配布可否 | ${decision}。全項目の根拠を同一 SHA で確認するまで配布しない |
MARKDOWN
}
finish_check() {
  result=$?
  trap - EXIT
  cd "$SOURCE_ROOT"
  if [ -n "${TMP_DIR:-}" ]; then rm -rf "$TMP_DIR"; fi
  if [ -n "$evidence" ]; then
    exec 1>&3 2>&4 3>&- 4>&-
    # Indent the original output as a Markdown code block. Keep a byte
    # comparison until the saved log has been read back successfully.
    ruby -e '
      path = ARGV.fetch(0)
      raw = File.binread(path)
      formatted = raw.lines.map { |line| "    " + line }.join
      File.binwrite(path + ".pending", formatted)
      abort("[QA10] output verification failed") unless File.binread(path + ".pending").gsub(/^    /, "") == raw
      File.rename(path + ".pending", path)
    ' "$evidence/output.md"
    output_sha=$(ruby -rdigest -e 'puts Digest::SHA256.file(ARGV[0]).hexdigest' "$evidence/output.md")
    release_record "$result" >"$evidence/release.md"
    sed 's/^    //' "$evidence/output.md"
    cat "$evidence/release.md"
    echo "[QA10] $evidence/release.md"
  fi
  exit "$result"
}
TMP_DIR=
trap finish_check EXIT
trap 'exit 1' HUP INT TERM
normal=失敗
browser_status=未実施
sync_status=未確認
initial_state=$(sh "$TOOL_DIR/generate.sh" --inspect-contract)
check_generation_state() {
  snapshot_status=照合失敗
  final_state=$(sh "$TOOL_DIR/generate.sh" --inspect-contract)
  [ "$initial_state" = "$final_state" ] || fail "V02" "Repository inputs changed during validation. Expected $initial_state, got $final_state."
  if [ "$RUN_RELEASE_CHECK" -eq 1 ]; then
    source_state=$(sh "$SOURCE_TOOL_DIR/generate.sh" --inspect-contract)
    [ "$initial_state" = "$source_state" ] || fail "QA06" "Source changed during validation. Expected $initial_state, got $source_state."
    snapshot_status=照合時点で一致
  fi
}

# QA06: resolve the directory once. mktemp preserves repeated separators
# in TMPDIR, whereas File.expand_path collapses them when resolving links.
make_check_directory() (
  directory=$(mktemp -d "$1/adlaire-design-check.XXXXXXXX") || exit 1
  CDPATH= cd -P -- "$directory" && pwd -P
)
TMP_DIR=$(make_check_directory "${TMPDIR:-/tmp}")

fail() {
  family=$1
  message=$2
  echo "[$family] $message" >&2
  exit 1
}

require_path() {
  if [ ! -e "$ROOT/$1" ]; then
    fail "Repository structure" "missing required path: $1"
  fi
}

require_dir() {
  if [ ! -d "$ROOT/$1" ]; then
    fail "Repository structure" "required path must be a directory: $1"
  fi
}

require_text() {
  file=$1
  text=$2
  family=${3:-Contract text}
  if ! grep -F -- "$text" "$ROOT/$file" >/dev/null 2>&1; then
    fail "$family" "$file missing required text: $text"
  fi
}

require_local_git_config() {
  key=$1
  expected=$2
  actual=$(git -C "$SOURCE_ROOT" config --local --get "$key" 2>/dev/null || printf '%s' '<unset>')
  effective=$(git -C "$SOURCE_ROOT" config --get "$key" 2>/dev/null || printf '%s' '<unset>')
  if [ "$effective" != "$expected" ]; then
    fail "Release readiness" "effective Git config $key must be $expected; found $effective."
  fi
  if [ "$actual" != "$expected" ]; then
    fail "Release readiness" "local Git config $key must be $expected; found $actual."
  fi
}

# QA06: use a single commit tree for static checks, Docker and the browser.
# Git settings and ignored local artifacts still belong to the real checkout.
prepare_release_tree() {
  git -C "$SOURCE_ROOT" archive --format=tar -o "$TMP_DIR/source.tar" "$RELEASE_SHA"
  ROOT="$TMP_DIR/snapshot"
  TOOL_DIR="$ROOT/Tools/check"
  mkdir "$ROOT"
  tar -xf "$TMP_DIR/source.tar" -C "$ROOT"
  check_generation_state
  cd "$ROOT"
}
if [ "$RUN_RELEASE_CHECK" -eq 1 ]; then prepare_release_tree; fi
require_path "$CONTRACT_MANIFEST"

TMP_DIR="$TMP_DIR" ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"
require "digest"

root = ENV.fetch("ROOT")
manifest_path = File.join(root, ENV.fetch("CONTRACT_MANIFEST"))
manifest = JSON.parse(File.read(manifest_path))
abort("[Contract manifest] contractManifestVersion must be 1.") unless manifest.fetch("contractManifestVersion") == 1

def require_unique_values(values, label)
  counts = Hash.new(0)
  values.each { |value| counts[value] += 1 }
  duplicates = counts.select { |_value, count| count > 1 }.keys
  abort("[Contract manifest] duplicate #{label}: #{duplicates.join(", ")}") unless duplicates.empty?
end

def require_existing_file(root, path, label)
  abort("[Contract manifest] #{label} must not be empty.") if path.to_s.empty?
  abort("[Contract manifest] #{label} missing file: #{path}") unless File.file?(File.join(root, path))
end

def require_existing_directory(root, path, label)
  abort("[Contract manifest] #{label} must not be empty.") if path.to_s.empty?
  abort("[Contract manifest] #{label} missing directory: #{path}") unless File.directory?(File.join(root, path))
end

deno = manifest.fetch("denoValidation")
abort("[Contract manifest] Deno validation must require Deno for complete release evidence.") unless deno.fetch("completeEvidenceRequiresDeno") == true
abort("[Contract manifest] Deno validation executionMode must be local-docker.") unless deno.fetch("executionMode") == "local-docker"
abort("[Contract manifest] Deno dockerImage must use denoland/deno.") unless deno.fetch("dockerImage").start_with?("denoland/deno:")
abort("[Contract manifest] Deno dockerDigest must be pinned by sha256.") unless deno.fetch("dockerDigest").start_with?("sha256:")
abort("[Contract manifest] Deno dockerReference must combine dockerImage and dockerDigest.") unless deno.fetch("dockerReference") == "#{deno.fetch("dockerImage")}@#{deno.fetch("dockerDigest")}"
abort("[Contract manifest] Deno required failure message must mention local Docker Deno validation.") unless deno.fetch("requiredFailureMessage").include?("local Docker Deno validation")
abort("[Contract manifest] bug-fix-zero validation principle must mention zero known check failures.") unless deno.fetch("bugFixZeroPrinciple").include?("zero known check failures")
abort("[Contract manifest] bug-fix-zero validation principle must mention zero unresolved bugs.") unless deno.fetch("bugFixZeroPrinciple").include?("zero unresolved bugs")

format_targets = deno.fetch("formatTargets")
abort("[Contract manifest] Deno format targets must not be empty.") if format_targets.empty?
require_unique_values(format_targets, "Deno format target")
abort("[Contract manifest] Deno format targets must include TypeScript root.") unless format_targets.include?("TypeScript")
format_targets.each do |target|
  abort("[Contract manifest] Deno format target must stay under TypeScript: #{target}") unless target == "TypeScript" || target.start_with?("TypeScript/")
  path = File.join(root, target)
  abort("[Contract manifest] Deno format target missing path: #{target}") unless File.file?(path) || File.directory?(path)
end
targets = deno.fetch("typeCheckTargets")
entries = Dir.chdir(root) { Dir.glob("TypeScript/{UI,EditorUI}/*.ts") + Dir.glob("TypeScript/*/index.ts") + ["TypeScript/JavaScript/generate.ts", "TypeScript/Tests/browser.ts"] }
missing_entries = entries - targets
abort("[Deno type-check target coverage] missing: #{missing_entries.join(", ")}") unless missing_entries.empty?
abort("[Contract manifest] Deno type-check targets must not be empty.") if targets.empty?
require_unique_values(targets, "Deno type-check target")
targets.each do |target|
  require_existing_file(root, target, "Deno type-check target")
end
test_targets = deno.fetch("testTargets")
abort("[Contract manifest] Deno test targets must not be empty.") if test_targets.empty?
require_unique_values(test_targets, "Deno test target")
actual_tests = Dir.chdir(root) { Dir.glob("TypeScript/Tests/**/*.test.ts").sort }
missing_tests = actual_tests - test_targets
extra_tests = test_targets - actual_tests
abort("[Deno unit test target coverage] missing targets: #{missing_tests.join(", ")}") unless missing_tests.empty?
abort("[Deno unit test target coverage] unexpected targets: #{extra_tests.join(", ")}") unless extra_tests.empty?
test_targets.each do |target|
  abort("[Contract manifest] Deno test target must be TypeScript test source: #{target}") unless target.start_with?("TypeScript/Tests/") && target.end_with?(".test.ts")
  require_existing_file(root, target, "Deno test target")
end

pairs = manifest.fetch("generatedJavaScriptPairs")
abort("[Contract manifest] generatedJavaScriptPairs must not be empty.") if pairs.empty?
require_unique_values(pairs.map { |pair| pair.fetch("label") }, "generated JavaScript label")
require_unique_values(pairs.map { |pair| pair.fetch("source") }, "generated JavaScript source")
require_unique_values(pairs.map { |pair| pair.fetch("generated") }, "generated JavaScript output")
pairs.each do |pair|
  %w[label source generated header].each do |field|
    abort("[Contract manifest] generated JavaScript pair missing #{field}.") if pair.fetch(field).to_s.empty?
  end
  abort("[Contract manifest] #{pair.fetch("label")} bytes must be positive.") unless pair.fetch("bytes").is_a?(Integer) && pair.fetch("bytes").positive?
  abort("[Contract manifest] #{pair.fetch("label")} sha256 must be a lowercase SHA-256 digest.") unless pair.fetch("sha256").match?(/\A[0-9a-f]{64}\z/)
  require_existing_file(root, pair.fetch("source"), "#{pair.fetch("label")} source")
  require_existing_file(root, pair.fetch("generated"), "#{pair.fetch("label")} generated")
  generated_path = File.join(root, pair.fetch("generated"))
  generated_bytes = File.binread(generated_path)
  actual_sha256 = Digest::SHA256.hexdigest(generated_bytes)
  abort("[Contract manifest] #{pair.fetch("generated")} byte size mismatch: #{generated_bytes.bytesize}") unless generated_bytes.bytesize == pair.fetch("bytes")
  abort("[Contract manifest] #{pair.fetch("generated")} SHA-256 mismatch: #{actual_sha256}") unless actual_sha256 == pair.fetch("sha256")
  parity_terms = pair.fetch("parityTerms")
  abort("[Contract manifest] #{pair.fetch("label")} parityTerms must not be empty.") if parity_terms.empty?
  abort("[Contract manifest] #{pair.fetch("label")} parityTerms must not contain empty terms.") if parity_terms.any?(&:empty?)
  require_unique_values(parity_terms, "#{pair.fetch("label")} parity term")
end

coverage = manifest.fetch("contractCoverage")
abort("[Contract manifest] minimumComponentContractCount must be positive.") unless coverage.fetch("minimumComponentContractCount").positive?
abort("[Contract manifest] minimumInteractionContractCount must be positive.") unless coverage.fetch("minimumInteractionContractCount").positive?
required_coverage = coverage.fetch("requiredComponentCoverage")
require_unique_values(required_coverage, "required component coverage")
abort("[Contract manifest] requiredComponentCoverage must include catalog and sample.") unless (required_coverage & %w[catalog sample]).sort == %w[catalog sample]
contract_docs = coverage.fetch("requiredContractDocs")
abort("[Contract manifest] requiredContractDocs must not be empty.") if contract_docs.empty?
require_unique_values(contract_docs, "required contract doc")
contract_docs.each { |path| require_existing_file(root, path, "required contract doc") }

css_targets = manifest.fetch("generatedCssTargets")
abort("[Contract manifest] generatedCssTargets must not be empty.") if css_targets.empty?
require_unique_values(css_targets.map { |target| target.fetch("path") }, "generated CSS target path")
css_targets.each do |target|
  %w[path kind firstLine].each do |field|
    abort("[Contract manifest] generatedCssTargets entry missing #{field}.") if target.fetch(field).to_s.empty?
  end
  abort("[Contract manifest] generatedCssTargets invalid kind: #{target.fetch("kind")}") unless %w[token ui editor-ui].include?(target.fetch("kind"))
  require_existing_file(root, target.fetch("path"), "generatedCssTargets path")
end

token_categories = manifest.fetch("tokenCategories")
abort("[Contract manifest] tokenCategories must not be empty.") if token_categories.empty?
require_unique_values(token_categories.keys, "token category path")
token_categories.each do |path, category|
  require_existing_file(root, path, "token category path")
  abort("[Contract manifest] tokenCategories keys must be token CSS files: #{path}") unless path.start_with?("Tokens/") && path.end_with?(".css")
  abort("[Contract manifest] tokenCategories category must not be empty: #{path}") if category.to_s.empty?
end
token_target_paths = css_targets.select { |target| target.fetch("kind") == "token" }.map { |target| target.fetch("path") }.sort
abort("[Contract manifest] tokenCategories must match token generatedCssTargets.") unless token_categories.keys.sort == token_target_paths

editor_runtime_modules = manifest.fetch("editorRuntimeModules")
abort("[Contract manifest] editorRuntimeModules must not be empty.") if editor_runtime_modules.empty?
require_unique_values(editor_runtime_modules.map { |entry| entry.fetch("file") }, "editor runtime module file")
require_unique_values(editor_runtime_modules.map { |entry| entry.fetch("module") }, "editor runtime module name")
editor_runtime_modules.each do |entry|
  %w[file module responsibility requiredExports].each do |field|
    abort("[Contract manifest] editorRuntimeModules entry missing #{field}.") if entry.fetch(field).to_s.empty?
  end
  abort("[Contract manifest] editorRuntimeModules file must be inside TypeScript/Editor: #{entry.fetch("file")}") unless entry.fetch("file").start_with?("TypeScript/Editor/") && entry.fetch("file").end_with?(".ts")
  abort("[Contract manifest] editorRuntimeModules module must match file basename: #{entry.fetch("module")}") unless File.basename(entry.fetch("file")) == entry.fetch("module")
  require_existing_file(root, entry.fetch("file"), "editor runtime module file")
  required_exports = entry.fetch("requiredExports")
  abort("[Contract manifest] editorRuntimeModules #{entry.fetch("module")} requiredExports must not be empty.") if required_exports.empty?
  abort("[Contract manifest] editorRuntimeModules #{entry.fetch("module")} requiredExports must not contain empty terms.") if required_exports.any?(&:empty?)
  require_unique_values(required_exports, "editor runtime module required export #{entry.fetch("module")}")
end

asset_inventory = manifest.fetch("assetInventory")
abort("[Contract manifest] assetInventory iconCount must be positive.") unless asset_inventory.fetch("iconCount").positive?
abort("[Contract manifest] assetInventory iconFilePattern must not be empty.") if asset_inventory.fetch("iconFilePattern").empty?
abort("[Contract manifest] assetInventory brandFilePattern must not be empty.") if asset_inventory.fetch("brandFilePattern").empty?
required_brand_assets = asset_inventory.fetch("requiredBrandAssets")
abort("[Contract manifest] assetInventory requiredBrandAssets must not be empty.") if required_brand_assets.empty?
require_unique_values(required_brand_assets, "required brand asset")
required_brand_assets.each { |path| require_existing_file(root, path, "required brand asset") }
brand_support_files = asset_inventory.fetch("brandSupportFiles")
require_unique_values(brand_support_files, "brand support file")

documentation_governance = manifest.fetch("documentationGovernance")
documentation_terms = documentation_governance.fetch("requiredTerms")
abort("[Contract manifest] documentationGovernance requiredTerms must not be empty.") if documentation_terms.empty?
require_unique_values(documentation_terms, "documentation governance required term")
abort("[Contract manifest] documentationGovernance requiredTerms must include JSON check contract manifest.") unless documentation_terms.include?("JSON check contract manifest")

# Check each policy owner separately. A rule in a different document cannot cover a deletion.
rules = documentation_governance["dataIntegrityRules"]
general = %w[preservation comparison rollback markdown retireOldFormat zeroBugs]
editor = %w[preservation atomicEdit isolatedSnapshots requestVersion]
expected = general | editor
abort("[Data integrity] dataIntegrityRules must be an object.") unless rules.is_a?(Hash)
missing = expected - rules.keys
unknown = rules.keys - expected
abort("[Data integrity] missing rules: #{missing.join(", ")}") unless missing.empty?
abort("[Data integrity] unknown rules: #{unknown.join(", ")}") unless unknown.empty?
rules.each do |key, text|
  abort("[Data integrity] invalid rule: #{key}") unless text.is_a?(String) && !text.strip.empty? && !text.match?(/[\r\n]/)
end
require_unique_values(rules.values, "data integrity rule")

owners = { "AGENTS.md" => general, "Docs/Master_Spec" => general, "Docs/Editor_Master_Spec" => editor }
owners.each do |path, keys|
  require_existing_file(root, path, "data integrity policy")
  text = File.read(File.join(root, path), encoding: "UTF-8")
  abort("[Data integrity] invalid UTF-8: #{path}") unless text.valid_encoding?
  # Only count policy bullets, not commented-out text or fenced examples.
  lines = text.gsub(/<!--.*?(?:-->|\z)/m, "").gsub(/^ {0,3}(`{3,}|~{3,})[^\n]*\n.*?(?:^ {0,3}\1[ \t]*$|\z)/m, "").lines.map(&:chomp)
  heading = "## データ保全とデータ整合性"
  abort("[Data integrity] #{path} must contain one #{heading} section.") unless lines.count(heading) == 1
  section = lines.drop(lines.index(heading) + 1).take_while { |line| !line.start_with?("#") }
  keys.each do |key|
    abort("[Data integrity] #{path} must contain exactly one matching rule: #{key}") unless section.count("- #{rules.fetch(key)}") == 1
  end
end

inventory = manifest.fetch("repositoryInventory")
inventory_file_groups = %w[rootFiles documents brandFiles sampleSupport tooling generatedCss generatedJavaScript]
inventory_file_groups.each do |group|
  values = inventory.fetch(group)
  abort("[Contract manifest] repositoryInventory #{group} must not be empty.") if values.empty?
  require_unique_values(values, "repositoryInventory #{group}")
  values.each { |path| require_existing_file(root, path, "repositoryInventory #{group}") }
end
typescript_sources_by_group = inventory.fetch("typescriptSources")
typescript_source_groups = %w[css javascript ui editorUi editor typography tests]
missing_ts_groups = typescript_source_groups - typescript_sources_by_group.keys
extra_ts_groups = typescript_sources_by_group.keys - typescript_source_groups
abort("[Contract manifest] repositoryInventory typescriptSources missing groups: #{missing_ts_groups.join(", ")}") unless missing_ts_groups.empty?
abort("[Contract manifest] repositoryInventory typescriptSources has unknown groups: #{extra_ts_groups.join(", ")}") unless extra_ts_groups.empty?
typescript_group_prefixes = {
  "css" => "TypeScript/CSS/",
  "javascript" => "TypeScript/JavaScript/",
  "ui" => "TypeScript/UI/",
  "editorUi" => "TypeScript/EditorUI/",
  "editor" => "TypeScript/Editor/",
  "typography" => "TypeScript/Typography/",
  "tests" => "TypeScript/Tests/",
}
typescript_sources = typescript_source_groups.flat_map do |group|
  values = typescript_sources_by_group.fetch(group)
  abort("[Contract manifest] repositoryInventory typescriptSources #{group} must not be empty.") if values.empty?
  abort("[Contract manifest] repositoryInventory typescriptSources #{group} must be sorted.") unless values == values.sort
  require_unique_values(values, "repositoryInventory typescriptSources #{group}")
  values.each do |path|
    abort("[Contract manifest] repositoryInventory typescriptSources #{group} must be TypeScript files: #{path}") unless path.start_with?(typescript_group_prefixes.fetch(group)) && path.end_with?(".ts")
    require_existing_file(root, path, "repositoryInventory typescriptSources #{group}")
  end
  values
end
require_unique_values(typescript_sources, "repositoryInventory TypeScript source")
source_hashes = manifest.fetch("javaScriptSourceHashes")
inputs = pairs.map { |pair| pair.fetch("source") } | typescript_sources_by_group.fetch("editor") | ["TypeScript/UI/dom.ts"]
abort("[JavaScript source integrity] source inventory mismatch") unless source_hashes.keys.sort == inputs.sort
inputs.each do |path|
  actual = Digest::SHA256.file(File.join(root, path)).hexdigest
  abort("[JavaScript source integrity] #{path} changed; review generated output before updating SHA-256: #{actual}") unless actual == source_hashes.fetch(path)
end
actual_ts_sources = Dir.chdir(root) { Dir.glob("TypeScript/**/*.ts").sort }
missing_ts_sources = actual_ts_sources - typescript_sources
extra_ts_sources = typescript_sources - actual_ts_sources
abort("[Contract manifest] repositoryInventory typescriptSources missing actual sources: #{missing_ts_sources.join(", ")}") unless missing_ts_sources.empty?
abort("[Contract manifest] repositoryInventory typescriptSources has missing files: #{extra_ts_sources.join(", ")}") unless extra_ts_sources.empty?
missing_deno_inventory = targets - typescript_sources
abort("[Contract manifest] Deno type-check targets missing from TypeScript source inventory: #{missing_deno_inventory.join(", ")}") unless missing_deno_inventory.empty?
missing_test_inventory = test_targets - typescript_sources
abort("[Contract manifest] Deno test targets missing from TypeScript source inventory: #{missing_test_inventory.join(", ")}") unless missing_test_inventory.empty?
missing_pair_inventory = pairs.map { |pair| pair.fetch("source") } - typescript_sources
abort("[Contract manifest] generated JavaScript pair sources missing from TypeScript source inventory: #{missing_pair_inventory.join(", ")}") unless missing_pair_inventory.empty?
editor_inventory_sources = typescript_sources_by_group.fetch("editor")
editor_runtime_sources = editor_runtime_modules.map { |entry| entry.fetch("file") }
missing_editor_modules = editor_inventory_sources - editor_runtime_sources
extra_editor_modules = editor_runtime_sources - editor_inventory_sources
abort("[Contract manifest] editorRuntimeModules missing TypeScript editor sources: #{missing_editor_modules.join(", ")}") unless missing_editor_modules.empty?
abort("[Contract manifest] editorRuntimeModules has non-inventory sources: #{extra_editor_modules.join(", ")}") unless extra_editor_modules.empty?
required_files = inventory.fetch("requiredFiles")
required_directories = inventory.fetch("requiredDirectories")
abort("[Contract manifest] repositoryInventory requiredFiles must not be empty.") if required_files.empty?
abort("[Contract manifest] repositoryInventory requiredDirectories must not be empty.") if required_directories.empty?
require_unique_values(required_files, "repository required file")
require_unique_values(required_directories, "repository required directory")
required_files.each { |path| require_existing_file(root, path, "repository required file") }
required_directories.each { |path| require_existing_directory(root, path, "repository required directory") }

grouped_required_files = inventory_file_groups.flat_map { |group| inventory.fetch(group) }
missing_grouped_files = grouped_required_files - required_files
extra_required_files = required_files - grouped_required_files
abort("[Contract manifest] repositoryInventory requiredFiles missing grouped files: #{missing_grouped_files.join(", ")}") unless missing_grouped_files.empty?
abort("[Contract manifest] repositoryInventory requiredFiles has ungrouped files: #{extra_required_files.join(", ")}") unless extra_required_files.empty?

css_manifest = File.read(File.join(root, "TypeScript/CSS/manifest.ts"))
css_manifest_targets = css_manifest.scan(/path: "([^"]+\.css)"/).flatten
generated_css = inventory.fetch("generatedCss")
css_target_paths = css_targets.map { |target| target.fetch("path") }
missing_css_targets = generated_css - css_target_paths
extra_css_targets = css_target_paths - generated_css
abort("[Contract manifest] generatedCssTargets missing generatedCss entries: #{missing_css_targets.join(", ")}") unless missing_css_targets.empty?
abort("[Contract manifest] generatedCssTargets has non-generatedCss entries: #{extra_css_targets.join(", ")}") unless extra_css_targets.empty?
abort("[Contract manifest] generatedCssTargets order must match repositoryInventory generatedCss.") unless css_target_paths == generated_css
missing_css_inventory = css_manifest_targets - generated_css
extra_css_inventory = generated_css - css_manifest_targets
abort("[Contract manifest] repositoryInventory generatedCss missing CSS_TARGETS: #{missing_css_inventory.join(", ")}") unless missing_css_inventory.empty?
abort("[Contract manifest] repositoryInventory generatedCss has non-CSS_TARGETS: #{extra_css_inventory.join(", ")}") unless extra_css_inventory.empty?

generated_javascript = inventory.fetch("generatedJavaScript")
pair_generated_outputs = pairs.map { |pair| pair.fetch("generated") }
missing_js_inventory = pair_generated_outputs - generated_javascript
extra_js_inventory = generated_javascript - pair_generated_outputs
abort("[Contract manifest] repositoryInventory generatedJavaScript missing pair outputs: #{missing_js_inventory.join(", ")}") unless missing_js_inventory.empty?
abort("[Contract manifest] repositoryInventory generatedJavaScript has non-pair outputs: #{extra_js_inventory.join(", ")}") unless extra_js_inventory.empty?

sample_load_order = inventory.fetch("sampleLoadOrder")
sample_stylesheets = sample_load_order.fetch("stylesheets")
sample_scripts = sample_load_order.fetch("scripts")
abort("[Contract manifest] repositoryInventory sampleLoadOrder stylesheets must not be empty.") if sample_stylesheets.empty?
abort("[Contract manifest] repositoryInventory sampleLoadOrder scripts must not be empty.") if sample_scripts.empty?
require_unique_values(sample_stylesheets, "repositoryInventory sampleLoadOrder stylesheet")
require_unique_values(sample_scripts, "repositoryInventory sampleLoadOrder script")
sample_stylesheets.each do |path|
  abort("[Contract manifest] repositoryInventory sampleLoadOrder stylesheet must be CSS: #{path}") unless path.end_with?(".css")
  require_existing_file(root, path, "repositoryInventory sampleLoadOrder stylesheet")
end
sample_scripts.each do |path|
  abort("[Contract manifest] repositoryInventory sampleLoadOrder script must be JavaScript: #{path}") unless path.end_with?(".js")
  require_existing_file(root, path, "repositoryInventory sampleLoadOrder script")
end
expected_sample_stylesheets = generated_css + ["Samples/design/sample.css"]
missing_sample_stylesheets = expected_sample_stylesheets - sample_stylesheets
extra_sample_stylesheets = sample_stylesheets - expected_sample_stylesheets
abort("[Contract manifest] repositoryInventory sampleLoadOrder stylesheets missing files: #{missing_sample_stylesheets.join(", ")}") unless missing_sample_stylesheets.empty?
abort("[Contract manifest] repositoryInventory sampleLoadOrder stylesheets has unexpected files: #{extra_sample_stylesheets.join(", ")}") unless extra_sample_stylesheets.empty?
abort("[Contract manifest] repositoryInventory sampleLoadOrder stylesheets must follow generatedCss order then sample CSS.") unless sample_stylesheets == expected_sample_stylesheets
expected_sample_scripts = generated_javascript + ["Samples/design/sample.js"]
missing_sample_scripts = expected_sample_scripts - sample_scripts
extra_sample_scripts = sample_scripts - expected_sample_scripts
abort("[Contract manifest] repositoryInventory sampleLoadOrder scripts missing files: #{missing_sample_scripts.join(", ")}") unless missing_sample_scripts.empty?
abort("[Contract manifest] repositoryInventory sampleLoadOrder scripts has unexpected files: #{extra_sample_scripts.join(", ")}") unless extra_sample_scripts.empty?
abort("[Contract manifest] repositoryInventory sampleLoadOrder scripts must load sample JavaScript last.") unless sample_scripts.last == "Samples/design/sample.js"

visual = manifest.fetch("visualBaseline")
reference = visual.fetch("reference")
sample = visual.fetch("sample")
require_existing_file(root, reference, "Visual Baseline reference")
require_existing_file(root, sample, "Visual Baseline sample")
reference_path = File.join(root, reference)
actual_sha256 = Digest::SHA256.file(reference_path).hexdigest
actual_bytes = File.size(reference_path)
abort("[Visual baseline contract] #{reference} SHA-256 mismatch: #{actual_sha256}") unless actual_sha256 == visual.fetch("sha256")
abort("[Visual baseline contract] #{reference} size mismatch: #{actual_bytes}") unless actual_bytes == visual.fetch("bytes")
File.open(reference_path, "rb") do |file|
  header = file.read(24)
  abort("[Visual baseline contract] #{reference} must be a PNG reference screenshot.") unless header && header.bytesize == 24 && header.start_with?("\x89PNG\r\n\x1a\n".b)
  width = header[16, 4].unpack("N").first
  height = header[20, 4].unpack("N").first
  abort("[Visual baseline contract] #{reference} width mismatch: #{width}") unless width == visual.fetch("width")
  abort("[Visual baseline contract] #{reference} height mismatch: #{height}") unless height == visual.fetch("height")
end
required_terms = visual.fetch("requiredTerms")
required_docs = visual.fetch("requiredDocs")
require_unique_values(required_terms, "Visual Baseline required term")
require_unique_values(required_docs, "Visual Baseline required doc")
required_docs.each do |doc|
  require_existing_file(root, doc, "Visual Baseline required doc")
  text = File.read(File.join(root, doc))
  abort("[Visual baseline contract] #{doc} missing contract manifest reference.") unless text.include?(ENV.fetch("CONTRACT_MANIFEST"))
  missing_terms = required_terms.reject { |term| text.include?(term) }
  abort("[Visual baseline contract] #{doc} missing terms: #{missing_terms.join(", ")}") unless missing_terms.empty?
end
procedure = visual.fetch("procedure")
abort("[Visual baseline contract] procedure captureSurface must match sample.") unless procedure.fetch("captureSurface") == sample
abort("[Visual baseline contract] procedure viewportWidth must match width.") unless procedure.fetch("viewportWidth") == visual.fetch("width")
abort("[Visual baseline contract] procedure viewportHeight must match height.") unless procedure.fetch("viewportHeight") == visual.fetch("height")
abort("[Visual baseline contract] procedure reviewUnit must mention Reference screenshot changes require.") unless procedure.fetch("reviewUnit").include?("Reference screenshot changes require")
abort("[Visual baseline contract] procedure evidenceMode must mention local browser visual review.") unless procedure.fetch("evidenceMode").include?("local browser visual review")

%w[typeCheckTargets formatTargets testTargets dockerReference requiredFailureMessage bugFixZeroPrinciple].each do |key|
  File.open(File.join(ENV.fetch("TMP_DIR"), key), "w") { |file| file.puts deno.fetch(key) }
end
RUBY

DENO_TYPECHECK_TARGETS=$(cat "$TMP_DIR/typeCheckTargets")
DENO_FORMAT_TARGETS=$(cat "$TMP_DIR/formatTargets")
DENO_TEST_TARGETS=$(cat "$TMP_DIR/testTargets")
DENO_DOCKER_REFERENCE=$(cat "$TMP_DIR/dockerReference")
[ "$DENO_DOCKER_REFERENCE" = "${initial_state% *}" ] || fail "Generation" "Docker image changed during validation."
DENO_REQUIRED_FAILURE_MESSAGE=$(cat "$TMP_DIR/requiredFailureMessage")
DENO_BUG_FIX_ZERO_PRINCIPLE=$(cat "$TMP_DIR/bugFixZeroPrinciple")

if git -C "$SOURCE_ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git -C "$SOURCE_ROOT" ls-files -- Work/ >"$TMP_DIR/tracked-work"
  [ ! -s "$TMP_DIR/tracked-work" ] || fail "Ignored local artifact policy" "Work/ must contain only local, untracked files."
fi

find "$ROOT" -mindepth 1 -maxdepth 1 \
  ! \( -name 'Work' -type d \) \
  ! -name '.git' \
  ! -name '.gitignore' \
  ! -name '.DS_Store' \
  ! -name 'AGENTS.md' \
  ! -name 'README.md' \
  ! -name 'LICENSE' \
  ! -name 'Docs' \
  ! -name 'Tokens' \
  ! -name 'UI' \
  ! -name 'EditorUI' \
  ! -name 'TypeScript' \
  ! -name 'Icons' \
  ! -name 'Brand' \
  ! -name 'Samples' \
  ! -name 'Tools' \
  -print >"$TMP_DIR/unexpected-top-level"

if [ -s "$TMP_DIR/unexpected-top-level" ]; then
  echo "[Repository structure] unexpected top-level entries:" >&2
  cat "$TMP_DIR/unexpected-top-level" >&2
  exit 1
fi

find "$ROOT/Docs" -type f \
  ! -name 'Master_Spec' \
  ! -name 'Editor_Master_Spec' \
  ! -name 'Component_Contract_Matrix' \
  ! -name 'Document_Index' \
  ! -name 'README.en.md' \
  ! -name 'README.ja.md' \
  ! -name 'Generic_Component_Catalog' \
  ! -name 'Admin_UI_Catalog' \
  ! -name 'WYSIWYG_Editor_UI_Catalog' \
  ! -name 'Icon_Set_Catalog' \
  ! -name 'Brand_Asset_Catalog' \
  ! -name 'Pending_Tasks' \
  -print >"$TMP_DIR/unexpected-docs"

if [ -s "$TMP_DIR/unexpected-docs" ]; then
  echo "[Documentation inventory] unexpected Docs files:" >&2
  cat "$TMP_DIR/unexpected-docs" >&2
  exit 1
fi

if find "$ROOT/TypeScript" -type f ! -name '*.ts' | grep . >/dev/null 2>&1; then
  fail "TypeScript source boundary" "TypeScript/ must contain only .ts files."
fi

if find "$ROOT/TypeScript/CSS" -mindepth 1 -type d | grep . >/dev/null 2>&1; then
  fail "TypeScript CSS boundary" "TypeScript/CSS must not contain nested directories."
fi

if find "$ROOT/TypeScript/Editor" -mindepth 1 -type d | grep . >/dev/null 2>&1; then
  fail "Editor runtime boundary" "TypeScript/Editor must stay flat."
fi

if find "$ROOT/TypeScript/Tests" -mindepth 1 -type d | grep . >/dev/null 2>&1; then
  fail "Deno validation" "TypeScript/Tests must stay flat."
fi

require_text "AGENTS.md" "構造化設定ファイルはJSONに統一" "Development configuration policy"
require_text "Docs/Master_Spec" "開発、ビルド、生成、検査、リリース検査の構造化設定には JSON のみを使う" "Development configuration policy"
require_text \
  "Docs/Master_Spec" \
  "YAML を技術選定から除外する" \
  "Development configuration policy"
require_text "Docs/Master_Spec" "出力先（Generated output placement contract）は JSON 台帳に記録した場所に限る" "Generated output placement contract"
require_text "Docs/Master_Spec" "全 TypeScript ファイルを JSON 台帳と検査の両方に登録する" "TypeScript source inventory contract"
require_text "Docs/Master_Spec" "正本・生成物・見本の区分（Source/output/sample boundary contract）を守る" "Source/output/sample boundary contract"

check_local_artifacts() (
ROOT=$1
find "$ROOT" \
  \( -path "$ROOT/.git" -o -path "$ROOT/.github" \) -prune -o \
  \( -name 'package.json' \
    -o -name 'package-lock.json' \
    -o -name 'npm-shrinkwrap.json' \
    -o -name 'node_modules' \
    -o -name '.npmrc' \
    -o -name 'yarn.lock' \
    -o -name '.yarnrc' \
    -o -name '.yarnrc.yml' \
    -o -name 'pnpm-lock.yaml' \
    -o -name 'pnpm-workspace.yaml' \
    -o -name 'bun.lock' \
    -o -name 'bun.lockb' \
    -o -name 'webpack.config.*' \
    -o -name 'vite.config.*' \
    -o -name 'rollup.config.*' \
    -o -name 'parcel.config.*' \
    -o -name 'postcss.config.*' \
    -o -name 'tailwind.config.*' \
    -o -name 'babel.config.*' \
    -o -name '.babelrc' \
    -o -name 'gulpfile.*' \
    -o -name 'gruntfile.*' \
    -o -name 'tsup.config.*' \
    -o -name 'esbuild.config.*' \) \
  -print >"$TMP_DIR/forbidden-node-build-files"

if [ -s "$TMP_DIR/forbidden-node-build-files" ]; then
  echo "[Dependency policy] npm, Node, and external frontend build configuration files are prohibited:" >&2
  cat "$TMP_DIR/forbidden-node-build-files" >&2
  exit 1
fi

find "$ROOT" -type f \( -iname '*.yml' -o -iname '*.yaml' \) \
  ! -path "$ROOT/.git/*" \
  ! -path "$ROOT/.github/*" \
  ! -path "$ROOT/Icons/*" \
  ! -path "$ROOT/Brand/*" \
  ! -path "$ROOT/Samples/*" \
  -print >"$TMP_DIR/development-yaml-files"

if [ -s "$TMP_DIR/development-yaml-files" ]; then
  echo "[Development configuration policy] development, build, generation, check, and release-check configuration must use JSON, not YAML:" >&2
  cat "$TMP_DIR/development-yaml-files" >&2
  exit 1
fi

find "$ROOT" \
  \( -path "$ROOT/.git" -o -path "$ROOT/.github" \) -prune -o \
  \( -type d \( -name 'Dist' -o -name 'dist' -o -name 'Build' -o -name 'build' \) \
    -o -type f \( -name '*.min.css' -o -name '*.min.js' -o -name '*.bundle.css' -o -name '*.bundle.js' \) \) \
  -print >"$TMP_DIR/forbidden-generated-output-artifacts"

if [ -s "$TMP_DIR/forbidden-generated-output-artifacts" ]; then
  echo "[Generated output placement contract] dist/build directories and minified or bundled CSS/JavaScript outputs are prohibited:" >&2
  cat "$TMP_DIR/forbidden-generated-output-artifacts" >&2
  exit 1
fi

)
check_local_artifacts "$ROOT"
if [ "$RUN_RELEASE_CHECK" -eq 1 ]; then check_local_artifacts "$SOURCE_ROOT"; fi

ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby >"$TMP_DIR/allowed-css-js-files" <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
inventory = manifest.fetch("repositoryInventory")
sample_support_assets = inventory.fetch("sampleSupport").select { |path| path.end_with?(".css", ".js") }
allowed = inventory.fetch("generatedCss") + inventory.fetch("generatedJavaScript") + sample_support_assets
puts allowed.uniq.sort
RUBY

(cd "$ROOT" && find . -type f \( -name '*.css' -o -name '*.js' \) ! -path './.git/*' | sed 's#^\./##' | sort) >"$TMP_DIR/all-css-js-files"
# A verified preservation copy is not a second delivery location. Keep the
# placement rule for all other Work files, including unlisted or altered copies.
ruby -rdigest - "$ROOT" "$TMP_DIR" >"$TMP_DIR/current-css-js-files" <<'RUBY'
root, tmp = ARGV
allowed = File.readlines(File.join(tmp,"allowed-css-js-files"),chomp:true)
indexes = {}
File.foreach(File.join(tmp,"all-css-js-files"),chomp:true) do |path|
  copy = %r{\A(Work/verification-[a-f0-9]{7,40}-[A-Za-z0-9]{8})/(?:Save1|Save2|Restored)/(.+)\z}.match(path)
  if copy && allowed.include?(copy[2])
    directory, name = copy.captures
    entries = indexes[directory] ||= begin
      file = File.join(root,directory,"Index.md")
      File.file?(file) && File.lstat(file).file? ? File.readlines(file,chomp:true) : []
    end
    full = File.join(root,path)
    prefix = "| #{name} | "
    mode = File.stat(full).executable? ? "100755" : "100644"
    hash = Digest::SHA256.file(full).hexdigest
    next if entries.select { |row| row.start_with?(prefix) } ==
      ["#{prefix}#{mode} | #{File.size(full)} | #{hash} |"] &&
      Digest::SHA256.file(File.join(root,name)).hexdigest == hash
  end
  puts path
end
RUBY
comm -23 "$TMP_DIR/current-css-js-files" "$TMP_DIR/allowed-css-js-files" >"$TMP_DIR/unexpected-css-js-files"

if [ -s "$TMP_DIR/unexpected-css-js-files" ]; then
  echo "[Generated output placement contract] unexpected CSS or JavaScript files:" >&2
  cat "$TMP_DIR/unexpected-css-js-files" >&2
  exit 1
fi

for forbidden in '@import' '@charset'; do
  if grep -R -n "$forbidden" "$ROOT/Tokens" "$ROOT/UI" "$ROOT/EditorUI" --include='*.css' >/dev/null 2>&1; then
    fail "Generated CSS policy" "CSS must not contain $forbidden."
  fi
done

if grep -R -n '!important' "$ROOT/UI" "$ROOT/EditorUI" --include='*.css' >/dev/null 2>&1; then
  fail "Generated CSS policy" "UI and EditorUI CSS must not use !important."
fi

if grep -R -n -E '#[0-9a-fA-F]{3,8}|rgba?\(' "$ROOT/UI" "$ROOT/EditorUI" --include='*.css' >/dev/null 2>&1; then
  fail "Token usage contract" "UI and EditorUI CSS must not contain direct color literals."
fi

for first_line in \
  'Tokens/colors.css|/* Adlaire-Design color tokens */' \
  'Tokens/typography.css|/* Adlaire-Design typography tokens */' \
  'Tokens/spacing.css|/* Adlaire-Design spacing tokens */' \
  'Tokens/layout.css|/* Adlaire-Design layout tokens */' \
  'Tokens/motion.css|/* Adlaire-Design motion tokens */' \
  'Tokens/layer.css|/* Adlaire-Design layer tokens */' \
  'Tokens/breakpoints.css|/* Adlaire-Design breakpoint tokens */' \
  'Tokens/surface.css|/* Adlaire-Design surface tokens */' \
  'Tokens/status.css|/* Adlaire-Design status tokens */' \
  'Tokens/effects.css|/* Adlaire-Design effect tokens */' \
  'UI/adlaire.css|/* Adlaire-Design color utilities */' \
  'UI/base.css|/* Adlaire-Design base styles */' \
  'UI/grid.css|/* Adlaire-Design grid utilities */' \
  'UI/layout.css|/* Adlaire-Design public layout */' \
  'UI/components.css|/* Adlaire-Design public components */' \
  'UI/site.css|/* Adlaire-Design site chrome */' \
  'UI/forms.css|/* Adlaire-Design form components */' \
  'UI/content.css|/* Adlaire-Design content components */' \
  'UI/utilities.css|/* Adlaire-Design utility classes */' \
  'UI/compat-agws.css|/* Adlaire-Design specification layer */' \
  'EditorUI/wysiwyg.css|/* Adlaire-Design WYSIWYG editor */'; do
  file=${first_line%%|*}
  expected=${first_line#*|}
  if [ "$(sed -n '1p' "$ROOT/$file")" != "$expected" ]; then
    fail "Generated output identity" "$file has unexpected first line."
  fi
done

for token_file in "$ROOT"/Tokens/*.css; do
  if [ "$(grep -c '^:root {' "$token_file")" -ne 1 ]; then
    fail "Token output contract" "$token_file must contain exactly one :root block."
  fi
done

for token in \
  '--adlaire-color-primary' \
  '--adlaire-font-size-md' \
  '--adlaire-space-4' \
  '--adlaire-layout-container' \
  '--adlaire-motion-duration-base' \
  '--adlaire-layer-modal' \
  '--adlaire-breakpoint-md' \
  '--adlaire-surface-card' \
  '--adlaire-semantic-selected-bg' \
  '--adlaire-shadow-focus-ring'; do
  if ! grep -R -F -- "$token" "$ROOT/Tokens" >/dev/null 2>&1; then
    fail "Token inventory" "missing required token: $token"
  fi
done

# Catalog ownership and selector identity are checked together below.
for js_hook in \
  'data-adlaire-sidebar-toggle' \
  'data-adlaire-tree-toggle' \
  'data-adlaire-workspace-tab' \
  'data-adlaire-context-menu' \
  'data-adlaire-split-button-toggle' \
  'data-adlaire-overflow-toggle' \
  'data-adlaire-dock-toggle' \
  'data-adlaire-resizable-panel' \
  'data-adlaire-resize-handle' \
  'data-adlaire-preview-compare' \
  'data-adlaire-time-slot' \
  'data-adlaire-floor-select' \
  'data-adlaire-option-select' \
  'data-adlaire-folder-toggle' \
  'data-adlaire-policy-exception-toggle' \
  'data-adlaire-shift-select' \
  'data-adlaire-pipeline-stage-select' \
  'data-adlaire-service-check' \
  'data-adlaire-policy-acknowledgement' \
  'data-adlaire-confidence-select' \
  'data-adlaire-milestone-select' \
  'data-adlaire-attestation-toggle' \
  'data-adlaire-route-select' \
  'data-adlaire-care-plan-check' \
  'data-adlaire-evidence-select' \
  'data-adlaire-ticket-priority-select' \
  'data-adlaire-success-playbook-check' \
  'data-adlaire-report-parameter-select' \
  'data-adlaire-channel-select' \
  'data-adlaire-quiet-hours-toggle' \
  'data-adlaire-topic-preference-toggle' \
  'data-adlaire-editorial-gate-select' \
  'data-adlaire-locale-select' \
  'data-adlaire-moderation-decision' \
  'data-adlaire-device-select' \
  'data-adlaire-deployment-ring-select' \
  'data-adlaire-handoff-check' \
  'data-adlaire-fare-option-select' \
  'data-adlaire-room-select' \
  'data-adlaire-recovery-task-check' \
  'data-adlaire-eligibility-check' \
  'data-adlaire-permit-step-select' \
  'data-adlaire-volunteer-shift-select' \
  'data-adlaire-demand-response-select' \
  'data-adlaire-outage-report-select' \
  'data-adlaire-disclosure-check' \
  'data-adlaire-density-select' \
  'data-adlaire-bulk-selection-toggle' \
  'data-adlaire-verification-check' \
  'data-adlaire-saved-view-select' \
  'data-adlaire-record-row-toggle' \
  'data-adlaire-inline-edit-toggle' \
  'data-adlaire-bulk-confirm-toggle' \
  'data-adlaire-tool-permission-toggle' \
  'data-adlaire-approval-gate-toggle' \
  'data-adlaire-checkpoint-select' \
  'data-adlaire-notification-policy-toggle' \
  'data-adlaire-sdk-select' \
  'data-adlaire-environment-select' \
  'data-adlaire-connection-test-toggle' \
  'data-adlaire-migration-step-toggle' \
  'data-adlaire-theme-select' \
  'data-adlaire-dark-mode-toggle' \
  'data-adlaire-high-contrast-toggle' \
  'data-adlaire-token-override-toggle' \
  'data-adlaire-toast-dismiss' \
  'adlaire-dialog' \
  'adlaire-bottom-sheet' \
  'adlaire-confirm-dialog' \
  'adlaire-notice-dialog' \
  '.is-open:not([hidden]):not([aria-modal=false])' \
  'adlaire-popover.is-open'; do
  require_text "TypeScript/UI/components.ts" "$js_hook" "Interaction readiness"
  require_text "UI/components.js" "$js_hook" "Interaction readiness"
done

for ui_binding_term in \
  'hookSelector' \
  'componentSelectorBinding' \
  'componentBinding' \
  'componentInputBinding' \
  'componentKeyBinding' \
  'overlayClickBindings' \
  'componentClickBindings' \
  'deferredComponentClickBindings' \
  'componentInputBindings' \
  'componentKeyBindings' \
  'choiceBinding' \
  'booleanBinding' \
  'stepBinding' \
  'eventSourceElement' \
  'handleFirstComponentClick' \
  'handleEveryComponentClick' \
  'handleEveryComponentInput' \
  'handleFirstComponentKey' \
  'interactiveChoiceBindings' \
  'booleanStateBindings' \
  'currentStepBindings' \
  'closestBoundTrigger' \
  'handleDeclarativeInteraction' \
  'safeDocumentQuery' \
  'safeDocumentQueryAll' \
  'safeScopedQuery' \
  'safeScopedQueryAll' \
  'syncOverlayRootState' \
  'writeClipboardText' \
  'setBooleanAttribute' \
  'setOpenState'; do
  require_text "TypeScript/UI/components.ts" "$ui_binding_term" "Declarative UI interaction bindings"
  require_text "UI/components.js" "$ui_binding_term" "Declarative UI interaction bindings"
done

components_ts_hooks="$TMP_DIR/components-ts-hooks.txt"
components_js_hooks="$TMP_DIR/components-js-hooks.txt"
components_hook_diff="$TMP_DIR/components-hook-diff.txt"
grep -h -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/TypeScript/UI/components.ts" "$ROOT/TypeScript/UI/dom.ts" | sort -u > "$components_ts_hooks"
grep -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/UI/components.js" | sort -u > "$components_js_hooks"
if ! cmp -s "$components_ts_hooks" "$components_js_hooks"; then
  comm -3 "$components_ts_hooks" "$components_js_hooks" > "$components_hook_diff"
  fail "Declarative UI interaction bindings" "TypeScript/UI/components.ts and UI/components.js data-adlaire hook sets differ: $(tr '\n' ' ' < "$components_hook_diff")"
fi

component_click_bindings='copy|remove|toastDismiss|select|sidebarToggle|treeToggle|workspaceTab|contextMenu|splitToggle|overflowToggle|dockToggle|folderToggle|policyExceptionToggle'
if grep -n -E "const (${component_click_bindings}) = source\?\.closest" "$ROOT/TypeScript/UI/components.ts" >/dev/null 2>&1; then
  fail "Declarative UI interaction bindings" "TypeScript/UI/components.ts must keep component click routing in componentClickBindings."
fi

if grep -n -E "var (${component_click_bindings}) = event\.target\.closest" "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Declarative UI interaction bindings" "UI/components.js must keep component click routing in componentClickBindings."
fi

if grep -n -F 'event.target.closest("[data-adlaire-filter-input]")' "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Declarative UI interaction bindings" "UI/components.js must keep component input routing in componentInputBindings."
fi

if grep -n -F 'targetElement(event.target)' "$ROOT/TypeScript/UI/components.ts" "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Declarative UI interaction bindings" "UI components must route delegated events through eventSourceElement."
fi

require_text "TypeScript/UI/components.ts" 'closestBoundTrigger(source, bindings, index + 1)' "Declarative UI interaction bindings"
require_text "UI/components.js" 'closestBoundTrigger(source, bindings, index + 1)' "Declarative UI interaction bindings"
for path in TypeScript/UI/dom.ts UI/components.js UI/forms.js UI/content.js; do
  if [ "$(grep -c -F 'source.closest(binding.selector)' "$ROOT/$path")" != "1" ]; then
    fail "Declarative UI interaction bindings" "$path must contain exactly one shared binding lookup."
  fi
done
for part in components forms content; do
  if grep -F 'source.closest(binding.selector)' "$ROOT/TypeScript/UI/$part.ts" >/dev/null; then
    fail "Declarative UI interaction bindings" "$part must use the shared closestBoundTrigger."
  fi
done

if grep -n -F 'document.querySelector(input.getAttribute("data-adlaire-filter-root")' "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Safe UI DOM references" "UI/components.js must resolve filter roots through safeDocumentQuery."
fi

if grep -n -F 'root?.querySelector<HTMLElement>(fallbackSelector ?? "")' "$ROOT/TypeScript/UI/components.ts" >/dev/null 2>&1; then
  fail "Safe UI DOM references" "TypeScript/UI/components.ts must resolve optional fallback selectors through safeScopedQuery."
fi

if grep -n -F 'root && fallbackSelector ? root.querySelector(fallbackSelector)' "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Safe UI DOM references" "UI/components.js must resolve optional fallback selectors through safeScopedQuery."
fi

if grep -n -F 'document.querySelectorAll(' "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Safe UI DOM references" "UI/components.js must resolve document-wide query-all operations through safeDocumentQueryAll."
fi

if grep -n -F 'navigator.clipboard.writeText' "$ROOT/TypeScript/UI/components.ts" "$ROOT/UI/components.js" >/dev/null 2>&1; then
  fail "Safe UI DOM references" "UI component clipboard writes must go through writeClipboardText."
fi

for form_binding_term in \
  'hookSelector' \
  'formBinding' \
  'inputBinding' \
  'fieldBinding' \
  'formInputBindings' \
  'formClickBindings' \
  'formChangeBindings' \
  'eventSourceElement' \
  'closestBoundTrigger' \
  'handleEveryFormInteraction' \
  'handleFirstFormInteraction' \
  'activateFormKeyboardTrigger' \
  'isDisabledInteraction' \
  'isNativeInteractive' \
  'safeDocumentQuery' \
  'safeScopedQuery' \
  'safeScopedQueryAll' \
  'setOptionalText' \
  'setBooleanAttribute' \
  'setOpenState'; do
  require_text "TypeScript/UI/forms.ts" "$form_binding_term" "Declarative form interaction bindings"
  require_text "UI/forms.js" "$form_binding_term" "Declarative form interaction bindings"
done

if grep -n -F 'selector ? document.querySelector(selector)' "$ROOT/UI/forms.js" >/dev/null 2>&1; then
  fail "Safe form DOM references" "UI/forms.js must resolve data-driven selectors through safeDocumentQuery."
fi

if grep -n -F 'targetElement(event.target)' "$ROOT/TypeScript/UI/forms.ts" "$ROOT/UI/forms.js" >/dev/null 2>&1; then
  fail "Declarative form interaction bindings" "Form interactions must route delegated events through eventSourceElement."
fi

if grep -n -F 'root.querySelector<HTMLInputElement>(selector)' "$ROOT/TypeScript/UI/forms.ts" >/dev/null 2>&1; then
  fail "Safe form DOM references" "TypeScript/UI/forms.ts must resolve scoped data-driven selectors through safeScopedQuery."
fi

if grep -n -E '(root|form)\.querySelectorAll\("\[data-adlaire-' "$ROOT/UI/forms.js" >/dev/null 2>&1; then
  fail "Safe form DOM references" "UI/forms.js must resolve scoped query-all operations through safeScopedQueryAll."
fi

forms_ts_hooks="$TMP_DIR/forms-ts-hooks.txt"
forms_js_hooks="$TMP_DIR/forms-js-hooks.txt"
forms_hook_diff="$TMP_DIR/forms-hook-diff.txt"
grep -h -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/TypeScript/UI/forms.ts" | sort -u > "$forms_ts_hooks"
grep -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/UI/forms.js" | sort -u > "$forms_js_hooks"
if ! cmp -s "$forms_ts_hooks" "$forms_js_hooks"; then
  comm -3 "$forms_ts_hooks" "$forms_js_hooks" > "$forms_hook_diff"
  fail "Declarative form interaction bindings" "TypeScript/UI/forms.ts and UI/forms.js data-adlaire hook sets differ: $(tr '\n' ' ' < "$forms_hook_diff")"
fi

for content_binding_term in \
  'hookSelector' \
  'contentClickBinding' \
  'contentClickBindings' \
  'eventSourceElement' \
  'closestBoundTrigger' \
  'handleEveryContentClick' \
  'safeDocumentQuery' \
  'safeDocumentQueryAll' \
  'safeScopedQueryAll' \
  'setBooleanAttribute' \
  'writeClipboardText'; do
  require_text "TypeScript/UI/content.ts" "$content_binding_term" "Declarative content interaction bindings"
  require_text "UI/content.js" "$content_binding_term" "Declarative content interaction bindings"
done

if grep -n -F 'selector ? document.querySelector(selector)' "$ROOT/UI/content.js" >/dev/null 2>&1; then
  fail "Safe content DOM references" "UI/content.js must resolve code copy selectors through safeDocumentQuery."
fi

if grep -n -F 'targetElement(event.target)' "$ROOT/TypeScript/UI/content.ts" "$ROOT/UI/content.js" >/dev/null 2>&1; then
  fail "Declarative content interaction bindings" "Content interactions must route delegated events through eventSourceElement."
fi

if grep -n -F 'statusSelector ? document.querySelector(statusSelector)' "$ROOT/UI/content.js" >/dev/null 2>&1; then
  fail "Safe content DOM references" "UI/content.js must resolve code copy status selectors through safeDocumentQuery."
fi

if grep -n -F 'navigator.clipboard.writeText' "$ROOT/TypeScript/UI/content.ts" "$ROOT/UI/content.js" >/dev/null 2>&1; then
  fail "Safe content DOM references" "Content clipboard writes must go through writeClipboardText."
fi

if grep -n -F 'viewer.querySelectorAll(' "$ROOT/UI/content.js" >/dev/null 2>&1; then
  fail "Safe content DOM references" "UI/content.js must resolve scoped query-all operations through safeScopedQueryAll."
fi

content_ts_hooks="$TMP_DIR/content-ts-hooks.txt"
content_js_hooks="$TMP_DIR/content-js-hooks.txt"
content_hook_diff="$TMP_DIR/content-hook-diff.txt"
grep -h -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/TypeScript/UI/content.ts" "$ROOT/TypeScript/UI/dom.ts" | sort -u > "$content_ts_hooks"
grep -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/UI/content.js" | sort -u > "$content_js_hooks"
if ! cmp -s "$content_ts_hooks" "$content_js_hooks"; then
  comm -3 "$content_ts_hooks" "$content_js_hooks" > "$content_hook_diff"
  fail "Declarative content interaction bindings" "TypeScript/UI/content.ts and UI/content.js data-adlaire hook sets differ: $(tr '\n' ' ' < "$content_hook_diff")"
fi

for wysiwyg_binding_term in \
  'hookSelector' \
  'wysiwygClickBinding' \
  'wysiwygPrimaryClickBindings' \
  'wysiwygSelectionClickBindings' \
  'eventSourceElement' \
  'closestBoundTrigger' \
  'handleFirstWysiwygClick' \
  'moveCompositeSelection' \
  'selectCompositeItem' \
  'controlledTarget' \
  'safeScopedQueryAll' \
  'setBooleanAttribute' \
  'setOpenState'; do
  require_text "TypeScript/EditorUI/wysiwyg.ts" "$wysiwyg_binding_term" "Declarative WYSIWYG interaction bindings"
  require_text "EditorUI/wysiwyg.js" "$wysiwyg_binding_term" "Declarative WYSIWYG interaction bindings"
done

if grep -n -F 'return selector ? document.querySelector(selector) : null' "$ROOT/EditorUI/wysiwyg.js" >/dev/null 2>&1; then
  fail "Safe WYSIWYG DOM references" "EditorUI/wysiwyg.js must resolve editor target selectors through controlledTarget."
fi

if grep -n -F 'targetElement(event.target)' "$ROOT/TypeScript/EditorUI/wysiwyg.ts" "$ROOT/EditorUI/wysiwyg.js" >/dev/null 2>&1; then
  fail "Declarative WYSIWYG interaction bindings" "WYSIWYG interactions must route delegated events through eventSourceElement."
fi

if grep -n -E 'root\.querySelectorAll\("(\\.adlaire-wysiwyg|\[data-adlaire-wysiwyg)' "$ROOT/EditorUI/wysiwyg.js" >/dev/null 2>&1; then
  fail "Safe WYSIWYG DOM references" "EditorUI/wysiwyg.js must resolve scoped query-all operations through safeScopedQueryAll."
fi

wysiwyg_ts_hooks="$TMP_DIR/wysiwyg-ts-hooks.txt"
wysiwyg_js_hooks="$TMP_DIR/wysiwyg-js-hooks.txt"
wysiwyg_hook_diff="$TMP_DIR/wysiwyg-hook-diff.txt"
grep -h -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/TypeScript/EditorUI/wysiwyg.ts" | sort -u > "$wysiwyg_ts_hooks"
grep -E -o 'data-adlaire-[A-Za-z0-9-]+' "$ROOT/EditorUI/wysiwyg.js" | sort -u > "$wysiwyg_js_hooks"
if ! cmp -s "$wysiwyg_ts_hooks" "$wysiwyg_js_hooks"; then
  comm -3 "$wysiwyg_ts_hooks" "$wysiwyg_js_hooks" > "$wysiwyg_hook_diff"
  fail "Declarative WYSIWYG interaction bindings" "TypeScript/EditorUI/wysiwyg.ts and EditorUI/wysiwyg.js data-adlaire hook sets differ: $(tr '\n' ' ' < "$wysiwyg_hook_diff")"
fi

for js_pair in \
  'TypeScript/UI/components.ts|UI/components.js|data-adlaire-tab' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-filter-input' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-filter-chip' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-combobox-input' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-combobox-option' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-multi-select-option' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-segmented-option' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-segmented-output' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-radio-card' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-radio-card-output' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-switch-item' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-switch-output' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-range-input' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-range-output' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-range-value' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-stepper-action' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-stepper-output' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-token-add' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-token-remove' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-token-count' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-character-count' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-validation-message' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-date-preset' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-file-input' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-file-empty' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-toggle-input' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-validate' \
  'TypeScript/UI/forms.ts|UI/forms.js|data-adlaire-validate-summary' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-sort' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-sort-status' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-sort-state' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-sort-order' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-code-copy' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-code-copy-status' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-code-line' \
  'TypeScript/UI/content.ts|UI/content.js|data-adlaire-toc-link' \
  'TypeScript/UI/components.ts|UI/components.js|data-adlaire-column-toggle' \
  'TypeScript/UI/components.ts|UI/components.js|data-adlaire-page-select' \
  'TypeScript/UI/components.ts|UI/components.js|data-adlaire-saved-view-apply' \
  'TypeScript/UI/components.ts|UI/components.js|data-adlaire-selection-counter' \
  'TypeScript/UI/components.ts|UI/components.js|data-adlaire-bulk-action-tray' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-mode' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-toggle' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-target' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-select' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-toolbar-group' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-slash-item' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|data-adlaire-wysiwyg-suggestion' \
  'TypeScript/EditorUI/wysiwyg.ts|EditorUI/wysiwyg.js|adlaire-wysiwyg-block-selected'; do
  source_file=${js_pair%%|*}
  rest=${js_pair#*|}
  output_file=${rest%%|*}
  hook=${rest#*|}
  require_text "$source_file" "$hook" "JavaScript hook contract"
  require_text "$output_file" "$hook" "JavaScript hook contract"
done

for editor_contract in \
  'Docs/Editor_Master_Spec|Runtime Contract' \
  'Docs/Editor_Master_Spec|Command boundary' \
  'Docs/Editor_Master_Spec|Document boundary' \
  'Docs/Editor_Master_Spec|Selection boundary' \
  'Docs/Editor_Master_Spec|History boundary' \
  'Docs/Editor_Master_Spec|save state snapshot' \
  'Docs/Editor_Master_Spec|publish state snapshot' \
  'Docs/Editor_Master_Spec|validation summary' \
  'Docs/Editor_Master_Spec|readOnly transition' \
  'Docs/Editor_Master_Spec|checkpoint labels' \
  'Docs/Editor_Master_Spec|save completion' \
  'Docs/Editor_Master_Spec|save failure' \
  'Docs/Editor_Master_Spec|publish completion' \
  'Docs/Editor_Master_Spec|publish failure' \
  'Docs/Editor_Master_Spec|completeSave controller contract' \
  'Docs/Editor_Master_Spec|failSave controller contract' \
  'Docs/Editor_Master_Spec|completePublish controller contract' \
  'Docs/Editor_Master_Spec|failPublish controller contract' \
  'Docs/Editor_Master_Spec|history reset' \
  'Docs/Editor_Master_Spec|Validation boundary' \
  'Docs/Editor_Master_Spec|Event boundary' \
  'Docs/Editor_Master_Spec|Type boundary' \
  'Docs/Editor_Master_Spec|Output boundary' \
  'Docs/Editor_Master_Spec|Runtime Responsibility Checkpoints' \
  'Docs/Editor_Master_Spec|HeadlessEditorController' \
  'Docs/Editor_Master_Spec|non-mutating failure results' \
  'Docs/Editor_Master_Spec|ToolRegistry' \
  'Docs/Editor_Master_Spec|selection equality' \
  'Docs/Editor_Master_Spec|snapshot cloning' \
  'Docs/Editor_Master_Spec|validateDocumentAsync' \
  'Docs/Editor_Master_Spec|editorError construction' \
  'Docs/Editor_Master_Spec|public controller types' \
  'TypeScript/Editor/index.ts|export * from "./types.ts"' \
  'TypeScript/Editor/index.ts|export * from "./document.ts"' \
  'TypeScript/Editor/index.ts|export * from "./selection.ts"' \
  'TypeScript/Editor/index.ts|export * from "./history.ts"' \
  'TypeScript/Editor/index.ts|export * from "./events.ts"' \
  'TypeScript/Editor/index.ts|export * from "./validation.ts"' \
  'TypeScript/Editor/index.ts|} from "./commands.ts"' \
  'TypeScript/Editor/index.ts|export * from "./core.ts"' \
  'TypeScript/Editor/index.ts|window.AdlaireEditor' \
  'TypeScript/Editor/core.ts|HeadlessEditorController' \
  'TypeScript/Editor/core.ts|dispatchBatch' \
  'TypeScript/Editor/core.ts|getSaveState' \
  'TypeScript/Editor/core.ts|getPublishState' \
  'TypeScript/Editor/core.ts|getValidationSummary' \
  'TypeScript/Editor/core.ts|setReadOnly' \
  'TypeScript/Editor/core.ts|checkpoint' \
  'TypeScript/Editor/core.ts|completeSave' \
  'TypeScript/Editor/core.ts|failSave' \
  'TypeScript/Editor/core.ts|completePublish' \
  'TypeScript/Editor/core.ts|failPublish' \
  'TypeScript/Editor/core.ts|this.#history.clear()' \
  'TypeScript/Editor/core.ts|type DispatchValidationMode' \
  'TypeScript/Editor/core.ts|function validateDispatchCommand' \
  'TypeScript/Editor/core.ts|#fail(error: EditorError)' \
  'TypeScript/Editor/core.ts|command.readOnly' \
  'TypeScript/Editor/core.ts|function commandSelection' \
  'TypeScript/Editor/core.ts|function commandContext' \
  'TypeScript/Editor/commands.ts|applyCommand' \
  'TypeScript/Editor/commands.ts|documentCommandHandlers' \
  'TypeScript/Editor/commands.ts|function commandPayload' \
  'TypeScript/Editor/commands.ts|function childBoundaryError' \
  'TypeScript/Editor/commands.ts|function insertChildBlock' \
  'TypeScript/Editor/commands.ts|function failed' \
  'TypeScript/Editor/document.ts|ToolRegistry' \
  'TypeScript/Editor/document.ts|handlePaste' \
  'TypeScript/Editor/document.ts|export function isSafeHref' \
  'TypeScript/Editor/selection.ts|normalizeSelection' \
  'TypeScript/Editor/selection.ts|sameSelection' \
  'TypeScript/Editor/history.ts|class History' \
  'TypeScript/Editor/history.ts|clear(): void' \
  'TypeScript/Editor/history.ts|cloneSnapshot' \
  'TypeScript/Editor/validation.ts|sanitizeDocument' \
  'TypeScript/Editor/validation.ts|validateDocumentAsync' \
  'TypeScript/Editor/events.ts|class EventBus' \
  'TypeScript/Editor/events.ts|editorError' \
  'TypeScript/Editor/types.ts|EditorDocument' \
  'TypeScript/Editor/types.ts|EditorController' \
  'TypeScript/Editor/types.ts|getSaveState(): SaveState' \
  'TypeScript/Editor/types.ts|getPublishState(): PublishState' \
  'TypeScript/Editor/types.ts|getValidationSummary(): ValidationSummary' \
  'TypeScript/Editor/types.ts|setReadOnly(readOnly: boolean): void' \
  'TypeScript/Editor/types.ts|checkpoint(label: string): HistoryCheckpoint' \
  'TypeScript/Editor/types.ts|completeSave(state?: Partial<SaveState>): SaveState' \
  'TypeScript/Editor/types.ts|failSave(error: string, requestId?: number): SaveState' \
  'TypeScript/Editor/types.ts|completePublish(state?: Partial<PublishState>): PublishState' \
  'TypeScript/Editor/types.ts|failPublish(error: string, requestId?: number): PublishState' \
  'EditorUI/editor.js|window.AdlaireEditor' \
  'EditorUI/editor.js|function validateDispatchCommand' \
  'EditorUI/editor.js|validateDispatchCommand(command, this.#readOnly, "single")' \
  'EditorUI/editor.js|validateDispatchCommand(command, this.#readOnly, "batch")' \
  'EditorUI/editor.js|getSaveState' \
  'EditorUI/editor.js|getPublishState' \
  'EditorUI/editor.js|getValidationSummary' \
  'EditorUI/editor.js|setReadOnly' \
  'EditorUI/editor.js|checkpoint' \
  'EditorUI/editor.js|completeSave' \
  'EditorUI/editor.js|failSave' \
  'EditorUI/editor.js|completePublish' \
  'EditorUI/editor.js|failPublish' \
  'EditorUI/editor.js|clear()' \
  'EditorUI/editor.js|#fail(' \
  'EditorUI/editor.js|documentCommandHandlers' \
  'EditorUI/editor.js|function childBoundaryError' \
  'EditorUI/editor.js|function insertChildBlock' \
  'EditorUI/editor.js|function failed(document, error)' \
  'EditorUI/editor.js|failed(document, editorError(' \
  'EditorUI/editor.js|function commandPayload' \
  'EditorUI/editor.js|function commandSelection'; do
  file=${editor_contract%%|*}
  text=${editor_contract#*|}
  require_text "$file" "$text" "Editor runtime"
done

ROOT="$ROOT" ruby <<'RUBY'
root = ENV.fetch("ROOT")
core = File.read(File.join(root, "TypeScript/Editor/core.ts")).gsub(/\s+/, "").gsub(/,\)/, ")")
required_calls = [
  %q(validateDispatchCommand(command,this.#readOnly,"single")),
  %q(validateDispatchCommand(command,this.#readOnly,"batch")),
]
required_calls.each do |call|
  abort("[Editor runtime] TypeScript/Editor/core.ts missing required call: #{call}") unless core.include?(call)
end
RUBY

if grep -n -F 'if (!knownCommands.has(command.type)) return this.#error' "$ROOT/TypeScript/Editor/core.ts" >/dev/null 2>&1; then
  fail "Editor runtime" "Editor dispatch command validation must stay centralized in validateDispatchCommand."
fi

if grep -n -F 'if (!isKnownCommand(command.type)) return this.fail' "$ROOT/EditorUI/editor.js" >/dev/null 2>&1; then
  fail "Editor runtime" "Generated editor dispatch command validation must stay centralized in validateDispatchCommand."
fi

if grep -n -F 'errors.push(editorError("command.unknown"' "$ROOT/EditorUI/editor.js" >/dev/null 2>&1; then
  fail "Editor runtime" "Generated batch command validation must use validateDispatchCommand."
fi

if grep -n -F 'children: insertAt(target.children || []' "$ROOT/EditorUI/editor.js" >/dev/null 2>&1; then
  fail "Editor runtime" "Generated nested block insertion must use insertChildBlock."
fi

editor_js_child_boundary_count=$(grep -c -F 'const parentTool = registry?.get(parent.type);' "$ROOT/EditorUI/editor.js" 2>/dev/null || printf '%s' 0)
if [ "$editor_js_child_boundary_count" != "1" ]; then
  fail "Editor runtime" "Generated nested child boundary checks must stay centralized in childBoundaryError."
fi

if grep -n -F 'failedWithError' "$ROOT/EditorUI/editor.js" >/dev/null 2>&1; then
  fail "Editor runtime" "Generated command failures must use failed(document, editorError(...)) or pass an existing EditorError to failed."
fi

if grep -n -F 'failed(document, "' "$ROOT/EditorUI/editor.js" >/dev/null 2>&1; then
  fail "Editor runtime" "Generated command failures must pass EditorError objects to failed."
fi

if grep -n -F 'command.payload as' "$ROOT/TypeScript/Editor/core.ts" "$ROOT/TypeScript/Editor/commands.ts" >/dev/null 2>&1; then
  fail "Editor runtime" "Editor command payload casts must stay centralized in command payload helpers."
fi

if grep -n -F 'command.payload || {}' "$ROOT/EditorUI/editor.js" >/dev/null 2>&1; then
  fail "Editor runtime" "Editor generated runtime must use commandPayload helpers for command payload access."
fi

if grep -R -n -E 'from "\.\./|from "\./CSS|from "\./UI|from "\./EditorUI' "$ROOT/TypeScript/Editor" >/dev/null 2>&1; then
  fail "Editor runtime boundary" "TypeScript/Editor modules must stay inside the editor runtime boundary."
fi

ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
editor_modules = manifest.fetch("editorRuntimeModules")
expected_files = editor_modules.map { |entry| entry.fetch("file") }.sort
actual_files = Dir.chdir(root) { Dir.glob("TypeScript/Editor/*.ts").sort }
unless actual_files == expected_files
  delta = ((expected_files - actual_files) + (actual_files - expected_files)).join(", ")
  abort("[Editor runtime structural check] TypeScript/Editor file set mismatch: #{delta}")
end

module_registry_docs = %w[
  README.md
  Docs/Master_Spec
  Docs/Document_Index
  Docs/Component_Contract_Matrix
  Docs/Editor_Master_Spec
]
module_registry_docs.each do |doc|
  text = File.read(File.join(root, doc))
  abort("[Editor runtime module registry contract] #{doc} missing contract term") unless text.include?("Editor runtime module registry contract")
end

editor_spec = File.read(File.join(root, "Docs/Editor_Master_Spec"))
editor_modules.each do |entry|
  module_name = entry.fetch("module")
  responsibility = entry.fetch("responsibility")
  row = "| `#{module_name}` | #{responsibility} |"
  abort("[Editor runtime module registry contract] Docs/Editor_Master_Spec missing module row: #{module_name}") unless editor_spec.include?(row)
end

editor_modules.each do |entry|
  file = entry.fetch("file")
  text = File.read(File.join(root, file))
  entry.fetch("requiredExports").each do |marker|
    abort("[Editor runtime structural check] missing #{marker} in #{file}") unless text.include?(marker)
  end
end

index_text = File.read(File.join(root, "TypeScript/Editor/index.ts"))
editor_modules.map { |entry| entry.fetch("module").delete_suffix(".ts") }.reject { |name| name == "index" }.each do |name|
  if name == "commands"
    exported = index_text[/export \{([^}]+)\} from "\.\/commands\.ts"/m, 1].to_s.split(",").map(&:strip).reject(&:empty?)
    expected = %w[applyCommand deleteBlock insertBlock mergeBlock moveBlock prepareCommand setDocumentMeta splitBlock updateBlock validUpdate] + ["type CommandResult"]
    abort("[Editor runtime structural check] public command exports differ") unless exported.sort == expected.sort && !index_text.include?('export * from "./commands.ts"')
    next
  end
  abort("[Editor runtime structural check] index.ts must re-export #{name}.ts") unless index_text.include?(%Q(export * from "./#{name}.ts"))
end
RUBY

for sample_class in \
  'adlaire-workbench-layout' \
  'adlaire-mobile-stack' \
  'adlaire-mobile-action-bar' \
  'adlaire-split-pane-collapsed' \
  'adlaire-content-card' \
  'adlaire-code-block' \
  'adlaire-code-copy' \
  'data-adlaire-sort-status' \
  'adlaire-tabs' \
  'data-adlaire-tab' \
  'adlaire-content-table' \
  'adlaire-faq-list' \
  'adlaire-timeline' \
  'adlaire-markdown-body' \
  'adlaire-filter-builder' \
  'adlaire-form-grid' \
  'adlaire-input-addon' \
  'adlaire-field-hint' \
  'adlaire-validation-list' \
  'adlaire-combobox' \
  'data-adlaire-combobox-input' \
  'data-adlaire-combobox-option' \
  'adlaire-multi-select' \
  'data-adlaire-multi-select-option' \
  'adlaire-segmented-control' \
  'data-adlaire-segmented-option' \
  'adlaire-radio-card-group' \
  'data-adlaire-radio-card' \
  'adlaire-switch-group' \
  'data-adlaire-switch-item' \
  'adlaire-token-input' \
  'adlaire-date-picker' \
  'data-adlaire-date-preset' \
  'adlaire-calendar' \
  'adlaire-tree-view' \
  'data-adlaire-tree-toggle' \
  'adlaire-data-grid' \
  'adlaire-data-density-toolbar' \
  'adlaire-row-selection-cell' \
  'adlaire-data-grid-detail-row' \
  'adlaire-data-grid-summary-row' \
  'adlaire-column-resize-handle' \
  'adlaire-cell-status' \
  'adlaire-import-preview-table' \
  'adlaire-column-manager' \
  'adlaire-saved-view-bar' \
  'adlaire-property-inspector' \
  'adlaire-status-inspector' \
  'adlaire-empty-recovery-panel' \
  'adlaire-token-swatch' \
  'adlaire-component-preview' \
  'adlaire-component-state-matrix' \
  'adlaire-anatomy-panel' \
  'adlaire-a11y-checklist' \
  'adlaire-keyboard-map' \
  'adlaire-bottom-sheet' \
  'adlaire-toast-queue' \
  'adlaire-focus-sentry' \
  'adlaire-touch-target' \
  'adlaire-stepper' \
  'adlaire-progress' \
  'adlaire-skeleton' \
  'adlaire-bulk-feedback' \
  'adlaire-date-range' \
  'adlaire-file-picker' \
  'adlaire-dropzone' \
  'adlaire-toggle' \
  'data-adlaire-validate-summary' \
  'data-adlaire-file-empty' \
  'adlaire-git-review-state' \
  'adlaire-resizable-panel' \
  'data-adlaire-resizable-panel' \
  'data-adlaire-resize-handle' \
  'adlaire-workspace-breadcrumb' \
  'adlaire-command-bar' \
  'adlaire-panel-stack' \
  'adlaire-quick-switcher' \
  'adlaire-shortcut-recorder' \
  'adlaire-git-ci-status' \
  'adlaire-git-merge-state' \
  'adlaire-git-diff-hunk' \
  'adlaire-github-pr-card' \
  'adlaire-github-checks-panel' \
  'adlaire-github-merge-readiness' \
  'adlaire-github-branch-badge' \
  'adlaire-github-commit-timeline' \
  'adlaire-github-product-grid' \
  'adlaire-github-product-card' \
  'adlaire-github-action-card' \
  'adlaire-github-copilot-card' \
  'adlaire-github-security-panel' \
  'adlaire-github-dependabot-alert' \
  'adlaire-github-codespace-card' \
  'adlaire-github-package-card' \
  'adlaire-github-pages-card' \
  'adlaire-github-project-board-card' \
  'adlaire-github-discussion-card' \
  'adlaire-github-release-card' \
  'adlaire-github-marketplace-card' \
  'adlaire-github-integration-list' \
  'adlaire-github-webhook-panel' \
  'adlaire-github-api-key-panel' \
  'adlaire-cloud-service-card' \
  'adlaire-cloud-region-card' \
  'adlaire-cloud-environment-card' \
  'adlaire-cloud-resource-grid' \
  'adlaire-cloud-topology-map' \
  'adlaire-cloud-deployment-target' \
  'adlaire-cloud-runtime-card' \
  'adlaire-cloud-database-card' \
  'adlaire-cloud-storage-card' \
  'adlaire-cloud-queue-card' \
  'adlaire-cloud-worker-card' \
  'adlaire-cloud-domain-panel' \
  'adlaire-cloud-certificate-panel' \
  'adlaire-cloud-secret-vault' \
  'adlaire-cloud-quota-panel' \
  'adlaire-cloud-cost-summary' \
  'adlaire-icon-button' \
  'adlaire-icon-button-group' \
  'adlaire-icon-tile' \
  'adlaire-icon-list' \
  'adlaire-icon-picker' \
  'adlaire-feature-list' \
  'adlaire-action-menu' \
  'adlaire-stat-strip' \
  'adlaire-avatar' \
  'adlaire-avatar-group' \
  'adlaire-notification-list' \
  'adlaire-activity-feed' \
  'adlaire-empty-action' \
  'adlaire-shortcut-key' \
  'adlaire-key-value-list' \
  'adlaire-resource-card' \
  'adlaire-pricing-card' \
  'adlaire-permission-matrix' \
  'adlaire-status-timeline' \
  'adlaire-monitoring-card' \
  'adlaire-deployment-card' \
  'adlaire-release-notes' \
  'adlaire-query-result' \
  'adlaire-team-card' \
  'adlaire-organization-switcher' \
  'adlaire-approval-flow' \
  'adlaire-review-checklist' \
  'adlaire-responsive-preview' \
  'adlaire-app-nav' \
  'adlaire-sidebar-section' \
  'adlaire-command-launcher' \
  'adlaire-inbox-list' \
  'adlaire-message-thread' \
  'adlaire-file-card' \
  'adlaire-upload-queue' \
  'adlaire-agent-card' \
  'adlaire-workspace-switcher' \
  'adlaire-audit-log' \
  'adlaire-tab-workspace' \
  'data-adlaire-workspace-tab' \
  'adlaire-dock-panel' \
  'data-adlaire-dock-toggle' \
  'adlaire-status-bar' \
  'adlaire-panel-rail' \
  'adlaire-context-menu' \
  'data-adlaire-context-menu' \
  'adlaire-split-button' \
  'data-adlaire-split-button-toggle' \
  'adlaire-overflow-toolbar' \
  'data-adlaire-overflow-toggle' \
  'adlaire-quick-action-list' \
  'adlaire-kanban-board' \
  'adlaire-swimlane' \
  'adlaire-board-card' \
  'adlaire-lane-summary' \
  'adlaire-sparkline' \
  'adlaire-gauge' \
  'adlaire-heatmap' \
  'adlaire-distribution-bar' \
  'adlaire-status-meter' \
  'adlaire-asset-browser' \
  'adlaire-thumbnail-grid' \
  'adlaire-media-metadata-panel' \
  'adlaire-preview-compare' \
  'data-adlaire-preview-compare' \
  'adlaire-document-outline' \
  'adlaire-mini-map' \
  'adlaire-comment-resolver' \
  'adlaire-publication-checklist' \
  'adlaire-agenda-view' \
  'adlaire-time-slot-grid' \
  'data-adlaire-time-slot' \
  'adlaire-resource-calendar' \
  'adlaire-availability-matrix' \
  'adlaire-booking-card' \
  'adlaire-calendar-event' \
  'adlaire-location-card' \
  'adlaire-facility-map-panel' \
  'adlaire-floor-selector' \
  'data-adlaire-floor-select' \
  'adlaire-area-status-grid' \
  'adlaire-route-summary' \
  'adlaire-site-operating-hours' \
  'adlaire-comparison-matrix' \
  'adlaire-option-card' \
  'data-adlaire-option-select' \
  'adlaire-decision-scorecard' \
  'adlaire-tradeoff-list' \
  'adlaire-recommendation-banner' \
  'adlaire-selection-summary' \
  'adlaire-document-library' \
  'adlaire-folder-tree' \
  'data-adlaire-folder-toggle' \
  'adlaire-file-version-card' \
  'adlaire-document-approval-state' \
  'adlaire-retention-badge' \
  'adlaire-download-queue' \
  'adlaire-access-request-card' \
  'adlaire-permission-grant-row' \
  'adlaire-session-list' \
  'adlaire-device-trust-card' \
  'adlaire-security-event-row' \
  'adlaire-policy-exception-panel' \
  'data-adlaire-policy-exception-toggle' \
  'adlaire-budget-panel' \
  'adlaire-expense-card' \
  'adlaire-purchase-request' \
  'adlaire-invoice-approval-row' \
  'adlaire-payment-schedule' \
  'adlaire-ledger-entry-row' \
  'adlaire-employee-profile-card' \
  'adlaire-shift-roster' \
  'data-adlaire-shift-select' \
  'adlaire-attendance-summary' \
  'adlaire-leave-request-card' \
  'adlaire-skill-matrix' \
  'adlaire-training-progress' \
  'adlaire-customer-profile-panel' \
  'adlaire-account-health-card' \
  'adlaire-opportunity-card' \
  'adlaire-pipeline-stage-rail' \
  'data-adlaire-pipeline-stage-select' \
  'adlaire-contact-timeline' \
  'adlaire-next-action-panel' \
  'adlaire-work-order-card' \
  'adlaire-dispatch-board' \
  'adlaire-technician-route-card' \
  'adlaire-parts-list' \
  'adlaire-service-checklist' \
  'data-adlaire-service-check' \
  'adlaire-completion-report' \
  'adlaire-knowledge-article-card' \
  'adlaire-collection-index' \
  'adlaire-announcement-banner' \
  'adlaire-policy-acknowledgement' \
  'data-adlaire-policy-acknowledgement' \
  'adlaire-quick-link-grid' \
  'adlaire-internal-app-launcher' \
  'adlaire-objective-card' \
  'adlaire-key-result-tracker' \
  'adlaire-initiative-map' \
  'adlaire-confidence-indicator' \
  'data-adlaire-confidence-select' \
  'adlaire-review-cadence' \
  'adlaire-alignment-summary' \
  'adlaire-portfolio-overview' \
  'adlaire-program-card' \
  'adlaire-project-health-panel' \
  'adlaire-milestone-tracker' \
  'data-adlaire-milestone-select' \
  'adlaire-dependency-register' \
  'adlaire-risk-issue-log' \
  'adlaire-capacity-planner' \
  'adlaire-allocation-row' \
  'adlaire-utilization-summary' \
  'adlaire-staffing-request-card' \
  'adlaire-allocation-conflict' \
  'adlaire-availability-forecast' \
  'adlaire-supplier-profile' \
  'adlaire-vendor-scorecard' \
  'adlaire-contract-renewal-card' \
  'adlaire-sla-tracker' \
  'adlaire-procurement-pipeline' \
  'adlaire-compliance-attestation-row' \
  'data-adlaire-attestation-toggle' \
  'adlaire-service-request-card' \
  'adlaire-change-calendar-panel' \
  'adlaire-asset-inventory-row' \
  'adlaire-license-assignment-card' \
  'adlaire-maintenance-window-card' \
  'adlaire-postmortem-summary' \
  'adlaire-shipment-tracker' \
  'adlaire-warehouse-bin-card' \
  'adlaire-inventory-movement-row' \
  'adlaire-carrier-handoff-card' \
  'adlaire-delivery-route-board' \
  'data-adlaire-route-select' \
  'adlaire-exception-queue' \
  'adlaire-production-order-card' \
  'adlaire-work-cell-status' \
  'adlaire-quality-inspection-panel' \
  'adlaire-defect-report-row' \
  'adlaire-batch-trace-card' \
  'adlaire-downtime-reason-list' \
  'adlaire-patient-summary-card' \
  'adlaire-appointment-queue' \
  'adlaire-care-plan-checklist' \
  'data-adlaire-care-plan-check' \
  'adlaire-medication-schedule' \
  'adlaire-triage-status-panel' \
  'adlaire-consent-record-row' \
  'adlaire-course-card' \
  'adlaire-lesson-progress' \
  'adlaire-assignment-queue' \
  'adlaire-grading-rubric' \
  'adlaire-learner-profile' \
  'adlaire-certification-tracker' \
  'adlaire-case-file-card' \
  'adlaire-matter-timeline' \
  'adlaire-evidence-list' \
  'data-adlaire-evidence-select' \
  'adlaire-filing-deadline-tracker' \
  'adlaire-review-privilege-badge' \
  'adlaire-counsel-task-list' \
  'adlaire-support-inbox' \
  'adlaire-ticket-priority-board' \
  'data-adlaire-ticket-priority-select' \
  'adlaire-sla-breach-card' \
  'adlaire-agent-status-panel' \
  'adlaire-customer-sentiment-card' \
  'adlaire-escalation-path' \
  'adlaire-campaign-card' \
  'adlaire-audience-segment-panel' \
  'adlaire-content-calendar' \
  'adlaire-experiment-card' \
  'adlaire-funnel-stage-board' \
  'adlaire-attribution-summary' \
  'adlaire-health-score-panel' \
  'adlaire-renewal-risk-card' \
  'adlaire-onboarding-plan' \
  'adlaire-success-playbook' \
  'data-adlaire-success-playbook-check' \
  'adlaire-qbr-summary' \
  'adlaire-adoption-metric-grid' \
  'adlaire-survey-result-card' \
  'adlaire-feedback-inbox' \
  'adlaire-insight-cluster' \
  'adlaire-user-interview-note' \
  'adlaire-feature-request-board' \
  'adlaire-nps-trend' \
  'adlaire-report-builder' \
  'adlaire-dashboard-tile' \
  'adlaire-report-parameter-bar' \
  'data-adlaire-report-parameter-select' \
  'adlaire-pivot-table' \
  'adlaire-token' \
  'adlaire-scheduled-report-list' \
  'adlaire-message-composer' \
  'adlaire-channel-list' \
  'data-adlaire-channel-select' \
  'adlaire-conversation-preview' \
  'adlaire-message-delivery-state' \
  'adlaire-mention-picker' \
  'adlaire-unread-marker' \
  'adlaire-notification-center' \
  'adlaire-notification-rule-card' \
  'adlaire-delivery-channel-row' \
  'adlaire-notification-template-card' \
  'adlaire-quiet-hours-panel' \
  'data-adlaire-quiet-hours-toggle' \
  'adlaire-digest-schedule' \
  'adlaire-broadcast-banner' \
  'adlaire-announcement-composer' \
  'adlaire-audience-targeting-panel' \
  'adlaire-publish-queue' \
  'adlaire-delivery-report-card' \
  'adlaire-acknowledgement-tracker' \
  'adlaire-inbox-triage-board' \
  'adlaire-inbox-assignment-row' \
  'adlaire-response-timer-card' \
  'adlaire-canned-reply-panel' \
  'adlaire-follow-up-reminder' \
  'adlaire-resolution-summary' \
  'adlaire-subscription-plan-row' \
  'adlaire-topic-preference-list' \
  'data-adlaire-topic-preference-toggle' \
  'adlaire-opt-in-card' \
  'adlaire-consent-channel-matrix' \
  'adlaire-unsubscribe-reason-panel' \
  'adlaire-preference-audit-row' \
  'adlaire-editorial-calendar' \
  'adlaire-content-brief-card' \
  'adlaire-draft-status-board' \
  'adlaire-editor-assignment-row' \
  'adlaire-review-gate-panel' \
  'data-adlaire-editorial-gate-select' \
  'adlaire-publish-readiness-card' \
  'adlaire-media-library-panel' \
  'adlaire-asset-rights-card' \
  'adlaire-usage-license-badge' \
  'adlaire-rendition-list' \
  'adlaire-asset-approval-queue' \
  'adlaire-metadata-completeness-meter' \
  'adlaire-locale-switcher-panel' \
  'data-adlaire-locale-select' \
  'adlaire-translation-queue' \
  'adlaire-translation-memory-card' \
  'adlaire-locale-coverage-matrix' \
  'adlaire-missing-string-list' \
  'adlaire-glossary-term-card' \
  'adlaire-seo-checklist' \
  'adlaire-search-preview-card' \
  'adlaire-metadata-editor-panel' \
  'adlaire-keyword-cluster' \
  'adlaire-canonical-url-card' \
  'adlaire-crawl-status-row' \
  'adlaire-moderation-queue' \
  'adlaire-flagged-content-card' \
  'adlaire-moderation-decision-row' \
  'data-adlaire-moderation-decision' \
  'adlaire-report-reason-panel' \
  'adlaire-user-trust-score' \
  'adlaire-appeal-status-tracker' \
  'adlaire-device-card' \
  'adlaire-device-registry-table' \
  'data-adlaire-device-select' \
  'adlaire-enrollment-panel' \
  'adlaire-device-health-tile' \
  'adlaire-firmware-version-badge' \
  'adlaire-remote-command-queue' \
  'adlaire-edge-node-card' \
  'adlaire-sync-status-panel' \
  'adlaire-offline-queue' \
  'adlaire-bandwidth-usage-meter' \
  'adlaire-deployment-ring-selector' \
  'data-adlaire-deployment-ring-select' \
  'adlaire-rollback-checkpoint-card' \
  'adlaire-telemetry-stream' \
  'adlaire-sensor-reading-card' \
  'adlaire-threshold-rule-panel' \
  'adlaire-alert-event-list' \
  'adlaire-calibration-record-row' \
  'adlaire-signal-quality-indicator' \
  'adlaire-kiosk-status-board' \
  'adlaire-terminal-session-card' \
  'adlaire-cash-drawer-status' \
  'adlaire-receipt-printer-panel' \
  'adlaire-checkout-lane-row' \
  'adlaire-store-device-map' \
  'adlaire-mobile-device-assignment' \
  'adlaire-app-version-compliance' \
  'adlaire-battery-status-row' \
  'adlaire-location-ping-timeline' \
  'adlaire-lost-mode-banner' \
  'adlaire-device-handoff-checklist' \
  'data-adlaire-handoff-check' \
  'adlaire-itinerary-card' \
  'adlaire-traveler-profile-row' \
  'adlaire-fare-option-card' \
  'data-adlaire-fare-option-select' \
  'adlaire-booking-summary-panel' \
  'adlaire-trip-status-timeline' \
  'adlaire-disruption-alert-card' \
  'adlaire-room-inventory-board' \
  'data-adlaire-room-select' \
  'adlaire-reservation-card' \
  'adlaire-guest-folio-panel' \
  'adlaire-housekeeping-task-row' \
  'adlaire-amenity-request-queue' \
  'adlaire-check-in-readiness-card' \
  'adlaire-event-schedule-board' \
  'adlaire-session-card' \
  'adlaire-speaker-profile-card' \
  'adlaire-attendee-check-in-row' \
  'adlaire-badge-print-queue' \
  'adlaire-capacity-warning-panel' \
  'adlaire-venue-map-panel' \
  'adlaire-seating-section-card' \
  'adlaire-seat-hold-row' \
  'adlaire-access-pass-card' \
  'adlaire-gate-status-board' \
  'adlaire-crowd-flow-meter' \
  'adlaire-incident-guest-card' \
  'adlaire-compensation-option-list' \
  'adlaire-recovery-task-board' \
  'data-adlaire-recovery-task-check' \
  'adlaire-refund-status-row' \
  'adlaire-service-note-panel' \
  'adlaire-satisfaction-follow-up-card' \
  'adlaire-service-application-card' \
  'adlaire-eligibility-checklist' \
  'data-adlaire-eligibility-check' \
  'adlaire-appointment-slot-row' \
  'adlaire-case-status-timeline' \
  'adlaire-public-notice-banner' \
  'adlaire-service-counter-queue' \
  'adlaire-permit-application-panel' \
  'adlaire-license-status-card' \
  'adlaire-document-requirement-list' \
  'data-adlaire-permit-step-select' \
  'adlaire-inspection-schedule-row' \
  'adlaire-compliance-finding-card' \
  'adlaire-renewal-reminder-panel' \
  'adlaire-grant-program-card' \
  'adlaire-aid-eligibility-summary' \
  'adlaire-application-review-board' \
  'adlaire-funding-allocation-row' \
  'adlaire-disbursement-status-card' \
  'adlaire-beneficiary-profile-panel' \
  'adlaire-donation-campaign-card' \
  'adlaire-volunteer-shift-board' \
  'data-adlaire-volunteer-shift-select' \
  'adlaire-impact-metric-tile' \
  'adlaire-pledge-tracker-row' \
  'adlaire-outreach-list' \
  'adlaire-donor-acknowledgement-card' \
  'adlaire-incident-command-panel' \
  'adlaire-resource-request-card' \
  'adlaire-shelter-status-board' \
  'adlaire-alert-broadcast-row' \
  'adlaire-response-team-roster' \
  'adlaire-recovery-milestone-card' \
  'adlaire-energy-usage-card' \
  'adlaire-demand-response-panel' \
  'data-adlaire-demand-response-select' \
  'adlaire-load-forecast-card' \
  'adlaire-grid-event-timeline' \
  'adlaire-generation-mix-card' \
  'adlaire-energy-contract-summary' \
  'adlaire-utility-account-card' \
  'adlaire-meter-reading-row' \
  'adlaire-outage-report-card' \
  'data-adlaire-outage-report-select' \
  'adlaire-service-appointment-board' \
  'adlaire-consumption-alert-banner' \
  'adlaire-payment-assistance-panel' \
  'adlaire-water-quality-panel' \
  'adlaire-leak-alert-card' \
  'adlaire-maintenance-route-row' \
  'adlaire-waste-pickup-schedule' \
  'adlaire-treatment-plant-status' \
  'adlaire-compliance-sample-log' \
  'adlaire-carbon-footprint-tile' \
  'adlaire-emissions-ledger-row' \
  'adlaire-offset-portfolio-card' \
  'adlaire-sustainability-target-tracker' \
  'adlaire-disclosure-checklist' \
  'data-adlaire-disclosure-check' \
  'adlaire-audit-evidence-panel' \
  'adlaire-monitoring-station-card' \
  'adlaire-sensor-threshold-board' \
  'adlaire-field-inspection-checklist' \
  'adlaire-sample-collection-row' \
  'adlaire-incident-map-panel' \
  'adlaire-remediation-task-list' \
  'adlaire-section-header' \
  'adlaire-section-action-bar' \
  'adlaire-content-group' \
  'adlaire-summary-rail' \
  'adlaire-detail-header' \
  'adlaire-inline-toolbar' \
  'adlaire-status-badge-group' \
  'adlaire-severity-marker' \
  'adlaire-validation-summary-card' \
  'adlaire-stale-data-banner' \
  'adlaire-sync-indicator-row' \
  'adlaire-retry-action-panel' \
  'adlaire-selection-counter-bar' \
  'adlaire-bulk-action-tray' \
  'adlaire-selectable-list-row' \
  'data-adlaire-bulk-selection-toggle' \
  'adlaire-compare-selection-card' \
  'adlaire-range-selection-panel' \
  'adlaire-batch-progress-list' \
  'adlaire-source-citation-row' \
  'adlaire-confidence-score-card' \
  'adlaire-freshness-badge' \
  'adlaire-audit-trail-card' \
  'adlaire-provenance-panel' \
  'adlaire-verification-checklist' \
  'data-adlaire-verification-check' \
  'adlaire-density-switcher' \
  'data-adlaire-density-select' \
  'adlaire-responsive-stack-panel' \
  'adlaire-mobile-overflow-bar' \
  'adlaire-sticky-action-footer' \
  'adlaire-viewport-notice' \
  'adlaire-print-layout-panel' \
  'adlaire-query-bar' \
  'adlaire-saved-filter-bar' \
  'adlaire-active-filter-chips' \
  'adlaire-facet-panel' \
  'adlaire-sort-control' \
  'adlaire-column-visibility-panel' \
  'adlaire-column-pin-rail' \
  'adlaire-row-action-menu' \
  'adlaire-record-list' \
  'adlaire-record-row' \
  'data-adlaire-record-row-toggle' \
  'adlaire-record-detail-preview' \
  'adlaire-record-expansion-panel' \
  'adlaire-inline-edit-field' \
  'data-adlaire-inline-edit-toggle' \
  'adlaire-edit-conflict-banner' \
  'adlaire-change-summary-card' \
  'adlaire-undo-action-banner' \
  'adlaire-import-job-card' \
  'adlaire-export-job-card' \
  'adlaire-sync-queue-panel' \
  'adlaire-data-quality-score' \
  'adlaire-duplicate-warning-card' \
  'adlaire-merge-suggestion-panel' \
  'adlaire-bulk-confirmation-panel' \
  'data-adlaire-bulk-confirm-toggle' \
  'adlaire-bulk-result-summary' \
  'adlaire-selection-scope-notice' \
  'adlaire-table-footer-summary' \
  'adlaire-pagination-status' \
  'adlaire-view-preset-switcher' \
  'data-adlaire-saved-view-select' \
  'adlaire-saved-view-card' \
  'adlaire-record-audit-summary' \
  'adlaire-agent-run-card' \
  'adlaire-agent-task-list' \
  'adlaire-automation-trigger-card' \
  'adlaire-run-status-rail' \
  'adlaire-tool-call-row' \
  'adlaire-tool-permission-card' \
  'data-adlaire-tool-permission-toggle' \
  'adlaire-approval-gate-panel' \
  'data-adlaire-approval-gate-toggle' \
  'adlaire-human-review-card' \
  'adlaire-execution-timeline' \
  'adlaire-checkpoint-card' \
  'data-adlaire-checkpoint-select' \
  'adlaire-retry-checkpoint-panel' \
  'adlaire-handoff-card' \
  'adlaire-context-attachment-tray' \
  'adlaire-context-source-list' \
  'adlaire-memory-note-card' \
  'adlaire-instruction-stack' \
  'adlaire-prompt-composer-panel' \
  'adlaire-model-setting-row' \
  'adlaire-reasoning-meter' \
  'adlaire-token-budget-meter' \
  'adlaire-artifact-preview-card' \
  'adlaire-artifact-diff-panel' \
  'adlaire-output-validation-card' \
  'adlaire-guardrail-result-row' \
  'adlaire-failure-diagnosis-panel' \
  'adlaire-recovery-action-list' \
  'adlaire-schedule-run-card' \
  'adlaire-recurring-automation-row' \
  'adlaire-notification-policy-card' \
  'data-adlaire-notification-policy-toggle' \
  'adlaire-run-summary-panel' \
  'adlaire-api-explorer-panel' \
  'adlaire-endpoint-card' \
  'adlaire-request-builder' \
  'adlaire-response-preview' \
  'adlaire-schema-reference-panel' \
  'adlaire-sdk-selector' \
  'data-adlaire-sdk-select' \
  'adlaire-code-sample-card' \
  'adlaire-webhook-endpoint-card' \
  'adlaire-webhook-event-row' \
  'adlaire-webhook-delivery-log' \
  'adlaire-integration-setup-checklist' \
  'adlaire-oauth-consent-panel' \
  'adlaire-api-key-rotation-card' \
  'adlaire-secret-rotation-panel' \
  'adlaire-rate-limit-meter' \
  'adlaire-quota-usage-card' \
  'adlaire-sandbox-environment-card' \
  'data-adlaire-environment-select' \
  'adlaire-production-readiness-checklist' \
  'adlaire-integration-health-panel' \
  'adlaire-dependency-status-row' \
  'adlaire-connection-test-card' \
  'data-adlaire-connection-test-toggle' \
  'adlaire-payload-inspector' \
  'adlaire-event-replay-panel' \
  'adlaire-version-compatibility-badge' \
  'adlaire-breaking-change-notice' \
  'adlaire-deprecation-timeline' \
  'adlaire-migration-step-list' \
  'data-adlaire-migration-step-toggle' \
  'adlaire-developer-note-card' \
  'adlaire-changelog-entry-card' \
  'adlaire-support-escalation-card' \
  'adlaire-theme-workspace-panel' \
  'data-adlaire-theme-select' \
  'adlaire-brand-kit-card' \
  'adlaire-palette-editor' \
  'adlaire-color-ramp-row' \
  'adlaire-semantic-color-mapping' \
  'adlaire-contrast-check-card' \
  'adlaire-typography-scale-panel' \
  'adlaire-font-pairing-card' \
  'adlaire-spacing-scale-preview' \
  'adlaire-radius-scale-preview' \
  'adlaire-shadow-elevation-panel' \
  'adlaire-motion-preset-card' \
  'adlaire-density-preset-card' \
  'adlaire-theme-preview-frame' \
  'adlaire-surface-preview-grid' \
  'adlaire-dark-mode-switcher' \
  'data-adlaire-dark-mode-toggle' \
  'adlaire-high-contrast-preview' \
  'data-adlaire-high-contrast-toggle' \
  'adlaire-brand-asset-usage-card' \
  'adlaire-logo-placement-guide' \
  'adlaire-icon-style-selector' \
  'adlaire-tone-of-voice-card' \
  'adlaire-copy-pattern-panel' \
  'adlaire-accessibility-score-card' \
  'adlaire-contrast-issue-row' \
  'adlaire-token-override-panel' \
  'data-adlaire-token-override-toggle' \
  'adlaire-token-diff-card' \
  'adlaire-theme-export-panel' \
  'adlaire-theme-import-card' \
  'adlaire-brand-compliance-checklist' \
  'adlaire-theme-publish-summary' \
  'adlaire-product-card' \
  'adlaire-plan-selector' \
  'adlaire-billing-summary' \
  'adlaire-invoice-list' \
  'adlaire-account-profile' \
  'adlaire-member-list' \
  'adlaire-role-matrix' \
  'adlaire-support-ticket' \
  'adlaire-support-conversation' \
  'adlaire-analytics-panel' \
  'adlaire-report-card' \
  'adlaire-workflow-builder' \
  'adlaire-integration-card' \
  'adlaire-api-key-list' \
  'adlaire-trust-center' \
  'adlaire-compliance-evidence' \
  'adlaire-commerce-cart' \
  'adlaire-checkout-summary' \
  'adlaire-order-card' \
  'adlaire-order-timeline' \
  'adlaire-product-grid' \
  'adlaire-product-tile' \
  'adlaire-sku-list' \
  'adlaire-inventory-panel' \
  'adlaire-price-rule-card' \
  'adlaire-coupon-list' \
  'adlaire-marketplace-listing' \
  'adlaire-seller-card' \
  'adlaire-review-summary' \
  'adlaire-shipping-tracker' \
  'adlaire-return-request' \
  'adlaire-dispute-panel' \
  'adlaire-dataset-card' \
  'adlaire-schema-table' \
  'adlaire-query-console' \
  'adlaire-pipeline-board' \
  'adlaire-job-run-card' \
  'adlaire-run-queue' \
  'adlaire-worker-pool' \
  'adlaire-model-card' \
  'adlaire-prompt-panel' \
  'adlaire-eval-summary' \
  'adlaire-score-breakdown' \
  'adlaire-vector-index' \
  'adlaire-guardrail-panel' \
  'adlaire-drift-monitor' \
  'adlaire-anomaly-list' \
  'adlaire-data-access-panel' \
  'adlaire-collaborator-list' \
  'adlaire-presence-stack' \
  'adlaire-review-request-card' \
  'adlaire-review-decision' \
  'adlaire-change-request-list' \
  'adlaire-comment-thread' \
  'adlaire-annotation-card' \
  'adlaire-suggestion-panel' \
  'adlaire-version-history' \
  'adlaire-diff-summary' \
  'adlaire-task-board' \
  'adlaire-checklist-panel' \
  'adlaire-notification-digest' \
  'adlaire-escalation-banner' \
  'adlaire-meeting-notes' \
  'adlaire-signoff-panel' \
  'adlaire-workflow-runner' \
  'adlaire-automation-rule-card' \
  'adlaire-trigger-list' \
  'adlaire-condition-builder' \
  'adlaire-action-chain' \
  'adlaire-schedule-panel' \
  'adlaire-policy-card' \
  'adlaire-compliance-checklist' \
  'adlaire-evidence-locker' \
  'adlaire-approval-route' \
  'adlaire-access-review-panel' \
  'adlaire-risk-banner' \
  'adlaire-audit-event-stream' \
  'adlaire-retention-policy-panel' \
  'adlaire-incident-summary' \
  'adlaire-control-status-grid' \
  'adlaire-health-overview' \
  'adlaire-service-status-card' \
  'adlaire-uptime-panel' \
  'adlaire-log-stream' \
  'adlaire-log-event-row' \
  'adlaire-trace-timeline' \
  'adlaire-span-detail' \
  'adlaire-metric-threshold-card' \
  'adlaire-alert-rule-card' \
  'adlaire-alert-incident-list' \
  'adlaire-error-rate-panel' \
  'adlaire-latency-distribution' \
  'adlaire-dependency-map' \
  'adlaire-slo-summary' \
  'adlaire-diagnostic-run-card' \
  'adlaire-remediation-panel' \
  'adlaire-onboarding-flow' \
  'adlaire-onboarding-step-card' \
  'adlaire-tour-callout' \
  'adlaire-guided-task-list' \
  'adlaire-help-center-panel' \
  'adlaire-help-article-card' \
  'adlaire-search-result-list' \
  'adlaire-search-result-item' \
  'adlaire-recent-item-list' \
  'adlaire-recommendation-panel' \
  'adlaire-personalization-card' \
  'adlaire-preference-panel' \
  'adlaire-notification-preference-list' \
  'adlaire-language-selector-panel' \
  'adlaire-keyboard-shortcut-panel' \
  'adlaire-release-highlight' \
  'adlaire-admin-incident-panel' \
  'adlaire-admin-maintenance-window' \
  'adlaire-admin-secret-panel' \
  'adlaire-admin-risk-signal' \
  'adlaire-admin-mobile-scroll' \
  'adlaire-admin-mobile-actions' \
  'adlaire-admin-mobile-collapse' \
  'adlaire-wysiwyg-slash-menu' \
  'adlaire-wysiwyg-suggestion-card' \
  'adlaire-wysiwyg-save-banner' \
  'adlaire-wysiwyg-disabled' \
  'adlaire-wysiwyg-warning' \
  'adlaire-wysiwyg-comment' \
  'adlaire-wysiwyg-reorder' \
  'adlaire-wysiwyg-publish-check' \
  'adlaire-wysiwyg-lock-banner' \
  'data-adlaire-toast-dismiss' \
  'data-sample-toggle-hidden' \
  'data-sample-toggle-class' \
  'data-sample-cycle-text' \
  'data-sample-state-output' \
  'data-sample-cycle-progress' \
  'data-sample-progress-meter' \
  'role="dialog"' \
  'aria-modal='; do
  require_text "Samples/design/index.html" "$sample_class" "Sample coverage"
done

for a11y_contract in \
  'Samples/design/index.html|aria-labelledby="sample-dialog-title"' \
  'Samples/design/index.html|aria-label="Close dialog"' \
  'Samples/design/index.html|aria-label="Close drawer"' \
  'Samples/design/index.html|aria-label="Popover sample"' \
  'Samples/design/index.html|aria-hidden="true"' \
  'Samples/design/index.html|aria-current="step"' \
  'Samples/design/index.html|adlaire-wysiwyg-readonly' \
  'Samples/design/index.html|adlaire-wysiwyg-locked' \
  'Samples/design/index.html|adlaire-wysiwyg-a11y-panel' \
  'TypeScript/UI/components.ts|containFocus' \
  'TypeScript/UI/components.ts|componentKeyBinding("Escape", closeOpenSurfaces)' \
  'TypeScript/UI/components.ts|closeOpenSurfaces' \
  'TypeScript/UI/components.ts|data-adlaire-dismiss' \
  'TypeScript/UI/components.ts|aria-expanded' \
  'TypeScript/UI/components.ts|aria-pressed' \
  'UI/components.js|containFocus' \
  'UI/components.js|componentKeyBinding("Escape", closeOpenSurfaces)' \
  'UI/components.js|closeOpenSurfaces' \
  'UI/components.js|data-adlaire-dismiss' \
  'UI/components.js|aria-expanded' \
  'UI/components.js|aria-pressed'; do
  file=${a11y_contract%%|*}
  text=${a11y_contract#*|}
  require_text "$file" "$text" "Accessibility contract"
done

for sample_term in \
  'Layout System v2' \
  'operational feedback' \
  'slash menu' \
  'overlay visibility' \
  'progress value changes' \
  'save/lock/suggestion states'; do
  require_text "Samples/README.md" "$sample_term" "Sample governance"
done

for matrix_term in \
  'Layout System v2' \
  'Interaction readiness' \
  'Form and data UI' \
  'Advanced Input and Design-System UI' \
  'Workspace Command and Productivity UI' \
  'Business Operations UI' \
  'Enterprise Domain UI' \
  'Strategic Operations UI' \
  'Industry Operations UI' \
  'Customer Growth / Support Operations UI' \
  'Communication / Notification Operations UI' \
  'Content Publishing / Localization Operations UI' \
  'Device / Fleet / Edge Operations UI' \
  'Travel / Hospitality / Event Operations UI' \
  'Public / Civic / Nonprofit Operations UI' \
  'Energy / Utilities / Sustainability Operations UI' \
  'Component Quality / Composition UI' \
  'Data Workbench / Record Operations UI' \
  'Agent / Automation Workbench UI' \
  'Developer Platform / Integration Operations UI' \
  'Theme / Brand Customization UI' \
  'WYSIWYG Editor UI' \
  'Editor runtime' \
  'Representative Subcontracts' \
  'layout frame, public layout, master-detail layout' \
  'dialog, drawer, popover, toast' \
  'filter input, filter chip, file input' \
  'combobox, multi-select, segmented control, radio card group, switch group, token input' \
  'tab workspace, dock panel, status bar' \
  'agenda view, time slot grid, resource calendar' \
  'budget panel, expense card, purchase request' \
  'objective card, key result tracker, initiative map' \
  'shipment tracker, warehouse bin card, inventory movement row' \
  'support inbox, ticket priority board, SLA breach card' \
  'message composer, channel list, conversation preview' \
  'editorial calendar, content brief card, draft status board' \
  'device card, device registry table, enrollment panel' \
  'itinerary card, traveler profile row, fare option card' \
  'service application card, eligibility checklist, appointment slot row' \
  'energy usage card, demand response panel, load forecast card' \
  'section header, section action bar, content group' \
  'query bar, saved filter bar, active filter chips' \
  'agent run card, agent task list, automation trigger card' \
  'api explorer panel, endpoint card, request builder' \
  'theme workspace panel, brand kit card, palette editor' \
  'slash menu, suggestion card, save banner' \
  'command, document, selection, history' \
  'color, typography, spacing, layout' \
  'generated token CSS' \
  'accessibility hooks' \
  '上表の部品を最小の確認単位とする' \
  '分野を追加する場合は対応表の行、担当文書、検査をそろえる'; do
  require_text "Docs/Component_Contract_Matrix" "$matrix_term" "Component Contract Matrix"
done

for component_contract_term in \
  'export interface ComponentContract' \
  'export type ComponentContractReviewSurface' \
  'export type ComponentContractReviewTier' \
  'export interface ComponentContractCoverageGap' \
  'export const COMPONENT_CONTRACT_REQUIRED_COVERAGE' \
  'export const COMPONENT_CONTRACTS' \
  'generatedCss' \
  'generatedBehavior' \
  'ariaRequirements' \
  'stateAttributes' \
  'requiredIcons' \
  'sampleSection' \
  'responsiveModes' \
  'layout-system-core' \
  'content-interaction-core' \
  'admin-operations-core' \
  'data-workbench-core' \
  'business-operations-core' \
  'enterprise-domain-core' \
  'strategic-operations-core' \
  'industry-operations-core' \
  'customer-growth-support-core' \
  'communication-notification-core' \
  'content-publishing-localization-core' \
  'device-fleet-edge-core' \
  'travel-hospitality-event-core' \
  'public-civic-nonprofit-core' \
  'energy-utilities-sustainability-core' \
  'component-quality-composition-core' \
  'agent-automation-workbench-core' \
  'data-ai-operations-core' \
  'experience-guidance-core' \
  'workspace-command-core' \
  'form-input-core' \
  'overlay-feedback-core' \
  'github-platform-core' \
  'developer-platform-core' \
  'theme-brand-core' \
  'cloud-infrastructure-core' \
  'collaboration-review-core' \
  'product-commerce-core' \
  'observability-diagnostics-core' \
  'workflow-governance-core' \
  'wysiwyg-editor-ui-core' \
  'export type ComponentContractOwner' \
  'export type ComponentContractDepth' \
  'export type ComponentContractRisk' \
  'export type ComponentContractLifecycle' \
  'export interface ComponentContractGovernanceRecord' \
  'export interface ComponentContractAccessibilityRecord' \
  'componentContractIds' \
  'componentContractsByArea' \
  'componentContractReviewSurface' \
  'componentContractReviewTier' \
  'componentContractOwner' \
  'componentContractDepth' \
  'componentContractRisk' \
  'componentContractLifecycle' \
  'componentContractCoverageGaps' \
  'componentContractsRequiringBehavior' \
  'componentContractGovernanceRecords' \
  'componentContractPlatformSupport' \
  'componentContractAccessibilityRecords' \
  'componentContractRequiredClasses' \
  'componentContractHooks' \
  'componentContractAriaRequirements' \
  'componentContractStateAttributes' \
  'componentContractRequiredIcons' \
  'componentContractSampleSections' \
  'componentContractResponsiveModes'; do
  require_text "TypeScript/UI/component-contracts.ts" "$component_contract_term" "UI component contract metadata"
done

for component_contract_matrix_term in \
  'TypeScript/UI/component-contracts.ts' \
  'UI component contract metadata' \
  'layout-system-core' \
  'content-interaction-core' \
  'admin-operations-core' \
  'data-workbench-core' \
  'business-operations-core' \
  'enterprise-domain-core' \
  'strategic-operations-core' \
  'industry-operations-core' \
  'customer-growth-support-core' \
  'communication-notification-core' \
  'content-publishing-localization-core' \
  'device-fleet-edge-core' \
  'travel-hospitality-event-core' \
  'public-civic-nonprofit-core' \
  'energy-utilities-sustainability-core' \
  'component-quality-composition-core' \
  'agent-automation-workbench-core' \
  'data-ai-operations-core' \
  'experience-guidance-core' \
  'workspace-command-core' \
  'form-input-core' \
  'overlay-feedback-core' \
  'github-platform-core' \
  'developer-platform-core' \
  'theme-brand-core' \
  'cloud-infrastructure-core' \
  'collaboration-review-core' \
  'product-commerce-core' \
  'observability-diagnostics-core' \
  'workflow-governance-core' \
  'wysiwyg-editor-ui-core' \
  'TypeScript/UI/interaction-contracts.ts' \
  'UI interaction contract metadata' \
  'review surface' \
  'review tier' \
  'contract owner' \
  'contract depth' \
  'contract risk' \
  'contract lifecycle' \
  'platform support' \
  'accessibility records' \
  'behavior-required contracts' \
  'required coverage gaps' \
  'generated parity' \
  'input modality' \
  'audit records' \
  'fallback policies' \
  'state scopes' \
  'queryInteractionRoot'; do
  require_text "Docs/Component_Contract_Matrix" "$component_contract_matrix_term" "UI component contract metadata"
done

require_text "Docs/Document_Index" "TypeScript/UI/component-contracts.ts" "UI component contract metadata"
require_text "Docs/Document_Index" "TypeScript/UI/interaction-contracts.ts" "UI interaction contract metadata"

for interaction_contract_term in \
  'export type UIInteractionSamplePolicy' \
  'export type UIInteractionFallbackPolicy' \
  'export type UIInteractionStateScope' \
  'export type UIInteractionInputModality' \
  'export interface UIInteractionContract' \
  'export interface UIInteractionAuditRecord' \
  'export const UI_INTERACTION_PRIMITIVES' \
  'export const UI_INTERACTION_CONTRACTS' \
  'uiInteractionHooks' \
  'uiInteractionContractsByEvent' \
  'uiInteractionHooksBySurface' \
  'uiInteractionSampleRequiredHooks' \
  'uiInteractionGeneratedTargets' \
  'uiInteractionStateAttributes' \
  'uiInteractionFallbackPolicy' \
  'uiInteractionStateScope' \
  'uiInteractionInputModality' \
  'uiInteractionFallbackPolicies' \
  'uiInteractionStateScopes' \
  'uiInteractionInputModalities' \
  'uiInteractionAuditRecords' \
  'data-adlaire-toggle' \
  'data-adlaire-dismiss' \
  'data-adlaire-tab' \
  'data-adlaire-sidebar-toggle' \
  'data-adlaire-pipeline-stage-select' \
  'data-adlaire-filter-input' \
  'data-adlaire-segmented-option' \
  'data-adlaire-radio-card' \
  'data-adlaire-switch-item' \
  'data-adlaire-range-input' \
  'data-adlaire-stepper-action' \
  'data-adlaire-token-add' \
  'data-adlaire-token-remove' \
  'data-adlaire-column-toggle' \
  'data-adlaire-page-select' \
  'data-adlaire-saved-view-apply' \
  'data-adlaire-code-copy' \
  'data-adlaire-toc-link' \
  'data-adlaire-wysiwyg-mode' \
  'data-adlaire-wysiwyg-toolbar-group' \
  'data-adlaire-wysiwyg-slash-item' \
  'data-adlaire-wysiwyg-suggestion' \
  'eventSourceElement' \
  'hookSelector' \
  'closestBoundTrigger' \
  'queryInteractionRoot' \
  'isDisabledInteraction' \
  'isNativeInteractive' \
  'setBooleanAttribute' \
  'setOpenState' \
  'setOptionalText' \
  'safeDocumentQuery' \
  'safeDocumentQueryAll' \
  'safeScopedQuery' \
  'safeScopedQueryAll' \
  'writeClipboardText'; do
  require_text "TypeScript/UI/interaction-contracts.ts" "$interaction_contract_term" "UI interaction contract metadata"
done

ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
contract_coverage = manifest.fetch("contractCoverage")
source = File.read(File.join(root, "TypeScript/UI/component-contracts.ts"))

matrix = File.read(File.join(root, "Docs/Component_Contract_Matrix"))

def read_contract_file(root, path, context)
  full_path = File.join(root, path)
  abort("[UI component contract metadata] #{context} missing file: #{path}") unless File.file?(full_path)
  File.read(full_path)
end

def decode_contract_string_literal(value)
  value.gsub(/\\(["\\])/) { Regexp.last_match(1) }
end

def contract_string(body, field)
  match = body.match(/^\s*#{Regexp.escape(field)}: "([^"]+)",?$/)
  abort("[UI component contract metadata] contract missing #{field}") unless match
  decode_contract_string_literal(match[1])
end

def contract_array(body, field)
  match = body.match(/^\s*#{Regexp.escape(field)}: \[(.*?)\],/m)
  abort("[UI component contract metadata] contract missing #{field}") unless match
  match[1].scan(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/).map { |double, single| decode_contract_string_literal(double || single) }
end

def sample_section_classes(html)
  sections = {}
  stack = []
  html.gsub(/<!--.*?-->/m, "").scan(/<\/?[a-zA-Z][^>]*>/).each do |tag|
    if tag.match?(%r{\A</section\b})
      stack.pop
      next
    end
    if tag.match?(/\A<section\b/)
      label = tag[/\saria-labelledby=["']([^"']+)["']/, 1]
      stack << label
      sections[label] ||= [] if label
    end
    classes = tag[/\sclass=["']([^"']+)["']/, 1]
    stack.compact.each { |label| sections[label].concat(classes.split) } if classes
  end
  sections
end

allowed_responsive_modes = %w[desktop tablet mobile reduced-motion print touch]
contract_blocks = source.scan(/^  \{\n(.*?)^  \},?/m).flatten
abort("[UI component contract metadata] COMPONENT_CONTRACTS must contain representative contracts.") if contract_blocks.empty?

contracts = contract_blocks.map do |body|
  {
    id: contract_string(body, "id"),
    catalog: contract_string(body, "catalog"),
    css_sources: contract_array(body, "cssSources"),
    generated_css: contract_array(body, "generatedCss"),
    behavior_sources: contract_array(body, "behaviorSources"),
    generated_behavior: contract_array(body, "generatedBehavior"),
    sample: contract_string(body, "sample"),
    required_classes: contract_array(body, "requiredClasses"),
    hooks: contract_array(body, "hooks"),
    aria_requirements: contract_array(body, "ariaRequirements"),
    state_attributes: contract_array(body, "stateAttributes"),
    required_icons: contract_array(body, "requiredIcons"),
    sample_section: contract_string(body, "sampleSection"),
    responsive_modes: contract_array(body, "responsiveModes"),
    check_coverage: contract_array(body, "checkCoverage"),
  }
end

required_coverage_match = source.match(/COMPONENT_CONTRACT_REQUIRED_COVERAGE:[^\[]+\[(.*?)\]\s+as const;/m)
abort("[UI component contract metadata] COMPONENT_CONTRACT_REQUIRED_COVERAGE missing.") unless required_coverage_match
required_coverage = required_coverage_match[1].scan(/"([^"]+)"/).flatten
manifest_required_coverage = contract_coverage.fetch("requiredComponentCoverage")
abort("[UI component contract metadata] COMPONENT_CONTRACT_REQUIRED_COVERAGE must match contract manifest.") unless required_coverage.sort == manifest_required_coverage.sort
component_totals = matrix.gsub(/<!--.*?-->/m, "").scan(/^ブラウザ検査では (\d+) 件の部品契約/).flatten
unless component_totals == [contracts.length.to_s]
  abort("[Component counts] Docs/Component_Contract_Matrix expected #{contracts.length} component contracts")
end
abort("[UI component contract metadata] COMPONENT_CONTRACTS below manifest minimum: #{contracts.length}") if contracts.length < contract_coverage.fetch("minimumComponentContractCount")

contract_counts = Hash.new(0)
contracts.each { |contract| contract_counts[contract.fetch(:id)] += 1 }
duplicate_contract_ids = contract_counts.select { |_id, count| count > 1 }.keys
abort("[UI component contract metadata] duplicate contract ids: #{duplicate_contract_ids.join(", ")}") unless duplicate_contract_ids.empty?

additional = contract_coverage.fetch("additionalSampleSections")
unknown = additional.keys - contract_counts.keys
abort("[UI component contract metadata] extra section mapping: #{unknown.join(", ")}") unless unknown.empty?
section_cache = {}
css_cache = {}
contracts.each do |contract|
  id = contract.fetch(:id)
  abort("[UI component contract metadata] Component_Contract_Matrix missing #{id}") unless matrix.include?(id)
  abort("[UI component contract metadata] #{id} must define check coverage.") if contract.fetch(:check_coverage).empty?
  missing_required_coverage = required_coverage.reject { |coverage| contract.fetch(:check_coverage).include?(coverage) }
  abort("[UI component contract metadata] #{id} missing required coverage: #{missing_required_coverage.join(", ")}") unless missing_required_coverage.empty?

  catalog = read_contract_file(root, contract.fetch(:catalog), "#{id} catalog")
  sample = read_contract_file(root, contract.fetch(:sample), "#{id} sample")
  contract.fetch(:css_sources).each { |path| read_contract_file(root, path, "#{id} CSS source") }
  contract.fetch(:behavior_sources).each { |path| read_contract_file(root, path, "#{id} behavior source") }

  css_outputs = contract.fetch(:generated_css).map do |path|
    [path, read_contract_file(root, path, "#{id} generated CSS")]
  end
  behavior_sources = contract.fetch(:behavior_sources).map do |path|
    [path, read_contract_file(root, path, "#{id} behavior source")]
  end
  behavior_outputs = contract.fetch(:generated_behavior).map do |path|
    [path, read_contract_file(root, path, "#{id} generated behavior")]
  end
  sample = sample.gsub(/<!--.*?-->/m, "")

  missing_catalog = contract.fetch(:required_classes).reject { |klass| catalog.include?("`#{klass}`") }
  abort("[UI component contract metadata] #{id} catalog missing classes: #{missing_catalog.join(", ")}") unless missing_catalog.empty?

  css_classes = css_outputs.flat_map do |path, text|
    css_cache[path] ||= text.gsub(%r{/\*.*?\*/}m, "").scan(/\.adlaire-[\w-]+/).uniq
  end
  missing_css = contract.fetch(:required_classes) - css_classes
  abort("[UI component contract metadata] #{id} generated CSS missing classes: #{missing_css.join(", ")}") unless missing_css.empty?

  sections = section_cache[contract.fetch(:sample)] ||= sample_section_classes(sample)
  labels = [contract.fetch(:sample_section)] + additional.fetch(id, [])
  abort("[UI component contract metadata] #{id} duplicate sample sections") unless labels.uniq == labels
  if labels.length > 1
    row = "| `#{id}` | `#{labels.first}` | " + labels.drop(1).map { |label| "`#{label}`" }.join("、") + " |"
    abort("[UI component contract metadata] #{id} section mapping differs in matrix") unless matrix.lines.count { |line| line.chomp == row } == 1
  end
  required = contract.fetch(:required_classes).map { |klass| klass.delete_prefix(".") }
  covered = labels.flat_map do |label|
    classes = sections.fetch(label, [])
    abort("[UI component contract metadata] #{id} missing or unrelated section: #{label}") if (classes & required).empty?
    classes
  end
  missing_sample = required - covered
  abort("[UI component contract metadata] #{id} missing from #{labels.join(", ")}: #{missing_sample.join(", ")}") unless missing_sample.empty?

  aria_requirements = contract.fetch(:aria_requirements)
  abort("[UI component contract metadata] #{id} must define aria requirements.") if aria_requirements.empty?
  missing_aria = aria_requirements.reject { |snippet| sample.match?(/\s#{Regexp.escape(snippet)}(?=[\s>])/) }
  abort("[UI component contract metadata] #{id} sample missing aria requirements: #{missing_aria.join(", ")}") unless missing_aria.empty?

  state_attributes = contract.fetch(:state_attributes)
  abort("[UI component contract metadata] #{id} must define state attributes.") if state_attributes.empty?
  missing_state = state_attributes.reject do |snippet|
    token = /(?<![\w-])#{Regexp.escape(snippet)}(?![\w-])/
    if snippet.start_with?("data-adlaire-") || snippet == "aria-sort"
      behavior_outputs.any? { |_path, text| text.match?(token) }
    else
      sample.match?(token)
    end
  end
  abort("[UI component contract metadata] #{id} missing state attributes: #{missing_state.join(", ")}") unless missing_state.empty?

  required_icons = contract.fetch(:required_icons)
  abort("[UI component contract metadata] #{id} icon-inventory coverage requires requiredIcons.") if contract.fetch(:check_coverage).include?("icon-inventory") && required_icons.empty?
  missing_icons = required_icons.reject { |path| File.file?(File.join(root, path)) }
  abort("[UI component contract metadata] #{id} missing required icons: #{missing_icons.join(", ")}") unless missing_icons.empty?
  missing_sample_icons = required_icons.reject { |path| sample.include?(File.basename(path)) }
  abort("[UI component contract metadata] #{id} sample missing required icons: #{missing_sample_icons.join(", ")}") unless missing_sample_icons.empty?

  responsive_modes = contract.fetch(:responsive_modes)
  abort("[UI component contract metadata] #{id} must define responsive modes.") if responsive_modes.empty?
  invalid_modes = responsive_modes - allowed_responsive_modes
  abort("[UI component contract metadata] #{id} uses invalid responsive modes: #{invalid_modes.join(", ")}") unless invalid_modes.empty?
  # Layout at the declared breakpoints is checked on the sample DOM by
  # browser.ts. Fluid rules need no media query in their own CSS file.
  if responsive_modes.include?("reduced-motion")
    abort("[UI component contract metadata] #{id} responsive CSS missing reduced-motion coverage.") unless css_outputs.any? { |_path, text| text.gsub(%r{/\*.*?\*/}m, "").include?("prefers-reduced-motion") }
  end

  hooks = contract.fetch(:hooks)
  next if hooks.empty?

  abort("[UI component contract metadata] #{id} defines hooks without behavior sources.") if behavior_sources.empty?
  abort("[UI component contract metadata] #{id} defines hooks without generated behavior.") if behavior_outputs.empty?

  missing_source_hooks = hooks.reject do |hook|
    behavior_sources.any? { |_path, text| text.match?(/(?<![\w-])#{Regexp.escape(hook)}(?![\w-])/) }
  end
  abort("[UI component contract metadata] #{id} behavior source missing hooks: #{missing_source_hooks.join(", ")}") unless missing_source_hooks.empty?

  missing_output_hooks = hooks.reject do |hook|
    behavior_outputs.any? { |_path, text| text.match?(/(?<![\w-])#{Regexp.escape(hook)}(?![\w-])/) }
  end
  abort("[UI component contract metadata] #{id} generated behavior missing hooks: #{missing_output_hooks.join(", ")}") unless missing_output_hooks.empty?

  missing_sample_hooks = hooks.reject { |hook| sample.gsub(/<!--.*?-->/m, "").match?(/\s#{Regexp.escape(hook)}(?=[\s=>])/) }
  abort("[UI component contract metadata] #{id} sample missing hooks: #{missing_sample_hooks.join(", ")}") unless missing_sample_hooks.empty?
end
RUBY

ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
source = File.read(File.join(root, "TypeScript/UI/interaction-contracts.ts"))
matrix = File.read(File.join(root, "Docs/Component_Contract_Matrix"))
sample = File.read(File.join(root, "Samples/design/index.html"))

def decode_interaction_string_literal(value)
  value.gsub(/\\(["\\])/) { Regexp.last_match(1) }
end

def contains_exact_token?(text, token)
  pattern = /(^|[^A-Za-z0-9-])#{Regexp.escape(token)}([^A-Za-z0-9-]|$)/
  text.match?(pattern)
end

paths = source.scan(/^const\s+(\w+)\s+=\s+"([^"]+)";$/).to_h
primitive_match = source.match(/UI_INTERACTION_PRIMITIVES:[^\[]+\[(.*?)\]\s+as const;/m)
abort("[UI interaction contract metadata] UI_INTERACTION_PRIMITIVES missing.") unless primitive_match
primitives = primitive_match[1].scan(/"([^"]+)"/).flatten
abort("[UI interaction contract metadata] UI_INTERACTION_PRIMITIVES must list shared helpers.") if primitives.empty?

runtime_texts = %w[
  TypeScript/UI/components.ts
  TypeScript/UI/forms.ts
  TypeScript/UI/content.ts
  TypeScript/EditorUI/wysiwyg.ts
  UI/components.js
  UI/forms.js
  UI/content.js
  EditorUI/wysiwyg.js
].map { |path| File.read(File.join(root, path)) }

missing_primitives = primitives.reject do |primitive|
  runtime_texts.any? { |text| text.include?(primitive) }
end
abort("[UI interaction contract metadata] primitives missing from runtime source/output: #{missing_primitives.join(", ")}") unless missing_primitives.empty?

contracts_match = source.match(/export const UI_INTERACTION_CONTRACTS:[^\[]+\[(.*?)\]\s+as const;/m)
abort("[UI interaction contract metadata] UI_INTERACTION_CONTRACTS missing.") unless contracts_match
contract_blocks = contracts_match[1].scan(/\{\s*(.*?)\s*\},/m).map(&:first)
abort("[UI interaction contract metadata] UI_INTERACTION_CONTRACTS must contain contracts.") if contract_blocks.empty?
minimum_interaction_contracts = manifest.fetch("contractCoverage").fetch("minimumInteractionContractCount")
abort("[UI interaction contract metadata] UI_INTERACTION_CONTRACTS below manifest minimum: #{contract_blocks.length}") if contract_blocks.length < minimum_interaction_contracts

allowed_surfaces = %w[components forms content wysiwyg]
allowed_events = %w[click input change keydown pointerdown]
generated_javascript_pairs = manifest.fetch("generatedJavaScriptPairs")
generated_pair_keys = generated_javascript_pairs.map { |pair| [pair.fetch("source"), pair.fetch("generated")] }
expected_interaction_pair_keys = generated_pair_keys.reject { |_source, generated| generated == "EditorUI/editor.js" }
interaction_pair_keys = []
hooks = []
required_samples = 0

contract_blocks.each do |block|
  surface = block[/\bsurface:\s*"([^"]+)"/, 1]
  hook = block[/\bhook:\s*"((?:\\.|[^"\\])*)"/, 1]
  event = block[/\bevent:\s*"([^"]+)"/, 1]
  source_key = block[/\bsource:\s*(\w+)/, 1]
  generated_key = block[/\bgenerated:\s*(\w+)/, 1]
  sample_required = block[/\bsampleRequired:\s*(true|false)/, 1]
  state_attribute = block[/\bstateAttribute:\s*"((?:\\.|[^"\\])*)"/, 1]
  missing_fields = []
  missing_fields << "surface" unless surface
  missing_fields << "hook" unless hook
  missing_fields << "event" unless event
  missing_fields << "source" unless source_key
  missing_fields << "generated" unless generated_key
  missing_fields << "sampleRequired" unless sample_required
  abort("[UI interaction contract metadata] malformed contract block missing #{missing_fields.join(", ")}: #{block.lines.first&.strip}") unless missing_fields.empty?

  hook = decode_interaction_string_literal(hook)
  state_attribute = decode_interaction_string_literal(state_attribute) if state_attribute
  abort("[UI interaction contract metadata] invalid surface for #{hook}: #{surface}") unless allowed_surfaces.include?(surface)
  abort("[UI interaction contract metadata] invalid event for #{hook}: #{event}") unless allowed_events.include?(event)

  source_path = paths.fetch(source_key) { abort("[UI interaction contract metadata] #{hook} unknown source alias: #{source_key}") }
  generated_path = paths.fetch(generated_key) { abort("[UI interaction contract metadata] #{hook} unknown generated alias: #{generated_key}") }
  pair_key = [source_path, generated_path]
  abort("[UI interaction contract metadata] #{hook} source/generated pair missing from contract manifest: #{source_path} -> #{generated_path}") unless generated_pair_keys.include?(pair_key)
  interaction_pair_keys << pair_key
  source_pathname = File.join(root, source_path)
  generated_pathname = File.join(root, generated_path)
  abort("[UI interaction contract metadata] #{hook} missing source file: #{source_path}") unless File.file?(source_pathname)
  abort("[UI interaction contract metadata] #{hook} missing generated file: #{generated_path}") unless File.file?(generated_pathname)

  source_text = File.read(source_pathname)
  generated_text = File.read(generated_pathname)
  abort("[UI interaction contract metadata] source missing hook #{hook}: #{source_path}") unless contains_exact_token?(source_text, hook)
  abort("[UI interaction contract metadata] generated output missing hook #{hook}: #{generated_path}") unless contains_exact_token?(generated_text, hook)
  if sample_required == "true"
    required_samples += 1
    abort("[UI interaction contract metadata] sample missing required hook #{hook}") unless sample.gsub(/<!--.*?-->/m, "").match?(/\s#{Regexp.escape(hook)}(?=[\s=>])/)
  end
  if state_attribute && !contains_exact_token?(generated_text, state_attribute)
    abort("[UI interaction contract metadata] #{hook} missing state attribute #{state_attribute}")
  end
  hooks << hook
end

counts = [hooks.size, required_samples, hooks.size - required_samples]
listed = matrix.gsub(/<!--.*?-->/m, "").scan(/^操作契約は (\d+) 件で、見本必須は (\d+) 件、任意は (\d+) 件。/)
unless listed == [counts.map(&:to_s)]
  abort("[Interaction counts] Docs/Component_Contract_Matrix expected total/required/optional #{counts.join("/")}")
end

hook_counts = Hash.new(0)
hooks.each { |hook| hook_counts[hook] += 1 }
duplicates = hook_counts.select { |_hook, count| count > 1 }.keys
abort("[UI interaction contract metadata] duplicate hook contracts: #{duplicates.join(", ")}") unless duplicates.empty?
missing_interaction_pairs = expected_interaction_pair_keys - interaction_pair_keys.uniq
missing_interaction_pair_text = missing_interaction_pairs.map { |source, generated| "#{source} -> #{generated}" }.join(", ")
abort("[UI interaction contract metadata] generated JavaScript pairs without interaction contracts: #{missing_interaction_pair_text}") unless missing_interaction_pairs.empty?

audit_interface = source.match(/export interface UIInteractionAuditRecord \{\n(.*?)^\}/m)
abort("[UI interaction audit contract] UIInteractionAuditRecord interface missing.") unless audit_interface
%w[surface hook event source generated samplePolicy stateAttribute fallbackPolicy stateScope inputModality].each do |field|
  abort("[UI interaction audit contract] UIInteractionAuditRecord missing field: #{field}") unless audit_interface[1].include?("readonly #{field}:")
end
abort("[UI interaction audit contract] uiInteractionAuditRecords function missing.") unless source.include?("export function uiInteractionAuditRecords(): readonly UIInteractionAuditRecord[]")
abort("[UI interaction audit contract] audit records must map directly from UI_INTERACTION_CONTRACTS.") unless source.include?("return UI_INTERACTION_CONTRACTS.map((contract) => ({")
%w[surface hook event source generated samplePolicy stateAttribute fallbackPolicy stateScope inputModality].each do |field|
  abort("[UI interaction audit contract] uiInteractionAuditRecords missing mapped field: #{field}") unless source.include?("#{field}:")
end
%w[uiInteractionFallbackPolicy uiInteractionStateScope uiInteractionInputModality].each do |helper|
  abort("[UI interaction audit contract] uiInteractionAuditRecords missing helper: #{helper}") unless source.include?("#{helper}(contract)")
end
abort("[UI interaction contract metadata] Component_Contract_Matrix missing interaction-contracts.ts") unless matrix.include?("TypeScript/UI/interaction-contracts.ts")
RUBY

ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
coverage_docs = manifest.fetch("contractCoverage").fetch("requiredContractDocs")
manifest.fetch("generatedJavaScriptPairs").each do |pair|
  coverage_docs.each do |doc|
    text = File.read(File.join(root, doc))
    unless text.include?(pair.fetch("source")) && text.include?(pair.fetch("generated"))
      abort("[Generated JavaScript pair contract] #{doc} missing #{pair.fetch("source")} -> #{pair.fetch("generated")}")
    end
    abort("[Generated JavaScript pair contract] #{doc} missing contract manifest reference.") unless text.include?(ENV.fetch("CONTRACT_MANIFEST"))
  end
end
RUBY

ROOT="$ROOT" ruby <<'RUBY'
root = ENV.fetch("ROOT")

public_surface_markers = {
  "UI/components.js" => [
    'document.addEventListener("click"',
    'document.addEventListener("keydown"',
    'document.addEventListener("input"',
    'safeDocumentQueryAll("[data-adlaire-resizable-panel]")',
  ],
  "UI/forms.js" => [
    'document.addEventListener("input"',
    'document.addEventListener("click"',
    'document.addEventListener("change"',
    'document.addEventListener("keydown"',
    'document.addEventListener("reset"',
    "initializeFormState();",
  ],
  "UI/content.js" => [
    'document.addEventListener("click"',
    'document.addEventListener("keydown"',
    "initializeSortState();",
    "initializeCopyStatus();",
    "initializeTocState();",
    "initializeCodeLineState();",
  ],
  "EditorUI/wysiwyg.js" => [
    'document.addEventListener("click"',
    'document.addEventListener("keydown"',
    "initializeWysiwygState();",
    'safeScopedQueryAll(document, "[data-adlaire-wysiwyg-toggle][aria-expanded]")',
  ],
  "EditorUI/editor.js" => [
    "browserGlobal.window.AdlaireEditor = AdlaireEditor",
    "class HeadlessEditorController",
    "function createEditor(" ,
    "async function validateDocumentAsync(",
  ],
}

public_surface_markers.each do |file, markers|
  text = File.read(File.join(root, file))
  markers.each do |marker|
    abort("[JavaScript public surface contract] #{file} missing public marker: #{marker}") unless text.include?(marker)
  end
end

editor_source = File.read(File.join(root, "TypeScript/Editor/index.ts"))
%w[
  export\ const\ AdlaireEditor
  browserGlobal.window.AdlaireEditor\ =\ AdlaireEditor
  validateDocumentAsync
].each do |escaped_marker|
  marker = escaped_marker.gsub("\\ ", " ")
  abort("[JavaScript public surface contract] TypeScript/Editor/index.ts missing public marker: #{marker}") unless editor_source.include?(marker)
end
RUBY

ROOT="$ROOT" ruby <<'RUBY'
root = ENV.fetch("ROOT")
sample_path = File.join(root, "Samples/design/index.html")
html = File.read(sample_path).gsub(/<!--.*?-->/m, "")

ids = html.scan(/\sid=["']([^"']+)["']/).flatten
id_counts = Hash.new(0)
ids.each { |id| id_counts[id] += 1 }
duplicate_ids = id_counts.select { |_id, count| count > 1 }.keys
abort("[Sample accessibility contract] Samples/design/index.html duplicate ids: #{duplicate_ids.join(", ")}") unless duplicate_ids.empty?

id_lookup = {}
ids.each { |id| id_lookup[id] = true }
links = html.scan(/\shref=["']#([^"']+)["']/).flatten
missing_links = links.uniq - ids
abort("[Sample navigation] missing anchors: #{missing_links.join(", ")}") unless missing_links.empty?
%w[aria-controls aria-labelledby aria-describedby aria-owns aria-activedescendant].each do |attribute|
  missing = html.scan(/\s#{attribute}=["']([^"']+)["']/).flatten.flat_map { |value| value.split(/\s+/) }.reject { |id| id_lookup[id] }.uniq
  abort("[Sample accessibility contract] Samples/design/index.html #{attribute} missing referenced ids: #{missing.join(", ")}") unless missing.empty?
end

tab_controls = html.scan(/<[^>]+\srole=["']tab["'][^>]*>/m)
tab_panels = html.scan(/<[^>]+\srole=["']tabpanel["'][^>]*>/m)
abort("[Sample accessibility contract] Samples/design/index.html must keep role=tab controls.") if tab_controls.empty?
abort("[Sample accessibility contract] Samples/design/index.html must keep role=tabpanel panels.") if tab_panels.empty?

def tab_attributes(tag)
  tag.scan(/\s([\w-]+)=["']([^"']+)["']/).to_h
end

panels = {}
tab_panels.each do |tag|
  panel = tab_attributes(tag)
  panel["hidden"] = tag.match?(/\shidden(?=[\s=>])/i)
  id = panel["id"]
  abort("[Sample accessibility contract] role=tabpanel missing id: #{tag}") unless id
  panels[id] = panel
end
tab_controls.each do |tag|
  tab = tab_attributes(tag)
  id, controls, selected = tab.values_at("id", "aria-controls", "aria-selected")
  abort("[Sample accessibility contract] role=tab missing id: #{tag}") unless id
  abort("[Sample accessibility contract] role=tab #{id} missing aria-controls.") unless controls
  panel = panels.delete(controls)
  abort("[Sample accessibility contract] #{id} controls unknown or shared panel: #{controls}") unless panel
  abort("[Sample accessibility contract] #{controls} must refer back to #{id}") unless panel["aria-labelledby"] == id
  abort("[Sample accessibility contract] #{id} and #{controls} belong to different groups") unless tab["data-adlaire-group"] == panel["data-adlaire-group"]
  target = tab["data-adlaire-tab"] || tab["data-adlaire-workspace-tab"]
  abort("[Sample accessibility contract] #{id} action does not target #{controls}") unless target == "##{controls}"
  abort("[Sample accessibility contract] role=tab #{id} missing aria-selected.") unless %w[true false].include?(selected)
  abort("[Sample accessibility contract] #{controls} visibility disagrees with #{id}") unless panel["hidden"] == (selected == "false")
end
abort("[Sample accessibility contract] unpaired panels: #{panels.keys.join(", ")}") unless panels.empty?
html.scan(/<([\w-]+)\b[^>]*\srole=["']tablist["'][^>]*>(.*?)<\/\1>/m).each do |_, list|
  tabs = list.scan(/<[^>]+\srole=["']tab["'][^>]*>/m)
  selected = tabs.count { |tab| tab_attributes(tab)["aria-selected"] == "true" }
  abort("[Sample accessibility contract] each tablist must have one selected tab") unless selected == 1
end
RUBY

if grep -R -n -F '.adlaire-wysiwyg- {' "$ROOT/TypeScript/CSS" "$ROOT/EditorUI" >/dev/null 2>&1; then
  fail "WYSIWYG Editor UI" "WYSIWYG CSS must not contain incomplete class selector .adlaire-wysiwyg-."
fi

if grep -R -n -E '(^|[^A-Za-z0-9_])eval\(|new Function\(|document\.write\(|\.innerHTML([^A-Za-z0-9_]|$)' "$ROOT/TypeScript" "$ROOT/UI" "$ROOT/EditorUI" "$ROOT/Samples/design" >/dev/null 2>&1; then
  fail "JavaScript public surface contract" "UI sources, generated JavaScript, and samples must not use eval, new Function, document.write, or innerHTML."
fi

for css_compiler_term in \
  'TypeScript/CSS/manifest.ts|export function cssTargetPaths' \
  'TypeScript/CSS/manifest.ts|export function cssCompilerSourceModules' \
  'TypeScript/CSS/index.ts|sourceModules: cssCompilerSourceModules()' \
  'TypeScript/CSS/index.ts|targets: cssTargetPaths()' \
  'TypeScript/CSS/emit.ts|function assertCssFirstLine'; do
  file=${css_compiler_term%%|*}
  text=${css_compiler_term#*|}
  require_text "$file" "$text" "CSS compiler registry"
done

for javascript_integrity_term in \
  'TypeScript/JavaScript/manifest.ts|export const GENERATED_JAVASCRIPT_TARGETS' \
  'TypeScript/JavaScript/index.ts|export function getGeneratedJavaScriptCompilerManifest' \
  'TypeScript/JavaScript/index.ts|check-generated-js' \
  'TypeScript/Tests/javascript-contracts.test.ts|generated JavaScript files keep recorded integrity'; do
  file=${javascript_integrity_term%%|*}
  text=${javascript_integrity_term#*|}
  require_text "$file" "$text" "Generated JavaScript integrity contract"
done

if command -v ruby >/dev/null 2>&1; then
  ROOT="$ROOT" ruby - <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
contract_manifest = JSON.parse(File.read(File.join(root, "Tools/check/adlaire-design-contracts.json")))
typescript_sources_by_group = contract_manifest.fetch("repositoryInventory").fetch("typescriptSources")
expected_ts_sources = typescript_sources_by_group.values.flatten.uniq.sort

token_source = File.read(File.join(root, "TypeScript/CSS/tokens.ts"))
expected_token_categories = contract_manifest.fetch("tokenCategories")

token_outputs = token_source.scan(/\{\s*path:\s*"(Tokens\/[^"]+\.css)",\s*category:\s*"([^"]+)",\s*css:\s*`(.*?)`\s*,?\s*\}/m)
source_token_files = token_outputs.map { |output, _category, _css| output }.sort
actual_token_files = Dir.chdir(root) { Dir.glob("Tokens/*.css").sort }
token_file_delta = (source_token_files - actual_token_files) + (actual_token_files - source_token_files)
abort("[Token inventory] source/output file list mismatch: #{token_file_delta.join(", ")}") unless source_token_files == actual_token_files
abort("[Token category boundary] token source/output file list must match category map") unless source_token_files == expected_token_categories.keys.sort

token_outputs.each do |output, category, css|
  expected_category = expected_token_categories.fetch(output)
  abort("[Token category boundary] #{output} uses category #{category}, expected #{expected_category}") unless category == expected_category
  generated = File.read(File.join(root, output))
  abort("[Generated token CSS] differs from source: TypeScript/CSS/tokens.ts -> #{output}") unless css == generated
end

manifest = File.read(File.join(root, "TypeScript/CSS/manifest.ts"))
required_block = manifest.match(/export const CSS_COMPILER_REQUIRED_FILES: readonly string\[\] = \[(.*?)\] as const;/m)
abort("[CSS compiler registry] missing CSS_COMPILER_REQUIRED_FILES in TypeScript/CSS/manifest.ts") unless required_block
required_files = required_block[1].scan(/"([^"]+)"/).flatten.sort

def css_target_entries(manifest)
  targets_block = manifest.match(/export const CSS_TARGETS: readonly CssTarget\[\] = \[(.*?)\] as const;/m)
  abort("[CSS compiler registry] missing CSS_TARGETS in TypeScript/CSS/manifest.ts") unless targets_block
  targets_block[1].scan(/\{\s*path: "([^"]+)",\s*kind: "([^"]+)",\s*firstLine: "([^"]+)",\s*sourceModules: \[(.*?)\],\s*migrated: (true|false),?\s*\}/m).map do |path, kind, first_line, modules_text, migrated|
    [path, kind, first_line, modules_text.scan(/"([^"]+)"/).flatten, migrated]
  end
end

target_entries = css_target_entries(manifest)
abort("[CSS compiler registry] missing CSS_TARGETS entries in TypeScript/CSS/manifest.ts") if target_entries.empty?
target_entries.each do |path, _kind, _first_line, modules, _migrated|
  abort("[CSS compiler registry] #{path} sourceModules must not be empty.") if modules.empty?
  module_counts = Hash.new(0)
  modules.each { |source| module_counts[source] += 1 }
  duplicate_modules = module_counts.select { |_source, count| count > 1 }.keys
  abort("[CSS compiler registry] #{path} sourceModules has duplicates: #{duplicate_modules.join(", ")}") unless duplicate_modules.empty?
  invalid_modules = modules.reject { |source| source.end_with?(".ts") }
  abort("[CSS compiler registry] #{path} sourceModules must be TypeScript files: #{invalid_modules.join(", ")}") unless invalid_modules.empty?
end

expected_css_targets = contract_manifest.fetch("generatedCssTargets").map do |target|
  [target.fetch("path"), target.fetch("kind"), target.fetch("firstLine")]
end

actual_css_targets = target_entries.map { |path, kind, first_line, _modules, migrated| [path, kind, first_line, migrated] }
expected_css_targets_with_migration = expected_css_targets.map { |row| row + ["true"] }
unless actual_css_targets == expected_css_targets_with_migration
  actual_paths = actual_css_targets.map(&:first).join(", ")
  abort("[CSS target manifest contract] CSS_TARGETS order or metadata mismatch: #{actual_paths}")
end

expected_css_targets.each do |path, _kind, first_line|
  output_path = File.join(root, path)
  abort("[CSS target manifest contract] missing generated CSS target: #{path}") unless File.file?(output_path)
  actual_first_line = File.open(output_path, &:gets)&.chomp
  abort("[CSS target manifest contract] #{path} first line must be #{first_line}") unless actual_first_line == first_line
end

generated_css_outputs = Dir.chdir(root) do
  (Dir.glob("Tokens/*.css") + Dir.glob("UI/*.css") + Dir.glob("EditorUI/*.css")).sort
end
expected_css_output_set = expected_css_targets.map(&:first).sort
unless generated_css_outputs == expected_css_output_set
  delta = ((expected_css_output_set - generated_css_outputs) + (generated_css_outputs - expected_css_output_set)).join(", ")
  abort("[CSS target manifest contract] generated CSS output set mismatch: #{delta}")
end

css_target_docs = %w[
  README.md
  Docs/Master_Spec
  Docs/Document_Index
  Docs/Component_Contract_Matrix
]
css_target_docs.each do |doc|
  text = File.read(File.join(root, doc))
  abort("[CSS target manifest contract] #{doc} missing contract term") unless text.include?("CSS target manifest contract")
end
master_spec = File.read(File.join(root, "Docs/Master_Spec"))
expected_css_targets.each do |path, _kind, _first_line|
  abort("[CSS target manifest contract] Docs/Master_Spec missing CSS target #{path}") unless master_spec.include?(path)
end

compiler_source_modules = target_entries.flat_map do |_output, _kind, _first_line, modules, _migrated|
  modules.map { |source| "TypeScript/CSS/#{source}" }
end.uniq.sort
missing_required_modules = compiler_source_modules - required_files
abort("[CSS compiler registry] sourceModules missing from CSS_COMPILER_REQUIRED_FILES: #{missing_required_modules.join(", ")}") unless missing_required_modules.empty?

actual_rule_sources = Dir.chdir(root) { Dir.glob("TypeScript/CSS/rules*.ts").sort }
missing_required_rules = actual_rule_sources - required_files
abort("[CSS compiler registry] rules source files missing from CSS_COMPILER_REQUIRED_FILES: #{missing_required_rules.join(", ")}") unless missing_required_rules.empty?
missing_css_required_inventory = required_files - expected_ts_sources
abort("[TypeScript source inventory contract] CSS compiler required files missing from JSON source inventory: #{missing_css_required_inventory.join(", ")}") unless missing_css_required_inventory.empty?

allowed_registry_helpers = [
  "TypeScript/CSS/rules-types.ts",
]
unregistered_rule_sources = actual_rule_sources - compiler_source_modules - allowed_registry_helpers
abort("[CSS compiler registry] rules source files missing from CSS_TARGETS sourceModules: #{unregistered_rule_sources.join(", ")}") unless unregistered_rule_sources.empty?

actual_ts_sources = Dir.chdir(root) { Dir.glob("TypeScript/**/*.ts").sort }
ts_source_delta = (expected_ts_sources - actual_ts_sources) + (actual_ts_sources - expected_ts_sources)
abort("[TypeScript source inventory contract] TypeScript source inventory mismatch: #{ts_source_delta.join(", ")}") unless expected_ts_sources == actual_ts_sources

boundary_docs = %w[
  README.md
  Docs/Master_Spec
  Docs/Document_Index
  Samples/README.md
]
boundary_docs.each do |doc|
  text = File.read(File.join(root, doc))
  abort("[Source/output/sample boundary contract] #{doc} missing contract term") unless text.include?("Source/output/sample boundary contract")
end

# The Docker Deno CSS contract test compares compiled bytes and the independent
# manifest order of leaf modules. Keep filesystem and token checks here.
defined_vars = {}
token_locations = {}
# Strip comments and CSS strings together, preserving line numbers.
def css_code(file)
  File.read(file).gsub(%r{/\*.*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'}m) do |ignored|
    " " + "\n" * ignored.count("\n")
  end
end
variable_reference = /(?<![\w-])(?i:var)\(\s*(--[\w-]+)/
declarations = []
Dir.glob(File.join(root, "Tokens", "*.css")).each do |file|
  # The same token may be overridden inside a different media query.
  scope = []
  css = css_code(file)
  css.scan(/([^{};]+)\{|(\})|(--adlaire-[\w-]+)\s*:\s*([^;}]+)/) do |selector, close, name, value|
    number = Regexp.last_match.pre_match.count("\n") + 1
    if selector
      scope << selector.strip
    elsif close
      scope.pop
    else
      key = [scope.dup, name]
      location = "#{File.basename(file)}:#{number}"
      first = token_locations[key]
      if first || (defined_vars[name] && defined_vars[name] != file)
        abort("[Token inventory] duplicate CSS token #{name} in #{scope.join(" ")} at #{location}, first defined at #{first || defined_vars[name]}")
      end
      token_locations[key] = location
      defined_vars[name] = file
      declarations << [scope.dup, name, value.scan(variable_reference).flatten]
    end
  end
end
allowed_component_vars = {
  "--adlaire-progress-value" => true,
  "--adlaire-range-value" => true,
  "--adlaire-upload-progress" => true,
  "--adlaire-token-swatch-color" => true,
  "--adlaire-preview-compare-position" => true,
  "--adlaire-panel-size" => true,
  "--adlaire-pane-ratio" => true,
}
used_vars = Dir.glob(File.join(root, "{Tokens,UI,EditorUI,Samples/design}", "**", "*.css")).each_with_object({}) do |file, vars|
  css = css_code(file)
  css.scan(variable_reference).flatten.each { |name| vars[name] = true }
end
missing = used_vars.keys.reject { |name| defined_vars[name] || allowed_component_vars[name] }.sort
abort("[Token usage contract] undefined CSS variables: #{missing.join(", ")}") unless missing.empty?

# Split the width axis at every inclusive boundary and inside each interval.
# Motion is independent of width. Apply all matching rules in cascade order.
widths = [0.0]
rules = declarations.map do |scope, name, refs|
  abort("[Token cycle] unsupported token selector #{scope}") unless scope.last == ":root"
  conditions = scope[0...-1].flat_map do |media|
    abort("[Token cycle] unsupported scope #{media}") unless media.start_with?("@media ")
    media.delete_prefix("@media ").split(/\s+and\s+/i).map do |part|
      case part.strip
      when /\A\((min|max)-width:\s*(\d+(?:\.\d+)?)px\)\z/i
        kind, boundary = $1.downcase, $2.to_f
        widths << boundary
        [kind, boundary]
      when /\A\(prefers-reduced-motion:\s*(reduce|no-preference)\)\z/i
        ["motion", $1.downcase]
      else
        abort("[Token cycle] unsupported condition #{part}")
      end
    end
  end
  [conditions, name, refs]
end
points = widths.uniq.sort
samples = points + points.each_cons(2).map { |a,b| (a+b)/2 } + [points.last+1]
samples.product(%w[reduce no-preference]).each do |width, motion|
  graph = {}
  rules.each do |conditions, name, refs|
    matches = conditions.all? do |kind, value|
      case kind
      when "min" then width >= value
      when "max" then width <= value
      when "motion" then motion == value
      end
    end
    graph[name] = refs if matches
  end
  scope = ["#{width}px", motion]
  checked = {}
  stack = []
  visit = lambda do |name|
    next if checked[name] || !graph.key?(name)
    if (start = stack.index(name))
      cycle = stack.drop(start) + [name]
      abort("[Token cycle] #{scope.join(" ")}: #{cycle.join(" -> ")}")
    end
    stack << name
    graph.fetch(name).each { |dependency| visit.call(dependency) }
    stack.pop
    checked[name] = true
  end
  graph.each_key { |name| visit.call(name) }
end

generated_css = Dir.glob(File.join(root, "{UI,EditorUI}", "**", "*.css")).map { |file| File.read(file) }.join("\n")
required_token_families = {
  "spacing" => "--adlaire-space-",
  "layout" => "--adlaire-layout-",
  "surface" => "--adlaire-surface-",
  "semantic" => "--adlaire-semantic-",
  "radius" => "--adlaire-radius-",
  "shadow" => "--adlaire-shadow-",
  "motion" => "--adlaire-motion-",
  "transition" => "--adlaire-transition-",
}
missing_families = required_token_families.reject { |_family, prefix| generated_css.include?(prefix) }.keys
abort("[Token family usage discipline] generated UI CSS missing token families: #{missing_families.join(", ")}") unless missing_families.empty?
RUBY
fi

. "$TOOL_DIR/check-assets.sh"
verify_typography --self-test

require_path "Samples/sample-current.png"

check_repository_links() (
  # Exercise the same temporary directory creation used for release snapshots.
  mkdir "$TMP_DIR/path check"
  for suffix in '' / /// /./; do
    path=$(make_check_directory "$TMP_DIR/path check$suffix")
    set -- "$@" "$path"
  done
  ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby - "$@" <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))

def repository_file(root, directory, relative)
  full = File.expand_path(relative, directory)
  full if full.start_with?(root + File::SEPARATOR) && File.file?(full)
end

# QA06: a sibling whose name starts with "snapshot" is still outside the tree.
ARGV.each do |parent|
  tree = File.join(parent, "snapshot")
  Dir.mkdir(tree)
  File.write(File.join(tree, "present"), "")
  File.write(File.join(parent, "snapshot-other"), "")
  {"Samples/design" => "../../", "Docs" => "../"}.each do |directory, prefix|
    base = File.join(tree, directory)
    {"present" => File.join(tree, "present"), "missing" => nil, "../snapshot-other" => nil}.each do |name, expected|
      actual = repository_file(tree, base, prefix + name)
      abort("[QA06] #{base}/#{prefix}#{name}: expected #{expected.inspect}, got #{actual.inspect}") unless actual == expected
    end
  end
end

def repository_paths_for_sample_hrefs(root, sample_dir, hrefs, label)
  hrefs.map do |relative|
    resolved = repository_file(root, sample_dir, relative)
    abort("[Sample asset/load contract] sample #{label} reference missing repository file: #{relative}") unless resolved
    resolved.delete_prefix(root + File::SEPARATOR)
  end
end

sample_load_order = manifest.fetch("repositoryInventory").fetch("sampleLoadOrder")
sample = File.join(root, "Samples/design/index.html")
html = File.read(sample)
sample_dir = File.dirname(sample)
images = html.scan(/<img\b[^>]*?\ssrc=["']([^"']+)["']/i).flatten
repository_paths_for_sample_hrefs(root, sample_dir, images, "image")
expected_styles = sample_load_order.fetch("stylesheets")
expected_scripts = sample_load_order.fetch("scripts")

style_hrefs = html.scan(/<link rel="stylesheet" href="([^"]+)">/).flatten
styles = repository_paths_for_sample_hrefs(root, sample_dir, style_hrefs, "stylesheet")
abort("[Sample asset/load contract] Samples/design/index.html stylesheet order mismatch: #{styles.join(", ")}") unless styles == expected_styles

scripts = html.scan(/<script src="([^"]+)"([^>]*)><\/script>/)
script_hrefs = scripts.map(&:first)
script_sources = repository_paths_for_sample_hrefs(root, sample_dir, script_hrefs, "script")
abort("[Sample asset/load contract] Samples/design/index.html script order mismatch: #{script_sources.join(", ")}") unless script_sources == expected_scripts
missing_defer = scripts.reject { |_source, attributes| attributes.include?("defer") }.map(&:first)
abort("[Sample asset/load contract] sample scripts must all use defer: #{missing_defer.join(", ")}") unless missing_defer.empty?

governance = manifest.fetch("documentationGovernance")
terms = governance.fetch("requiredTerms")
owners = governance.fetch("termOwners")
unknown = owners.keys - terms
abort("[Documentation governance] unknown terms: #{unknown.join(", ")}") unless unknown.empty?
docs = {}
paths = ["README.md", "Samples/README.md", "Brand/README.md"] + manifest.fetch("repositoryInventory").fetch("documents")
paths.each do |path|
  docs[path] = File.read(File.join(root, path), encoding: "UTF-8")
end
count = manifest.fetch("assetInventory").fetch("iconCount").to_s
%w[Docs/Master_Spec Docs/Document_Index Samples/README.md].each do |path|
  totals = docs.fetch(path).scan(/(?:official ([\d,]+) SVG icons|公式 SVG アイコン ([\d,]+) 件)/i).flatten.compact.map { |n| n.delete(",") }.uniq
  abort("[Icon inventory] #{path} incorrect official SVG count") unless totals == [count]
end
sample = html.gsub(/<!--.*?-->/m, "")
# Only class selector tokens in the owner's distributed CSS count.
require "digest"
def selector_classes(root, folder)
  Dir.glob(File.join(root, folder, "*.css")).flat_map do |file|
    css = File.read(file).gsub(%r{/\*.*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'}m, " ")
    css.scan(/([^{}]+)\{/).flatten.flat_map do |selector|
      next [] if selector.strip.start_with?("@")
      selector.gsub(/\[[^\]]*\]/, " ").scan(/\.(adlaire-[\w-]+)(?![\w\\-]|[^\x00-\x7f])/).flatten
    end
  end.uniq
end
selectors = %w[UI EditorUI].map { |folder| [folder, selector_classes(root, folder)] }.to_h
classes = sample.scan(/\sclass=["']([^"']+)["']/).flatten.flat_map(&:split).uniq
%w[Generic_Component Admin_UI WYSIWYG_Editor_UI].each do |family|
  path = "Docs/#{family}_Catalog"
  catalog = docs.fetch(path)
  required = catalog.scan(/^- `\.(adlaire-[\w-]+)`$/).flatten
  folder = family == "WYSIWYG_Editor_UI" ? "EditorUI" : "UI"
  duplicates = required.group_by(&:itself).select { |_, names| names.size > 1 }.keys
  missing = required - selectors.fetch(folder)
  expected = manifest.fetch("contractCoverage").fetch("catalogClassHashes").fetch(family)
  if required.empty? || !duplicates.empty? || !missing.empty? ||
      Digest::SHA256.hexdigest(required.join("\n")) != expected
    abort("[Catalog coverage] #{path} inventory differs, duplicates=#{duplicates}, missing from #{folder} CSS=#{missing}")
  end
  coverage = catalog[/^## サンプルの掲載範囲\n(.*?)(?=^## |\z)/m, 1]
  abort("[Catalog coverage] #{path} missing sample coverage") unless coverage
  exceptions = coverage.scan(/`\.(adlaire-[\w-]+)`/).flatten
  absent = required - classes
  unless absent.sort == exceptions.sort
    abort("[Catalog coverage] #{path} missing explanations: #{absent - exceptions}, stale entries: #{exceptions - absent}")
  end
end
terms.each do |term|
  paths_for_term = owners.fetch(term, ["Docs/Master_Spec"])
  unless paths_for_term.is_a?(Array) && !paths_for_term.empty? && paths_for_term.uniq == paths_for_term
    abort("[Documentation governance] invalid owners for #{term}")
  end
  paths_for_term.each do |path|
    abort("[Documentation governance] #{path} missing #{term}") unless docs[path]&.include?(term)
  end
end

# One visible source for link destinations, headings, tables and shell commands.
require "uri"
def markdown_body(text)
  fence = nil
  text.lines.map do |line|
    if fence
      fence = nil if line.match?(/^ {0,3}#{Regexp.escape(fence)}#{Regexp.escape(fence[0])}*\s*$/)
      "\n"
    elsif (marker = line[/^ {0,3}(\x60{3,}|~{3,})/, 1])
      fence = marker
      "\n"
    elsif line.match?(/^(?:    |\t)/)
      "\n"
    else
      line
    end
  end.join
end

def document_anchors(text)
  ids = {}
  text.scan(/^ {0,3}[#]{1,6}[ \t]+(.+)$/).flatten.each do |heading|
    label = heading.gsub(/\[([^\]]*)\]\([^)]+\)/, '\1').gsub(/<[^>]+>/, "")
    slug = label.strip.downcase.gsub(/[^\p{L}\p{M}\p{N}_ -]/, "").tr(" ", "-")
    id = slug
    suffix = 0
    while ids.key?(id)
      suffix += 1
      id = "#{slug}-#{suffix}"
    end
    ids[id] = true
  end
  text = without_code(text)
  text.scan(/<[a-z][^>]*\sid=["']([^"']+)["']/i).flatten.each { |id| ids[id] = true }
  text.scan(/<a\b[^>]*\sname=["']([^"']+)["']/i).flatten.each { |id| ids[id] = true }
  ids
end

def without_code(text)
  text.gsub(/(\x60+)([^\n]*?)\1/, "")
end

def references(path, text)
  destinations = {}
  label = ->(value) { value.downcase.strip.gsub(/\s+/, " ") }
  target = /(?:<([^>\n]+)>|([^\s<>()]+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?/
  body = text.gsub(/^ {0,3}\[([^\]\n]+)\]:[ \t]*#{target}[ \t]*$/) do
    url = $2 || $3
    name = label.call($1)
    abort("[Documentation reference] #{path} duplicate #{name}") if destinations.key?(name)
    destinations[name] = url
    ""
  end
  found = []
  body.each_line.with_index(1) do |line, number|
    rest = line.gsub(/(?<!\\)(!?)\[([^\]\n]*)\]\([ \t]*#{target}[ \t]*\)/) do
      found << [$1, $3 || $4, number]
      ""
    end
    rest = rest.gsub(/(?<!\\)(!?)\[([^\]\n]+)\]\[([^\]\n]*)\]/) do
      image, key = $1, label.call($3.empty? ? $2 : $3)
      abort("[Documentation reference] #{path}:#{number} unknown #{key}") unless destinations.key?(key)
      found << [image, destinations[key], number]
      ""
    end
    if rest.match?(/(?<!\\)\[[^\]\n]*\](?:\(|\[)|^ {0,3}\[[^\]]+\]:/)
      abort("[Documentation syntax] #{path}:#{number} unsupported link: #{line.strip}")
    end
    rest.scan(/(?<!\\)(!?)\[([^\]\n]+)\]/).each do |image, key|
      dest = destinations[label.call(key)]
      found << [image, dest, number] if dest
    end
  end
  found
end

def without_comments(text)
  text.gsub(/<!--.*?(?:-->|\z)/m) { |c| "\n" * c.count("\n") }
end

links = {}
rendered = docs.transform_values { |text| without_comments(text) }
visible = rendered.transform_values { |text| markdown_body(text) }

# Q12: check both published lists against the contract, independently of the run.
viewports = manifest.fetch("contractCoverage").fetch("browserViewports")
widths = viewports.fetch("widths")
approved_widths = [320, 321, 360, 375, 480, 481, 768, 769, 1024, 1440]
abort("[V07] expected #{approved_widths.inspect} with reduced=768 forced=1024, got #{viewports.inspect}") unless
  widths.eql?(approved_widths) && viewports.values_at("reducedMotionWidth", "forcedColorsWidth").eql?([768,1024])
unless widths.is_a?(Array) && widths.size == 10 && widths.all? { |w| w.is_a?(Integer) && w.positive? } &&
    widths.uniq == widths
  abort("[Browser widths] expected ten distinct positive integers, got #{widths.inspect}")
end
guide = visible.fetch("Samples/README.md")[/^## ブラウザ回帰検査\n(.*?)(?=^## |\z)/m, 1]
catalog = visible.fetch("Docs/Generic_Component_Catalog")[/^### 進捗と入力の表示\n(.*?)(?=^[#]{1,3} |\z)/m, 1]
{"Samples/README.md" => guide, "Docs/Generic_Component_Catalog" => catalog}.each do |path, section|
  lists = section.to_s.scan(/^画面幅 ([0-9・]+) px/).flatten
  abort("[Browser widths] #{path} expected #{widths.join("・")}, got #{lists.inspect}") unless lists == [widths.join("・")]
  abort("[Browser widths] #{path} missing standard and enlarged text") unless section.include?("標準文字とルート文字サイズ 200%")
end
abort("[Browser widths] Samples/README.md incorrect width count") unless guide.include?("全#{widths.size}幅")
modes = {"reduced-motion" => viewports.fetch("reducedMotionWidth"), "forced-colors" => viewports.fetch("forcedColorsWidth")}
unless modes.values.uniq.size == modes.size && (modes.values - widths).empty?
  abort("[Browser widths] display conditions must refer to distinct scheduled widths: #{modes.inspect}")
end
settings = guide.scan(/(\d+) px だけで \x60(reduced-motion|forced-colors)=true\x60/)
unless settings.sort == modes.map { |name, width| [width.to_s, name] }.sort &&
    guide.include?("それ以外の幅では両方とも \x60false\x60")
  abort("[Browser widths] Samples/README.md expected #{modes.inspect}, got #{settings.inspect}")
end

# D08: compare the published conditions with the contract, never with the
# sample's measured output. Only count rows in the visible D08 section.
procedure = manifest.fetch("visualBaseline").fetch("procedure")
width, height = procedure.values_at("viewportWidth", "viewportHeight")
abort("[D08] expected one scheduled reference viewport") unless
  width.is_a?(Integer) && height.is_a?(Integer) && widths.count(width) == 1
section = visible.fetch("Samples/README.md")[/^### 基準画像の比較と判定\n(.*?)(?=^[#]{1,3} |\z)/m, 1].to_s
abort("[D08] expected one comparison procedure and manual review instructions") unless
  section.scan(/^\| D08 \|/).size == 1 && section.include?("目視判定を保留") &&
  section.include?("保存画像と契約の照合値を維持") && guide.include?("(#基準画像の比較と判定)") &&
  %w[visual-file-ok visual-display comparison=manual].all? { |term| guide.include?(term) }
def require_d08_row(section, label, *terms)
  rows = section.scan(/^\| #{Regexp.escape(label)} \| ([^|\n]+) \|$/).flatten
  abort("[V06 D08] #{label}: expected one row, got #{rows.size}") unless rows.size == 1
  missing = terms.reject { |term| rows.first.include?(term) }
  abort("[V06 D08] #{label} missing #{missing.inspect}, got #{rows.first.inspect}") unless missing.empty?
end
require_d08_row(section, "表示領域と実効幅", "表示領域は #{width} × #{height} CSS px", "実効幅は 0 より大きく表示領域の幅以下で、両者の差をスクロールバーの幅として記録する。")
require_d08_row(section, "倍率", "デバイス倍率", "visualViewport.scale", "いずれも 1。")
require_d08_row(section, "初期位置と読み込み", "`scrollY` が 0）", "表示中のモーダルは 0 件。", "指定フォントの一覧",
  "フォントと初期表示画像の読み込みが完了している。", "読み込み失敗は 0 件。")
require_d08_row(section, "静的なパネル", "data-sample-dialog", "data-sample-drawer", "が各 1 件あり、両方が表示されている。", 'どちらも `role="dialog"`、`aria-modal="false"` である。')
require_d08_row(section, "通知", ".sample-overlay-stack", "合計 3 件あり、すべて表示されている。", ".adlaire-feedback-stack",
  "成功、警告の順で各 1 件", "その後の待機列（`.adlaire-toast-queue`）内に 1 件ある。")
require_d08_row(section, "上部の配置", "0 ＜ 冒頭の背景下端 ≦ 上部ナビの上端 ≦ 製品紹介の上端を満たす。")
# Test each decision in its own instruction, ignoring incidental occurrences elsewhere.
manual = section.split("**同条件での目視比較**", -1)
abort("[V06] expected one D08 manual procedure") unless manual.length == 2
[
  ["1", "実際に使用したフォント", "撮影範囲（CSS px）", "ページ倍率はブラウザで 100% に設定し、表示領域の倍率とは別に確認する。"],
  ["2", "縦横別に割り、実効倍率を確認する。"],
  ["3", "すべての差を意図した変更として説明できる場合に合格とする。", "意図しない差が確認できた場合は不合格とする。", "撮影条件や差の理由を確認できない場合は目視判定を保留する。"]
].each do |num, *terms|
  lines = manual.last.lines.grep(/^#{num}\. /)
  abort("[V06] D08 step #{num} expected #{terms.inspect}, got #{lines.inspect}") unless
    lines.size == 1 && terms.all? { |term| lines.first.scan(term).size == 1 }
end
abort("[V06] missing baseline preservation condition") unless
  manual.last.include?("不合格または保留の場合は保存画像と契約の照合値を維持する。")
panel = {"role" => "dialog", "ariaModal" => "false", "visible" => true}
expected = {
  "deviceScale" => 1, "zoom" => 1, "scrollY" => 0, "fonts" => "loaded",
  "pendingImages" => 0, "brokenImages" => 0, "modals" => 0,
  "dialog" => [panel.merge("component" => "adlaire-dialog")],
  "drawer" => [panel.merge("component" => "adlaire-drawer")],
  "feedbackInOrder" => true,
  "notifications" => [
    {"container" => "adlaire-feedback-stack", "variant" => "success", "visible" => true},
    {"container" => "adlaire-feedback-stack", "variant" => "warning", "visible" => true},
    {"container" => "adlaire-toast-queue", "variant" => "default", "visible" => true}
  ]
}
state = procedure.fetch("initialState")
abort("[D08] invalid initialState") unless state.is_a?(Hash)
drift = (state.keys | expected.keys).reject do |field|
  state.key?(field) && expected.key?(field) && state[field].eql?(expected[field])
end
abort("[D08] initialState differs from the published conditions: #{drift.inspect}") unless drift.empty?

anchors = visible.transform_values { |text| document_anchors(text) }
visible.each do |path, body|
  text = without_code(body)
  marker = /(?:\bTODO\b|\bFIXME\b|未完了タスク|^\s*(?:[-*+]\s+)?(?:\[[ xX]\]\s*)?(?:未修正|保留)(?=\s|[：:]|$))/
  task = /^\s*[-*+]\s+\[ \]\s+.*(?:修正する|実装する|改修する|対応する|を追加する|\b(?:fix|implement|refactor)\b)/i
  if (line = text.lines.find { |item| item.match?(marker) || item.match?(task) })
    abort("[Documentation governance] #{path} unresolved task marker: #{line.strip}")
  end
  links[path] = references(path, text).map do |image, url, number|
    next if url.start_with?("https://", "http://")
    file, fragment = url.split("#", 2)
    file = file.empty? ? File.basename(path) : URI::DEFAULT_PARSER.unescape(file)
    full = repository_file(root, File.dirname(File.join(root, path)), file)
    abort("[Documentation link] #{path}:#{number} has invalid destination: #{url}") unless full
    destination = full.delete_prefix(root + "/")
    if fragment && !fragment.empty?
      anchors[destination] ||= document_anchors(markdown_body(without_comments(File.read(full))))
      unless anchors[destination].key?(URI::DEFAULT_PARSER.unescape(fragment))
        abort("[Documentation anchor] #{path}:#{number} has invalid destination: #{url}")
      end
    end
    destination if image.empty? && !url.start_with?("#")
  end.compact.uniq
end
guides = %w[Docs/README.ja.md Docs/README.en.md]
missing = (guides + ["LICENSE"]) - links.fetch("README.md")
abort("[Language gateway] missing links: #{missing.join(", ")}") unless missing.empty?
commands = [["generate.sh"], %w[check-adlaire-design.sh check-browser.sh], ["check-adlaire-design.sh --release-check"]]
expected_pairs = manifest.fetch("generatedJavaScriptPairs").map { |pair| pair.values_at("source", "generated") }
(["README.md"] + guides).each do |path|
  pairs = visible.fetch(path).scan(/^\| `(TypeScript\/[^ `]+\.ts)` \| `([^ `]+\.js)` \|$/)
  abort("[Reader guide] #{path} JavaScript source/output pairs differ") unless pairs == expected_pairs
end
# QA07: separate meaning from link and command order. Match complete
# instructions so negation before or after an isolated keyword cannot pass.
def guide_rules(japanese)
  if japanese
    [
      /(?:^|。)正本を変更した(?:場合に限り|ときだけ)、最初に生成処理を実行し、CSS・JavaScript・検査用 JSON の差分を確認します。/,
      /^作業ブランチ(?:で|上で)通常検査とブラウザ検査を実行します。/,
      /。マージ(?:後|した後)はリモートの作業ブランチの自動削除を確認し、ローカルの \x60main\x60 を同期します。/,
      /ホストの Deno、Node\.js、npm 互換パッケージ、外部フレームワーク、CSS プリプロセッサ、外部ビルド設定は(?:使用しません|使いません)。/,
      /開発・ビルド・生成・検査の構造化設定は JSON に統一し、YAML を(?:使いません|使用しません)。/,
      /、検査失敗と既知の未解決不具合がどちらも(?:ゼロ|0)であることを確認します。/,
      /。外部照合や目視の根拠が不足する場合は配布判定を保留します。/,
      /。意図した表示変更がある場合だけ、対応するソースや仕様と同じレビューで画像を更新します。/
    ]
  else
    [
      /(?:^|\. )(?:Only regenerate after changing sources|Regenerate only after changing sources)\./i,
      /^Run both checks on the (?:work|working) branch\./i,
      /\. After (?:merging|the merge), verify remote branch deletion, synchronize local \x60main\x60 and remove only the matching merged branch\./i,
      /\. Host Deno, Node\.js, npm packages, external frameworks, CSS preprocessors and external build configurations are (?:prohibited|forbidden)\./i,
      /\. Use JSON for development, build, generation and validation settings\. YAML is (?:excluded from|prohibited in) those settings\./i,
      /\) require (?:zero|0) known check failures and (?:zero|0) unresolved bugs\./i,
      /\. Keep the release decision pending if external or visual evidence is missing\./i,
      /\. Update it only for intentional visual changes, in the same review as the corresponding source or specification\./i
    ]
  end
end

guides.each do |path|
  missing = (guides - [path] + %w[README.md LICENSE Docs/Document_Index Docs/Master_Spec Docs/Editor_Master_Spec Samples/README.md]) - links.fetch(path)
  abort("[Reader guide] #{path} missing links: #{missing.join(", ")}") unless missing.empty?
  guide = rendered.fetch(path)
  rules = guide_rules(path.end_with?(".ja.md"))
  conditions = rules.take(3)
  %w[dependencies settings zero pending screenshot].zip(rules.drop(3)).each do |label, rule|
    matches = visible.fetch(path).scan(rule)
    abort("[QA07] #{path} #{label}: expected one #{rule.inspect}, got #{matches.size}") unless matches.size == 1
  end
  actual = []
  guide.scan(/^(\x60{3,}|~{3,})(?:sh|bash|shell)[ \t]*\n(.*?)^\1[ \t]*$/m) do |_, block|
    previous = Regexp.last_match.pre_match.rstrip.split(/\n[ \t]*\n/).last.to_s
    unless conditions[actual.size] && previous.scan(conditions[actual.size]).size == 1
      abort("[Reader guide] #{path} incorrect condition for shell block #{actual.size + 1}")
    end
    actual << block.lines.map(&:strip).reject { |line| line.empty? || line.start_with?("#") }.map do |line|
      abort("[Reader guide] #{path} unexpected shell command: #{line}") unless line.start_with?("sh Tools/check/")
      line.delete_prefix("sh Tools/check/")
    end
  end
  abort("[Reader guide] #{path} check commands differ: #{actual.inspect}") unless actual == commands
  icon_count = path.end_with?(".ja.md") ? /公式 SVG アイコン ([\d,]+) 個/ : /([\d,]+) official SVG icons/
  abort("[Reader guide] #{path} incorrect SVG count") unless guide.scan(icon_count).flatten.map { |n| n.delete(",") } == [count]
end
unless guides.map { |path| (links.fetch(path) - guides).sort }.uniq.length == 1
  abort("[Reader guide] English and Japanese guides must link to the same repository files")
end
RUBY
)
check_repository_links

if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
DOCKER_BIN=$(command -v "$DOCKER_BIN" 2>/dev/null || true)
if [ ! -f "$DOCKER_BIN" ] || [ ! -x "$DOCKER_BIN" ]; then
  fail "Deno validation" "Docker executable unavailable. $DENO_REQUIRED_FAILURE_MESSAGE"
fi
DOCKER_BIN_DIR=$(dirname "$DOCKER_BIN")
DOCKER_PATH="$DOCKER_BIN_DIR:$PATH"

check_generation_state
# The single offline container shares the compiler cache across checks.
if ! PATH="$DOCKER_PATH" "$DOCKER_BIN" run --rm --network none -v "$ROOT:/workspace:ro" -w /workspace \
  -e DENO_FORMAT_TARGETS="$DENO_FORMAT_TARGETS" -e DENO_TYPECHECK_TARGETS="$DENO_TYPECHECK_TARGETS" \
  -e DENO_TEST_TARGETS="$DENO_TEST_TARGETS" --entrypoint sh "$DENO_DOCKER_REFERENCE" -ec '
    validate_stage() {
      stage=$1
      shift
      deno "$@" || {
        result=$?
        echo "[QA08] $stage expected exit 0, got $result" >&2
        exit "$result"
      }
    }
    validate_stage runtime --version
    validate_stage format fmt --check $DENO_FORMAT_TARGETS
    validate_stage lint lint TypeScript
    validate_stage types check --no-npm $DENO_TYPECHECK_TARGETS
    validate_stage css run --allow-read TypeScript/CSS/index.ts check-generated-css
    validate_stage javascript run --allow-read TypeScript/JavaScript/index.ts check-generated-js
    validate_stage parity run --no-npm --allow-read --allow-run=deno TypeScript/JavaScript/generate.ts check-js
    validate_stage tests test --no-npm --allow-read --allow-write=/tmp --allow-run=deno $DENO_TEST_TARGETS
  '; then
  fail "Deno validation" "$DENO_REQUIRED_FAILURE_MESSAGE $DENO_BUG_FIX_ZERO_PRINCIPLE"
fi

check_release_remote() {
  # Resolve URL rewriting and push URLs without logging credentials.
  for remote in backup origin; do
    for option in "" "--push"; do
      url=$(git -C "$SOURCE_ROOT" remote get-url $option --all "$remote") ||
        fail "Release readiness" "missing remote $remote"
      case "${url%.git}" in
        https://github.com/fqwink/Adlaire-Design-System|git@github.com:fqwink/Adlaire-Design-System|ssh://git@github.com/fqwink/Adlaire-Design-System) ;;
        *) fail "Release readiness" "unexpected $remote endpoint ($option)" ;;
      esac
    done
  done
  # A partial fetch could also hide merged branches from the stale branch check.
  rules=$(git -C "$SOURCE_ROOT" config --get-all remote.backup.fetch) ||
    fail "Release readiness" "missing backup fetch rule"
  case "$rules" in
    '+refs/heads/*:refs/remotes/backup/*'|'refs/heads/*:refs/remotes/backup/*') ;;
    *) fail "Release readiness" "expected complete backup branch mapping without exclusions" ;;
  esac
}

check_release_repository() {
  check_release_remote
  check_local_artifacts "$SOURCE_ROOT"
  if ! git -C "$SOURCE_ROOT" fetch backup --prune; then
    fail "Release readiness" "git fetch backup --prune failed; release readiness cannot be claimed until backup/main is refreshed."
  fi
  fetched=$(git -C "$SOURCE_ROOT" rev-parse --git-path FETCH_HEAD)
  case "$fetched" in /*) ;; *) fetched="$SOURCE_ROOT/$fetched" ;; esac
  main_sha=$(awk -F '\t' '$3 ~ /^branch \047main\047 of / {print $1}' "$fetched")
  [ "$main_sha" = "$RELEASE_SHA" ] &&
    [ "$main_sha" = "$(git -C "$SOURCE_ROOT" rev-parse refs/remotes/backup/main)" ] ||
    fail "Release readiness" "freshly fetched main differs from release or backup/main"
  require_local_git_config "fetch.prune" "true"
  require_local_git_config "pull.ff" "only"
  require_local_git_config "remote.pushDefault" "backup"
  require_local_git_config "push.default" "current"
  require_local_git_config "push.autoSetupRemote" "true"
  require_local_git_config "branch.main.remote" "backup"
  require_local_git_config "branch.main.merge" "refs/heads/main"
  [ "$(git -C "$SOURCE_ROOT" rev-parse HEAD)" = "$RELEASE_SHA" ] ||
    fail "Release readiness" "HEAD changed during validation."
  git -C "$SOURCE_ROOT" diff --check
  git -C "$SOURCE_ROOT" status --porcelain --untracked-files=all >"$TMP_DIR/git-worktree-status"
  if [ -s "$TMP_DIR/git-worktree-status" ]; then
    echo "[Release readiness] release check requires a clean git worktree:" >&2
    cat "$TMP_DIR/git-worktree-status" >&2
    exit 1
  fi
  current_branch="$(git -C "$SOURCE_ROOT" symbolic-ref --quiet --short HEAD || printf '%s' HEAD)"
  if [ "$current_branch" != "main" ]; then
    fail "Release readiness" "release check must run on local main; current branch is $current_branch."
  fi
  if ! git -C "$SOURCE_ROOT" rev-parse --verify backup/main >/dev/null 2>&1; then
    fail "Release readiness" "release check requires backup/main."
  fi
  if ! git -C "$SOURCE_ROOT" rev-parse --verify main >/dev/null 2>&1; then
    fail "Release readiness" "release check requires local main."
  fi
  if [ "$(git -C "$SOURCE_ROOT" rev-parse refs/heads/main)" != "$RELEASE_SHA" ] ||
     [ "$(git -C "$SOURCE_ROOT" rev-parse refs/remotes/backup/main)" != "$RELEASE_SHA" ] ||
     [ "$(git -C "$SOURCE_ROOT" rev-parse --symbolic-full-name 'main@{upstream}')" != "refs/remotes/backup/main" ]; then
    fail "Release readiness" "release check requires local main to match backup/main."
  fi
  git -C "$SOURCE_ROOT" status --ignored --short >"$TMP_DIR/git-ignored-status"
  grep -E '^!! ' "$TMP_DIR/git-ignored-status" | sed 's/^!! //' >"$TMP_DIR/ignored-artifacts" || true
  grep -v -E '^\.DS_Store$|^Work/$' "$TMP_DIR/ignored-artifacts" >"$TMP_DIR/unexpected-ignored-artifacts" || true
  if [ -s "$TMP_DIR/unexpected-ignored-artifacts" ]; then
    echo "[Ignored local artifact policy] release check found unexpected ignored artifacts:" >&2
    cat "$TMP_DIR/unexpected-ignored-artifacts" >&2
    exit 1
  fi
  git -C "$SOURCE_ROOT" for-each-ref --merged=backup/main --format='%(refname:short)' refs/heads >"$TMP_DIR/merged-local-branches"
  grep -v -E '^main$' "$TMP_DIR/merged-local-branches" >"$TMP_DIR/stale-local-branches" || true
  if [ -s "$TMP_DIR/stale-local-branches" ]; then
    echo "[Release readiness] release check found stale merged local branches:" >&2
    cat "$TMP_DIR/stale-local-branches" >&2
    exit 1
  fi
  git -C "$SOURCE_ROOT" for-each-ref --merged=backup/main --format='%(refname:short)' refs/remotes/backup >"$TMP_DIR/merged-backup-branches"
  grep -v -E '^backup$|^backup/(HEAD|main)$' "$TMP_DIR/merged-backup-branches" >"$TMP_DIR/stale-backup-branches" || true
  if [ -s "$TMP_DIR/stale-backup-branches" ]; then
    echo "[Release readiness] release check found stale merged backup remote-tracking branches:" >&2
    cat "$TMP_DIR/stale-backup-branches" >&2
    exit 1
  fi
}

if [ -n "$typography_evidence" ]; then
  check_release_repository
  check_generation_state
  for run in "$@"; do
    verify_typography "$run" "$RELEASE_SHA" "$initial_state" >> "$TMP_DIR/runs-before"
  done
  if [ "$#" -eq 3 ]; then
    verify_typography --runs "$(sed -n '1p' "$TMP_DIR/runs-before")" \
      "$(sed -n '2p' "$TMP_DIR/runs-before")" "$(sed -n '3p' "$TMP_DIR/runs-before")"
  fi
  browser_result=0
  while read -r folder rest; do
    sh "$TOOL_DIR/check-browser.sh" --typography "$folder" </dev/null || browser_result=$?
  done < "$TMP_DIR/runs-before"
  check_release_repository
  for run in "$@"; do
    verify_typography "$run" "$RELEASE_SHA" "$initial_state" >> "$TMP_DIR/runs-after"
  done
  cmp -s "$TMP_DIR/runs-before" "$TMP_DIR/runs-after" || fail "TF04" "evidence changed during browser check"
  check_generation_state
  [ "$browser_result" -eq 0 ] || exit "$browser_result"
  echo "TF01〜TF19 の記録形式と参照を照合。証拠の内容と正式配布の判断は別途確認してください。"
  exit 0
fi

if [ "$RUN_RELEASE_CHECK" -eq 1 ]; then
  normal=合格
  sync_status=失敗
  check_release_repository
  sync_status=開始時一致
  echo "[Release readiness] $RELEASE_SHA normal checks passed"
  browser_status=失敗
  if ! DOCKER_BIN="$DOCKER_BIN" sh "$TOOL_DIR/check-browser.sh"; then
    fail "Release readiness" "$RELEASE_SHA browser checks failed"
  fi
  browser_status=合格
  sync_status=終了時の再確認に失敗
  check_release_repository
  sync_status=開始時と終了時に一致
  echo "[Release readiness] $RELEASE_SHA browser checks passed. Record known bugs and untested environments before release."
  check_generation_state
  echo "adlaire-design-release-check-ok"
  exit 0
fi

check_generation_state
echo "adlaire-design-check-ok"
