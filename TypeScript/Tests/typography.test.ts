import { assert, assertEquals, withGlobals } from "./assertions.ts";
import { contractBytes } from "../JavaScript/manifest.ts";
import {
  compareProofFiles,
  compareProofText,
  firstTextChange,
  generateTrial,
  proofDifferences,
  proofInputs,
  proofReport,
  proofRtf,
  recoverProof,
  replayProof,
} from "../Typography/index.ts";
import {
  affectedCodes,
  characterCount,
  compareGlyphChanges,
  digest,
  type Face,
  isMark,
  mapDrawings,
  mapSources,
  outline,
  parseSources,
  type Point,
  revision,
  unicodeRanges,
} from "../Typography/source.ts";
import { makeFont } from "../Typography/truetype.ts";
import {
  outlineContacts,
  outlineIssues,
  verifyFont,
  verifyMapping,
} from "../Typography/readback.ts";

function rejects(fn: () => void, expected: string) {
  try {
    fn();
  } catch (error) {
    if (error instanceof Error && error.message.includes(expected)) return;
    throw error;
  }
  throw Error("Expected rejection: " + expected);
}
function ledgerRows() {
  const rows = Deno.readTextFileSync("Docs/Master_Spec").split("\n").filter(
    (r) => /^\| \d+ \| U\+/.test(r),
  );
  return rows;
}
function sourceData() {
  return {
    text: Deno.readTextFileSync("Brand/adlaire-type-sources.json"),
    rows: ledgerRows(),
  };
}

// Revert only the final stroke of each calibrated drawing. The historical
// byte digest also checks every unlisted part, ID, order and advance.
function restore018(text: string) {
  const widths: Record<string, string> = {
    g0x817: "7.42",
    g0x7686: "7.42",
    g0x8213: "7.6",
    g0x12302: "4.22",
    g0x12303: "4.22",
    g0x65372: "8.5",
    g0x65392: "6.97",
    g1x95: "9.98",
    g1x817: "6.6",
    g1x7686: "6.6",
    g1x8213: "7.07",
    g1x12302: "4.32",
    g1x12303: "4.32",
    g1x20008: "8.17",
    g1x65372: "8.2",
    g1x65392: "6.72",
    g1x65414: "7.19",
    g2x45: "5.83",
    g2x95: "5.48",
    g2x817: "5.6",
    g2x7686: "5.6",
    g2x8213: "6.92",
    g2x12302: "3.36",
    g2x12303: "3.36",
    g2x12491: "4.59",
    g2x65372: "10.54",
    g2x65392: "3.76",
    g2x65414: "3.76",
    g3x45: "8.47",
    g3x95: "7.65",
    g3x817: "7.31",
    g3x7686: "7.31",
    g3x8211: "8.17",
    g3x8213: "9",
    g3x12302: "4.51",
    g3x12303: "4.51",
    g3x65372: "9.2",
    g3x65392: "7.54",
    g4x817: "8.2",
    g4x7686: "8.2",
  };
  const restored = text.replace(
    /"id": "(g[0-4]x\d+)",[^\]]+?\n {10}\]/g,
    (record, id: string) => {
      if (!Object.hasOwn(widths, id)) return record;
      const width = widths[id];
      delete widths[id];
      return record.replace(
        /"stroke-width": "[0-9.]+"(?=[^\n]*\n {10}\])/,
        '"stroke-width": "' + width + '"',
      ).replace("M60 -9 60 121", "M60 -11 60 121")
        .replace("M23 120L77 120", "M32 113L68 113")
        .replace("M9 120L63 120", "M16.2 115L55.8 115");
    },
  );
  assertEquals(Object.keys(widths), [], "all calibrated strokes found");
  return restored;
}

// Undo only the eleven approved edits, keeping all other source bytes intact
// for the historical snapshots, including the original JSON field order.
function restore017(text: string) {
  const radii = ["5.5", "5.68", "4.82", "5.42", "7.05"];
  const current = ["11.75", "11.5", "11", null, "11.75"];
  const changed: string[] = [];
  const restored = text.replace(
    /"id": "(g[0-4]x(?:803|7684)|g2x30446)",[^]*?\n {10}\]/g,
    (record, id: string) => {
      changed.push(id);
      if (id === "g2x30446") {
        const line = record.split("\n").at(-2)!;
        assert(line.includes('"stroke-width": "10.8"'), "inner strokes");
        return record.replace(
          '95.26"},\n' + line.split("M13.59")[0],
          "95.26",
        );
      }
      const i = Number(id[1]);
      if (i === 3) {
        return record.replace(
          '"kind": "rect", "x": "22.5", "y": "108.5", "width": "27", "height": "25", "rx": "9"',
          '"kind": "circle", "cx": "36", "cy": "111", "r": "5.42"',
        );
      }
      return record.replace(
        '"cy": "121", "r": "' + current[i] + '"',
        '"cy": "111", "r": "' + radii[i] + '"',
      );
    },
  );
  assertEquals(changed.length, 11, "0.018 edits");
  return restored;
}

function ledgerCodes() {
  return ledgerRows().map((row) => Number.parseInt(row.split("U+")[1], 16));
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
  assertEquals(new Set(ledger).size, characterCount, "ledger");
  const sorted = ledger.sort((a, b) => a - b);
  const faces = await mapSources((face) => {
    assertEquals(
      face.glyphs.map((g) => g.code),
      sorted,
      "coverage",
    );
    // Use detached copies for the two edits. A donor can affect U+0323,
    // but must never change the advance of an unrelated Latin A.
    const glyphs = face.glyphs.slice();
    const mark = sorted.indexOf(0x323), other = sorted.indexOf(0x41);
    glyphs[mark] = structuredClone(glyphs[mark]);
    glyphs[mark].contours[0][0][0]++;
    glyphs[other] = { ...glyphs[other], advance: glyphs[other].advance + 1 };
    const delta = compareGlyphChanges(face, { ...face, glyphs }, [0x1e04]);
    assertEquals(delta.changed, [0x41, 0x323], "full inventory changes");
    assertEquals(delta.unexpected, [0x41], "unrelated advance");
    assert(
      face.glyphs.every((g) =>
        (isMark(g.code) ? g.advance === 0 : g.advance > 0) &&
        ([32, 0x3000].includes(g.code) === (g.contours.length === 0))
      ),
      "only the two spaces can be empty",
    );
    const widths = new Map(
      face.glyphs.map((g) => [String.fromCodePoint(g.code), g.advance]),
    );
    const width = (s: string) =>
      [...s].reduce((sum, c) => sum + widths.get(c)!, 0);
    assertEquals(width("東京"), 2880, "previous negative control");
    assertEquals(width("A　A") - width("AA"), 1440, "fullwidth space");
    assertEquals(width("札幌"), 2880, "0.006 negative control");
    assertEquals(width("那覇"), 2880, "0.007 negative control");
    assertEquals(
      width("𠮷髙𠮟😀"),
      5760,
      "supplementary mapping and Japanese variants",
    );
    assert(!widths.has("한"), "unmapped Hangul");
    assertEquals(
      unicodeRanges(face.glyphs),
      [0xa000004f, 0x0a47e4fa, 16, 0],
      "OS/2 coverage",
    );
    assert(!widths.has("\u{10ffff}"), "unmapped non-character");
    assertEquals(
      width("Adlaire Group") - width("AdlaireGroup"),
      width(" "),
      "space advance",
    );
    for (const line of [...lines, ...extra]) {
      assert(width(line) > 0, "missing character " + line);
    }
    if (face.family === "Adlaire Mono") {
      const mono = face.glyphs;
      assert(
        mono.every((g) =>
          g.advance ===
            (isMark(g.code)
              ? 0
              : /^[\x20-\x7e\uff61-\uff9f\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff]$/u
                  .test(String.fromCodePoint(g.code))
              ? 720
              : 1440)
        ),
        "mono widths",
      );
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
    verifyFixedFields(bytes, face);
    const again = makeFont(face);
    assert(
      bytes.length === again.length && bytes.every((v, i) => v === again[i]),
      "reproducible TTF",
    );
    if (face.family === "Adlaire Sans") {
      const zero = face.glyphs.find((g) => g.code === 48)!;
      assertEquals(zero.contours.length, 3, "Sans zero includes dot");
    }
    return { family: face.family, weight: face.weight };
  });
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
  const records = await mapSources((face) => {
    const pilot = face.glyphs.filter((g) =>
      "AGa01未来の".includes(String.fromCodePoint(g.code))
    );
    return { family: face.family, pilot };
  });
  for (const [i, { family, pilot }] of records.entries()) {
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(pilot))),
      hashes[i],
      family,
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
  const records = await mapSources((face) => {
    const previous = face.glyphs.filter((g) =>
      " 0126ADGIMORSadefilnoprsuyかたちの未来".includes(
        String.fromCodePoint(g.code),
      )
    );
    assertEquals(previous.length, 32, face.family);
    return { family: face.family, previous };
  });
  for (const [i, { family, previous }] of records.entries()) {
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(previous))),
      hashes[i],
      family,
    );
  }
});

const voiced =
  "がぎぐげござじずぜぞだぢづでどばびぶべぼゔガギグゲゴザジズゼゾダヂヅデドバビブベボヴヷヸヹヺ";
const previousMarks = [[{
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "round",
  "stroke-width": "7",
  "d": "M82 -5L92 9M101 -9L111 5",
}, {
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "round",
  "stroke-width": "6.96",
  "d": "M82 -4L93 10M103 -8L114 6",
}], [{
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "stroke-width": "7",
  "d": "M82 -5L92 9M101 -9L111 5",
}, {
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "stroke-width": "6.84",
  "d": "M81.34 -4L92.01 10M101.71 -8L112.38 6",
}], [{
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "round",
  "stroke-width": "6.5",
  "d": "M82 -5L92 9M101 -9L111 5",
}, {
  "kind": "path",
  "fill": "currentColor",
  "fill-rule": "evenodd",
  "d":
    "M82 -4Q101 3 97 11Q94 16 90 9Q88 2 81 -2ZM99 -9Q118 -2 114 6Q111 11 107 4Q105 -3 98 -7Z",
}], [{
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "round",
  "stroke-width": "8",
  "d": "M94 -5L104 9M113 -9L123 5",
}, {
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "miter",
  "stroke-width": "7.92",
  "d": "M97.08 -7.78L109.62 7.2M121.02 -12.06L133.56 2.92",
}], [{
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "round",
  "stroke-width": "10",
  "d": "M82 -5L92 9M101 -9L111 5",
}, {
  "kind": "path",
  "fill": "none",
  "stroke": "currentColor",
  "stroke-linecap": "butt",
  "stroke-linejoin": "round",
  "stroke-width": "9.73",
  "d": "M82 -4L93 10M103 -8L114 6",
}]];
const calibratedKana = "ぱぴぷぺぽピプペポ";

