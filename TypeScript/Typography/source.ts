import { contractBytes, parseUniqueJson } from "../JavaScript/manifest.ts";

export type Point = [number, number];
export type Glyph = { code: number; advance: number; contours: Point[][] };
export type Face = { family: string; weight: number; glyphs: Glyph[] };
type Part = Record<string, unknown>;
type Drawing = { id: string; number: string; advance: number; parts: Part[] };
type Sheet = {
  key: string;
  family: string;
  weight: number;
  source: string;
  glyphs: Drawing[];
  additions: Drawing[];
};

const marks = [
  0x300,
  0x301,
  0x302,
  0x303,
  0x304,
  0x306,
  0x307,
  0x308,
  0x30a,
  0x30b,
  0x30c,
  0x323,
  0x326,
  0x327,
  0x328,
  0x331,
  0x338,
  0x3099,
  0x309a,
];
export function isMark(code: number) {
  return marks.includes(code);
}

export function isSpace(code: number) {
  return code === 0x20 || code === 0x3000;
}
export const ascent = 1160, descent = -340;
const families = ["Sans", "Round", "Serif", "Mono", "Display"];
const utf8 = new TextDecoder("utf-8", { fatal: true });
const inventory = JSON.parse(utf8.decode(contractBytes)).assetInventory;
export const { characterCount, revision }: {
  characterCount: number;
  revision: number;
} = inventory.typography;
export const fontVersion = "0." + String(revision).padStart(3, "0");
export function validCode(code: number) {
  return Number.isInteger(code) && code >= 0x20 && code <= 0x10ffff &&
    !(code >= 0xd800 && code <= 0xdfff) && (code & 65535) < 0xfffe;
}

// OS/2 v4 Unicode range bits for the blocks used by the trial repertoire.
const blocks = [
  [0, 0x20, 0x7f],
  [1, 0x80, 0xff],
  [2, 0x100, 0x17f],
  [3, 0x180, 0x24f],
  [6, 0x300, 0x36f],
  [29, 0x1e00, 0x1eff],
  [31, 0x2000, 0x206f],
  [33, 0x20a0, 0x20cf],
  [35, 0x2100, 0x214f],
  [36, 0x2150, 0x218f],
  [37, 0x2190, 0x21ff],
  [38, 0x2200, 0x22ff],
  [39, 0x2300, 0x23ff],
  [42, 0x2460, 0x24ff],
  [45, 0x25a0, 0x25ff],
  [46, 0x2600, 0x26ff],
  [47, 0x2700, 0x27bf],
  [48, 0x3000, 0x303f],
  [49, 0x3040, 0x309f],
  [50, 0x30a0, 0x30ff],
  [54, 0x3200, 0x32ff],
  [57, 0x10000, 0x10ffff],
  [59, 0x3400, 0x4dbf],
  [59, 0x4e00, 0x9fff],
  [59, 0x20000, 0x2a6df],
  [68, 0xff00, 0xffef],
];
export function unicodeRanges(glyphs: Glyph[]) {
  const flags = [0, 0, 0, 0];
  for (const [bit, lo, hi] of blocks) {
    if (glyphs.some(({ code }) => code >= lo && code <= hi)) {
      flags[bit >>> 5] |= 1 << (bit % 32);
    }
  }
  return flags.map((v) => v >>> 0);
}

export async function digest(data: Uint8Array) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...bytes].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error("[Typography] " + message);
}

function hasKeys(value: unknown, keys: string[]) {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
}

function drawingRecord(g: Drawing) {
  return hasKeys(g, ["id", "number", "advance", "parts"]) &&
    typeof g.id === "string" && typeof g.number === "string";
}

export function readSources() {
  return mapSources((face) => face);
}

// A donor edit can change a mark, and a component edit can affect a
// decomposed input even when its precomposed outline stays the same.
export function affectedCodes(changed: Iterable<number>, codes: number[]) {
  const affected = new Set(changed);
  const available = new Set(codes);
  for (const code of affected) {
    check(available.has(code), "unknown changed code");
  }
  for (const mark of marks) {
    const key = mark.toString(16).toUpperCase().padStart(4, "0");
    const ref = inventory.typography.markDonors[key];
    if (available.has(mark) && ref && affected.has(ref[1].codePointAt(0))) {
      affected.add(mark);
    }
  }
  return codes.filter((code) => {
    const parts = [...String.fromCodePoint(code).normalize("NFD")];
    return affected.has(code) || (parts.length === 2 &&
      parts.some((c) => affected.has(c.codePointAt(0)!)));
  });
}

