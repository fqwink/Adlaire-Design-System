import { CSS_TARGETS, type CssTarget } from "./manifest.ts";
import { COMPONENT_CONTRACTS } from "../UI/component-contracts.ts";
import { ruleCssForPath } from "./rules.ts";
import { TOKEN_FILES, tokenCssForPath } from "./tokens.ts";

export interface GeneratedCssFile {
  readonly path: string;
  readonly css: string;
  readonly migrated: boolean;
}

export function renderCssFile(target: CssTarget): GeneratedCssFile {
  const css = target.kind === "token"
    ? tokenCssForPath(target.path)
    : ruleCssForPath(target.path);
  if (css === undefined) {
    throw new Error(`Missing CSS source for ${target.path}`);
  }
  assertCssFirstLine(target, css);
  return {
    path: target.path,
    css,
    migrated: target.migrated,
  };
}

function assertCssFirstLine(target: CssTarget, css: string): void {
  if (
    !css.startsWith(`${target.firstLine}\n`) ||
    !css.slice(target.firstLine.length).trim()
  ) {
    throw new Error(
      `CSS source for ${target.path} must preserve first line: ${target.firstLine}`,
    );
  }
}

const requiredTokens = new Map([
  ["Tokens/colors.css", "--adlaire-color-primary"],
  ["Tokens/typography.css", "--adlaire-font-size-md"],
  ["Tokens/spacing.css", "--adlaire-space-4"],
  ["Tokens/layout.css", "--adlaire-layout-container"],
  ["Tokens/motion.css", "--adlaire-motion-duration-base"],
  ["Tokens/layer.css", "--adlaire-layer-modal"],
  ["Tokens/breakpoints.css", "--adlaire-breakpoint-md"],
  ["Tokens/surface.css", "--adlaire-surface-card"],
  ["Tokens/status.css", "--adlaire-semantic-selected-bg"],
  ["Tokens/effects.css", "--adlaire-shadow-focus-ring"],
]);

const localVariables = new Set([
  "--adlaire-progress-value",
  "--adlaire-range-value",
  "--adlaire-upload-progress",
  "--adlaire-token-swatch-color",
  "--adlaire-preview-compare-position",
  "--adlaire-panel-size",
  "--adlaire-pane-ratio",
]);

const references = (value: string) =>
  Array.from(value.matchAll(/\bvar\(\s*(--adlaire-[\w-]+)/g), (m) => m[1]);
type Graph = Map<string, string[]>;

function checkGraph(graph: Graph, scope: string) {
  const checked = new Set<string>(), visiting = new Set<string>();
  function visit(name: string) {
    if (checked.has(name) || localVariables.has(name)) return;
    const deps = graph.get(name);
    if (!deps) throw Error("Undefined token " + name + " in " + scope);
    if (visiting.has(name)) throw Error("Token cycle " + name + " in " + scope);
    visiting.add(name);
    deps.forEach(visit);
    visiting.delete(name);
    checked.add(name);
  }
  for (const name of graph.keys()) visit(name);
}

export function checkCssRules(files: ReadonlyMap<string, string>) {
  const graphs = new Map<string, Graph>(),
    locations = new Map<string, string>();
  const classes = new Map<string, Set<string>>();
  for (const [path, css] of files) {
    if (path.startsWith("Tokens/") && css.match(/^:root \{/gm)?.length !== 1) {
      throw Error("Expected one :root block in " + path);
    }
    const scope: string[] = [];
    const names = new Set<string>();
    classes.set(path, names);
    for (
      const [, selector, close, name, value] of css.matchAll(
        /([^{};]+)\{|(\})|(--adlaire-[\w-]+)\s*:\s*([^;}]+)/g,
      )
    ) {
      if (selector) {
        scope.push(selector.trim());
        for (const [item] of selector.matchAll(/\.adlaire-[\w-]+/g)) {
          names.add(item);
        }
      } else if (close) {
        if (!scope.pop()) throw Error("Unexpected closing brace: " + path);
      } else if (path.startsWith("Tokens/")) {
        const key = scope.join(" ");
        const graph = graphs.get(key) ?? new Map();
        if (
          graph.has(name) ||
          (locations.has(name) && locations.get(name) !== path)
        ) throw Error("Duplicate token " + name + " in " + path);
        graph.set(name, references(value));
        graphs.set(key, graph);
        locations.set(name, path);
      }
    }
    if (scope.length) throw Error("Truncated CSS: " + path);
  }
  const base = graphs.get(":root");
  if (!base) throw Error("Missing :root tokens");
  for (const [path, name] of requiredTokens) {
    if (!base.has(name) || locations.get(name) !== path) {
      throw Error("Missing required token " + name + " in " + path);
    }
  }
  for (const [scope, graph] of graphs) {
    checkGraph(new Map([...base, ...graph]), scope);
  }
  for (const [path, css] of files) {
    for (const name of references(css)) {
      if (!locations.has(name) && !localVariables.has(name)) {
        throw Error("Undefined token " + name + " in " + path);
      }
    }
  }
  for (const c of COMPONENT_CONTRACTS) {
    for (const selector of c.requiredClasses) {
      if (!c.generatedCss.some((p) => classes.get(p)?.has(selector))) {
        throw Error("Missing required CSS class " + selector + " in " + c.id);
      }
    }
  }
  if (
    !applies(
      files.get("UI/layout.css") ?? "",
      "(max-width: 768px)",
      ".adlaire-app-shell.adlaire-sidebar-collapsed > .adlaire-app-sidebar",
      "display: none",
    )
  ) throw Error("Missing mobile sidebar rule");
  if (
    !applies(
      files.get("UI/components.css") ?? "",
      "(prefers-reduced-motion: reduce)",
      ".adlaire-loading-state::before",
      "animation: none",
    )
  ) throw Error("Missing reduced motion rule");
}

export const applies = (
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

// Reconstruct the expected bytes independently from the declared leaf order.
async function fromSources(target: CssTarget) {
  if (target.kind === "token") {
    return TOKEN_FILES.find((f) => f.path === target.path)?.css;
  }
  const parts: string[] = [];
  for (const name of target.sourceModules) {
    if (name === "rules.ts") continue;
    const url = new URL(name, import.meta.url);
    if (/^import \{ .* \} from "\.\/rules-/m.test(Deno.readTextFileSync(url))) {
      continue;
    }
    const value = Object.values(await import(url.href))[0] as string | {
      css: string;
    };
    parts.push(typeof value === "string" ? value : value.css);
  }
  return parts.join("");
}

export async function validateCss(files: readonly GeneratedCssFile[]) {
  if (files.length !== CSS_TARGETS.length) {
    throw Error("CSS target count mismatch");
  }
  const contents = new Map<string, string>();
  for (const [i, target] of CSS_TARGETS.entries()) {
    const { path, css } = files[i];
    if (target.path !== path || contents.has(path)) {
      throw Error("CSS target order mismatch: " + path);
    }
    assertCssFirstLine(target, css);
    if (css !== await fromSources(target)) {
      throw Error("CSS source mismatch: " + path);
    }
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
    if (!clean.trim().endsWith("}") || !clean.includes("{")) {
      throw Error("Incomplete CSS: " + path);
    }
    contents.set(path, clean);
  }
  checkCssRules(contents);
}
