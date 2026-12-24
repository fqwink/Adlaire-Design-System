import { assert, assertEquals, withGlobals } from "./assertions.ts";
import { generateTrial } from "../Typography/index.ts";
import {
  digest,
  parseSources,
  type Point,
  readSources,
} from "../Typography/source.ts";
import { makeFont } from "../Typography/truetype.ts";
import { verifyFont } from "../Typography/readback.ts";

function rejects(fn: () => void, expected: string) {
  try {
    fn();
  } catch (error) {
    if (error instanceof Error && error.message.includes(expected)) return;
    throw error;
  }
  throw Error("Expected rejection: " + expected);
}
function sourceData() {
  const text = Deno.readTextFileSync("Brand/adlaire-type-sources.json");
  const rows = Deno.readTextFileSync("Docs/Master_Spec").split("\n").filter(
    (r) => /^\| \d{3} \| U\+/.test(r),
  );
  return { text, rows };
}

function ledgerCodes() {
  return sourceData().rows.map((row) =>
    Number.parseInt(row.split("U+")[1], 16)
  );
}

Deno.test("Typography: five faces cover the ledger, specimen and supplement", async () => {
  const section = Deno.readTextFileSync("Docs/Master_Spec")
    .split("### 書体の共通試験文\n")[1].split("\n### ")[0];
  const lines = section.split("```text\n")[1].split("\n```")[0].split("\n");
  const extra = [...section.match(/補足の7文字「([^」]+)」/)![1]];
  assertEquals(lines.length, 14, "specimen lines");
  assertEquals(new Set(lines.join("")).size, 57, "specimen characters");
  assertEquals(extra.length, 7, "supplement");
  const codes = [...new Set(lines.join("") + extra.join(""))].sort();
  assertEquals(codes.length, 64, "64 distinct characters");
  const ledger = ledgerCodes();
  assertEquals(
    codes,
    ledger.slice(0, 64).map((c) => String.fromCodePoint(c)).sort(),
    "original specimen",
  );
  assertEquals(new Set(ledger).size, 737, "ledger");
  const sorted = ledger.sort((a, b) => a - b);
  const faces = await readSources();
  assertEquals(
    faces.map((f) => f.weight),
    [400, 400, 400, 400, 800],
    "weights",
  );
  assertEquals(faces.map((f) => f.family), [
    "Adlaire Sans",
    "Adlaire Round",
    "Adlaire Serif",
    "Adlaire Mono",
    "Adlaire Display",
  ], "family order");
  for (const face of faces) {
    assertEquals(
      face.glyphs.map((g) => g.code),
      sorted,
      "coverage",
    );
    assert(
      face.glyphs.every((g) =>
        g.advance > 0 &&
        ([32, 0x3000].includes(g.code) === (g.contours.length === 0))
      ),
      "only the two spaces can be empty",
    );
    const widths = new Map(
      face.glyphs.map((g) => [String.fromCodePoint(g.code), g.advance]),
    );
    const width = (s: string) =>
      [...s].reduce((sum, c) => sum + widths.get(c)!, 0);
    assertEquals(width("A　A") - width("AA"), 1440, "fullwidth space");
    assertEquals(
      [..."東京"].filter((c) => !widths.has(c)),
      ["東", "京"],
      "uncovered control",
    );
    assertEquals(
      width("Adlaire Group") - width("AdlaireGroup"),
      width(" "),
      "space advance",
    );
    for (const line of [...lines, ...extra]) {
      assert(width(line) > 0, "missing character " + line);
    }
    if (face.family === "Adlaire Mono") {
      assertEquals(width("A0"), width("Ａ"), "fullwidth Latin");
      assertEquals(width("A　A"), width("A  A"), "two spaces");
      for (const line of lines.slice(10, 12)) {
        const columns = [...line.matchAll(/\|/g)].map((bar) =>
          width(line.slice(0, bar.index)) / 720
        );
        assertEquals(columns, [0, 7, 14], line);
      }
    }
    const bytes = makeFont(face);
    verifyFont(bytes, face);
    const again = makeFont(face);
    assert(
      bytes.length === again.length && bytes.every((v, i) => v === again[i]),
      "reproducible TTF",
    );
  }
  const mono = faces[3].glyphs;
  assert(
    mono.every((g) => g.advance === (g.code < 128 ? 720 : 1440)),
    "mono widths",
  );
  const zero = faces[0].glyphs.find((g) => g.code === 48)!;
  assertEquals(zero.contours.length, 3, "Sans zero includes dot");
});

