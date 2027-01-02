import {
  ascent,
  descent,
  type Face,
  fontVersion,
  isMark,
  type Point,
  revision,
  unicodeRanges,
  validCode,
} from "./source.ts";

// This reader accepts the subset emitted for the static trial fonts only.
// The directory, mapping, metrics and coordinates are decoded from the bytes,
// without using the writer's offsets or regenerating the expected font.
function expect(condition: unknown, label: string): asserts condition {
  if (!condition) throw Error("[TTF] " + label);
}

function checksum(view: DataView, head = false) {
  let total = 0;
  for (let i = 0; i < view.byteLength; i += 4) {
    if (head && i === 8) continue;
    let word = 0;
    for (let j = i; j < i + 4; j++) {
      word = word * 256 + (j < view.byteLength ? view.getUint8(j) : 0);
    }
    total = (total + word) >>> 0;
  }
  return total;
}

function readTables(bytes: Uint8Array, hasComposition: boolean) {
  const count = hasComposition ? 11 : 10, limit = 12 + 16 * count;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(
    data.byteLength >= limit && data.getUint32(0) === 65536 &&
      data.getUint16(4) === count && data.getUint16(6) === 128 &&
      data.getUint16(8) === 3 && data.getUint16(10) === count * 16 - 128,
    "directory",
  );
  const tables = new Map<string, DataView>();
  let end = limit, previous = "";
  for (let i = 12; i < limit; i += 16) {
    const tag = String.fromCharCode(...bytes.subarray(i, i + 4));
    const offset = data.getUint32(i + 8), length = data.getUint32(i + 12);
    expect(
      tag > previous && offset === end && offset + length <= bytes.length,
      "table bounds " + tag,
    );
    const table = new DataView(bytes.buffer, bytes.byteOffset + offset, length);
    expect(
      checksum(table, tag === "head") === data.getUint32(i + 4),
      "checksum " + tag,
    );
    previous = tag;
    tables.set(tag, table);
    end = offset + Math.ceil(length / 4) * 4;
    for (let j = offset + length; j < end; j++) {
      expect(bytes[j] === 0, "table padding " + tag);
    }
  }
  expect(
    end === bytes.length && checksum(data) === 0xb1b0afba,
    "file checksum or size",
  );
  return (tag: string, length?: number) => {
    const t = tables.get(tag);
    expect(
      t && (length === undefined || t.byteLength === length),
      "missing or invalid " + tag,
    );
    return t;
  };
}

function readNames(table: DataView) {
  const names = new Map<number, string>();
  const ids = [1, 2, 3, 4, 5, 6, 8, 16, 17];
  const base = 6 + 12 * ids.length;
  expect(
    table.byteLength >= base && table.getUint16(0) === 0 &&
      table.getUint16(2) === ids.length && table.getUint16(4) === base,
    "name header",
  );
  let next = base;
  for (let i = 0; i < ids.length; i++) {
    const pos = 6 + i * 12,
      id = table.getUint16(pos + 6),
      length = table.getUint16(pos + 8);
    const start = base + table.getUint16(pos + 10);
    expect(
      table.getUint16(pos) === 3 && table.getUint16(pos + 2) === 1 &&
        table.getUint16(pos + 4) === 0x409 && id === ids[i] &&
        start === next && length > 0 && length % 2 === 0 &&
        start + length <= table.byteLength,
      "name " + id,
    );
    let text = "";
    for (let j = 0; j < length; j += 2) {
      text += String.fromCharCode(table.getUint16(start + j));
    }
    names.set(id, text);
    next += length;
  }
  expect(next === table.byteLength, "name data");
  return names;
}

