import type {
  CodeData,
  EditorBlock,
  EditorDocument,
  EditorTool,
  HeadingData,
  InlineContent,
  InlineMark,
  ListData,
  ParagraphData,
  PasteEvent,
  UnsupportedData,
} from "./types.ts";

export function createEmptyDocument(
  id = "document",
  schemaVersion = "1.0.0",
): EditorDocument {
  return { id, schemaVersion, blocks: [] };
}

export function cloneDocument(document: EditorDocument): EditorDocument {
  return cloneJson(document);
}

export function cloneJson<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

export function createBlock(
  type: string,
  data: Record<string, unknown> = {},
  id = createId(type),
): EditorBlock {
  const initial = Object.keys(data).length === 0
    ? defaultBlockTools().find((tool) => tool.type === type)?.create?.()
    : undefined;
  return {
    id,
    type,
    data: isRecord(initial) ? initial : structuredClone(data),
  };
}

export function createId(prefix = "block"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

// Keep callbacks by reference, including methods defined on a prototype.
function copyTool(tool: EditorTool): EditorTool {
  return {
    type: tool.type,
    kind: tool.kind,
    create: tool.create,
    normalize: tool.normalize,
    validate: tool.validate,
    merge: tool.merge,
    convert: tool.convert,
    onPaste: tool.onPaste,
    allowsChildren: tool.allowsChildren,
    // Built-ins have empty rules. Keep each public copy independent.
    sanitize: tool.sanitize && (
      Object.getPrototypeOf(tool.sanitize) === Object.prototype &&
        !Object.keys(tool.sanitize).length
        ? {}
        : structuredClone(tool.sanitize)
    ),
  };
}

export class ToolRegistry {
  #tools = new Map<string, EditorTool>();

  constructor(tools: EditorTool[] = []) {
    for (const tool of tools) this.register(tool);
  }

  register(tool: EditorTool): void {
    if (
      !tool || typeof tool.type !== "string" || typeof tool.kind !== "string"
    ) {
      throw new Error("Editor tool must define type and kind.");
    }
    if (!tool.type.trim() || !["block", "inline"].includes(tool.kind)) {
      throw new TypeError("Invalid tool type or kind.");
    }
    this.#tools.set(tool.kind + ":" + tool.type, copyTool(tool));
  }

  get(type: string, kind?: EditorTool["kind"]): EditorTool | undefined {
    const tool = kind
      ? this.#tools.get(kind + ":" + type)
      : this.#tools.get("block:" + type) ?? this.#tools.get("inline:" + type);
    return tool && copyTool(tool);
  }
  has(type: string, kind?: EditorTool["kind"]): boolean {
    return kind
      ? this.#tools.has(kind + ":" + type)
      : this.#tools.has("block:" + type) || this.#tools.has("inline:" + type);
  }
  list(): EditorTool[] {
    return Array.from(this.#tools.values(), copyTool);
  }

  values(): EditorTool[] {
    return this.list();
  }
}

export class BlockRegistry extends ToolRegistry {
  override register(tool: EditorTool): void {
    if (tool.kind !== "block") {
      throw new Error(`Tool '${tool.type}' is not a block tool.`);
    }
    super.register(tool);
  }
}

export function createDefaultToolRegistry(
  tools: EditorTool[] = [],
): ToolRegistry {
  return new ToolRegistry([
    ...defaultBlockTools(),
    ...createDefaultInlineTools(),
    ...tools,
  ]);
}

export function createDefaultBlockRegistry(
  tools: EditorTool[] = [],
): BlockRegistry {
  return new BlockRegistry([
    ...defaultBlockTools(),
    ...tools.filter((tool) => tool.kind === "block"),
  ]);
}

export function createDefaultInlineTools(): EditorTool[] {
  return [
    {
      type: "bold",
      kind: "inline",
      normalize: (data) => ({ ...asRecord(data) }),
      validate: () => true,
      sanitize: {},
    },
    {
      type: "italic",
      kind: "inline",
      normalize: (data) => ({ ...asRecord(data) }),
      validate: () => true,
      sanitize: {},
    },
    {
      type: "link",
      kind: "inline",
      normalize: (data) => ({ ...asRecord(data) }),
      validate: (data) => isSafeHref(asRecord(data).href as string),
      sanitize: {},
    },
    {
      type: "code",
      kind: "inline",
      normalize: (data) => ({ ...asRecord(data) }),
      validate: () => true,
      sanitize: {},
    },
    {
      type: "strike",
      kind: "inline",
      normalize: (data) => ({ ...asRecord(data) }),
      validate: () => true,
      sanitize: {},
    },
  ];
}

async function pasteBlock(
  tool: EditorTool,
  raw: unknown,
  fallback?: string,
): Promise<EditorBlock | undefined> {
  if (!isRecord(raw) || !jsonValue(raw)) return;
  if (
    blockFields.has(tool.type) && !validBlockData(tool.type, raw)
  ) throw new TypeError("Invalid paste data: " + tool.type);
  const normalized = tool.normalize ? tool.normalize(cloneJson(raw)) : raw;
  if (
    !isRecord(normalized) || !jsonValue(normalized) ||
    !validBlockData(tool.type, normalized)
  ) {
    if (blockFields.has(tool.type)) {
      throw new TypeError("Invalid normalized paste data: " + tool.type);
    }
    return;
  }
  // Take a detached copy before waiting for asynchronous validation.
  const data = cloneJson(normalized);
  preserveStandardData(tool.type, raw, data);
  if (tool.normalize) {
    const again = tool.normalize(cloneJson(data));
    if (!jsonValue(again) || !sameData(again, data)) {
      throw new TypeError("Unstable paste normalization: " + tool.type);
    }
  }
  if (
    fallback !== undefined && !preservesPasteText(tool.type, data, fallback)
  ) return;
  if (tool.validate && (await tool.validate(cloneJson(data))) !== true) return;
  const block = { id: createId("paste-" + tool.type), type: tool.type, data };
  if (!jsonValue({ blocks: [block] })) return;
  return block;
}

function preservesPasteText(
  type: string,
  data: Record<string, unknown>,
  text: string,
): boolean {
  if (type === "code") return data.code === text;
  if (["paragraph", "quote", "heading", "callout"].includes(type)) {
    return Array.isArray(data.text) &&
      data.text.map((part) => part.type === "hard-break" ? "\n" : part.text)
          .join("") === text;
  }
  // Custom block tools can use a different data shape. Require the original
  // string to survive the fallback conversion in a data field.
  function containsText(value: unknown): boolean {
    return value === text ||
      (isContainer(value) && Object.values(value).some(containsText));
  }
  return !blockFields.has(type) && containsText(data);
}

export async function handlePaste(
  event: PasteEvent,
  registry: ToolRegistry,
  defaultBlock = "paragraph",
): Promise<EditorBlock[]> {
  registry = new ToolRegistry(registry.list());
  const input = structuredClone(event);
  for (const tool of registry.list()) {
    if (tool.kind !== "block" || !tool.onPaste) continue;
    const block = await pasteBlock(
      tool,
      await tool.onPaste(structuredClone(input)),
    );
    if (block) return [block];
  }
  const fallback = registry.get(defaultBlock, "block");
  if (!fallback) throw new Error("Missing paste tool: " + defaultBlock);
  if (input.type === "file" || typeof input.data !== "string") {
    throw new TypeError("No tool accepted this paste.");
  }
  const value = input.data;
  const data = defaultBlock === "code" ? { code: value } : {
    ...(defaultBlock === "heading" ? { level: 2 } : {}),
    text: [{ type: "text", text: value }],
  };
  const block = await pasteBlock(fallback, data, value);
  if (!block) throw new Error("Invalid paste fallback: " + defaultBlock);
  return [block];
}

export function normalizeDocument(
  document: EditorDocument,
  registry: ToolRegistry,
): EditorDocument {
  if (!jsonValue(document)) throw new TypeError("Expected JSON document.");
  document = cloneDocument(document);
  registry = new ToolRegistry(registry.list());
  return {
    id: typeof document?.id === "string" && document.id.length > 0
      ? document.id
      : "document",
    schemaVersion: typeof document?.schemaVersion === "string" &&
        document.schemaVersion.length > 0
      ? document.schemaVersion
      : "1.0.0",
    blocks: Array.isArray(document?.blocks)
      ? document.blocks.map((block) => normalizeSnapshot(block, registry, true))
      : [],
    ...(document?.meta === undefined
      ? {}
      : { meta: cloneJson(asRecord(document.meta)) }),
  };
}

export function normalizeBlock(
  block: EditorBlock,
  registry: ToolRegistry,
  checkPaste = false,
): EditorBlock {
  if (!jsonValue(block)) throw new TypeError("Expected JSON block.");
  // A leaf resolves its only tool before the callback. Freeze the registry
  // once when later child lookups can observe re-registration.
  if (block.children?.length) registry = new ToolRegistry(registry.list());
  return normalizeSnapshot(cloneJson(block), registry, checkPaste);
}

function normalizeSnapshot(
  block: EditorBlock,
  registry: ToolRegistry,
  checkPaste: boolean,
): EditorBlock {
  const rawType = typeof block?.type === "string" && block.type.length > 0
    ? block.type
    : "unsupported";
  const type = registry.has(rawType, "block") ? rawType : "unsupported";
  const rawData = asRecord(cloneJson(block?.data ?? {}));
  if (rawType === "unsupported" && !isRecord(rawData.originalData)) {
    throw new TypeError("Expected original block data.");
  }
  const tool = registry.get(type, "block");
  const data = type === "unsupported" && rawType !== "unsupported"
    ? ({
      originalType: rawType,
      originalData: rawData,
    } satisfies UnsupportedData)
    : tool?.normalize
    ? tool.normalize(rawData)
    : rawData;
  if (!isRecord(data) || !jsonValue(data)) {
    throw new TypeError("Invalid normalization result: " + type);
  }
  if (type === rawType) {
    preserveStandardData(type, block.data, data);
    if (
      checkPaste && !blockFields.has(type) && tool?.normalize &&
      !sameData(data, block.data)
    ) {
      const next = tool.normalize(cloneJson(data));
      if (!jsonValue(next) || !sameData(next, data)) {
        throw new TypeError("Unstable normalization: " + type);
      }
    }
  }
  // The tool may have changed since handlePaste validated its output.
  // The ID only adds a check. It never skips normalization or validation.
  if (
    checkPaste && type === rawType &&
    block.id?.startsWith("paste-" + type + "-") &&
    !sameData(block.data, data)
  ) {
    throw new TypeError("Paste content changed before use: " + type);
  }
  const normalized: EditorBlock = {
    id: typeof block?.id === "string" && block.id.length > 0
      ? block.id
      : createStableFallbackId(rawType, rawData),
    type,
    data: cloneJson(data),
    ...(block?.meta === undefined ? {} : { meta: cloneJson(block.meta) }),
  };
  if (Array.isArray(block?.children) && block.children.length > 0) {
    normalized.children = block.children.map((child) =>
      normalizeSnapshot(child, registry, checkPaste)
    );
  }
  return normalized;
}

export function flattenBlocks(document: EditorDocument): EditorBlock[] {
  const result: EditorBlock[] = [];
  const visit = (blocks: EditorBlock[]) => {
    for (const block of blocks) {
      result.push(block);
      if (block.children) visit(block.children);
    }
  };
  visit(Array.isArray(document?.blocks) ? document.blocks : []);
  return result;
}

export interface BlockLocation {
  block: EditorBlock;
  index: number;
  siblings: EditorBlock[];
  parent: EditorBlock | null;
}

export function findBlockLocation(
  blocks: EditorBlock[],
  blockId: string,
  parent: EditorBlock | null = null,
): BlockLocation | null {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === blockId) return { block, index, siblings: blocks, parent };
    if (block.children) {
      const child = findBlockLocation(block.children, blockId, block);
      if (child) return child;
    }
  }
  return null;
}