Deno.test("Typography: preserve outlines and advances decoded from all five 0.001 fonts", async () => {
  // SHA-256 of the eight {code,advance,contours} records in Unicode order.
  const hashes = [
    "0516f8537ca2e7baff08a43af86afe155c76cf2a84bf7dcafcc5ddef7ae94472",
    "e2b8f638af2299e262107ffd47f5f038378ee04f222dcdfa74a1f67979290e04",
    "99a385979c55adb3fd5543a956a16ed067eed874e61a1a6b43d1092a3be155b6",
    "f510057c9435028ab5e98f4bb2161195a4686af414023c6ec5861aed44f70ef4",
    "5c37c040bc2146fe695a66fb59fb37194726af3f07ddfad1fea87a88e5e9d265",
  ];
  for (const [i, face] of (await readSources()).entries()) {
    const pilot = face.glyphs.filter((g) =>
      "AGa01未来の".includes(String.fromCodePoint(g.code))
    );
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(pilot))),
      hashes[i],
      face.family,
    );
  }
});

Deno.test("Typography: preserve 160 records decoded from the five 0.002 fonts", async () => {
  // Unicode-ordered {code, advance, contours} including the space.
  const hashes = [
    "c540417a597e53c10fa968b23ca31b403f7647bcbffb37d227b86e9c323b2711",
    "18c2c48edacc90e02b170d10a084fbc91b7bbec1e3505539549e20e772c06aa0",
    "acc876494f8d3e8ab6b73bd2516b6bc001e0e9e9143eec0bc1e0b89a443bb1b2",
    "c8fced8287971cb7d99a9b911f370742e9a1f536afa4068657c8cef33b2ed0fd",
    "caea153e2daf15ccf39ca3f705527da6487d94b1dbda1adcc2d33e0243f821cd",
  ];
  for (const [i, face] of (await readSources()).entries()) {
    const previous = face.glyphs.filter((g) =>
      " 0126ADGIMORSadefilnoprsuyかたちの未来".includes(
        String.fromCodePoint(g.code),
      )
    );
    assertEquals(previous.length, 32, face.family);
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(previous))),
      hashes[i],
      face.family,
    );
  }
});

