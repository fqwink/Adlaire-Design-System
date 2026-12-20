import {
  asRecord,
  cloneJson,
  collectBlockIds,
  createDefaultBlockRegistry,
  createEmptyDocument,
  findBlock,
  findBlockLocation,
  flattenBlocks,
  isRecord,
  isSafeResource,
  jsonValue,
  normalizeBlock,
  retainedFields,
  sameData,
  type ToolRegistry,
  validateInlineContent,
} from "./document.ts";
import {
  inspectDocument,
  inspectStructure,
  validBlockMeta,
} from "./validation.ts";
import { isValidPosition } from "./selection.ts";
import { editorError } from "./events.ts";
import type {
  DeleteBlockPayload,
  EditorBlock,
  EditorCommand,
  EditorDocument,
  EditorError,
  InsertBlockPayload,
  MergeBlockPayload,
  MoveBlockPayload,
  SetDocumentMetaPayload,
  SplitBlockPayload,
  UpdateBlockPayload,
} from "./types.ts";

export interface CommandResult {
  document: EditorDocument;
  changed: boolean;
  errors: EditorError[];
}

type DocumentCommandHandler = (
  document: EditorDocument,
  command: EditorCommand,
  registry?: ToolRegistry,
) => CommandResult;

const documentCommandHandlers: Record<string, DocumentCommandHandler> = {
  "insert-block": (document, command, registry) =>
    runInsertBlock(
      document,
      commandPayload<InsertBlockPayload>(command),
      registry,
    ),
  "delete-block": (document, command) =>
    runDeleteBlock(document, commandPayload<DeleteBlockPayload>(command)),
  "update-block": (document, command, registry) =>
    runUpdateBlock(
      document,
      commandPayload<UpdateBlockPayload>(command),
      registry,
    ),
  "move-block": (document, command, registry) =>
    runMoveBlock(document, commandPayload<MoveBlockPayload>(command), registry),
  "split-block": (document, command, registry) =>
    runSplitBlock(
      document,
      commandPayload<SplitBlockPayload>(command),
      registry,
    ),
  "merge-block": (document, command, registry) =>
    runMergeBlock(
      document,
      commandPayload<MergeBlockPayload>(command),
      registry,
    ),
  "set-document-meta": (document, command) =>
    runSetDocumentMeta(
      document,
      commandPayload<SetDocumentMetaPayload>(command),
    ),
} as const;

export function applyCommand(
  document: EditorDocument,
  command: EditorCommand,
  registry?: ToolRegistry,
): CommandResult {
  if (!jsonValue(document)) {
    let copy: EditorDocument;
    try {
      copy = structuredClone(document);
    } catch {
      copy = createEmptyDocument();
    }
    return failed(
      copy,
      editorError("document.invalid", "Expected a JSON document."),
    );
  }
  const result = prepareRevision(document, command, registry);
  if (result.changed) {
    const error = inspectDocument(result.document, registry).current.errors
      .find((e) => e.code !== "validation.pending");
    if (error) return failed(cloneJson(document), error);
  }
  return { ...result, document: cloneJson(result.document) };
}

// Keep the original public entry point detached even for failed commands.
export const prepareCommand = applyCommand;