// Restore only the last part of the nine kana to check 0.005 and earlier
// decoded outlines. The body of each kana and all advances stay under test.
function restorePreviousRings(
  index: number,
  parts: (n: string) => Array<Record<string, string>>,
) {
  const mark = (d: string, width: string) => ({
    kind: "path",
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "butt",
    "stroke-linejoin": "round",
    "stroke-width": width,
    d,
  });
  const pa = [
    "M114 2.7C114 9.33 108.63 14.7 102 14.7C95.37 14.7 90 9.33 90 2.7C90 -3.93 95.37 -9.3 102 -9.3C108.63 -9.3 114 -3.93 114 2.7Z",
    "M112.38 2.7C112.38 9.33 107.17 14.7 100.74 14.7C94.31 14.7 89.1 9.33 89.1 2.7C89.1 -3.93 94.31 -9.3 100.74 -9.3C107.17 -9.3 112.38 -3.93 112.38 2.7Z",
    "M133.56 0.78C133.56 7.87 127.44 13.62 119.88 13.62C112.32 13.62 106.2 7.87 106.2 0.78C106.2 -6.31 112.32 -12.06 119.88 -12.06C127.44 -12.06 133.56 -6.31 133.56 0.78Z",
  ];
  parts("043").splice(
    -1,
    1,
    mark(pa[[0, 1, 0, 2, 0][index]], ["6", "6", "4.4", "6.8", "8.5"][index]),
  );
  const shared = mark(
    index === 3
      ? "M123 2C123 7.52 118.52 12 113 12C107.48 12 103 7.52 103 2C103 -3.52 107.48 -8 113 -8C118.52 -8 123 -3.52 123 2Z"
      : "M111 2C111 7.52 106.52 12 101 12C95.48 12 91 7.52 91 2C91 -3.52 95.48 -8 101 -8C106.52 -8 111 -3.52 111 2Z",
    ["5.6", "6", "4.5", "6.2", "7"][index],
  );
  for (const n of ["168", "171", "174", "177", "248", "251", "254", "257"]) {
    parts(n).splice(-1, 1, shared);
  }
}

Deno.test("Typography: preserve every 0.005 record except 45 handakuten and verify earlier baselines", async () => {
  const original737 = [
    "c584ee43e3d93f857b44555466cbc0965a67968f463574ee858d79fe5a75849c",
    "29b226426d662880deb5a59c3f85dd16c665f35a4ef6b98ea8419017b8197018",
    "efc4a0dc3d9fe00b5f29561ab8da6b4663f7bc0d03033acc74cfa0767f3b62dc",
    "05d739b25734bccce15b9a9c65db35b5be164763c42e2702d9707581523dd776",
    "f6ffd0e257843948c83d57169226e3d0327e52e7e62dbd63da4c62726ff91b2a",
  ];
  const calibrated = [
    "c87e6bae538fdb5f6c5aa6f96c367af37f0df48a13b4d1b9404e8e55b05e6041",
    "948d9859d4a94ee4deb1f378c6acba4d00fc7eefa569e697a383b47277291a84",
    "c8da2dc8c84e90a3c96980c75bfeba2f496b9ce14139cbbb03f26c1797e58399",
    "35d8eb82be7c99e06fe62077403b28c3db87245e01c7f8fea2ce19c16ae67871",
    "f39bb148ba21ee03386a73cd47528f788fe851d03f40b2d404337baca514d610",
  ];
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
  const copy = JSON.parse(restore017(restore018(text)));
  const codes = ledgerCodes();
  const base006 = new Set(codes.slice(0, 1000));
  const before = new Set(codes.slice(0, 737));
  const subsetOf = (face: Face) => ({
    ...face,
    glyphs: face.glyphs.filter((g) => base006.has(g.code)),
  });
  const readBaseline = () => mapDrawings(JSON.stringify(copy), rows, subsetOf);
  const atNumber = (i: number) => (number: string) =>
    copy.faces[i].additions.find((g: { number: string }) => g.number === number)
      .parts;
  // Undo 0.015 edits in the first thousand entries before comparing older outlines.
  Object.assign(atNumber(0)("583")[0], {
    "d": "M51.16 0H68.84L65.72 71H54.28Z",
  });
  Object.assign(atNumber(0)("583")[1], { "d": "M51.16 84H68.84V100H51.16Z" });
  Object.assign(atNumber(0)("654")[0], { "d": "M52.72 28H67.28V100H52.72Z" });
  Object.assign(atNumber(0)("654")[1], {
    "x": "51.16",
    "width": "17.68",
    "height": "17",
  });
  Object.assign(atNumber(0)("590")[1], { "d": "M20 50H100M20 73H100" });
  Object.assign(atNumber(1)("560")[0], {
    "d": "M13.54 3.54H106.46V96.46H13.54Z",
  });
  Object.assign(atNumber(1)("583")[0], { "d": "M60 6V66" });
  Object.assign(atNumber(1)("583")[1], { "cy": "93", "r": "8.32" });
  Object.assign(atNumber(1)("585")[0], { "d": "M16 50H104M60 6V94" });
  Object.assign(atNumber(2)("561")[0], {
    "stroke-width": "7",
    "d": "M17 7H103V93H17Z",
  });
  Object.assign(atNumber(3)("561")[0], { "d": "M29 7H115V93H29Z" });
  Object.assign(atNumber(4)("560")[0], {
    "d": "M11.24 1.24H108.76V98.76H11.24Z",
  });
  Object.assign(atNumber(4)("561")[0], {
    "stroke-width": "14",
    "d": "M17 7H103V93H17Z",
  });
  Object.assign(atNumber(4)("585")[0], { "d": "M16 50H104M60 6V94" });
  Object.assign(atNumber(4)("590")[1], { "d": "M20 50H100M20 73H100" });
  // Recreate the earlier kana on the copy only. The live paths, including
  // the fullwidth minus restored below, are covered by the 0.014 roster.
  const kana013 = [[
    "M8.64 57 41.81 21Q48.23 15 54.65 23Q83.54 53 111.36 75",
    "M10.86 64.88 38.72 34.64Q44.11 29.6 49.51 36.32Q73.77 61.52 97.14 80",
    "M12.92 52 108.15 48",
  ], [
    "M10.27 57 42.39 21Q48.6 15 54.82 23Q82.79 53 109.73 75",
    "M12.23 64.88 39.21 34.64Q44.43 29.6 49.65 36.32Q73.15 61.52 95.77 80",
    "M14.42 52 106.62 48",
  ], [
    "M9.31 57 42.05 21Q48.38 15 54.72 23Q83.23 53 110.69 75",
    "M11.42 64.88 38.92 34.64Q44.24 29.6 49.56 36.32Q73.51 61.52 96.58 80",
    "M13.54 52 107.52 48",
  ], [
    "M13.92 57.56 51.43 18.68Q58.69 12.2 65.95 20.84Q98.62 53.24 130.08 77",
    "M17.21 65.35 48.72 32.69Q54.82 27.25 60.92 34.51Q88.36 61.72 114.79 81.68",
    "M18.76 52.16 126.45 47.84",
  ], [
    "M11.28 57 42.75 21Q48.84 15 54.92 23Q82.33 53 108.72 75",
    "M13.08 64.88 39.51 34.64Q44.62 29.6 49.74 36.32Q72.76 61.52 94.92 80",
    "M15.34 45.18L105.67 41.18V48L98.85 54.82L15.34 58.82Z",
  ]];
  for (const [i, [he, marked, long]] of kana013.entries()) {
    const parts = atNumber(i);
    parts("252")[0].d = he;
    parts("253")[0].d = parts("254")[0].d = marked;
    parts("287")[0].d = long;
    if (i === 2) parts("287")[0]["stroke-width"] = "4.59";
  }
  const current = readBaseline();
  for (const [i, face] of current.entries()) {
    const adjusted = face.glyphs.filter((g) =>
      calibratedKana.includes(String.fromCodePoint(g.code))
    );
    assertEquals(adjusted.length, 9, face.family);
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(adjusted))),
      calibrated[i],
      face.family + " calibrated kana",
    );
    // Reverse the only 0.013 adjustments in the first thousand records
    // before checking the previously frozen 0.001–0.006 outlines.
    atNumber(i)("513")[0].d = i === 3 ? "M72 -7.24 72 107.24" : "M60 -3 60 103";
    atNumber(i)("586")[0].d = i === 3 ? "M32 52H112" : "M20 52H100";
    if (i === 2) atNumber(i)("505")[0]["stroke-width"] = "4.59";
    for (const c of voiced) {
      const number = String(codes.indexOf(c.codePointAt(0)!) + 1).padStart(
        3,
        "0",
      );
      const parts = atNumber(i)(number);
      parts.splice(-1, 1, previousMarks[i]["がガ".includes(c) ? 1 : 0]);
    }
    // The historic subsets predate standalone marks. Keep the two dependent
    // records on this copy consistent when reverting their donor drawings.
    atNumber(i)("10018")[0] = atNumber(i)("039").at(-1);
  }
  const hashes006 = [
    "b22cbbc18a5a82e76a8c1329b86514ad1cbffba5af985313674eceea9050b482",
    "66450ba6bd84877e1652eef302ae024b9d49e626de46cf9d6378bd8558cca7ba",
    "a85da632e1e00f5e38f4b5612150440bb828c5ed12d91f4778c412a54b3912df",
    "ca5763690018011189860987f251af6e3170a7d341531413d3c8b7ce55df2c76",
    "25d499a0a65dd9747374e6d727ce7ed7b585184ef821c1c1a460fdc65c7a1b41",
  ];
  for (const [i, face] of readBaseline().entries()) {
    const old = face.glyphs.filter((g) => base006.has(g.code));
    assertEquals(old.length, 1000, face.family);
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(old))),
      hashes006[i],
      face.family + " 0.006",
    );
    restorePreviousRings(i, atNumber(i));
  }
  for (const [i, face] of readBaseline().entries()) {
    const old = face.glyphs.filter((g) => before.has(g.code));
    assertEquals(old.length, 737, face.family);
    assertEquals(
      await digest(new TextEncoder().encode(JSON.stringify(old))),
      original737[i],
      face.family + " 0.005",
    );
  }
  for (const [i, face] of current.entries()) {
    const parts = atNumber(i);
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
    parts("10019")[0] = mark;
    if (stopWidths[i] !== null) {
      parts("064")[0] = {
        ...mark,
        d: i === 1 ? roundStop : standardStop,
        "stroke-width": stopWidths[i],
      };
    }
  }
  const baseline = readBaseline();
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
  assertEquals(
    added,
    ledger.slice(513, 737),
    "new ledger order and provenance",
  );
  assertEquals([ledger[526], ledger[535]], ["取", "消"], "cancel");
});

