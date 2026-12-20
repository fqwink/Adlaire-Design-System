import contract from "../../Tools/check/adlaire-design-contracts.json" with {
  type: "json",
};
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
