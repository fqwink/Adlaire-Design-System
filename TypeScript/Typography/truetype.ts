import {
  ascent,
  descent,
  type Face,
  fontVersion,
  type Glyph,
  isMark,
  isSpace,
  type Point,
  revision,
  unicodeRanges,
  validCode,
} from "./source.ts";

// Big-endian OpenType fields. Reject overflow instead of silently wrapping a
// coordinate, count or offset. This writer only emits simple, unhinted glyphs.
class Bytes {
  private storage: Uint8Array;
  constructor(capacity = 256) {
    this.storage = new Uint8Array(capacity);
  }
  private used = 0;
  get size() {
    return this.used;
  }
  get data() {
    return this.storage.subarray(0, this.used);
  }
  byte(n: number) {
    if (this.used === this.storage.length) {
      const next = new Uint8Array(2 * this.used);
      next.set(this.storage);
      this.storage = next;
    }
    this.storage[this.used++] = n;
  }
  u16(...values: number[]) {
    for (const n of values) {
      if (!Number.isInteger(n) || n < 0 || n > 65535) {
        throw Error("Invalid uint16: " + n);
      }
      this.byte(n >>> 8);
      this.byte(n & 255);
    }
    return this;
  }
  i16(...values: number[]) {
    for (const n of values) {
      if (!Number.isInteger(n) || n < -32768 || n > 32767) {
        throw Error("Invalid int16: " + n);
      }
      this.u16(n & 65535);
    }
    return this;
  }
  u32(...values: number[]) {
    for (const n of values) {
      if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) {
        throw Error("Invalid uint32: " + n);
      }
      this.u16(n >>> 16, n & 65535);
    }
    return this;
  }
  text(s: string) {
    for (const c of s) this.byte(c.charCodeAt(0));
    return this;
  }
  pad() {
    while (this.size % 4) this.byte(0);
    return this;
  }
}

function sum(b: Bytes) {
  const a = b.data;
  let result = 0;
  for (let i = 0; i < b.size; i += 4) {
    result = (result +
      ((a[i] << 24) | (a[i + 1] << 16) | (a[i + 2] << 8) | a[i + 3])) >>> 0;
  }
  return result;
}
function bounds(points: Iterable<Point>) {
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    bottom = Math.min(bottom, y);
    right = Math.max(right, x);
    top = Math.max(top, y);
  }
  return [left, bottom, right, top];
}
function writeGlyph(b: Bytes, glyph: Glyph, points: Point[], box: number[]) {
  b.i16(glyph.contours.length, ...box);
  let end = -1;
  for (const loop of glyph.contours) {
    let area = 0;
    let previous = loop.at(-1)!;
    for (const point of loop) {
      const [x, y] = point;
      if (
        point.length !== 2 || !Number.isInteger(x) || !Number.isInteger(y) ||
        (previous[0] === x && previous[1] === y)
      ) throw Error("Invalid contour point: " + glyph.code);
      area += previous[0] * y - previous[1] * x;
      previous = point;
    }
    if (loop.length < 3 || area === 0) {
      throw Error("Degenerate contour: " + glyph.code);
    }
    b.u16(end += loop.length);
  }
  b.u16(0); // instruction length
  // A zero delta takes no bytes. For short deltas the same bit is the sign.
  let x = 0, y = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], dx = p[0] - x, dy = p[1] - y;
    const flags = (i === 0 && glyph.contours.length > 1 ? 0x41 : 1) |
      (dx === 0 ? 16 : Math.abs(dx) > 255 ? 0 : dx > 0 ? 18 : 2) |
      (dy === 0 ? 32 : Math.abs(dy) > 255 ? 0 : dy > 0 ? 36 : 4);
    b.byte(flags);
    x = p[0];
    y = p[1];
  }
  for (let axis = 0; axis < 2; axis++) {
    let last = 0;
    for (const p of points) {
      const d = p[axis] - last;
      if (d !== 0) {
        if (Math.abs(d) <= 255 && Number.isInteger(d)) b.byte(Math.abs(d));
        else b.i16(d);
      }
      last = p[axis];
    }
  }
  b.pad();
}