Deno.test("Typography: 263 additions match the five UI documents, calendar and payment terms", () => {
  const ledger = ledgerCodes().map((c) => String.fromCodePoint(c));
  const docs = [
    "Generic_Component_Catalog",
    "Admin_UI_Catalog",
    "WYSIWYG_Editor_UI_Catalog",
    "Component_Contract_Matrix",
    "Icon_Set_Catalog",
  ].flatMap((name) =>
    Deno.readTextFileSync("Docs/" + name).split(/\r?\n/).filter((s) => s.trim())
  );
  const terms = Deno.readTextFileSync("Docs/Master_Spec").split(
    "### 追加263文字\n",
  )[1].split("```text\n")[1].split("\n```")[0].split("\n").map((line) =>
    line.split(" ")
  );
  assertEquals(terms.length, 2, "term lists");
  const previous = new Set(ledger.slice(0, 737));
  const seen = new Set(previous);
  for (
    const [group, size, prior, extra] of [[docs, 1508, 1223, 235], [
      terms[0],
      42,
      7,
      13,
    ], [terms[1], 15, 2, 15]] as const
  ) {
    assertEquals(group.length, size, "sample count");
    assertEquals(
      group.filter((line) => [...line].every((c) => previous.has(c))).length,
      prior,
      "previous coverage",
    );
    const newChars = [...new Set(group.join(""))].filter((c) => !seen.has(c))
      .sort();
    assertEquals(newChars.length, extra, "new kanji count");
    assertEquals(
      newChars,
      ledger.slice(seen.size, seen.size + extra),
      "ledger order",
    );
    for (const c of newChars) seen.add(c);
  }
  assertEquals([...seen], ledger.slice(0, 1000), "coverage");
  assertEquals([ledger[744], ledger[850], ledger[998], ledger[999]], [
    "京",
    "東",
    "税",
    "額",
  ], "boundaries");
  for (
    const sample of [
      "2026年12月24日（木曜日）",
      "午前9時30分",
      "税込合計1,200円",
    ]
  ) assert([...sample].every((c) => seen.has(c)), sample);
});

Deno.test("Typography: reject gaps, swaps and noncanonical numbering at the four- and five-digit boundaries", () => {
  const { text, rows } = sourceData();
  for (
    const [at, id] of [
      [0, "1"],
      [0, "0001"],
      [998, "1000"],
      [999, "999"],
      [
        999,
        "01000",
      ],
      [999, "1001"],
      [9998, "9998"],
      [9998, "09999"],
      [9999, "9999"],
      [9999, "010000"],
    ] as const
  ) {
    const invalid = [...rows];
    invalid[at] = invalid[at].replace(/^\| \d+ /, "| " + id + " ");
    rejects(() => parseSources(text, invalid), "ledger row");
  }
  for (const code of ["D800", "DFFF", "110000", "01F600", "1f600"]) {
    const invalid = [...rows];
    invalid[1999] = invalid[1999].replace("1F600", code);
    rejects(() => parseSources(text, invalid), "ledger row 2000");
  }
  const reversed = [...rows];
  reversed.splice(
    998,
    2,
    rows[999].replace("| 1000 |", "| 999 |"),
    rows[998].replace("| 999 |", "| 1000 |"),
  );
  rejects(() => parseSources(text, reversed), "ledger boundary");
  rejects(() => parseSources(text, [...rows, rows[999]]), "ledger row");
  rejects(
    () =>
      parseSources(
        text.replace('"version": ' + revision, '"version": 5'),
        rows,
      ),
    "source version",
  );
});

Deno.test("Typography: preserve ledger notation and close each subpath once", () => {
  const { text, rows } = sourceData();
  for (
    const [index, from, to] of [
      [11, "`A`", "[A]"],
      [34, "&#124;", "&#0x7c;"],
      [34, "&#124;", "&#124!"],
      [5, "ABCDE", "EDCBA"],
      [0, "― |", "― | extra |"],
      [0, "半角空白", "` `"],
      [508, "全角空白", "`　`"],
    ] as const
  ) {
    const copy = rows.slice();
    copy[index] = rows[index].replace(from, to);
    assert(copy[index] !== rows[index], "ledger fixture");
    rejects(() => parseSources(text, copy), "ledger row");
  }
  const fill = { kind: "path", fill: "currentColor", "fill-rule": "evenodd" };
  const d = "M1 1L10 5V12Z";
  for (const suffix of [" Z", "L3 2", "h2", "4"]) {
    rejects(() => outline({ ...fill, d: d + suffix }), "missing move");
  }
  rejects(
    () => outline({ ...fill, d: "M0\u00a01L3 1L6 5Z" }),
    "unsupported path",
  );
  assertEquals(
    outline({ ...fill, d: d + " M20 0h4v2Z" }).length,
    2,
    "new move",
  );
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
  const [dot] = mapDrawings(
    JSON.stringify(data),
    rows,
    (face) => face.glyphs.find((g) => g.code === 105)!.contours,
  );
  assert(
    ink(dot, 155, 915) && !ink(dot, 71, 999),
    "Sans i dot and rounded corner",
  );
  data.faces[0].glyphs.find((g: { id: string }) => g.id === "g0x105").parts[1]
    .rx = "22";
  check("invalid rounded rectangle");
});

Deno.test("Typography: reject unrepresentable paint, geometry and coercible values", () => {
  const fill = {
    kind: "path",
    fill: "currentColor",
    "fill-rule": "evenodd",
    d: "M0 0L1 1H0Z",
  };
  const line = {
    kind: "path",
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "butt",
    "stroke-linejoin": "miter",
    "stroke-width": "1",
    d: "M0 0L1 1",
  };
  const dot = {
    kind: "circle",
    cx: "2",
    cy: "-0.25",
    r: "1",
    fill: "currentColor",
  };
  const rect = {
    kind: "rect",
    x: "1",
    y: "0",
    width: "2",
    height: "3",
    rx: "1",
    fill: "currentColor",
  };
  for (const part of [fill, line, dot, rect]) {
    assert(outline(part).length > 0, part.kind);
    for (const key of Object.keys(part)) {
      const copy: Record<string, string> = { ...part };
      delete copy[key];
      rejects(() => outline(copy), "[Typography]");
    }
    for (const key of ["opacity", "transform", "unknown"]) {
      rejects(() => outline({ ...part, [key]: "0" }), "[Typography]");
    }
    rejects(() => outline({ ...part, fill: "transparent" }), "[Typography]");
  }
  for (
    const value of [
      null,
      true,
      1,
      [],
      {},
      "",
      " 0",
      "0x10",
      "1e2",
      "9".repeat(400),
    ]
  ) {
    for (
      const copy of [
        { ...dot, cy: value },
        { ...rect, x: value },
        { ...line, "stroke-width": value },
      ]
    ) {
      rejects(() => outline(copy), "decimal string");
    }
  }
  for (const key of ["stroke", "stroke-linecap", "stroke-linejoin"]) {
    rejects(() => outline({ ...line, [key]: "invalid" }), "stroke style");
  }
  rejects(() => outline({ ...fill, fill: "none" }), "closed fill");
  rejects(() => outline({ ...line, "stroke-width": "0" }), "stroke style");
  rejects(() => outline({ ...dot, r: "-1" }), "arc radius");
});

Deno.test("Typography: reject extra metadata at every drawing level", () => {
  const { text, rows } = sourceData();
  const data = JSON.parse(text);
  const face = data.faces[0];
  for (
    const [item, reason] of [
      [data, "source version"],
      [face, "unexpected face"],
      [face.glyphs[0], "unexpected drawing"],
      [face.additions[0], "unexpected additions"],
    ]
  ) {
    item.unknown = true;
    rejects(() => parseSources(JSON.stringify(data), rows), reason);
    delete item.unknown;
  }
});

Deno.test("Typography: prohibit missing ink and visible spaces in the TTF", async () => {
  const [face] = await mapSources((face, i) => i === 0 ? face : null);
  assert(face, "Sans");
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
  rejects(() => parseSources(text, rows.slice(0, -1)), "ledger characters");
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
  data.faces[0].glyphs.push(last);
  const original = data.faces[3].glyphs;
  data.faces[3].glyphs = data.faces[3].glyphs.filter(
    (g: { id: string }) => g.id !== "g3x33",
  );
  rejects(() => parseSources(JSON.stringify(data), rows), "incomplete pilot");
  data.faces[3].glyphs = original;
  data.faces[4].additions = data.faces[4].additions.filter(
    (g: { id: string }) => g.id !== "g4x65509",
  );
  rejects(
    () => parseSources(JSON.stringify(data), rows),
    "unexpected additions",
  );
  data.faces[0].glyphs.push(last);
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
  await mapSources((face, index) => {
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
  });
});