// Internal only. The controller owns immutable revisions and validates the final batch.
export function prepareRevision(
  document: EditorDocument,
  command: EditorCommand,
  registry: ToolRegistry = createDefaultBlockRegistry(),
): CommandResult {
  if (!command || typeof command.type !== "string") {
    return failed(
      document,
      editorError("command.invalid", "Command must be valid."),
    );
  }
  const issue = inspectStructure(document, registry);
  if (issue) return failed(document, issue);
  if (!isRecord(command.payload) || !jsonValue(command)) {
    return failed(
      document,
      editorError("command.payload.invalid", "Expected JSON object."),
    );
  }
  const p = command.payload;
  const unlock = command.type === "update-block" && p.data === undefined &&
    isRecord(p.meta) && p.meta.locked === false &&
    Object.keys(p.meta).length === 1;
  const targets = command.type === "merge-block"
    ? [p.sourceBlockId, p.targetBlockId]
    : command.type === "move-block"
    ? [p.blockId, p.toParentBlockId]
    : command.type === "insert-block"
    ? [p.parentBlockId]
    : [p.blockId];
  for (const id of targets) {
    if (id === undefined) continue;
    if (typeof id !== "string" || !id.trim()) {
      return failed(
        document,
        editorError("command.payload.invalid", "Invalid target ID."),
      );
    }
    const location = findBlockLocation(document.blocks, id);
    if (!location) continue;
    let block: EditorBlock | null = location.block;
    while (block) {
      if (block.meta?.locked && !(unlock && block.id === p.blockId)) {
        return failed(
          document,
          editorError("block.locked", "Block is locked.", block.id),
        );
      }
      block = findBlockLocation(document.blocks, block.id)?.parent ?? null;
    }
    if (
      ["delete-block", "move-block", "merge-block"].includes(command.type) &&
      (command.type !== "move-block" || id === p.blockId) &&
      flattenBlocks({ ...document, blocks: location.block.children ?? [] })
        .some((b) => b.meta?.locked)
    ) {
      return failed(
        document,
        editorError("block.locked", "A descendant is locked.", id),
      );
    }
  }
  const handler = Object.hasOwn(documentCommandHandlers, command.type)
    ? documentCommandHandlers[command.type]
    : undefined;
  if (handler) {
    try {
      const result = handler(
        document,
        cloneJson(command),
        registry,
      );
      if (!result.changed) return result;
      return sameData(document, result.document)
        ? { document, changed: false, errors: [] }
        : result;
    } catch {
      return failed(
        document,
        editorError("command.failed", "Command or tool failed."),
      );
    }
  }
  return failed(
    document,
    editorError("command.unknown", `Unknown command '${command.type}'.`),
  );
}

export function insertBlock(
  document: EditorDocument,
  payload: Partial<InsertBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  return applyCommand(document, { type: "insert-block", payload }, registry);
}

export function deleteBlock(
  document: EditorDocument,
  payload: Partial<DeleteBlockPayload>,
): CommandResult {
  return applyCommand(document, { type: "delete-block", payload });
}

export function updateBlock(
  document: EditorDocument,
  payload: Partial<UpdateBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  return applyCommand(document, { type: "update-block", payload }, registry);
}

export function moveBlock(
  document: EditorDocument,
  payload: Partial<MoveBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  return applyCommand(document, { type: "move-block", payload }, registry);
}

export function splitBlock(
  document: EditorDocument,
  payload: Partial<SplitBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  return applyCommand(document, { type: "split-block", payload }, registry);
}

export function mergeBlock(
  document: EditorDocument,
  payload: Partial<MergeBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  return applyCommand(document, { type: "merge-block", payload }, registry);
}

export function setDocumentMeta(
  document: EditorDocument,
  payload: Partial<SetDocumentMetaPayload>,
): CommandResult {
  return applyCommand(document, { type: "set-document-meta", payload });
}

function commandPayload<TPayload extends object>(
  command: EditorCommand,
): Partial<TPayload> {
  return asRecord(command.payload) as Partial<TPayload>;
}

function runInsertBlock(
  document: EditorDocument,
  payload: Partial<InsertBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  if (!payload?.block?.id || !payload.block.type) {
    return failed(
      document,
      editorError("command.payload.invalid", "insert-block requires a block."),
    );
  }
  const issue = inspectStructure(
    { ...document, blocks: [payload.block] },
    registry,
  );
  if (issue) return failed(document, issue);
  if (payload.select !== undefined && typeof payload.select !== "boolean") {
    return failed(
      document,
      editorError("command.payload.invalid", "Invalid selection flag."),
    );
  }
  const size = payload.parentBlockId
    ? (findBlock(document, payload.parentBlockId)?.children?.length ?? 0)
    : document.blocks.length;
  if (payload.index !== undefined && !indexInRange(payload.index, size)) {
    return failed(
      document,
      editorError("block.index.invalid", "Invalid insertion index."),
    );
  }
  for (const child of flattenBlocks({ ...document, blocks: [payload.block] })) {
    if (
      (Object.keys(child.data).length ||
        ["image", "file", "unsupported"].includes(child.type)) &&
      !validUpdate(child.type, child.data)
    ) {
      return failed(
        document,
        editorError("block.data.invalid", "Invalid block data.", child.id),
      );
    }
  }
  const block = registry
    ? normalizeBlock(payload.block, registry)
    : cloneJson(payload.block);
  const ids = collectBlockIds(document.blocks);
  for (const child of flattenBlocks({ ...document, blocks: [block] })) {
    if (ids.has(child.id)) {
      return failed(
        document,
        editorError(
          "block.id.duplicate",
          "Duplicate block id: " + child.id,
          child.id,
        ),
      );
    }
    ids.add(child.id);
  }
  if (payload.parentBlockId) {
    const parent = findBlock(document, payload.parentBlockId);
    if (!parent) {
      return failed(
        document,
        editorError(
          "block.parent.notFound",
          "Parent block was not found.",
          payload.parentBlockId,
        ),
      );
    }
    const boundaryError = childBoundaryError(parent, registry);
    if (boundaryError) return failed(document, boundaryError);
    return changed({
      ...document,
      blocks: updateBlockById(
        document.blocks,
        parent.id,
        (target) => insertChildBlock(target, block, payload.index),
      ),
    });
  }
  return changed({
    ...document,
    blocks: insertAt(document.blocks, block, payload.index),
  });
}

