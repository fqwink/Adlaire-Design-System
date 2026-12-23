/* Adlaire-Design content interactions */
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
function isDisabledInteraction(target) {
  return !!target.closest("[inert], [aria-disabled=true], [hidden]") || target.hasAttribute("disabled") || target.matches?.(":disabled") || target.getAttribute("aria-disabled") === "true";
}
function closestBoundTrigger(source, bindings, startIndex = 0) {
  if (!source) return null;
  for(let index = startIndex; index < bindings.length; index += 1){
    const binding = bindings[index];
    const trigger = source.closest(binding.selector);
    if (trigger && !isDisabledInteraction(trigger)) {
      return [
        trigger,
        binding,
        index
      ];
    }
  }
  return null;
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
function safeDocumentQuery(selector) {
  if (!selector) return null;
  try {
    return document.querySelector(selector);
  } catch  {
    return null;
  }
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
const writeClipboardText = (()=>{
  const copyRequests = new WeakMap();
  return async function writeClipboardText(copy, text, status = null) {
    const token = Symbol();
    copyRequests.set(copy, token);
    if (status) copyRequests.set(status, token);
    copy.removeAttribute("data-adlaire-copied");
    copy.classList.remove("is-selected");
    if (status) status.textContent = "";
    try {
      const clipboard = navigator.clipboard;
      await clipboard.writeText(text);
    } catch  {
      if (status && copyRequests.get(status) === token && copyRequests.get(copy) === token) {
        status.textContent = "Copy unavailable";
      }
      return;
    }
    if (copyRequests.get(copy) !== token) return;
    copy.setAttribute("data-adlaire-copied", "true");
    copy.classList.add("is-selected");
    if (status && copyRequests.get(status) === token) {
      status.textContent = "Copied";
    }
    globalThis.setTimeout(()=>{
      if (copyRequests.get(copy) !== token) return;
      copy.removeAttribute("data-adlaire-copied");
      copy.classList.remove("is-selected");
      if (status?.textContent === "Copied" && copyRequests.get(status) === token) status.textContent = "";
    }, 2000);
  };
})();
(()=>{
  "use strict";
  function hookSelector(attribute) {
    return `[${attribute}]`;
  }
  function contentClickBinding(attribute, handle) {
    return {
      selector: hookSelector(attribute),
      handle
    };
  }
  function cellText(row, index) {
    let column = 0;
    for (const cell of Array.from(row.cells)){
      column += logicalSpan(cell);
      if (column > index) return cell.textContent?.trim() ?? "";
    }
    return "";
  }
  function columnIndex(header) {
    let index = 0;
    for(let cell = header.previousElementSibling; cell; cell = cell.previousElementSibling){
      index += cell instanceof HTMLTableCellElement ? cell.colSpan : 1;
    }
    return index;
  }
  // Compare decimal strings without rounding through IEEE 754.
  function compareDecimal(left, right) {
    function parts(text) {
      const [whole, fraction = ""] = text.replace(/^[+-]/, "").split(".");
      const digits = whole.replace(/^0+/, "") || "0";
      const tail = fraction.replace(/0+$/, "");
      const sign = text.startsWith("-") && (digits !== "0" || tail) ? -1 : 1;
      return {
        digits,
        tail,
        sign
      };
    }
    const a = parts(left), b = parts(right);
    if (a.sign !== b.sign) return a.sign - b.sign;
    const compare = (x, y)=>x === y ? 0 : x < y ? -1 : 1;
    return a.sign * (a.digits.length - b.digits.length || compare(a.digits, b.digits) || compare(a.tail, b.tail));
  }
  function sortValue(text, type) {
    if (type === "number") {
      return /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text) ? text.replaceAll(",", "") : NaN;
    }
    if (type === "date") {
      const time = Date.parse(text);
      return /^\d{4}-\d\d-\d\d$/.test(text) && Number.isFinite(time) && new Date(time).toISOString().startsWith(text) ? time : NaN;
    }
    return text;
  }
  function compareRows(index, direction, type) {
    const cache = new Map();
    function key(row) {
      if (cache.has(row)) return cache.get(row);
      const text = cellText(row, index);
      const raw = sortValue(text, type);
      const value = !text || typeof raw === "number" && !Number.isFinite(raw) ? null : raw;
      cache.set(row, value);
      return value;
    }
    return (left, right)=>{
      const a = key(left), b = key(right);
      if (a === null || b === null) {
        return Number(a === null) - Number(b === null);
      }
      const result = type === "number" ? compareDecimal(String(a), String(b)) : typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
      return direction === "desc" ? -result : result;
    };
  }
  function sortBodies(table, headers, active, multi) {
    const keys = headers.filter((h)=>h === active || multi && h.matches("[aria-sort=ascending], [aria-sort=descending]") && (h.hasAttribute("data-adlaire-sort") || h.querySelector("[data-adlaire-sort]")) && h.hasAttribute("data-adlaire-sort-order")).sort((a, b)=>Number(a.getAttribute("data-adlaire-sort-order")) - Number(b.getAttribute("data-adlaire-sort-order"))).map((h)=>compareRows(columnIndex(h), h.getAttribute("aria-sort") === "descending" ? "desc" : "asc", sortType(h) ?? "text"));
    for (const body of Array.from(table.tBodies)){
      const rows = Array.from(body.rows).sort((a, b)=>{
        for (const compare of keys){
          const result = compare(a, b);
          if (result) return result;
        }
        return 0;
      });
      const fragment = document.createDocumentFragment();
      for (const row of rows)fragment.appendChild(row);
      body.appendChild(fragment);
    }
  }
  const contentClickBindings = [
    contentClickBinding("data-adlaire-sort", sortTable),
    contentClickBinding("data-adlaire-code-copy", copyCodeBlock),
    contentClickBinding("data-adlaire-code-line", selectCodeLine),
    contentClickBinding("data-adlaire-toc-link", selectTocLink)
  ];
  function handleEveryContentClick(source) {
    let match = closestBoundTrigger(source, contentClickBindings);
    while(match){
      const [trigger, binding, index] = match;
      binding.handle(trigger);
      match = closestBoundTrigger(source, contentClickBindings, index + 1);
    }
  }
  document.addEventListener("click", (event)=>{
    handleEveryContentClick(eventSourceElement(event));
  });
  document.addEventListener("keydown", (event)=>{
    if (event.defaultPrevented || event.isComposing) return;
    const origin = eventSourceElement(event);
    if (origin instanceof HTMLElement && [
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End"
    ].includes(event.key)) {
      const code = origin.hasAttribute("data-adlaire-code-line");
      const group = origin.closest(code ? ".adlaire-git-code-view" : "[data-adlaire-toc], .adlaire-toc, .legal-toc");
      const items = safeScopedQueryAll(group, code ? "[data-adlaire-code-line]" : "[data-adlaire-toc-link], .legal-toc-link").filter((item)=>isAvailableItem(item) && item.closest(code ? ".adlaire-git-code-view" : tocSelector) === group);
      const index = items.indexOf(origin);
      if (index >= 0) {
        event.preventDefault();
        const next = items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (items.length + index + (event.key === "ArrowUp" ? -1 : 1)) % items.length];
        if (code) {
          selectCodeLine(next);
        } else {
          // Arrow navigation only moves focus. The hash determines the current location.
          for (const item of items)item.tabIndex = item === next ? 0 : -1;
          next.focus();
        }
        return;
      }
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const source = eventSourceElement(event);
    if (source && isNativeInteractive(source)) return;
    const trigger = source?.closest("[data-adlaire-sort], [data-adlaire-code-line], [data-adlaire-toc-link]");
    if (!(trigger instanceof HTMLElement) || isDisabledInteraction(trigger)) {
      return;
    }
    event.preventDefault();
    trigger.click();
  });
  // Reject ambiguous layouts before changing either row order or the ARIA state.
  function sortType(cell) {
    const values = [
      cell,
      ...Array.from(cell.querySelectorAll("[data-adlaire-sort]"))
    ].filter((el)=>el.closest("table") === cell.closest("table")).map((el)=>el.getAttribute("data-adlaire-sort")).filter(Boolean);
    return new Set(values).size > 1 ? null : values[0] || "text";
  }
  function sortableLayout(table) {
    if ((table.tHead?.rows.length ?? 0) > 1) return false;
    for (const row of Array.from(table.rows)){
      if (row.closest("table") !== table) continue;
      if (row.matches(".adlaire-data-grid-detail-row") || Array.from(row.cells).some((cell)=>cell.rowSpan !== 1 || cell.matches("th") && !sortType(cell))) return false;
    }
    return true;
  }
  function sortTable(header) {
    const columnHeader = header.closest("th") ?? header;
    const table = columnHeader.closest("table");
    const body = table?.tBodies[0] ?? null;
    if (!table || !body || !columnHeader.parentElement || !sortableLayout(table) || isDisabledInteraction(header)) return;
    const headers = Array.from(columnHeader.parentElement.children);
    const index = columnIndex(columnHeader);
    const direction = columnHeader.getAttribute("aria-sort") === "ascending" ? "desc" : "asc";
    const type = sortType(columnHeader);
    if (!type) return;
    const multiSort = table.getAttribute("data-adlaire-sort-multi") === "true";
    if (!multiSort) {
      headers.forEach((item)=>{
        item.removeAttribute("aria-sort");
        item.removeAttribute("data-adlaire-sort-order");
        item.classList.remove("is-selected");
      });
    }
    columnHeader.setAttribute("aria-sort", direction === "asc" ? "ascending" : "descending");
    columnHeader.setAttribute("data-adlaire-sort-order", String(sortOrder(headers, columnHeader, multiSort)));
    columnHeader.classList.add("is-selected");
    sortBodies(table, headers, columnHeader, multiSort);
    table.setAttribute("data-adlaire-sort-state", `${index}:${direction}:${type}`);
    writeSortStatus(header, columnHeader, table, direction, multiSort);
  }
  function writeSortStatus(source, columnHeader, table, direction, multiSort) {
    const status = safeDocumentQuery(source.getAttribute("data-adlaire-sort-status") ?? table.getAttribute("data-adlaire-sort-status"));
    if (status) {
      if (!status.hasAttribute("aria-live")) {
        status.setAttribute("aria-live", "polite");
      }
      if (!status.hasAttribute("role")) status.setAttribute("role", "status");
      const order = columnHeader.getAttribute("data-adlaire-sort-order");
      status.textContent = `${columnHeader.textContent?.trim() ?? "Column"} sorted ${direction === "asc" ? "ascending" : "descending"}${multiSort && order ? `, priority ${order}` : ""}`;
    }
  }
  function sortOrder(headers, columnHeader, multiSort) {
    if (!multiSort) return 1;
    const priority = (item)=>{
      const value = Number(item.getAttribute("data-adlaire-sort-order"));
      return Number.isSafeInteger(value) && value > 0 ? value : Infinity;
    };
    const active = headers.filter((item)=>item === columnHeader || item.matches("[aria-sort=ascending],[aria-sort=descending]") && (item.hasAttribute("data-adlaire-sort") || item.querySelector("[data-adlaire-sort]")));
    active.sort((a, b)=>priority(a) - priority(b));
    active.forEach((item, index)=>item.setAttribute("data-adlaire-sort-order", String(index + 1)));
    return active.indexOf(columnHeader) + 1;
  }
  function initializeSortState() {
    const initialized = new Set();
    safeDocumentQueryAll("th[aria-sort], [data-adlaire-sort][aria-sort]").forEach((sortTarget)=>{
      const columnHeader = sortTarget.closest("th") ?? sortTarget;
      const table = columnHeader.closest("table");
      if (!(table instanceof HTMLTableElement) || !columnHeader.parentElement) return;
      if (!sortableLayout(table) || initialized.has(columnHeader) || !columnHeader.matches("[aria-sort=ascending], [aria-sort=descending]") || !columnHeader.hasAttribute("data-adlaire-sort") && !columnHeader.querySelector("[data-adlaire-sort]")) return;
      if (table.getAttribute("data-adlaire-sort-multi") !== "true" && initialized.has(table)) return;
      initialized.add(table);
      initialized.add(columnHeader);
      const headers = Array.from(columnHeader.parentElement.children);
      const index = columnIndex(columnHeader);
      if (index < 0) return;
      const direction = columnHeader.getAttribute("aria-sort") === "descending" ? "desc" : "asc";
      const type = sortType(columnHeader);
      if (!type) return;
      const multiSort = table.getAttribute("data-adlaire-sort-multi") === "true";
      if (multiSort || !columnHeader.hasAttribute("data-adlaire-sort-order")) {
        columnHeader.setAttribute("data-adlaire-sort-order", String(sortOrder(headers, columnHeader, multiSort)));
      }
      columnHeader.classList.add("is-selected");
      table.setAttribute("data-adlaire-sort-state", `${index}:${direction}:${type}`);
      sortBodies(table, headers, columnHeader, multiSort);
      writeSortStatus(sortTarget, columnHeader, table, direction, multiSort);
    });
  }
  function copyCodeBlock(copy) {
    const selector = copy.getAttribute("data-adlaire-code-copy");
    const statusSelector = copy.getAttribute("data-adlaire-code-copy-status");
    const target = selector ? safeDocumentQuery(selector) : copy.closest(".adlaire-code-block");
    const status = safeDocumentQuery(statusSelector);
    syncCopyStatus(status);
    if (target) {
      void writeClipboardText(copy, target.querySelector("pre code, pre")?.textContent ?? target.textContent ?? "", status);
    } else if (status) status.textContent = "Copy unavailable";
  }
  function syncCopyStatus(status) {
    if (!status) return;
    if (!status.hasAttribute("aria-live")) {
      status.setAttribute("aria-live", "polite");
    }
    if (!status.hasAttribute("role")) status.setAttribute("role", "status");
  }
  function selectCodeLine(line, focus = true) {
    const viewer = line.closest(".adlaire-git-code-view");
    if (!viewer) return;
    safeScopedQueryAll(viewer, "[data-adlaire-code-line], .adlaire-git-line-highlight").forEach((item)=>{
      if (item.closest(".adlaire-git-code-view") !== viewer) return;
      if (item instanceof HTMLElement) {
        item.setAttribute("tabindex", item === line ? "0" : "-1");
      }
      item.classList.remove("adlaire-git-line-highlight");
      item.setAttribute("aria-selected", "false");
    });
    line.classList.add("adlaire-git-line-highlight");
    line.setAttribute("aria-selected", "true");
    if (focus && line instanceof HTMLElement && document.activeElement !== line) {
      line.focus();
    }
  }
  const tocSelector = "[data-adlaire-toc], .adlaire-toc, .legal-toc";
  const tocItemSelector = "[data-adlaire-toc-link], .legal-toc-link";
  function tocLinks(root) {
    return safeScopedQueryAll(root, tocItemSelector).filter((item)=>(item.closest(tocSelector) ?? document) === root);
  }
  function showTocSelection(items, current, location1) {
    const stop = current instanceof HTMLElement && isAvailableItem(current) ? current : items.find(isAvailableItem);
    for (const item of items){
      if (item === current) {
        item.setAttribute("aria-current", location1 ? "location" : "true");
      } else item.removeAttribute("aria-current");
      item.tabIndex = item === stop ? 0 : -1;
      item.classList.toggle("is-selected", item === current);
    }
  }
  function selectTocLink(link) {
    const items = tocLinks(link.closest(tocSelector) ?? document);
    showTocSelection(items, link, link.matches('a[href^="#"]'));
  }
  function syncTocLocation() {
    for (const root of safeDocumentQueryAll(tocSelector)){
      const items = tocLinks(root);
      const links = items.filter((item)=>item.matches('a[href^="#"]'));
      if (!links.length) continue;
      const current = links.find((link)=>location.hash && link.getAttribute("href") === location.hash);
      showTocSelection(items, current, true);
    }
  }
  function initializeTocState() {
    for (const root of safeDocumentQueryAll(tocSelector)){
      const items = tocLinks(root);
      if (items.some((item)=>item.matches('a[href^="#"]'))) continue;
      const current = items.find((item)=>item.matches("[aria-current=true],.is-selected"));
      if (current) selectTocLink(current);
    }
    syncTocLocation();
    globalThis.addEventListener("hashchange", syncTocLocation);
    new MutationObserver((records)=>{
      if (records.some(({ target })=>target instanceof Element && (target.closest(tocSelector) || target.querySelector(tocSelector)))) syncTocLocation();
    }).observe(document, {
      subtree: true,
      childList: true,
      attributeFilter: [
        "hidden",
        "style",
        "class",
        "inert",
        "aria-disabled",
        "aria-hidden"
      ]
    });
  }
  function initializeCopyStatus() {
    safeDocumentQueryAll("[data-adlaire-code-copy][data-adlaire-code-copy-status]").forEach((copy)=>{
      syncCopyStatus(safeDocumentQuery(copy.getAttribute("data-adlaire-code-copy-status")));
    });
  }
  function initializeCodeLineState() {
    safeDocumentQueryAll("[data-adlaire-code-line]").forEach((line)=>{
      if (!line.hasAttribute("tabindex")) line.setAttribute("tabindex", "0");
      if (!line.hasAttribute("role")) line.setAttribute("role", "option");
      if (!line.hasAttribute("aria-selected")) {
        setBooleanAttribute(line, "aria-selected", false);
      }
    });
    safeDocumentQueryAll(".adlaire-git-code-view").forEach((viewer)=>{
      if (!viewer.hasAttribute("role")) viewer.setAttribute("role", "listbox");
      const selected = safeScopedQueryAll(viewer, "[data-adlaire-code-line], .adlaire-git-line-highlight").filter((item)=>item.closest(".adlaire-git-code-view") === viewer).find((line)=>line.getAttribute("aria-selected") === "true" || line.classList.contains("adlaire-git-line-highlight"));
      if (selected) selectCodeLine(selected, false);
    });
  }
  initializeSortState();
  initializeCopyStatus();
  initializeTocState();
  initializeCodeLineState();
})();
})();
