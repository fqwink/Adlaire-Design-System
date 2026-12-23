import {
  COMPONENT_CONTRACTS,
  componentContractAccessibilityRecords,
  componentContractCoverageGaps,
  componentContractGovernanceRecords,
  componentContractHooks,
  componentContractIds,
  componentContractRequiredClasses,
  componentContractsRequiringBehavior,
} from "../UI/component-contracts.ts";
import {
  UI_INTERACTION_CONTRACTS,
  UI_SUPPORT_ATTRIBUTES,
  uiInteractionAuditRecords,
  uiInteractionGeneratedTargets,
  uiInteractionHooks,
  uiInteractionInputModalities,
  uiInteractionSampleRequiredHooks,
  uiInteractionStateAttributes,
} from "../UI/interaction-contracts.ts";

import {
  closestBoundTrigger,
  isAvailableItem,
  isDisabledInteraction,
  logicalSpan,
} from "../UI/dom.ts";

import { assert, assertEquals, withGlobals } from "./assertions.ts";

Deno.test("component contract metadata keeps ids, classes, and coverage stable", () => {
  const ids = componentContractIds();
  const gaps = componentContractCoverageGaps().filter((gap) =>
    gap.missingCoverage.length > 0
  );

  assert(
    COMPONENT_CONTRACTS.length >= 31,
    "component contract count must stay at or above the manifest minimum",
  );
  assertEquals(
    ids,
    Array.from(new Set(ids)),
    "component contract ids must be unique",
  );
  assertEquals(gaps, [], "component contracts must keep required coverage");
  assert(
    componentContractRequiredClasses().length > COMPONENT_CONTRACTS.length,
    "component contracts must expose required class coverage",
  );
  assert(
    componentContractAccessibilityRecords().every((record) =>
      record.ariaRequirements.length > 0 || record.stateAttributes.length > 0
    ),
    "accessibility records must carry aria or state coverage",
  );
  assertEquals(
    Array.from(
      new Set(
        componentContractGovernanceRecords().map((record) => record.risk),
      ),
    ).sort(),
    ["high", "low", "medium"],
    "component contract risk classification must cover all review levels",
  );
});

Deno.test("interaction contract metadata keeps hooks and generated targets stable", () => {
  const hooks = UI_INTERACTION_CONTRACTS.map((contract) => contract.hook);
  const auditRecords = uiInteractionAuditRecords();

  assert(
    UI_INTERACTION_CONTRACTS.length >= 111,
    "interaction contract count must stay at or above the manifest minimum",
  );
  assertEquals(
    hooks,
    Array.from(new Set(hooks)),
    "interaction hooks must be unique",
  );
  assertEquals(
    auditRecords.length,
    UI_INTERACTION_CONTRACTS.length,
    "audit records must map one-to-one from interaction contracts",
  );
  assertEquals(
    Array.from(uiInteractionGeneratedTargets()).sort(),
    ["EditorUI/wysiwyg.js", "UI/components.js", "UI/content.js", "UI/forms.js"]
      .sort(),
    "interaction targets must stay within generated UI behavior outputs",
  );
  assert(
    uiInteractionSampleRequiredHooks().length > 0,
    "sample-required hooks must be explicit",
  );
  assert(
    uiInteractionStateAttributes().includes("aria-expanded"),
    "state attributes must include common disclosure state",
  );
  assert(
    uiInteractionInputModalities().includes("keyboard"),
    "interaction modalities must include keyboard contracts",
  );
});

Deno.test("behavior-owning component contracts reference checked interaction hooks", () => {
  const interactionHooks = new Set(uiInteractionHooks());
  const componentHooks = componentContractHooks();
  const missing = componentHooks.filter((hook) => !interactionHooks.has(hook));

  assert(
    componentContractsRequiringBehavior().length > 0,
    "behavior-owning component contracts must be discoverable",
  );
  assertEquals(
    missing,
    [],
    "component hooks must be represented by interaction contracts",
  );
});

