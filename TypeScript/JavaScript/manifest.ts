interface GenerationContract {
  denoValidation: {
    dockerImage: string;
    dockerDigest: string;
    dockerReference: string;
  };
  generatedCssTargets: { path: string; firstLine: string; kind: string }[];
  generatedJavaScriptPairs: {
    -readonly [K in keyof GeneratedJavaScriptTarget]:
      GeneratedJavaScriptTarget[K];
  }[];
  contractCoverage: {
    individualInteractionHooks: string[];
    gridRulesSha256: string;
    testedGridNamesSha256: string;
    additionalSampleSections: Record<string, string[]>;
  };
  repositoryInventory: {
    generatedCss: string[];
    generatedJavaScript: string[];
    typescriptSources: Record<
      "css" | "ui" | "editorUi" | "editor" | "javascript",
      string[]
    >;
  };
}

export const contractPath = "Tools/check/adlaire-design-contracts.json";
export const generationLock = "Tokens/.adlaire-generation.lock";
export const recoveryPath = "Tokens/.adlaire-recovery.json";
export const pendingPath = recoveryPath + ".pending";

// Check keys before JSON.parse can discard one. Consume whole string tokens,
// including escaped quotes, so braces and colons inside values are inert.
export function parseUniqueJson(text: string): unknown {
  const scopes: Set<string>[] = [];
  for (const { 0: token, index } of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
    if (token === "{") scopes.push(new Set());
    else if (token === "}") scopes.pop();
    else if (/^\s*:/.test(text.slice(index + token.length))) {
      const key: string = JSON.parse(token);
      const keys = scopes.at(-1);
      if (!keys || keys.has(key)) throw Error("Duplicate JSON key: " + key);
      keys.add(key);
    }
  }
  return JSON.parse(text);
}

export function readContract(bytes: Uint8Array) {
  return parseUniqueJson(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  ) as GenerationContract;
}
export const contractBytes = Deno.readFileSync(
  new URL("../../" + contractPath, import.meta.url),
);
export const contract = readContract(contractBytes);

export function assertReadable(owner?: string) {
  if (!owner) {
    for (const dir of ["Tokens", "UI", "EditorUI", "Tools/check"]) {
      for (const item of Deno.readDirSync(dir)) {
        if (item.name.endsWith(".tmp.previous")) {
          throw Error(
            "Generation or recovery pending: " + dir + "/" + item.name,
          );
        }
      }
    }
  }
  for (const path of [generationLock, recoveryPath, pendingPath]) {
    try {
      Deno.lstatSync(path);
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) continue;
      throw e;
    }
    if (
      !owner || !Deno.lstatSync(generationLock).isFile ||
      Deno.readTextFileSync(generationLock) !== owner
    ) throw Error("Generation or recovery pending: " + path);
  }
}
export interface GeneratedJavaScriptTarget {
  readonly label: string;
  readonly source: string;
  readonly generated: string;
  readonly header: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly parityTerms: readonly string[];
}

export const GENERATED_JAVASCRIPT_TARGETS:
  readonly GeneratedJavaScriptTarget[] = contract.generatedJavaScriptPairs;

export function generatedJavaScriptTargetPaths(): readonly string[] {
  return GENERATED_JAVASCRIPT_TARGETS.map((target) => target.generated);
}

export function generatedJavaScriptSourcePaths(): readonly string[] {
  return GENERATED_JAVASCRIPT_TARGETS.map((target) => target.source);
}
