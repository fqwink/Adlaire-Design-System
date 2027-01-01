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
  if (lf(original) === lf(actual)) kind = "line-endings";
  else if (left === right) kind = "canonical";
  else if (compact(original) === compact(actual)) kind = "whitespace";
  else if (compact(left) === compact(right)) kind = "canonical-and-whitespace";
  return { first, lengths, kind };
}

// Offsets in the report count Unicode scalars. Align graphemes locally so a
// dropped space does not turn the rest of the document into substitutions.
export function proofDifferences(original: string, actual: string) {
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
  const inLeft = lookup(left), inRight = lookup(right);
  const space = (s: string) => /^[ \t\u3000]+$/.test(s);
  const newline = (s: string) => /^[\r\n]+$/.test(s);
  const differences = [];
  let i = 0, j = 0, from = 0, to = 0;
  while (i < left.length || j < right.length) {
    let a = left[i] ?? "", b = right[j] ?? "";
    if (a !== b) {
      if (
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
  const { dev, ino, size, mtime, ctime } = info;
  return { dev, ino, size, mtime, ctime, path: Deno.realPathSync(path) };
}

function compareInputs(original: string, actual: string) {
  const a = proofState(original), b = proofState(actual);
  if (
    (a.ino !== null && a.dev === b.dev && a.ino === b.ino) || a.path === b.path
  ) {
    throw Error("Expected two distinct proof files");
  }
  const left = Deno.readFileSync(original), right = Deno.readFileSync(actual);
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const result = compareProofText(decoder.decode(left), decoder.decode(right));
  function recheck() {
    if (
      left.length !== a.size || right.length !== b.size ||
      !equalBytes(left, Deno.readFileSync(original)) ||
      !equalBytes(right, Deno.readFileSync(actual)) ||
      JSON.stringify(a) !== JSON.stringify(proofState(original)) ||
      JSON.stringify(b) !== JSON.stringify(proofState(actual))
    ) {
      throw Error("Proof changed while reading");
    }
  }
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

export async function proofReport(
  original: string,
  actual: string,
  document?: string,
) {
  const initial = document ? proofState(document) : undefined;
  const source = document ? Deno.readFileSync(document) : undefined;
  if (initial && source) {
    for (const path of [original, actual]) {
      const input = proofState(path);
      if (
        input.path === initial.path ||
        (input.ino !== null && input.ino === initial.ino &&
          input.dev === initial.dev)
      ) {
        throw Error("Expected a separate source document");
      }
    }
    if (source.length === 0) throw Error("Empty source document");
  }
  const { left, right, result, recheck } = compareInputs(original, actual);
  const { first, lengths, kind } = result;
  const lines = [
    "# 原文比較",
    "",
    "- 原文 SHA-256 " + await digest(left),
    "- 読込 SHA-256 " + await digest(right),
    ...(source ? ["- 文書 SHA-256 " + await digest(source)] : []),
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
    const changes = proofDifferences(before, after);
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
  const text = lines.join("\n") + "\n";
  const sha256 = await digest(new TextEncoder().encode(text));
  if (
    document && initial && source && (initial.size !== source.length ||
      !equalBytes(source, Deno.readFileSync(document)) ||
      JSON.stringify(initial) !== JSON.stringify(proofState(document)))
  ) {
    throw Error("Document changed while reading");
  }
  recheck();
  return { text, sha256, code: first ? 1 : 0 };
}

// Recover from the saved Markdown and the exact extracted text, without
// requiring the original. The report digest must come from a separate record.
export async function recoverProof(
  actual: Uint8Array,
  report: Uint8Array,
  reportHash: string,
) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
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
  const original = replayProof(decoder.decode(actual), changes, true);
  const bytes = new TextEncoder().encode(original);
  if (await digest(bytes) !== expected) throw Error("Recovery mismatch");
  return bytes;
}

// RTF proof only. Keep every UTF-16 unit explicit, including spaces and
// combining marks that AppKit may compose when exporting attributed text.
export function proofRtf(text: string, postScriptName: string, points: number) {
  if (
    !/^Adlaire(?:(?:Sans|Round|Serif|Mono)-Regular|Display-ExtraBold)$/.test(
      postScriptName,
    ) ||
    ![12, 14, 16, 24, 48].includes(points)
  ) throw Error("Invalid proof font or size");
  let body = "";
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    body += "\\u" + (unit >= 32768 ? unit - 65536 : unit) + " ";
  }
  return "{\\rtf1\\ansi\\uc0{\\fonttbl{\\f0\\fnil " + postScriptName +
    ";}}\\f0\\fs" + points * 2 + " " + body + "}";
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

if (import.meta.main && Deno.args[0] === "--recover-proof") {
  try {
    const [, actual, report, hash, output] = Deno.args;
    if (Deno.args.length !== 5 || !output) {
      throw Error(
        "Expected --recover-proof <readback> <report> <SHA-256> <new file>",
      );
    }
    const bytes = await recoverProof(
      Deno.readFileSync(actual),
      Deno.readFileSync(report),
      hash,
    );
    Deno.writeFileSync(output, bytes, { createNew: true });
    if (!equalBytes(bytes, Deno.readFileSync(output))) {
      throw Error("Recovery readback failed");
    }
    console.log("- 復元した原文 SHA-256 " + await digest(bytes));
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
