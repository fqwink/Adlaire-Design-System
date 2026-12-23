/* Adlaire-Design WYSIWYG editor interactions */
(() => {
"use strict";
function targetElement(target) {
  return target instanceof Element ? target : null;
}
function eventSourceElement(event) {
  const fallbackTarget = event.target;
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const target of path){
    const element = targetElement(target);
    if (element) return element;
  }
  return targetElement(fallbackTarget);
}
function booleanState(active) {
  return active ? "true" : "false";
}
function setBooleanAttribute(target, attribute, active) {
  const value = booleanState(active);
  if (target.getAttribute(attribute) !== value) {
    target.setAttribute(attribute, value);
  }
}
function setOpenState(target, open) {
  if (target.hidden !== !open) target.hidden = !open;
  target.classList.toggle("is-open", open);
}
function isDisabledInteraction(target) {
  return !!target.closest("[inert], [aria-disabled=true], [hidden]") || target.hasAttribute("disabled") || target.matches?.(":disabled") || target.getAttribute("aria-disabled") === "true";
}
// Layout boxes account for display:none on any ancestor.
function isAvailableItem(item) {
  return !isDisabledInteraction(item) && isRenderedItem(item);
}
function isRenderedItem(item) {
  return !item.closest('[hidden],[aria-hidden="true"]') && item.getClientRects().length > 0 && getComputedStyle(item).visibility === "visible";
}
// The column manager and sorter are separate classic scripts. Keep the
// uncollapsed span on the cell only while its displayed span differs.
const spanKey = Symbol.for("adlaire.table.logicalSpan");
function logicalSpan(cell, visible) {
  const entry = cell;
  const original = entry[spanKey] ?? cell.colSpan;
  if (visible !== undefined) {
    if (visible === original) delete entry[spanKey];
    else entry[spanKey] = original;
    cell.colSpan = visible;
  }
  return original;
}
function isNativeInteractive(target) {
  return target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement || target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}
// aria-controls names one ID here. Only explicit data targets can use
// selector syntax. Simultaneous references must resolve to the same node.
function controlledTarget(trigger, ...attributes) {
  let resolved = null;
  for (const name of [
    ...attributes,
    "aria-controls"
  ]){
    const value = trigger.getAttribute(name)?.trim();
    if (!value) continue;
    const selector = name !== "aria-controls" && /^[.\[]/.test(value) ? value : "#" + CSS.escape(name === "aria-controls" ? value : value.replace(/^#/, ""));
    const nodes = safeDocumentQueryAll(selector);
    if (nodes.length !== 1 || resolved && nodes[0] !== resolved) return null;
    resolved = nodes[0];
  }
  return resolved;
}
function safeScopedQueryAll(root, selector) {
  if (!root || !selector) return [];
  try {
    return Array.from(root instanceof HTMLFormElement ? Element.prototype.querySelectorAll.call(root, selector) : root.querySelectorAll(selector));
  } catch  {
    return [];
  }
}
function safeDocumentQueryAll(selector) {
  return safeScopedQueryAll(document, selector);
}

(()=>{
  "use strict";
  function isWysiwygDisabled(target) {
    const root = editorRoot(target);
    return Boolean(root && (isDisabledInteraction(root) || root.matches(".adlaire-wysiwyg-readonly,.adlaire-wysiwyg-locked,.adlaire-wysiwyg-disabled") || root.getAttribute("aria-readonly") === "true" || root.getAttribute("aria-busy") === "true"));
  }
  function hookSelector(attribute) {
    return `[${attribute}]`;
  }
  function wysiwygClickBinding(attribute, handle) {
    return {
      selector: hookSelector(attribute),
      handle
    };
  }
  function closestBoundTrigger(source, bindings) {
    if (!source) return null;
    const trigger = source.closest(bindings.map((b)=>b.selector).join(","));
    if (!trigger || editorRoot(trigger) !== editorRoot(source) || trigger.matches(".adlaire-wysiwyg") || isDisabledInteraction(trigger) || isWysiwygDisabled(trigger)) return null;
    const binding = bindings.find((b)=>trigger.matches(b.selector));
    return binding ? [
      trigger,
      binding
    ] : null;
  }
  function editorRoot(element) {
    return element.closest(".adlaire-wysiwyg");
  }
  function editorItems(root, selector) {
    return safeScopedQueryAll(root, selector).filter((item)=>root && editorRoot(item) === editorRoot(root));
  }
  function childControl(source, parent) {
    const control = source?.closest("button,a[href],input,select,textarea,[contenteditable=true],[role=button]");
    return !!control && control !== parent && parent?.contains(control);
  }
  function editingText(source) {
    return source?.closest("input,textarea,select") || (source instanceof HTMLElement ? source.isContentEditable : source?.parentElement?.isContentEditable);
  }
  function syncModeEntry(root) {
    const items = editorItems(root, "[data-adlaire-wysiwyg-mode]");
    const available = items.filter(isAvailableItem);
    const entry = available.find((item)=>item.getAttribute("data-adlaire-wysiwyg-mode") === root.getAttribute("data-adlaire-wysiwyg-mode")) ?? available[0];
    for (const item of items)item.tabIndex = item === entry ? 0 : -1;
  }
  function setMode(root, mode) {
    if (root.getAttribute("data-adlaire-wysiwyg-mode") !== mode) {
      root.setAttribute("data-adlaire-wysiwyg-mode", mode);
    }
    editorItems(root, "[data-adlaire-wysiwyg-mode]").forEach((trigger)=>{
      const selected = trigger.getAttribute("data-adlaire-wysiwyg-mode") === mode;
      setBooleanAttribute(trigger, "aria-pressed", selected);
      trigger.classList.toggle("is-selected", selected);
    });
    syncModeEntry(root);
  }
  function targetFor(trigger) {
    const target = controlledTarget(trigger, "data-adlaire-wysiwyg-target");
    return target && editorRoot(target) === editorRoot(trigger) ? target : null;
  }
  const wysiwygPrimaryClickBindings = [
    wysiwygClickBinding("data-adlaire-wysiwyg-mode", selectMode),
    wysiwygClickBinding("data-adlaire-wysiwyg-toggle", togglePanel),
    wysiwygClickBinding("data-adlaire-wysiwyg-toolbar-group", selectToolbarGroup)
  ];
  const wysiwygSelectionClickBindings = [
    wysiwygClickBinding("data-adlaire-wysiwyg-select", selectBlock),
    wysiwygClickBinding("data-adlaire-wysiwyg-slash-item", selectMenuItem),
    wysiwygClickBinding("data-adlaire-wysiwyg-suggestion", selectSuggestion)
  ];
  function handleFirstWysiwygClick(source, bindings) {
    const match = closestBoundTrigger(source, bindings);
    if (!match) return false;
    const [trigger, binding] = match;
    if (childControl(source, trigger)) return false;
    binding.handle(trigger);
    return true;
  }
  document.addEventListener("click", (event)=>{
    const target = eventSourceElement(event);
    if (editingText(target)) return;
    if (handleFirstWysiwygClick(target, wysiwygPrimaryClickBindings)) return;
    handleFirstWysiwygClick(target, wysiwygSelectionClickBindings);
  });
  document.addEventListener("keydown", (event)=>{
    if (event.defaultPrevented || event.isComposing) return;
    if (closeWysiwygSurface(event)) return;
    const source = eventSourceElement(event);
    if (source && (isWysiwygDisabled(source) || editingText(source))) return;
    if (moveCompositeSelection(event)) return;
    moveWysiwygControlSelection(event);
  });
  function selectMode(modeTrigger) {
    const root = editorRoot(modeTrigger);
    const mode = modeTrigger.getAttribute("data-adlaire-wysiwyg-mode");
    if (root && mode) setMode(root, mode);
  }
  const panelOpeners = new WeakMap();
  function togglePanel(toggle) {
    const panel = targetFor(toggle);
    if (!panel || editorRoot(toggle) !== editorRoot(panel)) return;
    const opening = panel.hidden || panel.getAttribute("aria-hidden") === "true";
    if (opening && toggle instanceof HTMLElement) {
      panelOpeners.set(panel, toggle);
    }
    setPanelState(toggle, panel, opening);
  }
  function setPanelState(toggle, panel, open) {
    if (!open) panelOpeners.delete(panel);
    const root = editorRoot(toggle);
    const controls = root ? editorItems(root, "[data-adlaire-wysiwyg-toggle]") : [
      toggle
    ];
    for (const button of controls){
      if (targetFor(button) !== panel) continue;
      setBooleanAttribute(button, "aria-expanded", open);
      button.classList.toggle("is-selected", open);
    }
    setOpenState(panel, open);
    setBooleanAttribute(panel, "aria-hidden", !open);
    panel.setAttribute("data-adlaire-disclosure-state", open ? "open" : "closed");
  }
  function closeWysiwygSurface(event) {
    if (event.key !== "Escape") return false;
    const source = eventSourceElement(event);
    const root = source ? editorRoot(source) : null;
    if (!root) return false;
    const toggles = editorItems(root, "[data-adlaire-wysiwyg-toggle][aria-expanded='true']").filter((toggle)=>editorRoot(toggle) === root && targetFor(toggle));
    const panels = editorItems(root, ".adlaire-wysiwyg-mobile-sheet, .adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel, [data-adlaire-disclosure-state=open]").filter((panel)=>!panel.hidden);
    // A toggle may already have been detached. Find the innermost open
    // panel containing focus independently of the remaining toggles.
    const focused = panels.findLast((panel)=>panel.contains(source));
    const active = toggles.findLast((el)=>el === source || targetFor(el)?.contains(source));
    const toggle = active ?? toggles.at(-1);
    const panel = focused ?? (toggle && targetFor(toggle)) ?? panels.at(-1);
    if (!panel) return false;
    event.preventDefault();
    const controls = editorItems(root, "[data-adlaire-wysiwyg-toggle]").filter((el)=>targetFor(el) === panel);
    const opener = panelOpeners.get(panel);
    if (controls.length) setPanelState(controls[0], panel, false);
    else {
      panelOpeners.delete(panel);
      setOpenState(panel, false);
      setBooleanAttribute(panel, "aria-hidden", true);
      if (panel.hasAttribute("data-adlaire-disclosure-state")) {
        panel.dataset.adlaireDisclosureState = "closed";
      }
    }
    const restore = opener && controls.includes(opener) && isAvailableItem(opener) ? opener : controls.find(isAvailableItem);
    if (restore) restore.focus();
    else if (focused) {
      editorItems(root, "button, [href], input, select, textarea, [contenteditable], [tabindex]").find((item)=>isAvailableItem(item) && (item.tabIndex >= 0 || item.isContentEditable))?.focus();
    }
    return true;
  }
  function selectToolbarGroup(trigger) {
    const root = trigger.closest(".adlaire-wysiwyg-toolbar") ?? editorRoot(trigger);
    if (!root) return;
    const group = trigger.getAttribute("data-adlaire-wysiwyg-toolbar-group") ?? "";
    editorItems(root, "[data-adlaire-wysiwyg-toolbar-group]").forEach((item)=>{
      const selected = item === trigger;
      setBooleanAttribute(item, "aria-pressed", selected);
      item.setAttribute("tabindex", selected ? "0" : "-1");
      item.classList.toggle("is-selected", selected);
    });
    root.setAttribute("data-adlaire-toolbar-group", group);
  }
  function selectBlock(selectable) {
    const root = editorRoot(selectable);
    if (!root) return;
    editorItems(root, "[data-adlaire-wysiwyg-select], .adlaire-wysiwyg-block-selected").forEach((item)=>{
      const selected = item === selectable;
      item.classList.toggle("adlaire-wysiwyg-block-selected", selected);
      setBooleanAttribute(item, "aria-selected", selected);
      if (item instanceof HTMLElement) {
        item.setAttribute("tabindex", selected ? "0" : "-1");
      }
    });
  }
  function selectMenuItem(item) {
    selectCompositeItem(item, ".adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-mobile-sheet", "[data-adlaire-wysiwyg-slash-item], .adlaire-wysiwyg-slash-item");
  }
  function selectSuggestion(item) {
    selectCompositeItem(item, ".adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel", "[data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion");
  }
  function selectCompositeItem(item, rootSelector, itemSelector, focusSelected = true) {
    const root = item.closest(rootSelector) ?? editorRoot(item);
    if (!root) return;
    editorItems(root, itemSelector).forEach((option)=>{
      if ((option.closest(rootSelector) ?? editorRoot(option)) !== root) return;
      const selected = option === item;
      setBooleanAttribute(option, "aria-selected", selected);
      if (option.classList.contains("adlaire-wysiwyg-command-item")) {
        option.classList.toggle("adlaire-wysiwyg-command-active", selected);
      }
      option.setAttribute("tabindex", selected ? "0" : "-1");
      option.classList.toggle("is-selected", selected);
      if (focusSelected && selected && option instanceof HTMLElement) {
        option.focus();
      }
    });
  }
  function moveCompositeSelection(event) {
    const source = eventSourceElement(event);
    const item = source?.closest("[data-adlaire-wysiwyg-slash-item], [data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-slash-item, .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion");
    if (!(item instanceof HTMLElement) || childControl(source, item)) {
      return false;
    }
    const owner = ".adlaire-wysiwyg-mobile-sheet, .adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel";
    const root = item.closest(owner);
    if (!root) return false;
    const items = editorItems(root, "[data-adlaire-wysiwyg-slash-item], [data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-slash-item, .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion").filter((option)=>option.closest(owner) === root && isAvailableItem(option));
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
    selectCompositeItem(items[next], owner, "[data-adlaire-wysiwyg-slash-item], [data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-slash-item, .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion");
    return true;
  }
  function moveWysiwygControlSelection(event) {
    const source = eventSourceElement(event);
    const item = source?.closest("[data-adlaire-wysiwyg-mode], [data-adlaire-wysiwyg-toolbar-group], [data-adlaire-wysiwyg-select]");
    if (!(item instanceof HTMLElement) || childControl(source, item) || item.matches(".adlaire-wysiwyg") || isDisabledInteraction(item) || isWysiwygDisabled(item)) return false;
    if (event.key === "Enter" || event.key === " ") {
      if (isNativeInteractive(item)) return false;
      event.preventDefault();
      item.click();
      return true;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "ArrowUp" && event.key !== "ArrowDown" && event.key !== "Home" && event.key !== "End") return false;
    const selector = item.hasAttribute("data-adlaire-wysiwyg-mode") ? "[data-adlaire-wysiwyg-mode]" : item.hasAttribute("data-adlaire-wysiwyg-toolbar-group") ? "[data-adlaire-wysiwyg-toolbar-group]" : "[data-adlaire-wysiwyg-select]";
    const root = item.closest(".adlaire-wysiwyg-toolbar") ?? editorRoot(item);
    const items = editorItems(root, selector).filter(isAvailableItem);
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
  function initializeCompositeState(rootSelector, itemSelector, scope = document) {
    safeScopedQueryAll(scope, rootSelector).forEach((root)=>{
      const owned = editorItems(root, itemSelector).filter((item)=>item.closest(rootSelector) === root);
      const items = owned.filter(isAvailableItem);
      for (const item of owned){
        if (!items.includes(item)) {
          item.tabIndex = -1;
          setBooleanAttribute(item, "aria-selected", false);
          item.classList.toggle("is-selected", false);
          item.classList.toggle("adlaire-wysiwyg-command-active", false);
        }
      }
      const selected = items.find((item)=>item.getAttribute("aria-selected") === "true" || item.classList.contains("is-selected")) ?? items[0];
      if (selected) {
        selectCompositeItem(selected, rootSelector, itemSelector, false);
      }
    });
  }
  function syncEntries(root) {
    const mode = root.getAttribute("data-adlaire-wysiwyg-mode");
    if (mode) setMode(root, mode);
    else syncModeEntry(root);
    for (const [selector, attribute] of [
      [
        "[data-adlaire-wysiwyg-select]",
        "aria-selected"
      ],
      [
        "[data-adlaire-wysiwyg-toolbar-group]",
        "aria-pressed"
      ]
    ]){
      const items = editorItems(root, selector);
      const available = items.filter(isAvailableItem);
      const entry = available.find((item)=>item.getAttribute(attribute) === "true") ?? available[0];
      for (const item of items)item.tabIndex = item === entry ? 0 : -1;
    }
    initializeCompositeState(".adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-mobile-sheet", "[data-adlaire-wysiwyg-slash-item], .adlaire-wysiwyg-slash-item", root);
    initializeCompositeState(".adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel", "[data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion", root);
  }
  function initializeWysiwygState() {
    safeScopedQueryAll(document, ".adlaire-wysiwyg").forEach((root)=>{
      if (root.matches(".adlaire-wysiwyg-readonly,.adlaire-wysiwyg-locked")) {
        setBooleanAttribute(root, "aria-readonly", true);
      }
      const mode = root.getAttribute("data-adlaire-wysiwyg-mode");
      if (mode) setMode(root, mode);
      const selectedToolbarGroup = editorItems(root, "[data-adlaire-wysiwyg-toolbar-group]").find((item)=>item.getAttribute("aria-pressed") === "true" || item.classList.contains("is-selected"));
      if (selectedToolbarGroup) selectToolbarGroup(selectedToolbarGroup);
      const selectedBlock = editorItems(root, "[data-adlaire-wysiwyg-select][aria-selected='true'], .adlaire-wysiwyg-block-selected")[0];
      if (selectedBlock) selectBlock(selectedBlock);
      syncEntries(root);
    });
  }
  new MutationObserver((records)=>{
    const roots = new Set();
    for (const record of records){
      if (!(record.target instanceof Element)) continue;
      const owner = editorRoot(record.target);
      if (owner) roots.add(owner);
      for (const node of record.type === "childList" ? Array.from(record.addedNodes) : [
        record.target
      ]){
        if (!(node instanceof Element)) continue;
        if (node.matches(".adlaire-wysiwyg")) roots.add(node);
        for (const nested of safeScopedQueryAll(node, ".adlaire-wysiwyg")){
          roots.add(nested);
        }
      }
    }
    for (const root of roots)syncEntries(root);
  }).observe(document, {
    subtree: true,
    childList: true,
    attributeFilter: [
      "disabled",
      "aria-disabled",
      "inert",
      "hidden",
      "aria-hidden",
      "style",
      "class",
      "data-adlaire-wysiwyg-mode"
    ]
  });
  initializeWysiwygState();
  initializeCompositeState(".adlaire-wysiwyg-slash-menu, .adlaire-wysiwyg-mobile-sheet", "[data-adlaire-wysiwyg-slash-item], .adlaire-wysiwyg-slash-item");
  initializeCompositeState(".adlaire-wysiwyg-suggestion-card, .adlaire-wysiwyg-assist-panel", "[data-adlaire-wysiwyg-suggestion], .adlaire-wysiwyg-suggestion, .adlaire-wysiwyg-assist-suggestion");
  safeScopedQueryAll(document, "[data-adlaire-wysiwyg-toggle][aria-expanded]").forEach((toggle)=>{
    const panel = targetFor(toggle);
    if (panel && editorRoot(toggle) === editorRoot(panel)) {
      setPanelState(toggle, panel, toggle.getAttribute("aria-expanded") === "true");
    }
  });
})();
})();
