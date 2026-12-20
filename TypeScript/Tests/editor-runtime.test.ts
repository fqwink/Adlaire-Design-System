import { createBlock, createEditor, isSafeHref } from "../Editor/index.ts";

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
    AdlaireEditor: { createEditor: typeof createEditor };
  };
  await withGlobals({ window: browser }, async () => {
    await import("../../EditorUI/editor.js");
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