Deno.test("Typography: distinguish 未 and 末, voiced marks and hollow rings", async () => {
  await mapSources((face) => {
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
    for (const c of [...calibratedKana, "パ", "。", "○"]) {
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
    for (const c of voiced) {
      const [left, right] = loops(c).slice(-2);
      // The diagonal marks must have a clear gap along their normal.
      const edge = (loop: Point[]) => loop.map(([x, y]) => x + y);
      assert(
        Math.max(...edge(left)) < Math.min(...edge(right)),
        face.family + c,
      );
    }
  });
});

Deno.test("Typography: protect 0.013 mark sizes and distinguish lookalikes", async () => {
  await mapSources((face) => {
    const glyphs = new Map(
      face.glyphs.map((g) => [String.fromCodePoint(g.code), g]),
    );
    const bounds = (c: string) => {
      const points = glyphs.get(c)!.contours.flat();
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
      return {
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
    };
    assert(
      bounds("·").height >= 138 && bounds("·").width >= 140 &&
        ink(glyphs.get("·")!.contours, 720, 390),
      face.family + " middle dot",
    );
    assert(
      bounds("−").height >= 75 && bounds("–").width < bounds("−").width &&
        bounds("−").width < bounds("－").width,
      face.family + " horizontal marks",
    );
    assert(
      bounds("｜").height > bounds("丨").height + 180,
      face.family + " vertical bar",
    );
    const dot = glyphs.get("\u0323")!;
    const donor = glyphs.get("Ḅ")!;
    assertEquals(dot.advance, 0, "dot below has no advance");
    assertEquals(
      dot.contours[0].map(([x, y]) => [x + donor.advance, y]),
      donor.contours.at(-1),
      "same dot on donor",
    );
    assert(
      bounds("\u0323").height >= 216 &&
        dot.contours[0].every(([, y]) => y >= -340 && y < -80),
      face.family + " visible dot below",
    );
    if (face.family === "Adlaire Serif") {
      for (const y of [346, 654]) {
        for (const dy of [-50, 50]) {
          assert(
            ink(glyphs.get("目")!.contours, 720, y + dy) &&
              !ink(glyphs.get("口")!.contours, 720, y + dy),
            "distinct inner strokes",
          );
        }
      }
    }
    for (const [u, v] of ["へヘ", "べベ", "ぺペ", "一ー"]) {
      assert(
        JSON.stringify(glyphs.get(u)!.contours) !==
          JSON.stringify(glyphs.get(v)!.contours),
        face.family + " " + u + v,
      );
    }
    for (
      const [u, v] of [
        "ĂǍ",
        "ăǎ",
        "ĔĚ",
        "ĕě",
        "ĞǦ",
        "ğǧ",
        "ĬǏ",
        "ĭǐ",
        "ŎǑ",
        "ŏǒ",
        "ŬǓ",
        "ŭǔ",
      ]
    ) {
      const accent = (c: string) => glyphs.get(c)!.contours.at(-1)!;
      const span = (loop: Point[]) =>
        Math.max(...loop.map((p) => p[0])) - Math.min(...loop.map((p) => p[0]));
      assert(span(accent(u)) > span(accent(v)), face.family + " " + u + v);
    }
  });
});

Deno.test("Typography: detect corrupted data and wrong character, outline, width or family", async () => {
  const [face, round] = await mapSources((face, i) => i < 2 ? face : null);
  assert(face && round, "Sans and Round");
  const bytes = makeFont(face);
  const broken = bytes.slice();
  broken[broken.length - 5] ^= 1;
  rejects(() => verifyFont(broken, face), "checksum");
  rejects(() => verifyFont(bytes.slice(0, 120), face), "directory");
  rejects(() => verifyFont(bytes, round), "family");
  const modified = { ...face, glyphs: face.glyphs.slice() };
  modified.glyphs[0] = structuredClone(face.glyphs[0]);
  modified.glyphs[1] = structuredClone(face.glyphs[1]);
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
  const before = mapDrawings(text, rows, makeFont);
  const copy = JSON.parse(text);
  copy.faces[0].glyphs[0].parts[1].r = "7.5";
  const [editedBytes] = mapDrawings(
    JSON.stringify(copy),
    rows,
    (face) => makeFont(face),
  );
  assert(
    before[0].some((b, i) => b !== editedBytes[i]),
    "no change after editing dot",
  );
  const restored = mapDrawings(text, rows, (face, i) => {
    verifyFont(before[i], face);
    const bytes = makeFont(face);
    assert(
      bytes.length === before[i].length &&
        bytes.every((b, j) => b === before[i][j]),
      "restored bytes " + face.family,
    );
    return face.family;
  });
  assertEquals(restored.length, before.length, "restored face count");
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

Deno.test("Typography: reject later changes to an already checked file", async () => {
  const dir = await Deno.makeTempDir({ dir: "/tmp" });
  const write = Deno.writeFileSync;
  const io = {
    ...Deno,
    writeFileSync(
      path: string,
      bytes: Uint8Array,
      options: Deno.WriteFileOptions,
    ) {
      write(path, bytes, options);
      if (path.endsWith("/AdlaireDisplay-800.ttf")) {
        write(
          dir + "/AdlaireRound-400.ttf",
          new Uint8Array(12),
        );
      }
    },
  };
  let failure = "";
  let reports = 0;
  try {
    await withGlobals({
      Deno: io,
      console: { ...console, log: () => reports++ },
    }, () => generateTrial(dir));
  } catch (error) {
    failure = (error as Error).message;
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
  assertEquals(reports, 0, "no results from a rejected trial");
  assertEquals(
    failure,
    "Font bytes changed: AdlaireRound-400.ttf",
    "late write",
  );
});

Deno.test("Typography: saved files round-trip, existing results cannot be replaced", async () => {
  const dir = await Deno.makeTempDir({ dir: "/tmp" });
  try {
    const reports: string[] = [];
    await withGlobals({
      console: {
        ...console,
        log: (...parts: unknown[]) => reports.push(parts.join(" ")),
      },
    }, () => generateTrial(dir));
    const files = [...Deno.readDirSync(dir)];
    assertEquals(files.length, 5, "five trial files");
    const { trialFonts } = JSON.parse(new TextDecoder().decode(contractBytes))
      .assetInventory.typography;
    const expected = [];
    for (
      const face of [
        "Sans-400",
        "Round-400",
        "Serif-400",
        "Mono-400",
        "Display-800",
      ]
    ) {
      const filename = "Adlaire" + face + ".ttf";
      const data = Deno.readFileSync(dir + "/" + filename);
      expected.push({
        filename,
        bytes: data.length,
        sha256: await digest(data),
      });
    }
    assertEquals(trialFonts, expected, "saved TTF inventory");
    assertEquals(
      reports,
      expected.map(({ filename, bytes, sha256 }) =>
        [filename, bytes, sha256].join(" ")
      ),
      "Docker output records",
    );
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

Deno.test("Typography: exact 250 additions and fixed address, contact and symbol coverage", async () => {
  const section =
    Deno.readTextFileSync("Docs/Master_Spec").split("#### 第1弾の追加候補\n")[1]
      .split("#### 濁点の校正")[0];
  const blocks = [...section.matchAll(/```text\n([^`]+)\n```/g)].map((m) =>
    m[1]
  );
  const test = blocks[1].split("\n");
  const groups = [
    [...blocks[0]],
    test[0].split(" "),
    test.slice(1, -1).join(" ").split(" "),
    [...test.at(-1)!],
  ];
  const ledger = ledgerCodes().map((c) => String.fromCodePoint(c)),
    before = new Set(ledger.slice(0, 1000));
  let next = "";
  for (const [i, items] of groups.entries()) {
    assertEquals(
      new Set(items).size,
      [142, 47, 132, 34][i],
      "distinct samples",
    );
    assertEquals(
      items.filter((s) => [...s].every((c) => before.has(c))).length,
      [0, 0, 94, 0][i],
      "0.006",
    );
    const extra = [...new Set(items.join(""))].filter((c) =>
      !before.has(c) && !next.includes(c)
    );
    assertEquals(extra.length, [142, 50, 24, 34][i], "additional characters");
    next += (i === 3 ? extra : extra.sort()).join("");
  }
  assertEquals(next, ledger.slice(1000, 1250).join(""), "new characters");
  assertEquals(
    await digest(new TextEncoder().encode(next)),
    "47da321f7c5906e7f20158d6d26e6cd833e39a16af283a7df42284cd41e170ed",
    "candidate order",
  );
});

Deno.test("Typography: 10,019 scalars and preserved ledger and drawings for each expansion", async () => {
  const { text: current, rows } = sourceData();
  const previous = restore018(current).replace(
    '"version": 19',
    '"version": 18',
  );
  assertEquals(
    await digest(new TextEncoder().encode(previous)),
    "79766b1f38bece145b811e8a0a8f7583acc52215e6b74ee425fac130aa1fc45d",
    "all 0.018 records",
  );
  const text = restore017(previous).replace('"version": 18', '"version": 17');
  assertEquals(
    await digest(new TextEncoder().encode(text)),
    "05fefaef05764c828ccc2cf31bc287a5451606c60133b9bb630980d341608d0b",
    "all 0.017 records before the eleven edits",
  );
  const codes = ledgerCodes();
  assertEquals([revision, characterCount, rows.length, codes.length], [
    19,
    10019,
    10019,
    10019,
  ], "final prototype");
  // Only the version field may change relative to the 0.016 manuscript.
  assertEquals(
    await digest(
      new TextEncoder().encode(text.replace('"version": 17', '"version": 16')),
    ),
    "252845c0dd7e8bb780811f04adfc3bf9e99eb78d6391042eb82c93b3aff8a096",
    "all 50,095 manuscript records",
  );
  const marks = codes.slice(10000);
  const pairs: string[] = [];
  for (const [i, code] of codes.slice(0, 10000).entries()) {
    const parts = Array.from(
      String.fromCodePoint(code).normalize("NFD"),
      (c) => c.codePointAt(0)!,
    );
    if (parts.length === 1) continue;
    assert(
      parts.length === 2 && marks.includes(parts[1]) &&
        codes.includes(parts[0]),
      "missing component",
    );
    pairs.push(
      [
        String(i + 1).padStart(3, "0"),
        ...[code, ...parts].map((c) =>
          c.toString(16).toUpperCase().padStart(4, "0")
        ),
      ].join(" "),
    );
  }
  assertEquals(pairs.length, 305, "composition count");
  assertEquals(
    await digest(new TextEncoder().encode(pairs.join("\n") + "\n")),
    "0f8bf39c63bdd0932c0d241f06f4e99b6651e89f93bcc14326e563c0989ec27d",
    "composition ledger",
  );
  const han = codes.filter((c) =>
    /^\p{Unified_Ideograph}$/u.test(String.fromCodePoint(c))
  );
  assertEquals(han.length, 9000, "Han coverage");
  assertEquals(codes.filter((c) => c > 0xffff).length, 256, "non-BMP");
  assertEquals(
    codes.slice(9998, 10000),
    [0x9825, 0x9847],
    "ledger 9999 and 10000",
  );
  type Drawing = { number: string; parts: unknown[] };
  const faces: { glyphs: Drawing[]; additions: Drawing[] }[] =
    JSON.parse(text).faces;
  const hash = (s: string) => digest(new TextEncoder().encode(s));
  // Freeze every 0.015 edit in full. In earlier snapshots mask only
  // the parts of the affected additions, never IDs, order or advances.
  const edits015 = [
    "Ǐ藘鑪！ｉ￥",
    "•■藘鑪！＋",
    "ċġ□㋴丨藘鑢",
    "ȧ―□㋥藘鑢",
    "Ó•⒳ⓐ■□嚚藘鑪＋￥",
  ].map((chars) => new Set(chars));
  const selected015 = (i: number, g: Drawing) =>
    edits015[i].has(String.fromCodePoint(codes[+g.number - 1]));
  const active015 = faces.map((f, i) =>
    f.additions.filter((g) => selected015(i, g))
  );
  assertEquals(
    active015.map((group) => group.length),
    [6, 6, 7, 6, 11],
    "0.015 changes per face",
  );
  assertEquals(
    active015.map((group) => group.length),
    edits015.map((group) => group.size),
    "0.015 additions only",
  );
  assertEquals(
    await hash(JSON.stringify(active015)),
    "33d69b73ce300b5666a78604a5086539b78ee69cef5ea5a3183b43a53a710f89",
    "0.015 complete drawings",
  );
  const mask015 = (i: number, g: Drawing) =>
    selected015(i, g) ? { ...g, parts: null } : g;

  // Project the 0.013 baseline by masking only the approved parts for
  // each face. Hash the complete new records separately in ledger order.
  const roster014 = Deno.readTextFileSync("Docs/Master_Spec")
    .split("### 同形の再評価\n")[1].split("```text\n")[1].split("\n```")[0]
    .replaceAll("\n", "");
  const candidates014 = new Set(roster014);
  assertEquals(candidates014.size, 507, "0.014 candidates");
  assertEquals(
    await hash(roster014),
    "1c8906f576dd562005d0e72e09d124c315c0e856b8f564e05d72bc9e03eafd5a",
    "0.014 candidate order",
  );
  const edited = [
    "ÅÌÎÒâåêóùĉċėĝġĨĩŃŇňŎőŕŞşŪŬŮŰűżǍǑǦǰǸȞȧȲḆḇḎḏḤḥḦḧḲḳḷḺḾṁṂṅṆṇṚⅬ⑪⑰⑱⑽⒩ⓔⓛⓢⓧヘベペー㉙㉛㋒㋙㋥㋧㋴㋺㿉丨囂姞嫰戯攄旬晝枯條楲滫濾簞縅罡菊葳蕈藘藺虗螢蟲誾轂針鑪閬闇闈闌闔闖闡－ｺ𤄃𨯯",
    "ÁÅÒÓàôûğġŇŞşŮůǴȞȟȯḎḤḥḦḲḳḶḻṂṆṇṙṚⅩ⑱⑳⑽⒅⒆⒜⒪⒲ⓔⓞⓡⓦⓧヘベペー㊾㋓㋺䦰丨估冣囂囗嫰岣已戲扇據桔楲滫濼瀘瀾甸畫瘼癱笱簞簟絛縅罒萱蔵藘蘭蟲詰誾趯鑓鑪閫閴閼闈闌闔闖闚闡鰄－ﾆ𨵱𨷻",
    "ÀÂÅÈÊÍÑÕáâåîòôĀćčėĚĝĨĩĵĺļŃňŏşšŢŨŪŮŰűżǓǵǸȟȧȯḠḢḣḤḥḲḶḷḾṁṅṆṇṗṙṚ–⑬⑮⑰⑱⑽⒀⒅⒪ⒺⒾⓋⓌⓞヘベペー㉒㉙㉛㉜㉟㊸㊽㋒㋥㋫㋵㋷㋺仐冖冝吞咺嗚囂嫩怐戲滫祅篳縅罡翛膚苟菊藺辷鑓鑢閆閤閬閴闈闌闢－ｺ𨵱",
    "ÂÅÒÓÕàáâêìíôûĂĈĉċėĝğġĩĬŃŇňŐŘŞşŬŮůŰżǐǑǓǴǸȞȩȯḆḇḎḏḡḢḣḤḥḲḳḶḻḾṁṂṅṆṇṗṙṚⅠⅬ⑰⑱⑴⑽⒨ⒷⒹⓃⓄⓌⓝⓢⓥヘベペー㉘㉛㊽㋙㋞㋥㋺囂墓嫰峋徽恂滌畫祆簞蔵買鑓閘闈闌闔－ｺ",
    "ÁÅÈÉÊÌÍÒÕÛéóĆćĈČĝġĤĥĻŃŎŐőŔŞşţŹźǓǰǴǸǹȧȮȲḌḠḡḧḴḻḾḿṈṉṔṗṙṞ–Ⅼ⑪⑱⑳⒃⒅⒜⒠⒦⒨⒲ⒾⓄⓔⓜヘベペー㉒㉖㉙㉚㉛㊴㊻㊾㋞㋠㋡㋾㚖丨囂嫩嬬屧徵槝樌櫂濾畫瘴癇癯皨秕縬翛萱處蛗螢衝誾逋遍鑓鑪閣閩閶閼闇闈闔闖鞫鬘鰄",
  ].map((s) => new Set(s));
  const selected = (i: number, g: Drawing) =>
    edited[i].has(String.fromCodePoint(codes[+g.number - 1]));
  const active = faces.map((f, i) => f.additions.filter((g) => selected(i, g)));
  assertEquals(
    active.map((a) => a.length),
    [119, 104, 123, 110, 125],
    "0.014 changes",
  );
  assertEquals(
    active.map((a) => a.length),
    edited.map((cs) => cs.size),
    "only additions",
  );
  const union = new Set(edited.flatMap((cs) => [...cs]));
  assertEquals(union.size, 324, "0.014 distinct characters");
  assert(
    [...union].every((c) => candidates014.has(c)),
    "0.014 edits limited to candidates",
  );
  assertEquals(
    await hash(
      JSON.stringify(active.map((group, i) => group.map((g) => mask015(i, g)))),
    ),
    "e71ee2675602c4cc252b6ea92d41ad51f65ef385a70d97af5b4a0483966ae7e5",
    "0.014 drawing records",
  );
  const mask = (i: number, g: Drawing) =>
    selected(i, g) ? { ...g, parts: null } : mask015(i, g);

  // Retain the 0.013 and pre-calibration checks on all remaining parts.
  const adjusted = new Set(
    "·ÃÄËÏÕÖÜãäëïõöüÿĀāĂăĒēĔĕĘęĚěĞğĨĩĪīĬĭŌōŎŏŨũŪūŬŭŸǍǎǏǐǑǒǓǔǦǧȲȳ–—Ⅰⅰ⒧ⓛ囗已慮濾瀘盧藘蘆鑢鑪－｜",
  );
  const calibrated = (i: number, g: Drawing) =>
    adjusted.has(String.fromCodePoint(codes[Number(g.number) - 1])) ||
    (i === 2 && g.number === "505");
  const changes = faces.map((f, i) =>
    f.additions.filter((g) => calibrated(i, g)).map((g) => mask(i, g))
  );
  assertEquals(
    changes.map((a) => a.length),
    [77, 77, 78, 77, 77],
    "0.013 changed additions",
  );
  assertEquals(
    await hash(JSON.stringify(changes)),
    "02d8b0ce627ba982568c3707d1c06be2b24ae1dd04db1036e1927c8a258218ec",
    "0.013 drawing records outside the 0.014 corrections",
  );
  const section = Deno.readTextFileSync("Docs/Master_Spec").split(
    "### 10000文字版の字形校正\n",
  )[1];
  const candidates = section.split("```text\n")[1].split("\n```")[0].replaceAll(
    "\n",
    "",
  );
  assertEquals(
    await hash(candidates),
    "7312353f263429e7f88b0cbdac49149a45365aa3807b03224996fc08358c65b4",
    "calibration roster",
  );
  const roster = new Set(candidates);
  assertEquals(roster.size, 554, "unique calibration candidates");
  assertEquals(
    codes.filter((c) => roster.has(String.fromCodePoint(c))).length,
    554,
    "all candidates in ledger",
  );
  assert(
    [...adjusted, "−"].every((c) => roster.has(c)),
    "edits limited to candidates",
  );
  const frozen = faces.map((f, i) => [
    ...f.glyphs,
    ...f.additions.map((g) =>
      calibrated(i, g) ? { ...g, parts: null } : mask(i, g)
    ),
  ]);
  let start = 0;
  for (
    const [end, ledgerHash, drawingHash] of [[
      1250,
      "b959fbb3db8ebee7afc444a2a202ed85e9962b42035e6da27926a7bb1c8c0fcb",
      "1e985a1c879dc9eb67f56104086675f4ee1c378e97042d33c167a9b4338ba4ac",
    ], [
      2000,
      "df19895382002443b821d427eb915a42b1d7133cc6dde78c5a862d69d979b052",
      "25094c31443a21f5191d43aaa42fa00f6836bc5eee2f1d7302ef80f4b364feaf",
    ], [
      4000,
      "a9cc25e4ec3b2fb2c71d9f9471bfd172b47029599b806480d0340ed194abe277",
      "b41679cb31df6b50e532814a36eb180bf3e8282a4f19324d28d6c5f7827e7bb0",
    ], [
      6000,
      "99319d3e08721328915450c41f6769d7101f9d9c710a832e873807f8d18febd8",
      "d8c68992a8b77e78f0ff7f50e7f1e7d0592e320506079e10fbad0a48cd1a5408",
    ], [
      8000,
      "10008afc31567de5e30237f4a225979f84502b313f0048c8da72c039dd2b4bb1",
      "b8933fa6f2510a3bea42ae36da2ccb6d67561c1df1b1fa747e9e03a3797de7b2",
    ], [
      10000,
      "a11fd36a8d8daa7d08ea77e4f0c3f8b9bebf1b5bbda7e8619dff8a690e09dfd7",
      "f2acf0f6655fcd3796e014f7d4d051d1a100c68d22ba53ffd07022c7e9e17845",
    ]] as const
  ) {
    assertEquals(
      await hash(rows.slice(0, end).join("\n")),
      ledgerHash,
      "ledger through " + end,
    );
    const added = frozen.map((drawings) =>
      drawings.filter((g) => +g.number > start && +g.number <= end)
    );
    assertEquals(
      await hash(JSON.stringify(added)),
      drawingHash,
      "drawings through " + end,
    );
    start = end;
  }
});

function sampleFont(codes: number[]) {
  const contours: Point[][] = [[[20, 0], [20, 100], [100, 0]]];
  return {
    family: "Adlaire Sans",
    weight: 400,
    glyphs: codes.map((code) => ({ code, advance: 720, contours })),
  };
}
Deno.test("Typography: detect altered fields even with valid table and file checksums", () => {
  const face = sampleFont([32, 65]);
  face.glyphs[0] = { code: 32, advance: 360, contours: [] };
  face.glyphs[1].advance = 900;
  const clean = makeFont(face);
  verifyFont(clean, face);
  const { start, rejectField } = corruptionChecks(clean, face);
  const names = start("name"), view = new DataView(clean.buffer);
  const pool = view.getUint16(names + 4);
  for (
    const [tag, field, expected] of [
      ["name", 6, "name 1"], // platform
      ["name", 8, "name 1"], // encoding
      ["name", 10, "name 1"], // language
      ["name", 12, "name 2"], // duplicate ID
      ["name", 16, "name 1"], // offset
      ["name", 18, "name 2"],
      ["name", pool, "family"],
      ["name", pool + view.getUint16(names + 14), "family"],
      ["head", 40, "font bounds"],
      ["head", 44, "head"],
      ["hhea", 8, "vertical metrics"],
      ["hhea", 10, "horizontal metrics"],
      ["hhea", 12, "horizontal metrics"],
      ["hhea", 14, "horizontal metrics"],
      ["hhea", 16, "horizontal metrics"],
      ["maxp", 6, "glyph maxima"],
      ["maxp", 8, "glyph maxima"],
      ["OS/2", 2, "average advance"],
      ["OS/2", 72, "vertical metrics"],
      ["hmtx", 0, ".notdef advance"],
      ["glyf", 24, "outline coordinate"], // outer contour
      ["glyf", 28, "outline coordinate"], // inner contour
    ] as const
  ) {
    rejectField(tag, field, expected);
  }
});

function corruptionChecks(clean: Uint8Array, face: Face) {
  const view = new DataView(clean.buffer);
  const tables = new Map<string, number>();
  for (let p = 12; p < 12 + 16 * view.getUint16(4); p += 16) {
    tables.set(String.fromCharCode(...clean.subarray(p, p + 4)), p);
  }
  const start = (tag: string) => view.getUint32(tables.get(tag)! + 8);
  const adjustment = start("head") + 8;
  function rejectField(
    tag: string,
    field: number,
    expected: string,
    mutate?: (v: DataView, at: number) => void,
  ) {
    const copy = clean.slice(), v = new DataView(copy.buffer);
    const sum = (offset: number, length: number) => {
      let result = 0;
      for (let i = 0; i < length; i += 4) result += v.getUint32(offset + i);
      return result >>> 0;
    };
    const entry = tables.get(tag)!, at = start(tag) + field;
    v.setUint32(adjustment, 0);
    if (mutate) mutate(v, at);
    else v.setUint16(at, v.getUint16(at) + 1);
    v.setUint32(entry + 4, sum(start(tag), v.getUint32(entry + 12)));
    v.setUint32(adjustment, 0xb1b0afba - sum(0, copy.length));
    assertEquals(sum(0, copy.length), 0xb1b0afba, tag + " file checksum");
    rejects(() => verifyFont(copy, face), "[TTF] " + expected);
  }
  return { start, rejectField };
}

// Exercise all five generated faces, including the 800 weight and fixed pitch.
function verifyFixedFields(bytes: Uint8Array, face: Face) {
  const { rejectField } = corruptionChecks(bytes, face);
  let checked = 0;
  for (
    const [tag, first, last] of [
      ["OS/2", 10, 40],
      ["OS/2", 58, 60],
      ["OS/2", 78, 84],
      ["OS/2", 90, 90],
      ["OS/2", 94, 94],
      ["hhea", 20, 30],
      ["post", 16, 30],
      ["maxp", 10, 24],
      ["maxp", 28, 30],
    ] as const
  ) {
    for (let offset = first; offset <= last; offset += 2) {
      rejectField(tag, offset, tag + " at " + offset);
      checked++;
    }
  }
  assertEquals(checked, 48, face.family);
  for (
    const [tag, offset, reason] of [
      ["head", 26, "creation time"],
      ["head", 34, "modification time"],
      ["head", 46, "minimum ppem"],
      ["head", 48, "direction hint"],
      ["OS/2", 6, "width class"],
      ["OS/2", 8, "embedding flags"],
      ["OS/2", 62, "selection flags"],
      ["OS/2", 86, "x height"],
      ["OS/2", 88, "cap height"],
      ["OS/2", 92, "break character"],
      ["post", 0, "post format"],
      ["post", 4, "italic angle"],
      ["post", 8, "underline position"],
      ["post", 10, "underline thickness"],
      ["hhea", 18, "caret slope rise"],
      ["hhea", 32, "metric format"],
      ["maxp", 26, "instruction size"],
    ] as const
  ) rejectField(tag, offset, reason);
}

Deno.test("Typography: check both ends of 64-bit dates and 16.16 post values", () => {
  const face = sampleFont([65]);
  const bytes = makeFont(face);
  verifyFont(bytes, face);
  const { rejectField } = corruptionChecks(bytes, face);
  rejectField("head", 20, "creation time");
  rejectField("head", 28, "modification time");
  rejectField("post", 2, "post format");
  rejectField("post", 6, "italic angle");
});

Deno.test("Typography: cross the old format 4 limit and round-trip supplementary characters", () => {
  for (const count of [8188, 8189, 10000]) {
    const codes = Array.from({ length: count }, (_, i) => 0x4e00 + i);
    const face = sampleFont(codes);
    verifyFont(makeFont(face), face);
    codes.splice(-3, 3, 0x1f600, 0x20000, 0x20001);
    const mixed = sampleFont(codes);
    verifyFont(makeFont(mixed), mixed);
  }
  rejects(
    () =>
      makeFont(
        sampleFont(Array.from({ length: 8189 }, (_, i) => 0x4e00 + 2 * i)),
      ),
    "length overflow",
  );
  for (
    const codes of [[101, 101], [101, 99], [0xd800], [0xdfff], [0xffff], [
      0x110000,
    ], [1.5]]
  ) rejects(() => makeFont(sampleFont(codes)), "character");
});
Deno.test("Typography: reject bad segments, false mappings, and disagreement between subtables", () => {
  const face = sampleFont([49, 50, 51, 54, 0x20000, 0x20001]);
  const bytes = makeFont(face);
  const d = new DataView(bytes.buffer);
  const entry = Array.from({ length: 10 }, (_, i) => 12 + 16 * i).find((i) =>
    d.getUint32(i) === 0x636d6170
  )!;
  const offset = d.getUint32(entry + 8), len = d.getUint32(entry + 12);
  const cmap = bytes.slice(offset, offset + len);
  const b = new DataView(cmap.buffer).getUint32(8),
    f = new DataView(cmap.buffer).getUint32(16);
  verifyMapping(new DataView(cmap.buffer), face.glyphs);
  for (
    const [at, value, wide] of [
      [b + 2, 16, 0],
      [b + 14, 50, 0],
      [b + 24, 50, 0],
      [b + 28, 0, 0],
      [b + 34, 2, 0],
      [f + 4, 40, 1],
      [f + 28, 51, 1],
      [f + 32, 53, 1],
      [f + 36, 9, 1],
      [f + 40, 0x20001, 1],
      [f + 44, 0x110000, 1],
      [f + 48, 0, 1],
    ]
  ) {
    const t = new DataView(cmap.slice().buffer);
    if (wide) t.setUint32(at, value);
    else t.setUint16(at, value);
    let threw = false;
    try {
      verifyMapping(t, face.glyphs);
    } catch (e) {
      threw = e instanceof Error && e.message.startsWith("[TTF]");
    }
    assert(threw, "undetected cmap change " + at);
  }
});

Deno.test("Typography: ccmp maps each base and mark to its original glyph", () => {
  const f = sampleFont([0x65, 0xe9, 0x301]);
  const mark = f.glyphs[2];
  rejects(() => makeFont(f), "Invalid space or outline");
  mark.advance = 0;
  const bytes = makeFont(f);
  verifyFont(bytes, f);
  const { rejectField } = corruptionChecks(bytes, f);
  // One base, one set and one ligature. Recompute both checksums on mutation.
  rejectField("GSUB", 48, "GSUB");
  rejectField("GSUB", 80, "GSUB set");
  rejectField("GSUB", 92, "GSUB mapping");
  rejectField("GSUB", 94, "GSUB ligature");
  rejectField("GSUB", 96, "GSUB mapping");
  rejectField("hmtx", 12, "advance");
  f.glyphs[0].advance = 0;
  rejects(() => makeFont(f), "Invalid space or outline");
});

Deno.test("Typography: compact coordinate boundaries and malformed flags", () => {
  const face = sampleFont([65]);
  face.glyphs[0].contours = [[
    [0, 0],
    [1, -1],
    [256, 255],
    [512, 510],
    [512, 254],
    [256, -1],
    [1, 0],
  ]];
  const bytes = makeFont(face);
  verifyFont(bytes, face);
  const { start, rejectField } = corruptionChecks(bytes, face);
  const offset = new DataView(bytes.buffer).getUint32(start("loca") + 4);
  // The first point repeats the origin. The next uses signed short bytes.
  assertEquals(
    [...bytes.slice(start("glyf") + offset + 14, start("glyf") + offset + 16)],
    [49, 23],
    "zero and signed flags",
  );
  rejectField("glyf", offset + 14, "point flag");
  rejects(() => verifyFont(bytes.slice(0, -4), face), "table bounds");
});

Deno.test("Typography: reject a mismatched or repeated donor in the ledger", () => {
  const { text, rows } = sourceData();
  for (const donor of ["á", "àà", "x", "è", "À"]) {
    const bad = rows.slice();
    bad[10000] = bad[10000].replace(" | à | ", " | " + donor + " | ");
    rejects(() => parseSources(text, bad), "mark donor 10001");
  }
  const characters = ledgerCodes().map((code) => String.fromCodePoint(code));
  for (let index = 10000; index < rows.length; index++) {
    const bad = rows.slice();
    const donor = bad[index].split(" | ")[4];
    const sameMark = characters
      .find((c) =>
        c !== donor && c.normalize("NFD").length === 2 &&
        c.normalize("NFD")[1] === donor.normalize("NFD")[1]
      );
    bad[index] = bad[index].replace(
      " | " + donor + " | ",
      " | " + (sameMark ?? "a") + " | ",
    );
    rejects(() => parseSources(text, bad), "mark donor " + (index + 1));
    bad[index] = rows[index].replace(" | " + donor + " | ", " |  | ");
    rejects(() => parseSources(text, bad), "ledger row " + (index + 1));
  }
});

Deno.test("Typography: reject altered donor strokes, dots and slash", () => {
  const { text, rows } = sourceData();
  const source = JSON.parse(text);
  const additions: { id: string; parts: Record<string, string>[] }[] =
    source.faces[0].additions;
  for (const code of [0x300, 0x308, 0x338]) {
    const id = "g0x" + code;
    const drawing = additions.find((g) => g.id === id)!;
    const original = drawing.parts;
    drawing.parts = code === 0x308
      ? original.slice().reverse()
      : [{ ...original[0], d: "M0 0L1 1" }];
    rejects(
      () => parseSources(JSON.stringify(source), rows),
      "mark parts " + id,
    );
    drawing.parts = original;
  }
});

Deno.test("Typography: refuse collapsed contours even with matching reference points", () => {
  const face = sampleFont([65]);
  const glyph = face.glyphs[0];
  for (
    const loop of [[[0, 0], [1, 1], [2, 2]], [[0, 0], [1, 1]], [
      [0, 0],
      [0, 1],
      [1, 1],
      [0, 0],
    ], [[0, 0], [0.1, 1], [1, 1]]] as Point[][]
  ) {
    glyph.contours = [loop];
    rejects(() => makeFont(face), "contour");
  }
  glyph.contours = [[[0, 0], [10, 11], [20, 20]]];
  const bytes = makeFont(face);
  const { start, rejectField } = corruptionChecks(bytes, face);
  const offset = new DataView(bytes.buffer).getUint32(start("loca") + 4);
  glyph.contours[0][1][1] = 10;
  // Keep the bounds and the checksum correct, but flatten all three points.
  rejectField(
    "glyf",
    offset + 19,
    "degenerate outline",
    (v, p) => v.setUint16(p, 0x0a0a),
  );
});

Deno.test("Typography: enforce ordered, unique GSUB pairs even with repaired checksums", () => {
  const face = sampleFont([0x65, 0xe8, 0xe9, 0x300, 0x301]);
  face.glyphs[3].advance = face.glyphs[4].advance = 0;
  const bytes = makeFont(face);
  verifyFont(bytes, face);
  const { rejectField } = corruptionChecks(bytes, face);
  // With two ligatures the set starts at 88, followed by two offsets.
  rejectField("GSUB", 88, "GSUB ligature", (v, p) => v.setUint16(p, 1));
  rejectField("GSUB", 90, "GSUB ligature", (v, p) => v.setUint16(p, 65535));
  rejectField("GSUB", 94, "GSUB mapping", (v, p) => {
    v.setUint16(p + 6, v.getUint16(p));
    v.setUint16(p + 10, v.getUint16(p + 4));
  });
  rejectField("GSUB", 94, "GSUB order", (v, p) => {
    for (const i of [0, 4]) {
      const first = v.getUint16(p + i);
      v.setUint16(p + i, v.getUint16(p + i + 6));
      v.setUint16(p + i + 6, first);
    }
  });
});

Deno.test("Typography: RTF proof preserves every UTF-16 unit without normalization", () => {
  const pairs = ledgerCodes().map((c) => String.fromCodePoint(c)).filter((c) =>
    [...c.normalize("NFD")].length === 2
  ).join(" | ");
  for (const text of [pairs, pairs.normalize("NFD"), "a 　\\{}𠮷😀\u0301"]) {
    const rtf = proofRtf(text, "AdlaireMono-Regular", 16);
    const units = [...rtf.matchAll(/\\u(-?\d+) /g)].map((m) => Number(m[1]));
    assert(units.every((n) => n >= -32768 && n <= 32767), "signed code units");
    assertEquals(String.fromCharCode(...units), text, "RTF code units");
  }
  rejects(() => proofRtf("a", "x}", 16), "Invalid proof");
  rejects(() => proofRtf("a", "AdlaireMono-Regular", 0), "Invalid proof");
});

Deno.test("Typography: eight proof inputs preserve the requested face, size and exact text", () => {
  const ledger = ledgerCodes().map((code) => String.fromCodePoint(code)).join(
    "",
  );
  const inputs = Object.values(proofInputs(ledger));
  assertEquals(inputs.length, 8, "proof inputs");
  for (
    const name of [
      "Sans-Regular",
      "Round-Regular",
      "Serif-Regular",
      "Mono-Regular",
      "Display-ExtraBold",
    ]
  ) {
    for (const points of [12, 14, 16, 24, 48]) {
      for (const text of inputs) {
        const rtf = proofRtf(text, "Adlaire" + name, points);
        const header = "{\\rtf1\\ansi\\uc0{\\fonttbl{\\f0\\fnil Adlaire" +
          name + ";}}\\f0\\fs" + (points * 2) + " ";
        assert(rtf.startsWith(header) && rtf.endsWith("}"), "font and size");
        const restored = rtf.slice(header.length, -1).replace(
          /\\u(-?\d+) /g,
          (_, unit) => String.fromCharCode(Number(unit)),
        );
        const comparison = compareProofText(text, restored);
        assertEquals(comparison.kind, "exact", "proof text");
        assertEquals(comparison.first, null, "proof difference");
      }
    }
  }
});

Deno.test("Typography: distinguish extraction losses from canonical equivalence", () => {
  for (
    const [left, right] of [
      ["　", " "],
      [" ", ""],
      ["\r\n", "\n"],
      ["e\u0301", "é"],
      ["が", "か\u3099"],
      ["", "\t"],
    ]
  ) {
    assertEquals(firstTextChange("𠮷" + left, "𠮷" + right), {
      offset: 1,
      expected: left.codePointAt(0) ?? null,
      received: right.codePointAt(0) ?? null,
    }, "first changed scalar");
  }
});

Deno.test("Typography: RTF readback counts scalars before diagnosis", () => {
  const { crlf, marks } = proofInputs("");
  assertEquals(compareProofText(crlf, "a\nb\n\n"), {
    first: { offset: 1, expected: 13, received: 10 },
    lengths: { expected: 8, received: 5 },
    kind: "line-endings",
  }, "CRLF changes");
  assertEquals(compareProofText(marks, marks.replace("e\u0301", "é")), {
    first: { offset: 6, expected: 0x65, received: 0xe9 },
    lengths: { expected: 10, received: 9 },
    kind: "canonical",
  }, "partial composition");
  for (
    const [input, output, kind] of [
      ["𠮷e\u0301", "𠮷é", "canonical"],
      ["𠮷\t", "𠮷", "whitespace"],
      ["𠮷", "𠮷。", "other"],
      ["𠮷é", "𠮷e", "other"],
      ["𠮷Ａ", "𠮷A", "other"],
    ]
  ) {
    const result = compareProofText(input, output);
    assertEquals(result.kind, kind, "diagnosis");
    assertEquals(result.first?.offset, 1, "supplementary prefix");
    assertEquals(result.lengths, {
      expected: [...input].length,
      received: [...output].length,
    }, "scalar lengths");
  }
});

Deno.test("Typography: PDF whitespace and composition never count as matches", () => {
  for (
    const [original, extracted, offset] of [
      ["Adlaire Group　議機響鬱 é≠がパ", "Adlaire Group 議機響鬱 é≠がパ", 13],
      [
        "Adlaire  Group　議機響鬱\r\né≠がパ",
        "Adlaire Group 議機響鬱\né≠がパ",
        8,
      ],
    ] as const
  ) {
    for (const form of ["NFC", "NFD"] as const) {
      const text = original.normalize(form);
      const result = compareProofText(text, extracted);
      assertEquals(result.first?.offset, offset, "first space");
      assertEquals(
        result.kind,
        form === "NFC" ? "whitespace" : "canonical-and-whitespace",
        "combined changes",
      );
      assertEquals(result.lengths.received, 23, "extracted length");
      assertEquals(compareProofText(text, text).kind, "exact", "source");
    }
  }
});

Deno.test("Typography: file comparison preserves BOM and rejects damaged or identical inputs", () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const original = dir + "/original", actual = dir + "/readback";
  try {
    const bytes = new TextEncoder().encode("\uFEFF𠮷\r\n");
    Deno.writeFileSync(original, bytes);
    Deno.writeFileSync(actual, bytes);
    assertEquals(compareProofFiles(original, actual).kind, "exact", "copy");
    rejects(() => compareProofFiles(original, original), "distinct");
    Deno.writeFileSync(actual, bytes.slice(3));
    assertEquals(compareProofFiles(original, actual).first, {
      offset: 0,
      expected: 0xfeff,
      received: 0x20bb7,
    }, "missing byte order mark");
    Deno.writeFileSync(actual, new Uint8Array([0xc0, 0xaf]));
    let invalid = false;
    try {
      compareProofFiles(original, actual);
    } catch (error) {
      invalid = error instanceof TypeError;
    }
    assert(invalid, "invalid UTF-8 must fail");
    assertEquals(Deno.readFileSync(original), bytes, "original preserved");
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.182 separate endpoint, partial and exact overlaps", () => {
  const box: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assertEquals(outlineContacts([box]), [], "adjacent");
  const hit = outlineContacts([box, [[5, 0], [15, 0], [15, -5]]]);
  assertEquals(hit.filter((h) => h.kind === "partial").length, 1, "collinear");
  assert(hit.some((h) => h.kind === "touch"), "T intersection");
  assert(
    !outlineContacts([box, [[10, 0], [0, 0], [5, 5]]]).some((h) =>
      h.kind === "partial"
    ),
    "exact reverse",
  );
  assert(
    !outlineContacts([[[0, 0], [10, 10], [0, 10], [10, 0]]]).length,
    "proper crossing",
  );
});

Deno.test("rev.182 compare planned changes with actual outlines and advances", () => {
  const before = sampleFont([65, 66, 67]);
  const after = structuredClone(before);
  // The fixture reuses its contour array across all three glyphs.
  after.glyphs[2] = structuredClone(after.glyphs[2]);
  after.glyphs[0].advance++;
  after.glyphs[2].contours[0][1][0]++;
  assertEquals(compareGlyphChanges(before, after, [65]), {
    affected: [65],
    changed: [65, 67],
    unexpected: [67],
  }, "unplanned");
  after.glyphs.reverse();
  rejects(() => compareGlyphChanges(before, after, [65]), "glyph order");
});

Deno.test("rev.182 preserve original and received scalar offsets for mixed changes", () => {
  const changes = proofDifferences("𠮷　A  B\r\ne\u0301", "𠮷 A B\né");
  assertEquals(changes.map((c) => [c.from, c.to, c.kind]), [
    [1, 1, "whitespace"],
    [4, 4, "whitespace"],
    [6, 5, "line-endings"],
    [8, 6, "canonical"],
  ], "mixed");
  assertEquals(proofDifferences("é", "é"), [], "exact");
  assertEquals(proofDifferences("A", "A B").length, 2, "tail");
});

Deno.test("rev.183 consecutive edits retain shared graphemes and offsets", () => {
  for (const middle of ["東京", "👨‍👩‍👧が", "東".repeat(500)]) {
    const start = "𠮷e\u0301\r\nA";
    const end = "B𠮷";
    const short = start + end;
    const long = start + middle + end;
    const offset = [...start].length;
    for (const [a, b] of [[long, short], [short, long]]) {
      const changes = proofDifferences(a, b);
      assertEquals(
        changes.map((c) => c.expected + c.received).join(""),
        middle,
        "only the changed run",
      );
      assertEquals(changes[0].from, offset, "source scalar");
      assertEquals(changes[0].to, offset, "target scalar");
    }
  }
  const changes = proofDifferences("A東京B大阪C", "ABC");
  assertEquals(changes.map((c) => c.expected).join(""), "東京大阪", "runs");
  assertEquals(changes.map((c) => c.to), [1, 1, 2, 2], "shared anchor");
});

Deno.test("rev.184 long runs keep shared graphemes and replay both inputs", () => {
  for (const length of [2, 63, 64, 65, 120, 512, 4096]) {
    const a = "東".repeat(length), b = "京".repeat(length);
    for (const same of ["B", "𠮷", "e\u0301", "👨‍👩‍👧"]) {
      const short = "A" + same + "C", long = "A" + a + same + b + "C";
      for (const [left, right] of [[short, long], [long, short]]) {
        const edits = proofDifferences(left, right);
        assertEquals(
          edits.map((v) => v.expected + v.received).join(""),
          a + b,
          "unchanged anchor",
        );
        assertEquals(replayProof(left, edits), right, "readback");
        assertEquals(replayProof(right, edits, true), left, "original");
      }
    }
  }
  const before = "\uFEFF𠮷　A  B\r\ne\u0301", after = "𠮷 A B\né";
  const edits = proofDifferences(before, after);
  assertEquals(replayProof(before, edits), after, "mixed edits");
  assertEquals(replayProof(after, edits, true), before, "BOM preserved");
  for (const invalid of [{ from: -1 }, { to: 1 }, { expected: "!" }]) {
    const broken = [{ ...edits[0], ...invalid }, ...edits.slice(1)];
    rejects(() => replayProof(before, broken), "Invalid proof edit");
  }
});

Deno.test("rev.184 recover only the bound readback and Markdown pair", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const a = dir + "/original", b = dir + "/extracted";
  const encode = (s: string) => new TextEncoder().encode(s);
  try {
    for (
      const text of ["", "𠮷", "\uFEFF A　B\r\n𠮷e\u0301", "A".repeat(100)]
    ) {
      const actual = encode("𠮷");
      Deno.writeTextFileSync(a, text);
      Deno.writeFileSync(b, actual);
      const report = await proofReport(a, b);
      Deno.removeSync(a);
      const saved = encode(report.text);
      assertEquals(
        await recoverProof(actual, saved, report.sha256),
        encode(text),
        "restored",
      );
      for (
        const [bytes, record] of [[actual, saved.slice(1)], [
          encode("改変"),
          saved,
        ]]
      ) {
        let refused = false;
        try {
          await recoverProof(bytes, record, report.sha256);
        } catch {
          refused = true;
        }
        assert(refused, "unbound input");
      }
    }
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("Typography: distinguish repeated segments and crossings from touching edges", () => {
  const box: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assertEquals(outlineIssues([box, [[10, 10], [3, 7], [4, 2]]]), [], "touch");
  const cross: Point[] = [[0, 0], [10, 10], [0, 10], [10, 0]];
  assertEquals(outlineIssues([cross]), [{
    kind: "crossing",
    loop: 0,
    edge: 2,
    otherLoop: 0,
    otherEdge: 0,
  }], "crossing");
  const dup = outlineIssues([box, [[10, 0], [0, 0], [5, 5]]]);
  assertEquals(dup, [{
    kind: "repeated",
    loop: 1,
    edge: 0,
    otherLoop: 0,
    otherEdge: 0,
  }], "reversed segment");
});

Deno.test("Typography: changes propagate through donor and decomposed inputs in ledger order", () => {
  const codes = ledgerCodes();
  const targets = affectedCodes([0xe0], codes);
  assert(
    targets.includes(0x300) && targets.includes(0xe8) &&
      !targets.includes(0xe9),
    "grave vs acute",
  );
  assertEquals(
    targets,
    codes.filter((c) => targets.includes(c)),
    "ledger order",
  );
  assertEquals(affectedCodes([], codes), [], "empty change");
  rejects(() => affectedCodes([0x110000], codes), "unknown changed code");
});

Deno.test("Typography: compare immutable inputs and hash the exact Markdown response", async () => {
  const dir = await Deno.makeTempDir({ dir: "/tmp" });
  const a = dir + "/original", b = dir + "/actual";
  try {
    Deno.writeTextFileSync(a, "é\r\n");
    Deno.writeTextFileSync(b, "é\n");
    const report = await proofReport(a, b);
    assertEquals(report.code, 1, "line ending");
    assert(report.text.includes("原文・読込ともにバイト一致"), "proof replay");
    const document = dir + "/proof.rtf";
    Deno.writeTextFileSync(
      document,
      proofRtf("é\r\n", "AdlaireSans-Regular", 12),
    );
    const bound = await proofReport(a, b, document);
    assert(
      bound.text.includes(await digest(Deno.readFileSync(document))) &&
        bound.code === 1,
      "document identity",
    );
    let duplicate = false;
    try {
      await proofReport(a, b, b);
    } catch (error) {
      duplicate = String(error).includes("separate source");
    }
    assert(duplicate, "source must not be the readback");
    assert(
      report.text.includes(await digest(Deno.readFileSync(a))) &&
        report.text.includes(await digest(Deno.readFileSync(b))),
      "both byte digests",
    );
    assertEquals(
      report.sha256,
      await digest(new TextEncoder().encode(report.text)),
      "Markdown digest",
    );
    Deno.writeTextFileSync(b, "é\r\n");
    assertEquals((await proofReport(a, b)).code, 0, "match");
    const read = Deno.readFileSync;
    for (const target of [a, b]) {
      let changed = false;
      const io = {
        ...Deno,
        readFileSync(path: string) {
          const data = read(path);
          if (path === b && !changed) {
            changed = true;
            Deno.writeTextFileSync(target, "è\r\n");
          }
          return data;
        },
      };
      await withGlobals({ Deno: io }, () => {
        rejects(() => compareProofFiles(a, b), "changed");
        return Promise.resolve();
      });
      assertEquals(
        Deno.readTextFileSync(target),
        "è\r\n",
        "concurrent edit preserved",
      );
      Deno.writeTextFileSync(target, "é\r\n");
    }
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
