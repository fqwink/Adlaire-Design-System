import {
  AdlaireEditor,
  applyCommand,
  createBlock,
  createDefaultToolRegistry,
  createEditor,
  deleteBlock,
  type EditorCommand,
  type EditorDocument,
  handlePaste,
  isSafeHref,
  prepareCommand,
  sanitizeDocument,
  updateBlock,
  validateDocument,
  validateDocumentAsync,
} from "../Editor/index.ts";

import { cloneDocument, findBlock } from "../Editor/document.ts";
import { proofInputs } from "../Typography/index.ts";
import { inspectStructure } from "../Editor/validation.ts";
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

let distributed: typeof AdlaireEditor | undefined;
async function distributedEditor() {
  if (distributed) return distributed;
  const browser = {} as { AdlaireEditor: typeof AdlaireEditor };
  await withGlobals({ window: browser }, async () => {
    await import("../../EditorUI/editor.js");
  });
  distributed = browser.AdlaireEditor;
  return distributed;
}

Deno.test("distributed editor preserves locked history", async () => {
  const api = await distributedEditor();
  await checkDrafts(api);
  checkDataSafety(api.createEditor);
  await checkRevisions(api.createEditor);
  checkLockedHistory(api.createEditor);
  checkEditorBoundaries(api.createEditor);
});

function editorTest(
  name: string,
  run: (api: typeof AdlaireEditor) => void | Promise<void>,
) {
  for (const target of ["source", "distributed"]) {
    Deno.test(target + " " + name, async () => {
      let stage = "preparation";
      try {
        const api = target === "source"
          ? AdlaireEditor
          : await distributedEditor();
        stage = "operation";
        await run(api);
      } catch (cause) {
        if (cause instanceof Error && cause.stack?.includes("assertions.ts:")) {
          stage = "assertion";
        }
        throw new Error(
          "[QA08] " + target + " " + name + " " + stage + ": " + String(cause),
          { cause },
        );
      }
    });
  }
}

editorTest(
  "rev.182 protect grapheme boundaries across formatting and history",
  (api) => {
    const pairs = Array.from(
      Deno.readTextFileSync("Docs/Master_Spec").matchAll(
        /^\| \d+ \| U\+([0-9A-F]+) \|/gm,
      ),
      (m) => String.fromCodePoint(parseInt(m[1], 16)).normalize("NFD"),
    ).filter((s) => [...s].length === 2);
    assertEquals(pairs.length, 305, "ledger");
    assertEquals(new Set(pairs).size, 305, "unique inputs");
    for (
      const cluster of [
        ...pairs,
        "👨‍👩‍👧",
        "\r\n",
        "e\u0301\u0323",
        "🇯🇵",
        "👍🏽",
        "𠮷",
      ]
    ) {
      const content = "A" + cluster + "B";
      const cut = 1 + [...cluster][0].length;
      for (const variant of ["code", "plain", "marked"]) {
        if (variant === "marked" && cut === content.length - 1) continue;
        const code = variant === "code";
        const marked = variant === "marked";
        const data = code ? { code: content } : {
          text: marked
            ? [
              {
                type: "text",
                text: content.slice(0, cut),
                marks: [{ type: "bold" }],
              },
              { type: "text", text: content.slice(cut) },
            ]
            : [{ type: "text", text: content }],
        };
        const ed = api.createEditor({
          document: {
            id: "boundary",
            schemaVersion: "1",
            blocks: [api.createBlock(code ? "code" : "paragraph", data, "p")],
          },
        });
        const before = ed.getDocument();
        const point = (offset: number, index = 0) => ({
          blockId: "p",
          path: code ? ["code"] : ["text", index, "text"],
          offset,
        });
        const split = (position: ReturnType<typeof point>) => ({
          type: "split-block",
          payload: { blockId: "p", position },
        });
        const start = point(1);
        const end = marked
          ? point(content.length - 1 - cut, 1)
          : point(content.length - 1);
        const saved = { mode: "range" as const, anchor: start, focus: end };
        ed.setSelection(saved);
        assertEquals(ed.getSelection(), saved, "valid range");
        let notifications = 0;
        ed.subscribe((event) => {
          if (event.type === "document:changed") notifications++;
        });
        const blocked = marked
          ? [point(cut), point(0, 1)]
          : Array.from({ length: cluster.length - 1 }, (_, i) => point(i + 2));
        for (const pos of blocked) {
          const cmd = split(pos);
          assert(
            !ed.canDispatch(cmd) && !ed.dispatch(cmd).changed,
            "split inside " + cluster,
          );
          const absolute = { blockId: "p", offset: marked ? cut : pos.offset };
          for (
            const selection of [
              { mode: "caret", anchor: pos, focus: pos },
              { mode: "caret", anchor: absolute, focus: absolute },
              { mode: "range", anchor: start, focus: pos },
              { mode: "range", anchor: pos, focus: end },
            ]
          ) {
            const set = { type: "set-selection", payload: { selection } };
            assert(
              !ed.canDispatch(set) && !ed.dispatch(set).changed,
              "invalid selection",
            );
          }
          assert(
            !ed.dispatchBatch([{
              type: "set-document-meta",
              payload: { meta: { probe: true } },
            }, cmd]).changed,
            "rollback",
          );
        }
        assertEquals(ed.getDocument(), before, "preserve data");
        assertEquals(ed.getSelection(), saved, "preserve selection");
        assert(
          !ed.getSaveState().dirty && !ed.undo().changed && notifications === 0,
          "preserve history",
        );
        for (const pos of [start, end]) {
          assert(
            ed.canDispatch(split(pos)) && ed.dispatch(split(pos)).changed,
            "valid boundary",
          );
          const divided = ed.getDocument();
          assertEquals(divided.blocks.length, 2, "split");
          assert(
            ed.dispatch({
              type: "merge-block",
              payload: {
                sourceBlockId: divided.blocks[1].id,
                targetBlockId: "p",
              },
            }).changed,
            "merge",
          );
          assertEquals(ed.getDocument(), before, "rejoin exactly");
          assertEquals(ed.undo().document, divided, "undo merge");
          assertEquals(ed.undo().document, before, "undo split");
          assertEquals(ed.getSelection(), saved, "restore selection");
          assert(
            !ed.dispatch(split(blocked[0])).changed,
            "reject with pending redo",
          );
          assertEquals(ed.redo().document, divided, "redo preserved");
          ed.undo();
        }
      }
    }
  },
);

function manuscript(
  code: string,
  ...blocks: EditorDocument["blocks"]
): EditorDocument {
  return {
    id: "A",
    schemaVersion: "1",
    blocks: [{ id: "c", type: "code", data: { code } }, ...blocks],
  };
}

function editCode(code: string) {
  return { type: "update-block", payload: { blockId: "c", data: { code } } };
}

editorTest("E01 E02 E03 E14 detach before running a tool", async (api) => {
  const block = api.createBlock("custom", {}, "x");
  const source = manuscript("abc");
  source.blocks.unshift(block);
  source.meta = { n: 1 };
  const edit = {
    type: "insert-block",
    payload: { block: { ...block, id: "y" }, select: true },
  };
  const tool = {
    type: "custom",
    kind: "block" as const,
    normalize: (data: unknown) => {
      source.blocks[1].data.code = "changed";
      source.meta!.n = 23;
      edit.payload.block.id = "gone";
      return data;
    },
  };
  const e = api.createEditor({ tools: [tool] });
  e.setDocument(source);
  assertEquals(
    [
      e.getDocument().blocks[1].data.code,
      e.getDocument().meta,
      e.getSaveState().dirty,
    ],
    ["abc", { n: 1 }, false],
    "E01 replacement",
  );
  edit.payload.block.id = "y";
  assert(e.dispatch(edit).changed, "E03 insert");
  assertEquals(e.getSelection()?.focus.blockId, "y", "E03 selected");
  assert(
    e.undo().changed && e.redo().changed &&
      e.getSelection()?.anchor.blockId === "y",
    "E03 restore",
  );
  const original = manuscript("before");
  const registry = api.createDefaultBlockRegistry([{
    type: "custom",
    kind: "block",
    validate() {
      original.blocks[0].data.code = 12;
      return true;
    },
  }]);
  for (
    const apply of api === AdlaireEditor
      ? [api.applyCommand, prepareCommand]
      : [api.applyCommand]
  ) {
    original.blocks[0].data.code = "before";
    const r = apply(
      original,
      { type: "insert-block", payload: { block } },
      registry,
    );
    assert(
      r.changed && api.validateDocument(r.document, registry).valid,
      "E02 valid result",
    );
    assertEquals(
      r.document.blocks[0].data.code,
      "before",
      "E02 previous unchanged",
    );
  }
  original.blocks.splice(
    0,
    1,
    block,
    api.createBlock("code", { code: "safe" }, "last"),
  );
  const late = api.createDefaultBlockRegistry([{
    type: "custom",
    kind: "block",
    validate() {
      original.blocks[1].data.code = false;
      return true;
    },
  }]);
  for (const validate of [api.validateDocument, api.validateDocumentAsync]) {
    original.blocks[1].data.code = "safe";
    assert(
      (await validate(original, late)).valid &&
        !(await validate(original, late)).valid,
      "E14 one revision",
    );
  }
});