function runDeleteBlock(
  document: EditorDocument,
  payload: Partial<DeleteBlockPayload>,
): CommandResult {
  if (typeof payload?.blockId !== "string") {
    return failed(
      document,
      editorError("command.payload.invalid", "delete-block requires blockId."),
    );
  }
  const issue = inspectStructure(document);
  if (issue) return failed(document, issue);
  const removed = removeBlockById(document.blocks, payload.blockId);
  if (!removed.block) {
    return failed(
      document,
      editorError(
        "block.notFound",
        `Block '${payload.blockId}' was not found.`,
        payload.blockId,
      ),
    );
  }
  return changed({ ...document, blocks: removed.blocks });
}

function runUpdateBlock(
  document: EditorDocument,
  payload: Partial<UpdateBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  if (typeof payload?.blockId !== "string") {
    return failed(
      document,
      editorError("command.payload.invalid", "update-block requires blockId."),
    );
  }
  const target = findBlock(document, payload.blockId);
  if (!target) {
    return failed(
      document,
      editorError(
        "block.notFound",
        `Block '${payload.blockId}' was not found.`,
        payload.blockId,
      ),
    );
  }
  if (
    (payload.data !== undefined && !validUpdate(target.type, payload.data)) ||
    (payload.meta !== undefined && !validBlockMeta(payload.meta))
  ) {
    return failed(
      document,
      editorError("block.data.invalid", "Invalid data or metadata.", target.id),
    );
  }
  if (target.type === "unsupported" && payload.data !== undefined) {
    return failed(
      document,
      editorError(
        "block.unsupported.readOnly",
        "Unsupported block data is read-only.",
        payload.blockId,
      ),
    );
  }
  if (payload.data === undefined && payload.meta === undefined) {
    return { document, changed: false, errors: [] };
  }
  return changed({
    ...document,
    blocks: updateBlockById(document.blocks, payload.blockId, (block) => {
      const next = {
        ...block,
        data: payload.data === undefined ? block.data : asRecord(payload.data),
        ...(payload.meta === undefined
          ? {}
          : { meta: { ...block.meta, ...payload.meta } }),
      };
      if (!registry || payload.data === undefined) return next;
      // Changing the parent must never re-run normalization on its children.
      const { children, ...single } = next;
      return {
        ...normalizeBlock(single, registry),
        ...(children ? { children } : {}),
      };
    }),
  });
}

function runMoveBlock(
  document: EditorDocument,
  payload: Partial<MoveBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  if (
    typeof payload?.blockId !== "string" || typeof payload.toIndex !== "number"
  ) {
    return failed(
      document,
      editorError(
        "command.payload.invalid",
        "move-block requires blockId and toIndex.",
        payload?.blockId,
      ),
    );
  }
  const source = findBlockLocation(document.blocks, payload.blockId);
  if (!source) {
    return failed(
      document,
      editorError(
        "block.notFound",
        `Block '${payload.blockId}' was not found.`,
        payload.blockId,
      ),
    );
  }
  if (
    payload.fromParentBlockId !== undefined &&
    source.parent?.id !== payload.fromParentBlockId
  ) {
    return failed(
      document,
      editorError(
        "block.parent.mismatch",
        "Source block parent does not match fromParentBlockId.",
        payload.blockId,
      ),
    );
  }
  const removed = removeBlockById(document.blocks, payload.blockId);
  if (!removed.block) {
    return failed(
      document,
      editorError(
        "block.notFound",
        `Block '${payload.blockId}' was not found.`,
        payload.blockId,
      ),
    );
  }
  const size = payload.toParentBlockId
    ? (findBlock(
      { ...document, blocks: removed.blocks },
      payload.toParentBlockId,
    )?.children?.length ?? 0)
    : removed.blocks.length;
  if (!indexInRange(payload.toIndex, size)) {
    return failed(
      document,
      editorError("block.index.invalid", "Invalid move index."),
    );
  }
  const movedBlock = removed.block;
  if (payload.toParentBlockId) {
    const parent = findBlock(
      { ...document, blocks: removed.blocks },
      payload.toParentBlockId,
    );
    if (!parent) {
      return failed(
        document,
        editorError(
          "block.parent.notFound",
          "Target parent block was not found.",
          payload.toParentBlockId,
        ),
      );
    }
    const boundaryError = childBoundaryError(parent, registry);
    if (boundaryError) return failed(document, boundaryError);
    return changed({
      ...document,
      blocks: updateBlockById(
        removed.blocks,
        parent.id,
        (target) => insertChildBlock(target, movedBlock, payload.toIndex),
      ),
    });
  }
  return changed({
    ...document,
    blocks: insertAt(removed.blocks, movedBlock, payload.toIndex),
  });
}

