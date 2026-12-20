import {
  AdlaireEditor,
  applyCommand,
  createBlock,
  createDefaultToolRegistry,
  createEditor,
  deleteBlock,
  type EditorDocument,
  handlePaste,
  isSafeHref,
  prepareCommand,
  sanitizeDocument,
  updateBlock,
  validateDocument,
  validateDocumentAsync,
} from "../Editor/index.ts";

import { assert, assertEquals, withGlobals } from "./assertions.ts";

Deno.test("headless editor starts with a valid document", () => {
  const editor = createEditor();
  const document = editor.getDocument();

  assertEquals(
    document.schemaVersion,
    "1.0.0",
    "editor document schema version must be stable",
  );
  assert(
    document.blocks.length === 0,
    "default editor document must start without blocks",
  );
  assertEquals(
    editor.getValidationSummary().errorCount,
    0,
    "default editor document must validate cleanly",
  );
});

Deno.test("headless editor dispatch mutates valid insert commands", () => {
  const editor = createEditor();
  const block = createBlock("paragraph", {
    text: [{ type: "text", text: "Deno test block" }],
  }, "test-paragraph");
  const result = editor.dispatch({ type: "insert-block", payload: { block } });

  assert(result.changed, "insert-block must report a changed document");
  assertEquals(
    editor.getDocument().blocks.some((entry) => entry.id === "test-paragraph"),
    true,
    "inserted block must be present",
  );
  assertEquals(
    editor.getSaveState().dirty,
    true,
    "document mutation must mark save state dirty",
  );
});

Deno.test("dispatchBatch applies document changes atomically", () => {
  const editor = createEditor();
  const block = createBlock("paragraph", {
    text: [{ type: "text", text: "Atomic batch block" }],
  }, "atomic-batch-block");
  const result = editor.dispatchBatch([
    { type: "insert-block", payload: { block } },
    {
      type: "set-selection",
      payload: {
        selection: {
          anchor: { blockId: "missing-block" },
          focus: { blockId: "missing-block" },
          mode: "caret",
        },
      },
    },
  ]);

  assert(!result.changed, "invalid batch must not report a mutation");
  assertEquals(
    result.errors?.[0]?.code,
    "selection.invalid",
    "invalid batch must report the selection error",
  );
  assertEquals(
    editor.getDocument().blocks.some((entry) =>
      entry.id === "atomic-batch-block"
    ),
    false,
    "invalid batch must not partially insert blocks",
  );
});

Deno.test("editor history supports batch undo and redo", () => {
  const editor = createEditor();
  const first = createBlock("paragraph", {
    text: [{ type: "text", text: "First" }],
  }, "history-first");
  const second = createBlock("paragraph", {
    text: [{ type: "text", text: "Second" }],
  }, "history-second");
  const result = editor.dispatchBatch([
    { type: "insert-block", payload: { block: first } },
    { type: "insert-block", payload: { block: second } },
  ]);

  assert(result.changed, "valid batch must mutate the document");
  assertEquals(editor.getDocument().blocks.map((entry) => entry.id), [
    "history-first",
    "history-second",
  ], "batch insert order must be stable");

  assert(editor.undo().changed, "undo must report a change after batch insert");
  assertEquals(
    editor.getDocument().blocks.length,
    0,
    "undo must restore the pre-batch document",
  );

  assert(editor.redo().changed, "redo must report a change after undo");
  assertEquals(editor.getDocument().blocks.map((entry) => entry.id), [
    "history-first",
    "history-second",
  ], "redo must restore the batch document");
});

Deno.test("save and publish state transitions emit request events", () => {
  const editor = createEditor();
  const events: string[] = [];
  editor.subscribe((event) => events.push(event.type));

  editor.dispatch({
    type: "insert-block",
    payload: {
      block: createBlock("paragraph", {
        text: [{ type: "text", text: "Save me" }],
      }, "save-block"),
    },
  });
  const saveResult = editor.dispatch({
    type: "save",
    payload: { context: { reason: "manual" } },
  });
  const savedState = editor.completeSave({ dirty: false });
  const publishResult = editor.dispatch({
    type: "request-publish",
    payload: { context: { reason: "after-save" } },
  });
  const publishedState = editor.completePublish();

  assert(saveResult.request, "save command must return a save request");
  assert(
    publishResult.request,
    "publish command must return a publish request",
  );
  assertEquals(
    savedState.dirty,
    false,
    "successful save must clear dirty state",
  );
  assertEquals(
    savedState.saving,
    false,
    "successful save must clear saving state",
  );
  assertEquals(
    publishedState.publishing,
    false,
    "successful publish must clear publishing state",
  );
  assert(
    events.includes("save:requested"),
    "save request event must be emitted",
  );
  assert(
    events.includes("publish:requested"),
    "publish request event must be emitted",
  );
  assert(
    events.includes("publish:completed"),
    "publish completion event must be emitted",
  );
});