// Compare every glyph, including unchanged dependants. Never derive the
// allowed change set from the observed differences.
export function compareGlyphChanges(
  before: Face,
  after: Face,
  planned: Iterable<number>,
) {
  check(
    before.family === after.family && before.weight === after.weight &&
      before.glyphs.length === after.glyphs.length,
    "changed face or inventory",
  );
  const codes = before.glyphs.map((g) => g.code);
  check(new Set(codes).size === codes.length, "duplicate glyph code");
  const affected = affectedCodes(planned, codes);
  const allowed = new Set(affected);
  const changed: number[] = [], unexpected: number[] = [];
  for (const [index, a] of before.glyphs.entries()) {
    const b = after.glyphs[index];
    check(a.code === b.code, "glyph order " + index);
    if (a.advance !== b.advance || !sameOutline(a.contours, b.contours)) {
      changed.push(a.code);
      if (!allowed.has(a.code)) unexpected.push(a.code);
    }
  }
  return { affected, changed, unexpected };
}

// Consume one face at a time so verification need not retain every contour.
export async function mapSources<T>(consume: (face: Face, index: number) => T) {
  const { data, rows } = await verifiedInputs();
  return mapDrawings(utf8.decode(data), rows, consume);
}

// Recheck the inputs after the last file is written without reconstructing
// every contour a second time.
export async function verifiedInputs() {
  const path = "Brand/adlaire-type-sources.json";
  const spec = Deno.readTextFileSync("Docs/Master_Spec");
  const metadata = inventory.typography;
  check(metadata.source === path, "source path");
  async function read(file: string, record: { bytes: number; sha256: string }) {
    check(Deno.lstatSync(file).isFile, "expected a file: " + file);
    const data = Deno.readFileSync(file);
    check(
      record.bytes === data.length && record.sha256 === await digest(data),
      "changed input: " + file,
    );
    return data;
  }
  for (
    const file of [
      "Brand/adlaire-brand-type-abc.svg",
      "Brand/adlaire-brand-type-de.svg",
    ]
  ) {
    const record = inventory.brandMetadata[file];
    await read(file, record);
    check(spec.includes(record.sha256), "specimen not listed: " + file);
  }
  const rows = spec.split("\n").filter((row) => /^\| \d+ \| U\+/.test(row));
  check(
    rows.length === characterCount &&
      await digest(new TextEncoder().encode(rows.join("\n"))) ===
        metadata.ledgerSha256,
    "ledger mismatch",
  );
  return { data: await read(path, metadata), rows };
}

// Only the original specimen sheets' drawing vocabulary is accepted. The samples
// use 100 design units per cap height. 1440 font units span a full-width cell.
export function parseSources(text: string, rows: string[]): Face[] {
  return mapDrawings(text, rows, (face) => face);
}

// The ledger escapes Markdown delimiters with decimal character references.
function ledgerSymbol(code: number) {
  if (code === 0x20) return "半角空白";
  if (code === 0x3000) return "全角空白";
  if (isMark(code)) return "&#" + code + ";";
  const value = String.fromCodePoint(code);
  return "|&<>\\`".includes(value) ? "&#" + code + ";" : "`" + value + "`";
}

// Most donors end in the mark itself. The diaeresis has two dots and
// the slash of ≠ is the last subpath of the same stroke as the two bars.
function checkMarkParts(code: number, drawing: Drawing, donor: Drawing) {
  const label = "mark parts " + drawing.id;
  const count = code === 0x308 ? 2 : 1;
  check(drawing.parts.length === count && Array.isArray(donor.parts), label);
  const expected = donor.parts.slice(-count);
  if (code === 0x338) {
    const path = expected[0]?.d;
    check(
      donor.parts.length === 1 && typeof path === "string" &&
        path.split("M").length === 4,
      label,
    );
    expected[0] = { ...expected[0], d: path.slice(path.lastIndexOf("M")) };
  } else {
    check(donor.parts.length > count, label);
  }
  check(
    expected.every((part, i) =>
      hasKeys(drawing.parts[i], Object.keys(part)) &&
      Object.entries(part).every(([key, value]) =>
        drawing.parts[i][key] === value
      )
    ),
    label,
  );
}

