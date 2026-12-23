import {
  cloneJson,
  createDefaultBlockRegistry,
  isRecord,
  isSafeHref,
  isSafeResource,
  jsonValue,
  normalizeBlock,
  ToolRegistry,
  validBlockData,
} from "./document.ts";
import { isValidSelection } from "./selection.ts";
import { editorError } from "./events.ts";
import type {
  EditorBlock,
  EditorDocument,
  EditorError,
  EditorSelection,
  EditorValidationResult,
} from "./types.ts";

export function sanitizeDocument(
  document: EditorDocument,
  registry?: ToolRegistry,
): EditorDocument {
  if (!jsonValue(document)) throw new TypeError("Expected JSON document.");
  document = cloneJson(document);
  if (registry) registry = new ToolRegistry(registry.list());
  return {
    ...document,
    ...(document.meta ? { meta: cloneJson(document.meta) } : {}),
    blocks: document.blocks.map((block) => sanitizeBlock(block, registry)),
  };
}

export function sanitizeBlock(
  block: EditorBlock,
  registry?: ToolRegistry,
): EditorBlock {
  const normalized = registry ? normalizeBlock(block, registry) : block;
  const data = cloneJson(normalized.data ?? {});
  if (["paragraph", "quote", "heading", "callout"].includes(normalized.type)) {
    sanitizeValue(data.text);
  }
  if (normalized.type === "list" && Array.isArray(data.items)) {
    for (const item of data.items) {
      if (isRecord(item)) sanitizeValue(item.content);
    }
  }
  if (normalized.type === "image" && !isSafeResource(data.src)) data.src = "";
  if (normalized.type === "file" && !isSafeResource(data.href)) data.href = "";
  return {
    ...normalized,
    ...(normalized.meta ? { meta: cloneJson(normalized.meta) } : {}),
    data,
    ...(normalized.children
      ? {
        children: normalized.children.map((child) => sanitizeBlock(child)),
      }
      : {}),
  };
}

type Pending = Promise<EditorError | null>[];
function result(
  errors: EditorError[],
  warnings: EditorError[] = [],
): EditorValidationResult {
  return { valid: errors.length === 0, errors, warnings };
}
export function validBlockMeta(meta: unknown): boolean {
  if (!isRecord(meta)) return false;
  const range = meta.sourceRange;
  return (meta.createdAt === undefined || typeof meta.createdAt === "string") &&
    (meta.updatedAt === undefined || typeof meta.updatedAt === "string") &&
    (meta.locked === undefined || typeof meta.locked === "boolean") &&
    (meta.validationState === undefined ||
      ["valid", "invalid", "warning"].some((v) =>
        v === meta.validationState
      )) &&
    (range === undefined ||
      (isRecord(range) && typeof range.start === "number" &&
        typeof range.end === "number" && Number.isSafeInteger(range.start) &&
        Number.isSafeInteger(range.end) &&
        range.start >= 0 && range.end >= range.start));
}
export function inspectStructure(
  document: EditorDocument,
  registry?: ToolRegistry,
): EditorError | undefined {
  if (!isRecord(document) || !Array.isArray(document.blocks)) {
    return editorError("document.invalid", "Document needs a blocks array.");
  }
  if (typeof document.id !== "string" || !document.id.trim()) {
    return editorError("document.id.required", "Missing document ID.");
  }
  if (
    typeof document.schemaVersion !== "string" || !document.schemaVersion.trim()
  ) return editorError("document.schemaVersion.required", "Missing schema.");
  if (
    Object.keys(document).some((key) =>
      !["id", "blocks", "schemaVersion", "meta"].includes(key)
    )
  ) {
    return editorError(
      "document.invalid",
      "Use document metadata for extension fields.",
    );
  }
  if (document.meta !== undefined && !isRecord(document.meta)) {
    return editorError("document.meta.invalid", "Invalid document metadata.");
  }
  let recoverable: EditorError | undefined;
  const ids = new Set<string>();
  function visit(
    blocks: EditorBlock[],
    path: (string | number)[],
  ): EditorError | undefined {
    for (const [index, block] of blocks.entries()) {
      const at = () => [...path, index];
      if (
        !isRecord(block) || typeof block.id !== "string" || !block.id.trim() ||
        typeof block.type !== "string" || !block.type.trim() ||
        !isRecord(block.data) ||
        Object.keys(block).some((key) =>
          !["id", "type", "data", "meta", "children"].includes(key)
        ) ||
        (block.meta !== undefined && !isRecord(block.meta))
      ) {
        return editorError(
          "block.invalid",
          "Invalid block, ID, type or data.",
          undefined,
          at(),
        );
      }
      if (block.meta !== undefined && !validBlockMeta(block.meta)) {
        recoverable ??= editorError(
          "block.meta.invalid",
          "Invalid block metadata.",
          block.id,
          at(),
        );
      }
      if (ids.has(block.id)) {
        recoverable ??= editorError(
          "block.id.duplicate",
          "Duplicate block ID.",
          block.id,
          at(),
        );
      }
      ids.add(block.id);
      if (block.children !== undefined) {
        if (!Array.isArray(block.children) || path.length >= 120) {
          return editorError(
            "block.children.invalid",
            "Invalid or too deeply nested children.",
            block.id,
            at(),
          );
        }
        const error = visit(block.children, [...at(), "children"]);
        if (error) return error;
        if (
          block.children.length && registry &&
          !registry.get(block.type, "block")?.allowsChildren
        ) {
          recoverable ??= editorError(
            "block.children.notAllowed",
            "Nested blocks not allowed.",
            block.id,
            at(),
          );
        }
      }
    }
  }
  return visit(document.blocks, ["blocks"]) ?? recoverable;
}