Deno.test("Typography: verify 0.003 and 0.004 baselines and only the nine 0.005 ring edits", async () => {
  const hashes = [
    "94c71b7a54761a3a0c7d5149c04852d5d4f6c5c96ab060f550c6c88f34bd5aff",
    "b2920ad4ad24d3c579a368378da52a377bac86b8dde579d19f0d2ffe44de0997",
    "11c4f6a7405e26b5697cf08d48477a2a29b820150101f3182dd6f62aa5fe66c4",
    "21b5666679fdef4fe11828da3e9cd12bd203274d2f817599f670ca4effce9b28",
    "d92dcf90ab6a29e5584a2110ba41f21f86c76eb6a1e3c05e1069c9d1566ad793",
  ];

  const previousHashes = [
    "791a37ca5651627175a664a2b80bffce1816597abb43ad98f8dc5ceab13a28ca",
    "53ecbaf1dbf13220e913911f9baa0dc60f752a3b9e9f9e98ba63e0ff03fcd62e",
    "aabfe755165050952b9eba6048b58110d8eec09402a13f50e2fc2dcea73c3b82",
    "0ce37ab5da5d37388f9abf3e9fc8b1f1441738701f7d726aca3221934651a54e",
    "92ac1a01f1ce8d2c6f28e5a0d3a72d0d2fbea38276c260639b8124515bfdd587",
  ];
  const adjustedHashes = [
    "f132c83a65bdb02e833f944e2b59b426a9f8e4c15d87e55596910a8be14b7613",
    "b0fab6f84fd6e0f7079b35f3b32cbf2330b2ee1c900fbdf24e480d068a39c9bd",
    "24f1a95ac2780196d51ccf4a6173e414f113c82ca1c13c4e148d0559fb7a5840",
    "336b0e43d556e164c80833cc6c7dcf6bb86ab76fea62feb4e26f92f993d64dc9",
    "9eec646d1cbaf452b8936237fba311820dc14b47cdeec3f1ac30d20f9b17b65e",
  ];
  // Before 0.005 the last part of パ was identical to that of ぱ.
  // Keep only the old full stop paths and stroke widths to reconstruct both
  // baselines, including every unchanged part and the original advances.
  const standardStop =
    "M39 86C39 93.73 32.73 100 25 100C17.27 100 11 93.73 11 86C11 78.27 17.27 72 25 72C32.73 72 39 78.27 39 86Z";
  const roundStop =
    "M39.63 86C39.63 93.73 33.55 100 26.05 100C18.55 100 12.47 93.73 12.47 86C12.47 78.27 18.55 72 26.05 72C33.55 72 39.63 78.27 39.63 86Z";
  const stopWidths = ["7", "7", "4.8", null, "11"];
  const { text, rows } = sourceData();
  const copy = JSON.parse(text);
  const current = await readSources();
  for (const [i, face] of current.entries()) {
    const additions = copy.faces[i].additions;
    const parts = (number: string) =>
      additions.find((g: { number: string }) => g.number === number).parts;
    const changed = face.glyphs.filter((g) =>
      g.code === 0x30d1 || (i !== 3 && g.code === 0x3002)
    );
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(changed))),
      adjustedHashes[i],
      "adjusted outlines " + face.family,
    );
    const mark = parts("043").at(-1);
    parts("049").splice(-1, 1, mark);
    if (stopWidths[i] !== null) {
      parts("064")[0] = {
        ...mark,
        d: i === 1 ? roundStop : standardStop,
        "stroke-width": stopWidths[i],
      };
    }
  }
  const codes = ledgerCodes();
  const baseline = parseSources(JSON.stringify(copy), rows);
  for (
    const [size, expected] of [[64, hashes], [513, previousHashes]] as const
  ) {
    const original = new Set(codes.slice(0, size));
    for (const [i, face] of baseline.entries()) {
      const subset = face.glyphs.filter((g) => original.has(g.code));
      assertEquals(subset.length, size, face.family);
      assertEquals(
        await digest(new TextEncoder().encode(JSON.stringify(subset))),
        expected[i],
        face.family + " original " + size,
      );
    }
  }
});

