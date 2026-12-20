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
  target.setAttribute(attribute, booleanState(active));
}
function setOpenState(target, open) {
  target.hidden = !open;
  target.classList.toggle("is-open", open);
}
function isDisabledInteraction(target) {
  return !!target.closest("[inert], [aria-disabled=true], [hidden]") || target.hasAttribute("disabled") || target.matches?.(":disabled") || target.getAttribute("aria-disabled") === "true";
}
function isNativeInteractive(target) {
  return target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement || target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}
function safeDocumentQuery(selector) {
  if (!selector) return null;
  try {
    return document.querySelector(selector);
  } catch  {
    return null;
  }
}
function safeScopedQuery(root, selector) {
  if (!root || !selector) return null;
  try {
    return root.querySelector(selector);
  } catch  {
    return null;
  }
}
function safeScopedQueryAll(root, selector) {
  if (!root || !selector) return [];
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch  {
    return [];
  }
}
function safeDocumentQueryAll(selector) {
  return safeScopedQueryAll(document, selector);
}
function setOptionalText(target, value) {
  if (target) target.textContent = value;
}
const copyRequests = new WeakMap();
async function writeClipboardText(copy, text, status = null) {
  const token = Symbol();
  copyRequests.set(copy, token);
  copy.removeAttribute("data-adlaire-copied");
  copy.classList.remove("is-selected");
  if (status) status.textContent = "";
  try {
    const clipboard = navigator.clipboard;
    await clipboard.writeText(text);
  } catch  {
    if (status && copyRequests.get(copy) === token) {
      status.textContent = "Copy unavailable";
    }
    return;
  }
  if (copyRequests.get(copy) !== token) return;
  copy.setAttribute("data-adlaire-copied", "true");
  copy.classList.add("is-selected");
  if (status) status.textContent = "Copied";
  window.setTimeout(()=>{
    if (copyRequests.get(copy) !== token) return;
    copy.removeAttribute("data-adlaire-copied");
    copy.classList.remove("is-selected");
    if (status?.textContent === "Copied") status.textContent = "";
  }, 2000);
}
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
  function cellText(row, index) {
    const cell = row.children[index];
    return cell?.textContent?.trim() ?? "";
  }
  function compareRows(index, direction, type) {
    const cache = new Map();
    function key(row) {
      if (cache.has(row)) return cache.get(row);
      const text = cellText(row, index);
      const raw = type === "number" ? Number(text.replace(/,/g, "")) : type === "date" ? Date.parse(text) : text;
      const value = !text || typeof raw === "number" && !Number.isFinite(raw) ? null : raw;
      cache.set(row, value);
      return value;
    }
    return (left, right)=>{
      const a = key(left), b = key(right);
      if (a === null || b === null) {
        return Number(a === null) - Number(b === null);
      }
      const result = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
      return direction === "desc" ? -result : result;
    };
  }
  function sortBodies(table, headers, active, multi) {
    const keys = headers.filter((h)=>h === active || multi && h.hasAttribute("aria-sort") && h.hasAttribute("data-adlaire-sort-order")).sort((a, b)=>Number(a.getAttribute("data-adlaire-sort-order")) - Number(b.getAttribute("data-adlaire-sort-order"))).map((h)=>compareRows(headers.indexOf(h), h.getAttribute("aria-sort") === "descending" ? "desc" : "asc", h.getAttribute("data-adlaire-sort") ?? h.querySelector("[data-adlaire-sort]")?.getAttribute("data-adlaire-sort") ?? "text"));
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
  function sortTable(header) {
    const columnHeader = header.closest("th") ?? header;
    const table = columnHeader.closest("table");
    const body = table?.tBodies[0] ?? null;
    if (!table || !body || !columnHeader.parentElement) return;
    const headers = Array.from(columnHeader.parentElement.children);
    const index = headers.indexOf(columnHeader);
    const direction = columnHeader.getAttribute("aria-sort") === "ascending" ? "desc" : "asc";
    const type = header.getAttribute("data-adlaire-sort") ?? columnHeader.getAttribute("data-adlaire-sort") ?? "text";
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
    const current = Number(columnHeader.getAttribute("data-adlaire-sort-order") ?? "0");
    if (Number.isFinite(current) && current > 0) return current;
    return headers.filter((item)=>item.hasAttribute("data-adlaire-sort-order")).length + 1;
  }
  function initializeSortState() {
    safeDocumentQueryAll("th[aria-sort], [data-adlaire-sort][aria-sort]").forEach((sortTarget)=>{
      const columnHeader = sortTarget.closest("th") ?? sortTarget;
      const table = columnHeader.closest("table");
      if (!(table instanceof HTMLTableElement) || !columnHeader.parentElement) return;
      const headers = Array.from(columnHeader.parentElement.children);
      const index = headers.indexOf(columnHeader);
      if (index < 0) return;
      const direction = columnHeader.getAttribute("aria-sort") === "descending" ? "desc" : "asc";
      const type = columnHeader.querySelector("[data-adlaire-sort]")?.getAttribute("data-adlaire-sort") ?? sortTarget.getAttribute("data-adlaire-sort") ?? columnHeader.getAttribute("data-adlaire-sort") ?? "text";
      const multiSort = table.getAttribute("data-adlaire-sort-multi") === "true";
      if (!columnHeader.hasAttribute("data-adlaire-sort-order")) {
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
  function selectCodeLine(line) {
    const viewer = line.closest(".adlaire-git-code-view");
    if (!viewer) return;
    safeScopedQueryAll(viewer, "[data-adlaire-code-line], .adlaire-git-line-highlight").forEach((item)=>{
      if (item instanceof HTMLElement) {
        item.setAttribute("tabindex", item === line ? "0" : "-1");
      }
      item.classList.remove("adlaire-git-line-highlight");
      item.setAttribute("aria-selected", "false");
    });
    line.classList.add("adlaire-git-line-highlight");
    line.setAttribute("aria-selected", "true");
    if (line instanceof HTMLElement && document.activeElement !== line) {
      line.focus();
    }
  }
  function selectTocLink(link) {
    const root = link.closest("[data-adlaire-toc], .adlaire-toc, .legal-toc") ?? document;
    safeScopedQueryAll(root, "[data-adlaire-toc-link], .legal-toc-link").forEach((item)=>{
      if (item === link) {
        item.setAttribute("aria-current", "true");
      } else {
        item.removeAttribute("aria-current");
      }
      if (item instanceof HTMLElement) {
        item.setAttribute("tabindex", item === link ? "0" : "-1");
      }
      item.classList.toggle("is-selected", item === link);
    });
  }
  function initializeTocState() {
    safeDocumentQueryAll("[data-adlaire-toc], .adlaire-toc, .legal-toc").forEach((root)=>{
      const current = safeScopedQueryAll(root, "[data-adlaire-toc-link], .legal-toc-link").find((item)=>item.getAttribute("aria-current") === "true" || item.classList.contains("is-selected"));
      if (current) selectTocLink(current);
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
      const selected = safeScopedQueryAll(viewer, "[data-adlaire-code-line], .adlaire-git-line-highlight").find((line)=>line.getAttribute("aria-selected") === "true" || line.classList.contains("adlaire-git-line-highlight"));
      if (selected) selectCodeLine(selected);
    });
  }
  initializeSortState();
  initializeCopyStatus();
  initializeTocState();
  initializeCodeLineState();
})();
})();
