import type { EditorEvent, EditorEventListener, Unsubscribe } from "./types.ts";

export class EventBus {
  #listeners = new Set<EditorEventListener>();

  subscribe(listener: EditorEventListener): Unsubscribe {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #queue: Array<() => void> = [];
  #generation = 0;
  #draining = false;

  // Flush complete transactions in commit order, including edits by subscribers.
  batch<T>(work: () => T): T {
    if (this.#draining) return work();
    this.#draining = true;
    try {
      return work();
    } finally {
      try {
        for (const deliver of this.#queue) deliver();
      } finally {
        this.#queue.length = 0;
        this.#draining = false;
      }
    }
  }

  emit(event: EditorEvent, current: () => boolean = () => true): void {
    const generation = this.#generation;
    // With no listeners an unobserved document need not be cloned.
    if (!this.#listeners.size && !this.#draining) return;
    const queued = event.type === "document:changed" && !this.#listeners.size
      ? event
      : structuredClone(event);
    this.batch(() =>
      this.#queue.push(() =>
        this.#deliver(
          queued,
          () => generation === this.#generation && current(),
        )
      )
    );
  }

  #deliver(event: EditorEvent, current: () => boolean): void {
    for (const listener of [...this.#listeners]) {
      if (!current()) break;
      try {
        listener(structuredClone(event));
      } catch (error) {
        console.error("Editor listener failed", event.type, error);
      }
    }
  }

  clear(): void {
    this.#generation++;
    this.#listeners.clear();
  }
}

export function editorError(
  code: string,
  message: string,
  blockId?: string,
  path?: Array<string | number>,
): {
  code: string;
  message: string;
  blockId?: string;
  path?: Array<string | number>;
} {
  return {
    code,
    message,
    ...(blockId ? { blockId } : {}),
    ...(path ? { path } : {}),
  };
}
