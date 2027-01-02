/// <reference lib="dom" />
import { proofPdf, readProofPdf } from "./proof-pdf.ts";
import { assertReadable, contractBytes } from "../JavaScript/manifest.ts";
import { digest, type Face, mapSources, verifiedInputs } from "./source.ts";
import { makeFont } from "./truetype.ts";
import { outlineContacts, outlineIssues, verifyFont } from "./readback.ts";

// The original ledger is never normalized in place. Use the same corpus in
// the editor, the RTF proof and the host application readback tests.
export function proofInputs(ledger: string) {
  return {
    ledger,
    decomposed: ledger.normalize("NFD"),
    spaces: "  A　　B  C　 ",
    lf: "が\n\nか\u3099\n",
    crlf: "a\r\nb\r\n\r\n",
    tabs: "\tAV\t\tTo\t",
    supplementary: "𠮷髙𠮟😀",
    marks: "\u0301\u0301q\u0301あ\u3099e\u0301\u0301\u309a",
  };
}

// The browser proof uses this same function with a Japanese grapheme
// segmenter. Keep whole clusters even when a separator carries a mark.
export function proofRuns(
  text: string,
  narrow: boolean,
  segmenter: Intl.Segmenter,
) {
  const units = Array.from(segmenter.segment(text), (p) => p.segment);
  const runs: {
    kind: "text" | "word" | "opening" | "closing" | "enclosed";
    units: string[];
  }[] = [];
  const separator = (s: string) => s === "|" || s === "/";
  const left = Array.from("「『（【〈《〔［");
  const right = Array.from("」』）】〉》〕］");
  const opening = (s: string) => left.includes(s);
  const closing = (s: string) => right.includes(s);
  const stop = (s: string) => ["、", "。", "，", "．"].includes(s);
  let start = 0;
  function emit(
    i: number,
    end: number,
    kind: "word" | "opening" | "closing" | "enclosed",
  ) {
    if (i > start) runs.push({ kind: "text", units: units.slice(start, i) });
    runs.push({ kind, units: units.slice(i, end) });
    start = end;
  }
  for (let i = 0; i < units.length;) {
    // Match up to three nested pairs around a single grapheme. Keep
    // trailing punctuation on the same line without changing the source.
    if (opening(units[i])) {
      let center = i + 1;
      while (center - i < 3 && opening(units[center])) center++;
      const depth = center - i;
      const after = center + depth + 1;
      if (
        after <= units.length &&
        /^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}0-9]/u
          .test(units[center]) &&
        units.slice(i, center).every((unit, n) =>
          right[left.indexOf(unit)] === units[after - 1 - n]
        )
      ) {
        const end = stop(units[after]) ? after + 1 : after;
        emit(i, end, "enclosed");
        i = end;
        continue;
      }
    }
    if (separator(units[i])) {
      let end = i + 1;
      while (
        end < units.length && !/[\s|/。、，．]/u.test(units[end]) &&
        !opening(units[end]) && !closing(units[end])
      ) end++;
      // A following space or Japanese stop also ends an accented word.
      // Leave the final grapheme with a closing mark for kinsoku.
      if (
        end > i + 1 && end < units.length && !separator(units[end]) &&
        units.slice(i + 1, end).some((unit) =>
          /^\p{Script=Latin}/u.test(unit) &&
          /\p{M}/u.test(unit.normalize("NFD"))
        )
      ) {
        if (/\s/u.test(units[end])) {
          emit(i, end, "word");
          i = end;
          continue;
        }
        if (
          end > i + 2 &&
          (closing(units[end]) || /^[。、，．]$/u.test(units[end]))
        ) {
          emit(i, end - 1, "word");
          i = end - 1;
          continue;
        }
      }
      if (end > i + 1 && (end === units.length || separator(units[end]))) {
        emit(i, end, "word");
        i = end;
        continue;
      }
    }
    if (
      narrow && i + 2 < units.length &&
      !units.slice(i, i + 3).some((v) => /\s/u.test(v) || separator(v))
    ) {
      if (opening(units[i]) && opening(units[i + 1])) {
        emit(i, i + 3, "opening");
        i += 3;
        continue;
      }
      if (
        closing(units[i + 1]) &&
        (closing(units[i + 2]) ||
          stop(units[i + 2]))
      ) {
        emit(i, i + 3, "closing");
        i += 3;
        continue;
      }
    }
    i++;
  }
  if (start < units.length) {
    runs.push({ kind: "text", units: units.slice(start) });
  }
  return runs;
}

