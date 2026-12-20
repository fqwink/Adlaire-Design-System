import {
  CSS_TARGETS,
  generateCssFiles,
  getCssCompilerManifest,
} from "../CSS/index.ts";

import { generateSafely } from "../JavaScript/generate.ts";
import { assert, assertEquals, unique, withGlobals } from "./assertions.ts";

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
  const applies = (
    css: string,
    media: string,
    selector: string,
    declaration: string,
  ) => {
    const content = css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (
      const query of content.matchAll(
        /@media\s*([^{]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g,
      )
    ) {
      if (query[1].trim() !== media) continue;
      for (const rule of query[2].matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (
          rule[1].split(",").some((item) => item.trim() === selector) &&
          rule[2].split(";").some((item) => item.trim() === declaration)
        ) return true;
      }
    }
    return false;
  };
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

// Keep the test runner read-only. Model only writes and renames on a private overlay.
Deno.test("CSS generation restores the complete set on early, middle and late failures", async () => {
  const deno = Deno;
  const encoder = new TextEncoder();
  const targets = CSS_TARGETS.map(({ path }) => path);
  const before = new Map(
    targets.map((path) => [path, deno.readFileSync(path)]),
  );
  const outputs = new Map(
    generateCssFiles().map((
      { path, css },
    ) => [path, encoder.encode(css + "\n/* staged */")]),
  );
  for (const failAt of [1, Math.ceil(targets.length / 2), targets.length]) {
    const overlay = new Map<string, Uint8Array>();
    const read = (path: string) => overlay.get(path) ?? deno.readFileSync(path);
    let count = 0;
    const injected = Error("install failure " + failAt);
    const io = {
      version: deno.version,
      build: deno.build,
      lstatSync: deno.lstatSync,
      lstat: deno.lstat,
      readFileSync: read,
      readFile: read,
      open(path: string) {
        assert(!overlay.has(path), "temporary file reused");
        overlay.set(path, new Uint8Array());
        return {
          close() {},
          write(bytes: Uint8Array) {
            overlay.set(path, bytes);
            return bytes.length;
          },
        };
      },
      writeFile(path: string, bytes: Uint8Array) {
        overlay.set(path, bytes);
      },
      rename(from: string, to: string) {
        if (++count === failAt) throw injected;
        const data = overlay.get(from);
        assert(data, "missing staged content");
        overlay.set(to, data);
        overlay.delete(from);
      },
      remove(path: string) {
        assert(overlay.delete(path), "unexpected cleanup " + path);
      },
    };
    await withGlobals({ Deno: io }, async () => {
      try {
        await generateSafely("generate-css", () => Promise.resolve(outputs));
      } catch (error) {
        assert(
          error instanceof AggregateError && error.errors.length === 1 &&
            error.errors[0] === injected,
          "unexpected generation result " + String(error),
        );
        return;
      }
      throw Error("accepted incomplete generation");
    });
    assert(
      [...overlay.keys()].every((path) => before.has(path)),
      "temporary file or lock leaked",
    );
    for (const [path, bytes] of before) {
      const restored = read(path);
      assert(
        restored.length === bytes.length &&
          restored.every((v, i) => v === bytes[i]),
        "rollback mismatch " + path,
      );
    }
  }
});
