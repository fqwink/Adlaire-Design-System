import { findBlock, flattenBlocks } from "./document.ts";
import type {
  EditorDocument,
  EditorPosition,
  EditorSelection,
} from "./types.ts";

const graphemes = new Intl.Segmenter("ja", { granularity: "grapheme" });

function textBoundary(text: string, offset: number): boolean {
  if (!text.isWellFormed() || offset > text.length) return false;
  if (offset === 0 || offset === text.length) return true;
  return graphemes.segment(text).containing(offset)?.index === offset;
}

// Formatting is not a text boundary. Resolve both representations of a
// position in the same UTF-16 string, including breaks and list items.
function inlineBoundary(
  items: unknown[],
  offset: number,
  index?: number,
): boolean {
  let start = 0;
  const content = items.map((entry, i) => {
    const item = entry as { type?: string; text?: string } | null;
    const part = item?.type === "hard-break"
      ? "\n"
      : typeof item?.text === "string"
      ? item.text
      : "";
    if (index !== undefined && i < index) start += part.length;
    return part;
  }).join("");
  return textBoundary(content, start + offset);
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
  let inline: unknown[] | undefined;
  const path = position.path ?? [];
  for (const [i, part] of path.entries()) {
    if (
      Array.isArray(value)
        ? typeof part !== "number" || !Number.isSafeInteger(part) || part < 0
        : typeof part !== "string"
    ) return false;
    if (
      typeof value !== "object" || value === null || !Object.hasOwn(value, part)
    ) return false;
    if (
      Array.isArray(value) && i === path.length - 2 && path[i + 1] === "text" &&
      value[part as number]?.type === "text"
    ) inline = value;
    value = (value as Record<string | number, unknown>)[part];
  }
  const offset = position.offset;
  if (offset === undefined) return value !== undefined;
  if (!Number.isSafeInteger(offset) || offset < 0) return false;
  if (typeof value === "string") {
    if (inline) {
      return offset <= value.length && value.isWellFormed() &&
        inlineBoundary(inline, offset, path[path.length - 2] as number);
    }
    return textBoundary(value, offset);
  }
  if (position.path?.length) return false;
  const text = block.data.text;
  if (Array.isArray(text)) return inlineBoundary(text, offset);
  return textBoundary(
    typeof block.data.code === "string" ? block.data.code : "",
    offset,
  );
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
