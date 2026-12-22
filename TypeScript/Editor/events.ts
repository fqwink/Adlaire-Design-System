import type { EditorEvent, EditorEventListener, Unsubscribe } from "./types.ts";

export class EventBus {
  #listeners = new Set<EditorEventListener>();

  subscribe(listener: EditorEventListener): Unsubscribe {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #queue: EditorEvent[] = [];
  #draining = false;

  // Flush complete transactions in commit order, including edits by subscribers.
  batch<T>(work: () => T): T {
    if (this.#draining) return work();
    this.#draining = true;
    try {
      return work();
    } finally {
      try {
        for (const event of this.#queue) this.#deliver(event);
      } finally {
        this.#queue.length = 0;
        this.#draining = false;
      }
    }
  }

  emit(event: EditorEvent): void {
    // A subscriber can receive and mutate the returned request before the
    // current batch drains. Keep that reference out of the queue.
    const queued = event.type === "save:requested" ||
        event.type === "publish:requested"
      ? structuredClone(event)
      : event;
    this.batch(() => this.#queue.push(queued));
  }

  #deliver(event: EditorEvent): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(structuredClone(event));
      } catch (error) {
        console.error("Editor listener failed", event.type, error);
      }
    }
  }

  clear(): void {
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
