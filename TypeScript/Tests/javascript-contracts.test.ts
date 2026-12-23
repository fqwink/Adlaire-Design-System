import {
  checkGeneratedJavaScriptTargets,
  GENERATED_JAVASCRIPT_TARGETS,
  generationLock,
  getGeneratedJavaScriptCompilerManifest,
  parseUniqueJson,
} from "../JavaScript/index.ts";

import {
  checkCompiler,
  generateSafely,
  interaction,
} from "../JavaScript/generate.ts";
import { assert, assertEquals, unique, withGlobals } from "./assertions.ts";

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

Deno.test("standalone UI outputs keep their own trigger lookup and clipboard dependencies", () => {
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
      text.match(/function closestBoundTrigger\([^)]*\)/g),
      [
        file === "EditorUI/wysiwyg.js"
          ? "function closestBoundTrigger(source, bindings)"
          : "function closestBoundTrigger(source, bindings, startIndex = 0)",
      ],
      "trigger lookup " + file,
    );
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

function mustReject(action: () => unknown, reason: RegExp) {
  try {
    action();
  } catch (error) {
    assert(reason.test(String(error)), String(error));
    return;
  }
  throw Error("Expected rejection: " + reason);
}

Deno.test("G02 check decoded names in each object before parsing the contract", () => {
  for (
    const text of [
      '{"k":1,"k":2}',
      '{"nested":[{"key":1,"\\u006bey":2}]}',
      '{"a\\"b":1,"a\\u0022b":2}',
      '{"__proto__":1,"__proto__":2}',
    ]
  ) mustReject(() => parseUniqueJson(text), /Duplicate JSON key/);
  const valid = '{"k":"{\\":}","other":{"k":"k"},"rows":[{"k":1},{"k":2}]}';
  assertEquals(
    parseUniqueJson(valid),
    JSON.parse(valid),
    "keys have object scope",
  );
});

Deno.test("G08 refuse ambiguous shared imports and clipboard helper boundaries", () => {
  const path = "TypeScript/UI/forms.ts";
  const source = 'import { booleanState } from "./dom.ts";';
  const shared = "export function booleanState() {}\n";
  const clipboard =
    "export const writeClipboardText = (() => {\n return function writeClipboardText() {};\n})();";
  const ok = () => interaction(path, source, shared + clipboard);
  assert(
    ok().includes("function booleanState(") &&
      !ok().includes("writeClipboardText"),
    "helper selection",
  );
  mustReject(
    () =>
      interaction(
        path,
        source.replace("booleanState", "booleanState as formState"),
        shared + clipboard,
      ),
    /Unsupported DOM import/,
  );
  mustReject(
    () => interaction(path, source, shared),
    /clipboard helper boundaries/,
  );
  mustReject(
    () => interaction(path, source, shared + shared + clipboard),
    /duplicate DOM dependency/,
  );
  mustReject(() => interaction(path, source, clipboard), /Missing/);
  for (
    const syntax of [
      "  export default 3;",
      " import './other.ts';",
      " export { foo };",
    ]
  ) {
    mustReject(
      () => interaction(path, source + "\n" + syntax, shared + clipboard),
      /R06.*Unsupported UI module syntax.*forms.ts.*generated line/,
    );
  }
  mustReject(
    () => interaction(path, source.replace("{ ", "{\n"), shared + clipboard),
    /Expected shared DOM import.*forms.ts/,
  );
});

