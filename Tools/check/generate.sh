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
  markers = %w[Tokens/.adlaire-generation.lock]
  markers << "Tokens/.adlaire-recovery.json" unless mode == "--recover"
  markers.each do |path|
    abort("[Generation] generation or recovery pending: #{path}") if File.exist?(path) || File.symlink?(path)
  end
end

mode = ARGV.fetch(0)
check_state(mode)
raw = File.binread("Tools/check/adlaire-design-contracts.json")
contract = JSON.parse(raw, object_class: UniqueKeys)
deno = contract.fetch("denoValidation")
image = deno.fetch("dockerReference")
abort("[Contract manifest] invalid Docker reference") unless image.match?(/\Adenoland\/deno:[0-9.]+@sha256:[0-9a-f]{64}\z/) &&
  image == "#{deno.fetch("dockerImage")}@#{deno.fetch("dockerDigest")}"
if mode == "--inspect-contract"
  digest = Digest::SHA256.new.update(raw)
  inventory = contract.fetch("repositoryInventory")
  paths = inventory.fetch("generatedCss") + inventory.fetch("generatedJavaScript") +
    inventory.fetch("typescriptSources").values.flatten
  paths.each do |path|
    abort("[Generation] unexpected path: #{path}") unless path.match?(%r{\A(?:UI|EditorUI|Tokens|TypeScript)/(?:[\w-]+/)*[\w-]+(?:\.test)?\.(?:ts|css|js)\z}) && File.lstat(path).file?
    digest.update(path).update("\0").update(Digest::SHA256.file(path).digest)
  end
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
  "") mode=generate-all ;;
  *) echo "usage: sh Tools/check/generate.sh [--recover]" >&2; exit 1 ;;
esac
preflight=$(inspect_contract "${1:-}")
image=${preflight% *}
digest=${preflight##* }
if [ -z "${DOCKER_BIN:-}" ]; then
  DOCKER_BIN=$(command -v docker 2>/dev/null || printf '%s' /Applications/Docker.app/Contents/Resources/bin/docker)
fi
DOCKER_BIN=$(command -v "$DOCKER_BIN") || { echo "Docker executable unavailable" >&2; exit 1; }
PATH="$(dirname "$DOCKER_BIN"):$PATH"
"$DOCKER_BIN" run --rm --network none -v "$PWD:/workspace" -w /workspace "$image" \
  run --no-npm --allow-run=deno --allow-read --allow-write=Tokens,UI,EditorUI,Tools/check \
  TypeScript/JavaScript/generate.ts "$mode" "$digest"