export function mapDrawings<T>(
  text: string,
  rows: string[],
  consume: (face: Face, index: number) => T,
): T[] {
  const donors = new Map<number, number>();
  const references = inventory.typography.markDonors;
  const required = new Map<string, string>();
  const numbers = new Map<number, string>();
  const codes = new Set<number>();
  for (const [i, row] of rows.entries()) {
    const columns = row.slice(2, -2).split(" | ");
    const [number, unicode, symbol, category, usage, marks] = columns;
    check(
      row.startsWith("| ") && row.endsWith(" |") && columns.length === 6 &&
        category.trim() && usage.trim() && /^(?:―|[A-E]+)$/.test(marks) &&
        [...marks].sort().join("") === marks,
      "ledger row " + number,
    );
    const code = Number.parseInt(unicode.slice(2), 16);
    check(
      number === String(i + 1).padStart(3, "0") &&
        validCode(code) &&
        unicode === "U+" + code.toString(16).toUpperCase().padStart(4, "0") &&
        symbol === ledgerSymbol(code) &&
        !codes.has(code),
      "ledger row " + number,
    );
    if (isMark(code)) {
      const parts = [...usage.normalize("NFD")];
      const donor = usage.codePointAt(0)!;
      const ref = references[unicode.slice(2)];
      check(
        Array.isArray(ref) && ref.length === 2 && ref[1] === usage &&
          numbers.get(donor) === ref[0] && category === "結合記号" &&
          marks === "―" &&
          [...usage].length === 1 && codes.has(donor) && parts.length === 2 &&
          parts[1].codePointAt(0) === code && !donors.has(code),
        "mark donor " + number,
      );
      donors.set(code, donor);
    }
    codes.add(code);
    numbers.set(code, number);
    if (marks === "―") continue;
    for (const letter of marks) {
      const id = "g" + "ABCDE".indexOf(letter) + "x" + code;
      check(
        "ABCDE".includes(letter) && !required.has(id),
        "duplicate or unknown face: " + id,
      );
      required.set(id, number);
    }
  }
  check(
    codes.size === characterCount && required.size === 131,
    "expected " + characterCount + " ledger characters and 131 drawings",
  );
  if (revision >= 16) {
    check(
      Object.keys(references).length === marks.length &&
        marks.every((m, i) => numbers.get(m) === String(10001 + i)),
      "mark ledger",
    );
  }
  const targets = [...codes].sort((a, b) => a - b);
  check(
    numbers.get(0x20) === "001" && numbers.get(0x3000) === "509",
    "ledger spaces",
  );
  check(
    numbers.get(0x7a0e) === "999" && numbers.get(0x984d) === "1000",
    "ledger boundary",
  );
  const source = parseUniqueJson(text) as {
    version: number;
    status: string;
    faces: Sheet[];
  };
  check(
    hasKeys(source, ["version", "status", "faces"]) &&
      source.version === revision &&
      Number.isInteger(revision) && revision >= 7 && revision <= 19 &&
      characterCount ===
        (revision >= 16
          ? 10019
          : revision >= 12
          ? 10000
          : [1250, 2000, 4000, 6000, 8000][revision - 7]) &&
      source.status === "prototype" &&
      Array.isArray(source.faces) && source.faces.length === 5,
    "source version or face count",
  );
  const remaining = new Map(required);
  for (const [i, face] of source.faces.entries()) {
    const group = i < 3 ? "abc" : "de";
    check(
      hasKeys(face, [
        "key",
        "family",
        "weight",
        "source",
        "glyphs",
        "additions",
      ]) &&
        Array.isArray(face.glyphs) &&
        face.key === "ABCDE"[i] && face.family === "Adlaire " + families[i] &&
        face.source === "adlaire-brand-type-" + group + ".svg" &&
        face.weight === (i === 4 ? 800 : 400),
      "unexpected face " + i,
    );
    // Missing drawings come from the ledger, never from the supplied JSON.
    // An omitted specimen glyph cannot be replaced by an addition.
    const additions = targets.filter(
      (code) => !required.has("g" + i + "x" + code),
    );
    check(
      Array.isArray(face.additions) &&
        face.additions.length === additions.length &&
        face.additions.every((g, j) =>
          drawingRecord(g) && g.id === "g" + i + "x" + additions[j] &&
          g.number === numbers.get(additions[j])
        ),
      "unexpected additions " + face.family,
    );
    for (const drawing of face.glyphs) {
      check(drawingRecord(drawing), "unexpected drawing in " + face.family);
      const { id, number } = drawing;
      check(
        id.startsWith("g" + i + "x") && remaining.get(id) === number &&
          remaining.delete(id),
        "unexpected drawing " + id,
      );
    }
    check(
      face.glyphs.length + face.additions.length === targets.length,
      "incomplete pilot " + face.family,
    );
  }
  check(remaining.size === 0, "missing drawings");
  return source.faces.map((face, i) => {
    const glyphs: Glyph[] = [];
    const outlines = new Map<number, Glyph[]>();
    const originals = new Map(face.additions.map((g) => [g.id, g]));
    for (const drawing of [...face.glyphs, ...face.additions]) {
      const { id, advance, parts } = drawing;
      const code = Number(id.split("x")[1]);
      const narrow = code < 128 || (code >= 0xff61 && code <= 0xff9f) ||
        (code >= 0xc0 && code <= 0x24f && code !== 0xd7 && code !== 0xf7) ||
        (code >= 0x1e00 && code <= 0x1eff);
      const mark = isMark(code);
      const wide = !narrow && !mark;
      check(
        Number.isInteger(advance) &&
          (mark ? advance === 0 : advance > 0 && advance <= 1440 &&
            (!wide || advance === 1440) &&
            (i !== 3 || advance === (wide ? 1440 : 720))),
        "advance " + id,
      );
      const space = isSpace(code);
      check(
        Array.isArray(parts) && (space ? parts.length === 0 : parts.length > 0),
        "invalid parts " + id,
      );
      // Marks are drawn relative to the end of a preceding cell.
      let offset = wide && i !== 3 ? 120 : 0;
      if (mark) {
        const donor = donors.get(code)!;
        const original = originals.get("g" + i + "x" + donor);
        check(
          original && original.number === numbers.get(donor),
          "missing mark source",
        );
        checkMarkParts(code, drawing, original);
        offset = (original.advance === 1440 && i !== 3 ? 120 : 0) -
          original.advance;
      }
      const contours = parts.flatMap(outline).map((loop) => {
        const points: Point[] = [];
        for (const [x, y] of loop) {
          const p: Point = [
            Math.round(x * 10) + offset,
            1000 - Math.round(y * 10),
          ];
          check(
            p.every(Number.isSafeInteger) && p[0] >= (mark ? -1440 : 0) &&
              p[0] <= advance &&
              p[1] >= descent && p[1] <= ascent,
            "bounds " + id,
          );
          if (!same(p, points.at(-1))) points.push(p);
        }
        if (same(points[0], points.at(-1))) points.pop();
        check(
          points.length >= 3 && area(points) !== 0,
          "degenerate contour " + id,
        );
        return points;
      });
      check(space || contours.length > 0, "empty glyph " + id);
      const glyph = { code, advance, contours };
      if (!space) {
        // Index existing outlines without retaining a second, serialized copy.
        // A matching key is only a candidate. Compare every contour and point.
        const key = outlineKey(contours);
        const bucket = outlines.get(key);
        if (bucket) {
          for (const previous of bucket) {
            check(
              !sameOutline(previous.contours, contours),
              "duplicate outline " + id + " g" + i + "x" + previous.code,
            );
          }
          bucket.push(glyph);
        } else {
          outlines.set(key, [glyph]);
        }
      }
      glyphs.push(glyph);
    }
    // This is the private parsed sheet. Release its paths before allocating
    // the TrueType tables, without touching the caller's source or glyphs.
    face.glyphs.length = face.additions.length = 0;
    originals.clear();
    outlines.clear();
    return consume({
      family: face.family,
      weight: face.weight,
      glyphs: glyphs.sort((a, b) => a.code - b.code),
    }, i);
  });
}