function runSplitBlock(
  document: EditorDocument,
  payload: Partial<SplitBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  if (typeof payload?.blockId !== "string") {
    return failed(
      document,
      editorError(
        "command.payload.invalid",
        "split-block requires blockId.",
        payload?.blockId,
      ),
    );
  }
  const location = findBlockLocation(document.blocks, payload.blockId);
  if (!location) {
    return failed(
      document,
      editorError(
        "block.notFound",
        `Block '${payload.blockId}' was not found.`,
        payload.blockId,
      ),
    );
  }
  if (location.block.type === "unsupported") {
    return failed(
      document,
      editorError(
        "block.unsupported.split",
        "Unsupported block cannot be split.",
        payload.blockId,
      ),
    );
  }
  if (location.block.children?.length) {
    return failed(
      document,
      editorError(
        "block.split.children",
        "Move child blocks before splitting their parent.",
        location.block.id,
      ),
    );
  }
  if (
    payload.position !== undefined &&
    (!payload.position || payload.position.blockId !== payload.blockId ||
      !isValidPosition(document, payload.position))
  ) {
    return failed(
      document,
      editorError(
        "block.split.unsupported",
        "Position must belong to the target block.",
        payload.blockId,
      ),
    );
  }
  const ids = collectBlockIds(document.blocks);
  const base = location.block.id + "-split";
  let newId = base;
  for (let i = 2; ids.has(newId); i++) newId = base + "-" + i;
  const splitPayload: SplitBlockPayload = {
    blockId: payload.blockId,
    ...(payload.position === undefined ? {} : { position: payload.position }),
  };
  if (!validUpdate(location.block.type, location.block.data)) {
    return failed(
      document,
      editorError(
        "block.data.invalid",
        "Invalid split source.",
        location.block.id,
      ),
    );
  }
  const split = splitBlockData(withoutRange(location.block), splitPayload);
  if ("error" in split) return failed(document, split.error);
  const [left, right] = split.blocks;
  right.id = newId;
  const nextSiblings = [
    ...location.siblings.slice(0, location.index),
    registry ? normalizeBlock(left, registry) : left,
    registry ? normalizeBlock(right, registry) : right,
    ...location.siblings.slice(location.index + 1),
  ];
  if (!location.parent) return changed({ ...document, blocks: nextSiblings });
  return changed({
    ...document,
    blocks: updateBlockById(
      document.blocks,
      location.parent.id,
      (parent) => ({ ...parent, children: nextSiblings }),
    ),
  });
}

function withoutRange(block: EditorBlock): EditorBlock {
  if (!block.meta?.sourceRange) return block;
  const meta = { ...block.meta };
  delete meta.sourceRange;
  const copy: EditorBlock = { ...block, meta };
  if (!Object.keys(meta).length) delete copy.meta;
  return copy;
}

