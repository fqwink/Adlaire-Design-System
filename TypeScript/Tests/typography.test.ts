import { assert, assertEquals } from "./assertions.ts";
import { generateTrial } from "../Typography/index.ts";
import {
  digest,
  parseSources,
  type Point,
  readSources,
  trial,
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

Deno.test("Typography: five faces cover exactly the first nine lines of the specimen", async () => {
  const lines = Deno.readTextFileSync("Docs/Master_Spec")
    .split("### 書体の共通試験文\n")[1].split("```text\n")[1]
    .split("\n").slice(0, 9);
  const codes = [...new Set(lines.join(""))].sort();
  assertEquals(codes.length, 32, "32 distinct characters");
  assertEquals(codes.join(""), trial, "trial order");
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
      face.glyphs.map((g) => String.fromCodePoint(g.code)),
      codes,
      "coverage",
    );
    assert(
      face.glyphs.every((g) =>
        g.advance > 0 && ((g.code === 32) === (g.contours.length === 0))
      ),
      "only space can be empty",
    );
    const widths = new Map(
      face.glyphs.map((g) => [String.fromCodePoint(g.code), g.advance]),
    );
    const width = (s: string) =>
      [...s].reduce((sum, c) => sum + widths.get(c)!, 0);
    assertEquals(
      width("Adlaire Group") - width("AdlaireGroup"),
      width(" "),
      "space advance",
    );
    for (const line of lines) {
      assert(width(line) > 0, "missing character " + line);
    }
    const bytes = makeFont(face);
    verifyFont(bytes, face);
    assertEquals([...bytes], [...makeFont(face)], "reproducible TTF");
  }
  const mono = faces[3].glyphs;
  assert(
    mono.every((g) => g.advance === (g.code < 128 ? 720 : 1440)),
    "mono widths",
  );
  assertEquals(faces[0].glyphs[1].contours.length, 3, "Sans zero includes dot");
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
  const part = a[1].parts.pop();
  check("invalid parts");
  a[1].parts.push(part);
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

Deno.test("Typography: prohibit missing ink and visible U+0020 in the TTF", async () => {
  const [face] = await readSources();
  const bytes = makeFont(face);
  const [space, zero] = face.glyphs;
  space.contours = zero.contours;
  rejects(() => makeFont(face), "Invalid space");
  rejects(() => verifyFont(bytes, face), "space outline");
  space.contours = [];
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
  rejects(() => parseSources(text, rows.slice(0, -1)), "513");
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
  rejects(() => parseSources(JSON.stringify(spare), rows), "missing drawings");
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
      assertEquals([...Deno.readFileSync(dir + "/" + file.name)], [
        ...originals[i],
      ], "preserve trial");
    }
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
