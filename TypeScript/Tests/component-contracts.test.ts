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
  uiInteractionAuditRecords,
  uiInteractionGeneratedTargets,
  uiInteractionHooks,
  uiInteractionInputModalities,
  uiInteractionSampleRequiredHooks,
  uiInteractionStateAttributes,
} from "../UI/interaction-contracts.ts";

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
    UI_INTERACTION_CONTRACTS.length >= 103,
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