// Decode both encodings independently. No group may claim an unlisted scalar.
export function verifyMapping(t: DataView, glyphs: Face["glyphs"]) {
  expect(
    glyphs.length > 0 &&
      glyphs.every((g, i) =>
        validCode(g.code) && (i === 0 || g.code > glyphs[i - 1].code)
      ),
    "invalid character sequence",
  );
  const u16 = (i: number) => t.getUint16(i),
    u32 = (i: number) => t.getUint32(i);
  expect(
    t.byteLength >= 76 && u32(0) === 4 && u32(4) === 3 && u32(12) === 4 &&
      u32(20) === 0x30001 && u32(28) === 0x3000a,
    "cmap records",
  );
  const b = u32(8), f = u32(16);
  expect(
    b === 36 && u32(24) === b && u32(32) === f && f + 16 <= t.byteLength &&
      u16(b) === 4 && u16(b + 2) === f - b && u16(b + 4) === 0,
    "cmap format 4",
  );
  const n = u16(b + 6) / 2, exp = Math.floor(Math.log2(n));
  expect(
    Number.isInteger(n) && n >= 1 && f - b === 16 + 8 * n &&
      u16(b + 8) === 2 ** (exp + 1) &&
      u16(b + 10) === exp && u16(b + 12) === 2 * n - u16(b + 8) &&
      u16(b + 14 + 2 * n) === 0,
    "cmap segment count",
  );
  let mapped = 0, prev = -1;
  for (let i = 0; i < n; i++) {
    const pos = b + 16 + 2 * i;
    const start = u16(pos + 2 * n),
      end = u16(pos - 2),
      delta = t.getInt16(pos + 4 * n);
    expect(
      start > prev && start <= end && u16(pos + 6 * n) === 0,
      "cmap segment",
    );
    prev = end;
    if (i === n - 1) {
      expect(start === 65535 && delta === 1, "cmap sentinel");
      break;
    }
    expect(
      end < 65535 && mapped + end - start < glyphs.length,
      "cmap BMP bounds",
    );
    for (let code = start; code <= end; code++) {
      expect(
        glyphs[mapped].code === code && ((code + delta) & 65535) === mapped + 1,
        "character BMP",
      );
      mapped++;
    }
  }
  expect(
    mapped === glyphs.length || glyphs[mapped].code > 65535,
    "cmap BMP coverage",
  );
  const groups = u32(f + 12);
  expect(
    u32(f) === 0xc0000 && u32(f + 4) === 16 + 12 * groups &&
      f + u32(f + 4) === t.byteLength && u32(f + 8) === 0,
    "cmap format 12",
  );
  mapped = 0;
  prev = -1;
  for (let i = 0; i < groups; i++) {
    const pos = f + 16 + i * 12,
      start = u32(pos),
      end = u32(pos + 4),
      gid = u32(pos + 8);
    expect(
      start > prev && start <= end && end <= 0x10ffff &&
        (end < 0xd800 || start > 0xdfff) &&
        gid === mapped + 1 && gid + end - start <= glyphs.length,
      "cmap group",
    );
    prev = end;
    for (let code = start; code <= end; code++) {
      expect(
        (code & 65535) < 0xfffe && glyphs[mapped++].code === code,
        "character format 12",
      );
    }
  }
  expect(mapped === glyphs.length, "cmap coverage");
}

// Glyph 0 has no ledger entry. Keep its expected outer and inner paths
// independent of the writer so a changed counter cannot go unnoticed.
const notdef: Point[][] = [
  [[80, 0], [80, 1000], [640, 1000], [640, 0]],
  [[140, 60], [580, 60], [580, 940], [140, 940]],
];

