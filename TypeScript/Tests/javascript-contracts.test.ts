import {
  checkGeneratedJavaScriptTargets,
  GENERATED_JAVASCRIPT_TARGETS,
  getGeneratedJavaScriptCompilerManifest,
} from "../JavaScript/index.ts";

import { assert, assertEquals, unique } from "./assertions.ts";

Deno.test("generated JavaScript compiler manifest mirrors integrity targets", () => {
  const manifest = getGeneratedJavaScriptCompilerManifest();
  const generatedPaths = GENERATED_JAVASCRIPT_TARGETS.map((target) =>
    target.generated
  );
  const sourcePaths = GENERATED_JAVASCRIPT_TARGETS.map((target) =>
    target.source
  );

  assertEquals(
    manifest.targets,
    generatedPaths,
    "generated JavaScript targets must preserve manifest order",
  );
  assertEquals(
    manifest.sourceFiles,
    sourcePaths,
    "generated JavaScript sources must preserve manifest order",
  );
  assertEquals(
    unique(manifest.targets),
    manifest.targets,
    "generated JavaScript targets must be unique",
  );
  assertEquals(
    manifest.integrityAlgorithm,
    "sha256",
    "generated JavaScript integrity algorithm must stay fixed",
  );
});

Deno.test("each runtime output is inventoried and has a unique entry", async () => {
  const inventory = JSON.parse(
    await Deno.readTextFile("Tools/check/adlaire-design-contracts.json"),
  ).repositoryInventory;
  const targets = GENERATED_JAVASCRIPT_TARGETS.map((pair) => pair.generated);
  assertEquals(
    [...targets].sort(),
    [...inventory.generatedJavaScript].sort(),
    "runtime output coverage",
  );
  assertEquals(
    new Set(GENERATED_JAVASCRIPT_TARGETS.map((pair) => pair.source)).size,
    targets.length,
    "one source per entry",
  );
});

Deno.test("generated JavaScript files keep recorded integrity", async () => {
  const failures = await checkGeneratedJavaScriptTargets(Deno.readFile);

  assertEquals(
    failures,
    [],
    "generated JavaScript files must match recorded headers, sizes, and hashes",
  );
  assert(
    GENERATED_JAVASCRIPT_TARGETS.every((target) =>
      target.sha256.length === 64 && target.bytes > target.header.length
    ),
    "generated JavaScript integrity metadata must be complete",
  );
});

Deno.test("source and output parity failures identify the affected file", async () => {
  const target = GENERATED_JAVASCRIPT_TARGETS[0];
  for (const path of [target.source, target.generated]) {
    const failures = await checkGeneratedJavaScriptTargets((file) =>
      file === path ? Promise.resolve(new Uint8Array()) : Deno.readFile(file)
    );
    assertEquals(
      failures.filter((f) => f.reason === "parityTerm").map(
        (f) => [f.path, f.expected],
      ),
      target.parityTerms.map((term) => [path, term]),
      "missing parity terms",
    );
    assertEquals(
      failures.filter((f) => f.reason !== "parityTerm").map((f) => f.reason),
      path === target.generated ? ["header", "bytes", "sha256"] : [],
      "output diagnostics",
    );
  }
});

Deno.test("contract comparison ignores record order but preserves array order and keys", () => {
  assertEquals({ pair: { source: "a", output: "b" } }, {
    pair: { output: "b", source: "a" },
  }, "equivalent records");
  for (
    const [actual, expected] of [
      [["a", "b"], ["b", "a"]],
      [{ a: undefined }, {}],
      [{ a: 1 }, { b: 1 }],
    ]
  ) {
    let rejected = false;
    try {
      assertEquals(actual, expected, "different records");
    } catch {
      rejected = true;
    }
    assert(rejected, "the comparator must preserve array order and keys");
  }
});

Deno.test("standalone UI outputs contain only required clipboard state", () => {
  for (
    const file of [
      "UI/forms.js",
      "EditorUI/wysiwyg.js",
      "UI/components.js",
      "UI/content.js",
    ]
  ) {
    const text = Deno.readTextFileSync(file);
    assertEquals(
      text.includes("const copyRequests ="),
      file === "UI/components.js" || file === "UI/content.js",
      file,
    );
    assert(
      !/^(?:import |export )/m.test(text) && text.includes("(() => {"),
      "standalone closure " + file,
    );
  }
});