Deno.test("read-only editor rejects mutable commands without changing the document", () => {
  const editor = createEditor({ readOnly: true });
  const before = editor.getDocument();
  const result = editor.dispatch({
    type: "insert-block",
    payload: { block: createBlock("paragraph", {}, "blocked-paragraph") },
  });

  assert(!result.changed, "read-only insert must not report a mutation");
  assertEquals(
    result.errors?.[0]?.code,
    "command.readOnly",
    "read-only insert must return the read-only error",
  );
  assertEquals(
    editor.getDocument(),
    before,
    "read-only insert must leave the document unchanged",
  );
});

Deno.test("editor href safety rejects script protocols", () => {
  assert(isSafeHref("https://example.com"), "https links must be allowed");
  assert(isSafeHref("mailto:team@example.com"), "mailto links must be allowed");
  assert(!isSafeHref("javascript:alert(1)"), "script URLs must be rejected");
});

function checkLockedHistory(factory: typeof createEditor) {
  const editor = factory();
  const command = {
    type: "insert-block",
    payload: { block: createBlock("paragraph", {}, "locked-history") },
  } as const;
  assert(editor.dispatch(command).changed, "seed history");
  for (const action of ["undo", "redo"] as const) {
    editor.setReadOnly(true);
    const before = [
      editor.getDocument(),
      editor.getSelection(),
      editor.getSaveState(),
    ];
    for (const result of [editor[action](), editor.dispatchBatch([command])]) {
      assert(!result.changed, "locked operation changed history");
      assertEquals(
        result.errors?.[0]?.code,
        "command.readOnly",
        "locked operation error",
      );
    }
    assertEquals(
      [editor.getDocument(), editor.getSelection(), editor.getSaveState()],
      before,
      "locked state must be preserved",
    );
    editor.setReadOnly(false);
    assert(
      editor[action]().changed,
      action + " must remain available after unlock",
    );
    assertEquals(
      editor.getDocument().blocks.map((block) => block.id),
      action === "undo" ? [] : ["locked-history"],
      "restored history",
    );
  }
}

Deno.test("read-only locks undo, redo and batch without consuming history", () =>
  checkLockedHistory(createEditor));

Deno.test("distributed editor preserves locked history", async () => {
  const browser = {} as {
    AdlaireEditor: typeof AdlaireEditor;
  };
  await withGlobals({ window: browser }, async () => {
    await import("../../EditorUI/editor.js");
    await checkDrafts(browser.AdlaireEditor);
    checkDataSafety(browser.AdlaireEditor.createEditor);
    await checkRevisions(browser.AdlaireEditor.createEditor);
    checkLockedHistory(browser.AdlaireEditor.createEditor);
    checkEditorBoundaries(browser.AdlaireEditor.createEditor);
  });
});

function checkEditorBoundaries(factory: typeof createEditor) {
  const e = factory();
  const add = (id: string) =>
    e.dispatch({
      type: "insert-block",
      payload: { block: createBlock("paragraph", {}, id) },
    });
  add("a");
  e.save();
  add("b");
  assert(e.completeSave().dirty, "edits during save remain dirty");
  const old = e.save();
  e.setDocument(e.getDocument());
  add("c");
  assert(
    e.completeSave(old.state).dirty,
    "replaced document ignores old completion",
  );
  const first = e.save(), last = e.save();
  assert(e.completeSave(first.state).saving, "newer save still pending");
  assert(!e.completeSave(last.state).dirty, "latest save commits");
  const p = e.requestPublish(), q = e.requestPublish();
  assert(e.completePublish(p.state).publishing, "late publish ignored");
  assert(!e.completePublish(q.state).publishing, "latest publish commits");
  const pos = { blockId: "a" };
  const select = (anchor: unknown) => ({
    type: "set-selection",
    payload: { selection: { mode: "caret", anchor, focus: pos } },
  });
  for (
    const anchor of [{ ...pos, path: ["missing"] }, { ...pos, offset: -1 }, {
      ...pos,
      offset: 999,
    }, { ...pos, offset: 0.5 }]
  ) {
    assertEquals(
      e.dispatch(select(anchor)).errors?.[0].code,
      "selection.invalid",
      "invalid position",
    );
  }
  for (
    const commands of [[{ type: "set-selection", payload: {} }], [{
      type: "delete-block",
      payload: { blockId: "missing" },
    }, { type: "save", payload: {} }]]
  ) {
    assertEquals(
      e.dispatchBatch(commands).errors?.[0].code,
      commands.length === 1 ? "selection.invalid" : "command.batch.unsupported",
      "batch preflight",
    );
  }
  assertEquals(
    e.dispatch({ type: "set-selection", payload: {} }).errors?.[0].code,
    "selection.invalid",
    "missing selection",
  );
  const parent = {
    ...createBlock("callout", {}, "parent"),
    children: [createBlock("paragraph", {}, "a")],
  };
  assertEquals(
    e.dispatch({ type: "insert-block", payload: { block: parent } }).errors?.[0]
      .code,
    "block.id.duplicate",
    "nested duplicate",
  );
  assert(e.dispatch(select(pos)).changed, "selection allowed");
  assert(!e.getSaveState().dirty, "selection must not dirty document");
  assert(e.undo().changed, "undo document edit");
  e.setReadOnly(true);
  e.dispatch(select(pos));
  e.dispatchBatch([{ type: "set-selection", payload: { selection: null } }]);
  e.setReadOnly(false);
  assert(e.redo().changed, "selection must preserve redo");
  assertEquals(
    e.getDocument().blocks.map((b) => b.id),
    ["a", "b", "c"],
    "redo restores document",
  );
}
Deno.test("editor persistence, selection and nested ID boundaries", () =>
  checkEditorBoundaries(createEditor));