function outlineKey(contours: Point[][]) {
  let key = contours.length;
  for (const loop of contours) {
    key = Math.imul(31, key) + loop.length;
    for (const [x, y] of loop) key = Math.imul(31, key) + x * 2048 + y;
  }
  return key | 0;
}

function sameOutline(a: Point[][], b: Point[][]) {
  return a.length === b.length &&
    a.every((loop, i) =>
      loop.length === b[i].length && loop.every((p, j) => same(p, b[i][j]))
    );
}

function same(a: Point, b?: Point) {
  return b && a[0] === b[0] && a[1] === b[1];
}
function mid(a: Point, b: Point): Point {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
function area(loop: Point[]) {
  return loop.reduce((sum, [x, y], i) => {
    const [u, v] = loop[(i + 1) % loop.length];
    return sum + x * v - y * u;
  }, 0);
}
function orient(loop: Point[], hole = false) {
  // Positive area in the SVG's downward y-axis becomes clockwise in TrueType.
  return (area(loop) < 0) === hole ? loop : loop.reverse();
}
function contains(loop: Point[], [x, y]: Point) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [a, b] = loop[i], [c, d] = loop[j];
    if ((b > y) !== (d > y) && x < a + (y - b) * (c - a) / (d - b)) {
      inside = !inside;
    }
  }
  return inside;
}

