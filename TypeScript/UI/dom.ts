/// <reference lib="dom" />
function targetElement(target: EventTarget | null): Element | null {
  return target instanceof Element ? target : null;
}

export function eventSourceElement(event: Event): Element | null {
  const fallbackTarget = event.target;
  const path = typeof event.composedPath === "function"
    ? event.composedPath()
    : [];
  for (const target of path) {
    const element = targetElement(target);
    if (element) return element;
  }
  return targetElement(fallbackTarget);
}

export function booleanState(active: boolean): "true" | "false" {
  return active ? "true" : "false";
}

export function setBooleanAttribute(
  target: Element,
  attribute: string,
  active: boolean,
): void {
  const value = booleanState(active);
  if (target.getAttribute(attribute) !== value) {
    target.setAttribute(attribute, value);
  }
}

export function setOpenState(target: HTMLElement, open: boolean): void {
  if (target.hidden !== !open) target.hidden = !open;
  target.classList.toggle("is-open", open);
}

export function isDisabledInteraction(target: Element): boolean {
  return !!target.closest("[inert], [aria-disabled=true], [hidden]") ||
    target.hasAttribute("disabled") || target.matches?.(":disabled") ||
    target.getAttribute("aria-disabled") === "true";
}

export function closestBoundTrigger<T extends { readonly selector: string }>(
  source: Element | null,
  bindings: readonly T[],
  startIndex = 0,
): [Element, T, number] | null {
  if (!source) return null;
  for (let index = startIndex; index < bindings.length; index += 1) {
    const binding = bindings[index];
    const trigger = source.closest(binding.selector);
    if (trigger && !isDisabledInteraction(trigger)) {
      return [trigger, binding, index];
    }
  }
  return null;
}

// Layout boxes account for display:none on any ancestor.
export function isAvailableItem(item: HTMLElement): boolean {
  return !isDisabledInteraction(item) && isRenderedItem(item);
}

export function isRenderedItem(item: HTMLElement): boolean {
  return !item.closest('[hidden],[aria-hidden="true"]') &&
    item.getClientRects().length > 0 &&
    getComputedStyle(item).visibility === "visible";
}

// The column manager and sorter are separate classic scripts. Keep the
// uncollapsed span on the cell only while its displayed span differs.
const spanKey = Symbol.for("adlaire.table.logicalSpan");
export function logicalSpan(
  cell: HTMLTableCellElement,
  visible?: number,
): number {
  const entry = cell as HTMLTableCellElement & { [spanKey]?: number };
  const original = entry[spanKey] ?? cell.colSpan;
  if (visible !== undefined) {
    if (visible === original) delete entry[spanKey];
    else entry[spanKey] = original;
    cell.colSpan = visible;
  }
  return original;
}

export function isNativeInteractive(target: Element): boolean {
  return target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement;
}

// aria-controls names one ID here. Only explicit data targets can use
// selector syntax. Simultaneous references must resolve to the same node.
export function controlledTarget(
  trigger: Element,
  ...attributes: string[]
): HTMLElement | null {
  let resolved: HTMLElement | null = null;
  for (const name of [...attributes, "aria-controls"]) {
    const value = trigger.getAttribute(name)?.trim();
    if (!value) continue;
    const selector = name !== "aria-controls" && /^[.\[]/.test(value)
      ? value
      : "#" +
        CSS.escape(name === "aria-controls" ? value : value.replace(/^#/, ""));
    const nodes = safeDocumentQueryAll(selector);
    if (nodes.length !== 1 || resolved && nodes[0] !== resolved) return null;
    resolved = nodes[0];
  }
  return resolved;
}

export function safeDocumentQuery(
  selector: string | null | undefined,
): HTMLElement | null {
  if (!selector) return null;
  try {
    return document.querySelector<HTMLElement>(selector);
  } catch {
    return null;
  }
}

export function safeScopedQuery<T extends Element = HTMLElement>(
  root: ParentNode | null | undefined,
  selector: string | null | undefined,
): T | null {
  if (!root || !selector) return null;
  try {
    return root instanceof HTMLFormElement
      ? Element.prototype.querySelector.call(root, selector) as T | null
      : root.querySelector(selector) as T | null;
  } catch {
    return null;
  }
}

export function safeScopedQueryAll<T extends Element = HTMLElement>(
  root: ParentNode | null | undefined,
  selector: string | null | undefined,
): T[] {
  if (!root || !selector) return [];
  try {
    return Array.from(
      root instanceof HTMLFormElement
        ? Element.prototype.querySelectorAll.call(root, selector)
        : root.querySelectorAll(selector),
    ) as T[];
  } catch {
    return [];
  }
}

export function safeDocumentQueryAll(
  selector: string | null | undefined,
): HTMLElement[] {
  return safeScopedQueryAll(document, selector);
}

export function setOptionalText(
  target: HTMLElement | null,
  value: string,
): void {
  if (target && target.textContent !== value) target.textContent = value;
}

export const writeClipboardText = (() => {
  const copyRequests = new WeakMap<Element, symbol>();
  return async function writeClipboardText(
    copy: Element,
    text: string,
    status: Element | null = null,
  ): Promise<void> {
    const token = Symbol();
    copyRequests.set(copy, token);
    if (status) copyRequests.set(status, token);
    copy.removeAttribute("data-adlaire-copied");
    copy.classList.remove("is-selected");
    if (status) status.textContent = "";
    try {
      const clipboard = navigator.clipboard;
      await clipboard.writeText(text);
    } catch {
      if (
        status && copyRequests.get(status) === token &&
        copyRequests.get(copy) === token
      ) {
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
    globalThis.setTimeout(() => {
      if (copyRequests.get(copy) !== token) return;
      copy.removeAttribute("data-adlaire-copied");
      copy.classList.remove("is-selected");
      if (
        status?.textContent === "Copied" && copyRequests.get(status) === token
      ) status.textContent = "";
    }, 2000);
  };
})();