// Exercise the entry point with a failed compiler and an isolated I/O model.
Deno.test("G03 G07 type check fails before writes and releases only its own lock", async () => {
  const deno = Deno;
  let lock: Uint8Array | undefined;
  const files: string[] = [];
  const io = {
    version: deno.version,
    build: deno.build,
    errors: deno.errors,
    execPath: deno.execPath,
    readDirSync: deno.readDirSync,
    readFileSync: (path: string) =>
      path === generationLock && lock ? lock : deno.readFileSync(path),
    lstatSync: (path: string) =>
      path === generationLock && lock ? { isFile: true } : deno.lstatSync(path),
    writeFile(path: string, bytes: Uint8Array) {
      assert(path === generationLock && !lock, "unexpected write " + path);
      lock = bytes;
    },
    remove(path: string) {
      assert(path === generationLock && lock, "unexpected removal");
      lock = undefined;
    },
    Command: class {
      constructor(_exec: string, { args }: { args: string[] }) {
        assert(
          lock && args[0] === "check" && args.includes("--no-npm"),
          "type check must run while locked",
        );
        files.push(...args);
      }
      output() {
        return { success: false };
      }
    },
  };
  await withGlobals({ Deno: io }, async () => {
    for (
      const mode of ["generate-all", "generate-css", "generate-js"] as const
    ) {
      files.length = 0;
      let failed = false;
      try {
        await generateSafely(mode);
      } catch (error) {
        assert(
          String(error).includes("Deno failed: check"),
          "unexpected failure " + String(error),
        );
        failed = true;
      }
      assert(failed && !lock, "type failure or lock not handled");
      assert(
        files.includes("TypeScript/JavaScript/generate.ts"),
        "generator missing",
      );
      if (mode !== "generate-css") {
        assert(
          files.includes("TypeScript/UI/forms.ts") &&
            files.includes("TypeScript/UI/dom.ts"),
          "UI entry or dependency missing",
        );
      }
      if (mode !== "generate-js") {
        assert(files.includes("TypeScript/CSS/tokens.ts"), "tokens missing");
      }
    }
    lock = new TextEncoder().encode("other");
    await generateSafely("generate-js").then(() => {
      throw Error("concurrent write");
    }, (error) => {
      assert(
        String(error).includes("recovery pending"),
        "unexpected conflict result",
      );
    });
    assert(
      new TextDecoder().decode(lock) === "other",
      "other writer lock removed",
    );
  });
});
Deno.test("GN05 check compiler format, runtime and approved reference together", () => {
  const pin = JSON.parse(
    Deno.readTextFileSync("Tools/check/adlaire-design-contracts.json"),
  ).denoValidation;
  checkCompiler(pin);
  for (const key of ["dockerDigest", "dockerImage", "dockerReference"]) {
    mustReject(() => checkCompiler({ ...pin, [key]: "other" }), /GN05/);
  }
  mustReject(() => checkCompiler(pin, "0.0.0"), /GN05/);
});
Deno.test("JS01 JS02 JS03 preserve multiline literals and reject module syntax independently", () => {
  const shared =
    "export function value(){return `a\nexport total\nexport const total = 1\nb`;}\n" +
    "/*\nexport default 1;\n*/\nexport const writeClipboardText = (() => {\n return function writeClipboardText() {};\n})();";
  const source =
    'import { value } from "./dom.ts";\nconst expected=`a\nexport total\nexport const total = 1\nb`;\nif(value()!==expected) throw Error("literal changed");';
  const out = interaction("TypeScript/UI/forms.ts", source, shared);
  assertEquals(out.split("export total").length, 3, "shared and local text");
  assert(out.includes("export default 1;"), "comment retained");
  mustReject(
    () =>
      interaction(
        "TypeScript/UI/forms.ts",
        source + "\nexport default 1;",
        shared,
      ),
    /R06.*line/,
  );
  mustReject(
    () => interaction("TypeScript/UI/forms.ts", source + "`", shared),
    /R06.*line/,
  );
});
Deno.test("JS03 keep transitive DOM dependencies in every standalone output", async () => {
  const shared = "function parent() {\n  return child();\n}\n" +
    "function child() {\n  return 42;\n}\n" +
    "export const writeClipboardText = (() => {\n return function writeClipboardText() {};\n})();";
  for (
    const file of [
      "UI/components",
      "UI/forms",
      "UI/content",
      "EditorUI/wysiwyg",
    ]
  ) {
    const clip = /components|content/.test(file) ? ", writeClipboardText" : "";
    const path = "TypeScript/" + file + ".ts";
    const source = "import { parent" + clip +
      ' } from "./dom.ts";\nif(parent()!==42) throw Error("child");';
    const result = interaction(path, source, shared);
    const extra = "export function unused() {\n  return 100;\n}\n";
    assertEquals(
      interaction(path, source, extra + shared),
      result,
      "JS03 unchanged bytes " + file,
    );
    assert(result.includes("function child("), "JS03 indirect " + file);
    await import(
      "data:text/javascript," + encodeURIComponent(result) + "#" + file
    );
  }
});
