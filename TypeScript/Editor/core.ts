import { prepareRevision, validUpdate } from "./commands.ts";
import {
  asRecord,
  cloneDocument,
  cloneJson,
  createDefaultBlockRegistry,
  createEmptyDocument,
  findBlock,
  flattenBlocks,
  jsonValue,
  normalizeDocument,
  sameData,
  ToolRegistry,
} from "./document.ts";
import { editorError, EventBus } from "./events.ts";
import { History } from "./history.ts";
import { normalizeSelection, sameSelection } from "./selection.ts";
import {
  inspectDocument,
  inspectStructure,
  validateBlock,
} from "./validation.ts";
import type {
  EditorCommand,
  EditorCommandResult,
  EditorConfig,
  EditorController,
  EditorDocument,
  EditorError,
  EditorEventListener,
  EditorSelection,
  EditorValidationResult,
  HistoryCheckpoint,
  PublishContext,
  PublishRequest,
  PublishState,
  SaveContext,
  SaveRequest,
  SaveState,
  SetSelectionPayload,
  Unsubscribe,
  ValidationSummary,
} from "./types.ts";

const mutableCommands = new Set([
  "insert-block",
  "delete-block",
  "move-block",
  "update-block",
  "split-block",
  "merge-block",
  "set-document-meta",
]);
const knownCommands = new Set([
  ...mutableCommands,
  "set-selection",
  "save",
  "request-publish",
]);

function normalizeStateError(error: string, fallback: string): string {
  const message = String(error ?? "").trim();
  return message || fallback;
}

function normalizeCompletionError<T extends { error?: string }>(
  state: T,
  fallback: string,
): T {
  if (
    !Object.prototype.hasOwnProperty.call(state, "error") ||
    state.error === undefined
  ) return state;
  return { ...state, error: normalizeStateError(state.error, fallback) };
}

type DispatchValidationMode = "single" | "batch";
type DispatchCommandValidation =
  | { readonly ok: true; readonly command: EditorCommand }
  | { readonly ok: false; readonly error: EditorError };

