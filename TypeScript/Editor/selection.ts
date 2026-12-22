import { findBlock, flattenBlocks } from "./document.ts";
import type {
  EditorDocument,
  EditorPosition,
  EditorSelection,
} from "./types.ts";

function textBoundary(text: string, offset: number): boolean {
  return text.isWellFormed() && offset <= text.length &&
    !(offset > 0 && /[\uD800-\uDBFF]/.test(text.charAt(offset - 1)) &&
      /[\uDC00-\uDFFF]/.test(text.charAt(offset)));
}

export function isValidPosition(
  document: EditorDocument,
  position: EditorPosition,
): boolean {
  const block = position && findBlock(document, position.blockId);
  if (
    !block || (position.path !== undefined && !Array.isArray(position.path))
  ) return false;
  let value: unknown = block.data;
  for (const part of position.path ?? []) {
    if (
      Array.isArray(value)
        ? typeof part !== "number" || !Number.isSafeInteger(part) || part < 0
        : typeof part !== "string"
    ) return false;
    if (
      typeof value !== "object" || value === null || !Object.hasOwn(value, part)
    ) return false;
    value = (value as Record<string | number, unknown>)[part];
  }
  const offset = position.offset;
  if (offset === undefined) return value !== undefined;
  if (!Number.isSafeInteger(offset) || offset < 0) return false;
  if (typeof value === "string") return textBoundary(value, offset);
  if (position.path?.length) return false;
  const text = block.data.text;
  const content = Array.isArray(text)
    ? text.map((item) =>
      item?.type === "hard-break"
        ? "\n"
        : typeof item?.text === "string"
        ? item.text
        : ""
    ).join("")
    : typeof block.data.code === "string"
    ? block.data.code
    : "";
  return textBoundary(content, offset);
}

export function isValidSelection(
  document: EditorDocument,
  selection: EditorSelection | null,
): boolean {
  if (selection === null) return true;
  if (
    !selection || !isValidPosition(document, selection.anchor) ||
    !isValidPosition(document, selection.focus)
  ) return false;
  const { anchor, focus, mode } = selection;
  if (mode === "range") return true;
  if (anchor.blockId !== focus.blockId) return false;
  return mode === "block" || (mode === "caret" &&
    anchor.offset === focus.offset &&
    JSON.stringify(anchor.path ?? []) === JSON.stringify(focus.path ?? []));
}

export function normalizeSelection(
  document: EditorDocument,
  selection: EditorSelection | null,
): EditorSelection | null {
  if (!selection || !isValidSelection(document, selection)) return null;
  return {
    mode: selection.mode,
    anchor: normalizePosition(selection.anchor),
    focus: normalizePosition(selection.focus),
  };
}

export function getFirstBlockPosition(
  document: EditorDocument,
): EditorPosition | null {
  const block = document.blocks[0];
  return block ? { blockId: block.id } : null;
}

export function getLastBlockPosition(
  document: EditorDocument,
): EditorPosition | null {
  const blocks = flattenBlocks(document);
  const block = blocks[blocks.length - 1];
  return block ? { blockId: block.id } : null;
}

export function getNextBlockPosition(
  document: EditorDocument,
  blockId: string,
): EditorPosition | null {
  const blocks = flattenBlocks(document);
  const index = blocks.findIndex((block) => block.id === blockId);
  return index >= 0 && blocks[index + 1]
    ? { blockId: blocks[index + 1].id }
    : null;
}

export function getPreviousBlockPosition(
  document: EditorDocument,
  blockId: string,
): EditorPosition | null {
  const blocks = flattenBlocks(document);
  const index = blocks.findIndex((block) => block.id === blockId);
  return index > 0 ? { blockId: blocks[index - 1].id } : null;
}

export function sameSelection(
  left: EditorSelection | null,
  right: EditorSelection | null,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function normalizePosition(position: EditorPosition): EditorPosition {
  return {
    blockId: position.blockId,
    ...(position.path?.length ? { path: [...position.path] } : {}),
    ...(typeof position.offset === "number" ? { offset: position.offset } : {}),
  };
}