Deno.test("stale completions and failures cannot finish newer work", () => {
  const e = createEditor();
  const old = e.save(), oldPublish = e.requestPublish();
  e.setDocument(e.getDocument());
  const next = e.save(), nextPublish = e.requestPublish();
  assert(e.completeSave().saving, "ambiguous save");
  assert(e.completePublish().publishing, "ambiguous publish");
  assert(e.failSave("stale", old.state.requestId).saving, "stale failure");
  assert(
    e.failPublish("stale", oldPublish.state.requestId).publishing,
    "stale publish",
  );
  assertEquals(
    e.failSave("offline", next.state.requestId).error,
    "offline",
    "current failure",
  );
  assertEquals(
    e.failPublish("offline", nextPublish.state.requestId).error,
    "offline",
    "current publish failure",
  );
  assert(
    !e.completePublish(nextPublish.state).lastCompletedAt,
    "duplicate completion",
  );
});
Deno.test("invalid subtree and structural edits leave document and history intact", () => {
  const editor = createEditor();
  const child = createBlock("callout", {}, "child");
  const parent = { ...createBlock("callout", {}, "root"), children: [child] };
  const insert = (block: typeof parent) => ({
    type: "insert-block",
    payload: { block },
  });
  assert(
    !editor.dispatch(insert({ ...parent, children: [child, child] })).changed,
    "duplicate siblings",
  );
  assert(editor.dispatch(insert(parent)).changed, "valid tree");
  const before = editor.getDocument();
  assert(
    !editor.dispatch({ type: "split-block", payload: { blockId: "root" } })
      .changed,
    "split must not duplicate descendants",
  );
  assert(
    !editor.dispatch({
      type: "merge-block",
      payload: { sourceBlockId: "root", targetBlockId: "child" },
    }).changed,
    "merge must not drop descendants",
  );
  assertEquals(editor.getDocument(), before, "no changes");
  assert(
    editor.undo().changed && editor.getDocument().blocks.length === 0,
    "only one valid change",
  );
});
Deno.test("large document edits preserve snapshots and bounded history", () => {
  const e = createEditor({
    historyLimit: 1,
    document: {
      id: "large",
      schemaVersion: "1.0.0",
      blocks: Array.from(
        { length: 1000 },
        (_, i) => createBlock("paragraph", {}, String(i)),
      ),
    },
  });
  const initial = e.getDocument();
  for (const id of ["0", "999"]) {
    assert(
      e.dispatch({ type: "delete-block", payload: { blockId: id } }).changed,
      "delete " + id,
    );
  }
  assertEquals(initial.blocks.length, 1000, "isolated snapshot");
  assert(e.undo().changed && !e.undo().changed, "history limit");
  assertEquals(e.getDocument().blocks.at(-1)?.id, "999", "last block restored");
});

