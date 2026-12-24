import type { Face, Point } from "./source.ts";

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

function readMapping(t: DataView, count: number) {
  expect(
    t.getUint16(2) === 2 && t.getUint32(8) === 20 && t.getUint32(16) === 20 &&
      t.getUint16(20) === 4 && t.getUint16(22) === t.byteLength - 20,
    "cmap header",
  );
  const n = t.getUint16(26) / 2;
  expect(n === count && t.byteLength === 36 + n * 8, "segment count");
  const map = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const end = t.getUint16(34 + i * 2),
      start = t.getUint16(36 + 2 * n + i * 2);
    const gid = (end + t.getInt16(36 + 4 * n + i * 2)) & 65535;
    expect(
      start === end && (i === 0 || end > t.getUint16(32 + i * 2)) &&
        t.getUint16(36 + 6 * n + i * 2) === 0 && !map.has(end),
      "segment " + i,
    );
    if (i === n - 1) expect(end === 65535 && gid === 0, "sentinel");
    else map.set(end, gid);
  }
  return map;
}

function readContours(t: DataView): Point[][] {
  const n = t.getInt16(0);
  expect(n > 0 && 12 + n * 2 < t.byteLength, "simple glyph");
  let pos = 10;
  const ends: number[] = [];
  while (ends.length < n) {
    const end = t.getUint16(pos);
    expect(end - (ends.at(-1) ?? -1) >= 3, "contour length");
    ends.push(end);
    pos += 2;
  }
  expect(t.getUint16(pos) === 0, "unexpected instructions");
  pos += 2;
  const size = ends[n - 1] + 1;
  const stop = pos + size * 5;
  expect(stop <= t.byteLength && t.byteLength - stop < 4, "glyph size");
  for (let i = 0; i < size; i++) {
    const flag = t.getUint8(pos++);
    expect(flag === 1 || (i === 0 && flag === 0x41), "point flag");
  }
  const points: Point[] = Array.from({ length: size }, () => [0, 0]);
  for (const axis of [0, 1]) {
    let p = 0, min = Infinity, max = -Infinity;
    for (const point of points) {
      p += t.getInt16(pos);
      pos += 2;
      point[axis] = p;
      min = Math.min(min, p);
      max = Math.max(max, p);
    }
    expect(
      min === t.getInt16(2 + 2 * axis) &&
        max === t.getInt16(6 + 2 * axis),
      "glyph bounds",
    );
  }
  return ends.map((end, i) =>
    points.slice(i === 0 ? 0 : ends[i - 1] + 1, end + 1)
  );
}

export function verifyFont(bytes: Uint8Array, face: Face) {
  const table = readTables(bytes);
  const head = table("head", 54), os = table("OS/2", 96);
  expect(
    head.getUint32(4) === 328 && head.getUint32(12) === 0x5f0f3cf5 &&
      head.getUint16(18) === 1440 &&
      head.getInt16(50) === 1,
    "head",
  );
  const names = readNames(table("name"));
  expect(names.get(5) === "Version 0.005", "version");
  expect(
    os.getUint32(42) === 0x80000003 && os.getUint32(46) === 0x0807a0e0 &&
      os.getUint32(50) === 0x10 && os.getUint32(54) === 0 &&
      os.getUint16(64) === 0x20 &&
      os.getUint16(66) === 0xffe5,
    "Unicode ranges",
  );
  expect(
    names.get(16) === face.family && names.get(8) === "Adlaire Group" &&
      names.get(4) === face.family + " " + names.get(17) &&
      names.get(6) === face.family.replaceAll(" ", "") + "-" + names.get(17) &&
      names.get(3) === "Adlaire Group:0.005:" + names.get(6),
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
    count === 738 && count === face.glyphs.length + 1 &&
      hhea.getUint16(34) === count,
    "glyph count",
  );
  const offsets = table("loca", 4 * (count + 1)),
    data = table("glyf"),
    metrics = table("hmtx", 4 * count);
  const mapping = readMapping(table("cmap"), count);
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
      expect(mapping.get(glyph.code) === i, "character " + glyph.code);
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
    const contours = readContours(record);
    expect(metrics.getInt16(i * 4 + 2) === record.getInt16(2), "side bearing");
    if (i === 0) continue;
    expect(
      JSON.stringify(contours) === JSON.stringify(glyph.contours),
      "outline " + glyph.code,
    );
  }
}