// Build a detached proof. Consumers choose the trial font and mounting point.
// Keep the text nodes in source order for Range measurement and copying.
export function renderProofLine(
  doc: Document,
  text: string,
  width: number,
  px: number,
  segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" }),
) {
  if (
    !Number.isFinite(width) || !Number.isFinite(px) || width <= 0 || px <= 0
  ) throw Error("Invalid proof dimensions");
  const box = doc.createElement("div");
  const nodes: Text[] = [];
  box.style.width = width + "px";
  box.style.whiteSpace = "break-spaces";
  box.style.overflowWrap = "anywhere";
  box.style.tabSize = "2";
  box.style.lineBreak = "strict";
  box.style.fontSize = px + "px";
  const runs = proofRuns(text, width < 3 * px, segmenter);
  const inset = width > 3 * px || text.includes("　") ||
    runs.some((run) => run.kind === "enclosed");
  if (inset) {
    box.style.boxSizing = "border-box";
    box.style.paddingRight = ".03125px";
  }
  function add(parent: HTMLElement, value: string) {
    const node = doc.createTextNode(value);
    parent.append(node);
    nodes.push(node);
  }
  for (const { kind, units } of runs) {
    if (kind === "text") {
      // WebKit can wrap before a closing mark at a Latin/Japanese
      // boundary. Keep just the adjacent grapheme with its punctuation.
      let start = 0;
      const latin = (s: string) => /^[\p{Script=Latin}0-9]/u.test(s);
      for (let i = 0; i + 1 < units.length; i++) {
        const a = units[i], b = units[i + 1];
        if (
          !(latin(a) && /^[」』）】〉》〕］。、，．]$/u.test(b)) &&
          !(/^[「『（【〈《〔［]$/u.test(a) && latin(b))
        ) continue;
        if (start < i) add(box, units.slice(start, i).join(""));
        const together = doc.createElement("span");
        together.style.display = "inline-block";
        together.style.whiteSpace = "nowrap";
        add(together, a + b);
        box.append(together);
        start = i + 2;
        i++;
      }
      if (start < units.length) add(box, units.slice(start).join(""));
      continue;
    }
    const span = doc.createElement("span");
    if (kind === "enclosed") {
      span.style.display = "inline-block";
      span.style.whiteSpace = "nowrap";
      // Allocate up to one em per mark. Retain the letter at its normal
      // width and scale only the marks in very narrow proof columns.
      const step = Math.min(
        1,
        Math.max(0.16, ((width - 0.0625) / px - 1) / (units.length - 1)),
      );
      // An optional final stop adds one unit after the matched pairs.
      const center = Math.floor((units.length - 1) / 2);
      for (const [index, unit] of units.entries()) {
        if (step === 1 || index === center) {
          add(span, unit);
        } else {
          const punct = doc.createElement("span");
          punct.style.display = "inline-block";
          punct.style.width = step + "em";
          punct.style.transform = "scaleX(" + step + ")";
          punct.style.transformOrigin = "left";
          add(punct, unit);
          span.append(punct);
        }
      }
    } else if (kind === "word") {
      span.style.display = "inline-block";
      span.style.maxWidth = "100%";
      span.style.lineBreak = "anywhere";
      // WebKit rounds positions inside accented words differently for
      // composed and decomposed forms. Bound each grapheme in those words
      // only. Doing this to every URL fragment can introduce overflow.
      if (units.some((unit) => /\p{M}/u.test(unit.normalize("NFD")))) {
        for (const cluster of units) {
          const item = doc.createElement("span");
          item.style.display = "inline-block";
          add(item, cluster);
          span.append(item);
        }
      } else {
        add(span, units.join(""));
      }
    } else {
      const opening = kind === "opening";
      span.style.whiteSpace = "nowrap";
      if (!opening) add(span, units[0]);
      for (let i = 0; i < 2; i++) {
        const punct = doc.createElement("span");
        if (opening) {
          punct.style.display = "inline-block";
          punct.style.width = ".5em";
          punct.style.transform = "scaleX(.60)";
          punct.style.transformOrigin = "left";
        } else {
          if (!i) punct.style.marginLeft = "-.125em";
          punct.style.letterSpacing = i ? "-.5em" : "-.375em";
        }
        add(punct, units[opening ? i : i + 1]);
        span.append(punct);
      }
      if (opening) add(span, units[2]);
    }
    box.append(span);
  }
  if (box.textContent !== text) throw Error("Changed proof line");
  return { box, nodes };
}

// Report scalar offsets, not UTF-16 indices. Canonically equivalent text
// is still a change for RTF, PDF extraction and the saved document.
export function firstTextChange(original: string, actual: string) {
  const left = original[Symbol.iterator](), right = actual[Symbol.iterator]();
  for (let offset = 0;; offset++) {
    const a = left.next(), b = right.next();
    if (a.value !== b.value) {
      return {
        offset,
        expected: a.value?.codePointAt(0) ?? null,
        received: b.value?.codePointAt(0) ?? null,
      };
    }
    if (a.done) return null;
  }
}

// Diagnose only after exact comparison. No normalized string is returned
// to the caller as a replacement for the original.
export function compareProofText(original: string, actual: string) {
  const first = firstTextChange(original, actual);
  const lengths = {
    expected: [...original].length,
    received: [...actual].length,
  };
  if (!first) return { first, lengths, kind: "exact" };

  const lf = (s: string) => s.replace(/\r\n?/g, "\n");
  const compact = (s: string) => s.replace(/[ \t\r\n\u3000]/g, "");
  const left = original.normalize("NFD");
  const right = actual.normalize("NFD");
  let kind = "other";
  if (
    lf(original) === lf(actual) ||
    original.replace(/[\r\n]/g, "") === actual.replace(/[\r\n]/g, "")
  ) kind = "line-endings";
  else if (left === right) kind = "canonical";
  else if (compact(original) === compact(actual)) kind = "whitespace";
  else if (compact(left) === compact(right)) kind = "canonical-and-whitespace";
  return { first, lengths, kind };
}

// Bound memory on large ledgers. In short ambiguous runs minimize edits,
// preferring to keep exact and then canonically equivalent pairs together.
function editSteps(
  left: string[],
  right: string[],
  start: number,
  legacy: boolean,
) {
  const rows = left.length - start, cols = right.length - start;
  if (!rows || !cols) return;
  // Use the same cell budget for long inputs with sparse changes. Any path
  // leaving the band needs strictly more edits than its half-width.
  const limit = 262144;
  const full = (rows + 1) * (cols + 1) <= limit;
  const band = Math.floor((limit / (rows + 1) - 1) / 2);
  if (!full && (legacy || band < 1 || Math.abs(rows - cols) > band)) return;
  const stride = full ? cols + 1 : 2 * band + 1;
  const cost = new Float64Array((rows + 1) * stride);
  const index = (i: number, j: number) =>
    i * stride + (full ? j : j - i + band);
  const at = (i: number, j: number) =>
    !full && Math.abs(j - i) > band ? Infinity : cost[index(i, j)];
  const edit = 2 * (rows + cols) + 1;
  const a = left.slice(start).map((s) => s.normalize("NFD"));
  const b = right.slice(start).map((s) => s.normalize("NFD"));
  for (let i = rows; i >= 0; --i) {
    const first = full ? 0 : Math.max(0, i - band);
    for (let j = full ? cols : Math.min(cols, i + band); j >= first; --j) {
      const k = index(i, j);
      if (i === rows || j === cols) {
        cost[k] = (rows - i + cols - j) * edit;
        continue;
      }
      const pair = left[start + i] === right[start + j]
        ? -2
        : a[i] === b[j]
        ? edit - 1
        : edit;
      cost[k] = Math.min(
        pair + at(i + 1, j + 1),
        edit + Math.min(at(i + 1, j), at(i, j + 1)),
      );
    }
  }
  // The combined tie-breaking discounts are smaller than one edit.
  if (!full && at(0, 0) > band * edit) return;
  return (i: number, j: number) => {
    i -= start;
    j -= start;
    const current = at(i, j);
    if (current === edit + at(i + 1, j)) return "delete";
    if (current === edit + at(i, j + 1)) return "insert";
    return "pair";
  };
}

