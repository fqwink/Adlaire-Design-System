import { cloneDocument } from "./document.ts";
import type {
  EditorCommand,
  EditorDocument,
  EditorSelection,
} from "./types.ts";

export interface HistorySnapshot {
  before: { document: EditorDocument; selection: EditorSelection | null };
  after: { document: EditorDocument; selection: EditorSelection | null };
  commands: EditorCommand[];
}

export class History {
  #undos: HistorySnapshot[] = [];
  #redos: HistorySnapshot[] = [];
  #limit: number;

  #copyState: typeof cloneState;
  constructor(limit = 100, copyState = cloneState) {
    this.#copyState = copyState;
    this.#limit = Number.isSafeInteger(limit) ? Math.max(1, limit) : 100;
  }

  get canUndo(): boolean {
    return this.#undos.length > 0;
  }

  get canRedo(): boolean {
    return this.#redos.length > 0;
  }

  push(snapshot: HistorySnapshot): void {
    this.#undos.push(cloneSnapshot(snapshot, this.#copyState));
    this.#redos = [];
    if (this.#undos.length > this.#limit) this.#undos.shift();
  }

  clear(): void {
    this.#undos = [];
    this.#redos = [];
  }

  undo(
    current: { document: EditorDocument; selection: EditorSelection | null },
    canRestore?: (document: EditorDocument) => boolean,
  ): HistorySnapshot | null {
    const snapshot = this.#undos.at(-1);
    if (!snapshot) return null;
    const restored = cloneSnapshot(snapshot, this.#copyState);
    if (canRestore && !canRestore(restored.before.document)) return null;
    this.#redos.push({
      before: this.#copyState(snapshot.before),
      after: this.#copyState(current),
      commands: snapshot.commands,
    });
    this.#undos.pop();
    return restored;
  }

  redo(
    current: { document: EditorDocument; selection: EditorSelection | null },
    canRestore?: (document: EditorDocument) => boolean,
  ): HistorySnapshot | null {
    const snapshot = this.#redos.at(-1);
    if (!snapshot) return null;
    const restored = cloneSnapshot(snapshot, this.#copyState);
    if (canRestore && !canRestore(restored.after.document)) return null;
    this.#undos.push({
      before: this.#copyState(current),
      after: this.#copyState(snapshot.after),
      commands: snapshot.commands,
    });
    this.#redos.pop();
    return restored;
  }
}

function cloneSnapshot(
  snapshot: HistorySnapshot,
  copyState: typeof cloneState,
): HistorySnapshot {
  return {
    before: copyState(snapshot.before),
    after: copyState(snapshot.after),
    commands: structuredClone(snapshot.commands),
  };
}

function cloneState(
  state: { document: EditorDocument; selection: EditorSelection | null },
) {
  return {
    document: cloneDocument(state.document),
    selection: state.selection
      ? JSON.parse(JSON.stringify(state.selection))
      : null,
  };
}
