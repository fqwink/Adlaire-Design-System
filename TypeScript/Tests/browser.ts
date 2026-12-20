/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// Runs only in a temporary copy of the sample under an isolated browser profile.
(() => {
  const errors: string[] = [];
  globalThis.addEventListener(
    "error",
    (event) => errors.push(event.message || "resource error"),
  );
  globalThis.addEventListener(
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
  // Add isolated examples before the deferred distribution scripts initialize.
  document.addEventListener("readystatechange", () => {
    if (document.readyState !== "interactive") return;
    for (const image of Array.from(document.images)) image.loading = "eager";
    const fixtures = document.createElement("div");
    fixtures.id = "test-fixtures";
    const parsed = new DOMParser().parseFromString(
      `
      <div data-adlaire-carousel id="test-carousel"><div class="adlaire-carousel-viewport"><div class="adlaire-carousel-track"><div class="adlaire-carousel-slide">A</div><div class="adlaire-carousel-slide"><button>B</button></div></div></div><button data-adlaire-carousel-action="next">next</button></div>
      <div id="test-list" data-adlaire-select-list><div role="option" data-adlaire-select aria-selected="true">A</div><div role="option" data-adlaire-select>B</div></div>
      <div role="tablist" id="test-tabs"><button data-adlaire-tab="#p1" disabled aria-selected="true">1</button><button data-adlaire-tab="#p2">2</button></div>
      <div id="p1">1</div><div id="p2">2</div>
      <button id="test-side" data-adlaire-sidebar-toggle="#test-shell" aria-expanded="false">side</button>
      <div id="test-shell" class="adlaire-app-shell"><aside class="adlaire-app-sidebar"><button>A</button></aside><div>B</div></div>
      <div id="test-split" class="adlaire-split-pane" data-adlaire-split-pane><div class="adlaire-pane">A</div><div class="adlaire-pane-resize-handle"></div><div class="adlaire-pane">B</div></div>
      <table id="test-unbound"><thead><tr><th aria-sort="ascending">item</th></tr></thead><tbody><tr><td>B</td></tr><tr><td>A</td></tr></tbody></table>
      <table id="test-dates"><thead><tr><th colspan="2">id</th><th aria-sort="none"><button data-adlaire-sort="date">date</button></th></tr></thead><tbody><tr><td>1</td><td>A</td><td>2026-03-01</td></tr><tr><td>2</td><td>B</td><td>2026-02-29</td></tr><tr><td>3</td><td>C</td><td>2024-02-29</td></tr></tbody></table>
      <div><div id="test-toast" class="adlaire-toast"><button data-adlaire-toast-dismiss>dismiss</button></div><button id="after-toast">after</button></div>
      <button id="open-a" data-adlaire-toggle data-adlaire-target="#modal-a">open</button><button id="alias-a" data-adlaire-toggle data-adlaire-target="#modal-a">alias</button>
      <div hidden id="modal-a" role="dialog" aria-modal="true" class="adlaire-dialog"><button id="open-b" data-adlaire-toggle data-adlaire-target="#modal-b">nested</button></div>
      <div hidden id="modal-b" role="dialog" aria-modal="true" class="adlaire-confirm-dialog"><button id="inside-b">close</button></div>
    `,
      "text/html",
    );
    fixtures.append(...Array.from(parsed.body.children));
    document.body.append(fixtures);
  });
  async function checkFixtures() {
    const active = (el: HTMLElement) => document.activeElement === el;
    const open = get("#open-a"),
      alias = get("#alias-a"),
      inside = get("#open-b"),
      last = get("#inside-b");
    for (
      const type of [
        "modal",
        "dialog",
        "confirm-dialog",
        "notice-dialog",
        "drawer",
        "bottom-sheet",
      ]
    ) {
      const panel = get("#modal-a");
      panel.className = "adlaire-" + type;
      open.click();
      check(
        active(inside) && panel.getClientRects().length > 0 && open.inert &&
          alias.getAttribute("aria-expanded") === "true",
        type + " modal focus",
      );
      inside.click();
      check(
        active(last) && panel.inert &&
          Number(getComputedStyle(get("#modal-b")).zIndex) >
            Number(getComputedStyle(panel).zIndex),
        "nested modal",
      );
      key(last, "Escape");
      check(
        get("#modal-b").hidden && !panel.hidden && active(inside),
        "top escape",
      );
      key(inside, "Escape");
      check(
        !open.inert && active(open) && panel.hidden &&
          alias.getAttribute("aria-expanded") === "false",
        "restored focus",
      );
    }
    key(get("#test-list [data-adlaire-select]"), "ArrowDown");
    check(
      active(get("#test-list [data-adlaire-select]:last-child")),
      "list navigation",
    );
    const toast = get("#test-toast button");
    toast.focus();
    toast.click();
    check(active(get("#after-toast")), "toast restore");
    const tab = get<HTMLButtonElement>("#test-tabs button:last-child");
    check(
      tab.tabIndex === 0 && get("#p1").hidden && !get("#p2").hidden,
      "no selected tab",
    );
    tab.disabled = true;
    await Promise.resolve();
    check(get("#p2").hidden && Number(tab.tabIndex) === -1, "disabled tabs");
    tab.disabled = false;
    await Promise.resolve();
    check(!get("#p2").hidden && tab.tabIndex === 0, "re-enabled tab");
    const side = get("#test-shell aside");
    check(
      side.inert === (innerWidth <= 768) &&
        Boolean(side.getClientRects().length) === (innerWidth > 768),
      "collapsed sidebar",
    );
    get("#test-side").click();
    check(!side.inert && side.clientWidth > 0, "expanded sidebar");
    const pane = get("#test-split .adlaire-pane-resize-handle");
    key(pane, "ArrowRight");
    const split = get("#test-split");
    check(
      split.lastElementChild!.clientWidth > 100 &&
        (innerWidth > 768 ||
          split.lastElementChild!.clientWidth >= split.clientWidth - 3),
      "split column",
    );
    const carousel = get("#test-carousel");
    check(
      carousel.getAttribute("data-adlaire-carousel-index") === "0" &&
        get("#test-carousel .adlaire-carousel-slide:last-child").inert,
      "carousel first",
    );
    get("#test-carousel [data-adlaire-carousel-action]").click();
    check(
      carousel.getAttribute("data-adlaire-carousel-index") === "1" &&
        get("#test-carousel .adlaire-carousel-slide").inert,
      "carousel next",
    );
    check(get("#test-unbound tbody td").textContent === "B", "unbound table");
    const dates = get<HTMLTableElement>("#test-dates");
    const order = () =>
      Array.from(dates.tBodies[0].rows).map((r) => r.cells[0].textContent).join(
        "",
      );
    const button = get("#test-dates button");
    check(order() === "123", "no initial sort");
    button.click();
    check(
      order() === "312" &&
        button.closest("th")?.getAttribute("aria-sort") === "ascending",
      "date sort and span",
    );
    button.click();
    check(order() === "132", "date descending invalid last");
    dates.tBodies[0].rows[0].cells[0].rowSpan = 2;
    button.click();
    check(
      order() === "132" &&
        button.closest("th")?.getAttribute("aria-sort") === "descending",
      "ambiguous table unchanged",
    );
    const panel = get("[data-adlaire-resizable-panel]").cloneNode(
      true,
    ) as HTMLElement;
    panel.style.width = "640px";
    panel.style.position = "fixed";
    panel.style.direction = "rtl";
    get("#test-fixtures").append(panel);
    await Promise.resolve();
    const handle = panel.querySelector<HTMLElement>(
      "[data-adlaire-resize-handle]",
    )!;
    check(handle.getAttribute("role") === "separator", "dynamic handle");
    // Synthetic events have no OS pointer. Exercise the remaining drag logic.
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    const send = (type: string, x: number) =>
      handle.dispatchEvent(
        new PointerEvent(type, {
          isPrimary: true,
          pointerId: 9,
          button: 0,
          clientX: panel.getBoundingClientRect().right - x,
          bubbles: true,
          cancelable: true,
        }),
      );
    for (const stop of ["pointercancel", "pointerup"]) {
      send("pointerdown", 234);
      send("pointermove", 240);
      send(stop, 240);
      send("pointermove", 300);
      check(handle.getAttribute("aria-valuenow") === "240", "RTL drag " + stop);
      panel.remove();
      get("#test-fixtures").append(panel);
      await Promise.resolve();
      key(handle, "ArrowLeft");
      check(handle.getAttribute("aria-valuenow") === "264", "RTL remount");
    }
    get("#test-fixtures").remove();
  }

  globalThis.addEventListener("load", async () => {
    try {
      check(
        document.documentElement.scrollWidth <= innerWidth,
        "page overflow",
      );
      check(
        Array.from(document.images).every((image) =>
          image.complete && image.naturalWidth > 0
        ),
        "broken image",
      );
      check("AdlaireEditor" in window, "missing runtime");
      const layouts = (globalThis as typeof globalThis & {
        adlaireTestLayouts: { id: string; requiredClasses: string[] }[];
      }).adlaireTestLayouts;
      for (const { id, requiredClasses } of layouts) {
        const elements = requiredClasses.map((selector) => get(selector));
        check(
          elements.some((el) => el.getBoundingClientRect().width > 0),
          id + " invisible",
        );
        for (const el of elements) {
          if (
            !el.clientWidth ||
            el.closest("pre,.adlaire-data-grid-scroll,[hidden]")
          ) continue;
          if (getComputedStyle(el).overflowX === "visible") {
            check(
              el.getBoundingClientRect().width <= innerWidth + 1,
              id + " outside viewport",
            );
          }
        }
      }
      for (
        const el of document.querySelectorAll<HTMLElement>(
          ".sample-section,.adlaire-card,.adlaire-panel,.adlaire-asset-browser,.adlaire-language-switcher,.adlaire-command-bar-item,.adlaire-date-range,.adlaire-document-library,.adlaire-resource-calendar",
        )
      ) {
        check(
          el.scrollWidth <= el.clientWidth + 2,
          "clipped " + (el.getAttribute("aria-labelledby") || el.className),
        );
      }
      const motion = getComputedStyle(get("button")).getPropertyValue(
        "--adlaire-motion-duration-button",
      ).trim();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        check(motion === "1ms", "motion");
      }
      check(
        scrollY === 0 &&
          !document.documentElement.classList.contains("adlaire-overlay-open"),
        "initial viewport",
      );
      check(
        !document.querySelector("body > [inert]") &&
          Array.from(document.querySelectorAll<HTMLElement>("[hidden]")).every(
            (el) => !el.getClientRects().length,
          ),
        "hidden or inert mismatch",
      );
      for (
        const pane of document.querySelectorAll<HTMLElement>(
          ".adlaire-resizable-panel-pane,.adlaire-split-pane > section",
        )
      ) {
        const width = pane.getBoundingClientRect().width;
        if (width) {
          check(
            width >= 180 && pane.scrollWidth <= pane.clientWidth + 1,
            "clipped pane",
          );
        }
      }
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const loading = document.createElement("div");
        loading.className = "adlaire-loading-state";
        document.body.append(loading);
        check(
          getComputedStyle(loading, "::before").animationName === "none",
          "loading motion",
        );
        loading.remove();
      }
      const filter = get<HTMLInputElement>("[data-adlaire-filter-input]");
      filter.value = "English";
      filter.dispatchEvent(new Event("input", { bubbles: true }));
      check(
        get("[data-adlaire-filter-count]").textContent === "1",
        "filter count",
      );
      filter.value = "";
      filter.dispatchEvent(new Event("input", { bubbles: true }));
      check(
        get("[data-adlaire-filter-count]").textContent === "3",
        "filter clear",
      );
      const dark = get("[data-adlaire-dark-mode-toggle]");
      for (let i = 0; i < 2; i++) {
        dark.click();
        await Promise.resolve();
        check(
          dark.querySelector("strong")?.textContent ===
            (dark.getAttribute("aria-pressed") === "true" ? "on" : "off"),
          "dark label",
        );
      }
      const insert = get("[data-adlaire-wysiwyg-toolbar-group=insert]");
      insert.click();
      check(
        insert.getAttribute("aria-pressed") === "true" &&
          insert.closest("article")?.getAttribute(
              "data-adlaire-wysiwyg-mode",
            ) === "edit",
        "toolbar target",
      );
      const sheet = ".adlaire-wysiwyg-mobile-sheet ";
      const first = get(sheet + "button"),
        second = get(sheet + "button:nth-child(2)");
      second.click();
      check(
        first.getAttribute("aria-selected") === "true",
        "readonly slash item",
      );
      const unlock = get("[data-sample-toggle-class*=wysiwyg-readonly]");
      unlock.click();
      key(first, "ArrowDown");
      check(
        document.activeElement === second &&
          second.getAttribute("aria-selected") === "true",
        "sheet keys",
      );
      key(second, "End");
      check(
        document.activeElement === get(sheet + "button:last-child"),
        "sheet end",
      );
      key(get(sheet + "button:last-child"), "Home");
      check(document.activeElement === first, "sheet home");
      key(first, "Escape");
      check(!first.getClientRects().length, "sheet escape");
      unlock.click();
      const next = get("[data-adlaire-page-select=next]");
      next.click();
      next.click();
      check(
        get("[data-adlaire-page-select='2']").getAttribute("aria-current") ===
            "page" &&
          !next.hasAttribute("aria-current") &&
          document.querySelectorAll(
              "[data-adlaire-pagination] [aria-current=page]",
            ).length === 1 &&
          get("[data-sample-pagination-status]").textContent ===
            "Page 2 selected",
        "next page",
      );
      const row = get("[data-adlaire-selection-item]");
      row.click();
      check(
        !row.closest("tr")?.classList.contains(
          "adlaire-data-grid-row-selected",
        ) && row.closest("tr")?.getAttribute("aria-selected") === "false",
        "row feedback",
      );
      const column = get("[data-adlaire-column-toggle=family]");
      column.click();
      check(
        get("#sample-component-grid tfoot td:nth-child(3)").hidden,
        "summary column",
      );
      const nameColumn = get("[data-adlaire-column-toggle=name]");
      nameColumn.click();
      const detail = get<HTMLTableCellElement>(
        "#sample-component-grid .adlaire-data-grid-detail-row td:nth-child(2)",
      );
      check(detail.colSpan === 1, "two hidden columns");
      column.click();
      nameColumn.click();
      check(detail.colSpan === 3 && !detail.hidden, "restored detail width");
      const view = get("[data-adlaire-saved-view-select]:nth-of-type(2)");
      view.click();
      await Promise.resolve();
      check(
        view.getAttribute("aria-pressed") === "true" &&
          view.querySelector("strong")?.textContent === "on",
        "view state",
      );
      const start = get<HTMLInputElement>("[data-sample-date-start]"),
        end = get<HTMLInputElement>("[data-sample-date-end]");
      const preset = get("[data-adlaire-date-end-value='2026-10-31']");
      end.disabled = true;
      preset.click();
      check(
        start.value === "2026-09-28" && end.value === "2026-10-05",
        "partial dates",
      );
      end.disabled = false;
      let startEvents = 0, endEvents = 0;
      start.addEventListener("change", () => startEvents++);
      end.addEventListener("change", () => endEvents++);
      preset.click();
      preset.click();
      check(startEvents === 1 && endEvents === 1, "changed dates only");
      check(
        start.value === "2026-10-01" && end.value === "2026-10-31",
        "paired dates",
      );
      await checkFixtures();
      for (
        const selector of [
          "[data-adlaire-code-line]",
          "[data-adlaire-toc-link]",
          "[data-adlaire-saved-view-select]",
        ]
      ) {
        const items = document.querySelectorAll<HTMLElement>(selector);
        key(items[0], "ArrowDown");
        check(
          document.activeElement === items[1] && items[1].tabIndex === 0 &&
            items[0].tabIndex === -1,
          "reachable " + selector,
        );
      }
      for (
        const box of document.querySelectorAll<HTMLInputElement>(
          ".adlaire-review-checklist-item input[type=checkbox]",
        )
      ) {
        check(Boolean(box.labels?.length), "checkbox label");
      }
      const editable = document.createElement("input");
      get("[data-adlaire-wysiwyg-select]").append(editable);
      editable.focus();
      check(
        key(editable, "ArrowDown") && document.activeElement === editable,
        "editor text input",
      );
      editable.remove();
      if (matchMedia("(forced-colors: active)").matches) {
        insert.focus();
        check(
          parseFloat(getComputedStyle(insert).outlineWidth) >= 2,
          "forced colors focus",
        );
      }
      const radio = get("[data-adlaire-radio-card]");
      key(radio, "ArrowRight");
      check(
        document.activeElement?.getAttribute("data-adlaire-radio-card") ===
          "Mobile UI",
        "radio arrow",
      );
      const input = get<HTMLInputElement>("[data-adlaire-combobox-input]");
      const initial = input.getAttribute("aria-expanded");
      for (const composing of [true, false]) {
        const e = new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
          isComposing: composing,
        });
        if (!composing) e.preventDefault();
        input.dispatchEvent(e);
        check(
          input.getAttribute("aria-expanded") === initial,
          "combobox key ignored",
        );
      }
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
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      key(input, "ArrowDown");
      radio.focus();
      check(
        get("#sample-combobox-list").hidden &&
          input.getAttribute("aria-expanded") === "false",
        "combobox focus leaves",
      );
      const copy = get("[data-adlaire-code-copy]");
      const status = get("[data-sample-code-copy-status]");
      let copied = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: (text: string) => {
            copied = text;
            return Promise.reject(Error("denied"));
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
      const other = copy.cloneNode(true) as HTMLElement;
      copy.after(other);
      copy.click();
      other.click();
      await Promise.resolve();
      resolveFirst();
      await Promise.resolve();
      check(
        !other.hasAttribute("data-adlaire-copied") &&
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
      number.value = "7";
      number.dispatchEvent(new Event("input", { bubbles: true }));
      check(
        get("[data-sample-stepper-output]").textContent === "7" &&
          number.getAttribute("aria-valuenow") === "7",
        "typed number",
      );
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
      let tokenChanges = 0;
      field.addEventListener("change", () => tokenChanges++);
      field.readOnly = true;
      token.click();
      check(token.isConnected, "read-only token");
      field.readOnly = false;
      get("[data-adlaire-token-add]").click();
      check(
        get("[data-sample-token-count]").textContent === "2",
        "token count",
      );
      const original = token.getAttribute("data-adlaire-token-remove")!;
      field.value = original;
      get("[data-adlaire-token-add]").click();
      check(
        tokenChanges === 1 && field.value === original,
        "duplicate unchanged",
      );
      token.click();
      check(
        tokenChanges === 2 && !token.isConnected,
        "removed token notification",
      );
      const validated = get<HTMLInputElement>(
        "[data-adlaire-validate][required]",
      );
      for (const value of ["state", "State ", "State"]) {
        validated.value = value;
        validated.dispatchEvent(new Event("input", { bubbles: true }));
        check(
          validated.closest(".adlaire-field")?.getAttribute(
            "data-adlaire-field-dirty",
          ) === String(value !== "State"),
          "dirty field " + value,
        );
      }
      validated.value = "";
      validated.dispatchEvent(new Event("input", { bubbles: true }));
      check(validated.getAttribute("aria-invalid") === "true", "validation");
      validated.disabled = true;
      await Promise.resolve();
      check(
        validated.getAttribute("aria-invalid") !== "true",
        "disabled field",
      );
      validated.disabled = false;
      await Promise.resolve();
      check(
        validated.getAttribute("aria-invalid") === "true",
        "re-enabled field",
      );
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
      for (
        const pane of document.querySelectorAll<HTMLElement>(
          ".adlaire-resizable-panel-pane",
        )
      ) {
        check(pane.getBoundingClientRect().width >= 180, "pane at maximum");
      }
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