export function findBlock(
  document: EditorDocument,
  blockId: string,
): EditorBlock | null {
  return findBlockLocation(document.blocks, blockId)?.block ?? null;
}

export function hasBlockId(document: EditorDocument, blockId: string): boolean {
  return Boolean(findBlock(document, blockId));
}

export function collectBlockIds(blocks: EditorBlock[]): Set<string> {
  const ids = new Set<string>();
  const visit = (items: EditorBlock[]) => {
    for (const block of items) {
      ids.add(block.id);
      if (block.children) visit(block.children);
    }
  };
  visit(blocks);
  return ids;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function normalizeInlineContent(value: unknown): InlineContent[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): InlineContent[] => {
    if (!isRecord(item)) return [];
    if (item.type === "hard-break") return [{ type: "hard-break" }];
    if (item.type !== "text") return [];
    const marks = normalizeMarks(item.marks);
    return [{
      type: "text",
      text: typeof item.text === "string" ? item.text : "",
      ...(marks ? { marks } : {}),
    }];
  });
}

export function sanitizeInlineContent(value: unknown): InlineContent[] {
  return mergeAdjacentText(
    normalizeInlineContent(value).map((item) => {
      if (item.type === "hard-break") return item;
      const marks = item.marks?.filter((mark) =>
        mark.type !== "link" || isSafeHref(mark.href)
      );
      return marks && marks.length > 0
        ? { ...item, marks }
        : { type: "text", text: item.text };
    }),
  );
}

