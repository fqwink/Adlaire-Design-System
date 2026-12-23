// All generation paths share the same lock and recovery record.
import {
  assertReadable,
  contract,
  contractBytes,
  contractPath,
  generationLock,
  parseUniqueJson,
  pendingPath,
  readContract,
  recoveryPath,
} from "./manifest.ts";
import { checkGeneratedJavaScriptTargets } from "./index.ts";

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
type Mode = "generate-css" | "generate-js" | "generate-all";
const encoder = new TextEncoder();
const continuation = "\u0001";
const cssEntry = "TypeScript/CSS/index.ts";
const jsEntry = "TypeScript/JavaScript/index.ts";
const generator = "TypeScript/JavaScript/generate.ts";
function targets(mode: Mode) {
  return [
    ...(mode === "generate-js" ? [] : cssPaths),
    ...(mode === "generate-css" ? [] : [...jsPaths, contractPath]),
  ];
}

function validateInventory() {
  const inventory = contract.repositoryInventory;
  for (
    const [paths, expected, pattern, count] of [
      [
        cssPaths,
        inventory.generatedCss,
        /^(Tokens|UI|EditorUI)\/[\w-]+\.css$/,
        21,
      ],
      [
        jsPaths,
        inventory.generatedJavaScript,
        /^(UI|EditorUI)\/[\w-]+\.js$/,
        5,
      ],
    ] as const
  ) {
    if (
      paths.length !== count || new Set(paths).size !== count ||
      JSON.stringify(paths) !== JSON.stringify(expected) || paths.some((p) =>
        !pattern.test(p)
      )
    ) throw Error("Invalid generation inventory");
  }
}

async function deno(args: string[]) {
  const result = await new Deno.Command(Deno.execPath(), {
    args,
    stderr: "inherit",
  }).output();
  if (!result.success) {
    throw Error("Deno failed: " + args.slice(0, 8).join(" "));
  }
  return new TextDecoder().decode(result.stdout);
}

function check(entry: string, command: string, owner: string) {
  return deno([
    "run",
    "--no-npm",
    "--allow-read",
    ...(entry === generator ? ["--allow-run=deno"] : []),
    entry,
    command,
    owner,
  ]);
}

async function candidates(mode: Mode, inputs: Bytes, owner: string) {
  const css = mode !== "generate-js", js = mode !== "generate-css";
  await deno([
    "check",
    "--no-npm",
    "--no-config",
    ...[...inputs.keys()].filter((k) => k.endsWith(".ts")),
  ]);
  verify(inputs);
  const files: Bytes = new Map();
  if (css) {
    // The CLI may have evaluated CSS imports before acquiring the lock.
    // A new module graph reads the sources after the snapshot, even in CSS-only mode.
    const rendered: [string, string][] = JSON.parse(
      await check(cssEntry, "render-css", owner),
    );
    if (rendered.length !== cssPaths.length) throw Error("CSS count mismatch");
    for (const [path, body] of rendered) files.set(path, encoder.encode(body));
  }
  if (js) {
    const built = await compile(inputs);
    const updated = readContract(built.get(contractPath)!);
    const failures = await checkGeneratedJavaScriptTargets(
      (path) => Promise.resolve(built.get(path) ?? inputs.get(path)!),
      updated.generatedJavaScriptPairs,
    );
    if (failures.length) {
      throw Error("JavaScript candidate mismatch: " + JSON.stringify(failures));
    }
    for (const [path, bytes] of built) files.set(path, bytes);
  }
  if (JSON.stringify([...files.keys()]) !== JSON.stringify(targets(mode))) {
    throw Error("Output inventory mismatch");
  }
  return files;
}

async function postcheck(mode: Mode, owner: string) {
  if (mode !== "generate-js") {
    console.log((await check(cssEntry, "check-generated-css", owner)).trim());
  }
  if (mode !== "generate-css") {
    console.log((await check(jsEntry, "check-generated-js", owner)).trim());
    console.log((await check(generator, "check-js", owner)).trim());
  }
}

