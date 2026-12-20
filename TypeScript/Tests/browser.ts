/// <reference lib="dom" />
// Runs only in a temporary copy of the sample under an isolated browser profile.
(() => {
  const errors: string[] = [];
  window.addEventListener(
    "error",
    (event) => errors.push(event.message || "resource error"),
  );
  window.addEventListener(
    "unhandledrejection",
    (event) => errors.push(String(event.reason)),
  );
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => {
    const element = document.querySelector<T>(selector);
    if (!element) throw Error("Missing " + selector);
    return element;
  };
  const key = (element: HTMLElement, key: string) =>
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  const check = (condition: boolean, message: string) => {
    if (!condition) errors.push(message);
  };
  window.addEventListener("load", async () => {
    try {
      check(
        document.documentElement.scrollWidth <= innerWidth,
        "page overflow",
      );
      check(
        Array.from(document.images).every((image) =>
          image.naturalWidth > 0 || image.loading === "lazy"
        ),
        "broken image",
      );
      check("AdlaireEditor" in window, "missing runtime");
      const motion = getComputedStyle(get("button")).getPropertyValue(
        "--adlaire-motion-duration-button",
      ).trim();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        check(motion === "1ms", "motion");
      }
      const radio = get("[data-adlaire-radio-card]");
      key(radio, "ArrowRight");
      check(
        document.activeElement?.getAttribute("data-adlaire-radio-card") ===
          "Mobile UI",
        "radio arrow",
      );
      const input = get<HTMLInputElement>("[data-adlaire-combobox-input]");
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      key(input, "ArrowDown");
      key(input, "Enter");
      check(
        input.value === "Tree view" &&
          input.getAttribute("aria-expanded") === "false" &&
          get("#sample-combobox-list").hidden &&
          document.activeElement === input,
        "combobox",
      );
      const copy = get("[data-adlaire-code-copy]");
      const status = get("[data-sample-code-copy-status]");
      let copied = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            copied = text;
            throw Error("denied");
          },
        },
        configurable: true,
      });
      copy.click();
      await Promise.resolve();
      await Promise.resolve();
      check(
        !copy.hasAttribute("data-adlaire-copied") &&
          status.textContent === "Copy unavailable" &&
          copied === "adlaire.content.copy()",
        "clipboard failure",
      );
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async () => {} },
        configurable: true,
      });
      copy.click();
      await Promise.resolve();
      await Promise.resolve();
      check(copy.hasAttribute("data-adlaire-copied"), "clipboard success");
      let resolveFirst!: () => void;
      const delayed = new Promise<void>((resolve) => resolveFirst = resolve);
      let attempts = 0;
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: () =>
            ++attempts === 1 ? delayed : Promise.reject(Error("denied")),
        },
        configurable: true,
      });
      copy.click();
      copy.click();
      await Promise.resolve();
      resolveFirst();
      await Promise.resolve();
      check(
        !copy.hasAttribute("data-adlaire-copied") &&
          status.textContent === "Copy unavailable",
        "stale clipboard result",
      );
      const sort = get("[data-adlaire-sort=number]");
      const table = sort.closest("table")!;
      sort.click();
      check(
        Array.from(table.tBodies[0].rows).map((r) =>
          r.cells[1].textContent?.trim()
        )
          .join() === "2,4",
        "numeric sort",
      );
      table.setAttribute("data-adlaire-sort-multi", "true");
      for (const body of [table.tBodies[0], table.createTBody()]) {
        body.replaceChildren();
        for (
          const [name, value] of [["B", "3"], ["B", "1"], ["A", "3"], [
            "C",
            "-",
          ], ["D", "?"]]
        ) {
          const row = body.insertRow();
          row.insertCell().textContent = name;
          row.insertCell().textContent = value;
        }
      }
      get("[data-adlaire-sort=text]").click();
      for (const body of Array.from(table.tBodies)) {
        check(
          Array.from(body.rows).map((row) => row.textContent).join() ===
            "B1,A3,B3,C-,D?",
          "multi sort",
        );
      }
      key(get("#sample-tab-overview"), "ArrowRight");
      check(document.activeElement === get("#sample-tab-audit"), "tab focus");
      const number = get<HTMLInputElement>("[data-adlaire-stepper] input");
      number.min = "0";
      number.max = "0.3";
      number.step = "0.1";
      number.value = "0.2";
      let changes = 0;
      number.onchange = () => changes++;
      const increment = get("[data-adlaire-stepper-action=increment]");
      increment.click();
      increment.click();
      check(
        number.value === "0.3" && changes === 1,
        "step precision and limit",
      );
      const token = get("[data-adlaire-token-remove]");
      const field = get<HTMLInputElement>("[data-adlaire-token-input] input");
      field.readOnly = true;
      token.click();
      check(token.isConnected, "read-only token");
      field.readOnly = false;
      get("[data-adlaire-token-add]").click();
      check(
        get("[data-sample-token-count]").textContent === "2",
        "token count",
      );
      const validated = get<HTMLInputElement>(
        "[data-adlaire-validate][required]",
      );
      validated.value = "";
      validated.dispatchEvent(new Event("input", { bubbles: true }));
      check(validated.getAttribute("aria-invalid") === "true", "validation");
      validated.form!.reset();
      await new Promise((resolve) => setTimeout(resolve, 10));
      check(
        validated.getAttribute("aria-invalid") === "false" &&
          get("[data-sample-token-count]").textContent === "1",
        "reset",
      );
      const toggle = get("[data-adlaire-wysiwyg-toggle]");
      const panel = get("[data-sample-a11y-panel]");
      panel.tabIndex = -1;
      panel.focus();
      key(panel, "Escape");
      check(panel.hidden && document.activeElement === toggle, "editor focus");
      const editor = toggle.closest(".adlaire-wysiwyg")!;
      editor.setAttribute("aria-busy", "true");
      toggle.click();
      check(panel.hidden, "busy editor");
      editor.removeAttribute("aria-busy");
      editor.setAttribute("aria-readonly", "true");
      toggle.click();
      check(panel.hidden, "locked editor");
      const handle = get("[data-adlaire-resize-handle]");
      key(handle, "End");
      check(
        handle.getAttribute("aria-valuenow") ===
          handle.getAttribute("aria-valuemax"),
        "resize end",
      );
    } catch (error) {
      errors.push(String(error));
    }
    parent.postMessage({ width: innerWidth, errors }, "*");
  });
})();
