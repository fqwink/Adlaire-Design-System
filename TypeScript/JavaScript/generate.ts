// Deno 2.1.4, fixed Docker mount and a fresh DENO_DIR per invocation.
import contract from "../../Tools/check/adlaire-design-contracts.json" with {
  type: "json",
};

const contractPath = "Tools/check/adlaire-design-contracts.json";
const sources = contract.repositoryInventory.typescriptSources;
const cssPaths = contract.generatedCssTargets.map((t) => t.path);
const jsPaths = contract.generatedJavaScriptPairs.map((p) => p.generated);

type Bytes = Map<string, Uint8Array>;

function snapshot(paths: string[]): Bytes {
  const bytes: Bytes = new Map();
  for (const path of paths) {
    if (!Deno.lstatSync(path).isFile) {
      throw Error("Expected regular file: " + path);
    }
    bytes.set(path, Deno.readFileSync(path));
  }
  return bytes;
}
function verify(files: Bytes) {
  for (const [path, expected] of files) {
    if (!Deno.lstatSync(path).isFile) {
      throw Error("Unexpected file type: " + path);
    }
    const actual = Deno.readFileSync(path);
    if (
      actual.length !== expected.length ||
      actual.some((v, i) => v !== expected[i])
    ) throw Error("Concurrent change: " + path);
  }
}

// Serialize all writers, including the standalone CSS entry point.
export async function generateSafely(
  mode: "generate-css" | "generate-js" | "generate-all",
  render: (inputs: Bytes) => Promise<Bytes>,
) {
  if (Deno.version.deno !== "2.1.4") {
    throw Error("Unsupported generation runtime: " + Deno.version.deno);
  }
  const lock = "Tokens/.adlaire-generation.lock";
  const handle = await Deno.open(lock, { createNew: true, write: true });
  try {
    const css = mode !== "generate-js", js = mode !== "generate-css";
    const targets = [
      ...(css ? cssPaths : []),
      ...(js ? [...jsPaths, contractPath] : []),
    ];
    const originals = snapshot(targets);
    const inputs = snapshot([
      ...(css ? sources.css : []),
      ...(js ? [...sources.editor, ...sources.ui, ...sources.editorUi] : []),
      ...sources.javascript,
      contractPath,
    ]);
    if (
      JSON.stringify(
        JSON.parse(new TextDecoder().decode(inputs.get(contractPath))),
      ) !== JSON.stringify(contract)
    ) throw Error("Contract changed before generation");
    const files = await render(inputs);
    if (
      files.size !== targets.length || targets.some((path) => !files.has(path))
    ) throw Error("Output inventory mismatch");
    if (css) {
      const decoder = new TextDecoder();
      for (const { path, firstLine } of contract.generatedCssTargets) {
        if (!decoder.decode(files.get(path)).startsWith(firstLine)) {
          throw Error("Invalid CSS header: " + path);
        }
      }
    }
    await install(files, originals, inputs);
  } finally {
    handle.close();
    await Deno.remove(lock);
  }
}

if (import.meta.main) {
  const mode = Deno.args[0];
  if (mode === "generate-all" || mode === "generate-js") {
    await generateSafely(mode, compile);
  } else await compile(new Map());
  console.log("JavaScript outputs verified: " + jsPaths.length);
}