// Offsets in the report count Unicode scalars. Align graphemes locally so a
// dropped space does not turn the rest of the document into substitutions.
export function proofDifferences(original: string, actual: string) {
  return alignProof(original, actual, false);
}

function alignProof(original: string, actual: string, legacy: boolean) {
  const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  const units = (s: string) =>
    Array.from(segmenter.segment(s), (p) => p.segment);
  const left = units(original), right = units(actual);
  // Keep an exact suffix out of the edit window, even after a long deletion.
  // Prefer a shared prefix when identical graphemes occur on both sides.
  let prefix = 0;
  while (prefix < left.length && left[prefix] === right[prefix]) prefix++;
  while (
    left.length > prefix && right.length > prefix &&
    left.at(-1) === right.at(-1)
  ) {
    left.pop();
    right.pop();
  }
  // Both cursors only move forward. Each position leaves its stack once,
  // even when a long run repeats the same grapheme on either side of an edit.
  const lookup = (tokens: string[]) => {
    const positions = new Map<string, number[]>();
    for (let n = tokens.length - 1; n >= prefix; n--) {
      const stack = positions.get(tokens[n]);
      if (stack) stack.push(n);
      else positions.set(tokens[n], [n]);
    }
    return (start: number, target: string) => {
      const stack = positions.get(target);
      if (!stack) return Infinity;
      while (stack.length && stack[stack.length - 1] <= start) stack.pop();
      return (stack.at(-1) ?? Infinity) - start;
    };
  };
  const steps = editSteps(left, right, prefix, legacy);
  const inLeft = lookup(left), inRight = lookup(right);
  const space = (s: string) => /^[ \t\u3000]+$/.test(s);
  const newline = (s: string) => /^[\r\n]+$/.test(s);
  const differences = [];
  let i = 0, j = 0, from = 0, to = 0;
  while (i < left.length || j < right.length) {
    let a = left[i] ?? "", b = right[j] ?? "";
    if (a !== b) {
      if (steps && a && b) {
        const step = steps(i, j);
        if (step === "delete") b = "";
        if (step === "insert") a = "";
      } else if (
        a && b && a.normalize("NFD") !== b.normalize("NFD") &&
        !(space(a) && space(b)) && !(newline(a) && newline(b))
      ) {
        const drop = inLeft(i, b);
        const add = inRight(j, a);
        if (drop === 1 || add === 1) {
          if (drop === 1) b = "";
          else a = "";
        } else if ((space(a) || newline(a)) && !space(b) && !newline(b)) {
          b = "";
        } else if (space(b) || newline(b)) a = "";
        else if (drop < add) b = "";
        else if (add < drop) a = "";
      }
      const kind = (!a || newline(a)) && (!b || newline(b))
        ? "line-endings"
        : (!a || space(a)) && (!b || space(b))
        ? "whitespace"
        : a.normalize("NFD") === b.normalize("NFD")
        ? "canonical"
        : "other";
      differences.push({ from, to, expected: a, received: b, kind });
    }
    if (a) {
      i++;
      from += [...a].length;
    }
    if (b) {
      j++;
      to += [...b].length;
    }
  }
  return differences;
}

// Rebuild the opposite side without modifying either input. Both offsets
// must agree with the unchanged run and with the scalars being replaced.
export function replayProof(
  input: string,
  changes: ReturnType<typeof proofDifferences>,
  reverse = false,
) {
  const source = [...input], output: string[] = [];
  let cursor = 0, written = 0;
  for (const change of changes) {
    const start = reverse ? change.to : change.from;
    const end = reverse ? change.from : change.to;
    const before = reverse ? change.received : change.expected;
    const after = reverse ? change.expected : change.received;
    const next = start + [...before].length;
    if (
      !Number.isSafeInteger(start) || start < cursor || next > source.length ||
      written + start - cursor !== end || before === after ||
      source.slice(start, next).join("") !== before
    ) throw Error("Invalid proof edit");
    output.push(source.slice(cursor, start).join(""), after);
    written = end + [...after].length;
    cursor = next;
  }
  output.push(source.slice(cursor).join(""));
  return output.join("");
}

// Compare the same bytes we hash. A second read detects changes even when
// timestamps are coarse. A change that is undone between checks is unobservable.
function proofState(path: string) {
  const info = Deno.lstatSync(path);
  if (!info.isFile) throw Error("Expected a regular proof file");
  const { dev, ino, size, mtime, ctime, nlink } = info;
  return { dev, ino, size, mtime, ctime, nlink, path: Deno.realPathSync(path) };
}

// Verify identity both before and after the second read. Report only the
// input role and changed attributes, never paths or document contents.
function verifyProofInput(
  path: string,
  state: ReturnType<typeof proofState>,
  bytes: Uint8Array,
  role: string,
) {
  function fail(reason: string): never {
    throw Error(role + " changed while reading (" + reason + ")");
  }
  function checkState() {
    const now = proofState(path);
    const fields = (Object.keys(state) as (keyof typeof state)[]).filter(
      (key) => JSON.stringify(state[key]) !== JSON.stringify(now[key]),
    );
    if (fields.length) fail(fields.join(", "));
  }
  if (bytes.length !== state.size) fail("size");
  checkState();
  if (!equalBytes(bytes, Deno.readFileSync(path))) fail("content");
  checkState();
}