export function validateInlineContent(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  return value.every((item) => {
    if (!isRecord(item)) return false;
    if (item.type === "hard-break") return Object.keys(item).length === 1;
    if (Object.keys(item).some((k) => !["type", "text", "marks"].includes(k))) {
      return false;
    }
    if (
      item.type !== "text" || typeof item.text !== "string" ||
      !item.text.isWellFormed()
    ) return false;
    return item.marks === undefined ||
      (Array.isArray(item.marks) && item.marks.every(isInlineMark));
  });
}

// Keys discarded by the built-in normalizers must never disappear on import.
const blockFields = new Map<string, string[]>([
  ["paragraph", ["text"]],
  ["heading", ["level", "text"]],
  ["quote", ["text"]],
  ["callout", ["text", "tone"]],
  ["code", ["code", "language"]],
  ["file", ["href", "label"]],
  ["image", ["src", "alt"]],
  ["list", ["items", "style"]],
  ["divider", []],
  ["unsupported", ["originalType", "originalData"]],
]);
// Compare the canonical meaning of valid standard inputs. Display-only
// sanitization of malformed drafts still follows the existing recovery rules.
const standardNormalizers = new Map(
  defaultBlockTools().map((t) => [t.type, t.normalize]),
);
function preserveStandardData(type: string, raw: unknown, changed: unknown) {
  if (
    !blockFields.has(type) || sameData(raw, changed) ||
    !validBlockData(type, raw)
  ) return;
  const normalize = standardNormalizers.get(type);
  if (
    !normalize || !validBlockData(type, changed) ||
    !sameData(normalize(raw), normalize(changed))
  ) throw new TypeError("Lossy standard block conversion: " + type);
}
export function retainedFields(
  type: string,
  data: Record<string, unknown>,
): boolean {
  const fields = blockFields.get(type);
  if (fields && Object.keys(data).some((key) => !fields.includes(key))) {
    return false;
  }
  return type !== "list" || !Array.isArray(data.items) ||
    data.items.every((item) =>
      isRecord(item) &&
      Object.keys(item).every((key) => key === "content" || key === "checked")
    );
}

