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
  "") mode=generate-all ;;
  *) echo "usage: sh Tools/check/generate.sh [--recover|--typography]" >&2; exit 1 ;;
esac
preflight=$(inspect_contract "${1:-}")
image=${preflight% *}
digest=${preflight##* }
if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
DOCKER_BIN=$(command -v "$DOCKER_BIN") || { echo "Docker executable unavailable" >&2; exit 1; }
PATH="$(dirname "$DOCKER_BIN"):$PATH"
if [ "$mode" = typography ]; then
  # Only the new evaluation directory is writable in Docker.
  [ "$#" -eq 1 ] && [ ! -L Work ] || { echo "[Typography] invalid arguments or Work directory" >&2; exit 1; }
  state=$(inspect_contract --inspect-contract)
  ROOT="$PWD" CONTRACT_MANIFEST=Tools/check/adlaire-design-contracts.json sh Tools/check/check-assets.sh
  mkdir -p Work
  trial=$(mktemp -d Work/typography-XXXXXXXX)
  mkdir "$trial/pending"
  summary=$("$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace:ro" -v "$PWD/$trial/pending:/out" \
    -w /workspace "$image" run --no-npm --check --allow-read --allow-write=/out \
    TypeScript/Typography/index.ts "$digest")
  [ "$state" = "$(inspect_contract --inspect-contract)" ] || {
    echo "[Typography] inputs changed; results remain pending in $trial" >&2
    exit 1
  }
  # Repeat the input check after the host readback, before accepting the rename.
  # Keep the writer's record outside the writable volume. Check the host's
  # actual files on both sides of the rename, including directory membership.
  ruby -rdigest -rjson - "$trial" "$summary" "$digest" "$state" <<'RUBY'
trial, summary, digest, state = ARGV
pending = File.join(trial, "pending")
fonts = File.join(trial, "fonts")
raw = File.binread("Tools/check/adlaire-design-contracts.json")
abort("[Typography] changed contract") unless Digest::SHA256.hexdigest(raw) == digest
records = JSON.parse(raw).fetch("assetInventory").fetch("typography").fetch("trialFonts")
names = %w[Sans-400 Round-400 Serif-400 Mono-400 Display-800].map { |face| "Adlaire#{face}.ttf" }
abort("[Typography] invalid font inventory") unless records.is_a?(Array) && records.size == names.size
expected = names.zip(records).map do |name, record|
  size, sha = record.values_at("bytes", "sha256")
  abort("[Typography] invalid contract for #{name}") unless record["filename"] == name &&
    size.is_a?(Integer) && size > 0 && sha.is_a?(String) && sha.match?(/\A[0-9a-f]{64}\z/)
  "#{name} #{size} #{sha}"
end
abort("[Typography] output record differs from contract") unless summary == expected.join("\n")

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

abort("[Typography] invalid trial directory") unless File.lstat("Work").directory? && File.lstat(trial).directory?
verify_files(pending, records)
abort("[Typography] output already exists in #{trial}") if File.exist?(fonts) || File.symlink?(fonts)
File.rename(pending, fonts)
begin
  verify_files(fonts, records)
  latest = IO.popen(["sh", "Tools/check/generate.sh", "--inspect-contract"], &:read)
  abort("[Typography] inputs changed during verification") unless $?.success? && latest.chomp == state
  verify_files(fonts, records)
  verified = true
ensure
  File.rename(fonts, pending) unless verified || File.exist?(pending) || File.symlink?(pending)
end
RUBY
  printf '%s\n' "$summary"
  echo "typography-ok $trial/fonts"
  exit 0
fi
"$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace" -w /workspace "$image" \
  run --no-npm --allow-run=deno --allow-read --allow-write=Tokens,UI,EditorUI,Tools/check,Work \
  TypeScript/JavaScript/generate.ts "$mode" "$digest"