function readProofPair(original: string, actual: string) {
  const a = proofState(original), b = proofState(actual);
  if (
    (a.ino !== null && a.dev === b.dev && a.ino === b.ino) || a.path === b.path
  ) {
    throw Error("Expected two distinct proof files");
  }
  const left = Deno.readFileSync(original), right = Deno.readFileSync(actual);
  function recheck() {
    verifyProofInput(original, a, left, "Proof input 1");
    verifyProofInput(actual, b, right, "Proof input 2");
  }
  return { left, right, recheck };
}

function compareInputs(original: string, actual: string) {
  const { left, right, recheck } = readProofPair(original, actual);
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const result = compareProofText(decoder.decode(left), decoder.decode(right));
  return { left, right, result, recheck };
}

export function compareProofFiles(original: string, actual: string) {
  const { result, recheck } = compareInputs(original, actual);
  recheck();
  return result;
}

const scalar = (value: number | null) =>
  value === null
    ? "末尾"
    : "U+" + value.toString(16).toUpperCase().padStart(4, "0");

function proofDocument(document: string | undefined, ...inputs: string[]) {
  if (document === undefined) {
    return {
      source: undefined,
      recheck: () => undefined,
    };
  }
  const path = document;
  const initial = proofState(document);
  const source = Deno.readFileSync(document);
  for (const other of inputs) {
    const input = proofState(other);
    if (
      input.path === initial.path ||
      (input.ino !== null && input.ino === initial.ino &&
        input.dev === initial.dev)
    ) throw Error("Expected a separate source document");
  }
  if (!source.length) throw Error("Empty source document");
  function recheck() {
    verifyProofInput(path, initial, source, "Document");
  }
  return { source, recheck };
}

export async function proofReport(
  original: string,
  actual: string,
  document?: string,
) {
  const doc = proofDocument(document, original, actual);
  const { left, right, result, recheck } = compareInputs(original, actual);
  const text = await renderProofReport(
    left,
    right,
    result,
    doc.source ? await digest(doc.source) : undefined,
  );
  const sha256 = await digest(new TextEncoder().encode(text));
  doc.recheck();
  recheck();
  return { text, sha256, code: result.first ? 1 : 0 };
}

async function renderProofReport(
  left: Uint8Array,
  right: Uint8Array,
  result: ReturnType<typeof compareProofText>,
  documentHash?: string,
  legacy = false,
) {
  const { first, lengths, kind } = result;
  const lines = [
    "# 原文比較",
    "",
    "- 原文 SHA-256 " + await digest(left),
    "- 読込 SHA-256 " + await digest(right),
    ...(documentHash ? ["- 文書 SHA-256 " + documentHash] : []),
    "- バイト数 原文 " + left.length + "、読込 " + right.length,
    "- 符号位置の個数 原文 " + lengths.expected + "、読込 " + lengths.received,
    "- 比較結果 " + kind,
  ];
  if (first) {
    lines.push(
      "- 最初の差 " + first.offset + "（" + scalar(first.expected) +
        " → " + scalar(first.received) + "）",
    );
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const before = decoder.decode(left), after = decoder.decode(right);
    const changes = alignProof(before, after, legacy);
    const encoder = new TextEncoder();
    if (
      !equalBytes(encoder.encode(replayProof(before, changes)), right) ||
      !equalBytes(encoder.encode(replayProof(after, changes, true)), left)
    ) throw Error("Proof replay failed");
    lines.push("- 差分からの復元 原文・読込ともにバイト一致");
    const points = (s: string) =>
      [...s].map((c) => scalar(c.codePointAt(0)!)).join(" ") || "なし";
    lines.push(
      "",
      "| 原文位置 | 読込位置 | 分類 | 原文 | 読込 |",
      "| ---: | ---: | --- | --- | --- |",
    );
    for (const change of changes) {
      lines.push(
        "| " +
          [
            change.from,
            change.to,
            change.kind,
            points(change.expected),
            points(change.received),
          ].join(" | ") + " |",
      );
    }
  }
  return lines.join("\n") + "\n";
}

// Recover from the saved Markdown and the exact extracted text, without
// requiring the original. The report digest must come from a separate record.
export async function recoverProof(
  actual: Uint8Array,
  report: Uint8Array,
  reportHash: string,
  document?: Uint8Array,
) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  // Callers may reuse their buffers while a digest is pending. Bind the
  // hashes, decoding and replay to the same bytes from the start.
  actual = actual.slice();
  report = report.slice();
  document = document?.slice();
  if (await digest(report) !== reportHash) throw Error("Changed proof report");
  const lines = decoder.decode(report).split("\n");
  const expected = lines[2]?.match(/^- 原文 SHA-256 ([0-9a-f]{64})$/)?.[1];
  if (
    !expected || lines[0] !== "# 原文比較" ||
    lines[3] !== "- 読込 SHA-256 " + await digest(actual) ||
    lines.pop() !== ""
  ) throw Error("Wrong proof inputs");
  const decode = (field: string) => {
    if (field === "なし") return "";
    return field.split(" ").map((token) => {
      const code = Number.parseInt(token.slice(2), 16);
      if (
        !Number.isInteger(code) || token !== scalar(code) ||
        (code >= 0xd800 && code <= 0xdfff)
      ) throw Error("Invalid scalar");
      return String.fromCodePoint(code);
    }).join("");
  };
  const header = lines.indexOf("| ---: | ---: | --- | --- | --- |");
  const changes = (header < 0 ? [] : lines.slice(header + 1)).map((row) => {
    const fields = row.match(
      /^\| (\d+) \| (\d+) \| ([a-z-]+) \| ([^|]+) \| ([^|]+) \|$/,
    );
    if (!fields) throw Error("Invalid proof row");
    return {
      from: Number(fields[1]),
      to: Number(fields[2]),
      kind: fields[3],
      expected: decode(fields[4]),
      received: decode(fields[5]),
    };
  });
  const decoded = decoder.decode(actual);
  const original = replayProof(decoded, changes, true);
  const bytes = new TextEncoder().encode(original);
  if (await digest(bytes) !== expected) throw Error("Recovery mismatch");
  // A matching digest only binds the supplied bytes. Reject internally
  // contradictory counts, classifications, reordered fields and extra rows.
  const documentHash = lines[4]?.match(/^- 文書 SHA-256 ([0-9a-f]{64})$/)?.[1];
  if (
    document !== undefined &&
    (!document.length || await digest(document) !== documentHash)
  ) {
    throw Error("Wrong proof document");
  }
  const result = compareProofText(original, decoded);
  const matches = async (legacy: boolean) => {
    const text = await renderProofReport(
      bytes,
      actual,
      result,
      documentHash,
      legacy,
    );
    return equalBytes(new TextEncoder().encode(text), report);
  };
  // Reports saved through rev.188 used the linear fallback for large windows.
  // Accept them only if we can reproduce the entire earlier report byte for byte.
  if (!await matches(false) && !await matches(true)) {
    throw Error("Inconsistent proof report");
  }
  return bytes;
}

