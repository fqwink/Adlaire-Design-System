import {
  ascent,
  descent,
  type Face,
  type Glyph,
  type Point,
} from "./source.ts";

// Big-endian OpenType fields. Reject overflow instead of silently wrapping a
// coordinate, count or offset. This writer only emits simple, unhinted glyphs.
class Bytes {
  readonly data: number[] = [];
  get size() {
    return this.data.length;
  }
  u16(...values: number[]) {
    for (const n of values) {
      if (!Number.isInteger(n) || n < 0 || n > 65535) {
        throw Error("Invalid uint16: " + n);
      }
      this.data.push(n >>> 8, n & 255);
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
    for (const c of s) this.data.push(c.charCodeAt(0));
    return this;
  }
  pad() {
    while (this.size % 4) this.data.push(0);
    return this;
  }
}

function sum(b: Bytes) {
  let result = 0;
  for (let i = 0; i < b.size; i += 4) {
    const a = b.data;
    result = (result +
      ((a[i] << 24) | (a[i + 1] << 16) | (a[i + 2] << 8) | a[i + 3])) >>> 0;
  }
  return result;
}
function bounds(points: Point[]) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
function writeGlyph(b: Bytes, glyph: Glyph) {
  const points = glyph.contours.flat();
  b.i16(glyph.contours.length, ...bounds(points));
  let end = -1;
  for (const loop of glyph.contours) b.u16(end += loop.length);
  b.u16(0); // instruction length
  // All points are on the curve. Mark possible stroke overlap on the first flag.
  for (let i = 0; i < points.length; i++) {
    b.data.push(i === 0 && glyph.contours.length > 1 ? 0x41 : 1);
  }
  for (const axis of [0, 1]) {
    let last = 0;
    for (const p of points) {
      b.i16(p[axis] - last);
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
  // One format 4 segment per character, shared by Unicode and Windows.
  const codes = glyphs.map((g) => g.code).concat(0xffff);
  const n = codes.length;
  const b = new Bytes().u16(0, 2, 0, 3).u32(20).u16(3, 1).u32(20);
  b.u16(4, 16 + n * 8, 0, n * 2, ...search(n, 2), ...codes, 0, ...codes);
  codes.forEach((code, i) =>
    b.u16(code === 0xffff ? 1 : (i + 1 - code) & 65535)
  );
  return b.u16(...codes.map(() => 0));
}
function names(face: Face) {
  const style = face.weight === 800 ? "ExtraBold" : "Regular";
  const ps = face.family.replaceAll(" ", "") + "-" + style;
  const strings: [number, string][] = [
    [1, face.weight === 800 ? face.family + " ExtraBold" : face.family],
    [2, "Regular"],
    [3, "Adlaire Group:0.002:" + ps],
    [4, face.family + " " + style],
    [5, "Version 0.002"],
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
  b.data.push(...pool.data);
  return b;
}

function metrics(face: Face) {
  const widths = face.glyphs.map((g) => g.advance);
  const average = Math.round(widths.reduce((a, b) => a + b, 0) / widths.length);
  // OS/2 v4. Basic Latin, Hiragana and CJK Unified Ideographs intersect the pilot.
  const b = new Bytes().u16(4).i16(average).u16(face.weight, 5, 0)
    .i16(936, 1008, 0, 202, 936, 1008, 0, 490, 72, 380, 0);
  b.data.push(...Array(10).fill(0));
  b.u32(1, (1 << 17) | (1 << 27), 0, 0).text("    ")
    .u16(0xc0, face.glyphs[0].code, face.glyphs.at(-1)!.code)
    .i16(ascent, descent, 0).u16(ascent, -descent)
    .u32(0, 0).i16(740, 1000).u16(0, 0x20, 1);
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
  const glyphs = [missing, ...face.glyphs];
  const glyf = new Bytes(), loca = new Bytes(), hmtx = new Bytes();
  const points = glyphs.map((g) => g.contours.flat());
  // U+0020 has metrics but no glyf data. Exclude it from ink extents.
  const boxes = points.map((pts, i) => {
    const g = glyphs[i];
    if ((g.code === 0x20) !== (pts.length === 0) || g.advance <= 0) {
      throw Error("Invalid space or outline: " + g.code);
    }
    return pts.length ? bounds(pts) : null;
  });
  const extents = boxes.flatMap((b, i) =>
    b ? [[b[0], glyphs[i].advance - b[2], b[2]]] : []
  );
  const count = glyphs.length;
  for (const [i, g] of glyphs.entries()) {
    loca.u32(glyf.size);
    if (boxes[i]) writeGlyph(glyf, g);
    hmtx.u16(g.advance).i16(boxes[i]?.[0] ?? 0);
  }
  loca.u32(glyf.size);
  // Fixed revision and timestamp make equal inputs reproducible.
  const stamp = 3880915200; // 2026-12-24 UTC, in seconds since 1904-01-01
  const head = new Bytes().u32(0x10000, 131, 0, 0x5f0f3cf5).u16(3, 1440)
    .u32(0, stamp, 0, stamp).i16(...bounds(points.flat()))
    .u16(0, 8).i16(2, 1, 0);
  const hhea = new Bytes().u32(0x10000).i16(ascent, descent, 0)
    .u16(Math.max(...glyphs.map((g) => g.advance)))
    .i16(
      Math.min(...extents.map((b) => b[0])),
      Math.min(...extents.map((b) => b[1])),
      Math.max(...extents.map((b) => b[2])),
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
    Math.max(...points.map((p) => p.length)),
    Math.max(...glyphs.map((g) => g.contours.length)),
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
  const tables = Object.entries({
    "OS/2": metrics(face),
    cmap: characterMap(face.glyphs),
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
  for (const [tag, t] of tables) {
    directory.text(tag).u32(sum(t), pos, t.size);
    if (tag === "head") adjust = pos + 8;
    pos += t.pad().size;
  }
  for (const [, t] of tables) directory.data.push(...t.data);
  const data = Uint8Array.from(directory.data);
  new DataView(data.buffer).setUint32(
    adjust,
    (0xb1b0afba - sum(directory)) >>> 0,
  );
  return data;
}
