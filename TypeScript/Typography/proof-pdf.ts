import { type Face, isMark } from "./source.ts";
import { verifyFont } from "./readback.ts";
import { makeFont } from "./truetype.ts";

// A single, horizontal proof sheet. Keep the original scalar sequence in the
// extraction map even when two clusters share the same outline (ccmp).
function hex(n: number) {
  return n.toString(16).toUpperCase().padStart(4, "0");
}
function utf16(text: string) {
  let value = "";
  for (let i = 0; i < text.length; i++) value += hex(text.charCodeAt(i));
  return value;
}

const encode = (text: string) => new TextEncoder().encode(text);
function stream(bytes: Uint8Array, params = "") {
  const header = encode(
    "<< " + params + "/Length " + bytes.length + " >>\nstream\n",
  );
  const tail = encode("\nendstream");
  const result = new Uint8Array(header.length + bytes.length + tail.length);
  result.set(header);
  result.set(bytes, header.length);
  result.set(tail, header.length + bytes.length);
  return result;
}

// All control strings are ASCII. Text enters PDF syntax only as hex digits.
// Compute offsets after encoding and never stringify the embedded font.
function assemble(objects: (string | Uint8Array)[]) {
  const chunks = [encode("%PDF-1.7\n%âãÏÓ\n")];
  let pos = chunks[0].length;
  const offsets = [0];
  function put(bytes: Uint8Array) {
    chunks.push(bytes);
    pos += bytes.length;
  }
  for (const [index, object] of objects.entries()) {
    offsets.push(pos);
    put(encode((index + 1) + " 0 obj\n"));
    put(typeof object === "string" ? encode(object) : object);
    put(encode("\nendobj\n"));
  }
  const xref = pos;
  put(encode("xref\n0 " + offsets.length + "\n0000000000 65535 f \n"));
  for (const offset of offsets.slice(1)) {
    put(encode(String(offset).padStart(10, "0") + " 00000 n \n"));
  }
  put(
    encode(
      "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" +
        xref + "\n%%EOF\n",
    ),
  );
  const result = new Uint8Array(pos);
  let start = 0;
  for (const chunk of chunks) {
    result.set(chunk, start);
    start += chunk.length;
  }
  return result;
}

// PDF readers may collapse a blank glyph, including U+3000, to one
// ASCII space. Give the preceding glyph the full advance and extraction
// sequence instead. Keep a leading run in its own blank glyph. Limit
// each mapping to 128 UTF-16 units (the ToUnicode destination limit).
function proofCells(line: string, segmenter: Intl.Segmenter) {
  const cells: { segment: string; text: string }[] = [];
  for (const { segment } of segmenter.segment(line)) {
    const previous = cells.at(-1);
    if (
      (segment === " " || segment === "　") && previous &&
      previous.text.length < 128
    ) {
      previous.text += segment;
    } else cells.push({ segment, text: segment });
  }
  return cells;
}

