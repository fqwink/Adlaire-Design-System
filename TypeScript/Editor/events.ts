import type { EditorEvent, EditorEventListener, Unsubscribe } from "./types.ts";

export class EventBus {
  #listeners = new Map<EditorEventListener, symbol>();

  subscribe(listener: EditorEventListener): Unsubscribe {
    const key = this.#listeners.get(listener) ?? Symbol();
    this.#listeners.set(listener, key);
    return () => {
      if (this.#listeners.get(listener) === key) {
        this.#listeners.delete(listener);
      }
    };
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
    if (!this.#listeners.size) return;
    const listeners = [...this.#listeners];
    const queued = structuredClone(event);
    this.batch(() =>
      this.#queue.push(() =>
        this.#deliver(
          queued,
          listeners,
          () => generation === this.#generation && current(),
        )
      )
    );
  }

  #deliver(
    event: EditorEvent,
    listeners: [EditorEventListener, symbol][],
    current: () => boolean,
  ): void {
    for (const [listener, key] of listeners) {
      if (this.#listeners.get(listener) !== key) continue;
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