function checkDataSafety(factory: typeof createEditor) {
  const block = (id: string) => createBlock("code", { code: id }, id);
  const doc = (...blocks: ReturnType<typeof block>[]) => ({
    id: "doc",
    schemaVersion: "1.0.0",
    blocks,
    meta: { custom: { v: 1 } },
  });
  const op = (type: string, payload: unknown) => ({ type, payload });
  const merge = op("merge-block", { sourceBlockId: "b", targetBlockId: "a" });
  const image = (id: string) =>
    createBlock("image", { src: id + ".png", alt: id }, id);
  const a = block("a");
  const e = factory({ document: doc(image("a"), image("b")) });
  const before = e.getDocument();
  assert(!e.dispatch(merge).changed, "no lossy merge");
  assertEquals(e.getDocument(), before, "images preserved");
  assert(!e.undo().changed, "no history for rejected merge");
  e.setDocument(doc(a, a));
  assertEquals(e.getDocument(), before, "duplicate import rejected");
  const duplicate = factory({ document: doc(a, a) });
  assert(
    !duplicate.dispatch(op("delete-block", { blockId: "a" })).changed,
    "ambiguous ID",
  );
  assertEquals(
    duplicate.getDocument().blocks.length,
    2,
    "retain duplicate draft",
  );
  assert(
    !duplicate.requestPublish().state.publishing,
    "invalid draft not published",
  );
  const batch = factory({
    tools: [{
      type: "custom",
      kind: "block",
      merge(left) {
        Object.assign(left as object, { v: "changed" });
        return left;
      },
    }],
    document: doc(
      createBlock("custom", { v: "old" }, "a"),
      createBlock("custom", {}, "b"),
    ),
  });
  const prior = batch.getDocument();
  assert(
    !batch.dispatchBatch([merge, op("delete-block", { blockId: "missing" })])
      .changed,
    "rollback",
  );
  assertEquals(batch.getDocument(), prior, "isolated merge input");
  const edit = factory({ document: doc(a) });
  const update = (data: unknown) => op("update-block", { blockId: "a", data });
  assert(edit.dispatch(update({ code: "first" })).changed, "edit");
  for (
    const bad of [null, [], 42, "", {}, { code: 7 }, {
      code: "bad",
      extra: () => {},
    }]
  ) {
    assert(!edit.dispatch(update(bad)).changed, "reject invalid payload");
    assertEquals(
      edit.getDocument().blocks[0].data.code,
      "first",
      "no partial write",
    );
  }
  assert(edit.undo().changed && !edit.getSaveState().dirty, "undo to initial");
  assert(edit.redo().changed, "redo available");
  assert(edit.dispatch(update({ code: "" })).changed, "explicit empty code");
  const requests = [edit.save(), edit.requestPublish()];
  for (const request of requests) {
    (request.document.meta!.custom as { v: number }).v = 7;
    assertEquals(
      edit.getDocument().meta,
      { custom: { v: 1 } },
      "detached request",
    );
  }
}
Deno.test("editor rejects destructive edits and isolates save and publish snapshots", () =>
  checkDataSafety(createEditor));