export function validBlockData(type: string, data: unknown): boolean {
  if (!isRecord(data) || !retainedFields(type, data)) return false;
  switch (type) {
    case "unsupported":
      return typeof data.originalType === "string" &&
        isRecord(data.originalData);
    case "code":
      return typeof data.code === "string" && data.code.isWellFormed() &&
        (data.language === undefined || typeof data.language === "string");
    case "heading":
      return isLevel(data.level) &&
        validateInlineContent(data.text);
    case "callout":
      return (data.tone === undefined || typeof data.tone === "string") &&
        validateInlineContent(data.text);
    case "paragraph":
    case "quote":
      return validateInlineContent(data.text);
    case "image":
      return isSafeResource(data.src) &&
        (data.alt === undefined || typeof data.alt === "string");
    case "file":
      return isSafeResource(data.href) &&
        (data.label === undefined || typeof data.label === "string");
    case "list":
      return isListStyle(data.style) &&
        Array.isArray(data.items) &&
        data.items.every((item) =>
          isRecord(item) &&
          (item.checked === undefined || typeof item.checked === "boolean") &&
          validateInlineContent(item.content)
        );
    default:
      return true;
  }
}

function defaultBlockTools(): EditorTool[] {
  return [
    {
      type: "paragraph",
      kind: "block",
      create: (): ParagraphData => ({ text: [] }),
      normalize: (data): ParagraphData => ({
        text: sanitizeInlineContent(asRecord(data).text),
      }),
      validate: (data) => validateInlineContent(asRecord(data).text),
      merge: (left, right): ParagraphData => ({
        text: [
          ...sanitizeInlineContent(asRecord(left).text),
          ...sanitizeInlineContent(asRecord(right).text),
        ],
      }),
      sanitize: {},
    },
    {
      type: "heading",
      kind: "block",
      create: (): HeadingData => ({ level: 2, text: [] }),
      normalize: (data): HeadingData => ({
        level: normalizeLevel(asRecord(data).level),
        text: sanitizeInlineContent(asRecord(data).text),
      }),
      validate: (data) =>
        isLevel(asRecord(data).level) &&
        validateInlineContent(asRecord(data).text),
      merge: (left, right): HeadingData => ({
        level: normalizeLevel(asRecord(left).level),
        text: [
          ...sanitizeInlineContent(asRecord(left).text),
          ...sanitizeInlineContent(asRecord(right).text),
        ],
      }),
      sanitize: {},
    },
    {
      type: "list",
      kind: "block",
      create: (): ListData => ({ style: "unordered", items: [] }),
      normalize: (data): ListData => ({
        style: normalizeListStyle(asRecord(data).style),
        items: normalizeListItems(asRecord(data).items),
      }),
      validate: (data) =>
        isListStyle(asRecord(data).style) &&
        Array.isArray(asRecord(data).items) &&
        (asRecord(data).items as unknown[]).every((x) =>
          (asRecord(x).checked === undefined ||
            typeof asRecord(x).checked === "boolean") &&
          validateInlineContent(asRecord(x).content)
        ),
      merge: (left, right): ListData => ({
        style: normalizeListStyle(asRecord(left).style),
        items: [
          ...normalizeListItems(asRecord(left).items),
          ...normalizeListItems(asRecord(right).items),
        ],
      }),
      sanitize: {},
    },
    {
      type: "code",
      kind: "block",
      create: (): CodeData => ({ code: "" }),
      normalize: (data): CodeData => ({
        code: typeof asRecord(data).code === "string"
          ? asRecord(data).code as string
          : "",
        ...(typeof asRecord(data).language === "string"
          ? { language: asRecord(data).language as string }
          : {}),
      }),
      validate: (data) =>
        typeof asRecord(data).code === "string" &&
        (asRecord(data).language === undefined ||
          typeof asRecord(data).language === "string"),
      merge: (left, right): CodeData => ({
        code: `${String(asRecord(left).code ?? "")}${
          String(asRecord(right).code ?? "")
        }`,
        ...(typeof asRecord(left).language === "string"
          ? { language: asRecord(left).language as string }
          : {}),
      }),
      sanitize: {},
    },
    {
      type: "quote",
      kind: "block",
      create: () => ({ text: [] }),
      normalize: (data) => ({
        text: sanitizeInlineContent(asRecord(data).text),
      }),
      validate: (data) => validateInlineContent(asRecord(data).text),
      merge: (left, right) => ({
        text: [
          ...sanitizeInlineContent(asRecord(left).text),
          ...sanitizeInlineContent(asRecord(right).text),
        ],
      }),
      sanitize: {},
    },
    {
      type: "image",
      kind: "block",
      create: () => ({ src: "", alt: "" }),
      normalize: (data) => ({
        src: String(asRecord(data).src ?? ""),
        alt: String(asRecord(data).alt ?? ""),
      }),
      validate: (data) =>
        isSafeResource(asRecord(data).src) &&
        (asRecord(data).alt === undefined ||
          typeof asRecord(data).alt === "string"),
      sanitize: {},
    },
    {
      type: "file",
      kind: "block",
      create: () => ({ href: "", label: "" }),
      normalize: (data) => ({
        href: String(asRecord(data).href ?? ""),
        label: String(asRecord(data).label ?? ""),
      }),
      validate: (data) =>
        isSafeResource(asRecord(data).href) &&
        (asRecord(data).label === undefined ||
          typeof asRecord(data).label === "string"),
      sanitize: {},
    },
    {
      type: "divider",
      kind: "block",
      create: () => ({}),
      normalize: () => ({}),
      validate: () => true,
      sanitize: {},
    },
    {
      type: "callout",
      kind: "block",
      create: () => ({ tone: "info", text: [] }),
      normalize: (data) => ({
        tone: String(asRecord(data).tone ?? "info"),
        text: sanitizeInlineContent(asRecord(data).text),
      }),
      validate: (data) =>
        (asRecord(data).tone === undefined ||
          typeof asRecord(data).tone === "string") &&
        validateInlineContent(asRecord(data).text),
      allowsChildren: true,
      sanitize: {},
    },
    {
      type: "component",
      kind: "block",
      create: () => ({}),
      normalize: (data) => ({ ...asRecord(data) }),
      validate: () => true,
      allowsChildren: true,
      sanitize: {},
    },
    {
      type: "unsupported",
      kind: "block",
      create: (): UnsupportedData => ({
        originalType: "unknown",
        originalData: {},
      }),
      normalize: (data): UnsupportedData => ({
        originalType: typeof asRecord(data).originalType === "string"
          ? asRecord(data).originalType as string
          : "unknown",
        originalData: asRecord(asRecord(data).originalData),
      }),
      validate: (data) =>
        typeof asRecord(data).originalType === "string" &&
        isRecord(asRecord(data).originalData),
      sanitize: {},
    },
  ];
}