function runMergeBlock(
  document: EditorDocument,
  payload: Partial<MergeBlockPayload>,
  registry?: ToolRegistry,
): CommandResult {
  if (
    typeof payload?.sourceBlockId !== "string" ||
    typeof payload.targetBlockId !== "string"
  ) {
    return failed(
      document,
      editorError(
        "command.payload.invalid",
        "merge-block requires sourceBlockId and targetBlockId.",
      ),
    );
  }
  if (payload.sourceBlockId === payload.targetBlockId) {
    return failed(
      document,
      editorError(
        "block.merge.sameBlock",
        "Cannot merge a block into itself.",
        payload.sourceBlockId,
      ),
    );
  }
  const source = findBlock(document, payload.sourceBlockId);
  const target = findBlock(document, payload.targetBlockId);
  if (!source || !target) {
    return failed(
      document,
      editorError("block.notFound", "Merge source or target was not found."),
    );
  }
  if (source.children?.length || target.children?.length) {
    return failed(
      document,
      editorError(
        "block.merge.children",
        "Move child blocks before merging their parent.",
        source.id,
      ),
    );
  }
  if (source.type === "unsupported" || target.type === "unsupported") {
    return failed(
      document,
      editorError(
        "block.unsupported.merge",
        "Unsupported block cannot be merged.",
      ),
    );
  }
  if (source.type !== target.type) {
    return failed(
      document,
      editorError(
        "block.merge.typeMismatch",
        "Only blocks of the same type can be merged.",
      ),
    );
  }
  for (const block of [target, source]) {
    if (!validUpdate(block.type, block.data)) {
      return failed(
        document,
        editorError("block.data.invalid", "Invalid merge source.", block.id),
      );
    }
  }
  const tool = registry?.get(target.type, "block");
  if (
    !tool?.merge ||
    !sameData(withoutRange(target).meta, withoutRange(source).meta) ||
    (target.type === "heading" && target.data.level !== source.data.level) ||
    (target.type === "list" && target.data.style !== source.data.style) ||
    (target.type === "code" && target.data.language !== source.data.language)
  ) {
    return failed(
      document,
      editorError(
        "block.merge.unsupported",
        "No lossless merge for these blocks.",
      ),
    );
  }
  const mergedData = tool.merge(cloneJson(target.data), cloneJson(source.data));
  if (
    !isRecord(mergedData) || !jsonValue(mergedData) ||
    !validUpdate(target.type, mergedData)
  ) {
    return failed(
      document,
      editorError("block.merge.invalid", "Invalid merge result."),
    );
  }
  const withoutSource = removeBlockById(document.blocks, source.id).blocks;
  return changed({
    ...document,
    blocks: updateBlockById(
      withoutSource,
      target.id,
      (block) =>
        registry
          ? normalizeBlock(
            { ...withoutRange(block), data: mergedData },
            registry,
          )
          : { ...withoutRange(block), data: mergedData },
    ),
  });
}

function runSetDocumentMeta(
  document: EditorDocument,
  payload: Partial<SetDocumentMetaPayload>,
): CommandResult {
  if (
    !isRecord(payload.meta) ||
    (payload.merge !== undefined && typeof payload.merge !== "boolean")
  ) {
    return failed(
      document,
      editorError(
        "command.payload.invalid",
        "set-document-meta requires meta.",
      ),
    );
  }
  const meta = asRecord(payload.meta);
  return changed({
    ...document,
    meta: payload.merge === false
      ? cloneJson(meta)
      : { ...document.meta, ...meta },
  });
}