editorTest("E04 E05 E06 E10 reject lossy standard data", async (api) => {
  const registry = api.createDefaultBlockRegistry();
  const left = api.createBlock("code", { code: "a" }, "c");
  for (
    const raw of [{ text: "abc" }, {
      text: [{ type: "text", text: "a", marks: [{ type: "bold" }] }, {
        type: "unknown",
        text: "b",
      }],
    }]
  ) {
    registry.register({
      ...registry.get("paragraph", "block")!,
      onPaste: () => raw,
    });
    let rejected = false;
    try {
      await api.handlePaste({ type: "text", data: "ab" }, registry);
    } catch {
      rejected = true;
    }
    assert(rejected, "E04 reject invalid standard paste");
  }
  for (const merge of [(l: unknown) => l, () => ({ code: "ba" })]) {
    const before = manuscript("a", api.createBlock("code", { code: "b" }, "b"));
    const e = api.createEditor({
      document: before,
      tools: [{ ...registry.get("code", "block")!, merge }],
    });
    assert(
      !e.dispatch({
        type: "merge-block",
        payload: { targetBlockId: "c", sourceBlockId: "b" },
      }).changed,
      "E05 refuse",
    );
    assertEquals(e.getDocument(), before, "E05 both preserved");
  }
  const paragraph = (id: string, bold: boolean) =>
    api.createBlock("paragraph", {
      text: [{
        type: "text",
        text: id,
        ...(bold ? { marks: [{ type: "bold" }] } : {}),
      }],
    }, id);
  const marked = {
    ...manuscript(""),
    blocks: [paragraph("a", true), paragraph("b", false)],
  };
  const op = {
    type: "merge-block",
    payload: { targetBlockId: "a", sourceBlockId: "b" },
  };
  const plain = api.createEditor({ document: marked });
  const merged = plain.dispatch(op);
  assert(
    merged.changed && merged.document.blocks.length === 1,
    "E05 standard merge",
  );
  assertEquals(
    merged.document.blocks[0].data.text,
    marked.blocks.flatMap((b) => b.data.text),
    "E05 preserve marks",
  );
  const lossy = api.createEditor({
    document: marked,
    tools: [{
      ...registry.get("paragraph", "block")!,
      merge: () => ({ text: [{ type: "text", text: "ab" }] }),
    }],
  });
  assert(!lossy.dispatch(op).changed, "E05 lost formatting");
  assertEquals(lossy.getDocument(), marked, "E05 marks retained");
  const text = [{ type: "text", text: "A\ud83d" }, {
    type: "text",
    text: "\ude00B",
    marks: [{ type: "bold" }],
  }];
  const bad = {
    ...manuscript(""),
    blocks: [api.createBlock("paragraph", { text }, "p")],
  };
  const draft = api.createEditor({ document: bad });
  assert(
    !draft.dispatch({
      type: "split-block",
      payload: {
        blockId: "p",
        position: { blockId: "p", path: ["text", 0, "text"], offset: 2 },
      },
    }).changed && !draft.requestPublish().state.publishing,
    "E06 invalid UTF16",
  );
  assertEquals(draft.getDocument(), bad, "E06 original");
  for (
    const type of ["code", "paragraph", "heading", "list", "quote", "callout"]
  ) {
    const e = api.createEditor();
    const insert = {
      type: "insert-block",
      payload: { block: { ...left, type, data: {} } },
    };
    assert(
      !e.canDispatch(insert) && !e.dispatch(insert).changed &&
        !e.dispatchBatch([insert]).changed,
      "E10 " + type,
    );
    assert(
      e.dispatch({
        type: "insert-block",
        payload: { block: api.createBlock(type) },
      }).changed,
      "E10 create " + type,
    );
  }
});

editorTest("E07 E08 E09 ordered notifications and responses", (api) => {
  const e = api.createEditor({ document: manuscript("a") });
  const received: string[] = [];
  e.subscribe((event) => {
    if (event.type === "document:changed") {
      e.checkpoint("before").label = "after";
      e.dispatch({ type: "delete-block", payload: { blockId: "missing" } })
        .errors![0].message = "changed";
    }
    if (event.type === "history:checkpoint") {
      received.push(event.checkpoint.label);
    }
    if (event.type === "error") received.push(event.error.message);
  });
  e.dispatch(editCode("b"));
  assert(
    received.length === 2 && received[0] === "before" &&
      received[1] !== "changed",
    "E07 stable queued values",
  );
  const pub = api.createEditor();
  const order: string[] = [];
  pub.subscribe((event) => {
    order.push(event.type);
    if (event.type === "error") {
      if (event.error.code === "publish.failed") pub.requestPublish();
      else pub.save();
    }
  });
  const first = pub.requestPublish();
  const failed = pub.failPublish("retry", first.state.requestId);
  assertEquals(order, [
    "publish:requested",
    "error",
    "publish:failed",
    "publish:requested",
  ], "E08 order");
  assert(
    !failed.publishing && pub.getPublishState().publishing,
    "E08 publish response",
  );
  const save = pub.save();
  assert(
    !pub.failSave("retry", save.state.requestId).saving &&
      pub.getSaveState().saving,
    "E08 save response",
  );
  let reject = false;
  const editor = api.createEditor({
    document: manuscript("old"),
    tools: [{ type: "code", kind: "block", validate: () => !reject }],
  });
  editor.dispatch(editCode("new"));
  let stale = 0;
  editor.subscribe((event) => {
    if (event.type === "validation:changed" && !event.validation.valid) {
      reject = false;
      editor.setDocument(manuscript("fresh"));
    }
    if (event.type === "error") stale++;
  });
  reject = true;
  editor.undo();
  assertEquals(
    [editor.getDocument().blocks[0].data.code, stale],
    ["fresh", 0],
    "E09 old error suppressed",
  );
});

editorTest(
  "E11 E12 E13 reuse, version names and caret identity",
  async (api) => {
    for (const schemaVersion of ["1", "1.0.0", "custom", "99.0.0"]) {
      const e = api.createEditor({
        document: { ...manuscript("draft"), schemaVersion },
      });
      assertEquals(
        e.getDocument().schemaVersion,
        schemaVersion,
        "E12 preserved",
      );
      let changes = 0;
      e.subscribe((v) => {
        if (v.type === "selection:changed") changes++;
      });
      for (const p of [{}, { path: [] }]) {
        const point = { blockId: "c", offset: 1, ...p };
        e.setSelection({ mode: "caret", anchor: point, focus: point });
      }
      assert(changes === 1 && !e.getSaveState().dirty, "E13 same selection");
      e.dispatch(editCode("revision"));
      const s = e.save(), p = e.requestPublish();
      e.destroy();
      e.completeSave({ requestId: s.state.requestId });
      e.completePublish({ requestId: p.state.requestId });
      assert(
        e.getSaveState().dirty && !e.getPublishState().lastCompletedAt &&
          e.undo().changed,
        "E11 retain history",
      );
    }
    const gate = Promise.withResolvers<boolean>();
    const asyncEditor = api.createEditor({
      document: manuscript("async"),
      tools: [{ kind: "block", type: "code", validate: () => gate.promise }],
    });
    asyncEditor.destroy();
    let notifications = 0;
    asyncEditor.subscribe(() => notifications++);
    gate.resolve(false);
    await new Promise((r) => setTimeout(r, 0));
    assert(notifications === 0, "E11 old async results");
  },
);

editorTest(
  "A01 incomplete lists preserve drafts, selection and history",
  (api) => {
    const items = [{ content: [], checked: true }];
    const ordered = api.createBlock(
      "list",
      { style: "ordered", items },
      "list",
    );
    const initial = manuscript("start", ordered);
    const editor = api.createEditor({ document: initial });
    const anchor = { blockId: "list" };
    editor.setSelection({ mode: "block", anchor, focus: anchor });
    const selection = editor.getSelection();
    editor.dispatch(editCode("draft"));
    const draft = editor.getDocument();
    const events: string[] = [];
    editor.subscribe((event) => {
      if (event.type !== "error") events.push(event.type);
    });
    for (const data of [{ items }, {}, { style: "checklist" }]) {
      const block = { id: "bad", type: "list", data };
      const invalid = manuscript("new", block);
      assert(!api.validateDocument(invalid).valid, "required list fields");
      editor.setDocument(invalid);
      assertEquals(editor.getDocument(), draft, "rejected replacement");
      const parent = {
        ...api.createBlock("component", {}, "parent"),
        children: [block],
      };
      for (
        const command of [
          { type: "insert-block", payload: { block } },
          { type: "insert-block", payload: { block: parent } },
          { type: "update-block", payload: { blockId: "list", data } },
        ]
      ) {
        assert(!editor.canDispatch(command), "invalid list preflight");
        assert(!editor.dispatch(command).changed, "incomplete list refused");
        assert(
          !editor.dispatchBatch([editCode("other"), command]).changed,
          "batch refused",
        );
      }
    }
    assertEquals(events, [], "no change events");
    assertEquals(
      editor.getDocument(),
      manuscript("draft", ordered),
      "list preserved",
    );
    assertEquals(editor.getSelection(), selection, "selection preserved");
    assert(editor.getSaveState().dirty, "draft is unsaved");
    assertEquals(editor.undo().document, initial, "original undo");
    assert(!editor.getSaveState().dirty, "saved baseline preserved");
    assertEquals(editor.redo().document, draft, "original redo");
    const fresh = api.createBlock("list");
    assertEquals(
      fresh.data,
      { style: "unordered", items: [] },
      "new list defaults",
    );
    assert(
      editor.dispatch({ type: "insert-block", payload: { block: fresh } })
        .changed,
      "valid list",
    );
  },
);

editorTest(
  "A02 unregistered blocks keep their original data during recovery",
  (api) => {
    const vendor = api.createBlock("vendor", {
      original: "KEEP",
      nested: [{ id: 3 }],
      text: [{ type: "text", text: "opaque" }],
    }, "u");
    const overwrite = {
      type: "update-block",
      payload: { blockId: "u", data: {} },
    };
    const broken = manuscript("start", vendor);
    broken.blocks[0].data = {};
    const before = structuredClone(broken);
    const editor = api.createEditor({ document: broken });
    const repair = editCode("fixed");
    assert(
      !editor.dispatchBatch([repair, overwrite]).changed,
      "atomic recovery",
    );
    assertEquals(editor.getDocument(), before, "both originals remain");
    assert(
      !editor.getSaveState().dirty && !editor.undo().changed,
      "no history",
    );
    assert(
      !editor.requestPublish().state.publishing,
      "broken draft not published",
    );
    const fixed = manuscript("fixed", vendor);
    const direct = api.applyCommand(fixed, overwrite);
    assert(!direct.changed, "raw unknown type locked");
    assertEquals(direct.document, fixed, "standalone original preserved");
    const split = {
      type: "split-block",
      payload: {
        blockId: "u",
        position: { blockId: "u", path: ["text", 0, "text"], offset: 1 },
      },
    };
    assert(
      !api.applyCommand(fixed, split).changed,
      "opaque text cannot be split",
    );
    const registry = api.createDefaultBlockRegistry([{
      kind: "block",
      type: "vendor",
    }]);
    assert(
      api.applyCommand(fixed, overwrite, registry).changed,
      "registered tool can edit",
    );
    assert(editor.dispatch(repair).changed, "sibling repaired");
    assert(
      !editor.canDispatch(overwrite) && !editor.dispatch(overwrite).changed,
      "controller guard",
    );
    assertEquals(editor.save().document, fixed, "raw data and order retained");
    assertEquals(editor.undo().document, before, "recover previous draft");
    assertEquals(editor.redo().document, fixed, "reapply repair");
    editor.setDocument(fixed);
    assertEquals(editor.getDocument().blocks[1].data, {
      originalType: "vendor",
      originalData: before.blocks[1].data,
    }, "normalized original");
    assert(!editor.dispatch(overwrite).changed, "normalized data locked");
    assertEquals(broken, before, "caller input intact");
  },
);