export function inspectDocument(
  document: EditorDocument,
  registry?: ToolRegistry,
  selection?: EditorSelection | null,
) {
  const errors: EditorError[] = [],
    warnings: EditorError[] = [],
    pending: Pending = [];
  registry ??= createDefaultBlockRegistry();
  const issue = jsonValue(document)
    ? inspectStructure(document, registry)
    : editorError("document.invalid", "Expected finite JSON values.");
  if (issue) errors.push(issue);
  else {
    const visit = (blocks: EditorBlock[]) => {
      for (const block of blocks) {
        if (
          block.type === "unsupported" || !registry?.has(block.type, "block")
        ) {
          warnings.push(
            editorError(
              "block.unsupported",
              "Unsupported block is preserved.",
              block.id,
            ),
          );
        }
        if (block.meta && Object.hasOwn(block.meta, "lock")) {
          warnings.push(
            editorError(
              "block.meta.lock",
              "Only meta.locked protects a block.",
              block.id,
              ["meta", "lock"],
            ),
          );
        }
        const validFields = validBlockData(block.type, block.data);
        if (!validFields) {
          errors.push(
            editorError(
              "block.data.invalid",
              "Invalid block fields.",
              block.id,
            ),
          );
        }
        const validate = registry?.get(block.type, "block")?.validate;
        if (validate && validFields) {
          const error = editorError(
            "block.data.invalid",
            "Block data is invalid.",
            block.id,
          );
          try {
            const valid = validate(cloneJson(block.data));
            if (typeof valid === "boolean") {
              if (!valid) errors.push(error);
            } else {
              pending.push(
                Promise.resolve(valid).then(
                  (ok) => ok === true ? null : error,
                  () => error,
                ),
              );
            }
          } catch {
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
  const current = pending.length
    ? result([
      ...errors,
      editorError("validation.pending", "Validation is pending."),
    ], warnings)
    : resolved;
  const ready = pending.length
    ? Promise.all(pending).then((values) =>
      result(
        [...errors, ...values.filter((v): v is EditorError => v !== null)],
        warnings,
      )
    )
    : undefined;
  return { current, ready };
}
// Public validation must refer to one version, including across callbacks.
function inspectInput(
  document: EditorDocument,
  registry?: ToolRegistry,
  selection?: EditorSelection | null,
) {
  if (!jsonValue(document)) return inspectDocument(document, registry);
  if (selection !== undefined && !jsonValue(selection)) {
    return {
      current: result(
        [editorError("selection.invalid", "Invalid selection.")],
        [],
      ),
      ready: undefined,
    };
  }
  return inspectDocument(
    cloneJson(document),
    registry && new ToolRegistry(registry.list()),
    cloneJson(selection),
  );
}
export function validateDocument(
  document: EditorDocument,
  registry?: ToolRegistry,
  selection?: EditorSelection | null,
): EditorValidationResult {
  return inspectInput(document, registry, selection).current;
}
export async function validateDocumentAsync(
  document: EditorDocument,
  registry?: ToolRegistry,
  selection?: EditorSelection | null,
): Promise<EditorValidationResult> {
  const { current, ready } = inspectInput(document, registry, selection);
  return ready ? await ready : current;
}
export function validateBlock(
  block: EditorBlock,
  registry?: ToolRegistry,
): EditorValidationResult {
  return validateDocument({
    id: "validation",
    schemaVersion: "1.0.0",
    blocks: [block],
  }, registry);
}

function sanitizeValue(value: unknown): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) sanitizeValue(item);
    return;
  }
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.marks)) {
    const marks = record.marks.filter((mark) => {
      if (!mark || typeof mark !== "object") return false;
      const candidate = mark as Record<string, unknown>;
      return !(candidate.type === "link" &&
        (typeof candidate.href !== "string" || !isSafeHref(candidate.href)));
    });
    if (marks.length > 0) {
      record.marks = marks;
    } else {
      delete record.marks;
    }
  }
  if (
    record.type === "link" && typeof record.href === "string" &&
    !isSafeHref(record.href)
  ) {
    delete record.href;
  }
}
