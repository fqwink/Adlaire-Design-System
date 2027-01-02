# Sourced by check-adlaire-design.sh after inventory validation.
ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"
require "rexml/document"
require "digest"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
asset_inventory = manifest.fetch("assetInventory")

def asset_files(root, directory, support, pattern)
  dir = File.join(root, directory)
  abort("[Asset inventory] unexpected directory link: #{directory}") if File.symlink?(dir)
  files = []
  Dir.children(dir).sort.each do |name|
    path = File.join(dir, name)
    unless File.file?(path) && !File.symlink?(path)
      abort("[Asset inventory] unexpected directory or link: #{directory}/#{name}")
    end
    next if support.include?(name)
    abort("[Asset inventory] invalid filename or format: #{directory}/#{name}") unless name[pattern] == name && !name.match?(/[\r\n]/)
    files << path
  end
  files
end

icons = asset_files(root, "Icons", [".gitkeep"], Regexp.new(asset_inventory.fetch("iconFilePattern")))
def inventory_hash(names)
  Digest::SHA256.hexdigest(names.join("\n"))
end
names = icons.map { |path| File.basename(path) }
expected_names_hash = asset_inventory.fetch("iconNamesSha256")
unless inventory_hash(names) == expected_names_hash
  # Only use the local Git tree for diagnostics if it matches the approved inventory.
  if File.exist?(File.join(root, ".git"))
    require "open3"
    listing, _, status = Open3.capture3("git", "-C", root, "ls-tree", "--name-only", "-z", "backup/main:Icons")
    baseline = listing.split("\0") - [".gitkeep"]
    if status.success? && inventory_hash(baseline) == expected_names_hash
      abort("[Icon names] missing=#{(baseline - names).inspect} added=#{(names - baseline).inspect}")
    end
  end
  abort("[Icon names] public filename set changed; review additions and removals")
end
# V01: a permutation of artwork leaves both counts and the alias list intact.
approved = asset_inventory.fetch("iconSha256")
actual = icons.map { |file| [File.basename(file), Digest::SHA256.file(file).hexdigest] }.to_h
mismatch = (approved.keys | actual.keys).select { |name| approved[name] != actual[name] }
unless mismatch.empty?
  abort("[V01] " + mismatch.map { |name| "#{name} expected=#{approved[name].inspect} actual=#{actual[name].inspect}" }.join(", "))
end
groups = icons.group_by { |file| actual.fetch(File.basename(file)) }.values.select { |group| group.size > 1 }
shared = groups.map { |group| group.map { |file| File.basename(file) }.sort }.sort
expected = asset_inventory.fetch("sharedIconFiles")
abort("[Icon aliases] changed groups: #{((shared - expected) + (expected - shared)).inspect}") unless shared == expected
catalog = File.read(File.join(root, "Docs/Icon_Set_Catalog")).gsub(/<!--.*?-->/m, "")
abort("[Icon inventory] catalog count mismatch") unless catalog.scan(/公式 SVG アイコン (\d+) 件/).flatten == [icons.length.to_s]

