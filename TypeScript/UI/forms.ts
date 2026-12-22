/// <reference lib="dom" />
import {
  booleanState,
  closestBoundTrigger,
  eventSourceElement,
  isAvailableItem,
  isDisabledInteraction,
  isNativeInteractive,
  safeDocumentQuery,
  safeScopedQuery,
  safeScopedQueryAll,
  setBooleanAttribute,
  setOpenState,
  setOptionalText,
} from "./dom.ts";
/* Adlaire-Design form interactions */
(() => {
  "use strict";

  function owned(
    root: Element | null | undefined,
    selector: string,
    boundary: string,
  ) {
    const nodes = safeScopedQueryAll(root, selector).filter((item) =>
      item.closest(boundary) === root
    );
    return nodes.length === 1 ? nodes[0] : null;
  }
  function comboInput(root: Element | null | undefined) {
    const input = owned(
      root,
      "[data-adlaire-combobox-input]",
      "[data-adlaire-combobox]",
    );
    return input instanceof HTMLInputElement ? input : null;
  }
  function comboList(root: Element | null | undefined) {
    return owned(
      root,
      "[role=listbox], .adlaire-combobox-listbox",
      "[data-adlaire-combobox]",
    );
  }
  function sameOwner(trigger: Element, field: HTMLInputElement) {
    if (
      !(trigger instanceof HTMLButtonElement ||
        trigger instanceof HTMLInputElement)
    ) return true;
    if (trigger.hasAttribute("form") && !trigger.form) return false;
    return trigger.form === null || trigger.form === field.form;
  }
  function uniqueOption(item: Element) {
    return !!item.id &&
      document.querySelectorAll("#" + CSS.escape(item.id)).length === 1;
  }
  function normalize(value: unknown): string {
    return String(value ?? "").trim().toLowerCase();
  }

  function syncStatusTarget(target: HTMLElement | null): void {
    if (!target) return;
    if (!target.hasAttribute("aria-live")) {
      target.setAttribute("aria-live", "polite");
    }
    if (!target.hasAttribute("role")) target.setAttribute("role", "status");
  }

  function finiteNumber(
    value: string | number | null | undefined,
    fallback: number,
  ): number {
    if (value == null || String(value).trim() === "") return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  interface FormInteractionBinding {
    readonly selector: string;
    readonly handle: (trigger: Element) => void;
  }

  function hookSelector(attribute: string): string {
    return `[${attribute}]`;
  }

  function formBinding(
    attribute: string,
    handle: (trigger: Element) => void,
  ): FormInteractionBinding {
    return {
      selector: hookSelector(attribute),
      handle,
    };
  }

  function inputBinding(
    attribute: string,
    handle: (trigger: HTMLInputElement) => void,
  ): FormInteractionBinding {
    return formBinding(attribute, (trigger) => {
      if (trigger instanceof HTMLInputElement) handle(trigger);
    });
  }

  function fieldBinding(
    attribute: string,
    handle: (
      trigger: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
    ) => void,
  ): FormInteractionBinding {
    return formBinding(attribute, (trigger) => {
      if (isSupportedField(trigger)) handle(trigger);
    });
  }

  function isSupportedField(
    trigger: Element,
  ): trigger is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
    return trigger instanceof HTMLInputElement ||
      trigger instanceof HTMLTextAreaElement ||
      trigger instanceof HTMLSelectElement;
  }

  function isReadOnlyField(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): boolean {
    return (field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement) && field.readOnly;
  }

  function applyFilter(root: Element): void {
    const queryInput = safeScopedQuery<HTMLInputElement>(
      root,
      "[data-adlaire-filter-input]",
    );
    const activeChip = safeScopedQuery(
      root,
      "[data-adlaire-filter-chip][aria-pressed='true']",
    );
    const count = safeScopedQuery(root, "[data-adlaire-filter-count]");
    const empty = safeScopedQuery(root, "[data-adlaire-filter-empty]");
    const query = normalize(queryInput?.value ?? "");
    let filter = normalize(
      activeChip?.getAttribute("data-adlaire-filter-chip") ?? "",
    );
    if (filter === "all") filter = "";
    let visibleCount = 0;

    safeScopedQueryAll(root, "[data-adlaire-filter-item]").forEach((item) => {
      const text = normalize(item.textContent);
      const group = normalize(item.getAttribute("data-adlaire-filter-item"));
      const groups = group ? group.split(/\s+/) : [];
      const visible = (!query || text.includes(query)) &&
        (!filter || groups.includes(filter));
      item.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    if (count) count.textContent = String(visibleCount);
    if (empty) {
      setOpenState(empty, visibleCount === 0);
    }
  }

  const formInputBindings: readonly FormInteractionBinding[] = [
    formBinding("data-adlaire-filter-input", handleFilterInput),
    inputBinding("data-adlaire-combobox-input", applyCombobox),
  ] as const;

  const formValueBindings: readonly FormInteractionBinding[] = [
    inputBinding("data-adlaire-range-input", syncRangeInput),
    fieldBinding("data-adlaire-character-count", updateCharacterCount),
  ] as const;

  const formClickBindings: readonly FormInteractionBinding[] = [
    formBinding("data-adlaire-combobox-option", selectComboboxOption),
    formBinding("data-adlaire-multi-select-option", toggleMultiSelectOption),
    formBinding("data-adlaire-segmented-option", selectSegmentedOption),
    formBinding("data-adlaire-radio-card", selectRadioCard),
    formBinding("data-adlaire-switch-item", toggleSwitchItem),
    formBinding("data-adlaire-stepper-action", applyStepperAction),
    formBinding("data-adlaire-token-add", addTokenFromTrigger),
    formBinding("data-adlaire-token-remove", removeToken),
    formBinding("data-adlaire-date-preset", applyDatePreset),
    formBinding("data-adlaire-filter-chip", selectFilterChip),
  ] as const;

  const formChangeBindings: readonly FormInteractionBinding[] = [
    inputBinding("data-adlaire-file-input", updateFileInput),
    inputBinding("data-adlaire-toggle-input", syncToggleInput),
  ] as const;

  function handleEveryFormInteraction(
    source: Element | null,
    bindings: readonly FormInteractionBinding[],
  ): void {
    let match = closestBoundTrigger(source, bindings);
    while (match) {
      const [trigger, binding, index] = match;
      binding.handle(trigger);
      match = closestBoundTrigger(source, bindings, index + 1);
    }
  }

  function handleFirstFormInteraction(
    source: Element | null,
    bindings: readonly FormInteractionBinding[],
  ): boolean {
    const match = closestBoundTrigger(source, bindings);
    if (!match) return false;
    const [trigger, binding] = match;
    binding.handle(trigger);
    return true;
  }

  function reflectFieldValue(input: Element | null): void {
    if (input instanceof HTMLInputElement && input.type === "number") {
      const root = input.closest(
        "[data-adlaire-stepper], .adlaire-stepper-control, .adlaire-stepper",
      );
      if (root) syncStepperOutput(input, root);
    }
    handleEveryFormInteraction(input, formValueBindings);
    if (
      input && isSupportedField(input) &&
      !input.hasAttribute("data-adlaire-validate") &&
      !input.hasAttribute("data-adlaire-character-count")
    ) markFieldInteraction(input);
    syncFieldGroup(input, true);
  }

  document.addEventListener("input", (event) => {
    if (event instanceof InputEvent && event.isComposing) return;
    const input = eventSourceElement(event);
    handleEveryFormInteraction(input, formInputBindings);
    reflectFieldValue(input);
  });

  document.addEventListener("click", (event) => {
    handleFirstFormInteraction(eventSourceElement(event), formClickBindings);
  });

  document.addEventListener("change", (event) => {
    const input = eventSourceElement(event);
    handleEveryFormInteraction(input, formChangeBindings);
    reflectFieldValue(input);
  });

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (closeFormPopup(event) || navigateCombobox(event)) return;
    if (moveFormCompositeSelection(event)) return;
    activateFormKeyboardTrigger(event);
  });

  document.addEventListener("focusout", (event) => {
    const root = eventSourceElement(event)?.closest("[data-adlaire-combobox]");
    if (!root || root.contains(event.relatedTarget as Node | null)) return;
    const input = comboInput(root);
    const list = comboList(root);
    if (input && list) {
      list.hidden = true;
      input.removeAttribute("aria-activedescendant");
      setBooleanAttribute(input, "aria-expanded", false);
    }
  });
  // Detached fields can no longer tell us which summary to invalidate.
  const touchedFields = new WeakSet<Element>();
  const editingQuery = new WeakSet<HTMLInputElement>();
  const initialInvalid = new WeakMap<Element, string | null>();
  const validationOwners = new WeakMap<Element, HTMLFormElement | null>();
  function matchingNodes(node: Node, selector: string): Element[] {
    if (!(node instanceof Element)) return [];
    const descendants = safeScopedQueryAll(node, selector);
    return node.matches(selector) ? [node, ...descendants] : descendants;
  }

  new MutationObserver((records) => {
    const summaries = new Set<HTMLFormElement>();
    const cardGroups = new Set<Element>();
    let radiosChanged = false, ownersChanged = false;
    const boxes = new Set<Element>();
    const added = new Set<Element>();
    const wrappers = new Set<Element>();
    const invalidateOwner = (field: Element) => {
      const previous = validationOwners.get(field);
      if (previous) summaries.add(previous);
    };
    for (const record of records) {
      const target = record.target;
      if (!(target instanceof Element)) continue;
      const box = target.closest("[data-adlaire-combobox]");
      if (box) boxes.add(box);
      const attr = record.attributeName;
      if (target instanceof HTMLFormElement && attr === "id") {
        ownersChanged = true;
      }
      if (attr === "id") continue;
      const cards = target.closest("[data-adlaire-radio-card-group]");
      if (cards) cardGroups.add(cards);
      if (
        attr === "hidden" || attr === "style" || attr === "class" ||
        attr === "aria-hidden" || attr === "inert"
      ) {
        if (!box) {
          for (
            const el of safeScopedQueryAll(target, "[data-adlaire-combobox]")
          ) boxes.add(el);
          for (
            const el of safeScopedQueryAll(
              target,
              "[data-adlaire-radio-card-group]",
            )
          ) cardGroups.add(el);
        }
        continue;
      }
      const select = target.closest("select");
      if (select) {
        syncFieldGroup(select, false);
        refreshDirty(select.closest(".adlaire-field"));
      }
      if (
        attr === "form" || attr === "name" || attr === "type" ||
        attr === "checked"
      ) radiosChanged = true;
      if (attr === "data-adlaire-validate" && !target.hasAttribute(attr)) {
        invalidateOwner(target);
        validationOwners.delete(target);
        const previous = initialInvalid.get(target);
        if (previous !== undefined) {
          if (previous === null) target.removeAttribute("aria-invalid");
          else target.setAttribute("aria-invalid", previous);
          initialInvalid.delete(target);
        }
        const wrapper = target.closest(".adlaire-field");
        if (wrapper) wrappers.add(wrapper);
        setOptionalText(
          safeDocumentQuery(
            target.getAttribute("data-adlaire-validation-message"),
          ),
          "",
        );
        continue;
      }
      if (attr === "value" && isSupportedField(target)) {
        initializeField(target);
        refreshDirty(target.closest(".adlaire-field"));
      }
      if (record.type === "childList") {
        for (
          const node of [
            ...Array.from(record.removedNodes),
            ...Array.from(record.addedNodes),
          ]
        ) {
          if (!(node instanceof Element)) continue;
          if (matchingNodes(node, "form").length) ownersChanged = true;
          if (matchingNodes(node, "input[type=radio]").length) {
            radiosChanged = true;
          }
          for (
            const group of matchingNodes(
              node,
              "[data-adlaire-radio-card-group]",
            )
          ) cardGroups.add(group);
          const wrapper = target.closest(".adlaire-field");
          if (wrapper && matchingNodes(node, "input,select,textarea").length) {
            wrappers.add(wrapper);
          }
        }
        if (target.matches(".adlaire-token-list")) {
          updateTokenCount(target.closest(tokenRootSelector));
        }
        for (const node of Array.from(record.removedNodes)) {
          for (const field of matchingNodes(node, "[data-adlaire-validate]")) {
            invalidateOwner(field);
            const wrapper = target.closest(".adlaire-field");
            if (wrapper) wrappers.add(wrapper);
          }
        }
        for (const node of Array.from(record.addedNodes)) {
          for (const field of matchingNodes(node, "input,textarea,select")) {
            added.add(field);
          }
          for (const list of matchingNodes(node, ".adlaire-token-list")) {
            rememberTokens(list);
          }
          for (const control of matchingNodes(node, stateSelector)) {
            rememberState(control);
          }
        }
        continue;
      }
      if (target instanceof HTMLFieldSetElement) {
        for (const field of Array.from(target.elements)) {
          syncFieldGroup(field, false);
        }
      }
      if (record.attributeName === "form") invalidateOwner(target);
      syncFieldGroup(target, false);
      if (
        target instanceof HTMLInputElement &&
        target.hasAttribute("data-adlaire-range-input")
      ) {
        syncRangeInput(target);
      }
      if (!box) {
        for (
          const nested of safeScopedQueryAll(target, "[data-adlaire-combobox]")
        ) boxes.add(nested);
      }
    }
    for (const field of added) {
      if (field.isConnected && isSupportedField(field)) {
        initializeField(field);
        if (touchedFields.has(field)) markFieldInteraction(field);
      }
    }
    if (ownersChanged || radiosChanged) {
      for (
        const el of safeScopedQueryAll(document, "[data-adlaire-validate]")
      ) {
        if (
          isSupportedField(el) &&
          ((ownersChanged && el.hasAttribute("form")) ||
            el.matches("input[type=radio]"))
        ) {
          syncValidationState(el, false);
        }
      }
    }
    for (const root of cardGroups) syncCardEntry(root);
    for (const wrapper of wrappers) {
      syncValidationWrapper(wrapper);
      refreshDirty(wrapper);
    }
    for (const form of summaries) updateValidationSummary(form);
    for (const box of boxes) {
      const input = comboInput(box);
      if (input) {
        syncComboboxState(
          input,
          input.getAttribute("aria-expanded") === "true",
        );
      }
    }
  }).observe(document, {
    childList: true,
    attributes: true,
    attributeFilter: [
      "form",
      "name",
      "checked",
      "value",
      "selected",
      "data-adlaire-validate",
      "hidden",
      "class",
      "aria-hidden",
      "style",
      "inert",
      "id",
      "disabled",
      "aria-disabled",
      "readonly",
      "required",
      "pattern",
      "min",
      "max",
      "minlength",
      "maxlength",
      "step",
      "multiple",
      "type",
    ],
    subtree: true,
  });

  const stateSelector =
    "[data-adlaire-multi-select-option],[data-adlaire-segmented-option],[data-adlaire-radio-card],[data-adlaire-switch-item],[data-adlaire-date-preset],[data-adlaire-filter-chip]";
  const initialState = new WeakMap<
    Element,
    { selected: boolean; attributes: Map<string, string | null> }
  >();
  const initialTokens = new WeakMap<Element, Node[]>();
  const addedTokens = new WeakMap<Element, Element>();
  const removedTokens = new WeakMap<Node, Element>();

  function rememberTokens(list: Element) {
    if (!initialTokens.has(list)) {
      initialTokens.set(list, Array.from(list.childNodes));
    }
  }
  // Native reset completes after propagation. Drain completed resets before
  // the next interaction, even when it happens in the same JavaScript turn.
  const pendingResets = new Set<Event>();
  document.addEventListener("reset", (event) => {
    if (!(event.target instanceof HTMLFormElement)) return;
    pendingResets.add(event);
    globalThis.setTimeout(finishResets, 0);
  }, true);
  for (const type of ["click", "keydown", "input", "change"]) {
    document.addEventListener(type, finishResets, true);
  }

  function finishResets() {
    for (const event of pendingResets) {
      if (event.eventPhase !== Event.NONE) continue;
      pendingResets.delete(event);
      if (!event.defaultPrevented && event.target instanceof HTMLFormElement) {
        restoreForm(event.target);
      }
    }
  }

  function restoreForm(form: HTMLFormElement) {
    const switches = new Set<Element>();
    for (const el of safeScopedQueryAll(document, stateSelector)) {
      const owner = el instanceof HTMLButtonElement || isSupportedField(el)
        ? el.form
        : el.closest("form");
      if (owner !== form) continue;
      const initial = initialState.get(el);
      if (!initial) continue;
      el.classList.toggle("is-selected", initial.selected);
      initial.attributes.forEach((value, name) => {
        if (value === null) el.removeAttribute(name);
        else el.setAttribute(name, value);
      });
      if (el.hasAttribute("data-adlaire-switch-item")) {
        setSwitchItemState(
          el,
          initial.selected || el.getAttribute("aria-checked") === "true" ||
            el.getAttribute("aria-pressed") === "true",
        );
        const group = el.closest("[data-adlaire-switch-group]");
        if (group) switches.add(group);
      }
    }
    for (const group of switches) updateSwitchGroupOutput(group);
    for (const field of formControls(form)) {
      if (!isSupportedField(field)) continue;
      const wrapper = field.closest(".adlaire-field");
      touchedFields.delete(field);
      wrapper?.removeAttribute("data-adlaire-field-touched");
      wrapper?.removeAttribute("data-adlaire-field-dirty");
      const root = field.closest(tokenRootSelector);
      if (root) {
        for (const { input, list } of tokenPairs(root)) {
          if (input !== field) continue;
          const initial = initialTokens.get(list);
          if (initial) {
            for (const item of Array.from(list.children)) {
              if (
                addedTokens.get(item) === list && sameOwner(item, input) &&
                !item.childElementCount
              ) item.remove();
            }
            let next: Node | null = null;
            for (const node of [...initial].reverse()) {
              if (!node.parentNode && removedTokens.get(node) === list) {
                list.insertBefore(node, next);
                removedTokens.delete(node);
              }
              if (node.parentNode === list) next = node;
            }
          }
        }
        updateTokenCount(root);
      }
      initializeField(field);
    }
    initializeFormState(form);
  }

  function formControls(form: HTMLFormElement): Element[] {
    return Array.from(
      Reflect.get(
        HTMLFormElement.prototype,
        "elements",
        form,
      ) as HTMLFormControlsCollection,
    );
  }

  function closeFormPopup(event: KeyboardEvent): boolean {
    if (event.key !== "Escape") return false;
    const source = eventSourceElement(event);
    const root = source?.closest("[data-adlaire-combobox]");
    if (!root) return false;
    const input = comboInput(root);
    const list = comboList(root);
    if (!input || !list || list.hidden) return false;
    event.preventDefault();
    list.hidden = true;
    input.removeAttribute("aria-activedescendant");
    setBooleanAttribute(input, "aria-expanded", false);
    input.focus();
    return true;
  }

  function formRovingKeys(event: KeyboardEvent): boolean {
    return event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "ArrowUp" ||
      event.key === "ArrowDown" ||
      event.key === "Home" ||
      event.key === "End";
  }

  function formRovingItems(
    root: ParentNode | null | undefined,
    selector: string,
  ): HTMLElement[] {
    return safeScopedQueryAll<HTMLElement>(root, selector).filter((item) =>
      isAvailableItem(item) && formCompositeConfig(item)?.root === root
    );
  }

  function syncRovingTabIndex(
    root: ParentNode | null | undefined,
    selector: string,
    selectedItem?: Element | null,
  ): void {
    const items = formRovingItems(root, selector);
    const selected = selectedItem instanceof HTMLElement
      ? selectedItem
      : items.find((item) =>
        item.getAttribute("aria-selected") === "true" ||
        item.getAttribute("aria-checked") === "true" ||
        item.getAttribute("aria-pressed") === "true" ||
        item.classList.contains("is-selected")
      ) ?? items[0];
    items.forEach((item) => {
      if (!isNativeInteractive(item)) {
        item.setAttribute("tabindex", item === selected ? "0" : "-1");
      }
    });
  }

  function rovingIndex(
    event: KeyboardEvent,
    currentIndex: number,
    total: number,
  ): number {
    if (event.key === "Home") return 0;
    if (event.key === "End") return total - 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      return currentIndex <= 0 ? total - 1 : currentIndex - 1;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      return currentIndex >= total - 1 ? 0 : currentIndex + 1;
    }
    return currentIndex;
  }

  function moveFormCompositeSelection(event: KeyboardEvent): boolean {
    if (!formRovingKeys(event)) return false;
    const source = eventSourceElement(event);
    const item = source?.closest(
      "[data-adlaire-combobox-option], [data-adlaire-multi-select-option], [data-adlaire-segmented-option], [data-adlaire-radio-card], [data-adlaire-switch-item], [data-adlaire-filter-chip]",
    );
    if (!(item instanceof HTMLElement)) return false;

    const config = formCompositeConfig(item);
    if (!config) return false;
    const items = formRovingItems(config.root, config.selector);
    const current = items.indexOf(item);
    if (current < 0) return false;
    const next = items[rovingIndex(event, current, items.length)];
    if (!next) return false;

    event.preventDefault();
    syncRovingTabIndex(config.root, config.selector, next);
    if (config.root && config.selector === "[data-adlaire-combobox-option]") {
      syncComboboxActiveDescendant(config.root, next);
    }
    next.focus();
    config.select?.(next);
    return true;
  }

  function formCompositeConfig(
    item: Element,
  ): {
    readonly root: Element | null;
    readonly selector: string;
    readonly select?: (next: Element) => void;
  } | null {
    if (item.matches("[data-adlaire-combobox-option]")) {
      return {
        root: item.closest("[data-adlaire-combobox]"),
        selector: "[data-adlaire-combobox-option]",
      };
    }
    if (item.matches("[data-adlaire-multi-select-option]")) {
      return {
        root: item.closest("[data-adlaire-multi-select]"),
        selector: "[data-adlaire-multi-select-option]",
      };
    }
    if (item.matches("[data-adlaire-segmented-option]")) {
      return {
        root: item.closest("[data-adlaire-segmented-control]"),
        selector: "[data-adlaire-segmented-option]",
        select: selectSegmentedOption,
      };
    }
    if (item.matches("[data-adlaire-radio-card]")) {
      return {
        root: item.closest("[data-adlaire-radio-card-group]"),
        selector: "[data-adlaire-radio-card]",
        select: selectRadioCard,
      };
    }
    if (item.matches("[data-adlaire-switch-item]")) {
      return {
        root: item.closest("[data-adlaire-switch-group]"),
        selector: "[data-adlaire-switch-item]",
      };
    }
    if (item.matches("[data-adlaire-filter-chip]")) {
      return {
        root: item.closest("[data-adlaire-filter]"),
        selector: "[data-adlaire-filter-chip]",
        select: selectFilterChip,
      };
    }
    return null;
  }

  function activateFormKeyboardTrigger(event: KeyboardEvent): boolean {
    if (event.key !== "Enter" && event.key !== " ") return false;
    const source = eventSourceElement(event);
    if (source && isNativeInteractive(source)) return false;
    const trigger = source?.closest(
      formClickBindings.map((binding) => binding.selector).join(", "),
    );
    if (
      !(trigger instanceof HTMLElement) || isDisabledInteraction(trigger) ||
      isNativeInteractive(trigger)
    ) return false;
    event.preventDefault();
    trigger.click();
    return true;
  }

  function handleFilterInput(trigger: Element): void {
    const root = trigger.closest("[data-adlaire-filter]");
    if (root) applyFilter(root);
  }

  function selectFilterChip(chip: Element): void {
    const root = chip.closest("[data-adlaire-filter]");
    if (!root) return;

    syncFilterChipState(root, chip);
    applyFilter(root);
  }

  function syncFilterChipState(
    root: Element,
    selectedChip: Element | null,
  ): void {
    safeScopedQueryAll(root, "[data-adlaire-filter-chip]").forEach((item) => {
      const selected = selectedChip
        ? item === selectedChip
        : item.getAttribute("aria-pressed") === "true" ||
          item.classList.contains("is-selected");
      setBooleanAttribute(item, "aria-pressed", selected);
      item.classList.toggle("is-selected", selected);
    });
    syncRovingTabIndex(root, "[data-adlaire-filter-chip]", selectedChip);
  }

  function updateFileInput(fileInput: HTMLInputElement): void {
    const selector = fileInput.getAttribute("data-adlaire-file-output");
    const output = safeDocumentQuery(selector);
    const emptyText = fileInput.getAttribute("data-adlaire-file-empty") ??
      "No file selected";
    const names = Array.from(fileInput.files ?? []).map((file) => file.name);
    fileInput.setAttribute("data-adlaire-file-count", String(names.length));
    if (output) {
      output.textContent = names.length > 0 ? names.join(", ") : emptyText;
    }
    syncStatusTarget(output);
  }

  function syncToggleInput(toggleInput: HTMLInputElement): void {
    const selector = toggleInput.getAttribute("data-adlaire-toggle-input");
    const toggle = safeDocumentQuery(selector);
    if (!toggle) return;
    if (toggle.getAttribute("aria-hidden") !== "true") {
      const attribute = toggle.matches('[role="switch"],[role="checkbox"]') ||
          !toggle.hasAttribute("aria-pressed")
        ? "aria-checked"
        : "aria-pressed";
      toggle.removeAttribute(
        attribute === "aria-checked" ? "aria-pressed" : "aria-checked",
      );
      setBooleanAttribute(toggle, attribute, toggleInput.checked);
    }
    toggle.classList.toggle("is-selected", toggleInput.checked);
  }

  // A radio group and its summary belong to a form even outside its subtree.
  function syncFieldGroup(field: Element | null, interaction: boolean) {
    if (!field || !isSupportedField(field)) return;
    const picker = field.closest("[data-adlaire-date-picker]");
    if (picker) reflectDatePresets(picker);
    if (
      field instanceof HTMLInputElement && field.type === "radio" && field.name
    ) {
      const group = field.form
        ? formControls(field.form)
        : safeScopedQueryAll(document, "input[type=radio]");
      for (const other of group) {
        if (
          other instanceof HTMLInputElement && other.type === "radio" &&
          other.form === field.form && other.name === field.name &&
          other.hasAttribute("data-adlaire-validate")
        ) syncValidationState(other, interaction);
      }
    } else if (field.hasAttribute("data-adlaire-validate")) {
      syncValidationState(field, interaction);
    }
  }

  function syncValidationState(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
    markInteraction: boolean,
  ): void {
    // An input event may run before the observer sees a change of owner.
    const previous = validationOwners.get(field);
    if (previous && previous !== field.form) updateValidationSummary(previous);
    if (!initialInvalid.has(field)) {
      initialInvalid.set(field, field.getAttribute("aria-invalid"));
    }
    validationOwners.set(field, field.form);
    const wrapper = field.closest(".adlaire-field");
    if (markInteraction) markFieldInteraction(field);
    const neutral = field.matches(":disabled") || isReadOnlyField(field);
    const invalid = !neutral && !field.validity.valid;
    setBooleanAttribute(field, "aria-invalid", invalid);
    if (wrapper) syncValidationWrapper(wrapper);
    const message = !invalid
      ? ""
      : field.validity.valueMissing
      ? `${fieldLabel(field)} is required`
      : field.validationMessage || `${fieldLabel(field)} is invalid`;
    setOptionalText(
      safeDocumentQuery(field.getAttribute("data-adlaire-validation-message")),
      message,
    );
    updateValidationSummary(field.form);
  }

  function syncValidationWrapper(wrapper: Element) {
    const members = safeScopedQueryAll(wrapper, "[data-adlaire-validate]")
      .filter(isSupportedField)
      .filter((field) =>
        field.closest(".adlaire-field") === wrapper &&
        !field.matches(":disabled") && !isReadOnlyField(field)
      );
    const invalid = members.some((field) => !field.validity.valid);
    wrapper.classList.toggle("adlaire-field-error", invalid);
    wrapper.classList.toggle(
      "adlaire-field-success",
      members.length > 0 && !invalid,
    );
  }

  function markFieldInteraction(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): void {
    const wrapper = field.closest(".adlaire-field");
    touchedFields.add(field);
    if (!wrapper) return;
    wrapper.setAttribute("data-adlaire-field-touched", "true");
    refreshDirty(wrapper);
  }

  function refreshDirty(wrapper: Element | null) {
    if (!wrapper?.hasAttribute("data-adlaire-field-touched")) return;
    const changed = safeScopedQueryAll(wrapper, "input,select,textarea").filter(
      isSupportedField,
    ).some((member) =>
      member.closest(".adlaire-field") === wrapper &&
      fieldStateValue(member) !== defaultFieldValue(member)
    );
    wrapper.setAttribute("data-adlaire-field-dirty", booleanState(changed));
  }

  function fieldStateValue(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): string {
    if (
      field instanceof HTMLInputElement &&
      (field.type === "checkbox" || field.type === "radio")
    ) {
      return field.checked ? field.value || "on" : "";
    }
    if (field instanceof HTMLSelectElement && field.multiple) {
      return JSON.stringify(
        Array.from(field.selectedOptions).map((o) => o.index),
      );
    }
    return field.value;
  }

  function defaultFieldValue(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): string {
    if (field instanceof HTMLSelectElement) {
      const options = Array.from(field.options);
      if (field.multiple) {
        return JSON.stringify(
          options.filter((o) => o.defaultSelected).map((o) => o.index),
        );
      }
      return options.findLast((o) => o.defaultSelected)?.value ??
        (field.size > 1
          ? ""
          : options.find((o) => !o.matches(":disabled"))?.value ?? "");
    }
    if (
      field instanceof HTMLInputElement &&
      (field.type === "checkbox" || field.type === "radio")
    ) {
      return field.defaultChecked ? field.value || "on" : "";
    }
    if (field instanceof HTMLInputElement) {
      // Use the browser's type-specific default, including invalid dates and numbers.
      const reset = field.cloneNode() as HTMLInputElement;
      reset.removeAttribute("form");
      const owner = document.createElement("form");
      owner.append(reset);
      HTMLFormElement.prototype.reset.call(owner);
      return reset.value;
    }
    return field.defaultValue;
  }

  function updateValidationSummary(form: HTMLFormElement | null): void {
    const summary = safeScopedQuery(form, "[data-adlaire-validate-summary]");
    if (!form || !summary) return;

    if (!summary.hasAttribute("aria-live")) {
      summary.setAttribute("aria-live", "polite");
    }
    if (!summary.hasAttribute("role")) summary.setAttribute("role", "alert");
    const invalidFields = formControls(form).filter(isSupportedField)
      .filter((field) =>
        field.hasAttribute("data-adlaire-validate") &&
        field.getAttribute("aria-invalid") === "true"
      );
    const message = invalidFields.map(fieldLabel).join(", ");
    if (
      summary.hidden !== !invalidFields.length ||
      summary.classList.contains("is-open") !== !!invalidFields.length
    ) setOpenState(summary, invalidFields.length > 0);
    if (summary.textContent !== message) summary.textContent = message;
  }

  function fieldLabel(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): string {
    const outputs = [
      "data-adlaire-validation-message",
      "data-adlaire-character-count",
    ]
      .map((name) => safeDocumentQuery(field.getAttribute(name)));
    const labelText = Array.from(field.labels ?? []).map((label) => {
      const parts: string[] = [];
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (
          node.parentElement?.closest(
            "input,select,textarea,button,[role=alert],[role=status],[aria-hidden=true],.adlaire-field-hint,.adlaire-input-hint,.adlaire-required-marker,.adlaire-validation-message,.adlaire-character-count",
          ) ||
          outputs.some((output) => output?.contains(node))
        ) continue;
        parts.push(node.textContent ?? "");
      }
      return parts.join("").trim();
    }).filter(Boolean).join(" ");
    return labelText || field.getAttribute("aria-label") || field.name ||
      "Field";
  }

  let optionSequence = 0;
  const choosing = new WeakSet<HTMLInputElement>();
  const filtered = new WeakSet<HTMLElement>();
  const committedOptions = new WeakMap<HTMLInputElement, Element>();
  const committedValues = new WeakMap<HTMLInputElement, string>();
  function navigateCombobox(event: KeyboardEvent): boolean {
    const input = eventSourceElement(event);
    if (
      event.isComposing || !(input instanceof HTMLInputElement) ||
      !input.hasAttribute("data-adlaire-combobox-input") ||
      isDisabledInteraction(input) || input.readOnly ||
      input.matches(":disabled")
    ) return false;
    const root = input.closest("[data-adlaire-combobox]");
    if (!root || comboInput(root) !== input) return false;
    const expanded = input.getAttribute("aria-expanded") === "true";
    if (event.key === "Enter" && expanded) {
      const option = formRovingItems(root, "[data-adlaire-combobox-option]")
        .find((item) =>
          uniqueOption(item) &&
          item.id === input.getAttribute("aria-activedescendant")
        );
      if (!option) return false;
      event.preventDefault();
      selectComboboxOption(option);
      return true;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return false;
    syncComboboxState(input, true);
    const items = formRovingItems(root, "[data-adlaire-combobox-option]");
    if (!items.length) return false;
    const current = items.findIndex((item) =>
      item.id === input.getAttribute("aria-activedescendant")
    );
    const index = expanded && current >= 0
      ? rovingIndex(event, current, items.length)
      : committedValues.get(input) === input.value && current >= 0
      ? current
      : event.key === "ArrowDown"
      ? 0
      : items.length - 1;
    event.preventDefault();
    syncComboboxActiveDescendant(root, items[index]);
    items[index].scrollIntoView({ block: "nearest" });
    return true;
  }

  function applyCombobox(input: HTMLInputElement): void {
    if (choosing.has(input)) return;
    editingQuery.add(input);
    committedValues.delete(input);
    committedOptions.delete(input);
    syncComboboxState(input, true);
  }

  function syncComboboxState(
    input: HTMLInputElement,
    allowEmptyQuery: boolean,
  ): void {
    const root = input.closest("[data-adlaire-combobox]");
    const list = comboList(root);
    if (!root) return;
    if (!list || comboInput(root) !== input) {
      input.removeAttribute("aria-activedescendant");
      setBooleanAttribute(input, "aria-expanded", false);
      return;
    }

    const query = committedValues.get(input) === input.value
      ? ""
      : normalize(input.value);
    safeScopedQueryAll(root, "[data-adlaire-combobox-option]").forEach(
      (option) => {
        if (option.closest("[data-adlaire-combobox]") !== root) return;
        if (!option.id) {
          let id: string;
          do {
            id = "adlaire-option-" + (++optionSequence);
          } while (document.getElementById(id));
          option.id = id;
        }
        option.setAttribute("tabindex", "-1");
        const visible = !query || normalize(option.textContent).includes(query);
        if (!visible && !option.hidden) {
          filtered.add(option);
          option.hidden = true;
        } else if (visible && filtered.delete(option) && option.hidden) {
          option.hidden = false;
        }
      },
    );
    const enabled = !isDisabledInteraction(input) && !input.readOnly;
    syncComboboxOptionState(
      root,
      enabled && !editingQuery.has(input) ? input.value : "",
      committedOptions.get(input),
    );
    let expanded = enabled && allowEmptyQuery;
    if (expanded && list.hidden) list.hidden = false;
    expanded = expanded &&
      formRovingItems(root, "[data-adlaire-combobox-option]").length > 0;
    if (list.hidden === expanded) list.hidden = !expanded;
    setBooleanAttribute(input, "aria-expanded", expanded);
    if (expanded) syncComboboxActiveDescendant(root);
    else input.removeAttribute("aria-activedescendant");
  }

  function syncComboboxOptionState(
    root: Element,
    value: string,
    chosen?: Element,
  ): void {
    const options = safeScopedQueryAll(root, "[data-adlaire-combobox-option]")
      .filter((o) => o.closest("[data-adlaire-combobox]") === root);
    const exact = options.filter((option) =>
      value !== "" && !option.matches("[disabled],[aria-disabled=true]") &&
      (option.getAttribute("data-adlaire-combobox-option") ??
          option.textContent?.trim()) === value
    );
    const active = exact.find((el) => el === chosen) ??
      (exact.length === 1 ? exact[0] : undefined);
    for (const option of options) {
      setBooleanAttribute(option, "aria-selected", option === active);
      option.classList.toggle("is-selected", option === active);
    }
  }

  function syncComboboxActiveDescendant(
    root: Element,
    activeOption?: Element | null,
  ): void {
    const input = comboInput(root);
    if (!input) return;
    const items = formRovingItems(root, "[data-adlaire-combobox-option]");
    const active = activeOption ??
      items.find((item) =>
        item.id === input.getAttribute("aria-activedescendant")
      ) ??
      items.find((item) => item.getAttribute("aria-selected") === "true") ??
      items[0];
    if (active && uniqueOption(active)) {
      input.setAttribute("aria-activedescendant", active.id);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function selectComboboxOption(option: Element): void {
    const root = option.closest("[data-adlaire-combobox]");
    const input = comboInput(root);
    const list = comboList(root);
    if (
      !root || !input || isDisabledInteraction(input) || input.readOnly ||
      isDisabledInteraction(option) || !list?.contains(option) ||
      !sameOwner(option, input)
    ) return;

    const value = option.getAttribute("data-adlaire-combobox-option") ??
      option.textContent?.trim() ?? "";
    const changed = input.value !== value;
    input.value = value;
    committedValues.set(input, input.value);
    editingQuery.delete(input);
    committedOptions.set(input, option);
    setBooleanAttribute(input, "aria-expanded", false);
    input.removeAttribute("aria-activedescendant");
    syncComboboxOptionState(root, value, option);
    if (list) list.hidden = true;
    input.focus();
    if (!changed) return;
    choosing.add(input);
    try {
      input.dispatchEvent(new Event("input", { bubbles: true }));
    } finally {
      choosing.delete(input);
    }
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function toggleMultiSelectOption(option: Element): void {
    const root = option.closest("[data-adlaire-multi-select]");
    if (!root) return;

    const selected = option.getAttribute("aria-selected") !== "true";
    setBooleanAttribute(option, "aria-selected", selected);
    option.classList.toggle("is-selected", selected);
    updateMultiSelectOutput(root);
  }

  function syncMultiSelectState(root: Element): void {
    safeScopedQueryAll(root, "[data-adlaire-multi-select-option]").forEach(
      (item) => {
        if (item.closest("[data-adlaire-multi-select]") !== root) return;
        const selected = item.getAttribute("aria-selected") === "true" ||
          item.classList.contains("is-selected");
        setBooleanAttribute(item, "aria-selected", selected);
        item.classList.toggle("is-selected", selected);
      },
    );
    syncRovingTabIndex(root, "[data-adlaire-multi-select-option]");
    updateMultiSelectOutput(root);
  }

  function updateMultiSelectOutput(root: Element): void {
    const selector = root.getAttribute("data-adlaire-multi-select-output");
    const output = safeDocumentQuery(selector);
    if (!output) return;

    const selected = safeScopedQueryAll(
      root,
      "[data-adlaire-multi-select-option][aria-selected='true']",
    )
      .filter((item) => item.closest("[data-adlaire-multi-select]") === root)
      .map((item) =>
        item.getAttribute("data-adlaire-multi-select-option") ??
          item.textContent?.trim() ?? ""
      )
      .filter((value) => value !== "");
    syncStatusTarget(output);
    output.textContent = selected.length > 0
      ? selected.join(", ")
      : root.getAttribute("data-adlaire-multi-select-empty") ??
        "No options selected";
  }

  function selectSegmentedOption(option: Element): void {
    const root = option.closest("[data-adlaire-segmented-control]");
    if (!root) return;

    const value = option.getAttribute("data-adlaire-segmented-option") ??
      option.textContent?.trim() ?? "";
    safeScopedQueryAll(root, "[data-adlaire-segmented-option]").forEach(
      (item) => {
        if (item.closest("[data-adlaire-segmented-control]") !== root) return;
        const selected = item === option;
        setBooleanAttribute(item, "aria-pressed", selected);
        item.removeAttribute("aria-selected");
        item.setAttribute("tabindex", selected ? "0" : "-1");
        item.classList.toggle("is-selected", selected);
      },
    );

    const output = safeDocumentQuery(
      root.getAttribute("data-adlaire-segmented-output"),
    );
    if (output && value) output.textContent = value;
  }

  function syncCardEntry(root: Element) {
    const all = safeScopedQueryAll(root, "[data-adlaire-radio-card]").filter(
      (el) => el.closest("[data-adlaire-radio-card-group]") === root,
    );
    const available = all.filter(isAvailableItem);
    const first =
      available.find((el) =>
        el.getAttribute("aria-checked") === "true" ||
        el.classList.contains("is-selected")
      ) ?? available[0];
    for (const el of all) el.tabIndex = el === first ? 0 : -1;
  }

  function selectRadioCard(card: Element): void {
    const root = card.closest("[data-adlaire-radio-card-group]");
    if (!root) return;

    const value = card.getAttribute("data-adlaire-radio-card") ??
      card.textContent?.trim() ?? "";
    safeScopedQueryAll(root, "[data-adlaire-radio-card]").forEach((item) => {
      if (item.closest("[data-adlaire-radio-card-group]") !== root) return;
      const selected = item === card;
      setBooleanAttribute(item, "aria-checked", selected);
      item.setAttribute("tabindex", selected ? "0" : "-1");
      item.classList.toggle("is-selected", selected);
    });

    const output = safeDocumentQuery(
      root.getAttribute("data-adlaire-radio-card-output"),
    );
    if (output && value) output.textContent = value;
  }

  function toggleSwitchItem(item: Element): void {
    const root = item.closest("[data-adlaire-switch-group]");
    const active = item.getAttribute("aria-checked") !== "true";
    setSwitchItemState(item, active);
    updateSwitchGroupOutput(root);
  }

  function setSwitchItemState(item: Element, active: boolean): void {
    item.setAttribute("role", "switch");
    item.removeAttribute("aria-pressed");
    setBooleanAttribute(item, "aria-checked", active);
    item.classList.toggle("is-selected", active);
  }

  function updateSwitchGroupOutput(root: Element | null): void {
    if (!root) return;

    const output = safeDocumentQuery(
      root.getAttribute("data-adlaire-switch-output"),
    );
    if (!output) return;

    const activeItems = safeScopedQueryAll(
      root,
      "[data-adlaire-switch-item][aria-checked='true']",
    ).filter((item) => item.closest("[data-adlaire-switch-group]") === root)
      .map((item) =>
        item.getAttribute("data-adlaire-switch-item") ??
          item.textContent?.trim() ?? ""
      )
      .filter((value) => value !== "");
    syncStatusTarget(output);
    output.textContent = activeItems.length > 0
      ? activeItems.join(", ")
      : root.getAttribute("data-adlaire-switch-empty") ?? "None";
  }

  function syncRangeInput(input: HTMLInputElement): void {
    const min = finiteNumber(input.min, 0);
    const max = finiteNumber(input.max, 100);
    const value = Math.max(min, Math.min(max, finiteNumber(input.value, min)));
    const scale = Number.isFinite(max - min) ? 1 : 2;
    const denominator = max > min ? max / scale - min / scale : 1;
    const percent = Math.max(
      0,
      Math.min(100, ((value / scale - min / scale) / denominator) * 100),
    );
    const root = input.closest<HTMLElement>(
      "[data-adlaire-range], .adlaire-range-field",
    );
    if (String(value) !== input.value && !input.matches(":focus")) {
      input.value = String(value);
    }
    input.setAttribute("data-adlaire-range-value", String(value));
    input.setAttribute("aria-valuenow", String(value));
    input.setAttribute("aria-valuetext", formatRangeValue(input, value));
    if (root) root.style.setProperty("--adlaire-range-value", `${percent}%`);
    setOptionalText(
      safeDocumentQuery(input.getAttribute("data-adlaire-range-output")),
      formatRangeValue(input, value),
    );
  }

  function formatRangeValue(input: HTMLInputElement, value: number): string {
    const prefix = input.getAttribute("data-adlaire-range-prefix") ?? "";
    const suffix = input.getAttribute("data-adlaire-range-suffix") ?? "";
    return `${prefix}${Number.isFinite(value) ? value : input.value}${suffix}`;
  }

  function applyStepperAction(trigger: Element): void {
    const root = trigger.closest(
      "[data-adlaire-stepper], .adlaire-stepper-control, .adlaire-stepper",
    );
    const action = trigger.getAttribute("data-adlaire-stepper-action");
    if (action !== "increment" && action !== "decrement") return;
    const input = owned(
      root,
      trigger.getAttribute("data-adlaire-stepper-input") ??
        "input[type='number']",
      "[data-adlaire-stepper], .adlaire-stepper-control, .adlaire-stepper",
    );
    if (
      !(input instanceof HTMLInputElement) || input.type !== "number" ||
      !sameOwner(trigger, input) ||
      isDisabledInteraction(input) ||
      input.readOnly
    ) return;

    const min = input.min === ""
      ? Number.NEGATIVE_INFINITY
      : finiteNumber(input.min, Number.NEGATIVE_INFINITY);
    const max = input.max === ""
      ? Number.POSITIVE_INFINITY
      : finiteNumber(input.max, Number.POSITIVE_INFINITY);
    if (min > max) return;
    const previous = input.value;
    const decrement =
      trigger.getAttribute("data-adlaire-stepper-action") === "decrement";
    if (input.step.toLowerCase() === "any") {
      const current = input.valueAsNumber;
      input.valueAsNumber = Math.min(
        max,
        Math.max(
          min,
          (Number.isFinite(current) ? current : 0) + (decrement ? -1 : 1),
        ),
      );
    } else if (decrement) input.stepDown();
    else input.stepUp();
    if (previous === input.value) return;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function syncStepperOutput(
    input: HTMLInputElement,
    root: Element | null,
  ): void {
    const output =
      safeDocumentQuery(input.getAttribute("data-adlaire-stepper-output")) ??
        owned(
          root,
          "[data-adlaire-stepper-output]",
          "[data-adlaire-stepper], .adlaire-stepper-control, .adlaire-stepper",
        );
    for (const name of ["aria-valuenow", "aria-valuetext"]) {
      if (input.value === "") input.removeAttribute(name);
      else input.setAttribute(name, input.value);
    }
    syncStatusTarget(output);
    setOptionalText(output, input.value);
  }

  const tokenRootSelector =
    "[data-adlaire-token-input]:not([data-adlaire-token-add]), .adlaire-token-input";

  function tokenPairs(root: Element) {
    const local = (selector: string) =>
      safeScopedQueryAll(root, selector)
        .filter((item) => item.closest(tokenRootSelector) === root);
    const buttons = local("[data-adlaire-token-add]");
    if (!buttons.length && !local(".adlaire-token-list").length) {
      const fields = local('input:not([type="hidden"])').filter((field) =>
        !field.closest(".adlaire-token") &&
        (!(field instanceof HTMLInputElement) || !field.form ||
          !root.closest("form") || field.form === root.closest("form"))
      );
      if (fields.length === 1 && fields[0] instanceof HTMLInputElement) {
        return [{
          list: root,
          input: fields[0],
          triggers: new Set<HTMLElement | null>(),
        }];
      }
    }
    const pairs = new Map<Element, Set<HTMLInputElement>>();
    const sources = new Map<Element, Set<HTMLElement | null>>();
    for (const add of buttons.length ? buttons : [null]) {
      const fields = local(
        add?.getAttribute("data-adlaire-token-input") ??
          'input:not([type="hidden"])',
      ).filter((item): item is HTMLInputElement =>
        item instanceof HTMLInputElement && item.type !== "hidden" &&
        item.closest(".adlaire-token-list")?.closest(tokenRootSelector) !== root
      );
      const lists = local(
        add?.getAttribute("data-adlaire-token-list") ?? ".adlaire-token-list",
      );
      if (fields.length !== 1 || lists.length !== 1) continue;
      const [list] = lists;
      const inputs = pairs.get(list) ?? new Set<HTMLInputElement>();
      inputs.add(fields[0]);
      pairs.set(list, inputs);
      const triggers = sources.get(list) ?? new Set<HTMLElement | null>();
      triggers.add(add);
      sources.set(list, triggers);
    }
    return Array.from(pairs).filter(([, inputs]) => inputs.size === 1)
      .map(([list, inputs]) => ({
        list,
        input: Array.from(inputs)[0],
        triggers: sources.get(list)!,
      }));
  }

  function addTokenFromTrigger(trigger: Element): void {
    const root = trigger.closest(tokenRootSelector);
    if (!root) return;
    const match = tokenPairs(root).find(({ triggers }) =>
      trigger instanceof HTMLElement && triggers.has(trigger)
    );
    if (!match) return;
    const { input, list } = match;
    const value = input?.value.trim() ?? "";
    if (
      !root || !input || !list || !sameOwner(trigger, input) ||
      isDisabledInteraction(input) ||
      input.readOnly ||
      value === ""
    ) return;
    const duplicate = safeScopedQueryAll(
      list,
      "[data-adlaire-token-remove], .adlaire-token",
    )
      .find((item) =>
        item.closest(tokenRootSelector) === root &&
        normalize(
            item.getAttribute("data-adlaire-token-remove") ?? item.textContent,
          ) === normalize(value)
      );
    if (duplicate instanceof HTMLElement) {
      duplicate.focus();
      updateTokenCount(root);
      return;
    }

    rememberTokens(list);
    const token = document.createElement("button");
    token.type = "button";
    token.className = "adlaire-token";
    token.setAttribute("data-adlaire-token-remove", value);
    token.setAttribute("aria-label", `Remove ${value}`);
    token.textContent = value;
    addedTokens.set(token, list);
    list.appendChild(token);
    input.value = "";
    updateTokenCount(root);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.focus();
  }

  function removeToken(trigger: Element): void {
    const root = trigger.closest(tokenRootSelector);
    if (!root) return;
    const matches = tokenPairs(root).filter(({ list }) =>
      list.contains(trigger)
    );
    if (matches.length !== 1) return;
    const { input: field, list } = matches[0];
    if (isDisabledInteraction(field) || field.readOnly) return;
    const removable = trigger.matches(".adlaire-token")
      ? trigger
      : trigger.closest(".adlaire-token") ?? trigger;
    if (removable === list || !list.contains(removable)) return;
    if (
      !sameOwner(trigger, field) ||
      removable.querySelector(
        "input,select,textarea,[form]," + tokenRootSelector,
      )
    ) return;
    rememberTokens(list);
    removedTokens.set(removable, list);
    const nextFocus = removable.nextElementSibling ??
      removable.previousElementSibling ?? field;
    removable.remove();
    updateTokenCount(root);
    if (field) {
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (nextFocus instanceof HTMLElement) nextFocus.focus();
  }

  function updateTokenCount(root: Element | null): void {
    if (!root) return;
    const count = new Set(
      safeScopedQueryAll(root, "[data-adlaire-token-remove], .adlaire-token")
        .filter((el) => el.closest(tokenRootSelector) === root)
        .map((el) => el.closest(".adlaire-token") ?? el),
    ).size;
    root.setAttribute("data-adlaire-token-count-value", String(count));
    setOptionalText(
      safeDocumentQuery(root.getAttribute("data-adlaire-token-count")),
      String(count),
    );
  }

  function syncCharacterCount(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
    markInteraction: boolean,
  ): void {
    if (markInteraction) markFieldInteraction(field);
    const output = safeDocumentQuery(
      field.getAttribute("data-adlaire-character-count"),
    );
    const limit =
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
        ? field.maxLength
        : -1;
    const length = field.value.length;
    const value = limit >= 0 ? `${length}/${limit}` : String(length);
    syncStatusTarget(output);
    setOptionalText(output, value);
  }

  function updateCharacterCount(
    field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): void {
    syncCharacterCount(field, true);
  }

  function reflectDatePresets(root: Element) {
    for (
      const preset of safeScopedQueryAll(root, "[data-adlaire-date-preset]")
    ) {
      if (preset.closest("[data-adlaire-date-picker]") !== root) continue;
      const fields = presetFields(preset, root);
      const selected = !!fields &&
        fields.every(({ input, value }) => input.value === value);
      if (
        preset.getAttribute("aria-pressed") !== booleanState(selected)
      ) setBooleanAttribute(preset, "aria-pressed", selected);
      preset.classList.toggle("is-selected", selected);
    }
  }

  function presetFields(preset: Element, root: Element) {
    const fields: { input: HTMLInputElement; value: string; time: number }[] =
      [];
    for (const side of ["start", "end"]) {
      const name = "data-adlaire-date-" + side;
      const selector = preset.getAttribute(name);
      const value = preset.getAttribute(name + "-value");
      if (!selector && value === null) continue;
      const matches: Element[] = safeScopedQueryAll(root, selector).filter(
        (item) => item.closest("[data-adlaire-date-picker]") === root,
      );
      const input: Element = matches[0];
      if (
        matches.length !== 1 || !(input instanceof HTMLInputElement) ||
        input.type !== "date" || !sameOwner(preset, input) ||
        input.closest("[data-adlaire-date-picker]") !== root ||
        isDisabledInteraction(input) ||
        input.readOnly || !value
      ) return;
      const check = input.cloneNode() as HTMLInputElement;
      check.value = value;
      if (check.value !== value || !check.validity.valid) return;
      if (!Number.isFinite(check.valueAsNumber)) return;
      fields.push({ input, value, time: check.valueAsNumber });
    }
    if (
      fields.length !== 2 ||
      fields[0].input === fields[1].input ||
      fields[0].input.form !== fields[1].input.form ||
      fields[0].time > fields[1].time
    ) return;
    return fields;
  }
  function applyDatePreset(preset: Element) {
    const root = preset.closest("[data-adlaire-date-picker]");
    if (!root) return;
    const fields = presetFields(preset, root);
    if (!fields) return;
    const changes = fields.filter(({ input, value }) => input.value !== value);
    for (const { input, value } of changes) input.value = value;
    safeScopedQueryAll(root, "[data-adlaire-date-preset]").forEach((item) => {
      if (item.closest("[data-adlaire-date-picker]") !== root) return;
      const selected = item === preset;
      setBooleanAttribute(item, "aria-pressed", selected);
      item.classList.toggle("is-selected", selected);
    });
    for (const { input } of changes) {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  function rememberState(el: Element) {
    if (!initialState.has(el)) {
      initialState.set(
        el,
        {
          selected: el.classList.contains("is-selected"),
          attributes: new Map(
            [
              "aria-pressed",
              "aria-checked",
              "aria-selected",
              "tabindex",
            ].map((name) => [name, el.getAttribute(name)]),
          ),
        },
      );
    }
  }

  function initializeFormState(scope: ParentNode = document): void {
    safeScopedQueryAll(scope, stateSelector).forEach(rememberState);
    safeScopedQueryAll(scope, ".adlaire-token-list").forEach(rememberTokens);
    safeScopedQueryAll(scope, "[data-adlaire-filter]").forEach((root) => {
      const selected = safeScopedQuery(
        root,
        "[data-adlaire-filter-chip][aria-pressed='true'], [data-adlaire-filter-chip].is-selected",
      );
      syncFilterChipState(root, selected);
      applyFilter(root);
    });
    safeScopedQueryAll(scope, "[data-adlaire-multi-select]").forEach(
      syncMultiSelectState,
    );
    safeScopedQueryAll(scope, "[data-adlaire-segmented-control]").forEach(
      (root) => {
        const selected = safeScopedQueryAll(
          root,
          "[data-adlaire-segmented-option][aria-pressed='true'], [data-adlaire-segmented-option][aria-selected='true'], [data-adlaire-segmented-option].is-selected",
        ).find((item) =>
          item.closest("[data-adlaire-segmented-control]") === root
        );
        if (selected) selectSegmentedOption(selected);
      },
    );
    safeScopedQueryAll(scope, "[data-adlaire-radio-card-group]").forEach(
      (root) => {
        const selected = safeScopedQueryAll(
          root,
          "[data-adlaire-radio-card][aria-checked='true'], [data-adlaire-radio-card].is-selected",
        ).find((item) =>
          item.closest("[data-adlaire-radio-card-group]") === root
        );
        if (selected) selectRadioCard(selected);
        syncCardEntry(root);
      },
    );
    safeScopedQueryAll(scope, "[data-adlaire-switch-group]").forEach(
      (root) => {
        safeScopedQueryAll(root, "[data-adlaire-switch-item]").forEach(
          (item) => {
            if (
              item.closest("[data-adlaire-switch-group]") !== root ||
              (scope instanceof HTMLFormElement &&
                item instanceof HTMLButtonElement && item.form !== scope)
            ) return;
            setSwitchItemState(
              item,
              item.getAttribute("aria-checked") === "true" ||
                item.getAttribute("aria-pressed") === "true" ||
                item.classList.contains("is-selected"),
            );
          },
        );
        updateSwitchGroupOutput(root);
      },
    );
    if (scope !== document) return;
    safeScopedQueryAll(scope, tokenRootSelector).forEach(updateTokenCount);
    safeScopedQueryAll(scope, "input,textarea,select").filter(isSupportedField)
      .forEach(initializeField);
  }

  function initializeField(
    field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  ) {
    if (field.hasAttribute("data-adlaire-character-count")) {
      syncCharacterCount(field, false);
    }
    if (field instanceof HTMLInputElement) {
      if (field.hasAttribute("data-adlaire-file-input")) updateFileInput(field);
      if (field.hasAttribute("data-adlaire-combobox-input")) {
        editingQuery.delete(field);
        committedValues.delete(field);
        committedOptions.delete(field);
        syncComboboxState(field, false);
      }
      if (field.hasAttribute("data-adlaire-toggle-input")) {
        syncToggleInput(field);
      }
      if (field.hasAttribute("data-adlaire-range-input")) syncRangeInput(field);
      if (field.type === "number") {
        const stepper = field.closest(
          "[data-adlaire-stepper], .adlaire-stepper-control, .adlaire-stepper",
        );
        if (stepper) syncStepperOutput(field, stepper);
      }
    }
    syncFieldGroup(field, false);
  }

  initializeFormState();
})();
