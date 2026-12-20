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
  return {
    id,
    type,
    data
  };
}
function createId(prefix = "block") {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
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
    this.#tools.set(tool.type, tool);
  }
  get(type) {
    return this.#tools.get(type);
  }
  has(type) {
    return this.#tools.has(type);
  }
  list() {
    return [
      ...this.#tools.values()
    ];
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
      validate: (data)=>typeof asRecord(data).href === "string",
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
async function handlePaste(event, registry) {
  const blocks = [];
  for (const tool of registry.list()){
    if (tool.kind !== "block" || !tool.onPaste) continue;
    const data = await tool.onPaste(event);
    blocks.push({
      id: createId(`paste-${tool.type}`),
      type: tool.type,
      data: asRecord(data)
    });
  }
  if (blocks.length > 0) return blocks;
  return [
    createBlock("paragraph", {
      text: [
        {
          type: "text",
          text: String(event.data ?? "")
        }
      ]
    })
  ];
}
function normalizeDocument(document, registry) {
  return {
    id: typeof document?.id === "string" && document.id.length > 0 ? document.id : "document",
    schemaVersion: typeof document?.schemaVersion === "string" && document.schemaVersion.length > 0 ? document.schemaVersion : "1.0.0",
    blocks: Array.isArray(document?.blocks) ? document.blocks.map((block)=>normalizeBlock(block, registry)) : [],
    ...document?.meta === undefined ? {} : {
      meta: cloneJson(asRecord(document.meta))
    }
  };
}
function normalizeBlock(block, registry) {
  const rawType = typeof block?.type === "string" && block.type.length > 0 ? block.type : "unsupported";
  const type = registry.has(rawType) ? rawType : "unsupported";
  const rawData = asRecord(cloneJson(block?.data ?? {}));
  const tool = registry.get(type);
  const data = asRecord(type === "unsupported" && rawType !== "unsupported" ? {
    originalType: rawType,
    originalData: rawData
  } : tool?.normalize?.(rawData) ?? rawData);
  const normalized = {
    id: typeof block?.id === "string" && block.id.length > 0 ? block.id : createStableFallbackId(rawType, rawData),
    type,
    data,
    ...block?.meta === undefined ? {} : {
      meta: cloneJson(block.meta)
    }
  };
  if (Array.isArray(block?.children) && block.children.length > 0) {
    normalized.children = block.children.map((child)=>normalizeBlock(child, registry));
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
    if (item.type === "hard-break") return true;
    if (item.type !== "text" || typeof item.text !== "string") return false;
    return item.marks === undefined || Array.isArray(item.marks) && item.marks.every(isInlineMark);
  });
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
      validate: (data)=>isListStyle(asRecord(data).style) && Array.isArray(asRecord(data).items),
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
          code: `${String(asRecord(left).code ?? "")}\n${String(asRecord(right).code ?? "")}`,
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
      validate: ()=>true,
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
      validate: (data)=>typeof asRecord(data).src === "string",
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
      validate: (data)=>typeof asRecord(data).href === "string",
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
      validate: ()=>true,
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
      validate: (data)=>typeof asRecord(data).originalType === "string",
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
  if (value.type === "bold" || value.type === "italic" || value.type === "code" || value.type === "strike") return true;
  return value.type === "link" && typeof value.href === "string" && (value.title === undefined || typeof value.title === "string");
}
function isSafeHref(href) {
  return href.startsWith("#") || href.startsWith("/") || href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:") || href.startsWith("tel:");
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
return { createEmptyDocument, cloneDocument, cloneJson, createBlock, createId, ToolRegistry, BlockRegistry, createDefaultToolRegistry, createDefaultBlockRegistry, createDefaultInlineTools, handlePaste, normalizeDocument, normalizeBlock, flattenBlocks, findBlockLocation, findBlock, hasBlockId, collectBlockIds, asRecord, normalizeInlineContent, sanitizeInlineContent, validateInlineContent, isSafeHref };
})();
const module_events = (() => {
class EventBus {
  #listeners = new Set();
  subscribe(listener) {
    this.#listeners.add(listener);
    return ()=>this.#listeners.delete(listener);
  }
  emit(event) {
    for (const listener of [
      ...this.#listeners
    ])listener(event);
  }
  clear() {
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
const module_commands = (() => {
const { asRecord, cloneDocument, cloneJson, collectBlockIds, findBlock, findBlockLocation, flattenBlocks, normalizeBlock } = module_document;
const { editorError } = module_events;
const documentCommandHandlers = {
  "insert-block": (document, command, registry)=>insertBlock(document, commandPayload(command), registry),
  "delete-block": (document, command)=>deleteBlock(document, commandPayload(command)),
  "update-block": (document, command, registry)=>updateBlock(document, commandPayload(command), registry),
  "move-block": (document, command, registry)=>moveBlock(document, commandPayload(command), registry),
  "split-block": (document, command, registry)=>splitBlock(document, commandPayload(command), registry),
  "merge-block": (document, command, registry)=>mergeBlock(document, commandPayload(command), registry),
  "set-document-meta": (document, command)=>setDocumentMeta(document, commandPayload(command))
};
function applyCommand(document, command, registry) {
  if (!command || typeof command.type !== "string") {
    return failed(document, editorError("command.invalid", "Command must be valid."));
  }
  const handler = Object.hasOwn(documentCommandHandlers, command.type) ? documentCommandHandlers[command.type] : undefined;
  return handler ? handler(document, command, registry) : failed(document, editorError("command.unknown", `Unknown command '${command.type}'.`));
}
function commandPayload(command) {
  return asRecord(command.payload);
}
function insertBlock(document, payload, registry) {
  if (!payload?.block?.id || !payload.block.type) {
    return failed(document, editorError("command.payload.invalid", "insert-block requires a block."));
  }
  const block = registry ? normalizeBlock(payload.block, registry) : cloneJson(payload.block);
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
function deleteBlock(document, payload) {
  if (typeof payload?.blockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "delete-block requires blockId."));
  }
  const removed = removeBlockById(document.blocks, payload.blockId);
  if (!removed.block) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  return changed({
    ...document,
    blocks: removed.blocks
  });
}
function updateBlock(document, payload, registry) {
  if (typeof payload?.blockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "update-block requires blockId."));
  }
  const target = findBlock(document, payload.blockId);
  if (!target) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  if (target.type === "unsupported" && payload.data !== undefined) {
    return failed(document, editorError("block.unsupported.readOnly", "Unsupported block data is read-only.", payload.blockId));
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
      return registry ? normalizeBlock(next, registry) : next;
    })
  });
}
function moveBlock(document, payload, registry) {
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
function splitBlock(document, payload, registry) {
  if (typeof payload?.blockId !== "string") {
    return failed(document, editorError("command.payload.invalid", "split-block requires blockId.", payload?.blockId));
  }
  const location = findBlockLocation(document.blocks, payload.blockId);
  if (!location) {
    return failed(document, editorError("block.notFound", `Block '${payload.blockId}' was not found.`, payload.blockId));
  }
  if (location.block.type === "unsupported") {
    return failed(document, editorError("block.unsupported.split", "Unsupported block cannot be split.", payload.blockId));
  }
  if (location.block.children?.length) {
    return failed(document, editorError("block.split.children", "Move child blocks before splitting their parent.", location.block.id));
  }
  const newId = `${location.block.id}-split`;
  if (collectBlockIds(document.blocks).has(newId)) {
    return failed(document, editorError("block.id.duplicate", `Block id '${newId}' already exists.`, newId));
  }
  const splitPayload = {
    blockId: payload.blockId,
    ...payload.position === undefined ? {} : {
      position: payload.position
    }
  };
  const split = splitBlockData(location.block, splitPayload);
  if ("error" in split) return failed(document, split.error);
  const [left, right] = split.blocks;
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
function mergeBlock(document, payload, registry) {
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
  if (source.children?.length) {
    return failed(document, editorError("block.merge.children", "Move child blocks before merging their parent.", source.id));
  }
  if (source.type === "unsupported" || target.type === "unsupported") {
    return failed(document, editorError("block.unsupported.merge", "Unsupported block cannot be merged."));
  }
  if (source.type !== target.type) {
    return failed(document, editorError("block.merge.typeMismatch", "Only blocks of the same type can be merged."));
  }
  const tool = registry?.get(target.type);
  const mergedData = tool?.merge ? asRecord(tool.merge(target.data, source.data)) : {
    ...target.data,
    ...source.data
  };
  const withoutSource = removeBlockById(document.blocks, source.id).blocks;
  return changed({
    ...document,
    blocks: updateBlockById(withoutSource, target.id, (block)=>registry ? normalizeBlock({
        ...block,
        data: mergedData
      }, registry) : {
        ...block,
        data: mergedData
      })
  });
}
function setDocumentMeta(document, payload) {
  if (!asRecord(payload).meta) {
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
  if (block.type === "code" && position?.path?.[0] === "code" && typeof data.code === "string") {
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
  if (position?.path?.[0] === "text" && typeof position.path[1] === "number" && position.path[2] === "text") {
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
  if (position) {
    return {
      error: editorError("block.split.unsupported", "Split position is not supported for this block.", block.id)
    };
  }
  return {
    blocks: [
      {
        ...block,
        data: cloneJson(block.data)
      },
      {
        ...block,
        id: `${block.id}-split`,
        data: cloneJson(block.data)
      }
    ]
  };
}
function insertAt(blocks, block, index = blocks.length) {
  const next = blocks.map((item)=>cloneJson(item));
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
      cloneJson(block)
    ];
    const childResult = removeBlockById(block.children, blockId);
    if (childResult.block) removed = childResult.block;
    return [
      {
        ...cloneJson(block),
        children: childResult.blocks
      }
    ];
  });
  return {
    blocks: next,
    block: removed
  };
}
function updateBlockById(blocks, blockId, updater) {
  return blocks.map((block)=>{
    if (block.id === blockId) return updater(cloneJson(block));
    if (block.children) {
      return {
        ...cloneJson(block),
        children: updateBlockById(block.children, blockId, updater)
      };
    }
    return cloneJson(block);
  });
}
function changed(document) {
  return {
    document: cloneDocument(document),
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
  if (value === undefined) return length;
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 0 && value <= length ? value : null;
}
return { applyCommand, insertBlock, deleteBlock, updateBlock, moveBlock, splitBlock, mergeBlock, setDocumentMeta };
})();
const module_history = (() => {
const { cloneDocument } = module_document;
class History {
  #undos = [];
  #redos = [];
  #limit;
  constructor(limit = 100){
    this.#limit = Number.isSafeInteger(limit) ? Math.max(1, limit) : 100;
  }
  get canUndo() {
    return this.#undos.length > 0;
  }
  get canRedo() {
    return this.#redos.length > 0;
  }
  push(snapshot) {
    this.#undos.push(cloneSnapshot(snapshot));
    this.#redos = [];
    if (this.#undos.length > this.#limit) this.#undos.shift();
  }
  clear() {
    this.#undos = [];
    this.#redos = [];
  }
  undo(current) {
    const snapshot = this.#undos.pop();
    if (!snapshot) return null;
    this.#redos.push({
      before: cloneState(snapshot.before),
      after: cloneState(current),
      commands: snapshot.commands
    });
    return cloneSnapshot(snapshot);
  }
  redo(current) {
    const snapshot = this.#redos.pop();
    if (!snapshot) return null;
    this.#undos.push({
      before: cloneState(current),
      after: cloneState(snapshot.after),
      commands: snapshot.commands
    });
    return cloneSnapshot(snapshot);
  }
}
function cloneSnapshot(snapshot) {
  return {
    before: cloneState(snapshot.before),
    after: cloneState(snapshot.after),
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
const module_selection = (() => {
const { findBlock, flattenBlocks } = module_document;
function isValidPosition(document, position) {
  const block = position && findBlock(document, position.blockId);
  if (!block || position.path !== undefined && !Array.isArray(position.path)) return false;
  let value = block.data;
  for (const part of position.path ?? []){
    if (typeof part !== "string" && !Number.isSafeInteger(part)) return false;
    if (typeof value !== "object" || value === null || !Object.hasOwn(value, part)) return false;
    value = value[part];
  }
  const offset = position.offset;
  if (offset === undefined) return value !== undefined;
  if (!Number.isSafeInteger(offset) || offset < 0) return false;
  if (typeof value === "string") return offset <= value.length;
  if (position.path?.length) return false;
  const text = block.data.text;
  const length = Array.isArray(text) ? text.reduce((n, item)=>n + (item?.type === "hard-break" ? 1 : typeof item?.text === "string" ? item.text.length : 0), 0) : typeof block.data.code === "string" ? block.data.code.length : 0;
  return offset <= length;
}
function isValidSelection(document, selection) {
  return selection === null || [
    "block",
    "range",
    "caret"
  ].includes(selection.mode) && isValidPosition(document, selection.anchor) && isValidPosition(document, selection.focus);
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
    ...position.path ? {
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
const module_validation = (() => {
const { asRecord, flattenBlocks, isSafeHref, normalizeBlock } = module_document;
const { editorError } = module_events;
function sanitizeDocument(document, registry) {
  return {
    ...document,
    blocks: document.blocks.map((block)=>sanitizeBlock(block, registry))
  };
}
function sanitizeBlock(block, registry) {
  const normalized = registry ? normalizeBlock(block, registry) : block;
  const data = JSON.parse(JSON.stringify(normalized.data ?? {}));
  sanitizeValue(data);
  return {
    ...normalized,
    data,
    ...normalized.children ? {
      children: normalized.children.map((child)=>sanitizeBlock(child, registry))
    } : {}
  };
}
function validateDocument(document, registry, selection) {
  const errors = [];
  const warnings = [];
  if (!document || typeof document !== "object") {
    return {
      valid: false,
      errors: [
        editorError("document.invalid", "Document must be an object.")
      ],
      warnings: []
    };
  }
  if (!Array.isArray(document.blocks)) {
    return {
      valid: false,
      errors: [
        editorError("document.blocks.invalid", "Document blocks must be an array.")
      ],
      warnings: []
    };
  }
  if (typeof document.id !== "string" || document.id.length === 0) {
    errors.push(editorError("document.id.required", "Document id is required."));
  }
  if (typeof document.schemaVersion !== "string" || document.schemaVersion.length === 0) {
    errors.push(editorError("document.schemaVersion.required", "Document schemaVersion is required."));
  }
  const ids = new Set();
  for (const block of flattenBlocks(document)){
    if (ids.has(block.id)) {
      errors.push(editorError("block.id.duplicate", `Duplicate block id '${block.id}'.`, block.id));
    }
    ids.add(block.id);
    const result = validateBlock(block, registry);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
  }
  if (selection) {
    if (!ids.has(selection.anchor.blockId)) {
      errors.push(editorError("selection.anchor.invalid", "Selection anchor references a missing block.", selection.anchor.blockId));
    }
    if (!ids.has(selection.focus.blockId)) {
      errors.push(editorError("selection.focus.invalid", "Selection focus references a missing block.", selection.focus.blockId));
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}
async function validateDocumentAsync(document, registry, selection) {
  const base = validateDocument(document, registry, selection);
  const errors = [
    ...base.errors
  ];
  const warnings = [
    ...base.warnings
  ];
  for (const block of Array.isArray(document?.blocks) ? flattenBlocks(document) : []){
    const tool = registry?.get(block.type);
    const valid = tool?.validate ? await tool.validate(block.data) : true;
    if (valid === false) {
      errors.push(editorError("block.data.invalid", `Block '${block.id}' failed async validation.`, block.id));
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}
function validateBlock(block, registry) {
  const errors = [];
  const warnings = [];
  if (!block || typeof block !== "object") {
    return {
      valid: false,
      errors: [
        editorError("block.invalid", "Block must be an object.")
      ],
      warnings: []
    };
  }
  if (!block.id) {
    errors.push(editorError("block.id.required", "Block id is required."));
  }
  if (!block.type) {
    errors.push(editorError("block.type.required", "Block type is required.", block.id));
  }
  if (block.type === "unsupported") {
    warnings.push(editorError("block.unsupported", "Unsupported block is preserved.", block.id));
  }
  const tool = registry?.get(block.type);
  if (tool?.validate) {
    const valid = tool.validate(asRecord(block.data));
    if (typeof valid === "boolean" && !valid) {
      errors.push(editorError("block.data.invalid", "Block data is invalid.", block.id));
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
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
      return !(candidate.type === "link" && typeof candidate.href === "string" && !isSafeHref(candidate.href));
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
  for (const key of Object.keys(record))sanitizeValue(record[key]);
}
return { sanitizeDocument, sanitizeBlock, validateDocument, validateDocumentAsync, validateBlock };
})();
const module_core = (() => {
const { applyCommand } = module_commands;
const { asRecord, cloneDocument, createDefaultBlockRegistry, createEmptyDocument, normalizeDocument } = module_document;
const { editorError, EventBus } = module_events;
const { History } = module_history;
const { normalizeSelection, sameSelection } = module_selection;
const { sanitizeDocument, validateDocument } = module_validation;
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
function normalizeStateError(error, fallback) {
  const message = String(error ?? "").trim();
  return message || fallback;
}
function normalizeCompletionError(state, fallback) {
  if (!Object.prototype.hasOwnProperty.call(state, "error") || state.error === undefined) return state;
  return {
    ...state,
    error: normalizeStateError(state.error, fallback)
  };
}
class HeadlessEditorController {
  #registry;
  #events = new EventBus();
  #history;
  #document;
  #selection = null;
  #readOnly;
  #sequence = 0;
  #revision = 0;
  #savingRevision = 0;
  #overlappingSave = false;
  #overlappingPublish = false;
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
    if (!this.#registry.has(defaultBlock)) {
      throw new Error(`Default block '${defaultBlock}' is not registered.`);
    }
    this.#history = new History(config.historyLimit);
    this.#readOnly = Boolean(config.readOnly);
    this.#document = normalizeDocument(config.document ?? createEmptyDocument(), this.#registry);
    this.#emitValidation();
  }
  getDocument() {
    return cloneDocument(this.#document);
  }
  setDocument(document) {
    this.#document = sanitizeDocument(normalizeDocument(document, this.#registry), this.#registry);
    this.#selection = normalizeSelection(this.#document, this.#selection);
    this.#overlappingSave ||= this.#saveState.saving;
    this.#overlappingPublish ||= this.#publishState.publishing;
    this.#saveState = {
      dirty: false,
      saving: false
    };
    this.#publishState = {
      publishing: false
    };
    this.#history.clear();
    this.#revision++;
    this.#events.emit({
      type: "document:changed",
      document: this.getDocument()
    });
    this.#events.emit({
      type: "selection:changed",
      selection: this.getSelection()
    });
    this.#events.emit({
      type: "history:changed",
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo
    });
    this.#emitValidation();
  }
  dispatch(command) {
    const validation = validateDispatchCommand(command, this.#readOnly, "single");
    if (!validation.ok) return this.#fail(validation.error);
    const dispatchCommand = validation.command;
    if (dispatchCommand.type === "set-selection") {
      return this.#setSelection(commandSelection(dispatchCommand));
    }
    if (dispatchCommand.type === "save") {
      return this.#requestSave(commandContext(dispatchCommand));
    }
    if (dispatchCommand.type === "request-publish") {
      return this.#requestPublish(commandContext(dispatchCommand));
    }
    return this.#applyDocumentCommand(dispatchCommand, true);
  }
  dispatchBatch(commands) {
    if (!Array.isArray(commands)) {
      return this.#error("command.batch.invalid", "Batch payload must be an array of commands.");
    }
    if (commands.length === 0) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false
      };
    }
    for (const command of commands){
      const validation = validateDispatchCommand(command, this.#readOnly, "batch");
      if (!validation.ok) return this.#fail(validation.error);
    }
    const before = {
      document: this.#document,
      selection: this.#selection
    };
    let nextDocument = this.#document;
    let nextSelection = this.#selection;
    let hasDocumentChange = false;
    let hasSelectionChange = false;
    const errors = [];
    for (const command of commands){
      if (command.type === "set-selection") {
        const selection = commandSelection(command);
        const normalized = normalizeSelection(nextDocument, selection);
        if (!commandSelectionIsExplicitNull(command) && normalized === null) {
          errors.push(editorError("selection.invalid", "Selection must reference valid document positions."));
          break;
        }
        hasSelectionChange = hasSelectionChange || !sameSelection(nextSelection, normalized);
        nextSelection = normalized;
        continue;
      }
      const result = applyCommand(nextDocument, command, this.#registry);
      if (result.errors.length > 0) {
        errors.push(...result.errors);
        break;
      }
      if (result.changed) hasDocumentChange = true;
      nextDocument = sanitizeDocument(normalizeDocument(result.document, this.#registry), this.#registry);
      nextSelection = normalizeSelection(nextDocument, nextSelection);
    }
    if (errors.length > 0) {
      for (const error of errors)this.#emitError(error);
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false,
        errors
      };
    }
    if (!hasDocumentChange && !hasSelectionChange) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false
      };
    }
    this.#document = nextDocument;
    this.#selection = nextSelection;
    if (hasDocumentChange) {
      this.#saveState = {
        ...this.#saveState,
        dirty: true
      };
      this.#history.push({
        before,
        after: {
          document: this.#document,
          selection: this.#selection
        },
        commands
      });
    }
    this.#emitChanged(hasDocumentChange);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true
    };
  }
  canDispatch(command) {
    return validateDispatchCommand(command, this.#readOnly, "single").ok;
  }
  getSelection() {
    return this.#selection ? JSON.parse(JSON.stringify(this.#selection)) : null;
  }
  setSelection(selection) {
    this.#setSelection(selection);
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
    const validation = validateDocument(this.#document, this.#registry);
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
    if (this.#readOnly) {
      return this.#error("command.readOnly", "History is read-only.");
    }
    const snapshot = this.#history.undo({
      document: this.#document,
      selection: this.#selection
    });
    if (!snapshot) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false
      };
    }
    this.#document = snapshot.before.document;
    this.#selection = snapshot.before.selection;
    this.#saveState = {
      ...this.#saveState,
      dirty: true
    };
    this.#emitChanged(true);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true
    };
  }
  redo() {
    if (this.#readOnly) {
      return this.#error("command.readOnly", "History is read-only.");
    }
    const snapshot = this.#history.redo({
      document: this.#document,
      selection: this.#selection
    });
    if (!snapshot) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false
      };
    }
    this.#document = snapshot.after.document;
    this.#selection = snapshot.after.selection;
    this.#saveState = {
      ...this.#saveState,
      dirty: true
    };
    this.#emitChanged(true);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true
    };
  }
  save(context = {
    reason: "manual"
  }) {
    const revision = this.#revision;
    const document = sanitizeDocument(this.#document, this.#registry);
    const validation = validateDocument(document, this.#registry);
    for (const error of validation.errors)this.#emitError(error);
    this.#overlappingSave ||= this.#saveState.saving;
    this.#savingRevision = revision;
    const request = {
      document,
      context,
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
    if (!this.#saveState.saving || (state.requestId === undefined ? this.#overlappingSave : state.requestId !== this.#saveState.requestId)) return this.getSaveState();
    this.#overlappingSave = false;
    const normalizedState = normalizeCompletionError(state, "Save failed.");
    const failed = Object.prototype.hasOwnProperty.call(normalizedState, "error") && normalizedState.error !== undefined;
    this.#saveState = {
      ...this.#saveState,
      ...normalizedState,
      dirty: failed || this.#savingRevision !== this.#revision,
      saving: false
    };
    if (!Object.prototype.hasOwnProperty.call(state, "error") || state.error === undefined) delete this.#saveState.error;
    if (failed) {
      this.#emitError(editorError("save.failed", this.#saveState.error ?? "Save failed."));
    }
    return this.getSaveState();
  }
  failSave(error, requestId) {
    if (!this.#saveState.saving || (requestId === undefined ? this.#overlappingSave : requestId !== this.#saveState.requestId)) return this.getSaveState();
    this.#overlappingSave = false;
    this.#saveState = {
      ...this.#saveState,
      dirty: true,
      saving: false,
      error: normalizeStateError(error, "Save failed.")
    };
    this.#emitError(editorError("save.failed", this.#saveState.error ?? "Save failed."));
    return this.getSaveState();
  }
  requestPublish(context = {
    reason: "manual"
  }) {
    const document = sanitizeDocument(this.#document, this.#registry);
    const validation = validateDocument(document, this.#registry);
    for (const error of validation.errors)this.#emitError(error);
    this.#overlappingPublish ||= this.#publishState.publishing;
    this.#publishState = {
      ...this.#publishState,
      publishing: true,
      requestId: ++this.#sequence,
      lastRequestedAt: new Date().toISOString()
    };
    delete this.#publishState.error;
    const request = {
      document,
      context,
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
    if (!this.#publishState.publishing || (state.requestId === undefined ? this.#overlappingPublish : state.requestId !== this.#publishState.requestId)) return this.getPublishState();
    this.#overlappingPublish = false;
    const normalizedState = normalizeCompletionError(state, "Publish failed.");
    this.#publishState = {
      ...this.#publishState,
      ...normalizedState,
      publishing: false,
      lastCompletedAt: new Date().toISOString()
    };
    if (!Object.prototype.hasOwnProperty.call(state, "error") || state.error === undefined) delete this.#publishState.error;
    if (this.#publishState.error !== undefined) {
      delete this.#publishState.lastCompletedAt;
      this.#emitError(editorError("publish.failed", this.#publishState.error ?? "Publish failed."));
      this.#events.emit({
        type: "publish:failed",
        state: this.getPublishState()
      });
      return this.getPublishState();
    }
    this.#events.emit({
      type: "publish:completed",
      state: this.getPublishState()
    });
    return this.getPublishState();
  }
  failPublish(error, requestId) {
    if (!this.#publishState.publishing || (requestId === undefined ? this.#overlappingPublish : requestId !== this.#publishState.requestId)) return this.getPublishState();
    this.#overlappingPublish = false;
    this.#publishState = {
      ...this.#publishState,
      publishing: false,
      error: normalizeStateError(error, "Publish failed.")
    };
    delete this.#publishState.lastCompletedAt;
    this.#emitError(editorError("publish.failed", this.#publishState.error ?? "Publish failed."));
    this.#events.emit({
      type: "publish:failed",
      state: this.getPublishState()
    });
    return this.getPublishState();
  }
  subscribe(listener) {
    return this.#events.subscribe(listener);
  }
  destroy() {
    this.#events.clear();
  }
  #applyDocumentCommand(command, pushHistory) {
    const before = {
      document: this.#document,
      selection: this.#selection
    };
    const result = applyCommand(this.#document, command, this.#registry);
    if (!result.changed || result.errors.length > 0) {
      for (const error of result.errors)this.#emitError(error);
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false,
        errors: result.errors
      };
    }
    this.#document = sanitizeDocument(normalizeDocument(result.document, this.#registry), this.#registry);
    this.#selection = normalizeSelection(this.#document, this.#selection);
    this.#saveState = {
      ...this.#saveState,
      dirty: true
    };
    if (pushHistory) {
      this.#history.push({
        before,
        after: {
          document: this.#document,
          selection: this.#selection
        },
        commands: [
          command
        ]
      });
    }
    this.#emitChanged(true);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true
    };
  }
  #setSelection(selection) {
    const normalized = normalizeSelection(this.#document, selection);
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
    this.#emitChanged(false);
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
      request: this.save(context)
    };
  }
  #requestPublish(context) {
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      request: this.requestPublish(context)
    };
  }
  #emitChanged(documentChanged) {
    if (documentChanged) {
      this.#revision++;
      this.#events.emit({
        type: "document:changed",
        document: this.getDocument()
      });
    }
    this.#events.emit({
      type: "selection:changed",
      selection: this.getSelection()
    });
    if (documentChanged) {
      this.#events.emit({
        type: "history:changed",
        canUndo: this.#history.canUndo,
        canRedo: this.#history.canRedo
      });
    }
    if (documentChanged) this.#emitValidation();
  }
  #emitValidation() {
    const validation = validateDocument(this.#document, this.#registry);
    this.#events.emit({
      type: "validation:changed",
      validation
    });
    for (const error of validation.errors)this.#emitError(error);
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
function createEditor(config = {}) {
  return new HeadlessEditorController(config);
}
function isEditorCommand(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && typeof value.type === "string" && "payload" in value;
}
function validateDispatchCommand(value, readOnly, mode) {
  if (!isEditorCommand(value)) {
    return {
      ok: false,
      error: editorError("command.invalid", "Command must be an object with a string type.")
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