function verifyContours(t: DataView, expected: Point[][]) {
  expect(t.byteLength >= 12, "short glyph");
  const n = t.getInt16(0);
  expect(n > 0 && 12 + n * 2 < t.byteLength, "simple glyph");
  expect(n === expected.length, "outline count");
  let pos = 10, size = 0;
  for (let i = 0; i < n; i++) {
    const next = t.getUint16(pos) + 1;
    expect(next - size >= 3, "contour length");
    expect(next - size === expected[i].length, "outline length");
    size = next;
    pos += 2;
  }
  expect(t.getUint16(pos) === 0, "unexpected instructions");
  pos += 2;
  const flags = pos;
  expect(pos + size <= t.byteLength, "glyph size");
  for (let i = 0; i < size; i++) {
    expect(
      (t.getUint8(pos++) & 0xc9) === (i === 0 && n > 1 ? 0x41 : 1),
      "point flag",
    );
  }
  for (const axis of [0, 1]) {
    let p = 0, min = Infinity, max = -Infinity;
    let loop = 0, point = 0;
    for (let i = 0; i < size; i++) {
      const flag = t.getUint8(flags + i);
      const same = !!(flag & (16 << axis));
      if (flag & (2 << axis)) {
        expect(pos < t.byteLength, "short delta");
        const magnitude = t.getUint8(pos++);
        expect(magnitude !== 0, "noncanonical short delta");
        p += same ? magnitude : -magnitude;
      } else if (!same) {
        expect(pos + 2 <= t.byteLength, "long delta");
        const delta = t.getInt16(pos);
        pos += 2;
        expect(Math.abs(delta) > 255, "noncanonical long delta");
        p += delta;
      }
      expect(p === expected[loop][point][axis], "outline coordinate");
      if (++point === expected[loop].length) {
        loop++;
        point = 0;
      }
      min = Math.min(min, p);
      max = Math.max(max, p);
    }
    expect(
      min === t.getInt16(2 + 2 * axis) && max === t.getInt16(6 + 2 * axis),
      "glyph bounds",
    );
  }
  expect(t.byteLength - pos < 4, "glyph size");
  while (pos < t.byteLength) expect(t.getUint8(pos++) === 0, "glyph padding");
  // Both coordinates now match the bytes. Reject a collapsed outline even
  // when the caller supplied the same malformed reference drawing.
  for (const loop of expected) {
    let area = 0;
    for (let i = 0; i < loop.length; i++) {
      const [x, y] = loop[i], [u, v] = loop[(i + 1) % loop.length];
      expect(x !== u || y !== v, "duplicate outline point");
      area += (x - u) * (v + y);
    }
    expect(area !== 0, "degenerate outline");
  }
  return size;
}

// Static, unhinted trials have fixed metrics and no composites. Report the
// exact table-relative word, including the two halves of each 32-bit field.
function fixedWords(
  table: DataView,
  tag: string,
  start: number,
  words: number[],
) {
  for (const [i, word] of words.entries()) {
    const offset = start + 2 * i;
    expect(table.getUint16(offset) === word, tag + " at " + offset);
  }
}

// Build a reverse index independent of the writer's group and set offsets.
function expectedPairs(face: Face) {
  const ids = new Map(face.glyphs.map((g, i) => [g.code, i + 1]));
  const pairs = new Map<number, number>();
  for (const [code, id] of ids) {
    const parts = [...String.fromCodePoint(code).normalize("NFD")];
    if (parts.length !== 2 || !isMark(parts[1].codePointAt(0)!)) continue;
    const base = ids.get(parts[0].codePointAt(0)!),
      mark = ids.get(parts[1].codePointAt(0)!);
    if (base && mark) pairs.set(base * 65536 + mark, id);
  }
  return pairs;
}
function verifyComposition(t: DataView, pairs: Map<number, number>) {
  fixedWords(t, "GSUB", 0, [1, 0, 10, 48, 62, 4]);
  for (const [i, tag] of ["DFLT", "hani", "kana", "latn"].entries()) {
    fixedWords(t, "GSUB", 12 + 6 * i, [
      tag.charCodeAt(0) * 256 + tag.charCodeAt(1),
      tag.charCodeAt(2) * 256 + tag.charCodeAt(3),
      26,
    ]);
  }
  fixedWords(t, "GSUB", 36, [
    4,
    0,
    0,
    65535,
    1,
    0,
    1,
    0x6363,
    0x6d70,
    8,
    0,
    1,
    0,
    1,
    4,
    4,
    0,
    1,
    8,
    1,
  ]);
  const word = (pos: number) => {
    expect(pos + 2 <= t.byteLength, "GSUB bounds");
    return t.getUint16(pos);
  };
  const sub = 74, n = word(sub + 4), cov = sub + word(sub + 2);
  expect(
    cov === sub + 6 + 2 * n && word(cov) === 1 && word(cov + 2) === n,
    "GSUB coverage",
  );
  let next = cov + 4 + 2 * n, prev = 0;
  for (let i = 0; i < n; i++) {
    const base = word(cov + 4 + 2 * i), set = sub + word(sub + 6 + 2 * i);
    expect(base > prev && set === next, "GSUB set");
    prev = base;
    const size = word(set);
    expect(size > 0, "GSUB empty set");
    next = set + 2 + 2 * size;
    let lastOutput = 0;
    for (let j = 0; j < size; j++) {
      const at = set + word(set + 2 + 2 * j);
      expect(at === next && word(at + 2) === 2, "GSUB ligature");
      const key = base * 65536 + word(at + 4);
      expect(pairs.get(key) === word(at) && pairs.delete(key), "GSUB mapping");
      expect(word(at) > lastOutput, "GSUB order");
      lastOutput = word(at);
      next += 6;
    }
  }
  expect(!pairs.size && next === t.byteLength, "GSUB completeness");
}

