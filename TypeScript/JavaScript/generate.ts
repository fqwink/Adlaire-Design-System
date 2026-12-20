// Deno 2.1.4, fixed Docker mount and a fresh DENO_DIR per invocation.
import contract from "../../Tools/check/adlaire-design-contracts.json" with {
  type: "json",
};

const root = Deno.cwd() + "/";
const cache = "/tmp/adlaire-deno";
const all = Deno.args[0] === "generate-all";
const write = all || Deno.args[0] === "generate-js";
const browser = Deno.args[0] === "browser-js";
if (!write && !browser && Deno.args[0] !== "check-js") {
  throw Error("Expected generate-js or check-js");
}
const pairs = contract.generatedJavaScriptPairs;
const result = await new Deno.Command(Deno.execPath(), {
  args: [
    "cache",
    "--no-config",
    "--no-npm",
    "--no-check",
    ...(browser ? ["TypeScript/Tests/browser.ts"] : pairs.map((p) => p.source)),
  ],
  env: { DENO_DIR: cache },
  stderr: "inherit",
}).output();
if (!result.success) throw Error("Deno cache failed");

function emitted(path: string) {
  const file = cache + "/gen/file" + root + path + ".js";
  let code: string;
  try {
    code = Deno.readTextFileSync(file);
  } catch (cause) {
    throw new Error(
      "Missing compiler output for " + path + " with Deno " + Deno.version.deno,
      { cause },
    );
  }
  const marker = code.lastIndexOf("\n//# sourceMappingURL=");
  if (marker < 0) throw Error("Unknown Deno output format: " + path);
  return code.slice(0, marker).trim();
}

if (browser) {
  const { COMPONENT_CONTRACTS } = await import("../UI/component-contracts.ts");
  const layouts = COMPONENT_CONTRACTS.map(({ id, requiredClasses }) => ({
    id,
    requiredClasses,
  }));
  console.log("globalThis.adlaireTestLayouts=" + JSON.stringify(layouts) + ";");
  console.log(emitted("TypeScript/Tests/browser.ts"));
  Deno.exit(0);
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
  let helpers = emitted("TypeScript/UI/dom.ts").replace(/^export /gm, "")
    .replace(/^\/\/\/ <reference lib="dom" \/>\s*/, "");
  if (!dependency.exec(source)?.[0].includes("writeClipboardText")) {
    const boundary = helpers.indexOf("const copyRequests =");
    if (
      boundary < 0 ||
      !helpers.slice(boundary).includes("function writeClipboardText") ||
      /\n(?:function |const |class |let |var )/.test(helpers.slice(boundary))
    ) throw Error("Unexpected clipboard helper layout");
    helpers = helpers.slice(0, boundary).trimEnd();
  }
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
  // Parse the complete script, including module wrappers, before staging any outputs.
  // Discard the formatter's output so the distributed bytes stay unchanged.
  const parser = new Deno.Command(Deno.execPath(), {
    args: ["fmt", "--no-config", "--ext=js", "-"],
    stdin: "piped",
    stdout: "null",
    stderr: "inherit",
  }).spawn();
  const input = parser.stdin.getWriter();
  await input.write(bytes);
  await input.close();
  if (!(await parser.status).success) {
    throw Error("Invalid generated JavaScript: " + pair.generated);
  }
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
  const encoder = new TextEncoder();
  if (all) {
    const { generateCssFiles } = await import("../CSS/index.ts");
    const css = generateCssFiles();
    const expected = contract.generatedCssTargets.map((t) => t.path);
    if (
      css.length !== expected.length ||
      css.some((file, i) =>
        file.path !== expected[i] ||
        !file.css.startsWith(contract.generatedCssTargets[i].firstLine)
      )
    ) throw Error("CSS target inventory mismatch");
    for (const file of css) outputs.set(file.path, encoder.encode(file.css));
  }
  outputs.set(
    "Tools/check/adlaire-design-contracts.json",
    encoder.encode(JSON.stringify(contract, null, 2) + "\n"),
  );
  await install(outputs);
}

// Stage beside each target so a rename never crosses a filesystem boundary.
async function install(files: Map<string, Uint8Array>) {
  const changes: {
    path: string;
    temp: string;
    original: Uint8Array;
    bytes: Uint8Array;
  }[] = [];
  let installed = 0;
  try {
    for (const [path, bytes] of files) {
      if ((await Deno.lstat(path)).isSymlink) {
        throw Error("Unexpected link: " + path);
      }
      const original = await Deno.readFile(path);
      if (await hash(original) === await hash(bytes)) continue;
      const temp = path + "." + crypto.randomUUID() + ".tmp";
      const file = await Deno.open(temp, { createNew: true, write: true });
      changes.push({ path, temp, original, bytes });
      try {
        let offset = 0;
        while (offset < bytes.length) {
          const count = await file.write(bytes.subarray(offset));
          if (!count) throw Error("Short write: " + path);
          offset += count;
        }
      } finally {
        file.close();
      }
      if (await hash(await Deno.readFile(temp)) !== await hash(bytes)) {
        throw Error("Failed to stage " + path);
      }
    }
    for (const change of changes) {
      const { temp, path, original, bytes } = change;
      if (await hash(await Deno.readFile(path)) !== await hash(original)) {
        throw Error("Concurrent change: " + path);
      }
      await Deno.rename(temp, path);
      installed++;
      if (await hash(await Deno.readFile(path)) !== await hash(bytes)) {
        throw Error("Failed to install " + path);
      }
    }
  } catch (error) {
    const failures: unknown[] = [error];
    for (
      const { path, temp, bytes, original } of changes.slice(0, installed)
        .reverse()
    ) {
      try {
        if (
          (await Deno.lstat(path)).isSymlink ||
          await hash(await Deno.readFile(path)) !== await hash(bytes)
        ) {
          throw Error("Concurrent change during rollback: " + path);
        }
        await Deno.writeFile(temp, original, { createNew: true });
        if (await hash(await Deno.readFile(temp)) !== await hash(original)) {
          throw Error("Rollback staging failed: " + path);
        }
        await Deno.rename(temp, path);
        if (await hash(await Deno.readFile(path)) !== await hash(original)) {
          throw Error("Rollback failed for " + path);
        }
      } catch (failure) {
        failures.push(failure);
      }
    }
    throw new AggregateError(
      failures,
      "Generation failed: " + failures.join(", "),
    );
  } finally {
    for (const { temp } of changes.slice(installed)) await Deno.remove(temp);
  }
}
console.log("JavaScript outputs verified: " + pairs.length);