// The normal writer never tries to resume a pending operation implicitly.
export async function generateSafely(
  mode: Mode | "recover",
  expectedContract?: string,
) {
  checkCompiler();
  validateInventory();
  const owner = crypto.randomUUID();
  const lock = encoder.encode(owner);
  if (mode !== "recover") assertReadable();
  await Deno.writeFile(generationLock, lock, { createNew: true });
  try {
    verify(new Map([[contractPath, contractBytes], [generationLock, lock]]));
    if (expectedContract && await hash(contractBytes) !== expectedContract) {
      throw Error("Contract changed since Docker startup");
    }
    assertAbsent(pendingPath);
    if (mode === "recover") {
      await recover();
      return;
    }
    assertNoRecovery();
    const originals = snapshot(targets(mode));
    const inputs = snapshot([
      ...(mode !== "generate-js"
        ? [...sources.css, "TypeScript/UI/component-contracts.ts"]
        : []),
      ...(mode !== "generate-css"
        ? [...sources.editor, ...sources.ui, ...sources.editorUi]
        : []),
      ...sources.javascript,
      contractPath,
      generationLock,
    ]);
    verify(new Map([[contractPath, contractBytes], [generationLock, lock]]));
    const files = await candidates(mode, inputs, owner);
    assertNoRecovery();
    await install(mode, files, originals, inputs, () => postcheck(mode, owner));
  } finally {
    verify(new Map([[generationLock, lock]]));
    await Deno.remove(generationLock);
  }
}
function assertNoRecovery() {
  assertAbsent(recoveryPath);
  assertAbsent(pendingPath);
}
function assertAbsent(path: string) {
  try {
    Deno.lstatSync(path);
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return;
    throw error;
  }
  throw Error("Recovery pending: " + path);
}

if (import.meta.main) {
  const [mode, argument] = Deno.args;
  if (mode === "generate-js" || mode === "generate-all" || mode === "recover") {
    await generateSafely(mode, argument);
  } else {
    assertReadable(argument);
    await compile(new Map());
    assertReadable(argument);
    console.log("JavaScript outputs verified: " + jsPaths.length);
  }
}