# Walk every branch, even when another child already supplies a visible drawing.
def check_icon_references(node, ids, seen, icon)
  key = node.object_id
  abort("[Icon reference] cyclic use: #{icon}") if seen[key] == :visiting
  return if seen[key] == :done
  seen[key] = :visiting
  if node.name == "use"
    target = (node.attributes["href"] || node.attributes["xlink:href"]).to_s
    ref = ids[target[/\A#(.+)\z/, 1]]
    abort("[Icon reference] unresolved use #{target}: #{icon}") unless ref
    check_icon_references(ref, ids, seen, icon)
  end
  node.elements.each { |child| check_icon_references(child, ids, seen, icon) }
  seen[key] = :done
end

# A title or a definition alone is not a drawing.
def icon_drawing?(node, ids, ancestors = [])
  return false if ancestors.any? { |ancestor| ancestor.equal?(node) } || node.namespace != "http://www.w3.org/2000/svg"
  a = node.attributes
  style = a["style"].to_s.split(";").map { |part| part.split(":", 2).map(&:strip) }.select { |pair| pair.size == 2 }.to_h
  opacity = style["opacity"] || a["opacity"]
  return false if opacity && opacity.to_f <= 0
  return false if (style["display"] || a["display"]) == "none" || (style["visibility"] || a["visibility"]) == "hidden"
  case node.name
  when "svg", "g", "symbol"
    node.elements.any? do |child|
      child.name != "symbol" && icon_drawing?(child, ids, ancestors + [node])
    end
  when "use"
    id = (a["href"] || a["xlink:href"]).to_s[/\A#(.+)\z/, 1]
    ids[id] && icon_drawing?(ids[id], ids, ancestors + [node])
  when "path"
    data = a["d"].to_s
    data.match?(/\A\s*M\s*[-+.\d]/i) &&
      (data.match?(/[lhvcsqta]/i) || data.split(/[mM]/).any? { |part| part.scan(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/).size >= 4 })
  when "circle"
    a["r"].to_f.positive?
  when "ellipse"
    a["rx"].to_f.positive? && a["ry"].to_f.positive?
  when "rect"
    a["width"].to_f.positive? && a["height"].to_f.positive?
  when "line"
    a["x1"].to_f != a["x2"].to_f || a["y1"].to_f != a["y2"].to_f
  when "polyline", "polygon"
    a["points"].to_s.strip.split(/[\s,]+/).size >= 4
  end
end

icons.each do |icon|
  begin
    svg = REXML::Document.new(File.read(icon)).root
    abort("[Icon geometry] #{icon}") unless svg && svg.name == "svg" && svg.attributes["viewBox"] == "0 0 24 24"
    ids = {}
    svg.each_recursive do |element|
      next unless element.is_a?(REXML::Element)
      if (id = element.attributes["id"])
        abort("[Icon duplicate ID] #{icon} #{id}") if ids.key?(id)
        ids[id] = element
      end
      abort("[Icon stroke] #{icon}") unless [nil, "2"].include?(element.attributes["stroke-width"])
    end
    check_icon_references(svg, ids, {}, icon)
    abort("[Icon drawing] missing SVG geometry: #{icon}") unless icon_drawing?(svg, ids)
    abort("[Icon sizing] #{icon}") unless [nil, "2"].include?(svg.attributes["stroke-width"]) && !svg.attributes["width"] && !svg.attributes["height"]
  rescue REXML::ParseException => error
    abort("[Icon XML] #{icon}: #{error.message}")
  end
end

expected_icon_count = asset_inventory.fetch("iconCount")
abort("[Icon inventory] Icons/ must contain exactly #{expected_icon_count} official SVG icons. Found: #{icons.length}") unless icons.length == expected_icon_count
html = File.read(File.join(root, "Samples/design/index.html")).gsub(/<!--.*?-->/m, "")
totals = html.scan(/<strong\b[^>]*\sdata-sample-icon-total\s*>\s*(\d+)\s*<\/strong>/).flatten
abort("[Icon inventory] sample official total must be #{expected_icon_count}") unless totals == [expected_icon_count.to_s]
sample_references = html.scan(/<img\b[^>]*\ssrc=["']\.\.\/\.\.\/Icons\/([^"']+)["']/).flatten
unless inventory_hash(sample_references) == asset_inventory.fetch("sampleIconReferencesSha256")
  abort("[Icon inventory] sample reference names or order changed")
end
sample_icons = sample_references.uniq
missing = sample_icons - names
abort("[Icon inventory] missing sample icons: #{missing.join(", ")}") unless missing.empty?
listed = catalog.scan(/固有の参照先は (\d+) 件/).flatten
abort("[Icon inventory] sample count mismatch") unless !sample_icons.empty? && listed == [sample_icons.length.to_s]
guide = File.read(File.join(root, "Samples/README.md")).gsub(/<!--.*?-->/m, "")
counts = guide.scan(/見本が参照する異なるファイルは (\d+) 件/).flatten
abort("[Icon inventory] Samples/README.md expected #{sample_icons.length} distinct icons") unless counts == [sample_icons.length.to_s]

def brand_dimensions(file, data)
  case File.extname(file)
  when ".svg"
    svg = REXML::Document.new(data).root
    return unless svg && svg.name == "svg" && svg.namespace == "http://www.w3.org/2000/svg"
    box = svg.attributes["viewBox"].to_s.split.map { |item| Integer(item, 10) }
    return box.last(2) if box.length == 4
  when ".png"
    return data[16, 8].unpack("N2") if data.bytesize >= 33 && data.start_with?("\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR".b)
  when ".webp"
    return unless data.bytesize >= 30 && data.start_with?("RIFF") && data[8, 4] == "WEBP" && data[4, 4].unpack1("V") + 8 == data.bytesize
    case data[12, 4]
    when "VP8 "
      return data[26, 4].unpack("v2").map { |n| n & 0x3fff } if data[23, 3] == "\x9d\x01\x2a".b
    when "VP8L"
      bits = data[21, 4].unpack1("V")
      return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)] if data.getbyte(20) == 0x2f
    when "VP8X"
      return [24, 27].map { |offset| (data[offset, 3] + "\0").unpack1("V") + 1 }
    end
  end
  nil
rescue REXML::ParseException, ArgumentError
  nil
end

brand_files = asset_files(root, "Brand", asset_inventory.fetch("brandSupportFiles"), Regexp.new(asset_inventory.fetch("brandFilePattern")))
metadata = asset_inventory.fetch("brandMetadata")
expected = asset_inventory.fetch("requiredBrandAssets").sort
actual = brand_files.map { |file| file.delete_prefix(root + "/") }
abort("[Brand asset inventory] files must match requiredBrandAssets and brandMetadata") unless expected == actual && expected == metadata.keys.sort
brand_files.each do |file|
  path = file.delete_prefix(root + "/")
  record = metadata.fetch(path)
  data = File.binread(file)
  dimensions = brand_dimensions(file, data)
  unless dimensions && dimensions.all?(&:positive?) && dimensions == record.values_at("width", "height")
    abort("[Brand asset inventory] invalid format or dimensions: #{path}")
  end
  abort("[Brand asset inventory] SHA-256 mismatch: #{path}") unless Digest::SHA256.hexdigest(data) == record.fetch("sha256")
end

# The two specimen sheets remain unchanged. Match the editable JSON against
# their original ordered drawing primitives, including dots and stroke caps.
type = asset_inventory.fetch("typography")
path = type.fetch("source")
abort("[Typography] unexpected source") unless path == "Brand/adlaire-type-sources.json"
raw = File.binread(File.join(root, path))
abort("[Typography] source bytes changed") unless raw.bytesize == type.fetch("bytes") &&
  Digest::SHA256.hexdigest(raw) == type.fetch("sha256")
source = JSON.parse(raw)
faces = source.fetch("faces")
count = type.fetch("characterCount")
revision = type.fetch("revision")
abort("[Typography] expected five current prototypes") unless
  revision.is_a?(Integer) && (7..29).include?(revision) &&
  count == (revision >= 16 ? 10019 : revision >= 12 ? 10000 : [1250,2000,4000,6000,8000].fetch(revision - 7)) &&
  source.fetch("version") == revision && source.fetch("status") == "prototype" && faces.size == 5
# Compare the specimen and the supplement with the first 64 ledger entries.
spec = File.read(File.join(root, "Docs/Master_Spec"), encoding: "UTF-8")
section = spec.split("### 書体の共通試験文\n").fetch(1).split("\n### ").first
lines = section.split("```text\n").fetch(1).split("\n```").first.lines.map(&:chomp)
extra = section[/補足の7文字「([^」]+)」/, 1]
codes = lines.join.codepoints.uniq
rows = spec.lines(chomp: true).grep(/^\| \d+ \| U\+/)
abort("[Typography] ledger digest mismatch") unless
  Digest::SHA256.hexdigest(rows.join("\n")) == type.fetch("ledgerSha256")
ledger = spec.scan(/^\| (\d+) \| U\+([0-9A-F]{4,6}) \|/).to_h
abort("[Typography] unexpected specimen or ledger") unless
  lines.size == 14 && codes.size == 57 && extra && extra.size == 7 &&
  rows.size == count && ledger.size == count
codes = (codes + extra.codepoints).sort
abort("[Typography] trial does not match the first 64 entries") unless
  codes.uniq.size == 64 && codes == ledger.values.first(64).map(&:hex).sort
codes = ledger.values.map(&:hex).sort
abort("[Typography] unexpected ledger entries") unless codes.uniq.size == count &&
  ledger.keys == (1..count).map { |n| format("%03d", n) } &&
  ledger.fetch("999") == "7A0E" && ledger.fetch("1000") == "984D" &&
  ledger.fetch("001") == "0020" && ledger.fetch("509") == "3000" && ledger.values.all? { |s|
    c = s.hex
    s == format("%04X", c) && (0x20..0x10ffff).include?(c) &&
      !(0xd800..0xdfff).include?(c) && (c & 65535) < 0xfffe
  }
marks = [0x300,0x301,0x302,0x303,0x304,0x306,0x307,0x308,0x30a,0x30b,0x30c,
         0x323,0x326,0x327,0x328,0x331,0x338,0x3099,0x309a]
abort("[Typography] unexpected marks") if revision >= 16 && ledger.values.drop(10000).map(&:hex) != marks
if revision >= 16
  donors = type.fetch("markDonors")
  abort("[Typography] mark inventory") unless donors.keys.sort == marks.map { |code| format("%04X", code) }.sort
  marks.each_with_index do |code, i|
    key = format("%04X", code)
    ref = donors.fetch(key)
    number, donor = ref
    parts = donor.is_a?(String) ? donor.unicode_normalize(:nfd).codepoints : []
    abort("[Typography] mark donor #{key}") unless ref.is_a?(Array) && ref.size == 2 &&
      parts.size == 2 && parts.last == code && donor.size == 1 && ledger.fetch(number).hex == donor.ord &&
      rows.fetch(10000 + i) == "| #{10001 + i} | U+#{key} | &##{code}; | 結合記号 | #{donor} | ― |"
  end
end
criteria = spec.lines(chomp: true).grep(/^\| TF/)
abort("[Typography] expected TF01 through TF19 in priority order") unless
  criteria.size == 19 && criteria.each_with_index.all? { |line, i|
    line.start_with?(format("| TF%02d | P%d | ", i+1, i < 5 ? 0 : i < 13 ? 1 : 2)) &&
      line.split(" | ").length == 5 && line.end_with?(" |")
  }
assessment = type.fetch("assessment")
sizes, widths, zooms = assessment.values_at("sizes","widths","zoomPercent")
abort("[Typography] incorrect layout coverage") unless sizes == [12,14,16,24,48] &&
  widths == [96,119,120,121,144,160,180,200,240,280,319,320,321,375,480] &&
  zooms == [100,125,150,200,400]
samples = faces.size * sizes.size
layouts = samples * widths.size * zooms.size * 7
minimum = assessment.fetch("minimumCases")
abort("[Typography] invalid TF minimums") unless
  minimum.keys == criteria.map { |line| line.split(" | ").first.delete_prefix("| ") } &&
  minimum.values.all? { |n| n.is_a?(Integer) && n > 0 } &&
  minimum.values == [marks.size*faces.size,16*samples,8*samples,19,count*faces.size,
    layouts,305*samples,(count-2)*samples*16,layouts,count*faces.size,19,3*faces.size,
    1,2,2,faces.size,5,count*faces.size,4]
stages = assessment.fetch("reviewStageEnds")
catalog = File.read(File.join(root,"Docs/Brand_Asset_Catalog"),encoding:"UTF-8")
groups = catalog.split("### 校正範囲と描画条件\n").fetch(1).split("\n## ").first
  .scan(/^\| .+? \| (\d+)〜(\d+) \| ([\d,]+) \|$/)
abort("[Typography] TF18 review stages or totals changed") unless
  stages == [64,513,737,1000,1250,2000,4000,6000,8000,10000,count] &&
  groups == ([0]+stages).each_cons(2).map { |first,last|
    total = ((last-first)*faces.size).to_s.reverse.scan(/.{1,3}/).join(",").reverse
    [format("%03d",first+1),format("%03d",last),total]
  }
tasks = spec.scan(/^\| `([A-E]\d\d)` \| (TF\d\d(?:・TF\d\d)*) \| .+ \|$/)
expected = [15,15,10,10,10].each_with_index.flat_map { |n,i|
  (1..n).map { |j| format("%s%02d","ABCDE"[i],j) }
}
abort("[Typography] incomplete rev.181 criteria") unless tasks.map(&:first) == expected &&
  tasks.flat_map { |_, ids| ids.split("・") }.uniq.sort == minimum.keys
pins = assessment.fetch("criteriaSha256")
abort("[Typography] missing criterion") unless pins.keys == minimum.keys
criteria.each do |row|
  id = row[2,4]
  abort("[Typography] Docs/Master_Spec:#{spec.lines.index(row+"\n")+1} #{id} criterion or reference changed") unless
    Digest::SHA256.hexdigest(row) == pins[id]
end
review = spec.lines(chomp: true).grep(/^\| \x60[A-E]\d\d\x60 \| TF/)
abort("[Typography] rev.181 condition or reference changed") unless
  Digest::SHA256.hexdigest(review.join("\n")) == assessment.fetch("reviewSha256")
section = spec.split("### rev.182 の受け入れ条件\n").fetch(1).split("### rev.181 の受け入れ条件").first
entries = section.scan(/^\| (\d\d) \| ([A-E\d・〜]+) \| .+ \|$/)
references = entries.flat_map do |_, refs|
  refs.split("・").flat_map do |span|
    first, last = span.split("〜")
    abort("[Typography] invalid reference #{span}") unless expected.include?(first) &&
      (!last || expected.include?(last) && first[0]==last[0] && first < last)
    (first..(last || first)).to_a
  end
end
abort("[Typography] rev.182 coverage or criteria changed") unless references.uniq.sort == expected &&
  entries.map(&:first) == (1..60).map { |n| "%02d" % n } &&
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision182Sha256")
section = spec.split("### rev.183 の受け入れ条件\n").fetch(1).split("### rev.182 の受け入れ条件").first
entries = section.scan(/^\| (\d\d) \| (TF\d\d(?:・TF\d\d)*) \| .+ \|$/)
abort("[Typography] rev.183 coverage or criteria changed") unless
  entries.map(&:first) == (1..42).map { |n| "%02d" % n } &&
  entries.flat_map { |_,refs| refs.split("・") }.uniq.sort == minimum.keys &&
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision183Sha256")
section = spec.split("### rev.184 の受け入れ条件\n").fetch(1).split("### rev.183 の受け入れ条件").first
abort("[Typography] rev.184 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision184Sha256")
section = spec.split("### rev.185 の受け入れ条件\n").fetch(1).split("### rev.184 の受け入れ条件").first
abort("[Typography] rev.185 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision185Sha256")
section = spec.split("### rev.186 の受け入れ条件\n").fetch(1).split("### rev.185 の受け入れ条件").first
abort("[Typography] rev.186 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision186Sha256")
section = spec.split("### rev.187 の受け入れ条件\n").fetch(1).split("### rev.186 の受け入れ条件").first
abort("[Typography] rev.187 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision187Sha256")
section = spec.split("### rev.188 の受け入れ条件\n").fetch(1).split("### rev.187 の受け入れ条件").first
abort("[Typography] rev.188 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision188Sha256")
section = spec.split("### rev.189 の受け入れ条件\n").fetch(1).split("### rev.188 の受け入れ条件").first
abort("[Typography] rev.189 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision189Sha256")
section = spec.split("### rev.190 の受け入れ条件\n").fetch(1).split("### rev.189 の受け入れ条件").first
abort("[Typography] rev.190 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision190Sha256")
section = spec.split("### rev.191 の受け入れ条件\n").fetch(1).split("### rev.190 の受け入れ条件").first
abort("[Typography] rev.191 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision191Sha256")
section = spec.split("### rev.192 の受け入れ条件\n").fetch(1).split("### rev.191 の受け入れ条件").first
abort("[Typography] rev.192 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision192Sha256")
section = spec.split("### rev.193 の受け入れ条件\n").fetch(1).split("### rev.192 の受け入れ条件").first
abort("[Typography] rev.193 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision193Sha256")
section = spec.split("### rev.194 の受け入れ条件\n").fetch(1).split("### rev.193 の受け入れ条件").first
abort("[Typography] rev.194 review criteria changed") unless
  Digest::SHA256.hexdigest(section) == assessment.fetch("revision194Sha256")
faces.each_with_index do |face, i|
  originals = face.fetch("glyphs").map { |g| g.fetch("id") }
  needed = codes.map { |code| "g#{i}x#{code}" } - originals
  additions = face.fetch("additions")
  if revision >= 16
    by_number = additions.map { |drawing| [drawing.fetch("number"), drawing] }.to_h
    marks.each_with_index do |code, j|
      number, donor = donors.fetch(format("%04X", code))
      original = by_number.fetch(number)
      parts = original.fetch("parts")
      # The slash belongs to the same path as the two bars of ≠.
      if code == 0x338
        paths = parts.fetch(0).fetch("d").scan(/M[^M]+/)
        abort("[Typography] expected two bars and a slash") unless parts.size == 1 && paths.size == 3
        expected = [parts.first.merge("d" => paths.last)]
      else
        expected = parts.last(code == 0x308 ? 2 : 1)
      end
      mark = by_number.fetch((10001+j).to_s)
      abort("[Typography] mark drawing #{mark.fetch('id')}") unless
        original.fetch("id") == "g#{i}x#{donor.ord}" && mark.fetch("parts") == expected
    end
  end
  abort("[Typography] unexpected additions for #{face.fetch('family')}") unless
    additions.map { |g| g.fetch("id") } == needed && originals.size + additions.size == codes.size
  additions.each do |g|
    code = ledger.fetch(g.fetch("number")).hex
    narrow = code < 128 || (0xff61..0xff9f).include?(code) ||
      ((0xc0..0x24f).include?(code) && ![0xd7,0xf7].include?(code)) || (0x1e00..0x1eff).include?(code)
    abort("[Typography] invalid addition #{g.fetch('id')}") unless
      g.keys.sort == %w[advance id number parts] && g.fetch("id") == "g#{i}x#{code}" &&
      (marks.include?(code) ? [0] : narrow ? (i == 3 ? [720] : (1..1440)) : [1440]).include?(g.fetch("advance")) &&
      g.fetch("parts").is_a?(Array) && g.fetch("parts").empty? == [0x20, 0x3000].include?(code)
  end
end
%w[abc de].each do |group|
  sheet = "adlaire-brand-type-#{group}.svg"
  file = File.join("Brand", sheet)
  data = File.binread(File.join(root, file))
  abort("[Typography] size mismatch: #{file}") unless data.bytesize == metadata.fetch(file).fetch("bytes")
  svg = REXML::Document.new(data).root
  drawings = svg.get_elements("defs/g").map do |glyph|
    parts = []
    glyph.each_recursive do |element|
      next unless element.is_a?(REXML::Element)
      next if element.name == "g" && element.attributes["transform"] == "translate(0 0)"
      fields = {"kind" => element.name}
      element.attributes.each { |key, value| fields[key] = value }
      parts << fields
    end
    [glyph.attributes["id"], parts]
  end
  expected = faces.select { |face| face.fetch("source") == sheet }.flat_map do |face|
    face.fetch("glyphs").map { |glyph| [glyph.fetch("id"), glyph.fetch("parts")] }
  end
  # Compare both the fixed SVG originals and the calibrated manuscript paths.
  if revision >= 28
    id, original, calibrated = if group == "abc"
      ["g2x73", "M3 0H45V3Q32 3 32 11V89Q32 97 45 97V100H3V97Q16 97 16 89V11Q16 3 3 3Z", "M3 1H45V3.82Q32 3.82 32 11.34V84.66Q32 92.18 45 92.18V95H3V92.18Q16 92.18 16 84.66V11.34Q16 3.82 3 3.82Z"]
    else
      ["g3x73", "M10 0H62V11H42V89H62V100H10V89H30V11H10Z", "M11.56 0H60.44V11H41.64V89H60.44V100H11.56V89H30.36V11H11.56Z"]
    end
    matching = expected.select { |key, _| key == id }
    abort("[Typography] missing capital I in #{sheet}") unless matching.size == 1
    parts = matching.first[1]
    abort("[Typography] wrong capital I in #{sheet}") unless parts.size == 1 && parts.first.fetch("d") == calibrated
    matching.first[1] = [parts.first.merge("d" => original)]
  end
  if revision >= 23 && group == "de"
    bars = expected.select { |id,_| id == "g3x124" }
    abort("[Typography] missing Mono bar") unless bars.size == 1
    _, parts = bars.first
    abort("[Typography] wrong Mono bar") unless parts.size == 1 && parts.first.fetch("d") == "M30 -7H42V107H30Z"
    bars.first[1] = [parts.first.merge("d" => "M31 -7H41V107H31Z")]
  end
  abort("[Typography] drawing order or geometry differs in #{sheet}") unless drawings == expected
  refs = svg.get_elements("//use").map { |use| use.attributes["href"] }
  abort("[Typography] broken reference in #{sheet}") unless
    refs.uniq.sort == drawings.map { |id, _| "##{id}" }.sort
end
RUBY
