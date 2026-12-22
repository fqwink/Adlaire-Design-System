import {
  applies,
  checkCssRules,
  CSS_TARGETS,
  generateCssFiles,
  getCssCompilerManifest,
  validateCss,
} from "../CSS/index.ts";

import {
  browserGrids,
  generateSafely,
  gridRules,
  install,
} from "../JavaScript/generate.ts";
import {
  assertReadable,
  contract,
  contractBytes,
  contractPath,
  generationLock,
  pendingPath,
  recoveryPath,
} from "../JavaScript/manifest.ts";
import { assert, assertEquals, unique, withGlobals } from "./assertions.ts";

Deno.test("V10 responsive conditions use the approved inclusive breakpoints", () => {
  assert(
    Deno.readTextFileSync("EditorUI/wysiwyg.css").includes(
      "@container adlaire-editor (max-width: 150px)",
    ),
    "WE06 independent parent width",
  );
  const widths = { sm: 480, md: 768, lg: 1024, xl: 1200 };
  const tokens = Deno.readTextFileSync("Tokens/breakpoints.css");
  assertEquals(
    [...tokens.matchAll(/--adlaire-breakpoint-(\w+):\s*(\d+)px;/g)].map(
      (m) => [m[1], +m[2]],
    ),
    Object.entries(widths),
    "V10 Tokens/breakpoints.css",
  );
  const { sm, md, lg } = widths;
  const expected: Record<string, number[]> = {
    "UI/layout.css": [lg, md, sm, md],
    "UI/grid.css": [md, sm],
    "UI/components.css": [sm, sm],
    "UI/forms.css": [sm],
    "UI/content.css": [sm, lg, md, sm],
    "UI/site.css": [md, sm],
    "EditorUI/wysiwyg.css": [md, sm],
    "UI/components.js": [md, md],
    "TypeScript/UI/components.ts": [md, md],
  };
  for (const [path, limits] of Object.entries(expected)) {
    const declarations = [
      ...Deno.readTextFileSync(path).replace(
        /@container adlaire-editor \(max-width: 150px\)/g,
        "",
      ).matchAll(
        /\((min|max)-width:\s*(\d+)px\)/g,
      ),
    ];
    assertEquals(
      declarations.map((m) => m[0]),
      limits.map((w) => "(max-width: " + w + "px)"),
      "V10 " + path,
    );
  }
});

Deno.test("CSS compiler manifest mirrors generated CSS targets", () => {
  const manifest = getCssCompilerManifest();
  const targetPaths = CSS_TARGETS.map((target) => target.path);

  assertEquals(
    manifest.targets,
    targetPaths,
    "manifest targets must preserve CSS_TARGETS order",
  );
  assertEquals(
    unique(manifest.targets),
    manifest.targets,
    "manifest targets must be unique",
  );
  assert(
    manifest.sourceModules.includes("TypeScript/CSS/tokens.ts"),
    "manifest must include token source",
  );
  assert(
    manifest.sourceModules.includes("TypeScript/CSS/rules.ts"),
    "manifest must include CSS rule aggregator",
  );
});

Deno.test("generated CSS files preserve target identity", () => {
  const generated = generateCssFiles();
  const generatedPaths = generated.map((file) => file.path);

  assertEquals(
    generatedPaths,
    CSS_TARGETS.map((target) => target.path),
    "generated CSS order must match targets",
  );

  for (const target of CSS_TARGETS) {
    const file = generated.find((entry) => entry.path === target.path);
    assert(file, `missing generated CSS file for ${target.path}`);
    assertEquals(
      file.css.split("\n")[0],
      target.firstLine,
      `${target.path} first line must match contract`,
    );
    assert(
      file.css.length > target.firstLine.length,
      `${target.path} must contain CSS beyond the identity header`,
    );
  }
});

Deno.test("CSS target source modules stay explicit and covered", () => {
  const manifest = getCssCompilerManifest();
  const requiredFiles = new Set(manifest.requiredFiles);

  for (const target of CSS_TARGETS) {
    assert(
      target.sourceModules.length > 0,
      `${target.path} must list source modules`,
    );
    assertEquals(
      unique([...target.sourceModules]),
      [...target.sourceModules],
      `${target.path} source modules must be unique`,
    );
    assert(
      target.sourceModules.every((source) => source.endsWith(".ts")),
      `${target.path} source modules must be TypeScript files`,
    );
    assert(
      target.kind === "token" || target.sourceModules.includes("rules.ts"),
      `${target.path} must include the shared rules source`,
    );
    for (const source of target.sourceModules) {
      assert(
        requiredFiles.has(`TypeScript/CSS/${source}`),
        `${target.path} source module must be listed in required files: ${source}`,
      );
    }
  }
});