// Track the whole auto-fit/fill rule, including its source and enclosing conditions.
export function gridRules(path: string, css: string) {
  const rules: string[] = [];
  const scopes: string[] = [];
  const code = css.replace(
    /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    " ",
  );
  for (
    const [, selector, end, columns] of code.matchAll(
      /([^{};]+)\{|(\})|grid-template-columns\s*:\s*(repeat\(\s*auto-(?:fit|fill)\s*,\s*minmax\([^;}]+)/gi,
    )
  ) {
    if (selector) scopes.push(selector.trim());
    else if (end) scopes.pop();
    else {
      for (const part of scopes.at(-1)?.split(",") ?? []) {
        const name = /^\.(adlaire-[\w-]+)$/.exec(part.trim())?.[1];
        if (name) {
          rules.push(
            [path, ...scopes.slice(0, -1), name, columns.replace(/\s+/g, "")]
              .join("|"),
          );
        }
      }
    }
  }
  return rules;
}

export async function browserGrids() {
  const { generateCssFiles } = await import("../CSS/index.ts");
  const rules: string[] = [];
  for (const { path, css } of generateCssFiles()) {
    const source = gridRules(path, css);
    const output = gridRules(path, Deno.readTextFileSync(path));
    if (source.join("\n") !== output.join("\n")) {
      throw Error("Grid source mismatch: " + path);
    }
    rules.push(...source);
  }
  const digest = (rows: string[]) =>
    hash(new TextEncoder().encode(rows.sort().join("\n")));
  const coverage = contract.contractCoverage;
  if (await digest(rules) !== coverage.gridRulesSha256) {
    throw Error("Grid rules differ from the reviewed inventory");
  }
  // These layouts have dedicated admin and narrow-parent fixtures.
  const separate = new Set([
    "adlaire-admin-layout",
    "adlaire-activity-item",
    "adlaire-audit-item",
  ]);
  const grids = rules.map((r) => r.split("|").at(-2)!).filter((n) =>
    !separate.has(n)
  );
  if (await digest(grids) !== coverage.testedGridNamesSha256) {
    throw Error("Grid coverage mismatch");
  }
  return grids;
}

export function checkCompiler(
  pin = contract.denoValidation,
  version = Deno.version.deno,
) {
  const reference =
    "denoland/deno:2.1.4@sha256:3bf75873714baa410dcf7fabaf76d806d20f0ac8a7579df11577b4ed97416e34";
  if (
    pin.dockerReference !== reference ||
    pin.dockerImage + "@" + pin.dockerDigest !== reference ||
    pin.dockerImage !== "denoland/deno:" + version
  ) {
    throw Error("[GN05] Unsupported Deno compiler or cache format: " + version);
  }
}

async function compile(inputs: Bytes): Promise<Bytes> {
  checkCompiler();
  const root = Deno.cwd() + "/";
  const cache = "/tmp/adlaire-deno";
  const write = inputs.size > 0;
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
    const grids = await browserGrids();
    const individual = new Set(
      contract.contractCoverage.individualInteractionHooks,
    );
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
          ) => ({
            hook,
            event,
            stateAttribute,
            stateScope,
            surface,
            individual: individual.has(hook),
          })),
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
      const path = "TypeScript/Editor/" + name + ".ts";
      const source = protectLines(path, emitted(path))
        .replace(
          /^import \{ ([\w, ]+) \} from "\.\/(\w+)\.ts";$/gm,
          (_, names: string, dep: string) => {
            visit(dep);
            if (!/^(\w+, )*\w+$/.test(names)) {
              throw Error(
                "Unsupported import in " + name + ".ts: " + names,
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
      rejectModuleSyntax("Editor", "TypeScript/Editor/" + name + ".ts", source);
      modules.set(
        name,
        "const module_" + name + " = (() => {\n" +
          source.replaceAll(continuation, "") + "\nreturn { " +
          exports.join(", ") + " };\n})();",
      );
      loading.delete(name);
    }
    visit(entry);
    return '(() => {\n"use strict";\n' +
      Array.from(modules.values()).join("\n") +
      "\n})();";
  }

  const outputs = new Map<string, Uint8Array>();
  for (const pair of pairs) {
    const body = pair.generated === "EditorUI/editor.js"
      ? editor("index")
      : interaction(
        pair.source,
        emitted(pair.source),
        emitted("TypeScript/UI/dom.ts"),
      );
    const text = pair.header + "\n" + body + "\n";
    if (!pair.parityTerms.every((term) => text.includes(term))) {
      throw Error("Missing required terms: " + pair.generated);
    }
    const bytes = encoder.encode(text);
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
    if (write && bytes.length !== pair.bytes) {
      console.log(
        pair.generated + " byte delta: " + (bytes.length - pair.bytes),
      );
    }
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
    outputs.set(
      contractPath,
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

// Deno emits one declaration per line. Mark continuation lines before
// matching declarations or helper boundaries, then restore them verbatim.

function protectLines(path: string, code: string) {
  if (code.includes(continuation)) {
    throw Error("[R06] Reserved marker: " + path);
  }
  const modes: string[] = [];
  const fail = (i: number) => {
    throw Error(
      "[R06] Ambiguous literal: " + path + " (generated line " + (i + 1) + ")",
    );
  };
  const lines = code.split("\n");
  for (const [i, line] of lines.entries()) {
    if (modes.length) lines[i] = continuation + line;
    let quote = "", escaped = false;
    for (let j = 0; j < line.length; j++) {
      const c = line[j], n = line[j + 1], mode = modes.at(-1);
      if (mode === "comment") {
        if (c === "*" && n === "/") {
          modes.pop();
          j++;
        }
        continue;
      }
      if (escaped) {
        escaped = false;
        continue;
      }
      if (quote || mode === "template") {
        if (c === "\\") {
          escaped = true;
          continue;
        }
        if (quote) {
          if (c === quote) quote = "";
          continue;
        }
        if (c === "`") modes.pop();
        if (c === "$" && n === "{") {
          modes.push("expression");
          j++;
        }
        continue;
      }
      if (c === "/" && n === "/") break;
      if (c === "/" && n === "*") {
        modes.push("comment");
        j++;
        continue;
      }
      if (
        c === "/" &&
        /(?:^|[=(:,!&|?;{}\[>]|\breturn)\s*$/.test(line.slice(0, j))
      ) {
        let group = false;
        for (++j; j < line.length; j++) {
          if (line[j] === "\\") {
            j++;
            continue;
          }
          if (line[j] === "[") group = true;
          if (line[j] === "]") group = false;
          if (!group && line[j] === "/") break;
        }
        if (j >= line.length) fail(i);
        continue;
      }
      if (c === "'" || c === '"') quote = c;
      else if (c === "`") modes.push("template");
      else if (mode === "expression") {
        if (c === "{") modes.push("expression");
        if (c === "}") modes.pop();
      }
    }
    if (quote) fail(i);
  }
  if (modes.length) fail(lines.length - 1);
  return lines.join("\n");
}

// Report the residual statement in compiler output, not a misleading TypeScript line number.
function rejectModuleSyntax(kind: string, path: string, code: string) {
  const lines = code.split("\n");
  const index = lines.findIndex((line) => /^\s*(?:import|export)\b/.test(line));
  if (index !== -1) {
    throw Error(
      `[R06] Unsupported ${kind} module syntax: ${path} (generated line ${
        index + 1
      }) ${lines[index].trim().slice(0, 120)}`,
    );
  }
}

// Inline shared helpers in each classic script without adding browser globals.
export function interaction(path: string, source: string, shared: string) {
  source = protectLines(path, source);
  shared = protectLines("TypeScript/UI/dom.ts", shared);
  const dependency =
    /^import \{ ([\w, ]+) \} from "(?:\.|\.\.\/UI)\/dom\.ts";$/m;
  if (!dependency.test(source)) {
    throw Error("[R06] Expected shared DOM import: " + path + " (dom.ts)");
  }
  const local = source.replace(dependency, "").replace(
    /^\/\/\/ <reference lib="dom" \/>\s*/,
    "",
  ).trim().replace(/^\/\* Adlaire-Design [^\n]*?\*\/\s*/, "");
  let helpers = shared.replace(/^export (?=(?:function|const|class) \w+)/gm, "")
    .replace(/^\/\/\/ <reference lib="dom" \/>\s*/, "");
  const required = dependency.exec(source)![1].split(",").map((name) =>
    name.trim()
  );
  if (
    !required.every((n) => /^\w+$/.test(n)) ||
    new Set(required).size !== required.length
  ) {
    throw Error(
      "[R06] Unsupported DOM import: " + path + " " + required.join(", "),
    );
  }
  const needsClipboard = path === "TypeScript/UI/components.ts" ||
    path === "TypeScript/UI/content.ts";
  if (needsClipboard !== required.includes("writeClipboardText")) {
    throw Error("Clipboard dependency mismatch: " + path);
  }
  const clipboard =
    /^const writeClipboardText\s*=\s*\(\(\)\s*=>\s*\{[\s\S]*?^\}\)\(\);$/gm;
  const groups = helpers.match(clipboard);
  if (
    groups?.length !== 1 ||
    !groups[0].includes("function writeClipboardText(")
  ) {
    throw Error(
      "[R06] Invalid clipboard helper boundaries: TypeScript/UI/dom.ts writeClipboardText for " +
        path,
    );
  }
  if (!required.includes("writeClipboardText")) {
    helpers = helpers.replace(clipboard, "").trim();
  }
  rejectModuleSyntax("UI", "TypeScript/UI/dom.ts", helpers);
  // Only remove standalone function declarations in the pinned compiler's
  // exact output shape. Any other reference (including indirect use) keeps it.
  const declarations =
    /^function (\w+)\([^\n)]*\) \{\n(?:[ \t].*\n|\n)*^\}\n?/gm;
  helpers = helpers.replace(declarations, (body, name: string) => {
    if (required.includes(name)) return body;
    const references = helpers.match(new RegExp("\\b" + name + "\\b", "g"));
    return references?.length === 1 ? "" : body;
  });
  for (const name of required) {
    if (helpers.split("function " + name + "(").length !== 2) {
      throw Error(
        "Missing or duplicate DOM dependency: " + name + " in " + path,
      );
    }
  }
  rejectModuleSyntax("UI", path, local);
  return '(() => {\n"use strict";\n' + helpers.replaceAll(continuation, "") +
    "\n" + local.replaceAll(continuation, "") + "\n})();";
}

interface Entry {
  path: string;
  originalSize: number;
  originalHash: string;
  size: number;
  sha256: string;
  backup?: string;
}
interface Journal {
  // Earlier records did not identify their temporary aliases.
  transaction?: string;
  checksum: string;
  mode: Mode;
  entries: Entry[];
}

function encode(bytes: Uint8Array) {
  let data = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(data);
}

async function record(
  mode: Mode,
  files: Bytes,
  originals: Bytes,
  transaction: string,
) {
  const entries: Entry[] = [];
  for (const [path, original] of originals) {
    const bytes = files.get(path)!;
    const originalHash = await hash(original);
    const sha256 = await hash(bytes);
    const entry: Entry = {
      path,
      originalSize: original.length,
      originalHash,
      size: bytes.length,
      sha256,
    };
    if (originalHash !== sha256) entry.backup = encode(original);
    entries.push(entry);
  }
  const payload = { mode, entries, transaction };
  const checksum = await hash(encoder.encode(JSON.stringify(payload)));
  const data = encoder.encode(JSON.stringify({ ...payload, checksum }));
  await publishJournal(data);
  return data;
}

// A failed or incomplete write stays separate and blocks the next writer.
async function publishJournal(data: Uint8Array) {
  await Deno.writeFile(pendingPath, data, { createNew: true, mode: 0o600 });
  verify(new Map([[pendingPath, data]]));
  await Deno.link(pendingPath, recoveryPath);
  verify(new Map([[recoveryPath, data], [pendingPath, data]]));
  await Deno.remove(pendingPath);
}

// Validate the entire record before touching any target. Never take paths from
// an unchecked record. The original content is embedded in the journal itself.
async function loadRecovery(data: Uint8Array) {
  const journal = parseUniqueJson(
    new TextDecoder("utf-8", { fatal: true }).decode(data),
  ) as Journal;
  const { mode, entries, checksum, transaction } = journal;
  if (
    (transaction !== undefined &&
      (typeof transaction !== "string" ||
        !/^[a-f0-9-]{36}$/.test(transaction))) ||
    await hash(
        encoder.encode(JSON.stringify({ mode, entries, transaction })),
      ) !== checksum
  ) throw Error("Invalid recovery checksum: " + recoveryPath);
  if (
    !["generate-css", "generate-js", "generate-all"].includes(mode) ||
    !Array.isArray(entries) ||
    JSON.stringify(entries.map((e) => e.path)) !== JSON.stringify(targets(mode))
  ) throw Error("Invalid recovery inventory");
  const originals: Bytes = new Map(), installed: Bytes = new Map();
  for (
    const { path, originalSize, originalHash, size, sha256, backup } of entries
  ) {
    const current = snapshot([path]).get(path)!;
    const original = backup === undefined
      ? current
      : Uint8Array.from(atob(backup), (c) => c.charCodeAt(0));
    if (
      original.length !== originalSize ||
      await hash(original) !== originalHash || !Number.isSafeInteger(size) ||
      size < 0 ||
      !/^[a-f0-9]{64}$/.test(sha256) ||
      (originalHash === sha256) !== (backup === undefined)
    ) throw Error("Invalid backup: " + path);
    originals.set(path, original);
    const actual = await hash(current);
    if (actual === originalHash) continue;
    if (actual !== sha256 || current.length !== size) {
      throw Error("Concurrent change during recovery: " + path);
    }
    installed.set(path, current);
  }
  return { originals, installed, entries, transaction };
}

// A renamed file can still have writers. Keep its inode reachable after
// unlink, including when rolling back. Only the owner may retire these links.
async function retain(
  path: string,
  displaced: string,
  expected: Uint8Array,
  retained: Bytes,
) {
  try {
    await Deno.mkdir("Work", { mode: 0o700 });
  } catch (error) {
    if (
      !(error instanceof Deno.errors.AlreadyExists) ||
      !Deno.lstatSync("Work").isDirectory
    ) throw error;
  }
  const archive = "Work/" + displaced.replaceAll("/", "_");
  await Deno.link(displaced, archive);
  retained.set(archive, expected);
  console.log("[GN01] " + path + " retained at " + archive);
  verify(new Map([[archive, expected]]));
}
async function replace(
  path: string,
  expected: Uint8Array,
  bytes: Uint8Array,
  retained: Bytes,
  transaction: string,
  linked: () => void,
) {
  const temp = path + "." + transaction + ".tmp";
  const file = await Deno.open(temp, { createNew: true, write: true });
  const displaced = temp + ".previous";
  try {
    try {
      let offset = 0;
      while (offset < bytes.length) {
        const n = await file.write(bytes.subarray(offset));
        if (!n) throw Error("Short write: " + path);
        offset += n;
      }
    } finally {
      file.close();
    }
    verify(new Map([[temp, bytes], [path, expected]]));
    // Move the actual directory entry aside before checking it. Linking
    // into the vacant name is exclusive, so a competing creation wins.
    await Deno.rename(path, displaced);
    try {
      verify(new Map([[displaced, expected]]));
      await retain(path, displaced, expected, retained);
      await Deno.link(temp, path);
      linked();
    } catch (error) {
      try {
        await Deno.link(displaced, path);
        await Deno.remove(displaced);
      } catch (restore) {
        throw new AggregateError(
          [error, restore],
          "Conflict at " + path + ", displaced file retained at " + displaced +
            ": " + error,
        );
      }
      throw error;
    }
    verify(new Map([[path, bytes], [displaced, expected]]));
    try {
      await Deno.remove(displaced);
    } catch (error) {
      // A failed unlink must not leave a committed target unaccounted for.
      // Only retry our own verified alias, never a replacement file.
      const archive = "Work/" + displaced.replaceAll("/", "_");
      const stat = Deno.lstatSync(displaced), backup = Deno.lstatSync(archive);
      if (
        stat.ino !== null && stat.ino === backup.ino && stat.dev === backup.dev
      ) {
        verify(new Map([[displaced, expected], [archive, expected]]));
        try {
          await Deno.remove(displaced);
        } catch (cause) {
          throw Error(
            "[GN02] verify retained alias " + displaced + " against " +
              archive + " before recovery: " + cause,
          );
        }
      }
      throw Error(
        "[GN02] cleanup failed at " + displaced + "; inspect " + archive +
          " before retry: " + error,
      );
    }
    verify(retained);
  } finally {
    await Deno.remove(temp);
  }
}

async function rollback(
  originals: Bytes,
  installed: Bytes,
  journal: Uint8Array,
  transaction: string,
  retained: Bytes = new Map(),
) {
  const failures: unknown[] = [];
  for (const [path, bytes] of [...installed].reverse()) {
    try {
      const old = originals.get(path)!;
      await replace(
        path,
        bytes,
        old,
        retained,
        transaction + ".restore",
        () => {},
      );
      verify(new Map([[path, old]]));
    } catch (error) {
      failures.push(Error("Could not restore " + path + ": " + error));
    }
  }
  try {
    verify(originals);
  } catch (error) {
    failures.push(error);
  }
  if (failures.length) {
    throw new AggregateError(
      failures,
      "Recovery pending in " + recoveryPath + ": " + failures.join(", "),
    );
  }
  await forget(journal, new Map([...originals, ...retained]));
}

async function forget(journal: Uint8Array, final: Bytes) {
  verify(new Map([[recoveryPath, journal]]));
  verify(final);
  await Deno.remove(recoveryPath);
  try {
    verify(final);
  } catch (error) {
    await publishJournal(journal);
    throw error;
  }
}

async function recover() {
  const journal = snapshot([recoveryPath]).get(recoveryPath)!;
  const { originals, installed, entries, transaction } = await loadRecovery(
    journal,
  );
  verify(new Map([[recoveryPath, journal]]));
  // A second unlink failure can leave the verified working alias behind.
  // Never remove an unrelated path or the retained link itself.
  const aliases: Bytes = new Map();
  const retained: Bytes = new Map();
  const pendingAliases = new Set<string>();
  for (const dir of ["Tokens", "UI", "EditorUI", "Tools/check"]) {
    for (const file of Deno.readDirSync(dir)) {
      if (file.name.endsWith(".tmp.previous")) {
        pendingAliases.add(dir + "/" + file.name);
      }
    }
  }
  for (const entry of entries) {
    const { path } = entry;
    for (const name of pendingAliases) {
      if (!name.startsWith(path + ".")) continue;
      const prefix = path + "." + transaction;
      const restoring = name === prefix + ".restore.tmp.previous";
      if (
        !transaction || entry.backup === undefined ||
        (!restoring && name !== prefix + ".tmp.previous")
      ) {
        throw Error("Unknown displaced file: " + name);
      }
      const archive = "Work/" + name.replaceAll("/", "_");
      const a = Deno.lstatSync(name), b = Deno.lstatSync(archive);
      if (
        !a.isFile || !b.isFile || a.ino === null || a.ino !== b.ino ||
        a.dev !== b.dev
      ) throw Error("Unknown displaced file: " + name);
      const data = Deno.readFileSync(name);
      if (
        (restoring ? entry.sha256 : entry.originalHash) !== await hash(data)
      ) {
        throw Error("Concurrent change: " + archive);
      }
      retained.set(archive, data);
      aliases.set(name, data);
      pendingAliases.delete(name);
    }
  }
  if (pendingAliases.size) {
    throw Error("Unknown displaced file: " + [...pendingAliases].join(", "));
  }
  verify(new Map([...aliases, ...retained, [recoveryPath, journal]]));
  for (const [name, data] of aliases) {
    verify(
      new Map([[name, data], ["Work/" + name.replaceAll("/", "_"), data]]),
    );
    await Deno.remove(name);
  }
  await rollback(
    originals,
    installed,
    journal,
    transaction ?? crypto.randomUUID(),
    retained,
  );
  console.log("Original outputs verified: " + originals.size);
}

export async function install(
  mode: Mode,
  files: Bytes,
  originals: Bytes,
  inputs: Bytes,
  postcheck: () => Promise<void>,
) {
  if (
    [files, originals].some((set) =>
      JSON.stringify([...set.keys()]) !== JSON.stringify(targets(mode))
    )
  ) throw Error("Invalid placement inventory");
  verify(inputs);
  verify(originals);
  const installed: Bytes = new Map();
  const retained: Bytes = new Map();
  const changes = [...files].filter(([path, bytes]) => {
    const old = originals.get(path)!;
    return bytes.length !== old.length || bytes.some((v, i) => v !== old[i]);
  });
  const transaction = crypto.randomUUID();
  const journal = changes.length
    ? await record(mode, files, originals, transaction)
    : undefined;
  try {
    if (journal) {
      const saved = await loadRecovery(journal);
      verify(saved.originals);
      verify(new Map([[recoveryPath, journal]]));
    }
    verify(inputs);
    verify(originals);
    for (const [path, bytes] of changes) {
      await replace(
        path,
        originals.get(path)!,
        bytes,
        retained,
        transaction,
        () => installed.set(path, bytes),
      );
      verify(new Map([[path, bytes]]));
    }
    const expected = new Map([...inputs, ...files, ...retained]);
    verify(expected);
    await postcheck();
    verify(expected);
    if (journal) await forget(journal, expected);
  } catch (error) {
    const failures = [error];
    if (journal) {
      try {
        verify(new Map([[recoveryPath, journal]]));
        await rollback(originals, installed, journal, transaction, retained);
      } catch (failure) {
        failures.push(failure);
      }
    }
    throw new AggregateError(
      failures,
      "Generation failed: " + failures.join(", "),
    );
  }
}
