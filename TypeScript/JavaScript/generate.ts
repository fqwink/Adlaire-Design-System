// Deno 2.1.4, fixed Docker mount and a fresh DENO_DIR per invocation.
import contract from "../../Tools/check/adlaire-design-contracts.json" with {
  type: "json",
};

const root = "/workspace/";
const cache = "/tmp/adlaire-deno";
const write = Deno.args[0] === "generate-js";
if (!write && Deno.args[0] !== "check-js") {
  throw Error("Expected generate-js or check-js");
}
const pairs = contract.generatedJavaScriptPairs;
const result = await new Deno.Command(Deno.execPath(), {
  args: [
    "cache",
    "--no-config",
    "--no-npm",
    "--no-check",
    ...pairs.map((p) => p.source),
  ],
  env: { DENO_DIR: cache },
  stderr: "inherit",
}).output();
if (!result.success) throw Error("Deno cache failed");

function emitted(path: string) {
  const code = Deno.readTextFileSync(cache + "/gen/file" + root + path + ".js");
  const marker = code.lastIndexOf("\n//# sourceMappingURL=");
  if (marker < 0) throw Error("Unknown Deno output format: " + path);
  return code.slice(0, marker).trim();
}

// Isolate module-local declarations. Only named local imports and declaration
// exports are accepted. The browser entry exposes the public API on window.
function editor(entry: string) {
  const modules = new Map<string, string>();
  const loading = new Set<string>();
  function visit(name: string) {
    if (modules.has(name)) return;
    if (loading.has(name)) throw Error("Circular editor dependency: " + name);
    loading.add(name);
    const exports: string[] = [];
    const source = emitted("TypeScript/Editor/" + name + ".ts")
      .replace(
        /^import \{ ([\w, ]+) \} from "\.\/(\w+)\.ts";$/gm,
        (_, names: string, dep: string) => {
          visit(dep);
          if (!/^(\w+, )*\w+$/.test(names)) {
            throw Error(
              "Unsupported import: " + names,
            );
          }
          return "const { " + names + " } = module_" + dep + ";";
        },
      )
      .replace(/^export \* from "\.\/\w+\.ts";$/gm, "")
      .replace(
        /^export ((?:async )?(?:class|function|const) (\w+))/gm,
        (_, decl: string, id: string) => {
          exports.push(id);
          return decl;
        },
      );
    if (/^(?:export|import)\b/m.test(source)) {
      throw Error("Unsupported module syntax: " + name);
    }
    modules.set(
      name,
      "const module_" + name + " = (() => {\n" + source + "\nreturn { " +
        exports.join(", ") + " };\n})();",
    );
    loading.delete(name);
  }
  visit(entry);
  return '(() => {\n"use strict";\n' + Array.from(modules.values()).join("\n") +
    "\n})();";
}

async function hash(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
// Inline shared helpers in each classic script without adding browser globals.
function interaction(path: string) {
  const source = emitted(path);
  const dependency = /^import \{ [\w, ]+ \} from "(?:\.|\.\.\/UI)\/dom\.ts";$/m;
  if (!dependency.test(source)) {
    throw Error("Expected shared DOM import: " + path);
  }
  const local = source.replace(dependency, "").replace(
    /^\/\/\/ <reference lib="dom" \/>\s*/,
    "",
  ).trim().replace(/^\/\* Adlaire-Design [^\n]*?\*\/\s*/, "");
  const helpers = emitted("TypeScript/UI/dom.ts").replace(/^export /gm, "")
    .replace(/^\/\/\/ <reference lib="dom" \/>\s*/, "");
  if (/^(?:import|export)\b/m.test(local + "\n" + helpers)) {
    throw Error("Unsupported UI module syntax: " + path);
  }
  return '(() => {\n"use strict";\n' + helpers + "\n" + local + "\n})();";
}

const outputs = new Map<string, Uint8Array>();
for (const pair of pairs) {
  const body = pair.generated === "EditorUI/editor.js"
    ? editor("index")
    : interaction(pair.source);
  const text = pair.header + "\n" + body + "\n";
  if (!pair.parityTerms.every((term) => text.includes(term))) {
    throw Error("Missing required terms: " + pair.generated);
  }
  const bytes = new TextEncoder().encode(text);
  if (!write && text !== await Deno.readTextFile(pair.generated)) {
    throw Error("Regeneration mismatch: " + pair.generated);
  }
  outputs.set(pair.generated, bytes);
  pair.bytes = bytes.length;
  pair.sha256 = await hash(bytes);
}
if (write) {
  const hashes: Record<string, string> = {};
  for (
    const path of [
      ...new Set([
        ...pairs.map((p) => p.source),
        "TypeScript/UI/dom.ts",
        ...contract.repositoryInventory.typescriptSources.editor,
      ]),
    ].sort()
  ) {
    hashes[path] = await hash(await Deno.readFile(path));
  }
  Object.assign(contract, { javaScriptSourceHashes: hashes });
  for (const [path, bytes] of outputs) await Deno.writeFile(path, bytes);
  await Deno.writeTextFile(
    "Tools/check/adlaire-design-contracts.json",
    JSON.stringify(contract, null, 2) + "\n",
  );
}
console.log("JavaScript outputs verified: " + outputs.size);
