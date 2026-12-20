import {
  CSS_COMPILER_REQUIRED_FILES,
  CSS_TARGETS,
  cssCompilerSourceModules,
  cssTargetPaths,
  FORBIDDEN_CSS_COMPILER_PATHS,
} from "./manifest.ts";
import { type GeneratedCssFile, renderCssFile } from "./emit.ts";

export * from "./manifest.ts";
export * from "./tokens.ts";
export * from "./rules.ts";
export * from "./targets.ts";
export * from "./emit.ts";

export interface CssCompilerManifest {
  readonly commandName: "generate-css";
  readonly checkName: "check-generated-css";
  readonly requiredFiles: readonly string[];
  readonly forbiddenPaths: readonly string[];
  readonly sourceModules: readonly string[];
  readonly targets: readonly string[];
}

export function generateCssFiles(): readonly GeneratedCssFile[] {
  return CSS_TARGETS.map(renderCssFile);
}

export function getCssCompilerManifest(): CssCompilerManifest {
  return {
    commandName: "generate-css",
    checkName: "check-generated-css",
    requiredFiles: CSS_COMPILER_REQUIRED_FILES,
    forbiddenPaths: FORBIDDEN_CSS_COMPILER_PATHS,
    sourceModules: cssCompilerSourceModules(),
    targets: cssTargetPaths(),
  };
}

type DenoLike = {
  readonly args?: readonly string[];
  readTextFile?: (path: string) => Promise<string>;
  exit?: (code?: number) => never;
};

declare const Deno: DenoLike | undefined;

function printLine(line: string): void {
  globalThis.console.log(line);
}

async function checkGeneratedCss(
  files: readonly GeneratedCssFile[],
): Promise<number> {
  if (typeof Deno === "undefined" || !Deno.readTextFile) {
    throw new Error("check-generated-css requires Deno.readTextFile.");
  }
  let failures = 0;
  for (const file of files) {
    const current = await Deno.readTextFile(file.path);
    if (current !== file.css) {
      printLine(`generated CSS mismatch: ${file.path}`);
      failures += 1;
    }
  }
  return failures;
}

async function main(args: readonly string[]): Promise<void> {
  const command = args[0] ?? "--list";

  if (command === "--list") {
    getCssCompilerManifest().targets.forEach(printLine);
    return;
  }

  if (command === "generate-css") {
    const { generateSafely } = await import("../JavaScript/generate.ts");
    await generateSafely("generate-css", () => {
      const encoder = new TextEncoder();
      return Promise.resolve(
        new Map(
          generateCssFiles().map(
            (file) => [file.path, encoder.encode(file.css)],
          ),
        ),
      );
    });
    cssTargetPaths().forEach((path) => printLine(`generated ${path}`));
    return;
  }

  if (command === "check-generated-css") {
    const failures = await checkGeneratedCss(generateCssFiles());
    if (failures > 0) {
      Deno?.exit?.(1);
      return;
    }
    printLine("check-generated-css-ok");
    return;
  }

  printLine(
    "usage: deno run --allow-read --allow-write TypeScript/CSS/index.ts [--list|generate-css|check-generated-css]",
  );
  Deno?.exit?.(1);
}

if (typeof Deno !== "undefined" && import.meta.main) {
  await main(Deno.args ?? []);
}