Deno.test("content keyboard activation delegates once and respects disabled and native controls", async () => {
  const keyboard = UI_INTERACTION_CONTRACTS.find((c) =>
    c.surface === "content" && c.event === "keydown"
  );
  assert(
    keyboard?.delegatedClickHook,
    "keyboard must delegate to a click contract",
  );
  const click = UI_INTERACTION_CONTRACTS.find((c) =>
    c.surface === keyboard.surface && c.event === "click" &&
    c.hook === keyboard.delegatedClickHook
  );
  assert(
    click && click.hook === "data-adlaire-sort",
    "missing sort click contract",
  );
  let clicks = 0;
  let prevented = 0;
  class Trigger {
    constructor(readonly disabled = false) {}
    closest(selector: string) {
      return selector.includes("[data-adlaire-sort]") ? this : null;
    }
    hasAttribute(name: string) {
      return name === "disabled" && this.disabled;
    }
    getAttribute() {
      return null;
    }
    click() {
      clicks++;
    }
  }
  class Native extends Trigger {}
  type KeyEvent = { target: Trigger; key: string; preventDefault: () => void };
  let listener: ((event: KeyEvent) => void) | undefined;
  const document = {
    querySelectorAll: () => [],
    addEventListener(name: string, handler: (event: KeyEvent) => void) {
      if (name === "keydown") listener = handler;
    },
  };
  await withGlobals({
    document,
    Element: Trigger,
    HTMLElement: Trigger,
    HTMLButtonElement: Native,
    HTMLFormElement: Native,
    MutationObserver: class {
      observe() {}
    },
    HTMLAnchorElement: Native,
    HTMLInputElement: Native,
    HTMLSelectElement: Native,
    HTMLTextAreaElement: Native,
  }, async () => {
    await import("../../UI/content.js");
    assert(listener, "missing content keydown handler");
    for (
      const [target, key, expected] of [
        [new Trigger(), "Enter", 1],
        [new Trigger(), " ", 2],
        [new Trigger(), "Escape", 2],
        [new Trigger(true), "Enter", 2],
        [new Native(), " ", 2],
      ] as const
    ) {
      listener({ target, key, preventDefault: () => prevented++ });
      assertEquals(
        [clicks, prevented],
        [expected, expected],
        "keyboard activation " + key,
      );
    }
  });
});

Deno.test("each runtime attribute has an explicit interaction or supporting role", () => {
  const files = new Set(UI_INTERACTION_CONTRACTS.map((c) => c.source));
  files.add("TypeScript/UI/dom.ts");
  const attrs = new Set<string>();
  for (const path of files) {
    const source = Deno.readTextFileSync(path);
    for (const attribute of source.match(/data-adlaire-[a-z0-9-]+/g) ?? []) {
      attrs.add(attribute);
    }
  }
  for (const contract of UI_INTERACTION_CONTRACTS) {
    assert(
      contract.fallbackPolicy && contract.stateScope,
      "missing interaction scope " + contract.hook,
    );
    if (contract.stateScope === "target") {
      assert(contract.stateTarget, "missing write target " + contract.hook);
    }
    if (contract.hook.startsWith("data-adlaire-")) {
      assert(attrs.delete(contract.hook), "unbound " + contract.hook);
    }
  }
  assertEquals(
    [...attrs].sort(),
    UI_SUPPORT_ATTRIBUTES,
    "unclassified or obsolete attribute",
  );
  const sort = uiInteractionAuditRecords().find((c) =>
    c.hook === "data-adlaire-sort"
  );
  assertEquals(
    [sort?.stateTarget, sort?.stateAttribute],
    ["th", "aria-sort"],
    "sort writes to header",
  );
});

Deno.test("logical column span survives repeated collapsing and clears on restore", () => {
  const cell = { colSpan: 3 } as HTMLTableCellElement;
  for (const visible of [2, 1, 2, 3]) {
    assertEquals(logicalSpan(cell, visible), 3, "original span");
    assertEquals(cell.colSpan, visible, "rendered span");
    assertEquals(logicalSpan(cell), 3, "sort column");
  }
  cell.colSpan = 4;
  assertEquals(logicalSpan(cell), 4, "do not retain stale metadata");
});