async function proofFromReport(
  actual: string,
  report: string,
  hash: string,
  document?: string,
) {
  const doc = proofDocument(document, actual, report);
  const { left, right, recheck } = readProofPair(actual, report);
  const bytes = await recoverProof(left, right, hash, doc.source);
  function verifyInputs() {
    doc.recheck();
    recheck();
  }
  verifyInputs();
  return { bytes, recheck: verifyInputs };
}

export async function recoverProofFile(
  actual: string,
  report: string,
  hash: string,
  output: string,
  document?: string,
) {
  const { bytes, recheck } = await proofFromReport(
    actual,
    report,
    hash,
    document,
  );
  return await publishProofFile(bytes, output, recheck);
}

// Recover the source from a saved extraction and its document-bound report.
// Rebuild text only. Never overwrite the application document or infer styles.
export async function rebuildProofRtf(
  actual: string,
  report: string,
  hash: string,
  document: string,
  output: string,
  postScriptName: string,
  points: number,
) {
  if (!document) throw Error("Missing proof document");
  const { bytes, recheck } = await proofFromReport(
    actual,
    report,
    hash,
    document,
  );
  return await saveRtf(bytes, recheck, output, postScriptName, points);
}

// Publish only fully written bytes. Linking a sibling into place fails
// atomically if another process has already created the destination.
async function publishProofFile(
  bytes: Uint8Array,
  output: string,
  recheck: () => void,
) {
  const pending = Deno.makeTempFileSync({
    dir: output.slice(0, output.lastIndexOf("/") + 1) || ".",
    prefix: ".proof-",
  });
  try {
    Deno.writeFileSync(pending, bytes, { create: false });
    if (!equalBytes(bytes, Deno.readFileSync(pending))) {
      throw Error("Recovery readback failed");
    }
    recheck();
    Deno.linkSync(pending, output);
  } finally {
    Deno.removeSync(pending);
  }
  if (!equalBytes(bytes, Deno.readFileSync(output))) {
    throw Error("Recovery changed after publication");
  }
  return await digest(bytes);
}

function readProofInput(original: string) {
  const state = proofState(original);
  const bytes = Deno.readFileSync(original);
  function recheck() {
    verifyProofInput(original, state, bytes, "Proof input");
  }
  return { bytes, recheck };
}

export async function recoverProofRtf(
  document: string,
  postScriptName: string,
  points: number,
  originalHash: string,
  output: string,
) {
  const { bytes, recheck } = readProofInput(document);
  const original = readProofRtf(bytes, postScriptName, points);
  if (await digest(original) !== originalHash) {
    throw Error("Wrong proof original hash");
  }
  recheck();
  return await publishProofFile(original, output, recheck);
}

// Export only the supplied UTF-8 text. Native RTF or PDF readback can
// lose information, so it must never replace the authoritative source.
export async function writeProofRtf(
  original: string,
  output: string,
  postScriptName: string,
  points: number,
) {
  const { bytes, recheck } = readProofInput(original);
  return await saveRtf(bytes, recheck, output, postScriptName, points);
}

async function saveRtf(
  bytes: Uint8Array,
  recheck: () => void,
  output: string,
  postScriptName: string,
  points: number,
) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
    .decode(bytes);
  const rtf = new TextEncoder().encode(proofRtf(text, postScriptName, points));
  if (!equalBytes(readProofRtf(rtf, postScriptName, points), bytes)) {
    throw Error("Proof RTF round trip failed");
  }
  const originalHash = await digest(bytes);
  recheck();
  const documentHash = await publishProofFile(rtf, output, recheck);
  return { originalHash, documentHash };
}

// Keep the backing files open across the full font scan. Shared volumes
// may recycle an inode after the last handle closes. An open handle also
// prevents a replacement from reusing that inode during our checks.
// Always re-read by path before publication to catch renames and edits.
async function withPdfInputs<T>(paths: string[], run: () => Promise<T>) {
  const files: Deno.FsFile[] = [];
  try {
    for (const path of paths) {
      const initial = proofState(path);
      const file = Deno.openSync(path, { read: true });
      files.push(file);
      const opened = file.statSync();
      if (
        !opened.isFile || opened.dev !== initial.dev ||
        opened.ino !== initial.ino
      ) {
        throw Error("Proof input changed while opening");
      }
    }
    return await run();
  } finally {
    for (const file of files) file.close();
  }
}

// The selected face comes from the verified trial, including on restoration.
export async function processProofPdf(
  input: string,
  output: string,
  postScriptName: string,
  points: number,
  expectedOriginalHash?: string,
) {
  proofHeader(postScriptName, points);
  return await withPdfInputs([input], async () => {
    const { bytes, recheck } = readProofInput(input);
    return await saveOrRecoverPdf(
      bytes,
      recheck,
      output,
      postScriptName,
      points,
      expectedOriginalHash,
    );
  });
}

