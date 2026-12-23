/// <reference lib="dom" />
import {
  booleanState,
  closestBoundTrigger,
  controlledTarget,
  eventSourceElement,
  isAvailableItem,
  isDisabledInteraction,
  isNativeInteractive,
  isRenderedItem,
  logicalSpan,
  safeDocumentQuery,
  safeDocumentQueryAll,
  safeScopedQuery,
  safeScopedQueryAll,
  setBooleanAttribute,
  setOpenState,
  setOptionalText,
  writeClipboardText,
} from "./dom.ts";
/* Adlaire-Design component interactions */
(() => {
  "use strict";

  const openers = new WeakMap<Element, HTMLElement>();
  let surfaces: HTMLElement[] = [];
  function restoreFocus(target: Element) {
    surfaces = surfaces.filter((item) => item !== target && item.isConnected);
    const opener = openers.get(target);
    if (opener?.isConnected && isAvailableItem(opener)) opener.focus();
    openers.delete(target);
  }
  const overlaySelector =
    ".adlaire-modal, .adlaire-dialog, .adlaire-drawer, .adlaire-bottom-sheet, .adlaire-confirm-dialog, .adlaire-notice-dialog";
  const openOverlaySelector = overlaySelector.split(", ").map((x) =>
    x + ".is-open:not([hidden]):not([aria-modal=false])"
  ).join(", ");
  const background = new Set<HTMLElement>();
  const layers = new Map<HTMLElement, string>();
  function visibleModal(el: HTMLElement) {
    return el.matches(openOverlaySelector) && isRenderedItem(el);
  }
  function activeModal() {
    return surfaces.findLast((item) =>
      item.isConnected && visibleModal(item)
    ) ?? safeDocumentQueryAll(openOverlaySelector).filter(visibleModal).at(-1);
  }
  function syncOverlayRootState(): void {
    for (const item of background) item.inert = false;
    background.clear();
    const openOverlays = safeDocumentQueryAll(openOverlaySelector).filter(
      visibleModal,
    );
    for (
      let layer = activeModal();
      layer?.parentElement && layer !== document.body;
      layer = layer.parentElement
    ) {
      for (const sibling of Array.from(layer.parentElement.children)) {
        if (
          sibling !== layer && sibling instanceof HTMLElement &&
          !sibling.inert && !sibling.matches("script,style,link")
        ) {
          background.add(sibling);
          sibling.inert = true;
        }
      }
    }
    const ordered = [
      ...openOverlays.filter((panel) => !surfaces.includes(panel)),
      ...surfaces.filter((panel) => openOverlays.includes(panel)),
    ];
    for (const [panel, z] of layers) {
      if (!ordered.includes(panel)) {
        panel.style.zIndex = z;
        layers.delete(panel);
      }
    }
    const originals = new Map(layers);
    layers.clear();
    ordered.forEach((panel, index) => {
      layers.set(panel, originals.get(panel) ?? panel.style.zIndex);
      const z = "calc(var(--adlaire-layer-modal) + " + index + ")";
      if (panel.style.zIndex !== z) panel.style.zIndex = z;
    });
    const open = openOverlays.length > 0;
    document.documentElement.classList.toggle("adlaire-overlay-open", open);
    document.documentElement.toggleAttribute(
      "data-adlaire-overlay-inert",
      open,
    );
    if (open) {
      document.documentElement.setAttribute(
        "data-adlaire-overlay-depth",
        String(openOverlays.length),
      );
      document.body?.setAttribute("data-adlaire-inert-background", "true");
    } else {
      document.documentElement.removeAttribute("data-adlaire-overlay-depth");
      document.body?.removeAttribute("data-adlaire-inert-background");
    }
  }

  // Reconcile lost surfaces after DOM or responsive visibility changes.
  function reconcileOverlays() {
    if (!layers.size) return;
    const removed = [...layers.keys()].filter((panel) =>
      !panel.isConnected || !visibleModal(panel)
    );
    const top = [...layers.keys()].at(-1);
    syncOverlayRootState();
    for (const panel of removed.reverse()) {
      setOpenState(panel, false);
      setBooleanAttribute(panel, "aria-hidden", true);
      const triggers = new Set(triggersForTarget(panel));
      const opener = openers.get(panel);
      if (opener) triggers.add(opener);
      for (const trigger of triggers) syncOpener(trigger, false);
      surfaces = surfaces.filter((item) => item !== panel);
      if (top && removed.includes(top)) restoreFocus(panel);
      else openers.delete(panel);
    }
    const modal = activeModal();
    if (modal && !modal.contains(document.activeElement)) focusFirst(modal);
  }
  globalThis.addEventListener("resize", reconcileOverlays);
  new MutationObserver((records) => {
    if (
      layers.size && records.some((record) =>
        record.type === "childList" ||
        [...layers.keys()].some((panel) =>
          record.target.contains(panel) && !visibleModal(panel)
        )
      )
    ) reconcileOverlays();
  }).observe(document, {
    childList: true,
    subtree: true,
    attributeFilter: ["hidden", "class", "style", "aria-hidden", "aria-modal"],
  });

  function getTarget(trigger: Element): HTMLElement | null {
    const selector = trigger.getAttribute("data-adlaire-target") ??
      trigger.getAttribute("href");
    if (!selector || !selector.startsWith("#")) return null;
    return document.getElementById(selector.slice(1));
  }

  function queryReferencedTarget(
    trigger: Element,
    attribute: string,
  ): HTMLElement | null {
    if (
      attribute === "data-adlaire-tab" ||
      attribute === "data-adlaire-workspace-tab"
    ) return controlledTarget(trigger, attribute, "data-adlaire-target");
    const selector = trigger.getAttribute(attribute) ??
      trigger.getAttribute("data-adlaire-target") ??
      trigger.getAttribute("aria-controls");
    if (!selector) return null;
    if (selector.startsWith("#")) {
      return document.getElementById(selector.slice(1));
    }
    const byId = document.getElementById(selector);
    if (byId) return byId;
    return safeDocumentQuery(selector);
  }

  function syncOpener(trigger: Element, expanded: boolean) {
    setBooleanAttribute(trigger, "aria-expanded", expanded);
    if (trigger.hasAttribute("aria-pressed")) {
      setBooleanAttribute(trigger, "aria-pressed", expanded);
    }
    trigger.classList.toggle("is-selected", expanded);
  }

  function setExpanded(
    trigger: Element,
    target: HTMLElement | null,
    expanded: boolean,
  ): void {
    syncOpener(trigger, expanded);
    if (!target) return;
    for (const other of triggersForTarget(target)) {
      if (other !== trigger) syncOpener(other, expanded);
    }
    surfaces = surfaces.filter((item) =>
      item !== target && item.isConnected && !item.hidden
    );
    if (expanded && trigger instanceof HTMLElement) {
      openers.set(target, trigger);
      surfaces.push(target);
    }
    setOpenState(target, expanded);
    setBooleanAttribute(target, "aria-hidden", !expanded);
    if (target.matches(overlaySelector)) syncOverlayRootState();
  }

  function markDismissReason(target: Element | null, reason: string): void {
    if (target) target.setAttribute("data-adlaire-dismiss-reason", reason);
  }

  function triggersForTarget(target: Element | null): Element[] {
    if (!target?.id) return [];
    const targetSelector = `#${target.id}`;
    const dataTriggers = safeDocumentQueryAll(
      "[data-adlaire-toggle][data-adlaire-target]",
    )
      .filter((trigger) =>
        trigger.getAttribute("data-adlaire-target") === targetSelector
      );
    const hrefTriggers = safeDocumentQueryAll("[data-adlaire-toggle][href]")
      .filter((trigger) => trigger.getAttribute("href") === targetSelector);
    return dataTriggers.concat(hrefTriggers);
  }

  function getFocusable(target: Element): HTMLElement[] {
    return safeScopedQueryAll(
      target,
      "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
    )
      .filter((item) =>
        item.tabIndex >= 0 && !item.closest(".adlaire-focus-sentry") &&
        isAvailableItem(item)
      );
  }

  function focusFirst(target: HTMLElement): void {
    const first = getFocusable(target)[0];
    if (!first && !target.hasAttribute("tabindex")) {
      target.setAttribute("tabindex", "-1");
    }
    (first ?? target).focus();
  }

  function closeSiblings(trigger: Element, target: HTMLElement | null): void {
    const group = trigger.getAttribute("data-adlaire-group");
    if (!group) return;

    safeDocumentQueryAll("[data-adlaire-toggle][data-adlaire-group]").forEach(
      (item) => {
        if (
          item.getAttribute("data-adlaire-group") !== group ||
          item === trigger || getTarget(item) === target
        ) return;
        setExpanded(item, getTarget(item), false);
      },
    );

    if (target?.getAttribute("role") === "tabpanel") {
      safeDocumentQueryAll('[role="tabpanel"][data-adlaire-group]').forEach(
        (panel) => {
          if (
            panel.getAttribute("data-adlaire-group") !== group ||
            panel === target
          ) return;
          panel.hidden = true;
          panel.classList.remove("is-open");
          panel.setAttribute("aria-hidden", "true");
        },
      );
    }
  }

  interface ComponentClickBinding {
    readonly selector: string;
    readonly preventDefault?: boolean;
    readonly handle: (trigger: Element, event: MouseEvent) => void;
  }

  interface ComponentInputBinding {
    readonly selector: string;
    readonly handle: (trigger: HTMLInputElement) => void;
  }

  interface ComponentKeyBinding {
    readonly key: string;
    readonly handle: (event: KeyboardEvent) => boolean;
  }

  const overlayClickBindings: readonly ComponentClickBinding[] = [
    componentSelectorBinding("[data-adlaire-dismiss]", dismissSurface),
    componentSelectorBinding(
      "[data-adlaire-carousel-action], [data-adlaire-carousel-index]:not([data-adlaire-carousel])",
      moveCarouselFromTrigger,
      true,
    ),
    componentBinding("data-adlaire-toggle", toggleTargetSurface, true),
  ] as const;

  document.addEventListener("click", (event) => {
    const source = eventSourceElement(event);
    handleFirstComponentClick(event, source, overlayClickBindings);
  });

  const componentKeyBindings: readonly ComponentKeyBinding[] = [
    componentKeyBinding("Tab", containActiveOverlayFocus),
    componentKeyBinding("Escape", closeOpenSurfaces),
    componentKeyBinding("Enter", activateKeyboardTrigger),
    componentKeyBinding(" ", activateKeyboardTrigger),
    componentKeyBinding("ArrowLeft", moveTabWithKeyboard),
    componentKeyBinding("ArrowRight", moveTabWithKeyboard),
    componentKeyBinding("Home", moveTabWithKeyboard),
    componentKeyBinding("End", moveTabWithKeyboard),
  ] as const;

  document.addEventListener("keydown", (event) => {
    const source = eventSourceElement(event);
    if (
      event.defaultPrevented || event.isComposing ||
      (event.key === "Escape" &&
        (source?.closest("[data-adlaire-combobox]")?.querySelector(
          "[aria-expanded=true]",
        ) ||
          source?.closest(".adlaire-wysiwyg")?.querySelector(
            "[data-adlaire-wysiwyg-toggle][aria-expanded=true], [data-adlaire-disclosure-state=open], .adlaire-wysiwyg-slash-menu:not([hidden]), .adlaire-wysiwyg-suggestion-card:not([hidden]), .adlaire-wysiwyg-assist-panel:not([hidden]), .adlaire-wysiwyg-mobile-sheet:not([hidden])",
          )))
    ) return;
    if (
      source instanceof HTMLElement &&
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]
        .includes(event.key)
    ) {
      // Leave editor and form options to their own keyboard handlers.
      const listbox = source.matches("[role=option]") &&
        source.closest("[role=listbox]") &&
        (source.matches(
          "[data-adlaire-select], [data-adlaire-record-row-toggle]",
        ) ||
          interactiveChoiceBindings.some(({ selector }) =>
            source.matches(selector)
          ));
      const owner = listbox
        ? "[role=listbox]"
        : "[data-adlaire-select-list], [data-adlaire-saved-view-root], .adlaire-view-preset-switcher, .adlaire-saved-view-bar";
      const list = source.closest(owner);
      const items = safeScopedQueryAll(
        list,
        listbox
          ? "[role=option]"
          : "[data-adlaire-select], [data-adlaire-saved-view-apply], [data-adlaire-saved-view-select]",
      ).filter((item) => item.closest(owner) === list && isAvailableItem(item));
      const index = items.indexOf(source);
      if (index >= 0) {
        event.preventDefault();
        const next = items[
          event.key === "Home"
            ? 0
            : event.key === "End"
            ? items.length - 1
            : (items.length + index +
              (["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 1)) %
              items.length
        ];
        if (list?.getAttribute("aria-multiselectable") === "true") {
          for (const item of items) item.tabIndex = item === next ? 0 : -1;
        } else {
          next.click();
        }
        next.focus();
        return;
      }
    }
    handleFirstComponentKey(event, componentKeyBindings);
  });

  function dismissSurface(dismiss: Element): void {
    const dismissTarget = getTarget(dismiss) ??
      dismiss.closest<HTMLElement>(
        overlaySelector +
          ", .adlaire-popover, .adlaire-dropdown-menu, .adlaire-toast",
      );
    if (dismissTarget) {
      markDismissReason(
        dismissTarget,
        dismiss.getAttribute("data-adlaire-dismiss-reason") ??
          "dismiss-control",
      );
      setOpenState(dismissTarget, false);
      setBooleanAttribute(dismissTarget, "aria-hidden", true);
      triggersForTarget(dismissTarget).forEach((item) =>
        setExpanded(item, dismissTarget, false)
      );
    }
    syncOverlayRootState();
    if (dismissTarget) restoreFocus(dismissTarget);
  }

  function moveCarouselFromTrigger(trigger: Element): void {
    moveCarousel(trigger);
  }

  function toggleTargetSurface(trigger: Element): void {
    const target = getTarget(trigger);
    if (!target) return;

    const isExpanded = trigger.getAttribute("aria-expanded") === "true";

    closeSiblings(trigger, target);
    setExpanded(trigger, target, !isExpanded);
    if (!isExpanded && target.matches(openOverlaySelector)) focusFirst(target);
  }

  function containActiveOverlayFocus(event: KeyboardEvent): boolean {
    const activeOverlay = activeModal();
    if (!activeOverlay) return false;
    containFocus(event, activeOverlay);
    return true;
  }

  function closeOpenSurfaces(event: KeyboardEvent): boolean {
    const open = safeDocumentQueryAll(
      `${openOverlaySelector}, .adlaire-popover.is-open:not([aria-modal=false]), .adlaire-dropdown-menu.is-open, .adlaire-context-menu.is-open, .adlaire-overflow-toolbar-menu.is-open`,
    );
    const target = surfaces.findLast((item) => open.includes(item)) ??
      open.at(-1);
    if (!target) return false;
    event.preventDefault();
    markDismissReason(target, "escape");
    setOpenState(target, false);
    setBooleanAttribute(target, "aria-hidden", true);
    triggersForTarget(target).forEach((trigger) =>
      setExpanded(trigger, target, false)
    );
    const opener = openers.get(target);
    if (opener) {
      setBooleanAttribute(opener, "aria-expanded", false);
      opener.classList.remove("is-selected");
    }
    syncOverlayRootState();
    restoreFocus(target);
    return true;
  }

  function activateKeyboardTrigger(event: KeyboardEvent): boolean {
    const source = eventSourceElement(event);
    if (source && isNativeInteractive(source)) return false;
    const trigger = source?.closest([
      "[data-adlaire-select]",
      "[data-adlaire-tab]",
      "[data-adlaire-workspace-tab]",
      "[data-adlaire-sidebar-toggle]",
      "[data-adlaire-tree-toggle]",
      "[data-adlaire-context-menu]",
      "[data-adlaire-split-button-toggle]",
      "[data-adlaire-overflow-toggle]",
      "[data-adlaire-dock-toggle]",
      "[data-adlaire-folder-toggle]",
      "[data-adlaire-policy-exception-toggle]",
      "[data-adlaire-column-toggle]",
      "[data-adlaire-page-select]",
      "[data-adlaire-saved-view-apply]",
      ...interactiveChoiceBindings.map((binding) => binding.selector),
      ...booleanStateBindings.map((binding) => binding.selector),
      ...currentStepBindings.map((binding) => binding.selector),
    ].join(", "));
    if (
      !(trigger instanceof HTMLElement) || isDisabledInteraction(trigger) ||
      isNativeInteractive(trigger)
    ) return false;
    event.preventDefault();
    trigger.click();
    return true;
  }

  function moveTabWithKeyboard(event: KeyboardEvent): boolean {
    const source = eventSourceElement(event);
    const tab = source?.closest(
      "[data-adlaire-tab], [data-adlaire-workspace-tab]",
    );
    if (!(tab instanceof HTMLElement)) return false;

    const attribute = tab.hasAttribute("data-adlaire-tab")
      ? "data-adlaire-tab"
      : "data-adlaire-workspace-tab";
    const root =
      tab.closest(".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]") ??
        document;
    const group = tab.getAttribute("data-adlaire-group");
    const tabs = safeScopedQueryAll(root, hookSelector(attribute))
      .filter((item) =>
        isAvailableItem(item) && hasTabPanel(item, attribute) &&
        item.getAttribute("data-adlaire-group") === group &&
        (item.closest(
            ".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]",
          ) ?? document) ===
          root
      );
    const currentIndex = tabs.indexOf(tab);
    if (currentIndex < 0) return false;

    let nextIndex = currentIndex;
    if (event.key === "ArrowLeft") {
      nextIndex = currentIndex <= 0 ? tabs.length - 1 : currentIndex - 1;
    }
    if (event.key === "ArrowRight") {
      nextIndex = currentIndex >= tabs.length - 1 ? 0 : currentIndex + 1;
    }
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;

    const next = tabs[nextIndex];
    event.preventDefault();
    next.focus();
    if (attribute === "data-adlaire-tab") {
      selectGenericTab(next);
    } else {
      selectWorkspaceTab(next);
    }
    return true;
  }

  function containFocus(event: KeyboardEvent, target: Element): void {
    const focusable = getFocusable(target);
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!target.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function moveCarousel(control: Element | null): void {
    const root = control?.closest<HTMLElement>("[data-adlaire-carousel]");
    if (!root) return;

    const track = safeScopedQuery(root, ".adlaire-carousel-track");
    const slides = safeScopedQueryAll(root, ".adlaire-carousel-slide");
    if (!track || slides.length === 0) return;

    let current = Number(
      root.getAttribute("data-adlaire-carousel-index") || "0",
    );
    const requested = control?.getAttribute("data-adlaire-carousel-index");
    const action = control?.getAttribute("data-adlaire-carousel-action");
    let next = requested !== null && requested !== undefined
      ? Number(requested)
      : current + (action === "previous" ? -1 : action === "next" ? 1 : 0);
    if (!Number.isSafeInteger(next)) next = 0;
    if (next < 0) next = slides.length - 1;
    if (next >= slides.length) next = 0;
    const moveFocus = slides.some((slide, i) =>
      i !== next && slide.contains(document.activeElement)
    );
    current = next;

    root.setAttribute("data-adlaire-carousel-index", String(current));
    track.style.transform = `translateX(-${current * 100}%)`;
    slides.forEach((slide, index) => {
      const currentSlide = index === current;
      slide.inert = !currentSlide;
      slide.classList.toggle("is-current", currentSlide);
      setBooleanAttribute(slide, "aria-hidden", !currentSlide);
      slide.setAttribute("tabindex", currentSlide ? "0" : "-1");
    });
    if (moveFocus) focusFirst(slides[current]);
    safeScopedQueryAll(root, "[data-adlaire-carousel-index]")
      .filter((indicator) => !indicator.hasAttribute("data-adlaire-carousel"))
      .forEach((indicator, index) => {
        const selected = Number(
          indicator.getAttribute("data-adlaire-carousel-index") ?? index,
        ) === current;
        indicator.classList.toggle("is-selected", selected);
        if (!isNativeInteractive(indicator)) {
          indicator.setAttribute("tabindex", selected ? "0" : "-1");
        }
        if (selected) {
          indicator.setAttribute("aria-current", "true");
        } else {
          indicator.removeAttribute("aria-current");
        }
      });
  }

  interface InteractiveChoiceBinding {
    readonly selector: string;
    readonly rootSelector: string;
    readonly itemSelector: string;
    readonly selectedAttribute: string;
  }

  interface BooleanStateBinding {
    readonly selector: string;
    readonly stateAttribute: string;
  }

  interface CurrentStepBinding {
    readonly selector: string;
    readonly rootSelector: string;
    readonly itemSelector: string;
  }

  function hookSelector(attribute: string): string {
    return `[${attribute}]`;
  }

  function componentSelectorBinding(
    selector: string,
    handle: (trigger: Element, event: MouseEvent) => void,
    preventDefault = false,
  ): ComponentClickBinding {
    return {
      selector,
      preventDefault,
      handle,
    };
  }

  function componentBinding(
    attribute: string,
    handle: (trigger: Element, event: MouseEvent) => void,
    preventDefault = false,
  ): ComponentClickBinding {
    return componentSelectorBinding(
      hookSelector(attribute),
      handle,
      preventDefault,
    );
  }

  function componentInputBinding(
    attribute: string,
    handle: (trigger: HTMLInputElement) => void,
  ): ComponentInputBinding {
    return {
      selector: hookSelector(attribute),
      handle,
    };
  }

  function componentKeyBinding(
    key: string,
    handle: (event: KeyboardEvent) => boolean,
  ): ComponentKeyBinding {
    return {
      key,
      handle,
    };
  }

  function choiceBinding(
    attribute: string,
    rootSelector: string,
    selectedAttribute: string,
    itemAttribute = attribute,
  ): InteractiveChoiceBinding {
    return {
      selector: hookSelector(attribute),
      rootSelector,
      itemSelector: hookSelector(itemAttribute),
      selectedAttribute,
    };
  }

  function booleanBinding(
    attribute: string,
    stateAttribute: string,
  ): BooleanStateBinding {
    return {
      selector: hookSelector(attribute),
      stateAttribute,
    };
  }

  function stepBinding(
    attribute: string,
    rootSelector: string,
    itemAttribute = attribute,
  ): CurrentStepBinding {
    return {
      selector: hookSelector(attribute),
      rootSelector,
      itemSelector: hookSelector(itemAttribute),
    };
  }

  function queryInteractionRoot(
    trigger: Element,
    rootSelector: string,
  ): Element | null {
    if (trigger.matches("[role=option]")) {
      const list = trigger.closest("[role=listbox]");
      if (list) return list;
    }
    return trigger.closest(rootSelector) ?? trigger.parentElement;
  }

  const interactiveChoiceBindings: readonly InteractiveChoiceBinding[] = [
    choiceBinding(
      "data-adlaire-time-slot",
      ".adlaire-time-slot-grid",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-floor-select",
      ".adlaire-floor-selector",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-option-select",
      "[data-adlaire-option-group]",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-shift-select",
      ".adlaire-shift-roster",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-confidence-select",
      ".adlaire-confidence-indicator",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-route-select",
      ".adlaire-delivery-route-board",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-evidence-select",
      ".adlaire-evidence-list",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-ticket-priority-select",
      ".adlaire-ticket-priority-board",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-report-parameter-select",
      ".adlaire-report-parameter-bar",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-channel-select",
      ".adlaire-channel-list",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-editorial-gate-select",
      ".adlaire-review-gate-panel",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-locale-select",
      ".adlaire-locale-switcher-panel",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-moderation-decision",
      ".adlaire-moderation-queue",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-device-select",
      ".adlaire-device-registry-table",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-deployment-ring-select",
      ".adlaire-deployment-ring-selector",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-fare-option-select",
      ".adlaire-booking-summary-panel",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-room-select",
      ".adlaire-room-inventory-board",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-permit-step-select",
      ".adlaire-document-requirement-list",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-volunteer-shift-select",
      ".adlaire-volunteer-shift-board",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-demand-response-select",
      ".adlaire-demand-response-panel",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-outage-report-select",
      ".adlaire-service-appointment-board",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-density-select",
      ".adlaire-density-switcher",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-saved-view-select",
      ".adlaire-view-preset-switcher",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-checkpoint-select",
      ".adlaire-execution-timeline",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-sdk-select",
      ".adlaire-sdk-selector",
      "aria-pressed",
    ),
    choiceBinding(
      "data-adlaire-environment-select",
      ".adlaire-api-explorer-panel",
      "aria-selected",
    ),
    choiceBinding(
      "data-adlaire-theme-select",
      ".adlaire-theme-workspace-panel",
      "aria-pressed",
    ),
  ] as const;

  const booleanStateBindings: readonly BooleanStateBinding[] = [
    booleanBinding("data-adlaire-service-check", "aria-checked"),
    booleanBinding("data-adlaire-policy-acknowledgement", "aria-pressed"),
    booleanBinding("data-adlaire-attestation-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-care-plan-check", "aria-checked"),
    booleanBinding("data-adlaire-success-playbook-check", "aria-checked"),
    booleanBinding("data-adlaire-quiet-hours-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-topic-preference-toggle", "aria-checked"),
    booleanBinding("data-adlaire-handoff-check", "aria-checked"),
    booleanBinding("data-adlaire-recovery-task-check", "aria-checked"),
    booleanBinding("data-adlaire-eligibility-check", "aria-checked"),
    booleanBinding("data-adlaire-disclosure-check", "aria-checked"),
    booleanBinding("data-adlaire-bulk-selection-toggle", "aria-selected"),
    booleanBinding("data-adlaire-verification-check", "aria-checked"),
    booleanBinding("data-adlaire-record-row-toggle", "aria-selected"),
    booleanBinding("data-adlaire-inline-edit-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-bulk-confirm-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-tool-permission-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-approval-gate-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-notification-policy-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-connection-test-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-migration-step-toggle", "aria-checked"),
    booleanBinding("data-adlaire-dark-mode-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-high-contrast-toggle", "aria-pressed"),
    booleanBinding("data-adlaire-token-override-toggle", "aria-checked"),
  ] as const;

  const currentStepBindings: readonly CurrentStepBinding[] = [
    stepBinding(
      "data-adlaire-pipeline-stage-select",
      ".adlaire-pipeline-stage-rail",
    ),
    stepBinding("data-adlaire-milestone-select", ".adlaire-milestone-tracker"),
  ] as const;

  function handleDeclarativeInteraction(
    event: MouseEvent,
    source: Element | null,
  ): boolean {
    const choice = closestBoundTrigger(source, interactiveChoiceBindings);
    if (choice) {
      const [trigger, binding] = choice;
      if (trigger.hasAttribute("data-adlaire-saved-view-select")) {
        event.preventDefault();
        applySavedView(trigger);
        return true;
      }
      event.preventDefault();
      selectInteractiveChoice(
        trigger,
        binding.rootSelector,
        binding.itemSelector,
        binding.selectedAttribute,
      );
      return true;
    }

    const toggle = closestBoundTrigger(source, booleanStateBindings);
    if (toggle) {
      const [trigger, binding] = toggle;
      event.preventDefault();
      toggleBooleanState(trigger, toggleAttribute(trigger, binding));
      return true;
    }

    const currentStep = closestBoundTrigger(source, currentStepBindings);
    if (currentStep) {
      const [trigger, binding] = currentStep;
      event.preventDefault();
      selectCurrentStep(trigger, binding.rootSelector, binding.itemSelector);
      return true;
    }

    return false;
  }

  function handleFirstComponentClick(
    event: MouseEvent,
    source: Element | null,
    bindings: readonly ComponentClickBinding[],
  ): boolean {
    const match = closestBoundTrigger(source, bindings);
    if (!match) return false;
    const [trigger, binding] = match;
    if (binding.preventDefault) event.preventDefault();
    binding.handle(trigger, event);
    return true;
  }

  function handleEveryComponentClick(
    event: MouseEvent,
    source: Element | null,
    bindings: readonly ComponentClickBinding[],
  ): boolean {
    let handled = false;
    let match = closestBoundTrigger(source, bindings);
    while (match) {
      const [trigger, binding, index] = match;
      if (binding.preventDefault) event.preventDefault();
      binding.handle(trigger, event);
      handled = true;
      match = closestBoundTrigger(source, bindings, index + 1);
    }
    return handled;
  }

  function handleEveryComponentInput(
    source: Element | null,
    bindings: readonly ComponentInputBinding[],
  ): boolean {
    let handled = false;
    let match = closestBoundTrigger(source, bindings);
    while (match) {
      const [trigger, binding, index] = match;
      if (trigger instanceof HTMLInputElement) {
        binding.handle(trigger);
        handled = true;
      }
      match = closestBoundTrigger(source, bindings, index + 1);
    }
    return handled;
  }

  function handleFirstComponentKey(
    event: KeyboardEvent,
    bindings: readonly ComponentKeyBinding[],
  ): boolean {
    for (const binding of bindings) {
      if (event.key !== binding.key) continue;
      if (binding.handle(event)) return true;
    }
    return false;
  }

  const componentClickBindings: readonly ComponentClickBinding[] = [
    componentBinding("data-adlaire-copy", copyText),
    componentBinding("data-adlaire-remove", removeTarget),
    componentBinding("data-adlaire-toast-dismiss", dismissToast),
    componentBinding("data-adlaire-select", selectListItem),
    componentBinding("data-adlaire-tab", selectGenericTab, true),
    componentBinding("data-adlaire-sidebar-toggle", toggleSidebar, true),
    componentBinding("data-adlaire-tree-toggle", toggleTree, true),
    componentBinding("data-adlaire-workspace-tab", selectWorkspaceTab, true),
    componentBinding(
      "data-adlaire-context-menu",
      (trigger) =>
        toggleDisclosureSurface(trigger, "data-adlaire-context-menu"),
      true,
    ),
    componentBinding(
      "data-adlaire-split-button-toggle",
      (trigger) =>
        toggleDisclosureSurface(
          trigger,
          "data-adlaire-split-button-toggle",
          ".adlaire-split-button",
          ".adlaire-context-menu, .adlaire-overflow-toolbar-menu",
        ),
      true,
    ),
    componentBinding(
      "data-adlaire-overflow-toggle",
      (trigger) =>
        toggleDisclosureSurface(
          trigger,
          "data-adlaire-overflow-toggle",
          ".adlaire-overflow-toolbar",
          ".adlaire-overflow-toolbar-menu",
        ),
      true,
    ),
    componentBinding("data-adlaire-dock-toggle", toggleDockPanel, true),
    componentBinding(
      "data-adlaire-column-toggle",
      toggleColumnVisibility,
      true,
    ),
    componentBinding("data-adlaire-page-select", selectPaginationPage, true),
    componentBinding("data-adlaire-saved-view-apply", applySavedView, true),
  ] as const;

  const deferredComponentClickBindings: readonly ComponentClickBinding[] = [
    componentBinding("data-adlaire-folder-toggle", toggleFolderBranch, true),
    componentBinding(
      "data-adlaire-policy-exception-toggle",
      (trigger) =>
        toggleDisclosureSurface(
          trigger,
          "data-adlaire-policy-exception-toggle",
          ".adlaire-policy-exception-panel",
          ".adlaire-policy-exception-body",
        ),
      true,
    ),
  ] as const;

  document.addEventListener("click", (event) => {
    const source = eventSourceElement(event);
    handleEveryComponentClick(event, source, componentClickBindings);
    if (handleDeclarativeInteraction(event, source)) return;
    handleEveryComponentClick(event, source, deferredComponentClickBindings);
  });

  function copyText(copy: Element): void {
    const copyTarget = getTarget(copy);
    const text = copyTarget?.textContent ??
      copy.getAttribute("data-adlaire-copy");
    if (text) void writeClipboardText(copy, text);
  }

  function removeTarget(remove: Element): void {
    const removable = getTarget(remove) ??
      remove.closest(
        ".adlaire-toast, .adlaire-snackbar, .adlaire-upload-item, .adlaire-attachment-item",
      );
    const nextFocus = removable?.nextElementSibling ??
      removable?.previousElementSibling ??
      remove.closest<HTMLElement>(
        "[data-adlaire-selection-root], [data-adlaire-list]",
      );
    removable?.remove();
    if (nextFocus instanceof HTMLElement) nextFocus.focus();
  }

  function dismissToast(toastDismiss: Element): void {
    const toast = toastDismiss.hasAttribute("data-adlaire-target")
      ? controlledTarget(toastDismiss, "data-adlaire-target")
      : toastDismiss.closest<HTMLElement>(".adlaire-toast");
    if (!toast?.matches(".adlaire-toast")) return;
    const parent = toast.parentElement;
    const focused = toast.contains(document.activeElement);
    const next = parent &&
      getFocusable(parent).find((el) => !toast.contains(el));
    toast.remove();
    if (focused && parent) {
      const opener = triggersForTarget(toast).find((el): el is HTMLElement =>
        el instanceof HTMLElement && isAvailableItem(el)
      );
      const nearby = parent.parentElement &&
        getFocusable(parent.parentElement).find((el) => !parent.contains(el));
      const fallback = !next && !opener && !nearby
        ? getFocusable(activeModal() ?? document.body)[0]
        : undefined;
      const target = next ?? opener ?? nearby ?? fallback ?? parent;
      if (target === parent && !target.hasAttribute("tabindex")) {
        target.tabIndex = -1;
      }
      target.focus();
    }
  }

  function selectListItem(select: Element): void {
    const list = select.closest("[data-adlaire-select-list]");
    safeScopedQueryAll(list, "[data-adlaire-select]").forEach((item) => {
      if (item.closest("[data-adlaire-select-list]") !== list) return;
      const selected = item === select;
      setBooleanAttribute(item, "aria-selected", selected);
      item.classList.toggle("is-selected", selected);
      if (item.matches("[role=option]") || !isNativeInteractive(item)) {
        item.setAttribute("tabindex", selected ? "0" : "-1");
      }
    });
  }

  function selectGenericTab(trigger: Element): void {
    if (
      !hasTabPanel(trigger, "data-adlaire-tab") ||
      trigger.closest("[aria-hidden=true]")
    ) return;
    const root = trigger.closest(
      ".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]",
    ) ?? document;
    const group = trigger.getAttribute("data-adlaire-group");
    const tabs = safeScopedQueryAll(root, "[data-adlaire-tab]")
      .filter((tab) =>
        tab.getAttribute("data-adlaire-group") === group &&
        (tab.closest(".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]") ??
            document) === root
      );

    showTabs(tabs, trigger, "data-adlaire-tab");
  }

  function toggleSidebar(trigger: Element): void {
    const shell = sidebarShellForTrigger(trigger);
    if (!shell) return;

    setSidebarState(
      trigger,
      shell,
      !shell.classList.contains("adlaire-sidebar-collapsed"),
    );
  }

  function sidebarShellForTrigger(trigger: Element): HTMLElement | null {
    const selector = trigger.getAttribute("data-adlaire-sidebar-toggle") ||
      trigger.getAttribute("data-adlaire-target");
    const controlled = trigger.getAttribute("aria-controls");
    return querySidebarShell(selector) ??
      (controlled
        ? document.getElementById(controlled)
        : trigger.closest<HTMLElement>(".adlaire-app-shell"));
  }

  function setSidebarState(
    trigger: Element,
    shell: HTMLElement,
    collapsed: boolean,
  ): void {
    shell.classList.toggle("adlaire-sidebar-collapsed", collapsed);
    const sidebar = safeScopedQuery(shell, ".adlaire-app-sidebar");
    if (sidebar) {
      sidebar.inert = collapsed && matchMedia("(max-width: 768px)").matches;
      if (
        sidebar.inert && sidebar.contains(document.activeElement) &&
        trigger instanceof HTMLElement
      ) trigger.focus();
    }
    for (
      const button of safeDocumentQueryAll("[data-adlaire-sidebar-toggle]")
    ) {
      if (sidebarShellForTrigger(button) !== shell) continue;
      if (shell.id && !button.getAttribute("aria-controls")) {
        button
          .setAttribute("aria-controls", shell.id);
      }
      setBooleanAttribute(button, "aria-expanded", !collapsed);
      setBooleanAttribute(button, "aria-pressed", collapsed);
    }
  }

  function querySidebarShell(selector: string | null): HTMLElement | null {
    return safeDocumentQuery(selector);
  }

  function toggleTree(trigger: Element): void {
    setTreeBranchState(
      trigger,
      trigger.getAttribute("aria-expanded") !== "true",
    );
  }

  function setTreeBranchState(trigger: Element, expanded: boolean): void {
    const branch = controlledTarget(
      trigger,
      "data-adlaire-tree-toggle",
      "data-adlaire-target",
    );
    if (!branch) return;

    setBooleanAttribute(trigger, "aria-expanded", expanded);
    setOpenState(branch, expanded);
  }

  function selectWorkspaceTab(trigger: Element): void {
    if (
      !hasTabPanel(trigger, "data-adlaire-workspace-tab") ||
      trigger.closest("[aria-hidden=true]")
    ) return;
    const root = trigger.closest(
      ".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]",
    ) ?? document;
    const group = trigger.getAttribute("data-adlaire-group");
    const tabs = safeScopedQueryAll(root, "[data-adlaire-workspace-tab]")
      .filter((tab) =>
        tab.getAttribute("data-adlaire-group") === group &&
        (tab.closest(".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]") ??
            document) === root
      );

    showTabs(tabs, trigger, "data-adlaire-workspace-tab");
  }

  function toggleDisclosureSurface(
    trigger: Element,
    attribute: string,
    rootSelector?: string,
    fallbackSelector?: string,
  ): void {
    setDisclosureSurfaceState(
      trigger,
      attribute,
      trigger.getAttribute("aria-expanded") !== "true",
      rootSelector,
      fallbackSelector,
    );
  }

  function setDisclosureSurfaceState(
    trigger: Element,
    attribute: string,
    expanded: boolean,
    rootSelector?: string,
    fallbackSelector?: string,
  ): void {
    const root = rootSelector ? trigger.closest(rootSelector) : null;
    const target = queryReferencedTarget(trigger, attribute) ??
      safeScopedQuery(root, fallbackSelector);
    if (!target) return;

    setExpanded(trigger, target, expanded);
  }

  function toggleDockPanel(trigger: Element): void {
    const panel = queryReferencedTarget(trigger, "data-adlaire-dock-toggle") ??
      trigger.closest<HTMLElement>(".adlaire-dock-panel");
    if (!panel) return;

    setDockPanelState(
      trigger,
      panel,
      !panel.classList.contains("is-collapsed"),
    );
  }

  function setDockPanelState(
    trigger: Element,
    panel: HTMLElement,
    collapsed: boolean,
  ): void {
    panel.classList.toggle("is-collapsed", collapsed);
    panel.setAttribute("aria-hidden", booleanState(collapsed));
    setBooleanAttribute(trigger, "aria-expanded", !collapsed);
    setBooleanAttribute(trigger, "aria-pressed", collapsed);
    trigger.classList.toggle("is-selected", !collapsed);
  }

  function selectInteractiveChoice(
    trigger: Element,
    rootSelector: string,
    itemSelector: string,
    selectedAttribute: string,
  ): void {
    const root = queryInteractionRoot(trigger, rootSelector);
    if (!root) return;

    safeScopedQueryAll(root, itemSelector).forEach((item) => {
      if (queryInteractionRoot(item, rootSelector) !== root) return;
      const selected = item === trigger;
      setBooleanAttribute(item, selectedAttribute, selected);
      if (item.matches("[role=option]") || !isNativeInteractive(item)) {
        item.setAttribute("tabindex", selected ? "0" : "-1");
      }
      item.classList.toggle("is-selected", selected);
    });
    syncSelectionCounter(root);
  }

  function selectCurrentStep(
    trigger: Element,
    rootSelector: string,
    itemSelector: string,
  ): void {
    const root = queryInteractionRoot(trigger, rootSelector);
    if (!root) return;

    safeScopedQueryAll(root, itemSelector).forEach((item) => {
      if (queryInteractionRoot(item, rootSelector) !== root) return;
      const selected = item === trigger;
      if (selected) {
        item.setAttribute("aria-current", "step");
      } else {
        item.removeAttribute("aria-current");
      }
      if (!isNativeInteractive(item)) {
        item.setAttribute("tabindex", selected ? "0" : "-1");
      }
      item.classList.toggle("is-selected", selected);
    });
  }

  // Table checkboxes and record list options share the row toggle hook.
  function toggleAttribute(
    item: Element,
    binding: BooleanStateBinding,
  ): string {
    return binding.stateAttribute === "aria-selected" &&
        item.matches("[role=checkbox]")
      ? "aria-checked"
      : binding.stateAttribute;
  }

  function toggleBooleanState(trigger: Element, stateAttribute: string): void {
    setBooleanState(
      trigger,
      stateAttribute,
      trigger.getAttribute(stateAttribute) !== "true",
    );
  }

  function setBooleanState(
    trigger: Element,
    stateAttribute: string,
    active: boolean,
  ): void {
    setBooleanAttribute(trigger, stateAttribute, active);
    if (
      stateAttribute !== "aria-pressed" && trigger.hasAttribute("aria-pressed")
    ) setBooleanAttribute(trigger, "aria-pressed", active);
    trigger.classList.toggle("is-selected", active);
    const list = trigger.closest('[role=listbox][aria-multiselectable="true"]');
    if (
      list && trigger.matches("[role=option]") &&
      trigger === document.activeElement
    ) {
      for (const option of safeScopedQueryAll(list, "[role=option]")) {
        if (option.closest("[role=listbox]") === list) {
          option.tabIndex = option === trigger ? 0 : -1;
        }
      }
    }
    const row = trigger.closest("tr");
    if (
      row &&
      trigger.matches(
        "[data-adlaire-selection-item],[data-adlaire-record-row-toggle]",
      )
    ) {
      setBooleanAttribute(row, "aria-selected", active);
      row.classList.toggle("adlaire-data-grid-row-selected", active);
    }
    syncSelectionCounter(
      trigger.closest("[data-adlaire-selection-root]") ?? trigger.parentElement,
    );
  }

  function toggleColumnVisibility(trigger: Element): void {
    setColumnVisibility(
      trigger,
      trigger.getAttribute("aria-checked") !== "true",
    );
  }

  function columnRoot(trigger: Element) {
    const selector = trigger.getAttribute("data-adlaire-column-root");
    if (selector) return safeDocumentQuery(selector);
    return trigger.closest("[data-adlaire-column-manager]") ??
      trigger.closest("table") ?? document;
  }
  function ownsColumn(root: Element | Document, cell: Element) {
    if (root instanceof HTMLTableElement) return cell.closest("table") === root;
    const owner = cell.closest("[data-adlaire-column-manager]");
    if (owner && root !== owner && root.contains(owner)) return false;
    const nested = cell.closest("table")?.parentElement?.closest("table");
    return !nested || !root.contains(nested);
  }
  const hiddenByColumn = new WeakSet<HTMLElement>();
  function columnHidden(cell: HTMLElement, hide: boolean) {
    if (hide && !cell.hidden) {
      hiddenByColumn.add(cell);
      cell.hidden = true;
    } else if (!hide && hiddenByColumn.delete(cell)) cell.hidden = false;
  }
  function setColumnVisibility(trigger: Element, visible: boolean): void {
    const column = trigger.getAttribute("data-adlaire-column-toggle");
    const root = columnRoot(trigger);
    if (!column || !root) return;
    const cells = safeScopedQueryAll(root, "[data-adlaire-column]").filter(
      (cell) =>
        cell.getAttribute("data-adlaire-column") === column &&
        ownsColumn(root, cell),
    );
    // Reject layouts that require a two-dimensional mapping before changing any cell.
    for (const cell of cells) {
      const table = cell.closest("table");
      if (
        table &&
        ((table.tHead?.rows.length ?? 0) > 1 ||
          Array.from(table.rows).some((row) =>
            Array.from(row.cells).some((c) => c.rowSpan !== 1)
          ))
      ) return;
    }
    if (!cells.length) return;
    for (
      const control of safeDocumentQueryAll("[data-adlaire-column-toggle]")
    ) {
      if (
        control.getAttribute("data-adlaire-column-toggle") !== column
      ) continue;
      const owner = columnRoot(control);
      if (
        owner !== root &&
        (!owner ||
          !cells.some((cell) =>
            owner.contains(cell) && ownsColumn(owner, cell)
          ))
      ) continue;
      setBooleanAttribute(control, "aria-checked", visible);
      control.classList.toggle("is-selected", visible);
      setOptionalText(
        safeDocumentQuery(control.getAttribute("data-adlaire-column-status")),
        column + " column " + (visible ? "shown" : "hidden"),
      );
    }
    cells.forEach(
      (cell) => {
        columnHidden(cell, !visible);
        if (!(cell instanceof HTMLTableCellElement) || !cell.closest("thead")) {
          return;
        }
        const headers = cell.parentElement as HTMLTableRowElement;
        const table = cell.closest("table");
        if (!table) return;
        const columns = Array.from(headers.cells).flatMap((header) =>
          Array<HTMLTableCellElement>(header.colSpan).fill(header)
        );
        for (const row of Array.from(table.rows)) {
          if (row === headers) continue;
          let offset = 0;
          for (const entry of Array.from(row.cells)) {
            const span = logicalSpan(entry);
            const range = columns.slice(
              offset,
              offset + span,
            );
            if (range.some((h) => h.hasAttribute("data-adlaire-column"))) {
              const count = range.filter((h) => !h.hidden).length;
              columnHidden(entry, !count);
              if (span > 1) logicalSpan(entry, Math.max(count, 1));
            }
            offset += span;
          }
        }
      },
    );
  }

  function selectPaginationPage(trigger: Element): void {
    const root = trigger.closest("[data-adlaire-pagination]");
    if (!root) return;
    const action = trigger.getAttribute("data-adlaire-page-select");
    if (action === "next" || action === "previous" || action === "prev") {
      const pages = safeScopedQueryAll(root, "[data-adlaire-page-select]")
        .filter((item) =>
          item.closest("[data-adlaire-pagination]") === root &&
          !["next", "prev", "previous"].includes(
            item.getAttribute("data-adlaire-page-select") ?? "",
          )
        );
      const index = pages.findIndex((item) =>
        item.getAttribute("aria-current") === "page"
      );
      const next = (action === "next"
        ? pages.slice(index + 1)
        : index < 0
        ? []
        : pages.slice(0, index).reverse()).find(isAvailableItem);
      if (!next) {
        return;
      }
      trigger = next;
    }
    const page = trigger.getAttribute("data-adlaire-page-select") ??
      trigger.textContent?.trim() ?? "";
    safeScopedQueryAll(root, "[data-adlaire-page-select]").forEach((item) => {
      if (item.closest("[data-adlaire-pagination]") !== root) return;
      const selected = item === trigger;
      if (selected) {
        item.setAttribute("aria-current", "page");
      } else {
        item.removeAttribute("aria-current");
      }
      if (!isNativeInteractive(item)) {
        item.setAttribute("tabindex", selected ? "0" : "-1");
      }
      item.classList.toggle("is-selected", selected);
      item.classList.toggle("adlaire-page-link-current", selected);
    });
    setOptionalText(
      safeDocumentQuery(root.getAttribute("data-adlaire-pagination-status")),
      page ? `Page ${page} selected` : "Page selected",
    );
  }

  const savedOwner =
    "[data-adlaire-saved-view-root], .adlaire-view-preset-switcher, .adlaire-saved-view-bar";
  function applySavedView(trigger: Element): void {
    const root = trigger.closest(savedOwner) ?? trigger.parentElement;
    const view = trigger.getAttribute("data-adlaire-saved-view-apply") ??
      trigger.getAttribute("data-adlaire-saved-view-select") ??
      trigger.textContent?.trim() ?? "";
    if (root) {
      safeScopedQueryAll(
        root,
        "[data-adlaire-saved-view-apply], [data-adlaire-saved-view-select]",
      ).forEach((item) => {
        if ((item.closest(savedOwner) ?? item.parentElement) !== root) return;
        const selected = item === trigger;
        setBooleanAttribute(item, "aria-pressed", selected);
        if (item.getAttribute("aria-current") === "true") {
          item.removeAttribute("aria-current");
        }
        item.setAttribute("tabindex", selected ? "0" : "-1");
        item.classList.toggle("is-selected", selected);
      });
    }
    setOptionalText(
      safeDocumentQuery(trigger.getAttribute("data-adlaire-saved-view-status")),
      view ? `${view} view applied` : "View applied",
    );
  }

  function syncSelectionCounter(root: Element | null): void {
    if (!root) return;
    const belongsToRoot = (element: Element) =>
      (element.closest("[data-adlaire-selection-root]") ?? root) === root;
    const selected = safeScopedQueryAll(
      root,
      [
        "[data-adlaire-selection-item][aria-selected='true']",
        "[data-adlaire-selection-item][aria-checked='true']",
        "[data-adlaire-selection-item].is-selected",
        "[data-adlaire-record-row-toggle][aria-selected='true']",
        "[data-adlaire-record-row-toggle][aria-checked='true']",
        "[data-adlaire-record-row-toggle].is-selected",
        "[data-adlaire-bulk-selection-toggle][aria-selected='true']",
        "[data-adlaire-bulk-selection-toggle][aria-checked='true']",
        "[data-adlaire-bulk-selection-toggle].is-selected",
      ].join(", "),
    ).filter(belongsToRoot).length;
    safeScopedQueryAll(root, "[data-adlaire-selection-counter]").filter(
      belongsToRoot,
    ).forEach(
      (counter) => {
        counter.textContent = String(selected);
      },
    );
    safeScopedQueryAll(root, "[data-adlaire-bulk-action-tray]").filter(
      belongsToRoot,
    ).forEach(
      (tray) => {
        setOpenState(tray, selected > 0);
        tray.setAttribute("data-adlaire-selected-count", String(selected));
      },
    );
  }

  // Retain panel ownership across removal or retargeting of a tab.
  const tabPanels = new Map<string, Set<HTMLElement>>();
  const tabListSelector =
    ".adlaire-tabs, .adlaire-tab-workspace, [role=tablist]";
  let focusedTab:
    | { tab: HTMLElement; root: ParentNode; group: string | null }
    | undefined;
  document.addEventListener("focusin", (event) => {
    const tab = eventSourceElement(event);
    focusedTab = tab instanceof HTMLElement &&
        tab.matches("[data-adlaire-tab],[data-adlaire-workspace-tab]")
      ? {
        tab,
        root: tab.closest(tabListSelector) ?? document,
        group: tab.getAttribute("data-adlaire-group"),
      }
      : undefined;
  });
  function hasTabPanel(item: Element, attribute: string) {
    return !!queryReferencedTarget(item, attribute);
  }
  function showTabs(
    items: HTMLElement[],
    active: Element | undefined,
    attribute: string,
    known?: Set<HTMLElement>,
  ) {
    const panels = new Set<HTMLElement>();
    const open = active ? queryReferencedTarget(active, attribute) : null;
    for (const item of items) {
      const selected = item === active;
      if (item.tabIndex !== (selected ? 0 : -1)) {
        item.tabIndex = selected ? 0 : -1;
      }
      setBooleanAttribute(item, "aria-selected", selected);
      const panel = queryReferencedTarget(item, attribute);
      if (panel) panels.add(panel);
    }
    for (const panel of panels) {
      known?.add(panel);
      setOpenState(panel, panel === open);
      setBooleanAttribute(panel, "aria-hidden", panel !== open);
    }
  }
  function initializeTabState(attribute: string) {
    const currentPanels = new Set<HTMLElement>();
    const seen = new Set<Element>();
    for (const tab of safeDocumentQueryAll(hookSelector(attribute))) {
      if (seen.has(tab)) continue;
      const root = tab.closest(tabListSelector) ?? document;
      const items = safeScopedQueryAll(root, hookSelector(attribute)).filter(
        (t) =>
          (t.closest(tabListSelector) ?? document) === root &&
          t.getAttribute("data-adlaire-group") ===
            tab.getAttribute("data-adlaire-group"),
      );
      // A temporary modal background lock must not change tab selection.
      const available = items.filter((item) =>
        !item.matches(":disabled,[disabled]") &&
        !item.closest("[aria-disabled=true]") && isRenderedItem(item) &&
        hasTabPanel(item, attribute)
      );
      const active = available.find((t) =>
        t.getAttribute("aria-selected") === "true"
      ) ?? available[0];
      const restore = focusedTab && focusedTab.tab.hasAttribute(attribute) &&
        focusedTab.root === root &&
        focusedTab.group === tab.getAttribute("data-adlaire-group") &&
        !available.includes(focusedTab.tab) &&
        (document.activeElement === focusedTab.tab ||
          document.activeElement === document.body);
      for (const item of items) seen.add(item);
      showTabs(items, active, attribute, currentPanels);
      if (restore) {
        focusedTab = undefined;
        active?.focus();
      }
    }
    const previous = tabPanels.get(attribute);
    tabPanels.set(attribute, currentPanels);
    if (previous) {
      for (const panel of previous) {
        if (
          !panel.isConnected ||
          [...tabPanels.values()].some((panels) => panels.has(panel))
        ) continue;
        setOpenState(panel, false);
        setBooleanAttribute(panel, "aria-hidden", true);
      }
    }
  }

  function initializeListState(): void {
    safeDocumentQueryAll("[data-adlaire-select-list]").forEach((list) => {
      const selected = safeScopedQueryAll(
        list,
        "[data-adlaire-select][aria-selected='true'], [data-adlaire-select].is-selected",
      ).find((item) => item.closest("[data-adlaire-select-list]") === list);
      if (selected) selectListItem(selected);
    });
  }

  function initializeShellState(): void {
    safeDocumentQueryAll("[data-adlaire-sidebar-toggle]").forEach((trigger) => {
      const shell = sidebarShellForTrigger(trigger);
      if (!shell) return;
      const collapsed = trigger.getAttribute("aria-pressed") === "true" ||
        trigger.getAttribute("aria-expanded") === "false" ||
        shell.classList.contains("adlaire-sidebar-collapsed");
      setSidebarState(trigger, shell, collapsed);
    });
    safeDocumentQueryAll("[data-adlaire-dock-toggle]").forEach((trigger) => {
      const panel =
        queryReferencedTarget(trigger, "data-adlaire-dock-toggle") ??
          trigger.closest<HTMLElement>(".adlaire-dock-panel");
      if (!panel) return;
      const collapsed = trigger.getAttribute("aria-pressed") === "true" ||
        trigger.getAttribute("aria-expanded") === "false" ||
        panel.classList.contains("is-collapsed");
      setDockPanelState(trigger, panel, collapsed);
    });
  }

  function initializeToggleSurfaceState(): void {
    safeDocumentQueryAll("[data-adlaire-toggle][aria-expanded]").forEach(
      (trigger) => {
        setExpanded(
          trigger,
          getTarget(trigger),
          trigger.getAttribute("aria-expanded") === "true",
        );
      },
    );
    safeDocumentQueryAll("[data-adlaire-tree-toggle][aria-expanded]").forEach(
      (trigger) => {
        setTreeBranchState(
          trigger,
          trigger.getAttribute("aria-expanded") === "true",
        );
      },
    );
    safeDocumentQueryAll("[data-adlaire-folder-toggle][aria-expanded]").forEach(
      (trigger) => {
        setFolderBranchState(
          trigger,
          trigger.getAttribute("aria-expanded") === "true",
        );
      },
    );
    safeDocumentQueryAll("[data-adlaire-context-menu][aria-expanded]").forEach(
      (trigger) => {
        setDisclosureSurfaceState(
          trigger,
          "data-adlaire-context-menu",
          trigger.getAttribute("aria-expanded") === "true",
        );
      },
    );
    safeDocumentQueryAll("[data-adlaire-split-button-toggle][aria-expanded]")
      .forEach((trigger) => {
        setDisclosureSurfaceState(
          trigger,
          "data-adlaire-split-button-toggle",
          trigger.getAttribute("aria-expanded") === "true",
          ".adlaire-split-button",
          ".adlaire-context-menu, .adlaire-overflow-toolbar-menu",
        );
      });
    safeDocumentQueryAll("[data-adlaire-overflow-toggle][aria-expanded]")
      .forEach((trigger) => {
        setDisclosureSurfaceState(
          trigger,
          "data-adlaire-overflow-toggle",
          trigger.getAttribute("aria-expanded") === "true",
          ".adlaire-overflow-toolbar",
          ".adlaire-overflow-toolbar-menu",
        );
      });
    safeDocumentQueryAll(
      "[data-adlaire-policy-exception-toggle][aria-expanded]",
    ).forEach((trigger) => {
      setDisclosureSurfaceState(
        trigger,
        "data-adlaire-policy-exception-toggle",
        trigger.getAttribute("aria-expanded") === "true",
        ".adlaire-policy-exception-panel",
        ".adlaire-policy-exception-body",
      );
    });
  }

  function initializeDeclarativeState(): void {
    interactiveChoiceBindings.forEach((binding) => {
      safeDocumentQueryAll(binding.itemSelector)
        .filter((item) =>
          item.getAttribute(binding.selectedAttribute) === "true" ||
          item.classList.contains("is-selected")
        )
        .forEach((item) =>
          selectInteractiveChoice(
            item,
            binding.rootSelector,
            binding.itemSelector,
            binding.selectedAttribute,
          )
        );
    });
    booleanStateBindings.forEach((binding) => {
      safeDocumentQueryAll(binding.selector).forEach((item) => {
        const attribute = toggleAttribute(item, binding);
        setBooleanState(
          item,
          attribute,
          item.getAttribute(attribute) === "true" ||
            item.classList.contains("is-selected"),
        );
      });
    });
    currentStepBindings.forEach((binding) => {
      safeDocumentQueryAll(binding.itemSelector)
        .filter((item) =>
          item.getAttribute("aria-current") === "step" ||
          item.classList.contains("is-selected")
        )
        .forEach((item) =>
          selectCurrentStep(item, binding.rootSelector, binding.itemSelector)
        );
    });
  }

  function initializeSelectedComponentState(): void {
    initializeShellState();
    initializeListState();
    initializeToggleSurfaceState();
    initializeDeclarativeState();
    initializeTabState("data-adlaire-tab");
    initializeTabState("data-adlaire-workspace-tab");
    safeDocumentQueryAll("[data-adlaire-pagination]").forEach((root) => {
      const current = safeScopedQuery(
        root,
        "[data-adlaire-page-select][aria-current='page'], [data-adlaire-page-select][aria-current='true'], .adlaire-page-link-current",
      );
      if (current) selectPaginationPage(current);
    });
    safeDocumentQueryAll(
      "[data-adlaire-saved-view-root], .adlaire-view-preset-switcher, .adlaire-saved-view-bar",
    ).forEach((root) => {
      const selected = safeScopedQueryAll(
        root,
        "[data-adlaire-saved-view-apply],[data-adlaire-saved-view-select]",
      ).find((item) =>
        item.closest(savedOwner) === root &&
        item.matches("[aria-pressed=true],.is-selected")
      );
      if (selected) applySavedView(selected);
    });
    safeDocumentQueryAll("[data-adlaire-carousel]").forEach(moveCarousel);
    safeDocumentQueryAll("[data-adlaire-column-toggle][aria-checked]").forEach(
      (trigger) => {
        setColumnVisibility(
          trigger,
          trigger.getAttribute("aria-checked") === "true",
        );
      },
    );
    safeDocumentQueryAll(
      "[data-adlaire-filter-input], [data-adlaire-search-input]",
    ).forEach((input) => {
      if (input instanceof HTMLInputElement) applyTextFilter(input);
    });
    safeDocumentQueryAll("[data-adlaire-preview-compare]").forEach((input) => {
      if (input instanceof HTMLInputElement) updatePreviewCompare(input);
    });
    safeDocumentQueryAll("[data-adlaire-selection-root]").forEach(
      syncSelectionCounter,
    );
    syncOverlayRootState();
  }

  function toggleFolderBranch(trigger: Element): void {
    setFolderBranchState(
      trigger,
      trigger.getAttribute("aria-expanded") !== "true",
    );
  }

  function setFolderBranchState(trigger: Element, expanded: boolean): void {
    const branch =
      queryReferencedTarget(trigger, "data-adlaire-folder-toggle") ??
        safeScopedQuery(
          trigger.closest(".adlaire-folder-item"),
          ".adlaire-folder-branch",
        );
    if (!branch) return;

    setBooleanAttribute(trigger, "aria-expanded", expanded);
    setOpenState(branch, expanded);
  }

  const componentInputBindings: readonly ComponentInputBinding[] = [
    componentInputBinding("data-adlaire-filter-input", applyTextFilter),
    componentInputBinding("data-adlaire-search-input", applyTextFilter),
    componentInputBinding("data-adlaire-preview-compare", updatePreviewCompare),
  ] as const;

  document.addEventListener("input", (event) => {
    handleEveryComponentInput(
      eventSourceElement(event),
      componentInputBindings,
    );
  });

  initializeSelectedComponentState();
  new MutationObserver((records) => {
    for (
      const attribute of ["data-adlaire-tab", "data-adlaire-workspace-tab"]
    ) {
      const selector = hookSelector(attribute);
      for (const record of records) {
        const target = record.target;
        if (
          record.attributeName === attribute && target instanceof HTMLElement &&
          !target.matches(selector)
        ) {
          target.tabIndex = -1;
          setBooleanAttribute(target, "aria-selected", false);
        }
      }
      if (
        records.some((record) =>
          record.type === "attributes"
            ? record.target instanceof Element &&
              (record.attributeName === attribute ||
                record.attributeName === "id" ||
                record.target.matches(selector) ||
                record.target.querySelector(selector) !== null)
            : [
              ...Array.from(record.addedNodes),
              ...Array.from(record.removedNodes),
            ].some((node) =>
              node instanceof Element &&
              (node.id || node.matches(selector) ||
                node.querySelector("[id]," + selector))
            )
        )
      ) {
        initializeTabState(attribute);
      }
    }
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      "hidden",
      "aria-disabled",
      "disabled",
      "style",
      "class",
      "id",
      "aria-hidden",
      "data-adlaire-target",
      "data-adlaire-group",
      "data-adlaire-tab",
      "data-adlaire-workspace-tab",
      "aria-controls",
    ],
  });
  matchMedia("(max-width: 768px)").addEventListener(
    "change",
    initializeShellState,
  );

  function applyTextFilter(input: HTMLInputElement): void {
    const selector = input.getAttribute("data-adlaire-filter-root") ??
      input.getAttribute("data-adlaire-search-root");
    const root = safeDocumentQuery(selector);
    const itemSelector = input.getAttribute("data-adlaire-filter-item") ??
      input.getAttribute("data-adlaire-search-item");
    if (!root || !itemSelector) return;

    const query = input.value.trim().toLowerCase();
    let visibleCount = 0;
    safeScopedQueryAll(root, itemSelector).forEach((item) => {
      const matched = (item.textContent ?? "").toLowerCase().includes(query);
      item.hidden = !matched;
      if (matched) visibleCount += 1;
    });

    const count = safeScopedQuery(
      root,
      "[data-adlaire-filter-count], [data-adlaire-search-count]",
    );
    const empty = safeScopedQuery(
      root,
      "[data-adlaire-filter-empty], [data-adlaire-search-empty]",
    );
    if (count) count.textContent = String(visibleCount);
    if (empty) setOpenState(empty, visibleCount === 0);
  }

  document.addEventListener("reset", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    globalThis.setTimeout(() => {
      if (event.defaultPrevented) return;
      for (
        const field of Array.from(
          Reflect.get(
            HTMLFormElement.prototype,
            "elements",
            form,
          ) as HTMLFormControlsCollection,
        )
      ) {
        if (
          field instanceof HTMLInputElement &&
          field.hasAttribute("data-adlaire-preview-compare")
        ) updatePreviewCompare(field);
      }
    }, 0);
  });

  function updatePreviewCompare(input: HTMLInputElement): void {
    const compare =
      queryReferencedTarget(input, "data-adlaire-preview-compare") ??
        input.closest<HTMLElement>(".adlaire-preview-compare");
    if (!compare) return;

    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    compare.style.setProperty(
      "--adlaire-preview-compare-position",
      `${Math.max(0, Math.min(100, value))}%`,
    );
  }

  function numberAttribute(
    target: Element,
    attribute: string,
    fallback: number,
  ): number {
    const raw = target.getAttribute(attribute);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  function panelSize(
    root: Element,
    handle: Element,
    min: number,
    max: number,
  ): number {
    const raw = root.getAttribute("data-adlaire-panel-size") ??
      handle.getAttribute("aria-valuenow");
    if (raw === null) return clamp(320, min, max);
    const value = Number(raw);
    return Number.isFinite(value)
      ? clamp(value, min, max)
      : clamp(320, min, max);
  }

  function applyResizablePanelSize(
    root: HTMLElement,
    handle: HTMLElement,
    size: number,
  ): void {
    const min = numberAttribute(root, "data-adlaire-panel-min", 180);
    const available = root.clientWidth - 8 - min;
    const stacked = available < min;
    root.classList.toggle("is-stacked", stacked);
    const configured = Math.max(
      min,
      numberAttribute(root, "data-adlaire-panel-max", 520),
    );
    const max = stacked ? configured : Math.min(available, configured);
    const next = Math.round(clamp(size, min, max));
    root.setAttribute("data-adlaire-panel-size", String(next));
    root.style.setProperty("--adlaire-panel-size", next + "px");
    handle.setAttribute("aria-valuemin", String(min));
    handle.setAttribute("aria-valuemax", String(max));
    handle.setAttribute("aria-valuenow", String(next));
  }

  function resizePanelWithKeyboard(
    root: HTMLElement,
    handle: HTMLElement,
    event: KeyboardEvent,
  ): void {
    const min = numberAttribute(root, "data-adlaire-panel-min", 180);
    const max = numberAttribute(root, "data-adlaire-panel-max", 520);
    const step = numberAttribute(root, "data-adlaire-panel-step", 24) *
      (getComputedStyle(root).direction === "rtl" ? -1 : 1);
    let next = panelSize(root, handle, min, max);
    if (event.key === "ArrowLeft") {
      next -= step;
    } else if (event.key === "ArrowRight") {
      next += step;
    } else if (event.key === "Home") {
      next = min;
    } else if (event.key === "End") {
      next = max;
    } else {
      return;
    }
    event.preventDefault();
    applyResizablePanelSize(root, handle, next);
  }

  function startResizablePanelDrag(
    root: HTMLElement,
    handle: HTMLElement,
    event: PointerEvent,
    split = false,
  ): void {
    if (
      event.button !== 0 || !event.isPrimary || isDisabledInteraction(handle)
    ) return;
    const rect = root.getBoundingClientRect();
    const move = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== event.pointerId) return;
      if (!root.isConnected || !handle.getClientRects().length) {
        stop(moveEvent);
        return;
      }
      const x = getComputedStyle(root).direction === "rtl"
        ? rect.right - moveEvent.clientX
        : moveEvent.clientX - rect.left;
      if (split && rect.width > 0) {
        applySplitPaneRatio(root, handle, 100 * x / rect.width);
      } else if (!split) applyResizablePanelSize(root, handle, x);
    };
    const stop = (stopEvent: PointerEvent): void => {
      if (stopEvent.pointerId !== event.pointerId) return;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", stop);
      handle.removeEventListener("lostpointercapture", stop);
      try {
        handle.releasePointerCapture(stopEvent.pointerId);
      } catch {
        return;
      }
    };
    event.preventDefault();
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", stop);
    document.addEventListener("pointercancel", stop);
    handle.addEventListener("lostpointercapture", stop);
  }

  const panelObserver = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const handle = safeScopedQuery(
        target,
        "[data-adlaire-resize-handle], .adlaire-resize-handle",
      );
      if (handle && target instanceof HTMLElement) {
        applyResizablePanelSize(
          target,
          handle,
          numberAttribute(target, "data-adlaire-panel-size", 320),
        );
      }
    }
  });
  const initializedHandles = new WeakSet<HTMLElement>();
  function bindPanels() {
    safeDocumentQueryAll("[data-adlaire-resizable-panel]").forEach((root) => {
      const handle = safeScopedQuery(
        root,
        "[data-adlaire-resize-handle], .adlaire-resize-handle",
      );
      if (!handle || initializedHandles.has(handle)) return;
      initializedHandles.add(handle);
      panelObserver.observe(root);
      if (!handle.hasAttribute("tabindex")) {
        handle.setAttribute("tabindex", "0");
      }
      if (!handle.hasAttribute("role")) {
        handle.setAttribute("role", "separator");
      }
      handle.setAttribute("aria-orientation", "vertical");
      applyResizablePanelSize(
        root,
        handle,
        panelSize(
          root,
          handle,
          numberAttribute(root, "data-adlaire-panel-min", 180),
          numberAttribute(root, "data-adlaire-panel-max", 520),
        ),
      );
      handle.addEventListener(
        "keydown",
        (event) => {
          if (
            !event.defaultPrevented && !event.isComposing &&
            !isDisabledInteraction(handle)
          ) {
            resizePanelWithKeyboard(root, handle, event);
          }
        },
      );
      handle.addEventListener(
        "pointerdown",
        (event) => startResizablePanelDrag(root, handle, event),
      );
    });

    safeDocumentQueryAll("[data-adlaire-split-pane]").forEach((root) => {
      const handle = safeScopedQuery(root, ".adlaire-pane-resize-handle");
      const panes = safeScopedQueryAll(root, ".adlaire-pane");
      if (!handle || panes.length < 2 || initializedHandles.has(handle)) return;
      initializedHandles.add(handle);
      if (!handle.hasAttribute("tabindex")) {
        handle.setAttribute("tabindex", "0");
      }
      if (!handle.hasAttribute("role")) {
        handle.setAttribute("role", "separator");
      }
      handle.setAttribute("aria-orientation", "vertical");
      applySplitPaneRatio(
        root,
        handle,
        numberAttribute(root, "data-adlaire-pane-ratio", 50),
      );
      handle.addEventListener(
        "pointerdown",
        (event) => startResizablePanelDrag(root, handle, event, true),
      );
      handle.addEventListener("keydown", (event) => {
        if (
          event.defaultPrevented || event.isComposing ||
          isDisabledInteraction(handle)
        ) return;
        let current = Number(
          root.getAttribute("data-adlaire-pane-ratio") || "50",
        );
        if (event.key === "ArrowLeft") {
          current += getComputedStyle(root).direction === "rtl" ? 5 : -5;
        } else if (event.key === "ArrowRight") {
          current += getComputedStyle(root).direction === "rtl" ? -5 : 5;
        } else if (event.key === "Home") {
          current = 20;
        } else if (event.key === "End") {
          current = 80;
        } else {
          return;
        }
        event.preventDefault();
        applySplitPaneRatio(root, handle, current);
      });
    });
  }
  bindPanels();
  new MutationObserver((records) => {
    const selector =
      "[data-adlaire-resizable-panel],[data-adlaire-split-pane],[data-adlaire-resize-handle],.adlaire-pane-resize-handle";
    if (
      records.some((r) =>
        Array.from(r.addedNodes).some((n) =>
          n instanceof Element &&
          (n.matches(selector) || n.querySelector(selector))
        )
      )
    ) bindPanels();
  }).observe(document, { childList: true, subtree: true });

  function applySplitPaneRatio(
    root: HTMLElement,
    handle: HTMLElement,
    ratio: number,
  ): void {
    const current = Math.round(clamp(ratio, 20, 80));
    root.setAttribute("data-adlaire-pane-ratio", String(current));
    root.style.setProperty("--adlaire-pane-ratio", current + "%");
    handle.setAttribute("aria-valuemin", "20");
    handle.setAttribute("aria-valuemax", "80");
    handle.setAttribute("aria-valuenow", String(current));
    handle.setAttribute("aria-valuetext", `${current}%`);
  }
})();