// Distinct strokes can intentionally overlap. Record only proper crossings
// within a single loop, and repeated segments in either direction.
export function outlineIssues(contours: Point[][]) {
  const issues: {
    kind: "crossing" | "repeated";
    loop: number;
    edge: number;
    otherLoop: number;
    otherEdge: number;
  }[] = [];
  const seen = new Map<number, [number, number]>();
  const side = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  // Coordinates in trial drawings are bounded to [-1440,1440] x [-340,1160].
  const point = ([x, y]: Point) => (x + 1440) * 2048 + y + 340;
  for (const [loop, path] of contours.entries()) {
    for (let edge = 0; edge < path.length; edge++) {
      const a = path[edge], b = path[(edge + 1) % path.length];
      const u = point(a), v = point(b);
      const key = Math.min(u, v) * 8388608 + Math.max(u, v);
      const prior = seen.get(key);
      if (prior) {
        issues.push({
          kind: "repeated",
          loop,
          edge,
          otherLoop: prior[0],
          otherEdge: prior[1],
        });
      } else seen.set(key, [loop, edge]);
      for (let j = 0; j < edge - 1; j++) {
        if (j === 0 && edge === path.length - 1) continue;
        const c = path[j], d = path[j + 1];
        if (
          side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
        ) {
          issues.push({
            kind: "crossing",
            loop,
            edge,
            otherLoop: loop,
            otherEdge: j,
          });
        }
      }
    }
  }
  return issues;
}

// Keep secondary contacts separate from the historical self-intersection
// and duplicate counts. A sweep skips segments with disjoint x intervals.
export function outlineContacts(contours: Point[][]) {
  const segments = contours.flatMap((path, loop) =>
    path.map((a, edge) => {
      const b = path[(edge + 1) % path.length];
      return {
        a,
        b,
        loop,
        edge,
        x: Math.min(a[0], b[0]),
        end: Math.max(a[0], b[0]),
        y: Math.min(a[1], b[1]),
        top: Math.max(a[1], b[1]),
      };
    })
  ).sort((p, q) => p.x - q.x);
  const side = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const contacts = [];
  for (let i = 0; i < segments.length; i++) {
    const p = segments[i];
    for (let j = i + 1; j < segments.length && segments[j].x <= p.end; j++) {
      const q = segments[j];
      if (q.top < p.y || p.top < q.y) continue;
      const u = side(p.a, p.b, q.a), v = side(p.a, p.b, q.b);
      const s = side(q.a, q.b, p.a), t = side(q.a, q.b, p.b);
      if (u * v > 0 || s * t > 0 || (u * v < 0 && s * t < 0)) continue;
      const collinear = u === 0 && v === 0;
      if (
        collinear && p.x === q.x && p.y === q.y && p.end === q.end &&
        p.top === q.top
      ) continue;
      const overlap = collinear && (Math.min(p.end, q.end) > q.x ||
        Math.min(p.top, q.top) > Math.max(p.y, q.y));
      const distance = Math.abs(p.edge - q.edge);
      if (
        !overlap && p.loop === q.loop &&
        (distance === 1 || distance === contours[p.loop].length - 1)
      ) continue;
      contacts.push({
        kind: overlap ? "partial" : "touch",
        loop: p.loop,
        edge: p.edge,
        otherLoop: q.loop,
        otherEdge: q.edge,
      });
    }
  }
  return contacts;
}