// A native extractor can collapse spaces or line endings. Only rebuild from
// a report tied to the original document and an independently retained digest.
export async function rebuildProofPdf(
  actual: string,
  report: string,
  hash: string,
  document: string,
  output: string,
  postScriptName: string,
  points: number,
) {
  if (!document) throw Error("Missing proof document");
  proofHeader(postScriptName, points);
  return await withPdfInputs([actual, report, document], async () => {
    const { bytes, recheck } = await proofFromReport(
      actual,
      report,
      hash,
      document,
    );
    return await saveOrRecoverPdf(
      bytes,
      recheck,
      output,
      postScriptName,
      points,
    );
  });
}

async function withProofFace(
  postScriptName: string,
  render: (face: Face) => Uint8Array,
) {
  const result = (await mapSources((face) => {
    const name = face.family.replaceAll(" ", "") + "-" +
      (face.weight === 800 ? "ExtraBold" : "Regular");
    if (name !== postScriptName) return;
    return render(face);
  })).find((item) => item !== undefined);
  if (!result) throw Error("Unknown PDF proof face");
  return result;
}

async function saveOrRecoverPdf(
  bytes: Uint8Array,
  recheck: () => void,
  output: string,
  postScriptName: string,
  points: number,
  expectedOriginalHash?: string,
) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const result = await withProofFace(postScriptName, (face) => {
    if (expectedOriginalHash !== undefined) {
      return readProofPdf(bytes, face, points);
    }
    const pdf = proofPdf(decoder.decode(bytes), face, points);
    if (!equalBytes(readProofPdf(pdf, face, points), bytes)) {
      throw Error("PDF proof round trip failed");
    }
    return pdf;
  });
  const restoring = expectedOriginalHash !== undefined;
  const originalHash = await digest(restoring ? result : bytes);
  if (restoring && expectedOriginalHash !== originalHash) {
    throw Error("Wrong proof original hash");
  }
  const documentHash = await digest(restoring ? bytes : result);
  await verifiedInputs();
  recheck();
  await publishProofFile(result, output, recheck);
  return { originalHash, documentHash };
}

// RTF proof only. Keep every UTF-16 unit explicit, including spaces and
// combining marks that AppKit may compose when exporting attributed text.
function proofHeader(postScriptName: string, points: number) {
  if (
    !/^Adlaire(?:(?:Sans|Round|Serif|Mono)-Regular|Display-ExtraBold)$/.test(
      postScriptName,
    ) ||
    ![12, 14, 16, 24, 48].includes(points)
  ) throw Error("Invalid proof font or size");
  return "{\\rtf1\\ansi\\uc0{\\fonttbl{\\f0\\fnil " + postScriptName +
    ";}}\\f0\\fs" + points * 2 + " ";
}

export function proofRtf(text: string, postScriptName: string, points: number) {
  if (/[\uD800-\uDFFF]/u.test(text)) throw Error("Invalid proof text");
  const header = proofHeader(postScriptName, points);
  let body = "";
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    body += "\\u" + (unit >= 32768 ? unit - 65536 : unit) + " ";
  }
  return header + body + "}";
}

// Only the exact subset emitted above is reversible. Do not interpret
// arbitrary RTF controls, discard a BOM or repair an isolated surrogate.
export function readProofRtf(
  bytes: Uint8Array,
  postScriptName: string,
  points: number,
) {
  const rtf = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    bytes,
  );
  const header = proofHeader(postScriptName, points);
  if (!rtf.startsWith(header) || !rtf.endsWith("}")) {
    throw Error("Invalid proof RTF header or end");
  }
  const token = /\\u(-?(?:0|[1-9]\d{0,4})) /y;
  let text = "";
  for (let i = header.length; i < rtf.length - 1;) {
    token.lastIndex = i;
    const match = token.exec(rtf);
    if (!match || match[1] === "-0") throw Error("Invalid proof RTF token");
    const value = Number(match[1]);
    if (value < -32768 || value > 32767) {
      throw Error("Invalid proof RTF number");
    }
    text += String.fromCharCode(value);
    i = token.lastIndex;
  }
  if (/[\uD800-\uDFFF]/u.test(text)) throw Error("Invalid proof RTF surrogate");
  return new TextEncoder().encode(text);
}

// Render only the supplied source. Handoff checks never parse or execute
// an untrusted document, or open an output for writing.
export async function checkProofPdf(
  original: string,
  document: string,
  postScriptName: string,
  points: number,
) {
  proofHeader(postScriptName, points);
  return await withPdfInputs(
    [original, document],
    () => checkHandoff(original, document, postScriptName, points, "PDF"),
  );
}

export async function checkProofRtf(
  original: string,
  document: string,
  postScriptName: string,
  points: number,
) {
  return await checkHandoff(original, document, postScriptName, points, "RTF");
}

async function checkHandoff(
  original: string,
  document: string,
  postScriptName: string,
  points: number,
  format: "RTF" | "PDF",
) {
  const { left, right, recheck } = readProofPair(original, document);
  const input = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
    .decode(left);
  const expected = format === "PDF"
    ? await withProofFace(
      postScriptName,
      (face) => proofPdf(input, face, points),
    )
    : new TextEncoder().encode(proofRtf(input, postScriptName, points));
  const matches = equalBytes(expected, right);
  const lines = [
    "# 校正用 " + format + " の受け渡し検査",
    "",
    "- 書体 " + postScriptName,
    "- サイズ " + points + " pt",
    "- 原文 SHA-256 " + await digest(left),
    "- 期待する " + format + " SHA-256 " + await digest(expected),
    "- 保存した " + format + " SHA-256 " + await digest(right),
    "- 照合 " + (matches ? "一致" : "不一致"),
  ];
  if (format === "PDF") await verifiedInputs();
  recheck();
  return { code: matches ? 0 : 1, text: lines.join("\n") + "\n" };
}

function equalBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function verifyCopy(copy: Uint8Array, original: Uint8Array, face: Face) {
  verifyFont(copy, face);
  if (!equalBytes(copy, original)) {
    throw Error("Font bytes changed: " + face.family);
  }
}

export async function generateTrial(out: string, audit = false) {
  assertReadable();
  if (!Deno.lstatSync(out).isDirectory || [...Deno.readDirSync(out)].length) {
    throw Error("Expected a new empty output directory");
  }
  // The caller only promotes the pending directory after all five pass.
  // Keep only the current face’s contours during generation and readback.
  const candidates = await mapSources((face) => {
    const filename = face.family.replaceAll(" ", "") + "-" + face.weight +
      ".ttf";
    const start = performance.now();
    const bytes = makeFont(face);
    const generated = performance.now();
    // The second build must match byte-for-byte. Decode the saved data once.
    if (!equalBytes(makeFont(face), bytes)) {
      throw Error("Non-reproducible font: " + face.family);
    }
    const path = out + "/" + filename;
    Deno.writeFileSync(path, bytes, { createNew: true });
    const written = performance.now();
    verifyCopy(Deno.readFileSync(path), bytes, face);
    const read = performance.now();
    let auditRecord: Promise<string> | undefined;
    if (audit) {
      const contacts = [
        "# " + face.family + " の接触検査",
        "",
        "| 符号位置 | 部分重複 | 端点接触 | 輪郭と線分（0始まり） |",
        "| --- | ---: | ---: | --- |",
      ];
      const rows = [
        "# " + face.family + " の輪郭検査",
        "",
        "| 符号位置 | 自己交差 | 重複線分 | 輪郭と線分（0始まり） |",
        "| --- | ---: | ---: | --- |",
      ];
      for (const glyph of face.glyphs) {
        const extra = outlineContacts(glyph.contours);
        if (extra.length) {
          const partial = extra.filter((v) => v.kind === "partial").length;
          const details = extra.map((v) =>
            (v.kind === "partial" ? "部分 " : "接触 ") + v.loop + "." + v.edge +
            " / " + v.otherLoop + "." + v.otherEdge
          );
          contacts.push(
            "| " +
              [
                scalar(glyph.code),
                partial,
                extra.length - partial,
                details.join("、"),
              ].join(" | ") + " |",
          );
        }
        const issues = outlineIssues(glyph.contours);
        if (!issues.length) continue;
        const crossings = issues.filter((v) => v.kind === "crossing").length;
        const positions = issues.map((v) =>
          (v.kind === "crossing" ? "交差 " : "重複 ") + v.loop + "." + v.edge +
          " / " + v.otherLoop + "." + v.otherEdge
        );
        rows.push(
          "| " + scalar(glyph.code) + " | " + crossings + " | " +
            (issues.length - crossings) + " | " + positions.join("、") + " |",
        );
      }
      const report = rows.join("\n") + "\n";
      const name = "/audit/" + filename + ".md";
      Deno.writeTextFileSync(name, report, { createNew: true });
      if (Deno.readTextFileSync(name) !== report) {
        throw Error("Audit readback failed");
      }
      const contactReport = contacts.join("\n") + "\n";
      const contactPath = "/audit/" + filename + ".contacts.md";
      Deno.writeTextFileSync(contactPath, contactReport, { createNew: true });
      if (Deno.readTextFileSync(contactPath) !== contactReport) {
        throw Error("Contact readback failed");
      }
      const stats = [
        filename,
        (generated - start).toFixed(3),
        (read - written).toFixed(3),
        rows.length - 4,
      ];
      auditRecord = Promise.all(
        [report, contactReport].map((text) =>
          digest(new TextEncoder().encode(text))
        ),
      )
        .then(([hash, contactHash]) =>
          [...stats, hash, contacts.length - 4, contactHash].join(" ")
        );
    }
    // Do not keep previously generated font buffers alive while building later faces.
    return { filename, bytes: bytes.length, hash: digest(bytes), auditRecord };
  });
  const hashes = await Promise.all(candidates.map(({ hash }) => hash));
  const { trialFonts } = JSON.parse(new TextDecoder().decode(contractBytes))
    .assetInventory.typography;
  if (
    !Array.isArray(trialFonts) || trialFonts.length !== candidates.length ||
    candidates.some(({ filename, bytes }, i) =>
      trialFonts[i]?.filename !== filename ||
      trialFonts[i].bytes !== bytes ||
      trialFonts[i].sha256 !== hashes[i]
    )
  ) throw Error("Trial fonts differ from the approved inventory");
  await verifiedInputs();
  // Catch changes to an earlier file while the remaining faces were built.
  for (const [i, { filename, bytes }] of candidates.entries()) {
    const path = out + "/" + filename;
    const info = Deno.lstatSync(path);
    if (
      !info.isFile || info.nlink !== 1 || info.size !== bytes ||
      await digest(Deno.readFileSync(path)) !== hashes[i]
    ) {
      throw Error("Font bytes changed: " + filename);
    }
  }
  if ([...Deno.readDirSync(out)].length !== candidates.length) {
    throw Error("Unexpected trial files");
  }
  assertReadable();
  if (audit) {
    const records = await Promise.all(
      candidates.map(({ auditRecord }) => auditRecord),
    );
    console.error("# 生成・読込時間と輪郭検査の照合値\n");
    for (const record of records) console.error("    " + record);
  }
  for (const [i, { filename, bytes }] of candidates.entries()) {
    console.log(filename, bytes, hashes[i]);
  }
}

