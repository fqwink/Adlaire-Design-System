/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// Runs only in a temporary copy of the sample under an isolated browser profile.
(() => {
  const errors: string[] = [];
  const measured = new Set<string>();
  const stateChecks: string[] = [];
  const interactions = (globalThis as typeof globalThis & {
    adlaireTestInteractions: {
      hook: string;
      event: string;
      stateAttribute?: string;
      stateScope: string;
      surface: string;
    }[];
  }).adlaireTestInteractions;
  // Count the contracted event at its actual source. A match alone is not a behavior assertion.
  for (const name of new Set(interactions.map((i) => i.event))) {
    document.addEventListener(name, (event) => {
      if (!(event.target instanceof Element)) return;
      for (const { hook, event: kind } of interactions) {
        if (
          kind === name && hook.startsWith("data-") &&
          event.target.closest("[" + hook + "]") &&
          !(hook === "data-adlaire-wysiwyg-mode" &&
            event.target.closest("[data-adlaire-wysiwyg-mode]")?.matches(
              ".adlaire-wysiwyg",
            )) &&
          !(hook === "data-adlaire-carousel-index" &&
            event.target.closest("[data-adlaire-carousel-index]")?.hasAttribute(
              "data-adlaire-carousel",
            ))
        ) measured.add(hook);
      }
    }, true);
  }
  let layoutCount = 0, gridCount = 0;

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
      <div id="test-search"><input data-adlaire-search-input data-adlaire-search-root="#test-search" data-adlaire-search-item="p"><p>Alpha</p><p>Beta</p><span data-adlaire-search-count></span></div>
      <div data-adlaire-filter id="chip-test"><button data-adlaire-filter-chip="a">A</button><button data-adlaire-filter-chip="b">B</button><div data-adlaire-filter-item="a">Alpha</div></div>
      <div id="remove-test" class="adlaire-attachment-item"><button data-adlaire-remove>Remove</button></div>
      <div class="adlaire-popover" id="dismiss-test"><button data-adlaire-dismiss>Dismiss</button></div>
      <table id="key-sort"><thead><tr><th tabindex="0" data-adlaire-sort="number">N</th></tr></thead><tbody><tr><td>2</td></tr><tr><td>1</td></tr></tbody></table>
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
      <div class="adlaire-wysiwyg" id="draft-outer">
        <button id="draft-opener" data-adlaire-wysiwyg-toggle aria-controls="draft-panel" aria-expanded="false">Open</button>
        <button id="draft-alias" data-adlaire-wysiwyg-toggle aria-controls="draft-panel" aria-expanded="false">Alias</button>
        <div id="draft-panel" hidden>Panel</div>
        <div data-adlaire-wysiwyg-select id="draft-block" tabindex="0"><span contenteditable></span><span contenteditable="plaintext-only"></span></div>
        <div data-adlaire-wysiwyg-select id="draft-next" tabindex="-1">Next</div>
        <div class="adlaire-wysiwyg"><button id="draft-inner" data-adlaire-wysiwyg-select>Inner</button></div>
      </div>
      <div role="tablist"><button id="visible-a" data-adlaire-tab="#va">A</button><button style="display:none" data-adlaire-tab="#vb">B</button><button id="visible-c" data-adlaire-tab="#vc">C</button></div>
      <div id="va">A</div><div id="vb">B</div><div id="vc">C</div>
      <button id="test-side-alias" data-adlaire-sidebar-toggle="#test-shell">side</button>
      <div data-adlaire-column-manager><button data-adlaire-column-toggle="third" id="third" aria-checked="true">Third</button>
      <table id="spans"><thead><tr><th colspan="2">A+B</th><th data-adlaire-column="third">C</th></tr></thead><tbody><tr><td>A</td><td>B</td><td>C</td></tr></tbody><tfoot><tr><td colspan="3">Total</td></tr></tfoot></table></div>
      <table id="decimal"><thead><tr><th aria-sort="none"><button data-adlaire-sort="number">number</button></th></tr></thead>
      <tbody><tr><td>9007199254740993</td></tr><tr><td>9007199254740992</td></tr><tr><td></td></tr><tr><td>1.09</td></tr><tr><td>-2</td></tr><tr><td>1.090</td></tr><tr><td>1.1</td></tr></tbody></table>
      <form id="radios">
        <label class="adlaire-field">Alpha<input id="alpha" type="radio" name="choice" required data-adlaire-validate></label>
        <label class="adlaire-field">Beta<input id="beta" type="radio" name="choice" required data-adlaire-validate></label>
        <label class="adlaire-field">Range<input id="midpoint" type="range" min="0" max="100" data-adlaire-validate data-adlaire-range-input></label>
        <div data-adlaire-validate-summary></div>
        <div id="compare" class="adlaire-preview-compare"><input type="range" value="20" data-adlaire-preview-compare="#compare"></div>
      </form>
      <form id="external-owner"><div data-adlaire-validate-summary></div></form>
      <div class="adlaire-field"><label for="external-field">電話番号</label><label for="external-field">予備</label><input id="external-field" name="tel" form="external-owner" required data-adlaire-validate></div>
      <div data-adlaire-token-input id="token-editor"><input type="hidden" value="id"><input readonly><button class="adlaire-token" data-adlaire-token-remove>one</button></div>
      <div data-adlaire-combobox id="choice-box"><input data-adlaire-combobox-input><div role="listbox"><button data-adlaire-combobox-option="a">alpha</button><button data-adlaire-combobox-option="b">beta</button></div></div>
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
    await checkFormOwnership();
    await checkSharedControls();
    const search = get<HTMLInputElement>("#test-search input");
    search.value = "beta";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    check(
      get("#test-search span").textContent === "1" &&
        get("#test-search p").hidden,
      "search count",
    );
    get("#chip-test button:last-of-type").click();
    check(get("#chip-test div").hidden, "filter chip");
    get("#remove-test button").click();
    check(!document.querySelector("#remove-test"), "remove attachment");
    get("#dismiss-test button").click();
    check(get("#dismiss-test").hidden, "dismiss popover");
    key(get("#key-sort th"), "Enter");
    check(get("#key-sort td").textContent === "1", "keyboard sort");
    measured.add("sortTable");
    const dot = document.createElement("button");
    dot.setAttribute("data-adlaire-carousel-index", "1");
    get("#test-carousel").append(dot);
    dot.click();
    check(dot.getAttribute("aria-current") === "true", "go to slide");
    get("#test-fixtures").remove();
  }

  async function checkFormOwnership() {
    const input = (selector: string) => get<HTMLInputElement>(selector);
    const fire = (field: HTMLElement, name = "input") =>
      field.dispatchEvent(new Event(name, { bubbles: true }));
    const wait = () => new Promise((resolve) => setTimeout(resolve, 10));
    const form = get<HTMLFormElement>("#radios");
    const radioSummary = get("#radios [data-adlaire-validate-summary]");
    const externalSummary = get(
      "#external-owner [data-adlaire-validate-summary]",
    );
    const alpha = input("#alpha"), beta = input("#beta");
    check(
      !radioSummary.hidden && externalSummary.textContent === "電話番号 予備",
      "labels and separate summaries",
    );
    alpha.click();
    beta.click();
    check(
      alpha.ariaInvalid === "false" && beta.ariaInvalid === "false" &&
        radioSummary.hidden && !externalSummary.hidden &&
        alpha.parentElement?.dataset.adlaireFieldDirty === "false",
      "radio group and owner",
    );
    const range = input("#midpoint");
    range.value = "70";
    fire(range);
    check(
      range.dataset.adlaireRangeValue === "70" &&
        range.getAttribute("aria-valuenow") === "70",
      "range output",
    );
    range.value = "50";
    fire(range);
    check(
      range.parentElement?.dataset.adlaireFieldDirty === "false",
      "effective range default",
    );
    const external = input("#external-field");
    external.value = "hello";
    fire(external, "change");
    check(
      externalSummary.hidden && external.ariaInvalid === "false",
      "change only",
    );
    external.pattern = "[0-9]+";
    await Promise.resolve();
    check(
      !externalSummary.hidden && !external.validity.valid,
      "dynamic pattern",
    );
    external.removeAttribute("pattern");
    await Promise.resolve();
    check(externalSummary.hidden, "relax pattern");
    external.form!.reset();
    await wait();
    check(
      !externalSummary.hidden && !external.value &&
        !external.parentElement?.hasAttribute("data-adlaire-field-dirty") &&
        radioSummary.hidden,
      "external reset",
    );
    const slider = input("#compare input");
    const position = () =>
      get("#compare").style.getPropertyValue(
        "--adlaire-preview-compare-position",
      );
    slider.value = "80";
    fire(slider);
    form.addEventListener("reset", (event) => event.preventDefault(), {
      once: true,
    });
    form.reset();
    await wait();
    check(position() === "80%" && beta.checked, "cancel reset");
    form.reset();
    await wait();
    check(
      position() === "20%" && !radioSummary.hidden && !beta.checked,
      "native reset completion",
    );
    const token = get("#token-editor button"),
      visible = input("#token-editor input:not([type=hidden])");
    const notifications: EventTarget[] = [];
    for (const name of ["input", "change"]) {
      get("#token-editor").addEventListener(
        name,
        (event) => notifications.push(event.target!),
      );
    }
    token.click();
    check(token.isConnected && !notifications.length, "readonly token");
    visible.readOnly = false;
    token.click();
    check(
      !token.isConnected && notifications.length === 2 &&
        notifications.every((target) => target === visible),
      "token owner",
    );
    const combo = input("#choice-box input"),
      option = get("#choice-box button");
    fire(combo);
    combo.readOnly = true;
    await Promise.resolve();
    check(
      combo.ariaExpanded === "false" &&
        !combo.hasAttribute("aria-activedescendant") &&
        get("#choice-box [role=listbox]").hidden,
      "readonly combo",
    );
    combo.readOnly = false;
    fire(combo);
    option.ariaDisabled = "true";
    await Promise.resolve();
    option.click();
    check(
      combo.getAttribute("aria-activedescendant") !== option.id && !combo.value,
      "disabled option",
    );
    option.ariaDisabled = "false";
    await Promise.resolve();
    option.click();
    check(combo.value === "a", "re-enabled option");
    fire(combo);
    key(combo, "Escape");
    check(combo.getAttribute("aria-expanded") === "false", "combobox escape");
    measured.add("closeFormPopup");
    measured.add("data-adlaire-validate-summary");
  }

  async function checkSharedControls() {
    const first = get("#draft-opener"),
      alias = get("#draft-alias"),
      panel = get("#draft-panel");
    first.click();
    check(!panel.hidden && alias.ariaExpanded === "true", "open both controls");
    alias.click();
    check(panel.hidden && first.ariaExpanded === "false", "alias closes panel");
    const inner = get("#draft-inner"), outer = get("#draft-block");
    inner.click();
    outer.click();
    for (
      const field of outer.querySelectorAll<HTMLElement>("[contenteditable]")
    ) {
      field.focus();
      check(
        key(field, "ArrowDown") && document.activeElement === field,
        "native text navigation",
      );
    }
    outer.focus();
    key(outer, "ArrowDown");
    check(
      inner.ariaSelected === "true" && inner.tabIndex === 0 &&
        document.activeElement === get("#draft-next"),
      "nested editor selection",
    );
    const a = get("#visible-a"), c = get("#visible-c");
    a.click();
    a.focus();
    key(a, "ArrowRight");
    check(
      document.activeElement === c && get("#vb").hidden && !get("#vc").hidden,
      "skip hidden tab",
    );
    key(c, "Home");
    check(document.activeElement === a, "tab home");
    key(a, "End");
    check(document.activeElement === c, "tab end");
    const side = get("#test-side-alias");
    side.click();
    check(
      side.ariaExpanded === get("#test-side").ariaExpanded &&
        side.ariaExpanded === "false",
      "sidebar aliases",
    );
    const slides = get("#test-carousel").querySelectorAll<HTMLElement>(
      ".adlaire-carousel-slide",
    );
    const back = get(
      "#test-carousel .adlaire-carousel-slide:last-child button",
    );
    back.setAttribute("data-adlaire-carousel-action", "previous");
    back.focus();
    back.click();
    check(
      document.activeElement === slides[0] && !slides[0].inert,
      "carousel focus transfer",
    );
    const table = get<HTMLTableElement>("#spans");
    const row = table.tBodies[0].rows[0], foot = table.tFoot!.rows[0].cells[0];
    for (let i = 0; i < 2; i++) {
      get("#third").click();
      check(
        row.cells[2].hidden && !row.cells[1].hidden && foot.colSpan === 2,
        "logical column",
      );
      get("#third").click();
      check(!row.cells[2].hidden && foot.colSpan === 3, "restore span");
    }
    row.cells[0].rowSpan = 2;
    get("#third").click();
    check(!row.cells[2].hidden && foot.colSpan === 3, "unsupported rowspan");
    get("#decimal button").click();
    const order = () =>
      Array.from(
        get("#decimal").querySelectorAll("tbody td"),
        (cell) => cell.textContent,
      ).join("|");
    check(
      order() === "-2|1.09|1.090|1.1|9007199254740992|9007199254740993|",
      "decimal precision",
    );
    get("#decimal button").click();
    check(
      order() === "9007199254740993|9007199254740992|1.1|1.09|1.090|-2|",
      "descending stable order",
    );
    measured.add("componentKeyBinding");
    const opener = get("#open-a");
    opener.click();
    const late = document.createElement("button");
    document.body.append(late);
    await Promise.resolve();
    late.focus();
    check(late.inert && document.activeElement !== late, "dynamic background");
    get("#open-b").click();
    get("#modal-b").remove();
    await Promise.resolve();
    check(
      opener.inert &&
        document.documentElement.dataset.adlaireOverlayDepth === "1",
      "nested modal removed",
    );
    get("#modal-a").remove();
    await Promise.resolve();
    check(
      !late.inert && !opener.inert &&
        !document.documentElement.hasAttribute("data-adlaire-overlay-depth") &&
        document.activeElement === opener,
      "last modal removed",
    );
    late.remove();
  }

  // Exercise the remaining declarative contracts against their actual sample controls.
  function checkContractStates() {
    for (
      const { hook, event, stateAttribute: attr, stateScope: scope }
        of interactions
    ) {
      if (
        measured.has(hook) || event !== "click" || !attr ||
        !hook.startsWith("data-")
      ) continue;
      const items = Array.from(
        document.querySelectorAll<HTMLElement>("[" + hook + "]"),
      ).filter((el) =>
        !el.closest("[hidden],[inert],[aria-disabled=true]") &&
        !el.matches(":disabled")
      );
      if (!items.length) continue;
      const active = (el: HTMLElement) =>
        ["true", "step", "location", "page"].includes(
          el.getAttribute(attr) ?? "",
        );
      const group = scope === "group" &&
        !["data-adlaire-multi-select-option", "data-adlaire-switch-item"]
          .includes(hook);
      const previous = items.find(active);
      const item = (group ? items.find((el) => !active(el)) : undefined) ??
        items[0];
      const before = item.getAttribute(attr);
      const click = () => {
        if (item instanceof HTMLAnchorElement) {
          item.addEventListener("click", (e) => e.preventDefault(), {
            once: true,
          });
        }
        item.click();
      };
      item.setAttribute("aria-disabled", "true");
      click();
      check(item.getAttribute(attr) === before, "disabled " + hook);
      item.removeAttribute("aria-disabled");
      const wasActive = active(item);
      click();
      check(active(item) === (group || !wasActive), "change " + hook);
      stateChecks.push(hook);
      if (group && previous && item !== previous) {
        if (previous instanceof HTMLAnchorElement) {
          previous.addEventListener("click", (e) => e.preventDefault(), {
            once: true,
          });
        }
        previous.click();
        check(active(previous), "restore " + hook);
      } else if (!group) {
        click();
        check(active(item) === wasActive, "restore " + hook);
      }
    }
    const file = get<HTMLInputElement>("[data-adlaire-file-input]");
    file.dispatchEvent(new Event("change", { bubbles: true }));
    check(file.getAttribute("data-adlaire-file-count") === "0", "clear files");
    const toggle = get<HTMLInputElement>("[data-adlaire-toggle-input]");
    toggle.click();
    check(
      get(toggle.getAttribute("data-adlaire-toggle-input")!).ariaChecked ===
        String(toggle.checked),
      "toggle input",
    );
    toggle.click();
  }

  function checkLayout() {
    const layouts = (globalThis as typeof globalThis & {
      adlaireTestLayouts: {
        id: string;
        requiredClasses: string[];
        sections: string[];
      }[];
    }).adlaireTestLayouts;
    const root = document.documentElement;
    const normal = root.style.fontSize;
    const initialSize = parseFloat(getComputedStyle(root).fontSize);
    for (const size of [normal, "200%"]) {
      root.style.fontSize = size;
      if (size) {
        check(
          parseFloat(getComputedStyle(root).fontSize) >= initialSize * 2,
          "font scale not applied",
        );
      }
      const width = root.clientWidth;
      const label = size || "normal";
      check(
        root.scrollWidth <= width,
        "page overflow " + label + " " + root.scrollWidth + "/" + width,
      );
      for (const { id, requiredClasses, sections } of layouts) {
        const scopes = sections.map((section) =>
          get('section[aria-labelledby="' + section + '"]')
        );
        for (const selector of requiredClasses) {
          const matches = scopes.flatMap(
            (scope) => [
              ...(scope.matches(selector) ? [scope] : []),
              ...scope.querySelectorAll<HTMLElement>(selector),
            ],
          );
          check(matches.length > 0, id + " missing " + selector);
          for (const el of matches) {
            if (el.closest("[hidden], [inert], [aria-hidden=true]")) continue;
            const style = getComputedStyle(el);
            if (
              el.matches(
                ".adlaire-resizable-panel.is-stacked > .adlaire-resize-handle",
              ) || style.display === "contents"
            ) continue;
            if (!el.getClientRects().length || style.visibility === "hidden") {
              check(false, "unexpected hidden " + id + " " + selector);
              continue;
            }
            const box = el.getBoundingClientRect();
            if (el.matches(".adlaire-focus-sentry")) {
              check(
                style.clipPath !== "none" && el.tabIndex === 0,
                "focus boundary",
              );
            }
            if (!size) layoutCount++;
            const name = label + " " + id + " " + selector;
            check(box.width > 0 && box.height > 0, "zero " + name);
            if (
              el.clientWidth && !el.matches(".adlaire-focus-sentry") &&
              !["auto", "scroll"].includes(style.overflowX) &&
              style.textOverflow !== "ellipsis"
            ) {
              check(
                el.scrollWidth <= el.clientWidth + 2,
                "content overflow " + name + " " + el.scrollWidth + "/" +
                  el.clientWidth,
              );
            }
            let local = false;
            for (
              let parent = el.parentElement;
              parent && parent !== document.body;
              parent = parent.parentElement
            ) {
              const overflow = getComputedStyle(parent).overflowX;
              if (["hidden", "clip"].includes(overflow)) {
                const clip = parent.getBoundingClientRect();
                check(
                  box.left >= clip.left - 1 && box.right <= clip.right + 1,
                  "ancestor clips " + name,
                );
              }
              if (
                ["auto", "scroll"].includes(overflow)
              ) {
                local = true;
                break;
              }
            }
            if (!local) {
              check(
                box.left >= -1 && box.right <= width + 1,
                "outside " + name + " " + Math.round(box.right),
              );
            }
            if (
              el.matches("input,button,select,textarea,a[href]") &&
              !el.matches(":disabled,[aria-disabled=true]")
            ) {
              check(style.pointerEvents !== "none", "inactive " + name);
            }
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
          "clipped " + label + " " +
            (el.getAttribute("aria-labelledby") || el.className) + " " +
            el.scrollWidth + "/" + el.clientWidth,
        );
      }
    }
    root.style.fontSize = normal;
    const gutter = root.style.scrollbarGutter, overflow = root.style.overflowY;
    for (const mode of ["hidden", "scroll"]) {
      root.style.scrollbarGutter = mode === "scroll" ? "stable" : "auto";
      root.style.overflowY = mode;
      check(
        root.scrollWidth <= root.clientWidth,
        "scrollbar " + mode + " overflow",
      );
    }
    root.style.scrollbarGutter = gutter;
    root.style.overflowY = overflow;
  }

  function checkGrids() {
    const names = new Set<string>();
    for (
      const name
        of (globalThis as typeof globalThis & { adlaireTestGrids: string[] })
          .adlaireTestGrids
    ) names.add(name);
    check(names.size >= 97, "grid inventory");
    gridCount = names.size;
    const parent = document.createElement("div");
    const grids = Array.from(names, (name) => {
      const grid = document.createElement("div");
      grid.className = name;
      if (name === "adlaire-grid-auto") grid.classList.add("adlaire-grid");
      for (let i = 0; i < 3; i++) {
        const child = document.createElement("div");
        child.textContent = "項目 " + (i + 1);
        grid.append(child);
      }
      parent.append(grid);
      return grid;
    });
    document.body.append(parent);
    for (const width of [150, 200, 280, 900]) {
      parent.style.width = width + "px";
      for (const el of grids) {
        if (width === 900 && innerWidth >= 1024) {
          check(
            el.children[0].getBoundingClientRect().left !==
              el.children[1].getBoundingClientRect().left,
            "wide grid " + el.className,
          );
        }
        check(
          el.scrollWidth <= el.clientWidth + 1,
          "grid " + el.className + " " + width,
        );
      }
    }
    parent.remove();
  }

  function checkContrast() {
    if (matchMedia("(forced-colors: active)").matches) return;
    function light(color: string) {
      const [r, g, b] = color.match(/[0-9]+/g)!.slice(0, 3).map((n) =>
        Number(n) / 255
      ).map((x) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    for (
      const selector of [
        ".sample-swatch-green",
        ".adlaire-preview-compare-after",
      ]
    ) {
      const style = getComputedStyle(get(selector));
      const a = light(style.color), b = light(style.backgroundColor);
      check(
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5,
        "contrast " + selector,
      );
    }
  }

  globalThis.addEventListener("load", async () => {
    try {
      check(
        Array.from(document.images).every((image) =>
          image.complete && image.naturalWidth > 0
        ),
        "broken image",
      );
      check("AdlaireEditor" in window, "missing runtime");
      checkLayout();
      checkGrids();
      checkContrast();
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
      const editMode = get("button[data-adlaire-wysiwyg-mode=edit]");
      const reviewMode = get("button[data-adlaire-wysiwyg-mode=review]");
      const modeRoot = editMode.closest(".adlaire-wysiwyg")!;
      reviewMode.setAttribute("aria-disabled", "true");
      reviewMode.click();
      check(
        modeRoot.getAttribute("data-adlaire-wysiwyg-mode") === "edit",
        "disabled mode",
      );
      reviewMode.removeAttribute("aria-disabled");
      for (
        const [selected, other] of [[reviewMode, editMode], [
          editMode,
          reviewMode,
        ]]
      ) {
        selected.click();
        check(
          modeRoot.getAttribute("data-adlaire-wysiwyg-mode") ===
              selected.getAttribute("data-adlaire-wysiwyg-mode") &&
            selected.ariaPressed === "true" && selected.tabIndex === 0 &&
            other.ariaPressed === "false" && other.tabIndex === -1,
          "mode selection",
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
      start.value = "2026-10-02";
      start.dispatchEvent(new Event("input", { bubbles: true }));
      check(preset.ariaPressed === "false", "manual dates");
      start.value = "2026-10-01";
      start.dispatchEvent(new Event("change", { bubbles: true }));
      check(preset.ariaPressed === "true", "restored dates");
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
      const plainCopy = document.createElement("button");
      plainCopy.setAttribute("data-adlaire-copy", "example");
      document.body.append(plainCopy);
      plainCopy.click();
      await Promise.resolve();
      check(
        copied === "example" && !plainCopy.hasAttribute("data-adlaire-copied"),
        "plain clipboard rejection",
      );
      plainCopy.remove();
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
        check(
          get("[data-sample-field-count]").textContent === value.length + "/24",
          "character feedback",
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
          get("[data-sample-field-count]").textContent === "5/24" &&
          get("[data-sample-token-count]").textContent === "1",
        "reset",
      );
      checkContractStates();
      const visit = async (hash: string, move = () => {
        location.hash = hash;
      }) => {
        await new Promise<void>((resolve, reject) => {
          const arrived = () => {
            clearTimeout(timer);
            resolve();
          };
          const timer = setTimeout(() => {
            removeEventListener("hashchange", arrived);
            reject(Error("Missing hashchange " + hash));
          }, 600);
          addEventListener("hashchange", arrived, { once: true });
          move();
        });
        const selected = document.querySelectorAll<HTMLAnchorElement>(
          ".sample-showcase-nav a[aria-current]",
        );
        check(
          location.hash === hash &&
            (hash
              ? selected.length === 1 && selected[0].hash === hash
              : !selected.length),
          "sample location " + hash,
        );
      };
      await visit("#product-title");
      await visit("#generic-title");
      await visit("#product-title", () => history.back());
      await visit("#generic-title", () => history.forward());
      await visit("");
      const toggle = get("[data-adlaire-wysiwyg-toggle]");
      const panel = get("[data-sample-a11y-panel]");
      panel.tabIndex = -1;
      panel.focus();
      key(panel, "Escape");
      check(panel.hidden && document.activeElement === toggle, "editor focus");
      measured.add("closeWysiwygSurface");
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
    const untested = interactions.filter(({ hook }) => !measured.has(hook)).map(
      ({ hook }) => hook,
    );
    check(
      untested.length === 0,
      "missing interaction coverage " + untested.join(","),
    );
    parent.postMessage({
      width: innerWidth,
      errors,
      layoutCount,
      gridCount,
      measured: [...measured].sort(),
      stateChecks: stateChecks.sort(),
      untested,
    }, "*");
  });
})();