function search(count: number, unit: number) {
  const exponent = Math.floor(Math.log2(count));
  const range = (1 << exponent) * unit;
  return [range, exponent, count * unit - range];
}
function characterMap(glyphs: Glyph[]) {
  // GIDs follow sorted scalar values, with zero reserved for .notdef.
  const runs: { start: number; end: number; gid: number }[] = [];
  for (const [i, { code }] of glyphs.entries()) {
    const last = runs.at(-1);
    if (!validCode(code) || (last && code <= last.end)) {
      throw Error("Invalid or unordered character " + code);
    }
    if (last && code === last.end + 1) last.end = code;
    else runs.push({ start: code, end: code, gid: i + 1 });
  }
  const bmp = runs.filter((r) => r.start < 0xffff);
  bmp.push({ start: 0xffff, end: 0xffff, gid: 0 });
  const n = bmp.length, length = 16 + 8 * n;
  if (length > 65535) throw Error("cmap format 4 length overflow");
  const base = 36, full = base + length;
  const b = new Bytes().u16(0, 4);
  for (
    const [platform, encoding, offset] of [[0, 3, base], [0, 4, full], [
      3,
      1,
      base,
    ], [3, 10, full]]
  ) {
    b.u16(platform, encoding).u32(offset);
  }
  b.u16(4, length, 0, 2 * n, ...search(n, 2));
  for (const r of bmp) b.u16(r.end);
  b.u16(0);
  for (const r of bmp) b.u16(r.start);
  for (const r of bmp) b.u16((r.gid - r.start) & 65535);
  for (const _ of bmp) b.u16(0);
  b.u16(12, 0).u32(16 + 12 * runs.length, 0, runs.length);
  for (const r of runs) b.u32(r.start, r.end, r.gid);
  return b;
}
function names(face: Face) {
  const style = face.weight === 800 ? "ExtraBold" : "Regular";
  const ps = face.family.replaceAll(" ", "") + "-" + style;
  const strings: [number, string][] = [
    [1, face.weight === 800 ? face.family + " ExtraBold" : face.family],
    [2, "Regular"],
    [3, "Adlaire Group:" + fontVersion + ":" + ps],
    [4, face.family + " " + style],
    [5, "Version " + fontVersion],
    [6, ps],
    [8, "Adlaire Group"],
    [16, face.family],
    [17, style],
  ];
  const b = new Bytes().u16(0, strings.length, 6 + 12 * strings.length);
  const pool = new Bytes();
  for (const [id, value] of strings) {
    b.u16(3, 1, 0x409, id, value.length * 2, pool.size);
    for (const c of value) pool.u16(c.charCodeAt(0));
  }
  for (const byte of pool.data) b.byte(byte);
  return b;
}

// One ccmp ligature lookup shared by default, Han, kana and Latin scripts.
// Only the shaping engine sees substitutions. Input scalars are untouched.
function composition(glyphs: Glyph[]) {
  const ids = new Map(glyphs.map((g, i) => [g.code, i + 1]));
  const groups = new Map<number, number[][]>();
  for (const { code } of glyphs) {
    const seq = Array.from(
      String.fromCodePoint(code).normalize("NFD"),
      (c) => c.codePointAt(0)!,
    );
    if (seq.length !== 2 || !isMark(seq[1])) continue;
    const base = ids.get(seq[0]), mark = ids.get(seq[1]);
    if (!base || !mark) continue;
    const pairs = groups.get(base) ?? [];
    pairs.push([ids.get(code)!, mark]);
    groups.set(base, pairs);
  }
  if (!groups.size) return;
  const bases = [...groups.keys()].sort((a, b) => a - b);
  const b = new Bytes().u32(0x10000).u16(10, 48, 62);
  b.u16(4);
  for (const tag of ["DFLT", "hani", "kana", "latn"]) b.text(tag).u16(26);
  b.u16(4, 0, 0, 0xffff, 1, 0);
  b.u16(1).text("ccmp").u16(8, 0, 1, 0);
  b.u16(1, 4, 4, 0, 1, 8);
  // LigatureSubst format 1. Set offsets are relative to the subtable.
  const coverage = 6 + 2 * bases.length;
  b.u16(1, coverage, bases.length);
  let offset = coverage + 4 + 2 * bases.length;
  for (const base of bases) {
    b.u16(offset);
    offset += 2 + 8 * groups.get(base)!.length;
  }
  b.u16(1, bases.length, ...bases);
  for (const base of bases) {
    const pairs = groups.get(base)!;
    b.u16(pairs.length, ...pairs.map((_, j) => 2 + 2 * pairs.length + 6 * j));
    for (const [out, mark] of pairs) b.u16(out, 2, mark);
  }
  return b;
}