async function checkRevisions(factory: typeof createEditor) {
  const block = createBlock("code", { code: "abc" }, "a");
  const document = { id: "test", schemaVersion: "1", blocks: [block] };
  const e = factory({ document });
  const op = (type: string, payload: unknown) => ({ type, payload });
  const split = (id: string, offset: number) =>
    op("split-block", {
      blockId: "a",
      position: { blockId: id, offset, path: ["code"] },
    });
  const point = { blockId: "a", offset: 77 };
  const selection = { mode: "caret" as const, anchor: point, focus: point };
  assert(
    !validateDocument(document, undefined, selection).valid,
    "selection range",
  );
  for (
    const bad of [
      split("other", 1),
      split("a", 4),
      op("set-selection", { selection }),
      op("delete-block", { blockId: "missing" }),
      ...[-1, 0.5, "0", 2, null].map((toIndex) =>
        op("move-block", { blockId: "a", toIndex })
      ),
      op("insert-block", {
        block: {
          ...createBlock("component", {}, "root"),
          children: [{
            ...createBlock("code", { code: "x" }, "inner"),
            children: [createBlock("code", { code: "" }, "leaf")],
          }],
        },
      }),
    ]
  ) {
    assert(
      !e.canDispatch(bad) && !e.dispatch(bad).changed,
      "invalid operation " + bad.type,
    );
  }
  assert(!e.undo().changed, "preflight leaves no history");
  assert(
    e.dispatch(split("a", 2)).changed && e.dispatch(split("a", 1)).changed,
    "repeat split",
  );
  for (const source of e.getDocument().blocks.slice(1)) {
    assert(
      e.dispatch(
        op("merge-block", { sourceBlockId: source.id, targetBlockId: "a" }),
      ).changed,
      "rejoin",
    );
  }
  assertEquals(e.getDocument(), document, "lossless split");
  assert(!e.getSaveState().dirty, "same content");
  const parent = {
    ...createBlock("component", {}, "parent"),
    children: [{
      ...createBlock("code", { code: "child" }, "child"),
      meta: { locked: true },
    }],
  };
  assert(
    e.dispatch(op("insert-block", { block: parent, select: true })).changed,
    "insert",
  );
  assertEquals(e.getSelection()?.anchor.blockId, "parent", "insert selects");
  for (const blockId of ["child", "parent"]) {
    assert(
      !e.canDispatch(op("delete-block", { blockId })),
      "protected descendants",
    );
  }
  assert(
    e.dispatch(
      op("update-block", { blockId: "child", meta: { locked: false } }),
    ).changed,
    "unlock",
  );
  assert(
    e.undo().changed &&
      !e.canDispatch(op("delete-block", { blockId: "child" })),
    "undo restores lock",
  );
  assert(
    e.redo().changed && e.canDispatch(op("delete-block", { blockId: "child" })),
    "redo unlocks",
  );
  const first = e.save(), second = e.save();
  e.completeSave(second.state);
  const third = e.save();
  assert(
    e.completeSave().saving && e.completeSave(first.state).saving,
    "ambiguous completion",
  );
  assert(!e.completeSave(third.state).saving, "correct ID");
  let failed: number | undefined;
  e.subscribe((event) => {
    if (event.type === "error" && event.error.code === "publish.failed") {
      e.requestPublish();
    }
    if (event.type === "publish:failed") failed = event.state.requestId;
  });
  const old = e.requestPublish();
  e.failPublish("retry", old.state.requestId);
  assert(
    failed === old.state.requestId && e.getPublishState().publishing,
    "failure snapshot",
  );
  const pending: ((ok: boolean) => void)[] = [];
  const a = factory({
    document: { ...document, blocks: [createBlock("custom", { v: 1 }, "c")] },
    tools: [{
      type: "custom",
      kind: "block",
      validate: () => new Promise<boolean>((resolve) => pending.push(resolve)),
    }],
  });
  let requests = 0;
  a.subscribe((event) => {
    if (event.type === "publish:requested") requests++;
  });
  assert(!a.requestPublish().state.publishing, "pending blocks publish");
  a.dispatch(op("update-block", { blockId: "c", data: { v: 2 } }));
  assertEquals(pending.length, 2, "once per revision");
  pending[1](false);
  pending[0](true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert(
    !a.getValidationSummary().valid && !a.requestPublish().state.publishing &&
      requests === 0,
    "stale pass ignored",
  );
}
Deno.test("locked trees, split, selection and asynchronous revisions", () =>
  checkRevisions(createEditor));

Deno.test("validation, sanitization and command output have independent boundaries", async () => {
  const doc = {
    id: "doc",
    schemaVersion: "1",
    blocks: [createBlock("code", { code: "original" }, "a")],
  };
  for (
    const invalid of [null, {}, { ...doc, blocks: [null] }, {
      ...doc,
      blocks: [{ ...doc.blocks[0], children: 5 }],
    }]
  ) {
    assert(
      !validateDocument(invalid as EditorDocument).valid,
      "invalid document",
    );
  }
  const applied = applyCommand(doc, {
    type: "set-document-meta",
    payload: { meta: { revision: 1 } },
  });
  applied.document.blocks[0].data.code = "mutated";
  assertEquals(doc.blocks[0].data.code, "original", "detached command");
  for (
    const failure of [() => false, () => Promise.resolve(false), () => {
      throw Error("invalid");
    }, () => Promise.reject(Error("invalid"))]
  ) {
    let calls = 0;
    const registry = createDefaultToolRegistry([{
      type: "code",
      kind: "block",
      validate: () => {
        calls++;
        return failure();
      },
    }]);
    const result = await validateDocumentAsync(doc, registry);
    assertEquals([calls, result.errors.length], [1, 1], "one error per tool");
  }
  for (const [type, field] of [["image", "src"], ["file", "href"]]) {
    for (
      const path of [
        "",
        "javascript:alert(1)",
        "//example.test",
        "../photo.png",
        "https://example.test/x",
      ]
    ) {
      const raw = {
        ...doc,
        blocks: [createBlock(type, { [field]: path }, "asset")],
      };
      const valid = path.startsWith("../") || path.startsWith("https:");
      assertEquals(validateDocument(raw).valid, valid, "resource policy");
      assertEquals(
        sanitizeDocument(raw).blocks[0].data[field],
        valid ? path : "",
        "safe output",
      );
      assertEquals(raw.blocks[0].data[field], path, "original retained");
    }
  }
});
Deno.test("paste uses one valid tool or the selected fallback", async () => {
  const calls: string[] = [];
  const registry = createDefaultToolRegistry(
    ["skip", "take", "unused"].map((type) => ({
      type,
      kind: "block" as const,
      onPaste() {
        calls.push(type);
        return { type };
      },
      validate: () => type !== "skip",
    })),
  );
  assert(
    registry.has("code", "inline") && registry.has("code", "block"),
    "separate tools",
  );
  const event = { type: "text" as const, data: "source" };
  const pasted = await handlePaste(event, registry);
  assertEquals(calls, ["skip", "take"], "stop after first valid result");
  assertEquals(pasted.map((b) => b.type), ["take"], "single result");
  const code = await handlePaste(event, createDefaultToolRegistry(), "code");
  assertEquals(code[0].data, { code: "source" }, "explicit fallback");
});
Deno.test("listener failures and mutations do not affect later listeners or history", () => {
  const editor = createEditor();
  const log = console.error;
  let failures = 0, observed = "";
  try {
    console.error = () => failures++;
    editor.subscribe((event) => {
      if (event.type === "document:changed") {
        event.document.blocks[0].id = "bad";
        throw Error("subscriber");
      }
    });
    editor.subscribe((event) => {
      if (event.type === "document:changed") {
        observed = event.document.blocks[0].id;
      }
    });
    const cmd = {
      type: "insert-block",
      payload: { block: createBlock("code", { code: "x" }, "original") },
    };
    const written = editor.dispatch(cmd);
    written.document.blocks[0].id = "bad";
    cmd.payload.block.id = "bad";
    assertEquals([failures, observed, editor.getDocument().blocks[0].id], [
      1,
      "original",
      "original",
    ], "listener isolation");
    assert(
      !editor.dispatch({
        type: "update-block",
        payload: { blockId: "original", data: { code: "x" } },
      }).changed,
      "no-op",
    );
    editor.undo();
    assertEquals(
      editor.redo().document.blocks[0].id,
      "original",
      "history isolation",
    );
  } finally {
    console.error = log;
  }
});

Deno.test("preflight and import preserve drafts and do not invoke application callbacks", () => {
  const doc = {
    id: "doc",
    schemaVersion: "1",
    blocks: [createBlock("code", { code: "one" }, "a")],
  };
  const editor = createEditor({ document: doc });
  const invalid = {
    ...doc,
    blocks: [createBlock("code", { code: null }, "a")],
  };
  editor.setDocument(invalid);
  assertEquals(editor.getDocument(), doc, "invalid import");
  const draft = createEditor({ document: invalid });
  assert(!draft.requestPublish().state.publishing, "invalid draft");
  assertEquals(draft.save().document, invalid, "recoverable draft");
  assert(
    !editor.dispatch({
      type: "split-block",
      payload: {
        blockId: "a",
        position: { blockId: "a", path: ["code", "extra"], offset: 0 },
      },
    }).changed,
    "extra path",
  );
  const split = editor.dispatch({
    type: "split-block",
    payload: { blockId: "a" },
  });
  assertEquals(
    split.document.blocks.map((b) => b.data.code),
    ["one", ""],
    "split at end",
  );
  let calls = 0;
  const tool = {
    type: "custom",
    kind: "block" as const,
    merge() {
      calls++;
      return { v: 3 };
    },
    normalize(data: unknown) {
      calls++;
      return data;
    },
  };
  const editor2 = createEditor({
    tools: [tool],
    document: {
      ...doc,
      blocks: [
        createBlock("custom", { v: 1 }, "x"),
        createBlock("custom", { v: 2 }, "y"),
      ],
    },
  });
  const merge = {
    type: "merge-block",
    payload: { sourceBlockId: "x", targetBlockId: "y" },
  };
  const before = calls;
  assert(editor2.canDispatch(merge) && calls === before, "pure preflight");
  assert(
    editor2.dispatch(merge).changed && calls === before + 2,
    "merge and normalize once",
  );
  const badLink = {
    text: [{
      type: "text",
      text: "keep",
      marks: [{ type: "link", href: "javascript:bad" }],
    }],
  };
  const linked = { ...doc, blocks: [createBlock("paragraph", badLink, "p")] };
  assert(!validateDocument(linked).valid, "unsafe link");
  assertEquals(sanitizeDocument(linked).blocks[0].data.text, [{
    type: "text",
    text: "keep",
  }], "sanitize keeps text");
});

Deno.test("standalone editor commands respect locks and isolate returned documents", () => {
  const document: EditorDocument = {
    id: "doc",
    schemaVersion: "1.0.0",
    blocks: [{
      ...createBlock("code", { code: "abc" }, "a"),
      meta: { locked: true },
    }],
  };
  const removed = deleteBlock(document, { blockId: "a" });
  const updated = updateBlock(document, { blockId: "a", data: { code: "x" } });
  for (const result of [removed, updated]) {
    assert(
      !result.changed && result.errors[0]?.code === "block.locked",
      "direct commands must enforce locked",
    );
    result.document.blocks[0].data.code = "bad";
  }
  const unlocked = updateBlock(document, {
    blockId: "a",
    meta: { locked: false },
  });
  assert(
    unlocked.changed &&
      deleteBlock(unlocked.document, { blockId: "a" }).changed,
    "unlock must restore editing",
  );
  unlocked.document.blocks[0].data.code = "bad";
  assertEquals(
    document.blocks[0].data.code,
    "abc",
    "command output must never alias valid input",
  );
  document.meta = { circular: document };
  assert(
    !deleteBlock(document, { blockId: "a" }).changed,
    "invalid commands must leave the input document unchanged",
  );
});

Deno.test("editor protects drafts, operation order and request identity", () =>
  checkDrafts(AdlaireEditor));

async function checkDrafts(api: typeof AdlaireEditor) {
  const doc = (...blocks: EditorDocument["blocks"]): EditorDocument => ({
    id: "draft",
    schemaVersion: "1",
    blocks,
  });
  const code = (value: string) => api.createBlock("code", { code: value }, "a");
  const edit = (value: string) => ({
    type: "update-block",
    payload: { blockId: "a", data: { code: value } },
  });
  const merge = {
    type: "merge-block",
    payload: { targetBlockId: "a", sourceBlockId: "b" },
  };
  const split = { type: "split-block", payload: { blockId: "a" } };
  const marked = { type: "text", text: "A😀B", marks: [{ type: "bold" }] };
  const paragraph = (text: unknown, id = "a") =>
    api.createBlock("paragraph", { text }, id);
  for (
    const bad of ["原稿本文", [marked, { type: "legacy", text: "OLD DATA" }]]
  ) {
    for (
      const blocks of [[paragraph(bad), paragraph([marked], "b")], [
        paragraph([marked]),
        paragraph(bad, "b"),
      ]]
    ) {
      const original = doc(...blocks);
      const editor = api.createEditor({ document: original });
      const point = { blockId: "a" };
      editor.setSelection({ mode: "block", anchor: point, focus: point });
      const selection = editor.getSelection();
      for (const command of [merge, split]) {
        assert(
          !editor.canDispatch(command) && !editor.dispatch(command).changed,
          "damaged source",
        );
        assert(
          !editor.dispatchBatch([{
            type: "set-document-meta",
            payload: { meta: { v: 1 } },
          }, command]).changed,
          "atomic failure",
        );
      }
      assertEquals(editor.getDocument(), original, "source intact");
      assertEquals(editor.getSelection(), selection, "selection intact");
      assert(
        !editor.undo().changed && !editor.getSaveState().dirty,
        "history intact",
      );
    }
  }
  const source = doc({
    ...paragraph([marked]),
    meta: { sourceRange: { start: 10, end: 14 } },
  });
  const e = api.createEditor({ document: source });
  for (const offset of [2, 1, 3]) {
    const point = { blockId: "a", path: ["text", 0, "text"], offset };
    const command = {
      type: "split-block",
      payload: { ...split.payload, position: point },
    };
    assertEquals(
      e.canDispatch({
        type: "set-selection",
        payload: { selection: { mode: "caret", anchor: point, focus: point } },
      }),
      offset !== 2,
      "surrogate selection",
    );
    const result = e.dispatch(command);
    assertEquals(result.changed, offset !== 2, "surrogate split");
    if (offset === 2) continue;
    assert(
      result.document.blocks.every((block) => !block.meta?.sourceRange),
      "split ranges",
    );
    assert(
      e.dispatch({
        type: merge.type,
        payload: { ...merge.payload, sourceBlockId: "a-split" },
      }).changed,
      "merge",
    );
    assertEquals(
      e.getDocument().blocks[0].data.text,
      [marked],
      "marks and text",
    );
    e.undo();
    assertEquals(e.undo().document, source, "restore range");
  }
  for (
    const meta of [
      { sourceRange: { start: -1, end: 0 } },
      { sourceRange: { start: 2, end: 1 } },
      { sourceRange: { start: 1.5, end: 2 } },
      { validationState: "typo" },
    ]
  ) {
    const command = { type: "update-block", payload: { blockId: "a", meta } };
    assert(
      !e.canDispatch(command) && !e.dispatch(command).changed,
      "invalid metadata",
    );
  }
  const damaged = api.createEditor({
    document: doc(code("original"), paragraph("unreadable", "b")),
  });
  assert(
    !damaged.canDispatch(edit("change")) &&
      !damaged.dispatch(edit("change")).changed,
    "invalid sibling",
  );
  const locked = api.createEditor({
    document: doc({ ...code(""), data: { code: 4 }, meta: { locked: true } }),
  });
  const unlock = {
    type: "update-block",
    payload: { blockId: "a", meta: { locked: false } },
  };
  assert(
    !locked.canDispatch(unlock) && !locked.dispatch(unlock).changed,
    "invalid locked data",
  );
  locked.setDocument(doc(code("restored")));
  assert(
    locked.canDispatch(edit("working")) &&
      locked.dispatch(edit("working")).changed,
    "recovered draft",
  );
  const draft = api.createEditor({ document: doc(code("old")) });
  draft.dispatch(edit("unsaved"));
  const sparse = Object.assign([1, 2], { extra: "hidden" });
  delete sparse[0];
  for (
    const replacement of [
      doc({ ...code(""), data: {} }),
      doc({ ...code(""), data: { code: "", annotation: 42 } }),
      doc(
        api.createBlock("unsupported", {
          originalType: "legacy",
          originalData: [1],
        }, "a"),
      ),
      { ...doc(code("new")), meta: { sparse } },
    ]
  ) {
    assert(!api.validateDocument(replacement).valid, "invalid import");
    draft.setDocument(replacement);
    assertEquals(draft.getDocument(), doc(code("unsaved")), "draft retained");
  }
  assert(
    draft.getSaveState().dirty && draft.undo().changed,
    "import retains undo",
  );
  const raw = {
    marks: [{ type: "link", href: "javascript:opaque" }],
    nested: [{ value: 4 }],
  };
  const unknown = doc(api.createBlock("legacy", raw, "a"));
  draft.setDocument(unknown);
  const stored = draft.save().document;
  assertEquals(
    api.validateDocument(unknown).warnings,
    api.validateDocument(stored).warnings,
    "warning stability",
  );
  assertEquals(
    api.sanitizeDocument(stored).blocks[0].data.originalData,
    raw,
    "opaque data",
  );
  draft.setDocument(stored);
  assertEquals(draft.getDocument(), stored, "unknown round trip");
  let action = () => {};
  const tools = [{
    type: "guard",
    kind: "block" as const,
    validate: () => {
      action();
      return true;
    },
  }];
  const guarded = api.createEditor({
    tools,
    document: doc(code("base"), api.createBlock("guard", {}, "b")),
  });
  let nested = true;
  action = () => {
    action = () => {};
    nested = guarded.dispatch(edit("inner")).changed;
  };
  assert(
    guarded.dispatch(edit("outer")).changed && !nested,
    "validator reentry",
  );
  action = () => guarded.setReadOnly(true);
  assert(!guarded.dispatch(edit("blocked")).changed, "read-only at commit");
  guarded.setReadOnly(false);
  action = () => {
    throw Error("validation");
  };
  assert(!guarded.dispatch(edit("exception")).changed, "exception");
  action = () => {};
  assertEquals(
    guarded.undo().document.blocks[0],
    code("base"),
    "only accepted history",
  );
  const changes: unknown[] = [];
  let first = true;
  guarded.subscribe((event) => {
    if (event.type === "validation:changed" && first) {
      first = false;
      guarded.dispatch(edit("B"));
    }
    if (event.type === "document:changed") {
      changes.push(event.document.blocks[0].data.code);
    }
  });
  assertEquals(
    guarded.dispatch(edit("A")).document.blocks[0],
    code("A"),
    "return value",
  );
  assertEquals(changes, ["A", "B"], "ordered delivery");
  assertEquals(guarded.undo().document.blocks[0], code("A"), "nested history");

  const pending: Array<(value: boolean) => void> = [];
  const delayed = api.createEditor({
    document: doc(code("base")),
    tools: [{
      kind: "block",
      type: "later",
      validate: () => new Promise<boolean>((resolve) => pending.push(resolve)),
    }],
  });
  const replace = (id: string) =>
    delayed.setDocument(doc(api.createBlock("later", {}, id)));
  async function settle(index: number, ok: boolean) {
    pending[index](ok);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  delayed.dispatch(edit("draft"));
  replace("bad");
  assertEquals(
    delayed.getDocument(),
    doc(code("draft")),
    "pending retains data",
  );
  await settle(0, false);
  assert(
    delayed.getSaveState().dirty && delayed.undo().changed,
    "rejected candidate retains history",
  );
  replace("outdated");
  delayed.dispatch(edit("live"));
  await settle(1, true);
  assertEquals(delayed.getDocument(), doc(code("live")), "edit wins");
  replace("old");
  replace("new");
  await settle(3, true);
  await settle(2, true);
  assertEquals(
    delayed.getDocument().blocks[0].id,
    "new",
    "latest replacement wins",
  );
  assert(!delayed.undo().changed, "accepted replacement clears history");

  const request = e.save();
  e.completeSave(request.state);
  const next = e.save();
  assert(e.completeSave().saving, "ID required after identified response");
  assert(!e.completeSave(next.state).saving, "current ID");
  const publish = e.requestPublish();
  e.dispatch(split);
  assert(!e.completePublish(publish.state).lastCompletedAt, "older revision");
  for (const kind of ["save", "requestPublish"] as const) {
    let rejected = false;
    try {
      e[kind]({ reason: "manual", extra: NaN } as { reason: "manual" });
    } catch (error) {
      rejected = error instanceof TypeError;
    }
    assert(rejected, "non-JSON context");
  }
  let rejected = false;
  try {
    await api.handlePaste(
      { type: "file", data: { name: "image" } },
      api.createDefaultBlockRegistry(),
    );
  } catch (error) {
    rejected = error instanceof TypeError;
  }
  assert(rejected, "unsupported file");
  const normalized = await api.handlePaste(
    { type: "text", data: "raw" },
    api.createDefaultBlockRegistry([{
      type: "custom",
      kind: "block",
      onPaste: () => ({ raw: true }),
      normalize: () => ({ ok: true }),
      validate: (data) => (data as { ok: boolean }).ok,
    }]),
  );
  assertEquals(normalized[0].data, { ok: true }, "validate normalized paste");
  const registry = api.createDefaultBlockRegistry([{
    type: "custom",
    kind: "block",
    validate: () => false,
  }]);
  const invalid = api.applyCommand(
    doc(code("draft"), api.createBlock("custom", {}, "b")),
    edit("rejected"),
    registry,
  );
  assert(
    !invalid.changed && invalid.errors.length === 1,
    "synchronous validation",
  );
}

Deno.test("public preparation and invalid results never alias input", () => {
  const input: EditorDocument = {
    id: "d",
    schemaVersion: "1",
    blocks: [createBlock("code", { code: "source" }, "a")],
  };
  const command = { type: "set-document-meta", payload: { meta: { key: 1 } } };
  const output = prepareCommand(input, command);
  output.document.blocks[0].data.code = "changed";
  assertEquals(input.blocks[0].data.code, "source", "public ownership");
  input.meta = { value: NaN, cycle: input };
  const result = applyCommand(input, command);
  assert(
    !result.changed && result.document.meta?.cycle === result.document &&
      Number.isNaN(result.document.meta.value),
    "detached invalid data",
  );
  result.document.blocks.length = 0;
  assertEquals(input.blocks.length, 1, "failure ownership");
});