async function compile(inputs: Bytes): Promise<Bytes> {
  if (Deno.version.deno !== "2.1.4") {
    throw Error(
      "Unsupported Deno compiler " + Deno.version.deno + "; expected 2.1.4",
    );
  }
  const root = Deno.cwd() + "/";
  const cache = "/tmp/adlaire-deno";
  const all = Deno.args[0] === "generate-all";
  const write = all || Deno.args[0] === "generate-js";
  const browser = Deno.args[0] === "browser-js";
  if (!write && !browser && Deno.args[0] !== "check-js") {
    throw Error("Expected generate-js or check-js");
  }
  const pairs = structuredClone(contract.generatedJavaScriptPairs);
  const result = await new Deno.Command(Deno.execPath(), {
    args: [
      "cache",
      "--no-config",
      "--no-npm",
      "--no-check",
      ...(browser
        ? ["TypeScript/Tests/browser.ts"]
        : pairs.map((p) => p.source)),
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
        "Missing compiler output for " + path + " with Deno " +
          Deno.version.deno,
        { cause },
      );
    }
    const marker = code.lastIndexOf("\n//# sourceMappingURL=");
    if (
      marker <= 0 ||
      !/^\n\/\/# sourceMappingURL=data:application\/json(?:;charset=utf-8)?;base64,[\w+/=]+(?:\n\/\/ denoCacheMetadata=\d+,\d+)?\s*$/
        .test(code.slice(marker))
    ) throw Error("Unknown Deno output format: " + path);
    return code.slice(0, marker).trim();
  }

  if (browser) {
    const grids = new Set<string>();
    for (const path of cssPaths) {
      for (
        const [, selectors, body] of Deno.readTextFileSync(path).matchAll(
          /([^{}]+)\{([^{}]+)\}/g,
        )
      ) {
        if (
          !/grid-template-columns:\s*repeat\(auto-(?:fit|fill),\s*minmax\((?:min\(100%,\s*)?\d+px/
            .test(body)
        ) continue;
        for (const selector of selectors.split(",")) {
          const match = /^\.(adlaire-[\w-]+)$/.exec(selector.trim());
          if (match) grids.add(match[1]);
        }
      }
    }
    console.log(
      "globalThis.adlaireTestGrids=" + JSON.stringify([...grids]) + ";",
    );
    const { COMPONENT_CONTRACTS } = await import(
      "../UI/component-contracts.ts"
    );
    const { UI_INTERACTION_CONTRACTS } = await import(
      "../UI/interaction-contracts.ts"
    );
    console.log(
      "globalThis.adlaireTestInteractions=" +
        JSON.stringify(
          UI_INTERACTION_CONTRACTS.map((
            { hook, event, stateAttribute, stateScope, surface },
          ) => ({ hook, event, stateAttribute, stateScope, surface })),
        ) + ";",
    );
    const additional: Record<string, string[]> =
      contract.contractCoverage.additionalSampleSections;
    const layouts = COMPONENT_CONTRACTS.map((
      { id, requiredClasses, sampleSection },
    ) => ({
      id,
      requiredClasses,
      sections: [sampleSection, ...(additional[id] ?? [])],
    }));
    console.log(
      "globalThis.adlaireTestLayouts=" + JSON.stringify(layouts) + ";",
    );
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
        .replace(/^export \{ [\w, ]+ \} from "\.\/commands\.ts";$/gm, "")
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
    return '(() => {\n"use strict";\n' +
      Array.from(modules.values()).join("\n") +
      "\n})();";
  }

  // Inline shared helpers in each classic script without adding browser globals.
  function interaction(path: string) {
    const source = emitted(path);
    const dependency =
      /^import \{ ([\w, ]+) \} from "(?:\.|\.\.\/UI)\/dom\.ts";$/m;
    if (!dependency.test(source)) {
      throw Error("Expected shared DOM import: " + path);
    }
    const local = source.replace(dependency, "").replace(
      /^\/\/\/ <reference lib="dom" \/>\s*/,
      "",
    ).trim().replace(/^\/\* Adlaire-Design [^\n]*?\*\/\s*/, "");
    let helpers = emitted("TypeScript/UI/dom.ts").replace(/^export /gm, "")
      .replace(/^\/\/\/ <reference lib="dom" \/>\s*/, "");
    const required = dependency.exec(source)![1].split(",").map((name) =>
      name.trim()
    );
    const clipboard =
      /^const writeClipboardText\s*=\s*\(\(\)\s*=>\s*\{[\s\S]*?^\}\)\(\);$/gm;
    const groups = helpers.match(clipboard);
    if (
      groups?.length !== 1 ||
      !groups[0].includes("function writeClipboardText(")
    ) {
      throw Error(
        "Invalid clipboard helper boundaries",
      );
    }
    if (!required.includes("writeClipboardText")) {
      helpers = helpers.replace(clipboard, "").trim();
    }
    for (const name of required) {
      if (!helpers.includes("function " + name + "(")) {
        throw Error("Missing DOM dependency: " + name);
      }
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
      hashes[path] = await hash(inputs.get(path)!);
    }
    const updated = {
      ...contract,
      generatedJavaScriptPairs: pairs,
      javaScriptSourceHashes: hashes,
    };
    const encoder = new TextEncoder();
    if (all) {
      const { generateCssFiles } = await import("../CSS/index.ts");
      const css = generateCssFiles();
      const expected = cssPaths;
      if (
        css.length !== expected.length ||
        css.some((file, i) => file.path !== expected[i])
      ) throw Error("CSS target inventory mismatch");
      for (const file of css) outputs.set(file.path, encoder.encode(file.css));
    }
    outputs.set(
      "Tools/check/adlaire-design-contracts.json",
      encoder.encode(JSON.stringify(updated, null, 2) + "\n"),
    );
  }
  return outputs;
}

async function hash(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}

// Stage beside each target so a rename never crosses a filesystem boundary.
async function install(files: Bytes, originals: Bytes, inputs: Bytes) {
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
      const original = originals.get(path)!;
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
    verify(inputs);
    verify(originals);
    for (const change of changes) {
      const { temp, path, original, bytes } = change;
      verify(new Map([[path, original]]));
      await Deno.rename(temp, path);
      installed++;
      if (await hash(await Deno.readFile(path)) !== await hash(bytes)) {
        throw Error("Failed to install " + path);
      }
    }
    verify(new Map([...inputs, ...files]));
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
        verify(new Map([[path, bytes]]));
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