export class HeadlessEditorController implements EditorController {
  #registry: ToolRegistry;
  #preflight: ToolRegistry;
  #events = new EventBus();
  #history: History;
  #document: EditorDocument;
  #selection: EditorSelection | null = null;
  #readOnly: boolean;
  #sequence = 0;
  #revision = 0;
  #epoch = 0;
  #busy = false;
  #publishingRevision = -1;
  #saved: EditorDocument;
  #saving?: EditorDocument;
  #validation: EditorValidationResult = {
    valid: true,
    errors: [],
    warnings: [],
  };
  #overlappingSave = false;
  #overlappingPublish = false;
  #saveState: SaveState = { dirty: false, saving: false };
  #publishState: PublishState = { publishing: false };

  constructor(config: EditorConfig = {}) {
    const defaultBlock = config.defaultBlock ?? "paragraph";
    this.#registry = createDefaultBlockRegistry(config.tools ?? []);
    // Checking a button must never run application callbacks.
    this.#preflight = createDefaultBlockRegistry(
      (config.tools ?? []).map((tool) => ({
        type: tool.type,
        kind: tool.kind,
        allowsChildren: tool.allowsChildren,
        ...(tool.merge ? { merge: (left: unknown) => left } : {}),
      })),
    );
    if (!this.#registry.has(defaultBlock)) {
      throw new Error(`Default block '${defaultBlock}' is not registered.`);
    }
    // The controller retains immutable revisions internally. All public reads are detached.
    this.#history = new History(config.historyLimit, (state) => ({ ...state }));
    this.#readOnly = Boolean(config.readOnly);
    const input = config.document ?? createEmptyDocument();
    if (!jsonValue(input)) throw new TypeError("Expected JSON document.");
    const issue = inspectStructure(input, this.#registry);
    if (
      issue && issue.code !== "block.id.duplicate" &&
      issue.code !== "block.children.notAllowed"
    ) throw new TypeError(issue.message);
    this.#document = issue || invalidContent(input)
      ? cloneDocument(input)
      : normalizeDocument(input, this.#registry);
    this.#saved = this.#document;
    this.#emitValidation();
  }

  getDocument(): EditorDocument {
    return cloneDocument(this.#document);
  }

  #transaction<T>(work: () => T): T {
    return this.#events.batch(() => {
      this.#busy = true;
      try {
        return work();
      } finally {
        this.#busy = false;
      }
    });
  }

  #blocked(): EditorCommandResult {
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      errors: [editorError("command.busy", "An edit is in progress.")],
    };
  }

  setDocument(document: EditorDocument): void {
    if (this.#busy) {
      this.#emitError(
        editorError(
          "command.busy",
          "Cannot replace a document during validation.",
        ),
      );
      return;
    }
    this.#transaction(() => this.#replace(document, ++this.#epoch));
  }

  #replace(document: EditorDocument, epoch: number): void {
    if (this.#readOnly) {
      this.#emitError(
        editorError("command.readOnly", "Document is read-only."),
      );
      return;
    }
    const issue = inspectStructure(document, this.#registry);
    if (issue || !jsonValue(document)) {
      this.#emitError(
        issue ?? editorError("document.invalid", "Expected JSON document."),
      );
      return;
    }
    if (invalidContent(document)) {
      this.#emitError(
        editorError("block.data.invalid", "Invalid source data."),
      );
      return;
    }
    let candidate: EditorDocument;
    try {
      candidate = normalizeDocument(document, this.#registry);
    } catch {
      this.#emitError(
        editorError("block.data.invalid", "Unable to normalize document."),
      );
      return;
    }
    const check = inspectDocument(candidate, this.#registry);
    const error = check.current.errors.find((e) =>
      e.code !== "validation.pending"
    );
    if (error) {
      this.#emitError(error);
      return;
    }
    if (check.ready) {
      check.ready.then((validation) => {
        if (this.#epoch !== epoch || this.#readOnly) return;
        this.#transaction(() => {
          if (!validation.valid) this.#emitError(validation.errors[0]);
          else this.#install(candidate, validation);
        });
      });
      return;
    }
    if (epoch !== this.#epoch || this.#readOnly) return;
    this.#install(candidate, check.current);
  }

  #install(candidate: EditorDocument, current: EditorValidationResult): void {
    const previous = this.#selection;
    this.#document = candidate;
    this.#saved = candidate;
    this.#saving = undefined;
    this.#selection = normalizeSelection(this.#document, this.#selection);
    this.#overlappingSave ||= this.#saveState.saving;
    this.#overlappingPublish ||= this.#publishState.publishing;
    this.#saveState = { dirty: false, saving: false };
    this.#publishState = { publishing: false };
    this.#history.clear();
    this.#revision++;
    this.#emitValidation({ current, ready: undefined });
    this.#events.emit({
      type: "document:changed",
      document: this.#document,
    });
    if (!sameSelection(previous, this.#selection)) {
      this.#events.emit({
        type: "selection:changed",
        selection: this.getSelection(),
      });
    }
    this.#events.emit({
      type: "history:changed",
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo,
    });
  }

  dispatch(command: EditorCommand): EditorCommandResult {
    if (this.#busy) return this.#blocked();
    return this.#transaction(() => this.#dispatch(command));
  }
  #dispatch(command: EditorCommand): EditorCommandResult {
    const validation = validateDispatchCommand(
      command,
      this.#readOnly,
      "single",
    );
    if (!validation.ok) return this.#fail(validation.error);
    const dispatchCommand = validation.command;
    if (dispatchCommand.type === "set-selection") {
      return this.#setSelection(commandSelection(dispatchCommand));
    }
    if (dispatchCommand.type === "save") {
      return this.#requestSave(commandContext<SaveContext>(dispatchCommand));
    }
    if (dispatchCommand.type === "request-publish") {
      return this.#requestPublish(
        commandContext<PublishContext>(dispatchCommand),
      );
    }
    return this.#edit([dispatchCommand]);
  }

  dispatchBatch(commands: EditorCommand[]): EditorCommandResult {
    if (this.#busy) return this.#blocked();
    return this.#transaction(() => this.#dispatchBatch(commands));
  }
  #dispatchBatch(commands: EditorCommand[]): EditorCommandResult {
    if (!Array.isArray(commands)) {
      return this.#error(
        "command.batch.invalid",
        "Batch payload must be an array of commands.",
      );
    }
    if (commands.length === 0) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false,
      };
    }
    for (const command of commands) {
      const validation = validateDispatchCommand(
        command,
        this.#readOnly,
        "batch",
      );
      if (!validation.ok) return this.#fail(validation.error);
    }

    return this.#edit(commands);
  }

  #edit(commands: EditorCommand[]): EditorCommandResult {
    const epoch = this.#epoch;
    const before = { document: this.#document, selection: this.#selection };
    let document = before.document, selection = before.selection;
    let check: ReturnType<typeof inspectDocument> | undefined;
    try {
      for (const command of commands) {
        if (command.type === "set-selection") {
          const value = commandSelection(command);
          selection = normalizeSelection(document, value);
          if (value !== null && !selection) {
            return this.#error("selection.invalid", "Invalid selection.");
          }
          continue;
        }
        const result = prepareRevision(document, command, this.#registry);
        if (result.errors.length) return this.#fail(result.errors[0]);
        if (!result.changed) continue;
        document = result.document;
        const p = asRecord(command.payload);
        if (command.type === "insert-block" && p.select === true) {
          const point = { blockId: asRecord(p.block).id as string };
          selection = { mode: "block", anchor: point, focus: point };
        } else selection = normalizeSelection(document, selection);
      }
      const changed = !sameData(before.document, document);
      const selected = !sameSelection(before.selection, selection);
      if (changed) {
        check = inspectDocument(document, this.#registry);
        const error = check.current.errors.find((e) =>
          e.code !== "validation.pending"
        );
        if (error) return this.#fail(error);
        if (
          this.#readOnly || epoch !== this.#epoch ||
          before.document !== this.#document
        ) {
          return this.#error(
            "command.readOnly",
            "Edit was invalidated before commit.",
          );
        }
        this.#history.push({
          before,
          after: { document, selection },
          commands,
        });
        this.#document = document;
      }
      this.#selection = selection;
      if (changed || selected) this.#emitChanged(changed, selected, check);
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: changed || selected,
      };
    } catch {
      return this.#error(
        "command.failed",
        "Unable to prepare the edit and history.",
      );
    }
  }

  canDispatch(command: EditorCommand): boolean {
    if (
      this.#busy ||
      !validateDispatchCommand(command, this.#readOnly, "single").ok
    ) {
      return false;
    }
    if (command.type === "request-publish") return this.#validation.valid;
    if (command.type === "save") return true;
    if (command.type === "set-selection") {
      const value = commandSelection(command);
      return value === null ||
        normalizeSelection(this.#document, value) !== null;
    }
    const result = prepareRevision(this.#document, command, this.#preflight);
    if (result.errors.length) return false;
    if (!result.changed) return true;
    // A data-only update cannot change IDs, nesting, locks or sibling content.
    // Keep the full recovery check for damaged documents and structural edits.
    if (this.#validation.valid && command.type === "update-block") {
      const payload = asRecord(command.payload);
      if (payload.meta === undefined && typeof payload.blockId === "string") {
        const block = findBlock(result.document, payload.blockId);
        if (
          block && !block.children &&
          [
            "code",
            "paragraph",
            "quote",
            "callout",
            "heading",
            "divider",
            "image",
            "file",
            "list",
          ].includes(block.type)
        ) return validateBlock(block, this.#preflight).valid;
      }
    }
    return inspectDocument(result.document, this.#preflight).current.valid;
  }

  getSelection(): EditorSelection | null {
    return this.#selection ? JSON.parse(JSON.stringify(this.#selection)) : null;
  }

  setSelection(selection: EditorSelection | null): void {
    if (!this.#busy) this.#transaction(() => this.#setSelection(selection));
  }

  getSaveState(): SaveState {
    return { ...this.#saveState };
  }

  getPublishState(): PublishState {
    return { ...this.#publishState };
  }

  getValidationSummary(): ValidationSummary {
    const validation = cloneJson(this.#validation);
    return {
      valid: validation.valid,
      errorCount: validation.errors.length,
      warningCount: validation.warnings.length,
      firstError: validation.errors[0],
    };
  }

  setReadOnly(readOnly: boolean): void {
    const next = Boolean(readOnly);
    if (this.#readOnly === next) return;
    this.#epoch++;
    this.#readOnly = next;
    this.#events.emit({ type: "readOnly:changed", readOnly: next });
  }

  checkpoint(label: string): HistoryCheckpoint {
    const checkpoint = {
      label: String(label || "checkpoint"),
      createdAt: new Date().toISOString(),
      canUndo: this.#history.canUndo,
      canRedo: this.#history.canRedo,
    };
    this.#events.emit({ type: "history:checkpoint", checkpoint });
    return checkpoint;
  }

  undo(): EditorCommandResult {
    if (this.#busy) return this.#blocked();
    return this.#transaction(() => this.#undo());
  }
  #undo(): EditorCommandResult {
    if (this.#readOnly) {
      return this.#error("command.readOnly", "History is read-only.");
    }
    const snapshot = this.#history.undo({
      document: this.#document,
      selection: this.#selection,
    });
    if (!snapshot) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false,
      };
    }
    const previous = this.#selection;
    this.#document = snapshot.before.document;
    this.#selection = snapshot.before.selection;
    this.#emitChanged(true, !sameSelection(previous, this.#selection));
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true,
    };
  }

  redo(): EditorCommandResult {
    if (this.#busy) return this.#blocked();
    return this.#transaction(() => this.#redo());
  }
  #redo(): EditorCommandResult {
    if (this.#readOnly) {
      return this.#error("command.readOnly", "History is read-only.");
    }
    const snapshot = this.#history.redo({
      document: this.#document,
      selection: this.#selection,
    });
    if (!snapshot) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false,
      };
    }
    const previous = this.#selection;
    this.#document = snapshot.after.document;
    this.#selection = snapshot.after.selection;
    this.#emitChanged(true, !sameSelection(previous, this.#selection));
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true,
    };
  }

  save(context: SaveContext = { reason: "manual" }): SaveRequest {
    if (!jsonValue(context)) throw new TypeError("Expected JSON save context.");
    const document = this.getDocument();
    const detachedContext = cloneJson(context);
    this.#overlappingSave ||= this.#saveState.saving;
    this.#saving = this.#document;
    const request: SaveRequest = {
      document,
      context: detachedContext,
      state: {
        ...this.#saveState,
        saving: true,
        requestId: ++this.#sequence,
        lastRequestedAt: new Date().toISOString(),
      },
    };
    this.#saveState = request.state;
    delete this.#saveState.error;
    request.state = this.getSaveState();
    this.#events.emit({ type: "save:requested", request });
    return request;
  }

  completeSave(state: Partial<SaveState> = {}): SaveState {
    if (
      !this.#saveState.saving ||
      (state.requestId === undefined
        ? this.#overlappingSave
        : state.requestId !== this.#saveState.requestId)
    ) return this.getSaveState();
    this.#overlappingSave ||= state.requestId !== undefined;
    const normalizedState = normalizeCompletionError(state, "Save failed.");
    const failed =
      Object.prototype.hasOwnProperty.call(normalizedState, "error") &&
      normalizedState.error !== undefined;
    if (!failed && this.#saving) this.#saved = this.#saving;
    this.#saving = undefined;
    this.#saveState = {
      ...this.#saveState,
      ...normalizedState,
      dirty: !sameData(this.#saved, this.#document),
      saving: false,
    };
    if (
      !Object.prototype.hasOwnProperty.call(state, "error") ||
      state.error === undefined
    ) delete this.#saveState.error;
    if (failed) {
      this.#emitError(
        editorError("save.failed", this.#saveState.error ?? "Save failed."),
      );
    }
    return this.getSaveState();
  }

  failSave(error: string, requestId?: number): SaveState {
    if (
      !this.#saveState.saving ||
      (requestId === undefined
        ? this.#overlappingSave
        : requestId !== this.#saveState.requestId)
    ) return this.getSaveState();
    this.#overlappingSave ||= requestId !== undefined;
    this.#saving = undefined;
    this.#saveState = {
      ...this.#saveState,
      dirty: !sameData(this.#saved, this.#document),
      saving: false,
      error: normalizeStateError(error, "Save failed."),
    };
    this.#emitError(
      editorError("save.failed", this.#saveState.error ?? "Save failed."),
    );
    return this.getSaveState();
  }

  requestPublish(
    context: PublishContext = { reason: "manual" },
  ): PublishRequest {
    if (!jsonValue(context)) {
      throw new TypeError("Expected JSON publish context.");
    }
    const validation = cloneJson(this.#validation);
    const document = this.getDocument();
    if (!validation.valid) {
      const error = validation.errors[0];
      this.#emitError(error);
      return {
        document,
        context: cloneJson(context),
        validation,
        state: { publishing: false, error: error.message },
      };
    }
    const detachedContext = cloneJson(context);
    this.#overlappingPublish ||= this.#publishState.publishing;
    this.#publishingRevision = this.#revision;
    this.#publishState = {
      ...this.#publishState,
      publishing: true,
      requestId: ++this.#sequence,
      lastRequestedAt: new Date().toISOString(),
    };
    delete this.#publishState.error;
    const request = {
      document,
      context: detachedContext,
      validation,
      state: this.getPublishState(),
    };
    this.#events.emit({ type: "publish:requested", request });
    return request;
  }

  completePublish(state: Partial<PublishState> = {}): PublishState {
    if (
      !this.#publishState.publishing ||
      (state.requestId === undefined
        ? this.#overlappingPublish
        : state.requestId !== this.#publishState.requestId)
    ) return this.getPublishState();
    this.#overlappingPublish ||= state.requestId !== undefined;
    const normalizedState = normalizeCompletionError(state, "Publish failed.");
    this.#publishState = {
      ...this.#publishState,
      ...normalizedState,
      publishing: false,
      lastCompletedAt: new Date().toISOString(),
    };
    if (
      !Object.prototype.hasOwnProperty.call(state, "error") ||
      state.error === undefined
    ) delete this.#publishState.error;
    if (this.#publishState.error !== undefined) {
      delete this.#publishState.lastCompletedAt;
      const failure = this.getPublishState();
      this.#emitError(
        editorError(
          "publish.failed",
          this.#publishState.error ?? "Publish failed.",
        ),
      );
      this.#events.emit({
        type: "publish:failed",
        state: failure,
      });
      return this.getPublishState();
    }
    if (this.#publishingRevision !== this.#revision) {
      delete this.#publishState.lastCompletedAt;
    }
    this.#events.emit({
      type: "publish:completed",
      state: this.getPublishState(),
    });
    return this.getPublishState();
  }

  failPublish(error: string, requestId?: number): PublishState {
    if (
      !this.#publishState.publishing ||
      (requestId === undefined
        ? this.#overlappingPublish
        : requestId !== this.#publishState.requestId)
    ) return this.getPublishState();
    return this.completePublish({
      ...(requestId === undefined ? {} : { requestId }),
      error: normalizeStateError(error, "Publish failed."),
    });
  }

  subscribe(listener: EditorEventListener): Unsubscribe {
    return this.#events.subscribe(listener);
  }

  destroy(): void {
    this.#epoch++;
    this.#events.clear();
  }

  #setSelection(
    selection: EditorSelection | null,
  ): EditorCommandResult {
    const normalized = normalizeSelection(this.#document, selection);
    if (selection !== null && normalized === null) {
      return this.#error(
        "selection.invalid",
        "Selection must reference valid document positions.",
      );
    }
    if (sameSelection(this.#selection, normalized)) {
      return {
        document: this.getDocument(),
        selection: this.getSelection(),
        changed: false,
      };
    }
    this.#selection = normalized;
    this.#emitChanged(false, true);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: true,
    };
  }

  #requestSave(context?: SaveContext): EditorCommandResult {
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      request: this.save(context),
    };
  }

  #requestPublish(context?: PublishContext): EditorCommandResult {
    if (!this.#validation.valid) {
      return this.#fail(cloneJson(this.#validation.errors[0]));
    }
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      request: this.requestPublish(context),
    };
  }

  #emitChanged(
    documentChanged: boolean,
    selected: boolean,
    check?: ReturnType<typeof inspectDocument>,
  ): void {
    if (documentChanged) {
      this.#epoch++;
      this.#revision++;
      delete this.#publishState.lastCompletedAt;
      this.#saveState = {
        ...this.#saveState,
        dirty: !sameData(this.#saved, this.#document),
      };
      this.#emitValidation(check);
      this.#events.emit({
        type: "document:changed",
        document: this.#document,
      });
    }
    if (selected) {
      this.#events.emit({
        type: "selection:changed",
        selection: this.getSelection(),
      });
    }
    if (documentChanged) {
      this.#events.emit({
        type: "history:changed",
        canUndo: this.#history.canUndo,
        canRedo: this.#history.canRedo,
      });
    }
  }
  #emitValidation(
    check = inspectDocument(this.#document, this.#registry),
  ): void {
    const revision = this.#revision;
    const report = (validation: EditorValidationResult) => {
      if (this.#revision !== revision) return;
      this.#validation = validation;
      this.#events.emit({ type: "validation:changed", validation });
      for (const error of validation.errors) {
        if (error.code !== "validation.pending") this.#emitError(error);
      }
    };
    report(check.current);
    check.ready?.then(report);
  }

  #emitError(error: EditorError): void {
    this.#events.emit({ type: "error", error });
  }

  #fail(error: EditorError): EditorCommandResult {
    this.#emitError(error);
    return {
      document: this.getDocument(),
      selection: this.getSelection(),
      changed: false,
      errors: [error],
    };
  }

  #error(code: string, message: string): EditorCommandResult {
    return this.#fail(editorError(code, message));
  }
}

