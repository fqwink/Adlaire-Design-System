import {
  type Face,
  fontVersion,
  type Point,
  revision,
  unicodeRanges,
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

function readTables(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(
    data.byteLength >= 172 && data.getUint32(0) === 65536 &&
      data.getUint16(4) === 10,
    "directory",
  );
  const tables = new Map<string, DataView>();
  let end = 172;
  for (let i = 12; i < 172; i += 16) {
    const tag = String.fromCharCode(...bytes.subarray(i, i + 4));
    const offset = data.getUint32(i + 8), length = data.getUint32(i + 12);
    expect(
      !tables.has(tag) && offset === end && offset + length <= bytes.length,
      "table bounds " + tag,
    );
    const table = new DataView(bytes.buffer, bytes.byteOffset + offset, length);
    expect(
      checksum(table, tag === "head") === data.getUint32(i + 4),
      "checksum " + tag,
    );
    tables.set(tag, table);
    end = offset + Math.ceil(length / 4) * 4;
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
  const base = table.getUint16(4);
  for (let i = 0; i < table.getUint16(2); i++) {
    const pos = 6 + i * 12,
      id = table.getUint16(pos + 6),
      length = table.getUint16(pos + 8);
    const start = base + table.getUint16(pos + 10);
    expect(
      !names.has(id) && length % 2 === 0 && start + length <= table.byteLength,
      "name " + id,
    );
    let text = "";
    for (let j = 0; j < length; j += 2) {
      text += String.fromCharCode(table.getUint16(start + j));
    }
    names.set(id, text);
  }
  return names;
}

// Decode both encodings independently. No group may claim an unlisted scalar.
export function verifyMapping(t: DataView, glyphs: Face["glyphs"]) {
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

// Compare each delta directly with the original point. The .notdef glyph
// has no source entry, but its structure, bounds and flags are still checked.
function verifyContours(t: DataView, expected?: Point[][]) {
  const n = t.getInt16(0);
  expect(n > 0 && 12 + n * 2 < t.byteLength, "simple glyph");
  if (expected) expect(n === expected.length, "outline count");
  let pos = 10, size = 0;
  for (let i = 0; i < n; i++) {
    const next = t.getUint16(pos) + 1;
    expect(next - size >= 3, "contour length");
    if (expected) expect(next - size === expected[i].length, "outline length");
    size = next;
    pos += 2;
  }
  expect(t.getUint16(pos) === 0, "unexpected instructions");
  pos += 2;
  const stop = pos + size * 5;
  expect(stop <= t.byteLength && t.byteLength - stop < 4, "glyph size");
  for (let i = 0; i < size; i++) {
    expect(t.getUint8(pos++) === (i === 0 && n > 1 ? 0x41 : 1), "point flag");
  }
  for (const axis of [0, 1]) {
    let p = 0, min = Infinity, max = -Infinity;
    let loop = 0, point = 0;
    for (let i = 0; i < size; i++) {
      p += t.getInt16(pos);
      pos += 2;
      if (expected) {
        expect(p === expected[loop][point][axis], "outline coordinate");
        if (++point === expected[loop].length) {
          loop++;
          point = 0;
        }
      }
      min = Math.min(min, p);
      max = Math.max(max, p);
    }
    expect(
      min === t.getInt16(2 + 2 * axis) && max === t.getInt16(6 + 2 * axis),
      "glyph bounds",
    );
  }
  while (pos < t.byteLength) expect(t.getUint8(pos++) === 0, "glyph padding");
}

export function verifyFont(bytes: Uint8Array, face: Face) {
  const table = readTables(bytes);
  const head = table("head", 54), os = table("OS/2", 96);
  expect(
    head.getUint32(4) === Math.round(revision * 65.536) &&
      head.getUint32(12) === 0x5f0f3cf5 &&
      head.getUint16(18) === 1440 &&
      head.getInt16(50) === 1,
    "head",
  );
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
    names.get(16) === face.family && names.get(8) === "Adlaire Group" &&
      names.get(4) === face.family + " " + names.get(17) &&
      names.get(6) === face.family.replaceAll(" ", "") + "-" + names.get(17) &&
      names.get(3) === "Adlaire Group:" + fontVersion + ":" + names.get(6),
    "family",
  );
  expect(
    os.getUint16(4) === face.weight &&
      names.get(17) === (face.weight === 800 ? "ExtraBold" : "Regular"),
    "weight",
  );
  expect(
    table("post", 32).getUint32(12) ===
      (face.family === "Adlaire Mono" ? 1 : 0),
    "pitch",
  );
  const count = table("maxp", 32).getUint16(4);
  const hhea = table("hhea", 36);
  expect(
    hhea.getInt16(4) === os.getInt16(68) &&
      hhea.getInt16(6) === os.getInt16(70) &&
      hhea.getInt16(4) >= head.getInt16(42) &&
      hhea.getInt16(6) <= head.getInt16(38) &&
      os.getUint16(74) === hhea.getInt16(4) &&
      os.getUint16(76) === -hhea.getInt16(6),
    "vertical metrics",
  );
  expect(
    count === face.glyphs.length + 1 &&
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
  for (let i = 0; i < count; i++) {
    const offset = offsets.getUint32(i * 4), end = offsets.getUint32(i * 4 + 4);
    expect(
      offset <= end && end <= data.byteLength && end % 4 === 0,
      "glyph offset",
    );
    const glyph = face.glyphs[i - 1];
    if (i > 0) {
      expect(
        glyph.advance > 0 && metrics.getUint16(i * 4) === glyph.advance,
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
    verifyContours(record, glyph?.contours);
    expect(metrics.getInt16(i * 4 + 2) === record.getInt16(2), "side bearing");
  }
}
