/* Adlaire-Design editor core */
(() => {
"use strict";
const module_document = (() => {
function createEmptyDocument(id = "document", schemaVersion = "1.0.0") {
  return {
    id,
    schemaVersion,
    blocks: []
  };
}
function cloneDocument(document) {
  return cloneJson(document);
}
function cloneJson(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}
function createBlock(type, data = {}, id = createId(type)) {
  const initial = Object.keys(data).length === 0 ? defaultBlockTools().find((tool)=>tool.type === type)?.create?.() : undefined;
  return {
    id,
    type,
    data: isRecord(initial) ? initial : structuredClone(data)
  };
}
function createId(prefix = "block") {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
// Keep callbacks by reference, including methods defined on a prototype.
function copyTool(tool) {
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
    sanitize: tool.sanitize && (Object.getPrototypeOf(tool.sanitize) === Object.prototype && !Object.keys(tool.sanitize).length ? {} : structuredClone(tool.sanitize))
  };
}
class ToolRegistry {
  #tools = new Map();
  constructor(tools = []){
    for (const tool of tools)this.register(tool);
  }
  register(tool) {
    if (!tool || typeof tool.type !== "string" || typeof tool.kind !== "string") {
      throw new Error("Editor tool must define type and kind.");
    }
    if (!tool.type.trim() || ![
      "block",
      "inline"
    ].includes(tool.kind)) {
      throw new TypeError("Invalid tool type or kind.");
    }
    this.#tools.set(tool.kind + ":" + tool.type, copyTool(tool));
  }
  get(type, kind) {
    const tool = kind ? this.#tools.get(kind + ":" + type) : this.#tools.get("block:" + type) ?? this.#tools.get("inline:" + type);
    return tool && copyTool(tool);
  }
  has(type, kind) {
    return kind ? this.#tools.has(kind + ":" + type) : this.#tools.has("block:" + type) || this.#tools.has("inline:" + type);
  }
  list() {
    return Array.from(this.#tools.values(), copyTool);
  }
  values() {
    return this.list();
  }
}
class BlockRegistry extends ToolRegistry {
  register(tool) {
    if (tool.kind !== "block") {
      throw new Error(`Tool '${tool.type}' is not a block tool.`);
    }
    super.register(tool);
  }
}
function createDefaultToolRegistry(tools = []) {
  return new ToolRegistry([
    ...defaultBlockTools(),
    ...createDefaultInlineTools(),
    ...tools
  ]);
}
function createDefaultBlockRegistry(tools = []) {
  return new BlockRegistry([
    ...defaultBlockTools(),
    ...tools.filter((tool)=>tool.kind === "block")
  ]);
}
function createDefaultInlineTools() {
  return [
    {
      type: "bold",
      kind: "inline",
      normalize: (data)=>({
          ...asRecord(data)
        }),
      validate: ()=>true,
      sanitize: {}
    },
    {
      type: "italic",
      kind: "inline",
      normalize: (data)=>({
          ...asRecord(data)
        }),
      validate: ()=>true,
      sanitize: {}
    },
    {
      type: "link",
      kind: "inline",
      normalize: (data)=>({
          ...asRecord(data)
        }),
      validate: (data)=>isSafeHref(asRecord(data).href),
      sanitize: {}
    },
    {
      type: "code",
      kind: "inline",
      normalize: (data)=>({
          ...asRecord(data)
        }),
      validate: ()=>true,
      sanitize: {}
    },
    {
      type: "strike",
      kind: "inline",
      normalize: (data)=>({
          ...asRecord(data)
        }),
      validate: ()=>true,
      sanitize: {}
    }
  ];
}
async function pasteBlock(tool, raw, fallback) {
  if (!isRecord(raw) || !jsonValue(raw)) return;
  if (blockFields.has(tool.type) && !validBlockData(tool.type, raw)) throw new TypeError("Invalid paste data: " + tool.type);
  const normalized = tool.normalize ? tool.normalize(cloneJson(raw)) : raw;
  if (!isRecord(normalized) || !jsonValue(normalized) || !validBlockData(tool.type, normalized)) {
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
  if (fallback !== undefined && !preservesPasteText(tool.type, data, fallback)) return;
  if (tool.validate && await tool.validate(cloneJson(data)) !== true) return;
  const block = {
    id: createId("paste-" + tool.type),
    type: tool.type,
    data
  };
  if (!jsonValue({
    blocks: [
      block
    ]
  })) return;
  return block;
}
function preservesPasteText(type, data, text) {
  if (type === "code") return data.code === text;
  if ([
    "paragraph",
    "quote",
    "heading",
    "callout"
  ].includes(type)) {
    return Array.isArray(data.text) && data.text.map((part)=>part.type === "hard-break" ? "\n" : part.text).join("") === text;
  }
  // Custom block tools can use a different data shape. Require the original
  // string to survive the fallback conversion in a data field.
  function containsText(value) {
    return value === text || isContainer(value) && Object.values(value).some(containsText);
  }
  return !blockFields.has(type) && containsText(data);
}
async function handlePaste(event, registry, defaultBlock = "paragraph") {
  registry = new ToolRegistry(registry.list());
  const input = structuredClone(event);
  for (const tool of registry.list()){
    if (tool.kind !== "block" || !tool.onPaste) continue;
    const block = await pasteBlock(tool, await tool.onPaste(structuredClone(input)));
    if (block) return [
      block
    ];
  }
  const fallback = registry.get(defaultBlock, "block");
  if (!fallback) throw new Error("Missing paste tool: " + defaultBlock);
  if (input.type === "file" || typeof input.data !== "string") {
    throw new TypeError("No tool accepted this paste.");
  }
  const value = input.data;
  const data = defaultBlock === "code" ? {
    code: value
  } : {
    ...defaultBlock === "heading" ? {
      level: 2
    } : {},
    text: [
      {
        type: "text",
        text: value
      }
    ]
  };
  const block = await pasteBlock(fallback, data, value);
  if (!block) throw new Error("Invalid paste fallback: " + defaultBlock);
  return [
    block
  ];
}
function normalizeDocument(document, registry) {
  if (!jsonValue(document)) throw new TypeError("Expected JSON document.");
  document = cloneDocument(document);
  registry = new ToolRegistry(registry.list());
  return {
    id: typeof document?.id === "string" && document.id.length > 0 ? document.id : "document",
    schemaVersion: typeof document?.schemaVersion === "string" && document.schemaVersion.length > 0 ? document.schemaVersion : "1.0.0",
    blocks: Array.isArray(document?.blocks) ? document.blocks.map((block)=>normalizeSnapshot(block, registry, true)) : [],
    ...document?.meta === undefined ? {} : {
      meta: cloneJson(asRecord(document.meta))
    }
  };
}
function normalizeBlock(block, registry, checkPaste = false) {
  if (!jsonValue(block)) throw new TypeError("Expected JSON block.");
  // A leaf resolves its only tool before the callback. Freeze the registry
  // once when later child lookups can observe re-registration.
  if (block.children?.length) registry = new ToolRegistry(registry.list());
  return normalizeSnapshot(cloneJson(block), registry, checkPaste);
}
function normalizeSnapshot(block, registry, checkPaste) {
  const rawType = typeof block?.type === "string" && block.type.length > 0 ? block.type : "unsupported";
  const type = registry.has(rawType, "block") ? rawType : "unsupported";
  const rawData = asRecord(cloneJson(block?.data ?? {}));
  if (rawType === "unsupported" && !isRecord(rawData.originalData)) {
    throw new TypeError("Expected original block data.");
  }
  const tool = registry.get(type, "block");
  const data = type === "unsupported" && rawType !== "unsupported" ? {
    originalType: rawType,
    originalData: rawData
  } : tool?.normalize ? tool.normalize(rawData) : rawData;
  if (!isRecord(data) || !jsonValue(data)) {
    throw new TypeError("Invalid normalization result: " + type);
  }
  if (type === rawType) {
    preserveStandardData(type, block.data, data);
    if (checkPaste && !blockFields.has(type) && tool?.normalize && !sameData(data, block.data)) {
      const next = tool.normalize(cloneJson(data));
      if (!jsonValue(next) || !sameData(next, data)) {
        throw new TypeError("Unstable normalization: " + type);
      }
    }
  }
  // The tool may have changed since handlePaste validated its output.
  // The ID only adds a check. It never skips normalization or validation.
  if (checkPaste && type === rawType && block.id?.startsWith("paste-" + type + "-") && !sameData(block.data, data)) {
    throw new TypeError("Paste content changed before use: " + type);
  }
  const normalized = {
    id: typeof block?.id === "string" && block.id.length > 0 ? block.id : createStableFallbackId(rawType, rawData),
    type,
    data: cloneJson(data),
    ...block?.meta === undefined ? {} : {
      meta: cloneJson(block.meta)
    }
  };
  if (Array.isArray(block?.children) && block.children.length > 0) {
    normalized.children = block.children.map((child)=>normalizeSnapshot(child, registry, checkPaste));
  }
  return normalized;
}
function flattenBlocks(document) {
  const result = [];
  const visit = (blocks)=>{
    for (const block of blocks){
      result.push(block);
      if (block.children) visit(block.children);
    }
  };
  visit(Array.isArray(document?.blocks) ? document.blocks : []);
  return result;
}
function findBlockLocation(blocks, blockId, parent = null) {
  for(let index = 0; index < blocks.length; index += 1){
    const block = blocks[index];
    if (block.id === blockId) return {
      block,
      index,
      siblings: blocks,
      parent
    };
    if (block.children) {
      const child = findBlockLocation(block.children, blockId, block);
      if (child) return child;
    }
  }
  return null;
}
function findBlock(document, blockId) {
  return findBlockLocation(document.blocks, blockId)?.block ?? null;
}
function hasBlockId(document, blockId) {
  return Boolean(findBlock(document, blockId));
}
function collectBlockIds(blocks) {
  const ids = new Set();
  const visit = (items)=>{
    for (const block of items){
      ids.add(block.id);
      if (block.children) visit(block.children);
    }
  };
  visit(blocks);
  return ids;
}
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function normalizeInlineContent(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item)=>{
    if (!isRecord(item)) return [];
    if (item.type === "hard-break") return [
      {
        type: "hard-break"
      }
    ];
    if (item.type !== "text") return [];
    const marks = normalizeMarks(item.marks);
    return [
      {
        type: "text",
        text: typeof item.text === "string" ? item.text : "",
        ...marks ? {
          marks
        } : {}
      }
    ];
  });
}
function sanitizeInlineContent(value) {
  return mergeAdjacentText(normalizeInlineContent(value).map((item)=>{
    if (item.type === "hard-break") return item;
    const marks = item.marks?.filter((mark)=>mark.type !== "link" || isSafeHref(mark.href));
    return marks && marks.length > 0 ? {
      ...item,
      marks
    } : {
      type: "text",
      text: item.text
    };
  }));
}
function validateInlineContent(value) {
  if (!Array.isArray(value)) return false;
  return value.every((item)=>{
    if (!isRecord(item)) return false;
    if (item.type === "hard-break") return Object.keys(item).length === 1;
    if (Object.keys(item).some((k)=>![
        "type",
        "text",
        "marks"
      ].includes(k))) {
      return false;
    }
    if (item.type !== "text" || typeof item.text !== "string" || !item.text.isWellFormed()) return false;
    return item.marks === undefined || Array.isArray(item.marks) && item.marks.every(isInlineMark);
  });
}
// Keys discarded by the built-in normalizers must never disappear on import.
const blockFields = new Map([
  [
    "paragraph",
    [
      "text"
    ]
  ],
  [
    "heading",
    [
      "level",
      "text"
    ]
  ],
  [
    "quote",
    [
      "text"
    ]
  ],
  [
    "callout",
    [
      "text",
      "tone"
    ]
  ],
  [
    "code",
    [
      "code",
      "language"
    ]
  ],
  [
    "file",
    [
      "href",
      "label"
    ]
  ],
  [
    "image",
    [
      "src",
      "alt"
    ]
  ],
  [
    "list",
    [
      "items",
      "style"
    ]
  ],
  [
    "divider",
    []
  ],
  [
    "unsupported",
    [
      "originalType",
      "originalData"
    ]
  ]
]);
// Compare the canonical meaning of valid standard inputs. Display-only
// sanitization of malformed drafts still follows the existing recovery rules.
const standardNormalizers = new Map(defaultBlockTools().map((t)=>[
    t.type,
    t.normalize
  ]));
function preserveStandardData(type, raw, changed) {
  if (!blockFields.has(type) || sameData(raw, changed) || !validBlockData(type, raw)) return;
  const normalize = standardNormalizers.get(type);
  if (!normalize || !validBlockData(type, changed) || !sameData(normalize(raw), normalize(changed))) throw new TypeError("Lossy standard block conversion: " + type);
}
function retainedFields(type, data) {
  const fields = blockFields.get(type);
  if (fields && Object.keys(data).some((key)=>!fields.includes(key))) {
    return false;
  }
  return type !== "list" || !Array.isArray(data.items) || data.items.every((item)=>isRecord(item) && Object.keys(item).every((key)=>key === "content" || key === "checked"));
}
function validBlockData(type, data) {
  if (!isRecord(data) || !retainedFields(type, data)) return false;
  switch(type){
    case "unsupported":
      return typeof data.originalType === "string" && isRecord(data.originalData);
    case "code":
      return typeof data.code === "string" && data.code.isWellFormed() && (data.language === undefined || typeof data.language === "string");
    case "heading":
      return isLevel(data.level) && validateInlineContent(data.text);
    case "callout":
      return (data.tone === undefined || typeof data.tone === "string") && validateInlineContent(data.text);
    case "paragraph":
    case "quote":
      return validateInlineContent(data.text);
    case "image":
      return isSafeResource(data.src) && (data.alt === undefined || typeof data.alt === "string");
    case "file":
      return isSafeResource(data.href) && (data.label === undefined || typeof data.label === "string");
    case "list":
      return isListStyle(data.style) && Array.isArray(data.items) && data.items.every((item)=>isRecord(item) && (item.checked === undefined || typeof item.checked === "boolean") && validateInlineContent(item.content));
    default:
      return true;
  }
}
function defaultBlockTools() {
  return [
    {
      type: "paragraph",
      kind: "block",
      create: ()=>({
          text: []
        }),
      normalize: (data)=>({
          text: sanitizeInlineContent(asRecord(data).text)
        }),
      validate: (data)=>validateInlineContent(asRecord(data).text),
      merge: (left, right)=>({
          text: [
            ...sanitizeInlineContent(asRecord(left).text),
            ...sanitizeInlineContent(asRecord(right).text)
          ]
        }),
      sanitize: {}
    },
    {
      type: "heading",
      kind: "block",
      create: ()=>({
          level: 2,
          text: []
        }),
      normalize: (data)=>({
          level: normalizeLevel(asRecord(data).level),
          text: sanitizeInlineContent(asRecord(data).text)
        }),
      validate: (data)=>isLevel(asRecord(data).level) && validateInlineContent(asRecord(data).text),
      merge: (left, right)=>({
          level: normalizeLevel(asRecord(left).level),
          text: [
            ...sanitizeInlineContent(asRecord(left).text),
            ...sanitizeInlineContent(asRecord(right).text)
          ]
        }),
      sanitize: {}
    },
    {
      type: "list",
      kind: "block",
      create: ()=>({
          style: "unordered",
          items: []
        }),
      normalize: (data)=>({
          style: normalizeListStyle(asRecord(data).style),
          items: normalizeListItems(asRecord(data).items)
        }),
      validate: (data)=>isListStyle(asRecord(data).style) && Array.isArray(asRecord(data).items) && asRecord(data).items.every((x)=>(asRecord(x).checked === undefined || typeof asRecord(x).checked === "boolean") && validateInlineContent(asRecord(x).content)),
      merge: (left, right)=>({
          style: normalizeListStyle(asRecord(left).style),
          items: [
            ...normalizeListItems(asRecord(left).items),
            ...normalizeListItems(asRecord(right).items)
          ]
        }),
      sanitize: {}
    },
    {
      type: "code",
      kind: "block",
      create: ()=>({
          code: ""
        }),
      normalize: (data)=>({
          code: typeof asRecord(data).code === "string" ? asRecord(data).code : "",
          ...typeof asRecord(data).language === "string" ? {
            language: asRecord(data).language
          } : {}
        }),
      validate: (data)=>typeof asRecord(data).code === "string" && (asRecord(data).language === undefined || typeof asRecord(data).language === "string"),
      merge: (left, right)=>({
          code: `${String(asRecord(left).code ?? "")}${String(asRecord(right).code ?? "")}`,
          ...typeof asRecord(left).language === "string" ? {
            language: asRecord(left).language
          } : {}
        }),
      sanitize: {}
    },
    {
      type: "quote",
      kind: "block",
      create: ()=>({
          text: []
        }),
      normalize: (data)=>({
          text: sanitizeInlineContent(asRecord(data).text)
        }),
      validate: (data)=>validateInlineContent(asRecord(data).text),
      merge: (left, right)=>({
          text: [
            ...sanitizeInlineContent(asRecord(left).text),
            ...sanitizeInlineContent(asRecord(right).text)
          ]
        }),
      sanitize: {}
    },
    {
      type: "image",
      kind: "block",
      create: ()=>({
          src: "",
          alt: ""
        }),
      normalize: (data)=>({
          src: String(asRecord(data).src ?? ""),
          alt: String(asRecord(data).alt ?? "")
        }),
      validate: (data)=>isSafeResource(asRecord(data).src) && (asRecord(data).alt === undefined || typeof asRecord(data).alt === "string"),
      sanitize: {}
    },
    {
      type: "file",
      kind: "block",
      create: ()=>({
          href: "",
          label: ""
        }),
      normalize: (data)=>({
          href: String(asRecord(data).href ?? ""),
          label: String(asRecord(data).label ?? "")
        }),
      validate: (data)=>isSafeResource(asRecord(data).href) && (asRecord(data).label === undefined || typeof asRecord(data).label === "string"),
      sanitize: {}
    },
    {
      type: "divider",
      kind: "block",
      create: ()=>({}),
      normalize: ()=>({}),
      validate: ()=>true,
      sanitize: {}
    },
    {
      type: "callout",
      kind: "block",
      create: ()=>({
          tone: "info",
          text: []
        }),
      normalize: (data)=>({
          tone: String(asRecord(data).tone ?? "info"),
          text: sanitizeInlineContent(asRecord(data).text)
        }),
      validate: (data)=>(asRecord(data).tone === undefined || typeof asRecord(data).tone === "string") && validateInlineContent(asRecord(data).text),
      allowsChildren: true,
      sanitize: {}
    },
    {
      type: "component",
      kind: "block",
      create: ()=>({}),
      normalize: (data)=>({
          ...asRecord(data)
        }),
      validate: ()=>true,
      allowsChildren: true,
      sanitize: {}
    },
    {
      type: "unsupported",
      kind: "block",
      create: ()=>({
          originalType: "unknown",
          originalData: {}
        }),
      normalize: (data)=>({
          originalType: typeof asRecord(data).originalType === "string" ? asRecord(data).originalType : "unknown",
          originalData: asRecord(asRecord(data).originalData)
        }),
      validate: (data)=>typeof asRecord(data).originalType === "string" && isRecord(asRecord(data).originalData),
      sanitize: {}
    }
  ];
}
function normalizeMarks(value) {
  if (!Array.isArray(value)) return undefined;
  const marks = value.flatMap((item)=>{
    if (!isInlineMark(item)) return [];
    if (item.type === "link") {
      return [
        {
          type: "link",
          href: item.href,
          ...item.title === undefined ? {} : {
            title: item.title
          }
        }
      ];
    }
    return [
      {
        type: item.type
      }
    ];
  });
  return marks.length > 0 ? marks : undefined;
}
function isInlineMark(value) {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  if (value.type === "bold" || value.type === "italic" || value.type === "code" || value.type === "strike") return Object.keys(value).length === 1;
  return Object.keys(value).every((k)=>[
      "type",
      "href",
      "title"
    ].includes(k)) && value.type === "link" && typeof value.href === "string" && isSafeHref(value.href) && (value.title === undefined || typeof value.title === "string");
}
function validReference(value) {
  if (typeof value !== "string" || !value || /[\s\\]/.test(value) || Array.from(value).some((c)=>c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) || value.startsWith("//")) return false;
  return true;
}
function isSafeResource(value) {
  return validReference(value) && resourcePath(value);
}
function resourcePath(value) {
  if (/^https?:\/\//i.test(value)) {
    try {
      return !!new URL(value).hostname;
    } catch  {
      return false;
    }
  }
  return !/^[^/?#]*:/.test(value) && !/^[?#]/.test(value);
}
function isSafeHref(href) {
  return validReference(href) && (resourcePath(href) || /^(?:#|(?:mailto|tel):.)/i.test(href));
}
function sameData(a, b) {
  if (a === b) return true;
  if (!isContainer(a) || !isContainer(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k)=>Object.hasOwn(b, k) && sameData(a[k], b[k]));
}
function isContainer(v) {
  return v !== null && typeof v === "object";
}
function jsonValue(value, depth = 0) {
  if (depth > 128) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (!isContainer(value)) return false;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  if (Array.isArray(value) && Object.getPrototypeOf(value) !== Array.prototype) return false;
  const keys = Object.keys(value);
  if (Array.isArray(value) && (keys.length !== value.length || keys.some((key, i)=>key !== String(i)))) return false;
  if (Reflect.ownKeys(value).length !== keys.length + (Array.isArray(value) ? 1 : 0)) return false;
  return keys.every((key)=>{
    const field = Object.getOwnPropertyDescriptor(value, key);
    return !!field && "value" in field && jsonValue(field.value, depth + 1);
  });
}
function mergeAdjacentText(content) {
  const merged = [];
  for (const item of content){
    const previous = merged[merged.length - 1];
    if (previous?.type === "text" && item.type === "text" && JSON.stringify(previous.marks ?? []) === JSON.stringify(item.marks ?? [])) {
      previous.text += item.text;
    } else {
      merged.push(item);
    }
  }
  return merged;
}
function normalizeLevel(value) {
  return isLevel(value) ? value : 2;
}
function isLevel(value) {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}
function normalizeListStyle(value) {
  return isListStyle(value) ? value : "unordered";
}
function isListStyle(value) {
  return value === "unordered" || value === "ordered" || value === "checklist";
}
function normalizeListItems(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item)=>{
    if (!isRecord(item)) return [];
    return [
      {
        content: sanitizeInlineContent(item.content),
        ...typeof item.checked === "boolean" ? {
          checked: item.checked
        } : {}
      }
    ];
  });
}
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function createStableFallbackId(type, data) {
  const encoded = JSON.stringify({
    type,
    data
  });
  let hash = 0;
  for(let index = 0; index < encoded.length; index += 1){
    hash = (hash << 5) - hash + encoded.charCodeAt(index) | 0;
  }
  return `block-${Math.abs(hash)}`;
}
return { createEmptyDocument, cloneDocument, cloneJson, createBlock, createId, ToolRegistry, BlockRegistry, createDefaultToolRegistry, createDefaultBlockRegistry, createDefaultInlineTools, handlePaste, normalizeDocument, normalizeBlock, flattenBlocks, findBlockLocation, findBlock, hasBlockId, collectBlockIds, asRecord, normalizeInlineContent, sanitizeInlineContent, validateInlineContent, retainedFields, validBlockData, isSafeResource, isSafeHref, sameData, jsonValue, isListStyle, isRecord };
})();
const module_selection = (() => {
const { findBlock, flattenBlocks } = module_document;
const graphemes = new Intl.Segmenter("ja", {
  granularity: "grapheme"
});
function textBoundary(text, offset) {
  if (!text.isWellFormed() || offset > text.length) return false;
  if (offset === 0 || offset === text.length) return true;
  return graphemes.segment(text).containing(offset)?.index === offset;
}
// Formatting is not a text boundary. Resolve both representations of a
// position in the same UTF-16 string, including breaks and list items.
function inlineBoundary(items, offset, index) {
  let start = 0;
  const content = items.map((entry, i)=>{
    const item = entry;
    const part = item?.type === "hard-break" ? "\n" : typeof item?.text === "string" ? item.text : "";
    if (index !== undefined && i < index) start += part.length;
    return part;
  }).join("");
  return textBoundary(content, start + offset);
}
function isValidPosition(document, position) {
  const block = position && findBlock(document, position.blockId);
  if (!block || position.path !== undefined && !Array.isArray(position.path)) return false;
  let value = block.data;
  let inline;
  const path = position.path ?? [];
  for (const [i, part] of path.entries()){
    if (Array.isArray(value) ? typeof part !== "number" || !Number.isSafeInteger(part) || part < 0 : typeof part !== "string") return false;
    if (typeof value !== "object" || value === null || !Object.hasOwn(value, part)) return false;
    if (Array.isArray(value) && i === path.length - 2 && path[i + 1] === "text" && value[part]?.type === "text") inline = value;
    value = value[part];
  }
  const offset = position.offset;
  if (offset === undefined) return value !== undefined;
  if (!Number.isSafeInteger(offset) || offset < 0) return false;
  if (typeof value === "string") {
    if (inline) {
      return offset <= value.length && value.isWellFormed() && inlineBoundary(inline, offset, path[path.length - 2]);
    }
    return textBoundary(value, offset);
  }
  if (position.path?.length) return false;
  const text = block.data.text;
  if (Array.isArray(text)) return inlineBoundary(text, offset);
  return textBoundary(typeof block.data.code === "string" ? block.data.code : "", offset);
}
function isValidSelection(document, selection) {
  if (selection === null) return true;
  if (!selection || !isValidPosition(document, selection.anchor) || !isValidPosition(document, selection.focus)) return false;
  const { anchor, focus, mode } = selection;
  if (mode === "range") return true;
  if (anchor.blockId !== focus.blockId) return false;
  return mode === "block" || mode === "caret" && anchor.offset === focus.offset && JSON.stringify(anchor.path ?? []) === JSON.stringify(focus.path ?? []);
}
function normalizeSelection(document, selection) {
  if (!selection || !isValidSelection(document, selection)) return null;
  return {
    mode: selection.mode,
    anchor: normalizePosition(selection.anchor),
    focus: normalizePosition(selection.focus)
  };
}
function getFirstBlockPosition(document) {
  const block = document.blocks[0];
  return block ? {
    blockId: block.id
  } : null;
}
function getLastBlockPosition(document) {
  const blocks = flattenBlocks(document);
  const block = blocks[blocks.length - 1];
  return block ? {
    blockId: block.id
  } : null;
}
function getNextBlockPosition(document, blockId) {
  const blocks = flattenBlocks(document);
  const index = blocks.findIndex((block)=>block.id === blockId);
  return index >= 0 && blocks[index + 1] ? {
    blockId: blocks[index + 1].id
  } : null;
}
function getPreviousBlockPosition(document, blockId) {
  const blocks = flattenBlocks(document);
  const index = blocks.findIndex((block)=>block.id === blockId);
  return index > 0 ? {
    blockId: blocks[index - 1].id
  } : null;
}
function sameSelection(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}
function normalizePosition(position) {
  return {
    blockId: position.blockId,
    ...position.path?.length ? {
      path: [
        ...position.path
      ]
    } : {},
    ...typeof position.offset === "number" ? {
      offset: position.offset
    } : {}
  };
}
return { isValidPosition, isValidSelection, normalizeSelection, getFirstBlockPosition, getLastBlockPosition, getNextBlockPosition, getPreviousBlockPosition, sameSelection };
})();
const module_events = (() => {
class EventBus {
  #listeners = new Map();
  subscribe(listener) {
    const key = this.#listeners.get(listener) ?? Symbol();
    this.#listeners.set(listener, key);
    return ()=>{
      if (this.#listeners.get(listener) === key) {
        this.#listeners.delete(listener);
      }
    };
  }
  #queue = [];
  #generation = 0;
  #draining = false;
  // Flush complete transactions in commit order, including edits by subscribers.
  batch(work) {
    if (this.#draining) return work();
    this.#draining = true;
    try {
      return work();
    } finally{
      try {
        for (const deliver of this.#queue)deliver();
      } finally{
        this.#queue.length = 0;
        this.#draining = false;
      }
    }
  }
  emit(event, current = ()=>true) {
    const generation = this.#generation;
    // With no listeners an unobserved document need not be cloned.
    if (!this.#listeners.size) return;
    const listeners = [
      ...this.#listeners
    ];
    const queued = structuredClone(event);
    this.batch(()=>this.#queue.push(()=>this.#deliver(queued, listeners, ()=>generation === this.#generation && current())));
  }
  #deliver(event, listeners, current) {
    for (const [listener, key] of listeners){
      if (this.#listeners.get(listener) !== key) continue;
      if (!current()) break;
      try {
        listener(structuredClone(event));
      } catch (error) {
        console.error("Editor listener failed", event.type, error);
      }
    }
  }
  clear() {
    this.#generation++;
    this.#listeners.clear();
  }
}
function editorError(code, message, blockId, path) {
  return {
    code,
    message,
    ...blockId ? {
      blockId
    } : {},
    ...path ? {
      path
    } : {}
  };
}
return { EventBus, editorError };
})();
const module_validation = (() => {
const { cloneJson, createDefaultBlockRegistry, isRecord, isSafeHref, isSafeResource, jsonValue, normalizeBlock, ToolRegistry, validBlockData } = module_document;
const { isValidSelection } = module_selection;
const { editorError } = module_events;
function sanitizeDocument(document, registry) {
  if (!jsonValue(document)) throw new TypeError("Expected JSON document.");
  document = cloneJson(document);
  if (registry) registry = new ToolRegistry(registry.list());
  return {
    ...document,
    ...document.meta ? {
      meta: cloneJson(document.meta)
    } : {},
    blocks: document.blocks.map((block)=>sanitizeBlock(block, registry))
  };
}
function sanitizeBlock(block, registry) {
  const normalized = registry ? normalizeBlock(block, registry) : block;
  const data = cloneJson(normalized.data ?? {});
  if ([
    "paragraph",
    "quote",
    "heading",
    "callout"
  ].includes(normalized.type)) {
    sanitizeValue(data.text);
  }
  if (normalized.type === "list" && Array.isArray(data.items)) {
    for (const item of data.items){
      if (isRecord(item)) sanitizeValue(item.content);
    }
  }
  if (normalized.type === "image" && !isSafeResource(data.src)) data.src = "";
  if (normalized.type === "file" && !isSafeResource(data.href)) data.href = "";
  return {
    ...normalized,
    ...normalized.meta ? {
      meta: cloneJson(normalized.meta)
    } : {},
    data,
    ...normalized.children ? {
      children: normalized.children.map((child)=>sanitizeBlock(child))
    } : {}
  };
}
function result(errors, warnings = []) {
  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}
function validBlockMeta(meta) {
  if (!isRecord(meta)) return false;
  const range = meta.sourceRange;
  return (meta.createdAt === undefined || typeof meta.createdAt === "string") && (meta.updatedAt === undefined || typeof meta.updatedAt === "string") && (meta.locked === undefined || typeof meta.locked === "boolean") && (meta.validationState === undefined || [
    "valid",
    "invalid",
    "warning"
  ].some((v)=>v === meta.validationState)) && (range === undefined || isRecord(range) && typeof range.start === "number" && typeof range.end === "number" && Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end) && range.start >= 0 && range.end >= range.start);
}
function inspectStructure(document, registry) {
  if (!isRecord(document) || !Array.isArray(document.blocks)) {
    return editorError("document.invalid", "Document needs a blocks array.");
  }
  if (typeof document.id !== "string" || !document.id.trim()) {
    return editorError("document.id.required", "Missing document ID.");
  }
  if (typeof document.schemaVersion !== "string" || !document.schemaVersion.trim()) return editorError("document.schemaVersion.required", "Missing schema.");
  if (Object.keys(document).some((key)=>![
      "id",
      "blocks",
      "schemaVersion",
      "meta"
    ].includes(key))) {
    return editorError("document.invalid", "Use document metadata for extension fields.");
  }
  if (document.meta !== undefined && !isRecord(document.meta)) {
    return editorError("document.meta.invalid", "Invalid document metadata.");
  }
  let recoverable;
  const ids = new Set();
  function visit(blocks, path) {
    for (const [index, block] of blocks.entries()){
      const at = ()=>[
          ...path,
          index
        ];
      if (!isRecord(block) || typeof block.id !== "string" || !block.id.trim() || typeof block.type !== "string" || !block.type.trim() || !isRecord(block.data) || Object.keys(block).some((key)=>![
          "id",
          "type",
          "data",
          "meta",
          "children"
        ].includes(key)) || block.meta !== undefined && !isRecord(block.meta)) {
        return editorError("block.invalid", "Invalid block, ID, type or data.", undefined, at());
      }
      if (block.meta !== undefined && !validBlockMeta(block.meta)) {
        recoverable ??= editorError("block.meta.invalid", "Invalid block metadata.", block.id, at());
      }
      if (ids.has(block.id)) {
        recoverable ??= editorError("block.id.duplicate", "Duplicate block ID.", block.id, at());
      }
      ids.add(block.id);
      if (block.children !== undefined) {
        if (!Array.isArray(block.children) || path.length >= 120) {
          return editorError("block.children.invalid", "Invalid or too deeply nested children.", block.id, at());
        }
        const error = visit(block.children, [
          ...at(),
          "children"
        ]);
        if (error) return error;
        if (block.children.length && registry && !registry.get(block.type, "block")?.allowsChildren) {
          recoverable ??= editorError("block.children.notAllowed", "Nested blocks not allowed.", block.id, at());
        }
      }
    }
  }
  return visit(document.blocks, [
    "blocks"
  ]) ?? recoverable;
}
function inspectDocument(document, registry, selection) {
  const errors = [], warnings = [], pending = [];
  registry ??= createDefaultBlockRegistry();
  const issue = jsonValue(document) ? inspectStructure(document, registry) : editorError("document.invalid", "Expected finite JSON values.");
  if (issue) errors.push(issue);
  else {
    const visit = (blocks)=>{
      for (const block of blocks){
        if (block.type === "unsupported" || !registry?.has(block.type, "block")) {
          warnings.push(editorError("block.unsupported", "Unsupported block is preserved.", block.id));
        }
        if (block.meta && Object.hasOwn(block.meta, "lock")) {
          warnings.push(editorError("block.meta.lock", "Only meta.locked protects a block.", block.id, [
            "meta",
            "lock"
          ]));
        }
        const validFields = validBlockData(block.type, block.data);
        if (!validFields) {
          errors.push(editorError("block.data.invalid", "Invalid block fields.", block.id));
        }
        const validate = registry?.get(block.type, "block")?.validate;
        if (validate && validFields) {
          const error = editorError("block.data.invalid", "Block data is invalid.", block.id);
          try {
            const valid = validate(cloneJson(block.data));
            if (typeof valid === "boolean") {
              if (!valid) errors.push(error);
            } else {
              pending.push(Promise.resolve(valid).then((ok)=>ok === true ? null : error, ()=>error));
            }
          } catch  {
            errors.push(error);
          }
        }
        if (block.children) visit(block.children);
      }
    };
    visit(document.blocks);
    if (selection !== undefined && !isValidSelection(document, selection)) {
      errors.push(editorError("selection.invalid", "Invalid selection."));
    }
  }
  const resolved = result(errors, warnings);
  const current = pending.length ? result([
    ...errors,
    editorError("validation.pending", "Validation is pending.")
  ], warnings) : resolved;
  const ready = pending.length ? Promise.all(pending).then((values)=>result([
      ...errors,
      ...values.filter((v)=>v !== null)
    ], warnings)) : undefined;
  return {
    current,
    ready
  };
}
// Public validation must refer to one version, including across callbacks.
function inspectInput(document, registry, selection) {
  if (!jsonValue(document)) return inspectDocument(document, registry);
  if (selection !== undefined && !jsonValue(selection)) {
    return {
      current: result([
        editorError("selection.invalid", "Invalid selection.")
      ], []),
      ready: undefined
    };
  }
  return inspectDocument(cloneJson(document), registry && new ToolRegistry(registry.list()), cloneJson(selection));
}
function validateDocument(document, registry, selection) {
  return inspectInput(document, registry, selection).current;
}
async function validateDocumentAsync(document, registry, selection) {
  const { current, ready } = inspectInput(document, registry, selection);
  return ready ? await ready : current;
}
function validateBlock(block, registry) {
  return validateDocument({
    id: "validation",
    schemaVersion: "1.0.0",
    blocks: [
      block
    ]
  }, registry);
}
function sanitizeValue(value) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value)sanitizeValue(item);
    return;
  }
  const record = value;
  if (Array.isArray(record.marks)) {
    const marks = record.marks.filter((mark)=>{
      if (!mark || typeof mark !== "object") return false;
      const candidate = mark;
      return !(candidate.type === "link" && (typeof candidate.href !== "string" || !isSafeHref(candidate.href)));
    });
    if (marks.length > 0) {
      record.marks = marks;
    } else {
      delete record.marks;
    }
  }
  if (record.type === "link" && typeof record.href === "string" && !isSafeHref(record.href)) {
    delete record.href;
  }
}
return { sanitizeDocument, sanitizeBlock, validBlockMeta, inspectStructure, inspectDocument, validateDocument, validateDocumentAsync, validateBlock };
})();
const module_commands = (() => {
const { asRecord, cloneJson, collectBlockIds, createDefaultBlockRegistry, createEmptyDocument, findBlock, findBlockLocation, flattenBlocks, isRecord, jsonValue, normalizeBlock, sameData, ToolRegistry, validBlockData } = module_document;
const { inspectDocument, inspectStructure, validBlockMeta } = module_validation;
const { isValidPosition } = module_selection;
const { editorError } = module_events;
const documentCommandHandlers = {
  "insert-block": (document, command, registry)=>runInsertBlock(document, commandPayload(command), registry),
  "delete-block": (document, command)=>runDeleteBlock(document, commandPayload(command)),
  "update-block": (document, command, registry)=>runUpdateBlock(document, commandPayload(command), registry),
  "move-block": (document, command, registry)=>runMoveBlock(document, commandPayload(command), registry),
  "split-block": (document, command, registry)=>runSplitBlock(document, commandPayload(command), registry),
  "merge-block": (document, command, registry)=>runMergeBlock(document, commandPayload(command), registry),
  "set-document-meta": (document, command)=>runSetDocumentMeta(document, commandPayload(command))
};
function applyCommand(document, command, registry) {
  if (!jsonValue(document)) {
    let copy;
    try {
      copy = structuredClone(document);
    } catch  {
      copy = createEmptyDocument();
    }
    return failed(copy, editorError("document.invalid", "Expected a JSON document."));
  }
  const original = cloneJson(document);
  if (registry) registry = new ToolRegistry(registry.list());
  const result = prepareRevision(original, command, registry);
  if (result.changed) {
    const error = inspectDocument(result.document, registry).current.errors.find((e)=>e.code !== "validation.pending");
    if (error) return failed(original, error);
  }
  return {
    ...result,
    document: cloneJson(result.document)
  };
}
// Keep the original public entry point detached even for failed commands.
const prepareCommand = applyCommand;
// Internal only. The controller owns immutable revisions and validates the final batch.
function prepareRevision(document, command, registry = createDefaultBlockRegistry()) {
  if (!command || typeof command.type !== "string") {
    return failed(document, editorError("command.invalid", "Command must be valid."));
  }
  const issue = inspectStructure(document, registry);
  if (issue) return failed(document, issue);
  if (!isRecord(command.payload) || !jsonValue(command)) {
    return failed(document, editorError("command.payload.invalid", "Expected JSON object."));
  }
  const p = command.payload;
  const unlock = command.type === "update-block" && p.data === undefined && isRecord(p.meta) && p.meta.locked === false && Object.keys(p.meta).length === 1;
  const targets = command.type === "merge-block" ? [
    p.sourceBlockId,
    p.targetBlockId
  ] : command.type === "move-block" ? [
    p.blockId,
    p.toParentBlockId
  ] : command.type === "insert-block" ? [
    p.parentBlockId
  ] : [
    p.blockId
  ];
  for (const id of targets){
    if (id === undefined) continue;
    if (typeof id !== "string" || !id.trim()) {
      return failed(document, editorError("command.payload.invalid", "Invalid target ID."));
    }
    const location = findBlockLocation(document.blocks, id);
    if (!location) continue;
    let block = location.block;
    while(block){
      if (block.meta?.locked && !(unlock && block.id === p.blockId)) {
        return failed(document, editorError("block.locked", "Block is locked.", block.id));
      }
      block = block === location.block ? location.parent : findBlockLocation(document.blocks, block.id)?.parent ?? null;
    }
    if ([
      "delete-block",
      "move-block",
      "merge-block"
    ].includes(command.type) && (command.type !== "move-block" || id === p.blockId) && flattenBlocks({
      ...document,
      blocks: location.block.children ?? []
    }).some((b)=>b.meta?.locked)) {
      return failed(document, editorError("block.locked", "A descendant is locked.", id));
    }
  }
  const handler = Object.hasOwn(documentCommandHandlers, command.type) ? documentCommandHandlers[command.type] : undefined;
  if (handler) {
    try {
      const result = handler(document, cloneJson(command), registry);
      if (!result.changed) return result;
      return sameData(document, result.document) ? {
        document,
        changed: false,
        errors: []
      } : result;
    } catch  {
      return failed(document, editorError("command.failed", "Command or tool failed."));
    }
  }
  return failed(document, editorError("command.unknown", `Unknown command '${command.type}'.`));
}
function insertBlock(document, payload, registry) {
  return applyCommand(document, {
    type: "insert-block",
    payload
  }, registry);
}
function deleteBlock(document, payload) {
  return applyCommand(document, {
    type: "delete-block",
    payload
  });
}
function updateBlock(document, payload, registry) {
  return applyCommand(document, {
    type: "update-block",
    payload
  }, registry);
}
function moveBlock(document, payload, registry) {
  return applyCommand(document, {
    type: "move-block",
    payload
  }, registry);
}
function splitBlock(document, payload, registry) {
  return applyCommand(document, {
    type: "split-block",
    payload
  }, registry);
}
function mergeBlock(document, payload, registry) {
  return applyCommand(document, {
    type: "merge-block",
    payload
  }, registry);
}
function setDocumentMeta(document, payload) {
  return applyCommand(document, {
    type: "set-document-meta",
    payload
  });
}
function commandPayload(command) {
  return asRecord(command.payload);
}
function runInsertBlock(document, payload, registry) {
  if (!payload?.block?.id || !payload.block.type) {
    return failed(document, editorError("command.payload.invalid", "insert-block requires a block."));
  }
  const issue = inspectStructure({
    ...document,
    blocks: [
      payload.block
    ]
  }, registry);
  if (issue) return failed(document, issue);
  if (payload.select !== undefined && typeof payload.select !== "boolean") {
    return failed(document, editorError("command.payload.invalid", "Invalid selection flag."));
  }
  const size = payload.parentBlockId ? findBlock(document, payload.parentBlockId)?.children?.length ?? 0 : document.blocks.length;
  if (payload.index !== undefined && !indexInRange(payload.index, size)) {
    return failed(document, editorError("block.index.invalid", "Invalid insertion index."));
  }
  for (const child of flattenBlocks({
    ...document,
    blocks: [
      payload.block
    ]
  })){
    if (!validUpdate(child.type, child.data)) {
      return failed(document, editorError("block.data.invalid", "Invalid block data.", child.id));
    }
  }
  const block = registry ? normalizeBlock(payload.block, registry, true) : cloneJson(payload.block);
  const ids = collectBlockIds(document.blocks);
  for (const child of flattenBlocks({
    ...document,
    blocks: [
      block
    ]
  })){
    if (ids.has(child.id)) {
      return failed(document, editorError("block.id.duplicate", "Duplicate block id: " + child.id, child.id));
    }
    ids.add(child.id);
  }
  if (payload.parentBlockId) {
    const parent = findBlock(document, payload.parentBlockId);
    if (!parent) {
      return failed(document, editorError("block.parent.notFound", "Parent block was not found.", payload.parentBlockId));
    }
    const boundaryError = childBoundaryError(parent, registry);
    if (boundaryError) return failed(document, boundaryError);
    return changed({
      ...document,
      blocks: updateBlockById(document.blocks, parent.id, (target)=>insertChildBlock(target, block, payload.index))
    });
  }
  return changed({
    ...document,
    blocks: insertAt(document.blocks, block, payload.index)
  });
}
function runDeleteBlock(document, payload) {
  if (typeof payload?.blockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "delete-block requires blockId."));
  }
  const issue = inspectStructure(document);
  if (issue) return failed(document, issue);
  const removed = removeBlockById(document.blocks, payload.blockId);
  if (!removed.block) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  return changed({
    ...document,
    blocks: removed.blocks
  });
}
function runUpdateBlock(document, payload, registry) {
  if (typeof payload?.blockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "update-block requires blockId."));
  }
  const target = findBlock(document, payload.blockId);
  if (!target) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  if (payload.data !== undefined && !validUpdate(target.type, payload.data) || payload.meta !== undefined && !validBlockMeta(payload.meta)) {
    return failed(document, editorError("block.data.invalid", "Invalid data or metadata.", target.id));
  }
  // Recovery drafts can still contain the original, unregistered type.
  if (payload.data !== undefined && (target.type === "unsupported" || !registry?.has(target.type, "block"))) {
    return failed(document, editorError("block.unsupported.readOnly", "Unsupported block data is read-only.", payload.blockId));
  }
  if (payload.data === undefined && payload.meta === undefined) {
    return {
      document,
      changed: false,
      errors: []
    };
  }
  return changed({
    ...document,
    blocks: updateBlockById(document.blocks, payload.blockId, (block)=>{
      const next = {
        ...block,
        data: payload.data === undefined ? block.data : asRecord(payload.data),
        ...payload.meta === undefined ? {} : {
          meta: {
            ...block.meta,
            ...payload.meta
          }
        }
      };
      if (!registry || payload.data === undefined) return next;
      // Changing the parent must never re-run normalization on its children.
      const { children, ...single } = next;
      return {
        ...normalizeBlock(single, registry, true),
        ...children ? {
          children
        } : {}
      };
    })
  });
}
function runMoveBlock(document, payload, registry) {
  if (typeof payload?.blockId !== "string" || typeof payload.toIndex !== "number") {
    return failed(document, editorError("command.payload.invalid", "move-block requires blockId and toIndex.", payload?.blockId));
  }
  const source = findBlockLocation(document.blocks, payload.blockId);
  if (!source) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  if (payload.fromParentBlockId !== undefined && source.parent?.id !== payload.fromParentBlockId) {
    return failed(document, editorError("block.parent.mismatch", "Source block parent does not match fromParentBlockId.", payload.blockId));
  }
  const removed = removeBlockById(document.blocks, payload.blockId);
  if (!removed.block) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  const size = payload.toParentBlockId ? findBlock({
    ...document,
    blocks: removed.blocks
  }, payload.toParentBlockId)?.children?.length ?? 0 : removed.blocks.length;
  if (!indexInRange(payload.toIndex, size)) {
    return failed(document, editorError("block.index.invalid", "Invalid move index."));
  }
  const movedBlock = removed.block;
  if (payload.toParentBlockId) {
    const parent = findBlock({
      ...document,
      blocks: removed.blocks
    }, payload.toParentBlockId);
    if (!parent) {
      return failed(document, editorError("block.parent.notFound", "Target parent block was not found.", payload.toParentBlockId));
    }
    const boundaryError = childBoundaryError(parent, registry);
    if (boundaryError) return failed(document, boundaryError);
    return changed({
      ...document,
      blocks: updateBlockById(removed.blocks, parent.id, (target)=>insertChildBlock(target, movedBlock, payload.toIndex))
    });
  }
  return changed({
    ...document,
    blocks: insertAt(removed.blocks, movedBlock, payload.toIndex)
  });
}
function runSplitBlock(document, payload, registry) {
  if (typeof payload?.blockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "split-block requires blockId.", payload?.blockId));
  }
  const location = findBlockLocation(document.blocks, payload.blockId);
  if (!location) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  if (location.block.type === "unsupported" || !registry?.has(location.block.type, "block")) {
    return failed(document, editorError("block.unsupported.split", "Unsupported block cannot be split.", payload.blockId));
  }
  if (location.block.children?.length) {
    return failed(document, editorError("block.split.children", "Move child blocks before splitting their parent.", location.block.id));
  }
  if (payload.position !== undefined && (!payload.position || payload.position.blockId !== payload.blockId || !isValidPosition(document, payload.position))) {
    return failed(document, editorError("block.split.unsupported", "Split position must be a text boundary in the target block.", payload.blockId));
  }
  const ids = collectBlockIds(document.blocks);
  const base = location.block.id + "-split";
  let newId = base;
  for(let i = 2; ids.has(newId); i++)newId = base + "-" + i;
  const splitPayload = {
    blockId: payload.blockId,
    ...payload.position === undefined ? {} : {
      position: payload.position
    }
  };
  if (!validUpdate(location.block.type, location.block.data)) {
    return failed(document, editorError("block.data.invalid", "Invalid split source.", location.block.id));
  }
  const split = splitBlockData(withoutRange(location.block), splitPayload);
  if ("error" in split) return failed(document, split.error);
  const [left, right] = split.blocks;
  right.id = newId;
  const nextSiblings = [
    ...location.siblings.slice(0, location.index),
    registry ? normalizeBlock(left, registry) : left,
    registry ? normalizeBlock(right, registry) : right,
    ...location.siblings.slice(location.index + 1)
  ];
  if (!location.parent) return changed({
    ...document,
    blocks: nextSiblings
  });
  return changed({
    ...document,
    blocks: updateBlockById(document.blocks, location.parent.id, (parent)=>({
        ...parent,
        children: nextSiblings
      }))
  });
}
function withoutRange(block) {
  if (!block.meta?.sourceRange) return block;
  const meta = {
    ...block.meta
  };
  delete meta.sourceRange;
  const copy = {
    ...block,
    meta
  };
  if (!Object.keys(meta).length) delete copy.meta;
  return copy;
}
function runMergeBlock(document, payload, registry) {
  if (typeof payload?.sourceBlockId !== "string" || typeof payload.targetBlockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "merge-block requires sourceBlockId and targetBlockId."));
  }
  if (payload.sourceBlockId === payload.targetBlockId) {
    return failed(document, editorError("block.merge.sameBlock", "Cannot merge a block into itself.", payload.sourceBlockId));
  }
  const source = findBlock(document, payload.sourceBlockId);
  const target = findBlock(document, payload.targetBlockId);
  if (!source || !target) {
    return failed(document, editorError("block.notFound", "Merge source or target was not found."));
  }
  if (source.children?.length || target.children?.length) {
    return failed(document, editorError("block.merge.children", "Move child blocks before merging their parent.", source.id));
  }
  if (source.type === "unsupported" || target.type === "unsupported") {
    return failed(document, editorError("block.unsupported.merge", "Unsupported block cannot be merged."));
  }
  if (source.type !== target.type) {
    return failed(document, editorError("block.merge.typeMismatch", "Only blocks of the same type can be merged."));
  }
  for (const block of [
    target,
    source
  ]){
    if (!validUpdate(block.type, block.data)) {
      return failed(document, editorError("block.data.invalid", "Invalid merge source.", block.id));
    }
  }
  const tool = registry?.get(target.type, "block");
  if (!tool?.merge || !sameData(withoutRange(target).meta, withoutRange(source).meta) || target.type === "heading" && target.data.level !== source.data.level || target.type === "list" && target.data.style !== source.data.style || target.type === "code" && target.data.language !== source.data.language) {
    return failed(document, editorError("block.merge.unsupported", "No lossless merge for these blocks."));
  }
  const mergedData = tool.merge(cloneJson(target.data), cloneJson(source.data));
  if (!isRecord(mergedData) || !jsonValue(mergedData) || !validUpdate(target.type, mergedData)) {
    return failed(document, editorError("block.merge.invalid", "Invalid merge result."));
  }
  const merged = normalizeBlock({
    ...withoutRange(target),
    data: mergedData
  }, registry);
  // Compare after normalization as well. A user-supplied normalizer can
  // otherwise discard content even when merge itself was lossless.
  const defaults = createDefaultBlockRegistry();
  const standard = defaults.get(target.type, "block");
  if (standard && target.type !== "component") {
    const expected = standard.merge?.(cloneJson(target.data), cloneJson(source.data));
    if (!isRecord(expected) || !sameData(merged.data, normalizeBlock({
      ...target,
      data: expected
    }, defaults).data)) {
      return failed(document, editorError("block.merge.invalid", "Merge would discard or change content.", target.id));
    }
  }
  const withoutSource = removeBlockById(document.blocks, source.id).blocks;
  return changed({
    ...document,
    blocks: updateBlockById(withoutSource, target.id, ()=>merged)
  });
}
function runSetDocumentMeta(document, payload) {
  if (!isRecord(payload.meta) || payload.merge !== undefined && typeof payload.merge !== "boolean") {
    return failed(document, editorError("command.payload.invalid", "set-document-meta requires meta."));
  }
  const meta = asRecord(payload.meta);
  return changed({
    ...document,
    meta: payload.merge === false ? cloneJson(meta) : {
      ...document.meta,
      ...meta
    }
  });
}
function splitBlockData(block, payload) {
  const position = payload.position;
  const data = asRecord(block.data);
  if (block.type === "code" && position?.path?.length === 1 && position.path[0] === "code" && typeof data.code === "string") {
    const offset = validOffset(position.offset, data.code.length);
    if (offset === null) {
      return {
        error: editorError("block.split.unsupported", "Split position is outside editable text.", block.id)
      };
    }
    return {
      blocks: [
        {
          ...block,
          data: {
            ...data,
            code: data.code.slice(0, offset)
          }
        },
        {
          ...block,
          id: `${block.id}-split`,
          data: {
            ...data,
            code: data.code.slice(offset)
          }
        }
      ]
    };
  }
  if ([
    "paragraph",
    "heading",
    "quote",
    "callout"
  ].includes(block.type) && position?.path?.length === 3 && position.path[0] === "text" && typeof position.path[1] === "number" && position.path[2] === "text") {
    const items = Array.isArray(data.text) ? data.text.map((item)=>cloneJson(item)) : null;
    const index = position.path[1];
    const item = items?.[index];
    if (!items || !item || typeof item !== "object" || item.type !== "text" || typeof item.text !== "string") {
      return {
        error: editorError("block.split.unsupported", "Split position must target editable text.", block.id)
      };
    }
    const text = item.text;
    const offset = validOffset(position.offset, text.length);
    if (offset === null) {
      return {
        error: editorError("block.split.unsupported", "Split position is outside editable text.", block.id)
      };
    }
    const leftItem = {
      ...item,
      text: text.slice(0, offset)
    };
    const rightItem = {
      ...item,
      text: text.slice(offset)
    };
    const leftData = {
      ...data,
      text: [
        ...items.slice(0, index),
        leftItem
      ]
    };
    const rightData = {
      ...data,
      text: [
        rightItem,
        ...items.slice(index + 1)
      ]
    };
    return {
      blocks: [
        {
          ...block,
          data: leftData
        },
        {
          ...block,
          id: `${block.id}-split`,
          data: rightData
        }
      ]
    };
  }
  if (!position && block.type === "code" && typeof data.code === "string") {
    return {
      blocks: [
        {
          ...block,
          data: cloneJson(data)
        },
        {
          ...block,
          data: {
            ...data,
            code: ""
          }
        }
      ]
    };
  }
  if (!position && [
    "paragraph",
    "heading",
    "quote",
    "callout"
  ].includes(block.type)) {
    return {
      blocks: [
        {
          ...block,
          data: cloneJson(data)
        },
        {
          ...block,
          data: {
            ...data,
            text: []
          }
        }
      ]
    };
  }
  return {
    error: editorError("block.split.unsupported", "Split position is not supported for this block.", block.id)
  };
}
function indexInRange(index, size) {
  return Number.isSafeInteger(index) && index >= 0 && index <= size;
}
function validUpdate(type, data) {
  return validBlockData(type, data);
}
function insertAt(blocks, block, index = blocks.length) {
  const next = blocks.slice();
  next.splice(Math.max(0, Math.min(index, next.length)), 0, cloneJson(block));
  return next;
}
function childBoundaryError(parent, registry) {
  const parentTool = registry?.get(parent.type);
  return parentTool && !parentTool.allowsChildren ? editorError("block.children.notAllowed", `Block type '${parent.type}' does not allow nested blocks.`, parent.id) : null;
}
function insertChildBlock(parent, block, index) {
  return {
    ...parent,
    children: insertAt(parent.children ?? [], block, index)
  };
}
function removeBlockById(blocks, blockId) {
  let removed = null;
  const next = blocks.flatMap((block)=>{
    if (block.id === blockId) {
      removed = cloneJson(block);
      return [];
    }
    if (!block.children) return [
      block
    ];
    const childResult = removeBlockById(block.children, blockId);
    if (!childResult.block) return [
      block
    ];
    removed = childResult.block;
    const parent = {
      ...block
    };
    if (childResult.blocks.length) parent.children = childResult.blocks;
    else delete parent.children;
    return [
      parent
    ];
  });
  return {
    blocks: next,
    block: removed
  };
}
function updateBlockById(blocks, blockId, updater) {
  // Rebuild only the path to this unique ID. A miss keeps the original subtree.
  for(let i = 0; i < blocks.length; i++){
    const block = blocks[i];
    let next;
    if (block.id === blockId) {
      next = updater(cloneJson(block));
    } else {
      if (!block.children) continue;
      const children = updateBlockById(block.children, blockId, updater);
      if (children === block.children) continue;
      next = {
        ...block,
        children
      };
    }
    const result = blocks.slice();
    result[i] = next;
    return result;
  }
  return blocks;
}
function changed(document) {
  return {
    document,
    changed: true,
    errors: []
  };
}
function failed(document, error) {
  return {
    document,
    changed: false,
    errors: [
      error
    ]
  };
}
function validOffset(value, length) {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 0 && value <= length ? value : null;
}
return { applyCommand, prepareCommand, prepareRevision, insertBlock, deleteBlock, updateBlock, moveBlock, splitBlock, mergeBlock, setDocumentMeta, validUpdate };
})();
const module_history = (() => {
const { cloneDocument } = module_document;
class History {
  #undos = [];
  #redos = [];
  #limit;
  #copyState;
  constructor(limit = 100, copyState = cloneState){
    this.#copyState = copyState;
    this.#limit = Number.isSafeInteger(limit) ? Math.max(1, limit) : 100;
  }
  get canUndo() {
    return this.#undos.length > 0;
  }
  get canRedo() {
    return this.#redos.length > 0;
  }
  push(snapshot) {
    this.#undos.push(cloneSnapshot(snapshot, this.#copyState));
    this.#redos = [];
    if (this.#undos.length > this.#limit) this.#undos.shift();
  }
  clear() {
    this.#undos = [];
    this.#redos = [];
  }
  undo(current, canRestore) {
    const snapshot = this.#undos.at(-1);
    if (!snapshot) return null;
    const restored = cloneSnapshot(snapshot, this.#copyState);
    if (canRestore && !canRestore(restored.before.document)) return null;
    this.#redos.push({
      before: this.#copyState(snapshot.before),
      after: this.#copyState(current),
      commands: snapshot.commands
    });
    this.#undos.pop();
    return restored;
  }
  redo(current, canRestore) {
    const snapshot = this.#redos.at(-1);
    if (!snapshot) return null;
    const restored = cloneSnapshot(snapshot, this.#copyState);
    if (canRestore && !canRestore(restored.after.document)) return null;
    this.#undos.push({
      before: this.#copyState(current),
      after: this.#copyState(snapshot.after),
      commands: snapshot.commands
    });
    this.#redos.pop();
    return restored;
  }
}
function cloneSnapshot(snapshot, copyState) {
  return {
    before: copyState(snapshot.before),
    after: copyState(snapshot.after),
    commands: structuredClone(snapshot.commands)
  };
}
function cloneState(state) {
  return {
    document: cloneDocument(state.document),
    selection: state.selection ? JSON.parse(JSON.stringify(state.selection)) : null
  };
}
return { History };
})();
const module_core = (() => {
const { prepareRevision, validUpdate } = module_commands;
const { asRecord, cloneDocument, cloneJson, createDefaultBlockRegistry, createEmptyDocument, findBlock, flattenBlocks, isRecord, jsonValue, normalizeDocument, sameData } = module_document;
const { editorError, EventBus } = module_events;
const { History } = module_history;
const { normalizeSelection, sameSelection } = module_selection;
const { inspectDocument, inspectStructure, validateBlock } = module_validation;
const mutableCommands = new Set([
  "insert-block",
  "delete-block",
  "move-block",
  "update-block",
  "split-block",
  "merge-block",
  "set-document-meta"
]);
const knownCommands = new Set([
  ...mutableCommands,
  "set-selection",
  "save",
  "request-publish"
]);
function validContext(kind, value) {
  if (!isRecord(value) || !jsonValue(value)) return false;
  if (kind === "save") {
    return (value.reason === "manual" || value.reason === "autosave" || value.reason === "before-publish") && (value.baseVersion === undefined || typeof value.baseVersion === "string") && Object.keys(value).every((k)=>k === "reason" || k === "baseVersion");
  }
  return (value.reason === "manual" || value.reason === "after-save") && Object.keys(value).every((k)=>k === "reason");
}
// Never spread a caller's response into controller state. Check descriptors
// before reading the two accepted fields, including responses from plain JS.
function readCompletion(value) {
  if (!isRecord(value)) return;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return;
  const fields = Object.getOwnPropertyDescriptors(value);
  for (const key of Reflect.ownKeys(fields)){
    if (!("value" in Reflect.get(fields, key))) return;
  }
  const id = fields.requestId?.value;
  const error = fields.error?.value;
  if (id !== undefined && (typeof id !== "number" || !Number.isSafeInteger(id))) return;
  if (error !== undefined && typeof error !== "string") return;
  return {
    id,
    error
  };
}
class HeadlessEditorController {
  #registry;
  #preflight;
  #events = new EventBus();
  #history;
  #document;
  #selection = null;
  #readOnly;
  #sequence = 0;
  #revision = 0;
  #epoch = 0;
  #busy = false;
  #importError;
  #publishingRevision = -1;
  #saved;
  #saving;
  #validation = {
    valid: true,
    errors: [],
    warnings: []
  };
  // Omitted IDs can only identify the first request of each kind.
  #saveCount = 0;
  #publishCount = 0;
  #saveState = {
    dirty: false,
    saving: false
  };
  #publishState = {
    publishing: false
  };
  constructor(config = {}){
    const defaultBlock = config.defaultBlock ?? "paragraph";
    this.#registry = createDefaultBlockRegistry(config.tools ?? []);
    // Checking a button must never run application callbacks.
    const builtins = createDefaultBlockRegistry();
    this.#preflight = createDefaultBlockRegistry((config.tools ?? []).map((tool)=>({
        type: tool.type,
        kind: tool.kind,
        allowsChildren: tool.allowsChildren,
        ...tool.merge ? {
          merge: builtins.get(tool.type, "block")?.merge ?? ((left)=>left)
        } : {}
      })));
    if (!this.#registry.has(defaultBlock)) {
      throw new Error(`Default block '${defaultBlock}' is not registered.`);
    }
    // The controller retains immutable revisions internally. All public reads are detached.
    this.#history = new History(config.historyLimit, (state)=>({
        ...state
      }));
    this.#readOnly = Boolean(config.readOnly);
    const input = config.document ?? createEmptyDocument();
    if (!jsonValue(input)) throw new TypeError("Expected JSON document.");
    const issue = inspectStructure(input, this.#registry);
    if (issue && issue.code !== "block.id.duplicate" && issue.code !== "block.meta.invalid" && issue.code !== "block.children.notAllowed") throw new TypeError(issue.message);
    const original = cloneDocument(input);
    this.#document = original;
    if (!issue && !invalidContent(original)) {
      try {
        const candidate = normalizeDocument(original, this.#registry);
        if (invalidContent(candidate)) {
          throw new TypeError("Invalid normalized data.");
        }
        this.#document = candidate;
      } catch  {
        // Keep the source recoverable without publishing the rejected conversion.
        this.#saved = original;
        this.#importError = editorError("block.data.invalid", "Unable to normalize document.");
        this.#validation = {
          valid: false,
          errors: [
            this.#importError
          ],
          warnings: []
        };
        return;
      }
    }
    this.#saved = this.#document;
    this.#emitValidation();
  }
  getDocument() {
    return cloneDocument(this.#document);
  }
  #transaction(work) {
    return this.#events.batch(()=>{
      this.#busy = true;
      try {
        return work();
      } finally{
        this.#busy = false;
      }
    });
  }
  #blocked() {
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      errors: [
        editorError("command.busy", "An edit is in progress.")
      ]
    };
  }
  setDocument(document) {
    if (this.#busy) {
      this.#emitError(editorError("command.busy", "Cannot replace a document during validation."));
      return;
    }
    this.#transaction(()=>this.#replace(document, ++this.#epoch));
  }
  #replace(document, epoch) {
    if (this.#readOnly) {
      this.#emitError(editorError("command.readOnly", "Document is read-only."));
      return;
    }
    const issue = jsonValue(document) ? inspectStructure(document, this.#registry) : editorError("document.invalid", "Expected JSON document.");
    if (issue) {
      this.#emitError(issue);
      return;
    }
    if (invalidContent(document)) {
      this.#emitError(editorError("block.data.invalid", "Invalid source data."));
      return;
    }
    let candidate;
    try {
      candidate = normalizeDocument(document, this.#registry);
    } catch  {
      this.#emitError(editorError("block.data.invalid", "Unable to normalize document."));
      return;
    }
    const check = inspectDocument(candidate, this.#registry);
    const error = check.current.errors.find((e)=>e.code !== "validation.pending");
    if (error) {
      this.#emitError(error);
      return;
    }
    if (check.ready) {
      check.ready.then((validation)=>{
        if (this.#epoch !== epoch || this.#readOnly) return;
        this.#transaction(()=>{
          if (!validation.valid) this.#emitError(validation.errors[0]);
          else this.#install(candidate, validation);
        });
      });
      return;
    }
    if (epoch !== this.#epoch || this.#readOnly) return;
    this.#install(candidate, check.current);
  }
  #install(candidate, current) {
    this.#importError = undefined;
    this.#saving = undefined;
    this.#publishingRevision = -1;
    if (sameData(candidate, this.#document)) {
      // An accepted reload invalidates in-flight requests, not the draft.
      if (this.#saveState.saving) {
        this.#saveState = {
          dirty: this.#saveState.dirty,
          saving: false
        };
      }
      if (this.#publishState.publishing) {
        this.#publishState = {
          publishing: false
        };
      }
      if (!sameData(this.#validation, current)) {
        this.#revision++;
        this.#emitValidation({
          current,
          ready: undefined
        });
      }
      return;
    }
    const previous = this.#selection;
    this.#selection = candidate.id === this.#document.id ? normalizeSelection(candidate, previous) : null;
    this.#document = candidate;
    this.#saved = candidate;
    this.#saveState = {
      dirty: false,
      saving: false
    };
    this.#publishState = {
      publishing: false
    };
    this.#history.clear();
    this.#revision++;
    this.#emitValidation({
      current,
      ready: undefined
    });
    this.#events.emit({
      type: "document:changed",
      document: this.#document
    });
    if (!sameSelection(previous, this.#selection)) {
      this.#events.emit({
        type: "selection:changed",
        selection: this.getSelection()
      });
    }
    this.#events.emit({
      type: "history:changed",
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo
    });
  }
  dispatch(command) {
    if (this.#busy) return this.#blocked();
    return this.#transaction(()=>this.#dispatch(command));
  }
  #dispatch(command) {
    const validation = validateDispatchCommand(command, this.#readOnly, "single");
    if (!validation.ok) return this.#fail(validation.error);
    const dispatchCommand = cloneJson(validation.command);
    if (dispatchCommand.type === "set-selection") {
      return this.#setSelection(commandSelection(dispatchCommand));
    }
    if (dispatchCommand.type === "save") {
      return this.#requestSave(commandContext(dispatchCommand));
    }
    if (dispatchCommand.type === "request-publish") {
      return this.#requestPublish(commandContext(dispatchCommand));
    }
    return this.#edit([
      dispatchCommand
    ]);
  }
  dispatchBatch(commands) {
    if (this.#busy) return this.#blocked();
    return this.#transaction(()=>this.#dispatchBatch(commands));
  }
  #dispatchBatch(commands) {
    if (!Array.isArray(commands) || !jsonValue(commands)) {
      return this.#error("command.batch.invalid", "Batch payload must be an array of commands.");
    }
    if (commands.length === 0) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false
      };
    }
    // A tool may hold the caller's array or a later command's payload.
    const batch = [];
    for (const command of cloneJson(commands)){
      const validation = validateDispatchCommand(command, this.#readOnly, "batch");
      if (!validation.ok) return this.#fail(validation.error);
      batch.push(validation.command);
    }
    return this.#edit(batch);
  }
  #edit(commands) {
    const epoch = this.#epoch;
    const before = {
      document: this.#document,
      selection: this.#selection
    };
    let document = before.document, selection = before.selection;
    let check;
    try {
      for (const command of commands){
        if (command.type === "set-selection") {
          const value = commandSelection(command);
          selection = normalizeSelection(document, value);
          if (value !== null && !selection) {
            return this.#error("selection.invalid", "Invalid selection.");
          }
          continue;
        }
        // Only a successfully imported replacement can clear a failed conversion.
        if (this.#importError) return this.#fail({
          ...this.#importError
        });
        const result = prepareRevision(document, command, this.#registry);
        if (result.errors.length) return this.#fail(result.errors[0]);
        if (!result.changed) continue;
        document = result.document;
        const p = asRecord(command.payload);
        if (command.type === "insert-block" && p.select === true) {
          const point = {
            blockId: asRecord(p.block).id
          };
          selection = {
            mode: "block",
            anchor: point,
            focus: point
          };
        } else selection = normalizeSelection(document, selection);
      }
      // prepareRevision already returns the input revision for a no-op.
      // A batch can cancel its own changes and still needs a content comparison.
      const changed = commands.length === 1 ? before.document !== document : !sameData(before.document, document);
      const selected = !sameSelection(before.selection, selection);
      if (changed) {
        check = inspectDocument(document, this.#registry, selection);
        const error = check.current.errors.find((e)=>e.code !== "validation.pending");
        if (error) return this.#fail(error);
        if (this.#readOnly || epoch !== this.#epoch || before.document !== this.#document) {
          return this.#error("command.readOnly", "Edit was invalidated before commit.");
        }
        this.#history.push({
          before,
          after: {
            document,
            selection
          },
          commands
        });
        this.#document = document;
      }
      this.#selection = selection;
      if (changed || selected) this.#emitChanged(changed, selected, check);
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: changed || selected
      };
    } catch  {
      return this.#error("command.failed", "Unable to prepare the edit and history.");
    }
  }
  canDispatch(command) {
    if (this.#busy || !validateDispatchCommand(command, this.#readOnly, "single").ok) {
      return false;
    }
    if (command.type === "request-publish") return this.#validation.valid;
    if (command.type === "save") return true;
    if (command.type === "set-selection") {
      const value = commandSelection(command);
      return value === null || normalizeSelection(this.#document, value) !== null;
    }
    if (this.#importError) return false;
    const result = prepareRevision(this.#document, command, this.#preflight);
    if (result.errors.length) return false;
    if (!result.changed) return true;
    // A data-only update cannot change IDs, nesting, locks or sibling content.
    // Keep the full recovery check for damaged documents and structural edits.
    if (this.#validation.valid && command.type === "update-block") {
      const payload = asRecord(command.payload);
      if (payload.meta === undefined && typeof payload.blockId === "string") {
        const block = findBlock(result.document, payload.blockId);
        if (block && !block.children && [
          "code",
          "paragraph",
          "quote",
          "callout",
          "heading",
          "divider",
          "image",
          "file",
          "list"
        ].includes(block.type)) return validateBlock(block, this.#preflight).valid;
      }
    }
    return inspectDocument(result.document, this.#preflight).current.valid;
  }
  getSelection() {
    return this.#selection ? JSON.parse(JSON.stringify(this.#selection)) : null;
  }
  setSelection(selection) {
    if (!this.#busy) this.#transaction(()=>this.#setSelection(selection));
  }
  getSaveState() {
    return {
      ...this.#saveState
    };
  }
  getPublishState() {
    return {
      ...this.#publishState
    };
  }
  getValidationSummary() {
    const validation = cloneJson(this.#validation);
    return {
      valid: validation.valid,
      errorCount: validation.errors.length,
      warningCount: validation.warnings.length,
      firstError: validation.errors[0]
    };
  }
  setReadOnly(readOnly) {
    const next = Boolean(readOnly);
    if (this.#readOnly === next) return;
    this.#epoch++;
    this.#readOnly = next;
    this.#events.emit({
      type: "readOnly:changed",
      readOnly: next
    });
  }
  checkpoint(label) {
    const checkpoint = {
      label: String(label || "checkpoint"),
      createdAt: new Date().toISOString(),
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo
    };
    this.#events.emit({
      type: "history:checkpoint",
      checkpoint
    });
    return checkpoint;
  }
  undo() {
    if (this.#busy) return this.#blocked();
    return this.#transaction(()=>this.#restore("undo"));
  }
  redo() {
    if (this.#busy) return this.#blocked();
    return this.#transaction(()=>this.#restore("redo"));
  }
  #restore(direction) {
    if (this.#readOnly) {
      return this.#error("command.readOnly", "History is read-only.");
    }
    const epoch = this.#epoch;
    const current = {
      document: this.#document,
      selection: this.#selection
    };
    let check;
    const snapshot = this.#history[direction](current, (candidate)=>{
      // A failed validation still allows draft recovery, never publication.
      // Losing write access cancels the operation before either stack moves.
      check = inspectDocument(candidate, this.#registry);
      return !this.#readOnly && epoch === this.#epoch;
    });
    if (!snapshot && check) {
      return this.#error("command.readOnly", "History restore was invalidated.");
    }
    if (snapshot && check) {
      const restored = direction === "undo" ? snapshot.before : snapshot.after;
      this.#document = restored.document;
      this.#selection = restored.selection;
      this.#emitChanged(true, !sameSelection(current.selection, this.#selection), check);
    }
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: !!snapshot
    };
  }
  save(context = {
    reason: "manual"
  }) {
    if (this.#busy) {
      return {
        document: this.getDocument(),
        context: {
          reason: "manual"
        },
        state: {
          saving: false,
          dirty: this.#saveState.dirty,
          error: "An edit is in progress."
        }
      };
    }
    return this.#save(context);
  }
  #save(context = {
    reason: "manual"
  }) {
    if (!validContext("save", context)) {
      throw new TypeError("Invalid save context.");
    }
    const document = this.getDocument();
    const detachedContext = cloneJson(context);
    this.#saveCount++;
    this.#saving = this.#document;
    const request = {
      document,
      context: detachedContext,
      state: {
        ...this.#saveState,
        saving: true,
        requestId: ++this.#sequence,
        lastRequestedAt: new Date().toISOString()
      }
    };
    this.#saveState = request.state;
    delete this.#saveState.error;
    request.state = this.getSaveState();
    this.#events.emit({
      type: "save:requested",
      request
    });
    return request;
  }
  completeSave(state = {}) {
    if (this.#busy || !this.#saveState.saving) return this.getSaveState();
    const response = readCompletion(state);
    if (!response || !this.#saveState.saving || (response.id === undefined ? this.#saveCount !== 1 : response.id !== this.#saveState.requestId)) {
      return this.getSaveState();
    }
    if (response.error === undefined && this.#saving) {
      this.#saved = this.#saving;
    }
    this.#saving = undefined;
    this.#saveState = {
      ...this.#saveState,
      dirty: !sameData(this.#saved, this.#document),
      saving: false
    };
    if (response.error !== undefined) {
      this.#saveState.error = response.error.trim() || "Save failed.";
      const failure = this.getSaveState();
      this.#emitError(editorError("save.failed", this.#saveState.error));
      return failure;
    }
    return this.getSaveState();
  }
  failSave(error, requestId) {
    if (typeof error !== "string") return this.getSaveState();
    return this.completeSave({
      requestId,
      error
    });
  }
  requestPublish(context = {
    reason: "manual"
  }) {
    return this.#publish(context, this.#busy);
  }
  #publish(context = {
    reason: "manual"
  }, busy = false) {
    if (!validContext("request-publish", context)) {
      throw new TypeError("Invalid publish context.");
    }
    const validation = busy ? {
      valid: false,
      errors: [
        editorError("command.busy", "An edit is in progress.")
      ],
      warnings: []
    } : cloneJson(this.#validation);
    const document = this.getDocument();
    if (!validation.valid) {
      const error = validation.errors[0];
      this.#emitError(error);
      return {
        document,
        context: cloneJson(context),
        validation,
        state: {
          publishing: false,
          error: error.message
        }
      };
    }
    const detachedContext = cloneJson(context);
    this.#publishCount++;
    this.#publishingRevision = this.#revision;
    this.#publishState = {
      ...this.#publishState,
      publishing: true,
      requestId: ++this.#sequence,
      lastRequestedAt: new Date().toISOString()
    };
    delete this.#publishState.error;
    const request = {
      document,
      context: detachedContext,
      validation,
      state: this.getPublishState()
    };
    this.#events.emit({
      type: "publish:requested",
      request
    });
    return request;
  }
  completePublish(state = {}) {
    if (this.#busy || !this.#publishState.publishing) {
      return this.getPublishState();
    }
    const response = readCompletion(state);
    if (!response || !this.#publishState.publishing || (response.id === undefined ? this.#publishCount !== 1 : response.id !== this.#publishState.requestId)) {
      return this.getPublishState();
    }
    this.#publishState = {
      ...this.#publishState,
      publishing: false
    };
    if (response.error !== undefined) {
      this.#publishState.error = response.error.trim() || "Publish failed.";
      delete this.#publishState.lastCompletedAt;
      const failure = this.getPublishState();
      this.#events.batch(()=>{
        this.#emitError(editorError("publish.failed", failure.error));
        this.#events.emit({
          type: "publish:failed",
          state: failure
        });
      });
      return failure;
    }
    if (this.#publishingRevision === this.#revision) {
      this.#publishState.lastCompletedAt = new Date().toISOString();
    } else {
      delete this.#publishState.lastCompletedAt;
    }
    const completed = this.getPublishState();
    this.#events.emit({
      type: "publish:completed",
      state: completed
    });
    return completed;
  }
  failPublish(error, requestId) {
    if (typeof error !== "string") return this.getPublishState();
    return this.completePublish({
      requestId,
      error
    });
  }
  subscribe(listener) {
    return this.#events.subscribe(listener);
  }
  destroy() {
    this.#epoch++;
    this.#revision++;
    this.#events.clear();
    this.#saving = undefined;
    this.#publishingRevision = -1;
    this.#saveState = {
      dirty: this.#saveState.dirty,
      saving: false
    };
    this.#publishState = {
      publishing: false
    };
    if (this.#validation.errors.some((e)=>e.code === "validation.pending")) {
      this.#validation = {
        valid: false,
        errors: [
          editorError("validation.cancelled", "Validation cancelled. Reload or edit the document to revalidate.")
        ],
        warnings: []
      };
    }
  }
  #setSelection(selection) {
    const normalized = jsonValue(selection) ? normalizeSelection(this.#document, cloneJson(selection)) : null;
    if (selection !== null && normalized === null) {
      return this.#error("selection.invalid", "Selection must reference valid document positions.");
    }
    if (sameSelection(this.#selection, normalized)) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false
      };
    }
    this.#selection = normalized;
    this.#emitChanged(false, true);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true
    };
  }
  #requestSave(context) {
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      request: this.#save(context)
    };
  }
  #requestPublish(context) {
    if (!this.#validation.valid) {
      return this.#fail(cloneJson(this.#validation.errors[0]));
    }
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      request: this.#publish(context)
    };
  }
  #emitChanged(documentChanged, selected, check) {
    if (documentChanged) {
      this.#epoch++;
      this.#revision++;
      delete this.#publishState.lastCompletedAt;
      this.#saveState = {
        ...this.#saveState,
        dirty: !sameData(this.#saved, this.#document)
      };
      this.#emitValidation(check);
      this.#events.emit({
        type: "document:changed",
        document: this.#document
      });
    }
    if (selected) {
      this.#events.emit({
        type: "selection:changed",
        selection: this.getSelection()
      });
    }
    if (documentChanged) {
      this.#events.emit({
        type: "history:changed",
        canUndo: this.#history.canUndo,
        canRedo: this.#history.canRedo
      });
    }
  }
  #emitValidation(check = inspectDocument(this.#document, this.#registry)) {
    const revision = this.#revision;
    const report = (validation)=>{
      if (this.#revision !== revision) return;
      this.#validation = validation;
      const current = ()=>this.#revision === revision;
      this.#events.emit({
        type: "validation:changed",
        validation
      }, current);
      for (const error of validation.errors){
        if (revision !== this.#revision) return;
        if (error.code !== "validation.pending") {
          this.#events.emit({
            type: "error",
            error
          }, current);
        }
      }
    };
    report(check.current);
    check.ready?.then(report);
  }
  #emitError(error) {
    this.#events.emit({
      type: "error",
      error
    });
  }
  #fail(error) {
    this.#emitError(error);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      errors: [
        error
      ]
    };
  }
  #error(code, message) {
    return this.#fail(editorError(code, message));
  }
}
function invalidContent(document) {
  return flattenBlocks(document).some((block)=>!validUpdate(block.type, block.data));
}
function createEditor(config = {}) {
  return new HeadlessEditorController(config);
}
function isEditorCommand(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && typeof value.type === "string" && "payload" in value;
}
function validateDispatchCommand(value, readOnly, mode) {
  if (!jsonValue(value)) {
    return {
      ok: false,
      error: editorError("command.payload.invalid", "Expected JSON command.")
    };
  }
  if (!isEditorCommand(value)) {
    return {
      ok: false,
      error: editorError("command.invalid", "Command must be an object with a string type.")
    };
  }
  if ((value.type === "save" || value.type === "request-publish") && (!isRecord(value.payload) || value.payload.context !== undefined && !validContext(value.type, value.payload.context))) {
    return {
      ok: false,
      error: editorError("command.payload.invalid", "Invalid request context.")
    };
  }
  if (!knownCommands.has(value.type)) {
    return {
      ok: false,
      error: editorError("command.unknown", `Command '${value.type}' is not registered.`)
    };
  }
  if (mode === "batch" && (value.type === "save" || value.type === "request-publish")) {
    return {
      ok: false,
      error: editorError("command.batch.unsupported", "Save and publish commands cannot be batched.")
    };
  }
  if (value.type === "set-selection" && commandSelection(value) === null && !commandSelectionIsExplicitNull(value)) {
    return {
      ok: false,
      error: editorError("selection.invalid", "Selection must be supplied explicitly.")
    };
  }
  if (readOnly && mutableCommands.has(value.type)) {
    return {
      ok: false,
      error: editorError("command.readOnly", `Command '${value.type}' is not allowed in read-only mode.`)
    };
  }
  return {
    ok: true,
    command: value
  };
}
function commandPayload(command) {
  return asRecord(command.payload);
}
function commandSelection(command) {
  return commandPayload(command).selection ?? null;
}
function commandSelectionIsExplicitNull(command) {
  return commandPayload(command).selection === null;
}
function commandContext(command) {
  return commandPayload(command).context;
}
return { HeadlessEditorController, createEditor };
})();
const module_index = (() => {
const { applyCommand } = module_commands;
const { BlockRegistry, createBlock, createDefaultBlockRegistry, createDefaultInlineTools, createDefaultToolRegistry, createEmptyDocument, handlePaste, normalizeBlock, ToolRegistry } = module_document;
const { EventBus } = module_events;
const { History } = module_history;
const { getFirstBlockPosition, getLastBlockPosition, getNextBlockPosition, getPreviousBlockPosition } = module_selection;
const { sanitizeDocument, validateBlock, validateDocument, validateDocumentAsync } = module_validation;
const { createEditor, HeadlessEditorController } = module_core;








const AdlaireEditor = {
  HeadlessEditorController,
  ToolRegistry,
  BlockRegistry,
  EventBus,
  History,
  applyCommand,
  createBlock,
  createDefaultBlockRegistry,
  createDefaultInlineTools,
  createDefaultToolRegistry,
  createEditor,
  createEmptyDocument,
  getFirstBlockPosition,
  getLastBlockPosition,
  getNextBlockPosition,
  getPreviousBlockPosition,
  handlePaste,
  normalizeBlock,
  sanitizeDocument,
  validateBlock,
  validateDocument,
  validateDocumentAsync
};
const browserGlobal = globalThis;
if (browserGlobal.window) {
  browserGlobal.window.AdlaireEditor = AdlaireEditor;
}
return { AdlaireEditor };
})();
})();