export function proofPdf(text: string, face: Face, pt: number) {
  if (text.length > 4096) throw Error("PDF proof text too long");
  if (
    !/^Adlaire (Sans|Round|Serif|Mono|Display)$/.test(face.family) ||
    face.weight !== (face.family === "Adlaire Display" ? 800 : 400) ||
    ![12, 14, 16, 24, 48].includes(pt)
  ) throw Error("Invalid PDF proof face or size");
  if (!text || /[\uD800-\uDFFF]/u.test(text)) {
    throw Error("Invalid PDF proof text");
  }
  const lines = text.split(/(\r\n|\r|\n)/);
  if (lines.length > 3 || !lines[0] || !lines.at(-1)) {
    throw Error("Expected one or two nonempty proof lines");
  }
  const glyphs = new Map(face.glyphs.map((g) => [g.code, g]));
  const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  const slots = new Map<string, number>();
  const codes: number[] = [], widths: number[] = [], commands: string[] = [];
  const ps = face.family.replaceAll(" ", "") + "-" +
    (face.weight === 800 ? "ExtraBold" : "Regular");
  const name = "/ADLAIR+" + ps;
  for (let i = 0; i < lines.length; i += 2) {
    let width = 0, ids = "";
    const line = lines[i];
    for (const { segment, text: extraction } of proofCells(line, segmenter)) {
      const normalized = segment.normalize("NFC");
      const code = normalized.codePointAt(0)!;
      const glyph = glyphs.get(code);
      if (
        !glyph || isMark(code) || [...normalized].length !== 1 ||
        (normalized !== segment &&
          (normalized.normalize("NFD") !== segment ||
            [...segment].length !== 2 ||
            !isMark([...segment][1].codePointAt(0)!) ||
            ![...segment].every((c) => glyphs.has(c.codePointAt(0)!))))
      ) {
        throw Error("Unsupported PDF proof cluster");
      }
      let advance = glyph.advance;
      for (const space of extraction.slice(segment.length)) {
        const blank = glyphs.get(space.codePointAt(0)!);
        if (!blank || blank.contours.length) {
          throw Error("Invalid PDF proof space");
        }
        advance += blank.advance;
      }
      width += advance;
      if (width * pt > 1360 * 1440) throw Error("PDF proof line too wide");
      if (!slots.has(extraction)) {
        slots.set(extraction, slots.size + 1);
        codes.push(code);
        widths.push(Number((advance * 1000 / 1440).toFixed(6)));
      }
      ids += hex(slots.get(extraction)!);
    }
    commands.push(
      "/Span << /ActualText <FEFF" + utf16(line + (lines[i + 1] ?? "")) +
        "> >> BDC\nBT /F1 " + pt + " Tf 20 " + (130 - 40 * i) + " Td <" + ids +
        "> Tj ET\nEMC",
    );
  }
  const used = new Set(codes);
  const subset = face.glyphs.filter((g) => used.has(g.code));
  if (subset.every((g) => !g.contours.length)) throw Error("Empty PDF proof");
  const embedded = { ...face, glyphs: subset };
  const font = makeFont(embedded);
  verifyFont(font, embedded);
  const gids = new Map(subset.map((g, i) => [g.code, i + 1]));
  const mapping = new Uint8Array((slots.size + 1) * 2);
  const view = new DataView(mapping.buffer);
  codes.forEach((code, i) => view.setUint16((i + 1) * 2, gids.get(code)!));
  const cmap = [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /AdlaireProof def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
  ];
  const pairs = Array.from(
    slots,
    ([key, cid]) => "<" + hex(cid) + "> <" + utf16(key) + ">",
  );
  for (let i = 0; i < pairs.length; i += 100) {
    const part = pairs.slice(i, i + 100);
    cmap.push(part.length + " beginbfchar", ...part, "endbfchar");
  }
  cmap.push(
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
  );
  return assemble([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont " + name +
    " /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>",
    stream(encode(commands.join("\n"))),
    "<< /Type /Font /Subtype /CIDFontType2 /BaseFont " + name +
    " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 8 0 R /W [1 [" +
    widths.join(" ") + "]] /CIDToGIDMap 9 0 R >>",
    stream(encode(cmap.join("\n"))),
    "<< /Type /FontDescriptor /FontName " + name + " /Flags " +
    (face.family === "Adlaire Mono"
      ? 5
      : face.family === "Adlaire Serif"
      ? 6
      : 4) +
    " /FontBBox [-1000 -237 1000 806] /Ascent 806 /Descent -237 /CapHeight 694 /ItalicAngle 0 /StemV 90 /FontFile2 10 0 R >>",
    stream(mapping),
    stream(font, "/Length1 " + font.length + " "),
  ]);
}

// This is a reader for the canonical proof above, never a general PDF parser.
// Recreate all objects, including xref, CIDs, glyphs and ToUnicode. A different
// font version or a modified document must not produce an accepted readback.
export function readProofPdf(bytes: Uint8Array, face: Face, pt: number) {
  if (bytes.length > 2_000_000) throw Error("Invalid PDF proof length");
  const header = new TextDecoder().decode(bytes.subarray(0, 65536));
  const start = header.indexOf("\n5 0 obj\n");
  const end = header.indexOf("\nendstream\n", start);
  if (start < 0 || end < 0) throw Error("Missing PDF proof content");
  const parts = header.slice(start, end).split("/ActualText <FEFF").slice(1);
  if (!parts.length || parts.length > 2) throw Error("Invalid PDF proof lines");
  let source = "";
  for (const part of parts) {
    const data = part.slice(0, part.indexOf(">"));
    if (!data.length || data.length % 4 || !/^[0-9A-F]+$/.test(data)) {
      throw Error("Invalid PDF proof text");
    }
    for (let i = 0; i < data.length; i += 4) {
      source += String.fromCharCode(parseInt(data.slice(i, i + 4), 16));
    }
  }
  const rebuilt = proofPdf(source, face, pt);
  if (
    rebuilt.length !== bytes.length || !rebuilt.every((b, i) => bytes[i] === b)
  ) throw Error("Changed PDF proof");
  return encode(source);
}