Deno.test("Typography: operations, headings, table cells and fullwidth forms", () => {
  const spec = Deno.readTextFileSync("Docs/Master_Spec");
  const block = (section: string) =>
    spec.split("### " + section + "\n")[1].split("```text\n")[1].split(
      "\n```",
    )[0];
  const terms = block("操作文言と記号の表示試験").split(/[ \n]/);
  const headings: string[] = [], cells: string[] = [];
  for (
    const name of [
      "Generic_Component_Catalog",
      "Admin_UI_Catalog",
      "WYSIWYG_Editor_UI_Catalog",
      "Editor_Master_Spec",
    ]
  ) {
    const doc = Deno.readTextFileSync("Docs/" + name).replace(
      /^```[^]*?^```[ \t]*$/gm,
      "",
    );
    for (const m of doc.matchAll(/^#{1,6} +(.+)$/gm)) headings.push(m[1]);
    if (name === "Editor_Master_Spec") continue;
    const table = doc.split("## 管理範囲\n")[1].split("\n## ")[0];
    for (const row of table.split("\n")) {
      if (row.startsWith("|") && !row.includes("---")) {
        cells.push(...row.slice(1, -1).split("|").map((s) => s.trim()));
      }
    }
  }
  const ledger = ledgerCodes().map((c) => String.fromCodePoint(c));
  const before = new Set(ledger.slice(0, 513));
  for (
    const [group, expected, prior] of [[terms, 53, 24], [headings, 72, 22], [
      cells,
      36,
      21,
    ]] as const
  ) {
    assertEquals(group.length, expected, "sample count");
    assertEquals(
      group.filter((t) => [...t].every((c) => before.has(c))).length,
      prior,
      "previous coverage",
    );
  }
  const fullwidth = Array.from(
    { length: 94 },
    (_, i) => String.fromCodePoint(0xff01 + i),
  );
  const symbols = block("追加224文字");
  assertEquals(new Set(symbols).size, 41, "symbols");
  const css = Deno.readTextFileSync("UI/content.css");
  const marker = css.match(
    /\.sidebar-links li::before\s*\{[^}]*content:\s*"\\([0-9a-f]+)"/i,
  );
  assert(marker, "sidebar marker missing");
  const added: string[] = [];
  for (
    const sample of [
      String.fromCodePoint(Number.parseInt(marker[1], 16)),
      terms.join(""),
      symbols,
      fullwidth.join(""),
      headings.join(""),
      cells.join(""),
    ]
  ) {
    const next = [...new Set(sample)].filter((c) => !before.has(c)).sort();
    for (const c of next) {
      before.add(c);
      added.push(c);
    }
  }
  assertEquals(added, ledger.slice(513), "new ledger order and provenance");
  assertEquals([ledger[526], ledger[535]], ["取", "消"], "cancel");
});

Deno.test("Typography: reject an extra outline on U+3000 and substituted drawings", () => {
  const { text, rows } = sourceData();
  const data = JSON.parse(text);
  const a = data.faces[0].additions;
  const space = a.find((g: { number: string }) => g.number === "509");
  space.parts = a[1].parts;
  rejects(() => parseSources(JSON.stringify(data), rows), "invalid parts");
  space.parts = [];
  space.advance = 720;
  rejects(() => parseSources(JSON.stringify(data), rows), "advance");
  space.advance = 1440;
  a.at(-1).parts = a.at(-2).parts;
  rejects(() => parseSources(JSON.stringify(data), rows), "duplicate outline");
});

Deno.test("Typography: validate source membership, empty spaces and rounded dots", () => {
  const { text, rows } = sourceData();
  const data = JSON.parse(text);
  const a = data.faces[0].additions;
  const check = (msg: string) =>
    rejects(() => parseSources(JSON.stringify(data), rows), msg);
  a[0].parts.push(a[1].parts[0]);
  check("invalid parts");
  a[0].parts.pop();
  a[0].advance = 0;
  check("advance");
  a[0].advance = 410;
  const parts = a[1].parts.splice(0);
  check("invalid parts");
  a[1].parts.push(...parts);
  a[1].source = "unknown";
  check("unexpected additions");
  delete a[1].source;
  a.push(a[1]);
  check("unexpected additions");
  a.pop();
  const second = a[2];
  a[2] = a[1];
  check("unexpected additions");
  a[2] = second;
  const sans = parseSources(JSON.stringify(data), rows)[0];
  const dot = sans.glyphs.find((g) => g.code === 105)!.contours;
  assert(
    ink(dot, 155, 915) && !ink(dot, 71, 999),
    "Sans i dot and rounded corner",
  );
  data.faces[0].glyphs.find((g: { id: string }) => g.id === "g0x105").parts[1]
    .rx = "22";
  check("invalid rounded rectangle");
});

Deno.test("Typography: prohibit missing ink and visible spaces in the TTF", async () => {
  const [face] = await readSources();
  const bytes = makeFont(face);
  const zero = face.glyphs.find((g) => g.code === 48)!;
  for (
    const space of face.glyphs.filter((g) => g.code === 32 || g.code === 0x3000)
  ) {
    space.contours = zero.contours;
    rejects(() => makeFont(face), "Invalid space");
    rejects(() => verifyFont(bytes, face), "space outline");
    space.contours = [];
  }
  zero.contours = [];
  rejects(() => makeFont(face), "Invalid space");
  rejects(() => verifyFont(bytes, face), "outline");
});

Deno.test("Typography: reject duplicate JSON keys, missing and misassigned sources", () => {
  const { text, rows } = sourceData();
  rejects(
    () => parseSources(text.replace("{", '{"version":1,'), rows),
    "Duplicate JSON key",
  );
  rejects(() => parseSources(text, rows.slice(1)), "ledger");
  rejects(() => parseSources(text, rows.slice(0, -1)), "737");
  rejects(
    () => parseSources(text.replace("g0x48", "g1x48"), rows),
    "unexpected drawing",
  );
  rejects(
    () =>
      parseSources(text.replace('"number": "006"', '"number": "007"'), rows),
    "unexpected drawing",
  );
  const data = JSON.parse(text);
  const last = data.faces[0].glyphs.pop();
  rejects(() => parseSources(JSON.stringify(data), rows), "incomplete pilot");
  const spare = JSON.parse(text);
  spare.faces[3].glyphs = spare.faces[3].glyphs.filter(
    (g: { id: string }) => g.id !== "g3x33",
  );
  rejects(() => parseSources(JSON.stringify(spare), rows), "incomplete pilot");
  const partial = JSON.parse(text);
  partial.faces[4].additions = partial.faces[4].additions.filter(
    (g: { id: string }) => g.id !== "g4x65509",
  );
  rejects(
    () => parseSources(JSON.stringify(partial), rows),
    "unexpected additions",
  );
  data.faces[0].glyphs.push(last, last);
  rejects(() => parseSources(JSON.stringify(data), rows), "unexpected drawing");
});

Deno.test("Typography: reject unsupported geometry and incorrect Mono metrics", () => {
  const { text, rows } = sourceData();
  rejects(
    () => parseSources(text.replace("M41 -2", "M41 @"), rows),
    "unsupported path",
  );
  const data = JSON.parse(text);
  data.faces[3].glyphs[0].advance++;
  rejects(() => parseSources(JSON.stringify(data), rows), "advance");
  data.faces[3].glyphs[0].advance--;
  data.faces[2].family = "Missing";
  rejects(() => parseSources(JSON.stringify(data), rows), "unexpected face");
});

// Count signed crossings so a counter cancels the outer loop, but overlapping
// strokes still have ink where they meet.
function ink(contours: Point[][], x: number, y: number) {
  let winding = 0;
  for (const loop of contours) {
    for (let i = 0; i < loop.length; i++) {
      const [a, b] = loop[i], [u, v] = loop[(i + 1) % loop.length];
      if ((b > y) !== (v > y) && a + (y - b) * (u - a) / (v - b) > x) {
        winding += b > y ? 1 : -1;
      }
    }
  }
  return winding !== 0;
}

Deno.test("Typography: counters and strokes survive conversion to closed outlines", async () => {
  for (const [index, face] of (await readSources()).entries()) {
    const glyph = (ch: string) =>
      face.glyphs.find((g) => g.code === ch.codePointAt(0))!;
    for (const c of ["A", "a", "0"] as const) {
      const { contours } = glyph(c);
      const x = ({
        A: [48, 49, 45, 36, 58],
        a: [34, 39, 35, 35, 44],
        "0": [41, 42, 42, 36, 46],
      })[c][index];
      assert(
        !ink(contours, x * 10, c === "A" ? 500 : c === "a" ? 210 : 680),
        "filled counter: " + face.family + " " + c,
      );
      if (c === "0") {
        assert(ink(contours, 115, 500), "missing stroke: " + face.family);
      }
    }
    // An intersecting centreline can fill both counters during expansion.
    const eight = glyph("8");
    const center = eight.advance / 2;
    assert(
      !ink(eight.contours, center, 730) &&
        ink(eight.contours, center, 520) &&
        !ink(eight.contours, center, 290),
      "digit eight counters and waist: " + face.family,
    );
    assertEquals(glyph("未").contours.length, 5, "未 strokes");
    assertEquals(glyph("来").contours.length, 7, "来 strokes");
    if (index < 2) {
      const x = index === 0 ? 400 : 410;
      const turn = glyph("ち").contours;
      assert(ink(turn, x, 400) && !ink(turn, x - 40, 360), "round join ち");
    }
    assert(
      ink(glyph("未").contours, 720, 560),
      "intersection 未 " + face.family,
    );
    assert(
      ink(glyph("来").contours, 720, 460),
      "intersection 来 " + face.family,
    );
  }
});

Deno.test("Typography: distinguish 未 and 末, voiced marks and hollow rings", async () => {
  for (const face of await readSources()) {
    const loops = (c: string) =>
      face.glyphs.find((g) => g.code === c.codePointAt(0))!.contours;
    const span = (loop: Point[]) => {
      const x = loop.map(([x]) => x);
      return Math.max(...x) - Math.min(...x);
    };
    for (const c of ["未", "末"]) {
      const [upper, lower] = loops(c);
      const difference = span(upper) - span(lower);
      assert(c === "未" ? difference < 0 : difference > 0, face.family + c);
    }
    for (const c of ["ぱ", "パ", "ぽ", "。", "○"]) {
      const contours = loops(c);
      const [first, second] = contours.slice(-2);
      const outer = span(first) > span(second) ? first : second;
      const xs = outer.map(([x]) => x), ys = outer.map(([, y]) => y);
      const x = (Math.max(...xs) + Math.min(...xs)) / 2;
      const y = (Math.max(...ys) + Math.min(...ys)) / 2;
      assert(
        !ink(contours, x, y) && ink(contours, Math.max(...xs) - 10, y),
        face.family + " ring " + c,
      );
    }
    for (const c of ["が", "ガ"]) {
      const [left, right] = loops(c).slice(-2);
      // The diagonal marks must have a clear gap along their normal.
      const edge = (loop: Point[]) => loop.map(([x, y]) => x + y);
      assert(
        Math.max(...edge(left)) < Math.min(...edge(right)),
        face.family + c,
      );
    }
  }
});

Deno.test("Typography: detect corrupted data and wrong character, outline, width or family", async () => {
  const faces = await readSources(), face = faces[0], bytes = makeFont(face);
  const broken = bytes.slice();
  broken[broken.length - 5] ^= 1;
  rejects(() => verifyFont(broken, face), "checksum");
  rejects(() => verifyFont(bytes.slice(0, 120), face), "directory");
  rejects(() => verifyFont(bytes, faces[1]), "family");
  const modified = structuredClone(face);
  modified.glyphs[0].code++;
  rejects(() => verifyFont(bytes, modified), "character");
  modified.glyphs[0].code--;
  modified.glyphs[0].advance++;
  rejects(() => verifyFont(bytes, modified), "advance");
  modified.glyphs[0].advance--;
  modified.glyphs[1].contours[0][0][0]++;
  rejects(() => verifyFont(bytes, modified), "outline");
});

Deno.test("Typography: reproduce a complete trial after editing a copy and restoring it", () => {
  const { text, rows } = sourceData();
  const before = parseSources(text, rows);
  const copy = JSON.parse(text);
  copy.faces[0].glyphs[0].parts[1].r = "7.5";
  const edit = parseSources(JSON.stringify(copy), rows);
  const editedBytes = makeFont(edit[0]);
  assert(
    makeFont(before[0]).some((b, i) => b !== editedBytes[i]),
    "no change after editing dot",
  );
  const restored = parseSources(text, rows);
  assertEquals(restored, before, "restore source geometry and membership");
  for (const [i, face] of restored.entries()) {
    verifyFont(makeFont(face), before[i]);
  }
});

Deno.test("Typography: an interrupted write cannot pass or replace a pending trial", async () => {
  const dir = await Deno.makeTempDir({ dir: "/tmp" });
  const write = Deno.writeFileSync;
  let writes = 0;
  const io = {
    ...Deno,
    writeFileSync(
      path: string,
      bytes: Uint8Array,
      options: Deno.WriteFileOptions,
    ) {
      if (++writes === 2) {
        write(path, bytes.subarray(0, 100), options);
        throw new Error("interrupted write");
      }
      write(path, bytes, options);
    },
  };
  try {
    let failure = "";
    try {
      await withGlobals({ Deno: io }, () => generateTrial(dir));
    } catch (error) {
      failure = (error as Error).message;
    }
    assertEquals(failure, "interrupted write", "propagate write error");
    const partial = dir + "/AdlaireRound-400.ttf";
    assertEquals(Deno.statSync(partial).size, 100, "short second file");
    let refused = false;
    try {
      await generateTrial(dir);
    } catch (error) {
      refused = String(error).includes("empty output directory");
    }
    assert(
      refused && Deno.statSync(partial).size === 100,
      "preserve pending trial",
    );
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("Typography: saved files round-trip, existing results cannot be replaced", async () => {
  const dir = await Deno.makeTempDir({ dir: "/tmp" });
  try {
    await generateTrial(dir);
    const files = [...Deno.readDirSync(dir)];
    assertEquals(files.length, 5, "five trial files");
    const originals = files.map((f) => Deno.readFileSync(dir + "/" + f.name));
    let refused = false;
    try {
      await generateTrial(dir);
    } catch (error) {
      refused = error instanceof Error &&
        error.message.includes("empty output directory");
    }
    assert(refused, "must not reuse output directory");
    for (const [i, file] of files.entries()) {
      const bytes = Deno.readFileSync(dir + "/" + file.name);
      assert(
        bytes.length === originals[i].length &&
          bytes.every((v, j) => v === originals[i][j]),
        "preserve trial",
      );
    }
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
