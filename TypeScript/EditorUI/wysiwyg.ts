/// <reference lib="dom" />
import {
  eventSourceElement,
  isDisabledInteraction,
  isNativeInteractive,
  safeDocumentQuery,
  safeScopedQuery,
  safeScopedQueryAll,
  setBooleanAttribute,
  setOpenState,
} from "../UI/dom.ts";
/* Adlaire-Design WYSIWYG editor interactions */
(() => {
  "use strict";

  function isWysiwygDisabled(target: Element): boolean {
    const root = editorRoot(target);
    return Boolean(
      root &&
        (isDisabledInteraction(root) ||
          root.matches(
            ".adlaire-wysiwyg-readonly,.adlaire-wysiwyg-locked,.adlaire-wysiwyg-disabled",
          ) || root.getAttribute("aria-readonly") === "true" ||
          root.getAttribute("aria-busy") === "true"),
    );
  }

  interface WysiwygClickBinding {
    readonly selector: string;
    readonly handle: (trigger: Element) => void;
  }

  function hookSelector(attribute: string): string {
    return `[${attribute}]`;
  }

  function wysiwygClickBinding(
    attribute: string,
    handle: (trigger: Element) => void,
  ): WysiwygClickBinding {
    return {
      selector: hookSelector(attribute),
      handle,
    };
  }

  function closestBoundTrigger<T extends { readonly selector: string }>(
    source: Element | null,
    bindings: readonly T[],
  ): [Element, T] | null {
    if (!source) return null;
    const trigger = source.closest(bindings.map((b) => b.selector).join(","));
    if (
      !trigger || editorRoot(trigger) !== editorRoot(source) ||
      trigger.matches(".adlaire-wysiwyg") ||
      isDisabledInteraction(trigger) || isWysiwygDisabled(trigger)
    ) return null;
    const binding = bindings.find((b) => trigger.matches(b.selector));
    return binding ? [trigger, binding] : null;
  }

  function editorRoot(element: Element): Element | null {
    return element.closest(".adlaire-wysiwyg");
  }

  function editorItems(root: Element | null, selector: string) {
    return safeScopedQueryAll(root, selector).filter((item) =>
      root && editorRoot(item) === editorRoot(root)
    );
  }
  function editingText(source: Element | null) {
    return source?.closest("input,textarea,select") ||
      (source instanceof HTMLElement
        ? source.isContentEditable
        : source?.parentElement?.isContentEditable);
  }

  function setMode(root: Element, mode: string): void {
    root.setAttribute("data-adlaire-wysiwyg-mode", mode);
    editorItems(root, "[data-adlaire-wysiwyg-mode]").forEach(
      (trigger) => {
        const selected =
          trigger.getAttribute("data-adlaire-wysiwyg-mode") === mode;
        setBooleanAttribute(trigger, "aria-pressed", selected);
        if (trigger instanceof HTMLElement) {
          trigger.setAttribute("tabindex", selected ? "0" : "-1");
        }
        trigger.classList.toggle("is-selected", selected);
      },
    );
  }

  function targetFor(trigger: Element): Element | null {
    const selector = trigger.getAttribute("data-adlaire-wysiwyg-target") ??
      trigger.getAttribute("aria-controls");
    if (!selector) return null;
    const root = editorRoot(trigger);
    const id = document.getElementById(
      selector.startsWith("#") ? selector.slice(1) : selector,
    );
    if (id && editorRoot(id) === root) return id;
    if (root) return editorItems(root, selector)[0] ?? null;
    return safeDocumentQuery(selector);
  }

  const wysiwygPrimaryClickBindings: readonly WysiwygClickBinding[] = [
    wysiwygClickBinding("data-adlaire-wysiwyg-mode", selectMode),
    wysiwygClickBinding("data-adlaire-wysiwyg-toggle", togglePanel),
    wysiwygClickBinding(
      "data-adlaire-wysiwyg-toolbar-group",
      selectToolbarGroup,
    ),
  ] as const;

  const wysiwygSelectionClickBindings: readonly WysiwygClickBinding[] = [
    wysiwygClickBinding("data-adlaire-wysiwyg-select", selectBlock),
    wysiwygClickBinding("data-adlaire-wysiwyg-slash-item", selectMenuItem),
    wysiwygClickBinding("data-adlaire-wysiwyg-suggestion", selectSuggestion),
  ] as const;

  function handleFirstWysiwygClick(
    source: Element | null,
    bindings: readonly WysiwygClickBinding[],
  ): boolean {
    const match = closestBoundTrigger(source, bindings);
    if (!match) return false;
    const [trigger, binding] = match;
    binding.handle(trigger);
    return true;
  }

  document.addEventListener("click", (event) => {
    const target = eventSourceElement(event);
    if (editingText(target)) return;
    if (handleFirstWysiwygClick(target, wysiwygPrimaryClickBindings)) return;
    handleFirstWysiwygClick(target, wysiwygSelectionClickBindings);
  });

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (closeWysiwygSurface(event)) return;
    const source = eventSourceElement(event);
    if (
      source &&
      (isWysiwygDisabled(source) ||
        editingText(source))
    ) return;
    if (moveCompositeSelection(event)) return;
    moveWysiwygControlSelection(event);
  });

  function selectMode(modeTrigger: Element): void {
    const root = editorRoot(modeTrigger);
    const mode = modeTrigger.getAttribute("data-adlaire-wysiwyg-mode");
    if (root && mode) setMode(root, mode);
  }

  function togglePanel(toggle: Element): void {
    const panel = targetFor(toggle);
    if (!panel || editorRoot(toggle) !== editorRoot(panel)) return;

    setPanelState(
      toggle,
      panel,
      (panel as HTMLElement).hidden ||
        panel.getAttribute("aria-hidden") === "true",
    );
  }

  function setPanelState(toggle: Element, panel: Element, open: boolean): void {
    const root = editorRoot(toggle);
    const controls = root
      ? editorItems(root, "[data-adlaire-wysiwyg-toggle]")
      : [toggle];
    for (const button of controls) {
      if (targetFor(button) !== panel) continue;
      setBooleanAttribute(button, "aria-expanded", open);
      button.classList.toggle("is-selected", open);
    }
    setOpenState(panel as HTMLElement, open);
    setBooleanAttribute(panel, "aria-hidden", !open);
    panel.setAttribute(
      "data-adlaire-disclosure-state",
      open ? "open" : "closed",
    );
  }

  function closeWysiwygSurface(event: KeyboardEvent): boolean {
    if (event.key !== "Escape") return false;
    const source = eventSourceElement(event);
    const root = source ? editorRoot(source) : null;
    if (!root) return false;
    const toggles = editorItems(
      root,
      "[data-adlaire-wysiwyg-toggle][aria-expanded='true']",
    ).filter((toggle) => editorRoot(toggle) === root && targetFor(toggle));
    const active = toggles.findLast((toggle) =>
      toggle === source || targetFor(toggle)?.contains(source)
    );
    const panels = editorItems(
      root,
      ".adlaire-wysiwyg-mobile-sheet, .adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel",
    ).filter((panel) => editorRoot(panel) === root && !panel.hidden);
    const focusedPanel = panels.findLast((panel) => panel.contains(source));
    const toggle = active ?? (!focusedPanel ? toggles.at(-1) : undefined);
    const panel = toggle ? targetFor(toggle) : focusedPanel ?? panels.at(-1);
    if (!panel) return false;
    event.preventDefault();
    if (toggle) {
      setPanelState(toggle, panel, false);
      toggle.focus();
    } else {
      setOpenState(panel as HTMLElement, false);
      setBooleanAttribute(panel, "aria-hidden", true);
      if (focusedPanel) {
        safeScopedQuery(
          root,
          "[data-adlaire-wysiwyg-toggle]:not([disabled]), [contenteditable=true]",
        )?.focus();
      }
    }
    return true;
  }

  function selectToolbarGroup(trigger: Element): void {
    const root = trigger.closest(".adlaire-wysiwyg-toolbar") ??
      editorRoot(trigger);
    if (!root) return;
    const group = trigger.getAttribute("data-adlaire-wysiwyg-toolbar-group") ??
      "";
    editorItems(root, "[data-adlaire-wysiwyg-toolbar-group]").forEach(
      (item) => {
        const selected = item === trigger;
        setBooleanAttribute(item, "aria-pressed", selected);
        item.setAttribute("tabindex", selected ? "0" : "-1");
        item.classList.toggle("is-selected", selected);
      },
    );
    root.setAttribute("data-adlaire-toolbar-group", group);
  }

  function selectBlock(selectable: Element): void {
    const root = editorRoot(selectable);
    if (!root) return;

    editorItems(
      root,
      "[data-adlaire-wysiwyg-select], .adlaire-wysiwyg-block-selected",
    ).forEach((item) => {
      const selected = item === selectable;
      item.classList.toggle("adlaire-wysiwyg-block-selected", selected);
      setBooleanAttribute(item, "aria-selected", selected);
      if (item instanceof HTMLElement) {
        item.setAttribute("tabindex", selected ? "0" : "-1");
      }
    });
  }

  function selectMenuItem(item: Element): void {
    selectCompositeItem(
      item,
      ".adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-mobile-sheet",
      "[data-adlaire-wysiwyg-slash-item], .adlaire-wysiwyg-slash-item",
    );
  }

  function selectSuggestion(item: Element): void {
    selectCompositeItem(
      item,
      ".adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel",
      "[data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion",
    );
  }

  function selectCompositeItem(
    item: Element,
    rootSelector: string,
    itemSelector: string,
    focusSelected = true,
  ): void {
    const root = item.closest(rootSelector) ?? editorRoot(item);
    if (!root) return;
    editorItems(root, itemSelector).forEach((option) => {
      const selected = option === item;
      setBooleanAttribute(option, "aria-selected", selected);
      option.setAttribute("tabindex", selected ? "0" : "-1");
      option.classList.toggle("is-selected", selected);
      if (focusSelected && selected && option instanceof HTMLElement) {
        option.focus();
      }
    });
  }

  function moveCompositeSelection(event: KeyboardEvent): boolean {
    const source = eventSourceElement(event);
    const item = source?.closest(
      "[data-adlaire-wysiwyg-slash-item], [data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-slash-item, .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion",
    );
    if (!(item instanceof HTMLElement)) return false;

    const root = item.closest(
      ".adlaire-wysiwyg-mobile-sheet, .adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel",
    );
    if (!root) return false;
    const items = editorItems(
      root,
      "[data-adlaire-wysiwyg-slash-item], [data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-slash-item, .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion",
    )
      .filter((option) => !option.hidden && !isDisabledInteraction(option));
    const current = items.indexOf(item);
    if (current < 0) return false;

    let next = current;
    if (event.key === "ArrowDown") {
      next = current >= items.length - 1 ? 0 : current + 1;
    }
    if (event.key === "ArrowUp") {
      next = current <= 0 ? items.length - 1 : current - 1;
    }
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = items.length - 1;
    if (event.key === "Enter" || event.key === " ") {
      if (isNativeInteractive(item)) return false;
      event.preventDefault();
      item.click();
      return true;
    }
    if (next === current) return false;
    event.preventDefault();
    selectCompositeItem(
      items[next],
      ".adlaire-wysiwyg-mobile-sheet, .adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel",
      "[data-adlaire-wysiwyg-slash-item], [data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-slash-item, .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion",
    );
    return true;
  }

  function moveWysiwygControlSelection(event: KeyboardEvent): boolean {
    const source = eventSourceElement(event);
    const item = source?.closest(
      "[data-adlaire-wysiwyg-mode], [data-adlaire-wysiwyg-toolbar-group], [data-adlaire-wysiwyg-select]",
    );
    if (
      !(item instanceof HTMLElement) || item.matches(".adlaire-wysiwyg") ||
      isDisabledInteraction(item) ||
      isWysiwygDisabled(item)
    ) return false;
    if (event.key === "Enter" || event.key === " ") {
      if (isNativeInteractive(item)) return false;
      event.preventDefault();
      item.click();
      return true;
    }
    if (
      event.key !== "ArrowLeft" && event.key !== "ArrowRight" &&
      event.key !== "ArrowUp" && event.key !== "ArrowDown" &&
      event.key !== "Home" && event.key !== "End"
    ) return false;

    const selector = item.hasAttribute("data-adlaire-wysiwyg-mode")
      ? "[data-adlaire-wysiwyg-mode]"
      : item.hasAttribute("data-adlaire-wysiwyg-toolbar-group")
      ? "[data-adlaire-wysiwyg-toolbar-group]"
      : "[data-adlaire-wysiwyg-select]";
    const root = item.closest(".adlaire-wysiwyg-toolbar") ?? editorRoot(item);
    const items = editorItems(root, selector).filter((option) =>
      !option.hidden && !isDisabledInteraction(option)
    );
    const current = items.indexOf(item);
    if (current < 0) return false;

    let next = current;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = items.length - 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = current <= 0 ? items.length - 1 : current - 1;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = current >= items.length - 1 ? 0 : current + 1;
    }
    const target = items[next];
    if (!target) return false;

    event.preventDefault();
    if (target.hasAttribute("data-adlaire-wysiwyg-mode")) selectMode(target);
    if (target.hasAttribute("data-adlaire-wysiwyg-toolbar-group")) {
      selectToolbarGroup(target);
    }
    if (target.hasAttribute("data-adlaire-wysiwyg-select")) selectBlock(target);
    target.focus();
    return true;
  }

  function initializeCompositeState(
    rootSelector: string,
    itemSelector: string,
  ): void {
    safeScopedQueryAll(document, rootSelector).forEach((root) => {
      const items = editorItems(root, itemSelector).filter((item) =>
        !item.hidden && !isDisabledInteraction(item)
      );
      const selected = items.find((item) =>
        item.getAttribute("aria-selected") === "true" ||
        item.classList.contains("is-selected")
      ) ?? items[0];
      if (selected) {
        selectCompositeItem(selected, rootSelector, itemSelector, false);
      }
    });
  }

  function initializeWysiwygState(): void {
    safeScopedQueryAll(document, ".adlaire-wysiwyg").forEach((root) => {
      if (root.matches(".adlaire-wysiwyg-readonly,.adlaire-wysiwyg-locked")) {
        setBooleanAttribute(root, "aria-readonly", true);
      }
      const mode = root.getAttribute("data-adlaire-wysiwyg-mode");
      if (mode) setMode(root, mode);

      const selectedToolbarGroup = editorItems(
        root,
        "[data-adlaire-wysiwyg-toolbar-group]",
      )
        .find((item) =>
          item.getAttribute("aria-pressed") === "true" ||
          item.classList.contains("is-selected")
        );
      if (selectedToolbarGroup) selectToolbarGroup(selectedToolbarGroup);

      const selectedBlock = editorItems(
        root,
        "[data-adlaire-wysiwyg-select][aria-selected='true'], .adlaire-wysiwyg-block-selected",
      )[0];
      if (selectedBlock) selectBlock(selectedBlock);
    });
  }

  initializeWysiwygState();
  initializeCompositeState(
    ".adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-mobile-sheet",
    "[data-adlaire-wysiwyg-slash-item], .adlaire-wysiwyg-slash-item",
  );
  initializeCompositeState(
    ".adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel",
    "[data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion",
  );
  safeScopedQueryAll(document, "[data-adlaire-wysiwyg-toggle][aria-expanded]")
    .forEach((toggle) => {
      const panel = targetFor(toggle);
      if (panel && editorRoot(toggle) === editorRoot(panel)) {
        setPanelState(
          toggle,
          panel,
          toggle.getAttribute("aria-expanded") === "true",
        );
      }
    });
})();