editorTest(
  "A03 history cannot publish while validating a restored revision",
  async (api) => {
    const publish = { type: "request-publish", payload: {} };
    for (const direction of ["undo", "redo"] as const) {
      const extra = api.createBlock("guard", {}, "guard");
      let validate: () => boolean | Promise<boolean> = () => true;
      const editor = api.createEditor({
        document: manuscript("past", extra),
        tools: [{ kind: "block", type: "guard", validate: () => validate() }],
      });
      editor.dispatch(editCode("next"));
      if (direction === "redo") editor.undo();
      const requests: unknown[] = [];
      editor.subscribe((event) => {
        if (event.type === "publish:requested") {
          requests.push(event.request.document);
        }
      });
      const current = editor.getDocument();
      const state = editor.getSaveState();
      validate = () => {
        editor.setReadOnly(true);
        return true;
      };
      assert(
        !editor[direction]().changed,
        "permission lost before history commit",
      );
      assertEquals(editor.getDocument(), current, "no unverified replacement");
      assertEquals(editor.getSaveState(), state, "save baseline retained");
      editor.setReadOnly(false);
      const attempts: boolean[] = [];
      validate = () => {
        attempts.push(
          editor.requestPublish().state.publishing,
          !!editor.dispatch(publish).request,
        );
        return false;
      };
      const restored = editor[direction]();
      assert(restored.changed, "history available after unlocking");
      assertEquals(
        attempts,
        [false, false],
        "both entry points blocked during validation",
      );
      assertEquals(requests, [], "no request for failed history");
      assert(
        !editor.getPublishState().publishing && !editor.canDispatch(publish),
        "failed validation",
      );
      assertEquals(
        restored.document,
        manuscript(direction === "undo" ? "past" : "next", extra),
        "draft retained",
      );

      const pending = Promise.withResolvers<boolean>();
      validate = () => pending.promise;
      const valid = editor[direction === "undo" ? "redo" : "undo"]();
      assert(
        !editor.requestPublish().state.publishing &&
          !editor.dispatch(publish).request,
        "async pending",
      );
      assertEquals(requests, [], "still no request");
      const checked = Promise.withResolvers<void>();
      const stop = editor.subscribe((event) => {
        if (
          event.type === "validation:changed" && event.validation.valid
        ) checked.resolve();
      });
      pending.resolve(true);
      await checked.promise;
      stop();
      assert(editor.dispatch(publish).request, "publish after validation");
      assertEquals(
        requests,
        [valid.document],
        "only verified revision published",
      );
    }
  },
);

editorTest(
  "A04 queued requests preserve their own document, context and ID",
  (api) => {
    for (const type of ["save:requested", "publish:requested"] as const) {
      const editor = api.createEditor({ document: manuscript("start") });
      const seen: unknown[] = [];
      editor.subscribe((event) => {
        if (event.type !== "document:changed") return;
        const request = type === "save:requested"
          ? editor.save()
          : editor.requestPublish();
        request.document.blocks[0].data.code = "post-edit";
        request.state.requestId = 800;
        if ("validation" in request) request.context.reason = "after-save";
        else request.context.reason = "autosave";
      });
      for (const subscriber of [1, 2]) {
        editor.subscribe((event) => {
          if (event.type !== type) return;
          const { document, state, context } = event.request;
          seen.push([
            subscriber,
            document.blocks[0].data.code,
            state.requestId,
            context.reason,
          ]);
          document.blocks[0].data.code = "listener";
          state.requestId = 900;
        });
      }
      editor.dispatch(editCode("real"));
      assertEquals(
        seen,
        [[1, "real", 1, "manual"], [2, "real", 1, "manual"]],
        type,
      );
      assertEquals(
        editor.getDocument(),
        manuscript("real"),
        "internal document",
      );
      const state = type === "save:requested"
        ? editor.getSaveState()
        : editor.getPublishState();
      assertEquals(state.requestId, 1, "internal request");
    }
  },
);

editorTest(
  "A05 a tool cannot rewrite later commands or their nested values",
  (api) => {
    const block = api.createBlock("custom", {}, "t");
    const edit = editCode("keep");
    const batch: EditorCommand[] = [
      { type: "insert-block", payload: { block } },
      edit,
      { type: "set-document-meta", payload: { meta: { order: [1, 2] } } },
    ];
    const original = manuscript("start");
    const editor = api.createEditor({
      document: original,
      tools: [{
        type: "custom",
        kind: "block",
        normalize(data) {
          batch[1] = { type: "delete-block", payload: { blockId: "c" } };
          edit.payload.data.code = "mutated";
          batch.pop();
          return data;
        },
      }],
    });
    const result = editor.dispatchBatch(batch);
    const expected = { ...manuscript("keep", block), meta: { order: [1, 2] } };
    assertEquals(
      result.document,
      expected,
      "original commands executed in order",
    );
    assertEquals(editor.undo().document, original, "one undo");
    assert(!editor.undo().changed, "only one history entry");
    assertEquals(editor.redo().document, expected, "redo retained batch");
  },
);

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

editorTest(
  "A06 validation cannot start or finish requests on a failed edit",
  (api) => {
    const guard = api.createBlock("guard", {}, "guard");
    let action = () => {};
    const editor = api.createEditor({
      document: manuscript("start", guard),
      tools: [{
        kind: "block",
        type: "guard",
        validate: () => {
          action();
          return true;
        },
      }],
    });
    editor.dispatch(editCode("draft"));
    const requests: string[] = [];
    editor.subscribe((event) => {
      if (event.type.endsWith(":requested")) requests.push(event.type);
    });
    const attempts: unknown[] = [];
    action = () => {
      attempts.push(
        editor.save().state.saving,
        editor.requestPublish().state.publishing,
        !!editor.dispatch({ type: "save", payload: {} }).request,
      );
      throw Error("failed validation");
    };
    assert(!editor.dispatch(editCode("invalid")).changed, "failed edit");
    assertEquals(attempts, [false, false, false], "no synchronous request");
    assertEquals(requests, [], "no external request");
    const save = editor.save(), publish = editor.requestPublish();
    assertEquals(
      [save.state.requestId, publish.state.requestId],
      [1, 2],
      "no consumed ID",
    );
    const before = [editor.getSaveState(), editor.getPublishState()];
    action = () => {
      editor.completeSave(save.state);
      editor.failSave("failed", save.state.requestId);
      editor.completePublish(publish.state);
      editor.failPublish("failed", publish.state.requestId);
      throw Error("reject");
    };
    assert(!editor.dispatch(editCode("invalid")).changed, "failed again");
    assertEquals(
      [editor.getSaveState(), editor.getPublishState()],
      before,
      "original requests remain active",
    );
    assertEquals(editor.getDocument(), manuscript("draft", guard), "draft");
    action = () => {};
    assert(!editor.completeSave(save.state).dirty, "valid retry");
    assert(
      !editor.completePublish(publish.state).publishing,
      "valid publish retry",
    );
    assert(
      editor.undo().changed && editor.getSaveState().dirty,
      "only committed history",
    );
    assert(
      editor.redo().changed && !editor.getSaveState().dirty,
      "saved baseline",
    );
  },
);

editorTest(
  "A07 restored selection and requests survive a read-only transition",
  (api) => {
    for (const direction of ["undo", "redo"] as const) {
      let lock = () => {};
      const editor = api.createEditor({
        document: manuscript("a", api.createBlock("guard", {}, "g")),
        tools: [{
          type: "guard",
          kind: "block",
          validate: () => {
            lock();
            return true;
          },
        }],
      });
      const pos = { blockId: "c" };
      editor.setSelection({ mode: "block", anchor: pos, focus: pos });
      editor.dispatchBatch([editCode("b"), {
        type: "set-selection",
        payload: { selection: null },
      }]);
      if (direction === "redo") editor.undo();
      const state = () => [
        editor.getDocument(),
        editor.getSelection(),
        editor.getSaveState(),
      ];
      const before = state();
      lock = () => editor.setReadOnly(true);
      assert(!editor[direction]().changed, "rejected");
      assertEquals(state(), before, "unchanged direction " + direction);
      lock = () => {};
      editor.setReadOnly(false);
      assert(editor[direction]().changed, "retry");
      assertEquals(
        editor.getSelection()?.anchor.blockId,
        direction === "undo" ? "c" : undefined,
        "restored endpoint",
      );
      assert(!editor[direction]().changed, "one step consumed");
    }
  },
);