function normalizeMarks(value: unknown): InlineMark[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const marks = value.flatMap((item): InlineMark[] => {
    if (!isInlineMark(item)) return [];
    if (item.type === "link") {
      return [{
        type: "link",
        href: item.href,
        ...(item.title === undefined ? {} : { title: item.title }),
      }];
    }
    return [{ type: item.type }];
  });
  return marks.length > 0 ? marks : undefined;
}

function isInlineMark(value: unknown): value is InlineMark {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  if (
    value.type === "bold" || value.type === "italic" || value.type === "code" ||
    value.type === "strike"
  ) return Object.keys(value).length === 1;
  return Object.keys(value).every((k) =>
    ["type", "href", "title"].includes(k)
  ) && value.type === "link" && typeof value.href === "string" &&
    isSafeHref(value.href) &&
    (value.title === undefined || typeof value.title === "string");
}

function validReference(value: unknown): value is string {
  if (
    typeof value !== "string" || !value ||
    (/[\s\\]/.test(value) ||
      Array.from(value).some((c) =>
        c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127
      )) ||
    value.startsWith("//")
  ) return false;
  return true;
}

export function isSafeResource(value: unknown): value is string {
  return validReference(value) && resourcePath(value);
}

function resourcePath(value: string): boolean {
  if (/^https?:\/\//i.test(value)) {
    try {
      return !!new URL(value).hostname;
    } catch {
      return false;
    }
  }
  return !/^[^/?#]*:/.test(value) && !/^[?#]/.test(value);
}
export function isSafeHref(href: string): boolean {
  return validReference(href) &&
    (resourcePath(href) || /^(?:#|(?:mailto|tel):.)/i.test(href));
}

export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    !isContainer(a) || !isContainer(b) || Array.isArray(a) !== Array.isArray(b)
  ) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && sameData(a[k], b[k]));
}
function isContainer(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object";
}
export function jsonValue(value: unknown, depth = 0): boolean {
  if (depth > 128) return false;
  if (
    value === null || typeof value === "string" || typeof value === "boolean"
  ) return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (!isContainer(value)) return false;
  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) return false;
  if (
    Array.isArray(value) && Object.getPrototypeOf(value) !== Array.prototype
  ) return false;
  const keys = Object.keys(value);
  if (
    Array.isArray(value) && (keys.length !== value.length ||
      keys.some((key, i) => key !== String(i)))
  ) return false;
  if (
    Reflect.ownKeys(value).length !==
      keys.length + (Array.isArray(value) ? 1 : 0)
  ) return false;
  return keys.every((key) => {
    const field = Object.getOwnPropertyDescriptor(value, key);
    return !!field && "value" in field && jsonValue(field.value, depth + 1);
  });
}