Deno.test("CSS output matches compiled bytes and module order independently", async () => {
  for (const file of generateCssFiles()) {
    const actual = Deno.readTextFileSync(file.path);
    assert(actual === file.css, "stale CSS " + file.path);
    const target = CSS_TARGETS.find((t) => t.path === file.path)!;
    if (target.kind === "token") continue;
    const parts: string[] = [];
    for (const source of target.sourceModules) {
      if (source === "rules.ts") continue;
      const path = "../CSS/" + source;
      const module = await import(path);
      const value = Object.values(module)[0] as string | { css: string };
      // Aggregators re-export a concatenation of their leaf modules.
      const sourceText = Deno.readTextFileSync(new URL(path, import.meta.url));
      if (/^import \{ .* \} from "\.\/rules-/m.test(sourceText)) continue;
      parts.push(typeof value === "string" ? value : value.css);
    }
    assert(
      parts.length > 0 && parts.join("") === actual,
      "wrong CSS module order " + file.path,
    );
  }
});

Deno.test("responsive declarations belong to the actual selector and media condition", () => {
  const compact = (css: string) =>
    applies(
      css,
      "(max-width: 768px)",
      ".adlaire-app-shell.adlaire-sidebar-collapsed > .adlaire-app-sidebar",
      "display: none",
    );
  assert(compact(Deno.readTextFileSync("UI/layout.css")), "mobile sidebar");
  const reduced = (css: string) =>
    applies(
      css,
      "(prefers-reduced-motion: reduce)",
      ".adlaire-loading-state::before",
      "animation: none",
    );
  assert(
    reduced(Deno.readTextFileSync("UI/components.css")),
    "loading indicator",
  );
  const rule =
    "@media (prefers-reduced-motion: reduce) { .adlaire-loading-state::before { animation: none; } }";
  for (
    const decoy of [
      "/*" + rule + "*/",
      rule.replace("state", "state-other"),
      rule.replace("prefers-reduced-motion: reduce", "max-width: 480px"),
    ]
  ) {
    assert(!reduced(decoy), "unrelated rules must not satisfy media coverage");
  }
});

async function refused(action: () => unknown, pattern: RegExp) {
  try {
    await action();
  } catch (error) {
    assert(pattern.test(String(error)), "unexpected error: " + String(error));
    return;
  }
  throw Error("Expected rejection: " + pattern);
}

Deno.test("G04 reject invalid references, duplicate tokens and missing responsive selectors", async () => {
  const valid = new Map(
    generateCssFiles().map(
      (f) => [f.path, f.css.replace(/\/\*[\s\S]*?\*\//g, "")],
    ),
  );
  checkCssRules(valid);
  for (
    const [file, before, after, pattern] of [
      [
        "Tokens/colors.css",
        "#0066cc",
        "var( --adlaire-missing, red )",
        /Undefined token/,
      ],
      [
        "Tokens/colors.css",
        "#0066cc",
        "var(--adlaire-color-primary)",
        /Token cycle/,
      ],
      [
        "Tokens/colors.css",
        "#0066cc",
        "#0066cc; --adlaire-color-primary: red",
        /Duplicate token/,
      ],
      [
        "Tokens/breakpoints.css",
        "--adlaire-breakpoint-md:",
        "--adlaire-breakpoint-probe:",
        /Missing required token/,
      ],
      [
        "UI/layout.css",
        ".adlaire-sidebar-collapsed > .adlaire-app-sidebar",
        ".adlaire-sidebar-collapsed > .another",
        /sidebar/,
      ],
    ] as const
  ) {
    const changed = new Map(valid);
    changed.set(file, valid.get(file)!.replace(before, after));
    await refused(() => checkCssRules(changed), pattern);
  }
});

Deno.test("G05 independently reject header-only, truncated and reordered CSS", async () => {
  const files = generateCssFiles();
  await validateCss(files);
  for (
    const css of [
      CSS_TARGETS[0].firstLine,
      CSS_TARGETS[0].firstLine + "\n",
      files[0].css.slice(0, -10),
    ]
  ) {
    await refused(
      () => validateCss([{ ...files[0], css }, ...files.slice(1)]),
      /CSS/,
    );
  }
  await refused(() => validateCss([...files].reverse()), /order/);
});

// Keep the test runner read-only. Simulate the filesystem, not the transaction.
Deno.test("G01 G06 G07 placement, recovery and verification across failures", async () => {
  const deno = Deno, encoder = new TextEncoder();
  const names = CSS_TARGETS.map((t) => t.path);
  const first = names[0], input = "TypeScript/CSS/tokens.ts";
  const originals = new Map(names.map((p) => [p, encoder.encode("old " + p)]));
  const next = new Map(names.map((p) => [p, encoder.encode("new " + p)]));
  const outside = encoder.encode("written by another process");
  for (
    const fault of [
      1,
      Math.ceil(names.length / 2),
      names.length,
      "input",
      "backup",
      "atRename",
      "atRestore",
      "atRemoval",
      "duringLink",
      "short",
      "restore",
      "external",
      "postcheck",
      "corrupt",
      "success",
    ]
  ) {
    const overlay = new Map(originals);
    let count = 0, injected = false;
    const read = (p: string) => overlay.get(p) ?? deno.readFileSync(p);
    const io = {
      mkdir() {},
      readDirSync() {
        return [];
      },
      version: deno.version,
      build: deno.build,
      errors: deno.errors,
      lstatSync: (p: string) =>
        overlay.has(p) ? { isFile: true } : deno.lstatSync(p),
      readFileSync: read,
      readTextFileSync: (p: string) => new TextDecoder().decode(read(p)),
      writeFile(p: string, b: Uint8Array) {
        assert(!overlay.has(p), "file already exists " + p);
        if (p === pendingPath && fault === "backup") {
          overlay.set(p, b.slice(0, 19));
          throw Error("backup failure");
        }
        overlay.set(p, b);
      },
      open(p: string) {
        assert(!overlay.has(p), "temporary file reused");
        overlay.set(p, new Uint8Array());
        return {
          close() {},
          write(b: Uint8Array) {
            const n = fault === "short" ? Math.min(3, b.length) : b.length;
            const prior = overlay.get(p)!;
            overlay.set(p, new Uint8Array([...prior, ...b.subarray(0, n)]));
            return n;
          },
        };
      },
      link(from: string, to: string) {
        if (fault === "duringLink" && to === first && count === 1) {
          overlay.set(to, outside);
        }
        if (overlay.has(to)) throw Error("injected failure");
        overlay.set(to, overlay.get(from)!);
      },
      rename(from: string, to: string) {
        assert(overlay.has(recoveryPath), "missing journal before rename");
        count++;
        if (
          (fault === "atRename" && count === 1) ||
          (fault === "atRestore" && count === 3)
        ) overlay.set(from, outside);
        if (
          count === fault ||
          (["restore", "external", "corrupt", "atRestore"].includes(
            String(fault),
          ) &&
            count === 2)
        ) {
          if (fault === "external") overlay.set(first, outside);
          throw Error("injected failure");
        }
        if ((fault === "restore" || fault === "corrupt") && count === 3) {
          throw Error("failed rollback");
        }
        const data = overlay.get(from);
        assert(data, "missing staged bytes");
        overlay.set(to, data);
        overlay.delete(from);
      },
      remove(p: string) {
        if (fault === "atRemoval" && p === recoveryPath && !injected) {
          injected = true;
          overlay.set(first, outside);
        }
        assert(overlay.delete(p), "unexpected cleanup " + p);
      },
    };
    await withGlobals({
      Deno: io,
      console: { ...console, log() {/* isolated placement paths */} },
    }, async () => {
      const inputs = new Map([[input, read(input)]]);
      if (fault === "input") overlay.set(input, outside);
      const run = () =>
        install("generate-css", next, originals, inputs, () => {
          assert(
            overlay.has(recoveryPath),
            "backup missing during verification",
          );
          if (fault === "postcheck") throw Error("verification failure");
          return Promise.resolve();
        });
      if (fault === "success" || fault === "short") await run();
      else {
        await refused(
          run,
          /injected failure|backup failure|verification failure|Concurrent change/,
        );
      }
      if (fault === "input" || fault === "backup") {
        assert(count === 0, "premature placement");
      }
      if (fault === "backup") {
        assert(
          overlay.get(pendingPath)?.length === 19 && !overlay.has(recoveryPath),
          "R04 distinguish short journal",
        );
        await refused(() => assertReadable(), /recovery pending/);
        overlay.delete(pendingPath);
      }
      if (
        ["atRename", "atRestore", "atRemoval", "duringLink"].includes(
          String(fault),
        )
      ) {
        assert(
          overlay.has(recoveryPath) && read(first) === outside,
          "R01-R03 retain external version " + fault,
        );
        await refused(() => generateSafely("recover"), /Concurrent change/);
        if (fault === "duringLink") {
          const previous = [...overlay.keys()].find((p) =>
            !p.startsWith("Work/") && p.endsWith(".previous")
          );
          assert(previous, "retain displaced file");
          assertEquals(read(previous), originals.get(first), "same bytes");
          overlay.delete(previous);
        }
        overlay.set(first, originals.get(first)!);
        await generateSafely("recover");
      }
      if (fault === "input") overlay.delete(input);
      if (["external", "restore", "corrupt"].includes(String(fault))) {
        assert(overlay.has(recoveryPath), "missing recovery record");
        await refused(() => assertReadable(), /recovery pending/);
        await refused(() => generateSafely("generate-css"), /recovery pending/);
        const journal = read(recoveryPath);
        if (fault === "corrupt") {
          const tampered = JSON.parse(new TextDecoder().decode(journal));
          tampered.entries[0].size++;
          overlay.set(recoveryPath, encoder.encode(JSON.stringify(tampered)));
          await refused(() => generateSafely("recover"), /Invalid recovery/);
          assert(overlay.has(recoveryPath), "invalid record must be preserved");
          overlay.set(recoveryPath, journal);
        }
        if (fault === "external") {
          await refused(() => generateSafely("recover"), /Concurrent change/);
          assert(read(first) === outside, "third-party bytes overwritten");
          overlay.set(first, originals.get(first)!);
        }
        await generateSafely("recover");
      }
      assert(
        !overlay.has(generationLock) &&
          [...overlay.keys()].filter((p) => !p.startsWith("Work/")).length ===
            names.length,
        "journal, lock or temporary file leaked",
      );
      for (
        const [p, bytes] of fault === "success" || fault === "short"
          ? next
          : originals
      ) {
        assertEquals(read(p), bytes, "byte mismatch " + fault + " " + p);
      }
    });
  }
});

Deno.test("Q14 grid inventory separates conditions, units and alternate fixtures", async () => {
  const grids = await browserGrids();
  assertEquals(grids.length, new Set(grids).size, "unique grid tests");
  const rule =
    "grid-template-columns:repeat(auto-fill,minmax(min(100%,9rem),1fr));";
  const css =
    "@media (max-width: 450px){ /* comment */ .adlaire-one,.adlaire-two {" +
    rule + "} }";
  assertEquals(
    gridRules("x", css),
    ["one", "two"].map((name) =>
      "x|@media (max-width: 450px)|adlaire-" + name +
      "|repeat(auto-fill,minmax(min(100%,9rem),1fr))"
    ),
    "grid identities",
  );
  for (const change of ["9rem", "450px", "auto-fill", "adlaire-one"]) {
    assert(
      gridRules("x", css.replace(change, "changed")).join() !==
        gridRules("x", css).join(),
      "detect " + change,
    );
  }
});
Deno.test("GN01 GN02 GN03 real files retain concurrent writes across all placement paths", async () => {
  const deno = Deno,
    cwd = deno.cwd(),
    base = await deno.makeTempDir({ dir: "/tmp" });
  const css = contract.repositoryInventory.generatedCss,
    js = [...contract.repositoryInventory.generatedJavaScript, contractPath];
  const enc = new TextEncoder();
  try {
    for (
      const [mode, names] of [["generate-css", css], ["generate-js", js], [
        "generate-all",
        [...css, ...js],
      ]] as const
    ) {
      for (const pos of [0, Math.floor(names.length / 2), names.length - 1]) {
        for (const fault of ["before", "append", "unlink", "repeat", "ok"]) {
          const root = await deno.makeTempDir({ dir: base });
          deno.chdir(root);
          for (const dir of ["Tokens", "UI", "EditorUI", "Tools/check"]) {
            deno.mkdirSync(dir, { recursive: true });
          }
          deno.writeFileSync(contractPath, contractBytes);
          const originals = new Map(
            names.map((path) =>
              [
                path,
                path === contractPath
                  ? contractBytes
                  : enc.encode("old" + path),
              ] as const
            ),
          );
          for (const [path, bytes] of originals) {
            deno.writeFileSync(path, bytes);
          }
          const target = names[pos], files = new Map(originals);
          // Reach the fault after real preceding writes, including a JSON
          // placement when the contract is the final JavaScript target.
          for (const path of names) files.set(path, enc.encode("new " + path));
          let hits = 0;
          const handle = deno.openSync(target, { append: true });
          const io = Object.create(deno);
          io.remove = async (path: string) => {
            if (path.startsWith(target + ".") && path.endsWith(".previous")) {
              hits++;
              if (hits === 1 && fault === "append") {
                handle.writeSync(enc.encode("!"));
                handle.syncSync();
              }
              if (fault === "repeat" || (fault === "unlink" && hits === 1)) {
                throw Error("unlink failure");
              }
            }
            await deno.remove(path);
          };
          io.rename = async (from: string, to: string) => {
            if (fault === "before" && from === target) {
              const proc = await new deno.Command(deno.execPath(), {
                args: [
                  "eval",
                  "Deno.writeTextFileSync(Deno.args[0],'!',{append:true})",
                  from,
                ],
              }).output();
              assert(proc.success, "GN03 writer");
            }
            await deno.rename(from, to);
          };
          try {
            await withGlobals({
              Deno: io,
              console: { ...console, log() {/* isolated placement paths */} },
            }, async () => {
              const run = () =>
                install(
                  mode,
                  files,
                  originals,
                  new Map(),
                  () => Promise.resolve(),
                );
              if (fault === "ok") await run();
              else await refused(run, /Concurrent change|unlink failure/);
            });
          } finally {
            handle.close();
          }
          const label = [mode, pos, fault].join(" ");
          for (const [path, original] of originals) {
            const expected = fault === "ok"
              ? files.get(path)
              : path === target && fault === "before"
              ? new Uint8Array([...original, 33])
              : original;
            assertEquals(deno.readFileSync(path), expected, label + " " + path);
          }
          if (fault === "append") {
            const backups = Array.from(deno.readDirSync("Work"));
            assert(
              backups.some((b) =>
                deno.readTextFileSync("Work/" + b.name) ===
                  new TextDecoder().decode(originals.get(target)) + "!"
              ),
              label + " recover append",
            );
          }
          if (fault === "repeat") {
            assert(deno.statSync(recoveryPath).isFile, label + " keep journal");
            // A correct hash and matching inode do not establish ownership.
            const other = target + "." + crypto.randomUUID() + ".tmp.previous";
            const link = "Work/" + other.replaceAll("/", "_");
            deno.writeFileSync(other, originals.get(target)!);
            deno.linkSync(other, link);
            await refused(
              () => generateSafely("recover"),
              /Unknown displaced file/,
            );
            assertEquals(
              deno.readFileSync(other),
              originals.get(target),
              label + " unknown retained",
            );
            deno.removeSync(other);
            await generateSafely("recover");
            assertEquals(
              deno.readFileSync(link),
              originals.get(target),
              label + " unchanged link",
            );
            deno.linkSync(link, other);
            await refused(() => assertReadable(), /recovery pending/);
            deno.removeSync(other);
          }
          if (fault === "unlink" || fault === "ok" || fault === "repeat") {
            await assertReadable();
            for (const dir of ["Tokens", "UI", "EditorUI", "Tools/check"]) {
              assert(
                !Array.from(deno.readDirSync(dir)).some((f) =>
                  f.name.includes(".tmp")
                ),
                label + " no temporary aliases",
              );
            }
          }
        }
      }
    }
  } finally {
    deno.chdir(cwd);
    await deno.remove(base, { recursive: true });
  }
});