function splitBlockData(
  block: EditorBlock,
  payload: SplitBlockPayload,
): { blocks: [EditorBlock, EditorBlock] } | { error: EditorError } {
  const position = payload.position;
  const data = asRecord(block.data);
  if (
    block.type === "code" && position?.path?.length === 1 &&
    position.path[0] === "code" &&
    typeof data.code === "string"
  ) {
    const offset = validOffset(position.offset, data.code.length);
    if (offset === null) {
      return {
        error: editorError(
          "block.split.unsupported",
          "Split position is outside editable text.",
          block.id,
        ),
      };
    }
    return {
      blocks: [
        { ...block, data: { ...data, code: data.code.slice(0, offset) } },
        {
          ...block,
          id: `${block.id}-split`,
          data: { ...data, code: data.code.slice(offset) },
        },
      ],
    };
  }
  if (
    position?.path?.length === 3 && position.path[0] === "text" &&
    typeof position.path[1] === "number" &&
    position.path[2] === "text"
  ) {
    const items = Array.isArray(data.text)
      ? data.text.map((item) => cloneJson(item))
      : null;
    const index = position.path[1];
    const item = items?.[index];
    if (
      !items || !item || typeof item !== "object" ||
      (item as { type?: unknown }).type !== "text" ||
      typeof (item as { text?: unknown }).text !== "string"
    ) {
      return {
        error: editorError(
          "block.split.unsupported",
          "Split position must target editable text.",
          block.id,
        ),
      };
    }
    const text = (item as { text: string }).text;
    const offset = validOffset(position.offset, text.length);
    if (offset === null) {
      return {
        error: editorError(
          "block.split.unsupported",
          "Split position is outside editable text.",
          block.id,
        ),
      };
    }
    const leftItem = { ...item, text: text.slice(0, offset) };
    const rightItem = { ...item, text: text.slice(offset) };
    const leftData = { ...data, text: [...items.slice(0, index), leftItem] };
    const rightData = { ...data, text: [rightItem, ...items.slice(index + 1)] };
    return {
      blocks: [{ ...block, data: leftData }, {
        ...block,
        id: `${block.id}-split`,
        data: rightData,
      }],
    };
  }
  if (!position && block.type === "code" && typeof data.code === "string") {
    return {
      blocks: [{ ...block, data: cloneJson(data) }, {
        ...block,
        data: { ...data, code: "" },
      }],
    };
  }
  if (
    !position &&
    ["paragraph", "heading", "quote", "callout"].includes(block.type)
  ) {
    return {
      blocks: [{ ...block, data: cloneJson(data) }, {
        ...block,
        data: { ...data, text: [] },
      }],
    };
  }
  return {
    error: editorError(
      "block.split.unsupported",
      "Split position is not supported for this block.",
      block.id,
    ),
  };
}

function indexInRange(index: number, size: number): boolean {
  return Number.isSafeInteger(index) && index >= 0 && index <= size;
}
export function validUpdate(type: string, data: unknown): boolean {
  if (!isRecord(data) || !retainedFields(type, data)) return false;
  switch (type) {
    case "unsupported":
      return typeof data.originalType === "string" &&
        isRecord(data.originalData);
    case "code":
      return typeof data.code === "string" &&
        (data.language === undefined || typeof data.language === "string");
    case "heading":
      return typeof data.level === "number" &&
        [1, 2, 3, 4, 5, 6].includes(data.level) &&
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
      return (data.style === undefined ||
        (typeof data.style === "string" &&
          ["ordered", "unordered", "checklist"].includes(data.style))) &&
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

function insertAt(
  blocks: EditorBlock[],
  block: EditorBlock,
  index = blocks.length,
): EditorBlock[] {
  const next = blocks.slice();
  next.splice(Math.max(0, Math.min(index, next.length)), 0, cloneJson(block));
  return next;
}

function childBoundaryError(
  parent: EditorBlock,
  registry?: ToolRegistry,
): EditorError | null {
  const parentTool = registry?.get(parent.type);
  return parentTool && !parentTool.allowsChildren
    ? editorError(
      "block.children.notAllowed",
      `Block type '${parent.type}' does not allow nested blocks.`,
      parent.id,
    )
    : null;
}

function insertChildBlock(
  parent: EditorBlock,
  block: EditorBlock,
  index?: number,
): EditorBlock {
  return { ...parent, children: insertAt(parent.children ?? [], block, index) };
}

function removeBlockById(
  blocks: EditorBlock[],
  blockId: string,
): { blocks: EditorBlock[]; block: EditorBlock | null } {
  let removed: EditorBlock | null = null;
  const next = blocks.flatMap((block): EditorBlock[] => {
    if (block.id === blockId) {
      removed = cloneJson(block);
      return [];
    }
    if (!block.children) return [block];
    const childResult = removeBlockById(block.children, blockId);
    if (childResult.block) removed = childResult.block;
    return childResult.block
      ? [{ ...block, children: childResult.blocks }]
      : [block];
  });
  return { blocks: next, block: removed };
}

function updateBlockById(
  blocks: EditorBlock[],
  blockId: string,
  updater: (block: EditorBlock) => EditorBlock,
): EditorBlock[] {
  return blocks.map((block) => {
    if (block.id === blockId) return updater(cloneJson(block));
    if (block.children) {
      return {
        ...block,
        children: updateBlockById(block.children, blockId, updater),
      };
    }
    return block;
  });
}

function changed(document: EditorDocument): CommandResult {
  return { document, changed: true, errors: [] };
}

function failed(document: EditorDocument, error: EditorError): CommandResult {
  return { document, changed: false, errors: [error] };
}

function validOffset(value: unknown, length: number): number | null {
  if (value === undefined) return length;
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 0 && value <= length ? value : null;
}
