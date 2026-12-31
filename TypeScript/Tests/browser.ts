/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// Runs only in a temporary copy of the sample under an isolated browser profile.
(() => {
  const errors: string[] = [];
  const measured = new Set<string>();
  const stateChecks: string[] = [];
  const individualChecks = new Set<string>();
  const interactions = (globalThis as typeof globalThis & {
    adlaireTestInteractions: {
      hook: string;
      individual: boolean;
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
  let capture: Record<string, unknown> | undefined;
  const observations: Record<string, unknown> = {};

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
  // Record a result only at the assertion that observes the behavior.
  const check = (condition: boolean, message: string, hook?: string) => {
    if (!condition) errors.push(message);
    else if (hook) individualChecks.add(hook);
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
      <aside inert id="old-inert">Disabled</aside>
      <button data-adlaire-column-toggle="pair" data-adlaire-column-root="#pair-table" aria-checked="true" id="pair-toggle">hide</button>
      <button data-adlaire-column-toggle="pair" data-adlaire-column-root="#pair-table" aria-checked="true" id="pair-alias">show</button>
      <table id="pair-table"><thead><tr><th data-adlaire-column="pair">A</th><th>B</th><th data-adlaire-sort="number">C</th></tr></thead>
        <tbody><tr id="pair-a"><td colspan="2">AB</td><td>2</td></tr><tr id="pair-b"><td colspan="2">CD</td><td>1</td></tr><tr id="pair-c"><td colspan="2">EF</td><td>1</td></tr></tbody></table>
      <div data-adlaire-column-manager><button data-adlaire-column-toggle="pair" id="pair-other" aria-checked="true">other</button>
      <table><thead><tr><th data-adlaire-column="pair">other</th></tr></thead></table></div>
      <div role="tablist" id="dynamic-tabs"><span hidden><button id="hidden-tab" aria-selected="true" data-adlaire-tab="#hidden-page">one</button></span><button id="shown-tab" data-adlaire-tab="#shown-page">two</button></div>
      <div id="hidden-page">one</div><div id="shown-page">two</div>
      <div data-adlaire-select-list id="key-list"><div data-adlaire-select aria-selected="true">A</div><div data-adlaire-select style="display:none">B</div><div data-adlaire-select>C</div></div>
      <div class="adlaire-wysiwyg" id="modes" data-adlaire-wysiwyg-mode="edit">
        <button data-adlaire-wysiwyg-mode="edit">Edit</button><span><button data-adlaire-wysiwyg-mode="review">Review</button></span><button data-adlaire-wysiwyg-mode="outline">Outline</button>
        <div class="adlaire-wysiwyg" id="child-mode" data-adlaire-wysiwyg-mode="edit"><button data-adlaire-wysiwyg-mode="edit">Inner</button></div>
      </div>
      <form id="protected">
        <div data-adlaire-date-picker>
          <button type="button" id="march" aria-pressed="true" data-adlaire-date-preset data-adlaire-date-start="#from" data-adlaire-date-end="#to" data-adlaire-date-start-value="2026-03-01" data-adlaire-date-end-value="2026-03-25">March</button>
          <input id="from" type="date" value="2026-02-01"><input id="to" type="date" value="2026-02-15">
        </div>
        <div data-adlaire-stepper><input id="qty" type="number" value="8"><button id="plus" type="button" data-adlaire-stepper-action="increment">+</button></div>
        <div data-adlaire-token-input><input id="tag" name="tags" value="new"><button id="tag-add" type="button" data-adlaire-token-add>add</button><div class="adlaire-token-list" id="tags"></div></div>
        <div data-adlaire-range><input id="limit" type="range" value="50" min="0" max="100" data-adlaire-range-input data-adlaire-range-output="#limit-display"><span id="limit-display"></span></div>
        <div data-adlaire-switch-group><button type="button" id="switch" class="initial" aria-checked="false" data-adlaire-switch-item="A">switch</button></div>
      </form>
      <form id="owner-a"><div data-adlaire-validate-summary></div></form>
      <form id="owner-b"><div data-adlaire-validate-summary></div></form>
      <label class="adlaire-field" id="moved">Moved<input id="moving" form="owner-a" required data-adlaire-validate></label>
      <div class="adlaire-field" id="shared-field"><input required data-adlaire-validate><input value="valid" data-adlaire-validate></div>
      <label class="adlaire-field">Mail<input type="email" id="dirty-mail" value=" user@example.org " data-adlaire-validate></label>
      <label class="adlaire-field">Number<input type="number" id="dirty-number" value="bad" data-adlaire-validate></label>
      <input id="outside" form="protected" value="ABC" data-adlaire-character-count="#outside-count"><span id="outside-count"></span>
      <div data-adlaire-token-input id="outside-tags"><input form="protected" value="new"><button data-adlaire-token-add>add</button>
        <div class="adlaire-token-list"><button type="button" id="keep1" class="adlaire-token" data-adlaire-token-remove="first">first</button><button type="button" id="keep2" class="adlaire-token" data-adlaire-token-remove="second">second</button></div></div>
      <div data-adlaire-token-input id="multi-tags"><input value="A"><input id="tagB" value="B"><button data-adlaire-token-add data-adlaire-token-input="#tagB">add</button><div class="adlaire-token-list"></div></div>
      <div data-adlaire-combobox id="city"><input data-adlaire-combobox-input><div role="listbox"><button data-adlaire-combobox-option="45">Tokyo</button><button data-adlaire-combobox-option="27">Osaka</button></div></div>
      <div hidden id="modal-b" role="dialog" aria-modal="true" class="adlaire-confirm-dialog"><button id="inside-b">close</button></div>
    `,
      "text/html",
    );
    fixtures.append(...Array.from(parsed.body.children));
    document.body.append(fixtures);
  });
  async function checkRevision164() {
    const fixture = document.createElement("div");
    const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
    const field = (id: string) => get<HTMLInputElement>("#rev-" + id);
    const fire = (el: HTMLElement, name = "input") =>
      el.dispatchEvent(new Event(name, { bubbles: true }));
    const markup = `
    <form id="rev-b"></form><form id="rev-a">
    <div data-adlaire-combobox>
      <div data-adlaire-combobox><input id="rev-child" data-adlaire-combobox-input><div role="listbox"><button type="button" data-adlaire-combobox-option="inner">child</button></div></div>
      <input data-adlaire-combobox-input id="rev-combo"><div role="listbox"><button type="button" id="rev-apple" data-adlaire-combobox-option="apple">apple</button><button type="button" id="rev-orange" data-adlaire-combobox-option="orange">orange</button></div>
    </div>
    <div data-adlaire-stepper><div data-adlaire-stepper><input id="rev-ten" type="number" value="10"></div><input type="number" id="rev-twenty" value="20"><button type="button" id="rev-plus" data-adlaire-stepper-action="increment">+</button></div>
    <div data-adlaire-token-input><input id="rev-tags" value="X"><button type="button" id="rev-add" data-adlaire-token-add>Add</button>
    <div class="adlaire-token-list" id="rev-list"><div data-adlaire-token-input><input><button type="button" class="adlaire-token" data-adlaire-token-remove="X">X</button></div></div></div>
    <div data-adlaire-token-input><input><button type="button" id="rev-tag" class="adlaire-token" data-adlaire-token-remove="x">x</button></div>
    <div data-adlaire-date-picker>
      <input id="rev-start" type="date" value="2026-05-30"><input id="rev-end" type="date" value="2026-04-30">
      <button type="button" data-adlaire-date-preset id="rev-period" data-adlaire-date-start="#rev-start" data-adlaire-date-end="#rev-end" data-adlaire-date-start-value="2026-05-30" data-adlaire-date-end-value="2026-04-30">preset</button>
      <div data-adlaire-date-picker><input type="date" id="rev-n1" value="2026-05-01"><input type="date" id="rev-n2" value="2026-05-02"><button type="button" id="rev-inner" aria-pressed="true" data-adlaire-date-preset data-adlaire-date-start="#rev-n1" data-adlaire-date-end="#rev-n2" data-adlaire-date-start-value="2026-05-01" data-adlaire-date-end-value="2026-05-02">valid</button></div>
    </div>
    <label>Required<input name="querySelector" id="rev-required" required data-adlaire-validate></label><div id="rev-summary" data-adlaire-validate-summary></div>
    <div data-adlaire-range id="rev-range"><input data-adlaire-range-input type="range" min="-1e308" max="1e308" value="0" id="rev-large"></div>
    <input maxlength="0" id="rev-zero" data-adlaire-character-count="#rev-count"><span id="rev-count"></span>
    </form>
    <div data-adlaire-pagination><button data-adlaire-page-select="1" aria-current="page">1</button><span style="display:none"><button data-adlaire-page-select="2">2</button></span><button id="rev-last" data-adlaire-page-select="3">3</button><button id="rev-next" data-adlaire-page-select="next">next</button>
    <div data-adlaire-pagination><button id="rev-page" data-adlaire-page-select="1" aria-current="page">a</button></div></div>
    <div data-adlaire-saved-view-root><button id="rev-view" data-adlaire-saved-view-apply="a">a</button><div data-adlaire-saved-view-root><button aria-pressed="true" data-adlaire-saved-view-apply="b" id="rev-view2">b</button></div></div>
    <div class="adlaire-milestone-tracker"><button id="rev-step" data-adlaire-milestone-select>Step</button><div class="adlaire-milestone-tracker"><button id="rev-step2" data-adlaire-milestone-select aria-current="step">Inner</button></div></div>
    <div class="adlaire-git-code-view"><button id="rev-first" data-adlaire-code-line>1</button><div class="adlaire-git-code-view"><button id="rev-private" data-adlaire-code-line aria-selected="true">inner</button></div><button id="rev-second" data-adlaire-code-line>2</button></div>
    <div data-adlaire-toc><a data-adlaire-toc-link hidden href="#rev-test">start</a><a id="rev-link" data-adlaire-toc-link href="#rev-middle">active</a></div>
    <div role="tablist"><button data-adlaire-tab aria-controls="rev-panel" id="rev-tab">A</button><button data-adlaire-tab="#rev-panel">B</button></div><div id="rev-panel">panel</div>
    <button id="rev-tree" data-adlaire-tree-toggle="article" aria-expanded="true">Tree</button>
    <div class="adlaire-toast"><button id="rev-dismiss" data-adlaire-toast-dismiss data-adlaire-target="#missing">Close</button></div>
    <div data-adlaire-column-manager><button id="rev-column" aria-checked="true" data-adlaire-column-toggle="x">column</button>
    <table data-adlaire-sort-multi="true"><thead><tr><th data-adlaire-column="x" aria-sort="ascending" data-adlaire-sort-order="2" data-adlaire-sort="number" id="rev-sort">A</th><th id="rev-sort2" data-adlaire-sort="number">B</th></tr></thead>
    <tbody><tr><td id="rev-cell" hidden>2</td><td>1</td></tr><tr><td>1</td><td>2</td></tr></tbody></table></div>
    <div class="adlaire-wysiwyg" data-adlaire-wysiwyg-mode="b"><button data-adlaire-wysiwyg-mode="a" aria-pressed="true" id="rev-mode1">a</button><button data-adlaire-wysiwyg-mode="b" id="rev-mode2">b</button>
    <div data-adlaire-wysiwyg-select tabindex="0" id="rev-block" aria-selected="true"><button id="rev-button">child</button></div><div data-adlaire-wysiwyg-select tabindex="-1" id="rev-other">other</div>
    <div class="adlaire-wysiwyg-slash-menu" role="listbox"><button role="option" data-adlaire-wysiwyg-slash-item="a" id="rev-option1">1</button><button role="option" data-adlaire-wysiwyg-slash-item="b" id="rev-option2">2</button></div>
    </div>`;
    fixture.append(
      ...Array.from(
        new DOMParser().parseFromString(markup, "text/html").body.children,
      ),
    );
    async function checkFormOwnership() {
      const combo = field("combo"), orange = field("orange");
      let outerEvents = 0, innerEvents = 0;
      combo.addEventListener("change", () => outerEvents++);
      field("child").addEventListener("change", () => innerEvents++);
      fire(combo);
      combo.readOnly = true;
      orange.click();
      check(
        !combo.value && !field("child").value && !outerEvents && !innerEvents,
        "FM01 read-only",
      );
      combo.readOnly = false;
      fire(combo);
      orange.click();
      check(
        combo.value === "orange" && !field("child").value &&
          outerEvents === 1 && innerEvents === 0,
        "FM01 outer input",
      );
      combo.value = "ora";
      orange.id = "rev-apple";
      fire(combo);
      key(combo, "ArrowDown");
      check(!combo.hasAttribute("aria-activedescendant"), "FM09 duplicate ID");
      key(combo, "Enter");
      check(combo.value === "ora", "FM09 ambiguous commit");
      orange.id = "rev-orange";
      fire(combo);
      key(combo, "ArrowDown");
      check(
        combo.getAttribute("aria-activedescendant") === orange.id,
        "FM09 corrected reference",
      );
      key(combo, "Enter");
      check(combo.value === "orange", "FM09 corrected commit");
      const plus = field("plus");
      const duplicate = field("twenty").cloneNode() as HTMLInputElement;
      duplicate.removeAttribute("id");
      plus.before(duplicate);
      plus.click();
      duplicate.remove();
      plus.setAttribute("form", "rev-b");
      plus.click();
      plus.removeAttribute("form");
      plus.dataset.adlaireStepperAction = "other";
      plus.click();
      plus.dataset.adlaireStepperAction = "increment";
      check(
        field("twenty").value === "20",
        "FM02 reject ambiguous target, foreign owner and unknown action",
      );
      field("plus").click();
      field("twenty").readOnly = true;
      field("plus").click();
      check(
        field("twenty").value === "21" && field("ten").value === "10",
        "FM02 stepper owner",
      );
      const foreign = document.createElement("input");
      foreign.name = "other";
      foreign.value = "memo";
      foreign.setAttribute("form", "rev-b");
      field("list").append(foreign);
      const nextForeign = foreign.cloneNode() as HTMLInputElement;
      nextForeign.value = "second";
      foreign.after(nextForeign);
      let foreignEvents = 0;
      foreign.addEventListener("input", () => foreignEvents++);
      foreign.addEventListener("change", () => foreignEvents++);
      const formA = get<HTMLFormElement>("#rev-a");
      const tag = field("tag");
      tag.click();
      formA.addEventListener("reset", (event) => event.preventDefault(), {
        once: true,
      });
      formA.reset();
      await wait();
      check(!tag.isConnected, "FM04 removed");
      field("add").setAttribute("form", "rev-b");
      field("add").click();
      check(field("tags").value === "X", "FM05 cross-form token");
      field("add").removeAttribute("form");
      field("add").click();
      check(
        field("tags").value === "" &&
          field("list").querySelectorAll(".adlaire-token").length === 2,
        "FM06 isolated duplicates",
      );
      field("tags").value = "X";
      field("add").click();
      check(
        field("list").querySelectorAll(".adlaire-token").length === 2,
        "FM06 no local duplicates",
      );
      foreign.focus();
      foreign.setSelectionRange(1, 3);
      formA.reset();
      formA.reset();
      await wait();
      check(
        foreign.parentElement === field("list") &&
          foreign.nextElementSibling === nextForeign &&
          document.activeElement === foreign && foreign.selectionStart === 1 &&
          foreign.selectionEnd === 3 && !foreignEvents &&
          new FormData(get<HTMLFormElement>("#rev-b")).getAll("other").join(
              ",",
            ) === "memo,second",
        "FM03 foreign value",
      );
      check(
        tag.isConnected && fixture.querySelectorAll("#rev-tag").length === 1,
        "FM04 restored",
      );
      formA.reset();
      field("add").click();
      await wait();
      check(
        field("list").querySelectorAll(".adlaire-token").length === 2,
        "FM04 post reset add",
      );
    }
    async function checkFormValues() {
      const formA = get<HTMLFormElement>("#rev-a");
      const period = field("period");
      fire(field("start"), "change");
      check(period.ariaPressed === "false", "FM07 reversed range");
      period.dataset.adlaireDateStartValue = "2026-04-01";
      period.dataset.adlaireDateStart = "#rev-start,#rev-end";
      period.click();
      check(
        field("start").value === "2026-05-30" && period.ariaPressed === "false",
        "FM07 ambiguous dates",
      );
      period.dataset.adlaireDateStart = "#rev-start";
      period.setAttribute("form", "rev-b");
      period.click();
      check(field("start").value === "2026-05-30", "FM05 date owner");
      period.removeAttribute("form");
      period.click();
      check(
        field("start").value === "2026-04-01" &&
          field("inner").ariaPressed === "true",
        "FM08 local range",
      );
      for (
        const name of ["querySelector", "querySelectorAll", "elements", "reset"]
      ) {
        const required = field("required");
        required.name = name;
        required.value = "";
        fire(required);
        check(!!field("summary").textContent, "FM10 " + name);
        required.value = "ok";
        fire(required);
        check(!field("summary").textContent, "FM10 clear " + name);
        for (const initial of ["", "valid"]) {
          required.defaultValue = initial;
          required.value = initial ? "" : "ok";
          fire(required);
          HTMLFormElement.prototype.reset.call(formA);
          await wait();
          check(
            required.value === initial &&
              required.ariaInvalid === String(!initial) &&
              field("summary").hidden === !!initial &&
              !!field("summary").textContent === !initial,
            "FM10 reset " + name + " expected initial " +
              JSON.stringify(initial) +
              " got " + required.value + " " + required.ariaInvalid + " " +
              field("summary").textContent,
          );
        }
      }
      fire(field("large"));
      check(
        field("range").style.getPropertyValue("--adlaire-range-value") ===
          "50%",
        "FM11 midpoint",
      );
      const large = field("large");
      for (
        const [min, max, value, expected] of [
          ["-1e308", "1e308", "-1e308", "0%"],
          ["-1e308", "1e308", "1e308", "100%"],
          ["-0.5", "0.5", "0", "50%"],
          ["3", "3", "3", "0%"],
        ]
      ) {
        large.step = "any";
        large.min = min;
        large.max = max;
        large.value = value;
        const before = large.value;
        fire(large);
        const actual = field("range").style.getPropertyValue(
          "--adlaire-range-value",
        );
        check(
          before === large.value && actual === expected,
          "FM11 expected " + expected + " got " + actual + " value=" + before,
        );
      }
      fire(field("zero"));
      check(field("count").textContent === "0/0", "FM12 zero");
      const zero = field("zero");
      zero.removeAttribute("maxlength");
      zero.value = "🍎";
      fire(zero);
      check(field("count").textContent === "2", "FM12 omitted");
      zero.maxLength = 3;
      zero.value += "x";
      fire(zero);
      check(field("count").textContent === "3/3", "FM12 emoji");
    }
    async function checkNestedControls() {
      field("next").click();
      field("step").click();
      field("view").click();
      check(
        field("page").ariaCurrent === "page" &&
          field("step2").ariaCurrent === "step" &&
          field("view2").ariaPressed === "true",
        "UX01 nested groups",
      );
      check(field("last").ariaCurrent === "page", "UX02 visible pages");
      check(
        field("view").ariaPressed === "true" && !field("view").ariaCurrent,
        "UX11 one active state",
      );
      key(field("first"), "ArrowDown");
      check(
        document.activeElement === field("second") &&
          field("private").ariaSelected === "true",
        "UX03 lines",
      );
      const link = field("link"),
        start = link.previousElementSibling as HTMLElement;
      check(link.tabIndex === 0, "UX04 toc entry");
      const prior = location.href;
      history.replaceState(null, "", prior.split("#")[0] + "#rev-middle");
      dispatchEvent(new HashChangeEvent("hashchange"));
      link.hidden = true;
      start.hidden = false;
      await wait();
      check(
        link.ariaCurrent === "location" && link.tabIndex === -1 &&
          start.tabIndex === 0,
        "UX04 hidden current",
      );
      link.hidden = false;
      await wait();
      check(link.tabIndex === 0 && start.tabIndex === -1, "UX04 restore entry");
      history.replaceState(null, "", prior);
      dispatchEvent(new HashChangeEvent("hashchange"));
      field("tab").click();
      check(
        !field("panel").hidden && field("tab").ariaSelected === "true",
        "UX05 one panel",
      );
      field("tree").click();
      check(field("tree").ariaExpanded === "true", "UX06 missing ID");
      field("tree").dataset.adlaireTreeToggle = "";
      field("tree").setAttribute("aria-controls", "rev-panel");
      field("tree").click();
      check(field("panel").hidden, "UX10 empty hook");
      field("tree").dataset.adlaireTreeToggle = "#rev-view";
      field("tree").click();
      check(
        field("panel").hidden && field("tree").ariaExpanded === "false",
        "UX10 conflicting references",
      );
      field("dismiss").click();
      check(!!fixture.querySelector("#rev-dismiss"), "UX07 invalid target");
      field("column").click();
      field("column").click();
      check(field("cell").hidden, "UX08 original hidden");
      field("sort2").click();
      check(
        field("sort").dataset.adlaireSortOrder === "1" &&
          field("sort2").dataset.adlaireSortOrder === "2",
        "UX09 priorities",
      );
    }
    async function checkEditorEntries() {
      const panel = field("block").closest(".adlaire-wysiwyg")!;
      const toggle = document.createElement("button");
      toggle.setAttribute("data-adlaire-wysiwyg-toggle", "");
      toggle.setAttribute("aria-controls", "section");
      toggle.ariaExpanded = "true";
      panel.append(toggle);
      toggle.click();
      check(
        toggle.ariaExpanded === "true" && !get("section").hidden,
        "UX06 missing editor ID",
      );
      check(
        key(field("button"), "Enter") && key(field("button"), " ") &&
          key(field("button"), "ArrowDown"),
        "WE01 native keys",
      );
      field("other").click();
      field("button").click();
      check(field("other").ariaSelected === "true", "WE01 child control");
      field("other").hidden = true;
      field("option1").disabled = true;
      await wait();
      check(
        field("block").tabIndex === 0 && field("other").tabIndex === -1,
        "WE02 Tab",
      );
      check(
        field("option1").tabIndex === -1 && field("option2").tabIndex === 0 &&
          field("option2").ariaSelected === "true",
        "WE03 menu",
      );
      check(
        field("mode1").ariaPressed === "false" &&
          field("mode2").ariaPressed === "true",
        "WE04 modes",
      );
      field("mode2").disabled = true;
      field("block").hidden = true;
      field("option2").hidden = true;
      await wait();
      check(
        field("mode2").ariaPressed === "true" &&
          field("mode2").tabIndex === -1 &&
          field("mode1").tabIndex === 0,
        "WE04 disabled current mode",
      );
      check(
        field("block").tabIndex === -1 && field("other").tabIndex === -1 &&
          field("other").ariaSelected === "true",
        "WE02 all unavailable",
      );
      check(
        field("option1").tabIndex === -1 && field("option2").tabIndex === -1,
        "WE03 all unavailable",
      );
      field("other").hidden = false;
      field("option2").hidden = false;
      field("mode2").disabled = false;
      await wait();
      check(
        field("other").tabIndex === 0 && field("option2").tabIndex === 0 &&
          field("mode2").tabIndex === 0,
        "WE02 WE03 WE04 restored",
      );
      for (
        const item of document.querySelectorAll(
          ".adlaire-wysiwyg-canvas [data-adlaire-wysiwyg-select]",
        )
      ) check(!!item.closest("[role=listbox][aria-label]"), "WE05 named owner");
    }
    let stage = "preparation";
    try {
      document.body.append(fixture);
      await wait();
      for (
        const [id, test] of [
          ["FM01–06", checkFormOwnership],
          ["FM07–12", checkFormValues],
          ["UX01–11", checkNestedControls],
          ["WE01–05", checkEditorEntries],
        ] as const
      ) {
        stage = id + " operation";
        await test();
      }
    } catch (error) {
      errors.push(
        "QA08 " + stage + " expected successful execution, got " +
          String(error),
      );
    } finally {
      fixture.remove();
    }
  }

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
        "data-adlaire-toggle",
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
      "data-adlaire-select",
    );
    const toast = get("#test-toast button");
    toast.focus();
    toast.click();
    check(
      active(get("#after-toast")),
      "toast restore",
      "data-adlaire-toast-dismiss",
    );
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
    check(
      !side.inert && side.clientWidth > 0,
      "expanded sidebar",
      "data-adlaire-sidebar-toggle",
    );
    const pane = get("#test-split .adlaire-pane-resize-handle");
    key(pane, "ArrowRight");
    const split = get("#test-split");
    check(
      split.dataset.adlairePaneRatio === "55" && pane.ariaValueNow === "55" &&
        split.lastElementChild!.clientWidth > 100 &&
        (innerWidth > 768 ||
          split.lastElementChild!.clientWidth >= split.clientWidth - 3),
      "split column",
      "data-adlaire-split-pane",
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
      "data-adlaire-carousel-action",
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
      check(
        panel.dataset.adlairePanelSize === "240",
        "panel drag",
        "data-adlaire-resizable-panel",
      );
      panel.remove();
      get("#test-fixtures").append(panel);
      await Promise.resolve();
      key(handle, "ArrowLeft");
      check(
        handle.getAttribute("aria-valuenow") === "264",
        "RTL remount",
        "data-adlaire-resize-handle",
      );
    }
    await checkPanelChanges();
    checkEditorFocus();
    await checkFormTransitions();
    await checkFormOwnership();
    await checkResetOrder();
    await checkSurfaceChanges();
    await checkFieldChanges();
    await checkSharedControls();
    if ([375, 1440].includes(innerWidth)) await checkRevision164();
    const search = get<HTMLInputElement>("#test-search input");
    search.value = "beta";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    check(
      get("#test-search span").textContent === "1" &&
        get("#test-search p").hidden,
      "search count",
      "data-adlaire-search-input",
    );
    get("#chip-test button:last-of-type").click();
    check(
      get("#chip-test div").hidden,
      "filter chip",
      "data-adlaire-filter-chip",
    );
    get("#remove-test button").click();
    check(
      !document.querySelector("#remove-test"),
      "remove attachment",
      "data-adlaire-remove",
    );
    get("#dismiss-test button").click();
    check(
      get("#dismiss-test").hidden,
      "dismiss popover",
      "data-adlaire-dismiss",
    );
    key(get("#key-sort th"), "Enter");
    check(
      get("#key-sort td").textContent === "1",
      "keyboard sort",
      "sortTable",
    );
    measured.add("sortTable");
    const dot = document.createElement("button");
    dot.setAttribute("data-adlaire-carousel-index", "1");
    get("#test-carousel").append(dot);
    dot.click();
    check(
      dot.getAttribute("aria-current") === "true",
      "go to slide",
      "data-adlaire-carousel-index",
    );
    get("#test-fixtures").remove();
  }

  async function checkPanelChanges() {
    const open = get("#open-a"),
      alias = get("#alias-a"),
      inside = get("#open-b"),
      panel = get("#modal-a");
    for (const button of [open, alias]) button.ariaPressed = "false";
    get("#visible-c").click();
    open.click();
    inside.click();
    get("#modal-b").hidden = true;
    await Promise.resolve();
    check(
      open.inert && !panel.inert && document.activeElement === inside &&
        document.documentElement.dataset.adlaireOverlayDepth === "1",
      "B01 nested hidden",
    );
    check(
      !get("#vc").hidden && get("#visible-c").ariaSelected === "true",
      "B01 preserve background selection",
    );
    panel.hidden = true;
    await Promise.resolve();
    check(
      !open.inert && get("#old-inert").inert &&
        !panel.classList.contains("is-open") &&
        document.activeElement === open &&
        !document.documentElement.hasAttribute("data-adlaire-overlay-depth") &&
        [open, alias].every((el) =>
          el.ariaExpanded === "false" && el.ariaPressed === "false"
        ),
      "B01 hidden modal",
    );
    alias.click();
    const replacement = document.createElement("div");
    replacement.id = panel.id;
    replacement.hidden = true;
    replacement.className = panel.className;
    panel.replaceWith(replacement);
    await Promise.resolve();
    check(
      [open, alias].every((el) =>
        el.ariaPressed === "false" && el.ariaExpanded === "false"
      ) && document.activeElement === alias,
      "B02 replace modal",
    );
    open.click();
    check(!replacement.hidden && open.inert, "B02 reopen");
    key(replacement, "Escape");
    replacement.replaceWith(panel);
    await Promise.resolve();

    const table = get<HTMLTableElement>("#pair-table"),
      sort = get("#pair-table th:last-child");
    const order = () =>
      Array.from(table.tBodies[0].rows, (row) => row.id).join();
    const first = get("#pair-toggle"),
      second = get("#pair-alias"),
      other = get("#pair-other");
    const span = get<HTMLTableCellElement>("#pair-a td");
    first.click();
    check(
      first.ariaChecked === "false" && second.ariaChecked === "false" &&
        other.ariaChecked === "true" && span.colSpan === 1,
      "B04 shared column",
    );
    sort.click();
    check(
      order() === "pair-b,pair-c,pair-a" && sort.ariaSort === "ascending",
      "B03 hidden ascending",
    );
    sort.click();
    check(
      order() === "pair-a,pair-b,pair-c" && sort.ariaSort === "descending",
      "B03 hidden descending",
    );
    second.click();
    sort.click();
    check(
      first.ariaChecked === "true" && second.ariaChecked === "true" &&
        Number(span.colSpan) === 2 && order() === "pair-b,pair-c,pair-a",
      "B04 restore",
      "data-adlaire-column-toggle",
    );
    span.rowSpan = 2;
    sort.click();
    check(
      order() === "pair-b,pair-c,pair-a" && sort.ariaSort === "ascending",
      "B03 reject ambiguous table",
    );

    const tab = get("#hidden-tab"),
      group = tab.parentElement!,
      next = get<HTMLButtonElement>("#shown-tab");
    const old = get("#hidden-page"), current = get("#shown-page");
    const activeNext = () =>
      old.hidden && !current.hidden && tab.tabIndex === -1 &&
      next.tabIndex === 0 && next.ariaSelected === "true";
    check(activeNext(), "B05 hidden ancestor");
    group.hidden = false;
    tab.click();
    tab.focus();
    group.style.display = "none";
    await Promise.resolve();
    check(activeNext() && document.activeElement === next, "B05 CSS ancestor");
    next.disabled = true;
    await Promise.resolve();
    check(
      current.hidden && old.hidden && next.tabIndex === -1,
      "B05 none available",
    );
    next.disabled = false;
    group.style.display = "";
    await Promise.resolve();
    tab.click();
    tab.focus();
    tab.remove();
    await Promise.resolve();
    check(
      old.hidden && !current.hidden && next.tabIndex === 0 &&
        document.activeElement === next,
      "B06 orphan panel",
    );
    group.append(tab);
    await Promise.resolve();
    check(old.hidden !== current.hidden, "B06 reinsert");
    get("#dynamic-tabs").replaceChildren();
    await Promise.resolve();
    check(
      old.hidden && current.hidden && !get("#p2").hidden,
      "B06 isolated tab lists",
    );

    const start = get("#key-list div"), end = get("#key-list div:last-child");
    start.focus();
    for (
      const [press, expected] of [["ArrowDown", end], ["ArrowUp", start], [
        "End",
        end,
      ], ["Home", start]] as const
    ) {
      key(document.activeElement as HTMLElement, press);
      check(
        document.activeElement === expected && expected.tabIndex === 0 &&
          expected.ariaSelected === "true",
        "B07 skip hidden " + press,
      );
    }
  }

  function checkEditorFocus() {
    const modes = get("#modes"),
      edit = get("#modes > button"),
      outline = get("#modes > button:last-of-type");
    for (const node of [get("#modes span"), get("#modes span button")]) {
      for (const style of ["display:none", "visibility:hidden", "hidden"]) {
        node.hidden = style === "hidden";
        node.style.cssText = style === "hidden" ? "" : style;
        edit.focus();
        for (
          const [press, expected] of [
            ["ArrowRight", outline],
            ["ArrowLeft", edit],
            ["End", outline],
            ["Home", edit],
          ] as const
        ) {
          key(document.activeElement as HTMLElement, press);
          check(
            document.activeElement === expected && expected.tabIndex === 0 &&
              expected.ariaPressed === "true" &&
              modes.dataset.adlaireWysiwygMode ===
                expected.dataset.adlaireWysiwygMode &&
              get("#child-mode").dataset.adlaireWysiwygMode === "edit",
            "B08 " + press + " " + style,
          );
        }
        node.hidden = false;
        node.style.cssText = "";
      }
    }
    const panel = get("#draft-panel"),
      open = get<HTMLButtonElement>("#draft-opener"),
      alias = get("#draft-alias");
    panel.tabIndex = -1;
    for (const mode of ["first", "second", "hidden", "disabled", "removed"]) {
      const origin = mode === "second" ? alias : open;
      origin.click();
      panel.focus();
      if (mode === "hidden") open.hidden = true;
      if (mode === "disabled") open.disabled = true;
      if (mode === "removed") open.remove();
      key(panel, "Escape");
      check(
        document.activeElement === (mode === "first" ? open : alias) &&
          panel.hidden && alias.ariaExpanded === "false" &&
          (!open.isConnected || open.ariaExpanded === "false"),
        "B09 restore " + mode,
      );
      if (!open.isConnected) alias.before(open);
      open.hidden = false;
      open.disabled = false;
    }
    open.click();
    panel.focus();
    open.remove();
    alias.remove();
    key(panel, "Escape");
    check(
      panel.hidden && document.activeElement === get("#draft-block"),
      "B09 all controls removed",
    );
    panel.before(open, alias);

    const heading = get(
      ".adlaire-wysiwyg-canvas .adlaire-wysiwyg-block-selected",
    );
    const error = get(".adlaire-wysiwyg-canvas .adlaire-wysiwyg-block-error");
    const before = [heading.cloneNode(true), error.cloneNode(true)];
    heading.focus();
    key(heading, "ArrowDown");
    check(
      document.activeElement === error && error.ariaSelected === "true" &&
        heading.ariaSelected === "false" && error.tabIndex === 0,
      "editor block selection",
    );
    key(error, "ArrowUp");
    check(
      document.activeElement === heading && heading.isEqualNode(before[0]) &&
        error.isEqualNode(before[1]),
      "editor block selection restored",
    );
  }

  async function checkFormTransitions() {
    const input = (s: string) => get<HTMLInputElement>(s);
    const fire = (el: HTMLElement, type = "input") =>
      el.dispatchEvent(new Event(type, { bubbles: true }));
    const waitReset = () => new Promise((resolve) => setTimeout(resolve, 10));
    const form = get<HTMLFormElement>("#protected"),
      march = get("#march"),
      start = input("#from"),
      end = input("#to");
    const dates = () => start.value + " " + end.value;
    check(
      dates() === "2026-02-01 2026-02-15" && march.ariaPressed === "false",
      "C01 preserve dates",
    );
    start.value = "";
    fire(start);
    check(dates() === " 2026-02-15", "C01 partial");
    end.value = "";
    fire(end);
    check(dates() === " " && march.ariaPressed === "false", "C01 empty");
    form.reset();
    await waitReset();

    const qty = input("#qty"),
      field = input("#tag"),
      add = get("#tag-add"),
      list = get("#tags");
    const events: string[] = [];
    for (const type of ["input", "change"]) {
      form.addEventListener(
        type,
        (e) => events.push((e.target as Element).id + " " + type),
      );
    }
    for (const attr of ["disabled", "aria-disabled", "readonly"]) {
      for (const target of [end, qty, field]) target.setAttribute(attr, "true");
      march.click();
      get("#plus").click();
      add.click();
      check(
        dates() === "2026-02-01 2026-02-15" && qty.value === "8" &&
          field.value === "new" && !list.childElementCount && !events.length,
        "C03 protected " + attr,
      );
      for (const target of [end, qty, field]) target.removeAttribute(attr);
    }
    march.ariaDisabled = "true";
    march.click();
    march.removeAttribute("aria-disabled");
    check(
      !events.length && dates() === "2026-02-01 2026-02-15",
      "C03 disabled trigger",
    );
    march.click();
    march.click();
    get("#plus").click();
    add.click();
    check(
      events.join() ===
          "from input,from change,to input,to change,qty input,qty change,tag input,tag change" &&
        dates() === "2026-03-01 2026-03-25" && qty.value === "9",
      "C03 recovery order",
    );

    const first = get("#tags button");
    field.ariaDisabled = "true";
    first.click();
    check(first.isConnected && events.length === 8, "C03 protected removal");
    field.removeAttribute("aria-disabled");
    const tags = () => {
      const data = new FormData(form);
      data.delete("tags");
      for (
        const token of list.querySelectorAll("[data-adlaire-token-remove]")
      ) {
        data.append("tags", token.getAttribute("data-adlaire-token-remove")!);
      }
      return JSON.stringify(data.getAll("tags"));
    };
    check(tags() === '["new"]', "C16 initial");
    field.value = "two";
    add.click();
    check(tags() === '["new","two"]', "C16 order", "data-adlaire-token-add");
    field.value = "new";
    add.click();
    check(
      tags() === '["new","two"]' && field.value === "new" &&
        events.slice(8).join() === "tag input,tag change",
      "C16 duplicate",
    );
    first.click();
    check(
      tags() === '["two"]' &&
        events.slice(10).join() === "tag input,tag change",
      "C16 remove",
    );

    const limit = input("#limit"),
      meter = () =>
        limit.parentElement!.style.getPropertyValue("--adlaire-range-value");
    limit.max = "30";
    await Promise.resolve();
    check(
      limit.value === "30" && limit.ariaValueNow === "30" &&
        limit.ariaValueText === "30" &&
        get("#limit-display").textContent === "30" && meter() === "100%",
      "C05 lower max",
    );
    limit.max = "100";
    limit.min = "40";
    await Promise.resolve();
    check(
      limit.ariaValueNow === limit.value && meter() === "0%",
      "C05 raise min",
    );
    limit.value = "56";
    limit.step = "10";
    await Promise.resolve();
    check(
      limit.ariaValueNow === limit.value &&
        get("#limit-display").textContent === limit.value,
      "C05 step",
    );

    const a = get("#owner-a div"),
      b = get("#owner-b div"),
      moving = input("#moving");
    moving.setAttribute("form", "owner-b");
    await Promise.resolve();
    check(
      a.hidden && !a.textContent && b.textContent === "Moved",
      "C06 move",
      "data-adlaire-validate-summary",
    );
    moving.value = "ok";
    fire(moving);
    check(a.hidden && b.hidden, "C06 correct");
    moving.value = "";
    fire(moving);
    moving.setAttribute("form", "owner-a");
    fire(moving);
    await Promise.resolve();
    check(!a.hidden && b.hidden, "C06 input in same turn");
    moving.setAttribute("form", "owner-b");
    await Promise.resolve();
    const label = get("#moved");
    const copy = label.cloneNode(true) as HTMLElement;
    copy.id = "new-field";
    const added = copy.querySelector("input")!;
    added.id = "added";
    added.removeAttribute("aria-invalid");
    label.remove();
    await Promise.resolve();
    check(b.hidden && !b.textContent, "C06 remove");
    for (let i = 0; i < 2; i++) {
      get("#test-fixtures").append(copy);
      await Promise.resolve();
      check(
        added.ariaInvalid === "true" && b.textContent === "Moved" &&
          !a.textContent,
        "C07 insert",
      );
      copy.remove();
      await Promise.resolve();
    }
    const shared = get("#shared-field"), bad = input("#shared-field input");
    check(
      shared.classList.contains("adlaire-field-error") &&
        bad.ariaInvalid === "true",
      "C08 aggregate",
    );
    shared.append(bad);
    await Promise.resolve();
    check(shared.classList.contains("adlaire-field-error"), "C08 reorder");
    bad.value = "ok";
    fire(bad);
    check(shared.classList.contains("adlaire-field-success"), "C08 valid");
    for (const el of shared.querySelectorAll("input")) el.disabled = true;
    await Promise.resolve();
    check(
      !shared.matches(".adlaire-field-error,.adlaire-field-success"),
      "C08 neutral",
    );
    for (const el of [input("#dirty-mail"), input("#dirty-number")]) {
      const original = el.value;
      for (
        const value of [
          original,
          el.type === "email" ? "a@b.test" : "3",
          original,
        ]
      ) {
        el.value = value;
        fire(el);
        check(
          el.parentElement!.dataset.adlaireFieldDirty ===
            String(value !== original),
          "C09 " + el.type,
        );
      }
    }
    const outside = input("#outside"),
      count = get("#outside-count"),
      sw = get("#switch"),
      root = get("#outside-tags"),
      external = input("#outside-tags input");
    const keep = get("#keep1");
    outside.value = "x";
    fire(outside);
    sw.classList.replace("initial", "custom");
    sw.click();
    get("#outside-tags [data-adlaire-token-add]").click();
    keep.click();
    form.addEventListener("reset", (e) => e.preventDefault(), { once: true });
    form.reset();
    await waitReset();
    check(
      outside.value === "x" && count.textContent === "1" &&
        sw.ariaChecked === "true" && external.value === "" &&
        !keep.isConnected && tags() === '["two"]',
      "C10-C12 cancelled reset",
    );
    form.reset();
    await waitReset();
    check(
      outside.value === "ABC" && count.textContent === "3",
      "C10 external count",
    );
    check(
      sw.className === "custom" && sw.ariaChecked === "false",
      "C11 own state only",
    );
    check(
      external.value === "new" && root.dataset.adlaireTokenCountValue === "2" &&
        keep.isConnected && keep.nextElementSibling === get("#keep2") &&
        get("#keep2").nextElementSibling === null,
      "C12 restore initial nodes",
    );
    check(
      tags() === "[]" && field.value === "new" &&
        dates() === "2026-02-01 2026-02-15" && march.ariaPressed === "false",
      "C16 restore initial tags and C01 dates",
    );

    const addB = get("#multi-tags button"), tagB = input("#tagB");
    for (const selector of ["input", "[", "#outside", "#missing"]) {
      addB.dataset.adlaireTokenInput = selector;
      addB.click();
      check(
        tagB.value === "B" && input("#multi-tags input").value === "A" &&
          !get("#multi-tags div").childElementCount,
        "C13 reject " + selector,
      );
    }
    addB.dataset.adlaireTokenInput = "#tagB";
    addB.click();
    check(
      !tagB.value && input("#multi-tags input").value === "A" &&
        get("#multi-tags div").textContent === "B",
      "C13 specified input",
    );

    const city = input("#city input"),
      tokyo = get("#city button"),
      osaka = get("#city button:last-child"),
      choices = get("#city div");
    city.focus();
    fire(city);
    const active = () => city.getAttribute("aria-activedescendant");
    check(active() === tokyo.id, "C14 initial candidate");
    tokyo.remove();
    await Promise.resolve();
    check(active() === osaka.id, "C14 replacement");
    osaka.id = "city-osaka";
    await Promise.resolve();
    check(active() === osaka.id, "C14 changed ID");
    osaka.remove();
    await Promise.resolve();
    check(
      city.ariaExpanded === "false" && !active() && choices.hidden,
      "C14 empty",
    );
    choices.append(osaka, tokyo);
    await Promise.resolve();
    key(city, "ArrowDown");
    tokyo.click();
    key(city, "ArrowDown");
    check(
      city.value === "45" && active() === tokyo.id && !tokyo.hidden &&
        !choices.hidden,
      "C15 reopen committed value",
    );
    city.value = "Osa";
    fire(city);
    check(tokyo.hidden && active() === osaka.id && !osaka.hidden, "C15 search");
    key(city, "Enter");
    check(String(city.value) === "27", "C15 reselect");
  }

  async function checkResetOrder() {
    const fixture = document.createElement("div");
    const parsed = new DOMParser().parseFromString(
      `<form id="reset-owner"><div data-adlaire-token-input id="token-pairs">
      <input id="entry-a"><button type="button" data-adlaire-token-add data-adlaire-token-input="#entry-a" data-adlaire-token-list="#list-a">A</button>
      <div id="list-a" class="adlaire-token-list"><button type="button" class="adlaire-token" data-adlaire-token-remove="a">a</button></div>
      <input id="entry-b"><button type="button" data-adlaire-token-add data-adlaire-token-input="#entry-b" data-adlaire-token-list="#list-b">B</button>
      <div id="list-b" class="adlaire-token-list"></div></div></form>
      <form id="destination"><div data-adlaire-token-input><input><div class="adlaire-token-list"><button type="button" class="adlaire-token">z</button></div></div></form>
      <div data-adlaire-switch-group><button id="external-switch" type="button" form="reset-owner" data-adlaire-switch-item="A" aria-checked="false">A</button></div>`,
      "text/html",
    );
    fixture.append(...Array.from(parsed.body.children));
    document.body.append(fixture);
    const wait = () => new Promise((resolve) => setTimeout(resolve, 10));
    await wait();
    const owner = get<HTMLFormElement>("#reset-owner"),
      a = get<HTMLInputElement>("#entry-a"),
      b = get<HTMLInputElement>("#entry-b"),
      one = get("#list-a"),
      two = get("#list-b"),
      other = get("#destination .adlaire-token-list"),
      sw = get("#external-switch");
    const changes: string[] = [];
    for (const el of [a, b]) {
      for (const name of ["input", "change"]) {
        el.addEventListener(name, () => changes.push(el.id + name));
      }
    }
    owner.reset();
    owner.reset();
    a.value = "memo";
    get("#entry-a + button").click();
    sw.click();
    await wait();
    check(
      one.textContent === "amemo" && sw.ariaChecked === "true" &&
        changes.join() === "entry-ainput,entry-achange",
      "F01 reset then add",
    );
    b.value = "Beta";
    get("#entry-b + button").click();
    changes.length = 0;
    b.readOnly = true;
    get("#list-b button").click();
    check(two.textContent === "Beta" && !changes.length, "F03 protected");
    b.readOnly = false;
    a.readOnly = true;
    get("#list-b button").click();
    check(
      !two.childElementCount && changes.join() === "entry-binput,entry-bchange",
      "F03 notify B",
    );
    b.value = "again";
    get("#entry-b + button").click();
    other.append(get("#list-a button"));
    await wait();
    check(
      other.parentElement?.dataset.adlaireTokenCountValue === "2" &&
        get("#token-pairs").dataset.adlaireTokenCountValue === "2",
      "F02 transfer count",
    );
    owner.addEventListener("reset", (e) => e.preventDefault(), { once: true });
    owner.reset();
    await wait();
    check(
      sw.ariaChecked === "true" && two.childElementCount === 1,
      "F04 canceled",
    );
    owner.reset();
    await wait();
    check(
      !one.childElementCount && !two.childElementCount &&
        other.textContent === "za" &&
        get("#token-pairs").dataset.adlaireTokenCountValue === "0",
      "F02 F03 restore own tokens",
    );
    check(
      String(sw.ariaChecked) === "false" &&
        !sw.classList.contains("is-selected"),
      "F04 external reset",
    );
    fixture.remove();
  }

  async function checkFieldChanges() {
    const fixture = document.createElement("div");
    fixture.append(...Array.from(
      new DOMParser().parseFromString(
        `
    <form id="dynamic-owner"><input name="elements"><input name="reset"><output id="owner-errors" data-adlaire-validate-summary></output></form>
    <div class="adlaire-field"><input id="remote-required" required form="dynamic-owner" data-adlaire-validate></div>
    <input type="radio" required name="pair" id="radio-test" data-adlaire-validate><input type="radio" name="pair" checked id="radio-peer">
    <select required data-adlaire-validate id="replaced"><option value="x">X</option></select>
    <div data-adlaire-range><input id="reflected" type="range" value="2" data-adlaire-range-input></div>
    <div class="adlaire-field" id="two-fields"><input id="one-field"><input id="two-field"></div>
    <div class="adlaire-field" id="one-choice"><select><option value=x>X</option><option value=x>Y</option></select></div>
    <div data-adlaire-stepper><input id="any-step" type="number" step="ANY" value="3"><button id="any-less" data-adlaire-stepper-action="decrement">-</button></div>
    <div data-adlaire-date-picker><input id="stamp-a" type="date"><input id="stamp-b" type="date"><input id="memo" value="memo">
    <button id="far-future" data-adlaire-date-preset data-adlaire-date-start="#stamp-a" data-adlaire-date-end="#stamp-b" data-adlaire-date-start-value="9999-12-31" data-adlaire-date-end-value="10000-01-01">date</button></div>
    <div data-adlaire-combobox id="variants"><input data-adlaire-combobox-input><div role="listbox"><button data-adlaire-combobox-option="tok">tok</button><button data-adlaire-combobox-option="TOK">TOK</button></div></div>
    <div data-adlaire-multi-select data-adlaire-multi-select-output="#outer-value"><button id="ma" data-adlaire-multi-select-option="A">A</button>
    <div data-adlaire-multi-select data-adlaire-multi-select-output="#inner-value"><button id="mb" data-adlaire-multi-select-option="B">B</button></div></div><output id="outer-value"></output><output id="inner-value"></output>
    <div data-adlaire-radio-card-group><button aria-checked="true" id="picked" data-adlaire-radio-card="A">A</button><button id="free" data-adlaire-radio-card="B">B</button></div>`,
        "text/html",
      ).body.children,
    ));
    document.body.append(fixture);
    const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
    const input = (el: HTMLInputElement, value: string) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await wait();
    const owner = get("#dynamic-owner"),
      summary = get("#owner-errors"),
      remote = get<HTMLInputElement>("#remote-required");
    input(remote, "ok");
    check(
      summary.hidden && remote.ariaInvalid === "false",
      "F05 shadowed form",
    );
    input(remote, "");
    check(!summary.hidden, "F05 summary");
    owner.id = "renamed-owner";
    await wait();
    check(summary.hidden, "F09 old owner");
    owner.id = "dynamic-owner";
    await wait();
    check(!summary.hidden, "F09 restore owner");
    remote.removeAttribute("data-adlaire-validate");
    await wait();
    check(
      summary.hidden && !remote.hasAttribute("aria-invalid"),
      "F10 remove validation",
    );
    const radio = get<HTMLInputElement>("#radio-test");
    radio.name = "other";
    await wait();
    check(radio.ariaInvalid === "true", "F06 rename");
    radio.name = "pair";
    await wait();
    check(radio.getAttribute("aria-invalid") === "false", "F06 rejoin");
    get("#radio-peer").remove();
    await wait();
    check(radio.ariaInvalid === "true", "F06 remove");
    const choice = get<HTMLSelectElement>("#replaced");
    choice.replaceChildren(new Option("none", ""));
    await wait();
    check(choice.ariaInvalid === "true", "F07 replace");
    choice.replaceChildren(new Option("X", "x"));
    await wait();
    check(choice.ariaInvalid === "false", "F07 recover");
    const range = get<HTMLInputElement>("#reflected");
    range.setAttribute("value", "8");
    await wait();
    check(range.ariaValueNow === "8", "F08 reflected");
    input(range, "9");
    range.setAttribute("value", "7");
    await wait();
    check(range.value === "9" && range.ariaValueNow === "9", "F08 edited");
    const one = get<HTMLInputElement>("#one-field"),
      two = get<HTMLInputElement>("#two-field");
    input(one, "a");
    input(two, "b");
    input(one, "");
    check(
      get("#two-fields").dataset.adlaireFieldDirty === "true",
      "F11 shared dirty",
    );
    input(two, "");
    check(
      get("#two-fields").dataset.adlaireFieldDirty === "false",
      "F11 shared restored",
    );
    const moved = document.createElement("div");
    moved.className = "adlaire-field";
    fixture.append(moved);
    input(one, "moved");
    moved.append(one);
    await wait();
    check(
      get("#two-fields").dataset.adlaireFieldDirty === "false" &&
        moved.dataset.adlaireFieldDirty === "true",
      "F11 moved field",
    );
    const same = get<HTMLSelectElement>("#one-choice select");
    same.selectedIndex = 1;
    same.dispatchEvent(new Event("change", { bubbles: true }));
    check(
      get("#one-choice").dataset.adlaireFieldDirty === "false" &&
        same.selectedOptions[0].text === "Y",
      "F12 same value",
    );
    const step = get<HTMLInputElement>("#any-step");
    for (const spelling of ["any", "ANY", "AnY"]) {
      step.step = spelling;
      get("#any-less").click();
    }
    check(step.value === "0", "F13 step any");
    const preset = get("#far-future"), end = get<HTMLInputElement>("#stamp-b");
    preset.click();
    check(end.value === "10000-01-01", "F14 date order");
    preset.dataset.adlaireDateStart = "#memo";
    preset.dataset.adlaireDateEndValue = "10001-01-01";
    preset.click();
    check(
      get<HTMLInputElement>("#memo").value === "memo" &&
        end.value === "10000-01-01",
      "F15 invalid target",
    );
    const search = get<HTMLInputElement>("#variants input"),
      opts = Array.from(
        fixture.querySelectorAll<HTMLElement>("#variants button"),
      );
    input(search, "to");
    opts[0].hidden = true;
    await wait();
    check(
      search.getAttribute("aria-activedescendant") === opts[1].id &&
        opts[0].hidden,
      "F16 hidden choice",
    );
    opts[1].hidden = true;
    await wait();
    check(
      search.ariaExpanded === "false" &&
        !search.hasAttribute("aria-activedescendant"),
      "F16 none",
    );
    opts.forEach((el) => el.hidden = false);
    input(search, "tok");
    check(
      opts.every((el) => el.ariaSelected === "false"),
      "F17 search is not a selection",
    );
    key(search, "Enter");
    check(
      search.value === "tok" &&
        opts.filter((el) => el.ariaSelected === "true").length === 1,
      "F17 unique",
    );
    opts[1].setAttribute("data-adlaire-combobox-option", "tok");
    key(search, "ArrowDown");
    key(search, "ArrowDown");
    key(search, "Enter");
    check(
      opts[0].ariaSelected === "false" && opts[1].ariaSelected === "true",
      "F17 identical values",
    );
    get("#ma").click();
    get("#mb").click();
    check(
      get("#outer-value").textContent === "A" &&
        get("#inner-value").textContent === "B",
      "F18 isolated",
    );
    const picked = get<HTMLButtonElement>("#picked"),
      free = get<HTMLButtonElement>("#free");
    picked.disabled = true;
    await wait();
    check(
      picked.ariaChecked === "true" && picked.tabIndex === -1 &&
        free.tabIndex === 0,
      "F19 fallback",
    );
    free.disabled = true;
    await wait();
    check(free.tabIndex === -1, "F19 none");
    free.disabled = false;
    await wait();
    check(free.tabIndex === 0, "F19 recover");
    fixture.remove();
  }

  async function checkSurfaceChanges() {
    const fixture = document.createElement("div");
    fixture.append(...Array.from(
      new DOMParser().parseFromString(
        `
      <button id="surface-open" data-adlaire-toggle data-adlaire-target="#surface">Open</button>
      <button id="surface-alias" data-adlaire-toggle data-adlaire-target="#surface">Other</button>
      <div id="mask"><div hidden id="surface" role="dialog" aria-modal="true" class="adlaire-dialog"><button>inside</button></div></div>
      <div role="tablist"><button id="ta" data-adlaire-tab="#pa">A</button><button id="tb" data-adlaire-tab="#pb">B</button></div>
      <div id="pa">A</div><div id="pb">B</div>
      <div data-adlaire-column-manager><button id="ct1" data-adlaire-column-toggle="x" aria-checked="true">x</button>
      <table><thead><tr><th id="col1" data-adlaire-column="x">x</th></tr></thead></table>
      <div data-adlaire-column-manager><button id="ct2" data-adlaire-column-toggle="x" aria-checked="true">x</button>
      <table><thead><tr><th id="col2" data-adlaire-column="x">x</th></tr></thead></table></div></div>
      <table id="mixed"><thead><tr><th data-adlaire-sort="text"><button data-adlaire-sort="number">sort</button></th></tr></thead><tbody><tr><td>10</td></tr><tr><td>2</td></tr></tbody></table>
      <div class="adlaire-wysiwyg" data-adlaire-wysiwyg-mode="edit"><button id="edit-one" disabled data-adlaire-wysiwyg-mode="edit">Edit</button><button id="edit-two" data-adlaire-wysiwyg-mode="review">Review</button></div>
      <div><span class="adlaire-focus-sentry" tabindex="0"></span><div class="adlaire-toast"><button id="first-dismiss" data-adlaire-toast-dismiss>dismiss</button></div><div class="adlaire-toast"><button id="next-dismiss" data-adlaire-toast-dismiss>dismiss</button></div></div>`,
        "text/html",
      ).body.children,
    ));
    document.body.append(fixture);
    const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
    await wait();
    const opener = get("#surface-open"),
      alias = get("#surface-alias"),
      panel = get("#surface"),
      mask = get("#mask");
    for (const reason of ["hidden", "style", "class"]) {
      opener.click();
      check(!panel.hidden && opener.inert, "U01 modal open " + reason);
      if (reason === "hidden") mask.hidden = true;
      else if (reason === "style") mask.style.display = "none";
      else panel.classList.remove("is-open");
      await wait();
      check(
        !opener.inert && panel.hidden && alias.ariaExpanded === "false" &&
          document.activeElement === opener,
        "U01 release " + reason,
      );
      mask.hidden = false;
      mask.style.display = "";
      alias.click();
      check(!panel.hidden && opener.ariaExpanded === "true", "U02 reopen");
      key(get("#surface button"), "Escape");
      check(document.activeElement === alias, "U02 focus");
      await wait();
    }
    const tab = get("#ta"),
      other = get("#tb"),
      replacement = document.createElement("div");
    replacement.id = "pa";
    replacement.hidden = true;
    replacement.textContent = "replacement";
    get("#pa").replaceWith(replacement);
    await wait();
    check(!replacement.hidden && get("#pb").hidden, "U03 replace");
    tab.removeAttribute("data-adlaire-tab");
    await wait();
    check(
      tab.tabIndex === -1 && tab.ariaSelected === "false" &&
        replacement.hidden && other.tabIndex === 0,
      "U04 remove hook",
    );
    tab.dataset.adlaireTab = "#pa";
    other.ariaHidden = "true";
    await wait();
    check(tab.tabIndex === 0 && other.tabIndex === -1, "U04 hide");
    other.ariaHidden = "false";
    replacement.id = "old-panel";
    await wait();
    check(
      tab.tabIndex === -1 && other.tabIndex === 0 && replacement.hidden,
      "U03 lost reference",
    );
    get("#ct1").click();
    check(
      get("#col1").hidden && !get("#col2").hidden &&
        get("#ct2").ariaChecked === "true",
      "U05 outer",
    );
    get("#ct2").click();
    get("#ct1").click();
    check(!get("#col1").hidden && get("#col2").hidden, "U05 inner");
    const sort = get("#mixed button"), header = get("#mixed th");
    sort.click();
    check(
      get("#mixed tbody").textContent === "102" &&
        !header.hasAttribute("aria-sort"),
      "U06 ambiguous sort",
    );
    header.dataset.adlaireSort = "number";
    sort.click();
    check(get("#mixed tbody").textContent === "210", "U06 numeric sort");
    const edit = get<HTMLButtonElement>("#edit-one"),
      review = get<HTMLButtonElement>("#edit-two");
    check(edit.tabIndex === -1 && review.tabIndex === 0, "U07 disabled");
    review.disabled = true;
    await wait();
    check(review.tabIndex === -1, "U07 all disabled");
    edit.disabled = review.disabled = false;
    await wait();
    check(edit.tabIndex === 0 && review.tabIndex === -1, "U07 recover");
    key(edit, "ArrowRight");
    check(
      review.ariaPressed === "true" && review.tabIndex === 0,
      "U07 navigate",
    );
    get("#first-dismiss").focus();
    get("#first-dismiss").click();
    check(document.activeElement === get("#next-dismiss"), "U08 toast focus");
    fixture.remove();
    const toggle = get('[data-sample-toggle-hidden="[data-sample-popover]"]'),
      pop = get("[data-sample-popover]");
    if (!pop.hidden) toggle.click();
    check(
      !pop.getClientRects().length && toggle.ariaExpanded === "false",
      "U10 close",
    );
    toggle.click();
    pop.focus();
    key(pop, "Escape");
    check(pop.hidden && document.activeElement === toggle, "U10 escape");
    toggle.click();
    const show = get('[data-sample-toggle-hidden="[data-sample-dialog]"]'),
      dialog = get("[data-sample-dialog]");
    show.click();
    check(dialog.hidden, "U11 external");
    for (const close of dialog.querySelectorAll<HTMLElement>("button")) {
      show.click();
      close.click();
      check(
        dialog.hidden && show.ariaExpanded === "false" &&
          document.activeElement === show &&
          get("[data-sample-overlay-state]").textContent ===
            "sample target hidden",
        "U11 internal",
      );
    }
    show.click();
    const lock = get("[data-sample-toggle-class*=wysiwyg-locked]"),
      banner = get("[data-sample-editor-state] .adlaire-wysiwyg-lock-banner");
    lock.click();
    check(!banner.hidden, "U12 locked");
    lock.click();
    check(banner.hidden, "U12 unlocked");
    for (
      const item of document.querySelectorAll<HTMLElement>(
        "[data-sample-drawer],.adlaire-multi-select-list[role=listbox],.sample-overlay-stack [data-adlaire-toast-dismiss],.adlaire-wysiwyg-tool[data-adlaire-wysiwyg-mode]",
      )
    ) {
      check(
        !!(item.ariaLabel ||
          document.getElementById(item.getAttribute("aria-labelledby") ?? "")
            ?.textContent?.trim()),
        "U13 " + item.className,
      );
    }
    check(get(".adlaire-column-resize-handle").tabIndex < 0, "U14 separator");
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
      "data-adlaire-range-input",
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
      "data-adlaire-preview-compare",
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
    check(
      combo.value === "a",
      "re-enabled option",
      "data-adlaire-combobox-option",
    );
    fire(combo);
    key(combo, "Escape");
    check(
      combo.getAttribute("aria-expanded") === "false",
      "combobox escape",
      "closeFormPopup",
    );
    measured.add("closeFormPopup");
    measured.add("data-adlaire-validate-summary");
  }

  async function checkSharedControls() {
    const first = get("#draft-opener"),
      alias = get("#draft-alias"),
      panel = get("#draft-panel");
    first.click();
    check(
      !panel.hidden && alias.ariaExpanded === "true",
      "open both controls",
      "data-adlaire-wysiwyg-toggle",
    );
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
      "data-adlaire-wysiwyg-select",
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
    check(document.activeElement === c, "tab end", "componentKeyBinding");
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
      const { hook, event, stateAttribute: attr, stateScope: scope, individual }
        of interactions
    ) {
      if (
        individual || event !== "click" || !attr ||
        !hook.startsWith("data-")
      ) continue;
      const items = Array.from(
        document.querySelectorAll<HTMLElement>("[" + hook + "]"),
      ).filter((el) =>
        !el.closest("[hidden],[inert],[aria-disabled=true]") &&
        !el.matches(":disabled")
      );
      if (!items.length) throw Error("Missing state fixture " + hook);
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
      checkHit(item);
      const before = item.getAttribute(attr);
      const click = () => {
        if (item instanceof HTMLAnchorElement) {
          item.addEventListener("click", (e) => e.preventDefault(), {
            once: true,
          });
        }
        item.click();
      };
      const disabled = item.getAttribute("aria-disabled");
      item.setAttribute("aria-disabled", "true");
      click();
      check(item.getAttribute(attr) === before, "disabled " + hook);
      if (disabled === null) item.removeAttribute("aria-disabled");
      else item.setAttribute("aria-disabled", disabled);
      const wasActive = active(item);
      click();
      check(active(item) === (group || !wasActive), "change " + hook);
      if (group && previous && item !== previous) {
        checkHit(previous);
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
      stateChecks.push(hook);
    }
    const file = get<HTMLInputElement>("[data-adlaire-file-input]");
    file.dispatchEvent(new Event("change", { bubbles: true }));
    check(
      file.getAttribute("data-adlaire-file-count") === "0",
      "clear files",
      "data-adlaire-file-input",
    );
    const toggle = get<HTMLInputElement>("[data-adlaire-toggle-input]");
    toggle.click();
    check(
      get(toggle.getAttribute("data-adlaire-toggle-input")!).classList.contains(
        "is-selected",
      ) === toggle.checked,
      "toggle input",
      "data-adlaire-toggle-input",
    );
    toggle.click();
  }

  function checkMetersAndInputs() {
    const meter = get("[data-sample-progress-meter]");
    const simple = document.createElement("div");
    simple.className = "adlaire-progress";
    simple.setAttribute("role", "progressbar");
    const bar = document.createElement("span");
    bar.className = "adlaire-progress-bar";
    simple.append(bar);
    meter.after(simple);
    try {
      for (const [index, value] of [72, 100, 32, 72].entries()) {
        if (index) get("[data-sample-cycle-progress]").click();
        bar.style.width = value + "%";
        simple.ariaValueNow = String(value);
        for (const element of [simple, meter]) {
          const track = element.querySelector(".adlaire-progress-track") ??
            element;
          const fill = track.lastElementChild!.getBoundingClientRect();
          const bounds = track.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          check(
            element.ariaValueNow === String(value) && bounds.width > 0 &&
              bounds.height > 0 && bounds.top >= box.top - 1 &&
              bounds.bottom <= box.bottom + 1 &&
              fill.height === bounds.height &&
              Math.abs(fill.width - bounds.width * value / 100) < 1 &&
              element.scrollHeight <= element.clientHeight + 1 &&
              (track === element ||
                element.firstElementChild!.getBoundingClientRect().bottom <=
                  bounds.top),
            "D01 " + element.className + " " + value,
          );
        }
      }
    } finally {
      simple.remove();
    }

    const control = get(".adlaire-stepper-control");
    const number = control.querySelector("input")!;
    const inView = (field: HTMLInputElement) => {
      const style = getComputedStyle(field);
      const content = field.clientWidth - parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = style.fontSize + " " + style.fontFamily;
      return content >= context.measureText(field.value).width &&
        field.scrollWidth <= field.clientWidth + 1;
    };
    const buttons = control.querySelectorAll("button");
    check(
      buttons.length === 2 &&
        Array.from(buttons).every((b) =>
          b.offsetWidth >= 34 && b.offsetHeight >= 34
        ),
      "D02 targets",
    );
    const events: string[] = [];
    const log = (event: Event) => events.push(event.type);
    const notify = ["input", "change"];
    for (const name of notify) number.addEventListener(name, log);
    try {
      check(
        number.value === "3" && number.min === "1" && number.max === "9" &&
          inView(number),
        "D02 initial",
      );
      number.value = "1";
      for (const name of notify) {
        number.dispatchEvent(new Event(name, { bubbles: true }));
      }
      for (const value of [2, 3, 4, 5, 6, 7, 8, 9, 9, 8, 7, 6, 5, 4, 3]) {
        events.length = 0;
        const before = number.valueAsNumber;
        buttons[value >= before ? 1 : 0].click();
        check(
          number.valueAsNumber === value &&
            number.ariaValueNow === number.value &&
            get("[data-sample-stepper-output]").textContent === number.value &&
            inView(number) &&
            events.join() === (value === before ? "" : "input,change"),
          "D02 value " + value,
        );
      }
    } finally {
      for (const name of notify) number.removeEventListener(name, log);
    }
    const signed = number.cloneNode() as HTMLInputElement;
    signed.min = "-99";
    signed.max = "99";
    signed.value = "-12";
    signed.removeAttribute("data-adlaire-stepper-output");
    number.replaceWith(signed);
    try {
      check(
        signed.validity.valid && inView(signed) && signed.value === "-12",
        "D02 signed",
      );
    } finally {
      signed.replaceWith(number);
    }

    const ready = get<HTMLInputElement>('input[value="Ready"]');
    const prefix = ready.previousElementSibling!;
    check(
      prefix.textContent === "=" && prefix.getBoundingClientRect().width > 0 &&
        inView(ready) && ready.scrollLeft === 0 && ready.value === "Ready",
      "D03 initial",
    );
    const long = ready.cloneNode() as HTMLInputElement;
    ready.replaceWith(long);
    try {
      const text = "Ready".repeat(40);
      long.value = text;
      long.scrollLeft = long.scrollWidth;
      check(
        long.scrollLeft > 0 && long.value === text &&
          getComputedStyle(long).fontSize === getComputedStyle(number).fontSize,
        "D03 end",
      );
      long.scrollLeft = 0;
      check(long.scrollLeft === 0 && long.value === text, "D03 start");
    } finally {
      long.replaceWith(ready);
    }
  }

  function checkHit(control: HTMLElement) {
    control.scrollIntoView({
      block: "center",
      inline: "center",
      behavior: "instant",
    });
    const box = control.getBoundingClientRect();
    const target = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    check(
      target !== null && control.contains(target),
      "obstructed " + (control.id || control.className),
    );
  }

  function checkTabFocus() {
    const overview = get("#sample-tab-overview");
    const audit = get("#sample-tab-audit");
    const tabs = [overview, audit];
    const forced = matchMedia("(forced-colors: active)").matches;
    const visibility = { checkOpacity: true, checkVisibilityCSS: true };
    // Resolve system colors in this frame, including semi-transparent Highlight.
    const swatch = document.createElement("span");
    swatch.hidden = true;
    swatch.style.forcedColorAdjust = "none";
    swatch.style.color = forced
      ? "Highlight"
      : "var(--adlaire-semantic-focus-color)";
    overview.parentElement!.append(swatch);
    const expectedColor = getComputedStyle(swatch).color;
    swatch.remove();

    // Check the rendered alpha regardless of the CSS color serialization.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const paint = canvas.getContext("2d", { willReadFrequently: true })!;
    const hasInk = (color: string) => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
      return paint.getImageData(0, 0, 1, 1).data[3] > 0;
    };

    const verify = (
      step: string,
      selected: HTMLElement,
      focused: HTMLElement | null,
    ) => {
      if (focused) checkHit(focused);
      for (const tab of tabs) {
        const active = tab === selected;
        const target = tab === focused;
        const panel = get(
          tab === overview
            ? "#sample-tab-panel-overview"
            : "#sample-tab-panel-audit",
        );
        const label = step + " " + tab.id;
        check(
          tab.ariaSelected === String(active) &&
            tab.tabIndex === (active ? 0 : -1) &&
            tab.getAttribute("aria-controls") === panel.id &&
            panel.hidden === !active &&
            panel.checkVisibility(visibility) === active,
          "tab selection " + label,
        );
        check(
          (document.activeElement === tab) === target &&
            tab.matches(":focus-visible") === target &&
            tab.checkVisibility(visibility),
          "tab focus " + label,
        );
        const style = getComputedStyle(tab);
        const outlined = style.outlineStyle !== "none" &&
          style.outlineWidth !== "0px" && hasInk(style.outlineColor);
        check(
          target
            ? outlined && style.outlineStyle === "solid" &&
              style.outlineWidth === "2px" &&
              style.outlineColor === expectedColor
            : !outlined,
          "tab focus indicator " + label + " " + style.outline,
        );
      }
    };

    const previousErrors = errors.length;
    verify("initial", overview, null);
    checkHit(overview);
    overview.focus({ preventScroll: true });
    verify("focus", overview, overview);
    key(overview, "ArrowRight");
    verify("right", audit, audit);
    key(audit, "ArrowLeft");
    verify("left", overview, overview);
    overview.blur();
    verify("blur", overview, null);
    check(errors.length === previousErrors, "tab sequence", "data-adlaire-tab");
  }

  function checkControlStates() {
    const main = get("main");
    const unique = () =>
      !main.querySelector(
        "button:not([role]):is([aria-selected],[aria-checked]),button[aria-pressed]:is([aria-selected],[aria-checked]),button[aria-selected][aria-checked]",
      );
    check(unique(), "D06 initial button states");
    for (
      const name of [
        "stepper-action",
        "switch-item",
        "segmented-option",
        "radio-card",
        "time-slot",
      ]
    ) {
      const button = get(".adlaire-" + name);
      checkHit(button);
      button.focus({ preventScroll: true });
      const style = getComputedStyle(button);
      check(
        document.activeElement === button && button.matches(":focus-visible") &&
          style.outlineStyle === "solid" && parseFloat(style.outlineWidth) >= 2,
        "D05 " + name,
      );
    }
    const sw = get(".adlaire-switch-item");
    for (const expected of ["false", "true"]) {
      sw.click();
      check(
        sw.getAttribute("role") === "switch" && sw.ariaChecked === expected &&
          unique() &&
          get("[data-sample-switch-output]").textContent ===
            (expected === "true" ? "Desktop" : "No surfaces"),
        "D06 switch",
        "data-adlaire-switch-item",
      );
    }
    const decoration = get("[data-sample-form-toggle]");
    check(
      decoration.ariaHidden === "true" && decoration.tabIndex < 0 &&
        !decoration.hasAttribute("role") &&
        decoration.ariaChecked === null,
      "D06 decoration",
    );
    const groupHooks: Record<string, string> = {
      "execution-timeline": "data-adlaire-checkpoint-select",
      "api-explorer-panel": "data-adlaire-environment-select",
      "option-group": "data-adlaire-option-select",
      "service-appointment-board": "data-adlaire-outage-report-select",
      "segmented-control": "data-adlaire-segmented-option",
      "time-slot-grid": "data-adlaire-time-slot",
    };
    const appointment = get(".adlaire-service-appointment-item");
    get(".adlaire-outage-report-card").click();
    check(appointment.ariaSelected === "true", "D06 adjacent list");
    for (
      const name of [
        "thumbnail-grid",
        "time-slot-grid",
        "execution-timeline",
        "api-explorer-panel",
        "service-appointment-board",
        "option-group",
        "plan-selector",
        "segmented-control",
        "radio-card-group",
        "calendar-grid",
      ]
    ) {
      const group = get(
        name === "option-group"
          ? "[data-adlaire-option-group]"
          : ".adlaire-" + name,
      );
      const role = group.getAttribute("role");
      const attr = role === "radiogroup"
        ? "aria-checked"
        : role === "group"
        ? "aria-pressed"
        : "aria-selected";
      const items = Array.from(group.querySelectorAll("button"));
      const selected = items.find((b) => b.getAttribute(attr) === "true")!;
      const first = items.find((b) => b.ariaDisabled !== "true")!;
      const last = items[items.length - 1];
      check(
        !!group.getAttribute("aria-label") &&
          items.every((b) =>
            role === "group"
              ? !b.hasAttribute("role")
              : b.getAttribute("role") ===
                (role === "radiogroup" ? "radio" : "option")
          ),
        "D06 role " + name,
      );
      key(selected, "End");
      check(
        last === document.activeElement && last.getAttribute(attr) === "true" &&
          last.tabIndex === 0 &&
          group.querySelectorAll("[" + attr + "=true]").length === 1 &&
          unique(),
        "D06 end " + name,
      );
      key(last, "Home");
      check(
        document.activeElement === first && first.getAttribute(attr) === "true",
        "D06 home " + name,
      );
      selected.click();
      selected.click();
      check(
        selected.getAttribute(attr) === "true" && selected.tabIndex === 0 &&
          unique(),
        "D06 restore " + name,
        groupHooks[name],
      );
    }
    for (
      const selector of [
        "#sample-component-grid",
        "[aria-label='Selection bulk sample']",
      ]
    ) {
      const root = get(selector);
      const items = root.querySelectorAll<HTMLElement>("[role=checkbox]");
      const count = root.querySelector("[data-adlaire-selection-counter]")!;
      const tray = root.querySelector("[data-adlaire-bulk-action-tray]")!;
      for (const [index, total] of [[1, 2], [0, 1], [1, 0], [0, 1]]) {
        const item = items[index], before = item.ariaChecked;
        item.click();
        check(
          item.ariaChecked !== before && count.textContent === String(total) &&
            (item.querySelector(".sample-on")!.getClientRects().length > 0) ===
              (item.ariaChecked === "true") &&
            tray.getAttribute("data-adlaire-selected-count") ===
              String(total) &&
            Array.from(items).filter((b) => b.ariaChecked === "true").length ===
              total &&
            (!item.closest("tr") ||
              item.closest("tr")!.ariaSelected === item.ariaChecked),
          "D06 rows " + selector + " " + total,
        );
      }
    }
    const nested = document.createElement("div");
    nested.setAttribute("data-adlaire-selection-root", "");
    const child = get("[data-adlaire-bulk-selection-toggle]").cloneNode(
      true,
    ) as HTMLElement;
    const count = document.createElement("span");
    count.setAttribute("data-adlaire-selection-counter", "");
    nested.append(child, count);
    const outer = get("#sample-component-grid");
    outer.append(nested);
    try {
      const item = get(
        "#sample-component-grid [data-adlaire-record-row-toggle]",
      );
      item.click();
      check(
        outer.querySelector("[data-adlaire-selection-counter]")!.textContent ===
            "0" && child.ariaChecked === "true" && count.textContent === "",
        "D06 nested selection",
        "data-adlaire-record-row-toggle",
      );
      item.click();
      child.click();
      check(
        count.textContent === "0" && item.ariaChecked === "true",
        "D06 nested counter",
        "data-adlaire-bulk-selection-toggle",
      );
    } finally {
      nested.remove();
    }
    const menu = get(".adlaire-wysiwyg-slash-menu");
    const suggestion = get(".adlaire-wysiwyg-suggestion-card button");
    const body = get(".adlaire-wysiwyg-block-selected");
    const snapshot = body.cloneNode(true);
    const [first, last] = menu.querySelectorAll("button");
    key(first, "ArrowDown");
    check(
      last.ariaSelected === "true" && last.tabIndex === 0 &&
        last === document.activeElement &&
        first.ariaSelected === "false" && suggestion.ariaSelected === "true",
      "D06 slash navigation",
      "data-adlaire-wysiwyg-slash-item",
    );
    key(last, "ArrowUp");
    suggestion.click();
    check(
      first.ariaSelected === "true" && suggestion === document.activeElement &&
        body.isEqualNode(snapshot),
      "D06 suggestion isolation",
      "data-adlaire-wysiwyg-suggestion",
    );
    const rows = get(".adlaire-record-list").querySelectorAll("button");
    key(rows[0], "ArrowDown");
    check(
      rows[1] === document.activeElement && rows[1].ariaSelected === "false" &&
        rows[0].ariaSelected === "true",
      "D06 multi focus",
    );
    rows[1].click();
    check(
      rows[1].ariaSelected === "true" && rows[0].ariaSelected === "true",
      "D06 multi selection",
    );
    rows[1].click();
    key(rows[1], "Home");
  }

  function checkNarrowParents() {
    if (![375, 1440].includes(innerWidth)) return;
    const names = [
      "activity-item",
      "audit-item",
      "meta-row",
      "admin-observability-metric",
      "admin-log-line",
      "admin-alert-rule-item",
      "admin-usage-row",
      "admin-retention-rule",
      "admin-compliance-item",
      "admin-policy-rule",
      "settings-row",
      "admin-health-item",
      "admin-api-key-item",
      "admin-webhook-item",
      "admin-session-item",
      "admin-device-item",
      "admin-access-request-item",
      "admin-secret-item",
      "admin-token-scope-item",
      "admin-risk-signal-item",
      "admin-notification-item",
      "admin-backup-item",
      "admin-import-export-job",
      "admin-feature-flag-item",
      "grid-sidebar",
      "resource-grid",
      "editor-grid",
      "public-layout",
      "master-detail-layout",
      "workbench-layout",
      "app-shell",
      "role-matrix-row",
      "analytics-metric",
      "schema-row",
      "score-row",
    ];
    check(new Set(names).size === 35, "D07 coverage");
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:0;top:0;pointer-events:none";
    const clone = (selector: string) =>
      get(selector).cloneNode(true) as HTMLElement;
    const part = (tag: string, text: string) => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    const specimen = (name: string) => {
      const selector = ".adlaire-" + name;
      const admin = name.startsWith("admin-");
      // Ignore the separate, intentionally collapsed sidebar in the test fixtures.
      const sample = get("main").querySelector<HTMLElement>(selector);
      if (!admin && sample) return sample.cloneNode(true) as HTMLElement;
      const row = document.createElement(name === "meta-row" ? "dl" : "div");
      row.className = selector.slice(1);
      if (admin) {
        const button = part("button", "Edit");
        button.setAttribute("type", "button");
        const label = sample?.textContent ||
          (name === "admin-secret-item" ? "Key ••••" : "Review");
        row.append(
          part("span", label),
          clone(".adlaire-admin-state-badge"),
          button,
        );
      } else if (name === "meta-row") {
        row.append(part("dt", "Scope"), part("dd", "Repository"));
      } else if (["activity-item", "audit-item"].includes(name)) {
        row.append(
          part("span", "Designer"),
          part("span", "Review"),
          part("time", "10:00"),
        );
      } else {
        const side = part("aside", ""), main = part("article", "");
        side.append(clone(".adlaire-stepper"));
        main.append(clone(".adlaire-field"));
        if (name === "app-shell") {
          side.className = "adlaire-app-sidebar";
          main.className = "adlaire-app-main";
        } else if (name === "public-layout") {
          side.className = "adlaire-public-sidebar";
          main.className = "adlaire-public-main";
        }
        if (name === "editor-grid") {
          row.append(
            side,
            main,
            clone(".adlaire-workbench-layout > aside:last-child"),
          );
        } else if (["app-shell", "master-detail-layout"].includes(name)) {
          row.append(side, main);
        } else row.append(main, side);
      }
      return row;
    };
    let changes = 0;
    for (const event of ["input", "change"]) {
      host.addEventListener(event, () => changes++);
    }
    document.body.append(host);
    try {
      for (const name of names) {
        const row = specimen(name);
        row.removeAttribute("id");
        for (const el of row.querySelectorAll("[id],[for]")) {
          el.removeAttribute("id");
          el.removeAttribute("for");
        }
        host.replaceChildren(row);
        const admin = name.startsWith("admin-");
        if (admin) {
          const other = row.cloneNode(true) as HTMLElement;
          row.id = "a-" + name;
          other.id = "b-" + name;
          other.children[1].textContent = "paused";
          host.append(other);
        }
        const control = admin
          ? row.querySelector("button")
          : row.querySelector<HTMLInputElement>("input:not([type=hidden])");
        const values = () =>
          Array.from(
            host.querySelectorAll("input"),
            (i) => [i.value, i.checked].join(),
          ).join("|");
        const before = Array.from(
            host.children,
            (child) => child.cloneNode(true),
          ),
          inputs = values();
        host.style.width = "900px";
        control?.focus({ preventScroll: true });
        for (const width of [150, 200, 280, 320, 480, 488, 640, 900]) {
          host.style.width = width + "px";
          const label = "D07 " + name + " " + width + " " +
            getComputedStyle(document.documentElement).fontSize;
          const bounds = host.getBoundingClientRect();
          if (admin) {
            check(
              row.getBoundingClientRect().bottom <=
                host.lastElementChild!.getBoundingClientRect().top + 1,
              label + " adjacent rows",
            );
          }
          check(
            host.scrollWidth <= width + 1 && bounds.width === width &&
              (!control || document.activeElement === control),
            label + " bounds/focus",
          );
          for (const line of host.children) {
            const boxes = Array.from(
              line.children,
              (child) => child.getBoundingClientRect(),
            );
            for (const [index, box] of boxes.entries()) {
              check(
                box.width > 0 && box.height > 0 &&
                  box.left >= bounds.left - 1 &&
                  box.right <= bounds.right + 1 &&
                  box.top >= bounds.top - 1 &&
                  box.bottom <= bounds.bottom + 1 &&
                  boxes.slice(0, index).every((other) =>
                    box.top >= other.bottom - 1 ||
                    box.bottom <= other.top + 1 ||
                    box.left >= other.right - 1 || box.right <= other.left + 1
                  ),
                label + " column " + index,
              );
            }
          }
          if (name === "editor-grid" || name === "workbench-layout") {
            const center = row.children[1];
            const fields = center.querySelectorAll<HTMLInputElement>(
              'input:not([type]),input[type="number"]',
            );
            check(
              fields.length > 0 &&
                Array.from(fields).every((field) =>
                  field.clientWidth > 0 &&
                  field.scrollWidth <= field.clientWidth + 1 &&
                  field.getBoundingClientRect().right <=
                    center.getBoundingClientRect().right + 1
                ),
              label + " input",
            );
          }
          check(values() === inputs && changes === 0, label + " data");
        }
        check(
          host.children.length === before.length &&
            before.every((child, index) =>
              child.isEqualNode(host.children[index])
            ),
          "D07 order " + name,
        );
      }
    } finally {
      host.remove();
    }
  }

  function checkEditorBlocks(standard: boolean) {
    const blocks = Array.from(document.querySelectorAll<HTMLElement>(
      '.adlaire-wysiwyg-canvas > [role="listbox"] > .adlaire-wysiwyg-block',
    ));
    const inspect = (block: HTMLElement, name: string, singleLine: boolean) => {
      const [leading, content] = block.children;
      const first = leading.getBoundingClientRect();
      const body = content.getBoundingClientRect();
      const bounds = block.getBoundingClientRect();
      check(
        innerWidth <= 480 ? first.bottom <= body.top : first.right <= body.left,
        name + " block layout",
      );
      for (const part of [leading, content]) {
        const box = part.getBoundingClientRect();
        check(
          box.width > 0 && box.height > 0 &&
            box.left >= bounds.left && box.right <= bounds.right &&
            box.top >= bounds.top && box.bottom <= bounds.bottom,
          name + " bounds " + part.className,
        );
        if (part.classList.contains("adlaire-wysiwyg-block-handle")) {
          check(box.width === 32 && box.height === 32, name + " handle size");
          continue;
        }
        const range = document.createRange();
        range.selectNodeContents(part);
        const rects = Array.from(range.getClientRects());
        check(
          rects.length > 0 && rects.every((r) =>
            r.width > 0 && r.height > 0 &&
            r.left >= box.left - 1 && r.right <= box.right + 1 &&
            r.top >= box.top - 1 && r.bottom <= box.bottom + 1
          ),
          name + " clipped text " + part.className,
        );
        if (part === leading && singleLine) {
          const lines = new Set(rects.map((r) => r.top)).size;
          check(lines === 1, name + " label lines " + lines);
        }
      }
    };

    for (const text of ["Heading", "Error"]) {
      const block = blocks.find((node) =>
        node.querySelector(".adlaire-wysiwyg-block-label")?.textContent === text
      );
      if (!block) throw Error("Missing editor label " + text);
      inspect(block, text, standard);
    }

    if (![375, 1440].includes(innerWidth)) return;
    // Test the distributed skin without the sample shell's inherited word wrapping.
    const host = document.createElement("div");
    host.style.width = "150px";
    const canvas = document.createElement("div");
    canvas.className = "adlaire-wysiwyg-canvas";
    host.append(canvas);
    const narrow = blocks[0].cloneNode(true) as HTMLElement;
    narrow.firstElementChild!.textContent = "編集見出し MixedHeading".repeat(3);
    narrow.lastElementChild!.textContent = "表示本文 MixedContent".repeat(3);
    canvas.append(narrow);
    document.body.append(host);
    try {
      const parts = Array.from(narrow.children) as HTMLElement[];
      const measure = (mode: string) => {
        observations[mode] = [document.documentElement, ...parts].map((el) => {
          const { width, height } = el.getBoundingClientRect();
          return { font: getComputedStyle(el).fontSize, width, height };
        });
      };
      measure(standard ? "normal" : "root200");
      if (location.hash === "#page-zoom") {
        for (const part of [narrow, ...parts]) {
          check(
            part.scrollWidth <= part.clientWidth + 1,
            "QA01 page zoom overflow " + part.className,
          );
        }
        return;
      }
      if (standard) {
        const width = narrow.getBoundingClientRect().width;
        host.style.zoom = "2";
        measure("cssZoom200");
        check(
          Math.abs(narrow.getBoundingClientRect().width - width * 2) <= 1,
          "QA01 CSS zoom width",
        );
        host.style.zoom = "";
      }
      for (const part of parts) {
        part.style.fontSize = "32px";
      }
      measure(standard ? "text32" : "root200text32");
      for (const part of [narrow, ...Array.from(narrow.children)]) {
        if (part !== narrow) {
          check(
            getComputedStyle(part).fontSize === "32px",
            "QA01 actual text size",
          );
        }
        check(
          part.scrollWidth <= part.clientWidth + 1,
          "WE06 parent 150 " + part.className + " " + part.scrollWidth + "/" +
            part.clientWidth,
        );
      }
      check(
        narrow.firstElementChild!.getBoundingClientRect().bottom <=
          narrow.lastElementChild!.getBoundingClientRect().top,
        "WE06 stack",
      );
      for (const width of [200, 280]) {
        host.style.width = width + "px";
        for (const font of [16, 32]) {
          for (const part of parts) part.style.fontSize = font + "px";
          for (const part of [narrow, ...parts]) {
            check(
              part.scrollWidth <= part.clientWidth + 1,
              "WE06 parent " + width + " font " + font + " " + part.className +
                " " + part.scrollWidth + "/" + part.clientWidth,
            );
          }
        }
      }
    } finally {
      host.remove();
    }
    const copy = blocks[0].cloneNode(true) as HTMLElement;
    const [lead, body] = copy.children;
    body.textContent = "本文 " + "Item123".repeat(6);
    document.body.append(copy);
    try {
      for (const width of [150, 200, 280]) {
        copy.style.width = width + "px";
        for (const text of ["見出し".repeat(8), "Section123".repeat(4), ""]) {
          lead.className = text
            ? "adlaire-wysiwyg-block-label"
            : "adlaire-wysiwyg-block-handle";
          lead.textContent = text;
          const id = text.slice(0, 3) || "handle";
          inspect(copy, "editor " + width + "px " + id, false);
        }
      }
      copy.classList.add("adlaire-wysiwyg-block-code");
      check(
        getComputedStyle(body).overflowX === "auto" &&
          body.scrollWidth > body.clientWidth &&
          copy.scrollWidth <= copy.clientWidth + 1,
        "code scrolls inside its block",
      );
    } finally {
      copy.remove();
    }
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
      checkMetersAndInputs();
      checkNarrowParents();
      checkEditorBlocks(size === normal);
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
            if (el.id === "sample-tab-panel-audit") {
              check(
                el.hidden && !el.getClientRects().length &&
                  get("#sample-tab-audit").ariaSelected === "false",
                "inactive tab panel",
              );
              continue;
            }
            if (
              el.matches(
                "[data-sample-editor-state] .adlaire-wysiwyg-lock-banner",
              )
            ) {
              check(
                el.hidden && !el.getClientRects().length &&
                  !el.closest(".adlaire-wysiwyg-locked"),
                "U12 initial unlocked",
              );
              continue;
            }
            const decoration = selector === ".adlaire-range-meter" ||
              el.matches(".adlaire-focus-sentry");
            check(
              !el.closest("[hidden],[inert]") &&
                (decoration
                  ? el.ariaHidden === "true"
                  : !el.closest("[aria-hidden=true]")),
              "unexpected hidden " + id + " " + selector,
            );
            const style = getComputedStyle(el);
            if (
              el.matches(
                ".adlaire-resizable-panel.is-stacked > .adlaire-resize-handle",
              )
            ) continue;
            if (!el.getClientRects().length || style.visibility === "hidden") {
              check(false, "unexpected hidden " + id + " " + selector);
              continue;
            }
            const box = el.getBoundingClientRect();
            if (el.matches(".adlaire-focus-sentry")) {
              check(
                style.clipPath !== "none" && el.tabIndex === -1,
                "focus boundary",
              );
            }
            if (!size) layoutCount++;
            const name = label + " " + id + " " + selector;
            check(
              box.width > 0 && box.height > 0 &&
                el.checkVisibility({
                  checkOpacity: true,
                  checkVisibilityCSS: true,
                }),
              "zero or invisible " + name,
            );
            if (el.matches(".adlaire-focus-sentry")) continue;
            const clipX = ["hidden", "clip"].includes(style.overflowX);
            const clipY = ["hidden", "clip"].includes(style.overflowY);
            if (clipX || clipY) {
              if (clipY && el.clientHeight) {
                check(
                  el.scrollHeight <= el.clientHeight + 2,
                  "vertical overflow " + name,
                );
              }
              for (const child of el.children) {
                const bounds = child.getBoundingClientRect();
                if (
                  !bounds.height ||
                  ["absolute", "fixed"].includes(
                    getComputedStyle(child).position,
                  )
                ) continue;
                if (clipX) {
                  check(
                    bounds.left >= box.left - 1 &&
                      bounds.right <= box.right + 1,
                    "clipped child horizontally " + name,
                  );
                }
                if (clipY) {
                  check(
                    bounds.top >= box.top - 1 &&
                      bounds.bottom <= box.bottom + 1,
                    "clipped child " + name,
                  );
                }
              }
            }
            if (
              el.clientWidth &&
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
              const { overflowX: overflow, overflowY } = getComputedStyle(
                parent,
              );
              if (["hidden", "clip"].includes(overflowY)) {
                const clip = parent.getBoundingClientRect();
                check(
                  box.top >= clip.top - 1 && box.bottom <= clip.bottom + 1,
                  "ancestor clips vertically " + name,
                );
              }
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
    check(names.size > 0, "grid inventory");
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
    const preview = get(".sample-backdrop-preview");
    const layer = getComputedStyle(
      get(".sample-backdrop-preview .adlaire-backdrop"),
    );
    const foreground =
      getComputedStyle(get(".sample-backdrop-preview strong")).color;
    const forced = matchMedia("(forced-colors: active)").matches;
    for (
      const [state, selector] of [["disabled", "[aria-disabled=true]"], [
        "selected",
        "[aria-pressed=true]",
      ]]
    ) {
      const style = getComputedStyle(get(".adlaire-calendar-day" + selector));
      const { color, backgroundColor } = style;
      const a = light(color), b = light(backgroundColor);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      observations[state] = { forced, color, backgroundColor, ratio };
      check(
        forced
          ? style.forcedColorAdjust === "auto"
          : (style.opacity === "1" && color.startsWith("rgb(") &&
            backgroundColor.startsWith("rgb(") &&
            ratio >= (state === "selected" ? 4.5 : 1)),
        "QA05 " + state + " " + JSON.stringify(observations[state]),
      );
    }
    if (forced) {
      check(
        layer.forcedColorAdjust === "auto" &&
          layer.backgroundColor !== foreground,
        "D04 system colors",
      );
      return;
    }
    function light(color: string) {
      const [r, g, b] = color.match(/[0-9]+/g)!.slice(0, 3).map((n) =>
        Number(n) / 255
      ).map((x) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    const channels = (color: string) => color.match(/[0-9.]+/g)!.map(Number);
    const base = channels(getComputedStyle(preview).backgroundColor);
    const overlay = channels(layer.backgroundColor);
    const alpha = overlay[3] ?? 1;
    const background = base.slice(0, 3).map((n, i) =>
      Math.round(n * (1 - alpha) + overlay[i] * alpha)
    );
    const fg = light(foreground), bg = light(background.join(","));
    observations.overlay = {
      foreground,
      background,
      ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
    };
    check(
      (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5,
      "D04 composite",
    );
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

  // D08: measure the sample before any interaction or text resizing. The
  // receiver selects the reference viewport and compares against the contract.
  // D08: use document coordinates. Being below the fold is not clipping.
  function visible(el: HTMLElement) {
    if (
      el.closest("[hidden],[aria-hidden=true]") ||
      !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    ) return false;
    const rect = el.getBoundingClientRect();
    let { top, bottom, left, right } = rect;
    for (let node: HTMLElement | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const b = node.getBoundingClientRect();
      const inset = /^inset\(([^)]+)\)/.exec(style.clipPath);
      if (inset) {
        const parts = inset[1].split(" round ")[0].trim().split(/\s+/);
        const [a, r = a, c = a, l = r] = parts;
        const px = (v: string, extent: number) =>
          parseFloat(v) * (v.endsWith("%") ? extent / 100 : 1);
        top = Math.max(top, b.top + px(a, b.height));
        bottom = Math.min(bottom, b.bottom - px(c, b.height));
        left = Math.max(left, b.left + px(l, b.width));
        right = Math.min(right, b.right - px(r, b.width));
      }
      if (style.overflowX === "clip" || style.overflowX === "hidden") {
        left = Math.max(left, b.left);
        right = Math.min(right, b.right);
      }
      if (style.overflowY === "clip" || style.overflowY === "hidden") {
        top = Math.max(top, b.top);
        bottom = Math.min(bottom, b.bottom);
      }
    }
    return bottom > top && right > left;
  }
  function toastContent(toast: HTMLElement) {
    const walker = document.createTreeWalker(toast, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const el = text.parentElement;
      if (
        !el ||
        el.closest(
          "button,[data-adlaire-toast-dismiss],.adlaire-focus-sentry",
        ) || !/[\p{L}\p{N}\p{So}]/u.test(text.nodeValue ?? "") || !visible(el)
      ) continue;
      const style = getComputedStyle(el);
      if (
        style.color === "rgba(0, 0, 0, 0)" ||
        style.webkitTextFillColor === "rgba(0, 0, 0, 0)" ||
        parseFloat(style.fontSize) === 0
      ) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      if (
        Array.from(range.getClientRects()).some((r) =>
          r.width > 0 && r.height > 0
        )
      ) return true;
    }
    return false;
  }
  function visibleModals() {
    return Array.from(
      document.querySelectorAll<HTMLElement>("[aria-modal=true],dialog:modal"),
    ).filter(visible).length;
  }
  function checkDisplayMeasurement() {
    const root = document.createElement("div");
    document.body.append(root);
    const item = document.createElement("div"),
      label = document.createElement("span"),
      dismiss = document.createElement("button");
    root.append(item);
    item.append(label, dismiss);
    label.textContent = "要確認";
    dismiss.textContent = "Close";
    root.style.clipPath = "inset(100%)";
    check(!visible(item) && !toastContent(item), "V03 clipped ancestor");
    root.style.clipPath = "";
    item.style.clipPath = "inset(50%)";
    check(!visible(item), "V03 clipped body");
    item.style.clipPath = "";
    label.hidden = true;
    check(!toastContent(item), "V04 hidden");
    label.hidden = false;
    label.textContent = "";
    check(!toastContent(item), "V04 empty");
    label.textContent = "要確認";
    check(toastContent(item), "V04 translated");
    item.ariaModal = "true";
    root.hidden = true;
    check(visibleModals() === 0, "V05 hidden ancestor");
    root.hidden = false;
    check(visibleModals() === 1, "V05 visible");
    const dialog = document.createElement("dialog");
    root.append(dialog);
    dialog.ariaModal = "true";
    dialog.textContent = "nested";
    dialog.showModal();
    check(visibleModals() === 2, "V05 native once");
    dialog.close();
    root.remove();
    check(visibleModals() === 0, "V05 closed");
  }
  function measureInitialDisplay() {
    const box = (selector: string) => get(selector).getBoundingClientRect();
    const overlay = get('main section[aria-labelledby="overlay-title"]');
    const matchingClasses = (el: HTMLElement, ...names: string[]) =>
      names.filter((name) => el.classList.contains(name)).join(" ");
    const panels = (selector: string) =>
      Array.from(overlay.querySelectorAll<HTMLElement>(selector), (panel) => ({
        component: matchingClasses(panel, "adlaire-dialog", "adlaire-drawer"),
        role: panel.getAttribute("role"),
        ariaModal: panel.getAttribute("aria-modal"),
        visible: visible(panel),
      }));
    const toasts = overlay.querySelectorAll<HTMLElement>(
      ".sample-overlay-stack .adlaire-toast",
    );
    // Compare the rendered order only
    // within the feedback stack, separately from the DOM order of all three.
    const feedback = overlay.querySelectorAll<HTMLElement>(
      ".sample-overlay-stack .adlaire-feedback-stack > .adlaire-toast",
    );
    const feedbackInOrder = feedback.length === 2 &&
      feedback[0].parentElement === feedback[1].parentElement &&
      feedback[0].getBoundingClientRect().bottom <=
        feedback[1].getBoundingClientRect().top;
    const notifications = Array.from(toasts, (toast) => {
      const variants = Array.from(toast.classList)
        .filter((c) => c.startsWith("adlaire-toast-"))
        .map((c) => c.slice("adlaire-toast-".length));
      return {
        container: matchingClasses(
          toast.parentElement!,
          "adlaire-feedback-stack",
          "adlaire-toast-queue",
        ),
        variant: variants.length ? variants.join(" ") : "default",
        visible: visible(toast) && toastContent(toast),
      };
    });
    const images = Array.from(document.images);
    const clientWidth = document.documentElement.clientWidth;
    return {
      width: innerWidth,
      height: innerHeight,
      clientWidth,
      scrollbarWidth: innerWidth - clientWidth,
      deviceScale: devicePixelRatio,
      zoom: visualViewport?.scale,
      scrollY,
      font: getComputedStyle(document.body).fontFamily,
      fonts: document.fonts.status,
      pendingImages: images.filter((image) => !image.complete).length,
      brokenImages:
        images.filter((image) => image.complete && image.naturalWidth === 0)
          .length,
      modals: visibleModals(),
      dialog: panels("[data-sample-dialog]"),
      drawer: panels("[data-sample-drawer]"),
      feedbackInOrder,
      notifications,
      heroBottom: box(".sample-hero").bottom,
      navTop: box(".sample-showcase-nav").top,
      productTop: box(".sample-product-stage").top,
    };
  }

  function checkBoundaries() {
    const expect = (label: string, actual: string, expected: string) =>
      check(
        actual === expected,
        "QA04 " + label + " expected " + expected + " got " + actual,
      );
    const date = get(".adlaire-date-range input");
    date.focus();
    check(document.activeElement === date, "QA04 date focus");
    expect(
      "date layout",
      getComputedStyle(get(".adlaire-date-range")).display,
      innerWidth <= 480 ? "grid" : "flex",
    );
    const nav = get(".sample-showcase-nav a");
    nav.focus();
    check(document.activeElement === nav, "QA04 nav focus");
    expect(
      "navigation",
      getComputedStyle(get(".sample-showcase-nav")).position,
      innerWidth <= 768 ? "static" : "sticky",
    );
    const workbench = get(".adlaire-workbench-layout");
    const columns =
      getComputedStyle(workbench).gridTemplateColumns.split(" ").length;
    expect(
      "workbench columns",
      String(columns),
      innerWidth <= 768 ? "1" : innerWidth <= 1024 ? "2" : "3",
    );
    const field = workbench.querySelector("input")!;
    field.focus();
    check(document.activeElement === field, "QA04 workbench focus");
  }

  // QA05: compare the same seven days in ordinary and forced colors, before
  // the other interaction tests change the initial selection.
  function checkCalendar(forced: boolean) {
    const grid = get(".adlaire-calendar-grid");
    const days = Array.from(grid.querySelectorAll("button"));
    const [disabled, next, initial] = days;
    const names = ["27", "28", "29", "30", "1", "2", "3"];
    const size = () =>
      days.map((day) => {
        const { width, height } = day.getBoundingClientRect();
        return [width, height];
      });
    const dimensions = size();
    const gap = parseFloat(getComputedStyle(grid).columnGap);
    const verify = (
      step: string,
      selected: HTMLButtonElement,
      focused?: HTMLButtonElement,
    ) => {
      check(
        days.length === names.length && grid.ariaLabel === "Calendar days" &&
          JSON.stringify(size()) === JSON.stringify(dimensions),
        "QA05 " + step + " calendar layout",
      );
      days.forEach((day, i) => {
        const label = "QA05 " + step + " day " + names[i];
        const active = day === selected;
        const style = getComputedStyle(day);
        const inner = getComputedStyle(day, "::after");
        check(
          visible(day) && day.textContent === names[i] &&
            day.ariaPressed === String(active) &&
            day.ariaDisabled === (day === disabled ? "true" : null) &&
            day.tabIndex === (active ? 0 : -1),
          label + " name, selection or Tab order",
        );
        check(
          style.forcedColorAdjust === "auto" && style.borderWidth === "1px" &&
            style.borderStyle ===
              (forced && day === disabled ? "dashed" : "solid"),
          label + " outer border " + style.border,
        );
        check(
          forced && active
            ? style.position === "relative" && inner.content === '""' &&
              inner.position === "absolute" && inner.inset === "2px" &&
              inner.borderStyle === "solid" && inner.borderWidth === "1px" &&
              inner.visibility === "visible" && inner.pointerEvents === "none"
            : inner.content === "none",
          label + " selection marker " + inner.content,
        );
        check(
          (document.activeElement === day) === (day === focused) &&
            day.matches(":focus-visible") === (day === focused) &&
            (day === focused
              ? style.outlineStyle === "solid" &&
                style.outlineWidth === "2px" &&
                (!forced || (parseFloat(style.outlineOffset) >= 0 &&
                  parseFloat(style.outlineOffset) + 2 <= gap))
              : style.outlineStyle === "none"),
          label + " focus " + style.outline + " offset " + style.outlineOffset,
        );
      });
    };
    verify("initial", initial);
    disabled.click();
    verify("disabled click", initial);
    checkHit(initial);
    initial.focus({ preventScroll: true });
    verify("focus", initial, initial);
    key(initial, "ArrowLeft");
    verify("left", next, next);
    next.blur();
    verify("blur", next);
    initial.click();
    verify("click", initial);
    return dimensions;
  }

  function checkOperationPoint() {
    checkBoundaries();
    const button = get('[data-adlaire-stepper-action="decrement"]');
    const number = get<HTMLInputElement>(
      "[data-adlaire-stepper] input[type=number]",
    );
    const before = number.valueAsNumber;
    const queue = get(
      ".sample-overlay-stack .adlaire-toast-queue .adlaire-toast",
    );
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "end", behavior: "instant" });
    const box = button.getBoundingClientRect(),
      style = getComputedStyle(button);
    const gap = parseFloat(style.outlineOffset) +
      parseFloat(style.outlineWidth);
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    check(
      document.activeElement === button && gap > 0 &&
        box.bottom + gap <= innerHeight + 1 && box.top >= gap,
      "U09 focus outline " + box.bottom + " + " + gap + " at " + innerHeight,
    );
    check(
      hit !== null && button.contains(hit) && visible(queue),
      "U09 hit " + hit?.className,
    );
    if (hit instanceof HTMLElement && button.contains(hit)) hit.click();
    check(
      number.valueAsNumber === before - 1 && queue.isConnected &&
        visible(queue),
      "U09 decrement once",
    );
    const from = get("#sample-tab-overview"), to = get("#sample-tab-audit");
    from.focus();
    key(from, "ArrowRight");
    check(document.activeElement === to, "V08 arrow focus");
    key(to, "ArrowLeft");
    check(document.activeElement === from, "V08 reverse focus");
    return {
      client: document.documentElement.clientWidth,
      hit: hit?.closest("button")?.getAttribute("data-adlaire-stepper-action"),
      focus: document.activeElement?.id,
    };
  }
  globalThis.addEventListener("load", async () => {
    if (location.hash === "#calendar") {
      await document.fonts.ready;
      const forced = matchMedia("(forced-colors: active)").matches;
      let dimensions: number[][] = [];
      try {
        dimensions = checkCalendar(forced);
      } catch (error) {
        errors.push("QA05 calendar " + String(error));
      }
      parent.postMessage(
        { width: innerWidth, forced, dimensions, errors },
        "*",
      );
      return;
    }
    if (location.hash === "#page-zoom") {
      await document.fonts.ready;
      try {
        checkEditorBlocks(true);
      } catch (error) {
        errors.push("QA01 " + String(error));
      }
      parent.postMessage({
        device: devicePixelRatio,
        visual: visualViewport?.scale,
        width: innerWidth,
        parts: observations.normal,
        errors,
      }, "*");
      return;
    }
    if (location.hash === "#operation") {
      await document.fonts.ready;
      let point = {};
      try {
        point = checkOperationPoint();
      } catch (error) {
        errors.push("QA08 operation " + String(error));
      }
      parent.postMessage({
        point,
        width: innerWidth,
        height: innerHeight,
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        forced: matchMedia("(forced-colors: active)").matches,
        errors,
      }, "*");
      return;
    }
    try {
      check(
        Array.from(document.images).every((image) =>
          image.complete && image.naturalWidth > 0
        ),
        "broken image",
      );
      check("AdlaireEditor" in window, "missing runtime");
      const api = (window as unknown as {
        AdlaireEditor: typeof import("../Editor/index.ts").AdlaireEditor;
      }).AdlaireEditor;
      const editorProbe = api.createEditor({
        document: {
          ...api.createEmptyDocument(),
          blocks: [api.createBlock("paragraph", {
            text: [
              { type: "text", text: "か", marks: [{ type: "bold" }] },
              { type: "text", text: "\u3099A" },
            ],
          }, "probe")],
        },
      });
      const splitProbe = (offset: number) => ({
        type: "split-block",
        payload: {
          blockId: "probe",
          position: { blockId: "probe", path: ["text", 1, "text"], offset },
        },
      });
      check(
        !editorProbe.canDispatch(splitProbe(0)) &&
          !editorProbe.dispatch(splitProbe(0)).changed &&
          editorProbe.dispatch(splitProbe(1)).changed &&
          editorProbe.undo().changed && !editorProbe.getSaveState().dirty,
        "editor grapheme boundaries across marks",
      );
      await document.fonts.ready;
      capture = measureInitialDisplay();
      check(
        capture.scrollY === 0 && capture.modals === 0 &&
          capture.fonts === "loaded",
        "D08 initial viewport",
      );
      checkLayout();
      checkDisplayMeasurement();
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
      checkControlStates();
      const filter = get<HTMLInputElement>("[data-adlaire-filter-input]");
      filter.value = "English";
      filter.dispatchEvent(new Event("input", { bubbles: true }));
      check(
        get("[data-adlaire-filter-count]").textContent === "1",
        "filter count",
        "data-adlaire-filter-input",
      );
      filter.value = "";
      filter.dispatchEvent(new Event("input", { bubbles: true }));
      check(
        get("[data-adlaire-filter-count]").textContent === "3",
        "filter clear",
      );
      const dark = get("[data-adlaire-dark-mode-toggle]");
      for (let i = 0; i < 2; i++) {
        const before = dark.ariaPressed;
        dark.click();
        await Promise.resolve();
        check(
          dark.ariaPressed !== before &&
            dark.querySelector("strong")?.textContent ===
              (dark.getAttribute("aria-pressed") === "true" ? "on" : "off"),
          "dark label",
          "data-adlaire-dark-mode-toggle",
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
          "data-adlaire-wysiwyg-mode",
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
        "data-adlaire-wysiwyg-toolbar-group",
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
          second.getAttribute("aria-selected") === "true" &&
          second.tabIndex === 0 && first.tabIndex === -1 &&
          second.classList.contains("adlaire-wysiwyg-command-active") &&
          !first.classList.contains("adlaire-wysiwyg-command-active"),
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
        "data-adlaire-page-select",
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
        "data-adlaire-saved-view-select",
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
        "data-adlaire-date-preset",
      );
      start.value = "2026-10-02";
      start.dispatchEvent(new Event("input", { bubbles: true }));
      check(preset.ariaPressed === "false", "manual dates");
      start.value = "2026-10-01";
      start.dispatchEvent(new Event("change", { bubbles: true }));
      check(preset.ariaPressed === "true", "restored dates");
      check(
        !document.querySelector("[data-adlaire-toc] a[aria-current]"),
        "B10 initial location",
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
        "data-adlaire-radio-card",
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
        "data-adlaire-combobox-input",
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
      const sourceText = "  が\tか\u3099\u3099　e\u0301\r\n𠮷 ";
      plainCopy.setAttribute("data-adlaire-copy", sourceText);
      document.body.append(plainCopy);
      plainCopy.click();
      await Promise.resolve();
      check(
        copied === sourceText && !plainCopy.hasAttribute("data-adlaire-copied"),
        "plain clipboard rejection",
        "data-adlaire-copy",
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
      check(
        copy.hasAttribute("data-adlaire-copied"),
        "clipboard success",
        "data-adlaire-code-copy",
      );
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
        "data-adlaire-sort",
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
      checkTabFocus();
      const number = get<HTMLInputElement>("[data-adlaire-stepper] input");
      const counter = get<HTMLInputElement>(
        "[data-adlaire-validate][required]",
      );
      const range = get<HTMLInputElement>("[data-adlaire-range-input]");
      for (const name of ["change", "input"]) {
        number.value = "6";
        range.value = "10";
        counter.value = "x";
        for (const el of [number, range, counter]) {
          el.dispatchEvent(new Event(name, { bubbles: true }));
        }
        check(
          number.ariaValueNow === "6" &&
            get("[data-sample-stepper-output]").textContent === "6" &&
            range.ariaValueNow === "10" &&
            get("[data-sample-range-output]").textContent === "10%" &&
            get("[data-sample-field-count]").textContent === "1/24",
          "C04 " + name,
        );
      }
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
        "data-adlaire-stepper-action",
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
        "data-adlaire-token-remove",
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
          "data-adlaire-character-count",
        );
      }
      validated.value = "";
      const summary = validated.form!.querySelector(
        "[data-adlaire-validate-summary]",
      )!;
      for (let i = 0; i < 6; i++) {
        validated.dispatchEvent(new Event("input", { bubbles: true }));
        check(
          summary.textContent === "Field" &&
            get("[data-sample-field-validation]").textContent ===
              "Field is required",
          "C02 stable message " + i,
        );
      }
      check(
        validated.getAttribute("aria-invalid") === "true",
        "validation",
        "data-adlaire-validate",
      );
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
      check(
        summary.textContent === "" &&
          !get("[data-sample-field-validation]").textContent,
        "C02 reset message",
      );
      checkContractStates();
      const checkLocation = (hash: string) => {
        const current = document.querySelectorAll<HTMLAnchorElement>(
          "[data-adlaire-toc] a[aria-current]",
        );
        const hasLink = hash === "#icon-title" ||
          hash === "#workspace-command-title";
        check(
          hasLink
            ? current.length === 1 && current[0].hash === hash &&
              current[0].ariaCurrent === "location"
            : !current.length,
          "B10 toc " + hash,
        );
      };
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
        checkLocation(hash);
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
      const nav = get(".sample-showcase-nav");
      const links = nav.querySelectorAll<HTMLAnchorElement>("a");
      check(links.length === 9, "WE07 link count");
      for (const link of links) {
        const heading = get(link.hash);
        heading.scrollIntoView({ behavior: "instant", block: "start" });
        const box = heading.getBoundingClientRect();
        const edge = getComputedStyle(nav).position === "sticky"
          ? nav.getBoundingClientRect().bottom
          : 0;
        check(
          box.top >= edge - 1 && box.bottom <= innerHeight + 1,
          "WE07 " + link.hash + " " + box.top + " edge=" + edge,
        );
      }
      await visit("#product-title");
      await visit("#generic-title");
      await visit("#product-title", () => history.back());
      await visit("#generic-title", () => history.forward());
      await visit("#icon-title");
      await visit("#generic-title", () => history.back());
      await visit("#icon-title", () => history.forward());
      await visit("");
      const toggle = get("[data-adlaire-wysiwyg-toggle]");
      const panel = get("[data-sample-a11y-panel]");
      panel.tabIndex = -1;
      panel.focus();
      key(panel, "Escape");
      check(
        panel.hidden && document.activeElement === toggle,
        "editor focus",
        "closeWysiwygSurface",
      );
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
    for (const { hook, individual } of interactions) {
      check(
        individual ? individualChecks.has(hook) : stateChecks.includes(hook),
        "missing result " + hook,
      );
    }
    parent.postMessage({
      individualChecks: [...individualChecks].sort(),
      reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      forced: matchMedia("(forced-colors: active)").matches,
      gridNames:
        (globalThis as typeof globalThis & { adlaireTestGrids: string[] })
          .adlaireTestGrids,
      width: innerWidth,
      errors,
      layoutCount,
      gridCount,
      capture,
      observations,
      measured: [...measured].sort(),
      stateChecks: stateChecks.sort(),
      untested,
    }, "*");
  });
})();