function metrics(face: Face, context: number) {
  const total = face.glyphs.reduce((sum, g) => sum + g.advance, 0);
  const spacing = face.glyphs.filter((g) => g.advance > 0).length;
  const average = spacing ? Math.round(total / spacing) : 0;
  const b = new Bytes().u16(4).i16(average).u16(face.weight, 5, 0)
    .i16(936, 1008, 0, 202, 936, 1008, 0, 490, 72, 380, 0);
  b.u32(0, 0).u16(0);
  const last = face.glyphs.at(-1)!.code;
  b.u32(...unicodeRanges(face.glyphs)).text("    ")
    .u16(0xc0, Math.min(65535, face.glyphs[0].code), Math.min(65535, last))
    .i16(ascent, descent, 0).u16(ascent, -descent)
    .u32(0, 0).i16(740, 1000).u16(0, 0x20, context);
  return b;
}
const missing: Glyph = {
  code: 0,
  advance: 720,
  contours: [[[80, 0], [80, 1000], [640, 1000], [640, 0]], [
    [140, 60],
    [580, 60],
    [580, 940],
    [140, 940],
  ]],
};
export function makeFont(face: Face): Uint8Array {
  if (!face.glyphs.length || face.glyphs.length >= 65535) {
    throw Error("Invalid glyph count");
  }
  const cmap = characterMap(face.glyphs);
  const glyphs = [missing, ...face.glyphs];
  // Estimate storage for short deltas. Bytes grows for larger records.
  // Each simple glyph uses 12 header
  // bytes, two per contour end and up to five per point (flag and two deltas).
  let capacity = 0;
  for (const { contours } of glyphs) {
    if (!contours.length) continue;
    let size = 12 + 2 * contours.length;
    for (const loop of contours) size += 3 * loop.length;
    capacity += Math.ceil(size / 4) * 4;
  }
  const count = glyphs.length;
  const glyf = new Bytes(capacity),
    loca = new Bytes(4 * (count + 1)),
    hmtx = new Bytes(4 * count);
  let minY = Infinity, maxY = -Infinity;
  let minLeft = Infinity, minRight = Infinity, maxExtent = -Infinity;
  let maxAdvance = 0, maxPoints = 0, maxContours = 0;
  // Reuse scratch storage across glyphs instead of flattening every contour
  // into a freshly allocated array on both reproducibility passes.
  const pts: Point[] = [];
  for (const g of glyphs) {
    pts.length = 0;
    for (const loop of g.contours) for (const point of loop) pts.push(point);
    if (
      isSpace(g.code) !== (g.contours.length === 0) ||
      (g.contours.length > 0 && !pts.length) ||
      (isMark(g.code) ? g.advance !== 0 : g.advance <= 0) ||
      (g.code === 0x3000 && g.advance !== 1440)
    ) {
      throw Error("Invalid space or outline: " + g.code);
    }
    loca.u32(glyf.size);
    // Both spaces have metrics but no glyf data. Exclude them from ink extents.
    const box = pts.length ? bounds(pts) : null;
    maxAdvance = Math.max(maxAdvance, g.advance);
    if (box) {
      minY = Math.min(minY, box[1]);
      maxY = Math.max(maxY, box[3]);
      minLeft = Math.min(minLeft, box[0]);
      minRight = Math.min(minRight, g.advance - box[2]);
      maxExtent = Math.max(maxExtent, box[2]);
      maxPoints = Math.max(maxPoints, pts.length);
      maxContours = Math.max(maxContours, g.contours.length);
      writeGlyph(glyf, g, pts, box);
    }
    hmtx.u16(g.advance).i16(box?.[0] ?? 0);
  }
  loca.u32(glyf.size);
  // Fixed revision and timestamp make equal inputs reproducible.
  const stamp = 3880915200; // 2026-12-24 UTC, in seconds since 1904-01-01
  const head = new Bytes().u32(
    0x10000,
    Math.round(revision * 65536 / 1000),
    0,
    0x5f0f3cf5,
  ).u16(3, 1440)
    .u32(0, stamp, 0, stamp).i16(minLeft, minY, maxExtent, maxY)
    .u16(0, 8).i16(2, 1, 0);
  const hhea = new Bytes().u32(0x10000).i16(ascent, descent, 0)
    .u16(maxAdvance)
    .i16(
      minLeft,
      minRight,
      maxExtent,
      1,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    ).u16(count);
  const maxp = new Bytes().u32(0x10000).u16(
    count,
    maxPoints,
    maxContours,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  );
  const post = new Bytes().u32(0x30000, 0).i16(-110, 60).u32(
    face.family === "Adlaire Mono" ? 1 : 0,
    0,
    0,
    0,
    0,
  );
  const gsub = composition(face.glyphs);
  const tables = Object.entries({
    ...(gsub ? { GSUB: gsub } : {}),
    "OS/2": metrics(face, gsub ? 2 : 1),
    cmap,
    glyf,
    head,
    hhea,
    hmtx,
    loca,
    maxp,
    name: names(face),
    post,
  });
  const directory = new Bytes().u32(0x10000).u16(
    tables.length,
    ...search(tables.length, 16),
  );
  let pos = 12 + 16 * tables.length, adjust = 0;
  let tableSum = 0;
  for (const [tag, t] of tables) {
    // sum() already treats the last partial word as zero-padded.
    const checksum = sum(t);
    directory.text(tag).u32(checksum, pos, t.size);
    tableSum = (tableSum + checksum) >>> 0;
    if (tag === "head") adjust = pos + 8;
    pos += t.pad().size;
  }
  // Copy directly into the final buffer. A glyf table can exceed the
  // runtime's argument limit even when all individual records are small.
  const data = new Uint8Array(pos);
  data.set(directory.data);
  let offset = directory.size;
  const checksum = (sum(directory) + tableSum) >>> 0;
  for (const [, t] of tables) {
    data.set(t.data, offset);
    offset += t.size;
  }
  new DataView(data.buffer).setUint32(
    adjust,
    (0xb1b0afba - checksum) >>> 0,
  );
  return data;
}