export function verifyFont(bytes: Uint8Array, face: Face) {
  const pairs = expectedPairs(face);
  const context = pairs.size ? 2 : 1;
  const table = readTables(bytes, pairs.size > 0);
  if (pairs.size) verifyComposition(table("GSUB"), pairs);
  const head = table("head", 54), os = table("OS/2", 96);
  expect(
    head.getUint32(0) === 0x10000 &&
      head.getUint32(4) === Math.round(revision * 65.536) &&
      head.getUint32(12) === 0x5f0f3cf5 &&
      head.getUint16(16) === 3 && head.getUint16(18) === 1440 &&
      head.getUint16(44) === 0 && head.getInt16(52) === 0 &&
      head.getInt16(50) === 1,
    "head",
  );
  // Both LONGDATETIME fields encode 2026-12-24 UTC in this trial.
  // Read all eight bytes independently of the writer's 32-bit halves.
  expect(head.getBigInt64(20) === 3880915200n, "creation time");
  expect(head.getBigInt64(28) === 3880915200n, "modification time");
  expect(head.getUint16(46) === 8, "minimum ppem");
  expect(head.getInt16(48) === 2, "direction hint");
  const names = readNames(table("name"));
  expect(names.get(5) === "Version " + fontVersion, "version");
  verifyMapping(table("cmap"), face.glyphs);
  const last = face.glyphs.at(-1)!.code;
  expect(
    unicodeRanges(face.glyphs).every((word, i) =>
      os.getUint32(42 + i * 4) === word
    ) &&
      os.getUint16(64) === Math.min(face.glyphs[0].code, 65535) &&
      os.getUint16(66) === Math.min(last, 65535),
    "Unicode ranges",
  );
  expect(
    names.get(1) ===
        (face.weight === 800 ? face.family + " ExtraBold" : face.family) &&
      names.get(2) === "Regular" && names.get(16) === face.family &&
      names.get(8) === "Adlaire Group" &&
      names.get(4) === face.family + " " + names.get(17) &&
      names.get(6) === face.family.replaceAll(" ", "") + "-" + names.get(17) &&
      names.get(3) === "Adlaire Group:" + fontVersion + ":" + names.get(6),
    "family",
  );
  expect(
    os.getUint16(0) === 4 && os.getUint16(4) === face.weight &&
      names.get(17) === (face.weight === 800 ? "ExtraBold" : "Regular"),
    "weight",
  );
  expect(os.getUint16(6) === 5, "width class");
  expect(os.getUint16(8) === 0, "embedding flags");
  // Subscript, superscript, strikeout, family class and PANOSE.
  fixedWords(os, "OS/2", 10, [936, 1008, 0, 202, 936, 1008, 0, 490, 72, 380]);
  fixedWords(os, "OS/2", 30, [0, 0, 0, 0, 0, 0]);
  fixedWords(os, "OS/2", 58, [0x2020, 0x2020]); // vendor
  fixedWords(os, "OS/2", 78, [0, 0, 0, 0]); // code page ranges
  fixedWords(os, "OS/2", 90, [0]); // default character
  fixedWords(os, "OS/2", 94, [context]); // maximum context
  expect(os.getUint16(62) === 0xc0, "selection flags");
  expect(os.getInt16(86) === 740, "x height");
  expect(os.getInt16(88) === 1000, "cap height");
  expect(os.getUint16(92) === 0x20, "break character");
  const post = table("post", 32);
  expect(post.getUint32(0) === 0x30000, "post format");
  expect(post.getInt32(4) === 0, "italic angle");
  expect(post.getInt16(8) === -110, "underline position");
  expect(post.getInt16(10) === 60, "underline thickness");
  fixedWords(post, "post", 16, [0, 0, 0, 0, 0, 0, 0, 0]); // memory sizes
  expect(
    post.getUint32(12) ===
      (face.family === "Adlaire Mono" ? 1 : 0),
    "pitch",
  );
  const maxp = table("maxp", 32), count = maxp.getUint16(4);
  const hhea = table("hhea", 36);
  expect(hhea.getInt16(18) === 1, "caret slope rise");
  fixedWords(hhea, "hhea", 20, [0, 0, 0, 0, 0, 0]); // run, offset, reserved
  fixedWords(maxp, "maxp", 10, [0, 0, 1, 0, 0, 0, 0, 0]);
  fixedWords(maxp, "maxp", 28, [0, 0]);
  expect(hhea.getInt16(32) === 0, "metric format");
  expect(maxp.getUint16(26) === 0, "instruction size");
  expect(
    hhea.getUint32(0) === 0x10000 &&
      hhea.getInt16(4) === ascent && hhea.getInt16(6) === descent &&
      hhea.getInt16(8) === 0 && os.getInt16(72) === 0 &&
      hhea.getInt16(4) === os.getInt16(68) &&
      hhea.getInt16(6) === os.getInt16(70) &&
      hhea.getInt16(4) >= head.getInt16(42) &&
      hhea.getInt16(6) <= head.getInt16(38) &&
      os.getUint16(74) === hhea.getInt16(4) &&
      os.getUint16(76) === -hhea.getInt16(6),
    "vertical metrics",
  );
  expect(
    maxp.getUint32(0) === 0x10000 && count === face.glyphs.length + 1 &&
      hhea.getUint16(34) === count,
    "glyph count",
  );
  const offsets = table("loca", 4 * (count + 1)),
    data = table("glyf"),
    metrics = table("hmtx", 4 * count);
  expect(
    offsets.getUint32(0) === 0 &&
      offsets.getUint32(4 * count) === data.byteLength,
    "loca",
  );
  // Accumulate the decoded values independently, including .notdef in the
  // extrema but excluding it from the mean of encoded character widths.
  let spacing = 0;
  let widthSum = 0, maxAdvance = 0, maxPoints = 0, maxContours = 0;
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  let minRight = Infinity;
  for (let i = 0; i < count; i++) {
    const offset = offsets.getUint32(i * 4), end = offsets.getUint32(i * 4 + 4);
    expect(
      offset <= end && end <= data.byteLength && end % 4 === 0,
      "glyph offset",
    );
    const glyph = face.glyphs[i - 1];
    const advance = metrics.getUint16(i * 4);
    maxAdvance = Math.max(maxAdvance, advance);
    if (i === 0) {
      expect(advance === 720, ".notdef advance");
    } else {
      widthSum += advance;
      if (advance) spacing++;
      expect(
        (isMark(glyph.code) ? glyph.advance === 0 : glyph.advance > 0) &&
          advance === glyph.advance,
        "advance " + glyph.code,
      );
      if (glyph.code === 0x20 || glyph.code === 0x3000) {
        expect(
          offset === end && glyph.contours.length === 0 &&
            (glyph.code !== 0x3000 || glyph.advance === 1440) &&
            metrics.getInt16(i * 4 + 2) === 0,
          "space outline",
        );
        continue;
      }
    }
    expect(offset < end, "missing outline");
    const record = new DataView(
      data.buffer,
      data.byteOffset + offset,
      end - offset,
    );
    const points = verifyContours(record, i === 0 ? notdef : glyph.contours);
    // The 0.021 D and k trials must retain a separate dot at the
    // intended depth even if the source and generated points both change.
    if (
      revision >= 21 && count === 10020 &&
      ((glyph?.code === 0x1e0c && face.family !== "Adlaire Display") ||
        (glyph?.code === 0x1e33 && face.family !== "Adlaire Round"))
    ) {
      const dot = glyph.contours.at(-1)!;
      const xs = dot.map(([x]) => x), ys = dot.map(([, y]) => y);
      const top = Math.max(...ys);
      expect(
        Math.min(...ys) === descent && top === -100 &&
          Math.max(...xs) - Math.min(...xs) === 240 &&
          glyph.contours.length > 1 && glyph.contours.slice(0, -1).every(
            (loop) => loop.every(([, y]) => y > top),
          ),
        "precomposed dot below",
      );
    }
    if (
      revision >= 22 && count === 10020 &&
      (glyph?.code === 0x308 || glyph?.code === 0x30a)
    ) {
      const ring = glyph.code === 0x30a;
      const display = face.family === "Adlaire Display";
      const height = ring ? (display ? 240 : 280) : (display ? 150 : 220);
      const width = ring ? height : (display ? 470 : 540);
      expect(
        advance === 0 && record.getInt16(0) === 2 &&
          record.getInt16(4) > 0 && record.getInt16(8) <= ascent &&
          record.getInt16(8) - record.getInt16(4) >= height &&
          record.getInt16(6) - record.getInt16(2) >= width,
        ring ? "ring above bounds" : "diaeresis bounds",
      );
    }
    if (revision >= 23 && count === 10020 && glyph?.code === 0x326) {
      expect(
        advance === 0 && record.getInt16(0) === 1 &&
          record.getInt16(4) >= descent && record.getInt16(8) < 0 &&
          record.getInt16(6) - record.getInt16(2) >= 200 &&
          record.getInt16(8) - record.getInt16(4) >= 250,
        "comma below bounds",
      );
    }
    if (glyph?.code === 0x304 && revision >= 20 && count === 10020) {
      const bottom = record.getInt16(4), top = record.getInt16(8);
      expect(
        advance === 0 && bottom > 0 && top <= ascent &&
          top - bottom >= (face.weight === 800 ? 105 : 126) &&
          record.getInt16(6) - record.getInt16(2) >= 540,
        "macron bounds",
      );
    }
    if (glyph?.code === 0x331 && revision >= 19 && count === 10020) {
      const bottom = record.getInt16(4), top = record.getInt16(8);
      expect(
        advance === 0 && bottom >= descent && top < 0 &&
          top - bottom >= 128 && record.getInt16(6) - record.getInt16(2) >= 360,
        "line below bounds",
      );
    }
    // The calibrated combining dot must survive the conversion below the
    // baseline. Check the decoded bounds independently of the donor drawing.
    if (glyph?.code === 0x323 && revision >= 18 && count === 10020) {
      const bottom = record.getInt16(4), top = record.getInt16(8);
      expect(
        bottom >= descent && top < -80 && top - bottom >= 216 &&
          record.getInt16(6) - record.getInt16(2) >= 216,
        "dot below bounds",
      );
    }
    maxPoints = Math.max(maxPoints, points);
    maxContours = Math.max(maxContours, record.getInt16(0));
    xmin = Math.min(xmin, record.getInt16(2));
    ymin = Math.min(ymin, record.getInt16(4));
    xmax = Math.max(xmax, record.getInt16(6));
    ymax = Math.max(ymax, record.getInt16(8));
    minRight = Math.min(minRight, advance - record.getInt16(6));
    expect(metrics.getInt16(i * 4 + 2) === record.getInt16(2), "side bearing");
  }
  expect(
    head.getInt16(36) === xmin && head.getInt16(38) === ymin &&
      head.getInt16(40) === xmax && head.getInt16(42) === ymax,
    "font bounds",
  );
  // Every nonempty glyph has left side bearing == xMin, so its extent is xMax.
  expect(
    hhea.getUint16(10) === maxAdvance && hhea.getInt16(12) === xmin &&
      hhea.getInt16(14) === minRight && hhea.getInt16(16) === xmax,
    "horizontal metrics",
  );
  expect(
    maxp.getUint16(6) === maxPoints && maxp.getUint16(8) === maxContours,
    "glyph maxima",
  );
  expect(
    os.getInt16(2) === (spacing ? Math.round(widthSum / spacing) : 0),
    "average advance",
  );
}