// Subdivide until the controls are within half a font unit of the chord.
function flatten(out: Point[], control: Point[], depth = 0) {
  const [x, y] = control[0], end = control.at(-1)!;
  const dx = end[0] - x, dy = end[1] - y;
  const length = Math.hypot(dx, dy);
  if (
    control.slice(1, -1).every(([a, b]) => {
      const t = length
        ? Math.max(
          0,
          Math.min(1, ((a - x) * dx + (b - y) * dy) / (length * length)),
        )
        : 0;
      return Math.hypot(a - x - t * dx, b - y - t * dy) <= 0.05;
    })
  ) {
    if (!same(end, out.at(-1))) out.push(end);
    return;
  }
  check(depth < 12, "curve too complex");
  const left = [control[0]], right = [end];
  while (control.length > 1) {
    control = control.slice(1).map((p, i) => mid(control[i], p));
    left.push(control[0]);
    right.unshift(control.at(-1)!);
  }
  flatten(out, left, depth + 1);
  flatten(out, right, depth + 1);
}

function paths(d: string) {
  const tokens = d.match(/[MLHVQCZlhvq]|-?\d+(?:\.\d+)?/g) ?? [];
  check(tokens.join("") === d.replaceAll(/[ \t\r\n]/g, ""), "unsupported path");
  const paths: { points: Point[]; closed: boolean }[] = [];
  let points: Point[] = [], cmd = "", i = 0;
  const num = () => {
    const v = Number(tokens[i++]);
    check(Number.isFinite(v), "path operand");
    return v;
  };
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
    if (cmd === "M") {
      points = [[num(), num()]];
      paths.push({ points, closed: false });
      cmd = "L";
      continue;
    }
    const start = points.at(-1);
    check(start && cmd && !paths.at(-1)!.closed, "missing move");
    if (cmd === "Z") {
      paths.at(-1)!.closed = true;
      if (same(points[0], start)) points.pop();
      cmd = "";
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const x = () => num() + (rel ? start[0] : 0),
      y = () => num() + (rel ? start[1] : 0);
    const point = (): Point => [x(), y()];
    switch (cmd.toUpperCase()) {
      case "H":
        points.push([x(), start[1]]);
        break;
      case "V":
        points.push([start[0], y()]);
        break;
      case "L":
        points.push(point());
        break;
      case "C":
        flatten(points, [start, point(), point(), point()]);
        break;
      case "Q":
        flatten(points, [start, point(), point()]);
        break;
      default:
        throw Error("unsupported command " + cmd);
    }
  }
  check(paths.length && paths.every((p) => p.points.length >= 2), "empty path");
  return paths;
}

function arc(
  center: Point,
  radius: number,
  angle: number,
  sweep: number,
): Point[] {
  check(Number.isFinite(radius) && radius > 0 && radius < 100, "arc radius");
  const steps = Math.ceil(Math.abs(sweep) * Math.sqrt(radius / 0.3));
  return Array.from({ length: steps }, (_, i) => {
    const a = angle + sweep * i / steps;
    return [center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)];
  });
}

