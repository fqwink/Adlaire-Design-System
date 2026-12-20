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
  target.setAttribute(attribute, booleanState(active));
}

export function setOpenState(target: HTMLElement, open: boolean): void {
  target.hidden = !open;
  target.classList.toggle("is-open", open);
}

export function isDisabledInteraction(target: Element): boolean {
  return !!target.closest("[inert], [aria-disabled=true], [hidden]") ||
    target.hasAttribute("disabled") || target.matches?.(":disabled") ||
    target.getAttribute("aria-disabled") === "true";
}

export function isNativeInteractive(target: Element): boolean {
  return target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement;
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
    return root.querySelector(selector) as T | null;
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
    return Array.from(root.querySelectorAll(selector)) as T[];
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
  if (target) target.textContent = value;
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
