# Sourced by check-adlaire-design.sh after inventory validation.
ROOT="$ROOT" CONTRACT_MANIFEST="$CONTRACT_MANIFEST" ruby <<'RUBY'
require "json"

root = ENV.fetch("ROOT")
manifest = JSON.parse(File.read(File.join(root, ENV.fetch("CONTRACT_MANIFEST"))))
asset_inventory = manifest.fetch("assetInventory")

icon_pattern = Regexp.new(asset_inventory.fetch("iconFilePattern"))
icons = Dir.glob(File.join(root, "Icons", "adlaire-icon-*.svg")).sort
require "rexml/document"
require "digest"
groups = icons.group_by { |file| Digest::SHA256.file(file).hexdigest }.values.select { |group| group.size > 1 }
shared = groups.map { |group| group.map { |file| File.basename(file) }.sort }.sort
expected = asset_inventory.fetch("sharedIconFiles")
abort("[Icon aliases] changed groups: #{((shared - expected) + (expected - shared)).inspect}") unless shared == expected
catalog = File.read(File.join(root, "Docs/Icon_Set_Catalog"))
abort("[Icon inventory] catalog count mismatch") unless catalog.include?("exactly #{icons.length} SVG files")

icons.each do |icon|
  begin
    svg = REXML::Document.new(File.read(icon)).root
    abort("[Icon geometry] #{icon}") unless svg && svg.name == "svg" && svg.attributes["viewBox"] == "0 0 24 24"
    svg.each_recursive do |element|
      next unless element.is_a?(REXML::Element)
      abort("[Icon stroke] #{icon}") unless [nil, "2"].include?(element.attributes["stroke-width"])
    end
    abort("[Icon sizing] #{icon}") unless [nil, "2"].include?(svg.attributes["stroke-width"]) && !svg.attributes["width"] && !svg.attributes["height"]
  rescue REXML::ParseException => error
    abort("[Icon XML] #{icon}: #{error.message}")
  end
end

expected_icon_count = asset_inventory.fetch("iconCount")
abort("[Icon inventory] Icons/ must contain exactly #{expected_icon_count} official SVG icons. Found: #{icons.length}") unless icons.length == expected_icon_count

unexpected_icons = Dir.glob(File.join(root, "Icons", "*")).reject do |path|
  name = File.basename(path)
  File.directory?(path) || name == ".gitkeep" || name.match?(icon_pattern)
end
abort("[Icon inventory] Icons/ contains unexpected files: #{unexpected_icons.map { |path| path.delete_prefix(root + File::SEPARATOR) }.join(", ")}") unless unexpected_icons.empty?

invalid_icons = icons.map { |path| File.basename(path) }.reject { |name| name.match?(icon_pattern) }
abort("[Icon inventory] icon filename must use an approved category: #{invalid_icons.join(", ")}") unless invalid_icons.empty?

asset_inventory.fetch("requiredBrandAssets").each do |asset|
  abort("[Brand asset inventory] missing required brand asset: #{asset}") unless File.file?(File.join(root, asset))
end

brand_support_files = asset_inventory.fetch("brandSupportFiles")
brand_pattern = Regexp.new(asset_inventory.fetch("brandFilePattern"))
unexpected_brand_files = Dir.glob(File.join(root, "Brand", "*")).reject do |path|
  name = File.basename(path)
  File.directory?(path) || brand_support_files.include?(name) || name.match?(brand_pattern)
end
abort("[Brand asset inventory] brand asset has an unsupported name or extension: #{unexpected_brand_files.map { |path| File.basename(path) }.join(", ")}") unless unexpected_brand_files.empty?
RUBY