// Offset each smooth centreline on both sides. A closed stroke has an
// outer loop and a counter, while an open stroke joins its sides at the caps.
function stroke(points: Point[], closed: boolean, part: Part, r: number) {
  const round = part["stroke-linecap"] === "round";
  check(
    r > 0 && r < 100 && (round || part["stroke-linecap"] === "butt"),
    "stroke style",
  );
  const n = points.length;
  const normals = points.slice(0, closed ? n : n - 1).map(
    ([x, y], i): Point => {
      const [u, v] = points[(i + 1) % n], length = Math.hypot(u - x, v - y);
      check(length > 0, "zero length segment");
      return [(y - v) / length, (u - x) / length];
    },
  );
  const side = (sign: number) =>
    points.flatMap(([x, y], i): Point[] => {
      const a = normals[(i + n - 1) % n] ?? normals[0], b = normals[i] ?? a;
      const dot = a[0] * b[0] + a[1] * b[1];
      const cross = a[0] * b[1] - a[1] * b[0];
      // At a sharp turn (e.g. ち), sweep the outer edge of a round join.
      // Smooth subdivisions and the inner edge use the offset intersection.
      if (
        part["stroke-linejoin"] === "round" && dot < 0.5 && sign * cross < 0
      ) {
        return [
          ...arc(
            [x, y],
            r,
            Math.atan2(sign * a[1], sign * a[0]),
            Math.atan2(cross, dot),
          ),
          [x + sign * r * b[0], y + sign * r * b[1]],
        ];
      }
      const scale = r * sign / (1 + dot);
      return [[x + scale * (a[0] + b[0]), y + scale * (a[1] + b[1])]];
    });
  const left = side(1), right = side(-1);
  if (closed) {
    const inner = area(points) > 0;
    return [orient(left, inner), orient(right, !inner)];
  }
  function cap(i: number, normal: Point) {
    return round
      ? arc(
        points[i],
        r,
        Math.atan2(normal[1], normal[0]) + (i === 0 ? Math.PI : 0),
        -Math.PI,
      )
      : [];
  }
  return [
    orient([
      ...left,
      ...cap(n - 1, normals.at(-1)!),
      ...right.reverse(),
      ...cap(0, normals[0]),
    ]),
  ];
}

function decimal(value: unknown) {
  check(
    typeof value === "string" && /^-?[0-9]+(?:\.[0-9]+)?$/.test(value) &&
      Number.isFinite(Number(value)),
    "expected decimal string",
  );
  return Number(value);
}

// Validate the exact drawing vocabulary before doing any numeric coercion.
export function outline(part: Part): Point[][] {
  check(part && typeof part === "object", "invalid part");
  if (part.kind === "rect") {
    check(
      hasKeys(part, ["kind", "x", "y", "width", "height", "rx", "fill"]) &&
        part.fill === "currentColor",
      "invalid rounded rectangle",
    );
    const x = decimal(part.x), y = decimal(part.y);
    const w = decimal(part.width),
      h = decimal(part.height),
      r = decimal(part.rx);
    check(r > 0 && 2 * r <= Math.min(w, h), "invalid rounded rectangle");
    const quarter = Math.PI / 2;
    const corner = (cx: number, cy: number, k: number): Point[] => [
      ...arc([cx, cy], r, k * quarter, quarter),
      [
        cx + r * Math.cos((k + 1) * quarter),
        cy + r * Math.sin((k + 1) * quarter),
      ],
    ];
    return [orient([
      ...corner(x + w - r, y + r, -1),
      ...corner(x + w - r, y + h - r, 0),
      ...corner(x + r, y + h - r, 1),
      ...corner(x + r, y + r, 2),
    ])];
  }
  if (part.kind === "circle") {
    check(
      hasKeys(part, ["kind", "cx", "cy", "r", "fill"]) &&
        part.fill === "currentColor",
      "invalid circle",
    );
    return [
      orient(
        arc(
          [decimal(part.cx), decimal(part.cy)],
          decimal(part.r),
          0,
          2 * Math.PI,
        ),
      ),
    ];
  }
  check(part.kind === "path", "unsupported pilot primitive");
  check(typeof part.d === "string", "missing path data");
  const lines = paths(part.d);
  if (Object.hasOwn(part, "stroke")) {
    check(
      hasKeys(part, [
        "kind",
        "d",
        "fill",
        "stroke",
        "stroke-width",
        "stroke-linecap",
        "stroke-linejoin",
      ]) && part.fill === "none" && part.stroke === "currentColor" &&
        (part["stroke-linejoin"] === "miter" ||
          part["stroke-linejoin"] === "round"),
      "stroke style",
    );
    const radius = decimal(part["stroke-width"]) / 2;
    return lines.flatMap((p) => stroke(p.points, p.closed, part, radius));
  }
  check(
    hasKeys(part, ["kind", "d", "fill", "fill-rule"]) &&
      part.fill === "currentColor" &&
      part["fill-rule"] === "evenodd" && lines.every((l) => l.closed),
    "expected closed fill",
  );
  return lines.map(({ points }) => {
    const depth = lines.filter((l) =>
      l.points !== points && contains(l.points, points[0])
    ).length;
    return orient(points, depth % 2 === 1);
  });
}