if (
  import.meta.main &&
  ["--rebuild-proof-rtf", "--rebuild-proof-pdf"].includes(Deno.args[0])
) {
  const pdf = Deno.args[0] === "--rebuild-proof-pdf";
  const format = pdf ? "PDF" : "RTF";
  try {
    const [, actual, report, hash, document, output, name, size] = Deno.args;
    if (
      Deno.args.length !== 8 || !actual || !report || !document || !output ||
      !/^[0-9a-f]{64}$/.test(hash) || !/^[1-9][0-9]*$/.test(size)
    ) {
      throw Error(
        "Expected " + Deno.args[0] +
          " <readback> <report> <report SHA-256> <source document> <new file> <PostScript name> <pt>",
      );
    }
    const rebuild = pdf ? rebuildProofPdf : rebuildProofRtf;
    const result = await rebuild(
      actual,
      report,
      hash,
      document,
      output,
      name,
      Number(size),
    );
    console.log("# 比較報告から校正用 " + format + " を再構成\n");
    console.log("- 原文 SHA-256 " + result.originalHash);
    console.log("- 文書 SHA-256 " + result.documentHash);
  } catch (error) {
    console.error("- " + format + " 再構成不能 " + String(error));
    Deno.exitCode = 2;
  }
} else if (
  import.meta.main &&
  ["--write-proof-pdf", "--recover-proof-pdf"].includes(Deno.args[0])
) {
  try {
    const [, input, output, face, size, hash] = Deno.args;
    const restore = Deno.args[0] === "--recover-proof-pdf";
    if (
      Deno.args.length !== (restore ? 6 : 5) || !input || !output ||
      !/^[1-9][0-9]*$/.test(size) ||
      (restore && !/^[0-9a-f]{64}$/.test(hash))
    ) {
      throw Error(
        "Expected " + Deno.args[0] +
          " <input> <new file> <PostScript name> <pt>" +
          (restore ? " <original SHA-256>" : ""),
      );
    }
    const result = await processProofPdf(
      input,
      output,
      face,
      Number(size),
      hash,
    );
    console.log("# 校正用 PDF の" + (restore ? "復元" : "新規保存") + "\n");
    console.log("- 原文 SHA-256 " + result.originalHash);
    console.log("- 文書 SHA-256 " + result.documentHash);
  } catch (error) {
    console.error("- PDF 処理不能 " + String(error));
    Deno.exitCode = 2;
  }
} else if (
  import.meta.main &&
  ["--check-proof-rtf", "--write-proof-rtf", "--check-proof-pdf"].includes(
    Deno.args[0],
  )
) {
  const pdf = Deno.args[0] === "--check-proof-pdf";
  try {
    const [, original, document, name, size] = Deno.args;
    if (
      Deno.args.length !== 5 || !original || !document ||
      !/^[1-9][0-9]*$/.test(size)
    ) {
      throw Error(
        "Expected " + Deno.args[0] +
          " <original UTF-8> <proof." + (pdf ? "pdf" : "rtf") +
          "> <PostScript name> <pt>",
      );
    }
    if (Deno.args[0] === "--write-proof-rtf") {
      const { originalHash, documentHash } = await writeProofRtf(
        original,
        document,
        name,
        Number(size),
      );
      console.log("# 校正用 RTF の新規保存\n");
      console.log("- 書体 " + name + "\n- サイズ " + size + " pt");
      console.log("- 原文 SHA-256 " + originalHash);
      console.log("- 文書 SHA-256 " + documentHash);
    } else {
      const check = pdf ? checkProofPdf : checkProofRtf;
      const result = await check(
        original,
        document,
        name,
        Number(size),
      );
      console.log(result.text.trimEnd());
      Deno.exitCode = result.code;
    }
  } catch (error) {
    console.error("- " + (pdf ? "PDF" : "RTF") + " 処理不能 " + String(error));
    Deno.exitCode = 2;
  }
} else if (import.meta.main && Deno.args[0] === "--recover-proof-rtf") {
  try {
    const [, document, name, size, hash, output] = Deno.args;
    if (
      Deno.args.length !== 6 || !document || !output ||
      !/^[1-9][0-9]*$/.test(size)
    ) {
      throw Error(
        "Expected --recover-proof-rtf <proof.rtf> <PostScript name> <pt> <original SHA-256> <new file>",
      );
    }
    const restored = await recoverProofRtf(
      document,
      name,
      Number(size),
      hash,
      output,
    );
    console.log("- 復元した原文 SHA-256 " + restored);
  } catch (error) {
    console.error("- 復元不能 " + String(error));
    Deno.exitCode = 2;
  }
} else if (import.meta.main && Deno.args[0] === "--recover-proof") {
  try {
    const [, actual, report, hash, output, document] = Deno.args;
    if (
      ![5, 6].includes(Deno.args.length) || Deno.args.slice(1).some((p) => !p)
    ) {
      throw Error(
        "Expected --recover-proof <readback> <report> <SHA-256> <new file> [source document]",
      );
    }
    const restored = await recoverProofFile(
      actual,
      report,
      hash,
      output,
      document,
    );
    console.log("- 復元した原文 SHA-256 " + restored);
  } catch (error) {
    console.error("- 復元不能 " + String(error));
    Deno.exitCode = 2;
  }
} else if (import.meta.main && Deno.args[0] === "--compare-proof") {
  try {
    if (
      ![3, 4].includes(Deno.args.length) || Deno.args.slice(1).some((p) => !p)
    ) {
      throw Error(
        "Expected --compare-proof <original UTF-8> <readback UTF-8> [source document]",
      );
    }
    const report = await proofReport(Deno.args[1], Deno.args[2], Deno.args[3]);
    console.log(report.text.trimEnd());
    console.error("- 比較報告 SHA-256 " + report.sha256);
    Deno.exitCode = report.code;
  } catch (error) {
    console.error(
      "- 検査不能 " + (error instanceof Error ? error.message : String(error)),
    );
    Deno.exitCode = 2;
  }
} else if (import.meta.main) {
  if (Deno.args.length !== 1 || Deno.args[0] !== await digest(contractBytes)) {
    throw Error(
      "Run sh Tools/check/generate.sh --typography with the inspected contract",
    );
  }
  await generateTrial("/out", true);
}