Deno.test("keyboard candidates require an enabled visible control and visible ancestors", async () => {
  const candidate = (disabled: boolean, ancestor: boolean, boxes: number) => ({
    closest: () => ancestor ? {} : null,
    hasAttribute: () => false,
    matches: () => disabled,
    getAttribute: () => null,
    getClientRects: () => ({ length: boxes }),
  } as unknown as HTMLElement);
  let visibility = "visible";
  await withGlobals({ getComputedStyle: () => ({ visibility }) }, () => {
    assert(isAvailableItem(candidate(false, false, 1)), "interactive");
    assert(isDisabledInteraction(candidate(true, false, 1)), "native disabled");
    assert(!isAvailableItem(candidate(false, true, 1)), "ancestor disabled");
    assert(!isAvailableItem(candidate(false, false, 0)), "no layout box");
    visibility = "hidden";
    assert(!isAvailableItem(candidate(false, false, 1)), "hidden candidate");
    return Promise.resolve();
  });
});

Deno.test("form actions target the input within the owning component", () => {
  const actions = uiInteractionAuditRecords().filter((item) =>
    [
      "data-adlaire-stepper-action",
      "data-adlaire-token-add",
      "data-adlaire-token-remove",
    ].includes(item.hook)
  );
  assertEquals(
    actions.map(
      (item) => [item.hook, item.event, item.stateScope, item.stateTarget],
    ),
    [
      ["data-adlaire-stepper-action", "click", "target", "input[type=number]"],
      [
        "data-adlaire-token-add",
        "click",
        "target",
        "[data-adlaire-token-input]",
      ],
      [
        "data-adlaire-token-remove",
        "click",
        "target",
        "[data-adlaire-token-input]",
      ],
    ],
    "control and notification targets",
  );
});

Deno.test("switch, selection and native input states use their own controls", () => {
  const records = uiInteractionAuditRecords();
  for (
    const [hook, attribute] of Object.entries({
      "data-adlaire-segmented-option": "aria-pressed",
      "data-adlaire-switch-item": "aria-checked",
      "data-adlaire-radio-card": "aria-checked",
      "data-adlaire-toggle-input": "checked",
      "data-adlaire-bulk-selection-toggle": "aria-checked",
      "data-adlaire-time-slot": "aria-selected",
    })
  ) {
    assertEquals(
      records.find((item) => item.hook === hook)?.stateAttribute,
      attribute,
      hook,
    );
  }
});

Deno.test("validation messages belong to the owner form summary", () => {
  const summary = uiInteractionAuditRecords().find((item) =>
    item.hook === "data-adlaire-validate-summary"
  );
  assertEquals(
    [summary?.stateScope, summary?.stateTarget, summary?.stateAttribute],
    ["target", "[data-adlaire-validate-summary]", "hidden"],
    "validation summary target",
  );
});

Deno.test("Q18 delegated actions preserve binding order, continuation and disabled state", () => {
  const bindings = [{ selector: ".outer" }, { selector: ".inner" }];
  const stub = (disabled: boolean) =>
    ({
      closest: () => null,
      hasAttribute: () => disabled,
      getAttribute: () => null,
    }) as unknown as Element;
  const inner = stub(false);
  let outer = stub(false);
  const source = {
    closest: (s: string) => s === ".outer" ? outer : inner,
  } as unknown as Element;
  assert(
    closestBoundTrigger(source, bindings)?.[0] === outer,
    "registration order",
  );
  assert(
    closestBoundTrigger(source, bindings, 1)?.[0] === inner,
    "continue from next binding",
  );
  outer = stub(true);
  assert(
    closestBoundTrigger(source, bindings)?.[0] === inner,
    "disabled candidate",
  );
  assert(closestBoundTrigger(source, bindings, 2) === null, "end");
  assert(closestBoundTrigger(null, bindings) === null, "no target");
});
