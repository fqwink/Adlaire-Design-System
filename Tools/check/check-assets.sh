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
groups = icons.group_by { |file| Digest::SHA256.file(file).hexdigest }.values.select { |group| group.size > 1 }
shared = groups.map { |group| group.map { |file| File.basename(file) }.sort }.sort
expected = asset_inventory.fetch("sharedIconFiles")
abort("[Icon aliases] changed groups: #{((shared - expected) + (expected - shared)).inspect}") unless shared == expected
catalog = File.read(File.join(root, "Docs/Icon_Set_Catalog")).gsub(/<!--.*?-->/m, "")
abort("[Icon inventory] catalog count mismatch") unless catalog.scan(/公式 SVG アイコン (\d+) 件/).flatten == [icons.length.to_s]

# A title or a definition alone is not a drawing. Follow local uses without
# treating unreferenced symbols as visible or looping through cyclic references.
def icon_drawing?(node, ids, ancestors = [])
  return false if ancestors.any? { |ancestor| ancestor.equal?(node) } || node.namespace != "http://www.w3.org/2000/svg"
  a = node.attributes
  return false if a["display"] == "none" || a["visibility"] == "hidden"
  case node.name
  when "svg", "g", "symbol"
    node.elements.any? do |child|
      child.name != "symbol" && icon_drawing?(child, ids, ancestors + [node])
    end
  when "use"
    id = (a["href"] || a["xlink:href"]).to_s[/\A#(.+)\z/, 1]
    ids[id] && icon_drawing?(ids[id], ids, ancestors + [node])
  when "path"
    a["d"].to_s.match?(/\A\s*M\s*[-+.\d]/i)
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
      ids[element.attributes["id"]] = element if element.attributes["id"]
      abort("[Icon stroke] #{icon}") unless [nil, "2"].include?(element.attributes["stroke-width"])
    end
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
sample_icons = html.scan(/<img\b[^>]*\ssrc=["']\.\.\/\.\.\/Icons\/([^"']+)["']/).flatten.uniq
missing = sample_icons - icons.map { |path| File.basename(path) }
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
RUBY