function invalidContent(document: EditorDocument): boolean {
  return flattenBlocks(document).some((block) =>
    !validUpdate(block.type, block.data)
  );
}

export function createEditor(config: EditorConfig = {}): EditorController {
  return new HeadlessEditorController(config);
}

function isEditorCommand(value: unknown): value is EditorCommand {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    typeof (value as EditorCommand).type === "string" && "payload" in value;
}

function validateDispatchCommand(
  value: unknown,
  readOnly: boolean,
  mode: DispatchValidationMode,
): DispatchCommandValidation {
  if (!isEditorCommand(value)) {
    return {
      ok: false,
      error: editorError(
        "command.invalid",
        "Command must be an object with a string type.",
      ),
    };
  }
  if (!jsonValue(value)) {
    return {
      ok: false,
      error: editorError("command.payload.invalid", "Expected JSON command."),
    };
  }
  if (!knownCommands.has(value.type)) {
    return {
      ok: false,
      error: editorError(
        "command.unknown",
        `Command '${value.type}' is not registered.`,
      ),
    };
  }
  if (
    mode === "batch" &&
    (value.type === "save" || value.type === "request-publish")
  ) {
    return {
      ok: false,
      error: editorError(
        "command.batch.unsupported",
        "Save and publish commands cannot be batched.",
      ),
    };
  }
  if (
    value.type === "set-selection" && commandSelection(value) === null &&
    !commandSelectionIsExplicitNull(value)
  ) {
    return {
      ok: false,
      error: editorError(
        "selection.invalid",
        "Selection must be supplied explicitly.",
      ),
    };
  }
  if (readOnly && mutableCommands.has(value.type)) {
    return {
      ok: false,
      error: editorError(
        "command.readOnly",
        `Command '${value.type}' is not allowed in read-only mode.`,
      ),
    };
  }
  return { ok: true, command: value };
}

function commandPayload<TPayload extends object>(
  command: EditorCommand,
): Partial<TPayload> {
  return asRecord(command.payload) as Partial<TPayload>;
}

function commandSelection(command: EditorCommand): EditorSelection | null {
  return commandPayload<SetSelectionPayload>(command).selection ?? null;
}

function commandSelectionIsExplicitNull(command: EditorCommand): boolean {
  return commandPayload<SetSelectionPayload>(command).selection === null;
}

function commandContext<TContext>(
  command: EditorCommand,
): TContext | undefined {
  return commandPayload<{ context?: TContext }>(command).context;
}