function mergeAdjacentText(content: InlineContent[]): InlineContent[] {
  const merged: InlineContent[] = [];
  for (const item of content) {
    const previous = merged[merged.length - 1];
    if (
      previous?.type === "text" && item.type === "text" &&
      JSON.stringify(previous.marks ?? []) === JSON.stringify(item.marks ?? [])
    ) {
      previous.text += item.text;
    } else {
      merged.push(item);
    }
  }
  return merged;
}

function normalizeLevel(value: unknown): HeadingData["level"] {
  return isLevel(value) ? value : 2;
}

function isLevel(value: unknown): value is HeadingData["level"] {
  return value === 1 || value === 2 || value === 3 || value === 4 ||
    value === 5 || value === 6;
}

function normalizeListStyle(value: unknown): ListData["style"] {
  return isListStyle(value) ? value : "unordered";
}

export function isListStyle(value: unknown): value is ListData["style"] {
  return value === "unordered" || value === "ordered" || value === "checklist";
}

function normalizeListItems(value: unknown): ListData["items"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): ListData["items"] => {
    if (!isRecord(item)) return [];
    return [{
      content: sanitizeInlineContent(item.content),
      ...(typeof item.checked === "boolean" ? { checked: item.checked } : {}),
    }];
  });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function createStableFallbackId(
  type: string,
  data: Record<string, unknown>,
): string {
  const encoded = JSON.stringify({ type, data });
  let hash = 0;
  for (let index = 0; index < encoded.length; index += 1) {
    hash = ((hash << 5) - hash + encoded.charCodeAt(index)) | 0;
  }
  return `block-${Math.abs(hash)}`;
}