editorTest(
  "A08 each asynchronous error belongs to the current revision",
  async (api) => {
    for (const replaceOn of ["validation:changed", "error"]) {
      let fail = false;
      const editor = api.createEditor({
        document: manuscript(
          "a",
          api.createBlock("guard", {}, "g"),
          api.createBlock("guard", {}, "h"),
        ),
        tools: [{
          kind: "block",
          type: "guard",
          validate: () => fail ? Promise.resolve(false) : true,
        }],
      });
      const errors: string[] = [];
      editor.subscribe((event) => {
        if (event.type === "error") {
          errors.push(editor.getDocument().id + "-" + event.error.blockId);
        }
        if (
          event.type === replaceOn && ((event.type === "error") ||
            (event.type === "validation:changed" &&
              event.validation.errors.some((x) =>
                x.code === "block.data.invalid"
              )))
        ) {
          editor.setDocument({ ...manuscript("ok"), id: "B" });
        }
      });
      fail = true;
      editor.dispatch(editCode("b"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      assertEquals(
        editor.getDocument().id,
        "B",
        "subscriber replaced document",
      );
      assertEquals(
        errors,
        replaceOn === "error" ? ["A-g"] : [],
        "no stale errors",
      );
      assert(editor.getValidationSummary().valid, "replacement valid");
    }
  },
);

editorTest(
  "A09 response accessors cannot start a request or roll back an ID",
  (api) => {
    const e = api.createEditor();
    const s = e.save(), p = e.requestPublish();
    let hits = 0;
    for (const name of ["requestId", "error", "lastRequestedAt", "extra"]) {
      const response = (id?: number) =>
        Object.defineProperty({ requestId: id }, name, {
          get() {
            hits++;
            e.save();
            e.requestPublish();
            return id;
          },
        });
      e.completeSave(response(s.state.requestId));
      e.completePublish(response(p.state.requestId));
    }
    assertEquals(hits, 0, "no accessor called");
    assertEquals(
      [e.getSaveState(), e.getPublishState()],
      [s.state, p.state],
      "neither request lost",
    );
    assert(
      !e.completeSave(s.state).saving && !e.completePublish(p.state).publishing,
      "genuine responses",
    );
  },
);

editorTest(
  "A10 completion accepts only request identity and a string error",
  (api) => {
    const e = api.createEditor({ document: manuscript("start") });
    const s = e.save(), p = e.requestPublish();
    const shared = { nested: [1] };
    for (const bad of [{ error: shared }, { requestId: "2" }, { error: 0 }]) {
      e.completeSave({ ...s.state, ...bad } as unknown as typeof s.state);
      e.completePublish({ ...p.state, ...bad } as unknown as typeof p.state);
    }
    assert(
      e.getSaveState().saving && e.getPublishState().publishing,
      "invalid responses ignored",
    );
    e.dispatch(editCode("after"));
    const overrides = {
      extra: shared,
      lastRequestedAt: shared,
      dirty: false,
      lastCompletedAt: "wrong",
    };
    e.completeSave(
      Object.assign(
        { requestId: s.state.requestId },
        overrides,
      ) as unknown as typeof s.state,
    );
    e.completePublish(
      Object.assign(
        { requestId: p.state.requestId },
        overrides,
      ) as unknown as typeof p.state,
    );
    shared.nested.push(2);
    assertEquals(
      e.getSaveState(),
      { ...s.state, saving: false, dirty: true },
      "request and baseline owned",
    );
    assertEquals(
      e.getPublishState(),
      { ...p.state, publishing: false },
      "no stale completion time or alias",
    );
  },
);

editorTest(
  "A11 request context validation agrees across entry points",
  (api) => {
    const e = api.createEditor();
    const events: string[] = [];
    e.subscribe((event) => {
      if (event.type.endsWith(":requested")) events.push(event.type);
    });
    for (const type of ["save", "request-publish"] as const) {
      const run = type === "save" ? e.save.bind(e) : e.requestPublish.bind(e);
      const invalid = [null, 42, [], {}, { reason: "unknown" }, {
        reason: "manual",
        baseVersion: 7,
      }, { reason: type === "save" ? "after-save" : "autosave" }];
      for (const context of invalid) {
        let rejected = false;
        try {
          run(context as { reason: "manual" });
        } catch (error) {
          rejected = error instanceof TypeError;
        }
        assert(rejected, "direct call rejected");
      }
      for (
        const payload of [
          null,
          123,
          [],
          ...invalid.map((context) => ({ context })),
        ]
      ) {
        const command = { type, payload };
        assert(
          !e.canDispatch(command) && !e.dispatch(command).request,
          "invalid command",
        );
      }
    }
    assertEquals(events, [], "no invalid request");
    for (
      const [type, context] of [
        ["save", { reason: "autosave", baseVersion: "v1" }],
        ["save", { reason: "before-publish" }],
        ["request-publish", { reason: "after-save" }],
      ] as const
    ) {
      const command = { type, payload: { context } };
      assert(e.canDispatch(command), "valid context");
      assertEquals(
        e.dispatch(command).request?.context,
        context,
        "exact request",
      );
    }
    assertEquals(e.dispatch({ type: "save", payload: {} }).request?.context, {
      reason: "manual",
    }, "default");
  },
);

editorTest(
  "A12 reject getters and excessive depth before inspecting the document",
  (api) => {
    const e = api.createEditor({ document: manuscript("original") });
    e.dispatch(editCode("draft"));
    let reads = 0;
    const input = manuscript("bad");
    Object.defineProperty(input.blocks[0], "data", {
      enumerable: true,
      get() {
        reads++;
        throw Error("accessed");
      },
    });
    const deep = manuscript("deep");
    for (let n = 0; n < 140; n++) deep.meta = { nested: deep.meta ?? {} };
    for (const doc of [input, deep]) {
      e.setDocument(doc);
      assert(!api.validateDocument(doc).valid, "invalid format");
      assertEquals(e.getDocument(), manuscript("draft"), "draft retained");
    }
    assertEquals(reads, 0, "never evaluated");
    assert(
      e.undo().changed && e.dispatch(editCode("ok")).changed,
      "editing remains available",
    );
  },
);

editorTest(
  "A13 paste keeps the value submitted for asynchronous validation",
  async (api) => {
    const entered = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<boolean>();
    const shared = { nested: { text: "original" } };
    const tool = {
      kind: "block" as const,
      type: "custom",
      onPaste: () => ({}),
      normalize: () => shared,
      validate: (value: unknown) => {
        assertEquals(value, { nested: { text: "original" } }, "validated copy");
        entered.resolve();
        return pending.promise;
      },
    };
    const paste = api.handlePaste(
      { type: "text", data: "original" },
      api.createDefaultBlockRegistry([tool]),
    );
    await entered.promise;
    shared.nested.text = "changed";
    pending.resolve(true);
    const [result] = await paste;
    shared.nested.text = "again";
    assertEquals(
      result.data,
      { nested: { text: "original" } },
      "only approved value returned",
    );
    const editor = api.createEditor({ tools: [tool] });
    const insert = { type: "insert-block", payload: { block: result } };
    assert(
      !editor.dispatch(insert).changed,
      "changed normalizer cannot substitute unverified data",
    );
    assertEquals(
      editor.getDocument().blocks,
      [],
      "rejection preserves the document",
    );
    shared.nested.text = "original";
    assert(editor.dispatch(insert).changed, "restored normalizer can insert");
    const saved = editor.save().document;
    shared.nested.text = "changed again";
    const restored = api.createEditor({ document: saved, tools: [tool] });
    assertEquals(restored.getDocument(), saved, "reload retains the original");
    assert(
      !restored.requestPublish().state.publishing,
      "inconsistent reload stays a draft",
    );
  },
);

editorTest(
  "A14 unstable paste normalization is rejected before insertion",
  async (api) => {
    const tool = {
      kind: "block" as const,
      type: "suffix",
      onPaste: () => ({ text: "TEST" }),
      normalize: (data: unknown) => ({
        text: (data as { text: string }).text + "!",
      }),
    };
    const event = { type: "text" as const, data: "TEST" };
    let refused = false;
    try {
      await api.handlePaste(event, api.createDefaultBlockRegistry([tool]));
    } catch (error) {
      refused = error instanceof TypeError;
    }
    assert(refused, "non-idempotent tool");
    assertEquals(event.data, "TEST", "source unchanged");
    const stable = { ...tool, normalize: () => ({ text: "TEST!" }) };
    const [block] = await api.handlePaste(
      event,
      api.createDefaultBlockRegistry([stable]),
    );
    const e = api.createEditor({ tools: [stable] });
    assert(
      e.dispatch({ type: "insert-block", payload: { block } }).changed,
      "stable insertion",
    );
    const saved = e.save().document;
    const restored = api.createEditor({ document: saved, tools: [stable] });
    assertEquals(restored.getDocument().blocks, [block], "exact reload");
  },
);

editorTest(
  "A15 fallback normalizes custom data and rejects lossy types",
  async (api) => {
    const input = { type: "text" as const, data: "Hello 😀" };
    let validations = 0;
    const custom = {
      kind: "block" as const,
      type: "custom",
      normalize: (raw: unknown) => {
        const data = raw as { body?: string; text?: { text: string }[] };
        return { body: data.body ?? data.text?.[0].text };
      },
      validate: (raw: unknown) => {
        validations++;
        return (raw as { body: string }).body === input.data;
      },
    };
    const registry = api.createDefaultBlockRegistry([custom]);
    const [heading] = await api.handlePaste(input, registry, "heading");
    assertEquals(heading.data, {
      level: 2,
      text: [{ type: "text", text: input.data }],
    }, "heading retains the text");
    for (const type of ["divider", "file", "image", "unsupported"]) {
      let rejected = false;
      try {
        await api.handlePaste(input, registry, type);
      } catch {
        rejected = true;
      }
      assert(rejected, "cannot store pasted text in " + type);
    }
    for (const type of ["custom", "paragraph", "code"]) {
      const [block] = await api.handlePaste(input, registry, type);
      assertEquals(block.type, type, "fallback type");
      assertEquals(
        block.data,
        type === "code"
          ? { code: input.data }
          : type === "custom"
          ? { body: input.data }
          : { text: [{ type: "text", text: input.data }] },
        "original preserved",
      );
      if (type === "custom") assertEquals(validations, 1, "one validation");
      assert(api.validateBlock(block, registry).valid, "valid output");
      const e = api.createEditor({ tools: [custom] });
      assert(
        e.dispatch({ type: "insert-block", payload: { block } }).changed,
        "insert fallback",
      );
      assertEquals(e.getDocument().blocks, [block], "raw text retained");
    }
  },
);

editorTest("A16 split never duplicates application-owned block data", (api) => {
  const position = { blockId: "x", path: ["text", 0, "text"], offset: 1 };
  for (const type of ["component", "custom"]) {
    const block = api.createBlock(type, {
      text: [{ type: "text", text: "ABC" }],
      serial: "UNIQUE",
      payload: [1, 2],
    }, "x");
    const doc = manuscript("safe", block);
    const tools = [{ kind: "block" as const, type: "custom" }];
    const e = api.createEditor({ document: doc, tools });
    const split = { type: "split-block", payload: { blockId: "x", position } };
    assert(
      !e.canDispatch(split) && !e.dispatch(split).changed,
      "split refused",
    );
    assert(
      !api.applyCommand(doc, split, api.createDefaultBlockRegistry(tools))
        .changed,
      "standalone",
    );
    assert(!e.dispatchBatch([editCode("no"), split]).changed, "rollback");
    assertEquals(e.getDocument(), doc, "opaque fields preserved");
    assert(!e.undo().changed, "no history");
  }
});

editorTest(
  "A17 URL, fragment, mailto and tel share control character checks",
  (api) => {
    for (
      const prefix of [
        "./file",
        "https://example.test/",
        "#x",
        "mailto:a",
        "tel:12",
      ]
    ) {
      for (const ch of ["", "\u0000", "\u001F", "\u007F"]) {
        const mark = { type: "link", href: prefix + ch + "x" };
        const part = { type: "text", text: "label" };
        const raw = manuscript(
          "keep",
          api.createBlock(
            "paragraph",
            { text: [{ ...part, marks: [mark] }] },
            "link",
          ),
        );
        const source = structuredClone(raw);
        const e = api.createEditor({ document: raw });
        assertEquals(
          api.validateDocument(raw).valid,
          !ch,
          "validation " + prefix,
        );
        assertEquals(
          e.requestPublish().state.publishing,
          !ch,
          "publish " + prefix,
        );
        assertEquals(
          api.sanitizeDocument(raw).blocks[1].data.text,
          ch ? [part] : [{ ...part, marks: [mark] }],
          "display",
        );
        assertEquals(raw, source, "input unchanged");
        assertEquals(e.getDocument(), source, "draft unchanged");
      }
    }
  },
);

editorTest(
  "A18 standard fields survive overriding tools or remain recoverable",
  (api) => {
    const tool = {
      kind: "block" as const,
      type: "code",
      normalize: () => ({}),
      validate: () => true,
    };
    const original = manuscript("start");
    const e = api.createEditor({ document: original, tools: [tool] });
    assertEquals(e.getDocument(), original, "initial draft");
    assert(
      !e.requestPublish().state.publishing,
      "cannot publish rejected normalization",
    );
    assert(!e.dispatch(editCode("second")).changed, "no lossy update");
    const changeMeta = {
      type: "set-document-meta",
      payload: { meta: { title: "new" } },
    };
    assert(
      !e.canDispatch(changeMeta) && !e.dispatch(changeMeta).changed,
      "metadata cannot clear failed import",
    );
    assert(!e.requestPublish().state.publishing, "draft still protected");
    e.setDocument(manuscript("third"));
    assertEquals(e.getDocument(), original, "no lossy replacement");
    e.setDocument(api.createEmptyDocument());
    assert(
      e.dispatch(changeMeta).changed && e.requestPublish().state.publishing,
      "valid replacement restores editing",
    );
    const invalid = manuscript("bad");
    invalid.blocks[0].data = {};
    assert(
      !api.validateDocument(invalid, api.createDefaultBlockRegistry([tool]))
        .valid,
      "tool cannot omit standard field",
    );
    const empty = api.createEditor({ tools: [tool] });
    assert(
      !empty.dispatch({
        type: "insert-block",
        payload: { block: original.blocks[0] },
      }).changed,
      "no invalid insertion",
    );
    const valid = { ...tool, normalize: (data: unknown) => data };
    const accepted = api.createEditor({
      tools: [tool, valid],
      document: original,
    });
    assert(accepted.requestPublish().state.publishing, "compatible override");
  },
);

editorTest(
  "A19 registered tools keep the original callbacks until re-registration",
  (api) => {
    const transform = (input: unknown) => ({ ...input as object, p: 1 });
    const tool = {
      kind: "block" as const,
      type: "custom",
      normalize: transform,
      sanitize: { rules: { active: true } },
    };
    const registry = api.createDefaultBlockRegistry([tool]);
    const e = api.createEditor({ tools: [tool] });
    tool.normalize = () => ({ p: 99 });
    tool.sanitize.rules.active = false;
    const listed = registry.list().find((t) => t.type === "custom")!;
    listed.normalize = () => ({ p: 77 });
    registry.get("custom")!.normalize = () => ({ p: 88 });
    const block = api.createBlock("custom", { text: "source" }, "x");
    e.setDocument(manuscript("keep", block));
    const expected = { text: "source", p: 1 };
    assertEquals(e.getDocument().blocks[1].data, expected, "later import");
    assertEquals(
      api.normalizeBlock(block, registry).data,
      expected,
      "no aliases",
    );
    assertEquals(
      registry.get("custom")?.sanitize,
      { rules: { active: true } },
      "settings isolated",
    );
    registry.register(tool);
    assertEquals(
      api.normalizeBlock(block, registry).data,
      { p: 99 },
      "explicit override",
    );
  },
);

editorTest(
  "A20 only the first request of each kind accepts an omitted ID",
  (api) => {
    const e = api.createEditor({ document: manuscript("a") });
    e.dispatch(editCode("A"));
    const first = e.save();
    assert(!e.completeSave().dirty, "first save");
    e.dispatch(editCode("B"));
    const second = e.save();
    const publication = e.requestPublish();
    assert(
      !e.completePublish().publishing,
      "first publish counted independently",
    );
    const next = e.requestPublish();
    for (
      const id of [
        undefined,
        first.state.requestId,
        publication.state.requestId,
      ]
    ) {
      assert(
        e.completeSave({ requestId: id }).saving &&
          e.failSave("stale", id).saving,
        "save still pending",
      );
      assert(
        e.completePublish({ requestId: id }).publishing &&
          e.failPublish("stale", id).publishing,
        "publish pending",
      );
    }
    assert(e.getSaveState().dirty, "old notice did not accept B");
    assert(!e.completeSave(second.state).dirty, "identified save");
    assertEquals(
      e.failPublish("no", next.state.requestId).error,
      "no",
      "identified failure",
    );
    e.setDocument({ ...manuscript("c"), id: "other" });
    e.save();
    e.requestPublish();
    assert(
      e.completeSave().saving && e.completePublish().publishing,
      "replacement does not reset IDs",
    );
  },
);

editorTest(
  "A21 reflecting a draft back retains history but invalidates old requests",
  (api) => {
    for (const active of [false, true]) {
      const e = api.createEditor({ document: manuscript("a") });
      e.dispatch(editCode("b"));
      const point = { blockId: "c" };
      e.setSelection({ mode: "block", anchor: point, focus: point });
      e.dispatch(editCode("c"));
      e.undo();
      const sel = e.getSelection();
      const save = active ? e.save() : undefined,
        publish = active ? e.requestPublish() : undefined;
      const changes: string[] = [];
      e.subscribe((event) => changes.push(event.type));
      e.setDocument(e.getDocument());
      assertEquals(changes, [], "no redundant change");
      assertEquals(e.getSelection(), sel, "selection");
      assert(
        !e.getSaveState().saving && !e.getPublishState().publishing,
        "old requests expired",
      );
      if (save && publish) {
        e.completeSave(save.state);
        e.completePublish(publish.state);
        assert(!e.getPublishState().lastCompletedAt, "stale publish ignored");
      }
      assert(e.getSaveState().dirty, "still dirty");
      assertEquals(e.redo().document, manuscript("c"), "redo intact");
      e.undo();
      assertEquals(e.undo().document, manuscript("a"), "undo intact");
      assert(!e.getSaveState().dirty, "saved baseline");
    }
  },
);

editorTest("A22 failed public operations never replace the original", (api) => {
  const original = { ...manuscript("unsaved"), meta: { f: () => 1 } };
  const result = api.applyCommand(original, editCode("attempt"));
  assert(!result.changed && result.errors.length > 0, "explicit failure");
  const adopted = result.changed && !result.errors.length
    ? result.document
    : original;
  assertEquals(adopted.blocks, manuscript("unsaved").blocks, "keep original");
  const malformed = api.createBlock("paragraph", { text: "retain" }, "p");
  assert(!api.validateBlock(malformed).valid, "validate before normalization");
  const copy = api.normalizeBlock(malformed, api.createDefaultBlockRegistry());
  assertEquals(copy.data, { text: [] }, "normalization is not validation");
  assertEquals(malformed.data, { text: "retain" }, "input retained");
});

editorTest("A23 only an omitted position defaults to the end", (api) => {
  for (const type of ["paragraph", "code"]) {
    const path = type === "code" ? ["code"] : ["text", 0, "text"];
    const block = api.createBlock(
      type,
      type === "code"
        ? { code: "ABC" }
        : { text: [{ type: "text", text: "ABC" }] },
      "c",
    );
    const doc = { ...manuscript(""), blocks: [block] };
    const e = api.createEditor({ document: doc });
    for (
      const position of [{ blockId: "c", path }, { blockId: "c", offset: 1 }, {
        path,
        offset: 1,
      }, { blockId: "c", path, offset: 1.5 }]
    ) {
      const command = {
        type: "split-block",
        payload: { blockId: "c", position },
      };
      assert(
        !e.canDispatch(command) && !e.dispatch(command).changed &&
          !api.applyCommand(doc, command).changed,
        "partial position",
      );
      assertEquals(e.getDocument(), doc, "original retained");
    }
    const split = { type: "split-block", payload: { blockId: "c" } };
    assert(e.canDispatch(split) && e.dispatch(split).changed, "default at end");
    assertEquals(
      e.getDocument().blocks[1].data,
      type === "code" ? { code: "" } : { text: [] },
      "empty suffix",
    );
    assertEquals(e.undo().document, doc, "undo");
  }
});

editorTest(
  "A24 invalid date types remain recoverable and cannot be published",
  (api) => {
    for (
      const meta of [{ createdAt: 0 }, { updatedAt: false }, {
        createdAt: null,
      }]
    ) {
      const bad = manuscript("source");
      bad.blocks[0].meta =
        meta as unknown as EditorDocument["blocks"][number]["meta"];
      const e = api.createEditor({ document: bad });
      assertEquals(e.getDocument(), bad, "recover without coercion");
      assert(!e.requestPublish().state.publishing, "invalid metadata");
      const valid = manuscript("valid");
      valid.blocks[0].meta = {
        createdAt: "2026-01-02",
        updatedAt: "2026-01-03",
      };
      e.setDocument(valid);
      assert(e.requestPublish().state.publishing, "corrected dates");
      e.dispatch(editCode("draft"));
      const before = e.getDocument();
      e.setDocument(bad);
      const update = { type: "update-block", payload: { blockId: "c", meta } };
      assert(
        !e.canDispatch(update) && !e.dispatch(update).changed,
        "reject update",
      );
      assertEquals(e.getDocument(), before, "rejected replacement");
      assertEquals(e.undo().document, valid, "prior history");
    }
  },
);

editorTest(
  "A25 mode endpoints and selection lifetime follow the document",
  (api) => {
    const doc = manuscript(
      "abc",
      api.createBlock("code", { code: "xyz" }, "d"),
    );
    const e = api.createEditor({ document: doc });
    const anchor = { blockId: "c", path: ["code"], offset: 1 };
    const other = { ...anchor, blockId: "d" };
    const select = (mode: string, focus: typeof anchor) => ({
      type: "set-selection",
      payload: { selection: { mode, anchor, focus } },
    });
    for (
      const command of [
        select("caret", { ...anchor, offset: 2 }),
        select("block", other),
      ]
    ) {
      assert(
        !e.canDispatch(command) && !e.dispatch(command).changed,
        "mode boundary",
      );
      assert(
        !e.dispatchBatch([editCode("def"), command]).changed,
        "batch rollback",
      );
    }
    assert(e.dispatch(select("caret", { ...anchor })).changed, "collapsed");
    assert(e.dispatch(select("range", other)).changed, "cross block range");
    const range = e.getSelection();
    e.dispatch(editCode("def"));
    e.undo();
    assertEquals(e.getSelection(), range, "history selection");
    const changes: unknown[] = [];
    e.subscribe((event) => {
      if (event.type === "selection:changed") changes.push(event.selection);
    });
    e.setDocument({ ...doc, id: "B" });
    e.setDocument({ ...doc, id: "C" });
    assertEquals(changes, [null], "one clear despite shared block ID");
    assertEquals(e.getSelection(), null, "no stale selection");
    assert(!e.undo().changed, "new document clears history");
  },
);

editorTest(
  "A26 character positions use the current normalized version",
  (api) => {
    const text = ["left", "right"].map((text) => ({ type: "text", text }));
    const source = {
      ...manuscript(""),
      blocks: [api.createBlock("paragraph", { text }, "p")],
    };
    const split = (index: number, offset: number) => ({
      type: "split-block",
      payload: {
        blockId: "p",
        position: { blockId: "p", path: ["text", index, "text"], offset },
      },
    });
    const raw = api.applyCommand(source, split(1, 2));
    assert(raw.changed, "raw point");
    const e = api.createEditor({ document: source });
    assert(!e.canDispatch(split(1, 2)), "old point unavailable");
    const before = e.getDocument();
    assertEquals(before.blocks[0].data.text, [{
      type: "text",
      text: "leftright",
    }], "one text run");
    assertEquals(
      e.dispatch(split(0, 6)).document,
      raw.document,
      "same boundary",
    );
    assertEquals(e.undo().document, before, "undo on normalized version");
  },
);

editorTest(
  "A27 moving or deleting the last child survives reload and history",
  (api) => {
    const parent = {
      ...api.createBlock("component", {}, "p"),
      children: [api.createBlock("code", { code: "child" }, "kid")],
    };
    const initial = manuscript("original", parent);
    for (
      const command of [{ type: "delete-block", payload: { blockId: "kid" } }, {
        type: "move-block",
        payload: { blockId: "kid", fromParentBlockId: "p", toIndex: 2 },
      }]
    ) {
      const e = api.createEditor({ document: initial });
      assert(e.dispatch(command).changed, "child removed from parent");
      const saved = e.save();
      const after = saved.document;
      assert(!Object.hasOwn(after.blocks[1], "children"), "no empty array");
      assertEquals(
        after.blocks.map((b) => b.id),
        command.type === "delete-block" ? ["c", "p"] : ["c", "p", "kid"],
        "IDs and order",
      );
      assertEquals(
        api.createEditor({ document: after }).getDocument(),
        after,
        "reload",
      );
      e.completeSave(saved.state);
      assertEquals(e.undo().document, initial, "original nesting");
      assert(e.getSaveState().dirty, "undo differs");
      assertEquals(e.redo().document, after, "redo same shape");
      assert(!e.getSaveState().dirty, "redo to saved");
    }
  },
);

editorTest(
  "A28 original source ranges survive edits and moves, not ambiguous splits",
  (api) => {
    const doc = manuscript(
      "keep",
      api.createBlock("code", { code: "second" }, "d"),
    );
    const sourceRange = { start: 4, end: 8 };
    doc.blocks[0].meta = { sourceRange };
    const e = api.createEditor({ document: doc });
    e.dispatch(editCode("a longer replacement"));
    assertEquals(
      e.getDocument().blocks[0].meta?.sourceRange,
      sourceRange,
      "edit",
    );
    const moved = e.dispatch({
      type: "move-block",
      payload: { blockId: "c", toIndex: 1 },
    });
    assert(moved.changed, "moved");
    assertEquals(
      moved.document.blocks[1].meta?.sourceRange,
      sourceRange,
      "move",
    );
    const split = e.dispatch({
      type: "split-block",
      payload: { blockId: "c" },
    });
    assert(
      split.changed && split.document.blocks.every((b) => !b.meta?.sourceRange),
      "ambiguous",
    );
    assertEquals(e.undo().document, moved.document, "range restored");
    e.undo();
    assertEquals(e.undo().document, doc, "full recovery");
  },
);

editorTest(
  "A29 read-only blocks editing but permits valid external requests",
  (api) => {
    const doc = manuscript("view");
    const e = api.createEditor({ document: doc, readOnly: true });
    assert(
      !e.canDispatch(editCode("no")) && !e.dispatch(editCode("no")).changed,
      "read only",
    );
    for (const type of ["save", "request-publish"]) {
      const command = { type, payload: {} };
      assert(e.canDispatch(command), "allowed");
      const request = e.dispatch(command).request;
      assert(request?.state.requestId, "valid request");
      assertEquals(request.document, doc, "correct snapshot");
    }
    assert(
      e.getSaveState().saving && e.getPublishState().publishing,
      "not automatically completed",
    );
    assertEquals(e.getDocument(), doc, "original preserved");
  },
);

editorTest(
  "A30 JSON signed zeros compare equal without accepting non-finite values",
  (api) => {
    const doc = { ...manuscript("draft"), meta: { score: 0 } };
    const e = api.createEditor({ document: doc });
    const events: string[] = [];
    e.subscribe((event) => events.push(event.type));
    const update = (score: number) => ({
      type: "set-document-meta",
      payload: { meta: { score } },
    });
    e.setDocument({ ...doc, meta: { score: -0 } });
    assert(!e.dispatch(update(-0)).changed, "equal update");
    assert(
      !api.applyCommand({ ...doc, meta: { score: -0 } }, update(0)).changed,
      "raw equality",
    );
    assertEquals(events, [], "no changes");
    assert(!e.getSaveState().dirty && !e.undo().changed, "no history");
    for (const n of [NaN, Infinity, -Infinity]) {
      assert(
        !e.canDispatch(update(n)) && !e.dispatch(update(n)).changed,
        "finite numbers only",
      );
    }
    assertEquals(e.getDocument(), doc, "unchanged");
  },
);

// V12 / Q19: keep timings diagnostic. Only content and state are assertions.
editorTest("V12 editor performance and preservation", (api) => {
  const run = (
    scenario: string,
    trial: (time: (op: () => void) => number) => number[],
  ) => {
    const measure = (op: () => void) => {
      const start = performance.now();
      op();
      return performance.now() - start;
    };
    trial(measure);
    const samples = Array.from({ length: 3 }, () => trial(measure));
    const median = samples[0].map((_, i) =>
      samples.map((s) => s[i]).sort((a, b) => a - b)[1]
    );
    console.log(
      "V12",
      JSON.stringify(
        { scenario, samples, median },
        (_key, v) => typeof v === "number" ? Number(v.toFixed(3)) : v,
      ),
    );
  };
  const text = (value: string) => ({ text: [{ type: "text", text: value }] });
  const registry = api.createDefaultToolRegistry();
  for (const n of [100, 1000, 3000]) {
    const doc = {
      id: "flat",
      schemaVersion: "1",
      blocks: Array.from(
        { length: n },
        (_, i) => api.createBlock("paragraph", text("abc"), "p" + i),
      ),
    };
    const blockId = doc.blocks[n - 1].id;
    if (n === 3000 && api.createEditor === createEditor) {
      const expected = structuredClone(doc);
      run("QA09 structure-find-copy x10", (time) => {
        const repeat = (op: () => void) =>
          time(() => {
            for (let i = 0; i < 10; i++) op();
          });
        let copy = doc as EditorDocument;
        const structure = repeat(() =>
          assert(!inspectStructure(doc, registry), "QA09 valid structure")
        );
        const lookup = repeat(() =>
          assert(
            findBlock(doc, blockId) === doc.blocks[n - 1],
            "QA09 last block",
          )
        );
        const clone = repeat(() => {
          copy = cloneDocument(doc);
        });
        assertEquals(copy, expected, "QA09 identical copy");
        assertEquals(doc, expected, "QA09 unchanged");
        return [structure, lookup, clone];
      });
    }
    const update = (value: string) => ({
      type: "update-block",
      payload: { blockId, data: text(value) },
    });
    run("flat-" + n, (time) => {
      let normalized: EditorDocument | undefined;
      const norm = time(() => {
        normalized = {
          ...doc,
          blocks: doc.blocks.map((b) => api.normalizeBlock(b, registry)),
        };
      });
      assertEquals(normalized, doc, "V12 normalization");
      const e = api.createEditor({ document: doc });
      const cmd = update("x");
      const can = time(() => {
        for (let i = 0; i < 100; i++) {
          assert(e.canDispatch(cmd), "V12 preflight");
        }
      });
      assertEquals(e.getDocument(), doc, "V12 same after preflight");
      assert(
        !e.checkpoint("preflight").canUndo && !e.getSaveState().dirty,
        "V12 preflight history",
      );
      let edit = 0;
      for (let i = 0; i < 10; i++) {
        const value = i % 2 ? "y" : "x";
        edit += time(() => {
          assert(e.dispatch(update(value)).changed, "V12 edit");
        });
        assertEquals(e.getDocument(), {
          ...doc,
          blocks: [
            ...doc.blocks.slice(0, -1),
            api.createBlock("paragraph", text(value), blockId),
          ],
        }, "V12 tail only");
      }
      return [norm, can, edit];
    });
  }
  run("depth-24", (time) => {
    const nested = (code: string) => {
      let leaf = manuscript(code).blocks[0];
      for (let i = 1; i < 24; i++) {
        leaf = {
          ...api.createBlock("component", {}, "node" + i),
          children: [leaf],
        };
      }
      return { id: "nested", schemaVersion: "1", blocks: [leaf] };
    };
    const e = api.createEditor({ document: nested("a") });
    const point = { blockId: "c", offset: 1 };
    e.setSelection({ mode: "caret", anchor: point, focus: point });
    const sel = e.getSelection();
    assert(sel, "V12 selection");
    const verify = (code: string) => {
      assertEquals(e.getDocument(), nested(code), "V12 parents");
      assertEquals(e.getSelection(), sel, "V12 selection retained");
      assertEquals(e.getSaveState().dirty, code !== "a", "V12 saved version");
    };
    const edit = time(() => {
      e.dispatch(editCode("b"));
    });
    verify("b");
    const undo = time(() => {
      e.undo();
    });
    verify("a");
    const redo = time(() => {
      e.redo();
    });
    verify("b");
    return [edit, undo, redo];
  });
  run("recovery-10", (time) => {
    const doc = manuscript(
      "",
      api.createBlock("vendor", { original: ["raw", 1] }, "unknown"),
    );
    doc.blocks[0].data = {};
    doc.blocks.reverse();
    const expected = structuredClone(doc);
    expected.blocks[1].data = { code: "fixed" };
    const e = api.createEditor({ document: doc });
    let total = 0;
    for (let i = 0; i < 10; i++) {
      total += time(() => {
        e.dispatch(editCode("fixed"));
      });
      assertEquals(e.getDocument(), expected, "V12 keep unknown");
      total += time(() => {
        e.undo();
      });
      assertEquals(e.getDocument(), doc, "V12 repair undone");
    }
    return [total];
  });
  run("history-1", (time) => {
    const e = api.createEditor({ document: manuscript("a"), historyLimit: 1 });
    const edits = time(() => {
      e.dispatch(editCode("b"));
      e.dispatch(editCode("c"));
    });
    const undos = time(() => {
      assert(e.undo().changed && !e.undo().changed, "V12 bounded");
    });
    assertEquals(e.getDocument(), manuscript("b"), "V12 undo");
    const redo = time(() => {
      assert(e.redo().changed, "V12 redo");
    });
    assertEquals(e.getDocument(), manuscript("c"), "V12 restored");
    return [edits, undos, redo];
  });
});

editorTest(
  "Q19 repeated lookup preserves replacement, locks and bounded history",
  async (api) => {
    const row = (i: number) =>
      api.createBlock("code", { code: String(i) }, "item-" + i);
    const doc = manuscript(
      "seed",
      ...Array.from({ length: 999 }, (_, i) => row(i)),
    );
    doc.blocks.push(doc.blocks.shift()!);
    const e = api.createEditor({ document: doc, historyLimit: 1 });
    const before = e.getDocument();
    for (let i = 0; i < 20; i++) {
      assert(e.canDispatch(editCode("next")), "same revision");
    }
    assertEquals(e.getDocument(), before, "preflight retained document");
    assert(!e.undo().changed, "preflight retained history");
    assert(e.dispatch(editCode("first")).changed, "tail edit");
    const saved = e.getDocument();
    const change = e.dispatch(editCode("second"));
    assert(change.changed, "second edit");
    change.document.blocks[0].data.code = "caller mutation";
    assert(e.undo().changed && !e.undo().changed, "bounded undo");
    assertEquals(e.getDocument(), saved, "unmodified siblings");
    assert(e.redo().changed, "redo");
    const modified = e.getDocument();
    assertEquals(modified.blocks.at(-1)?.data.code, "second", "restored tail");
    assertEquals(
      modified.blocks.slice(0, -1),
      before.blocks.slice(0, -1),
      "sibling isolation",
    );
    const tail = doc.blocks.pop()!;
    tail.meta = { locked: true };
    doc.blocks.unshift(tail);
    await e.setDocument(doc);
    assert(
      !e.canDispatch(editCode("locked")) &&
        !e.dispatch(editCode("locked")).changed,
      "replaced target is locked",
    );
    assert(!e.undo().changed, "no stale history after replacement");
  },
);
editorTest(
  "EG01-EG05 EG08 preserve standard data across normalization",
  async (api) => {
    const original = manuscript("ab cd");
    const tool = {
      type: "code",
      kind: "block" as const,
      normalize: (data: unknown) => {
        const { code } = data as { code: string };
        return { code: code === "NEW" || code === "KEEP" ? "" : code.trim() };
      },
      onPaste: () => ({ code: "KEEP" }),
    };
    const registry = api.createDefaultBlockRegistry([tool]);
    const draft = api.createEditor({
      tools: [tool],
      document: manuscript("NEW"),
    });
    assertEquals(
      draft.getDocument(),
      manuscript("NEW"),
      "EG01 original preserved",
    );
    assert(!draft.requestPublish().state.publishing, "EG01 no publish");
    const formatted = manuscript(
      "a",
      api.createBlock("paragraph", {
        text: [{ type: "text", text: "link", marks: [{ type: "bold" }] }],
      }, "p"),
    );
    const stripped = api.createEditor({
      document: formatted,
      tools: [{
        type: "paragraph",
        kind: "block",
        normalize: () => ({ text: [{ type: "text", text: "link" }] }),
      }],
    });
    assertEquals(stripped.getDocument(), formatted, "EG01 bold retained");
    assert(
      !stripped.requestPublish().state.publishing,
      "EG01 loss of formatting",
    );
    const e = api.createEditor({ tools: [tool], document: manuscript("old") });
    e.dispatch(editCode("ab cd"));
    const before = e.getSaveState();
    e.setDocument(manuscript("NEW"));
    const split = {
      type: "split-block",
      payload: {
        blockId: "c",
        position: { blockId: "c", path: ["code"], offset: 2 },
      },
    };
    for (
      const op of [editCode("NEW"), {
        type: "insert-block",
        payload: { block: api.createBlock("code", { code: "NEW" }, "new") },
      }, split]
    ) {
      const single = api.applyCommand(original, op, registry);
      assert(
        !single.changed && !e.dispatch(op).changed &&
          !e.dispatchBatch([editCode("ab previous"), op]).changed,
        "EG02/03 reject " + op.type,
      );
      assertEquals(e.getDocument(), original, "EG02/03 contents");
      assertEquals(e.getSaveState(), before, "EG02/03 save state");
    }
    assertEquals(e.undo().document, manuscript("old"), "EG02 undo");
    assertEquals(e.redo().document, original, "EG02 redo");
    assertEquals(
      api.applyCommand(original, split).document.blocks.map((b) => b.data.code),
      ["ab", " cd"],
      "EG03 whitespace",
    );
    let rejected = false;
    try {
      await api.handlePaste({ type: "text", data: "KEEP" }, registry);
    } catch {
      rejected = true;
    }
    assert(rejected, "EG04 paste");
    const broken = api.createDefaultBlockRegistry([{
      ...tool,
      normalize: () => ({}),
    }]);
    let invalid = false;
    try {
      await api.handlePaste({ type: "html", data: "<p>source</p>" }, broken);
    } catch (error) {
      invalid = error instanceof TypeError;
    }
    assert(invalid, "EG04 no fallback after a lossy standard conversion");
    const unknown = api.createBlock(
      "legacy",
      { text: "memo", list: [1, 2] },
      "u",
    );
    const wrapped = api.createEditor({ document: manuscript("old", unknown) })
      .getDocument();
    const bad = api.createEditor({
      document: wrapped,
      tools: [{
        type: "unsupported",
        kind: "block",
        normalize: () => ({ originalType: "legacy", originalData: {} }),
      }],
    });
    assertEquals(bad.getDocument(), wrapped, "EG05 retained");
    assert(!bad.requestPublish().state.publishing, "EG05 no publish");
    const custom = api.createBlock("suffix", { s: "a" }, "x");
    const unstable = api.createEditor({
      document: manuscript("", custom),
      tools: [{
        type: "suffix",
        kind: "block",
        normalize: (v) => ({ s: (v as { s: string }).s + "!" }),
      }],
    });
    assertEquals(
      unstable.getDocument(),
      manuscript("", custom),
      "EG08 unstable draft",
    );
    assert(!unstable.requestPublish().state.publishing, "EG08 no publish");
    const stable = api.createEditor({
      document: manuscript("old", custom),
      tools: [{
        type: "suffix",
        kind: "block",
        normalize: (v) => {
          const { s } = v as { s: string };
          return { s: s.startsWith("NEW") ? s + "!" : s };
        },
      }],
    });
    stable.dispatch(editCode("draft"));
    const saved = stable.getDocument();
    const op = {
      type: "update-block",
      payload: { blockId: "x", data: { s: "NEW" } },
    };
    assert(
      !stable.dispatch(op).changed &&
        !stable.dispatchBatch([editCode("part"), op]).changed,
      "EG08 reject unstable update",
    );
    assertEquals(stable.getDocument(), saved, "EG08 full rollback");
    const request = stable.save();
    stable.setDocument(request.document);
    assertEquals(stable.getDocument(), saved, "EG08 same draft");
    assert(
      stable.getSaveState().dirty && !stable.getSaveState().saving,
      "EG08 pending invalidated",
    );
    assertEquals(
      stable.undo().document,
      manuscript("old", custom),
      "EG08 undo preserved",
    );
  },
);

editorTest(
  "EG06 EG07 EG10 EG11 reject unsafe input before invoking accessors",
  (api) => {
    const e = api.createEditor({ document: manuscript("start") });
    const bad = manuscript("abc");
    class Special extends Array<typeof bad.blocks[number]> {
      toJSON() {
        return [];
      }
    }
    bad.blocks = new Special(...bad.blocks);
    assert(!api.validateDocument(bad).valid, "EG06 array");
    e.dispatch(editCode("keep"));
    e.setDocument(bad);
    let reads = 0;
    for (const key of ["0", Symbol.iterator, "extra"]) {
      const ops = [editCode("lose")];
      Object.defineProperty(ops, key, {
        get() {
          reads++;
          throw Error("called");
        },
      });
      assert(!e.dispatchBatch(ops).changed, "EG07 reject");
    }
    const pos = { blockId: "c", path: ["code"], offset: 1 };
    const selection = { mode: "caret" as const, anchor: pos, focus: pos };
    e.setSelection(selection);
    const previous = e.getSelection();
    Object.defineProperty(pos, "offset", {
      get() {
        reads++;
        return 300;
      },
    });
    e.setSelection(selection);
    assertEquals(e.getSelection(), previous, "EG11 selection retained");
    assertEquals(reads, 0, "no getters");
    assertEquals(e.getDocument(), manuscript("keep"), "EG06 unchanged");
    assertEquals(e.undo().document, manuscript("start"), "EG06 undo retained");
    const duplicate = manuscript(
      "a",
      api.createBlock("code", { code: "b" }, "c"),
    );
    const repair = api.createEditor({ document: duplicate });
    repair.setDocument(manuscript("fixed"));
    assertEquals(repair.getDocument(), manuscript("fixed"), "EG10 recovery");
    const parent = api.createBlock("component", {}, "b");
    parent.children = [null as never];
    duplicate.blocks.push(parent);
    let caught = false;
    try {
      api.createEditor({ document: duplicate });
    } catch {
      caught = true;
    }
    assert(caught, "EG10 unsafe descendant");
  },
);

editorTest("EG09 EG12-EG15 snapshots and registrations", async (api) => {
  const source = manuscript("A", api.createBlock("code", { code: "B" }, "b"));
  const registry = api.createDefaultBlockRegistry([{
    type: "code",
    kind: "block",
    normalize(v) {
      source.blocks[1].data.code = "lost";
      source.blocks[0].id = "x";
      return v;
    },
  }]);
  const clean = api.sanitizeDocument(source, registry);
  assertEquals(
    clean.blocks.map((b) => b.data.code),
    ["A", "B"],
    "EG09 detached",
  );
  const single = api.createBlock("code", { code: "a" }, "single");
  single.meta = { locked: true };
  const detached = api.normalizeBlock(
    single,
    api.createDefaultBlockRegistry([{
      type: "code",
      kind: "block",
      normalize(data) {
        single.id = "changed";
        single.meta = { locked: false };
        return data;
      },
    }]),
  );
  assert(
    detached.id === "single" && detached.meta?.locked === true,
    "EG09 block snapshot",
  );
  const blank = { ...detached, id: "" };
  const defaults = api.createDefaultBlockRegistry();
  const first = api.normalizeBlock(blank, defaults);
  const second = api.normalizeBlock(blank, defaults);
  assert(
    first.id === second.id && !!first.id,
    "EG14 deterministic local fallback",
  );
  const insertion = api.createEditor({ document: manuscript("value", first) });
  assert(
    !insertion.dispatch({ type: "insert-block", payload: { block: second } })
      .changed,
    "EG14 duplicate ID rejected",
  );
  assert(
    insertion.dispatch({
      type: "insert-block",
      payload: { block: { ...second, id: "unique" } },
    }).changed,
    "EG14 unique ID accepted",
  );
  const tools = api.createDefaultBlockRegistry();
  tools.register({
    type: "code",
    kind: "block",
    validate(data) {
      tools.register({ type: "code", kind: "block", validate: () => true });
      return (data as { code: string }).code !== "reject";
    },
  });
  const doc = manuscript(
    "ok",
    api.createBlock("code", { code: "reject" }, "b"),
  );
  assert(
    !api.validateDocument(doc, tools).valid &&
      api.validateDocument(doc, tools).valid,
    "EG12 registration change",
  );
  const pasteTools = api.createDefaultBlockRegistry([{
    type: "defer",
    kind: "block",
    onPaste: () => Promise.resolve(undefined),
  }]);
  const pending = api.handlePaste(
    { type: "text", data: "draft" },
    pasteTools,
    "code",
  );
  pasteTools.register({
    type: "code",
    kind: "block",
    normalize: () => ({ code: "draft", language: "late" }),
  });
  assertEquals(
    (await pending)[0].data,
    { code: "draft" },
    "EG12 pending fallback uses original registration",
  );
  const bus = new api.EventBus(), seen: string[] = [];
  const receive = () => seen.push("called");
  bus.batch(() => {
    bus.emit({ type: "document:changed", document: doc });
    const off = bus.subscribe(receive);
    bus.emit({ type: "document:changed", document: doc });
    off();
    bus.subscribe(receive);
  });
  assertEquals(seen, [], "EG13 no late delivery");
  bus.emit({ type: "document:changed", document: doc });
  assertEquals(seen, ["called"], "EG13 fresh delivery");
  const data = { v: [1, 2] };
  const block = api.createBlock("component", data, "b");
  data.v.pop();
  assertEquals(block.data, { v: [1, 2] }, "EG14 detached");
  block.meta = { lock: true } as never;
  const issue = api.validateBlock(block).warnings.find((w) =>
    w.code === "block.meta.lock"
  );
  assert(issue?.blockId === "b", "EG15 lock warning");
  const locked = api.createBlock("code", { code: "protected" }, "c");
  locked.meta = { lock: true, locked: true, custom: "keep" } as never;
  const withMeta = { ...manuscript(""), blocks: [locked] };
  const e = api.createEditor({ document: withMeta });
  assert(
    !e.dispatch(editCode("no")).changed,
    "EG15 locked remains authoritative",
  );
  assertEquals(e.save().document, withMeta, "EG15 metadata persisted");
});

editorTest(
  "EG16 pending validation permits external recovery save only",
  async (api) => {
    let finish!: (ok: boolean) => void;
    const gate = new Promise<boolean>((resolve) => finish = resolve);
    const e = api.createEditor({
      document: manuscript("draft"),
      tools: [{ type: "code", kind: "block", validate: () => gate }],
    });
    const save = e.save();
    assert(
      save.state.saving && !e.requestPublish().state.publishing,
      "EG16 draft only",
    );
    finish(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert(
      !e.requestPublish().state.publishing &&
        e.getSaveState().requestId === save.state.requestId,
      "EG16 failed validation preserves save",
    );
  },
);

Deno.test("editor preserves decomposed marks through paste, history and save", async () => {
  const rows = Deno.readTextFileSync("Docs/Master_Spec");
  const chars = Array.from(
    rows.matchAll(/^\| \d+ \| U\+([0-9A-F]+)/gm),
    (m) => String.fromCodePoint(parseInt(m[1], 16)),
  );
  const pairs = chars.filter((c) => [...c.normalize("NFD")].length === 2);
  assertEquals(pairs.length, 305, "composition cases");
  const original = pairs.join(" | ");
  assertEquals(chars.length, 10019, "complete ledger");
  for (
    const text of [
      original,
      original.normalize("NFD"),
      ...Object.values(proofInputs(chars.join(""))),
      chars.slice(-19).join(""),
      ...chars.slice(-19).flatMap((
        mark,
      ) => [mark, mark + mark, "q" + mark + mark]),
      "AV To Wa |éééé|がパ|「議機響鬱」、≠がパé。".normalize("NFD"),
      "001\t1,024\t-0.25\r\n１２３\tが\tか\u3099",
      "q\u0301あ\u3099e\u0301\u0301 　",
    ]
  ) {
    const [block] = await handlePaste(
      { type: "text", data: text },
      createDefaultToolRegistry(),
    );
    const editor = createEditor();
    assert(
      editor.dispatch({ type: "insert-block", payload: { block } }).changed,
      "insert",
    );
    const expected = { text: [{ type: "text", text }] };
    assertEquals(editor.getDocument().blocks[0].data, expected, "paste");
    assert(
      editor.undo().changed && editor.getDocument().blocks.length === 0,
      "undo",
    );
    assert(editor.redo().changed, "redo");
    const restored = editor.getDocument();
    assertEquals(restored.blocks, [block], "redo preserves block and ID");
    const copied = cloneDocument(restored);
    assertEquals(copied, restored, "detached copy");
    copied.blocks.length = 0;
    const request = editor.save();
    assertEquals(request.document.blocks[0].data, expected, "save");
    const file = await Deno.makeTempFile({ dir: "/tmp" });
    try {
      await Deno.writeTextFile(file, JSON.stringify(request.document));
      const copy = JSON.parse(await Deno.readTextFile(file));
      const reloaded = createEditor({ document: copy });
      assertEquals(reloaded.getDocument(), restored, "disk reload");
      const publish = reloaded.requestPublish();
      assert(publish.state.publishing, "publish accepted");
      const payload = new TextEncoder().encode(
        JSON.stringify(publish.document),
      );
      const receiver = new Response(payload);
      assertEquals(await receiver.json(), restored, "UTF-8 publish payload");
    } finally {
      await Deno.remove(file);
    }
  }
});
