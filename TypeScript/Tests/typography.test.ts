import { assert, assertEquals, withGlobals } from "./assertions.ts";
import { contractBytes } from "../JavaScript/manifest.ts";
import {
  checkProofPdf,
  checkProofRtf,
  compareProofFiles,
  compareProofText,
  firstTextChange,
  generateTrial,
  processProofPdf,
  proofDifferences,
  proofInputs,
  proofReport,
  proofRtf,
  proofRuns,
  readProofRtf,
  rebuildProofPdf,
  rebuildProofRtf,
  recoverProof,
  recoverProofFile,
  recoverProofRtf,
  replayProof,
  writeProofRtf,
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
import { proofPdf, readProofPdf } from "../Typography/proof-pdf.ts";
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

// Each change names a zero-based part (negative from the end), one
// field and the affected face/code IDs. Check the new values
// before reversing them in the serialized source so whitespace, order
// and every unrelated byte remain covered by the previous digest.
function undoDrawingChanges(
  text: string,
  version: string,
  expected: number,
  fields: [number, string, string, string, string][],
) {
  const byId = new Map<string, [number, string, string, string][]>();
  for (const [part, field, from, to, ids] of fields) {
    for (const id of ids.split(" ")) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id)!.push([part, field, from, to]);
    }
  }
  assertEquals(byId.size, expected, version + " drawing count");
  const result = text.replace(
    /"id": "(g[0-4]x\d+)",[^\]]+?\n {10}\]/g,
    (record, id: string) => {
      const changes = byId.get(id);
      if (!changes) return record;
      byId.delete(id);
      const lines = record.split("\n");
      for (const [part, field, from, to] of changes) {
        const line = part < 0 ? lines.length - 1 + part : 4 + part;
        const entry = (value: string) => '"' + field + '": "' + value + '"';
        assert(lines[line].includes(entry(to)), version + " field " + id);
        lines[line] = lines[line].replace(entry(to), entry(from));
      }
      return lines.join("\n");
    },
  );
  assertEquals(byId.size, 0, "missing " + version + " drawing");
  return result;
}

function restore028(text: string) {
  return undoDrawingChanges(text, "0.029", 1094, [
    [
      -1,
      "d",
      "M10.5 13.25L25.98 -8M35.81 13.25L51.28 -8",
      "M8.42 18.23L26.38 -4.72M37.78 18.23L55.72 -4.72",
      "g3x337 g3x779",
    ],
    [
      -1,
      "d",
      "M12.25 13.25L29.28 -8M40.1 13.25L57.1 -8",
      "M14.25 15.25L31.28 -6M42.1 15.25L59.1 -6",
      "g0x337 g0x779",
    ],
    [
      -1,
      "d",
      "M13.09 -9.25L44.63 12",
      "M11.42 -8.07L48.01 14.88",
      "g3x224 g3x768",
    ],
    [
      -1,
      "d",
      "M16.2 15L36 -2L55.8 15",
      "M11.03 16.12L34 -2.24L56.97 16.12",
      "g3x226 g3x770",
    ],
    [-1, "d", "M16.75 -8L48.82 17.5", "M18.75 -4L50.82 21.5", "g2x224 g2x768"],
    [
      -1,
      "d",
      "M17.2 15L37 -2L56.8 15",
      "M12.03 14.12L35 -4.24L57.97 14.12",
      "g2x226 g2x770",
    ],
    [
      -1,
      "d",
      "M17.5 -5.5L39.5 15.75L61.5 -5.5",
      "M19.4 -10.93L39.2 15L59 -10.93",
      "g2x269 g2x780",
    ],
    [
      -1,
      "d",
      "M17.5 16Q26.05 -2 40 8Q54.85 18 62.5 0",
      "M17.75 19.3Q25.45 -2.66 38 9.54Q51.37 21.74 58.25 -0.22",
      "g1x227 g1x771",
    ],
    [
      -1,
      "d",
      "M17.75 -8L49.82 17.5",
      "M17.77 -9.98L46.64 21.13",
      "g0x224 g0x768",
    ],
    [
      -1,
      "d",
      "M18.2 13L38 -4L57.8 13",
      "M13.03 13.96L36 -4.4L58.97 13.96",
      "g0x226 g0x770",
    ],
    [
      -1,
      "d",
      "M21.5 -3L39.5 11L57.5 -3",
      "M21.1 -1.32L41.98 13.8L62.86 -1.32",
      "g0x269 g0x780",
    ],
    [
      -1,
      "d",
      "M21.8 10.42L38 -6.66L54.2 10.42",
      "M23.8 10.42L40 -6.66L56.2 10.42",
      "g1x226 g1x770",
    ],
    [-1, "d", "M23.8 -5L49.46 12", "M23.42 -2.32L46.51 18.42", "g1x224 g1x768"],
    [
      -1,
      "d",
      "M24.5 16Q33.05 -2 47 8Q61.85 18 69.5 0",
      "M18.9 17.2Q28.82 -2.24 45 8.56Q62.23 19.36 71.1 -0.08",
      "g4x227 g4x771",
    ],
    [
      -1,
      "d",
      "M24.86 17.6L57.79 -6.2",
      "M26.07 23.25L55.71 -5.78",
      "g2x225 g2x769",
    ],
    [-1, "d", "M26.18 17.5L58.25 -8", "M28.18 21.5L60.25 -4", "g0x225 g0x769"],
    [
      -1,
      "d",
      "M27.38 12L58.91 -9.25",
      "M27.38 14L58.91 -7.25",
      "g3x225 g3x769",
    ],
    [
      -1,
      "d",
      "M30.13 -6L56.85 15.25",
      "M27.43 -2.56L58.43 20.39",
      "g4x224 g4x768",
    ],
    [
      -1,
      "d",
      "M30.7 11.62L55.93 -8.44",
      "M27.21 14.47L56.48 -7.2",
      "g1x225 g1x769",
    ],
    [
      -1,
      "d",
      "M30.8 12.42L47 -4.66L63.2 12.42",
      "M32.42 18.93L47 -1.91L61.58 18.93",
      "g4x226 g4x770",
    ],
    [
      -1,
      "d",
      "M31.3 16.86L42.44 -3.88M49.53 16.86L60.66 -3.88",
      "M28.39 18.13L41.31 -4.27M49.53 18.13L62.45 -4.27",
      "g4x337 g4x779",
    ],
    [
      -1,
      "d",
      "M51.48 99L44.05 109C68.8 109 58.9 128 37.87 122",
      "M49.23 99.48L42.54 111.68C64.82 111.68 55.91 134.86 36.98 127.54",
      "g2x354",
    ],
    [-1, "d", "M54.62 108L45.62 125", "M56.62 106L47.62 123", "g2x538"],
    [-1, "stroke-width", "10.5", "15.75", "g0x337 g0x779 g2x269 g2x780"],
    [
      -1,
      "stroke-width",
      "10.5",
      "17.33",
      "g1x225 g1x769 g3x224 g3x225 g3x768 g3x769",
    ],
    [-1, "stroke-width", "10.58", "11.43", "g4x337 g4x779"],
    [-1, "stroke-width", "11.13", "16.7", "g0x226 g0x770"],
    [-1, "stroke-width", "11.5", "17.25", "g0x224 g0x768"],
    [
      -1,
      "stroke-width",
      "11.5",
      "18.97",
      "g0x225 g0x769 g2x224 g2x225 g2x768 g2x769",
    ],
    [-1, "stroke-width", "11.7", "17.55", "g2x226 g2x770"],
    [-1, "stroke-width", "12", "16.32", "g1x337 g1x779"],
    [-1, "stroke-width", "12.6", "18.9", "g3x269 g3x780"],
    [-1, "stroke-width", "13.16", "17.9", "g3x226 g3x770"],
    [-1, "stroke-width", "14", "19.04", "g4x226 g4x770"],
    [-1, "stroke-width", "14", "21", "g1x224 g1x768"],
    [-1, "stroke-width", "14.5", "19.72", "g0x269 g0x780"],
    [-1, "stroke-width", "14.5", "21.75", "g4x224 g4x768"],
    [-1, "stroke-width", "15.99", "23.99", "g4x269 g4x780"],
    [-1, "stroke-width", "5.6", "9.24", "g2x538"],
    [-1, "stroke-width", "7.48", "10.17", "g2x354"],
    [-1, "stroke-width", "7.7", "12.71", "g1x227 g1x771"],
    [-1, "stroke-width", "8.58", "14.16", "g1x226 g1x770"],
    [-1, "stroke-width", "9.0", "14.85", "g4x227 g4x771"],
    [-1, "stroke-width", "9.5", "14.25", "g3x337 g3x779"],
    [0, "stroke-width", "2.26", "4.7", "g2x31731"],
    [
      0,
      "stroke-width",
      "2.29",
      "2.61",
      "g2x37994 g2x38012 g2x38857 g2x39249 g2x39986",
    ],
    [
      0,
      "stroke-width",
      "2.29",
      "2.75",
      "g2x25086 g2x32397 g2x35715 g2x38007 g2x38013 g2x39502 g2x40440",
    ],
    [
      0,
      "stroke-width",
      "2.29",
      "2.93",
      "g2x16996 g2x22227 g2x28771 g2x30679 g2x31852 g2x36510 g2x37947 g2x40573",
    ],
    [0, "stroke-width", "2.29", "3.11", "g2x39488 g2x40687"],
    [0, "stroke-width", "2.29", "3.57", "g2x39940 g2x40692"],
    [0, "stroke-width", "2.29", "3.89", "g2x39729"],
    [
      0,
      "stroke-width",
      "2.29",
      "4.2",
      "g2x18276 g2x22221 g2x22222 g2x22744 g2x22761 g2x31839 g2x31841 g2x34271 g2x34352 g2x36271 g2x39019 g2x39028 g2x39714 g2x40054 g2x40380 g2x40431",
    ],
    [
      0,
      "stroke-width",
      "2.29",
      "4.7",
      "g2x22211 g2x28765 g2x30314 g2x34866 g2x37007 g2x39132 g2x39511 g2x39711 g2x40026",
    ],
    [0, "stroke-width", "2.29", "5", "g2x31840 g2x35742 g2x39020"],
    [0, "stroke-width", "2.29", "5.4", "g2x40001"],
    [0, "stroke-width", "2.3", "2.62", "g2x39243"],
    [0, "stroke-width", "2.3", "2.76", "g2x25892 g2x39956 g2x40342 g2x40372"],
    [0, "stroke-width", "2.3", "2.94", "g2x30312"],
    [0, "stroke-width", "2.3", "3.13", "g2x30318 g2x31820"],
    [0, "stroke-width", "2.3", "4.2", "g2x24434 g2x25084 g2x32399 g2x37191"],
    [0, "stroke-width", "2.3", "4.7", "g2x23346 g2x32392 g2x35713 g2x39848"],
    [0, "stroke-width", "2.3", "5", "g2x20789"],
    [0, "stroke-width", "2.43", "2.77", "g2x39847"],
    [
      0,
      "stroke-width",
      "2.43",
      "2.92",
      "g2x18188 g2x23360 g2x29885 g2x30293 g2x31800 g2x32306 g2x32646 g2x36685 g2x38366",
    ],
    [0, "stroke-width", "2.43", "3.11", "g2x15138 g2x34334"],
    [0, "stroke-width", "2.43", "3.3", "g2x29883"],
    [0, "stroke-width", "2.43", "3.77", "g2x34809"],
    [0, "stroke-width", "2.43", "3.79", "g2x34327"],
    [
      0,
      "stroke-width",
      "2.43",
      "4.2",
      "g2x18948 g2x25860 g2x34297 g2x36107 g2x37713 g2x38369 g2x39472 g2x39686",
    ],
    [0, "stroke-width", "2.43", "4.7", "g2x25846"],
    [0, "stroke-width", "2.43", "5", "g2x29923 g2x30305 g2x36781 g2x40314"],
    [0, "stroke-width", "2.43", "5.4", "g2x34276"],
    [0, "stroke-width", "2.46", "4.2", "g2x37971"],
    [0, "stroke-width", "2.47", "4.2", "g2x34360"],
    [0, "stroke-width", "2.48", "2.98", "g2x22748"],
    [0, "stroke-width", "2.48", "3.17", "g2x27256 g2x40378"],
    [0, "stroke-width", "2.48", "3.37", "g2x35724"],
    [0, "stroke-width", "2.48", "4.7", "g2x37323"],
    [0, "stroke-width", "2.48", "5", "g2x37827"],
    [
      0,
      "stroke-width",
      "2.56",
      "2.92",
      "g2x15130 g2x36468 g2x38878 g2x39212 g2x39241 g2x40848",
    ],
    [
      0,
      "stroke-width",
      "2.56",
      "3.07",
      "g2x18985 g2x31308 g2x32387 g2x34807 g2x36491 g2x38982 g2x39429 g2x39646 g2x39825 g2x39886 g2x40407 g2x40700",
    ],
    [
      0,
      "stroke-width",
      "2.56",
      "3.28",
      "g2x35700 g2x37739 g2x39200 g2x39234 g2x40327",
    ],
    [0, "stroke-width", "2.56", "3.48", "g2x34799"],
    [0, "stroke-width", "2.56", "3.71", "g2x28683 g2x31764 g2x35166"],
    [
      0,
      "stroke-width",
      "2.56",
      "4.2",
      "g2x16831 g2x21240 g2x29182 g2x30637 g2x32643 g2x34298 g2x36109 g2x37864 g2x38875",
    ],
    [
      0,
      "stroke-width",
      "2.56",
      "4.7",
      "g2x25826 g2x31763 g2x37793 g2x37795 g2x37818 g2x39839 g2x40346 g2x40356 g2x40379",
    ],
    [0, "stroke-width", "2.56", "4.86", "g2x38621"],
    [0, "stroke-width", "2.56", "5", "g2x30308 g2x40568"],
    [0, "stroke-width", "2.62", "3.14", "g2x25074 g2x32891"],
    [0, "stroke-width", "2.62", "4.2", "g2x31758 g2x31807"],
    [0, "stroke-width", "2.62", "4.7", "g2x31808"],
    [0, "stroke-width", "2.66", "4.2", "g2x32592"],
    [0, "stroke-width", "2.68", "3.43", "g2x25087"],
    [0, "stroke-width", "2.68", "3.89", "g2x28689"],
    [0, "stroke-width", "2.68", "4.2", "g2x37970"],
    [0, "stroke-width", "2.68", "5", "g2x40572"],
    [0, "stroke-width", "2.69", "3.07", "g2x31689 g2x35629"],
    [
      0,
      "stroke-width",
      "2.69",
      "3.23",
      "g2x13829 g2x26073 g2x31303 g2x31311 g2x32804 g2x33233 g2x34295 g2x35662 g2x37691 g2x38576 g2x38996 g2x39000 g2x40264 g2x40291",
    ],
    [
      0,
      "stroke-width",
      "2.69",
      "3.44",
      "g2x26297 g2x28568 g2x29139 g2x31142 g2x33202 g2x34171 g2x34201 g2x37619 g2x39186 g2x39201",
    ],
    [0, "stroke-width", "2.69", "3.66", "g2x25000"],
    [0, "stroke-width", "2.69", "3.9", "g2x25804"],
    [
      0,
      "stroke-width",
      "2.69",
      "4.2",
      "g2x27563 g2x28649 g2x30281 g2x37587 g2x38867",
    ],
    [
      0,
      "stroke-width",
      "2.69",
      "4.7",
      "g2x25847 g2x25985 g2x29237 g2x30974 g2x31150 g2x32638 g2x33375 g2x34153 g2x35649",
    ],
    [0, "stroke-width", "2.69", "5", "g2x40262"],
    [0, "stroke-width", "2.69", "5.4", "g2x15716 g2x31428 g2x34349"],
    [0, "stroke-width", "2.76", "3.53", "g2x25033"],
    [0, "stroke-width", "2.76", "4.2", "g2x23333 g2x34251"],
    [0, "stroke-width", "2.76", "4.7", "g2x28638 g2x31321"],
    [0, "stroke-width", "2.77", "3.77", "g2x34281"],
    [0, "stroke-width", "2.82", "2.96", "g2x22194 g2x23972"],
    [
      0,
      "stroke-width",
      "2.82",
      "3.21",
      "g2x22733 g2x28500 g2x33181 g2x35506 g2x39173 g2x39394 g2x40259 g2x40786",
    ],
    [
      0,
      "stroke-width",
      "2.82",
      "3.38",
      "g2x24939 g2x26264 g2x26299 g2x28478 g2x28504 g2x29100 g2x30368 g2x31647 g2x31716 g2x34092 g2x34911 g2x35244 g2x35569 g2x35585 g2x36204 g2x37567 g2x37574 g2x38347",
    ],
    [
      0,
      "stroke-width",
      "2.82",
      "3.61",
      "g2x15118 g2x28463 g2x28579 g2x34121 g2x34203 g2x34907 g2x37858",
    ],
    [0, "stroke-width", "2.82", "3.84", "g2x23304"],
    [0, "stroke-width", "2.82", "4.2", "g2x25880 g2x28670 g2x29105 g2x34191"],
    [0, "stroke-width", "2.82", "4.4", "g2x25014"],
    [
      0,
      "stroke-width",
      "2.82",
      "4.7",
      "g2x24392 g2x25776 g2x28632 g2x29857 g2x31143 g2x31725 g2x34045",
    ],
    [0, "stroke-width", "2.82", "5", "g2x30294 g2x31145 g2x35574"],
    [0, "stroke-width", "2.82", "5.4", "g2x35600"],
    [0, "stroke-width", "2.82", "5.9", "g2x26230 g2x28586"],
    [0, "stroke-width", "2.84", "5.4", "g2x29205"],
    [0, "stroke-width", "2.91", "3.32", "g2x40254 g2x40260"],
    [0, "stroke-width", "2.91", "3.49", "g2x34212"],
    [0, "stroke-width", "2.91", "4.2", "g2x26286"],
    [0, "stroke-width", "2.92", "3.97", "g2x38999"],
    [0, "stroke-width", "2.92", "4.2", "g2x34308"],
    [0, "stroke-width", "2.92", "5", "g2x28702 g2x35668"],
    [0, "stroke-width", "2.93", "3.52", "g2x35711"],
    [0, "stroke-width", "2.93", "4.7", "g2x34330"],
    [0, "stroke-width", "2.95", "3.22", "g2x29778 g2x38578"],
    [
      0,
      "stroke-width",
      "2.95",
      "3.36",
      "g2x22138 g2x23566 g2x26954 g2x29801 g2x30365 g2x32747 g2x35566 g2x35578 g2x35615 g2x36391 g2x36978 g2x38346 g2x40234 g2x40665",
    ],
    [
      0,
      "stroke-width",
      "2.95",
      "3.54",
      "g2x28508 g2x28527 g2x28548 g2x31637 g2x32735 g2x32736 g2x34031 g2x35513 g2x38902",
    ],
    [0, "stroke-width", "2.95", "3.78", "g2x28476 g2x28557 g2x36671"],
    [0, "stroke-width", "2.95", "4.01", "g2x34079"],
    [0, "stroke-width", "2.95", "4.2", "g2x20740 g2x22112"],
    [0, "stroke-width", "2.95", "4.28", "g2x29083"],
    [
      0,
      "stroke-width",
      "2.95",
      "4.7",
      "g2x25758 g2x26071 g2x29855 g2x32739 g2x34113",
    ],
    [
      0,
      "stroke-width",
      "2.95",
      "5",
      "g2x22675 g2x25703 g2x31125 g2x31407 g2x31646",
    ],
    [0, "stroke-width", "2.95", "5.4", "g2x20686 g2x21129 g2x22080 g2x28556"],
    [0, "stroke-width", "2.95", "5.9", "g2x38332"],
    [0, "stroke-width", "3", "3.42", "g2x28654"],
    [0, "stroke-width", "3", "4.7", "g2x39791"],
    [0, "stroke-width", "3.02", "3.17", "g2x37904"],
    [0, "stroke-width", "3.02", "4.11", "g2x37825"],
    [0, "stroke-width", "3.02", "4.7", "g2x39506"],
    [0, "stroke-width", "3.05", "3.32", "g2x24977 g2x35598 g2x38964"],
    [0, "stroke-width", "3.05", "3.66", "g2x35607"],
    [0, "stroke-width", "3.08", "3.36", "g2x24833 g2x28346"],
    [
      0,
      "stroke-width",
      "3.08",
      "3.51",
      "g2x24140 g2x26066 g2x27047 g2x28364 g2x29002 g2x33288 g2x35550 g2x36349",
    ],
    [0, "stroke-width", "3.08", "3.7", "g2x21137 g2x28307 g2x35496"],
    [0, "stroke-width", "3.08", "3.94", "g2x26243 g2x36064"],
    [0, "stroke-width", "3.08", "4.2", "g2x34129"],
    [
      0,
      "stroke-width",
      "3.08",
      "4.7",
      "g2x24915 g2x24978 g2x30433 g2x33986 g2x36054 g2x36629 g2x37167 g2x37170",
    ],
    [0, "stroke-width", "3.08", "5", "g2x22593 g2x28467"],
    [
      0,
      "stroke-width",
      "3.08",
      "5.4",
      "g2x22589 g2x23651 g2x26240 g2x26964 g2x28205 g2x31098 g2x31402 g2x32632",
    ],
    [0, "stroke-width", "3.08", "5.9", "g2x33950"],
    [0, "stroke-width", "3.11", "5.4", "g2x35673"],
    [0, "stroke-width", "3.12", "4.7", "g2x33222"],
    [0, "stroke-width", "3.16", "4.2", "g2x35738"],
    [0, "stroke-width", "3.17", "4.7", "g2x37831"],
    [0, "stroke-width", "3.19", "3.64", "g2x36772"],
    [0, "stroke-width", "3.19", "4.2", "g2x22123"],
    [0, "stroke-width", "3.19", "5.4", "g2x23565 g2x34033"],
    [0, "stroke-width", "3.21", "3.5", "g2x31458"],
    [
      0,
      "stroke-width",
      "3.21",
      "3.66",
      "g2x28732 g2x30095 g2x31464 g2x31573 g2x35425 g2x35452 g2x36036 g2x36957 g2x38742 g2x40736",
    ],
    [
      0,
      "stroke-width",
      "3.21",
      "3.85",
      "g2x22622 g2x28098 g2x28111 g2x28201 g2x28966 g2x33085 g2x33841",
    ],
    [0, "stroke-width", "3.21", "4.11", "g2x26366"],
    [0, "stroke-width", "3.21", "4.7", "g2x33891"],
    [0, "stroke-width", "3.21", "5", "g2x30566"],
    [
      0,
      "stroke-width",
      "3.21",
      "5.4",
      "g2x21117 g2x26234 g2x31472 g2x32862 g2x33873",
    ],
    [0, "stroke-width", "3.21", "5.9", "g2x28241"],
    [0, "stroke-width", "3.21", "6.7", "g2x24754"],
    [0, "stroke-width", "3.3", "3.76", "g2x35617"],
    [0, "stroke-width", "3.33", "5", "g2x35737"],
    [0, "stroke-width", "3.34", "3.64", "g2x28181"],
    [0, "stroke-width", "3.34", "3.81", "g2x21103 g2x22534 g2x28171"],
    [0, "stroke-width", "3.34", "4.01", "g2x28254"],
    [0, "stroke-width", "3.34", "4.28", "g2x31513"],
    [0, "stroke-width", "3.34", "4.54", "g2x23828"],
    [0, "stroke-width", "3.34", "4.7", "g2x23500"],
    [0, "stroke-width", "3.34", "5.4", "g2x27503 g2x33809"],
    [0, "stroke-width", "3.34", "6.3", "g2x24825 g2x33805"],
    [0, "stroke-width", "3.42", "4.2", "g2x25634"],
    [0, "stroke-width", "3.47", "4.44", "g2x37335"],
    [0, "stroke-width", "3.47", "4.7", "g2x33775"],
    [0, "stroke-width", "3.47", "5.03", "g2x22575 g2x38588"],
    [
      0,
      "stroke-width",
      "3.47",
      "5.9",
      "g2x24758 g2x32966 g2x33815 g2x38289 g2x38294",
    ],
    [0, "stroke-width", "3.47", "6.3", "g2x22435 g2x30352"],
    [0, "stroke-width", "3.5", "4.2", "g2x31155"],
    [0, "stroke-width", "3.53", "4.52", "g2x29145"],
    [0, "stroke-width", "3.57", "5.4", "g2x33912"],
    [0, "stroke-width", "3.58", "6.09", "g2x35606"],
    [0, "stroke-width", "3.6", "5.9", "g2x22862 g2x23472 g2x26132"],
    [0, "stroke-width", "3.61", "6.3", "g2x35007"],
    [0, "stroke-width", "3.73", "4.48", "g2x31049"],
    [0, "stroke-width", "3.73", "5.4", "g2x38275"],
    [0, "stroke-width", "3.73", "5.9", "g2x30010"],
    [0, "stroke-width", "3.73", "6.3", "g2x29605"],
    [0, "stroke-width", "3.77", "3.96", "g2x31133"],
    [
      0,
      "stroke-width",
      "3.77",
      "4.52",
      "g1x30314 g1x31838 g1x36705 g1x38729 g1x39940",
    ],
    [0, "stroke-width", "3.77", "5.09", "g1x39502"],
    [
      0,
      "stroke-width",
      "3.77",
      "5.13",
      "g1x22217 g1x22221 g1x22222 g1x28659 g1x30090 g1x32400 g1x32887 g1x33386 g1x34367 g1x35733 g1x35740 g1x36505 g1x39019 g1x40455 g1x40572",
    ],
    [
      0,
      "stroke-width",
      "3.77",
      "5.47",
      "g1x25086 g1x39132 g1x39969 g1x39984 g1x40006",
    ],
    [0, "stroke-width", "3.77", "5.88", "g1x20769 g1x30316 g1x32391 g1x39020"],
    [0, "stroke-width", "3.77", "7.16", "g2x34183"],
    [0, "stroke-width", "3.79", "3.98", "g1x28707"],
    [0, "stroke-width", "3.79", "4.13", "g1x37191"],
    [0, "stroke-width", "3.79", "4.32", "g1x16343 g1x38710"],
    [0, "stroke-width", "3.79", "4.85", "g1x25080"],
    [
      0,
      "stroke-width",
      "3.79",
      "5.15",
      "g1x17195 g1x20796 g1x30309 g1x32381 g1x34249 g1x34794 g1x36104 g1x37831 g1x40390",
    ],
    [0, "stroke-width", "3.79", "5.5", "g1x32346 g1x35703 g1x38881"],
    [0, "stroke-width", "3.79", "5.91", "g1x35713"],
    [0, "stroke-width", "3.86", "4.2", "g2x39244"],
    [0, "stroke-width", "3.86", "5.6", "g2x33515"],
    [0, "stroke-width", "3.86", "6.3", "g2x20120"],
    [0, "stroke-width", "3.89", "5", "g2x20882"],
    [0, "stroke-width", "3.99", "4.19", "g2x22256"],
    [0, "stroke-width", "3.99", "4.35", "g2x38272"],
    [0, "stroke-width", "3.99", "6.3", "g2x23546 g2x27737 g2x29995 g2x33419"],
    [0, "stroke-width", "4.01", "4.21", "g1x40335 g1x40363"],
    [0, "stroke-width", "4.01", "4.37", "g1x32694 g1x34193 g1x37873"],
    [
      0,
      "stroke-width",
      "4.01",
      "4.57",
      "g1x18188 g1x31731 g1x32646 g1x37907 g1x38366",
    ],
    [0, "stroke-width", "4.01", "4.73", "g1x32338"],
    [
      0,
      "stroke-width",
      "4.01",
      "4.81",
      "g1x25074 g1x28711 g1x29191 g1x29923 g1x31795 g1x32325 g1x32383 g1x32886 g1x32889 g1x32891 g1x35663 g1x36463 g1x37847 g1x40289 g1x40314 g1x40594",
    ],
    [0, "stroke-width", "4.01", "5.13", "g1x26292 g1x29883 g1x30078 g1x31793"],
    [0, "stroke-width", "4.01", "5.45", "g1x31747 g1x32350 g1x35992"],
    [0, "stroke-width", "4.01", "6.26", "g1x28698"],
    [0, "stroke-width", "4.05", "4.25", "g0x31798"],
    [0, "stroke-width", "4.05", "4.41", "g0x40019"],
    [0, "stroke-width", "4.05", "4.62", "g0x22744 g0x32410 g0x39971"],
    [0, "stroke-width", "4.05", "4.78", "g0x32340"],
    [
      0,
      "stroke-width",
      "4.05",
      "4.86",
      "g0x28765 g0x34271 g0x34866 g0x35737 g0x37825 g0x37857 g0x39490 g0x39949 g0x39969 g0x40001 g0x40008",
    ],
    [
      0,
      "stroke-width",
      "4.05",
      "5.18",
      "g0x22217 g0x28689 g0x29190 g0x31823 g0x33386 g0x35726 g0x35733 g0x39946 g0x39981 g0x40455 g0x40572",
    ],
    [0, "stroke-width", "4.05", "5.51", "g0x31341 g0x34330 g0x39020 g0x40388"],
    [0, "stroke-width", "4.05", "5.87", "g0x25886 g0x39132"],
    [0, "stroke-width", "4.07", "4.88", "g1x36782"],
    [0, "stroke-width", "4.08", "4.28", "g0x16343"],
    [0, "stroke-width", "4.08", "4.45", "g0x39952"],
    [0, "stroke-width", "4.08", "4.65", "g0x25080 g0x28707"],
    [0, "stroke-width", "4.08", "4.81", "g0x30318"],
    [
      0,
      "stroke-width",
      "4.08",
      "4.9",
      "g0x24434 g0x29563 g0x35713 g0x36112 g0x37971",
    ],
    [0, "stroke-width", "4.08", "5.22", "g0x22165 g0x37913"],
    [0, "stroke-width", "4.08", "5.55", "g0x40677"],
    [0, "stroke-width", "4.09", "4.91", "g0x31774"],
    [0, "stroke-width", "4.1", "4.7", "g2x29191"],
    [0, "stroke-width", "4.11", "6.3", "g2x38894"],
    [0, "stroke-width", "4.12", "5.9", "g2x21002"],
    [0, "stroke-width", "4.12", "6.3", "g2x21281"],
    [0, "stroke-width", "4.12", "6.43", "g2x20045"],
    [0, "stroke-width", "4.17", "6.46", "g2x33500"],
    [0, "stroke-width", "4.17", "6.7", "g2x36763"],
    [0, "stroke-width", "4.22", "4.43", "g1x15130"],
    [
      0,
      "stroke-width",
      "4.22",
      "4.6",
      "g1x29145 g1x31308 g1x35691 g1x38998 g1x39003",
    ],
    [
      0,
      "stroke-width",
      "4.22",
      "4.81",
      "g1x30081 g1x30308 g1x36452 g1x36460 g1x36491 g1x39646 g1x39827 g1x39831 g1x39886",
    ],
    [
      0,
      "stroke-width",
      "4.22",
      "5.06",
      "g1x15132 g1x20725 g1x29182 g1x32296 g1x35675 g1x35700 g1x37290 g1x40568",
    ],
    [
      0,
      "stroke-width",
      "4.22",
      "5.4",
      "g1x28655 g1x31767 g1x32305 g1x34298 g1x34913",
    ],
    [0, "stroke-width", "4.22", "5.74", "g1x26039"],
    [0, "stroke-width", "4.22", "6.12", "g1x35646 g1x40316"],
    [0, "stroke-width", "4.22", "6.58", "g1x28677 g1x32382 g1x38621"],
    [0, "stroke-width", "4.23", "4.44", "g1x38911"],
    [0, "stroke-width", "4.25", "6.7", "g2x20874"],
    [0, "stroke-width", "4.26", "5.54", "g2x9436"],
    [
      0,
      "stroke-width",
      "4.26",
      "5.96",
      "g2x9313 g2x9314 g2x9320 g2x9323 g2x9325 g2x9327 g2x9401 g2x9404 g2x9405 g2x9406 g2x9407 g2x9408 g2x9412 g2x9418 g2x9421 g2x9422 g2x9424 g2x9427 g2x9428 g2x9429 g2x9435 g2x9438 g2x9442 g2x9444 g2x9445 g2x9446 g2x9448 g2x9449 g2x9450",
    ],
    [0, "stroke-width", "4.26", "6.82", "g2x9318 g2x9443"],
    [0, "stroke-width", "4.29", "4.5", "g1x35689"],
    [0, "stroke-width", "4.31", "4.7", "g0x25846 g0x32325 g0x32383 g0x32646"],
    [
      0,
      "stroke-width",
      "4.31",
      "4.91",
      "g0x18188 g0x36461 g0x36499 g0x36700 g0x36788 g0x38907 g2x28418",
    ],
    [
      0,
      "stroke-width",
      "4.31",
      "5.17",
      "g0x30078 g0x32338 g0x34320 g0x35668 g0x38698 g0x38987 g0x39630 g0x40403",
    ],
    [0, "stroke-width", "4.31", "5.52", "g0x24304 g0x32350 g0x32379 g0x35673"],
    [0, "stroke-width", "4.31", "5.86", "g0x34298 g0x39851"],
    [0, "stroke-width", "4.33", "4.55", "g1x28670"],
    [0, "stroke-width", "4.33", "6.75", "g1x38907"],
    [0, "stroke-width", "4.35", "4.74", "g3x28765"],
    [0, "stroke-width", "4.35", "4.96", "g3x35715 g3x36513 g3x40388"],
    [0, "stroke-width", "4.35", "5.22", "g3x24398 g3x35711"],
    [0, "stroke-width", "4.35", "5.57", "g3x39490"],
    [0, "stroke-width", "4.37", "4.98", "g0x39023"],
    [0, "stroke-width", "4.37", "5.94", "g0x35711"],
    [0, "stroke-width", "4.38", "5.96", "g2x20110"],
    [0, "stroke-width", "4.39", "4.79", "g3x28753"],
    [0, "stroke-width", "4.39", "5", "g3x24434 g3x28707"],
    [0, "stroke-width", "4.39", "5.27", "g3x37827"],
    [0, "stroke-width", "4.39", "5.62", "g3x40306"],
    [0, "stroke-width", "4.44", "4.84", "g1x24974 g1x30281"],
    [
      0,
      "stroke-width",
      "4.44",
      "5.06",
      "g1x23338 g1x28541 g1x29166 g1x32884 g1x35616 g1x40262",
    ],
    [0, "stroke-width", "4.44", "5.24", "g1x38971"],
    [0, "stroke-width", "4.44", "5.33", "g1x31142 g1x31957 g1x36775"],
    [0, "stroke-width", "4.44", "5.68", "g1x15716 g1x31311"],
    [0, "stroke-width", "4.44", "6.04", "g1x28568"],
    [0, "stroke-width", "4.44", "6.44", "g1x38576"],
    [0, "stroke-width", "4.44", "6.93", "g1x35679"],
    [0, "stroke-width", "4.54", "4.95", "g0x30704"],
    [
      0,
      "stroke-width",
      "4.54",
      "5.18",
      "g0x21239 g0x30081 g0x36468 g0x37657 g0x37817 g0x39791",
    ],
    [
      0,
      "stroke-width",
      "4.54",
      "5.45",
      "g0x32326 g0x37290 g0x37744 g0x37782 g0x40316",
    ],
    [0, "stroke-width", "4.54", "5.81", "g0x32265 g0x35675"],
    [0, "stroke-width", "4.54", "6.17", "g0x39204"],
    [0, "stroke-width", "4.54", "6.58", "g0x28687"],
    [0, "stroke-width", "4.56", "4.97", "g0x38911"],
    [0, "stroke-width", "4.63", "5.28", "g3x18188 g3x40289"],
    [0, "stroke-width", "4.63", "5.56", "g3x29205 g3x39630 g3x40335 g3x40403"],
    [
      0,
      "stroke-width",
      "4.65",
      "5.07",
      "g1x25134 g1x27163 g1x29830 g1x30634 g1x35594",
    ],
    [0, "stroke-width", "4.65", "5.3", "g1x13458 g1x24997 g1x31692 g1x32637"],
    [0, "stroke-width", "4.65", "5.58", "g1x30074 g1x35598"],
    [0, "stroke-width", "4.65", "5.95", "g1x27118 g1x39406"],
    [0, "stroke-width", "4.65", "6.32", "g1x26263"],
    [0, "stroke-width", "4.65", "6.74", "g1x26230 g1x35617 g1x40259"],
    [0, "stroke-width", "4.65", "7.25", "g1x28417 g1x35571 g1x35610"],
    [0, "stroke-width", "4.73", "5.39", "g2x27480"],
    [0, "stroke-width", "4.73", "5.68", "g2x35138"],
    [0, "stroke-width", "4.77", "5.2", "g0x37742"],
    [0, "stroke-width", "4.77", "5.44", "g0x27480 g0x35586 g0x37648"],
    [0, "stroke-width", "4.77", "5.72", "g0x22176 g0x31311 g0x38576"],
    [0, "stroke-width", "4.77", "5.9", "g4x35711"],
    [0, "stroke-width", "4.77", "6.11", "g0x15716 g0x35679 g0x39201"],
    [0, "stroke-width", "4.77", "6.49", "g0x40262"],
    [0, "stroke-width", "4.77", "7.39", "g4x39729"],
    [0, "stroke-width", "4.81", "5.48", "g2x31798"],
    [0, "stroke-width", "4.86", "5.3", "g1x20693 g1x25001 g1x40195 g1x40213"],
    [0, "stroke-width", "4.86", "5.54", "g1x28361 g1x28593 g1x35061 g1x38902"],
    [0, "stroke-width", "4.86", "5.83", "g1x26278 g1x28402 g1x28476"],
    [0, "stroke-width", "4.86", "6.22", "g1x32222 g1x34033 g1x35238 g1x35551"],
    [0, "stroke-width", "4.86", "6.61", "g1x24920 g1x29066 g1x38578"],
    [0, "stroke-width", "4.86", "7.05", "g1x22671 g1x23944 g1x26244 g1x28681"],
    [0, "stroke-width", "4.86", "7.58", "g1x31137"],
    [0, "stroke-width", "4.88", "5.56", "g3x28654 g3x31965 g3x36427 g3x40316"],
    [0, "stroke-width", "4.88", "5.86", "g3x28687 g3x30081 g3x31767 g3x32326"],
    [0, "stroke-width", "4.9", "7.11", "g0x35624"],
    [0, "stroke-width", "4.98", "6.3", "g2x38893"],
    [0, "stroke-width", "5", "5.25", "g0x24907"],
    [0, "stroke-width", "5", "5.45", "g0x33184"],
    [0, "stroke-width", "5", "5.7", "g0x29056 g0x29830"],
    [0, "stroke-width", "5", "6", "g0x28545 g0x35598 g0x35617"],
    [0, "stroke-width", "5", "7.25", "g0x35607"],
    [0, "stroke-width", "5.02", "6.02", "g1x35552"],
    [0, "stroke-width", "5.08", "5.54", "g1x22888 g1x23651 g1x29497"],
    [
      0,
      "stroke-width",
      "5.08",
      "5.79",
      "g1x23947 g1x26365 g1x28346 g1x28355 g1x29060 g1x29462 g1x32131 g1x33950 g1x35482",
    ],
    [
      0,
      "stroke-width",
      "5.08",
      "6.1",
      "g1x24833 g1x28364 g1x9417 g1x9422 g1x9431 g1x9433 g1x9435 g1x9436 g1x9441 g1x9445 g1x9447 g1x9449",
    ],
    [0, "stroke-width", "5.08", "6.91", "g1x20679 g1x28408"],
    [0, "stroke-width", "5.08", "7.37", "g1x26243 g1x28287 g1x35468"],
    [0, "stroke-width", "5.08", "7.6", "g1x31291"],
    [0, "stroke-width", "5.11", "6.13", "g2x9417"],
    [0, "stroke-width", "5.13", "5.59", "g3x15716"],
    [0, "stroke-width", "5.13", "5.85", "g3x28628"],
    [0, "stroke-width", "5.13", "6.16", "g3x34212"],
    [0, "stroke-width", "5.15", "5.87", "g0x36774 g0x36775"],
    [0, "stroke-width", "5.17", "5.64", "g3x38911"],
    [
      0,
      "stroke-width",
      "5.17",
      "6.2",
      "g0x9409 g0x9422 g0x9436 g0x9441 g0x9444 g0x9445 g0x9446 g0x9449",
    ],
    [0, "stroke-width", "5.18", "5.91", "g0x36783"],
    [
      0,
      "stroke-width",
      "5.2",
      "6.24",
      "g2x9337 g2x9338 g2x9351 g2x9372 g2x9374 g2x9377 g2x9378 g2x9380 g2x9381 g2x9383 g2x9386 g2x9387 g2x9389 g2x9394",
    ],
    [0, "stroke-width", "5.2", "8.32", "g2x9342"],
    [0, "stroke-width", "5.23", "5.49", "g0x35982"],
    [0, "stroke-width", "5.23", "5.7", "g0x38346"],
    [0, "stroke-width", "5.23", "5.96", "g0x35513 g0x35543 g0x35551 g0x35563"],
    [0, "stroke-width", "5.23", "6.28", "g0x26905 g0x38332"],
    [0, "stroke-width", "5.23", "7.58", "g0x32737"],
    [0, "stroke-width", "5.29", "5.55", "g1x35424"],
    [0, "stroke-width", "5.29", "5.77", "g1x20980 g1x33742"],
    [
      0,
      "stroke-width",
      "5.29",
      "6.03",
      "g1x20950 g1x24754 g1x28210 g1x28274 g1x28511 g1x31530 g1x32574 g1x40657",
    ],
    [0, "stroke-width", "5.37", "6.12", "g3x34122"],
    [0, "stroke-width", "5.37", "6.44", "g3x35552"],
    [0, "stroke-width", "5.39", "5.88", "g0x39865"],
    [0, "stroke-width", "5.4", "6.48", "g0x40210"],
    [0, "stroke-width", "5.45", "6", "g2x9328"],
    [0, "stroke-width", "5.46", "5.73", "g0x33948"],
    [0, "stroke-width", "5.46", "6.22", "g0x24833 g0x24838 g0x26243 g0x28408"],
    [0, "stroke-width", "5.48", "5.97", "g1x35443"],
    [0, "stroke-width", "5.51", "5.79", "g1x28113 g1x30067"],
    [
      0,
      "stroke-width",
      "5.51",
      "6.01",
      "g1x22096 g1x23839 g1x24753 g1x26731 g1x28016 g1x28126 g1x28171 g1x32666 g1x33707",
    ],
    [0, "stroke-width", "5.51", "6.61", "g1x28076 g1x33756"],
    [
      0,
      "stroke-width",
      "5.58",
      "6.14",
      "g3x9426 g3x9429 g3x9432 g3x9444 g3x9447",
    ],
    [0, "stroke-width", "5.58", "8.93", "g3x9417"],
    [0, "stroke-width", "5.61", "6.73", "g2x20109"],
    [0, "stroke-width", "5.62", "6.13", "g3x35513"],
    [0, "stroke-width", "5.7", "5.99", "g1x35413"],
    [0, "stroke-width", "5.72", "6.01", "g1x20467 g1x26143 g1x30048"],
    [0, "stroke-width", "5.92", "6.22", "g0x24753"],
    [0, "stroke-width", "5.93", "6.23", "g1x30032"],
    [0, "stroke-width", "5.93", "6.76", "g1x21290"],
    [0, "stroke-width", "5.93", "7.59", "g1x38893"],
    [0, "stroke-width", "6", "6.3", "g2x34306"],
    [0, "stroke-width", "6.15", "7.01", "g0x21077 g1x35331"],
    [0, "stroke-width", "6.61", "7.2", "g0x33529"],
    [0, "stroke-width", "6.79", "7.13", "g1x21322"],
    [0, "stroke-width", "7.22", "7.58", "g1x20011 g1x20110"],
    [0, "stroke-width", "7.43", "7.6", "g1x20993"],
    [
      1,
      "stroke-width",
      "4.02",
      "4.2",
      "g2x18276 g2x22221 g2x22222 g2x22761 g2x31155 g2x31839 g2x31841 g2x32592 g2x34352 g2x35738 g2x36271 g2x39019 g2x39028 g2x39244 g2x39714 g2x40054 g2x40380",
    ],
    [1, "stroke-width", "4.02", "4.22", "g2x37904"],
    [
      1,
      "stroke-width",
      "4.02",
      "4.58",
      "g2x31798 g2x37994 g2x38012 g2x38857 g2x39249 g2x39986",
    ],
    [
      1,
      "stroke-width",
      "4.02",
      "4.7",
      "g2x22211 g2x30314 g2x34866 g2x37007 g2x39132 g2x39506 g2x39511 g2x39711",
    ],
    [
      1,
      "stroke-width",
      "4.02",
      "4.82",
      "g2x25086 g2x32397 g2x38007 g2x38013 g2x39502 g2x40440",
    ],
    [1, "stroke-width", "4.02", "5", "g2x31840 g2x35737 g2x35742 g2x39020"],
    [
      1,
      "stroke-width",
      "4.02",
      "5.15",
      "g2x16996 g2x22227 g2x28771 g2x30679 g2x31852 g2x36510 g2x37947 g2x40573",
    ],
    [1, "stroke-width", "4.02", "5.4", "g2x40001"],
    [1, "stroke-width", "4.02", "5.43", "g2x30321 g2x32590"],
    [1, "stroke-width", "4.02", "5.47", "g2x37825 g2x39488 g2x40687"],
    [1, "stroke-width", "4.02", "6.27", "g2x39940 g2x40692"],
    [1, "stroke-width", "4.05", "4.2", "g2x24434 g2x25084 g2x32399"],
    [1, "stroke-width", "4.05", "4.25", "g2x34306"],
    [1, "stroke-width", "4.05", "4.7", "g2x23346 g2x35713 g2x37831"],
    [1, "stroke-width", "4.05", "4.86", "g2x25892 g2x39956 g2x40342 g2x40372"],
    [1, "stroke-width", "4.05", "5", "g2x20789"],
    [1, "stroke-width", "4.05", "5.18", "g2x30312"],
    [1, "stroke-width", "4.05", "5.47", "g2x39248"],
    [1, "stroke-width", "4.05", "5.51", "g2x30318 g2x31820"],
    [1, "stroke-width", "4.1", "5", "g2x32232"],
    [1, "stroke-width", "4.28", "4.49", "g2x22194"],
    [1, "stroke-width", "4.28", "4.7", "g2x29191"],
    [1, "stroke-width", "4.28", "4.88", "g2x28732 g2x39847"],
    [
      1,
      "stroke-width",
      "4.28",
      "5",
      "g2x28702 g2x29923 g2x30305 g2x36781 g2x40314",
    ],
    [
      1,
      "stroke-width",
      "4.28",
      "5.14",
      "g2x18188 g2x23360 g2x29885 g2x30293 g2x31800 g2x32306 g2x32646 g2x36685 g2x38366",
    ],
    [1, "stroke-width", "4.28", "5.4", "g2x34276"],
    [1, "stroke-width", "4.28", "5.48", "g2x15138 g2x34334 g2x37858"],
    [1, "stroke-width", "4.28", "5.78", "g2x35702"],
    [1, "stroke-width", "4.28", "5.82", "g2x34281"],
    [1, "stroke-width", "4.28", "6.68", "g2x34327"],
    [1, "stroke-width", "4.32", "7.34", "g2x19971"],
    [1, "stroke-width", "4.37", "4.7", "g2x37323"],
    [1, "stroke-width", "4.37", "5", "g2x37827"],
    [1, "stroke-width", "4.37", "5.24", "g2x22748"],
    [1, "stroke-width", "4.37", "5.59", "g2x27256 g2x40378"],
    [1, "stroke-width", "4.37", "5.94", "g2x35724"],
    [
      1,
      "stroke-width",
      "4.5",
      "4.7",
      "g2x25826 g2x31763 g2x37793 g2x37795 g2x37818 g2x39839 g2x40346 g2x40356 g2x40379",
    ],
    [1, "stroke-width", "4.5", "5", "g2x30308 g2x40568"],
    [
      1,
      "stroke-width",
      "4.5",
      "5.13",
      "g2x15130 g2x36468 g2x38878 g2x39212 g2x39241 g2x40848",
    ],
    [1, "stroke-width", "4.5", "5.31", "g2x30442"],
    [
      1,
      "stroke-width",
      "4.5",
      "5.4",
      "g2x18985 g2x31308 g2x32387 g2x34807 g2x36491 g2x38982 g2x39429 g2x39646 g2x39825 g2x39886 g2x40407 g2x40700",
    ],
    [
      1,
      "stroke-width",
      "4.5",
      "5.76",
      "g2x29145 g2x35700 g2x37739 g2x39200 g2x39234 g2x40327",
    ],
    [1, "stroke-width", "4.5", "6.08", "g2x40766"],
    [1, "stroke-width", "4.5", "6.12", "g2x34799 g2x38999"],
    [1, "stroke-width", "4.5", "6.53", "g2x28683 g2x31764 g2x35166"],
    [1, "stroke-width", "4.58", "4.7", "g2x40026"],
    [1, "stroke-width", "4.62", "4.7", "g2x31808 g2x32392"],
    [1, "stroke-width", "4.62", "5.27", "g2x39243"],
    [1, "stroke-width", "4.62", "5.54", "g2x25074 g2x32891"],
    [1, "stroke-width", "4.66", "4.7", "g2x38560"],
    [1, "stroke-width", "4.7", "5", "g2x40572"],
    [1, "stroke-width", "4.7", "6.02", "g2x25087"],
    [1, "stroke-width", "4.7", "6.82", "g2x28689"],
    [1, "stroke-width", "4.73", "4.97", "g2x31133"],
    [1, "stroke-width", "4.73", "5", "g2x40262"],
    [1, "stroke-width", "4.73", "5.39", "g2x31689 g2x35629"],
    [1, "stroke-width", "4.73", "5.4", "g2x31428 g2x34349"],
    [1, "stroke-width", "4.73", "5.58", "g2x38868"],
    [
      1,
      "stroke-width",
      "4.73",
      "5.68",
      "g2x13829 g2x26073 g2x31303 g2x31311 g2x32804 g2x33233 g2x34295 g2x35662 g2x37691 g2x38576 g2x38996 g2x39000 g2x40264 g2x40291",
    ],
    [
      1,
      "stroke-width",
      "4.73",
      "6.05",
      "g2x26297 g2x28568 g2x29139 g2x31142 g2x33202 g2x34171 g2x34201 g2x37619 g2x39186 g2x39201",
    ],
    [1, "stroke-width", "4.73", "6.43", "g2x25000"],
    [1, "stroke-width", "4.73", "6.86", "g2x25804"],
    [1, "stroke-width", "4.73", "7.38", "g2x37587"],
    [1, "stroke-width", "4.74", "5.59", "g2x37940"],
    [1, "stroke-width", "4.82", "5.78", "g2x35715"],
    [1, "stroke-width", "4.86", "6.22", "g2x25033"],
    [1, "stroke-width", "4.88", "6.64", "g2x29883"],
    [1, "stroke-width", "4.96", "5", "g2x30294 g2x31145 g2x35574"],
    [1, "stroke-width", "4.96", "5.21", "g2x23972"],
    [1, "stroke-width", "4.96", "5.4", "g2x35600"],
    [
      1,
      "stroke-width",
      "4.96",
      "5.65",
      "g2x22733 g2x28500 g2x33181 g2x35506 g2x39173 g2x39394 g2x40259 g2x40786",
    ],
    [1, "stroke-width", "4.96", "5.9", "g2x26230 g2x28586"],
    [
      1,
      "stroke-width",
      "4.96",
      "5.95",
      "g2x24939 g2x26264 g2x26299 g2x28478 g2x28504 g2x29100 g2x30368 g2x31647 g2x31716 g2x34092 g2x34911 g2x35244 g2x35569 g2x35585 g2x36204 g2x37567 g2x37574 g2x38347",
    ],
    [
      1,
      "stroke-width",
      "4.96",
      "6.35",
      "g2x15118 g2x28463 g2x28579 g2x34121 g2x34203 g2x34907",
    ],
    [1, "stroke-width", "4.96", "6.75", "g2x23304"],
    [1, "stroke-width", "4.96", "7.6", "g2x25014"],
    [1, "stroke-width", "5.01", "5.4", "g2x29205"],
    [1, "stroke-width", "5.02", "5.9", "g2x27969"],
    [1, "stroke-width", "5.11", "5.4", "g2x15716"],
    [1, "stroke-width", "5.11", "5.83", "g2x40254 g2x40260"],
    [1, "stroke-width", "5.11", "6.13", "g2x34212"],
    [1, "stroke-width", "5.15", "6.18", "g2x35711"],
    [1, "stroke-width", "5.19", "5.4", "g2x20686 g2x21129 g2x22080 g2x28556"],
    [1, "stroke-width", "5.19", "5.66", "g2x29778 g2x38578"],
    [1, "stroke-width", "5.19", "5.9", "g2x38332"],
    [
      1,
      "stroke-width",
      "5.19",
      "5.92",
      "g2x22138 g2x23566 g2x26954 g2x29801 g2x30365 g2x32747 g2x35566 g2x35578 g2x35615 g2x36391 g2x36978 g2x38346 g2x40234 g2x40665",
    ],
    [
      1,
      "stroke-width",
      "5.19",
      "6.23",
      "g2x28508 g2x28527 g2x28548 g2x31637 g2x32735 g2x32736 g2x34031 g2x35513 g2x38902",
    ],
    [1, "stroke-width", "5.19", "6.64", "g2x28476 g2x28557 g2x36671"],
    [1, "stroke-width", "5.19", "7.01", "g2x28448"],
    [1, "stroke-width", "5.19", "7.06", "g2x34079"],
    [1, "stroke-width", "5.19", "7.53", "g2x29083"],
    [1, "stroke-width", "5.27", "6.01", "g2x28654"],
    [1, "stroke-width", "5.36", "5.84", "g2x24977 g2x35598 g2x38964"],
    [1, "stroke-width", "5.36", "5.9", "g4x35711"],
    [1, "stroke-width", "5.36", "6.43", "g2x35607"],
    [1, "stroke-width", "5.42", "5.9", "g2x33950"],
    [1, "stroke-width", "5.42", "5.91", "g2x24833 g2x28346"],
    [
      1,
      "stroke-width",
      "5.42",
      "6.18",
      "g2x24140 g2x26066 g2x27047 g2x28364 g2x28418 g2x29002 g2x33288 g2x35550 g2x36349",
    ],
    [1, "stroke-width", "5.42", "6.5", "g2x21137 g2x28307 g2x35496"],
    [1, "stroke-width", "5.42", "6.94", "g2x26243 g2x36064"],
    [1, "stroke-width", "5.61", "6.4", "g2x36772"],
    [1, "stroke-width", "5.64", "5.9", "g2x28241"],
    [1, "stroke-width", "5.64", "6.15", "g2x31458"],
    [
      1,
      "stroke-width",
      "5.64",
      "6.43",
      "g2x30095 g2x31464 g2x31573 g2x35425 g2x35452 g2x36036 g2x36957 g2x38742 g2x40736",
    ],
    [1, "stroke-width", "5.64", "6.7", "g2x24754"],
    [
      1,
      "stroke-width",
      "5.64",
      "6.77",
      "g2x22622 g2x28098 g2x28111 g2x28201 g2x28966 g2x33085 g2x33841",
    ],
    [1, "stroke-width", "5.64", "7.22", "g2x26366"],
    [1, "stroke-width", "5.8", "6.61", "g2x35617"],
    [1, "stroke-width", "5.87", "6.3", "g2x24825 g2x33805"],
    [1, "stroke-width", "5.87", "6.4", "g2x28181"],
    [1, "stroke-width", "5.87", "6.69", "g2x21103 g2x22534 g2x28171"],
    [1, "stroke-width", "5.87", "7.04", "g2x28254"],
    [1, "stroke-width", "5.87", "7.51", "g2x31513"],
    [1, "stroke-width", "5.87", "7.6", "g2x23828"],
    [1, "stroke-width", "6.09", "7.6", "g2x22575"],
    [1, "stroke-width", "6.1", "6.3", "g2x22435 g2x30352"],
    [1, "stroke-width", "6.1", "7.6", "g2x37335 g2x38588"],
    [1, "stroke-width", "6.56", "7.6", "g2x31049"],
    [1, "stroke-width", "6.78", "7.6", "g2x33515"],
    [1, "stroke-width", "7.01", "7.36", "g2x22256"],
    [1, "stroke-width", "7.01", "7.6", "g2x38272"],
    [1, "stroke-width", "7.24", "7.6", "g2x20045"],
    [1, "stroke-width", "7.43", "10.4", "g1x9444"],
    [1, "stroke-width", "8.38", "10.06", "g1x9314"],
    [1, "stroke-width", "8.51", "10.21", "g0x9418"],
    [2, "stroke-width", "2.86", "4.7", "g2x38560"],
    [2, "stroke-width", "3.19", "5.9", "g2x27969"],
    [2, "stroke-width", "3.96", "5", "g2x32232"],
    [2, "stroke-width", "4.17", "7.09", "g2x26326"],
    [2, "stroke-width", "4.62", "5.54", "g2x38555"],
    [2, "stroke-width", "4.91", "5.89", "g2x31649"],
    [2, "stroke-width", "5.25", "5.72", "g2x28187"],
    [2, "stroke-width", "5.25", "5.99", "g2x21066 g2x26053"],
    [2, "stroke-width", "5.6", "6.1", "g2x38500"],
    [2, "stroke-width", "5.61", "8.98", "g2x9370"],
    [2, "stroke-width", "6", "6.3", "g2x20006"],
    [2, "stroke-width", "6.02", "10.84", "g2x9324"],
    [2, "stroke-width", "6.8", "7.6", "g2x31435"],
    [3, "stroke-width", "3.12", "3.74", "g2x31649"],
    [3, "stroke-width", "3.3", "4.7", "g2x38651"],
    [3, "stroke-width", "3.33", "3.8", "g2x26053"],
    [3, "stroke-width", "3.43", "3.74", "g2x38500"],
    [3, "stroke-width", "3.51", "5", "g2x32763"],
    [3, "stroke-width", "3.65", "4.38", "g2x28857"],
    [3, "stroke-width", "3.81", "6.3", "g2x20006"],
    [3, "stroke-width", "4.17", "4.7", "g2x20778"],
    [3, "stroke-width", "4.32", "6.26", "g2x31435"],
    [3, "stroke-width", "4.58", "5.9", "g2x31471"],
    [3, "stroke-width", "4.62", "6.7", "g2x36913"],
    [3, "stroke-width", "4.69", "4.7", "g2x24907"],
    [3, "stroke-width", "4.75", "6.3", "g2x36933"],
    [3, "stroke-width", "4.82", "5.78", "g2x38543 g2x38555"],
    [3, "stroke-width", "4.85", "5.4", "g2x35013"],
    [3, "stroke-width", "4.85", "6.21", "g2x29031"],
    [3, "stroke-width", "5.06", "5.4", "g2x30331"],
    [3, "stroke-width", "5.06", "9.11", "g2x9402"],
    [3, "stroke-width", "5.2", "5.9", "g2x27969"],
    [3, "stroke-width", "5.25", "5.72", "g2x36896"],
    [3, "stroke-width", "5.31", "6.05", "g2x24373"],
    [3, "stroke-width", "5.44", "5.93", "g2x28187"],
    [4, "stroke-width", "2.23", "5", "g2x32763"],
    [4, "stroke-width", "2.52", "5", "g2x32232"],
    [4, "stroke-width", "2.83", "3.4", "g2x38555"],
    [4, "stroke-width", "2.91", "5.9", "g2x31471"],
    [4, "stroke-width", "2.96", "5.4", "g2x31105"],
    [4, "stroke-width", "2.97", "3.8", "g2x29031"],
    [4, "stroke-width", "2.98", "4.7", "g2x24907"],
    [4, "stroke-width", "3.26", "3.72", "g2x24373"],
    [4, "stroke-width", "3.28", "5.9", "g2x32972"],
    [4, "stroke-width", "3.34", "3.64", "g2x28187"],
    [4, "stroke-width", "4.32", "5.4", "g2x31295"],
    [4, "stroke-width", "4.32", "6.3", "g2x36969"],
    [4, "stroke-width", "4.36", "5.23", "g2x38306"],
    [4, "stroke-width", "4.52", "5", "g2x31680"],
    [4, "stroke-width", "4.64", "5.4", "g2x38936"],
    [4, "stroke-width", "4.66", "5.59", "g2x38543"],
    [4, "stroke-width", "4.66", "5.9", "g2x22615"],
    [4, "stroke-width", "4.75", "5.4", "g2x36949"],
    [4, "stroke-width", "4.77", "5.4", "g2x26032"],
    [4, "stroke-width", "4.78", "6.7", "g2x36913"],
    [4, "stroke-width", "4.89", "5.4", "g2x30331"],
    [4, "stroke-width", "4.92", "6.3", "g2x36933"],
    [4, "stroke-width", "5.09", "6.11", "g2x31649"],
    [4, "stroke-width", "5.1", "5.9", "g2x24471"],
    [4, "stroke-width", "5.41", "5.9", "g2x38500"],
    [4, "stroke-width", "5.43", "5.92", "g2x36896"],
    [4, "stroke-width", "5.43", "6.19", "g2x21066 g2x26053"],
    [4, "stroke-width", "5.47", "6.3", "g2x35352"],
    [4, "stroke-width", "5.94", "7.13", "g2x28857"],
    [5, "stroke-width", "2.56", "4.7", "g2x20778"],
    [5, "stroke-width", "2.68", "3.22", "g2x38306"],
    [5, "stroke-width", "2.74", "5.4", "g2x31295"],
    [5, "stroke-width", "2.87", "5", "g2x31680"],
    [5, "stroke-width", "2.93", "6.7", "g2x36913"],
    [5, "stroke-width", "2.96", "3.55", "g2x38543"],
    [5, "stroke-width", "3.02", "4.7", "g2x37326"],
    [5, "stroke-width", "3.02", "6.3", "g2x36933"],
    [5, "stroke-width", "3.03", "5.4", "g2x26032"],
    [5, "stroke-width", "3.08", "5.4", "g2x35013"],
    [5, "stroke-width", "3.09", "5", "g2x35215"],
    [5, "stroke-width", "3.11", "5.4", "g2x30331"],
    [5, "stroke-width", "3.11", "5.9", "g2x25552"],
    [5, "stroke-width", "3.33", "3.63", "g2x36896"],
    [5, "stroke-width", "3.33", "3.8", "g2x21066"],
    [5, "stroke-width", "3.48", "6.3", "g2x35352"],
    [5, "stroke-width", "3.65", "5", "g2x38899"],
    [5, "stroke-width", "4.01", "4.7", "g2x32645"],
    [5, "stroke-width", "4.03", "4.2", "g2x21205"],
    [5, "stroke-width", "4.14", "6.3", "g2x35328"],
    [5, "stroke-width", "4.32", "5.9", "g2x35239"],
    [5, "stroke-width", "4.4", "5.4", "g2x35500"],
    [5, "stroke-width", "4.47", "6.3", "g2x36969"],
    [5, "stroke-width", "4.48", "5.4", "g2x38936"],
    [5, "stroke-width", "4.56", "5", "g2x22120"],
    [5, "stroke-width", "4.64", "6.3", "g2x31623"],
    [5, "stroke-width", "4.68", "5.4", "g2x36074"],
    [5, "stroke-width", "4.68", "5.99", "g2x29031"],
    [5, "stroke-width", "4.73", "5.9", "g2x28310"],
    [5, "stroke-width", "4.74", "5.9", "g2x31471"],
    [5, "stroke-width", "4.83", "5.9", "g2x22615"],
    [5, "stroke-width", "4.92", "5.4", "g2x36949"],
    [5, "stroke-width", "5.13", "5.85", "g2x24373"],
    [5, "stroke-width", "5.16", "5.9", "g2x32972"],
    [5, "stroke-width", "5.74", "6.89", "g2x28857"],
    [6, "stroke-width", "2.46", "4.7", "g2x32645"],
    [6, "stroke-width", "2.56", "4.2", "g2x21205"],
    [6, "stroke-width", "2.74", "6.3", "g2x36969"],
    [6, "stroke-width", "2.8", "5", "g2x22120"],
    [6, "stroke-width", "2.8", "5.4", "g2x35500"],
    [6, "stroke-width", "2.87", "5.4", "g2x36074"],
    [6, "stroke-width", "2.95", "6.3", "g2x31623"],
    [6, "stroke-width", "2.96", "5.9", "g2x22615"],
    [6, "stroke-width", "2.97", "5.64", "g2x36939"],
    [6, "stroke-width", "3.02", "5.4", "g2x36949"],
    [6, "stroke-width", "3.07", "3.68", "g2x26367"],
    [6, "stroke-width", "3.09", "4.7", "g2x29694"],
    [6, "stroke-width", "3.33", "5.16", "g2x36991"],
    [6, "stroke-width", "3.63", "5", "g2x32763"],
    [6, "stroke-width", "4.03", "4.7", "g2x20778"],
    [6, "stroke-width", "4.21", "5.05", "g2x38306"],
    [6, "stroke-width", "4.45", "5", "g2x31684"],
    [6, "stroke-width", "4.45", "5.4", "g2x31665"],
    [6, "stroke-width", "4.68", "5", "g2x31680"],
    [6, "stroke-width", "4.74", "6.4", "g2x24847"],
    [6, "stroke-width", "4.83", "5.4", "g2x31105"],
    [6, "stroke-width", "4.9", "5.9", "g2x28310"],
    [6, "stroke-width", "4.98", "5.4", "g2x26360"],
    [6, "stroke-width", "5.02", "5.4", "g2x35013"],
    [6, "stroke-width", "5.06", "5.9", "g2x25552"],
    [6, "stroke-width", "5.28", "5.9", "g2x24471"],
    [6, "stroke-width", "5.34", "5.9", "g2x32972"],
    [6, "stroke-width", "5.54", "6.04", "g4x38911"],
    [6, "stroke-width", "5.67", "6.3", "g2x35352"],
    [7, "stroke-width", "2.41", "4.7", "g2x35686"],
    [7, "stroke-width", "2.5", "4.2", "g2x29872"],
    [7, "stroke-width", "2.76", "3.15", "g2x38957"],
    [7, "stroke-width", "2.82", "5", "g2x31684"],
    [7, "stroke-width", "2.82", "5.4", "g2x31665"],
    [7, "stroke-width", "2.85", "5.4", "g2x38936"],
    [7, "stroke-width", "3.03", "4.7", "g2x36948"],
    [7, "stroke-width", "3.06", "5.4", "g2x26360"],
    [7, "stroke-width", "3.24", "5.9", "g2x24471"],
    [7, "stroke-width", "3.64", "6.92", "g2x38911"],
    [7, "stroke-width", "3.65", "6.21", "g2x20449"],
    [7, "stroke-width", "4.17", "5.9", "g2x35239"],
    [7, "stroke-width", "4.4", "5", "g2x22120"],
    [7, "stroke-width", "4.47", "5.4", "g2x31295"],
    [7, "stroke-width", "4.66", "5.4", "g2x31105"],
    [7, "stroke-width", "4.8", "6.3", "g2x31623"],
    [7, "stroke-width", "4.89", "5.9", "g2x25552"],
    [7, "stroke-width", "4.94", "5.4", "g2x26032"],
    [7, "stroke-width", "5", "6", "g2x26367"],
    [7, "stroke-width", "5.15", "5.4", "g2x35443"],
    [7, "stroke-width", "5.2", "5.4", "g2x35500"],
    [8, "stroke-width", "2.65", "5.9", "g2x35239"],
    [8, "stroke-width", "3.01", "5.9", "g2x28310"],
    [8, "stroke-width", "3.27", "5.4", "g2x35443"],
    [8, "stroke-width", "3.88", "4.7", "g2x32645"],
    [8, "stroke-width", "4.18", "4.2", "g2x21205"],
    [8, "stroke-width", "4.52", "5.4", "g2x36074"],
    [8, "stroke-width", "4.6", "5", "g2x31684"],
    [8, "stroke-width", "4.94", "6.67", "g2x31243"],
    [8, "stroke-width", "5.39", "6.14", "g2x38957"],
    [9, "stroke-width", "2.31", "4.2", "g2x39015"],
    [9, "stroke-width", "3.79", "4.7", "g2x35686"],
    [9, "stroke-width", "4", "4.7", "g2x35251"],
    [9, "stroke-width", "4.08", "4.2", "g2x29872"],
    [9, "stroke-width", "4.34", "4.95", "g2x38957"],
    [9, "stroke-width", "4.6", "5.4", "g2x31665"],
    [9, "stroke-width", "5.34", "5.4", "g2x35443"],
    [10, "stroke-width", "2.54", "4.7", "g2x35251"],
    [10, "stroke-width", "3.77", "4.2", "g2x39015"],
    [10, "stroke-width", "3.92", "4.7", "g2x35686"],
    [10, "stroke-width", "3.94", "4.2", "g2x29872"],
    [11, "stroke-width", "4.14", "4.7", "g2x35251"],
    [12, "stroke-width", "3.64", "4.2", "g2x39015"],
  ]);
}

function restore027(text: string) {
  return undoDrawingChanges(text, "0.028", 88, [
    [-1, "cy", "111", "112.12", "g4x7735"],
    [
      -1,
      "d",
      "M12 -5C14.88 13 57.12 13 60 -5",
      "M14 -7C16.88 11 59.12 11 62 -7",
      "g3x259 g3x774",
    ],
    [
      -1,
      "d",
      "M14.5 16Q23.05 -2 37 8Q51.85 18 59.5 0",
      "M12.5 18Q21.05 0 35 10Q49.85 20 57.5 2",
      "g2x227 g2x771",
    ],
    [
      -1,
      "d",
      "M15.5 16Q24.05 -2 38 8Q52.85 18 60.5 0",
      "M17.75 19.3Q25.45 -2.66 38 9.54Q51.37 21.74 58.25 -0.22",
      "g0x227 g0x771",
    ],
    [-1, "d", "M16.9 4L36.17 -13", "M18.9 4L38.17 -13", "g2x314"],
    [
      -1,
      "d",
      "M18.2 15L38 -2L57.8 15",
      "M18.2 13L38 -4L57.8 13",
      "g0x226 g0x770",
    ],
    [
      -1,
      "d",
      "M22 -5C25 13 69 13 72 -5",
      "M18 -7.48C21.48 11.96 72.52 11.96 76 -7.48",
      "g4x259 g4x774",
    ],
    [
      -1,
      "d",
      "M22 12L40 -2L58 12",
      "M21.8 10.42L38 -6.66L54.2 10.42",
      "g1x226 g1x770",
    ],
    [-1, "d", "M23.62 11L45 -6", "M26.21 13.2L45.45 -7.54", "g2x341"],
    [-1, "d", "M28 -2L46 12L64 -2", "M30 -6L48 8L66 -6", "g4x269 g4x780"],
    [
      -1,
      "d",
      "M29 12L47 -2L65 12",
      "M30.8 12.42L47 -4.66L63.2 12.42",
      "g4x226 g4x770",
    ],
    [
      -1,
      "d",
      "M31.5 14L43.88 -3M51.75 14L64.12 -3",
      "M31.3 16.86L42.44 -3.88M49.53 16.86L60.66 -3.88",
      "g4x337 g4x779",
    ],
    [-1, "d", "M39.12 13L60.5 -4", "M41.91 11.64L61.15 -9.1", "g4x225 g4x769"],
    [
      -1,
      "d",
      "M48.25 99L41.5 109C64 109 55 128 35.88 122",
      "M46.61 93.72L38.78 104.52C64.88 104.52 54.44 125.04 32.26 118.56",
      "g4x231 g4x807",
    ],
    [
      -1,
      "d",
      "M51.25 99Q24.25 126 50.12 124",
      "M55.05 99.72Q23.73 128.88 53.74 126.72",
      "g1x261 g1x808",
    ],
    [
      -1,
      "d",
      "M60.75 99Q33.75 126 59.62 124",
      "M62.55 97.72Q31.23 126.88 61.24 124.72",
      "g4x491",
    ],
    [-1, "stroke-width", "14", "18.2", "g2x236"],
    [-1, "stroke-width", "6.6", "8.58", "g1x226 g1x770"],
    [-1, "stroke-width", "6.89", "7.85", "g2x314"],
    [-1, "stroke-width", "7.42", "11.13", "g0x226 g0x770"],
    [-1, "stroke-width", "8", "10.4", "g1x259 g1x774"],
    [-1, "stroke-width", "8.2", "10.66", "g4x225 g4x769"],
    [-1, "stroke-width", "8.2", "15.99", "g4x269 g4x780"],
    [-1, "stroke-width", "8.2", "9.35", "g3x259 g3x774"],
    [0, "cx", "18", "20.52", "g0x8230 g1x8230"],
    [
      0,
      "d",
      "M10 0H62V11H42V89H62V100H10V89H30V11H10Z",
      "M11.56 0H60.44V11H41.64V89H60.44V100H11.56V89H30.36V11H11.56Z",
      "g3x73",
    ],
    [0, "d", "M10.44 7L87.56 7", "M5.04 0.98L92.96 0.98", "g2x538"],
    [
      0,
      "d",
      "M11 19.16L42 19.16M26.5 19.16L26.5 94.84M11 94.84L42 94.84",
      "M10.04 19.16L42.9 19.16M26.47 19.16L26.47 94.84M10.04 94.84L42.9 94.84",
      "g1x300",
    ],
    [
      0,
      "d",
      "M11.55 43.56L109.5 43.56V50.52L102.54 57.48L11.55 57.48Z",
      "M11.55 41.17L109.5 41.17V48.55L102.54 55.93L11.55 55.93Z",
      "g4x19968",
    ],
    [0, "d", "M12 2H108V98H12Z", "M12 0H108V96H12Z", "g4x9633"],
    [
      0,
      "d",
      "M14 26L39 26L39 100L14 100Z",
      "M10.83 24.32L38.08 24.32L38.08 103.5L10.83 103.5Z",
      "g4x301",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M67.68 30.15Q83.94 29.5 100.2 30.15M64.84 51.55Q83.94 50.9 103.05 51.55M70.97 85.33Q84.22 84.68 97.47 85.33M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M57.77 -1L111 -1L111 98.76L102.56 98.76M57.77 -1L57.77 66.25Q57.77 94.28 53.88 101M83.94 20.64L83.94 51.21M83.74 5.72L83.74 24.78M70.97 87.55L70.97 58.39L97.47 58.39L97.47 87.55",
      "M14.04 24.04Q28.38 23.39 42.72 24.04M14.04 73.64Q28.38 72.99 42.72 73.64M14.04 48.31Q28.38 47.66 42.72 48.31M67.68 32.15Q83.94 31.5 100.2 32.15M64.84 53.55Q83.94 52.9 103.05 53.55M70.97 87.33Q84.22 86.68 97.47 87.33M22.31 1L11.33 20.79M18.55 7.73L39.9 7.73L30.48 21.2M14.04 22.42L14.04 76.48M42.72 22.42L42.72 76.48M28.38 24.04L28.38 73.64M14.04 81.58L9.39 102.57M22.18 82.87L24.89 101.71M31.87 82.65L35.74 102.14M40.78 82.22L47.37 100.86M57.77 1L111 1L111 100.76L102.56 100.76M57.77 1L57.77 68.25Q57.77 96.28 53.88 103M83.94 22.64L83.94 53.21M83.74 7.72L83.74 26.78M70.97 89.55L70.97 60.39L97.47 60.39L97.47 89.55",
      "g1x39899",
    ],
    [
      0,
      "d",
      "M15.5 2L15.5 76Q15.5 96 34.5 94",
      "M16.74 -1.36L16.74 77.82Q16.74 99.22 37.45 97.08",
      "g1x7735",
    ],
    [
      0,
      "d",
      "M16 41L8 38L8 37L30 31L30 92L16 92Z",
      "M16 39L8 36L8 35L30 29L30 90L16 90Z",
      "g2x297",
    ],
    [
      0,
      "d",
      "M17 28L31 28L31 100L17 100Z",
      "M16.58 30L31.42 30L31.42 102L16.58 102Z",
      "g0x239",
    ],
    [
      0,
      "d",
      "M17 28L31 28L31 100L17 100Z",
      "M17 28.68L31 28.68L31 105L17 105Z",
      "g0x297",
    ],
    [0, "d", "M24 60H120", "M24 61.4H120", "g3x65293"],
    [0, "d", "M24.5 36L24.5 94", "M24.5 38.84L24.5 93.36", "g1x297"],
    [0, "d", "M24.5 36L24.5 94", "M24.5 38L24.5 96", "g1x239"],
    [
      0,
      "d",
      "M3 0H45V3Q32 3 32 11V89Q32 97 45 97V100H3V97Q16 97 16 89V11Q16 3 3 3Z",
      "M3 1H45V3.82Q32 3.82 32 11.34V84.66Q32 92.18 45 92.18V95H3V92.18Q16 92.18 16 84.66V11.34Q16 3.82 3 3.82Z",
      "g2x73",
    ],
    [
      0,
      "d",
      "M3 14L45 14L45 16.58Q32 16.58 32 23.46L32 90.54Q32 97.42 45 97.42L45 100L3 100L3 97.42Q16 97.42 16 90.54L16 23.46Q16 16.58 3 16.58Z",
      "M3 9.84L45 9.84L45 12.57Q32 12.57 32 19.87L32 90.97Q32 98.27 45 98.27L45 101L3 101L3 98.27Q16 98.27 16 90.97L16 19.87Q16 12.57 3 12.57Z",
      "g2x207",
    ],
    [
      0,
      "d",
      "M35.7 0H83.16V3Q68.47 3 68.47 11V89Q68.47 97 83.16 97V100H35.7V97Q50.4 97 50.4 89V11Q50.4 3 35.7 3Z",
      "M33.7 -3H81.16V0.18Q66.47 0.18 66.47 8.66V91.34Q66.47 99.82 81.16 99.82V103H33.7V99.82Q48.4 99.82 48.4 91.34V8.66Q48.4 0.18 33.7 0.18Z",
      "g2x65321",
    ],
    [0, "d", "M36 0 36 28", "M38 0 38 28", "g3x39"],
    [
      0,
      "d",
      "M37.56 0H65.85Q108.9 0 108.9 42V58Q108.9 100 65.85 100H37.56ZM52.32 11V89H65.85Q94.14 89 94.14 58V42Q94.14 11 65.85 11Z",
      "M33.49 0H63.48Q109.11 0 109.11 42V58Q109.11 100 63.48 100H33.49ZM49.14 11V89H63.48Q93.47 89 93.47 58V42Q93.47 11 63.48 11Z",
      "g3x65316",
    ],
    [
      0,
      "d",
      "M38.53 0H80.34V12H67.91V88H80.34V100H38.53V88H50.96V12H38.53Z",
      "M39.82 -2H79.12V10H67.44V86H79.12V98H39.82V86H51.5V10H39.82Z",
      "g0x65321",
    ],
    [
      0,
      "d",
      "M40.46 42.86Q56.2 42.21 71.94 42.86M76.36 26.03Q92.42 25.38 108.48 26.03M81.5 55.1Q92.42 54.45 103.34 55.1M81.5 68.87Q92.42 68.22 103.34 68.87M81.5 83.41Q92.42 82.75 103.34 83.41M67.68 -1L74.82 12.26M109.5 15.32L31.98 15.32L31.98 59.18Q31.98 85.7 15.66 101M7.5 24.5L25.86 43.88M7.5 72.44L30.96 58.16M69.37 24.5Q58.77 30.01 43.03 30.93M56.52 29.09L56.52 70.4M55.88 42.86Q51.06 58.92 40.14 67.19M57.16 42.86Q63.27 59.38 72.26 66.27M49.45 75.75Q49.78 94.44 40.78 99.99M59.41 75.75L59.41 96.2Q59.41 99.99 62.62 99.99L68.41 99.99Q71.3 100.24 71.62 91.15M93.7 26.8L90.49 41.33M81.5 84.17L81.5 41.33L103.34 41.33L103.34 84.17M87.6 84.17L77.32 101M97.24 84.17L107.52 101",
      "M40.46 43.29Q56.2 42.68 71.94 43.29M76.36 27.47Q92.42 26.86 108.48 27.47M81.5 54.79Q92.42 54.18 103.34 54.79M81.5 67.74Q92.42 67.13 103.34 67.74M81.5 81.41Q92.42 80.79 103.34 81.41M67.68 2.06L74.82 14.52M109.5 17.4L31.98 17.4L31.98 58.63Q31.98 83.56 15.66 97.94M7.5 26.03L25.86 44.25M7.5 71.09L30.96 57.67M69.37 26.03Q58.77 31.21 43.03 32.07M56.52 30.34L56.52 69.18M55.88 43.29Q51.06 58.38 40.14 66.16M57.16 43.29Q63.27 58.82 72.26 65.29M49.45 74.21Q49.78 91.77 40.78 96.99M59.41 74.21L59.41 93.43Q59.41 96.99 62.62 96.99L68.41 96.99Q71.3 97.23 71.62 88.68M93.7 28.19L90.49 41.85M81.5 82.12L81.5 41.85L103.34 41.85L103.34 82.12M87.6 82.12L77.32 97.94M97.24 82.12L107.52 97.94",
      "g1x16343",
    ],
    [
      0,
      "d",
      "M46.48 26H72.48V100H46.48ZM46.48 -5H74.56V6L63.12 17H46.48Z",
      "M46.48 25.44H72.48V95H46.48ZM46.48 -3.7H74.56V6.64L63.12 16.98H46.48Z",
      "g4x65353",
    ],
    [
      0,
      "d",
      "M5 14L42 14L42 24.32L31 24.32L31 89.68L42 89.68L42 100L5 100L5 89.68L16 89.68L16 24.32L5 24.32Z",
      "M2.34 8.96L44.52 8.96L44.52 20.72L31.98 20.72L31.98 95.24L44.52 95.24L44.52 107L2.34 107L2.34 95.24L14.88 95.24L14.88 20.72L2.34 20.72Z",
      "g0x206",
    ],
    [
      0,
      "d",
      "M5 14L42 14L42 24.32L31 24.32L31 89.68L42 89.68L42 100L5 100L5 89.68L16 89.68L16 24.32L5 24.32Z",
      "M3 11.84L40 11.84L40 22.78L29 22.78L29 92.06L40 92.06L40 103L3 103L3 92.06L14 92.06L14 22.78L3 22.78Z",
      "g0x300",
    ],
    [
      0,
      "d",
      "M61 100L61 90Q53 102 36 102C16 102 4 86 4 64C4 42 16 26 36 26Q52 26 60 37L60 -4L74 -4L74 100ZM60 64C60 47 52 38 39 38C26 38 18 48 18 64C18 80 26 90 39 90C52 90 60 80 60 64Z",
      "M61 103L61 92.4Q53 105.12 36 105.12C16 105.12 4 88.16 4 64.84C4 41.52 16 24.56 36 24.56Q52 24.56 60 36.22L60 -7.24L74 -7.24L74 103ZM60 64.84C60 46.82 52 37.28 39 37.28C26 37.28 18 47.88 18 64.84C18 81.8 26 92.4 39 92.4C52 92.4 60 81.8 60 64.84Z",
      "g0x7693",
    ],
    [
      0,
      "d",
      "M75.75 50C75.75 59.04 68.7 66.38 60 66.38C51.3 66.38 44.25 59.04 44.25 50C44.25 40.96 51.3 33.62 60 33.62C68.7 33.62 75.75 40.96 75.75 50Z",
      "M79.17 50C79.17 59.67 71.48 67.53 62 67.53C52.52 67.53 44.83 59.67 44.83 50C44.83 40.33 52.52 32.47 62 32.47C71.48 32.47 79.17 40.33 79.17 50Z",
      "g0x8226",
    ],
    [
      0,
      "d",
      "M77.98 50C77.98 59.74 69.92 67.64 60 67.64C50.08 67.64 42.02 59.74 42.02 50C42.02 40.26 50.08 32.36 60 32.36C69.92 32.36 77.98 40.26 77.98 50Z",
      "M77.98 50C77.98 60.32 69.92 68.7 60 68.7C50.08 68.7 42.02 60.32 42.02 50C42.02 39.68 50.08 31.3 60 31.3C69.92 31.3 77.98 39.68 77.98 50Z",
      "g2x8226",
    ],
    [
      0,
      "d",
      "M8 0H31Q66 0 66 42V58Q66 100 31 100H8ZM20 11V89H31Q54 89 54 58V42Q54 11 31 11Z",
      "M9.68 0H31.3Q64.2 0 64.2 42V58Q64.2 100 31.3 100H9.68ZM20.96 11V89H31.3Q52.92 89 52.92 58V42Q52.92 11 31.3 11Z",
      "g3x68",
    ],
    [
      0,
      "d",
      "M8.21 101.45L8.21 2.75L107.72 2.75L103.44 101.45",
      "M8.21 99.45L8.21 0.75L107.72 0.75L103.44 99.45",
      "g2x20886",
    ],
    [
      0,
      "d",
      "M90.31 50C90.31 60.11 82.11 68.31 72 68.31C61.89 68.31 53.69 60.11 53.69 50C53.69 39.89 61.89 31.69 72 31.69C82.11 31.69 90.31 39.89 90.31 50Z",
      "M90.31 50C90.31 60.72 82.11 69.41 72 69.41C61.89 69.41 53.69 60.72 53.69 50C53.69 39.28 61.89 30.59 72 30.59C82.11 30.59 90.31 39.28 90.31 50Z",
      "g3x8226",
    ],
    [0, "stroke-width", "10.2", "11", "g3x72"],
    [0, "stroke-width", "11.5", "13", "g0x20981"],
    [0, "stroke-width", "12", "13", "g3x9633"],
    [0, "stroke-width", "4.26", "7", "g2x9312 g2x9426 g2x9432 g2x9437 g2x9447"],
    [0, "stroke-width", "4.26", "8.5", "g2x9441"],
    [0, "stroke-width", "5.2", "6.08", "g2x9385"],
    [0, "stroke-width", "5.2", "7", "g2x9332 g2x9392"],
    [0, "stroke-width", "5.58", "7", "g3x9406"],
    [0, "stroke-width", "6.92", "8.1", "g2x177"],
    [0, "stroke-width", "9.2", "10", "g3x165"],
    [
      1,
      "d",
      "M35 7L63 7M35 100L63 100",
      "M33.04 0.98L64.96 0.98M33.04 107L64.96 107",
      "g2x538",
    ],
    [
      1,
      "d",
      "M42.75 17.84L76.46 17.84L76.46 19.77Q66.01 19.77 66.01 24.92L66.01 75.08Q66.01 80.23 76.46 80.23L76.46 82.16L42.75 82.16L42.75 80.23Q53.17 80.23 53.17 75.08L53.17 24.92Q53.17 19.77 42.75 19.77Z",
      "M40.34 15.34L78.76 15.34L78.76 17.54Q66.85 17.54 66.85 23.41L66.85 80.59Q66.85 86.46 78.76 86.46L78.76 88.66L40.34 88.66L40.34 86.46Q52.21 86.46 52.21 80.59L52.21 23.41Q52.21 17.54 40.34 17.54Z",
      "g2x9406",
    ],
    [
      1,
      "d",
      "M43 14.87L43 72.84M43 49.21C43.66 31.76 77 28.94 77 48.64L77 72.84",
      "M42.02 14.87L42.02 72.84M42.02 49.21C42.64 31.76 73.98 28.94 73.98 48.64L73.98 72.84",
      "g0x9431",
    ],
    [
      1,
      "d",
      "M47.73 75.37L47.73 30.37L57.27 30.37L58.13 35.99Q65.07 29.11 77.19 29.11Q96.27 29.11 96.27 45.37L96.27 75.37L85.87 75.37L85.87 46.61Q85.87 35.99 74.6 35.99C63.34 35.99 58.13 42.25 58.13 50.37L58.13 75.37Z",
      "M47.73 78.89L47.73 31.19L57.27 31.19L58.13 37.15Q65.07 29.86 77.19 29.86Q96.27 29.86 96.27 47.09L96.27 78.89L85.87 78.89L85.87 48.41Q85.87 37.15 74.6 37.15C63.34 37.15 58.13 43.79 58.13 52.39L58.13 78.89Z",
      "g3x9437",
    ],
    [
      1,
      "d",
      "M53.17 32.79L53.17 71.55M53.17 48.72C53.17 32.26 71.8 31.19 71.8 48.19L71.8 71.55M71.8 48.72C72.2 31.73 90.83 31.19 90.83 48.19L90.83 71.55",
      "M51.17 32.79L51.17 71.55M51.17 48.72C51.17 32.26 69.8 31.19 69.8 48.19L69.8 71.55M69.8 48.72C70.2 31.73 88.83 31.19 88.83 48.19L88.83 71.55",
      "g3x9436",
    ],
    [
      1,
      "d",
      "M60.79 33.44C75.75 33.44 87.56 41.88 87.56 53.15C87.56 65.53 75.75 73.97 59.21 73.97C43.46 73.97 32.44 65.53 32.44 54.27C32.44 41.88 44.25 33.44 60.79 33.44ZM58.42 35.13C48.19 35.13 44.25 42.45 45.04 53.71C45.83 65.53 51.34 72.28 61.58 72.28C71.81 72.28 75.75 64.97 74.96 53.71C74.17 41.88 68.66 35.13 58.42 35.13Z",
      "M62.86 32.28C79.17 32.28 92.04 41.31 92.04 53.37C92.04 66.62 79.17 75.65 61.14 75.65C43.97 75.65 31.96 66.62 31.96 54.57C31.96 41.31 44.83 32.28 62.86 32.28ZM60.28 34.09C49.13 34.09 44.83 41.92 45.69 53.97C46.55 66.62 52.56 73.84 63.72 73.84C74.87 73.84 79.17 66.02 78.31 53.97C77.45 41.31 71.44 34.09 60.28 34.09Z",
      "g2x9438",
    ],
    [
      1,
      "d",
      "M7 100L39 100L39 98Q30 98 30 92L30 91L16 91L16 92Q16 98 7 98Z",
      "M7 98L39 98L39 96Q30 96 30 90L30 89L16 89L16 90Q16 96 7 96Z",
      "g2x297",
    ],
    [
      1,
      "d",
      "M75 34.91L76.5 34.91L77.25 46.06L75 46.06Q72 36.5 60.75 36.5Q50.25 36.5 50.25 42.34C50.25 50.31 78.75 49.78 78.75 61.99Q78.75 72.61 60 72.61Q54.75 72.61 47.25 71.02Q44.25 70.49 43.5 72.08L42 72.08L40.5 59.87L42.75 59.87Q47.25 70.49 60 70.49Q69.75 70.49 69.75 64.65C69.75 56.15 42 56.15 42 44.47Q42 34.38 60 34.38Q66 34.38 71.25 35.97Q74.25 36.5 75 34.91Z",
      "M78.35 33.85L79.99 33.85L80.8 45.78L78.35 45.78Q75.08 35.56 62.82 35.56Q51.37 35.56 51.37 41.8C51.37 50.33 82.44 49.76 82.44 62.83Q82.44 74.19 62 74.19Q56.28 74.19 48.1 72.49Q44.83 71.92 44.02 73.63L42.38 73.63L40.74 60.56L43.2 60.56Q48.1 71.92 62 71.92Q72.63 71.92 72.63 65.68C72.63 56.58 42.38 56.58 42.38 44.08Q42.38 33.29 62 33.29Q68.54 33.29 74.26 34.99Q77.53 35.56 78.35 33.85Z",
      "g2x9442",
    ],
    [
      1,
      "d",
      "M84.38 65.79Q76.12 77.76 60.38 77.76C45.38 77.76 35.62 68.31 35.62 55.71C35.62 42.48 47.62 32.4 64.12 32.4C75.38 32.4 82.88 36.81 82.88 42.48C82.88 48.15 73.12 49.41 71.62 42.48Q70.12 34.29 62.62 34.29C52.88 34.29 47.62 41.85 47.62 53.19Q47.62 72.72 66.38 72.72Q75.38 72.72 82.12 64.53Z",
      "M85.84 65.79Q77.09 77.76 60.4 77.76C44.5 77.76 34.16 68.31 34.16 55.71C34.16 42.48 46.88 32.4 64.37 32.4C76.3 32.4 84.25 36.81 84.25 42.48C84.25 48.15 73.91 49.41 72.32 42.48Q70.73 34.29 62.78 34.29C52.45 34.29 46.88 41.85 46.88 53.19Q46.88 72.72 66.76 72.72Q76.3 72.72 83.45 64.53Z",
      "g2x9374",
    ],
    [2, "cx", "102", "99.48", "g0x8230 g1x8230"],
    [2, "d", "M49 7L49 100", "M49 0.98L49 107", "g2x538"],
    [2, "stroke-width", "11.62", "13", "g4x13017"],
    [2, "stroke-width", "7.02", "8.5", "g2x69 g2x76"],
  ]);
}

function restore026(text: string) {
  return undoDrawingChanges(text, "0.027", 514, [
    [-1, "cy", "-2", "-4", "g3x288"],
    [-1, "cy", "-2", "10", "g0x304 g2x288 g2x7748"],
    [-1, "cy", "-2", "6", "g2x550 g3x304"],
    [-1, "cy", "-2", "8", "g2x558 g3x550 g4x304 g4x550"],
    [-1, "cy", "-3", "4", "g3x7714"],
    [-1, "cy", "-6.5", "8", "g4x7748"],
    [-1, "cy", "-8", "8", "g1x558"],
    [-1, "cy", "5", "-6", "g1x551"],
    [-1, "cy", "5", "8", "g4x279"],
    [-1, "d", "M1 -9L39 -9", "M1.16 -8.74L42.2 -8.74", "g0x298"],
    [
      -1,
      "d",
      "M10 -11L24 4L38 -11",
      "M10.88 -10.46L26 2.44L41.12 -10.46",
      "g0x463",
    ],
    [
      -1,
      "d",
      "M10.5 10Q19.05 -8 33 2Q47.85 12 55.5 -6",
      "M6.7 9.6Q15.93 -5.88 31 2.72Q47.04 11.32 55.3 -4.16",
      "g4x296",
    ],
    [-1, "d", "M11.13 -9.5L31.51 7.5", "M10.1 -5.17L32.11 9.45", "g0x204"],
    [-1, "d", "M12.3 -4L30.83 13", "M13.36 -0.44L33.38 14.18", "g2x236"],
    [
      -1,
      "d",
      "M12.4 2L34 -11L55.6 2",
      "M10.51 0.72L33.84 -10.46L57.17 0.72",
      "g3x194",
    ],
    [
      -1,
      "d",
      "M13.5 7Q22.05 -11 36 -1Q50.85 9 58.5 -9",
      "M11.7 5.02Q20.93 -10.46 36 -1.86Q52.04 6.74 60.3 -8.74",
      "g3x360",
    ],
    [-1, "d", "M15 5L33 -9L51 5", "M11.56 7.3L31 -4.74L50.44 7.3", "g4x206"],
    [
      -1,
      "d",
      "M16 -11L33 3L50 -11",
      "M16.64 -10.46L35 1.58L53.36 -10.46",
      "g4x463",
    ],
    [
      -1,
      "d",
      "M16.08 -9L34 4L51.92 -9",
      "M12.49 -6.74L31.84 4.44L51.19 -6.74",
      "g3x467",
    ],
    [
      -1,
      "d",
      "M16.9 10L31.76 -7M41.2 10L56.04 -7",
      "M15.01 9.6L31.06 -5.02M41.26 9.6L57.28 -5.02",
      "g2x369",
    ],
    [
      -1,
      "d",
      "M17.12 -11L36 2L54.88 -11",
      "M17.61 -8.46L38 2.72L58.39 -8.46",
      "g3x542",
    ],
    [-1, "d", "M17.17 6L35.7 -11", "M18.62 6.16L38.64 -8.46", "g0x205"],
    [-1, "d", "M18 -2L54 -2", "M14.56 -2.72L53.44 -2.72", "g3x7712"],
    [-1, "d", "M18 5L36 -9L54 5", "M14.56 3.3L34 -8.74L53.44 3.3", "g3x206"],
    [-1, "d", "M18 5L36 -9L54 5", "M14.56 5.3L34 -6.74L53.44 5.3", "g3x292"],
    [-1, "d", "M18.07 -7L43.3 10", "M14.64 -5.02L41.88 9.6", "g3x236"],
    [
      -1,
      "d",
      "M20 -11L36 3L52 -11",
      "M16.72 -8.46L34 3.58L51.28 -8.46",
      "g3x461 g3x486",
    ],
    [
      -1,
      "d",
      "M20 -11L36 3L52 -11",
      "M18.72 -6.46L36 5.58L53.28 -6.46",
      "g3x463",
    ],
    [
      -1,
      "d",
      "M20.2 13L33.82 -4M42.48 13L56.08 -4",
      "M16.62 12.18L31.33 -2.44M40.68 12.18L55.37 -2.44",
      "g0x369",
    ],
    [-1, "d", "M20.5 -6L41.88 11", "M17.26 -4.16L40.35 10.46", "g3x249"],
    [-1, "d", "M22.5 -10L43.88 7", "M21.42 -7.6L44.51 7.02", "g3x504"],
    [-1, "d", "M22.5 -11L43.88 6", "M19.42 -10.46L42.51 4.16", "g3x217"],
    [-1, "d", "M22.5 -9.5L43.88 7.5", "M19.42 -7.17L42.51 7.45", "g3x204"],
    [-1, "d", "M28.12 6L49.5 -11", "M27.49 8.16L50.58 -6.46", "g3x218"],
    [-1, "d", "M28.12 8L49.5 -9", "M29.49 5.88L52.58 -8.74", "g3x205"],
    [
      -1,
      "d",
      "M28.4 2L50 -11L71.6 2",
      "M24.51 2.72L47.84 -8.46L71.17 2.72",
      "g2x194",
    ],
    [-1, "d", "M28.59 6.5L48.69 -10.5", "M30 6.59L51.71 -8.03", "g3x500"],
    [-1, "d", "M28.7 4L68.3 4", "M27.12 2.44L69.88 2.44", "g4x7713"],
    [-1, "d", "M30 -11L51.38 6", "M26.92 -8.46L50.01 6.16", "g0x200"],
    [-1, "d", "M30.65 -11L54.17 6", "M29.46 -6.46L54.86 8.16", "g2x200"],
    [
      -1,
      "d",
      "M31 13L43.38 -4M51.25 13L63.62 -4",
      "M29.56 14.18L42.93 -0.44M51.43 14.18L64.79 -0.44",
      "g4x369",
    ],
    [-1, "d", "M31.12 13L52.5 -4", "M32.49 12.18L55.58 -2.44", "g2x243"],
    [
      -1,
      "d",
      "M33 -11L52 3L71 -11",
      "M31.48 -8.46L52 3.58L72.52 -8.46",
      "g0x467",
    ],
    [
      -1,
      "d",
      "M33.5 -11L52.5 2L71.5 -11",
      "M29.82 -10.46L50.34 0.72L70.86 -10.46",
      "g2x467",
    ],
    [-1, "d", "M33.62 13L55 -4", "M34.99 10.18L58.08 -4.44", "g0x501"],
    [
      -1,
      "d",
      "M34 -11L53 2L72 -11",
      "M30.32 -10.46L50.84 0.72L71.36 -10.46",
      "g0x465",
    ],
    [-1, "d", "M34 -2L70 -2", "M30.56 -2.72L69.44 -2.72", "g0x7712"],
    [-1, "d", "M34 -6L55.38 11", "M30.76 -6.16L53.85 8.46", "g4x242"],
    [-1, "d", "M34 8L52 -6L70 8", "M34.56 7.88L54 -4.16L73.44 7.88", "g0x219"],
    [-1, "d", "M34.12 108L25.12 125", "M36.57 105.98L26.85 120.6", "g1x539"],
    [
      -1,
      "d",
      "M34.4 -10L52 3L69.6 -10",
      "M32.99 -5.6L52 5.58L71.01 -5.6",
      "g0x486",
    ],
    [-1, "d", "M35.5 -4L56.88 13", "M34.42 -2.44L57.51 12.18", "g4x249"],
    [-1, "d", "M35.62 6L57 -11", "M36.99 8.16L60.08 -6.46", "g0x201"],
    [
      -1,
      "d",
      "M36 -11L52 3L68 -11",
      "M34.72 -8.46L52 3.58L69.28 -8.46",
      "g2x461",
    ],
    [-1, "d", "M36.15 -11L59.67 6", "M32.96 -6.46L58.36 8.16", "g4x200"],
    [-1, "d", "M36.5 -11L57.88 6", "M33.42 -6.46L56.51 8.16", "g0x192"],
    [
      -1,
      "d",
      "M36.5 5L54.5 -9L72.5 5",
      "M37.06 7.3L56.5 -4.74L75.94 7.3",
      "g2x219",
    ],
    [-1, "d", "M37 5L55 -9L73 5", "M33.56 3.3L53 -8.74L72.44 3.3", "g0x212"],
    [
      -1,
      "d",
      "M37 6L49.38 -11M57.25 6L69.62 -11",
      "M33.56 6.16L46.93 -8.46M55.43 6.16L68.79 -8.46",
      "g0x336",
    ],
    [-1, "d", "M37.33 14.5L60.85 -2.5", "M34.64 15.47L60.04 0.85", "g4x263"],
    [-1, "d", "M37.62 6L59 -11", "M38.99 4.16L62.08 -10.46", "g2x201"],
    [-1, "d", "M37.9 -4L81.1 -4", "M34.17 -4.44L80.83 -4.44", "g4x7712"],
    [
      -1,
      "d",
      "M38 -11C41 7 85 7 88 -11",
      "M36.16 -10.46C39.4 5.02 86.92 5.02 90.16 -10.46",
      "g4x364",
    ],
    [
      -1,
      "d",
      "M38 6L50.38 -11M58.25 6L70.62 -11",
      "M34.56 8.16L47.93 -6.46M56.43 8.16L69.79 -6.46",
      "g1x336",
    ],
    [-1, "d", "M38.15 -11L61.67 6", "M36.96 -6.46L62.36 8.16", "g0x504"],
    [-1, "d", "M38.5 -11L59.88 6", "M37.42 -10.46L60.51 4.16", "g0x217"],
    [
      -1,
      "d",
      "M38.5 9Q47.05 -9 61 1Q75.85 11 83.5 -7",
      "M36.7 10.74Q45.93 -4.74 61 3.86Q77.04 12.46 85.3 -3.02",
      "g4x360",
    ],
    [-1, "d", "M38.62 108L29.62 125", "M39.07 105.98L29.35 120.6", "g4x539"],
    [-1, "d", "M39 -9L57 5L75 -9", "M35.56 -6.74L55 5.3L74.44 -6.74", "g4x344"],
    [-1, "d", "M39.3 -12L64.96 5", "M36 -7.32L63.72 7.3", "g2x504"],
    [
      -1,
      "d",
      "M39.5 -11L55.5 3L71.5 -11",
      "M36.22 -10.46L53.5 1.58L70.78 -10.46",
      "g2x465",
    ],
    [-1, "d", "M39.5 -11L60.88 6", "M40.42 -8.46L63.51 6.16", "g1x217"],
    [-1, "d", "M41 -11L62.38 6", "M37.92 -10.46L61.01 4.16", "g2x217"],
    [-1, "d", "M41.62 113L32.62 130", "M40.07 114.28L30.35 128.9", "g3x536"],
    [-1, "d", "M41.62 113L32.62 130", "M44.07 114.28L34.35 128.9", "g3x539"],
    [-1, "d", "M42 -11L63.38 6", "M38.92 -6.46L62.01 8.16", "g2x210"],
    [-1, "d", "M42 5L60 -9L78 5", "M38.56 7.3L58 -4.74L77.44 7.3", "g4x194"],
    [-1, "d", "M42.12 6L63.5 -11", "M43.49 8.16L66.58 -6.46", "g0x193"],
    [-1, "d", "M42.33 8L65.85 -9", "M41.64 7.88L67.04 -6.74", "g4x201"],
    [
      -1,
      "d",
      "M42.5 -11L59.5 3L76.5 -11",
      "M39.14 -10.46L57.5 1.58L75.86 -10.46",
      "g4x486",
    ],
    [
      -1,
      "d",
      "M42.9 -10L60.5 3L78.1 -10",
      "M39.49 -9.6L58.5 1.58L77.51 -9.6",
      "g4x268",
    ],
    [
      -1,
      "d",
      "M43 -11L60 3L77 -11",
      "M43.64 -6.46L62 5.58L80.36 -6.46",
      "g4x461",
    ],
    [
      -1,
      "d",
      "M43 6L55.38 -11M63.25 6L75.62 -11",
      "M41.56 6.16L54.93 -8.46M63.43 6.16L76.79 -8.46",
      "g4x368",
    ],
    [-1, "d", "M43.54 5L69.2 -12", "M44.78 3.3L72.5 -11.32", "g0x323"],
    [-1, "d", "M44.12 6L65.5 -11", "M41.49 6.16L64.58 -8.46", "g2x193"],
    [-1, "d", "M45.12 6L66.5 -11", "M44.49 4.16L67.58 -10.46", "g1x218"],
    [
      -1,
      "d",
      "M45.5 5L63.5 -9L81.5 5",
      "M46.06 7.3L65.5 -4.74L84.94 7.3",
      "g4x212",
    ],
    [-1, "d", "M46.12 6L67.5 -11", "M47.65 4.16L70.74 -10.46", "g0x218"],
    [-1, "d", "M46.22 -7.5L73.59 9.5", "M42.84 -3.45L72.4 11.17", "g4x210"],
    [
      -1,
      "d",
      "M46.5 -11L63.5 3L80.5 -11",
      "M47.14 -8.46L65.5 3.58L83.86 -8.46",
      "g4x465",
    ],
    [-1, "d", "M46.5 -11L67.88 6", "M43.42 -6.46L66.51 8.16", "g4x192"],
    [-1, "d", "M46.54 5L72.2 -12", "M43.78 7.3L71.5 -7.32", "g1x211"],
    [-1, "d", "M46.62 6L68 -11", "M43.99 8.16L67.08 -6.46", "g2x218"],
    [-1, "d", "M47.12 6L68.5 -11", "M46.49 6.16L69.58 -8.46", "g0x211"],
    [-1, "d", "M47.5 -11L68.88 6", "M44.42 -10.46L67.51 4.16", "g4x217"],
    [-1, "d", "M47.62 6L69 -11", "M46.99 8.16L70.08 -6.46", "g2x211"],
    [-1, "d", "M48.12 6L69.5 -11", "M49.49 8.16L72.58 -6.46", "g2x500"],
    [-1, "d", "M49.41 9.5L76.78 -7.5", "M50.6 9.17L80.16 -5.45", "g4x500"],
    [-1, "d", "M49.62 7L71 -10", "M47.15 5.02L70.24 -9.6", "g2x323"],
    [-1, "d", "M50.12 108L41.12 125", "M48.57 109.98L38.85 124.6", "g0x536"],
    [-1, "d", "M51.12 7L72.5 -10", "M52.65 9.02L75.74 -5.6", "g4x340"],
    [-1, "d", "M51.33 7.5L74.85 -9.5", "M48.64 7.45L74.04 -7.17", "g4x193"],
    [-1, "d", "M52.62 113L43.62 130", "M53.07 114.28L43.35 128.9", "g0x538"],
    [-1, "d", "M53.12 6L74.5 -11", "M54.49 8.16L77.58 -6.46", "g4x218"],
    [-1, "d", "M53.33 6L76.85 -11", "M52.64 6.16L78.04 -8.46", "g4x323"],
    [-1, "d", "M53.62 108L44.62 125", "M56.07 107.98L46.35 122.6", "g1x538"],
    [-1, "d", "M53.67 7L77.62 -10", "M55.12 9.02L80.99 -5.6", "g4x262"],
    [
      -1,
      "d",
      "M8 -11C11 7 55 7 58 -11",
      "M6 -10.46C9.24 5.02 56.76 5.02 60 -10.46",
      "g4x300",
    ],
    [
      -1,
      "d",
      "M8.5 -11L24.5 3L40.5 -11",
      "M5.22 -8.46L22.5 3.58L39.78 -8.46",
      "g2x463",
    ],
    [-1, "r", "4.82", "8.5", "g2x288 g2x550 g2x558 g2x7748"],
    [-1, "r", "5.42", "8.5", "g3x288 g3x304 g3x550 g3x7748"],
    [-1, "r", "5.5", "10", "g0x550"],
    [-1, "r", "5.5", "8.5", "g0x288 g0x304 g0x558"],
    [-1, "r", "5.68", "8.5", "g1x551"],
    [-1, "r", "7.05", "8.5", "g4x278 g4x304 g4x550"],
    [-1, "r", "7.5", "8.5", "g1x558 g4x279"],
    [-1, "stroke-width", "10", "12", "g2x194 g2x467"],
    [-1, "stroke-width", "11", "12", "g4x268"],
    [-1, "stroke-width", "11", "14", "g0x538"],
    [-1, "stroke-width", "13", "14", "g3x486 g4x360"],
    [-1, "stroke-width", "13", "16", "g3x500 g4x201"],
    [-1, "stroke-width", "14", "16", "g4x263"],
    [-1, "stroke-width", "15", "16", "g0x204 g3x204 g3x467 g3x504"],
    [-1, "stroke-width", "5.6", "10", "g2x193 g2x201 g2x243"],
    [-1, "stroke-width", "5.6", "12", "g2x217"],
    [-1, "stroke-width", "5.6", "14", "g2x210 g2x211 g2x218 g2x219 g2x236"],
    [-1, "stroke-width", "6.3", "10", "g3x206 g3x217 g3x218 g3x7712"],
    [-1, "stroke-width", "6.3", "16", "g3x292"],
    [
      -1,
      "stroke-width",
      "6.4",
      "10",
      "g0x200 g0x201 g0x217 g0x336 g0x501 g0x536 g0x7712",
    ],
    [-1, "stroke-width", "6.4", "12", "g0x212"],
    [-1, "stroke-width", "6.4", "14", "g0x192 g0x205"],
    [-1, "stroke-width", "6.4", "16", "g0x193"],
    [-1, "stroke-width", "6.5", "10", "g2x200"],
    [-1, "stroke-width", "6.6", "10", "g1x336 g1x538 g1x539"],
    [-1, "stroke-width", "6.6", "12", "g1x217"],
    [-1, "stroke-width", "6.8", "10", "g2x461 g2x465"],
    [-1, "stroke-width", "6.8", "16", "g2x463"],
    [-1, "stroke-width", "7.4", "14", "g3x360"],
    [-1, "stroke-width", "7.42", "10", "g0x369"],
    [-1, "stroke-width", "7.42", "12", "g0x504"],
    [-1, "stroke-width", "7.6", "10", "g3x461"],
    [-1, "stroke-width", "7.6", "14", "g3x463"],
    [-1, "stroke-width", "7.7", "10", "g0x463"],
    [-1, "stroke-width", "7.81", "10", "g0x323"],
    [-1, "stroke-width", "7.85", "12", "g2x504"],
    [-1, "stroke-width", "8", "10", "g2x369 g3x249"],
    [-1, "stroke-width", "8.05", "10", "g1x211"],
    [
      -1,
      "stroke-width",
      "8.2",
      "10",
      "g4x206 g4x212 g4x217 g4x249 g4x344 g4x368 g4x369",
    ],
    [-1, "stroke-width", "8.2", "12", "g4x218"],
    [-1, "stroke-width", "8.2", "14", "g4x192 g4x194"],
    [-1, "stroke-width", "8.32", "12", "g3x542"],
    [-1, "stroke-width", "8.8", "10", "g4x463 g4x486"],
    [-1, "stroke-width", "8.8", "12", "g4x461"],
    [-1, "stroke-width", "8.8", "14", "g4x465"],
    [-1, "stroke-width", "9.43", "12", "g4x539"],
    [-1, "stroke-width", "9.5", "10", "g0x218 g1x218 g3x536"],
    [-1, "stroke-width", "9.5", "12", "g0x467 g2x500 g3x236 g4x300"],
    [-1, "stroke-width", "9.5", "14", "g3x539"],
    [-1, "stroke-width", "9.51", "10", "g4x7713"],
    [-1, "stroke-width", "9.51", "16", "g4x323"],
    [-1, "stroke-width", "9.6", "16", "g0x211"],
    [
      0,
      "d",
      "M-2.09 60.48L122.09 60.48",
      "M-2.09 61.98L122.09 61.98",
      "g4x8212",
    ],
    [0, "d", "M-6 50L126 50", "M-6 48.5L126 48.5", "g4x8213"],
    [
      0,
      "d",
      "M0 100L42 14L74 14L116 100L88 100L81 83.66L35 83.66L28 100ZM43 65.6L73 65.6L58 32.92Z",
      "M0 100L42 17.44L74 17.44L116 100L88 100L81 84.31L35 84.31L28 100ZM43 66.98L73 66.98L58 35.6Z",
      "g4x192 g4x461 g4x550",
    ],
    [
      0,
      "d",
      "M10 14L62 14L62 23.46L42 23.46L42 90.54L62 90.54L62 100L10 100L10 90.54L30 90.54L30 23.46L10 23.46Z",
      "M10 17.44L62 17.44L62 26.52L42 26.52L42 90.92L62 90.92L62 100L10 100L10 90.92L30 90.92L30 26.52L10 26.52Z",
      "g3x304 g3x463",
    ],
    [
      0,
      "d",
      "M10 14L62 14L62 23.46L42 23.46L42 90.54L62 90.54L62 100L10 100L10 90.54L30 90.54L30 23.46L10 23.46Z",
      "M10 20.02L62 20.02L62 28.82L42 28.82L42 91.2L62 91.2L62 100L10 100L10 91.2L30 91.2L30 28.82L10 28.82Z",
      "g3x206",
    ],
    [
      0,
      "d",
      "M10.24 10.44Q24.8 27 23.68 44.48Q22 51.84 18.64 45.4Q16.96 29.76 9.12 12.28Z",
      "M8.18 7.28Q23.9 25.16 22.69 44.04Q20.88 51.99 17.25 45.03Q15.44 28.14 6.97 9.26Z",
      "g2x65407",
    ],
    [
      0,
      "d",
      "M10.32 10L85.68 10M48 10L48 98",
      "M10.32 9.6L85.68 9.6M48 9.6L48 94.08",
      "g1x538",
    ],
    [
      0,
      "d",
      "M10.32 96.44L109.68 96.44",
      "M7.34 96.44L112.66 96.44",
      "g4x32594",
    ],
    [
      0,
      "d",
      "M10.57 51.03Q60.53 50.13 110.49 50.03M60.53 -0.59L60.53 101.65",
      "M12.07 51.03Q62.03 50.13 111.99 50.03M62.03 -0.59L62.03 101.65",
      "g1x21313",
    ],
    [
      0,
      "d",
      "M10.62 1.59L36.95 1.59L36.95 36.61M11.66 30.43L36.95 30.43M12.35 30.43L9.93 58.24L40.76 58.24L36.95 97.38L23.09 97.38M48.45 -0.45L112.5 -0.45M48.45 3.05L48.45 33.52M48.45 3.97L112.5 3.97M112.5 3.05L112.5 33.52M48.45 31.92L112.5 31.92M48.45 17.65L112.5 17.65M80.47 3.97L80.47 31.92M48.45 41.18L112.5 41.18M48.45 46.13L48.45 89.14M48.45 47.42L112.5 47.42M112.5 46.13L112.5 89.14M48.45 86.88L112.5 86.88M48.45 66.73L112.5 66.73M80.47 47.42L80.47 86.88M48.45 98.41L112.5 98.41",
      "M12.12 1.59L38.45 1.59L38.45 36.61M13.16 30.43L38.45 30.43M13.85 30.43L11.43 58.24L42.26 58.24L38.45 97.38L24.59 97.38M49.95 -0.45L114 -0.45M49.95 3.05L49.95 33.52M49.95 3.97L114 3.97M114 3.05L114 33.52M49.95 31.92L114 31.92M49.95 17.65L114 17.65M81.97 3.97L81.97 31.92M49.95 41.18L114 41.18M49.95 46.13L49.95 89.14M49.95 47.42L114 47.42M114 46.13L114 89.14M49.95 86.88L114 86.88M49.95 66.73L114 66.73M81.97 47.42L81.97 86.88M49.95 98.41L114 98.41",
      "g0x24394",
    ],
    [
      0,
      "d",
      "M10.65 100.47L10.65 3.65L108.3 3.65L104.1 100.47",
      "M9.15 100.47L9.15 3.65L106.8 3.65L102.6 100.47",
      "g0x20886",
    ],
    [
      0,
      "d",
      "M10.9 61.33L10.9 20.13L41.9 20.13L41.9 61.33M10.9 55.15L41.9 55.15M26.4 -1.5L26.4 89.14M7.88 95.32L40.76 81.93M35.47 66.48L44.54 101.5M54.04 8.18L110.06 8.18M82.66 -1.5Q75.96 24.31 51.6 28.82M82.66 8.18Q89.97 24.63 111.89 28.82M58.91 13.98L71.09 18.82M105.8 13.66L93.62 19.15M51.6 34.65L51.6 54.12M51.6 35.26L112.5 35.26M112.5 34.65L112.5 54.12M51.6 53.06L112.5 53.06M52.4 43.97L111.7 43.97M81.37 61.33L81.37 97.81Q81.37 101.5 71.9 99.86M64.45 72.4Q61.07 84.28 51.6 92.89M98.97 72.4Q107.09 85.51 112.5 92.07",
      "M10.9 62.01L10.9 18.34L41.9 18.34L41.9 62.01M10.9 55.46L41.9 55.46M26.4 -4.59L26.4 91.49M7.88 98.04L40.76 83.85M35.47 67.47L44.54 104.59M54.04 5.67L110.06 5.67M82.66 -4.59Q75.96 22.77 51.6 27.55M82.66 5.67Q89.97 23.11 111.89 27.55M58.91 11.82L71.09 16.95M105.8 11.48L93.62 17.3M51.6 33.73L51.6 54.37M51.6 34.38L112.5 34.38M112.5 33.73L112.5 54.37M51.6 53.24L112.5 53.24M52.4 43.61L111.7 43.61M81.37 62.01L81.37 100.68Q81.37 104.59 71.9 102.85M64.45 73.74Q61.07 86.34 51.6 95.46M98.97 73.74Q107.09 87.64 112.5 94.59",
      "g0x34783",
    ],
    [
      0,
      "d",
      "M100 32.06C82 9.7 21 14 21 57C21 99.14 80 106.02 102 81.94",
      "M100 34.78C82 13.31 21 17.44 21 58.72C21 99.17 80 105.78 102 82.66",
      "g4x268",
    ],
    [
      0,
      "d",
      "M11.35 30.39Q24.81 29.74 38.26 30.39M9 101Q24.81 100.35 40.62 101M24.81 -1L24.81 99.88M75.66 -1L82.73 7.98M48.67 21.22L48.67 8.87L109.07 8.87L105.86 20.32M52.52 28.58L52.52 90.14Q52.52 98.1 59.59 98.1L100.72 98.1Q108.43 98.1 108.43 80M105.86 37.27L52.52 69.14",
      "M9.85 30.39Q23.31 29.74 36.76 30.39M7.5 101Q23.31 100.35 39.12 101M23.31 -1L23.31 99.88M74.16 -1L81.23 7.98M47.17 21.22L47.17 8.87L107.57 8.87L104.36 20.32M51.02 28.58L51.02 90.14Q51.02 98.1 58.09 98.1L99.22 98.1Q106.93 98.1 106.93 80M104.36 37.27L51.02 69.14",
      "g1x22376",
    ],
    [
      0,
      "d",
      "M11.35 30.39Q24.81 29.74 38.26 30.39M9 101Q24.81 100.35 40.62 101M51.52 4.59Q78.87 3.94 106.21 4.59M46.74 17.18Q78.87 16.53 111 17.18M48.22 31.2Q56.7 30.55 65.18 31.2M46.74 54.08Q56.7 53.43 66.66 54.08M73.53 31.2Q90.76 30.55 107.98 31.2M70.52 54.08Q90.76 53.43 111 54.08M46.74 73.15Q78.87 72.5 111 73.15M24.81 -1L24.81 99.88M78.87 -1L78.87 16.98M56.7 21.03L56.7 53.72M90.76 21.03L90.76 53.72M65.38 87.87Q66.02 97.59 48.03 100.47M85.3 87.87L85.3 98.51Q85.3 100.47 91.72 100.47L103.29 100.47Q109.07 100.61 109.71 95.88",
      "M12.85 30.39Q26.31 29.74 39.76 30.39M10.5 101Q26.31 100.35 42.12 101M53.02 4.59Q80.37 3.94 107.71 4.59M48.24 17.18Q80.37 16.53 112.5 17.18M49.72 31.2Q58.2 30.55 66.68 31.2M48.24 54.08Q58.2 53.43 68.16 54.08M75.03 31.2Q92.26 30.55 109.48 31.2M72.02 54.08Q92.26 53.43 112.5 54.08M48.24 73.15Q80.37 72.5 112.5 73.15M26.31 -1L26.31 99.88M80.37 -1L80.37 16.98M58.2 21.03L58.2 53.72M92.26 21.03L92.26 53.72M66.88 87.87Q67.52 97.59 49.53 100.47M86.8 87.87L86.8 98.51Q86.8 100.47 93.22 100.47L104.79 100.47Q110.57 100.61 111.21 95.88",
      "g1x22685",
    ],
    [
      0,
      "d",
      "M11.35 30.39Q24.81 29.74 38.26 30.39M9 101Q24.81 100.35 40.62 101M53.81 38.05Q81.76 37.4 109.71 38.05M46.74 97.94Q78.87 97.29 111 97.94M24.81 -1L24.81 99.88M105.86 -1Q84.01 8.76 53.81 9.65L53.81 84.19L80.16 70.88M79.51 6.99Q81.44 65.56 103.93 84.19Q109.07 87.74 109.71 68.22",
      "M9.85 30.39Q23.31 29.74 36.76 30.39M7.5 101Q23.31 100.35 39.12 101M52.31 38.05Q80.26 37.4 108.21 38.05M45.24 97.94Q77.37 97.29 109.5 97.94M23.31 -1L23.31 99.88M104.36 -1Q82.51 8.76 52.31 9.65L52.31 84.19L78.66 70.88M78.01 6.99Q79.94 65.56 102.43 84.19Q107.57 87.74 108.21 68.22",
      "g1x22395",
    ],
    [
      0,
      "d",
      "M11.44 -0.47L23.25 17.04M7.76 31.46L19.57 47.94M10.65 98.41L25.61 64.42M46.28 35.66L46.28 1.12L80.48 1.12L80.48 35.66M46.28 33.04L80.48 33.04M46.28 16.89L80.48 16.89M60.23 34.6L66.13 44.88M40.05 46.51L86.31 46.51M48.81 75.79L48.81 56.66L77.89 56.66L77.89 75.79M48.81 74.34L77.89 74.34M63.18 74.41L63.18 99.14L55.8 99.14M52.35 81.28L41.03 95.71M74.01 81.28L85.32 95.71M108.29 -1.5Q99.61 30.36 86.45 37.79M111.1 30.36Q102.41 64.34 87.29 70.71M112.5 60.09Q104.94 93 87.29 101.5",
      "M8.53 -0.47L21.04 17.04M4.63 31.46L17.14 47.94M7.69 98.41L23.55 64.42M45.46 35.66L45.46 1.12L81.71 1.12L81.71 35.66M45.46 33.04L81.71 33.04M45.46 16.89L81.71 16.89M60.24 34.6L66.5 44.88M38.85 46.51L87.89 46.51M48.14 75.79L48.14 56.66L78.96 56.66L78.96 75.79M48.14 74.34L78.96 74.34M63.37 74.41L63.37 99.14L55.55 99.14M51.89 81.28L39.89 95.71M74.85 81.28L86.84 95.71M111.19 -1.5Q101.99 30.36 88.04 37.79M114.17 30.36Q104.95 64.34 88.93 70.71M115.65 60.09Q107.64 93 88.93 101.5",
      "g0x147606",
    ],
    [
      0,
      "d",
      "M11.55 8.37Q32.97 7.72 54.39 8.37M18.52 64.31Q33.14 63.66 47.76 64.31M18.52 36.74Q33.14 36.09 47.76 36.74M18.52 50.78Q33.14 50.13 47.76 50.78M9 73.94Q32.97 73.29 56.94 73.94M63.06 1.04Q87.03 0.39 111 1.04M70.73 39.8Q87.03 39.15 103.33 39.8M70.73 58.16Q87.03 57.51 103.33 58.16M70.73 77.54Q87.03 76.89 103.33 77.54M32.97 -1L32.97 18.78M18.52 67.69L18.52 23.2L47.76 23.2L47.76 67.69M24.3 79.15L10.53 101M41.64 79.15L55.41 101M88.95 2.06L84.15 21.44M70.73 78.56L70.73 21.44L103.33 21.44L103.33 78.56M79.84 78.56L64.5 101M94.22 78.56L109.56 101",
      "M10.05 8.37Q31.47 7.72 52.89 8.37M17.02 64.31Q31.64 63.66 46.26 64.31M17.02 36.74Q31.64 36.09 46.26 36.74M17.02 50.78Q31.64 50.13 46.26 50.78M7.5 73.94Q31.47 73.29 55.44 73.94M61.56 1.04Q85.53 0.39 109.5 1.04M69.23 39.8Q85.53 39.15 101.83 39.8M69.23 58.16Q85.53 57.51 101.83 58.16M69.23 77.54Q85.53 76.89 101.83 77.54M31.47 -1L31.47 18.78M17.02 67.69L17.02 23.2L46.26 23.2L46.26 67.69M22.8 79.15L9.03 101M40.14 79.15L53.91 101M87.45 2.06L82.65 21.44M69.23 78.56L69.23 21.44L101.83 21.44L101.83 78.56M78.34 78.56L63 101M92.72 78.56L108.06 101",
      "g1x39003",
    ],
    [
      0,
      "d",
      "M11.7 -0.47L11.7 94.29L108.3 94.29M108.3 -0.47L108.3 101.5",
      "M11.7 -3.5L11.7 96.95L108.3 96.95M108.3 -3.5L108.3 104.59",
      "g0x20981",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M52.86 0.41L78.55 0.41L78.55 44.51L69.53 44.51M56.41 6.51L66.25 17.77M52.86 36.07L70.62 24.34M83.67 0.41L109.36 0.41L109.36 44.51L100.34 44.51M87.23 6.51L97.06 17.77M82.17 36.07L99.94 24.34M81.93 53.06Q72.05 61.11 52.86 66.21M81.93 53.06Q89.49 60.44 111 66.21M99.37 70.15Q81.35 76.69 56.93 79.19M104.02 79.81Q85.42 86.35 59.84 89.16M108.67 89.47Q86 97.88 54.6 100.69",
      "M10.31 54.14Q26.37 53.49 42.43 54.14M7.5 101Q26.37 100.35 45.24 101M13.92 37.99Q26.37 37.34 38.82 37.99M26.37 -1Q14.73 31.49 7.9 34.74M26.37 -1Q38.01 31.49 44.84 34.74M26.37 33.32L26.37 100.27M13.12 67.23L19.94 84.56M39.22 67.23L32.79 84.56M51.36 0.41L77.05 0.41L77.05 44.51L68.03 44.51M54.91 6.51L64.75 17.77M51.36 36.07L69.12 24.34M82.17 0.41L107.86 0.41L107.86 44.51L98.84 44.51M85.73 6.51L95.56 17.77M80.67 36.07L98.44 24.34M80.43 53.06Q70.55 61.11 51.36 66.21M80.43 53.06Q87.99 60.44 109.5 66.21M97.87 70.15Q79.85 76.69 55.43 79.19M102.52 79.81Q83.92 86.35 58.34 89.16M107.17 89.47Q84.5 97.88 53.1 100.69",
      "g1x37840",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M77.18 -1Q76.63 33.25 55.05 45.92M83.67 3.69L110.73 3.69L104.17 42.64M81.28 53.06L81.28 96.6Q81.28 101 72.24 99.04M65.13 66.27Q61.9 80.45 52.86 90.72M98.08 66.27Q105.83 81.92 111 89.75",
      "M11.81 55.64Q27.87 54.99 43.93 55.64M9 102.5Q27.87 101.85 46.74 102.5M15.42 39.49Q27.87 38.84 40.32 39.49M27.87 0.5Q16.23 32.99 9.4 36.24M27.87 0.5Q39.51 32.99 46.34 36.24M27.87 34.82L27.87 101.77M14.62 68.73L21.44 86.06M40.72 68.73L34.29 86.06M77.18 0.5Q76.63 34.75 55.05 47.42M83.67 5.19L110.73 5.19L104.17 44.14M81.28 54.56L81.28 98.1Q81.28 102.5 72.24 100.54M65.13 67.77Q61.9 81.95 52.86 92.22M98.08 67.77Q105.83 83.42 111 91.25",
      "g1x37480",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M81.93 -1L52.86 41.84M81.93 -1L111 41.84M73.79 23.48L87.16 38.78M59.84 54.08L104.02 54.08L91.23 80.6M73.79 69.38L92.98 101",
      "M13.31 54.14Q29.37 53.49 45.43 54.14M10.5 101Q29.37 100.35 48.24 101M16.92 37.99Q29.37 37.34 41.82 37.99M29.37 -1Q17.73 31.49 10.9 34.74M29.37 -1Q41.01 31.49 47.84 34.74M29.37 33.32L29.37 100.27M16.12 67.23L22.94 84.56M42.22 67.23L35.79 84.56M83.43 -1L54.36 41.84M83.43 -1L112.5 41.84M75.29 23.48L88.66 38.78M61.34 54.08L105.52 54.08L92.73 80.6M75.29 69.38L94.48 101",
      "g1x37428",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M81.93 -1L81.93 49.49M54.6 15.83L54.6 50.05L109.26 50.05M109.26 15.83L109.26 55.1M56.35 94.8L56.35 69.6L107.51 69.6L107.51 92.47L97.63 92.47M81.93 62.24L81.93 101",
      "M11.81 52.64Q27.87 51.99 43.93 52.64M9 99.5Q27.87 98.85 46.74 99.5M15.42 36.49Q27.87 35.84 40.32 36.49M27.87 -2.5Q16.23 29.99 9.4 33.24M27.87 -2.5Q39.51 29.99 46.34 33.24M27.87 31.82L27.87 98.77M14.62 65.73L21.44 83.06M40.72 65.73L34.29 83.06M81.93 -2.5L81.93 47.99M54.6 14.33L54.6 48.55L109.26 48.55M109.26 14.33L109.26 53.6M56.35 93.3L56.35 68.1L107.51 68.1L107.51 90.97L97.63 90.97M81.93 60.74L81.93 99.5",
      "g1x37535",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M52.86 18.98Q65.36 18.33 77.86 18.98M85.2 19.54Q98.1 18.89 111 19.54M86.51 52.58Q97.46 51.93 108.42 52.58M81.35 72.06Q96.17 71.41 111 72.06M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M64.27 -1L66.72 17.93M63.73 18.98Q63.73 88.38 53.95 101M63.19 46.32L74.6 46.32L73.79 96.79L68.89 96.79M88.76 -1L81.35 37.37M88.44 44.9L81.67 62.61M95.85 52.58Q95.53 87.42 81.99 101M96.17 72.66Q100.69 88.01 111 101",
      "M8.92 54.14Q25.94 53.49 42.97 54.14M5.94 101Q25.94 100.35 45.94 101M12.75 37.99Q25.94 37.34 39.14 37.99M52.43 18.98Q65.68 18.33 78.93 18.98M86.71 19.54Q100.39 18.89 114.06 19.54M88.1 52.58Q99.71 51.93 111.33 52.58M82.63 72.06Q98.34 71.41 114.06 72.06M25.94 -1Q13.6 31.49 6.36 34.74M25.94 -1Q38.28 31.49 45.52 34.74M25.94 33.32L25.94 100.27M11.9 67.23L19.13 84.56M39.56 67.23L32.75 84.56M64.53 -1L67.12 17.93M63.95 18.98Q63.95 88.38 53.59 101M63.38 46.32L75.48 46.32L74.62 96.79L69.42 96.79M90.49 -1L82.63 37.37M90.15 44.9L82.97 62.61M98 52.58Q97.66 87.42 83.31 101M98.34 72.66Q103.13 88.01 114.06 101",
      "g1x37827",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M52.86 18.98Q65.36 18.33 77.86 18.98M85.2 19.54Q98.1 18.89 111 19.54M95.58 72.39Q101.36 71.74 107.15 72.39M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M64.27 -1L66.72 17.93M63.73 18.98Q63.73 88.38 53.95 101M63.19 46.32L74.6 46.32L73.79 96.79L68.89 96.79M88.76 -1L81.35 37.37M81.94 47.14L110.11 47.14L105.07 65.66M95.58 47.7L95.58 90.9M88.17 64.53Q87.28 89.22 81.35 100.44M87.28 79.68Q94.1 98.76 111 99.32",
      "M11.81 52.64Q27.87 51.99 43.93 52.64M9 99.5Q27.87 98.85 46.74 99.5M15.42 36.49Q27.87 35.84 40.32 36.49M52.86 17.48Q65.36 16.83 77.86 17.48M85.2 18.04Q98.1 17.39 111 18.04M95.58 70.89Q101.36 70.24 107.15 70.89M27.87 -2.5Q16.23 29.99 9.4 33.24M27.87 -2.5Q39.51 29.99 46.34 33.24M27.87 31.82L27.87 98.77M14.62 65.73L21.44 83.06M40.72 65.73L34.29 83.06M64.27 -2.5L66.72 16.43M63.73 17.48Q63.73 86.88 53.95 99.5M63.19 44.82L74.6 44.82L73.79 95.29L68.89 95.29M88.76 -2.5L81.35 35.87M81.94 45.64L110.11 45.64L105.07 64.16M95.58 46.2L95.58 89.4M88.17 63.03Q87.28 87.72 81.35 98.94M87.28 78.18Q94.1 97.26 111 97.82",
      "g1x37831",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M52.86 28.21Q81.93 27.56 111 28.21M55.19 70.64Q80.77 69.99 106.35 70.64M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M52.86 30.62L52.86 -1L111 -1L111 30.62M55.19 76.97L55.19 40.29L106.35 40.29L106.35 75.7M80.77 40.29L80.77 70.64M55.19 76.97L55.19 90.25Q55.19 99.1 63.33 99.1L101.12 99.1L109.84 85.19",
      "M11.81 55.64Q27.87 54.99 43.93 55.64M9 102.5Q27.87 101.85 46.74 102.5M15.42 39.49Q27.87 38.84 40.32 39.49M52.86 29.71Q81.93 29.06 111 29.71M55.19 72.14Q80.77 71.49 106.35 72.14M27.87 0.5Q16.23 32.99 9.4 36.24M27.87 0.5Q39.51 32.99 46.34 36.24M27.87 34.82L27.87 101.77M14.62 68.73L21.44 86.06M40.72 68.73L34.29 86.06M52.86 32.12L52.86 0.5L111 0.5L111 32.12M55.19 78.47L55.19 41.79L106.35 41.79L106.35 77.2M80.77 41.79L80.77 72.14M55.19 78.47L55.19 91.75Q55.19 100.6 63.33 100.6L101.12 100.6L109.84 86.69",
      "g1x166330",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M52.86 31.64Q81.93 30.99 111 31.64M61.58 94.88Q81.93 94.23 102.28 94.88M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M105.19 -1L58.67 11.24M81.93 6.14L81.93 56.12M61.58 101L61.58 56.12L102.28 56.12L102.28 101",
      "M13.31 54.14Q29.37 53.49 45.43 54.14M10.5 101Q29.37 100.35 48.24 101M16.92 37.99Q29.37 37.34 41.82 37.99M54.36 31.64Q83.43 30.99 112.5 31.64M63.08 94.88Q83.43 94.23 103.78 94.88M29.37 -1Q17.73 31.49 10.9 34.74M29.37 -1Q41.01 31.49 47.84 34.74M29.37 33.32L29.37 100.27M16.12 67.23L22.94 84.56M42.22 67.23L35.79 84.56M106.69 -1L60.17 11.24M83.43 6.14L83.43 56.12M63.08 101L63.08 56.12L103.78 56.12L103.78 101",
      "g1x37531",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M52.86 44.78Q81.93 44.13 111 44.78M52.86 54.5Q81.93 53.85 111 54.5M52.86 98.48Q81.93 97.83 111 98.48M52.86 76.02Q81.93 75.37 111 76.02M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M81.93 -1L81.93 13.53M56.35 1.01L67.98 13.99M106.35 -0.07L94.72 13.22M54.6 27.51L54.6 17.02L108.67 17.02L106.35 27.51M52.86 45.92L52.86 30.91L111 30.91L111 45.92M52.86 53.06L52.86 101M111 53.06L111 101M81.93 54.5L81.93 98.48",
      "M10.31 54.14Q26.37 53.49 42.43 54.14M7.5 101Q26.37 100.35 45.24 101M13.92 37.99Q26.37 37.34 38.82 37.99M51.36 44.78Q80.43 44.13 109.5 44.78M51.36 54.5Q80.43 53.85 109.5 54.5M51.36 98.48Q80.43 97.83 109.5 98.48M51.36 76.02Q80.43 75.37 109.5 76.02M26.37 -1Q14.73 31.49 7.9 34.74M26.37 -1Q38.01 31.49 44.84 34.74M26.37 33.32L26.37 100.27M13.12 67.23L19.94 84.56M39.22 67.23L32.79 84.56M80.43 -1L80.43 13.53M54.85 1.01L66.48 13.99M104.85 -0.07L93.22 13.22M53.1 27.51L53.1 17.02L107.17 17.02L104.85 27.51M51.36 45.92L51.36 30.91L109.5 30.91L109.5 45.92M51.36 53.06L51.36 101M109.5 53.06L109.5 101M80.43 54.5L80.43 98.48",
      "g1x37946",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M55.19 8.58Q81.93 7.93 108.67 8.58M52.86 35.4Q81.93 34.75 111 35.4M52.86 53.03Q81.93 52.38 111 53.03M53.62 44.03Q81.93 43.38 110.23 44.03M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M82.51 -1Q76.12 24.56 52.86 29.03M82.51 8.58Q89.49 24.88 110.42 29.03M59.84 14.33L71.46 19.13M104.6 14.01L92.98 19.45M52.86 34.8L52.86 54.08M111 34.8L111 54.08M81.28 61.22L81.28 97.34Q81.28 101 72.24 99.38M65.13 72.18Q61.9 83.95 52.86 92.47M98.08 72.18Q105.83 85.17 111 91.66",
      "M13.31 54.14Q29.37 53.49 45.43 54.14M10.5 101Q29.37 100.35 48.24 101M16.92 37.99Q29.37 37.34 41.82 37.99M56.69 8.58Q83.43 7.93 110.17 8.58M54.36 35.4Q83.43 34.75 112.5 35.4M54.36 53.03Q83.43 52.38 112.5 53.03M55.12 44.03Q83.43 43.38 111.73 44.03M29.37 -1Q17.73 31.49 10.9 34.74M29.37 -1Q41.01 31.49 47.84 34.74M29.37 33.32L29.37 100.27M16.12 67.23L22.94 84.56M42.22 67.23L35.79 84.56M84.01 -1Q77.62 24.56 54.36 29.03M84.01 8.58Q90.99 24.88 111.92 29.03M61.34 14.33L72.96 19.13M106.1 14.01L94.48 19.45M54.36 34.8L54.36 54.08M112.5 34.8L112.5 54.08M82.78 61.22L82.78 97.34Q82.78 101 73.74 99.38M66.63 72.18Q63.4 83.95 54.36 92.47M99.58 72.18Q107.33 85.17 112.5 91.66",
      "g1x37904",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M55.86 27.56Q66.11 26.91 76.36 27.56M58.36 96.19Q67.86 95.54 77.36 96.19M83.24 15.86Q96.17 15.21 109.11 15.86M81.35 62.24Q96.17 61.59 111 62.24M81.35 85.19Q96.17 84.54 111 85.19M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M52.86 101Q55.86 75.5 55.86 45.92L55.86 2.06L76.36 2.06L76.36 31.64M58.36 101L58.36 37.76L77.36 37.76L77.36 101M93.97 -1L97.12 13.05M88.29 23.59L92.7 53.81M104.69 23.59L98.7 61.53M96.17 69.38L96.17 101",
      "M11.81 52.64Q27.87 51.99 43.93 52.64M9 99.5Q27.87 98.85 46.74 99.5M15.42 36.49Q27.87 35.84 40.32 36.49M55.86 26.06Q66.11 25.41 76.36 26.06M58.36 94.69Q67.86 94.04 77.36 94.69M83.24 14.36Q96.17 13.71 109.11 14.36M81.35 60.74Q96.17 60.09 111 60.74M81.35 83.69Q96.17 83.04 111 83.69M27.87 -2.5Q16.23 29.99 9.4 33.24M27.87 -2.5Q39.51 29.99 46.34 33.24M27.87 31.82L27.87 98.77M14.62 65.73L21.44 83.06M40.72 65.73L34.29 83.06M52.86 99.5Q55.86 74 55.86 44.42L55.86 0.56L76.36 0.56L76.36 30.14M58.36 99.5L58.36 36.26L77.36 36.26L77.36 99.5M93.97 -2.5L97.12 11.55M88.29 22.09L92.7 52.31M104.69 22.09L98.7 60.03M96.17 67.88L96.17 99.5",
      "g1x37940",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M56.35 10.93Q66.96 10.28 77.57 10.93M52.86 25.13Q66.52 24.48 80.19 25.13M87.16 10.93Q97.77 10.28 108.38 10.93M83.67 25.13Q97.34 24.48 111 25.13M52.86 87.31Q81.93 86.66 111 87.31M52.86 69.82Q81.93 69.17 111 69.82M52.86 78.72Q81.93 78.07 111 78.72M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M57.22 4.11L53.15 18.88M66.52 -1L66.52 24.56M62.61 26.03L62.61 40.65Q62.61 51.39 54.5 54.08M69.63 26.03L69.63 49.9Q69.63 53.78 76.11 52.59L78.54 51.99L79.08 46.32M88.03 4.11L83.96 18.88M97.34 -1L97.34 24.56M93.42 26.03L93.42 40.65Q93.42 51.39 85.32 54.08M100.44 26.03L100.44 49.9Q100.44 53.78 106.93 52.59L109.36 51.99L109.9 46.32M52.86 89.46L52.86 61.22L111 61.22L111 89.46M73.72 92.25Q69.29 98.64 52.86 101M90.15 92.25Q94.57 98.64 111 101",
      "M8.92 54.14Q25.94 53.49 42.97 54.14M5.94 101Q25.94 100.35 45.94 101M12.75 37.99Q25.94 37.34 39.14 37.99M56.13 10.93Q67.38 10.28 78.62 10.93M52.43 25.13Q66.91 24.48 81.4 25.13M88.79 10.93Q100.04 10.28 111.28 10.93M85.09 25.13Q99.58 24.48 114.06 25.13M52.43 87.31Q83.25 86.66 114.06 87.31M52.43 69.82Q83.25 69.17 114.06 69.82M52.43 78.72Q83.25 78.07 114.06 78.72M25.94 -1Q13.6 31.49 6.36 34.74M25.94 -1Q38.28 31.49 45.52 34.74M25.94 33.32L25.94 100.27M11.9 67.23L19.13 84.56M39.56 67.23L32.75 84.56M57.05 4.11L52.74 18.88M66.91 -1L66.91 24.56M62.77 26.03L62.77 40.65Q62.77 51.39 54.17 54.08M70.21 26.03L70.21 49.9Q70.21 53.78 77.08 52.59L79.65 51.99L80.22 46.32M89.71 4.11L85.4 18.88M99.58 -1L99.58 24.56M95.43 26.03L95.43 40.65Q95.43 51.39 86.84 54.08M102.87 26.03L102.87 49.9Q102.87 53.78 109.75 52.59L112.32 51.99L112.89 46.32M52.43 89.46L52.43 61.22L114.06 61.22L114.06 89.46M74.54 92.25Q69.85 98.64 52.43 101M91.96 92.25Q96.64 98.64 114.06 101",
      "g1x38013",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M56.35 16.34Q81.93 15.69 107.51 16.34M53.44 53.06Q81.93 52.41 110.42 53.06M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M81.93 -1Q82.51 76.52 52.86 99.98M83.09 53.06Q94.72 85.7 111 98.96M60.42 23.48L70.3 45.92M104.02 23.48L93.56 45.92",
      "M11.81 52.64Q27.87 51.99 43.93 52.64M9 99.5Q27.87 98.85 46.74 99.5M15.42 36.49Q27.87 35.84 40.32 36.49M56.35 14.84Q81.93 14.19 107.51 14.84M53.44 51.56Q81.93 50.91 110.42 51.56M27.87 -2.5Q16.23 29.99 9.4 33.24M27.87 -2.5Q39.51 29.99 46.34 33.24M27.87 31.82L27.87 98.77M14.62 65.73L21.44 83.06M40.72 65.73L34.29 83.06M81.93 -2.5Q82.51 75.02 52.86 98.48M83.09 51.56Q94.72 84.2 111 97.46M60.42 21.98L70.3 44.42M104.02 21.98L93.56 44.42",
      "g1x166279",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M56.93 37.04Q81.88 36.39 106.84 37.04M65.12 71.88Q82.08 71.23 99.05 71.88M55.85 101Q81.89 100.35 107.93 101M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M56.65 2.73L78.14 2.73Q71.82 32.58 52.86 42.84M52.86 11.13L61.08 23.25M83.83 -1Q93.31 38.17 111 41.9M97.73 1.79L88.88 13.92M108.47 12.99L98.36 23.25M65.12 73.8L65.12 48.53L99.05 48.53L99.05 73.8M68.86 77.47L75.38 95.12M94.37 77.47L87.85 99.52",
      "M11.81 55.64Q27.87 54.99 43.93 55.64M9 102.5Q27.87 101.85 46.74 102.5M15.42 39.49Q27.87 38.84 40.32 39.49M56.93 38.54Q81.88 37.89 106.84 38.54M65.12 73.38Q82.08 72.73 99.05 73.38M55.85 102.5Q81.89 101.85 107.93 102.5M27.87 0.5Q16.23 32.99 9.4 36.24M27.87 0.5Q39.51 32.99 46.34 36.24M27.87 34.82L27.87 101.77M14.62 68.73L21.44 86.06M40.72 68.73L34.29 86.06M56.65 4.23L78.14 4.23Q71.82 34.08 52.86 44.34M52.86 12.63L61.08 24.75M83.83 0.5Q93.31 39.67 111 43.4M97.73 3.29L88.88 15.42M108.47 14.49L98.36 24.75M65.12 75.3L65.12 50.03L99.05 50.03L99.05 75.3M68.86 78.97L75.38 96.62M94.37 78.97L87.85 101.02",
      "g1x37913",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M61.52 21.31Q82.55 20.66 103.58 21.31M52.86 48.93Q81.93 48.28 111 48.93M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M64.61 8.56L55.95 37.25M82.55 -1Q83.16 76.56 54.71 101M82.55 48.93Q91.82 81.87 110.38 99.93",
      "M7.95 54.47Q25.3 53.77 42.64 54.47M4.92 105.08Q25.3 104.38 45.68 105.08M11.85 37.03Q25.3 36.33 38.75 37.03M61.64 19.01Q84.35 18.31 107.07 19.01M52.29 48.84Q83.68 48.14 115.08 48.84M25.3 -5.08Q12.73 30.01 5.35 33.52M25.3 -5.08Q37.87 30.01 45.25 33.52M25.3 31.99L25.3 104.29M10.99 68.61L18.36 87.32M39.18 68.61L32.23 87.32M64.98 5.24L55.63 36.23M84.35 -5.08Q85.01 78.68 54.29 105.08M84.35 48.84Q94.37 84.42 114.41 103.92",
      "g1x37444",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M62.97 12.96Q84.46 12.31 105.94 12.96M52.86 48.39Q81.93 47.74 111 48.39M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M66.76 -1L53.49 31.21M81.3 12.96Q80.67 76.3 54.12 101M81.93 49.47Q90.78 77.38 111 101",
      "M10.31 54.14Q26.37 53.49 42.43 54.14M7.5 101Q26.37 100.35 45.24 101M13.92 37.99Q26.37 37.34 38.82 37.99M61.47 12.96Q82.96 12.31 104.44 12.96M51.36 48.39Q80.43 47.74 109.5 48.39M26.37 -1Q14.73 31.49 7.9 34.74M26.37 -1Q38.01 31.49 44.84 34.74M26.37 33.32L26.37 100.27M13.12 67.23L19.94 84.56M39.22 67.23L32.79 84.56M65.26 -1L51.99 31.21M79.8 12.96Q79.17 76.3 52.62 101M80.43 49.47Q89.28 77.38 109.5 101",
      "g1x37443",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M65.36 36.59Q81.62 35.94 97.87 36.59M61.22 97.69Q81.86 97.04 102.49 97.69M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M80.37 -1Q79.74 22.08 52.86 38.87M80.99 10.74Q89.12 27.11 111 38.45M61.22 101L61.22 57.55L102.49 57.55L102.49 101",
      "M10.31 54.14Q26.37 53.49 42.43 54.14M7.5 101Q26.37 100.35 45.24 101M13.92 37.99Q26.37 37.34 38.82 37.99M63.86 36.59Q80.12 35.94 96.37 36.59M59.72 97.69Q80.36 97.04 100.99 97.69M26.37 -1Q14.73 31.49 7.9 34.74M26.37 -1Q38.01 31.49 44.84 34.74M26.37 33.32L26.37 100.27M13.12 67.23L19.94 84.56M39.22 67.23L32.79 84.56M78.87 -1Q78.24 22.08 51.36 38.87M79.49 10.74Q87.62 27.11 109.5 38.45M59.72 101L59.72 57.55L100.99 57.55L100.99 101",
      "g1x37503",
    ],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M87.86 11.75Q98.54 11.1 109.22 11.75M85.49 31.93Q96.76 31.28 108.03 31.93M84.9 48.93Q97.06 48.28 109.22 48.93M52.86 101Q81.93 100.35 111 101M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M79.05 2.41L55.39 2.41L55.39 52.45L79.61 52.45M67.22 2.41L67.22 18.34M55.39 18.34L76.52 18.34L76.52 35.96L55.39 35.96M67.22 35.96L67.22 52.45M89.64 -1L82.52 25.56M56.42 101L56.42 62.7L107.44 62.7L107.44 101M73.62 62.7L73.62 101M90.23 62.7L90.23 101",
      "M11.81 54.39Q27.87 53.7 43.93 54.39M9 104.06Q27.87 103.37 46.74 104.06M15.42 37.27Q27.87 36.58 40.32 37.27M87.86 9.45Q98.54 8.77 109.22 9.45M85.49 30.85Q96.76 30.16 108.03 30.85M84.9 48.87Q97.06 48.18 109.22 48.87M52.86 104.06Q81.93 103.37 111 104.06M27.87 -4.06Q16.23 30.38 9.4 33.82M27.87 -4.06Q39.51 30.38 46.34 33.82M27.87 32.32L27.87 103.29M14.62 68.26L21.44 86.63M40.72 68.26L34.29 86.63M79.05 -0.45L55.39 -0.45L55.39 52.6L79.61 52.6M67.22 -0.45L67.22 16.44M55.39 16.44L76.52 16.44L76.52 35.12L55.39 35.12M67.22 35.12L67.22 52.6M89.64 -4.06L82.52 24.09M56.42 104.06L56.42 63.46L107.44 63.46L107.44 104.06M73.62 63.46L73.62 104.06M90.23 63.46L90.23 104.06",
      "g1x37969",
    ],
    [
      0,
      "d",
      "M11.92 5.84Q29.84 10.44 29.84 22.4Q28.72 29.76 24.24 23.32Q20.32 14.12 11.36 8.6Z",
      "M9.99 2.31Q29.35 7.28 29.35 20.19Q28.14 28.14 23.3 21.19Q19.07 11.25 9.39 5.29Z",
      "g2x65404",
    ],
    [
      0,
      "d",
      "M111 27.76L94 42.38Q83 31.2 62 31.2Q31 31.2 31 57Q31 83.66 62 83.66Q81 83.66 89 77.64L89 68.18L57 68.18L57 62.16L70 50.98L114 50.98L114 86.24Q95 101.72 60 101.72C22 101.72 4 84.52 4 57C4 28.62 25 12.28 62 12.28Q94 12.28 111 27.76Z",
      "M111 30.65L94 44.68Q83 33.95 62 33.95Q31 33.95 31 58.72Q31 84.31 62 84.31Q81 84.31 89 78.53L89 69.45L57 69.45L57 63.67L70 52.94L114 52.94L114 86.79Q95 101.65 60 101.65C22 101.65 4 85.14 4 58.72C4 31.48 25 15.79 62 15.79Q94 15.79 111 30.65Z",
      "g4x7712",
    ],
    [
      0,
      "d",
      "M111 27.76L94 42.38Q83 31.2 62 31.2Q31 31.2 31 57Q31 83.66 62 83.66Q81 83.66 89 77.64L89 68.18L57 68.18L57 62.16L70 50.98L114 50.98L114 86.24Q95 101.72 60 101.72C22 101.72 4 84.52 4 57C4 28.62 25 12.28 62 12.28Q94 12.28 111 27.76Z",
      "M111 32.82L94 46.41Q83 36.02 62 36.02Q31 36.02 31 60.01Q31 84.8 62 84.8Q81 84.8 89 79.21L89 70.41L57 70.41L57 64.81L70 54.41L114 54.41L114 87.2Q95 101.6 60 101.6C22 101.6 4 85.6 4 60.01C4 33.62 25 18.42 62 18.42Q94 18.42 111 32.82Z",
      "g4x486",
    ],
    [
      0,
      "d",
      "M111.45 1.59L11.7 1.59L11.7 97.38L111.45 97.38",
      "M111.45 0.09L11.7 0.09L11.7 95.88L111.45 95.88",
      "g0x21274",
    ],
    [
      0,
      "d",
      "M12 -0.14L48.04 -0.14M12 41.28L46.85 41.28M30.22 -0.14L30.22 89.24M12 97.96L51.2 76.16M58.8 37.29L58.8 -4.5L93.2 -4.5L93.2 37.29M58.8 34.11L93.2 34.11M58.8 8.22L93.2 8.22M58.8 21.39L93.2 21.39M71.14 41.41Q68.52 50.87 58.8 54.36M80.87 41.41Q83.48 50.87 93.2 54.36M97.6 37.29L97.6 -4.5L132 -4.5L132 37.29M97.6 34.11L132 34.11M97.6 8.22L132 8.22M97.6 21.39L132 21.39M109.94 41.41Q107.32 50.87 97.6 54.36M119.66 41.41Q122.28 50.87 132 54.36M88.08 61.99L69.78 84.52Q99.06 89.2 129.07 103.65M59.53 75.17L131.27 75.17M115.9 75.17Q111.5 98.12 61 104.07",
      "M13.5 -0.14L49.54 -0.14M13.5 41.28L48.35 41.28M31.72 -0.14L31.72 89.24M13.5 97.96L52.7 76.16M60.3 37.29L60.3 -4.5L94.7 -4.5L94.7 37.29M60.3 34.11L94.7 34.11M60.3 8.22L94.7 8.22M60.3 21.39L94.7 21.39M72.64 41.41Q70.02 50.87 60.3 54.36M82.37 41.41Q84.98 50.87 94.7 54.36M99.1 37.29L99.1 -4.5L133.5 -4.5L133.5 37.29M99.1 34.11L133.5 34.11M99.1 8.22L133.5 8.22M99.1 21.39L133.5 21.39M111.44 41.41Q108.82 50.87 99.1 54.36M121.16 41.41Q123.78 50.87 133.5 54.36M89.58 61.99L71.28 84.52Q100.56 89.2 130.57 103.65M61.03 75.17L132.77 75.17M117.4 75.17Q113 98.12 62.5 104.07",
      "g3x29908",
    ],
    [
      0,
      "d",
      "M12 4.92L132 4.92M44.4 -4.5L44.4 15.12M99.6 -4.5L99.6 15.12M27.6 101.23L27.6 26.02L116.4 26.02L116.4 101.23M27.6 51.36L116.4 51.36M27.6 75.89L116.4 75.89M12 101.23L132 101.23",
      "M8.4 4.92L135.6 4.92M42.74 -4.5L42.74 15.12M101.26 -4.5L101.26 15.12M24.94 101.23L24.94 26.02L119.06 26.02L119.06 101.23M24.94 51.36L119.06 51.36M24.94 75.89L119.06 75.89M8.4 101.23L135.6 101.23",
      "g3x33524",
    ],
    [
      0,
      "d",
      "M12 4.92L75.6 4.92M29.17 -4.5L29.17 15.12M58.43 -4.5L58.43 15.12M12 53.81L12 22.75L41.26 22.75L41.26 53.81M12 51.45L41.26 51.45M46.34 53.81L46.34 22.75L75.6 22.75L75.6 53.81M46.34 51.45L75.6 51.45M29.17 59.54L12 77.07M22.18 68.53L22.18 104.5M43.8 59.54L51.43 66.73M22.81 68.53L73.69 68.53M22.18 79.32L71.78 79.32M22.18 89.66L71.78 89.66M22.18 100.9L74.96 100.9M48.25 68.53L48.25 100.9M82.8 -2.32L132 -2.32M109.37 -1.23L104.45 19.48M90.67 80.52L90.67 19.48L124.13 19.48L124.13 80.52M90.67 39.1L124.13 39.1M90.67 58.72L124.13 58.72M90.67 79.43L124.13 79.43M100.02 80.52L84.28 104.5M114.78 80.52L130.52 104.5",
      "M10.5 4.92L74.1 4.92M27.67 -4.5L27.67 15.12M56.93 -4.5L56.93 15.12M10.5 53.81L10.5 22.75L39.76 22.75L39.76 53.81M10.5 51.45L39.76 51.45M44.84 53.81L44.84 22.75L74.1 22.75L74.1 53.81M44.84 51.45L74.1 51.45M27.67 59.54L10.5 77.07M20.68 68.53L20.68 104.5M42.3 59.54L49.93 66.73M21.31 68.53L72.19 68.53M20.68 79.32L70.28 79.32M20.68 89.66L70.28 89.66M20.68 100.9L73.46 100.9M46.75 68.53L46.75 100.9M81.3 -2.32L130.5 -2.32M107.87 -1.23L102.95 19.48M89.17 80.52L89.17 19.48L122.63 19.48L122.63 80.52M89.17 39.1L122.63 39.1M89.17 58.72L122.63 58.72M89.17 79.43L122.63 79.43M98.52 80.52L82.78 104.5M113.28 80.52L129.02 104.5",
      "g3x39028",
    ],
    [
      0,
      "d",
      "M12 4.92L75.6 4.92M29.17 -4.5L29.17 15.12M58.43 -4.5L58.43 15.12M12 53.81L12 22.75L41.26 22.75L41.26 53.81M12 51.45L41.26 51.45M46.34 53.81L46.34 22.75L75.6 22.75L75.6 53.81M46.34 51.45L75.6 51.45M29.17 59.54L12 77.07M22.18 68.53L22.18 104.5M43.8 59.54L51.43 66.73M22.81 68.53L73.69 68.53M22.18 79.32L71.78 79.32M22.18 89.66L71.78 89.66M22.18 100.9L74.96 100.9M48.25 68.53L48.25 100.9M97.4 -4.5Q94.15 40.45 82.8 49.44M94.15 19.1L132 19.1L123.35 46.07M107.67 26.96Q105.51 89.89 82.8 104.5M107.67 41.58Q114.7 89.89 132 103.37",
      "M12 2.22L75.6 2.22M29.17 -7.77L29.17 13.03M58.43 -7.77L58.43 13.03M12 54.04L12 21.12L41.26 21.12L41.26 54.04M12 51.54L41.26 51.54M46.34 54.04L46.34 21.12L75.6 21.12L75.6 54.04M46.34 51.54L75.6 51.54M29.17 60.11L12 78.69M22.18 69.64L22.18 107.77M43.8 60.11L51.43 67.73M22.81 69.64L73.69 69.64M22.18 81.08L71.78 81.08M22.18 92.04L71.78 92.04M22.18 103.95L74.96 103.95M48.25 69.64L48.25 103.95M97.4 -7.77Q94.15 39.88 82.8 49.41M94.15 17.25L132 17.25L123.35 45.83M107.67 25.58Q105.51 92.28 82.8 107.77M107.67 41.07Q114.7 92.28 132 106.57",
      "g3x27489",
    ],
    [
      0,
      "d",
      "M12.06 -1L12.06 88.76Q12.06 96.92 34.5 96.92L90.6 96.92Q107.94 96.92 107.94 76.52",
      "M10.56 -1L10.56 88.76Q10.56 96.92 33 96.92L89.1 96.92Q106.44 96.92 106.44 76.52",
      "g1x20058",
    ],
    [
      0,
      "d",
      "M12.06 99.98L12.06 4.1L106.92 4.1L102.84 99.98",
      "M10.56 99.98L10.56 4.1L105.42 4.1L101.34 99.98",
      "g1x20886",
    ],
    [
      0,
      "d",
      "M12.07 33.68Q30.27 33.03 48.47 33.68M30.93 55.1Q41.46 54.45 51.98 55.1M60.54 10.42Q71.2 9.77 81.87 10.42M58.98 41.84Q71.2 41.19 83.43 41.84M63.21 63.8Q72.54 63.15 81.87 63.8M63.21 81.24Q72.54 80.59 81.87 81.24M89.67 12.26Q97.73 11.61 105.8 12.26M89.67 57.14Q98.78 56.49 107.88 57.14M89.67 69.38Q98.78 68.73 107.88 69.38M89.67 81.62Q98.78 80.97 107.88 81.62M12.07 36.74L12.07 1.04L48.47 1.04L48.47 36.74M30.93 34.7L30.93 84.68M15.58 53.06L15.58 92.84M9 98.96L52.86 80.6M69.38 -1L71.98 8.52M64.7 15.66L68.34 36.13M78.23 15.66L73.28 41.36M63.21 46.94L81.87 46.94L81.87 98.67L77.99 98.67M63.21 46.94L63.21 80.66Q63.21 96.35 60.54 101M89.67 -1L89.67 16.34L108.92 16.34M89.67 16.34L89.67 29.6L105.28 29.6L105.28 44.9L89.67 44.9L89.67 93.86Q90.19 98.96 96.95 98.96L109.44 98.96L111 89.78",
      "M9.19 33.68Q28.49 33.03 47.78 33.68M29.19 55.1Q40.35 54.45 51.5 55.1M60.57 10.42Q71.87 9.77 83.18 10.42M58.92 41.84Q71.87 41.19 84.84 41.84M63.4 63.8Q73.29 63.15 83.18 63.8M63.4 81.24Q73.29 80.59 83.18 81.24M91.45 12.26Q99.99 11.61 108.55 12.26M91.45 57.14Q101.11 56.49 110.75 57.14M91.45 69.38Q101.11 68.73 110.75 69.38M91.45 81.62Q101.11 80.97 110.75 81.62M9.19 36.74L9.19 1.04L47.78 1.04L47.78 36.74M29.19 34.7L29.19 84.68M12.91 53.06L12.91 92.84M5.94 98.96L52.43 80.6M69.94 -1L72.7 8.52M64.98 15.66L68.84 36.13M79.32 15.66L74.08 41.36M63.4 46.94L83.18 46.94L83.18 98.67L79.07 98.67M63.4 46.94L63.4 80.66Q63.4 96.35 60.57 101M91.45 -1L91.45 16.34L111.86 16.34M91.45 16.34L91.45 29.6L108 29.6L108 44.9L91.45 44.9L91.45 93.86Q92 98.96 99.17 98.96L112.41 98.96L114.06 89.78",
      "g1x36504",
    ],
    [
      0,
      "d",
      "M12.3 55.1Q27.36 54.45 42.42 55.1M54.21 8.58Q81.42 7.93 108.63 8.58M51.84 35.4Q81.42 34.75 111 35.4M51.84 53.03Q81.42 52.38 111 53.03M52.62 44.03Q81.42 43.38 110.22 44.03M12.3 61.22L12.3 20.42L42.42 20.42L42.42 61.22M27.36 -1L27.36 88.76M9.37 94.88L41.31 81.62M36.17 66.32L44.99 101M82.01 -1Q75.5 24.56 51.84 29.03M82.01 8.58Q89.11 24.88 110.41 29.03M58.94 14.33L70.77 19.13M104.49 14.01L92.66 19.45M51.84 34.8L51.84 54.08M111 34.8L111 54.08M80.76 61.22L80.76 97.34Q80.76 101 71.56 99.38M64.33 72.18Q61.04 83.95 51.84 92.47M97.85 72.18Q105.74 85.17 111 91.66",
      "M10.8 55.1Q25.86 54.45 40.92 55.1M52.71 8.58Q79.92 7.93 107.13 8.58M50.34 35.4Q79.92 34.75 109.5 35.4M50.34 53.03Q79.92 52.38 109.5 53.03M51.12 44.03Q79.92 43.38 108.72 44.03M10.8 61.22L10.8 20.42L40.92 20.42L40.92 61.22M25.86 -1L25.86 88.76M7.87 94.88L39.81 81.62M34.67 66.32L43.49 101M80.51 -1Q74 24.56 50.34 29.03M80.51 8.58Q87.61 24.88 108.91 29.03M57.44 14.33L69.27 19.13M102.99 14.01L91.16 19.45M50.34 34.8L50.34 54.08M109.5 34.8L109.5 54.08M79.26 61.22L79.26 97.34Q79.26 101 70.06 99.38M62.83 72.18Q59.54 83.95 50.34 92.47M96.35 72.18Q104.24 85.17 109.5 91.66",
      "g1x34783",
    ],
    [
      0,
      "d",
      "M12.63 48.16L12.63 16.88L59.97 16.88Q58.77 76.68 24.02 92.32",
      "M12.63 48.05L12.63 14.89L59.97 14.89Q58.77 78.28 24.02 94.86",
      "g0x65436",
    ],
    [
      0,
      "d",
      "M12.75 0.56L51.6 0.56M7.5 44.85L56.85 44.85M31.67 41.76L31.67 96.01Q31.67 101.5 24.61 99.06M19.06 58.22Q16.54 75.9 9.47 88.7M44.79 58.22Q50.84 77.72 54.88 87.48M107.07 -1.5L68.58 11.89M63.15 38.67L112.5 38.67M86.84 7.77Q88.32 75.75 63.15 101.5M87.83 38.67Q95.72 79.87 112.5 101.5",
      "M12.75 2.06L51.6 2.06M7.5 46.35L56.85 46.35M31.67 43.26L31.67 97.51Q31.67 103 24.61 100.56M19.06 59.72Q16.54 77.4 9.47 90.2M44.79 59.72Q50.84 79.22 54.88 88.98M107.07 0L68.58 13.39M63.15 40.17L112.5 40.17M86.84 9.27Q88.32 77.25 63.15 103M87.83 40.17Q95.72 81.37 112.5 103",
      "g0x31045",
    ],
    [
      0,
      "d",
      "M12.75 0.56L51.6 0.56M7.5 44.85L56.85 44.85M31.67 41.76L31.67 96.01Q31.67 101.5 24.61 99.06M19.06 58.22Q16.54 75.9 9.47 88.7M44.79 58.22Q50.84 77.72 54.88 87.48M67.59 2.62L108.06 2.62M63.15 38.67L112.5 38.67M87.83 2.62Q87.83 81.93 63.15 99.44M88.32 38.67Q96.21 82.96 112.5 99.44",
      "M12.75 -0.94L51.6 -0.94M7.5 43.35L56.85 43.35M31.67 40.26L31.67 94.51Q31.67 100 24.61 97.56M19.06 56.72Q16.54 74.4 9.47 87.2M44.79 56.72Q50.84 76.22 54.88 85.98M67.59 1.12L108.06 1.12M63.15 37.17L112.5 37.17M87.83 1.12Q87.83 80.43 63.15 97.94M88.32 37.17Q96.21 81.46 112.5 97.94",
      "g0x31046",
    ],
    [
      0,
      "d",
      "M12.95 30.8Q26.79 30.15 40.62 30.8M12.95 63.71Q26.79 63.06 40.62 63.71M48.67 10.42Q61.84 9.77 75.01 10.42M46.74 41.84Q61.84 41.19 76.94 41.84M51.96 63.8Q63.49 63.15 75.01 63.8M51.96 81.24Q63.49 80.59 75.01 81.24M84.65 12.26Q94.61 11.61 104.57 12.26M84.65 57.14Q95.9 56.49 107.14 57.14M84.65 69.38Q95.9 68.73 107.14 69.38M84.65 81.62Q95.9 80.97 107.14 81.62M12.95 -1L40.62 -1L40.62 96.61L34.87 96.61M12.95 -1L12.95 62.62Q12.95 92.23 9 101M59.59 -1L62.8 8.52M53.81 15.66L58.31 36.13M70.52 15.66L64.41 41.36M51.96 46.94L75.01 46.94L75.01 98.67L70.22 98.67M51.96 46.94L51.96 80.66Q51.96 96.35 48.67 101M84.65 -1L84.65 16.34L108.43 16.34M84.65 16.34L84.65 29.6L103.93 29.6L103.93 44.9L84.65 44.9L84.65 93.86Q85.3 98.96 93.65 98.96L109.07 98.96L111 89.78",
      "M7.3 28.5Q22.8 27.77 38.29 28.5M7.3 65.36Q22.8 64.63 38.29 65.36M47.31 5.67Q62.06 4.94 76.81 5.67M45.15 40.86Q62.06 40.13 78.97 40.86M51 65.46Q63.91 64.73 76.81 65.46M51 84.99Q63.91 84.26 76.81 84.99M87.61 7.73Q98.76 7 109.92 7.73M87.61 58Q100.21 57.27 112.8 58M87.61 71.71Q100.21 70.98 112.8 71.71M87.61 85.41Q100.21 84.69 112.8 85.41M7.3 -7.12L38.29 -7.12L38.29 102.2L31.85 102.2M7.3 -7.12L7.3 64.13Q7.3 97.3 2.88 107.12M59.54 -7.12L63.14 3.54M53.07 11.54L58.11 34.47M71.78 11.54L64.94 40.32M51 46.57L76.81 46.57L76.81 104.51L71.45 104.51M51 46.57L51 84.34Q51 101.91 47.31 107.12M87.61 -7.12L87.61 12.3L114.24 12.3M87.61 12.3L87.61 27.15L109.2 27.15L109.2 44.29L87.61 44.29L87.61 99.12Q88.34 104.84 97.69 104.84L114.96 104.84L117.12 94.55",
      "g1x26407",
    ],
    [
      0,
      "d",
      "M12.95 30.8Q26.79 30.15 40.62 30.8M12.95 63.71Q26.79 63.06 40.62 63.71M74.37 11.24Q89.15 10.59 103.93 11.24M61.52 72.01Q86.26 71.36 111 72.01M61.52 89.92Q86.26 89.27 111 89.92M61.52 80.77Q86.26 80.12 111 80.77M61.52 100.52Q86.26 99.87 111 100.52M12.95 -1L40.62 -1L40.62 96.61L34.87 96.61M12.95 -1L12.95 62.62Q12.95 92.23 9 101M74.37 -1L74.37 25.52M46.74 101Q54.45 78.56 54.45 25.52L109.71 25.52L104.57 43.88M61.52 52.04L98.15 40.82M76.3 31.64L76.3 59.18Q76.3 66.32 85.94 66.32L101.36 66.32L105.22 53.06M61.52 71.42L61.52 90.94M111 71.42L111 90.94M86.26 72.01L86.26 89.92M66.96 100.36L66.96 93.33L105.56 93.33L105.56 100.36M79.83 93.33L79.83 100.36M92.69 93.33L92.69 100.36",
      "M14.45 30.8Q28.29 30.15 42.12 30.8M14.45 63.71Q28.29 63.06 42.12 63.71M75.87 11.24Q90.65 10.59 105.43 11.24M63.02 72.01Q87.76 71.36 112.5 72.01M63.02 89.92Q87.76 89.27 112.5 89.92M63.02 80.77Q87.76 80.12 112.5 80.77M63.02 100.52Q87.76 99.87 112.5 100.52M14.45 -1L42.12 -1L42.12 96.61L36.37 96.61M14.45 -1L14.45 62.62Q14.45 92.23 10.5 101M75.87 -1L75.87 25.52M48.24 101Q55.95 78.56 55.95 25.52L111.21 25.52L106.07 43.88M63.02 52.04L99.65 40.82M77.8 31.64L77.8 59.18Q77.8 66.32 87.44 66.32L102.86 66.32L106.72 53.06M63.02 71.42L63.02 90.94M112.5 71.42L112.5 90.94M87.76 72.01L87.76 89.92M68.46 100.36L68.46 93.33L107.06 93.33L107.06 100.36M81.33 93.33L81.33 100.36M94.19 93.33L94.19 100.36",
      "g1x33242",
    ],
    [
      0,
      "d",
      "M13.04 3.67L108.07 3.67M24.09 47.34L97.02 47.34M8.62 97.39L112.49 97.39",
      "M10.22 3.67L110.95 3.67M21.94 47.34L99.24 47.34M5.54 97.39L115.64 97.39",
      "g0x19977",
    ],
    [
      0,
      "d",
      "M13.08 0.02L13.08 93.86L106.92 93.86M106.92 0.02L106.92 101",
      "M14.58 0.02L14.58 93.86L108.42 93.86M108.42 0.02L108.42 101",
      "g1x20981",
    ],
    [
      0,
      "d",
      "M13.8 1.59L106.2 1.59M21.15 47.94L98.85 47.94M7.5 97.38L112.5 97.38M60 1.59L60 97.38",
      "M11.03 1.59L108.97 1.59M18.82 47.94L101.18 47.94M4.35 97.38L115.65 97.38M60 1.59L60 97.38",
      "g0x29579",
    ],
    [
      0,
      "d",
      "M13.8 2.62L98.85 2.62L98.85 51.03M18 42.79L98.85 42.79M18 22L18 86.05Q18 97.38 33.75 97.38L94.65 97.38Q108.3 97.38 110.4 75.75",
      "M15.3 2.62L100.35 2.62L100.35 51.03M19.5 42.79L100.35 42.79M19.5 22L19.5 86.05Q19.5 97.38 35.25 97.38L96.15 97.38Q109.8 97.38 111.9 75.75",
      "g0x24050",
    ],
    [
      0,
      "d",
      "M13.99 -2.5L13.99 57.35Q13.99 86.75 6.5 100.4M60 3.8L60 94.1M111.36 -2.5L111.36 102.5",
      "M13.99 -4L13.99 55.85Q13.99 85.25 6.5 98.9M60 2.3L60 92.6M111.36 -4L111.36 101",
      "g2x24029",
    ],
    [
      0,
      "d",
      "M13.99 1.7L106.01 1.7M6.5 45.8L113.5 45.8",
      "M13.99 0.2L106.01 0.2M6.5 44.3L113.5 44.3",
      "g2x24178",
    ],
    [
      0,
      "d",
      "M14.04 14L14.04 66.46C14.04 105.16 57.96 105.16 57.96 66.46L57.96 14",
      "M14.04 20.02L14.04 68.81C14.04 104.8 57.96 104.8 57.96 68.81L57.96 20.02",
      "g3x217 g3x218",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M68.01 -1L78.45 3.39Q85.82 83.45 111 101M82.75 27.52Q74.76 72.48 53.88 101",
      "M14.04 23.54Q28.38 22.89 42.72 23.54M14.04 73.14Q28.38 72.49 42.72 73.14M14.04 47.81Q28.38 47.16 42.72 47.81M22.31 0.5L11.33 20.29M18.55 7.23L39.9 7.23L30.48 20.7M14.04 21.92L14.04 75.98M42.72 21.92L42.72 75.98M28.38 23.54L28.38 73.14M14.04 81.08L9.39 102.07M22.18 82.37L24.89 101.21M31.87 82.15L35.74 101.64M40.78 81.72L47.37 100.36M68.01 0.5L78.45 4.89Q85.82 84.95 111 102.5M82.75 29.02Q74.76 73.98 53.88 102.5",
      "g1x39774",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M76.16 -1L57.88 18.28M68.16 7.81L102.43 7.81Q89.87 41.96 53.88 54.08M64.73 14.42Q79.58 43.61 111 53.53M72.33 56.12L93.49 70.48M67.5 79.01L99.43 101",
      "M14.04 23.54Q28.38 22.89 42.72 23.54M14.04 73.14Q28.38 72.49 42.72 73.14M14.04 47.81Q28.38 47.16 42.72 47.81M22.31 0.5L11.33 20.29M18.55 7.23L39.9 7.23L30.48 20.7M14.04 21.92L14.04 75.98M42.72 21.92L42.72 75.98M28.38 23.54L28.38 73.14M14.04 81.08L9.39 102.07M22.18 82.37L24.89 101.21M31.87 82.15L35.74 101.64M40.78 81.72L47.37 100.36M76.16 0.5L57.88 19.78M68.16 9.31L102.43 9.31Q89.87 43.46 53.88 55.58M64.73 15.92Q79.58 45.11 111 55.03M72.33 57.62L93.49 71.98M67.5 80.51L99.43 102.5",
      "g1x39831",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M53.88 34.48Q69.02 33.83 84.15 34.48M53.88 20.59Q69.02 19.94 84.15 20.59M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M65.28 -1L62.44 5.16M53.88 36.74L53.88 7.03L84.15 7.03L84.15 36.74M56.6 43.88L56.6 92.43Q56.6 98.72 59.93 98.72L79.31 98.72Q82.94 98.72 82.94 84.44M81.73 50.73L56.6 75.87M90.86 101L90.86 3.08L108.89 3.08L108.89 80.6L100.46 80.6",
      "M14.04 20.36Q28.38 19.67 42.72 20.36M14.04 72.94Q28.38 72.25 42.72 72.94M14.04 46.09Q28.38 45.4 42.72 46.09M53.88 33.55Q69.02 32.86 84.15 33.55M53.88 18.83Q69.02 18.14 84.15 18.83M22.31 -4.06L11.33 16.92M18.55 3.07L39.9 3.07L30.48 17.35M14.04 18.65L14.04 75.95M42.72 18.65L42.72 75.95M28.38 20.36L28.38 72.94M14.04 81.35L9.39 103.6M22.18 82.72L24.89 102.69M31.87 82.49L35.74 103.15M40.78 82.03L47.37 101.79M65.28 -4.06L62.44 2.47M53.88 35.94L53.88 4.45L84.15 4.45L84.15 35.94M56.6 43.51L56.6 94.98Q56.6 101.64 59.93 101.64L79.31 101.64Q82.94 101.64 82.94 86.51M81.73 50.77L56.6 77.42M90.86 104.06L90.86 0.26L108.89 0.26L108.89 82.44L100.46 82.44",
      "g1x39933",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M54.45 39.8Q82.44 39.15 110.43 39.8M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M105.86 -1Q87.01 11.24 59.02 13.28M83.01 9.2L83.01 101M81.87 39.8Q73.3 75.5 53.88 93.86M84.15 39.8Q95.01 76.52 111 91.82",
      "M15.54 22.04Q29.88 21.39 44.22 22.04M15.54 71.64Q29.88 70.99 44.22 71.64M15.54 46.31Q29.88 45.66 44.22 46.31M55.95 39.8Q83.94 39.15 111.93 39.8M23.81 -1L12.83 18.79M20.05 5.73L41.4 5.73L31.98 19.2M15.54 20.42L15.54 74.48M44.22 20.42L44.22 74.48M29.88 22.04L29.88 71.64M15.54 79.58L10.89 100.57M23.68 80.87L26.39 99.71M33.37 80.65L37.24 100.14M42.28 80.22L48.87 98.86M107.36 -1Q88.51 11.24 60.52 13.28M84.51 9.2L84.51 101M83.37 39.8Q74.8 75.5 55.38 93.86M85.65 39.8Q96.51 76.52 112.5 91.82",
      "g1x31308",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M61.02 62.39Q86.01 61.74 111 62.39M61.02 80.49Q86.01 79.84 111 80.49M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M54.45 1.33L109.86 1.33L83.58 30.01M64.73 15.28L92.72 37.76M61.02 44.9L111 44.9L111 98.59L100.61 98.59M61.02 44.9L61.02 79.89Q61.02 96.17 53.88 101M85.69 44.9L85.69 100.4",
      "M8.52 18.68Q24.59 17.96 40.65 18.68M8.52 74.24Q24.59 73.51 40.65 74.24M8.52 45.87Q24.59 45.14 40.65 45.87M61.14 63.88Q89.13 63.15 117.12 63.88M61.14 84.15Q89.13 83.42 117.12 84.15M17.79 -7.12L5.49 15.04M13.58 0.42L37.49 0.42L26.94 15.5M8.52 16.87L8.52 77.42M40.65 16.87L40.65 77.42M24.59 18.68L24.59 74.24M8.52 83.13L3.32 106.64M17.64 84.57L20.68 105.68M28.49 84.33L32.83 106.16M38.47 83.85L45.85 104.72M53.78 -4.51L115.84 -4.51L86.41 27.61M65.3 11.11L96.65 36.29M61.14 44.29L117.12 44.29L117.12 104.42L105.48 104.42M61.14 44.29L61.14 83.48Q61.14 101.71 53.15 107.12M88.77 44.29L88.77 106.45",
      "g1x39890",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M64.16 20.42Q87.58 19.77 111 20.42M78.44 45.92Q92.15 45.27 105.86 45.92M78.44 71.42Q93.01 70.77 107.57 71.42M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M69.87 -1L53.88 40.82M78.44 20.42L78.44 101",
      "M14.04 20.54Q28.38 19.89 42.72 20.54M14.04 70.14Q28.38 69.49 42.72 70.14M14.04 44.81Q28.38 44.16 42.72 44.81M64.16 18.92Q87.58 18.27 111 18.92M78.44 44.42Q92.15 43.77 105.86 44.42M78.44 69.92Q93.01 69.27 107.57 69.92M22.31 -2.5L11.33 17.29M18.55 4.23L39.9 4.23L30.48 17.7M14.04 18.92L14.04 72.98M42.72 18.92L42.72 72.98M28.38 20.54L28.38 70.14M14.04 78.08L9.39 99.07M22.18 79.37L24.89 98.21M31.87 79.15L35.74 98.64M40.78 78.72L47.37 97.36M69.87 -2.5L53.88 39.32M78.44 18.92L78.44 99.5",
      "g1x39827",
    ],
    [
      0,
      "d",
      "M14.49 100L14.49 20.02L17.4 20.02L54.6 93.98L57.51 93.98L57.51 14",
      "M14.49 100L14.49 25.62L17.4 25.62L54.6 94.4L57.51 94.4L57.51 20.02",
      "g3x7748",
    ],
    [
      0,
      "d",
      "M14.49 14L14.49 100M57.51 14L57.51 100M14.49 56.14L57.51 56.14",
      "M14.49 17.44L14.49 100M57.51 17.44L57.51 100M14.49 57.89L57.51 57.89",
      "g3x542",
    ],
    [
      0,
      "d",
      "M14.49 14L14.49 100M57.51 14L57.51 100M14.49 56.14L57.51 56.14",
      "M14.49 20.02L14.49 100M57.51 20.02L57.51 100M14.49 59.21L57.51 59.21",
      "g3x292",
    ],
    [
      0,
      "d",
      "M14.64 1.4L95.64 1.4Q80.52 71.6 6 102.92M22.2 19.76Q44.88 73.76 114 101.84",
      "M11.92 1.4L97.78 1.4Q81.75 71.6 2.76 102.92M19.93 19.76Q43.97 73.76 117.24 101.84",
      "g4x21448",
    ],
    [
      0,
      "d",
      "M14.64 1.4L95.64 1.4Q80.52 71.6 6 102.92M22.2 19.76Q44.88 73.76 114 101.84M10.32 13.28L29.76 32.72",
      "M12.83 -0.54L97.07 -0.54Q81.34 72.46 3.84 105.04M20.69 18.55Q44.28 74.71 116.16 103.91M8.33 11.81L28.55 32.03",
      "g4x21449",
    ],
    [
      0,
      "d",
      "M14.82 4.17Q60.53 3.27 106.24 3.17M25.45 47.84Q60.53 46.94 95.61 46.84M10.57 97.89Q60.53 96.99 110.49 96.89",
      "M14.82 5.67Q60.53 4.77 106.24 4.67M25.45 49.34Q60.53 48.44 95.61 48.34M10.57 99.39Q60.53 98.49 110.49 98.39",
      "g1x19977",
    ],
    [
      0,
      "d",
      "M15 5L105 95M15 95L105 5",
      "M13.5 5L103.5 95M13.5 95L103.5 5",
      "g2x8251",
    ],
    [
      0,
      "d",
      "M15.12 2.06Q60 1.41 104.88 2.06M22.26 47.96Q60 47.31 97.74 47.96M9 96.92Q60 96.27 111 96.92M60 2.06L60 96.92",
      "M12.43 2.06Q60 1.41 107.57 2.06M20 47.96Q60 47.31 100 47.96M5.94 96.92Q60 96.27 114.06 96.92M60 2.06L60 96.92",
      "g1x29579",
    ],
    [
      0,
      "d",
      "M15.49 16.71Q37.65 16.06 59.82 16.71M25.26 23.82Q41.44 23.17 57.61 23.82M20.89 40.68Q41.44 40.03 61.98 40.68M69.18 18.51Q90.09 17.86 111 18.51M9 62.24Q15.49 46.43 15.49 28.09L15.49 0.9L59.82 0.9L59.82 19.24M41.02 39.5L41.02 60.15Q41.02 62.24 35.14 61.31M30.51 45.76Q28.42 52.49 22.54 57.37M51.94 45.76Q56.98 53.19 60.34 56.9M99.18 -1L99.18 62.24L91.91 62.24M76 28.6L85.54 44.75M57.26 69.38Q56.16 87.69 9 101M58.36 78.7Q72.61 91.68 111 100.67M11.19 75.71L24.35 80.7M105.51 75.71L84.68 81.36",
      "M16.99 16.71Q39.15 16.06 61.32 16.71M26.76 23.82Q42.94 23.17 59.11 23.82M22.39 40.68Q42.94 40.03 63.48 40.68M70.68 18.51Q91.59 17.86 112.5 18.51M10.5 62.24Q16.99 46.43 16.99 28.09L16.99 0.9L61.32 0.9L61.32 19.24M42.52 39.5L42.52 60.15Q42.52 62.24 36.64 61.31M32.01 45.76Q29.92 52.49 24.04 57.37M53.44 45.76Q58.48 53.19 61.84 56.9M100.68 -1L100.68 62.24L93.41 62.24M77.5 28.6L87.04 44.75M58.76 69.38Q57.66 87.69 10.5 101M59.86 78.7Q74.11 91.68 112.5 100.67M12.69 75.71L25.85 80.7M107.01 75.71L86.18 81.36",
      "g1x29096",
    ],
    [
      0,
      "d",
      "M15.49 16.99Q37.65 16.34 59.82 16.99M25.26 24.22Q41.44 23.57 57.61 24.22M20.89 41.35Q41.44 40.7 61.98 41.35M69.18 18.83Q90.09 18.18 111 18.83M9 63.26Q15.49 47.2 15.49 28.56L15.49 0.93L59.82 0.93L59.82 19.56M41.02 40.15L41.02 61.14Q41.02 63.26 35.14 62.32M30.51 46.52Q28.42 53.36 22.54 58.31M51.94 46.52Q56.98 54.06 60.34 57.84M99.18 -1L99.18 63.26L91.91 63.26M76 29.08L85.54 45.49M22.26 81.11Q22.26 93.04 9 95.49M41.64 76.21L41.64 94.88Q41.64 99.78 53.88 99.78L78.36 99.78Q90.6 99.78 90.6 91.82M53.88 70.4L75.3 78.36M88.56 78.97L111 90.6",
      "M13.99 16.99Q36.15 16.34 58.32 16.99M23.76 24.22Q39.94 23.57 56.11 24.22M19.39 41.35Q39.94 40.7 60.48 41.35M67.68 18.83Q88.59 18.18 109.5 18.83M7.5 63.26Q13.99 47.2 13.99 28.56L13.99 0.93L58.32 0.93L58.32 19.56M39.52 40.15L39.52 61.14Q39.52 63.26 33.64 62.32M29.01 46.52Q26.92 53.36 21.04 58.31M50.44 46.52Q55.48 54.06 58.84 57.84M97.68 -1L97.68 63.26L90.41 63.26M74.5 29.08L84.04 45.49M20.76 81.11Q20.76 93.04 7.5 95.49M40.14 76.21L40.14 94.88Q40.14 99.78 52.38 99.78L76.86 99.78Q89.1 99.78 89.1 91.82M52.38 70.4L73.8 78.36M87.06 78.97L109.5 90.6",
      "g1x24944",
    ],
    [
      0,
      "d",
      "M15.6 103.41L15.6 0.95L127.2 0.95L122.4 103.41",
      "M15.6 106.61L15.6 -1.99L127.2 -1.99L122.4 106.61",
      "g3x20886",
    ],
    [
      0,
      "d",
      "M16.8 -1.23L34.8 14.03M13.2 38.01L32.4 38.01L32.4 82.7L13.2 97.96M30 82.7Q64.8 104.5 132 100.14M46.8 38.55L128.4 38.55",
      "M18.3 -1.23L36.3 14.03M14.7 38.01L33.9 38.01L33.9 82.7L14.7 97.96M31.5 82.7Q66.3 104.5 133.5 100.14M48.3 38.55L129.9 38.55",
      "g3x36791",
    ],
    [
      0,
      "d",
      "M16.8 -1.23L34.8 14.03M13.2 38.01L32.4 38.01L32.4 82.7L13.2 97.96M30 82.7Q64.8 104.5 132 100.14M46.8 38.55L128.4 38.55M87.6 -4.5L87.6 81.61",
      "M15.3 -1.23L33.3 14.03M11.7 38.01L30.9 38.01L30.9 82.7L11.7 97.96M28.5 82.7Q63.3 104.5 130.5 100.14M45.3 38.55L126.9 38.55M86.1 -4.5L86.1 81.61",
      "g3x36795",
    ],
    [
      0,
      "d",
      "M16.8 -3.41L16.8 96.87L127.2 96.87M127.2 -3.41L127.2 104.5",
      "M15.3 -3.41L15.3 96.87L125.7 96.87M125.7 -3.41L125.7 104.5",
      "g3x20981",
    ],
    [
      0,
      "d",
      "M18 2.62L98.85 2.62L98.85 51.03M18 42.79L98.85 42.79M18 2.62L18 86.05Q18 97.38 33.75 97.38L94.65 97.38Q108.3 97.38 110.4 75.75",
      "M16.5 2.62L97.35 2.62L97.35 51.03M16.5 42.79L97.35 42.79M16.5 2.62L16.5 86.05Q16.5 97.38 32.25 97.38L93.15 97.38Q106.8 97.38 108.9 75.75",
      "g0x24051",
    ],
    [
      0,
      "d",
      "M18.34 -1.5Q15.56 39.7 8 59.27M14.3 32.49L14.3 101.5M39 4.68L112.5 4.68M78.69 4.68L78.69 95.32Q78.69 103.56 59.58 97.38",
      "M16.67 -3.56Q13.78 39.29 5.92 59.64M12.47 31.79L12.47 103.56M38.16 2.87L114.6 2.87M79.44 2.87L79.44 97.13Q79.44 105.7 59.56 99.28",
      "g0x20163",
    ],
    [
      0,
      "d",
      "M18.34 -1.5Q15.56 39.7 8 59.27M14.3 32.49L14.3 101.5M39 50L112.5 50M75.75 -1.5L75.75 101.5",
      "M15.01 -5.62Q12 38.88 3.84 60.01M10.64 31.09L10.64 105.62M37.32 50L116.7 50M77.01 -5.62L77.01 105.62",
      "g0x20160",
    ],
    [
      0,
      "d",
      "M18.54 14L18.54 66.46C18.54 105.16 85.46 105.16 85.46 66.46L85.46 14",
      "M18.54 17.44L18.54 67.8C18.54 104.95 85.46 104.95 85.46 67.8L85.46 17.44",
      "g0x219",
    ],
    [
      0,
      "d",
      "M18.54 14L18.54 66.46C18.54 105.16 85.46 105.16 85.46 66.46L85.46 14",
      "M18.54 20.02L18.54 68.81C18.54 104.8 85.46 104.8 85.46 68.81L85.46 20.02",
      "g0x217 g0x467",
    ],
    [
      0,
      "d",
      "M18.63 7 101.37 7M60 7 60 100",
      "M18.63 8.5 101.37 8.5M60 8.5 60 101.5",
      "g0x65332",
    ],
    [
      0,
      "d",
      "M19.07 14L19.07 66.46C19.07 105.16 89.93 105.16 89.93 66.46L89.93 14",
      "M19.07 17.44L19.07 67.8C19.07 104.95 89.93 104.95 89.93 67.8L89.93 17.44",
      "g2x218 g2x219",
    ],
    [
      0,
      "d",
      "M19.07 14L19.07 66.46C19.07 105.16 89.93 105.16 89.93 66.46L89.93 14",
      "M19.07 20.02L19.07 68.81C19.07 104.8 89.93 104.8 89.93 68.81L89.93 20.02",
      "g2x217",
    ],
    [
      0,
      "d",
      "M19.2 -0.14L116.4 -0.14L116.4 51.09M24 42.37L116.4 42.37M24 22L24 88.15Q24 100.14 42 100.14L111.6 100.14Q127.2 100.14 129.6 77.25",
      "M19.2 -1.64L116.4 -1.64L116.4 49.59M24 40.87L116.4 40.87M24 20.5L24 86.65Q24 98.64 42 98.64L111.6 98.64Q127.2 98.64 129.6 75.75",
      "g3x24050",
    ],
    [
      0,
      "d",
      "M19.2 -0.14L116.4 -0.14L116.4 51.09M24 42.37L116.4 42.37M24 35.83L24 88.15Q24 100.14 42 100.14L111.6 100.14Q127.2 100.14 129.6 77.25",
      "M17.7 -0.14L114.9 -0.14L114.9 51.09M22.5 42.37L114.9 42.37M22.5 35.83L22.5 88.15Q22.5 100.14 40.5 100.14L110.1 100.14Q125.7 100.14 128.1 77.25",
      "g3x24049",
    ],
    [
      0,
      "d",
      "M19.2 42.86Q58.47 42.21 97.74 42.86M15.12 3.08L97.74 3.08L97.74 51.02M19.2 36.74L19.2 85.7Q19.2 96.92 34.5 96.92L93.66 96.92Q106.92 96.92 108.96 75.5",
      "M17.7 42.86Q56.97 42.21 96.24 42.86M13.62 3.08L96.24 3.08L96.24 51.02M17.7 36.74L17.7 85.7Q17.7 96.92 33 96.92L92.16 96.92Q105.42 96.92 107.46 75.5",
      "g1x24049",
    ],
    [
      0,
      "d",
      "M19.2 42.86Q58.47 42.21 97.74 42.86M19.2 3.08L97.74 3.08L97.74 51.02M19.2 3.08L19.2 85.7Q19.2 96.92 34.5 96.92L93.66 96.92Q106.92 96.92 108.96 75.5",
      "M19.2 42.43Q58.47 41.74 97.74 42.43M19.2 0.26L97.74 0.26L97.74 51.08M19.2 0.26L19.2 87.84Q19.2 99.74 34.5 99.74L93.66 99.74Q106.92 99.74 108.96 77.03",
      "g1x24051",
    ],
    [
      0,
      "d",
      "M19.21 14L19.21 100M19.21 20.02L74.85 20.02M19.21 55.28L66.02 55.28M19.21 93.98L75.73 93.98",
      "M19.21 17.44L19.21 100M19.21 23.22L74.85 23.22M19.21 57.07L66.02 57.07M19.21 94.22L75.73 94.22",
      "g0x200 g0x201",
    ],
    [
      0,
      "d",
      "M19.41 6 60 54 100.59 6M60 54 60 98",
      "M16.97 6 60 54 103.03 6M60 54 60 98",
      "g1x65337",
    ],
    [
      0,
      "d",
      "M19.47 100L19.47 20.02L24 20.02L82 93.98L86.53 93.98L86.53 14",
      "M19.47 100L19.47 23.22L24 23.22L82 94.22L86.53 94.22L86.53 17.44",
      "g0x323 g0x504",
    ],
    [
      0,
      "d",
      "M19.47 49.8Q34.06 49.15 48.66 49.8M19.47 66.15Q34.06 65.5 48.66 66.15M32.97 -1Q24.82 14.3 9 23.99M32.97 -1Q39.2 13.03 56.94 23.99M31.08 16.34L34.92 28.19M19.47 98.16L19.47 32.73L48.66 32.73L48.66 71.13M19.47 98.16L33.3 88.91M48.66 73.27L40.98 85.35M31.38 66.15Q37.52 91.04 52.88 99.58M85.74 -1Q85.23 35.61 63.06 62.24M86.26 17.64Q92.96 43.6 111 61.57M64.09 11.65L70.28 21.63M108.42 11.65L98.63 22.96M85.74 69.38Q85.23 87.69 63.06 101M86.26 78.7Q92.96 91.68 111 100.67M64.09 75.71L70.28 80.7M108.42 75.71L98.63 81.36",
      "M19.47 48.3Q34.06 47.65 48.66 48.3M19.47 64.65Q34.06 64 48.66 64.65M32.97 -2.5Q24.82 12.8 9 22.49M32.97 -2.5Q39.2 11.53 56.94 22.49M31.08 14.84L34.92 26.69M19.47 96.66L19.47 31.23L48.66 31.23L48.66 69.63M19.47 96.66L33.3 87.41M48.66 71.77L40.98 83.85M31.38 64.65Q37.52 89.54 52.88 98.08M85.74 -2.5Q85.23 34.11 63.06 60.74M86.26 16.14Q92.96 42.1 111 60.07M64.09 10.15L70.28 20.13M108.42 10.15L98.63 21.46M85.74 67.88Q85.23 86.19 63.06 99.5M86.26 77.2Q92.96 90.18 111 99.17M64.09 74.21L70.28 79.2M108.42 74.21L98.63 79.86",
      "g1x39204",
    ],
    [
      0,
      "d",
      "M19.47 49.8Q34.06 49.15 48.66 49.8M19.47 66.15Q34.06 65.5 48.66 66.15M64.5 63.63Q87.03 62.98 109.56 63.63M63.06 99.35Q87.03 98.7 111 99.35M32.97 -1Q24.82 14.3 9 23.99M32.97 -1Q39.2 13.03 56.94 23.99M31.08 16.34L34.92 28.19M19.47 98.16L19.47 32.73L48.66 32.73L48.66 71.13M19.47 98.16L33.3 88.91M48.66 73.27L40.98 85.35M31.38 66.15Q37.52 91.04 52.88 99.58M64.5 66.32L64.5 1.02L109.56 1.02L109.56 66.32M86.13 8.42Q85.77 36.49 70.25 56.9M86.49 22.71Q91.18 42.61 103.81 56.38M68.33 98.8L68.33 74.56L105.73 74.56L105.73 98.8M80.8 74.56L80.8 98.8M93.26 74.56L93.26 98.8",
      "M20.97 49.8Q35.56 49.15 50.16 49.8M20.97 66.15Q35.56 65.5 50.16 66.15M66 63.63Q88.53 62.98 111.06 63.63M64.56 99.35Q88.53 98.7 112.5 99.35M34.47 -1Q26.32 14.3 10.5 23.99M34.47 -1Q40.7 13.03 58.44 23.99M32.58 16.34L36.42 28.19M20.97 98.16L20.97 32.73L50.16 32.73L50.16 71.13M20.97 98.16L34.8 88.91M50.16 73.27L42.48 85.35M32.88 66.15Q39.02 91.04 54.38 99.58M66 66.32L66 1.02L111.06 1.02L111.06 66.32M87.63 8.42Q87.27 36.49 71.75 56.9M87.99 22.71Q92.68 42.61 105.31 56.38M69.83 98.8L69.83 74.56L107.23 74.56L107.23 98.8M82.3 74.56L82.3 98.8M94.76 74.56L94.76 98.8",
      "g1x39234",
    ],
    [
      0,
      "d",
      "M19.47 49.8Q34.06 49.15 48.66 49.8M19.47 66.15Q34.06 65.5 48.66 66.15M64.64 47.14Q74.33 46.49 84.01 47.14M63.06 70.71Q74.33 70.06 85.59 70.71M90.05 47.14Q99.73 46.49 109.42 47.14M88.47 70.71Q99.73 70.06 111 70.71M32.97 -1Q24.82 14.3 9 23.99M32.97 -1Q39.2 13.03 56.94 23.99M31.08 16.34L34.92 28.19M19.47 98.16L19.47 32.73L48.66 32.73L48.66 71.13M19.47 98.16L33.3 88.91M48.66 73.27L40.98 85.35M31.38 66.15Q37.52 91.04 52.88 99.58M83.11 -1Q82.66 27.29 64.86 37.76M74.33 47.14L74.33 101M108.52 -1Q108.07 27.29 90.27 37.76M99.73 47.14L99.73 101",
      "M20.97 49.8Q35.56 49.15 50.16 49.8M20.97 66.15Q35.56 65.5 50.16 66.15M66.14 47.14Q75.83 46.49 85.51 47.14M64.56 70.71Q75.83 70.06 87.09 70.71M91.55 47.14Q101.23 46.49 110.92 47.14M89.97 70.71Q101.23 70.06 112.5 70.71M34.47 -1Q26.32 14.3 10.5 23.99M34.47 -1Q40.7 13.03 58.44 23.99M32.58 16.34L36.42 28.19M20.97 98.16L20.97 32.73L50.16 32.73L50.16 71.13M20.97 98.16L34.8 88.91M50.16 73.27L42.48 85.35M32.88 66.15Q39.02 91.04 54.38 99.58M84.61 -1Q84.16 27.29 66.36 37.76M75.83 47.14L75.83 101M110.02 -1Q109.57 27.29 91.77 37.76M101.23 47.14L101.23 101",
      "g1x39200",
    ],
    [
      0,
      "d",
      "M19.67 7.93L101.44 7.93M8.62 93.13L112.49 93.13",
      "M17.25 7.93L103.93 7.93M5.54 93.13L115.64 93.13",
      "g0x20108",
    ],
    [
      0,
      "d",
      "M2 100L40 14L57 14L95 100L79 100L69 76.78L27 76.78L17 100ZM32 65.6L64 65.6L48 26.9Z",
      "M2 100L40 20.02L57 20.02L95 100L79 100L69 78.41L27 78.41L17 100ZM32 68.01L64 68.01L48 32.02Z",
      "g0x550",
    ],
    [
      0,
      "d",
      "M20.04 100L20.04 20.02L24.83 20.02L86.17 93.98L90.96 93.98L90.96 14",
      "M20.04 100L20.04 23.22L24.83 23.22L86.17 94.22L90.96 94.22L90.96 17.44",
      "g2x323 g2x504",
    ],
    [
      0,
      "d",
      "M20.04 52.75L99.96 52.75M20.04 76.41L99.96 76.41M6 100.85L114 100.85",
      "M20.04 51.25L99.96 51.25M20.04 74.91L99.96 74.91M6 99.35L114 99.35",
      "g4x20893",
    ],
    [
      0,
      "d",
      "M20.3 6 99.7 95M98.65 6 20.3 95",
      "M17.12 2.48 102.88 98.6M101.74 2.48 17.12 98.6",
      "g1x65336",
    ],
    [
      0,
      "d",
      "M21.2 2.61L103.05 2.61L103.05 97.39L86.04 97.39M21.2 2.61L21.2 64.38Q21.2 93.13 9.51 101.65M21.2 33.99Q62.12 33.09 103.05 32.99M21.2 65.94Q62.12 65.04 103.05 64.94",
      "M22.7 2.61L104.55 2.61L104.55 97.39L87.54 97.39M22.7 2.61L22.7 64.38Q22.7 93.13 11.01 101.65M22.7 33.99Q63.62 33.09 104.55 32.99M22.7 65.94Q63.62 65.04 104.55 64.94",
      "g1x26376",
    ],
    [
      0,
      "d",
      "M21.2 2.61L103.05 2.61L103.05 97.39L86.04 97.39M21.2 2.61L21.2 64.38Q21.2 93.13 9.51 101.65M21.2 33.99Q62.12 33.09 103.05 32.99M21.2 65.94Q62.12 65.04 103.05 64.94M61.59 2.61L61.59 100.59",
      "M21.2 4.11L103.05 4.11L103.05 98.89L86.04 98.89M21.2 4.11L21.2 65.88Q21.2 94.63 9.51 103.15M21.2 35.49Q62.12 34.59 103.05 34.49M21.2 67.44Q62.12 66.54 103.05 66.44M61.59 4.11L61.59 102.09",
      "g1x29992",
    ],
    [
      0,
      "d",
      "M21.2 8.43Q60.53 7.53 99.86 7.43M10.57 93.63Q60.53 92.73 110.49 92.63",
      "M19.7 8.43Q59.03 7.53 98.36 7.43M9.07 93.63Q59.03 92.73 108.99 92.63",
      "g1x20108",
    ],
    [
      0,
      "d",
      "M21.35 3 98.65 97M97.63 3 21.35 97",
      "M19.8 1.12 100.2 98.88M99.14 1.12 19.8 98.88",
      "g0x65336",
    ],
    [
      0,
      "d",
      "M21.86 9L21.86 77Q21.86 101 46.77 91M8.57 35L45.11 35",
      "M21.86 8.64L21.86 73.92Q21.86 96.96 46.77 87.36M8.57 33.6L45.11 33.6",
      "g1x539",
    ],
    [
      0,
      "d",
      "M22.36 -1.5L28.61 11.11M7.5 17.42L44.25 17.42M12.19 34.23L39.56 34.23M12.19 50L39.56 50M11.08 101.5L11.08 64.38L40.62 64.38L40.62 101.5M11.08 98.67L40.62 98.67M50.55 7.4L112.5 7.4M67.28 -1.5L67.28 17.04M95.77 -1.5L95.77 17.04M79.05 24.25L85.86 32.07M50.55 33.49L112.5 33.49M62.32 33.49L62.32 58.01L106.92 58.01M66.54 65.19Q66.18 91.7 51.99 101.5M81.53 65.19L81.53 101.5M95.07 65.19L95.07 97.14Q95.07 100.05 99.03 100.05L108.91 100.05Q111.96 100.05 111.96 92.79",
      "M20.85 -3.56L27.35 9.55M5.4 16.12L43.62 16.12M10.28 33.6L38.74 33.6M10.28 50L38.74 50M9.12 103.56L9.12 64.96L39.84 64.96L39.84 103.56M9.12 100.62L39.84 100.62M50.17 5.7L114.6 5.7M67.57 -3.56L67.57 15.72M97.2 -3.56L97.2 15.72M79.81 23.22L86.89 31.35M50.17 32.83L114.6 32.83M62.41 32.83L62.41 58.33L108.8 58.33M66.8 65.8Q66.43 93.37 51.67 103.56M82.39 65.8L82.39 103.56M96.47 65.8L96.47 99.03Q96.47 102.05 100.59 102.05L110.87 102.05Q114.04 102.05 114.04 94.5",
      "g0x35594",
    ],
    [
      0,
      "d",
      "M23.07 3 23.07 98M96.93 3 96.93 98M23.07 49 96.93 49",
      "M23.07 1.5 23.07 96.5M96.93 1.5 96.93 96.5M23.07 47.5 96.93 47.5",
      "g1x65320",
    ],
    [
      0,
      "d",
      "M24 -0.14L116.4 -0.14L116.4 51.09M24 42.37L116.4 42.37M24 -0.14L24 88.15Q24 100.14 42 100.14L111.6 100.14Q127.2 100.14 129.6 77.25",
      "M25.5 -0.14L117.9 -0.14L117.9 51.09M25.5 42.37L117.9 42.37M25.5 -0.14L25.5 88.15Q25.5 100.14 43.5 100.14L113.1 100.14Q128.7 100.14 131.1 77.25",
      "g3x24051",
    ],
    [
      0,
      "d",
      "M24 14L24 66.46C24 105.16 98 105.16 98 66.46L98 14",
      "M24 17.44L24 67.8C24 104.95 98 104.95 98 67.8L98 17.44",
      "g4x218 g4x364 g4x368",
    ],
    [
      0,
      "d",
      "M24 14L24 66.46C24 105.16 98 105.16 98 66.46L98 14",
      "M24 20.02L24 68.81C24 104.8 98 104.8 98 68.81L98 20.02",
      "g4x217",
    ],
    [
      0,
      "d",
      "M24.57 11.7L85.12 11.7L85.12 20.02L75.44 28.34L24.57 28.34Z",
      "M24.57 15.23L85.12 15.23L85.12 23.22L75.44 31.21L24.57 31.21Z",
      "g4x278",
    ],
    [
      0,
      "d",
      "M24.89 -1.5Q24.49 58.13 7.5 101.5M25.28 28.86Q30.42 71.14 44.25 100.41M8.29 19.1L13.03 35.36M42.27 19.1L34.77 37.53M57.98 -0.08L69.13 12.24M105.69 -0.08L92.68 12.71M51.17 17.45L111.88 17.45M81.53 -1.5L81.53 45.88M80.91 17.45Q69.13 34.51 50.55 42.56M82.76 17.45Q93.92 34.51 112.5 42.56M61.91 53.09Q58.41 68.58 50.84 76.81M59.28 62.77L77.92 62.77Q71.81 91.82 54.34 100.53M57.25 72.45L67.15 85.04M83.38 64.71L112.5 64.71M90.08 70.52L86.3 86.01L112.5 86.01M100.85 53.09L100.85 101.5",
      "M22.78 -1.5Q22.36 58.13 4.35 101.5M23.2 28.86Q28.65 71.14 43.31 100.41M5.19 19.1L10.21 35.36M41.21 19.1L33.26 37.53M57.86 -0.08L69.68 12.24M108.43 -0.08L94.64 12.71M50.64 17.45L114.99 17.45M82.82 -1.5L82.82 45.88M82.16 17.45Q69.68 34.51 49.98 42.56M84.13 17.45Q95.96 34.51 115.65 42.56M62.02 53.09Q58.31 68.58 50.29 76.81M59.24 62.77L79 62.77Q72.52 91.82 54 100.53M57.09 72.45L67.58 85.04M84.78 64.71L115.65 64.71M91.88 70.52L87.88 86.01L115.65 86.01M103.3 53.09L103.3 101.5",
      "g0x29136",
    ],
    [
      0,
      "d",
      "M25.2 95.78L25.2 -0.14L118.8 -0.14L118.8 95.78M56.4 -0.14L56.4 95.78M87.6 -0.14L87.6 95.78M12 97.96L132 97.96",
      "M23.7 95.78L23.7 -0.14L117.3 -0.14L117.3 95.78M54.9 -0.14L54.9 95.78M86.1 -0.14L86.1 95.78M10.5 97.96L130.5 97.96",
      "g3x30399",
    ],
    [
      0,
      "d",
      "M25.32 30.35Q57.45 29.7 89.58 30.35M25.32 84.63Q57.45 83.98 89.58 84.63M25.32 56.92Q57.45 56.27 89.58 56.92M40.62 -1Q34.5 25.52 10.02 43.88M34.5 16.34L106.92 16.34L98.76 95.9L75.3 95.9M25.32 28.58L25.32 87.74M89.58 28.58L89.58 87.74M57.45 30.35L57.45 84.63",
      "M25.32 31.85Q57.45 31.2 89.58 31.85M25.32 86.13Q57.45 85.48 89.58 86.13M25.32 58.42Q57.45 57.77 89.58 58.42M40.62 0.5Q34.5 27.02 10.02 45.38M34.5 17.84L106.92 17.84L98.76 97.4L75.3 97.4M25.32 30.08L25.32 89.24M89.58 30.08L89.58 89.24M57.45 31.85L57.45 86.13",
      "g1x30008",
    ],
    [
      0,
      "d",
      "M25.32 30.42Q57.45 29.77 89.58 30.42M25.32 84.52Q57.45 83.87 89.58 84.52M26.17 56.89Q57.45 56.24 88.73 56.89M40.62 -1Q34.5 25.52 10.02 43.88M34.5 16.34L106.92 16.34L98.76 95.9L75.3 95.9M25.32 28.58L25.32 87.74M89.58 28.58L89.58 87.74",
      "M25.32 28.92Q57.45 28.27 89.58 28.92M25.32 83.02Q57.45 82.37 89.58 83.02M26.17 55.39Q57.45 54.74 88.73 55.39M40.62 -2.5Q34.5 24.02 10.02 42.38M34.5 14.84L106.92 14.84L98.76 94.4L75.3 94.4M25.32 27.08L25.32 86.24M89.58 27.08L89.58 86.24",
      "g1x26092",
    ],
    [
      0,
      "d",
      "M26.14 5.82L93.86 94.18M92.97 5.82L26.14 94.18",
      "M24.79 4.05L95.21 95.95M94.29 4.05L24.79 95.95",
      "g0x8553",
    ],
    [
      0,
      "d",
      "M26.38 4.97L118.88 4.97M13.88 96.17L131.38 96.17",
      "M26.38 6.47L118.88 6.47M13.88 97.67L131.38 97.67",
      "g3x20108",
    ],
    [
      0,
      "d",
      "M26.92 -1.5Q14.94 31.31 7.91 34.59M26.92 -1.5Q38.91 31.31 45.93 34.59M10.39 54.18L43.46 54.18M26.92 33.16L26.92 100.76M7.5 101.5L46.35 101.5M14.11 37.87L39.74 37.87M13.29 67.4L20.31 84.9M40.15 67.4L33.54 84.9M52.65 8.22L112.5 8.22M82.58 -1.5L82.58 59.27M59.83 56.84L59.83 20.38L105.32 20.38L105.32 56.84M59.83 38L105.32 38M59.83 55.62L105.32 55.62M60.43 77.4Q60.43 91.86 52.65 94.83M71.8 71.47L71.8 94.08Q71.8 100.02 78.98 100.02L93.35 100.02Q100.53 100.02 100.53 90.38M78.98 64.42L91.55 74.06M99.33 74.8L112.5 88.89",
      "M24.94 -1.5Q12.24 31.31 4.78 34.59M24.94 -1.5Q37.64 31.31 45.09 34.59M7.41 54.18L42.47 54.18M24.94 33.16L24.94 100.76M4.35 101.5L45.53 101.5M11.36 37.87L38.52 37.87M10.49 67.4L17.93 84.9M38.96 67.4L31.95 84.9M52.21 8.22L115.65 8.22M83.93 -1.5L83.93 59.27M59.82 56.84L59.82 20.38L108.04 20.38L108.04 56.84M59.82 38L108.04 38M59.82 55.62L108.04 55.62M60.46 77.4Q60.46 91.86 52.21 94.83M72.51 71.47L72.51 94.08Q72.51 100.02 80.12 100.02L95.35 100.02Q102.96 100.02 102.96 90.38M80.12 64.42L93.44 74.06M101.69 74.8L115.65 88.89",
      "g0x166605",
    ],
    [
      0,
      "d",
      "M26.92 -1.5Q14.94 31.31 7.91 34.59M26.92 -1.5Q38.91 31.31 45.93 34.59M10.39 54.18L43.46 54.18M26.92 33.16L26.92 100.76M7.5 101.5L46.35 101.5M14.11 37.87L39.74 37.87M13.29 67.4L20.31 84.9M40.15 67.4L33.54 84.9M55.04 8.18L110.11 8.18M83.17 -1.5Q76.59 24.31 52.65 28.82M83.17 8.18Q90.36 24.63 111.9 28.82M59.83 13.98L71.8 18.82M105.92 13.66L93.95 19.15M52.65 34.65L52.65 54.12M52.65 35.26L112.5 35.26M112.5 34.65L112.5 54.12M52.65 53.06L112.5 53.06M53.44 43.97L111.71 43.97M81.91 61.33L81.91 97.81Q81.91 101.5 72.6 99.86M65.28 72.4Q61.96 84.28 52.65 92.89M99.2 72.4Q107.18 85.51 112.5 92.07",
      "M28.42 -1.5Q16.44 31.31 9.41 34.59M28.42 -1.5Q40.41 31.31 47.43 34.59M11.89 54.18L44.96 54.18M28.42 33.16L28.42 100.76M9 101.5L47.85 101.5M15.61 37.87L41.24 37.87M14.79 67.4L21.81 84.9M41.65 67.4L35.04 84.9M56.54 8.18L111.61 8.18M84.67 -1.5Q78.09 24.31 54.15 28.82M84.67 8.18Q91.86 24.63 113.4 28.82M61.33 13.98L73.3 18.82M107.42 13.66L95.45 19.15M54.15 34.65L54.15 54.12M54.15 35.26L114 35.26M114 34.65L114 54.12M54.15 53.06L114 53.06M54.94 43.97L113.21 43.97M83.41 61.33L83.41 97.81Q83.41 101.5 74.1 99.86M66.78 72.4Q63.46 84.28 54.15 92.89M100.7 72.4Q108.68 85.51 114 92.07",
      "g0x37904",
    ],
    [
      0,
      "d",
      "M29.72 29 58.96 94 61.04 94 90.28 29",
      "M29.72 30.5 58.96 95.5 61.04 95.5 90.28 30.5",
      "g4x65366",
    ],
    [
      0,
      "d",
      "M3 100L28 14L44 14L69 100L56 100L50 77.64L22 77.64L16 100ZM25 67.32L47 67.32L36 26.9Z",
      "M3 100L28 17.44L44 17.44L69 100L56 100L50 78.53L22 78.53L16 100ZM25 68.63L47 68.63L36 29.82Z",
      "g3x194 g3x461",
    ],
    [
      0,
      "d",
      "M3 100L28 14L44 14L69 100L56 100L50 77.64L22 77.64L16 100ZM25 67.32L47 67.32L36 26.9Z",
      "M3 100L28 20.02L44 20.02L69 100L56 100L50 79.21L22 79.21L16 100ZM25 69.61L47 69.61L36 32.02Z",
      "g3x550",
    ],
    [
      0,
      "d",
      "M3 14L45 14L45 16.58Q32 16.58 32 23.46L32 90.54Q32 97.42 45 97.42L45 100L3 100L3 97.42Q16 97.42 16 90.54L16 23.46Q16 16.58 3 16.58Z",
      "M3 17.44L45 17.44L45 19.92Q32 19.92 32 26.52L32 90.92Q32 97.52 45 97.52L45 100L3 100L3 97.52Q16 97.52 16 90.92L16 26.52Q16 19.92 3 19.92Z",
      "g2x463",
    ],
    [
      0,
      "d",
      "M3 98.28Q11 97.42 15 87.96L49 12.28L53 12.28L91 92.26Q94 98.28 101 98.28L101 100L61 100L61 98.28Q75 98.28 71 89.68L62 70.76L28 70.76L21 87.96Q17 97.42 31 98.28L31 100L3 100ZM30 66.46L60 66.46L45 32.92Z",
      "M3 98.35Q11 97.52 15 88.44L49 15.79L53 15.79L91 92.57Q94 98.35 101 98.35L101 100L61 100L61 98.35Q75 98.35 71 90.09L62 71.93L28 71.93L21 88.44Q17 97.52 31 98.35L31 100L3 100ZM30 67.8L60 67.8L45 35.6Z",
      "g2x461",
    ],
    [
      0,
      "d",
      "M3 98.28Q11 97.42 15 87.96L49 12.28L53 12.28L91 92.26Q94 98.28 101 98.28L101 100L61 100L61 98.28Q75 98.28 71 89.68L62 70.76L28 70.76L21 87.96Q17 97.42 31 98.28L31 100L3 100ZM30 66.46L60 66.46L45 32.92Z",
      "M3 98.4Q11 97.6 15 88.8L49 18.42L53 18.42L91 92.8Q94 98.4 101 98.4L101 100L61 100L61 98.4Q75 98.4 71 90.4L62 72.81L28 72.81L21 88.8Q17 97.6 31 98.4L31 100L3 100ZM30 68.81L60 68.81L45 37.62Z",
      "g2x193",
    ],
    [
      0,
      "d",
      "M30.21 29 58.97 94 61.03 94 89.79 29",
      "M30.21 27.74 58.97 96.64 61.03 96.64 89.79 27.74",
      "g2x65366",
    ],
    [
      0,
      "d",
      "M30.22 -4.5L20.32 16.21L29.82 30.38M40.91 2.04L17.94 47.82L45.26 43.46M39.72 26.02L49.22 56.54M31.8 45.64L31.8 102.32L25.46 102.32M23.48 63.08L12.4 95.78M40.12 63.08L51.2 95.78M58.8 37.29L58.8 -4.5L93.2 -4.5L93.2 37.29M58.8 34.11L93.2 34.11M58.8 8.22L93.2 8.22M58.8 21.39L93.2 21.39M71.14 41.41Q68.52 50.87 58.8 54.36M80.87 41.41Q83.48 50.87 93.2 54.36M97.6 37.29L97.6 -4.5L132 -4.5L132 37.29M97.6 34.11L132 34.11M97.6 8.22L132 8.22M97.6 21.39L132 21.39M109.94 41.41Q107.32 50.87 97.6 54.36M119.66 41.41Q122.28 50.87 132 54.36M88.08 61.99L69.78 84.52Q99.06 89.2 129.07 103.65M59.53 75.17L131.27 75.17M115.9 75.17Q111.5 98.12 61 104.07",
      "M30.22 -6L20.32 14.71L29.82 28.88M40.91 0.54L17.94 46.32L45.26 41.96M39.72 24.52L49.22 55.04M31.8 44.14L31.8 100.82L25.46 100.82M23.48 61.58L12.4 94.28M40.12 61.58L51.2 94.28M58.8 35.79L58.8 -6L93.2 -6L93.2 35.79M58.8 32.61L93.2 32.61M58.8 6.72L93.2 6.72M58.8 19.89L93.2 19.89M71.14 39.91Q68.52 49.37 58.8 52.86M80.87 39.91Q83.48 49.37 93.2 52.86M97.6 35.79L97.6 -6L132 -6L132 35.79M97.6 32.61L132 32.61M97.6 6.72L132 6.72M97.6 19.89L132 19.89M109.94 39.91Q107.32 49.37 97.6 52.86M119.66 39.91Q122.28 49.37 132 52.86M88.08 60.49L69.78 83.02Q99.06 87.7 129.07 102.15M59.53 73.67L131.27 73.67M115.9 73.67Q111.5 96.62 61 102.57",
      "g3x32403",
    ],
    [
      0,
      "d",
      "M30.33 5.82L88.29 5.82L88.29 8.47Q70.35 8.47 70.35 15.54L70.35 84.46Q70.35 91.53 88.29 91.53L88.29 94.18L30.33 94.18L30.33 91.53Q48.27 91.53 48.27 84.46L48.27 15.54Q48.27 8.47 30.33 8.47Z",
      "M30.33 7.32L88.29 7.32L88.29 9.97Q70.35 9.97 70.35 17.04L70.35 85.96Q70.35 93.03 88.29 93.03L88.29 95.68L30.33 95.68L30.33 93.03Q48.27 93.03 48.27 85.96L48.27 17.04Q48.27 9.97 30.33 9.97Z",
      "g2x8544",
    ],
    [
      0,
      "d",
      "M30.61 29 58.98 92 61.02 92 89.39 29",
      "M28.26 27.32 58.9 95.36 61.1 95.36 91.74 27.32",
      "g1x65366",
    ],
    [
      0,
      "d",
      "M31.81 7.59L112.19 7.59L112.19 16.92L81.27 16.92L81.27 83.08L112.19 83.08L112.19 92.41L31.81 92.41L31.81 83.08L62.73 83.08L62.73 16.92L31.81 16.92Z",
      "M28.59 4.2L115.41 4.2L115.41 14.27L82.01 14.27L82.01 85.73L115.41 85.73L115.41 95.8L28.59 95.8L28.59 85.73L61.99 85.73L61.99 14.27L28.59 14.27Z",
      "g3x8544",
    ],
    [
      0,
      "d",
      "M33.2 30.26L59.08 91.36L60.92 91.36L86.8 30.26",
      "M33.2 31.76L59.08 92.86L60.92 92.86L86.8 31.76",
      "g4x8564",
    ],
    [
      0,
      "d",
      "M33.64 30.26L59.09 91.36L60.91 91.36L86.36 30.26",
      "M32.14 30.26L57.59 91.36L59.41 91.36L84.86 30.26",
      "g2x8564",
    ],
    [
      0,
      "d",
      "M33.78 5.82L84.84 5.82L84.84 16.42L69.66 16.42L69.66 83.58L84.84 83.58L84.84 94.18L33.78 94.18L33.78 83.58L48.96 83.58L48.96 16.42L33.78 16.42Z",
      "M35.28 5.82L86.34 5.82L86.34 16.42L71.16 16.42L71.16 83.58L86.34 83.58L86.34 94.18L35.28 94.18L35.28 83.58L50.46 83.58L50.46 16.42L35.28 16.42Z",
      "g0x8544",
    ],
    [
      0,
      "d",
      "M33.99 30.26L59.1 89.48L60.9 89.48L86.01 30.26",
      "M33.99 28.76L59.1 87.98L60.9 87.98L86.01 28.76",
      "g1x8564",
    ],
    [
      0,
      "d",
      "M35.51 3 35.51 98M35.51 91 95.71 91",
      "M35.51 0.18 35.51 100.88M35.51 93.46 95.71 93.46",
      "g1x65324",
    ],
    [0, "d", "M36 48L84 48", "M37.5 48L85.5 48", "g4x8211"],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M90.09 -1L69.18 41.84M90.09 -1L111 41.84M84.24 23.48L93.85 38.78M74.2 54.08L105.98 54.08L96.78 80.6M84.24 69.38L98.04 101",
      "M36.03 12.14Q46.95 11.49 57.88 12.14M9 36.26Q36.03 35.61 63.06 36.26M11.16 70.33Q36.03 69.68 60.9 70.33M36.03 -2.5L36.03 35.83M17.62 9.99L17.62 35.83M11.16 45.64L11.16 96.69L60.9 96.69L60.9 45.64M36.03 45.64L36.03 96.69M23.06 45.64L14.41 64.72M23.06 45.64L31.71 64.72M47.92 45.64L39.81 64.72M47.92 45.64L56.57 64.72M23.06 72.57L14.41 91.65M23.06 72.57L31.71 91.65M47.92 72.57L39.81 91.65M47.92 72.57L56.57 91.65M90.09 -2.5L69.18 40.34M90.09 -2.5L111 40.34M84.24 21.98L93.85 37.28M74.2 52.58L105.98 52.58L96.78 79.1M84.24 67.88L98.04 99.5",
      "g1x40801",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M69.18 42.35Q78.8 41.7 88.42 42.35M91.76 42.35Q101.38 41.7 111 42.35M69.18 54.5Q90.09 53.85 111 54.5M69.18 60.54Q90.09 59.89 111 60.54M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M69.18 45.92L69.18 -1L88.42 -1L88.42 45.92M91.76 45.92L91.76 -1L111 -1L111 45.92M75.87 64.71L70.02 78.87L109.33 78.87L104.73 99.55L90.93 99.55",
      "M36.03 12.14Q46.95 11.49 57.88 12.14M9 36.26Q36.03 35.61 63.06 36.26M11.16 70.33Q36.03 69.68 60.9 70.33M69.18 40.85Q78.8 40.2 88.42 40.85M91.76 40.85Q101.38 40.2 111 40.85M69.18 53Q90.09 52.35 111 53M69.18 59.04Q90.09 58.39 111 59.04M36.03 -2.5L36.03 35.83M17.62 9.99L17.62 35.83M11.16 45.64L11.16 96.69L60.9 96.69L60.9 45.64M36.03 45.64L36.03 96.69M23.06 45.64L14.41 64.72M23.06 45.64L31.71 64.72M47.92 45.64L39.81 64.72M47.92 45.64L56.57 64.72M23.06 72.57L14.41 91.65M23.06 72.57L31.71 91.65M47.92 72.57L39.81 91.65M47.92 72.57L56.57 91.65M69.18 44.42L69.18 -2.5L88.42 -2.5L88.42 44.42M91.76 44.42L91.76 -2.5L111 -2.5L111 44.42M75.87 63.21L70.02 77.37L109.33 77.37L104.73 98.05L90.93 98.05",
      "g1x40822",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M74.2 27.56Q90.09 26.91 105.98 27.56M74.2 51.02Q90.09 50.37 105.98 51.02M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M74.2 96.92L74.2 3.08L105.98 3.08L105.98 58.16M74.2 96.92L89.25 83.66M105.98 61.22L97.62 78.56M87.16 51.02Q93.85 86.72 110.58 98.96",
      "M34.53 13.64Q45.45 12.99 56.38 13.64M7.5 37.76Q34.53 37.11 61.56 37.76M9.66 71.83Q34.53 71.18 59.4 71.83M72.7 27.56Q88.59 26.91 104.48 27.56M72.7 51.02Q88.59 50.37 104.48 51.02M34.53 -1L34.53 37.33M16.12 11.49L16.12 37.33M9.66 47.14L9.66 98.19L59.4 98.19L59.4 47.14M34.53 47.14L34.53 98.19M21.56 47.14L12.91 66.22M21.56 47.14L30.21 66.22M46.42 47.14L38.31 66.22M46.42 47.14L55.07 66.22M21.56 74.07L12.91 93.15M21.56 74.07L30.21 93.15M46.42 74.07L38.31 93.15M46.42 74.07L55.07 93.15M72.7 96.92L72.7 3.08L104.48 3.08L104.48 58.16M72.7 96.92L87.75 83.66M104.48 61.22L96.12 78.56M85.66 51.02Q92.35 86.72 109.08 98.96",
      "g1x40806",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M74.2 27.56Q91.34 26.91 108.49 27.56M79.65 39.66Q94.27 39.01 108.89 39.66M81.56 79.5Q94.11 78.85 106.67 79.5M78.38 97.84Q94.27 97.19 110.16 97.84M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M69.18 101Q74.2 75.5 74.2 45.92L74.2 2.06L108.49 2.06L108.49 31.64M91.09 39.66L82.51 63.69L105.4 59.89M99.04 47.88L109.53 68.12M93.95 61.79L93.95 97.21",
      "M35.07 12.19Q46.43 11.51 57.8 12.19M6.96 37.27Q35.07 36.59 63.18 37.27M9.21 72.7Q35.07 72.03 60.94 72.7M74.77 26.66Q92.59 25.99 110.43 26.66M80.44 39.25Q95.64 38.57 110.85 39.25M82.42 80.68Q95.47 80 108.54 80.68M79.12 99.75Q95.64 99.08 112.17 99.75M35.07 -3.04L35.07 36.82M15.92 9.95L15.92 36.82M9.21 47.03L9.21 100.12L60.94 100.12L60.94 47.03M35.07 47.03L35.07 100.12M21.58 47.03L12.59 66.87M21.58 47.03L30.58 66.87M47.44 47.03L39 66.87M47.44 47.03L56.43 66.87M21.58 75.03L12.59 94.88M21.58 75.03L30.58 94.88M47.44 75.03L39 94.88M47.44 75.03L56.43 94.88M69.55 103.04Q74.77 76.52 74.77 45.76L74.77 0.14L110.43 0.14L110.43 30.91M92.33 39.25L83.41 64.24L107.22 60.29M100.6 47.8L111.51 68.84M95.31 62.26L95.31 99.1",
      "g1x40823",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M74.62 34.7Q90.09 34.05 105.56 34.7M74.62 65.3Q90.09 64.65 105.56 65.3M69.18 96.92Q90.09 96.27 111 96.92M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M74.62 96.92L74.62 3.08L105.56 3.08L105.56 96.92",
      "M34.59 13.64Q46.17 12.99 57.75 13.64M5.94 37.76Q34.59 37.11 63.24 37.76M8.23 71.83Q34.59 71.18 60.95 71.83M75.5 34.7Q91.9 34.05 108.29 34.7M75.5 65.3Q91.9 64.65 108.29 65.3M69.73 96.92Q91.9 96.27 114.06 96.92M34.59 -1L34.59 37.33M15.08 11.49L15.08 37.33M8.23 47.14L8.23 98.19L60.95 98.19L60.95 47.14M34.59 47.14L34.59 98.19M20.84 47.14L11.67 66.22M20.84 47.14L30.01 66.22M47.2 47.14L38.6 66.22M47.2 47.14L56.36 66.22M20.84 74.07L11.67 93.15M20.84 74.07L30.01 93.15M47.2 74.07L38.6 93.15M47.2 74.07L56.36 93.15M75.5 96.92L75.5 3.08L108.29 3.08L108.29 96.92",
      "g1x40799",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M74.62 94.88Q90.09 94.23 105.56 94.88M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M70.02 1.04L108.91 1.04L105.56 43.88L95.53 43.88M86.33 1.04Q84.65 36.74 69.18 47.96M74.62 99.98L74.62 58.16L105.56 58.16L105.56 99.98",
      "M33.15 9.28Q45.38 8.55 57.63 9.28M2.88 36.29Q33.15 35.56 63.43 36.29M5.3 74.45Q33.15 73.72 61.01 74.45M76.37 100.27Q93.7 99.54 111.03 100.27M33.15 -7.12L33.15 35.81M12.53 6.87L12.53 35.81M5.3 46.8L5.3 103.97L61.01 103.97L61.01 46.8M33.15 46.8L33.15 103.97M18.63 46.8L8.94 68.17M18.63 46.8L28.32 68.17M46.47 46.8L37.39 68.17M46.47 46.8L56.16 68.17M18.63 76.96L8.94 98.33M18.63 76.96L28.32 98.33M46.47 76.96L37.39 98.33M46.47 76.96L56.16 98.33M71.22 -4.84L114.78 -4.84L111.03 43.15L99.79 43.15M89.49 -4.84Q87.61 35.15 70.28 47.72M76.37 105.98L76.37 59.14L111.03 59.14L111.03 105.98",
      "g1x40800",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M75.13 40.49Q89.58 39.84 104.04 40.49M89.86 63.67Q97.96 63.02 106.05 63.67M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M75.13 43.9L75.13 -1L104.04 -1L104.04 43.9M89.86 41.71L89.86 94.41M78.17 54.88L69.18 101M76.83 73.55Q88.52 92.22 111 98.8",
      "M37.53 13.64Q48.45 12.99 59.38 13.64M10.5 37.76Q37.53 37.11 64.56 37.76M12.66 71.83Q37.53 71.18 62.4 71.83M76.63 40.49Q91.08 39.84 105.54 40.49M91.36 63.67Q99.46 63.02 107.55 63.67M37.53 -1L37.53 37.33M19.12 11.49L19.12 37.33M12.66 47.14L12.66 98.19L62.4 98.19L62.4 47.14M37.53 47.14L37.53 98.19M24.56 47.14L15.91 66.22M24.56 47.14L33.21 66.22M49.42 47.14L41.31 66.22M49.42 47.14L58.07 66.22M24.56 74.07L15.91 93.15M24.56 74.07L33.21 93.15M49.42 74.07L41.31 93.15M49.42 74.07L58.07 93.15M76.63 43.9L76.63 -1L105.54 -1L105.54 43.9M91.36 41.71L91.36 94.41M79.67 54.88L70.68 101M78.33 73.55Q90.02 92.22 112.5 98.8",
      "g1x40810",
    ],
    [
      0,
      "d",
      "M36.03 13.64Q46.95 12.99 57.88 13.64M9 37.76Q36.03 37.11 63.06 37.76M11.16 71.83Q36.03 71.18 60.9 71.83M75.87 83.24Q89.04 82.59 102.22 83.24M36.03 -1L36.03 37.33M17.62 11.49L17.62 37.33M11.16 47.14L11.16 98.19L60.9 98.19L60.9 47.14M36.03 47.14L36.03 98.19M23.06 47.14L14.41 66.22M23.06 47.14L31.71 66.22M47.92 47.14L39.81 66.22M47.92 47.14L56.57 66.22M23.06 74.07L14.41 93.15M23.06 74.07L31.71 93.15M47.92 74.07L39.81 93.15M47.92 74.07L56.57 93.15M82.14 -1Q79.64 25.52 69.6 43.88M79.64 16.34L109.33 16.34L105.98 95.9L96.36 95.9M75.87 87.74L75.87 28.58L102.22 28.58L102.22 87.74",
      "M36.03 15.14Q46.95 14.49 57.88 15.14M9 39.26Q36.03 38.61 63.06 39.26M11.16 73.33Q36.03 72.68 60.9 73.33M75.87 84.74Q89.04 84.09 102.22 84.74M36.03 0.5L36.03 38.83M17.62 12.99L17.62 38.83M11.16 48.64L11.16 99.69L60.9 99.69L60.9 48.64M36.03 48.64L36.03 99.69M23.06 48.64L14.41 67.72M23.06 48.64L31.71 67.72M47.92 48.64L39.81 67.72M47.92 48.64L56.57 67.72M23.06 75.57L14.41 94.65M23.06 75.57L31.71 94.65M47.92 75.57L39.81 94.65M47.92 75.57L56.57 94.65M82.14 0.5Q79.64 27.02 69.6 45.38M79.64 17.84L109.33 17.84L105.98 97.4L96.36 97.4M75.87 89.24L75.87 30.08L102.22 30.08L102.22 89.24",
      "g1x40803",
    ],
    [
      0,
      "d",
      "M37.92 11.12L80.7 11.12M59.31 11.12L59.31 88.88M37.92 88.88L80.7 88.88",
      "M36.42 11.12L79.2 11.12M57.81 11.12L57.81 88.88M36.42 88.88L79.2 88.88",
      "g1x8544",
    ],
    [
      0,
      "d",
      "M38.33 5.82L38.33 95.12M38.33 88.54L91.6 88.54",
      "M38.33 4.32L38.33 93.62M38.33 87.04L91.6 87.04",
      "g1x8556",
    ],
    [
      0,
      "d",
      "M38.49 7 105.51 7M72 7 72 100",
      "M38.49 8.5 105.51 8.5M72 8.5 72 101.5",
      "g3x65332",
    ],
    [
      0,
      "d",
      "M39.72 -1.5Q22.05 10.86 9.23 11.89M7.85 34.55L40.07 34.55M24.48 5.71L24.48 101.5M24.13 34.55Q16.51 72.66 7.5 83.99M24.82 39.7L40.07 68.54M49.73 26.31L90.08 26.31L87.52 91.2Q87.52 100.47 97.77 98.41L104.17 98.41Q109.94 98.41 109.94 79.87M70.23 -1.5Q71.51 72.66 51.01 100.47M52.93 43.82L86.88 78.84",
      "M39.72 0Q22.05 12.36 9.23 13.39M7.85 36.05L40.07 36.05M24.48 7.21L24.48 103M24.13 36.05Q16.51 74.16 7.5 85.49M24.82 41.2L40.07 70.04M49.73 27.81L90.08 27.81L87.52 92.7Q87.52 101.97 97.77 99.91L104.17 99.91Q109.94 99.91 109.94 81.37M70.23 0Q71.51 74.16 51.01 101.97M52.93 45.32L86.88 80.34",
      "g0x31175",
    ],
    [
      0,
      "d",
      "M4 14L56 14L56 29.48L43 29.48L43 84.52L56 84.52L56 100L4 100L4 84.52L17 84.52L17 29.48L4 29.48Z",
      "M4 17.44L56 17.44L56 32.3L43 32.3L43 85.14L56 85.14L56 100L4 100L4 85.14L17 85.14L17 32.3L4 32.3Z",
      "g4x296 g4x300",
    ],
    [
      0,
      "d",
      "M4 14L56 14L56 29.48L43 29.48L43 84.52L56 84.52L56 100L4 100L4 84.52L17 84.52L17 29.48L4 29.48Z",
      "M4 20.02L56 20.02L56 34.42L43 34.42L43 85.6L56 85.6L56 100L4 100L4 85.6L17 85.6L17 34.42L4 34.42Z",
      "g4x463",
    ],
    [
      0,
      "d",
      "M40 30C59 30 74 45 74 65C74 87 59 102 38 102C18 102 4 87 4 67C4 45 19 30 40 30ZM37 33C24 33 19 46 20 66C21 87 28 99 41 99C54 99 59 86 58 66C57 45 50 33 37 33Z",
      "M40 32.8C59 32.8 74 47.2 74 66.4C74 87.52 59 101.92 38 101.92C18 101.92 4 87.52 4 68.32C4 47.2 19 32.8 40 32.8ZM37 35.68C24 35.68 19 48.16 20 67.36C21 87.52 28 99.04 41 99.04C54 99.04 59 86.56 58 67.36C57 47.2 50 35.68 37 35.68Z",
      "g2x243",
    ],
    [
      0,
      "d",
      "M41.96 42.86Q57.7 42.21 73.44 42.86M77.86 26.03Q93.92 25.38 109.98 26.03M83 55.1Q93.92 54.45 104.84 55.1M83 68.87Q93.92 68.22 104.84 68.87M83 83.41Q93.92 82.75 104.84 83.41M69.18 -1L76.32 12.26M111 15.32L33.48 15.32L33.48 59.18Q33.48 85.7 17.16 101M9 24.5L27.36 43.88M9 72.44L32.46 58.16M70.87 24.5Q60.27 30.01 44.53 30.93M58.02 29.09L58.02 70.4M57.38 42.86Q52.56 58.92 41.64 67.19M58.66 42.86Q64.77 59.38 73.76 66.27M50.95 75.75Q51.28 94.44 42.28 99.99M60.91 75.75L60.91 96.2Q60.91 99.99 64.12 99.99L69.91 99.99Q72.8 100.24 73.12 91.15M95.2 26.8L91.99 41.33M83 84.17L83 41.33L104.84 41.33L104.84 84.17M89.1 84.17L78.82 101M98.74 84.17L109.02 101",
      "M40.46 42.86Q56.2 42.21 71.94 42.86M76.36 26.03Q92.42 25.38 108.48 26.03M81.5 55.1Q92.42 54.45 103.34 55.1M81.5 68.87Q92.42 68.22 103.34 68.87M81.5 83.41Q92.42 82.75 103.34 83.41M67.68 -1L74.82 12.26M109.5 15.32L31.98 15.32L31.98 59.18Q31.98 85.7 15.66 101M7.5 24.5L25.86 43.88M7.5 72.44L30.96 58.16M69.37 24.5Q58.77 30.01 43.03 30.93M56.52 29.09L56.52 70.4M55.88 42.86Q51.06 58.92 40.14 67.19M57.16 42.86Q63.27 59.38 72.26 66.27M49.45 75.75Q49.78 94.44 40.78 99.99M59.41 75.75L59.41 96.2Q59.41 99.99 62.62 99.99L68.41 99.99Q71.3 100.24 71.62 91.15M93.7 26.8L90.49 41.33M81.5 84.17L81.5 41.33L103.34 41.33L103.34 84.17M87.6 84.17L77.32 101M97.24 84.17L107.52 101",
      "g1x16343",
    ],
    [
      0,
      "d",
      "M42.73 10.42Q57.16 9.77 71.59 10.42M40.62 41.84Q57.16 41.19 73.7 41.84M46.34 63.8Q58.96 63.15 71.59 63.8M46.34 81.24Q58.96 80.59 71.59 81.24M82.14 12.26Q93.05 11.61 103.96 12.26M82.14 57.14Q94.46 56.49 106.78 57.14M82.14 69.38Q94.46 68.73 106.78 69.38M82.14 81.62Q94.46 80.97 106.78 81.62M12.82 0.02L24.3 17.36M9.26 31.64L20.73 47.96M12.06 97.94L26.59 64.28M54.7 -1L58.22 8.52M48.36 15.66L53.29 36.13M66.66 15.66L59.97 41.36M46.34 46.94L71.59 46.94L71.59 98.67L66.34 98.67M46.34 46.94L46.34 80.66Q46.34 96.35 42.73 101M82.14 -1L82.14 16.34L108.18 16.34M82.14 16.34L82.14 29.6L103.26 29.6L103.26 44.9L82.14 44.9L82.14 93.86Q82.85 98.96 92 98.96L108.89 98.96L111 89.78",
      "M42.73 11.92Q57.16 11.27 71.59 11.92M40.62 43.34Q57.16 42.69 73.7 43.34M46.34 65.3Q58.96 64.65 71.59 65.3M46.34 82.74Q58.96 82.09 71.59 82.74M82.14 13.76Q93.05 13.11 103.96 13.76M82.14 58.64Q94.46 57.99 106.78 58.64M82.14 70.88Q94.46 70.23 106.78 70.88M82.14 83.12Q94.46 82.47 106.78 83.12M12.82 1.52L24.3 18.86M9.26 33.14L20.73 49.46M12.06 99.44L26.59 65.78M54.7 0.5L58.22 10.02M48.36 17.16L53.29 37.63M66.66 17.16L59.97 42.86M46.34 48.44L71.59 48.44L71.59 100.17L66.34 100.17M46.34 48.44L46.34 82.16Q46.34 97.85 42.73 102.5M82.14 0.5L82.14 17.84L108.18 17.84M82.14 17.84L82.14 31.1L103.26 31.1L103.26 46.4L82.14 46.4L82.14 95.36Q82.85 100.46 92 100.46L108.89 100.46L111 91.28",
      "g1x28711",
    ],
    [
      0,
      "d",
      "M44.84 11.81Q57.69 11.16 70.53 11.81M40.62 27.07Q57.16 26.42 73.7 27.07M82.14 11.81Q94.99 11.16 107.83 11.81M77.92 27.07Q94.46 26.42 111 27.07M40.62 66.41Q75.81 65.76 111 66.41M40.62 99.06Q75.81 98.41 111 99.06M41.55 82.39Q75.81 81.74 110.07 82.39M12.82 0.02L24.3 17.36M9.26 31.64L20.73 47.96M12.06 97.94L26.59 64.28M45.9 4.49L40.97 20.35M57.16 -1L57.16 26.46M52.42 28.03L52.42 43.73Q52.42 55.27 42.61 58.16M60.92 28.03L60.92 53.67Q60.92 57.83 68.77 56.56L71.71 55.91L72.36 49.82M83.2 4.49L78.27 20.35M94.46 -1L94.46 26.46M89.72 28.03L89.72 43.73Q89.72 55.27 79.91 58.16M98.22 28.03L98.22 53.67Q98.22 57.83 106.07 56.56L109.01 55.91L109.67 49.82M40.62 65.3L40.62 101M111 65.3L111 101",
      "M43.02 7.23Q57.41 6.5 71.79 7.23M38.29 24.32Q56.82 23.59 75.34 24.32M84.8 7.23Q99.19 6.5 113.57 7.23M80.07 24.32Q98.6 23.59 117.12 24.32M38.29 68.38Q77.71 67.65 117.12 68.38M38.29 104.95Q77.71 104.22 117.12 104.95M39.34 86.28Q77.71 85.55 116.08 86.28M7.16 -5.98L20.02 13.44M3.17 29.44L16.02 47.72M6.31 103.69L22.58 65.99M44.21 -0.97L38.69 16.79M56.82 -7.12L56.82 23.64M51.51 25.39L51.51 42.98Q51.51 55.9 40.52 59.14M61.03 25.39L61.03 54.11Q61.03 58.77 69.82 57.35L73.12 56.62L73.84 49.8M85.98 -0.97L80.46 16.79M98.6 -7.12L98.6 23.64M93.29 25.39L93.29 42.98Q93.29 55.9 82.3 59.14M102.81 25.39L102.81 54.11Q102.81 58.77 111.6 57.35L114.89 56.62L115.63 49.8M38.29 67.14L38.29 107.12M117.12 67.14L117.12 107.12",
      "g1x28659",
    ],
    [
      0,
      "d",
      "M44.91 4.59Q75.3 3.94 105.68 4.59M39.6 17.18Q75.3 16.53 111 17.18M41.25 31.2Q50.67 30.55 60.08 31.2M39.6 54.08Q50.67 53.43 61.73 54.08M69.37 31.2Q88.51 30.55 107.65 31.2M66.02 54.08Q88.51 53.43 111 54.08M39.6 73.15Q75.3 72.5 111 73.15M19.53 -1Q16.83 39.8 9.49 59.18M15.61 32.66L15.61 101M75.3 -1L75.3 16.98M50.67 21.03L50.67 53.72M88.51 21.03L88.51 53.72M60.31 87.87Q61.02 97.59 41.03 100.47M82.44 87.87L82.44 98.51Q82.44 100.47 89.58 100.47L102.43 100.47Q108.86 100.61 109.57 95.88",
      "M46.41 4.59Q76.8 3.94 107.18 4.59M41.1 17.18Q76.8 16.53 112.5 17.18M42.75 31.2Q52.17 30.55 61.58 31.2M41.1 54.08Q52.17 53.43 63.23 54.08M70.87 31.2Q90.01 30.55 109.15 31.2M67.52 54.08Q90.01 53.43 112.5 54.08M41.1 73.15Q76.8 72.5 112.5 73.15M21.03 -1Q18.33 39.8 10.99 59.18M17.11 32.66L17.11 101M76.8 -1L76.8 16.98M52.17 21.03L52.17 53.72M90.01 21.03L90.01 53.72M61.81 87.87Q62.52 97.59 42.53 100.47M83.94 87.87L83.94 98.51Q83.94 100.47 91.08 100.47L103.93 100.47Q110.36 100.61 111.07 95.88",
      "g1x20709",
    ],
    [
      0,
      "d",
      "M45.3 0 46.17 30M74.7 0 73.83 30",
      "M43.54 -6 44.51 27.6M76.46 -6 75.49 27.6",
      "g0x65282",
    ],
    [
      0,
      "d",
      "M49 24C79 24 95 39 95 63C95 87 79 102 49 102C19 102 4 87 4 63C4 39 19 24 49 24ZM49 44Q29 44 29 63Q29 82 49 82Q70 82 70 63Q70 44 49 44Z",
      "M49 27.04C79 27.04 95 41.44 95 64.48C95 87.52 79 101.92 49 101.92C19 101.92 4 87.52 4 64.48C4 41.44 19 27.04 49 27.04ZM49 46.24Q29 46.24 29 64.48Q29 82.72 49 82.72Q70 82.72 70 64.48Q70 46.24 49 46.24Z",
      "g4x242",
    ],
    [0, "d", "M49.94 -7 69.21 12", "M49.94 -10.42 69.21 9.72", "g2x65344"],
    [
      0,
      "d",
      "M5 14L42 14L42 24.32L31 24.32L31 89.68L42 89.68L42 100L5 100L5 89.68L16 89.68L16 24.32L5 24.32Z",
      "M5 17.44L42 17.44L42 27.35L31 27.35L31 90.09L42 90.09L42 100L5 100L5 90.09L16 90.09L16 27.35L5 27.35Z",
      "g0x204 g0x298 g0x304",
    ],
    [
      0,
      "d",
      "M5 14L42 14L42 24.32L31 24.32L31 89.68L42 89.68L42 100L5 100L5 89.68L16 89.68L16 24.32L5 24.32Z",
      "M5 20.02L42 20.02L42 29.62L31 29.62L31 90.4L42 90.4L42 100L5 100L5 90.4L16 90.4L16 29.62L5 29.62Z",
      "g0x463",
    ],
    [
      0,
      "d",
      "M5 26L30 26L30 64Q30 81 46 81Q67 81 67 61L67 26L92 26L92 100L68 100L68 91Q58 102 37 102Q5 102 5 68Z",
      "M5 31.18L30 31.18L30 66.52Q30 82.33 46 82.33Q67 82.33 67 63.73L67 31.18L92 31.18L92 100L68 100L68 91.63Q58 101.86 37 101.86Q5 101.86 5 70.24Z",
      "g4x249",
    ],
    [
      0,
      "d",
      "M5.79 14L33.79 14M5.79 100L33.79 100",
      "M5.79 17.44L33.79 17.44M5.79 100L33.79 100",
      "g2x200 g2x201",
    ],
    [0, "d", "M50.64 -7 68.58 12", "M50.64 -8.5 68.58 10.5", "g0x65344"],
    [
      0,
      "d",
      "M51.55 10.93Q63.09 10.28 74.64 10.93M47.76 25.13Q62.62 24.48 77.48 25.13M85.07 10.93Q96.61 10.28 108.15 10.93M81.28 25.13Q96.14 24.48 111 25.13M47.76 87.31Q79.38 86.66 111 87.31M47.76 69.82Q79.38 69.17 111 69.82M47.76 78.72Q79.38 78.07 111 78.72M25.32 -1L25.32 90.8M9.98 29.6L9.98 91.82L40.66 91.82M40.66 29.6L40.66 101M52.5 4.11L48.07 18.88M62.62 -1L62.62 24.56M58.36 26.03L58.36 40.65Q58.36 51.39 49.55 54.08M66 26.03L66 49.9Q66 53.78 73.05 52.59L75.69 51.99L76.28 46.32M86.02 4.11L81.59 18.88M96.14 -1L96.14 24.56M91.88 26.03L91.88 40.65Q91.88 51.39 83.06 54.08M99.52 26.03L99.52 49.9Q99.52 53.78 106.57 52.59L109.21 51.99L109.8 46.32M47.76 89.46L47.76 61.22L111 61.22L111 89.46M70.45 92.25Q65.63 98.64 47.76 101M88.32 92.25Q93.13 98.64 111 101",
      "M53.05 10.93Q64.59 10.28 76.14 10.93M49.26 25.13Q64.12 24.48 78.98 25.13M86.57 10.93Q98.11 10.28 109.65 10.93M82.78 25.13Q97.64 24.48 112.5 25.13M49.26 87.31Q80.88 86.66 112.5 87.31M49.26 69.82Q80.88 69.17 112.5 69.82M49.26 78.72Q80.88 78.07 112.5 78.72M26.82 -1L26.82 90.8M11.48 29.6L11.48 91.82L42.16 91.82M42.16 29.6L42.16 101M54 4.11L49.57 18.88M64.12 -1L64.12 24.56M59.86 26.03L59.86 40.65Q59.86 51.39 51.05 54.08M67.5 26.03L67.5 49.9Q67.5 53.78 74.55 52.59L77.19 51.99L77.78 46.32M87.52 4.11L83.09 18.88M97.64 -1L97.64 24.56M93.38 26.03L93.38 40.65Q93.38 51.39 84.56 54.08M101.02 26.03L101.02 49.9Q101.02 53.78 108.07 52.59L110.71 51.99L111.3 46.32M49.26 89.46L49.26 61.22L112.5 61.22L112.5 89.46M71.95 92.25Q67.13 98.64 49.26 101M89.82 92.25Q94.63 98.64 112.5 101",
      "g1x24017",
    ],
    [
      0,
      "d",
      "M51.87 10.02Q63.96 9.37 76.04 10.02M51.57 23.24Q63.35 22.59 75.13 23.24M51.57 35.9Q63.35 35.25 75.13 35.9M51.57 49.67Q64.11 49.02 76.64 49.67M85.93 10.02Q98.01 9.37 110.09 10.02M85.63 23.24Q97.41 22.59 109.19 23.24M85.63 35.9Q97.41 35.25 109.19 35.9M85.63 49.67Q98.16 49.02 110.7 49.67M10.9 84.68L10.9 18.38L38.72 18.38L38.72 78.56L33.35 78.56M24.81 -1L24.81 101M54.89 -1L46.74 20.48M51.57 10.02L51.57 54.08M61.84 -1L65.47 7.81M63.96 10.02L63.96 49.67M88.95 -1L80.8 20.48M85.63 10.02L85.63 54.08M95.9 -1L99.52 7.81M98.01 10.02L98.01 49.67M51.88 63.21L100.08 63.21Q91.08 89.07 46.74 100.6M56.38 69.97Q69.87 89.86 111 100.2",
      "M50.37 10.02Q62.46 9.37 74.54 10.02M50.07 23.24Q61.85 22.59 73.63 23.24M50.07 35.9Q61.85 35.25 73.63 35.9M50.07 49.67Q62.61 49.02 75.14 49.67M84.43 10.02Q96.51 9.37 108.59 10.02M84.13 23.24Q95.91 22.59 107.69 23.24M84.13 35.9Q95.91 35.25 107.69 35.9M84.13 49.67Q96.66 49.02 109.2 49.67M9.4 84.68L9.4 18.38L37.22 18.38L37.22 78.56L31.85 78.56M23.31 -1L23.31 101M53.39 -1L45.24 20.48M50.07 10.02L50.07 54.08M60.34 -1L63.97 7.81M62.46 10.02L62.46 49.67M87.45 -1L79.3 20.48M84.13 10.02L84.13 54.08M94.4 -1L98.02 7.81M96.51 10.02L96.51 49.67M50.38 63.21L98.58 63.21Q89.58 89.07 45.24 100.6M54.88 69.97Q68.37 89.86 109.5 100.2",
      "g1x139643",
    ],
    [
      0,
      "d",
      "M52 4l-8-3v-1l22-6v98h-14Z",
      "M51.68 2.16l-10.72-5.12v-3.44l20.88-8.64v99.92h-16.96Z",
      "g2x65356",
    ],
    [
      0,
      "d",
      "M52.47 4.59Q79.38 3.94 106.29 4.59M47.76 17.18Q79.38 16.53 111 17.18M49.22 31.2Q57.56 30.55 65.9 31.2M47.76 54.08Q57.56 53.43 67.36 54.08M74.12 31.2Q91.08 30.55 108.03 31.2M71.16 54.08Q91.08 53.43 111 54.08M47.76 73.15Q79.38 72.5 111 73.15M25.32 -1L25.32 90.8M9.98 29.6L9.98 91.82L40.66 91.82M40.66 29.6L40.66 101M79.38 -1L79.38 16.98M57.56 21.03L57.56 53.72M91.08 21.03L91.08 53.72M66.1 87.87Q66.73 97.59 49.02 100.47M85.7 87.87L85.7 98.51Q85.7 100.47 92.03 100.47L103.41 100.47Q109.1 100.61 109.74 95.88",
      "M50.97 4.59Q77.88 3.94 104.79 4.59M46.26 17.18Q77.88 16.53 109.5 17.18M47.72 31.2Q56.06 30.55 64.4 31.2M46.26 54.08Q56.06 53.43 65.86 54.08M72.62 31.2Q89.58 30.55 106.53 31.2M69.66 54.08Q89.58 53.43 109.5 54.08M46.26 73.15Q77.88 72.5 109.5 73.15M23.82 -1L23.82 90.8M8.48 29.6L8.48 91.82L39.16 91.82M39.16 29.6L39.16 101M77.88 -1L77.88 16.98M56.06 21.03L56.06 53.72M89.58 21.03L89.58 53.72M64.6 87.87Q65.23 97.59 47.52 100.47M84.2 87.87L84.2 98.51Q84.2 100.47 90.53 100.47L101.91 100.47Q107.6 100.61 108.24 95.88",
      "g1x23970",
    ],
    [
      0,
      "d",
      "M52.51 10.93Q63.87 10.28 75.22 10.93M48.78 25.13Q63.4 24.48 78.02 25.13M85.49 10.93Q96.84 10.28 108.2 10.93M81.76 25.13Q96.38 24.48 111 25.13M48.78 87.31Q79.89 86.66 111 87.31M48.78 69.82Q79.89 69.17 111 69.82M48.78 78.72Q79.89 78.07 111 78.72M24.48 -1L16.07 18.38L24.15 31.64M33.57 5.12L14.05 47.96L37.27 43.88M32.56 27.56L40.64 56.12M25.83 45.92L25.83 98.96L20.44 98.96M18.76 62.24L9.34 92.84M32.9 62.24L42.32 92.84M53.45 4.11L49.09 18.88M63.4 -1L63.4 24.56M59.21 26.03L59.21 40.65Q59.21 51.39 50.54 54.08M66.73 26.03L66.73 49.9Q66.73 53.78 73.67 52.59L76.26 51.99L76.84 46.32M86.42 4.11L82.07 18.88M96.38 -1L96.38 24.56M92.19 26.03L92.19 40.65Q92.19 51.39 83.51 54.08M99.7 26.03L99.7 49.9Q99.7 53.78 106.64 52.59L109.24 51.99L109.82 46.32M48.78 89.46L48.78 61.22L111 61.22L111 89.46M71.1 92.25Q66.36 98.64 48.78 101M88.69 92.25Q93.42 98.64 111 101",
      "M52.51 8.59Q63.87 7.9 75.22 8.59M48.78 23.64Q63.4 22.95 78.02 23.64M85.49 8.59Q96.84 7.9 108.2 8.59M81.76 23.64Q96.38 22.95 111 23.64M48.78 89.55Q79.89 88.86 111 89.55M48.78 71.01Q79.89 70.32 111 71.01M48.78 80.44Q79.89 79.75 111 80.44M24.48 -4.06L16.07 16.48L24.15 30.54M33.57 2.43L14.05 47.84L37.27 43.51M32.56 26.21L40.64 56.49M25.83 45.68L25.83 101.9L20.44 101.9M18.76 62.97L9.34 95.41M32.9 62.97L42.32 95.41M53.45 1.36L49.09 17.01M63.4 -4.06L63.4 23.03M59.21 24.59L59.21 40.09Q59.21 51.47 50.54 54.32M66.73 24.59L66.73 49.89Q66.73 54.01 73.67 52.75L76.26 52.11L76.84 46.1M86.42 1.36L82.07 17.01M96.38 -4.06L96.38 23.03M92.19 24.59L92.19 40.09Q92.19 51.47 83.51 54.32M99.7 24.59L99.7 49.89Q99.7 54.01 106.64 52.75L109.24 52.11L109.82 46.1M48.78 91.83L48.78 61.89L111 61.89L111 91.83M71.1 94.79Q66.36 101.56 48.78 104.06M88.69 94.79Q93.42 101.56 111 104.06",
      "g1x32408",
    ],
    [
      0,
      "d",
      "M53.7 -1.5L66.3 90.17M8.55 100.47L111.45 100.47",
      "M53.45 -3.56L66.55 91.78M6.49 102.49L113.51 102.49",
      "g0x20128",
    ],
    [
      0,
      "d",
      "M54.75 -1.5L66.3 1.94M10.65 7.02L10.65 2.29L109.35 2.29L104.1 6.68M37.95 9.85Q39 30.41 9.6 36.53M70.5 9.85L70.5 32.36Q70.5 36.53 81 36.53L99.9 36.53Q109.35 36.81 110.4 26.8M21.15 44.85L42.15 72.52M98.85 44.85L77.85 72.52M9.6 71.69L110.4 71.69M15.31 78.94L104.68 78.94M59.99 75.45L59.99 86.65M7.5 86.77L112.5 86.77M21.15 90.74L8.55 101.28M43.2 91.38L50.55 100.85M69.45 91.27L79.95 101.07M93.6 91.06L111.45 100.42",
      "M56.25 -1.5L67.8 1.94M12.15 7.02L12.15 2.29L110.85 2.29L105.6 6.68M39.45 9.85Q40.5 30.41 11.1 36.53M72 9.85L72 32.36Q72 36.53 82.5 36.53L101.4 36.53Q110.85 36.81 111.9 26.8M22.65 44.85L43.65 72.52M100.35 44.85L79.35 72.52M11.1 71.69L111.9 71.69M16.81 78.94L106.18 78.94M61.49 75.45L61.49 86.65M9 86.77L114 86.77M22.65 90.74L10.05 101.28M44.7 91.38L52.05 100.85M70.95 91.27L81.45 101.07M95.1 91.06L112.95 100.42",
      "g0x31407",
    ],
    [
      0,
      "d",
      "M54.75 -1.5L66.3 1.94M10.65 7.02L10.65 2.29L109.35 2.29L104.1 6.68M37.95 9.85Q39 30.41 9.6 36.53M70.5 9.85L70.5 32.36Q70.5 36.53 81 36.53L99.9 36.53Q109.35 36.81 110.4 26.8M36.73 44.85L8.41 55.4L37.95 66.38M74.49 44.85L45.2 55.4L75.75 66.38M111.28 44.85L82.96 55.4L112.5 66.38M20.99 83.93L20.99 70.38L101.11 70.38L101.11 83.93M20.99 82.9L101.11 82.9M20.99 76.57L101.11 76.57M61.04 70.38L61.04 82.9M7.5 88.43L112.5 88.43M59.99 83.45L59.99 101.5M56.58 88.43Q39.46 96.16 7.5 99.84M63.42 88.43Q80.54 96.16 112.5 99.84M60.58 70.34L60.58 90.23",
      "M56.25 -1.5L67.8 1.94M12.15 7.02L12.15 2.29L110.85 2.29L105.6 6.68M39.45 9.85Q40.5 30.41 11.1 36.53M72 9.85L72 32.36Q72 36.53 82.5 36.53L101.4 36.53Q110.85 36.81 111.9 26.8M38.23 44.85L9.91 55.4L39.45 66.38M75.99 44.85L46.7 55.4L77.25 66.38M112.78 44.85L84.46 55.4L114 66.38M22.49 83.93L22.49 70.38L102.61 70.38L102.61 83.93M22.49 82.9L102.61 82.9M22.49 76.57L102.61 76.57M62.54 70.38L62.54 82.9M9 88.43L114 88.43M61.49 83.45L61.49 101.5M58.08 88.43Q40.96 96.16 9 99.84M64.92 88.43Q82.04 96.16 114 99.84M62.08 70.34L62.08 90.23",
      "g0x31420",
    ],
    [
      0,
      "d",
      "M55 12.28C85 12.28 104 30.34 104 57C104 83.66 85 101.72 55 101.72C25 101.72 6 83.66 6 57C6 30.34 25 12.28 55 12.28ZM55 24.32C34 24.32 21 37.22 21 57C21 76.78 34 89.68 55 89.68C76 89.68 89 76.78 89 57C89 37.22 76 24.32 55 24.32Z",
      "M55 15.79C85 15.79 104 33.13 104 58.72C104 84.31 85 101.65 55 101.65C25 101.65 6 84.31 6 58.72C6 33.13 25 15.79 55 15.79ZM55 27.35C34 27.35 21 39.73 21 58.72C21 77.71 34 90.09 55 90.09C76 90.09 89 77.71 89 58.72C89 39.73 76 27.35 55 27.35Z",
      "g0x212 g0x336",
    ],
    [
      0,
      "d",
      "M55 12.28C85 12.28 104 30.34 104 57C104 83.66 85 101.72 55 101.72C25 101.72 6 83.66 6 57C6 30.34 25 12.28 55 12.28ZM55 24.32C34 24.32 21 37.22 21 57C21 76.78 34 89.68 55 89.68C76 89.68 89 76.78 89 57C89 37.22 76 24.32 55 24.32Z",
      "M55 18.42C85 18.42 104 35.22 104 60.01C104 84.8 85 101.6 55 101.6C25 101.6 6 84.8 6 60.01C6 35.22 25 18.42 55 18.42ZM55 29.62C34 29.62 21 41.61 21 60.01C21 78.41 34 90.4 55 90.4C76 90.4 89 78.41 89 60.01C89 41.61 76 29.62 55 29.62Z",
      "g0x558",
    ],
    [
      0,
      "d",
      "M55.03 37.04Q80.86 36.39 106.7 37.04M63.51 71.88Q81.07 71.23 98.63 71.88M53.91 101Q80.87 100.35 107.82 101M25.89 -1Q25.51 58.05 9 101M26.28 29.06Q31.26 70.94 44.7 99.92M9.77 19.4L14.37 35.5M42.78 19.4L35.49 37.65M54.74 2.73L76.99 2.73Q70.44 32.58 50.82 42.84M50.82 11.13L59.33 23.25M82.88 -1Q92.68 38.17 111 41.9M97.27 1.79L88.11 13.92M108.38 12.99L97.92 23.25M63.51 73.8L63.51 48.53L98.63 48.53L98.63 73.8M67.38 77.47L74.13 95.12M93.79 77.47L87.04 99.52",
      "M54.73 37.04Q82.11 36.39 109.5 37.04M63.72 71.88Q82.33 71.23 100.95 71.88M53.54 101Q82.12 100.35 110.69 101M23.84 -1Q23.44 58.05 5.94 101M24.26 29.06Q29.54 70.94 43.78 99.92M6.76 19.4L11.63 35.5M41.75 19.4L34.02 37.65M54.42 2.73L78.01 2.73Q71.07 32.58 50.27 42.84M50.27 11.13L59.29 23.25M84.25 -1Q94.64 38.17 114.06 41.9M99.51 1.79L89.8 13.92M111.28 12.99L100.2 23.25M63.72 73.8L63.72 48.53L100.95 48.53L100.95 73.8M67.82 77.47L74.98 95.12M95.82 77.47L88.66 99.52",
      "g1x29128",
    ],
    [
      0,
      "d",
      "M57 12.28C85 12.28 105 31.2 105 56.14C105 83.66 84 101.72 54 101.72C26 101.72 6 82.8 6 57.86C6 30.34 27 12.28 57 12.28ZM53 15.72C32 15.72 23 32.06 24 56.14C25 81.94 37 98.28 58 98.28C79 98.28 88 81.94 87 57.86C86 32.06 74 15.72 53 15.72Z",
      "M57 15.79C85 15.79 105 33.95 105 57.89C105 84.31 84 101.65 54 101.65C26 101.65 6 83.49 6 59.55C6 33.13 27 15.79 57 15.79ZM53 19.09C32 19.09 23 34.78 24 57.89C25 82.66 37 98.35 58 98.35C79 98.35 88 82.66 87 59.55C86 34.78 74 19.09 53 19.09Z",
      "g2x465",
    ],
    [0, "d", "M59.52 -7 83.44 12", "M59.02 -9.28 83.9 10.48", "g3x65344"],
    [
      0,
      "d",
      "M6 21.69L114 21.69M6 101.37L114 101.37",
      "M4.5 21.69L112.5 21.69M4.5 101.37L112.5 101.37",
      "g4x21585",
    ],
    [0, "d", "M6 97.52L114 97.52", "M6 100.37L114 100.37", "g4x30399"],
    [0, "d", "M6.5 3.8L113.5 3.8", "M6.5 5.3L113.5 5.3", "g2x19969"],
    [0, "d", "M6.5 68.38L113.5 68.38", "M4.36 69.12L115.64 69.12", "g2x20156"],
    [
      0,
      "d",
      "M6.67 25.16L31.11 25.16M51.02 -4L108.93 -4M45.96 104L114 104",
      "M6.67 23.66L31.11 23.66M51.02 -5.5L108.93 -5.5M45.96 102.5L114 102.5",
      "g4x25179",
    ],
    [
      0,
      "d",
      "M60 -1.5Q42.15 15.8 7.5 26.76M60 -1.5Q73.65 14.36 112.5 26.76M60 34.55L60 101.5",
      "M58.5 -1.5Q40.65 15.8 6 26.76M58.5 -1.5Q72.15 14.36 111 26.76M58.5 34.55L58.5 101.5",
      "g0x20010",
    ],
    [
      0,
      "d",
      "M60 -1.5Q42.15 15.8 7.5 26.76M60 -1.5Q73.65 14.36 112.5 26.76M7.5 68.03L112.5 68.03",
      "M60 -5.62Q40.72 13.06 3.3 24.9M60 -5.62Q74.74 11.51 116.7 24.9M3.3 69.47L116.7 69.47",
      "g0x20156",
    ],
    [
      0,
      "d",
      "M60 -1.5Q42.15 15.8 7.5 26.76M60 -1.5Q73.65 14.36 112.5 26.76M7.5 68.03L112.5 68.03M59.99 34.55L59.99 101.5",
      "M58.5 -1.5Q40.65 15.8 6 26.76M58.5 -1.5Q72.15 14.36 111 26.76M6 68.03L111 68.03M58.49 34.55L58.49 101.5",
      "g0x20176",
    ],
    [
      0,
      "d",
      "M60 -1L60 26.54M12.06 8.18L12.06 26.85L107.94 26.85M107.94 8.18L107.94 29.6M16.14 36.74L16.14 73.37Q16.14 91.36 9 99.71M60 40.6L60 95.86M108.96 36.74L108.96 101",
      "M60 -2.5L60 25.04M12.06 6.68L12.06 25.35L107.94 25.35M107.94 6.68L107.94 28.1M16.14 35.24L16.14 71.87Q16.14 89.86 9 98.21M60 39.1L60 94.36M108.96 35.24L108.96 99.5",
      "g1x138565",
    ],
    [
      0,
      "d",
      "M60 -1L60 90.8M12.06 29.6L12.06 91.82L107.94 91.82M107.94 29.6L107.94 101",
      "M60 -1L60 90.8M9.18 29.6L9.18 91.82L110.82 91.82M110.82 29.6L110.82 101",
      "g1x23665",
    ],
    [
      0,
      "d",
      "M60 -1Q42.66 16.14 9 26.99M60 -1Q73.26 14.71 111 26.99M60 34.7L60 101",
      "M60 -2.5Q42.66 14.64 9 25.49M60 -2.5Q73.26 13.21 111 25.49M60 33.2L60 99.5",
      "g1x20010",
    ],
    [
      0,
      "d",
      "M60 -2.5Q41.81 15.14 6.5 26.31M60 -2.5Q73.91 13.67 113.5 26.31M60 34.25L60 102.5",
      "M61.5 -2.5Q43.31 15.14 8 26.31M61.5 -2.5Q75.41 13.67 115 26.31M61.5 34.25L61.5 102.5",
      "g2x20010",
    ],
    [0, "d", "M60 -5L60 105", "M60 -8.3L60 108.3", "g0x20008"],
    [0, "d", "M60 -8.54L60 108.54", "M61.5 -8.54L61.5 108.54", "g4x20008"],
    [
      0,
      "d",
      "M60 34C39.66 34 24.97 47 24.97 65C24.97 83 39.66 96 60 96C80.34 96 95.03 83 95.03 65C95.03 47 80.34 34 60 34Z",
      "M60 32.5C39.66 32.5 24.97 45.5 24.97 63.5C24.97 81.5 39.66 94.5 60 94.5C80.34 94.5 95.03 81.5 95.03 63.5C95.03 45.5 80.34 32.5 60 32.5Z",
      "g1x65359",
    ],
    [0, "d", "M60.53 45.67L60.53 90.38", "M60.53 44.17L60.53 88.88", "g1x8560"],
    [
      0,
      "d",
      "M62.17 11.24Q69.88 10.59 77.59 11.24M55.47 71.42Q68.37 70.77 81.28 71.42M60.11 82.94Q68.37 82.29 76.63 82.94M62.92 97.46Q68.37 96.81 73.82 97.46M60.11 93.01Q68.37 92.36 76.63 93.01M85.85 29.6Q98.04 28.95 110.22 29.6M25.32 -1L25.32 90.8M9.98 29.6L9.98 91.82L40.66 91.82M40.66 29.6L40.66 101M62.17 -1L62.17 25.52M47.76 101Q51.78 78.56 51.78 25.52L80.61 25.52L77.93 43.88M55.47 52.04L74.57 40.82M63.18 31.64L63.18 59.18Q63.18 66.32 68.21 66.32L76.25 66.32L78.26 53.06M60.11 83.55L60.11 75.56L76.63 75.56L76.63 83.55M56.98 100.83L56.98 84.65L79.77 84.65L79.77 100.33L75.81 100.33M64.9 85.32Q63.67 90.21 58.46 91.22M71.59 85.32Q72.58 89.03 78.04 90.72M62.92 98.3L62.92 92.4L73.82 92.4L73.82 98.3M68.37 93.01L68.37 101M98.04 -1Q98.04 72.44 85.33 98.96M98.3 29.6Q102.18 77.54 110.74 97.94M102.7 -1L107.89 16.34",
      "M62.17 9.74Q69.88 9.09 77.59 9.74M55.47 69.92Q68.37 69.27 81.28 69.92M60.11 81.44Q68.37 80.79 76.63 81.44M62.92 95.96Q68.37 95.31 73.82 95.96M60.11 91.51Q68.37 90.86 76.63 91.51M85.85 28.1Q98.04 27.45 110.22 28.1M25.32 -2.5L25.32 89.3M9.98 28.1L9.98 90.32L40.66 90.32M40.66 28.1L40.66 99.5M62.17 -2.5L62.17 24.02M47.76 99.5Q51.78 77.06 51.78 24.02L80.61 24.02L77.93 42.38M55.47 50.54L74.57 39.32M63.18 30.14L63.18 57.68Q63.18 64.82 68.21 64.82L76.25 64.82L78.26 51.56M60.11 82.05L60.11 74.06L76.63 74.06L76.63 82.05M56.98 99.33L56.98 83.15L79.77 83.15L79.77 98.83L75.81 98.83M64.9 83.82Q63.67 88.71 58.46 89.72M71.59 83.82Q72.58 87.53 78.04 89.22M62.92 96.8L62.92 90.9L73.82 90.9L73.82 96.8M68.37 91.51L68.37 99.5M98.04 -2.5Q98.04 70.94 85.33 97.46M98.3 28.1Q102.18 76.04 110.74 96.44M102.7 -2.5L107.89 14.84",
      "g1x24024",
    ],
    [
      0,
      "d",
      "M63 10L56 19Q48 9 35 9Q18 9 18 25C18 47 66 38 66 73Q66 102 35 102Q15 102 4 87L12 78Q21 91 36 91Q54 91 54 74C54 51 6 60 6 26Q6 -2 35 -2Q53 -2 63 10Z",
      "M63 9.6L56 18.24Q48 8.64 35 8.64Q18 8.64 18 24C18 45.12 66 36.48 66 70.08Q66 97.92 35 97.92Q15 97.92 4 83.52L12 74.88Q21 87.36 36 87.36Q54 87.36 54 71.04C54 48.96 6 57.6 6 24.96Q6 -1.92 35 -1.92Q53 -1.92 63 9.6Z",
      "g3x536",
    ],
    [
      0,
      "d",
      "M64 25.18L55 32.06Q50 22.6 37 22.6Q18 22.6 18 50.12L18 63.88Q18 91.4 37 91.4Q47 91.4 54 86.24L54 64.74L35 64.74L35 55.28L66 55.28L66 90.54Q55 101.72 37 101.72Q5 101.72 5 64.74L5 49.26Q5 12.28 37 12.28Q56 12.28 64 25.18Z",
      "M64 28.17L55 34.78Q50 25.7 37 25.7Q18 25.7 18 52.12L18 65.32Q18 91.74 37 91.74Q47 91.74 54 86.79L54 66.15L35 66.15L35 57.07L66 57.07L66 90.92Q55 101.65 37 101.65Q5 101.65 5 66.15L5 51.29Q5 15.79 37 15.79Q56 15.79 64 28.17Z",
      "g3x288 g3x486",
    ],
    [
      0,
      "d",
      "M64 25.18L55 32.06Q50 22.6 37 22.6Q18 22.6 18 50.12L18 63.88Q18 91.4 37 91.4Q47 91.4 54 86.24L54 64.74L35 64.74L35 55.28L66 55.28L66 90.54Q55 101.72 37 101.72Q5 101.72 5 64.74L5 49.26Q5 12.28 37 12.28Q56 12.28 64 25.18Z",
      "M64 30.42L55 36.82Q50 28.02 37 28.02Q18 28.02 18 53.61L18 66.41Q18 92 37 92Q47 92 54 87.2L54 67.21L35 67.21L35 58.41L66 58.41L66 91.2Q55 101.6 37 101.6Q5 101.6 5 67.21L5 52.81Q5 18.42 37 18.42Q56 18.42 64 30.42Z",
      "g3x7712",
    ],
    [
      0,
      "d",
      "M66 -4.5L79.2 5.09M15.6 19.24L15.6 6.05L128.4 6.05L122.4 18.28M27.6 101.4L27.6 30.21L116.4 30.21L116.4 101.4M27.6 54.2L116.4 54.2M27.6 77.41L116.4 77.41M12 101.4L132 101.4",
      "M66 -3L79.2 6.59M15.6 20.74L15.6 7.55L128.4 7.55L122.4 19.78M27.6 102.9L27.6 31.71L116.4 31.71L116.4 102.9M27.6 55.7L116.4 55.7M27.6 78.91L116.4 78.91M12 102.9L132 102.9",
      "g3x23452",
    ],
    [
      0,
      "d",
      "M66.05 27L66.05 94Q66.05 126 39.27 125Q24.98 125 15.16 115M66.05 61C66.05 24 15.16 23 15.16 60C15.16 98 66.05 98 66.05 61Z",
      "M66.05 29.92L66.05 94.24Q66.05 124.96 39.27 124Q24.98 124 15.16 114.4M66.05 62.56C66.05 27.04 15.16 26.08 15.16 61.6C15.16 98.08 66.05 98.08 66.05 62.56Z",
      "g0x501",
    ],
    [
      0,
      "d",
      "M7 28L21 28L21 70Q21 90 37 90C50 90 58 80 58 65L58 28L72 28L72 100L59 100L58 90Q49 102 33 102C16 102 7 92 7 72Z",
      "M7 30.88L21 30.88L21 71.2Q21 90.4 37 90.4C50 90.4 58 80.8 58 66.4L58 30.88L72 30.88L72 100L59 100L58 90.4Q49 101.92 33 101.92C16 101.92 7 92.32 7 73.12Z",
      "g0x369",
    ],
    [0, "d", "M7.16 25.85L31.38 25.85", "M5.66 25.85L29.88 25.85", "g2x25259"],
    [
      0,
      "d",
      "M7.5 1.59L45.3 1.59M24.51 2.62L7.88 61.33M17.33 32.49L41.14 32.49Q32.83 80.9 10.9 100.47M15.44 46.91L31.31 69.57M51.6 -0.45L112.5 -0.45M51.6 3.05L51.6 33.52M51.6 3.97L112.5 3.97M112.5 3.05L112.5 33.52M51.6 31.92L112.5 31.92M51.6 17.65L112.5 17.65M82.05 3.97L82.05 31.92M51.6 41.18L112.5 41.18M51.6 46.13L51.6 89.14M51.6 47.42L112.5 47.42M112.5 46.13L112.5 89.14M51.6 86.88L112.5 86.88M51.6 66.73L112.5 66.73M82.05 47.42L82.05 86.88M51.6 98.41L112.5 98.41",
      "M4.35 1.59L44.42 1.59M22.38 2.62L4.75 61.33M14.77 32.49L40.01 32.49Q31.2 80.9 7.95 100.47M12.77 46.91L29.59 69.57M51.1 -0.45L115.65 -0.45M51.1 3.05L51.1 33.52M51.1 3.97L115.65 3.97M115.65 3.05L115.65 33.52M51.1 31.92L115.65 31.92M51.1 17.65L115.65 17.65M83.37 3.97L83.37 31.92M51.1 41.18L115.65 41.18M51.1 46.13L51.1 89.14M51.1 47.42L115.65 47.42M115.65 46.13L115.65 89.14M51.1 86.88L115.65 86.88M51.1 66.73L115.65 66.73M83.37 47.42L83.37 86.88M51.1 98.41L115.65 98.41",
      "g0x27565",
    ],
    [
      0,
      "d",
      "M7.5 4.68L112.5 4.68M64.2 4.68L64.2 95.32Q64.2 103.56 36.9 97.38",
      "M3.3 1.05L116.7 1.05M64.54 1.05L64.54 98.95Q64.54 107.84 35.05 101.17",
      "g0x19969",
    ],
    [
      0,
      "d",
      "M7.5 47.94L112.5 47.94M35.85 -1.5L35.85 101.5M84.15 -1.5L84.15 101.5",
      "M6 47.94L111 47.94M34.35 -1.5L34.35 101.5M82.65 -1.5L82.65 101.5",
      "g0x33401",
    ],
    [
      0,
      "d",
      "M7.5 7.4L63.15 7.4M22.53 -1.5L22.53 17.04M48.12 -1.5L48.12 17.04M7.5 53.6L7.5 24.25L33.1 24.25L33.1 53.6M7.5 51.37L33.1 51.37M37.55 53.6L37.55 24.25L63.15 24.25L63.15 53.6M37.55 51.37L63.15 51.37M22.53 59.01L7.5 75.58M16.4 67.51L16.4 101.5M35.33 59.01L42 65.81M16.96 67.51L61.48 67.51M16.4 77.71L59.81 77.71M16.4 87.48L59.81 87.48M16.4 98.1L62.59 98.1M39.22 67.51L39.22 98.1M69.45 0.56L112.5 0.56M92.7 1.59L88.39 21.16M76.34 78.84L76.34 21.16L105.61 21.16L105.61 78.84M76.34 39.7L105.61 39.7M76.34 58.24L105.61 58.24M76.34 77.81L105.61 77.81M84.52 78.84L70.74 101.5M97.43 78.84L111.21 101.5",
      "M6 7.4L61.65 7.4M21.03 -1.5L21.03 17.04M46.62 -1.5L46.62 17.04M6 53.6L6 24.25L31.6 24.25L31.6 53.6M6 51.37L31.6 51.37M36.05 53.6L36.05 24.25L61.65 24.25L61.65 53.6M36.05 51.37L61.65 51.37M21.03 59.01L6 75.58M14.9 67.51L14.9 101.5M33.83 59.01L40.5 65.81M15.46 67.51L59.98 67.51M14.9 77.71L58.31 77.71M14.9 87.48L58.31 87.48M14.9 98.1L61.09 98.1M37.72 67.51L37.72 98.1M67.95 0.56L111 0.56M91.2 1.59L86.89 21.16M74.84 78.84L74.84 21.16L104.11 21.16L104.11 78.84M74.84 39.7L104.11 39.7M74.84 58.24L104.11 58.24M74.84 77.81L104.11 77.81M83.02 78.84L69.24 101.5M95.93 78.84L109.71 101.5",
      "g0x39028",
    ],
    [
      0,
      "d",
      "M7.5 7.4L63.15 7.4M22.53 -1.5L22.53 17.04M48.12 -1.5L48.12 17.04M7.5 53.6L7.5 24.25L33.1 24.25L33.1 53.6M7.5 51.37L33.1 51.37M37.55 53.6L37.55 24.25L63.15 24.25L63.15 53.6M37.55 51.37L63.15 51.37M22.53 59.01L7.5 75.58M16.4 67.51L16.4 101.5M35.33 59.01L42 65.81M16.96 67.51L61.48 67.51M16.4 77.71L59.81 77.71M16.4 87.48L59.81 87.48M16.4 98.1L62.59 98.1M39.22 67.51L39.22 98.1M74.93 63.84L74.93 -1.5L107.4 -1.5L107.4 63.84M74.93 58.87L107.4 58.87M74.93 18.38L107.4 18.38M74.93 38.98L107.4 38.98M83.64 63.94L83.64 83.53Q83.64 97.91 69.45 101.5M95.94 63.94L95.94 95.91Q95.94 101.11 107.3 99.5L111.55 98.7L112.5 91.12",
      "M3.3 3.99L63.4 3.99M19.53 -5.62L19.53 14.4M47.17 -5.62L47.17 14.4M3.3 53.89L3.3 22.19L30.95 22.19L30.95 53.89M3.3 51.48L30.95 51.48M35.75 53.89L35.75 22.19L63.4 22.19L63.4 53.89M35.75 51.48L63.4 51.48M19.53 59.73L3.3 77.63M12.91 68.91L12.91 105.62M33.36 59.73L40.56 67.07M13.52 68.91L61.6 68.91M12.91 79.93L59.79 79.93M12.91 90.48L59.79 90.48M12.91 101.95L62.8 101.95M37.56 68.91L37.56 101.95M76.12 64.95L76.12 -5.62L111.19 -5.62L111.19 64.95M76.12 59.58L111.19 59.58M76.12 15.85L111.19 15.85M76.12 38.1L111.19 38.1M85.53 65.06L85.53 86.21Q85.53 101.74 70.21 105.62M98.82 65.06L98.82 99.58Q98.82 105.2 111.08 103.46L115.67 102.6L116.7 94.41",
      "g0x35264",
    ],
    [
      0,
      "d",
      "M7.5 7.4L63.15 7.4M22.53 -1.5L22.53 17.04M48.12 -1.5L48.12 17.04M7.5 53.6L7.5 24.25L33.1 24.25L33.1 53.6M7.5 51.37L33.1 51.37M37.55 53.6L37.55 24.25L63.15 24.25L63.15 53.6M37.55 51.37L63.15 51.37M22.53 59.01L7.5 75.58M16.4 67.51L16.4 101.5M35.33 59.01L42 65.81M16.96 67.51L61.48 67.51M16.4 77.71L59.81 77.71M16.4 87.48L59.81 87.48M16.4 98.1L62.59 98.1M39.22 67.51L39.22 98.1M82.22 -1.5Q79.38 40.97 69.45 49.47M79.38 20.8L112.5 20.8L104.93 46.29M91.21 28.23Q89.32 87.69 69.45 101.5M91.21 42.04Q97.36 87.69 112.5 100.43",
      "M4.35 7.4L63.34 7.4M20.28 -1.5L20.28 17.04M47.41 -1.5L47.41 17.04M4.35 53.6L4.35 24.25L31.49 24.25L31.49 53.6M4.35 51.37L31.49 51.37M36.2 53.6L36.2 24.25L63.34 24.25L63.34 53.6M36.2 51.37L63.34 51.37M20.28 59.01L4.35 75.58M13.78 67.51L13.78 101.5M33.85 59.01L40.92 65.81M14.38 67.51L61.57 67.51M13.78 77.71L59.8 77.71M13.78 87.48L59.8 87.48M13.78 98.1L62.75 98.1M37.97 67.51L37.97 98.1M83.55 -1.5Q80.54 40.97 70.02 49.47M80.54 20.8L115.65 20.8L107.63 46.29M93.08 28.23Q91.08 87.69 70.02 101.5M93.08 42.04Q99.6 87.69 115.65 100.43",
      "g0x27489",
    ],
    [
      0,
      "d",
      "M7.86 28.37L41.41 28.37M25.35 -1.5L25.35 101.5M24.64 28.37Q18.92 65.45 7.5 82.96M26.42 36.61L41.06 63.39M50.76 26.31L90.45 26.31L87.93 91.2Q87.93 100.47 98.01 98.41L104.31 98.41Q109.98 98.41 109.98 79.87M70.92 -1.5Q72.18 72.66 52.02 100.47M53.91 43.82L87.3 78.84",
      "M7.86 29.87L41.41 29.87M25.35 0L25.35 103M24.64 29.87Q18.92 66.95 7.5 84.46M26.42 38.11L41.06 64.89M50.76 27.81L90.45 27.81L87.93 92.7Q87.93 101.97 98.01 99.91L104.31 99.91Q109.98 99.91 109.98 81.37M70.92 0Q72.18 74.16 52.02 101.97M53.91 45.32L87.3 80.34",
      "g0x144338",
    ],
    [
      0,
      "d",
      "M7.86 28.37L41.41 28.37M25.35 -1.5L25.35 101.5M24.64 28.37Q18.92 65.45 7.5 82.96M26.42 36.61L41.06 63.39M57.06 -0.08L68.4 12.24M105.57 -0.08L92.34 12.71M50.13 17.45L111.87 17.45M81 -1.5L81 45.88M80.37 17.45Q68.4 34.51 49.5 42.56M82.26 17.45Q93.6 34.51 112.5 42.56M61.05 53.09Q57.49 68.58 49.8 76.81M58.38 62.77L77.33 62.77Q71.12 91.82 53.35 100.53M56.31 72.45L66.38 85.04M82.89 64.71L112.5 64.71M89.7 70.52L85.85 86.01L112.5 86.01M100.66 53.09L100.66 101.5",
      "M7.86 29.87L41.41 29.87M25.35 0L25.35 103M24.64 29.87Q18.92 66.95 7.5 84.46M26.42 38.11L41.06 64.89M57.06 1.42L68.4 13.74M105.57 1.42L92.34 14.21M50.13 18.95L111.87 18.95M81 0L81 47.38M80.37 18.95Q68.4 36.01 49.5 44.06M82.26 18.95Q93.6 36.01 112.5 44.06M61.05 54.59Q57.49 70.08 49.8 78.31M58.38 64.27L77.33 64.27Q71.12 93.32 53.35 102.03M56.31 73.95L66.38 86.54M82.89 66.21L112.5 66.21M89.7 72.02L85.85 87.51L112.5 87.51M100.66 54.59L100.66 103",
      "g0x27209",
    ],
    [0, "d", "M72 -4.5L72 104.5", "M72 -6L72 103", "g3x20008"],
    [
      0,
      "d",
      "M72 -4.5Q51.6 13.81 12 25.41M72 -4.5Q87.6 12.29 132 25.41M12 69.08L132 69.08",
      "M72 -11.04Q49.15 9.47 4.8 22.46M72 -11.04Q89.47 7.76 139.2 22.46M4.8 71.37L139.2 71.37",
      "g3x20156",
    ],
    [
      0,
      "d",
      "M72 -4.5Q51.6 13.81 12 25.41M72 -4.5Q87.6 12.29 132 25.41M12 69.08L132 69.08M71.99 33.65L71.99 104.5",
      "M72 -6Q51.6 12.31 12 23.91M72 -6Q87.6 10.79 132 23.91M12 67.58L132 67.58M71.99 32.15L71.99 103",
      "g3x20176",
    ],
    [
      0,
      "d",
      "M72 -4.5Q51.6 13.81 12 25.41M72 -4.5Q87.6 12.29 132 25.41M72 33.65L72 104.5",
      "M72 -7.77Q51.6 11.64 12 23.93M72 -7.77Q87.6 10.03 132 23.93M72 32.67L72 107.77",
      "g3x20010",
    ],
    [0, "d", "M72 0 72 28", "M70.5 0 70.5 28", "g3x65287"],
    [
      0,
      "d",
      "M75.75 50C75.75 58.53 68.7 65.45 60 65.45C51.3 65.45 44.25 58.53 44.25 50C44.25 41.47 51.3 34.55 60 34.55C68.7 34.55 75.75 41.47 75.75 50Z",
      "M75.75 50C75.75 59.04 68.7 66.38 60 66.38C51.3 66.38 44.25 59.04 44.25 50C44.25 40.96 51.3 33.62 60 33.62C68.7 33.62 75.75 40.96 75.75 50Z",
      "g0x8226",
    ],
    [
      0,
      "d",
      "M76.05 50C76.05 58.7 68.86 65.75 60 65.75C51.14 65.75 43.95 58.7 43.95 50C43.95 41.3 51.14 34.25 60 34.25C68.86 34.25 76.05 41.3 76.05 50Z",
      "M77.98 50C77.98 59.74 69.92 67.64 60 67.64C50.08 67.64 42.02 59.74 42.02 50C42.02 40.26 50.08 32.36 60 32.36C69.92 32.36 77.98 40.26 77.98 50Z",
      "g2x8226",
    ],
    [
      0,
      "d",
      "M76.22 27L76.22 94Q76.22 126 45.98 125Q29.85 125 18.76 115M76.22 61C76.22 24 18.76 23 18.76 60C18.76 98 76.22 98 76.22 61Z",
      "M76.22 29.92L76.22 94.24Q76.22 124.96 45.98 124Q29.85 124 18.76 114.4M76.22 62.56C76.22 27.04 18.76 26.08 18.76 61.6C18.76 98.08 76.22 98.08 76.22 62.56Z",
      "g4x7713",
    ],
    [
      0,
      "d",
      "M8 12.28Q29.28 19.64 28.16 33.44Q25.92 40.8 22.56 34.36Q18.08 23.32 7.44 15.04Z",
      "M6.32 12.28Q28.88 19.64 27.69 33.44Q25.32 40.8 21.75 34.36Q17 23.32 5.73 15.04Z",
      "g2x65437",
    ],
    [
      0,
      "d",
      "M8.15 26.31L31.91 26.31M21.17 -1.5L21.17 95.32Q21.17 102.53 13.68 98.41M7.5 65.45L33.87 46.91M50.32 1.59L108.53 1.59M54.95 47.94L103.9 47.94M46.35 97.38L112.5 97.38M79.42 1.59L79.42 97.38",
      "M8.15 27.81L31.91 27.81M21.17 0L21.17 96.82Q21.17 104.03 13.68 99.91M7.5 66.95L33.87 48.41M50.32 3.09L108.53 3.09M54.95 49.44L103.9 49.44M46.35 98.88L112.5 98.88M79.42 3.09L79.42 98.88",
      "g0x25218",
    ],
    [
      0,
      "d",
      "M8.15 26.31L31.91 26.31M21.17 -1.5L21.17 95.32Q21.17 102.53 13.68 98.41M7.5 65.45L33.87 46.91M50.98 11.89L107.87 11.89M62.89 -1.5L62.89 53.09M95.96 -1.5L95.96 53.09M62.89 25.28L95.96 25.28M62.89 38.67L95.96 38.67M46.35 53.09L112.5 53.09M56.93 53.09L56.93 96.35L110.52 96.35M74.79 55.15Q74.13 72.66 62.89 82.96M88.69 54.12L88.69 77.81L104.56 77.81L108.53 65.45",
      "M8.15 27.81L31.91 27.81M21.17 0L21.17 96.82Q21.17 104.03 13.68 99.91M7.5 66.95L33.87 48.41M50.98 13.39L107.87 13.39M62.89 0L62.89 54.59M95.96 0L95.96 54.59M62.89 26.78L95.96 26.78M62.89 40.17L95.96 40.17M46.35 54.59L112.5 54.59M56.93 54.59L56.93 97.85L110.52 97.85M74.79 56.65Q74.13 74.16 62.89 84.46M88.69 55.62L88.69 79.31L104.56 79.31L108.53 66.95",
      "g0x25557",
    ],
    [
      0,
      "d",
      "M8.15 26.31L31.91 26.31M21.17 -1.5L21.17 95.32Q21.17 102.53 13.68 98.41M7.5 65.45L33.87 46.91M74.5 -1.5L74.5 45.88M74.5 16.6L105.46 16.6M46.35 45.88L112.5 45.88M46.35 53.09L112.5 53.09M75.91 53.09L75.91 101.5M75.91 66.77L102.65 80.98",
      "M8.15 24.89L31.91 24.89M21.17 -4.59L21.17 98.04Q21.17 105.68 13.68 101.31M7.5 66.38L33.87 46.72M74.5 -4.59L74.5 45.63M74.5 14.6L105.46 14.6M46.35 45.63L112.5 45.63M46.35 53.28L112.5 53.28M75.91 53.28L75.91 104.59M75.91 67.78L102.65 82.84",
      "g0x25354",
    ],
    [
      0,
      "d",
      "M8.15 26.31L31.91 26.31M21.17 -1.5L21.17 95.32Q21.17 102.53 13.68 98.41M7.5 65.45L33.87 46.91M76.12 -1.5L83.39 7.56M48.33 20.93L48.33 8.47L110.52 8.47L107.21 20.03M60.02 28.37Q55.82 51.77 46.7 64.2M56.87 43L79.31 43Q71.94 86.87 50.91 100.04M54.41 57.62L66.33 76.64M87.28 30.56L110.06 30.56L110.06 64.2L102.47 64.2M87.28 30.56L87.28 91.26Q87.28 98.57 92.16 98.57L108.7 98.57L111.69 82.49",
      "M8.15 27.81L31.91 27.81M21.17 0L21.17 96.82Q21.17 104.03 13.68 99.91M7.5 66.95L33.87 48.41M76.12 0L83.39 9.06M48.33 22.43L48.33 9.97L110.52 9.97L107.21 21.53M60.02 29.87Q55.82 53.27 46.7 65.7M56.87 44.5L79.31 44.5Q71.94 88.37 50.91 101.54M54.41 59.12L66.33 78.14M87.28 32.06L110.06 32.06L110.06 65.7L102.47 65.7M87.28 32.06L87.28 92.76Q87.28 100.07 92.16 100.07L108.7 100.07L111.69 83.99",
      "g0x25445",
    ],
    [
      0,
      "d",
      "M8.56 15.04Q19.2 27 18.64 44.48Q16.96 50.92 13.6 44.48Q13.04 29.76 7.44 16.88Z",
      "M7.06 15.04Q17.7 27 17.14 44.48Q15.46 50.92 12.1 44.48Q11.54 29.76 5.94 16.88Z",
      "g2x65410",
    ],
    [
      0,
      "d",
      "M8.62 52.53L112.49 52.53",
      "M8.62 54.03L112.49 54.03",
      "g0x19968",
    ],
    [
      0,
      "d",
      "M80 12L71 23Q60 11 42 11C29 11 22 17 22 25C22 35 30 38 48 43C71 49 83 56 83 73C83 91 68 102 45 102Q20 102 4 86L13 75Q27 89 46 89C60 89 68 84 68 74C68 64 60 61 41 56C19 50 7 43 7 26C7 9 21 -2 43 -2Q66 -2 80 12Z",
      "M80 11.52L71 22.08Q60 10.56 42 10.56C29 10.56 22 16.32 22 24C22 33.6 30 36.48 48 41.28C71 47.04 83 53.76 83 70.08C83 87.36 68 97.92 45 97.92Q20 97.92 4 82.56L13 72Q27 85.44 46 85.44C60 85.44 68 80.64 68 71.04C68 61.44 60 58.56 41 53.76C19 48 7 41.28 7 24.96C7 8.64 21 -1.92 43 -1.92Q66 -1.92 80 11.52Z",
      "g0x536",
    ],
    [
      0,
      "d",
      "M83.62 68.47L113.06 68.47",
      "M83.62 66.97L113.06 66.97",
      "g4x20495",
    ],
    [
      0,
      "d",
      "M88.35 50C88.35 59.03 81.03 66.35 72 66.35C62.97 66.35 55.65 59.03 55.65 50C55.65 40.97 62.97 33.65 72 33.65C81.03 33.65 88.35 40.97 88.35 50Z",
      "M90.31 50C90.31 60.11 82.11 68.31 72 68.31C61.89 68.31 53.69 60.11 53.69 50C53.69 39.89 61.89 31.69 72 31.69C82.11 31.69 90.31 39.89 90.31 50Z",
      "g3x8226",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M50.82 99.35Q80.91 98.7 111 99.35M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M58.59 18.34Q56.64 26.21 50.82 49.13M68.29 11.89L68.29 52.72Q68.29 64.89 94.82 62.74L98.06 62.02L100.65 39.83M72.17 0.43L88.35 26.21M100.65 16.19L111 47.7M101.3 -1Q88.35 43.4 52.76 66.32M57.44 98.8L57.44 74.56L104.38 74.56L104.38 98.8M73.09 74.56L73.09 98.8M88.73 74.56L88.73 98.8",
      "M9 16.23Q26.85 15.58 44.7 16.23M13.56 32.89Q26.85 32.24 40.14 32.89M13.56 48.5Q26.85 47.85 40.14 48.5M12.47 96.7Q26.83 96.05 41.18 96.7M50.82 97.85Q80.91 97.2 111 97.85M23.43 -2.5L29.51 9.99M12.47 99.5L12.47 62.74L41.18 62.74L41.18 99.5M58.59 16.84Q56.64 24.71 50.82 47.63M68.29 10.39L68.29 51.22Q68.29 63.39 94.82 61.24L98.06 60.52L100.65 38.33M72.17 -1.07L88.35 24.71M100.65 14.69L111 46.2M101.3 -2.5Q88.35 41.9 52.76 64.82M57.44 97.3L57.44 73.06L104.38 73.06L104.38 97.3M73.09 73.06L73.09 97.3M88.73 73.06L88.73 97.3",
      "g1x35600",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M51.42 12.77Q80.91 12.12 110.4 12.77M64.06 30.95Q80.91 30.3 97.76 30.95M64.06 50.22Q80.91 49.57 97.76 50.22M51.4 73.88Q80.91 73.23 110.42 73.88M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M64.06 -1L64.06 54.08M97.76 -1L97.76 54.08M80.91 61.22L80.91 101M79.75 73.88Q67.89 92.68 50.82 97.75M82.07 73.88Q93.93 92.68 111 97.75",
      "M9 16.23Q26.85 15.58 44.7 16.23M13.56 32.89Q26.85 32.24 40.14 32.89M13.56 48.5Q26.85 47.85 40.14 48.5M12.47 96.7Q26.83 96.05 41.18 96.7M51.42 11.27Q80.91 10.62 110.4 11.27M64.06 29.45Q80.91 28.8 97.76 29.45M64.06 48.72Q80.91 48.07 97.76 48.72M51.4 72.38Q80.91 71.73 110.42 72.38M23.43 -2.5L29.51 9.99M12.47 99.5L12.47 62.74L41.18 62.74L41.18 99.5M64.06 -2.5L64.06 52.58M97.76 -2.5L97.76 52.58M80.91 59.72L80.91 99.5M79.75 72.38Q67.89 91.18 50.82 96.25M82.07 72.38Q93.93 91.18 111 96.25",
      "g1x35584",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M52.02 20.77Q80.91 20.12 109.8 20.77M50.82 99.35Q80.91 98.7 111 99.35M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M58.64 -1L70.68 21.44M103.18 -1L91.14 21.44M72.41 27.56Q67.83 56.61 50.82 67.34M89.42 27.56Q93.99 56.61 111 67.34M57.44 98.8L57.44 74.56L104.38 74.56L104.38 98.8M73.09 74.56L73.09 98.8M88.73 74.56L88.73 98.8",
      "M9 16.23Q26.85 15.58 44.7 16.23M13.56 32.89Q26.85 32.24 40.14 32.89M13.56 48.5Q26.85 47.85 40.14 48.5M12.47 96.7Q26.83 96.05 41.18 96.7M52.02 19.27Q80.91 18.62 109.8 19.27M50.82 97.85Q80.91 97.2 111 97.85M23.43 -2.5L29.51 9.99M12.47 99.5L12.47 62.74L41.18 62.74L41.18 99.5M58.64 -2.5L70.68 19.94M103.18 -2.5L91.14 19.94M72.41 26.06Q67.83 55.11 50.82 65.84M89.42 26.06Q93.99 55.11 111 65.84M57.44 97.3L57.44 73.06L104.38 73.06L104.38 97.3M73.09 73.06L73.09 97.3M88.73 73.06L88.73 97.3",
      "g1x35610",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M52.74 20.85Q62.98 20.2 73.22 20.85M54.66 45.83Q63.94 45.18 73.22 45.83M88.59 20.85Q98.83 20.2 109.08 20.85M88.59 45.83Q97.87 45.18 107.16 45.83M88.59 70.81Q99.79 70.16 111 70.81M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M73.22 -1L73.22 66.65Q73.22 89.55 60.42 99.95M88.59 -1L88.59 101M50.82 76.02L73.22 65.61",
      "M9 16.23Q26.85 15.58 44.7 16.23M13.56 32.89Q26.85 32.24 40.14 32.89M13.56 48.5Q26.85 47.85 40.14 48.5M12.47 96.7Q26.83 96.05 41.18 96.7M52.74 19.35Q62.98 18.7 73.22 19.35M54.66 44.33Q63.94 43.68 73.22 44.33M88.59 19.35Q98.83 18.7 109.08 19.35M88.59 44.33Q97.87 43.68 107.16 44.33M88.59 69.31Q99.79 68.66 111 69.31M23.43 -2.5L29.51 9.99M12.47 99.5L12.47 62.74L41.18 62.74L41.18 99.5M73.22 -2.5L73.22 65.15Q73.22 88.05 60.42 98.45M88.59 -2.5L88.59 99.5M50.82 74.52L73.22 64.11",
      "g1x35513",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M54.43 10.93Q65.41 10.28 76.4 10.93M50.82 25.13Q64.96 24.48 79.1 25.13M86.33 10.93Q97.31 10.28 108.29 10.93M82.72 25.13Q96.86 24.48 111 25.13M50.82 87.31Q80.91 86.66 111 87.31M50.82 69.82Q80.91 69.17 111 69.82M50.82 78.72Q80.91 78.07 111 78.72M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M55.33 4.11L51.12 18.88M64.96 -1L64.96 24.56M60.91 26.03L60.91 40.65Q60.91 51.39 52.52 54.08M68.18 26.03L68.18 49.9Q68.18 53.78 74.89 52.59L77.4 51.99L77.96 46.32M87.23 4.11L83.01 18.88M96.86 -1L96.86 24.56M92.8 26.03L92.8 40.65Q92.8 51.39 84.41 54.08M100.07 26.03L100.07 49.9Q100.07 53.78 106.78 52.59L109.3 51.99L109.86 46.32M50.82 89.46L50.82 61.22L111 61.22L111 89.46M72.41 92.25Q67.83 98.64 50.82 101M89.42 92.25Q93.99 98.64 111 101",
      "M9 16.23Q26.85 15.58 44.7 16.23M13.56 32.89Q26.85 32.24 40.14 32.89M13.56 48.5Q26.85 47.85 40.14 48.5M12.47 96.7Q26.83 96.05 41.18 96.7M54.43 9.43Q65.41 8.78 76.4 9.43M50.82 23.63Q64.96 22.98 79.1 23.63M86.33 9.43Q97.31 8.78 108.29 9.43M82.72 23.63Q96.86 22.98 111 23.63M50.82 85.81Q80.91 85.16 111 85.81M50.82 68.32Q80.91 67.67 111 68.32M50.82 77.22Q80.91 76.57 111 77.22M23.43 -2.5L29.51 9.99M12.47 99.5L12.47 62.74L41.18 62.74L41.18 99.5M55.33 2.61L51.12 17.38M64.96 -2.5L64.96 23.06M60.91 24.53L60.91 39.15Q60.91 49.89 52.52 52.58M68.18 24.53L68.18 48.4Q68.18 52.28 74.89 51.09L77.4 50.49L77.96 44.82M87.23 2.61L83.01 17.38M96.86 -2.5L96.86 23.06M92.8 24.53L92.8 39.15Q92.8 49.89 84.41 52.58M100.07 24.53L100.07 48.4Q100.07 52.28 106.78 51.09L109.3 50.49L109.86 44.82M50.82 87.96L50.82 59.72L111 59.72L111 87.96M72.41 90.75Q67.83 97.14 50.82 99.5M89.42 90.75Q93.99 97.14 111 99.5",
      "g1x35738",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M64.54 11.24Q71.87 10.59 79.21 11.24M58.16 71.42Q70.44 70.77 82.72 71.42M62.58 82.94Q70.44 82.29 78.29 82.94M65.25 97.46Q70.44 96.81 75.62 97.46M62.58 93.01Q70.44 92.36 78.29 93.01M87.07 29.6Q98.66 28.95 110.26 29.6M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M64.54 -1L64.54 25.52M50.82 101Q54.65 78.56 54.65 25.52L82.08 25.52L79.53 43.88M58.16 52.04L76.34 40.82M65.49 31.64L65.49 59.18Q65.49 66.32 70.28 66.32L77.93 66.32L79.84 53.06M62.58 83.55L62.58 75.56L78.29 75.56L78.29 83.55M59.59 100.83L59.59 84.65L81.28 84.65L81.28 100.33L77.51 100.33M67.13 85.32Q65.96 90.21 61 91.22M73.5 85.32Q74.44 89.03 79.63 90.72M65.25 98.3L65.25 92.4L75.62 92.4L75.62 98.3M70.44 93.01L70.44 101M98.66 -1Q98.66 72.44 86.57 98.96M98.91 29.6Q102.61 77.54 110.75 97.94M103.1 -1L108.04 16.34",
      "M9 15.79Q26.85 15.1 44.7 15.79M13.56 33.45Q26.85 32.76 40.14 33.45M13.56 50Q26.85 49.31 40.14 50M12.47 101.09Q26.83 100.4 41.18 101.09M64.54 8.91Q71.87 8.23 79.21 8.91M58.16 72.71Q70.44 72.02 82.72 72.71M62.58 84.92Q70.44 84.23 78.29 84.92M65.25 100.31Q70.44 99.62 75.62 100.31M62.58 95.59Q70.44 94.9 78.29 95.59M87.07 28.38Q98.66 27.69 110.26 28.38M23.43 -4.06L29.51 9.18M12.47 104.06L12.47 65.09L41.18 65.09L41.18 104.06M64.54 -4.06L64.54 24.05M50.82 104.06Q54.65 80.27 54.65 24.05L82.08 24.05L79.53 43.51M58.16 52.16L76.34 40.27M65.49 30.54L65.49 59.73Q65.49 67.3 70.28 67.3L77.93 67.3L79.84 53.24M62.58 85.56L62.58 77.09L78.29 77.09L78.29 85.56M59.59 103.88L59.59 86.73L81.28 86.73L81.28 103.35L77.51 103.35M67.13 87.44Q65.96 92.62 61 93.69M73.5 87.44Q74.44 91.37 79.63 93.16M65.25 101.2L65.25 94.94L75.62 94.94L75.62 101.2M70.44 95.59L70.44 104.06M98.66 -4.06Q98.66 73.79 86.57 101.9M98.91 28.38Q102.61 79.19 110.75 100.82M103.1 -4.06L108.04 14.32",
      "g1x35742",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M71.17 20.25Q91.09 19.6 111 20.25M76.26 36.4Q91.08 35.75 105.91 36.4M76.26 51.54Q91.08 50.89 105.91 51.54M75.05 98.28Q91.06 97.63 107.07 98.28M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M66.94 -1Q61.25 33.34 50.82 55.2M60.3 30.22L60.3 101M87.27 2.09L94.05 14.21M75.05 101L75.05 65.36L107.07 65.36L107.07 101",
      "M9 19.23Q26.85 18.58 44.7 19.23M13.56 35.89Q26.85 35.24 40.14 35.89M13.56 51.5Q26.85 50.85 40.14 51.5M12.47 99.7Q26.83 99.05 41.18 99.7M71.17 21.75Q91.09 21.1 111 21.75M76.26 37.9Q91.08 37.25 105.91 37.9M76.26 53.04Q91.08 52.39 105.91 53.04M75.05 99.78Q91.06 99.13 107.07 99.78M23.43 0.5L29.51 12.99M12.47 102.5L12.47 65.74L41.18 65.74L41.18 102.5M66.94 0.5Q61.25 34.84 50.82 56.7M60.3 31.72L60.3 102.5M87.27 3.59L94.05 15.71M75.05 102.5L75.05 66.86L107.07 66.86L107.07 102.5",
      "g1x162436",
    ],
    [
      0,
      "d",
      "M9 2.18Q25.32 1.53 41.64 2.18M9 95.44Q25.32 94.79 41.64 95.44M9.43 47.82Q25.32 47.17 41.21 47.82M49.66 10.42Q62.62 9.77 75.59 10.42M47.76 41.84Q62.62 41.19 77.48 41.84M52.9 63.8Q64.24 63.15 75.59 63.8M52.9 81.24Q64.24 80.59 75.59 81.24M85.07 12.26Q94.87 11.61 104.68 12.26M85.07 57.14Q96.14 56.49 107.21 57.14M85.07 69.38Q96.14 68.73 107.21 69.38M85.07 81.62Q96.14 80.97 107.21 81.62M9 -1L9 101M41.64 -1L41.64 101M60.41 -1L63.57 8.52M54.72 15.66L59.14 36.13M71.16 15.66L65.15 41.36M52.9 46.94L75.59 46.94L75.59 98.67L70.87 98.67M52.9 46.94L52.9 80.66Q52.9 96.35 49.66 101M85.07 -1L85.07 16.34L108.47 16.34M85.07 16.34L85.07 29.6L104.04 29.6L104.04 44.9L85.07 44.9L85.07 93.86Q85.7 98.96 93.93 98.96L109.1 98.96L111 89.78",
      "M4.92 -1.65Q22.55 -2.35 40.17 -1.65M4.92 99.08Q22.55 98.37 40.17 99.08M5.38 47.65Q22.55 46.94 39.71 47.65M48.83 7.25Q62.83 6.55 76.84 7.25M46.78 41.19Q62.83 40.49 78.88 41.19M52.33 64.9Q64.58 64.2 76.84 64.9M52.33 83.74Q64.58 83.04 76.84 83.74M87.08 9.24Q97.66 8.54 108.25 9.24M87.08 57.71Q99.03 57.01 110.99 57.71M87.08 70.93Q99.03 70.23 110.99 70.93M87.08 84.15Q99.03 83.45 110.99 84.15M4.92 -5.08L4.92 105.08M40.17 -5.08L40.17 105.08M60.44 -5.08L63.86 5.2M54.3 12.91L59.07 35.02M72.05 12.91L65.56 40.67M52.33 46.7L76.84 46.7L76.84 102.56L71.74 102.56M52.33 46.7L52.33 83.11Q52.33 100.06 48.83 105.08M87.08 -5.08L87.08 13.65L112.35 13.65M87.08 13.65L87.08 27.97L107.56 27.97L107.56 44.49L87.08 44.49L87.08 97.37Q87.76 102.88 96.64 102.88L113.03 102.88L115.08 92.96",
      "g1x26344",
    ],
    [
      0,
      "d",
      "M9 2.18Q25.32 1.53 41.64 2.18M9 95.44Q25.32 94.79 41.64 95.44M9.43 47.82Q25.32 47.17 41.21 47.82M52.47 4.59Q79.38 3.94 106.29 4.59M47.76 17.18Q79.38 16.53 111 17.18M49.22 31.2Q57.56 30.55 65.9 31.2M47.76 54.08Q57.56 53.43 67.36 54.08M74.12 31.2Q91.08 30.55 108.03 31.2M71.16 54.08Q91.08 53.43 111 54.08M47.76 73.15Q79.38 72.5 111 73.15M9 -1L9 101M41.64 -1L41.64 101M79.38 -1L79.38 16.98M57.56 21.03L57.56 53.72M91.08 21.03L91.08 53.72M66.1 87.87Q66.73 97.59 49.02 100.47M85.7 87.87L85.7 98.51Q85.7 100.47 92.03 100.47L103.41 100.47Q109.1 100.61 109.74 95.88",
      "M2.88 -3.56Q21.16 -4.29 39.44 -3.56M2.88 100.89Q21.16 100.16 39.44 100.89M3.36 47.56Q21.16 46.83 38.96 47.56M51.57 -0.86Q81.71 -1.59 111.84 -0.86M46.29 13.24Q81.71 12.51 117.12 13.24M47.93 28.94Q57.27 28.22 66.61 28.94M46.29 54.57Q57.27 53.84 68.24 54.57M75.81 28.94Q94.81 28.22 113.79 28.94M72.5 54.57Q94.81 53.84 117.12 54.57M46.29 75.93Q81.71 75.2 117.12 75.93M2.88 -7.12L2.88 107.12M39.44 -7.12L39.44 107.12M81.71 -7.12L81.71 13.02M57.27 17.55L57.27 54.17M94.81 17.55L94.81 54.17M66.83 92.41Q67.54 103.3 47.7 106.53M88.78 92.41L88.78 104.33Q88.78 106.53 95.87 106.53L108.62 106.53Q114.99 106.68 115.71 101.39",
      "g1x26313",
    ],
    [
      0,
      "d",
      "M9 3.08Q24.32 2.43 39.63 3.08M9 41.84Q23.81 41.19 38.62 41.84M51.27 8.58Q79.89 7.93 108.51 8.58M48.78 35.4Q79.89 34.75 111 35.4M48.78 53.03Q79.89 52.38 111 53.03M49.6 44.03Q79.89 43.38 110.18 44.03M24.48 3.08L24.48 86.72M9 94.88L42.32 74.48M80.51 -1Q73.67 24.56 48.78 29.03M80.51 8.58Q87.98 24.88 110.38 29.03M56.25 14.33L68.69 19.13M104.16 14.01L91.71 19.45M48.78 34.8L48.78 54.08M111 34.8L111 54.08M79.2 61.22L79.2 97.34Q79.2 101 69.52 99.38M61.91 72.18Q58.46 83.95 48.78 92.47M97.17 72.18Q105.47 85.17 111 91.66",
      "M7.5 3.08Q22.82 2.43 38.13 3.08M7.5 41.84Q22.31 41.19 37.12 41.84M49.77 8.58Q78.39 7.93 107.01 8.58M47.28 35.4Q78.39 34.75 109.5 35.4M47.28 53.03Q78.39 52.38 109.5 53.03M48.1 44.03Q78.39 43.38 108.68 44.03M22.98 3.08L22.98 86.72M7.5 94.88L40.82 74.48M79.01 -1Q72.17 24.56 47.28 29.03M79.01 8.58Q86.48 24.88 108.88 29.03M54.75 14.33L67.19 19.13M102.66 14.01L90.21 19.45M47.28 34.8L47.28 54.08M109.5 34.8L109.5 54.08M77.7 61.22L77.7 97.34Q77.7 101 68.02 99.38M60.41 72.18Q56.96 83.95 47.28 92.47M95.67 72.18Q103.97 85.17 109.5 91.66",
      "g1x29849",
    ],
    [
      0,
      "d",
      "M9 3.08Q24.32 2.43 39.63 3.08M9 41.84Q23.81 41.19 38.62 41.84M52.51 10.93Q63.87 10.28 75.22 10.93M48.78 25.13Q63.4 24.48 78.02 25.13M85.49 10.93Q96.84 10.28 108.2 10.93M81.76 25.13Q96.38 24.48 111 25.13M48.78 87.31Q79.89 86.66 111 87.31M48.78 69.82Q79.89 69.17 111 69.82M48.78 78.72Q79.89 78.07 111 78.72M24.48 3.08L24.48 86.72M9 94.88L42.32 74.48M53.45 4.11L49.09 18.88M63.4 -1L63.4 24.56M59.21 26.03L59.21 40.65Q59.21 51.39 50.54 54.08M66.73 26.03L66.73 49.9Q66.73 53.78 73.67 52.59L76.26 51.99L76.84 46.32M86.42 4.11L82.07 18.88M96.38 -1L96.38 24.56M92.19 26.03L92.19 40.65Q92.19 51.39 83.51 54.08M99.7 26.03L99.7 49.9Q99.7 53.78 106.64 52.59L109.24 51.99L109.82 46.32M48.78 89.46L48.78 61.22L111 61.22L111 89.46M71.1 92.25Q66.36 98.64 48.78 101M88.69 92.25Q93.42 98.64 111 101",
      "M6.96 1.2Q22.89 0.53 38.82 1.2M6.96 41.51Q22.36 40.84 37.76 41.51M52.21 9.37Q64.02 8.69 75.83 9.37M48.33 24.14Q63.54 23.46 78.74 24.14M86.51 9.37Q98.31 8.69 110.13 9.37M82.63 24.14Q97.84 23.46 113.04 24.14M48.33 88.8Q80.69 88.13 113.04 88.8M48.33 70.61Q80.69 69.94 113.04 70.61M48.33 79.87Q80.69 79.19 113.04 79.87M23.06 1.2L23.06 88.19M6.96 96.68L41.61 75.46M53.19 2.27L48.65 17.64M63.54 -3.04L63.54 23.54M59.18 25.07L59.18 40.28Q59.18 51.45 50.16 54.24M67 25.07L67 49.9Q67 53.93 74.22 52.69L76.91 52.07L77.51 46.17M87.48 2.27L82.95 17.64M97.84 -3.04L97.84 23.54M93.48 25.07L93.48 40.28Q93.48 51.45 84.45 54.24M101.29 25.07L101.29 49.9Q101.29 53.93 108.51 52.69L111.21 52.07L111.81 46.17M48.33 91.04L48.33 61.67L113.04 61.67L113.04 91.04M71.54 93.94Q66.61 100.59 48.33 103.04M89.84 93.94Q94.76 100.59 113.04 103.04",
      "g1x29914",
    ],
    [
      0,
      "d",
      "M9 47.96Q60 47.31 111 47.96M36.54 -1L36.54 101M83.46 -1L83.46 101",
      "M9 46.46Q60 45.81 111 46.46M36.54 -2.5L36.54 99.5M83.46 -2.5L83.46 99.5",
      "g1x33401",
    ],
    [
      0,
      "d",
      "M9 54.08Q27.36 53.43 45.72 54.08M55.98 37.04Q81.37 36.39 106.77 37.04M64.31 71.88Q81.58 71.23 98.84 71.88M54.88 101Q81.38 100.35 107.87 101M26.63 -1L22.59 12.26M9 98.96Q14.51 84.68 14.51 54.08L14.51 13.28L40.21 13.28L40.21 97.94L32.87 97.94M23.32 22.46L30.66 42.86M23.32 62.24L30.66 82.64M55.7 2.73L77.56 2.73Q71.13 32.58 51.84 42.84M51.84 11.13L60.2 23.25M83.35 -1Q92.99 38.17 111 41.9M97.5 1.79L88.5 13.92M108.43 12.99L98.14 23.25M64.31 73.8L64.31 48.53L98.84 48.53L98.84 73.8M68.12 77.47L74.75 95.12M94.08 77.47L87.45 99.52",
      "M7.5 54.08Q25.86 53.43 44.22 54.08M54.48 37.04Q79.87 36.39 105.27 37.04M62.81 71.88Q80.08 71.23 97.34 71.88M53.38 101Q79.88 100.35 106.37 101M25.13 -1L21.09 12.26M7.5 98.96Q13.01 84.68 13.01 54.08L13.01 13.28L38.71 13.28L38.71 97.94L31.37 97.94M21.82 22.46L29.16 42.86M21.82 62.24L29.16 82.64M54.2 2.73L76.06 2.73Q69.63 32.58 50.34 42.84M50.34 11.13L58.7 23.25M81.85 -1Q91.49 38.17 109.5 41.9M96 1.79L87 13.92M106.93 12.99L96.64 23.25M62.81 73.8L62.81 48.53L97.34 48.53L97.34 73.8M66.62 77.47L73.25 95.12M92.58 77.47L85.95 99.52",
      "g1x33376",
    ],
    [
      0,
      "d",
      "M9 65.91Q30.93 65.26 52.86 65.91M9 21.04Q30.93 20.39 52.86 21.04M9 43.87Q30.93 43.22 52.86 43.87M77.71 73.98Q94.35 73.33 111 73.98M81.96 79.38Q94.35 78.73 106.75 79.38M81.96 84.45Q94.35 83.8 106.75 84.45M80.95 100.09Q94.33 99.44 107.71 100.09M9 71.42L9 -1L52.86 -1L52.86 71.42M24.73 78.56Q21.4 94.95 9 101M37.13 78.56Q40.46 94.95 52.86 101M74.27 -1L58.98 24.72M69.03 7.75L98.74 7.75L85.64 25.25M110.51 27.03L68.01 27.03L68.01 57.98Q68.01 85.9 61.58 101M87.36 40.82Q87.7 57.74 78.37 62.77M97.68 40.82L97.68 59.34Q97.68 62.77 101.01 62.77L107 62.77Q110 63 110.33 54.77M91.17 67.9L96.83 71.95M80.95 101L80.95 89.07L107.71 89.07L107.71 101",
      "M9 67.41Q30.93 66.76 52.86 67.41M9 22.54Q30.93 21.89 52.86 22.54M9 45.37Q30.93 44.72 52.86 45.37M77.71 75.48Q94.35 74.83 111 75.48M81.96 80.88Q94.35 80.23 106.75 80.88M81.96 85.95Q94.35 85.3 106.75 85.95M80.95 101.59Q94.33 100.94 107.71 101.59M9 72.92L9 0.5L52.86 0.5L52.86 72.92M24.73 80.06Q21.4 96.45 9 102.5M37.13 80.06Q40.46 96.45 52.86 102.5M74.27 0.5L58.98 26.22M69.03 9.25L98.74 9.25L85.64 26.75M110.51 28.53L68.01 28.53L68.01 59.48Q68.01 87.4 61.58 102.5M87.36 42.32Q87.7 59.24 78.37 64.27M97.68 42.32L97.68 60.84Q97.68 64.27 101.01 64.27L107 64.27Q110 64.5 110.33 56.27M91.17 69.4L96.83 73.45M80.95 102.5L80.95 90.57L107.71 90.57L107.71 102.5",
      "g1x36109",
    ],
    [
      0,
      "d",
      "M9 67.85Q60 67.2 111 67.85M60 -1Q42.66 16.14 9 26.99M60 -1Q73.26 14.71 111 26.99",
      "M5.94 67.85Q60 67.2 114.06 67.85M60 -1Q41.62 16.14 5.94 26.99M60 -1Q74.06 14.71 114.06 26.99",
      "g1x20156",
    ],
    [
      0,
      "d",
      "M9 67.85Q60 67.2 111 67.85M60 -1Q42.66 16.14 9 26.99M60 -1Q73.26 14.71 111 26.99M60 34.7L60 101",
      "M4.92 69.28Q60 68.58 115.08 69.28M60 -5.08Q41.27 13.43 4.92 25.15M60 -5.08Q74.32 11.89 115.08 25.15M60 33.48L60 105.08",
      "g1x20176",
    ],
    [
      0,
      "d",
      "M9 93.23Q24.3 92.58 39.6 93.23M47.68 10.42Q61.06 9.77 74.44 10.42M45.72 41.84Q61.06 41.19 76.4 41.84M51.03 63.8Q62.73 63.15 74.44 63.8M51.03 81.24Q62.73 80.59 74.44 81.24M84.24 12.26Q94.35 11.61 104.47 12.26M84.24 57.14Q95.66 56.49 107.08 57.14M84.24 69.38Q95.66 68.73 107.08 69.38M84.24 81.62Q95.66 80.97 107.08 81.62M9 101L9 -1L39.6 -1L39.6 101M58.78 -1L62.04 8.52M52.9 15.66L57.47 36.13M69.87 15.66L63.67 41.36M51.03 46.94L74.44 46.94L74.44 98.67L69.58 98.67M51.03 46.94L51.03 80.66Q51.03 96.35 47.68 101M84.24 -1L84.24 16.34L108.39 16.34M84.24 16.34L84.24 29.6L103.82 29.6L103.82 44.9L84.24 44.9L84.24 93.86Q84.89 98.96 93.37 98.96L109.04 98.96L111 89.78",
      "M9 94.73Q24.3 94.08 39.6 94.73M47.68 11.92Q61.06 11.27 74.44 11.92M45.72 43.34Q61.06 42.69 76.4 43.34M51.03 65.3Q62.73 64.65 74.44 65.3M51.03 82.74Q62.73 82.09 74.44 82.74M84.24 13.76Q94.35 13.11 104.47 13.76M84.24 58.64Q95.66 57.99 107.08 58.64M84.24 70.88Q95.66 70.23 107.08 70.88M84.24 83.12Q95.66 82.47 107.08 83.12M9 102.5L9 0.5L39.6 0.5L39.6 102.5M58.78 0.5L62.04 10.02M52.9 17.16L57.47 37.63M69.87 17.16L63.67 42.86M51.03 48.44L74.44 48.44L74.44 100.17L69.58 100.17M51.03 48.44L51.03 82.16Q51.03 97.85 47.68 102.5M84.24 0.5L84.24 17.84L108.39 17.84M84.24 17.84L84.24 31.1L103.82 31.1L103.82 46.4L84.24 46.4L84.24 95.36Q84.89 100.46 93.37 100.46L109.04 100.46L111 91.28",
      "g1x22184",
    ],
    [
      0,
      "d",
      "M9 93.23Q30.93 92.58 52.86 93.23M9 30.04Q30.93 29.39 52.86 30.04M9 62.19Q30.93 61.54 52.86 62.19M61.06 8.58Q84.99 7.93 108.92 8.58M58.98 35.4Q84.99 34.75 111 35.4M58.98 53.03Q84.99 52.38 111 53.03M59.66 44.03Q84.99 43.38 110.32 44.03M9 101L9 -1L52.86 -1L52.86 101M85.51 -1Q79.79 24.56 58.98 29.03M85.51 8.58Q91.75 24.88 110.48 29.03M65.22 14.33L75.63 19.13M105.28 14.01L94.87 19.45M58.98 34.8L58.98 54.08M111 34.8L111 54.08M84.41 61.22L84.41 97.34Q84.41 101 76.32 99.38M69.96 72.18Q67.07 83.95 58.98 92.47M99.44 72.18Q106.38 85.17 111 91.66",
      "M7.5 93.23Q29.43 92.58 51.36 93.23M7.5 30.04Q29.43 29.39 51.36 30.04M7.5 62.19Q29.43 61.54 51.36 62.19M59.56 8.58Q83.49 7.93 107.42 8.58M57.48 35.4Q83.49 34.75 109.5 35.4M57.48 53.03Q83.49 52.38 109.5 53.03M58.16 44.03Q83.49 43.38 108.82 44.03M7.5 101L7.5 -1L51.36 -1L51.36 101M84.01 -1Q78.29 24.56 57.48 29.03M84.01 8.58Q90.25 24.88 108.98 29.03M63.72 14.33L74.13 19.13M103.78 14.01L93.37 19.45M57.48 34.8L57.48 54.08M109.5 34.8L109.5 54.08M82.91 61.22L82.91 97.34Q82.91 101 74.82 99.38M68.46 72.18Q65.57 83.95 57.48 92.47M97.94 72.18Q104.88 85.17 109.5 91.66",
      "g1x30637",
    ],
    [
      0,
      "d",
      "M9 93.23Q30.93 92.58 52.86 93.23M9 30.04Q30.93 29.39 52.86 30.04M9 62.19Q30.93 61.54 52.86 62.19M77.71 73.98Q94.35 73.33 111 73.98M81.96 79.38Q94.35 78.73 106.75 79.38M81.96 84.45Q94.35 83.8 106.75 84.45M80.95 100.09Q94.33 99.44 107.71 100.09M9 101L9 -1L52.86 -1L52.86 101M74.27 -1L58.98 24.72M69.03 7.75L98.74 7.75L85.64 25.25M110.51 27.03L68.01 27.03L68.01 57.98Q68.01 85.9 61.58 101M87.36 40.82Q87.7 57.74 78.37 62.77M97.68 40.82L97.68 59.34Q97.68 62.77 101.01 62.77L107 62.77Q110 63 110.33 54.77M91.17 67.9L96.83 71.95M80.95 101L80.95 89.07L107.71 89.07L107.71 101",
      "M10.5 93.23Q32.43 92.58 54.36 93.23M10.5 30.04Q32.43 29.39 54.36 30.04M10.5 62.19Q32.43 61.54 54.36 62.19M79.21 73.98Q95.85 73.33 112.5 73.98M83.46 79.38Q95.85 78.73 108.25 79.38M83.46 84.45Q95.85 83.8 108.25 84.45M82.45 100.09Q95.83 99.44 109.21 100.09M10.5 101L10.5 -1L54.36 -1L54.36 101M75.77 -1L60.48 24.72M70.53 7.75L100.24 7.75L87.14 25.25M112.01 27.03L69.51 27.03L69.51 57.98Q69.51 85.9 63.08 101M88.86 40.82Q89.2 57.74 79.87 62.77M99.18 40.82L99.18 59.34Q99.18 62.77 102.51 62.77L108.5 62.77Q111.5 63 111.83 54.77M92.67 67.9L98.33 71.95M82.45 101L82.45 89.07L109.21 89.07L109.21 101",
      "g1x30651",
    ],
    [
      0,
      "d",
      "M9 98.51Q30.93 97.86 52.86 98.51M60.54 10.42Q71.2 9.77 81.87 10.42M58.98 41.84Q71.2 41.19 83.43 41.84M63.21 63.8Q72.54 63.15 81.87 63.8M63.21 81.24Q72.54 80.59 81.87 81.24M89.67 12.26Q97.73 11.61 105.8 12.26M89.67 57.14Q98.78 56.49 107.88 57.14M89.67 69.38Q98.78 68.73 107.88 69.38M89.67 81.62Q98.78 80.97 107.88 81.62M24.73 -1Q21.4 16.88 9 23.48M37.13 -1Q40.46 16.88 52.86 23.48M30.93 29.6Q23.47 49.18 9 61.59M30.93 29.6Q36.63 47.55 52.86 61.59M9 101L9 68.36L52.86 68.36L52.86 101M69.38 -1L71.98 8.52M64.7 15.66L68.34 36.13M78.23 15.66L73.28 41.36M63.21 46.94L81.87 46.94L81.87 98.67L77.99 98.67M63.21 46.94L63.21 80.66Q63.21 96.35 60.54 101M89.67 -1L89.67 16.34L108.92 16.34M89.67 16.34L89.67 29.6L105.28 29.6L105.28 44.9L89.67 44.9L89.67 93.86Q90.19 98.96 96.95 98.96L109.44 98.96L111 89.78",
      "M2.88 104.33Q27.44 103.6 52 104.33M60.6 5.67Q72.54 4.94 84.49 5.67M58.86 40.86Q72.54 40.13 86.24 40.86M63.6 65.46Q74.04 64.73 84.49 65.46M63.6 84.99Q74.04 84.26 84.49 84.99M93.23 7.73Q102.26 7 111.3 7.73M93.23 58Q103.43 57.27 113.63 58M93.23 71.71Q103.43 70.98 113.63 71.71M93.23 85.41Q103.43 84.69 113.63 85.41M20.5 -7.12Q16.77 12.91 2.88 20.3M34.39 -7.12Q38.12 12.91 52 20.3M27.44 27.15Q19.09 49.08 2.88 62.98M27.44 27.15Q33.83 47.26 52 62.98M2.88 107.12L2.88 70.56L52 70.56L52 107.12M70.51 -7.12L73.42 3.54M65.26 11.54L69.34 34.47M80.42 11.54L74.87 40.32M63.6 46.57L84.49 46.57L84.49 104.51L80.15 104.51M63.6 46.57L63.6 84.34Q63.6 101.91 60.6 107.12M93.23 -7.12L93.23 12.3L114.79 12.3M93.23 12.3L93.23 27.15L110.71 27.15L110.71 44.29L93.23 44.29L93.23 99.12Q93.81 104.84 101.38 104.84L115.37 104.84L117.12 94.55",
      "g1x35909",
    ],
    [
      0,
      "d",
      "M9.24 102.92L9.24 1.4L109.68 1.4L105.36 102.92",
      "M9.24 101.42L9.24 -0.1L109.68 -0.1L105.36 101.42",
      "g4x20886",
    ],
    [
      0,
      "d",
      "M9.24 104L9.24 -0.76L110.76 -0.76L110.76 100.76L91.32 100.76",
      "M7.74 104L7.74 -0.76L109.26 -0.76L109.26 100.76L89.82 100.76",
      "g4x20866",
    ],
    [
      0,
      "d",
      "M9.24 19.76L49.2 19.76M9.24 40.28L49.2 40.28M70.8 19.76L110.76 19.76M70.8 40.28L110.76 40.28M26.52 55.66L94.56 55.66M33.32 81.06L87.76 81.06",
      "M9.24 21.26L49.2 21.26M9.24 41.78L49.2 41.78M70.8 21.26L110.76 21.26M70.8 41.78L110.76 41.78M26.52 57.16L94.56 57.16M33.32 82.56L87.76 82.56",
      "g4x38348",
    ],
    [
      0,
      "d",
      "M9.48 18.19Q32.97 17.54 56.46 18.19M9 73.15Q32.97 72.5 56.94 73.15M63.06 1.04Q87.03 0.39 111 1.04M70.73 39.8Q87.03 39.15 103.33 39.8M70.73 58.16Q87.03 57.51 103.33 58.16M70.73 77.54Q87.03 76.89 103.33 77.54M30.09 -1L35.85 16.25M21.94 25.52L9 58.16M21.94 33.68L29.61 54.57M43.04 25.52L33.45 58.16M43.04 33.35L56.46 54.24M32.97 58.16L32.97 101M88.95 2.06L84.15 21.44M70.73 78.56L70.73 21.44L103.33 21.44L103.33 78.56M79.84 78.56L64.5 101M94.22 78.56L109.56 101",
      "M7.98 18.19Q31.47 17.54 54.96 18.19M7.5 73.15Q31.47 72.5 55.44 73.15M61.56 1.04Q85.53 0.39 109.5 1.04M69.23 39.8Q85.53 39.15 101.83 39.8M69.23 58.16Q85.53 57.51 101.83 58.16M69.23 77.54Q85.53 76.89 101.83 77.54M28.59 -1L34.35 16.25M20.44 25.52L7.5 58.16M20.44 33.68L28.11 54.57M41.54 25.52L31.95 58.16M41.54 33.35L54.96 54.24M31.47 58.16L31.47 101M87.45 2.06L82.65 21.44M69.23 78.56L69.23 21.44L101.83 21.44L101.83 78.56M78.34 78.56L63 101M92.72 78.56L108.06 101",
      "g1x38983",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M75.66 -1L82.73 7.98M48.67 21.22L48.67 8.87L109.07 8.87L105.86 20.32M52.52 28.58L52.52 90.14Q52.52 98.1 59.59 98.1L100.72 98.1Q108.43 98.1 108.43 80M105.86 37.27L52.52 69.14",
      "M9.63 25.04Q21.17 24.39 32.72 25.04M22.28 -2.5L22.28 93.38Q22.28 100.52 15.01 96.44M9 63.8L34.61 45.44M75.66 -2.5L82.73 6.48M48.67 19.72L48.67 7.37L109.07 7.37L105.86 18.82M52.52 27.08L52.52 88.64Q52.52 96.6 59.59 96.6L100.72 96.6Q108.43 96.6 108.43 78.5M105.86 35.77L52.52 67.64",
      "g1x25301",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M48.67 10.42Q61.84 9.77 75.01 10.42M46.74 41.84Q61.84 41.19 76.94 41.84M51.96 63.8Q63.49 63.15 75.01 63.8M51.96 81.24Q63.49 80.59 75.01 81.24M84.65 12.26Q94.61 11.61 104.57 12.26M84.65 57.14Q95.9 56.49 107.14 57.14M84.65 69.38Q95.9 68.73 107.14 69.38M84.65 81.62Q95.9 80.97 107.14 81.62M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M59.59 -1L62.8 8.52M53.81 15.66L58.31 36.13M70.52 15.66L64.41 41.36M51.96 46.94L75.01 46.94L75.01 98.67L70.22 98.67M51.96 46.94L51.96 80.66Q51.96 96.35 48.67 101M84.65 -1L84.65 16.34L108.43 16.34M84.65 16.34L84.65 29.6L103.93 29.6L103.93 44.9L84.65 44.9L84.65 93.86Q85.3 98.96 93.65 98.96L109.07 98.96L111 89.78",
      "M9.63 28.04Q21.17 27.39 32.72 28.04M48.67 11.92Q61.84 11.27 75.01 11.92M46.74 43.34Q61.84 42.69 76.94 43.34M51.96 65.3Q63.49 64.65 75.01 65.3M51.96 82.74Q63.49 82.09 75.01 82.74M84.65 13.76Q94.61 13.11 104.57 13.76M84.65 58.64Q95.9 57.99 107.14 58.64M84.65 70.88Q95.9 70.23 107.14 70.88M84.65 83.12Q95.9 82.47 107.14 83.12M22.28 0.5L22.28 96.38Q22.28 103.52 15.01 99.44M9 66.8L34.61 48.44M59.59 0.5L62.8 10.02M53.81 17.16L58.31 37.63M70.52 17.16L64.41 42.86M51.96 48.44L75.01 48.44L75.01 100.17L70.22 100.17M51.96 48.44L51.96 82.16Q51.96 97.85 48.67 102.5M84.65 0.5L84.65 17.84L108.43 17.84M84.65 17.84L84.65 31.1L103.93 31.1L103.93 46.4L84.65 46.4L84.65 95.36Q85.3 100.46 93.65 100.46L109.07 100.46L111 91.28",
      "g1x25871",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M50.6 10.93Q62.32 10.28 74.05 10.93M46.74 25.13Q61.84 24.48 76.94 25.13M84.65 10.93Q96.38 10.28 108.11 10.93M80.8 25.13Q95.9 24.48 111 25.13M46.74 87.31Q78.87 86.66 111 87.31M46.74 69.82Q78.87 69.17 111 69.82M46.74 78.72Q78.87 78.07 111 78.72M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M51.56 4.11L47.06 18.88M61.84 -1L61.84 24.56M57.51 26.03L57.51 40.65Q57.51 51.39 48.55 54.08M65.27 26.03L65.27 49.9Q65.27 53.78 72.44 52.59L75.12 51.99L75.72 46.32M85.62 4.11L81.12 18.88M95.9 -1L95.9 24.56M91.57 26.03L91.57 40.65Q91.57 51.39 82.61 54.08M99.33 26.03L99.33 49.9Q99.33 53.78 106.5 52.59L109.18 51.99L109.78 46.32M46.74 89.46L46.74 61.22L111 61.22L111 89.46M69.79 92.25Q64.9 98.64 46.74 101M87.95 92.25Q92.84 98.64 111 101",
      "M8.13 26.54Q19.67 25.89 31.22 26.54M49.1 10.93Q60.82 10.28 72.55 10.93M45.24 25.13Q60.34 24.48 75.44 25.13M83.15 10.93Q94.88 10.28 106.61 10.93M79.3 25.13Q94.4 24.48 109.5 25.13M45.24 87.31Q77.37 86.66 109.5 87.31M45.24 69.82Q77.37 69.17 109.5 69.82M45.24 78.72Q77.37 78.07 109.5 78.72M20.78 -1L20.78 94.88Q20.78 102.02 13.51 97.94M7.5 65.3L33.11 46.94M50.06 4.11L45.56 18.88M60.34 -1L60.34 24.56M56.01 26.03L56.01 40.65Q56.01 51.39 47.05 54.08M63.77 26.03L63.77 49.9Q63.77 53.78 70.94 52.59L73.62 51.99L74.22 46.32M84.12 4.11L79.62 18.88M94.4 -1L94.4 24.56M90.07 26.03L90.07 40.65Q90.07 51.39 81.11 54.08M97.83 26.03L97.83 49.9Q97.83 53.78 105 52.59L107.68 51.99L108.28 46.32M45.24 89.46L45.24 61.22L109.5 61.22L109.5 89.46M68.29 92.25Q63.4 98.64 45.24 101M86.45 92.25Q91.34 98.64 109.5 101",
      "g1x25890",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M51.52 4.59Q78.87 3.94 106.21 4.59M46.74 17.18Q78.87 16.53 111 17.18M48.22 31.2Q56.7 30.55 65.18 31.2M46.74 54.08Q56.7 53.43 66.66 54.08M73.53 31.2Q90.76 30.55 107.98 31.2M70.52 54.08Q90.76 53.43 111 54.08M46.74 73.15Q78.87 72.5 111 73.15M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M78.87 -1L78.87 16.98M56.7 21.03L56.7 53.72M90.76 21.03L90.76 53.72M65.38 87.87Q66.02 97.59 48.03 100.47M85.3 87.87L85.3 98.51Q85.3 100.47 91.72 100.47L103.29 100.47Q109.07 100.61 109.71 95.88",
      "M8.13 26.54Q19.67 25.89 31.22 26.54M50.02 4.59Q77.37 3.94 104.71 4.59M45.24 17.18Q77.37 16.53 109.5 17.18M46.72 31.2Q55.2 30.55 63.68 31.2M45.24 54.08Q55.2 53.43 65.16 54.08M72.03 31.2Q89.26 30.55 106.48 31.2M69.02 54.08Q89.26 53.43 109.5 54.08M45.24 73.15Q77.37 72.5 109.5 73.15M20.78 -1L20.78 94.88Q20.78 102.02 13.51 97.94M7.5 65.3L33.11 46.94M77.37 -1L77.37 16.98M55.2 21.03L55.2 53.72M89.26 21.03L89.26 53.72M63.88 87.87Q64.52 97.59 46.53 100.47M83.8 87.87L83.8 98.51Q83.8 100.47 90.22 100.47L101.79 100.47Q107.57 100.61 108.21 95.88",
      "g1x25747",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M51.87 10.02Q63.96 9.37 76.04 10.02M51.57 23.24Q63.35 22.59 75.13 23.24M51.57 35.9Q63.35 35.25 75.13 35.9M51.57 49.67Q64.11 49.02 76.64 49.67M85.93 10.02Q98.01 9.37 110.09 10.02M85.63 23.24Q97.41 22.59 109.19 23.24M85.63 35.9Q97.41 35.25 109.19 35.9M85.63 49.67Q98.16 49.02 110.7 49.67M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M54.89 -1L46.74 20.48M51.57 10.02L51.57 54.08M61.84 -1L65.47 7.81M63.96 10.02L63.96 49.67M88.95 -1L80.8 20.48M85.63 10.02L85.63 54.08M95.9 -1L99.52 7.81M98.01 10.02L98.01 49.67M51.88 63.21L100.08 63.21Q91.08 89.07 46.74 100.6M56.38 69.97Q69.87 89.86 111 100.2",
      "M9.63 25.13Q21.17 24.44 32.72 25.13M51.87 7.62Q63.96 6.93 76.04 7.62M51.57 21.63Q63.35 20.95 75.13 21.63M51.57 35.05Q63.35 34.36 75.13 35.05M51.57 49.65Q64.11 48.96 76.64 49.65M85.93 7.62Q98.01 6.93 110.09 7.62M85.63 21.63Q97.41 20.95 109.19 21.63M85.63 35.05Q97.41 34.36 109.19 35.05M85.63 49.65Q98.16 48.96 110.7 49.65M22.28 -4.06L22.28 97.57Q22.28 105.14 15.01 100.82M9 66.22L34.61 46.76M54.89 -4.06L46.74 18.71M51.57 7.62L51.57 54.32M61.84 -4.06L65.47 5.28M63.96 7.62L63.96 49.65M88.95 -4.06L80.8 18.71M85.63 7.62L85.63 54.32M95.9 -4.06L99.52 5.28M98.01 7.62L98.01 49.65M51.88 64L100.08 64Q91.08 91.41 46.74 103.64M56.38 71.17Q69.87 92.25 111 103.21",
      "g1x14963",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M53.81 38.05Q81.76 37.4 109.71 38.05M46.74 97.94Q78.87 97.29 111 97.94M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M105.86 -1Q84.01 8.76 53.81 9.65L53.81 84.19L80.16 70.88M79.51 6.99Q81.44 65.56 103.93 84.19Q109.07 87.74 109.71 68.22",
      "M9.63 28.04Q21.17 27.39 32.72 28.04M53.81 39.55Q81.76 38.9 109.71 39.55M46.74 99.44Q78.87 98.79 111 99.44M22.28 0.5L22.28 96.38Q22.28 103.52 15.01 99.44M9 66.8L34.61 48.44M105.86 0.5Q84.01 10.26 53.81 11.15L53.81 85.69L80.16 72.38M79.51 8.49Q81.44 67.06 103.93 85.69Q109.07 89.24 109.71 69.72",
      "g1x25269",
    ],
    [
      0,
      "d",
      "M9.63 26.54Q21.17 25.89 32.72 26.54M74.37 11.24Q89.15 10.59 103.93 11.24M61.52 71.98Q86.26 71.33 111 71.98M61.52 89.08Q86.26 88.43 111 89.08M61.52 80.35Q86.26 79.7 111 80.35M22.28 -1L22.28 94.88Q22.28 102.02 15.01 97.94M9 65.3L34.61 46.94M74.37 -1L74.37 25.52M46.74 101Q54.45 78.56 54.45 25.52L109.71 25.52L104.57 43.88M61.52 52.04L98.15 40.82M76.3 31.64L76.3 59.18Q76.3 66.32 85.94 66.32L101.36 66.32L105.22 53.06M61.52 71.42L61.52 90.06M111 71.42L111 90.06M86.26 71.98L86.26 89.08M67.95 95.23Q67.95 98.69 61.52 99.4M77.35 93.81L77.35 99.23Q77.35 100.65 83.29 100.65L95.17 100.65Q101.1 100.65 101.1 98.34M83.29 92.13L93.68 94.43M100.11 94.61L111 97.98",
      "M8.13 26.54Q19.67 25.89 31.22 26.54M72.87 11.24Q87.65 10.59 102.43 11.24M60.02 71.98Q84.76 71.33 109.5 71.98M60.02 89.08Q84.76 88.43 109.5 89.08M60.02 80.35Q84.76 79.7 109.5 80.35M20.78 -1L20.78 94.88Q20.78 102.02 13.51 97.94M7.5 65.3L33.11 46.94M72.87 -1L72.87 25.52M45.24 101Q52.95 78.56 52.95 25.52L108.21 25.52L103.07 43.88M60.02 52.04L96.65 40.82M74.8 31.64L74.8 59.18Q74.8 66.32 84.44 66.32L99.86 66.32L103.72 53.06M60.02 71.42L60.02 90.06M109.5 71.42L109.5 90.06M84.76 71.98L84.76 89.08M66.45 95.23Q66.45 98.69 60.02 99.4M75.85 93.81L75.85 99.23Q75.85 100.65 81.79 100.65L93.67 100.65Q99.6 100.65 99.6 98.34M81.79 92.13L92.18 94.43M98.61 94.61L109.5 97.98",
      "g1x25860",
    ],
    [
      0,
      "d",
      "M9.71 101.45L9.71 2.75L109.22 2.75L104.94 101.45",
      "M8.21 101.45L8.21 2.75L107.72 2.75L103.44 101.45",
      "g2x20886",
    ],
    [
      0,
      "d",
      "M9.71 102.5L9.71 0.65L110.29 0.65L110.29 99.35L91.03 99.35",
      "M6.69 102.5L6.69 0.65L113.31 0.65L113.31 99.35L92.89 99.35",
      "g2x20866",
    ],
    [
      0,
      "d",
      "M9.92 30.19L37.62 30.19M23.77 -1.5L23.77 100.37M7.5 101.5L40.05 101.5M50.98 11.89L107.87 11.89M62.89 -1.5L62.89 53.09M95.96 -1.5L95.96 53.09M62.89 25.28L95.96 25.28M62.89 38.67L95.96 38.67M46.35 53.09L112.5 53.09M56.93 53.09L56.93 96.35L110.52 96.35M74.79 55.15Q74.13 72.66 62.89 82.96M88.69 54.12L88.69 77.81L104.56 77.81L108.53 65.45",
      "M9.92 28.69L37.62 28.69M23.77 -3L23.77 98.87M7.5 100L40.05 100M50.98 10.39L107.87 10.39M62.89 -3L62.89 51.59M95.96 -3L95.96 51.59M62.89 23.78L95.96 23.78M62.89 37.17L95.96 37.17M46.35 51.59L112.5 51.59M56.93 51.59L56.93 94.85L110.52 94.85M74.79 53.65Q74.13 71.16 62.89 81.46M88.69 52.62L88.69 76.31L104.56 76.31L108.53 63.95",
      "g0x22570",
    ],
    [
      0,
      "d",
      "M9.92 30.19L37.62 30.19M23.77 -1.5L23.77 100.37M7.5 101.5L40.05 101.5M74.5 -1.5L74.5 45.88M74.5 16.6L105.46 16.6M46.35 45.88L112.5 45.88M46.35 53.09L112.5 53.09M75.91 53.09L75.91 101.5M75.91 66.77L102.65 80.98",
      "M9.92 31.69L37.62 31.69M23.77 0L23.77 101.87M7.5 103L40.05 103M74.5 0L74.5 47.38M74.5 18.1L105.46 18.1M46.35 47.38L112.5 47.38M46.35 54.59L112.5 54.59M75.91 54.59L75.91 103M75.91 68.27L102.65 82.48",
      "g0x22448",
    ],
    [
      0,
      "d",
      "M9.92 30.19L37.62 30.19M23.77 -1.5L23.77 100.37M7.5 101.5L40.05 101.5M76.12 -1.5L83.39 7.56M48.33 20.93L48.33 8.47L110.52 8.47L107.21 20.03M60.02 28.37Q55.82 51.77 46.7 64.2M56.87 43L79.31 43Q71.94 86.87 50.91 100.04M54.41 57.62L66.33 76.64M87.28 30.56L110.06 30.56L110.06 64.2L102.47 64.2M87.28 30.56L87.28 91.26Q87.28 98.57 92.16 98.57L108.7 98.57L111.69 82.49",
      "M7.92 29.4L36.72 29.4M22.32 -3.56L22.32 102.38M5.4 103.56L39.25 103.56M76.76 -3.56L84.33 5.86M47.86 19.77L47.86 6.81L112.54 6.81L109.1 18.83M60.02 27.5Q55.65 51.84 46.17 64.77M56.74 42.72L80.08 42.72Q72.42 88.34 50.55 102.04M54.19 57.92L66.58 77.71M88.37 29.78L112.06 29.78L112.06 64.77L104.17 64.77M88.37 29.78L88.37 92.91Q88.37 100.51 93.45 100.51L110.65 100.51L113.76 83.79",
      "g0x22502",
    ],
    [
      0,
      "d",
      "M92.55 0.56Q68.4 13.95 82.05 36.61",
      "M95.15 -3.4Q69.07 11.07 83.81 35.54",
      "g0x8216",
    ],
    [
      0,
      "d",
      "M93 25.18L84 34.64Q74 24.32 57 24.32C34 24.32 21 37.22 21 57C21 77.64 34 89.68 56 89.68Q70 89.68 81 83.66L81 65.6L56 65.6L56 54.42L95 54.42L95 89.68Q78 101.72 56 101.72C25 101.72 6 83.66 6 57C6 31.2 25 12.28 56 12.28Q80 12.28 93 25.18Z",
      "M93 28.17L84 37.25Q74 27.35 57 27.35C34 27.35 21 39.73 21 58.72C21 78.53 34 90.09 56 90.09Q70 90.09 81 84.31L81 66.98L56 66.98L56 56.24L95 56.24L95 90.09Q78 101.65 56 101.65C25 101.65 6 84.31 6 58.72C6 33.95 25 15.79 56 15.79Q80 15.79 93 28.17Z",
      "g0x288 g0x486",
    ],
    [
      0,
      "d",
      "M93 25.18L84 34.64Q74 24.32 57 24.32C34 24.32 21 37.22 21 57C21 77.64 34 89.68 56 89.68Q70 89.68 81 83.66L81 65.6L56 65.6L56 54.42L95 54.42L95 89.68Q78 101.72 56 101.72C25 101.72 6 83.66 6 57C6 31.2 25 12.28 56 12.28Q80 12.28 93 25.18Z",
      "M93 30.42L84 39.22Q74 29.62 57 29.62C34 29.62 21 41.61 21 60.01C21 79.21 34 90.4 56 90.4Q70 90.4 81 84.8L81 68.01L56 68.01L56 57.61L95 57.61L95 90.4Q78 101.6 56 101.6C25 101.6 6 84.8 6 60.01C6 36.02 25 18.42 56 18.42Q80 18.42 93 30.42Z",
      "g0x7712",
    ],
    [0, "stroke-width", "10", "12", "g0x24037"],
    [0, "stroke-width", "10.15", "12", "g4x24049"],
    [0, "stroke-width", "10.35", "12", "g1x65509"],
    [0, "stroke-width", "10.58", "12", "g2x8217"],
    [0, "stroke-width", "2.3", "8", "g2x16343"],
    [0, "stroke-width", "2.56", "8", "g2x15132"],
    [0, "stroke-width", "2.82", "8", "g2x15344"],
    [0, "stroke-width", "2.95", "8", "g2x144952 g2x162436"],
    [0, "stroke-width", "3.77", "11.5", "g1x40823"],
    [0, "stroke-width", "3.77", "9.5", "g1x37946"],
    [0, "stroke-width", "3.86", "8", "g2x22369"],
    [0, "stroke-width", "4.38", "9.5", "g2x24178"],
    [0, "stroke-width", "6.16", "8", "g4x167281"],
    [0, "stroke-width", "6.97", "8", "g0x65420"],
    [0, "stroke-width", "7.22", "9.5", "g1x23665"],
    [0, "stroke-width", "7.43", "9.5", "g1x20981"],
    [0, "stroke-width", "7.99", "11.5", "g0x20981"],
    [0, "stroke-width", "8.2", "11.5", "g0x20108"],
    [0, "stroke-width", "8.2", "12", "g0x21313"],
    [0, "stroke-width", "8.2", "9.5", "g0x19977"],
    [0, "stroke-width", "8.34", "12", "g3x24029"],
    [0, "stroke-width", "8.6", "12", "g3x21313"],
    [0, "stroke-width", "8.72", "9.5", "g2x20886"],
    [0, "stroke-width", "8.8", "10", "g0x12300"],
    [0, "stroke-width", "8.95", "12", "g4x25218"],
    [0, "stroke-width", "8.96", "10", "g2x12300"],
    [0, "stroke-width", "9", "10", "g1x12306"],
    [0, "stroke-width", "9", "12", "g1x12301"],
    [0, "stroke-width", "9.25", "12", "g4x35997"],
    [0, "stroke-width", "9.4", "10", "g3x12300"],
    [0, "stroke-width", "9.4", "12", "g3x9633"],
    [0, "stroke-width", "9.55", "12", "g4x21513"],
    [0, "stroke-width", "9.85", "12", "g4x21482"],
    [
      1,
      "d",
      "M10.32 104L10.32 2.48L109.68 2.48L109.68 104M43.8 2.48L43.8 96.44M76.2 2.48L76.2 96.44",
      "M7.34 104L7.34 2.48L112.66 2.48L112.66 104M42.83 2.48L42.83 96.44M77.17 2.48L77.17 96.44",
      "g4x32594",
    ],
    [
      1,
      "d",
      "M102.12 -4L17.88 4.56M57.84 1.93Q61.08 45.41 6 61.88M60 21.69Q77.28 48.05 114 61.88M6 104L6 69.44L114 69.44L114 104",
      "M100.62 -4L16.38 4.56M56.34 1.93Q59.58 45.41 4.5 61.88M58.5 21.69Q75.78 48.05 112.5 61.88M4.5 104L4.5 69.44L112.5 69.44L112.5 104",
      "g4x21585",
    ],
    [
      1,
      "d",
      "M11.36 80.36Q13.6 88.64 19.76 84.04C38.24 71.16 52.24 56.44 64.56 23.32L65.68 24.24Q53.92 68.4 18.64 96Q14.16 100.6 10.24 82.2Z",
      "M9.88 80.36Q12.26 88.64 18.79 84.04C38.37 71.16 53.21 56.44 66.27 23.32L67.46 24.24Q55 68.4 17.6 96Q12.85 100.6 8.69 82.2Z",
      "g2x65437",
    ],
    [
      1,
      "d",
      "M17.88 95.36L17.88 0.32L102.12 0.32L102.12 95.36M45.96 0.32L45.96 95.36M74.04 0.32L74.04 95.36",
      "M17.88 98.08L17.88 -2.66L102.12 -2.66L102.12 98.08M45.96 -2.66L45.96 98.08M74.04 -2.66L74.04 98.08",
      "g4x30399",
    ],
    [
      1,
      "d",
      "M19.47 -4Q16.02 39.2 6.63 59.72M14.46 31.64L14.46 104M60 -4L60 104M94.89 -4L84.87 13.39M90.51 3.95L109.3 3.95Q102.41 34.75 82.68 45.68M88.63 9.91Q96.77 36.24 114 45.18M98.34 53.24Q98.34 89.79 82.99 102.98M98.65 68.47Q103.35 92.33 113.69 102.48M103.98 53.24L110.24 61.87",
      "M19.47 -5.5Q16.02 37.7 6.63 58.22M14.46 30.14L14.46 102.5M60 -5.5L60 102.5M94.89 -5.5L84.87 11.89M90.51 2.45L109.3 2.45Q102.41 33.25 82.68 44.18M88.63 8.41Q96.77 34.74 114 43.68M98.34 51.74Q98.34 88.29 82.99 101.48M98.65 66.97Q103.35 90.83 113.69 100.98M103.98 51.74L110.24 60.37",
      "g4x20495",
    ],
    [
      1,
      "d",
      "M20.06 -4L20.06 97.52Q20.06 105.08 12.36 100.76M6 66.2L33.12 46.76M79.98 -4L79.98 104",
      "M20.06 -5.5L20.06 96.02Q20.06 103.58 12.36 99.26M6 64.7L33.12 45.26M79.98 -5.5L79.98 102.5",
      "g4x25179",
    ],
    [
      1,
      "d",
      "M20.07 89.36Q29.35 88.54 29.35 82.8L29.35 24.58Q29.35 17.2 20.07 20.48L20.07 18.02L35.53 7.36L36.42 7.36L36.42 82.8Q36.42 88.54 45.26 89.36L45.26 91L20.07 91Z",
      "M20.07 87.86Q29.35 87.04 29.35 81.3L29.35 23.08Q29.35 15.7 20.07 18.98L20.07 16.52L35.53 5.86L36.42 5.86L36.42 81.3Q36.42 87.04 45.26 87.86L45.26 89.5L20.07 89.5Z",
      "g2x9362",
    ],
    [
      1,
      "d",
      "M20.43 -2.5L20.43 96.2Q20.43 103.55 12.8 99.35M6.5 65.75L33.37 46.85M46.09 100.4Q54.18 83.6 54.18 21.65L109.46 21.65L105.41 39.5M80.47 -2.5L80.47 48.95M54.18 48.95L102.71 48.95Q93.28 84.65 55.53 102.5M63.62 50Q79.12 89.9 113.5 101.45",
      "M18.93 -2.5L18.93 96.2Q18.93 103.55 11.3 99.35M5 65.75L31.87 46.85M44.59 100.4Q52.68 83.6 52.68 21.65L107.96 21.65L103.91 39.5M78.97 -2.5L78.97 48.95M52.68 48.95L101.21 48.95Q91.78 84.65 54.03 102.5M62.12 50Q77.62 89.9 112 101.45",
      "g2x25259",
    ],
    [
      1,
      "d",
      "M27.21 80.64L27.21 78.14C38.41 61.26 47.55 48.75 47.55 34.36Q47.55 21.86 39.66 21.86Q33.02 21.86 29.28 33.74L28.04 32.49Q31.36 17.48 42.15 17.48C50.04 17.48 54.6 24.36 54.6 33.74C54.6 46.25 45.47 57.5 32.61 72.51L47.55 72.51Q52.94 72.51 55.43 63.76L56.68 64.38L53.77 81.27L27.21 81.27Z",
      "M24.59 83.09L24.59 80.39C36.68 62.16 46.55 48.65 46.55 33.11Q46.55 19.61 38.03 19.61Q30.86 19.61 26.82 32.44L25.48 31.09Q29.07 14.88 40.72 14.88C49.24 14.88 54.17 22.31 54.17 32.44C54.17 45.95 44.31 58.1 30.42 74.31L46.55 74.31Q52.38 74.31 55.06 64.86L56.41 65.53L53.27 83.77L24.59 83.77Z",
      "g2x12882",
    ],
    [
      1,
      "d",
      "M28.16 5.84Q38.24 19.64 37.12 36.2Q35.44 43.56 32.08 37.12Q31.52 22.4 27.04 7.68Z",
      "M26.66 5.84Q36.74 19.64 35.62 36.2Q33.94 43.56 30.58 37.12Q30.02 22.4 25.54 7.68Z",
      "g2x65410",
    ],
    [
      1,
      "d",
      "M28.45 20.5L56.63 20.5C78.07 20.5 90.32 30.53 90.32 49.41C90.32 68.29 77.46 79.5 55.41 79.5L28.45 79.5L28.45 77.73Q36.41 77.73 36.41 73.01L36.41 26.99Q36.41 22.27 28.45 22.27ZM46.22 23.45L46.22 75.96Q49.89 77.14 56.02 77.14C71.33 77.14 78.68 67.7 78.68 50C78.68 31.71 70.72 22.86 55.41 22.86Q50.5 22.86 46.22 23.45Z",
      "M27.19 19.32L56.5 19.32C78.79 19.32 91.53 29.75 91.53 49.39C91.53 69.02 78.16 80.68 55.23 80.68L27.19 80.68L27.19 78.84Q35.47 78.84 35.47 73.93L35.47 26.07Q35.47 21.16 27.19 21.16ZM45.67 22.39L45.67 77Q49.49 78.23 55.86 78.23C71.78 78.23 79.43 68.41 79.43 50C79.43 30.98 71.15 21.77 55.23 21.77Q50.12 21.77 45.67 22.39Z",
      "g2x9401",
    ],
    [
      1,
      "d",
      "M28.8 30.53Q34 19.32 42.8 19.32C50.4 19.32 55.2 25.22 55.2 35.25C55.2 47.05 49.2 54.13 36.8 71.83L56 71.83L56 79.5L28.8 79.5L28.8 72.42C42.8 52.36 49.2 44.69 49.2 35.84Q49.2 26.99 42.4 26.99Q36.8 26.99 32.8 35.25Z",
      "M26.93 30.53Q32.44 19.32 41.77 19.32C49.82 19.32 54.91 25.22 54.91 35.25C54.91 47.05 48.55 54.13 35.41 71.83L55.76 71.83L55.76 79.5L26.93 79.5L26.93 72.42C41.77 52.36 48.55 44.69 48.55 35.84Q48.55 26.99 41.34 26.99Q35.41 26.99 31.17 35.25Z",
      "g0x12881 g0x9331",
    ],
    [
      1,
      "d",
      "M28.8 30.53Q34 19.32 42.8 19.32C50.4 19.32 55.2 25.22 55.2 35.25C55.2 47.05 49.2 54.13 36.8 71.83L56 71.83L56 79.5L28.8 79.5L28.8 72.42C42.8 52.36 49.2 44.69 49.2 35.84Q49.2 26.99 42.4 26.99Q36.8 26.99 32.8 35.25Z",
      "M30.3 30.53Q35.5 19.32 44.3 19.32C51.9 19.32 56.7 25.22 56.7 35.25C56.7 47.05 50.7 54.13 38.3 71.83L57.5 71.83L57.5 79.5L30.3 79.5L30.3 72.42C44.3 52.36 50.7 44.69 50.7 35.84Q50.7 26.99 43.9 26.99Q38.3 26.99 34.3 35.25Z",
      "g0x12883",
    ],
    [
      1,
      "d",
      "M29.34 31.24L41.1 18.73L46.14 18.73L46.14 73.14L54.96 73.14L54.96 81.27L29.76 81.27L29.76 73.14L40.26 73.14L40.26 29.36L32.7 37.49Z",
      "M28.11 30.49L40.34 17.48L45.59 17.48L45.59 74.07L54.76 74.07L54.76 82.52L28.55 82.52L28.55 74.07L39.47 74.07L39.47 28.53L31.61 36.99Z",
      "g0x9322",
    ],
    [
      1,
      "d",
      "M29.52 20.5L59.41 20.5C81.1 20.5 91.07 30.53 91.07 50C91.07 69.47 81.1 79.5 59.41 79.5L29.52 79.5ZM44.76 33.48L44.76 66.52L58.83 66.52Q75.24 66.52 75.24 50Q75.24 33.48 58.83 33.48Z",
      "M27.08 18.14L59.36 18.14C82.79 18.14 93.56 28.97 93.56 50C93.56 71.03 82.79 81.86 59.36 81.86L27.08 81.86ZM43.54 32.16L43.54 67.84L58.74 67.84Q76.46 67.84 76.46 50Q76.46 32.16 58.74 32.16Z",
      "g4x9401",
    ],
    [
      1,
      "d",
      "M29.75 29.22L38.79 12.9L46.28 12.9L46.28 87.1L38.17 87.1L38.17 34.42L29.75 48.52Z",
      "M27.93 29.22L37.52 12.9L45.46 12.9L45.46 87.1L36.86 87.1L36.86 34.42L27.93 48.52Z",
      "g4x9347",
    ],
    [
      1,
      "d",
      "M29.78 29.22L39.05 12.9L46.73 12.9L46.73 87.1L38.41 87.1L38.41 34.42L29.78 48.52Z",
      "M27.36 27.56L37.37 9.93L45.67 9.93L45.67 90.07L36.68 90.07L36.68 33.17L27.36 48.4Z",
      "g4x9349",
    ],
    [
      1,
      "d",
      "M30.8 32.3L42 20.5L46.8 20.5L46.8 71.83L55.2 71.83L55.2 79.5L31.2 79.5L31.2 71.83L41.2 71.83L41.2 30.53L34 38.2Z",
      "M28.46 30.88L40.56 18.14L45.74 18.14L45.74 73.58L54.82 73.58L54.82 81.86L28.9 81.86L28.9 73.58L39.7 73.58L39.7 28.97L31.92 37.26Z",
      "g0x9324",
    ],
    [
      1,
      "d",
      "M30.8 32.3L42 20.5L46.8 20.5L46.8 71.83L55.2 71.83L55.2 79.5L31.2 79.5L31.2 71.83L41.2 71.83L41.2 30.53L34 38.2Z",
      "M29.05 32.3L40.92 20.5L46.01 20.5L46.01 71.83L54.91 71.83L54.91 79.5L29.47 79.5L29.47 71.83L40.07 71.83L40.07 30.53L32.44 38.2Z",
      "g0x9321",
    ],
    [
      1,
      "d",
      "M31.22 30.4L40.1 15L47.45 15L47.45 85L39.49 85L39.49 35.3L31.22 48.6Z",
      "M31.22 29.22L40.1 12.9L47.45 12.9L47.45 87.1L39.49 87.1L39.49 34.42L31.22 48.52Z",
      "g4x9343",
    ],
    [
      1,
      "d",
      "M31.25 30.4L40.31 15L47.81 15L47.81 85L39.69 85L39.69 35.3L31.25 48.6Z",
      "M32.75 30.4L41.81 15L49.31 15L49.31 85L41.19 85L41.19 35.3L32.75 48.6Z",
      "g4x9341",
    ],
    [
      1,
      "d",
      "M31.48 34.92L48.52 32.4L48.52 63.27Q48.52 72.72 58.15 72.72Q65.56 72.72 71.48 67.05L71.48 41.22Q71.48 36.81 64.07 36.81L64.07 34.92L81.85 32.4L81.85 70.2L88.52 72.09L88.52 73.35L71.48 77.76L71.48 70.2Q62.59 77.76 52.22 77.76Q38.15 77.76 38.15 64.53L38.15 41.22Q38.15 36.81 31.48 36.81Z",
      "M32.98 34.92L50.02 32.4L50.02 63.27Q50.02 72.72 59.65 72.72Q67.06 72.72 72.98 67.05L72.98 41.22Q72.98 36.81 65.57 36.81L65.57 34.92L83.35 32.4L83.35 70.2L90.02 72.09L90.02 73.35L72.98 77.76L72.98 70.2Q64.09 77.76 53.72 77.76Q39.65 77.76 39.65 64.53L39.65 41.22Q39.65 36.81 32.98 36.81Z",
      "g2x9392",
    ],
    [
      1,
      "d",
      "M31.48 79.5L31.48 20.5L42.45 20.5L60 63.57L77.55 20.5L88.52 20.5L88.52 79.5L80.84 79.5L80.84 32.89L63.29 75.37L56.71 75.37L39.16 32.89L39.16 79.5Z",
      "M29.77 79.5L29.77 20.5L41.4 20.5L60 63.57L78.6 20.5L90.23 20.5L90.23 79.5L82.09 79.5L82.09 32.89L63.49 75.37L56.51 75.37L37.91 32.89L37.91 79.5Z",
      "g0x9410",
    ],
    [
      1,
      "d",
      "M31.49 29.36C36.43 18.73 51.95 19.36 51.95 35.62Q51.95 49.37 40.66 49.37M40.66 49.37C56.19 46.87 56.54 76.89 43.14 77.52Q35.02 78.77 31.14 70.01",
      "M31.49 27.86C36.43 17.23 51.95 17.86 51.95 34.12Q51.95 47.87 40.66 47.87M40.66 47.87C56.19 45.37 56.54 75.39 43.14 76.02Q35.02 77.27 31.14 68.51",
      "g4x12890",
    ],
    [
      1,
      "d",
      "M32.44 84.3L32.44 81.5C41.86 62.6 49.53 48.6 49.53 32.5Q49.53 18.5 42.91 18.5Q37.33 18.5 34.19 31.8L33.14 30.4Q35.93 13.6 45 13.6C51.63 13.6 55.47 21.3 55.47 31.8C55.47 45.8 47.79 58.4 36.98 75.2L49.53 75.2Q54.07 75.2 56.16 65.4L57.21 66.1L54.77 85L32.44 85Z",
      "M30.79 84.3L30.79 81.5C40.77 62.6 48.9 48.6 48.9 32.5Q48.9 18.5 41.88 18.5Q35.97 18.5 32.64 31.8L31.53 30.4Q34.49 13.6 44.1 13.6C51.13 13.6 55.2 21.3 55.2 31.8C55.2 45.8 47.06 58.4 35.6 75.2L48.9 75.2Q53.71 75.2 55.93 65.4L57.04 66.1L54.46 85L30.79 85Z",
      "g2x9351",
    ],
    [
      1,
      "d",
      "M32.52 30.53C36.99 20.5 51.06 21.09 51.06 36.43Q51.06 49.41 40.83 49.41M40.83 49.41C54.9 47.05 55.22 75.37 43.07 75.96Q35.71 77.14 32.2 68.88",
      "M30.32 28.97C35.15 18.14 50.34 18.78 50.34 35.34Q50.34 49.36 39.3 49.36M39.3 49.36C54.49 46.81 54.84 77.4 41.72 78.04Q33.77 79.31 29.98 70.39",
      "g4x12977",
    ],
    [
      1,
      "d",
      "M32.62 35.44L58.12 35.44L58.12 37.03Q49.12 37.03 52.12 41.81L65.62 63.59L77.62 42.34Q80.62 37.03 71.62 37.03L71.62 35.44L87.38 35.44L87.38 37.03Q83.62 37.03 81.38 41.81L61.12 76.33Q54.38 88.01 43.88 88.01Q34.88 88.01 34.88 83.76C34.88 80.05 40.12 78.98 44.62 81.11Q49.88 84.29 54.38 80.05L59.62 72.08L40.12 41.81Q37.12 37.03 32.62 37.03Z",
      "M30.98 35.44L58.01 35.44L58.01 37.03Q48.47 37.03 51.65 41.81L65.96 63.59L78.68 42.34Q81.86 37.03 72.32 37.03L72.32 35.44L89.02 35.44L89.02 37.03Q85.04 37.03 82.66 41.81L61.19 76.33Q54.04 88.01 42.91 88.01Q33.37 88.01 33.37 83.76C33.37 80.05 38.93 78.98 43.7 81.11Q49.27 84.29 54.04 80.05L59.6 72.08L38.93 41.81Q35.75 37.03 30.98 37.03Z",
      "g2x9448",
    ],
    [
      1,
      "d",
      "M33 78.91L33 76.55C53.25 60.62 69.75 48.82 69.75 35.25Q69.75 23.45 55.5 23.45Q43.5 23.45 36.75 34.66L34.5 33.48Q40.5 19.32 60 19.32C74.25 19.32 82.5 25.81 82.5 34.66C82.5 46.46 66 57.08 42.75 71.24L69.75 71.24Q79.5 71.24 84 62.98L86.25 63.57L81 79.5L33 79.5Z",
      "M34.5 78.91L34.5 76.55C54.75 60.62 71.25 48.82 71.25 35.25Q71.25 23.45 57 23.45Q45 23.45 38.25 34.66L36 33.48Q42 19.32 61.5 19.32C75.75 19.32 84 25.81 84 34.66C84 46.46 67.5 57.08 44.25 71.24L71.25 71.24Q81 71.24 85.5 62.98L87.75 63.57L82.5 79.5L34.5 79.5Z",
      "g2x9313",
    ],
    [
      1,
      "d",
      "M33.31 26.4L86.69 26.4M60 26.4L60 78.32",
      "M30.11 23.57L89.89 23.57M60 23.57L60 81.72",
      "g1x9417",
    ],
    [
      1,
      "d",
      "M33.87 35.35Q42.57 27.34 60.67 27.34C78.76 27.34 86.81 34.02 86.81 48.04L86.81 78.09L70.72 78.09L70.72 72.75Q64.69 79.43 51.29 79.43Q31.18 79.43 31.18 64.07Q31.18 49.37 51.96 48.04L70.72 46.7Q70.05 39.36 58.66 39.36Q49.28 39.36 43.24 44.7ZM70.72 56.72L55.31 58.06Q47.94 58.72 47.94 62.73Q47.94 67.41 55.98 67.41Q70.72 67.41 70.72 56.72Z",
      "M31.78 34.18Q41.18 25.53 60.72 25.53C80.26 25.53 88.95 32.74 88.95 47.88L88.95 80.34L71.58 80.34L71.58 74.57Q65.07 81.78 50.59 81.78Q28.87 81.78 28.87 65.2Q28.87 49.32 51.32 47.88L71.58 46.44Q70.85 38.51 58.55 38.51Q48.42 38.51 41.9 44.28ZM71.58 57.26L54.93 58.7Q46.98 59.42 46.98 63.75Q46.98 68.8 55.66 68.8Q71.58 68.8 71.58 57.26Z",
      "g4x9372",
    ],
    [
      1,
      "d",
      "M34.02 35.6L85.98 35.6L85.98 39.56L82.35 43.52L34.02 43.52Z",
      "M34.02 34.74L85.98 34.74L85.98 38.93L82.35 43.13L34.02 43.13Z",
      "g4x13018",
    ],
    [
      1,
      "d",
      "M34.24 29L44.12 15L48.35 15L48.35 75.9L55.76 75.9L55.76 85L34.59 85L34.59 75.9L43.41 75.9L43.41 26.9L37.06 36Z",
      "M32.69 29L43.17 15L47.65 15L47.65 75.9L55.51 75.9L55.51 85L33.07 85L33.07 75.9L42.41 75.9L42.41 26.9L35.68 36Z",
      "g0x9347",
    ],
    [
      1,
      "d",
      "M34.24 29L44.12 15L48.35 15L48.35 75.9L55.76 75.9L55.76 85L34.59 85L34.59 75.9L43.41 75.9L43.41 26.9L37.06 36Z",
      "M34.24 27.5L44.12 13.5L48.35 13.5L48.35 74.4L55.76 74.4L55.76 83.5L34.59 83.5L34.59 74.4L43.41 74.4L43.41 25.4L37.06 34.5Z",
      "g0x9349",
    ],
    [
      1,
      "d",
      "M34.88 84.3L34.88 81.5C53.72 62.6 69.07 48.6 69.07 32.5Q69.07 18.5 55.81 18.5Q44.65 18.5 38.37 31.8L36.28 30.4Q41.86 13.6 60 13.6C73.26 13.6 80.93 21.3 80.93 31.8C80.93 45.8 65.58 58.4 43.95 75.2L69.07 75.2Q78.14 75.2 82.33 65.4L84.42 66.1L79.53 85L34.88 85Z",
      "M34.88 86.36L34.88 83.39C53.72 63.36 69.07 48.52 69.07 31.45Q69.07 16.61 55.81 16.61Q44.65 16.61 38.37 30.71L36.28 29.22Q41.86 11.42 60 11.42C73.26 11.42 80.93 19.58 80.93 30.71C80.93 45.55 65.58 58.9 43.95 76.71L69.07 76.71Q78.14 76.71 82.33 66.32L84.42 67.07L79.53 87.1L34.88 87.1Z",
      "g2x9333",
    ],
    [
      1,
      "d",
      "M34.91 21.68L58.78 75.96L61.22 75.96L85.09 21.68",
      "M31.9 18.28L58.63 79.08L61.37 79.08L88.1 18.28",
      "g0x9419",
    ],
    [
      1,
      "d",
      "M35.25 33.32L45.75 33.32L45.75 55.62Q45.75 66.24 57.75 66.24C67.5 66.24 73.5 60.93 73.5 52.97L73.5 33.32L84 33.32L84 71.55L74.25 71.55L73.5 66.24Q66.75 72.61 54.75 72.61C42 72.61 35.25 67.3 35.25 56.68Z",
      "M35.25 34.82L45.75 34.82L45.75 57.12Q45.75 67.74 57.75 67.74C67.5 67.74 73.5 62.43 73.5 54.47L73.5 34.82L84 34.82L84 73.05L74.25 73.05L73.5 67.74Q66.75 74.11 54.75 74.11C42 74.11 35.25 68.8 35.25 58.18Z",
      "g0x9444",
    ],
    [
      1,
      "d",
      "M35.58 83.6Q42.91 82.9 42.91 78L42.91 28.3Q42.91 22 35.58 24.8L35.58 22.7L47.79 13.6L48.49 13.6L48.49 78Q48.49 82.9 55.47 83.6L55.47 85L35.58 85Z",
      "M32.65 87.63Q40.86 86.85 40.86 81.36L40.86 25.7Q40.86 18.64 32.65 21.78L32.65 19.42L46.32 9.23L47.11 9.23L47.11 81.36Q47.11 86.85 54.93 87.63L54.93 89.2L32.65 89.2Z",
      "g2x9343",
    ],
    [
      1,
      "d",
      "M35.69 37.82L84.31 37.82M60 22.16L60 71.46Q60 77.26 48.95 74.36M47.29 49.42L35.14 68.56M72.15 49.42L84.86 67.98",
      "M35.69 36.32L84.31 36.32M60 20.66L60 69.96Q60 75.76 48.95 72.86M47.29 47.92L35.14 67.06M72.15 47.92L84.86 66.48",
      "g1x13037",
    ],
    [
      1,
      "d",
      "M35.79 33.85L46.67 68.36L47.76 68.36L59.73 37.57L72.24 68.36L73.33 68.36L84.21 33.85",
      "M34.29 33.85L45.17 68.36L46.26 68.36L58.23 37.57L70.74 68.36L71.83 68.36L82.71 33.85",
      "g4x9446",
    ],
    [
      1,
      "d",
      "M36 71.55L36 33.32L45.75 33.32L46.5 38.63Q53.25 32.26 65.25 32.26C78 32.26 84.75 37.57 84.75 48.19L84.75 71.55L74.25 71.55L74.25 49.25Q74.25 38.63 62.25 38.63C52.5 38.63 46.5 43.94 46.5 51.9L46.5 71.55Z",
      "M37.5 71.55L37.5 33.32L47.25 33.32L48 38.63Q54.75 32.26 66.75 32.26C79.5 32.26 86.25 37.57 86.25 48.19L86.25 71.55L75.75 71.55L75.75 49.25Q75.75 38.63 63.75 38.63C54 38.63 48 43.94 48 51.9L48 71.55Z",
      "g0x9437",
    ],
    [
      1,
      "d",
      "M36.18 28.51L82.59 28.51L82.59 76.55M34.96 72.13L82.59 72.13",
      "M36.18 30.01L82.59 30.01L82.59 78.05M34.96 73.63L82.59 73.63",
      "g0x13017",
    ],
    [
      1,
      "d",
      "M36.44 21.68L58.85 75.96L61.15 75.96L83.56 21.68",
      "M36.44 19.98L58.85 77.52L61.15 77.52L83.56 19.98",
      "g4x9419",
    ],
    [
      1,
      "d",
      "M36.73 30.28L82.19 30.28Q76.24 65.66 44.84 76.1",
      "M36.73 28.78L82.19 28.78Q76.24 64.16 44.84 74.6",
      "g4x13035",
    ],
    [
      1,
      "d",
      "M36.93 30.13L47.3 74.76L48.34 74.76L59.74 34.94L71.66 74.76L72.7 74.76L83.07 30.13",
      "M36.01 29.34L46.79 75.75L47.87 75.75L59.73 34.34L72.13 75.75L73.21 75.75L83.99 29.34",
      "g4x9394",
    ],
    [
      1,
      "d",
      "M37.16 18.73L78.11 18.73L78.11 29.99L67.88 29.99L67.88 70.01L78.11 70.01L78.11 81.27L37.16 81.27L37.16 70.01L47.4 70.01L47.4 29.99L37.16 29.99Z",
      "M37.16 17.23L78.11 17.23L78.11 28.49L67.88 28.49L67.88 68.51L78.11 68.51L78.11 79.77L37.16 79.77L37.16 68.51L47.4 68.51L47.4 28.49L37.16 28.49Z",
      "g4x9406",
    ],
    [
      1,
      "d",
      "M37.23 77.05L37.23 27.87L82.77 27.87L82.77 77.05M37.23 71.52L82.77 71.52",
      "M35.86 77.05L35.86 27.87L84.14 27.87L84.14 77.05M35.86 71.52L84.14 71.52",
      "g0x13050",
    ],
    [
      1,
      "d",
      "M37.6 29.73L37.6 77.56M37.6 49.39C37.6 29.08 59.76 27.76 59.76 48.73L59.76 77.56M59.76 49.39C60.24 28.42 82.4 27.76 82.4 48.73L82.4 77.56",
      "M36.26 29.73L36.26 77.56M36.26 49.39C36.26 29.08 59.75 27.76 59.75 48.73L59.75 77.56M59.75 49.39C60.25 28.42 83.74 27.76 83.74 48.73L83.74 77.56",
      "g4x9384",
    ],
    [
      1,
      "d",
      "M38.12 20.5L38.12 56.49C38.12 83.04 81.88 83.04 81.88 56.49L81.88 20.5",
      "M37.24 19.32L37.24 56.75C37.24 84.36 82.76 84.36 82.76 56.75L82.76 19.32",
      "g0x9418",
    ],
    [
      1,
      "d",
      "M38.4 43.34L77.62 43.34L77.62 47.54L73.81 51.74L38.4 51.74Z",
      "M37.54 43.07L78.32 43.07L78.32 47.44L74.36 51.81L37.54 51.81Z",
      "g4x13054",
    ],
    [
      1,
      "d",
      "M38.71 30.51L38.71 76.5M38.71 49.41C38.71 29.88 59.77 28.62 59.77 48.78L59.77 76.5M59.77 49.41C60.23 29.25 81.29 28.62 81.29 48.78L81.29 76.5",
      "M37.43 30.51L37.43 76.5M37.43 49.41C37.43 29.88 59.76 28.62 59.76 48.78L59.76 76.5M59.76 49.41C60.24 29.25 82.57 28.62 82.57 48.78L82.57 76.5",
      "g0x9384",
    ],
    [
      1,
      "d",
      "M38.89 48.84L38.89 29.12L81.65 29.12Q80.57 66.82 49.17 76.68",
      "M38.89 47.34L38.89 27.62L81.65 27.62Q80.57 65.32 49.17 75.18",
      "g4x13051",
    ],
    [
      1,
      "d",
      "M39.38 37.57L39.38 55.62C39.38 64.65 46.88 69.43 58.88 69.43C70.88 69.43 79.88 62.52 79.88 53.5M79.88 37.57L79.88 68.36",
      "M36.91 36.08L36.91 56.29C36.91 66.41 45.31 71.76 58.75 71.76C72.19 71.76 82.27 64.02 82.27 53.92M82.27 36.08L82.27 70.56",
      "g1x9444",
    ],
    [
      1,
      "d",
      "M39.38 71.55L39.38 70.49Q47.62 70.49 47.62 66.77L47.62 38.1L39.38 38.1L39.38 36.5L47.62 34.91L47.62 31.73C47.62 21.11 55.88 14.73 68.62 14.73C76.12 14.73 80.62 17.39 80.62 21.11C80.62 25.88 71.62 26.41 70.12 21.64Q68.62 16.86 64.88 16.86C59.62 16.86 58.12 21.64 58.12 29.07L58.12 35.44L71.62 35.44L71.62 38.1L58.12 38.1L58.12 66.77Q58.12 70.49 68.62 70.49L68.62 71.55Z",
      "M38.14 71.55L38.14 70.49Q46.88 70.49 46.88 66.77L46.88 38.1L38.14 38.1L38.14 36.5L46.88 34.91L46.88 31.73C46.88 21.11 55.63 14.73 69.14 14.73C77.09 14.73 81.86 17.39 81.86 21.11C81.86 25.88 72.32 26.41 70.73 21.64Q69.14 16.86 65.17 16.86C59.6 16.86 58.01 21.64 58.01 29.07L58.01 35.44L72.32 35.44L72.32 38.1L58.01 38.1L58.01 66.77Q58.01 70.49 69.14 70.49L69.14 71.55Z",
      "g2x9429",
    ],
    [
      1,
      "d",
      "M39.38 76.5L39.38 75.24Q47.62 75.24 47.62 70.83L47.62 36.81L39.38 36.81L39.38 34.92L47.62 33.03L47.62 29.25C47.62 16.65 55.88 9.09 68.62 9.09C76.12 9.09 80.62 12.24 80.62 16.65C80.62 22.32 71.62 22.95 70.12 17.28Q68.62 11.61 64.88 11.61C59.62 11.61 58.12 17.28 58.12 26.1L58.12 33.66L71.62 33.66L71.62 36.81L58.12 36.81L58.12 70.83Q58.12 75.24 68.62 75.24L68.62 76.5Z",
      "M36.91 79.68L36.91 78.27Q46.13 78.27 46.13 73.33L46.13 35.23L36.91 35.23L36.91 33.11L46.13 30.99L46.13 26.76C46.13 12.65 55.39 4.18 69.65 4.18C78.05 4.18 83.09 7.71 83.09 12.65C83.09 19 73.01 19.7 71.33 13.35Q69.65 7 65.47 7C59.57 7 57.89 13.35 57.89 23.23L57.89 31.7L73.01 31.7L73.01 35.23L57.89 35.23L57.89 73.33Q57.89 78.27 69.65 78.27L69.65 79.68Z",
      "g2x9377",
    ],
    [
      1,
      "d",
      "M39.43 66.34L80.57 66.34L80.57 70.3L76.93 74.26L39.43 74.26Z",
      "M39.43 64.84L80.57 64.84L80.57 68.8L76.93 72.76L39.43 72.76Z",
      "g4x13050",
    ],
    [
      1,
      "d",
      "M39.9 33.85L59.31 68.36L60.69 68.36L80.1 33.85",
      "M38.69 33.85L59.27 68.36L60.73 68.36L81.31 33.85",
      "g4x9445",
    ],
    [
      1,
      "d",
      "M39.97 24L80.03 24L80.03 27.96L76.39 31.92L39.97 31.92Z",
      "M38.47 24L78.53 24L78.53 27.96L74.89 31.92L38.47 31.92Z",
      "g4x13026",
    ],
    [
      1,
      "d",
      "M40.12 37.57L40.12 68.36M40.12 52.43C40.12 43.41 49.12 36.5 61.12 36.5C73.12 36.5 80.62 41.81 80.62 50.31L80.62 68.36",
      "M38.62 37.57L38.62 68.36M38.62 52.43C38.62 43.41 47.62 36.5 59.62 36.5C71.62 36.5 79.12 41.81 79.12 50.31L79.12 68.36",
      "g1x9437",
    ],
    [
      1,
      "d",
      "M40.23 31.77L59.32 72.72L60.68 72.72L79.77 31.77",
      "M41.73 31.77L60.82 72.72L62.18 72.72L81.27 31.77",
      "g2x9393",
    ],
    [
      1,
      "d",
      "M40.23 33.85L59.32 68.36L60.68 68.36L79.77 33.85",
      "M38.73 33.85L57.82 68.36L59.18 68.36L78.27 33.85",
      "g2x9445",
    ],
    [
      1,
      "d",
      "M40.46 31.03L77.1 31.03L72.82 70.86M31.3 70.86L88.7 70.86",
      "M38.12 28.75L79.15 28.75L74.36 73.36M27.86 73.36L92.14 73.36",
      "g0x13044",
    ],
    [
      1,
      "d",
      "M40.97 34.38L79.03 69.96M79.03 34.38L40.97 69.96",
      "M39.83 34.38L80.17 69.96M80.17 34.38L39.83 69.96",
      "g4x9447",
    ],
    [
      1,
      "d",
      "M40.99 32.97L79.01 71.76M79.01 32.97L40.99 71.76",
      "M40.23 32.29L79.77 72.63M79.77 32.29L40.23 72.63",
      "g0x9447",
    ],
    [
      1,
      "d",
      "M41.21 33.85L59.36 68.36L60.64 68.36L78.79 33.85",
      "M39.71 33.85L57.86 68.36L59.14 68.36L77.29 33.85",
      "g0x9445",
    ],
    [
      1,
      "d",
      "M41.39 12.87L68.76 12.87L68.76 62.52L79.71 62.52L79.71 67.78L67.67 74.2L41.39 74.2Z",
      "M40.65 11.38L69.11 11.38L69.11 63.02L80.5 63.02L80.5 68.49L67.98 75.17L40.65 75.17Z",
      "g4x9435",
    ],
    [
      1,
      "d",
      "M41.59 45.46L80.03 45.46L80.03 49.42L76.39 53.38L41.59 53.38Z",
      "M41.59 45.19L80.03 45.19L80.03 49.39L76.39 53.58L41.59 53.58Z",
      "g4x13045",
    ],
    [
      1,
      "d",
      "M42.39 36.5L76.94 36.5L43.06 68.36L78.29 68.36",
      "M41.33 36.5L77.96 36.5L42.04 68.36L79.39 68.36",
      "g4x9449",
    ],
    [
      1,
      "d",
      "M43 100h32v-2q-9 0-9-6v-1h-14v1q0 6-9 6Z",
      "M42.32 102h30.88v-4.08q-11.76 -2-11.76-8.24v-3.44h-16.56v-1.36q-2 3.84-11.36 3.84Z",
      "g2x65356",
    ],
    [
      1,
      "d",
      "M43 16.86L43 71.55M43 49.25C43.66 32.79 77 30.13 77 48.72L77 71.55",
      "M43 14.87L43 72.84M43 49.21C43.66 31.76 77 28.94 77 48.64L77 72.84",
      "g0x9431",
    ],
    [
      1,
      "d",
      "M43.23 20.5L43.23 79.5M43.23 24.63L83.34 24.63M43.23 48.82L77.42 48.82",
      "M43.23 18.73L43.23 81.27M43.23 23.11L83.34 23.11M43.23 48.75L77.42 48.75",
      "g0x9403",
    ],
    [
      1,
      "d",
      "M45.75 20.5L73.5 20.5L73.5 27.58L65.25 27.58L65.25 72.42L73.5 72.42L73.5 79.5L45.75 79.5L45.75 72.42L54 72.42L54 27.58L45.75 27.58Z",
      "M44.61 18.14L74.58 18.14L74.58 25.79L65.67 25.79L65.67 74.21L74.58 74.21L74.58 81.86L44.61 81.86L44.61 74.21L53.52 74.21L53.52 25.79L44.61 25.79Z",
      "g0x9406",
    ],
    [
      1,
      "d",
      "M46.17 29.7L56.17 15L60.75 15L60.75 77.3L68.67 77.3L68.67 85L46.17 85L46.17 77.3L55.75 77.3L55.75 26.9L49.08 36Z",
      "M46.17 28.48L56.17 12.9L60.75 12.9L60.75 78.94L68.67 78.94L68.67 87.1L46.17 87.1L46.17 78.94L55.75 78.94L55.75 25.51L49.08 35.16Z",
      "g3x9343",
    ],
    [
      1,
      "d",
      "M46.17 29.7L56.17 15L60.75 15L60.75 77.3L68.67 77.3L68.67 85L46.17 85L46.17 77.3L55.75 77.3L55.75 26.9L49.08 36Z",
      "M46.17 31.2L56.17 16.5L60.75 16.5L60.75 78.8L68.67 78.8L68.67 86.5L46.17 86.5L46.17 78.8L55.75 78.8L55.75 28.4L49.08 37.5Z",
      "g3x9342",
    ],
    [
      1,
      "d",
      "M46.88 40.22L40.88 38.63L40.88 38.1L57.38 34.91L57.38 67.3L46.88 67.3Z",
      "M46.09 40.22L39.73 38.63L39.73 38.1L57.22 34.91L57.22 67.3L46.09 67.3Z",
      "g2x9441",
    ],
    [
      1,
      "d",
      "M46.92 24.19L59.19 48.71",
      "M45.92 23.16L58.68 48.66",
      "g3x13022",
    ],
    [
      1,
      "d",
      "M47.01 31.54L85.44 31.54L85.44 35.5L81.8 39.46L47.01 39.46Z",
      "M47.01 30.43L85.44 30.43L85.44 34.63L81.8 38.83L47.01 38.83Z",
      "g4x13016",
    ],
    [
      1,
      "d",
      "M48 24.04L71.25 24.04M59.62 24.04L59.62 75.96M48 75.96L71.25 75.96",
      "M47.52 23L71.7 23M59.6 23L59.6 77M47.52 77L71.7 77",
      "g1x9406",
    ],
    [
      1,
      "d",
      "M48 33.32L57.75 33.32L72.75 63.05L86.25 33.32L96 33.32L75.75 74.2Q70.5 86.42 55.5 86.42L51 86.42L51 80.58L55.5 80.58Q63.75 80.58 66.75 73.67L68.25 71.02Z",
      "M46.56 33.32L56.9 33.32L72.8 63.05L87.11 33.32L97.44 33.32L75.97 74.2Q70.41 86.42 54.51 86.42L49.74 86.42L49.74 80.58L54.51 80.58Q63.26 80.58 66.44 73.67L68.03 71.02Z",
      "g3x9448",
    ],
    [
      1,
      "d",
      "M48.34 36.85L95.66 36.85M72 19.93L72 73.18Q72 79.44 61.24 76.31M59.63 49.37L47.8 70.04M83.83 49.37L96.2 69.42",
      "M48.34 36.06L95.66 36.06M72 18.13L72 74.57Q72 81.21 61.24 77.89M59.63 49.33L47.8 71.24M83.83 49.33L96.2 70.59",
      "g3x13037",
    ],
    [
      1,
      "d",
      "M48.88 28.7L94.05 28.7Q88.13 66.91 56.94 78.19",
      "M48.88 27.2L94.05 27.2Q88.13 65.41 56.94 76.69",
      "g3x13035",
    ],
    [
      1,
      "d",
      "M49.53 73.49L49.53 31.82L58.36 31.82L59.16 37.03Q65.58 30.66 76.81 30.66Q94.47 30.66 94.47 45.71L94.47 73.49L84.84 73.49L84.84 46.86Q84.84 37.03 74.41 37.03C63.98 37.03 59.16 42.82 59.16 50.34L59.16 73.49Z",
      "M47.73 75.37L47.73 30.37L57.27 30.37L58.13 35.99Q65.07 29.11 77.19 29.11Q96.27 29.11 96.27 45.37L96.27 75.37L85.87 75.37L85.87 46.61Q85.87 35.99 74.6 35.99C63.34 35.99 58.13 42.25 58.13 50.37L58.13 75.37Z",
      "g3x9437",
    ],
    [
      1,
      "d",
      "M50.25 33.32L69 33.32L69 41.28Q74.25 33.32 86.25 33.32L94.5 33.32L94.5 45L86.25 45L86.25 39.16Q69 39.16 69 54.56L69 65.71L83.25 65.71L83.25 71.55L50.25 71.55L50.25 65.71L60 65.71L60 39.16L50.25 39.16Z",
      "M48.95 33.32L68.82 33.32L68.82 41.28Q74.39 33.32 87.11 33.32L95.85 33.32L95.85 45L87.11 45L87.11 39.16Q68.82 39.16 68.82 54.56L68.82 65.71L83.93 65.71L83.93 71.55L48.95 71.55L48.95 65.71L59.28 65.71L59.28 39.16L48.95 39.16Z",
      "g3x9441",
    ],
    [
      1,
      "d",
      "M50.37 17.25L68.14 17.25Q95.17 17.25 95.17 44.76L95.17 55.24Q95.17 82.75 68.14 82.75L50.37 82.75ZM59.64 24.46L59.64 75.54L68.14 75.54Q85.91 75.54 85.91 55.24L85.91 44.76Q85.91 24.46 68.14 24.46Z",
      "M48.87 17.25L66.64 17.25Q93.67 17.25 93.67 44.76L93.67 55.24Q93.67 82.75 66.64 82.75L48.87 82.75ZM58.14 24.46L58.14 75.54L66.64 75.54Q84.41 75.54 84.41 55.24L84.41 44.76Q84.41 24.46 66.64 24.46Z",
      "g3x9401",
    ],
    [
      1,
      "d",
      "M51 33.32L60 33.32L60 57.74Q60 66.77 69.75 66.77C79.5 66.77 84 61.46 84 54.56L84 33.32L93 33.32L93 71.55L84.75 71.55L84 66.77Q78 72.61 67.5 72.61Q51 72.61 51 58.81Z",
      "M49.5 33.32L58.5 33.32L58.5 57.74Q58.5 66.77 68.25 66.77C78 66.77 82.5 61.46 82.5 54.56L82.5 33.32L91.5 33.32L91.5 71.55L83.25 71.55L82.5 66.77Q76.5 72.61 66 72.61Q49.5 72.61 49.5 58.81Z",
      "g3x9444",
    ],
    [
      1,
      "d",
      "M51 85.89L51 33.32L59.25 33.32L60 38.1Q65.25 32.26 75.75 32.26C89.25 32.26 94.5 39.16 94.5 52.43C94.5 65.18 88.5 72.61 75 72.61Q65.25 72.61 60 67.3L60 85.89ZM60 56.68C60 62.52 64.5 66.77 72.75 66.77C82.5 66.77 85.5 62.52 85.5 52.43C85.5 42.34 82.5 38.1 72.75 38.1C64.5 38.1 60 42.34 60 48.19Z",
      "M51 88.04L51 32.32L59.25 32.32L60 37.39Q65.25 31.2 75.75 31.2C89.25 31.2 94.5 38.51 94.5 52.58C94.5 66.09 88.5 73.97 75 73.97Q65.25 73.97 60 68.34L60 88.04ZM60 57.08C60 63.27 64.5 67.78 72.75 67.78C82.5 67.78 85.5 63.27 85.5 52.58C85.5 41.88 82.5 37.39 72.75 37.39C64.5 37.39 60 41.88 60 48.08Z",
      "g3x9439",
    ],
    [
      1,
      "d",
      "M51.03 48.75L51.03 27.45L93.51 27.45Q92.44 68.17 61.24 78.81",
      "M49.77 48.75L49.77 27.45L94.8 27.45Q93.67 68.17 60.59 78.81",
      "g3x13051",
    ],
    [
      1,
      "d",
      "M51.24 13.12L42.48 11.04L42.48 10.35L66.57 6.19L66.57 74.11L51.24 74.11Z",
      "M50.89 11.64L41.78 9.48L41.78 8.76L66.83 4.44L66.83 75.07L50.89 75.07Z",
      "g2x9383",
    ],
    [
      1,
      "d",
      "M51.24 18.13L42.48 16.38L42.48 15.79L66.57 12.29L66.57 69.53L51.24 69.53Z",
      "M50.71 18.13L41.43 16.38L41.43 15.79L66.96 12.29L66.96 69.53L50.71 69.53Z",
      "g2x9435",
    ],
    [
      1,
      "d",
      "M51.57 24.63L92.43 24.63M72 24.63L72 79.5",
      "M53.07 24.63L93.93 24.63M73.5 24.63L73.5 79.5",
      "g3x9417",
    ],
    [
      1,
      "d",
      "M51.67 26.73L92.33 26.73M45.46 73.27L98.54 73.27",
      "M50.45 26.73L93.55 26.73M43.87 73.27L100.13 73.27",
      "g3x13029",
    ],
    [
      1,
      "d",
      "M51.69 18.92L75.92 18.92L75.92 24.63L68.69 30.34L51.69 30.34Z",
      "M51.69 17.42L75.92 17.42L75.92 23.13L68.69 28.84L51.69 28.84Z",
      "g4x9407",
    ],
    [
      1,
      "d",
      "M51.75 37.57Q60 32.26 72 32.26Q90.75 32.26 90.75 45L90.75 65.71L96.75 65.71L96.75 71.55L83.25 71.55L82.5 66.77Q76.5 72.61 66 72.61Q48.75 72.61 48.75 61.46C48.75 53.5 57 49.25 70.5 48.72L81.75 48.19L81.75 45Q81.75 38.1 71.25 38.1Q62.25 38.1 56.25 42.34ZM81.75 53.5L70.5 54.03Q57.75 54.56 57.75 60.93Q57.75 66.77 67.5 66.77Q81.75 66.77 81.75 56.68Z",
      "M50.94 37.07Q59.52 31.55 72 31.55Q91.5 31.55 91.5 44.8L91.5 66.34L97.74 66.34L97.74 72.41L83.7 72.41L82.92 67.44Q76.68 73.51 65.76 73.51Q47.82 73.51 47.82 61.92C47.82 53.64 56.4 49.22 70.44 48.67L82.14 48.12L82.14 44.8Q82.14 37.62 71.22 37.62Q61.86 37.62 55.62 42.03ZM82.14 53.64L70.44 54.19Q57.18 54.74 57.18 61.37Q57.18 67.44 67.32 67.44Q82.14 67.44 82.14 56.95Z",
      "g3x9424",
    ],
    [
      1,
      "d",
      "M52.5 32.89L70.5 20.5L78.75 20.5L78.75 73.01L93 73.01L93 79.5L52.5 79.5L52.5 73.01L69.75 73.01L69.75 30.53L57.75 38.2Z",
      "M50.16 30.84L70.32 16.96L79.56 16.96L79.56 75.77L95.52 75.77L95.52 83.04L50.16 83.04L50.16 75.77L69.48 75.77L69.48 28.19L56.04 36.78Z",
      "g3x9312",
    ],
    [
      1,
      "d",
      "M52.69 32.88L71.33 69.46L72.67 69.46L91.31 32.88",
      "M51.19 32.88L69.83 69.46L71.17 69.46L89.81 32.88",
      "g3x9445",
    ],
    [
      1,
      "d",
      "M52.8 11.36Q64.56 17.8 61.76 25.16Q55.04 85.88 18.64 99.68L18.08 97.84Q49.44 76.68 55.04 25.16Q56.16 17.8 52.24 13.2Z",
      "M54.14 8.27Q66.84 15.22 63.82 23.17Q56.56 88.75 17.25 103.65L16.65 101.67Q50.52 78.81 56.56 23.17Q57.77 15.22 53.54 10.26Z",
      "g2x65407",
    ],
    [
      1,
      "d",
      "M52.8 33.85L61.43 68.36L62.3 68.36L71.78 37.57L81.7 68.36L82.57 68.36L91.2 33.85",
      "M52.8 35.35L61.43 69.86L62.3 69.86L71.78 39.07L81.7 69.86L82.57 69.86L91.2 35.35",
      "g3x9446",
    ],
    [
      1,
      "d",
      "M54.24 32.79L54.24 71.55M54.24 48.72C54.24 32.26 71.81 31.19 71.81 48.19L71.81 71.55M71.81 48.72C72.19 31.73 89.76 31.19 89.76 48.19L89.76 71.55",
      "M53.17 32.79L53.17 71.55M53.17 48.72C53.17 32.26 71.8 31.19 71.8 48.19L71.8 71.55M71.8 48.72C72.2 31.73 90.83 31.19 90.83 48.19L90.83 71.55",
      "g3x9436",
    ],
    [
      1,
      "d",
      "M56.45 16.86L56.45 71.55M56.45 49.25C57.05 32.79 87.55 30.13 87.55 48.72L87.55 71.55",
      "M54.95 16.86L54.95 71.55M54.95 49.25C55.55 32.79 86.05 30.13 86.05 48.72L86.05 71.55",
      "g3x9431",
    ],
    [
      1,
      "d",
      "M57.48 22.44L57.48 56.89M86.52 20.56L86.52 43.11Q87.6 70.67 60.71 80.07",
      "M55.98 22.44L55.98 56.89M85.02 20.56L85.02 43.11Q86.1 70.67 59.21 80.07",
      "g3x13047",
    ],
    [
      1,
      "d",
      "M58.04 17.48C79.39 17.48 90.08 29.36 90.08 50C90.08 70.64 79.39 82.52 58.04 82.52C36.67 82.52 26.55 70.64 26.55 50C26.55 29.36 36.67 17.48 58.04 17.48ZM58.04 31.24Q41.73 31.24 41.73 50Q41.73 68.76 58.04 68.76Q74.9 68.76 74.9 50Q74.9 31.24 58.04 31.24Z",
      "M57.88 14.88C80.94 14.88 92.49 27.71 92.49 50C92.49 72.29 80.94 85.12 57.88 85.12C34.8 85.12 23.87 72.29 23.87 50C23.87 27.71 34.8 14.88 57.88 14.88ZM57.88 29.74Q40.27 29.74 40.27 50Q40.27 70.26 57.88 70.26Q76.09 70.26 76.09 50Q76.09 29.74 57.88 29.74Z",
      "g4x9412",
    ],
    [
      1,
      "d",
      "M58.88 19.32C76.12 19.32 85.88 29.94 85.88 50C85.88 70.06 76.12 80.68 58.88 80.68C41.62 80.68 31.88 70.06 31.88 50C31.88 29.94 41.62 19.32 58.88 19.32ZM58.88 26.99C47.62 26.99 42.38 34.66 42.38 50C42.38 65.34 47.62 73.01 58.88 73.01C70.12 73.01 75.38 65.34 75.38 50C75.38 34.66 70.12 26.99 58.88 26.99Z",
      "M58.88 17.48C76.12 17.48 85.88 28.74 85.88 50C85.88 71.26 76.12 82.52 58.88 82.52C41.62 82.52 31.88 71.26 31.88 50C31.88 28.74 41.62 17.48 58.88 17.48ZM58.88 25.61C47.62 25.61 42.38 33.74 42.38 50C42.38 66.26 47.62 74.39 58.88 74.39C70.12 74.39 75.38 66.26 75.38 50C75.38 33.74 70.12 25.61 58.88 25.61Z",
      "g0x9450",
    ],
    [
      1,
      "d",
      "M59.23 33.26C46.09 33.26 37.6 42.35 37.6 54.94C37.6 67.53 46.09 76.62 59.23 76.62C72.36 76.62 80.86 67.53 80.86 54.94C80.86 42.35 72.36 33.26 59.23 33.26ZM80.86 34.66L80.86 75.22",
      "M59.14 31.25C44.42 31.25 34.91 41.43 34.91 55.53C34.91 69.63 44.42 79.81 59.14 79.81C73.84 79.81 83.36 69.63 83.36 55.53C83.36 41.43 73.84 31.25 59.14 31.25ZM83.36 32.82L83.36 78.25",
      "g1x9372",
    ],
    [
      1,
      "d",
      "M59.25 19.32C76.5 19.32 86.25 32.3 86.25 49.41C86.25 68.29 75.75 80.68 58.5 80.68C41.25 80.68 31.5 67.7 31.5 50.59C31.5 31.71 42 19.32 59.25 19.32ZM57.75 21.68C46.5 21.68 43.5 32.89 43.5 49.41C43.5 67.11 48 78.32 60 78.32C71.25 78.32 74.25 67.11 74.25 50.59C74.25 32.89 69.75 21.68 57.75 21.68Z",
      "M59.25 17.48C76.5 17.48 86.25 31.24 86.25 49.37C86.25 69.39 75.75 82.52 58.5 82.52C41.25 82.52 31.5 68.76 31.5 50.63C31.5 30.61 42 17.48 59.25 17.48ZM57.75 19.98C46.5 19.98 43.5 31.86 43.5 49.37C43.5 68.14 48 80.02 60 80.02C71.25 80.02 74.25 68.14 74.25 50.63C74.25 31.86 69.75 19.98 57.75 19.98Z",
      "g2x9450",
    ],
    [
      1,
      "d",
      "M59.25 36.5C46.5 36.5 38.25 43.41 38.25 52.97C38.25 62.52 46.5 69.43 59.25 69.43C72 69.43 80.25 62.52 80.25 52.97C80.25 43.41 72 36.5 59.25 36.5ZM80.25 37.57L80.25 68.36",
      "M60.75 36.5C48 36.5 39.75 43.41 39.75 52.97C39.75 62.52 48 69.43 60.75 69.43C73.5 69.43 81.75 62.52 81.75 52.97C81.75 43.41 73.5 36.5 60.75 36.5ZM81.75 37.57L81.75 68.36",
      "g1x9424",
    ],
    [
      1,
      "d",
      "M59.46 21.58L59.46 33.76M38.35 49.42L38.35 34.34L81.11 34.34Q80.03 71.46 49.17 77.26",
      "M60.96 21.58L60.96 33.76M39.85 49.42L39.85 34.34L82.61 34.34Q81.53 71.46 50.67 77.26",
      "g4x13010",
    ],
    [
      1,
      "d",
      "M6.32 35.28Q24.24 38.96 24.24 51.84Q23.12 59.2 18.64 52.76Q14.16 42.64 5.76 38.04Z",
      "M3.95 34.1Q23.3 38.08 23.3 51.99Q22.09 59.94 17.25 52.98Q12.41 42.05 3.34 37.08Z",
      "g2x65404",
    ],
    [
      1,
      "d",
      "M60 -2.5Q41.81 15.14 6.5 26.31M60 -2.5Q73.91 13.67 113.5 26.31",
      "M60 -4.6Q41.08 13.75 4.36 25.36M60 -4.6Q74.47 12.22 115.64 25.36",
      "g2x20156",
    ],
    [1, "d", "M60 1.7L60 102.5", "M60 0.2L60 101", "g2x24178"],
    [
      1,
      "d",
      "M60 19.32C78.55 19.32 90.29 31.71 90.29 50C90.29 68.29 78.55 80.68 60 80.68C41.45 80.68 29.71 68.29 29.71 50C29.71 31.71 41.45 19.32 60 19.32ZM60 27.58C47.02 27.58 38.98 36.43 38.98 50C38.98 63.57 47.02 72.42 60 72.42C72.98 72.42 81.02 63.57 81.02 50C81.02 36.43 72.98 27.58 60 27.58Z",
      "M61.5 19.32C80.05 19.32 91.79 31.71 91.79 50C91.79 68.29 80.05 80.68 61.5 80.68C42.95 80.68 31.21 68.29 31.21 50C31.21 31.71 42.95 19.32 61.5 19.32ZM61.5 27.58C48.52 27.58 40.48 36.43 40.48 50C40.48 63.57 48.52 72.42 61.5 72.42C74.48 72.42 82.52 63.57 82.52 50C82.52 36.43 74.48 27.58 61.5 27.58Z",
      "g0x9412",
    ],
    [
      1,
      "d",
      "M60 32.26C76.5 32.26 87 40.75 87 52.43C87 64.12 76.5 72.61 60 72.61C43.5 72.61 33 64.12 33 52.43C33 40.75 43.5 32.26 60 32.26ZM60 38.63C49.5 38.63 43.5 43.94 43.5 52.43C43.5 60.93 49.5 66.24 60 66.24C70.5 66.24 76.5 60.93 76.5 52.43C76.5 43.94 70.5 38.63 60 38.63Z",
      "M60 30.13C78.48 30.13 90.24 39.64 90.24 52.72C90.24 65.81 78.48 75.32 60 75.32C41.52 75.32 29.76 65.81 29.76 52.72C29.76 39.64 41.52 30.13 60 30.13ZM60 37.27C48.24 37.27 41.52 43.21 41.52 52.72C41.52 62.24 48.24 68.19 60 68.19C71.76 68.19 78.48 62.24 78.48 52.72C78.48 43.21 71.76 37.27 60 37.27Z",
      "g0x9438",
    ],
    [
      1,
      "d",
      "M60 33.56C46.24 33.56 36.31 42.49 36.31 54.85C36.31 67.21 46.24 76.14 60 76.14C73.76 76.14 83.69 67.21 83.69 54.85C83.69 42.49 73.76 33.56 60 33.56Z",
      "M60 33.56C45.41 33.56 34.89 42.49 34.89 54.85C34.89 67.21 45.41 76.14 60 76.14C74.59 76.14 85.11 67.21 85.11 54.85C85.11 42.49 74.59 33.56 60 33.56Z",
      "g1x9386",
    ],
    [
      1,
      "d",
      "M60 35.69C45.83 35.69 35.59 43.01 35.59 53.15C35.59 63.27 45.83 70.6 60 70.6C74.17 70.6 84.41 63.27 84.41 53.15C84.41 43.01 74.17 35.69 60 35.69Z",
      "M60 34.55C44.7 34.55 33.64 42.45 33.64 53.4C33.64 64.33 44.7 72.25 60 72.25C75.3 72.25 86.36 64.33 86.36 53.4C86.36 42.45 75.3 34.55 60 34.55Z",
      "g1x9438",
    ],
    [
      1,
      "d",
      "M60.8 30.82C76.05 30.82 88.09 41.12 88.09 54.85C88.09 69.96 76.05 80.26 59.2 80.26C43.15 80.26 31.91 69.96 31.91 56.22C31.91 41.12 43.95 30.82 60.8 30.82ZM58.4 32.88C47.96 32.88 43.95 41.8 44.75 55.54C45.55 69.96 51.17 78.2 61.6 78.2C72.04 78.2 76.05 69.27 75.25 55.54C74.44 41.12 68.83 32.88 58.4 32.88Z",
      "M60.86 29.29C77.33 29.29 90.34 40.41 90.34 55.24C90.34 71.56 77.33 82.68 59.14 82.68C41.8 82.68 29.66 71.56 29.66 56.72C29.66 40.41 42.67 29.29 60.86 29.29ZM58.27 31.51C47 31.51 42.67 41.14 43.53 55.98C44.39 71.56 50.46 80.46 61.73 80.46C73 80.46 77.33 70.81 76.47 55.98C75.6 40.41 69.54 31.51 58.27 31.51Z",
      "g2x9386",
    ],
    [
      1,
      "d",
      "M60.92 19.32C78.07 19.32 90.32 32.3 90.32 49.41C90.32 68.29 77.46 80.68 59.08 80.68C41.93 80.68 29.68 67.7 29.68 50.59C29.68 31.71 42.54 19.32 60.92 19.32ZM58.47 21.68C45.6 21.68 40.09 32.89 40.7 49.41C41.32 67.11 48.67 78.32 61.53 78.32C74.4 78.32 79.91 67.11 79.3 50.59C78.68 32.89 71.33 21.68 58.47 21.68Z",
      "M60.92 20.82C78.07 20.82 90.32 33.8 90.32 50.91C90.32 69.79 77.46 82.18 59.08 82.18C41.93 82.18 29.68 69.2 29.68 52.09C29.68 33.21 42.54 20.82 60.92 20.82ZM58.47 23.18C45.6 23.18 40.09 34.39 40.7 50.91C41.32 68.61 48.67 79.82 61.53 79.82C74.4 79.82 79.91 68.61 79.3 52.09C78.68 34.39 71.33 23.18 58.47 23.18Z",
      "g2x9412",
    ],
    [
      1,
      "d",
      "M64.28 3.8L64.28 96.2Q64.28 104.6 36.46 98.3",
      "M64.28 5.3L64.28 97.7Q64.28 106.1 36.46 99.8",
      "g2x19969",
    ],
    [
      1,
      "d",
      "M67.5 49.25L67.5 43.94Q67.5 35.97 57.75 35.97Q48 35.97 48 40.75C48 43.94 48 46.59 42.75 46.59Q37.5 46.59 37.5 42.88C37.5 38.1 48 34.38 59.25 34.38Q78 34.38 78 45L78 64.65Q78 71.02 84 67.3L84.75 68.36Q81 72.61 74.25 72.61Q68.25 72.61 67.5 67.3Q58.5 72.61 49.5 72.61C41.25 72.61 36 68.89 36 63.59C36 55.62 47.25 52.97 67.5 49.25ZM67.5 51.37C51.75 54.56 47.25 57.21 47.25 62.52Q47.25 69.43 55.5 69.43Q61.5 69.43 67.5 64.65Z",
      "M68.1 49.19L68.1 43.46Q68.1 34.85 57.57 34.85Q47.04 34.85 47.04 40.01C47.04 43.46 47.04 46.32 41.37 46.32Q35.7 46.32 35.7 42.31C35.7 37.15 47.04 33.13 59.19 33.13Q79.44 33.13 79.44 44.6L79.44 65.82Q79.44 72.7 85.92 68.68L86.73 69.83Q82.68 74.42 75.39 74.42Q68.91 74.42 68.1 68.68Q58.38 74.42 48.66 74.42C39.75 74.42 34.08 70.4 34.08 64.68C34.08 56.07 46.23 53.21 68.1 49.19ZM68.1 51.48C51.09 54.92 46.23 57.79 46.23 63.52Q46.23 70.98 55.14 70.98Q61.62 70.98 68.1 65.82Z",
      "g2x9424",
    ],
    [
      1,
      "d",
      "M67.5 50.04L67.5 43.74Q67.5 34.29 57.75 34.29Q48 34.29 48 39.96C48 43.74 48 46.89 42.75 46.89Q37.5 46.89 37.5 42.48C37.5 36.81 48 32.4 59.25 32.4Q78 32.4 78 45L78 68.31Q78 75.87 84 71.46L84.75 72.72Q81 77.76 74.25 77.76Q68.25 77.76 67.5 71.46Q58.5 77.76 49.5 77.76C41.25 77.76 36 73.35 36 67.05C36 57.6 47.25 54.45 67.5 50.04ZM67.5 52.56C51.75 56.34 47.25 59.49 47.25 65.79Q47.25 73.98 55.5 73.98Q61.5 73.98 67.5 68.31Z",
      "M68.4 50.04L68.4 42.99Q68.4 32.4 57.48 32.4Q46.56 32.4 46.56 38.76C46.56 42.99 46.56 46.52 40.68 46.52Q34.8 46.52 34.8 41.58C34.8 35.23 46.56 30.29 59.16 30.29Q80.16 30.29 80.16 44.4L80.16 70.51Q80.16 78.97 86.88 74.04L87.72 75.45Q83.52 81.09 75.96 81.09Q69.24 81.09 68.4 74.04Q58.32 81.09 48.24 81.09C39 81.09 33.12 76.15 33.12 69.1C33.12 58.51 45.72 54.98 68.4 50.04ZM68.4 52.87C50.76 57.1 45.72 60.63 45.72 67.68Q45.72 76.86 54.96 76.86Q61.68 76.86 68.4 70.51Z",
      "g2x9372",
    ],
    [
      1,
      "d",
      "M71.48 16.02L64.07 14.13L64.07 12.87L81.85 9.09L81.85 69.57L88.52 72.09L88.52 73.35L71.48 77.76L71.48 71.46Q64.07 77.76 55.19 77.76C42.59 77.76 32.96 68.94 32.96 56.34C32.96 42.48 44.07 32.4 60.37 32.4Q67.04 32.4 71.48 34.29ZM71.48 44.37Q67.78 34.29 59.63 34.29C50 34.29 44.81 43.11 44.81 55.08C44.81 67.68 50 73.98 59.63 73.98Q66.3 73.98 71.48 68.31Z",
      "M72.86 11.94L64.56 9.83L64.56 8.41L84.47 4.18L84.47 71.92L91.94 74.74L91.94 76.15L72.86 81.09L72.86 74.04Q64.56 81.09 54.61 81.09C40.5 81.09 29.72 71.21 29.72 57.1C29.72 41.58 42.16 30.29 60.41 30.29Q67.88 30.29 72.86 32.4ZM72.86 43.69Q68.71 32.4 59.59 32.4C48.8 32.4 42.99 42.28 42.99 55.69C42.99 69.8 48.8 76.86 59.59 76.86Q67.06 76.86 72.86 70.51Z",
      "g2x9375",
    ],
    [
      1,
      "d",
      "M72 16.56Q96.88 16.56 96.88 44.21L96.88 55.79Q96.88 83.44 72 83.44Q47.12 83.44 47.12 55.79L47.12 44.21Q47.12 16.56 72 16.56ZM72 24.28Q57.55 24.28 57.55 44.21L57.55 55.79Q57.55 75.72 72 75.72Q86.44 75.72 86.44 55.79L86.44 44.21Q86.44 24.28 72 24.28Z",
      "M72 14.55Q96.88 14.55 96.88 43.86L96.88 56.14Q96.88 85.45 72 85.45Q47.12 85.45 47.12 56.14L47.12 43.86Q47.12 14.55 72 14.55ZM72 22.74Q57.55 22.74 57.55 43.86L57.55 56.14Q57.55 77.26 72 77.26Q86.44 77.26 86.44 56.14L86.44 43.86Q86.44 22.74 72 22.74Z",
      "g3x9412",
    ],
    [
      1,
      "d",
      "M72 19.32Q94.5 19.32 94.5 43.51L94.5 56.49Q94.5 80.68 72 80.68Q49.5 80.68 49.5 56.49L49.5 43.51Q49.5 19.32 72 19.32ZM72 25.81Q58.5 25.81 58.5 43.51L58.5 56.49Q58.5 74.19 72 74.19Q85.5 74.19 85.5 56.49L85.5 43.51Q85.5 25.81 72 25.81Z",
      "M72 19.32Q95.85 19.32 95.85 43.51L95.85 56.49Q95.85 80.68 72 80.68Q48.15 80.68 48.15 56.49L48.15 43.51Q48.15 19.32 72 19.32ZM72 25.81Q57.69 25.81 57.69 43.51L57.69 56.49Q57.69 74.19 72 74.19Q86.31 74.19 86.31 56.49L86.31 43.51Q86.31 25.81 72 25.81Z",
      "g3x9450",
    ],
    [
      1,
      "d",
      "M72 29.88Q94.5 29.88 94.5 52.56L94.5 55.08Q94.5 77.76 72 77.76Q49.5 77.76 49.5 55.08L49.5 52.56Q49.5 29.88 72 29.88ZM72 36.81Q58.5 36.81 58.5 52.56L58.5 55.08Q58.5 70.83 72 70.83Q85.5 70.83 85.5 55.08L85.5 52.56Q85.5 36.81 72 36.81Z",
      "M72 29.08Q95.4 29.08 95.4 52.66L95.4 55.28Q95.4 78.87 72 78.87Q48.6 78.87 48.6 55.28L48.6 52.66Q48.6 29.08 72 29.08ZM72 36.28Q57.96 36.28 57.96 52.66L57.96 55.28Q57.96 71.66 72 71.66Q86.04 71.66 86.04 55.28L86.04 52.66Q86.04 36.28 72 36.28Z",
      "g3x9386",
    ],
    [
      1,
      "d",
      "M75 33.03L76.5 33.03L77.25 46.26L75 46.26Q72 34.92 60.75 34.92Q50.25 34.92 50.25 41.85C50.25 51.3 78.75 50.67 78.75 65.16Q78.75 77.76 60 77.76Q54.75 77.76 47.25 75.87Q44.25 75.24 43.5 77.13L42 77.13L40.5 62.64L42.75 62.64Q47.25 75.24 60 75.24Q69.75 75.24 69.75 68.31C69.75 58.23 42 58.23 42 44.37Q42 32.4 60 32.4Q66 32.4 71.25 34.29Q74.25 34.92 75 33.03Z",
      "M75.9 33.03L77.49 33.03L78.29 46.26L75.9 46.26Q72.72 34.92 60.8 34.92Q49.67 34.92 49.67 41.85C49.67 51.3 79.88 50.67 79.88 65.16Q79.88 77.76 60 77.76Q54.44 77.76 46.49 75.87Q43.31 75.24 42.51 77.13L40.92 77.13L39.33 62.64L41.72 62.64Q46.49 75.24 60 75.24Q70.34 75.24 70.34 68.31C70.34 58.23 40.92 58.23 40.92 44.37Q40.92 32.4 60 32.4Q66.36 32.4 71.93 34.29Q75.11 34.92 75.9 33.03Z",
      "g2x9390",
    ],
    [
      1,
      "d",
      "M77.44 13.6L78.14 15.7Q50.93 24.8 46.74 49.3Q53.72 42.3 62.79 42.3C75.35 42.3 83.72 50 83.72 62.6C83.72 75.9 73.26 86.4 60 86.4C44.65 86.4 34.19 75.2 34.19 55.6Q34.19 24.1 77.44 13.6ZM46.05 52.8C43.95 71 50.23 84.3 60.7 84.3C69.07 84.3 72.56 75.9 72.56 64Q72.56 46.5 60 46.5Q52.33 46.5 46.05 52.8Z",
      "M77.44 11.42L78.14 13.64Q50.93 23.29 46.74 49.26Q53.72 41.84 62.79 41.84C75.35 41.84 83.72 50 83.72 63.36C83.72 77.45 73.26 88.58 60 88.58C44.65 88.58 34.19 76.71 34.19 55.94Q34.19 22.55 77.44 11.42ZM46.05 52.97C43.95 72.26 50.23 86.36 60.7 86.36C69.07 86.36 72.56 77.45 72.56 64.84Q72.56 46.29 60 46.29Q52.33 46.29 46.05 52.97Z",
      "g2x9337",
    ],
    [
      1,
      "d",
      "M78.75 19.32L79.5 21.09Q50.25 28.76 45.75 49.41Q53.25 43.51 63 43.51C76.5 43.51 85.5 50 85.5 60.62C85.5 71.83 74.25 80.68 60 80.68C43.5 80.68 32.25 71.24 32.25 54.72Q32.25 28.17 78.75 19.32ZM45 52.36C42.75 67.7 49.5 78.91 60.75 78.91C69.75 78.91 73.5 71.83 73.5 61.8Q73.5 47.05 60 47.05Q51.75 47.05 45 52.36Z",
      "M81 15.64L81.84 17.62Q49.08 26.21 44.04 49.34Q52.44 42.73 63.36 42.73C78.48 42.73 88.56 50 88.56 61.89C88.56 74.45 75.96 84.36 60 84.36C41.52 84.36 28.92 73.79 28.92 55.29Q28.92 25.55 81 15.64ZM43.2 52.64C40.68 69.82 48.24 82.38 60.84 82.38C70.92 82.38 75.12 74.45 75.12 63.22Q75.12 46.7 60 46.7Q50.76 46.7 43.2 52.64Z",
      "g2x9317",
    ],
    [
      1,
      "d",
      "M80.62 51.93L46.88 51.93C46.88 65.16 53.62 72.72 64.88 72.72Q73.88 72.72 80.62 64.53L82.88 65.79Q75.38 77.76 58.12 77.76C43.88 77.76 34.88 68.31 34.88 55.71C34.88 41.85 46.12 32.4 59.62 32.4Q79.88 32.4 80.62 51.93ZM46.88 49.41L69.38 48.78Q69.38 34.29 59.62 34.29Q49.12 34.29 46.88 49.41Z",
      "M83.09 52.16L45.31 52.16C45.31 66.98 52.85 75.45 65.47 75.45Q75.55 75.45 83.09 66.27L85.63 67.68Q77.23 81.09 57.89 81.09C41.95 81.09 31.87 70.51 31.87 56.4C31.87 40.87 44.45 30.29 59.57 30.29Q82.27 30.29 83.09 52.16ZM45.31 49.34L70.51 48.63Q70.51 32.4 59.57 32.4Q47.81 32.4 45.31 49.34Z",
      "g2x9376",
    ],
    [
      1,
      "d",
      "M85.17 35.55L76.9 43.74Q70 39.33 58.28 39.33Q50 39.33 50 42.48C50 48.78 87.24 41.85 87.24 61.38Q87.24 77.76 59.66 77.76Q41.03 77.76 32.07 70.83L40.34 62.01Q47.93 67.05 60.34 67.05Q70 67.05 70 63.27C70 56.97 33.45 63.9 33.45 44.37Q33.45 28.62 59.66 28.62Q76.21 28.62 85.17 35.55Z",
      "M88.19 33.82L78.93 42.99Q71.2 38.05 58.07 38.05Q48.8 38.05 48.8 41.58C48.8 48.63 90.51 40.87 90.51 62.75Q90.51 81.09 59.62 81.09Q38.75 81.09 28.72 73.33L37.98 63.45Q46.48 69.1 60.38 69.1Q71.2 69.1 71.2 64.86C71.2 57.81 30.26 65.57 30.26 43.69Q30.26 26.05 59.62 26.05Q78.16 26.05 88.19 33.82Z",
      "g4x9390",
    ],
    [
      1,
      "d",
      "M87.69 30.51L87.69 92.88M87.69 53.82C87.69 28.62 54.56 27.99 54.56 53.82C54.56 79.02 87.69 79.02 87.69 53.82Z",
      "M89.19 30.51L89.19 92.88M89.19 53.82C89.19 28.62 56.06 27.99 56.06 53.82C56.06 79.02 89.19 79.02 89.19 53.82Z",
      "g3x9388",
    ],
    [
      1,
      "d",
      "M87.69 32.79L87.69 85.36M87.69 52.43C87.69 31.19 54.56 30.66 54.56 52.43C54.56 73.67 87.69 73.67 87.69 52.43Z",
      "M87.69 34.29L87.69 86.86M87.69 53.93C87.69 32.69 54.56 32.16 54.56 53.93C54.56 75.17 87.69 75.17 87.69 53.93Z",
      "g3x9440",
    ],
    [
      1,
      "d",
      "M89.43 29.94L79.71 39.97Q73.43 32.3 61.43 32.3Q43.71 32.3 43.71 50Q43.71 68.29 61.43 68.29Q72.29 68.29 76.86 64.16L76.86 57.67L58.57 57.67L58.57 53.54L66 45.87L91.14 45.87L91.14 70.06Q80.29 80.68 60.29 80.68C38.57 80.68 28.29 68.88 28.29 50C28.29 30.53 40.29 19.32 61.43 19.32Q79.71 19.32 89.43 29.94Z",
      "M91.2 29.94L80.89 39.97Q74.24 32.3 61.52 32.3Q42.73 32.3 42.73 50Q42.73 68.29 61.52 68.29Q73.03 68.29 77.87 64.16L77.87 57.67L58.48 57.67L58.48 53.54L66.36 45.87L93.01 45.87L93.01 70.06Q81.51 80.68 60.31 80.68C37.28 80.68 26.39 68.88 26.39 50C26.39 30.53 39.11 19.32 61.52 19.32Q80.89 19.32 91.2 29.94Z",
      "g4x9404",
    ],
    [
      1,
      "d",
      "M89.49 58.06L47.94 58.06Q49.95 67.41 63.35 67.41Q72.06 67.41 78.09 62.06L87.48 70.74Q78.76 79.43 62.01 79.43C42.57 79.43 31.18 69.41 31.18 53.38C31.18 38.02 42.57 27.34 61.34 27.34C80.11 27.34 91.5 37.35 89.49 58.06ZM47.94 48.04L73.41 48.04Q72.06 38.69 61.34 38.69Q50.61 38.69 47.94 48.04Z",
      "M87.99 58.06L46.44 58.06Q48.45 67.41 61.85 67.41Q70.56 67.41 76.59 62.06L85.98 70.74Q77.26 79.43 60.51 79.43C41.07 79.43 29.68 69.41 29.68 53.38C29.68 38.02 41.07 27.34 59.84 27.34C78.61 27.34 90 37.35 87.99 58.06ZM46.44 48.04L71.91 48.04Q70.56 38.69 59.84 38.69Q49.11 38.69 46.44 48.04Z",
      "g4x9376",
    ],
    [
      1,
      "d",
      "M9.24 104L9.24 -0.76L49.2 -0.76L49.2 44.6M70.8 44.6L70.8 -0.76L110.76 -0.76L110.76 100.76L93.48 100.76M33.32 83.13L33.32 63.44L87.76 63.44L87.76 83.13M60.54 48.92L60.54 100.76M42.17 66.55L51.01 76.4M79.59 66.55L70.07 76.4M59.18 81.06Q47.61 94.54 26.52 98.69M61.9 81.06Q73.47 94.54 94.56 98.69",
      "M9.24 105.5L9.24 0.74L49.2 0.74L49.2 46.1M70.8 46.1L70.8 0.74L110.76 0.74L110.76 102.26L93.48 102.26M33.32 84.63L33.32 64.94L87.76 64.94L87.76 84.63M60.54 50.42L60.54 102.26M42.17 68.05L51.01 77.9M79.59 68.05L70.07 77.9M59.18 82.56Q47.61 96.04 26.52 100.19M61.9 82.56Q73.47 96.04 94.56 100.19",
      "g4x38348",
    ],
    [
      1,
      "d",
      "M9.24 17.38L9.24 -2.92L109.68 -2.92L105.36 17.38M20.04 100.85L20.04 28.31L99.96 28.31L99.96 100.85",
      "M9.24 15.88L9.24 -4.42L109.68 -4.42L105.36 15.88M20.04 99.35L20.04 26.81L99.96 26.81L99.96 99.35",
      "g4x20893",
    ],
    [
      1,
      "d",
      "M90.75 24.04L86.25 29.94Q81 25.81 74.25 25.81Q59.25 25.81 58.5 49.41Q63.75 42.33 75 42.33C87 42.33 94.5 48.82 94.5 60.62Q94.5 80.68 72.75 80.68Q49.5 80.68 49.5 54.13Q49.5 19.32 74.25 19.32Q84.75 19.32 90.75 24.04ZM72.75 48.82Q59.25 48.82 59.25 60.62Q59.25 74.19 72.75 74.19Q85.5 74.19 85.5 61.21Q85.5 48.82 72.75 48.82Z",
      "M91.88 24.04L87.11 29.94Q81.54 25.81 74.39 25.81Q58.49 25.81 57.69 49.41Q63.26 42.33 75.18 42.33C87.9 42.33 95.85 48.82 95.85 60.62Q95.85 80.68 72.8 80.68Q48.15 80.68 48.15 54.13Q48.15 19.32 74.39 19.32Q85.52 19.32 91.88 24.04ZM72.8 48.82Q58.49 48.82 58.49 60.62Q58.49 74.19 72.8 74.19Q86.31 74.19 86.31 61.21Q86.31 48.82 72.8 48.82Z",
      "g3x9317",
    ],
    [
      1,
      "d",
      "M93.26 36.82L87.75 41.88Q81.45 37.39 71.21 37.39Q59.4 37.39 59.4 42.45C59.4 50.33 94.84 45.82 94.84 61.59Q94.84 73.97 72 73.97Q57.04 73.97 48.38 67.78L53.89 62.71Q60.98 67.78 72.79 67.78Q85.39 67.78 85.39 62.15C85.39 53.71 49.95 58.2 49.95 43.01Q49.95 31.2 71.21 31.2Q84.6 31.2 93.26 36.82Z",
      "M94.54 36.82L88.7 41.88Q82.02 37.39 71.16 37.39Q58.64 37.39 58.64 42.45C58.64 50.33 96.21 45.82 96.21 61.59Q96.21 73.97 72 73.97Q56.14 73.97 46.96 67.78L52.8 62.71Q60.32 67.78 72.84 67.78Q86.19 67.78 86.19 62.15C86.19 53.71 48.63 58.2 48.63 43.01Q48.63 31.2 71.16 31.2Q85.36 31.2 94.54 36.82Z",
      "g3x9442",
    ],
    [
      1,
      "d",
      "M93.75 37.44L87.75 42.48Q83.25 36.81 74.25 36.81Q59.25 36.81 59.25 53.19L59.25 55.08Q59.25 70.83 74.25 70.83Q82.5 70.83 88.5 65.16L94.5 70.2Q87 77.76 74.25 77.76Q49.5 77.76 49.5 55.08L49.5 52.56Q49.5 29.88 74.25 29.88Q87 29.88 93.75 37.44Z",
      "M95.25 37.44L89.25 42.48Q84.75 36.81 75.75 36.81Q60.75 36.81 60.75 53.19L60.75 55.08Q60.75 70.83 75.75 70.83Q84 70.83 90 65.16L96 70.2Q88.5 77.76 75.75 77.76Q51 77.76 51 55.08L51 52.56Q51 29.88 75.75 29.88Q88.5 29.88 95.25 37.44Z",
      "g3x9374",
    ],
    [
      1,
      "d",
      "M93.75 38.63L87.75 42.88Q83.25 38.1 74.25 38.1Q59.25 38.1 59.25 51.9L59.25 53.5Q59.25 66.77 74.25 66.77Q82.5 66.77 88.5 61.99L94.5 66.24Q87 72.61 74.25 72.61Q49.5 72.61 49.5 53.5L49.5 51.37Q49.5 32.26 74.25 32.26Q87 32.26 93.75 38.63Z",
      "M93.75 37.13L87.75 41.38Q83.25 36.6 74.25 36.6Q59.25 36.6 59.25 50.4L59.25 52Q59.25 65.27 74.25 65.27Q82.5 65.27 88.5 60.49L94.5 64.74Q87 71.11 74.25 71.11Q49.5 71.11 49.5 52L49.5 49.87Q49.5 30.76 74.25 30.76Q87 30.76 93.75 37.13Z",
      "g3x9426",
    ],
    [
      1,
      "d",
      "M93.75 54.56L58.5 54.56Q58.5 66.77 73.5 66.77Q83.25 66.77 89.25 61.99L93.75 66.77Q87 72.61 72.75 72.61Q49.5 72.61 49.5 53.5L49.5 51.37Q49.5 32.26 72 32.26Q93.75 32.26 93.75 50.31ZM58.5 49.25L84.75 49.25Q84.75 38.1 72 38.1Q59.25 38.1 58.5 49.25Z",
      "M95.25 54.56L60 54.56Q60 66.77 75 66.77Q84.75 66.77 90.75 61.99L95.25 66.77Q88.5 72.61 74.25 72.61Q51 72.61 51 53.5L51 51.37Q51 32.26 73.5 32.26Q95.25 32.26 95.25 50.31ZM60 49.25L86.25 49.25Q86.25 38.1 73.5 38.1Q60.75 38.1 60 49.25Z",
      "g3x9428",
    ],
    [1, "stroke-width", "10.05", "12", "g4x33453 g4x33515 g4x33524"],
    [1, "stroke-width", "10.39", "12", "g4x21534 g4x23452"],
    [1, "stroke-width", "10.73", "12", "g4x134071"],
    [1, "stroke-width", "11.41", "12", "g4x24050"],
    [1, "stroke-width", "4.21", "12", "g2x65509"],
    [1, "stroke-width", "4.6", "12", "g2x9417"],
    [1, "stroke-width", "4.67", "12", "g2x21313"],
    [1, "stroke-width", "5.52", "8", "g2x12892"],
    [1, "stroke-width", "6.01", "10", "g3x9425"],
    [1, "stroke-width", "6.35", "8", "g0x12891"],
    [1, "stroke-width", "6.56", "8", "g2x156294"],
    [1, "stroke-width", "6.61", "7.5", "g3x9445"],
    [1, "stroke-width", "6.74", "7.5", "g2x9445"],
    [1, "stroke-width", "7.02", "11.5", "g0x13050"],
    [1, "stroke-width", "7.13", "8", "g3x9373"],
    [1, "stroke-width", "7.43", "10", "g1x9427"],
    [1, "stroke-width", "7.5", "11.5", "g1x9424"],
    [1, "stroke-width", "7.66", "9.5", "g0x9445"],
    [1, "stroke-width", "7.7", "12", "g2x24051"],
    [1, "stroke-width", "7.7", "9.5", "g2x24178"],
    [1, "stroke-width", "8.17", "11.5", "g1x9438"],
    [1, "stroke-width", "8.5", "11.5", "g0x13044"],
    [1, "stroke-width", "8.5", "9.5", "g1x9417"],
    [1, "stroke-width", "8.93", "12", "g2x24049"],
    [1, "stroke-width", "9.04", "12", "g4x26781 g4x31494 g4x31512"],
    [1, "stroke-width", "9.68", "12", "g0x12306"],
    [
      2,
      "d",
      "M103.9 5L109.9 -2.2L115.9 5Z",
      "M103.9 6.5L109.9 -0.7L115.9 6.5Z",
      "g2x19969",
    ],
    [
      2,
      "d",
      "M103.9 69.58L109.9 62.38L115.9 69.58Z",
      "M105.66 70.36L111.9 62.88L118.14 70.36Z",
      "g2x20156",
    ],
    [
      2,
      "d",
      "M104.15 90.91L112.72 90.91L104.15 101.97Z",
      "M106.8 90.91L115.88 90.91L106.8 101.97Z",
      "g4x32594",
    ],
    [
      2,
      "d",
      "M108.47 91.99L117.04 91.99L108.47 103.05Z",
      "M108.47 94.51L117.04 94.51L108.47 106.23Z",
      "g4x30399",
    ],
    [
      2,
      "d",
      "M108.54 63.95L115.55 63.95L108.54 72.99Z",
      "M108.54 62.45L115.55 62.45L108.54 71.49Z",
      "g4x20495",
    ],
    [
      2,
      "d",
      "M108.8 16.5L116.86 16.5L108.8 26.89Z",
      "M107.3 16.5L115.36 16.5L107.3 26.89Z",
      "g4x21585",
    ],
    [
      2,
      "d",
      "M11.36 80.36Q13.6 88.64 19.76 84.04C38.24 71.16 52.24 56.44 64.56 23.32L65.68 24.24Q53.92 68.4 18.64 96Q14.16 100.6 10.24 82.2Z",
      "M9.39 82.79Q11.81 91.73 18.46 86.76C38.42 72.85 53.54 56.96 66.84 21.19L68.05 22.18Q55.35 69.87 17.25 99.68Q12.41 104.65 8.18 84.78Z",
      "g2x65404",
    ],
    [
      2,
      "d",
      "M21.78 27.05L27.78 19.85L33.78 27.05Z",
      "M20.28 27.05L26.28 19.85L32.28 27.05Z",
      "g2x25259",
    ],
    [
      2,
      "d",
      "M25.91 19.96L33.97 19.96L25.91 30.36Z",
      "M25.91 18.46L33.97 18.46L25.91 28.86Z",
      "g4x25179",
    ],
    [
      2,
      "d",
      "M34.56 41.4L85.44 41.4L85.44 45.36L81.8 49.32L34.56 49.32Z",
      "M33.06 41.4L83.94 41.4L83.94 45.36L80.3 49.32L33.06 49.32Z",
      "g4x13026",
    ],
    [
      2,
      "d",
      "M37.27 27.25L82.73 27.25Q77.05 68.44 45.78 78.9",
      "M36.36 26.34L83.64 26.34Q77.73 69.18 45.21 80.06",
      "g4x13054",
    ],
    [
      2,
      "d",
      "M38.35 67.5L80.03 67.5L80.03 71.46L76.39 75.42L38.35 75.42Z",
      "M38.35 68.55L80.03 68.55L80.03 72.75L76.39 76.95L38.35 76.95Z",
      "g4x13045",
    ],
    [
      2,
      "d",
      "M39.43 75.52L39.43 29.12L80.57 29.12L80.57 75.52",
      "M39.43 74.02L39.43 27.62L80.57 27.62L80.57 74.02",
      "g4x13050",
    ],
    [
      2,
      "d",
      "M40.12 71.55L64.12 71.55L64.12 70.49Q57.38 70.49 57.38 67.3L57.38 66.77L46.88 66.77L46.88 67.3Q46.88 70.49 40.12 70.49Z",
      "M38.93 71.55L64.37 71.55L64.37 70.49Q57.22 70.49 57.22 67.3L57.22 66.77L46.09 66.77L46.09 67.3Q46.09 70.49 38.93 70.49Z",
      "g2x9441",
    ],
    [
      2,
      "d",
      "M41.39 74.2L76.42 74.2L76.42 73.04Q66.57 73.04 66.57 69.53L66.57 68.95L51.24 68.95L51.24 69.53Q51.24 73.04 41.39 73.04Z",
      "M40.27 74.2L77.41 74.2L77.41 73.04Q66.96 73.04 66.96 69.53L66.96 68.95L50.71 68.95L50.71 69.53Q50.71 73.04 40.27 73.04Z",
      "g2x9435",
    ],
    [
      2,
      "d",
      "M41.39 79.65L76.42 79.65L76.42 78.26Q66.57 78.26 66.57 74.11L66.57 73.41L51.24 73.41L51.24 74.11Q51.24 78.26 41.39 78.26Z",
      "M40.65 80.84L77.08 80.84L77.08 79.39Q66.83 79.39 66.83 75.07L66.83 74.35L50.89 74.35L50.89 75.07Q50.89 79.39 40.65 79.39Z",
      "g2x9383",
    ],
    [
      2,
      "d",
      "M45.74 16.3L51.1 16.3L45.74 23.22Z",
      "M45.74 17.8L51.1 17.8L45.74 24.72Z",
      "g4x38348",
    ],
    [
      2,
      "d",
      "M47.55 23.9L47.55 56.96M72.45 22.74L72.45 43.04Q73.54 69.14 49.72 77.26",
      "M47.55 22.33L47.55 57.38M72.45 21.1L72.45 42.62Q73.54 70.29 49.72 78.9",
      "g4x13018",
    ],
    [
      2,
      "d",
      "M51.88 22.16Q47.55 40.72 35.64 52.32M70.28 35.5Q68.12 68.56 48.09 77.26",
      "M51.88 20.49Q47.55 40.16 35.64 52.46M70.28 34.63Q68.12 69.67 48.09 78.9",
      "g4x13016",
    ],
    [
      2,
      "d",
      "M52.8 11.36Q64.56 17.8 61.76 25.16Q55.04 85.88 18.64 99.68L18.08 97.84Q49.44 76.68 55.04 25.16Q56.16 17.8 52.24 13.2Z",
      "M51.3 11.36Q63.06 17.8 60.26 25.16Q53.54 85.88 17.14 99.68L16.58 97.84Q47.94 76.68 53.54 25.16Q54.66 17.8 50.74 13.2Z",
      "g2x65410",
    ],
    [
      2,
      "d",
      "M54 39.33L48 37.44L48 36.81L64.5 33.03L64.5 71.46L54 71.46Z",
      "M55.5 39.33L49.5 37.44L49.5 36.81L66 33.03L66 71.46L55.5 71.46Z",
      "g2x9380",
    ],
    [2, "d", "M56.25 68.29L87.75 31.71", "M55.31 68.29L88.7 31.71", "g3x9450"],
    [
      2,
      "d",
      "M58.07 89.36Q67.35 88.54 67.35 82.8L67.35 24.58Q67.35 17.2 58.07 20.48L58.07 18.02L73.53 7.36L74.42 7.36L74.42 82.8Q74.42 88.54 83.26 89.36L83.26 91L58.07 91Z",
      "M58.07 87.86Q67.35 87.04 67.35 81.3L67.35 23.08Q67.35 15.7 58.07 18.98L58.07 16.52L73.53 5.86L74.42 5.86L74.42 81.3Q74.42 87.04 83.26 87.86L83.26 89.5L58.07 89.5Z",
      "g2x9362",
    ],
    [
      2,
      "d",
      "M61.22 26.2Q65.82 13.6 75 13.6C83.57 13.6 88.16 22 88.16 36C88.16 51.4 83.27 58.4 74.08 70.3L88.78 70.3L88.78 85L60.92 85L60.92 72.4C74.69 50.7 80.2 46.5 80.2 36.7Q80.2 29 74.69 29Q69.8 29 66.12 37.4Z",
      "M61.22 24.77Q65.82 11.42 75 11.42C83.57 11.42 88.16 20.32 88.16 35.16C88.16 51.48 83.27 58.9 74.08 71.52L88.78 71.52L88.78 87.1L60.92 87.1L60.92 73.74C74.69 50.74 80.2 46.29 80.2 35.9Q80.2 27.74 74.69 27.74Q69.8 27.74 66.12 36.64Z",
      "g4x9343",
    ],
    [
      2,
      "d",
      "M62.44 84.3L62.44 81.5C71.86 62.6 79.53 48.6 79.53 32.5Q79.53 18.5 72.91 18.5Q67.33 18.5 64.19 31.8L63.14 30.4Q65.93 13.6 75 13.6C81.63 13.6 85.47 21.3 85.47 31.8C85.47 45.8 77.79 58.4 66.98 75.2L79.53 75.2Q84.07 75.2 86.16 65.4L87.21 66.1L84.77 85L62.44 85Z",
      "M62.73 88.42L62.73 85.28C73.28 64.11 81.87 48.43 81.87 30.4Q81.87 14.72 74.46 14.72Q68.21 14.72 64.69 29.62L63.52 28.05Q66.64 9.23 76.8 9.23C84.23 9.23 88.53 17.86 88.53 29.62C88.53 45.3 79.92 59.41 67.82 78.22L81.87 78.22Q86.96 78.22 89.3 67.25L90.48 68.03L87.74 89.2L62.73 89.2Z",
      "g2x9343",
    ],
    [
      2,
      "d",
      "M62.91 80.64L62.91 78.14C74.11 61.26 83.25 48.75 83.25 34.36Q83.25 21.86 75.36 21.86Q68.72 21.86 64.98 33.74L63.74 32.49Q67.06 17.48 77.85 17.48C85.74 17.48 90.3 24.36 90.3 33.74C90.3 46.25 81.17 57.5 68.31 72.51L83.25 72.51Q88.64 72.51 91.13 63.76L92.38 64.38L89.47 81.27L62.91 81.27Z",
      "M63.14 83.09L63.14 80.39C75.24 62.16 85.11 48.65 85.11 33.11Q85.11 19.61 76.59 19.61Q69.42 19.61 65.38 32.44L64.04 31.09Q67.62 14.88 79.28 14.88C87.8 14.88 92.72 22.31 92.72 32.44C92.72 45.95 82.86 58.1 68.97 74.31L85.11 74.31Q90.93 74.31 93.62 64.86L94.97 65.53L91.83 83.77L63.14 83.77Z",
      "g2x12882",
    ],
    [
      2,
      "d",
      "M64.8 32.3L76 20.5L80.8 20.5L80.8 71.83L89.2 71.83L89.2 79.5L65.2 79.5L65.2 71.83L75.2 71.83L75.2 30.53L68 38.2Z",
      "M65.09 32.3L76.96 20.5L82.05 20.5L82.05 71.83L90.95 71.83L90.95 79.5L65.51 79.5L65.51 71.83L76.11 71.83L76.11 30.53L68.48 38.2Z",
      "g0x12881",
    ],
    [
      2,
      "d",
      "M65.04 31.24L76.8 18.73L81.84 18.73L81.84 73.14L90.66 73.14L90.66 81.27L65.46 81.27L65.46 73.14L75.96 73.14L75.96 29.36L68.4 37.49Z",
      "M65.24 30.49L77.47 17.48L82.71 17.48L82.71 74.07L91.89 74.07L91.89 82.52L65.68 82.52L65.68 74.07L76.6 74.07L76.6 28.53L68.74 36.99Z",
      "g0x9322",
    ],
    [
      2,
      "d",
      "M65.91 30.53C70.84 20.5 86.33 21.09 86.33 36.43Q86.33 49.41 75.06 49.41M75.06 49.41C90.55 47.05 90.9 75.37 77.53 75.96Q69.43 77.14 65.56 68.88",
      "M66.38 28.97C71.71 18.14 88.44 18.78 88.44 35.34Q88.44 49.36 76.26 49.36M76.26 49.36C92.99 46.81 93.37 77.4 78.93 78.04Q70.18 79.31 66 70.39",
      "g0x9324",
    ],
    [
      2,
      "d",
      "M65.91 30.53C70.84 20.5 86.33 21.09 86.33 36.43Q86.33 49.41 75.06 49.41M75.06 49.41C90.55 47.05 90.9 75.37 77.53 75.96Q69.43 77.14 65.56 68.88",
      "M67.41 30.53C72.34 20.5 87.83 21.09 87.83 36.43Q87.83 49.41 76.56 49.41M76.56 49.41C92.05 47.05 92.4 75.37 79.03 75.96Q70.93 77.14 67.06 68.88",
      "g0x12883",
    ],
    [
      2,
      "d",
      "M74.38 13.6C83.75 13.6 87.81 24.1 87.81 45.8L87.81 54.2C87.81 75.9 83.75 86.4 74.38 86.4C65 86.4 61.25 75.9 61.25 54.2L61.25 45.8C61.25 24.1 65 13.6 74.38 13.6ZM74.38 29Q69.06 29 69.06 43.7L69.06 56.3Q69.06 71 74.38 71Q80 71 80 56.3L80 43.7Q80 29 74.38 29Z",
      "M75.88 13.6C85.25 13.6 89.31 24.1 89.31 45.8L89.31 54.2C89.31 75.9 85.25 86.4 75.88 86.4C66.5 86.4 62.75 75.9 62.75 54.2L62.75 45.8C62.75 24.1 66.5 13.6 75.88 13.6ZM75.88 29Q70.56 29 70.56 43.7L70.56 56.3Q70.56 71 75.88 71Q81.5 71 81.5 56.3L81.5 43.7Q81.5 29 75.88 29Z",
      "g4x9341",
    ],
    [
      2,
      "d",
      "M74.5 26.2Q78.25 13.6 87 13.6Q98.67 13.6 98.67 32.5C98.67 44.4 92.83 56.3 81.17 77.3L99.5 77.3L99.5 85L74.5 85L74.5 78C88.67 52.1 93.67 42.3 93.67 33.2C93.67 25.5 91.17 21.3 87 21.3Q81.58 21.3 78.25 31.1Z",
      "M74.5 24.77Q78.25 11.42 87 11.42Q98.67 11.42 98.67 31.45C98.67 44.06 92.83 56.68 81.17 78.94L99.5 78.94L99.5 87.1L74.5 87.1L74.5 79.68C88.67 52.23 93.67 41.84 93.67 32.19C93.67 24.03 91.17 19.58 87 19.58Q81.58 19.58 78.25 29.97Z",
      "g3x9343",
    ],
    [
      2,
      "d",
      "M74.65 13.6C82.67 13.6 87.21 29 87.21 49.3C87.21 71.7 82.33 86.4 74.3 86.4C66.28 86.4 61.74 71 61.74 50.7C61.74 28.3 66.63 13.6 74.65 13.6ZM73.95 16.4C68.72 16.4 67.33 29.7 67.33 49.3C67.33 70.3 69.42 83.6 75 83.6C80.23 83.6 81.63 70.3 81.63 50.7C81.63 29.7 79.53 16.4 73.95 16.4Z",
      "M75.53 13.6C84.03 13.6 88.84 29 88.84 49.3C88.84 71.7 83.67 86.4 75.16 86.4C66.66 86.4 61.84 71 61.84 50.7C61.84 28.3 67.03 13.6 75.53 13.6ZM74.79 16.4C69.24 16.4 67.77 29.7 67.77 49.3C67.77 70.3 69.99 83.6 75.9 83.6C81.44 83.6 82.93 70.3 82.93 50.7C82.93 29.7 80.7 16.4 74.79 16.4Z",
      "g2x9351",
    ],
    [
      2,
      "d",
      "M74.84 19.2C64.73 19.2 64.73 48.6 74.84 48.6C84.96 48.6 84.96 19.2 74.84 19.2ZM74.84 48.6C63.14 48.6 63.14 80.8 74.84 80.8C86.54 80.8 86.54 48.6 74.84 48.6Z",
      "M74.84 17.7C64.73 17.7 64.73 47.1 74.84 47.1C84.96 47.1 84.96 17.7 74.84 17.7ZM74.84 47.1C63.14 47.1 63.14 79.3 74.84 79.3C86.54 79.3 86.54 47.1 74.84 47.1Z",
      "g0x9349",
    ],
    [
      2,
      "d",
      "M75.18 17.35C64.65 17.35 64.65 48.52 75.18 48.52C85.71 48.52 85.71 17.35 75.18 17.35ZM75.18 48.52C63.01 48.52 63.01 82.65 75.18 82.65C87.36 82.65 87.36 48.52 75.18 48.52Z",
      "M76.39 14.74C65.02 14.74 65.02 48.4 76.39 48.4C87.77 48.4 87.77 14.74 76.39 14.74ZM76.39 48.4C63.25 48.4 63.25 85.26 76.39 85.26C89.55 85.26 89.55 48.4 76.39 48.4Z",
      "g4x9349",
    ],
    [
      2,
      "d",
      "M75.23 20.5L75.23 60.62C75.23 80.09 46.85 78.91 39.23 68.29",
      "M75.23 19L75.23 59.12C75.23 78.59 46.85 77.41 39.23 66.79",
      "g4x9407",
    ],
    [
      2,
      "d",
      "M76.17 29.7L86.17 15L90.75 15L90.75 77.3L98.67 77.3L98.67 85L76.17 85L76.17 77.3L85.75 77.3L85.75 26.9L79.08 36Z",
      "M76.17 31.2L86.17 16.5L90.75 16.5L90.75 78.8L98.67 78.8L98.67 86.5L76.17 86.5L76.17 78.8L85.75 78.8L85.75 28.4L79.08 37.5Z",
      "g3x9342",
    ],
    [
      2,
      "d",
      "M76.4 19.32C85.6 19.32 90.8 29.94 90.8 50C90.8 70.06 85.6 80.68 76.4 80.68C67.2 80.68 62 70.06 62 50C62 29.94 67.2 19.32 76.4 19.32ZM76.4 26.99C70.4 26.99 67.6 34.66 67.6 50C67.6 65.34 70.4 73.01 76.4 73.01C82.4 73.01 85.2 65.34 85.2 50C85.2 34.66 82.4 26.99 76.4 26.99Z",
      "M77.38 19.32C87.14 19.32 92.65 29.94 92.65 50C92.65 70.06 87.14 80.68 77.38 80.68C67.63 80.68 62.12 70.06 62.12 50C62.12 29.94 67.63 19.32 77.38 19.32ZM77.38 26.99C71.02 26.99 68.06 34.66 68.06 50C68.06 65.34 71.02 73.01 77.38 73.01C83.74 73.01 86.71 65.34 86.71 50C86.71 34.66 83.74 26.99 77.38 26.99Z",
      "g0x9321 g0x9331",
    ],
    [
      2,
      "d",
      "M77.58 17.48C88.45 17.48 93.16 26.86 93.16 46.25L93.16 53.75C93.16 73.14 88.45 82.52 77.58 82.52C66.71 82.52 62.35 73.14 62.35 53.75L62.35 46.25C62.35 26.86 66.71 17.48 77.58 17.48ZM77.58 31.24Q71.41 31.24 71.41 44.37L71.41 55.63Q71.41 68.76 77.58 68.76Q84.1 68.76 84.1 55.63L84.1 44.37Q84.1 31.24 77.58 31.24Z",
      "M77.58 15.98C88.45 15.98 93.16 25.36 93.16 44.75L93.16 52.25C93.16 71.64 88.45 81.02 77.58 81.02C66.71 81.02 62.35 71.64 62.35 52.25L62.35 44.75C62.35 25.36 66.71 15.98 77.58 15.98ZM77.58 29.74Q71.41 29.74 71.41 42.87L71.41 54.13Q71.41 67.26 77.58 67.26Q84.1 67.26 84.1 54.13L84.1 42.87Q84.1 29.74 77.58 29.74Z",
      "g4x12890",
    ],
    [
      2,
      "d",
      "M84.71 19.2L82.59 27.6Q80.12 22.7 75.88 22.7C69.88 22.7 67.06 32.5 66.71 48.6Q69.88 39.5 75.88 39.5C82.59 39.5 86.82 48.6 86.82 61.9C86.82 75.9 81.88 86.4 74.82 86.4C66.35 86.4 61.76 73.8 61.76 52.8C61.76 26.9 67.06 13.6 76.24 13.6Q81.53 13.6 84.71 19.2ZM74.82 47.9C70.24 47.9 67.41 54.2 67.41 61.9C67.41 71 70.59 78 74.82 78C79.06 78 81.88 71.7 81.88 62.6C81.88 53.5 79.41 47.9 74.82 47.9Z",
      "M86.19 19.2L83.95 27.6Q81.33 22.7 76.83 22.7C70.47 22.7 67.48 32.5 67.11 48.6Q70.47 39.5 76.83 39.5C83.95 39.5 88.43 48.6 88.43 61.9C88.43 75.9 83.19 86.4 75.71 86.4C66.73 86.4 61.87 73.8 61.87 52.8C61.87 26.9 67.48 13.6 77.21 13.6Q82.82 13.6 86.19 19.2ZM75.71 47.9C70.85 47.9 67.85 54.2 67.85 61.9C67.85 71 71.23 78 75.71 78C80.2 78 83.19 71.7 83.19 62.6C83.19 53.5 80.57 47.9 75.71 47.9Z",
      "g0x9347",
    ],
    [
      2,
      "d",
      "M88.38 21.06L83.7 32.19Q81.53 26.26 75.91 26.26Q68.42 26.26 67.8 44.06Q70.6 37.39 77.78 37.39C85.58 37.39 90.25 45.55 90.25 61.87C90.25 79.68 84.64 88.58 75.59 88.58C64.99 88.58 59.69 77.45 59.69 52.23C59.69 25.51 65.62 11.42 75.91 11.42Q84.01 11.42 88.38 21.06ZM75.28 51.48Q68.42 51.48 68.42 62.61Q68.42 73.74 75.28 73.74Q82.14 73.74 82.14 62.61Q82.14 51.48 75.28 51.48Z",
      "M90.08 21.06L85.12 32.19Q82.82 26.26 76.86 26.26Q68.93 26.26 68.27 44.06Q71.24 37.39 78.85 37.39C87.11 37.39 92.07 45.55 92.07 61.87C92.07 79.68 86.12 88.58 76.53 88.58C65.29 88.58 59.67 77.45 59.67 52.23C59.67 25.51 65.96 11.42 76.86 11.42Q85.45 11.42 90.08 21.06ZM76.2 51.48Q68.93 51.48 68.93 62.61Q68.93 73.74 76.2 73.74Q83.47 73.74 83.47 62.61Q83.47 51.48 76.2 51.48Z",
      "g4x9347",
    ],
    [
      2,
      "d",
      "M90.71 26.99L85.79 35.84Q83.49 31.12 77.57 31.12Q69.69 31.12 69.03 45.28Q71.99 39.97 79.55 39.97C87.76 39.97 92.69 46.46 92.69 59.44C92.69 73.6 86.77 80.68 77.25 80.68C66.08 80.68 60.49 71.83 60.49 51.77C60.49 30.53 66.73 19.32 77.57 19.32Q86.12 19.32 90.71 26.99ZM76.92 51.18Q69.69 51.18 69.69 60.03Q69.69 68.88 76.92 68.88Q84.14 68.88 84.14 60.03Q84.14 51.18 76.92 51.18Z",
      "M93.17 25.15L87.85 34.71Q85.37 29.61 78.98 29.61Q70.47 29.61 69.75 44.9Q72.95 39.17 81.11 39.17C89.98 39.17 95.31 46.18 95.31 60.2C95.31 75.49 88.91 83.13 78.63 83.13C66.57 83.13 60.53 73.58 60.53 51.91C60.53 28.97 67.27 16.87 78.98 16.87Q88.21 16.87 93.17 25.15ZM78.27 51.27Q70.47 51.27 70.47 60.83Q70.47 70.39 78.27 70.39Q86.07 70.39 86.07 60.83Q86.07 51.27 78.27 51.27Z",
      "g4x12977",
    ],
    [
      2,
      "d",
      "M94.59 47.39L102.91 47.39L94.59 58.12Z",
      "M94.59 45.89L102.91 45.89L94.59 56.62Z",
      "g4x20893",
    ],
    [
      2,
      "d",
      "M95.97 23.54Q90.95 70.65 57.51 83.56",
      "M96.93 22.48Q91.71 71.48 56.93 84.9",
      "g3x13022",
    ],
    [
      2,
      "d",
      "M96.41 2.9L102.41 -4.3L108.41 2.9Z",
      "M96.41 1.4L102.41 -5.8L108.41 1.4Z",
      "g2x24178",
    ],
    [2, "stroke-width", "5.77", "8", "g0x9330"],
    [2, "stroke-width", "7.54", "8", "g1x9433"],
    [
      3,
      "d",
      "M103.73 -9.2L111.79 -9.2L103.73 1.2Z",
      "M103.73 -10.7L111.79 -10.7L103.73 -0.3Z",
      "g4x25179",
    ],
    [
      3,
      "d",
      "M103.9 47L109.9 39.8L115.9 47Z",
      "M103.9 45.5L109.9 38.3L115.9 45.5Z",
      "g2x24178",
    ],
    [
      3,
      "d",
      "M108.8 96.17L116.86 96.17L108.8 106.57Z",
      "M107.3 96.17L115.36 96.17L107.3 106.57Z",
      "g4x21585",
    ],
    [
      3,
      "d",
      "M38.89 28.54L80.03 28.54L80.03 76.1",
      "M38.89 27.25L80.03 27.25L80.03 77.67",
      "g4x13045",
    ],
    [
      3,
      "d",
      "M45.74 36.82L51.1 36.82L45.74 43.74Z",
      "M45.74 38.32L51.1 38.32L45.74 45.24Z",
      "g4x38348",
    ],
    [
      3,
      "d",
      "M47.25 76.5L71.25 76.5L71.25 75.24Q64.5 75.24 64.5 71.46L64.5 70.83L54 70.83L54 71.46Q54 75.24 47.25 75.24Z",
      "M48.75 76.5L72.75 76.5L72.75 75.24Q66 75.24 66 71.46L66 70.83L55.5 70.83L55.5 71.46Q55.5 75.24 48.75 75.24Z",
      "g2x9380",
    ],
    [
      3,
      "d",
      "M55.88 46.59Q62.62 34.38 73.12 34.38Q81.38 34.38 81.38 39.16C81.38 43.41 74.62 45 70.88 41.81Q65.62 37.57 57.38 48.19Z",
      "M55.63 46.59Q62.78 34.38 73.91 34.38Q82.66 34.38 82.66 39.16C82.66 43.41 75.5 45 71.53 41.81Q65.96 37.57 57.22 48.19Z",
      "g2x9441",
    ],
    [
      3,
      "d",
      "M62.71 45.36Q62.71 67.98 43.76 77.84",
      "M61.21 45.36Q61.21 67.98 42.26 77.84",
      "g4x13026",
    ],
    [
      3,
      "d",
      "M94.59 71.04L102.91 71.04L94.59 81.77Z",
      "M94.59 69.54L102.91 69.54L94.59 80.27Z",
      "g4x20893",
    ],
    [
      4,
      "d",
      "M107.3 16.3L112.66 16.3L107.3 23.22Z",
      "M107.3 17.8L112.66 17.8L107.3 24.72Z",
      "g4x38348",
    ],
    [
      4,
      "d",
      "M108.63 95.48L116.95 95.48L108.63 106.21Z",
      "M108.63 93.98L116.95 93.98L108.63 104.71Z",
      "g4x20893",
    ],
    [
      4,
      "d",
      "M108.8 98.8L116.86 98.8L108.8 109.2Z",
      "M108.8 97.3L116.86 97.3L108.8 107.7Z",
      "g4x25179",
    ],
    [
      5,
      "d",
      "M107.3 36.82L112.66 36.82L107.3 43.74Z",
      "M107.3 38.32L112.66 38.32L107.3 45.24Z",
      "g4x38348",
    ],
    [
      6,
      "d",
      "M91.1 52.2L96.46 52.2L91.1 59.12Z",
      "M91.1 53.7L96.46 53.7L91.1 60.62Z",
      "g4x38348",
    ],
    [
      7,
      "d",
      "M84.3 77.6L89.66 77.6L84.3 84.52Z",
      "M84.3 79.1L89.66 79.1L84.3 86.02Z",
      "g4x38348",
    ],
  ]);
}

function restore025(text: string) {
  return undoDrawingChanges(text, "0.026", 588, [
    [-1, "cy", "-0.5", "-5", "g1x288"],
    [-1, "cy", "-2", "-1", "g2x304"],
    [-1, "cy", "-2", "-3.5", "g0x7748"],
    [-1, "cy", "-2", "-6.5", "g4x7748"],
    [-1, "cy", "-2", "-8", "g1x550 g1x558 g4x288 g4x7766"],
    [-1, "cy", "-5.5", "-8.5", "g4x379"],
    [-1, "cy", "1", "-0.5", "g4x289"],
    [-1, "cy", "5", "-1", "g0x559 g4x559"],
    [-1, "cy", "5", "2", "g0x7769"],
    [-1, "d", "M12 -11L27 3L42 -11", "M12 -9L27 5L42 -9", "g1x463"],
    [
      -1,
      "d",
      "M12 -2C14.88 16 57.12 16 60 -2",
      "M12 0C14.88 18 57.12 18 60 0",
      "g3x365",
    ],
    [-1, "d", "M12.3 -4L30.83 13", "M12.3 -9L30.83 8", "g0x236"],
    [-1, "d", "M12.56 -11L31.47 6", "M9 -10L32 10", "g2x204"],
    [
      -1,
      "d",
      "M13.5 16Q22.05 -2 36 8Q50.85 18 58.5 0",
      "M13.5 13Q22.05 -5 36 5Q50.85 15 58.5 -3",
      "g3x361",
    ],
    [
      -1,
      "d",
      "M13.5 7Q22.05 -11 36 -1Q50.85 9 58.5 -9",
      "M13.5 5.5Q22.05 -12.5 36 -2.5Q50.85 7.5 58.5 -10.5",
      "g3x195",
    ],
    [-1, "d", "M13.84 -4L34.68 13", "M15.84 -6L36.68 11", "g4x236"],
    [-1, "d", "M16 5L34 -9L52 5", "M16 7L34 -7L52 7", "g3x284"],
    [-1, "d", "M16.83 6L37.63 -11", "M12 10L43 -10", "g2x205"],
    [-1, "d", "M17.17 13L35.7 -4", "M19.17 11L37.7 -6", "g0x237"],
    [
      -1,
      "d",
      "M18 13L30.38 -4M38.25 13L50.62 -4",
      "M18 8L30.38 -9M38.25 8L50.62 -9",
      "g3x369",
    ],
    [-1, "d", "M18 5L36 -9L54 5", "M20 3L38 -11L56 3", "g3x219 g3x293"],
    [
      -1,
      "d",
      "M18.9 12L33.76 -5M43.2 12L58.04 -5",
      "M16.9 10L31.76 -7M41.2 10L56.04 -7",
      "g2x369",
    ],
    [-1, "d", "M19.8 -12L45.46 5", "M19.8 -10L45.46 7", "g3x210"],
    [-1, "d", "M20.07 -5L45.3 12", "M18.07 -7L43.3 10", "g3x236"],
    [-1, "d", "M20.5 -4L41.88 13", "M18.5 -6L39.88 11", "g3x232 g3x242"],
    [-1, "d", "M21.32 13L42.16 -4", "M21.32 11.5L42.16 -5.5", "g4x237"],
    [-1, "d", "M21.62 13L43 -4", "M23.62 11L45 -6", "g2x341"],
    [-1, "d", "M22 12L40 -2L58 12", "M22 7L40 -7L58 7", "g0x251"],
    [-1, "d", "M22.5 -4L43.88 13", "M20.5 -6L41.88 11", "g3x249"],
    [-1, "d", "M22.5 -4L43.88 13", "M22.5 -9L43.88 8", "g3x505"],
    [-1, "d", "M23 -4L44.38 13", "M21 -6L42.38 11", "g0x232"],
    [-1, "d", "M23.5 5L59.5 5", "M25.5 3L61.5 3", "g0x7713"],
    [-1, "d", "M24 -2L42 12L60 -2", "M22 -4L40 10L58 -4", "g4x382"],
    [-1, "d", "M24 -4L45.38 13", "M22 -6L43.38 11", "g2x232"],
    [-1, "d", "M25.5 5L61.5 5", "M25.5 0L61.5 0", "g2x7713"],
    [-1, "d", "M25.96 -6L48.2 11", "M25.96 -11L48.2 6", "g0x249"],
    [-1, "d", "M26.5 -4L47.88 13", "M24.5 -6L45.88 11", "g0x242"],
    [-1, "d", "M26.54 5L52.2 -12", "M26.54 7L52.2 -10", "g3x211"],
    [-1, "d", "M26.7 12L51.93 -5", "M26.7 9L51.93 -8", "g3x237"],
    [-1, "d", "M27 -4L48.38 13", "M25 -6L46.38 11", "g2x249"],
    [-1, "d", "M28.12 13L49.5 -4", "M28.12 11.5L49.5 -5.5", "g3x347"],
    [
      -1,
      "d",
      "M28.12 13L49.5 -4",
      "M28.12 8L49.5 -9",
      "g0x378 g3x324 g3x341 g3x378",
    ],
    [-1, "d", "M28.12 13L49.5 -4", "M30.12 11L51.5 -6", "g3x233 g3x243 g3x250"],
    [-1, "d", "M28.12 6L49.5 -11", "M28.12 8L49.5 -9", "g3x205"],
    [-1, "d", "M28.12 9L49.5 -8", "M28.12 11L49.5 -6", "g3x193"],
    [-1, "d", "M28.12 9L49.5 -8", "M30.12 7L51.5 -10", "g3x201"],
    [-1, "d", "M28.59 4.5L48.69 -12.5", "M28.59 6.5L48.69 -10.5", "g3x500"],
    [-1, "d", "M28.62 16L50 -1", "M28.62 18L50 1", "g0x263"],
    [-1, "d", "M29.33 6L52.85 -11", "M29.33 8L52.85 -9", "g3x323"],
    [
      -1,
      "d",
      "M29.5 7Q38.05 -11 52 -1Q66.85 9 74.5 -9",
      "M29.5 5.5Q38.05 -12.5 52 -2.5Q66.85 7.5 74.5 -10.5",
      "g0x360",
    ],
    [-1, "d", "M29.62 13L51 -4", "M31.62 11L53 -6", "g2x233"],
    [
      -1,
      "d",
      "M29.86 6L45.09 -11M54.77 6L69.98 -11",
      "M29.86 4.5L45.09 -12.5M54.77 4.5L69.98 -12.5",
      "g0x368",
    ],
    [-1, "d", "M3 -7L41 -7", "M1 -9L39 -9", "g0x298"],
    [-1, "d", "M3 -7L42 -7", "M3 -8.5L42 -8.5", "g2x298"],
    [-1, "d", "M30.62 13L52 -4", "M32.62 11L54 -6", "g0x233"],
    [-1, "d", "M31 -11L52.38 6", "M31 -9L52.38 8", "g1x200"],
    [-1, "d", "M31 12L49 -2L67 12", "M31 7L49 -7L67 7", "g4x251"],
    [-1, "d", "M32.12 13L53.5 -4", "M34.12 11L55.5 -6", "g0x324"],
    [-1, "d", "M32.12 14.5L53.5 -2.5", "M34.12 12.5L55.5 -4.5", "g0x250"],
    [-1, "d", "M32.15 -4L55.67 13", "M32.15 -5.5L55.67 11.5", "g4x505"],
    [
      -1,
      "d",
      "M32.5 7Q41.05 -11 55 -1Q69.85 9 77.5 -9",
      "M34.5 5Q43.05 -13 57 -3Q71.85 7 79.5 -11",
      "g0x213",
    ],
    [-1, "d", "M32.62 13L54 -4", "M34.62 11L56 -6", "g2x250"],
    [-1, "d", "M33.5 -6.5L54.88 10.5", "M31.5 -8.5L52.88 8.5", "g4x232"],
    [-1, "d", "M33.62 109.5L24.62 126.5", "M31.62 111.5L22.62 128.5", "g0x539"],
    [-1, "d", "M34.4 -4L77.6 -4", "M34.4 -9L77.6 -9", "g2x7712"],
    [-1, "d", "M34.5 -2L70.5 -2", "M34.5 -7L70.5 -7", "g1x7712"],
    [-1, "d", "M35 8L53 -6L71 8", "M35 10L53 -4L71 10", "g0x292"],
    [-1, "d", "M35.12 108L26.12 125", "M35.12 113L26.12 130", "g2x539"],
    [-1, "d", "M35.33 13L58.85 -4", "M37.33 11L60.85 -6", "g4x378"],
    [
      -1,
      "d",
      "M35.48 99L28.05 109C52.8 109 42.9 128 21.87 122",
      "M35.48 97.5L28.05 107.5C52.8 107.5 42.9 126.5 21.87 120.5",
      "g4x355",
    ],
    [-1, "d", "M36 -4L57.38 13", "M34 -6L55.38 11", "g4x242"],
    [-1, "d", "M36 -7L90 -7", "M36 -8.5L90 -8.5", "g4x362"],
    [-1, "d", "M36.62 6L58 -11", "M36.62 8L58 -9", "g1x201"],
    [-1, "d", "M36.83 13L60.35 -4", "M36.83 15L60.35 -2", "g2x501"],
    [-1, "d", "M37 -6L53 7L69 -6", "M37 -4L53 9L69 -4", "g0x327"],
    [-1, "d", "M38.33 14.5L61.85 -2.5", "M40.33 12.5L63.85 -4.5", "g4x233"],
    [
      -1,
      "d",
      "M38.5 7Q47.05 -11 61 -1Q75.85 9 83.5 -9",
      "M38.5 9Q47.05 -9 61 1Q75.85 11 83.5 -7",
      "g4x360",
    ],
    [
      -1,
      "d",
      "M4.8 16Q12.1 -2 24 8Q36.67 18 43.2 0",
      "M4.8 18Q12.1 0 24 10Q36.67 20 43.2 2",
      "g1x297",
    ],
    [
      -1,
      "d",
      "M4.8 8.5Q13.24 -9.5 27 0.5Q41.65 10.5 49.2 -7.5",
      "M4.8 10.5Q13.24 -7.5 27 2.5Q41.65 12.5 49.2 -5.5",
      "g1x296",
    ],
    [-1, "d", "M40.12 6L61.5 -11", "M40.12 8L61.5 -9", "g0x7764"],
    [-1, "d", "M41.04 5L66.7 -12", "M41.04 7L66.7 -10", "g1x193"],
    [-1, "d", "M41.12 13L62.5 -4", "M41.12 8L62.5 -9", "g4x250"],
    [-1, "d", "M41.12 13L62.5 -4", "M43.12 11L64.5 -6", "g4x324"],
    [
      -1,
      "d",
      "M41.62 108L32.62 125",
      "M41.62 113L32.62 130",
      "g3x536 g3x538 g3x539",
    ],
    [-1, "d", "M42.33 6L65.85 -11", "M42.33 8L65.85 -9", "g4x201"],
    [-1, "d", "M45.15 -11L68.67 6", "M45.15 -9L68.67 8", "g4x504"],
    [-1, "d", "M45.33 6L68.85 -11", "M45.33 8L68.85 -9", "g4x7764"],
    [-1, "d", "M47.62 108L38.62 125", "M47.62 113L38.62 130", "g2x536"],
    [
      -1,
      "d",
      "M49.25 100.5L42.5 110.5C65 110.5 56 129.5 36.88 123.5",
      "M47.25 98.5L40.5 108.5C63 108.5 54 127.5 34.88 121.5",
      "g0x354",
    ],
    [
      -1,
      "d",
      "M5 -5C7.28 13 40.72 13 43 -5",
      "M5 -6.5C7.28 11.5 40.72 11.5 43 -6.5",
      "g2x301",
    ],
    [-1, "d", "M51.12 109.5L42.12 126.5", "M51.12 111L42.12 128", "g1x536"],
    [-1, "d", "M52.62 108L43.62 125", "M52.62 113L43.62 130", "g0x538"],
    [-1, "d", "M59.12 108L50.12 125", "M59.12 113L50.12 130", "g4x536"],
    [-1, "d", "M60.62 108L51.62 125", "M60.62 113L51.62 130", "g4x538"],
    [-1, "d", "M9 -7L63 -7", "M9 -8.5L63 -8.5", "g3x256"],
    [-1, "r", "12.49", "13", "g4x289"],
    [-1, "r", "4.82", "13", "g2x304"],
    [-1, "r", "5.5", "12", "g0x559"],
    [-1, "r", "5.5", "12.5", "g0x7748"],
    [-1, "r", "5.5", "8.5", "g0x7769"],
    [-1, "r", "5.68", "7.5", "g1x550 g1x558"],
    [-1, "r", "7.05", "12", "g4x559"],
    [-1, "r", "7.05", "7.5", "g4x279 g4x288 g4x7766"],
    [-1, "r", "7.05", "8.5", "g4x7748"],
    [-1, "stroke-width", "10", "11", "g0x232 g3x232 g3x242"],
    [-1, "stroke-width", "10", "12", "g0x250"],
    [-1, "stroke-width", "10", "14", "g2x237"],
    [-1, "stroke-width", "10", "15", "g2x501"],
    [-1, "stroke-width", "10.94", "12", "g4x200"],
    [-1, "stroke-width", "10.99", "13", "g4x377"],
    [-1, "stroke-width", "11.47", "12", "g4x467"],
    [-1, "stroke-width", "11.52", "15", "g0x251 g0x7764"],
    [-1, "stroke-width", "12", "13", "g3x193 g4x237 g4x282"],
    [-1, "stroke-width", "12", "14", "g4x504 g4x7764"],
    [-1, "stroke-width", "12", "15", "g3x201 g3x202 g4x205"],
    [-1, "stroke-width", "14", "15", "g0x204 g2x206 g3x204 g3x467"],
    [-1, "stroke-width", "5.6", "11", "g2x536"],
    [-1, "stroke-width", "5.6", "14", "g2x204 g2x7713"],
    [-1, "stroke-width", "5.6", "8", "g2x341"],
    [
      -1,
      "stroke-width",
      "5.6",
      "9.5",
      "g2x232 g2x233 g2x249 g2x250 g2x378 g2x500",
    ],
    [-1, "stroke-width", "6.3", "11", "g3x324"],
    [-1, "stroke-width", "6.3", "14", "g3x205 g3x505 g3x538"],
    [-1, "stroke-width", "6.3", "15", "g3x250"],
    [-1, "stroke-width", "6.3", "8", "g3x249 g3x341 g3x347 g3x378"],
    [
      -1,
      "stroke-width",
      "6.3",
      "9.5",
      "g3x219 g3x233 g3x243 g3x293 g3x369 g3x536 g3x539",
    ],
    [-1, "stroke-width", "6.4", "12", "g0x7713"],
    [-1, "stroke-width", "6.4", "14", "g0x236 g0x237"],
    [-1, "stroke-width", "6.4", "8", "g0x324 g0x378"],
    [-1, "stroke-width", "6.4", "9.5", "g0x233 g0x242"],
    [-1, "stroke-width", "6.44", "13", "g2x539"],
    [-1, "stroke-width", "6.5", "12", "g2x205"],
    [-1, "stroke-width", "6.6", "14", "g1x201"],
    [-1, "stroke-width", "6.6", "8", "g1x200"],
    [-1, "stroke-width", "6.6", "9.5", "g1x218 g1x7712"],
    [-1, "stroke-width", "6.83", "11", "g2x7712"],
    [-1, "stroke-width", "6.83", "8", "g2x369"],
    [-1, "stroke-width", "7.04", "9.5", "g0x368"],
    [-1, "stroke-width", "7.36", "11", "g0x538"],
    [-1, "stroke-width", "7.4", "15", "g3x195"],
    [-1, "stroke-width", "7.4", "8", "g3x361"],
    [-1, "stroke-width", "7.6", "13", "g3x486"],
    [-1, "stroke-width", "7.6", "14", "g0x360"],
    [-1, "stroke-width", "7.6", "15", "g0x213"],
    [-1, "stroke-width", "7.6", "9.5", "g2x301 g3x282"],
    [-1, "stroke-width", "7.69", "11", "g3x210"],
    [-1, "stroke-width", "7.69", "13", "g3x211"],
    [-1, "stroke-width", "7.7", "13", "g0x282"],
    [-1, "stroke-width", "7.8", "11", "g1x463"],
    [-1, "stroke-width", "7.87", "9.5", "g0x249"],
    [-1, "stroke-width", "8", "11", "g0x539"],
    [-1, "stroke-width", "8", "14", "g0x263"],
    [-1, "stroke-width", "8", "15", "g3x323"],
    [-1, "stroke-width", "8", "9.5", "g0x218 g1x296 g1x536"],
    [-1, "stroke-width", "8.05", "9.5", "g1x193"],
    [-1, "stroke-width", "8.13", "15", "g3x504"],
    [-1, "stroke-width", "8.2", "12", "g4x538"],
    [-1, "stroke-width", "8.2", "13", "g4x382"],
    [-1, "stroke-width", "8.2", "14", "g4x242"],
    [-1, "stroke-width", "8.2", "15", "g4x236 g4x250 g4x251"],
    [-1, "stroke-width", "8.2", "9.5", "g4x324"],
    [-1, "stroke-width", "8.32", "13", "g3x237"],
    [-1, "stroke-width", "8.32", "9.5", "g3x236"],
    [-1, "stroke-width", "8.6", "9.5", "g0x467"],
    [-1, "stroke-width", "8.82", "13", "g3x500"],
    [-1, "stroke-width", "8.85", "9.5", "g1x297"],
    [-1, "stroke-width", "8.93", "12", "g0x486 g2x362"],
    [-1, "stroke-width", "9.0", "13", "g4x360"],
    [-1, "stroke-width", "9.0", "9.5", "g4x297"],
    [-1, "stroke-width", "9.43", "11", "g4x536"],
    [-1, "stroke-width", "9.51", "11", "g4x268 g4x355"],
    [-1, "stroke-width", "9.51", "13", "g4x201"],
    [
      0,
      "d",
      "M3 14L45 14L45 16.58Q32 16.58 32 23.46L32 90.54Q32 97.42 45 97.42L45 100L3 100L3 97.42Q16 97.42 16 90.54L16 23.46Q16 16.58 3 16.58Z",
      "M3 18L45 18L45 20.58Q32 20.58 32 27.46L32 90.54Q32 97.42 45 97.42L45 100L3 100L3 97.42Q16 97.42 16 90.54L16 27.46Q16 20.58 3 20.58Z",
      "g2x204 g2x205",
    ],
    [
      0,
      "d",
      "M3 14L45 14L45 16.58Q32 16.58 32 23.46L32 90.54Q32 97.42 45 97.42L45 100L3 100L3 97.42Q16 97.42 16 90.54L16 23.46Q16 16.58 3 16.58Z",
      "M3 21L45 21L45 23.58Q32 23.58 32 30.46L32 90.54Q32 97.42 45 97.42L45 100L3 100L3 97.42Q16 97.42 16 90.54L16 30.46Q16 23.58 3 23.58Z",
      "g2x304",
    ],
    [0, "stroke-width", "10.12", "11.5", "g4x65438"],
    [0, "stroke-width", "10.15", "12.5", "g3x65293 g3x65309"],
    [0, "stroke-width", "10.64", "12.5", "g3x8553"],
    [0, "stroke-width", "11.17", "12.5", "g3x65324 g3x65336"],
    [0, "stroke-width", "11.49", "12.5", "g2x65344"],
    [0, "stroke-width", "2.29", "2.98", "g2x40475"],
    [0, "stroke-width", "3.76", "6.5", "g2x65399"],
    [0, "stroke-width", "3.77", "5.66", "g1x35730"],
    [0, "stroke-width", "3.79", "4.93", "g1x30087 g1x32399 g1x36490 g1x36500"],
    [0, "stroke-width", "3.99", "7.18", "g2x22338"],
    [0, "stroke-width", "4.01", "4.61", "g1x22746"],
    [0, "stroke-width", "4.22", "4.85", "g1x39200"],
    [0, "stroke-width", "4.44", "6.66", "g1x29863"],
    [0, "stroke-width", "5.19", "6.5", "g3x8550"],
    [0, "stroke-width", "5.19", "7.5", "g3x8555"],
    [0, "stroke-width", "5.23", "6.01", "g0x23965"],
    [0, "stroke-width", "5.29", "7.94", "g1x37398 g1x37427"],
    [0, "stroke-width", "5.47", "10.5", "g2x65324"],
    [0, "stroke-width", "5.98", "9.5", "g2x65439"],
    [0, "stroke-width", "6.13", "10.5", "g2x65436"],
    [0, "stroke-width", "6.15", "10", "g1x25309"],
    [0, "stroke-width", "6.15", "9.23", "g1x22372"],
    [0, "stroke-width", "6.3", "8.5", "g0x65404"],
    [0, "stroke-width", "6.41", "7.5", "g0x65385 g0x65389"],
    [0, "stroke-width", "6.41", "8.5", "g0x65383 g0x65391"],
    [0, "stroke-width", "6.56", "9.84", "g2x25259"],
    [0, "stroke-width", "6.58", "9.87", "g1x27746"],
    [0, "stroke-width", "6.61", "9.92", "g0x25284"],
    [0, "stroke-width", "6.72", "7.5", "g1x65430"],
    [
      0,
      "stroke-width",
      "6.72",
      "8.5",
      "g1x65382 g1x65403 g1x65432 g1x65435 g1x65436",
    ],
    [0, "stroke-width", "6.72", "9.5", "g1x65420 g1x65429"],
    [0, "stroke-width", "6.78", "10", "g2x25203"],
    [0, "stroke-width", "6.79", "10", "g1x27713"],
    [0, "stroke-width", "6.88", "7.5", "g2x12409 g2x12410 g2x12538"],
    [0, "stroke-width", "6.89", "8.96", "g0x25454"],
    [0, "stroke-width", "6.92", "10.5", "g2x8600 g2x8601"],
    [0, "stroke-width", "6.92", "8.5", "g2x8598 g2x8599"],
    [0, "stroke-width", "6.97", "10.5", "g0x65382"],
    [0, "stroke-width", "6.97", "7.5", "g0x65432"],
    [0, "stroke-width", "6.97", "8.5", "g0x65403 g0x65413 g0x65430"],
    [0, "stroke-width", "6.97", "9.5", "g0x65435"],
    [0, "stroke-width", "7", "10", "g1x30399"],
    [0, "stroke-width", "7", "7.5", "g2x8593"],
    [0, "stroke-width", "7.07", "8.13", "g0x22338"],
    [0, "stroke-width", "7.07", "9.19", "g0x25203"],
    [0, "stroke-width", "7.11", "10", "g1x24181"],
    [0, "stroke-width", "7.22", "9.39", "g1x24029 g1x33401"],
    [0, "stroke-width", "7.24", "9.5", "g0x65439"],
    [0, "stroke-width", "7.4", "10", "g2x35997"],
    [0, "stroke-width", "7.41", "10", "g3x38278"],
    [0, "stroke-width", "7.46", "9.7", "g0x38278"],
    [0, "stroke-width", "7.54", "10.5", "g3x65403 g3x65420 g3x65435"],
    [0, "stroke-width", "7.54", "12.5", "g3x65396 g3x65432"],
    [0, "stroke-width", "7.54", "8.5", "g3x65429"],
    [0, "stroke-width", "7.54", "9.5", "g3x65430"],
    [0, "stroke-width", "7.56", "10.5", "g2x65309"],
    [0, "stroke-width", "7.56", "11.5", "g2x65291"],
    [0, "stroke-width", "7.7", "10", "g2x21449"],
    [0, "stroke-width", "7.7", "12.5", "g0x65402"],
    [0, "stroke-width", "7.76", "10", "g0x23665 g0x24178"],
    [0, "stroke-width", "7.95", "9.5", "g2x65385"],
    [0, "stroke-width", "8.05", "10", "g4x26781 g4x38287"],
    [0, "stroke-width", "8.05", "9.26", "g4x33713 g4x37341"],
    [0, "stroke-width", "8.09", "10", "g3x32594 g3x36791"],
    [0, "stroke-width", "8.11", "10", "g2x27754"],
    [0, "stroke-width", "8.2", "10", "g0x24037"],
    [0, "stroke-width", "8.2", "10.5", "g0x65386"],
    [0, "stroke-width", "8.2", "9.43", "g0x22303"],
    [0, "stroke-width", "8.34", "9.59", "g3x21449"],
    [0, "stroke-width", "8.35", "10", "g4x31046"],
    [0, "stroke-width", "8.38", "9.64", "g2x27746"],
    [0, "stroke-width", "8.6", "9.89", "g3x19977 g3x22763 g3x24037"],
    [0, "stroke-width", "8.71", "12.5", "g0x65396"],
    [0, "stroke-width", "8.84", "10", "g3x20866 g3x21274"],
    [0, "stroke-width", "8.93", "10", "g1x24037"],
    [
      0,
      "stroke-width",
      "9",
      "10",
      "g0x20010 g0x20058 g0x22763 g0x24049 g0x29579 g0x36790 g1x27490 g1x27754 g1x29579 g2x20128 g2x20176 g3x20010 g3x20981 g3x29579 g3x36790",
    ],
    [0, "stroke-width", "9.25", "10", "g4x21534"],
    [0, "stroke-width", "9.5", "10.5", "g0x65309"],
    [0, "stroke-width", "9.5", "11.5", "g0x65291"],
    [0, "stroke-width", "9.72", "10.5", "g1x65291"],
    [1, "stroke-width", "11.01", "12.5", "g1x9372"],
    [1, "stroke-width", "11.62", "12.5", "g4x13031 g4x13041 g4x13047"],
    [1, "stroke-width", "2.95", "10.5", "g2x9431"],
    [1, "stroke-width", "2.95", "6.5", "g2x9425 g2x9434 g2x9440"],
    [1, "stroke-width", "3.44", "7.5", "g2x13014"],
    [1, "stroke-width", "3.5", "6.5", "g2x9382"],
    [1, "stroke-width", "3.6", "8.5", "g2x9402"],
    [1, "stroke-width", "3.76", "6.5", "g2x65429"],
    [1, "stroke-width", "3.76", "7.5", "g2x65382"],
    [1, "stroke-width", "4.82", "6.5", "g1x9343"],
    [1, "stroke-width", "4.82", "8.5", "g1x9344"],
    [1, "stroke-width", "5.02", "11.5", "g2x12981"],
    [1, "stroke-width", "5.02", "6.5", "g2x12982 g2x12983 g2x12985"],
    [1, "stroke-width", "5.02", "8.5", "g2x12977"],
    [1, "stroke-width", "5.02", "9.5", "g2x12987"],
    [1, "stroke-width", "5.19", "5.97", "g2x28601"],
    [1, "stroke-width", "5.35", "11.5", "g3x12979"],
    [1, "stroke-width", "5.35", "6.5", "g3x12991"],
    [1, "stroke-width", "5.35", "7.5", "g3x12986"],
    [1, "stroke-width", "5.35", "8.5", "g3x12977"],
    [1, "stroke-width", "5.35", "9.5", "g3x12987"],
    [1, "stroke-width", "5.47", "10.5", "g1x12883"],
    [1, "stroke-width", "5.47", "11.5", "g1x9326 g1x9330"],
    [1, "stroke-width", "5.47", "12.5", "g1x12885"],
    [1, "stroke-width", "5.47", "6.5", "g2x65337 g3x9430"],
    [1, "stroke-width", "5.47", "7.5", "g1x12881 g1x12886"],
    [1, "stroke-width", "5.47", "8.5", "g1x13025"],
    [1, "stroke-width", "5.47", "9.5", "g1x12889"],
    [1, "stroke-width", "5.55", "12.5", "g1x12893"],
    [1, "stroke-width", "5.55", "6.5", "g1x12890 g1x12891 g1x12991"],
    [1, "stroke-width", "5.55", "7.5", "g1x12977 g1x12980 g1x12983"],
    [1, "stroke-width", "5.55", "9.5", "g1x12894 g1x12979"],
    [1, "stroke-width", "5.61", "11.5", "g2x13043"],
    [1, "stroke-width", "5.61", "12.5", "g2x13054"],
    [
      1,
      "stroke-width",
      "5.61",
      "6.5",
      "g2x13009 g2x13013 g2x13021 g2x13030 g2x13038 g2x13041",
    ],
    [1, "stroke-width", "5.61", "8.5", "g2x13015"],
    [1, "stroke-width", "5.76", "11.5", "g0x13025"],
    [1, "stroke-width", "5.76", "8.5", "g0x13019"],
    [1, "stroke-width", "5.77", "10.5", "g0x12981"],
    [1, "stroke-width", "5.77", "12.5", "g0x12980"],
    [1, "stroke-width", "5.77", "6.5", "g0x12984 g0x12991"],
    [1, "stroke-width", "5.77", "7.5", "g0x12987"],
    [
      1,
      "stroke-width",
      "5.77",
      "8.5",
      "g0x12890 g0x12892 g0x12977 g0x12978 g0x12979 g0x12988 g0x12989",
    ],
    [1, "stroke-width", "5.77", "9.5", "g0x12990"],
    [1, "stroke-width", "5.88", "11.5", "g3x12891"],
    [1, "stroke-width", "5.88", "6.5", "g1x9349"],
    [1, "stroke-width", "6.01", "10.5", "g3x9434 g3x9443"],
    [1, "stroke-width", "6.01", "11.5", "g3x9449"],
    [1, "stroke-width", "6.01", "7.5", "g3x9447"],
    [1, "stroke-width", "6.08", "10.5", "g3x9319"],
    [1, "stroke-width", "6.11", "7.5", "g1x9364 g1x9366"],
    [1, "stroke-width", "6.13", "7.5", "g2x65431"],
    [1, "stroke-width", "6.14", "9.5", "g2x9430"],
    [1, "stroke-width", "6.15", "10.5", "g1x13035 g1x13047 g1x13051"],
    [1, "stroke-width", "6.15", "11.5", "g1x13044 g1x13045"],
    [1, "stroke-width", "6.15", "12.5", "g1x13017"],
    [1, "stroke-width", "6.15", "6.5", "g1x13032 g1x13038 g1x13046"],
    [
      1,
      "stroke-width",
      "6.15",
      "7.5",
      "g1x13009 g1x13021 g1x13024 g1x13026 g1x13028",
    ],
    [1, "stroke-width", "6.15", "8.5", "g1x13018 g1x13027 g1x13049 g1x13054"],
    [1, "stroke-width", "6.15", "9.5", "g1x13053"],
    [1, "stroke-width", "6.17", "8.5", "g2x13035"],
    [1, "stroke-width", "6.19", "9.5", "g1x9420"],
    [1, "stroke-width", "6.26", "10.5", "g3x13025"],
    [1, "stroke-width", "6.26", "7.5", "g3x13019"],
    [1, "stroke-width", "6.36", "11.5", "g1x9384"],
    [1, "stroke-width", "6.38", "10.5", "g0x13009 g0x13035 g0x13045 g0x13046"],
    [1, "stroke-width", "6.38", "11.5", "g0x13024"],
    [1, "stroke-width", "6.38", "12.5", "g0x13047"],
    [1, "stroke-width", "6.38", "6.5", "g0x13016"],
    [
      1,
      "stroke-width",
      "6.38",
      "7.5",
      "g0x13023 g0x13027 g0x13033 g0x13041 g0x13043",
    ],
    [1, "stroke-width", "6.38", "8.5", "g0x13021 g0x13030 g0x13049"],
    [1, "stroke-width", "6.38", "9.5", "g0x13026 g0x13037 g0x13051 g0x13054"],
    [1, "stroke-width", "6.42", "9.5", "g0x9420"],
    [1, "stroke-width", "6.56", "10", "g2x25303"],
    [1, "stroke-width", "6.56", "8.53", "g2x22387"],
    [1, "stroke-width", "6.68", "10.5", "g3x9400 g3x9407"],
    [1, "stroke-width", "6.68", "11.5", "g3x9314 g3x9402 g3x9409"],
    [1, "stroke-width", "6.68", "12.5", "g3x9403"],
    [1, "stroke-width", "6.68", "7.5", "g3x9316"],
    [1, "stroke-width", "6.68", "8.5", "g3x9421"],
    [1, "stroke-width", "6.68", "9.5", "g3x9414 g3x9418 g3x9419"],
    [1, "stroke-width", "6.77", "10.5", "g1x13050"],
    [1, "stroke-width", "6.87", "8.5", "g1x9436"],
    [1, "stroke-width", "6.9", "10.5", "g3x13021"],
    [1, "stroke-width", "6.9", "12.5", "g3x13010 g3x13011"],
    [1, "stroke-width", "6.9", "7.5", "g3x13024 g3x13026 g3x13030 g3x13042"],
    [
      1,
      "stroke-width",
      "6.9",
      "8.5",
      "g3x13015 g3x13031 g3x13034 g3x13044 g3x13046 g3x13053",
    ],
    [
      1,
      "stroke-width",
      "6.9",
      "9.5",
      "g3x13018 g3x13027 g3x13045 g3x13049 g3x13054",
    ],
    [1, "stroke-width", "6.97", "9.5", "g0x9430"],
    [1, "stroke-width", "7.13", "10.5", "g3x9379"],
    [1, "stroke-width", "7.13", "7.5", "g3x9395"],
    [1, "stroke-width", "7.14", "11.5", "g3x9384"],
    [1, "stroke-width", "7.22", "10", "g4x34120"],
    [1, "stroke-width", "7.22", "7.5", "g0x65437"],
    [1, "stroke-width", "7.24", "11.5", "g2x9421"],
    [1, "stroke-width", "7.24", "9.41", "g2x27713"],
    [1, "stroke-width", "7.38", "9.5", "g1x13011"],
    [1, "stroke-width", "7.43", "10.5", "g1x9429"],
    [1, "stroke-width", "7.43", "11.5", "g1x9435"],
    [1, "stroke-width", "7.43", "7.5", "g1x9424"],
    [1, "stroke-width", "7.53", "8.5", "g0x13044"],
    [1, "stroke-width", "7.54", "10.5", "g1x9440"],
    [1, "stroke-width", "7.54", "11.5", "g1x9443"],
    [1, "stroke-width", "7.54", "9.5", "g1x9425"],
    [1, "stroke-width", "7.59", "11.5", "g3x13050"],
    [1, "stroke-width", "7.66", "10.5", "g0x9440 g0x9446"],
    [1, "stroke-width", "7.66", "12.5", "g0x9443"],
    [1, "stroke-width", "7.66", "8.5", "g0x9434"],
    [1, "stroke-width", "7.7", "10", "g2x20156"],
    [1, "stroke-width", "7.73", "9.5", "g2x9395"],
    [1, "stroke-width", "7.82", "10.5", "g3x13022"],
    [1, "stroke-width", "7.88", "8.5", "g3x9399"],
    [1, "stroke-width", "8", "9.2", "g2x33401"],
    [1, "stroke-width", "8.14", "11.5", "g3x13017 g4x9420"],
    [1, "stroke-width", "8.17", "10.5", "g0x13011"],
    [1, "stroke-width", "8.17", "11.5", "g1x9441"],
    [1, "stroke-width", "8.25", "10.5", "g1x9312"],
    [1, "stroke-width", "8.29", "11.5", "g1x9446"],
    [1, "stroke-width", "8.38", "10.5", "g1x9402 g1x9405"],
    [1, "stroke-width", "8.38", "11.5", "g1x9403 g1x9409 g1x9421"],
    [1, "stroke-width", "8.38", "8.5", "g1x9417"],
    [1, "stroke-width", "8.38", "9.5", "g1x9318"],
    [1, "stroke-width", "8.5", "12.5", "g3x13029"],
    [1, "stroke-width", "8.51", "10.5", "g0x9414"],
    [1, "stroke-width", "8.51", "11.5", "g0x9314 g0x9402 g0x9407 g0x9421"],
    [1, "stroke-width", "8.51", "12.5", "g0x9417"],
    [1, "stroke-width", "8.51", "9.5", "g0x9419"],
    [1, "stroke-width", "8.7", "10", "g4x37356"],
    [1, "stroke-width", "8.81", "10.5", "g1x9392"],
    [1, "stroke-width", "9", "10", "g4x38304"],
    [1, "stroke-width", "9", "10.5", "g2x12502"],
    [1, "stroke-width", "9", "11.5", "g2x12505"],
    [1, "stroke-width", "9.09", "9.5", "g0x9373"],
    [1, "stroke-width", "9.38", "10", "g4x27834 g4x34966 g4x34969"],
    [1, "stroke-width", "9.72", "10", "g4x26547"],
    [1, "stroke-width", "9.8", "11.5", "g0x13029"],
    [2, "stroke-width", "11.62", "12.5", "g4x13016 g4x13018"],
    [2, "stroke-width", "4.13", "6.5", "g2x13050"],
    [2, "stroke-width", "4.14", "8.5", "g2x9443"],
    [2, "stroke-width", "4.57", "6.5", "g2x12888"],
    [2, "stroke-width", "4.72", "6.5", "g3x9345 g3x9346 g3x9348"],
    [2, "stroke-width", "4.72", "7.5", "g3x9344"],
    [2, "stroke-width", "4.72", "8.5", "g3x9350"],
    [2, "stroke-width", "4.82", "7.5", "g1x9347"],
    [2, "stroke-width", "4.82", "8.5", "g1x9342"],
    [2, "stroke-width", "4.84", "6.5", "g2x9349"],
    [2, "stroke-width", "4.9", "12.5", "g1x9346"],
    [2, "stroke-width", "4.9", "6.5", "g1x9345"],
    [2, "stroke-width", "4.9", "7.5", "g1x9348"],
    [2, "stroke-width", "4.91", "11.5", "g2x9391"],
    [2, "stroke-width", "5.01", "5.76", "g2x22303"],
    [
      2,
      "stroke-width",
      "5.02",
      "6.5",
      "g2x12884 g2x12885 g2x12986 g2x12988 g2x12990 g2x9325 g2x9330",
    ],
    [2, "stroke-width", "5.02", "8.5", "g2x12883"],
    [2, "stroke-width", "5.03", "6.5", "g2x12989"],
    [2, "stroke-width", "5.05", "6.5", "g1x12989"],
    [2, "stroke-width", "5.05", "8.5", "g1x12888"],
    [2, "stroke-width", "5.09", "10.5", "g0x9344"],
    [2, "stroke-width", "5.09", "11.5", "g0x9346"],
    [2, "stroke-width", "5.09", "6.5", "g0x9348"],
    [2, "stroke-width", "5.09", "8.5", "g0x9350"],
    [2, "stroke-width", "5.11", "6.5", "g2x9369"],
    [2, "stroke-width", "5.25", "8.5", "g0x12888"],
    [2, "stroke-width", "5.35", "10.5", "g3x12883 g3x12893"],
    [2, "stroke-width", "5.35", "11.5", "g3x12984 g3x9324"],
    [
      2,
      "stroke-width",
      "5.35",
      "6.5",
      "g3x12884 g3x12894 g3x12980 g3x12985 g3x12990 g3x9325 g3x9330",
    ],
    [2, "stroke-width", "5.35", "7.5", "g3x12887 g3x12988"],
    [2, "stroke-width", "5.35", "8.5", "g3x12888 g3x12895 g3x9326"],
    [2, "stroke-width", "5.35", "9.5", "g3x12885"],
    [2, "stroke-width", "5.39", "6.5", "g1x9350"],
    [2, "stroke-width", "5.39", "7.5", "g2x9329"],
    [2, "stroke-width", "5.42", "8.5", "g2x13023"],
    [2, "stroke-width", "5.44", "6.5", "g3x9369"],
    [2, "stroke-width", "5.47", "11.5", "g1x9322"],
    [2, "stroke-width", "5.47", "8.5", "g1x12987 g1x9323 g1x9327"],
    [2, "stroke-width", "5.52", "6.5", "g2x12984"],
    [2, "stroke-width", "5.55", "6.5", "g1x12884 g1x12985 g1x12986 g1x9325"],
    [2, "stroke-width", "5.55", "7.5", "g1x12984 g1x9324"],
    [2, "stroke-width", "5.55", "8.5", "g1x12988 g1x9328"],
    [2, "stroke-width", "5.55", "9.5", "g1x12895"],
    [2, "stroke-width", "5.61", "11.5", "g2x13027"],
    [2, "stroke-width", "5.61", "6.5", "g2x9366"],
    [2, "stroke-width", "5.65", "6.5", "g1x9369"],
    [2, "stroke-width", "5.73", "9.5", "g3x9329"],
    [2, "stroke-width", "5.77", "10.5", "g0x12893"],
    [2, "stroke-width", "5.77", "6.5", "g0x12884 g0x12885 g0x12984"],
    [
      2,
      "stroke-width",
      "5.77",
      "7.5",
      "g0x12887 g0x12894 g0x12895 g0x12986 g0x9326",
    ],
    [2, "stroke-width", "6.02", "7.5", "g2x9326"],
    [2, "stroke-width", "6.11", "6.5", "g1x9367"],
    [2, "stroke-width", "6.27", "7.5", "g1x13019"],
    [2, "stroke-width", "6.27", "9.5", "g1x13022"],
    [2, "stroke-width", "6.28", "8.5", "g2x12887"],
    [2, "stroke-width", "6.3", "7.5", "g0x13008"],
    [2, "stroke-width", "6.35", "10.5", "g0x12889"],
    [2, "stroke-width", "6.45", "7.5", "g0x9370"],
    [2, "stroke-width", "6.45", "9.5", "g0x9366"],
    [2, "stroke-width", "6.6", "12.5", "g0x13022"],
    [2, "stroke-width", "7.34", "10.5", "g2x65320"],
    [2, "stroke-width", "7.51", "11.5", "g4x9329"],
    [2, "stroke-width", "7.69", "10.5", "g2x65317"],
    [2, "stroke-width", "7.69", "9.5", "g2x65318"],
    [2, "stroke-width", "7.9", "8.5", "g2x13052"],
    [2, "stroke-width", "7.9", "9.5", "g2x13018"],
    [2, "stroke-width", "8", "10.5", "g2x9381"],
    [2, "stroke-width", "8.65", "11.5", "g2x9436"],
    [2, "stroke-width", "9.09", "10.5", "g4x12889"],
    [3, "stroke-width", "10.56", "11.5", "g2x9422"],
    [3, "stroke-width", "11.62", "12.5", "g4x13011"],
    [3, "stroke-width", "3.25", "7.5", "g1x9351"],
    [3, "stroke-width", "3.44", "6.5", "g2x13053"],
    [3, "stroke-width", "3.58", "6.5", "g1x9341"],
    [3, "stroke-width", "3.69", "7.5", "g1x9321"],
    [3, "stroke-width", "4.39", "8.5", "g3x9351"],
    [3, "stroke-width", "4.6", "12.5", "g2x9403 g2x9409"],
    [3, "stroke-width", "4.83", "6.5", "g3x9341"],
    [3, "stroke-width", "4.98", "10.5", "g3x9321"],
    [3, "stroke-width", "4.98", "8.5", "g3x12890"],
    [3, "stroke-width", "5.59", "8.5", "g2x9384"],
    [3, "stroke-width", "8", "10.5", "g2x9388"],
  ]);
}

function restore024(text: string) {
  return undoDrawingChanges(text, "0.025", 616, [
    [-2, "cy", "-2", "-0.5", "g0x207 g2x207"],
    [-2, "cy", "-2", "-4", "g2x196 g4x214"],
    [-2, "cy", "-2", "-5.5", "g1x207"],
    [-2, "cy", "-2", "1", "g3x7718 g4x196"],
    [-2, "cy", "5", "3", "g1x246"],
    [-2, "cy", "5", "8", "g0x239 g1x239 g2x239"],
    [-2, "r", "5.42", "10.5", "g3x7718"],
    [-2, "r", "6.4", "12", "g2x196"],
    [-2, "r", "6.4", "7.5", "g2x207 g2x239"],
    [-2, "r", "6.7", "7.5", "g0x207 g0x239"],
    [-2, "r", "6.8", "10.5", "g1x207"],
    [-2, "r", "6.8", "12", "g1x246"],
    [-2, "r", "6.8", "7.5", "g1x239"],
    [-2, "r", "7.5", "12", "g4x214"],
    [
      -1,
      "cy",
      "-2",
      "-0.5",
      "g0x207 g1x288 g2x207 g2x266 g2x7766 g2x7768 g3x7768",
    ],
    [-1, "cy", "-2", "-4", "g2x196 g4x214 g4x7714 g4x7715"],
    [
      -1,
      "cy",
      "-2",
      "-5.5",
      "g0x7715 g1x207 g2x379 g2x7690 g4x266 g4x379 g4x7744",
    ],
    [
      -1,
      "cy",
      "-2",
      "1",
      "g0x278 g0x7766 g1x278 g1x379 g1x7744 g2x278 g3x7690 g3x7718 g4x196",
    ],
    [-1, "cy", "1", "-1", "g0x551"],
    [-1, "cy", "1", "-2.5", "g4x551"],
    [-1, "cy", "1", "2.5", "g2x551"],
    [-1, "cy", "4", "0.5", "g0x289 g1x289"],
    [-1, "cy", "5", "1.5", "g4x7749"],
    [-1, "cy", "5", "3", "g1x246"],
    [-1, "cy", "5", "8", "g0x239 g1x239 g2x239 g4x380"],
    [-1, "d", "M10 2L27 16L44 2", "M10 3.5L27 17.5L44 3.5", "g4x464"],
    [
      -1,
      "d",
      "M10.2 -1C11.93 16 66.07 16 67.8 -1",
      "M8.2 -1C9.93 16 64.07 16 65.8 -1",
      "g2x335",
    ],
    [
      -1,
      "d",
      "M10.5 7Q19.05 -11 33 -1Q47.85 9 55.5 -9",
      "M10.5 10Q19.05 -8 33 2Q47.85 12 55.5 -6",
      "g4x296",
    ],
    [
      -1,
      "d",
      "M10.7 14Q23.35 -7 36 7Q51.18 21 61.3 -1",
      "M10.7 17Q23.35 -4 36 10Q51.18 24 61.3 2",
      "g3x297",
    ],
    [-1, "d", "M11.13 -11L31.51 6", "M11.13 -9.5L31.51 7.5", "g0x204"],
    [-1, "d", "M11.5 -2L29.5 12L47.5 -2", "M13.5 -2L31.5 12L49.5 -2", "g2x345"],
    [
      -1,
      "d",
      "M12 -11C14.88 7 57.12 7 60 -11",
      "M10 -11C12.88 7 55.12 7 58 -11",
      "g3x276",
    ],
    [
      -1,
      "d",
      "M12 -11C14.88 7 57.12 7 60 -11",
      "M12 -9.5C14.88 8.5 57.12 8.5 60 -9.5",
      "g3x286",
    ],
    [
      -1,
      "d",
      "M12 -5C14.88 13 57.12 13 60 -5",
      "M10 -5C12.88 13 55.12 13 58 -5",
      "g3x277",
    ],
    [
      -1,
      "d",
      "M12 -5C14.88 13 57.12 13 60 -5",
      "M12 -2C14.88 16 57.12 16 60 -2",
      "g3x365",
    ],
    [
      -1,
      "d",
      "M12.96 8L28.81 -9M38.88 8L54.71 -9",
      "M12.96 9.5L28.81 -7.5M38.88 9.5L54.71 -7.5",
      "g3x368",
    ],
    [
      -1,
      "d",
      "M13.5 16Q22.05 -2 36 8Q50.85 18 58.5 0",
      "M13.5 19Q22.05 1 36 11Q50.85 21 58.5 3",
      "g3x245",
    ],
    [
      -1,
      "d",
      "M13.5 7Q22.05 -11 36 -1Q50.85 9 58.5 -9",
      "M11.5 7Q20.05 -11 34 -1Q48.85 9 56.5 -9",
      "g3x296",
    ],
    [-1, "d", "M13.84 -11L34.68 6", "M15.84 -11L36.68 6", "g1x204"],
    [
      -1,
      "d",
      "M13.86 6L29.09 -11M38.77 6L53.98 -11",
      "M11.86 6L27.09 -11M36.77 6L51.98 -11",
      "g3x336",
    ],
    [
      -1,
      "d",
      "M14.4 -2L32 15L49.6 -2",
      "M14.4 -0.5L32 16.5L49.6 -0.5",
      "g2x353",
    ],
    [-1, "d", "M14.4 2L36 -11L57.6 2", "M12.4 2L34 -11L55.6 2", "g3x194"],
    [-1, "d", "M14.4 3L57.6 3", "M12.4 3L55.6 3", "g3x7713"],
    [
      -1,
      "d",
      "M14.5 -5C17.38 13 59.62 13 62.5 -5",
      "M12.5 -5C15.38 13 57.62 13 60.5 -5",
      "g0x277",
    ],
    [-1, "d", "M16 -2L34 12L52 -2", "M16 -0.5L34 13.5L52 -0.5", "g4x345"],
    [
      -1,
      "d",
      "M16.2 15L36 -2L55.8 15",
      "M16.2 18L36 1L55.8 18",
      "g3x234 g3x244 g3x285",
    ],
    [-1, "d", "M16.5 -2L34.5 12L52.5 -2", "M18.5 -2L36.5 12L54.5 -2", "g0x353"],
    [
      -1,
      "d",
      "M16.88 2Q21.38 -11 36 -2Q49.5 7 55.12 -6",
      "M14.88 2Q19.38 -11 34 -2Q47.5 7 53.12 -6",
      "g3x209",
    ],
    [-1, "d", "M17 -11L36 2L55 -11", "M19 -11L38 2L57 -11", "g3x465"],
    [
      -1,
      "d",
      "M17.12 -11L36 2L54.88 -11",
      "M19.12 -11L38 2L56.88 -11",
      "g3x327",
    ],
    [-1, "d", "M17.17 13L35.7 -4", "M19.17 13L37.7 -4", "g2x237"],
    [-1, "d", "M17.17 6L35.7 -11", "M19.17 6L37.7 -11", "g0x314"],
    [
      -1,
      "d",
      "M17.5 -2L35.5 12L53.5 -2",
      "M17.5 -0.5L35.5 13.5L53.5 -0.5",
      "g1x353",
    ],
    [
      -1,
      "d",
      "M17.5 -5C20.38 13 62.62 13 65.5 -5",
      "M15.5 -5C18.38 13 60.62 13 63.5 -5",
      "g0x287",
    ],
    [
      -1,
      "d",
      "M17.5 16Q26.05 -2 40 8Q54.85 18 62.5 0",
      "M17.5 17.5Q26.05 -0.5 40 9.5Q54.85 19.5 62.5 1.5",
      "g0x245 g0x361",
    ],
    [
      -1,
      "d",
      "M18 -2L36 12L54 -2",
      "M18 -0.5L36 13.5L54 -0.5",
      "g3x353 g3x382 g3x496",
    ],
    [-1, "d", "M18 -2L36 12L54 -2", "M18 1L36 15L54 1", "g0x382 g3x345"],
    [-1, "d", "M18 -9L36 5L54 -9", "M16 -9L34 5L52 -9", "g3x270"],
    [-1, "d", "M18 -9L36 5L54 -9", "M18 -6L36 8L54 -6", "g3x356"],
    [
      -1,
      "d",
      "M18 -9L36 5L54 -9",
      "M18 -7.5L36 6.5L54 -7.5",
      "g3x268 g3x317 g3x352 g3x381 g3x488 g3x489",
    ],
    [-1, "d", "M18 12L36 -2L54 12", "M16 12L34 -2L52 12", "g3x238"],
    [
      -1,
      "d",
      "M18 16Q26.55 -2 40.5 8Q55.35 18 63 0",
      "M18 17.5Q26.55 -0.5 40.5 9.5Q55.35 19.5 63 1.5",
      "g2x361",
    ],
    [-1, "d", "M18 5L36 -9L54 5", "M16 5L34 -9L52 5", "g3x212 g3x284"],
    [-1, "d", "M18 5L36 -9L54 5", "M18 6.5L36 -7.5L54 6.5", "g3x374"],
    [-1, "d", "M18 5L36 -9L54 5", "M18 8L36 -6L54 8", "g3x202"],
    [-1, "d", "M18.08 -9L36 4L53.92 -9", "M16.08 -9L34 4L51.92 -9", "g3x467"],
    [-1, "d", "M18.15 -11L41.67 6", "M18.15 -8L41.67 9", "g4x204"],
    [-1, "d", "M18.4 -10L36 3L53.6 -10", "M16.4 -10L34 3L51.6 -10", "g3x344"],
    [
      -1,
      "d",
      "M18.4 -2L36 15L53.6 -2",
      "M18.4 -0.5L36 16.5L53.6 -0.5",
      "g3x328",
    ],
    [-1, "d", "M18.5 -7L72.5 -7", "M20.5 -7L74.5 -7", "g2x274"],
    [-1, "d", "M18.5 12L36.5 -2L54.5 12", "M16.5 12L34.5 -2L52.5 12", "g2x265"],
    [-1, "d", "M18.7 15L38.5 -2L58.3 15", "M16.7 15L36.5 -2L56.3 15", "g0x234"],
    [
      -1,
      "d",
      "M19 -5C21.76 13 62.24 13 65 -5",
      "M17 -5C19.76 13 60.24 13 63 -5",
      "g1x335",
    ],
    [-1, "d", "M19.32 13L40.16 -4", "M21.32 13L42.16 -4", "g4x237"],
    [-1, "d", "M19.32 6L40.16 -11", "M17.32 6L38.16 -11", "g1x205"],
    [
      -1,
      "d",
      "M19.5 -2L37.5 12L55.5 -2",
      "M19.5 -0.5L37.5 13.5L55.5 -0.5",
      "g2x382",
    ],
    [
      -1,
      "d",
      "M19.5 -5C22.38 13 64.62 13 67.5 -5",
      "M17.5 -5C20.38 13 62.62 13 65.5 -5",
      "g2x287",
    ],
    [
      -1,
      "d",
      "M19.5 12L37.5 -2L55.5 12",
      "M19.5 13.5L37.5 -0.5L55.5 13.5",
      "g2x234",
    ],
    [-1, "d", "M20 -9L38 5L56 -9", "M20 -7.5L38 6.5L56 -7.5", "g0x489"],
    [-1, "d", "M20 113L56 113", "M20 114.5L56 114.5", "g0x7733"],
    [
      -1,
      "d",
      "M20 2L36 16L52 2",
      "M20 3.5L36 17.5L52 3.5",
      "g3x283 g3x462 g3x466 g3x487",
    ],
    [-1, "d", "M20 2L36 16L52 2", "M22 2L38 16L54 2", "g3x468"],
    [-1, "d", "M21 -9L39 5L57 -9", "M21 -7.5L39 6.5L57 -7.5", "g1x489"],
    [-1, "d", "M21 2L37 16L53 2", "M21 5L37 19L53 5", "g2x462"],
    [-1, "d", "M21.2 -2L36 15L50.8 -2", "M19.2 -2L34 15L48.8 -2", "g3x464"],
    [
      -1,
      "d",
      "M21.5 -11C24.38 7 66.62 7 69.5 -11",
      "M21.5 -8C24.38 10 66.62 10 69.5 -8",
      "g2x276",
    ],
    [-1, "d", "M21.5 -9L39.5 5L57.5 -9", "M21.5 -6L39.5 8L57.5 -6", "g2x489"],
    [
      -1,
      "d",
      "M21.5 2L37.5 16L53.5 2",
      "M21.5 3.5L37.5 17.5L53.5 3.5",
      "g2x283",
    ],
    [-1, "d", "M22 -9L40 5L58 -9", "M22 -7.5L40 6.5L58 -7.5", "g0x317 g0x543"],
    [-1, "d", "M22 2L38 16L54 2", "M20 2L36 16L52 2", "g0x462"],
    [-1, "d", "M22.2 15L42 -2L61.8 15", "M22.2 18L42 1L61.8 18", "g1x244"],
    [
      -1,
      "d",
      "M22.4 -2L40 15L57.6 -2",
      "M22.4 -0.5L40 16.5L57.6 -0.5",
      "g0x328",
    ],
    [-1, "d", "M22.5 -11L43.88 6", "M22.5 -8L43.88 9", "g3x192 g3x200"],
    [-1, "d", "M22.5 -11L43.88 6", "M22.5 -9.5L43.88 7.5", "g3x204"],
    [
      -1,
      "d",
      "M22.5 -2L40.5 12L58.5 -2",
      "M22.5 -4.5L40.5 9.5L58.5 -4.5",
      "g1x328",
    ],
    [-1, "d", "M22.5 -4L43.88 13", "M20.5 -4L41.88 13", "g3x232 g3x242"],
    [-1, "d", "M22.5 113L58.5 113", "M22.5 114.5L58.5 114.5", "g2x7695"],
    [
      -1,
      "d",
      "M22.5 2L38.5 16L54.5 2",
      "M22.5 3.5L38.5 17.5L54.5 3.5",
      "g0x283",
    ],
    [-1, "d", "M22.8 -5L48.46 12", "M24.8 -5L50.46 12", "g2x242"],
    [-1, "d", "M23 -7L77 -7", "M25 -7L79 -7", "g0x256"],
    [-1, "d", "M23 -9L41 5L59 -9", "M23 -7.5L41 6.5L59 -7.5", "g1x317"],
    [-1, "d", "M23 2L39 16L55 2", "M23 5L39 19L55 5", "g2x466"],
    [
      -1,
      "d",
      "M23.5 -5C26.5 13 70.5 13 73.5 -5",
      "M25.5 -5C28.5 13 72.5 13 75.5 -5",
      "g4x287",
    ],
    [-1, "d", "M23.5 113L59.5 113", "M23.5 110.5L59.5 110.5", "g2x7753"],
    [
      -1,
      "d",
      "M23.9 -2L41.5 15L59.1 -2",
      "M23.9 -0.5L41.5 16.5L59.1 -0.5",
      "g2x328",
    ],
    [-1, "d", "M23.9 2L45.5 -11L67.1 2", "M23.9 5L45.5 -8L67.1 5", "g2x202"],
    [-1, "d", "M24 -5C27 13 71 13 74 -5", "M26 -5C29 13 73 13 76 -5", "g4x365"],
    [-1, "d", "M24 -9L42 5L60 -9", "M22 -9L40 5L58 -9", "g2x317"],
    [-1, "d", "M24 -9L42 5L60 -9", "M24 -7.5L42 6.5L60 -7.5", "g2x352"],
    [-1, "d", "M24 2L40 16L56 2", "M24 5L40 19L56 5", "g0x468"],
    [-1, "d", "M24 2L40 16L56 2", "M26 2L42 16L58 2", "g0x466"],
    [-1, "d", "M24 5L42 -9L60 5", "M22 5L40 -9L58 5", "g2x293"],
    [-1, "d", "M24.12 13L45.5 -4", "M24.12 10.5L45.5 -6.5", "g2x347"],
    [-1, "d", "M24.33 6L47.85 -11", "M24.33 7.5L47.85 -9.5", "g4x205"],
    [
      -1,
      "d",
      "M24.4 -2L42 15L59.6 -2",
      "M24.4 -0.5L42 16.5L59.6 -0.5",
      "g2x543",
    ],
    [
      -1,
      "d",
      "M24.5 -5C27.5 13 71.5 13 74.5 -5",
      "M24.5 -3.5C27.5 14.5 71.5 14.5 74.5 -3.5",
      "g4x335",
    ],
    [
      -1,
      "d",
      "M24.5 2L40.5 16L56.5 2",
      "M24.5 3.5L40.5 17.5L56.5 3.5",
      "g2x468",
    ],
    [-1, "d", "M24.5 5L60.5 5", "M24.5 2.5L60.5 2.5", "g1x7713"],
    [-1, "d", "M25 -4L46.38 13", "M23 -4L44.38 13", "g0x232"],
    [-1, "d", "M25 2L40 16L55 2", "M25 3.5L40 17.5L55 3.5", "g1x283"],
    [-1, "d", "M25 2L40 16L55 2", "M25 5L40 19L55 5", "g1x462"],
    [-1, "d", "M25.5 2L40.5 16L55.5 2", "M25.5 5L40.5 19L55.5 5", "g1x468"],
    [
      -1,
      "d",
      "M25.5 2L41.5 16L57.5 2",
      "M25.5 3.5L41.5 17.5L57.5 3.5",
      "g0x487",
    ],
    [
      -1,
      "d",
      "M25.5 5L43.5 -9L61.5 5",
      "M25.5 6.5L43.5 -7.5L61.5 6.5",
      "g0x202",
    ],
    [
      -1,
      "d",
      "M25.6 -10C27.18 8 76.82 8 78.4 -10",
      "M25.6 -8.5C27.18 9.5 76.82 9.5 78.4 -8.5",
      "g0x364",
    ],
    [
      -1,
      "d",
      "M25.95 99L20.1 109C39.6 109 31.8 128 15.22 122",
      "M27.95 99L22.1 109C41.6 109 33.8 128 17.22 122",
      "g0x316",
    ],
    [
      -1,
      "d",
      "M26 -11C28.88 7 71.12 7 74 -11",
      "M26 -9.5C28.88 8.5 71.12 8.5 74 -9.5",
      "g0x258",
    ],
    [
      -1,
      "d",
      "M26.5 -11L45.5 2L64.5 -11",
      "M24.5 -11L43.5 2L62.5 -11",
      "g2x282",
    ],
    [-1, "d", "M26.5 -4L47.88 13", "M24.5 -4L45.88 13", "g0x505"],
    [-1, "d", "M26.5 -4L47.88 13", "M26.5 -6.5L47.88 10.5", "g1x232"],
    [-1, "d", "M26.5 -9L44.5 5L62.5 -9", "M24.5 -9L42.5 5L60.5 -9", "g4x489"],
    [-1, "d", "M26.5 113L62.5 113", "M26.5 114.5L62.5 114.5", "g4x7733"],
    [
      -1,
      "d",
      "M26.5 16Q35.05 -2 49 8Q63.85 18 71.5 0",
      "M26.5 17.5Q35.05 -0.5 49 9.5Q63.85 19.5 71.5 1.5",
      "g4x361",
    ],
    [-1, "d", "M26.62 13L48 -4", "M24.62 13L46 -4", "g0x347"],
    [
      -1,
      "d",
      "M26.9 4Q40.7 -17 54.5 -3Q71.06 11 82.1 -11",
      "M26.9 5.5Q40.7 -15.5 54.5 -1.5Q71.06 12.5 82.1 -9.5",
      "g2x360",
    ],
    [-1, "d", "M27 -4L48.38 13", "M27 -6.5L48.38 10.5", "g1x249 g1x505"],
    [
      -1,
      "d",
      "M27 16Q35.55 -2 49.5 8Q64.35 18 72 0",
      "M27 17.5Q35.55 -0.5 49.5 9.5Q64.35 19.5 72 1.5",
      "g4x245",
    ],
    [-1, "d", "M27 2L42 16L57 2", "M29 2L44 16L59 2", "g1x466"],
    [-1, "d", "M27.33 6L50.85 -11", "M27.33 9L50.85 -8", "g3x7742"],
    [-1, "d", "M27.33 6L50.85 -11", "M29.33 6L52.85 -11", "g3x323"],
    [
      -1,
      "d",
      "M27.5 -9L45.5 5L63.5 -9",
      "M27.5 -7.5L45.5 6.5L63.5 -7.5",
      "g1x352",
    ],
    [
      -1,
      "d",
      "M27.5 2L42.5 16L57.5 2",
      "M27.5 3.5L42.5 17.5L57.5 3.5",
      "g1x487",
    ],
    [
      -1,
      "d",
      "M27.5 2L43.5 16L59.5 2",
      "M27.5 3.5L43.5 17.5L59.5 3.5",
      "g2x487",
    ],
    [-1, "d", "M28 -4L49.38 13", "M26 -4L47.38 13", "g2x505"],
    [
      -1,
      "d",
      "M28.12 13L49.5 -4",
      "M28.12 14.5L49.5 -2.5",
      "g3x253 g3x263 g3x7743 g3x7765",
    ],
    [-1, "d", "M28.12 13L49.5 -4", "M30.12 13L51.5 -4", "g3x501"],
    [-1, "d", "M28.12 6L49.5 -11", "M28.12 7.5L49.5 -9.5", "g3x221"],
    [
      -1,
      "d",
      "M28.12 6L49.5 -11",
      "M28.12 9L49.5 -8",
      "g3x193 g3x201 g3x262 g3x377 g3x7764",
    ],
    [
      -1,
      "d",
      "M28.6 -10C30.18 8 79.82 8 81.4 -10",
      "M26.6 -10C28.18 8 77.82 8 79.4 -10",
      "g0x334",
    ],
    [-1, "d", "M28.62 13L50 -4", "M28.62 16L50 -1", "g0x263"],
    [-1, "d", "M29 -9L47 5L65 -9", "M27 -9L45 5L63 -9", "g0x381"],
    [-1, "d", "M29 -9L47 5L65 -9", "M31 -9L49 5L67 -9", "g4x317 g4x543"],
    [-1, "d", "M29 113L65 113", "M29 110.5L65 110.5", "g4x7738"],
    [-1, "d", "M29.2 115L68.8 115", "M29.2 116.5L68.8 116.5", "g4x7753"],
    [
      -1,
      "d",
      "M29.5 -11L44.5 3L59.5 -11",
      "M31.5 -11L46.5 3L61.5 -11",
      "g1x282",
    ],
    [-1, "d", "M29.5 -9L47.5 5L65.5 -9", "M31.5 -9L49.5 5L67.5 -9", "g0x344"],
    [-1, "d", "M29.5 113L65.5 113", "M29.5 110.5L65.5 110.5", "g0x7774"],
    [
      -1,
      "d",
      "M29.5 7Q38.05 -11 52 -1Q66.85 9 74.5 -9",
      "M29.5 10Q38.05 -8 52 2Q66.85 12 74.5 -6",
      "g2x195",
    ],
    [
      -1,
      "d",
      "M29.88 9Q34.38 -4 49 5Q62.5 14 68.12 1",
      "M27.88 9Q32.38 -4 47 5Q60.5 14 66.12 1",
      "g4x241",
    ],
    [-1, "d", "M30 -9L48 5L66 -9", "M28 -9L46 5L64 -9", "g1x381"],
    [-1, "d", "M30 2L47 16L64 2", "M30 3.5L47 17.5L64 3.5", "g4x283 g4x462"],
    [-1, "d", "M30.12 13L51.5 -4", "M30.12 14.5L51.5 -2.5", "g0x253"],
    [-1, "d", "M30.12 6L51.5 -11", "M32.12 6L53.5 -11", "g0x7729"],
    [-1, "d", "M30.4 2L52 -11L73.6 2", "M28.4 2L50 -11L71.6 2", "g2x194"],
    [
      -1,
      "d",
      "M30.5 -11C33.38 7 75.62 7 78.5 -11",
      "M30.5 -8C33.38 10 75.62 10 78.5 -8",
      "g2x364",
    ],
    [-1, "d", "M30.5 -9L48.5 5L66.5 -9", "M28.5 -9L46.5 5L64.5 -9", "g1x344"],
    [-1, "d", "M30.54 12L56.2 -5", "M32.54 12L58.2 -5", "g0x243"],
    [-1, "d", "M30.62 13L52 -4", "M32.62 13L54 -4", "g2x253"],
    [
      -1,
      "d",
      "M30.8 -11L50 2L69.2 -11",
      "M30.8 -9.5L50 3.5L69.2 -9.5",
      "g0x461",
    ],
    [-1, "d", "M31 -2L49 12L67 -2", "M31 1L49 15L67 1", "g4x328"],
    [-1, "d", "M31 -9L49 5L67 -9", "M31 -7.5L49 6.5L67 -7.5", "g0x488 g2x381"],
    [-1, "d", "M31.12 6L52.5 -11", "M31.12 7.5L52.5 -9.5", "g1x7729"],
    [-1, "d", "M31.2 3L51 -10L70.8 3", "M33.2 3L53 -10L72.8 3", "g4x202"],
    [-1, "d", "M31.5 113L67.5 113", "M31.5 114.5L67.5 114.5", "g4x7695"],
    [-1, "d", "M31.5 12L49.5 -2L67.5 12", "M33.5 12L51.5 -2L69.5 12", "g4x244"],
    [
      -1,
      "d",
      "M31.5 2L48.5 16L65.5 2",
      "M31.5 3.5L48.5 17.5L65.5 3.5",
      "g4x487",
    ],
    [-1, "d", "M31.62 6L53 -11", "M29.62 6L51 -11", "g2x7729"],
    [-1, "d", "M32 -9L50 5L68 -9", "M32 -7.5L50 6.5L68 -7.5", "g1x488"],
    [-1, "d", "M32 2L49 16L66 2", "M32 3.5L49 17.5L66 3.5", "g4x468"],
    [-1, "d", "M32 5L50 -9L68 5", "M32 8L50 -6L68 8", "g0x194"],
    [-1, "d", "M32.12 13L53.5 -4", "M32.12 14.5L53.5 -2.5", "g0x250"],
    [
      -1,
      "d",
      "M32.5 2L49.5 16L66.5 2",
      "M32.5 3.5L49.5 17.5L66.5 3.5",
      "g4x466",
    ],
    [-1, "d", "M32.5 5L50.5 -9L68.5 5", "M30.5 5L48.5 -9L66.5 5", "g1x194"],
    [-1, "d", "M32.62 13L54 -4", "M32.62 10.5L54 -6.5", "g1x250 g1x324"],
    [-1, "d", "M32.62 13L54 -4", "M32.62 16L54 -1", "g2x7765"],
    [-1, "d", "M33 -9L51 5L69 -9", "M31 -9L49 5L67 -9", "g2x488"],
    [-1, "d", "M33 113L69 113", "M33 110.5L69 110.5", "g2x7732"],
    [-1, "d", "M33.12 13L54.5 -4", "M35.12 13L56.5 -4", "g0x7765 g1x7765"],
    [-1, "d", "M33.12 6L54.5 -11", "M33.12 7.5L54.5 -9.5", "g1x313"],
    [-1, "d", "M33.33 13L56.85 -4", "M35.33 13L58.85 -4", "g4x378"],
    [-1, "d", "M33.5 -4L54.88 13", "M33.5 -6.5L54.88 10.5", "g4x232"],
    [-1, "d", "M33.5 -9L51.5 5L69.5 -9", "M31.5 -9L49.5 5L67.5 -9", "g2x344"],
    [
      -1,
      "d",
      "M33.5 -9L51.5 5L69.5 -9",
      "M33.5 -7.5L51.5 6.5L69.5 -7.5",
      "g0x268",
    ],
    [-1, "d", "M33.5 5L51.5 -9L69.5 5", "M31.5 5L49.5 -9L67.5 5", "g0x264"],
    [-1, "d", "M33.52 -8L54 5L74.48 -8", "M31.52 -8L52 5L72.48 -8", "g1x542"],
    [-1, "d", "M33.62 108L24.62 125", "M33.62 109.5L24.62 126.5", "g0x539"],
    [-1, "d", "M33.62 13L55 -4", "M35.62 13L57 -4", "g2x324"],
    [
      -1,
      "d",
      "M33.75 99Q10.35 126 32.77 124",
      "M33.75 100.5Q10.35 127.5 32.77 125.5",
      "g0x303 g2x303",
    ],
    [
      -1,
      "d",
      "M33.88 2Q38.38 -11 53 -2Q66.5 7 72.12 -6",
      "M31.88 2Q36.38 -11 51 -2Q64.5 7 70.12 -6",
      "g0x209",
    ],
    [-1, "d", "M34 -11L51 3L68 -11", "M32 -11L49 3L66 -11", "g4x282"],
    [-1, "d", "M34 -7L88 -7", "M36 -7L90 -7", "g4x362"],
    [-1, "d", "M34 5L52 -9L70 5", "M34 6.5L52 -7.5L70 6.5", "g0x284"],
    [-1, "d", "M34 5L52 -9L70 5", "M34 8L52 -6L70 8", "g0x219"],
    [-1, "d", "M34.12 6L55.5 -11", "M32.12 6L53.5 -11", "g2x346"],
    [-1, "d", "M34.15 -4L57.67 13", "M32.15 -4L55.67 13", "g4x505"],
    [
      -1,
      "d",
      "M34.5 -11C37.5 7 81.5 7 84.5 -11",
      "M32.5 -11C35.5 7 79.5 7 82.5 -11",
      "g4x286",
    ],
    [-1, "d", "M34.5 -9L52.5 5L70.5 -9", "M32.5 -9L50.5 5L68.5 -9", "g1x268"],
    [-1, "d", "M34.83 13L58.35 -4", "M36.83 13L60.35 -4", "g2x501"],
    [
      -1,
      "d",
      "M35 -11C38 7 82 7 85 -11",
      "M35 -9.5C38 8.5 82 8.5 85 -9.5",
      "g4x258",
    ],
    [-1, "d", "M35 -11L53 3L71 -11", "M33 -11L51 3L69 -11", "g1x467"],
    [-1, "d", "M35 113L71 113", "M35 114.5L71 114.5", "g0x7752"],
    [-1, "d", "M35 5L53 -9L71 5", "M35 8L53 -6L71 8", "g0x292"],
    [
      -1,
      "d",
      "M35 6L47.38 -11M55.25 6L67.62 -11",
      "M35 9L47.38 -8M55.25 9L67.62 -8",
      "g1x368",
    ],
    [-1, "d", "M35.5 -11L50.5 3L65.5 -11", "M35.5 -8L50.5 6L65.5 -8", "g1x461"],
    [
      -1,
      "d",
      "M35.5 -11L54.5 2L73.5 -11",
      "M33.5 -11L52.5 2L71.5 -11",
      "g2x467",
    ],
    [
      -1,
      "d",
      "M35.5 -9L53.5 5L71.5 -9",
      "M35.5 -7.5L53.5 6.5L71.5 -7.5",
      "g4x352",
    ],
    [-1, "d", "M36 -11C39 7 83 7 86 -11", "M38 -11C41 7 85 7 88 -11", "g4x364"],
    [-1, "d", "M36 -11L55 2L74 -11", "M34 -11L53 2L72 -11", "g0x465"],
    [-1, "d", "M36 -9L54 5L72 -9", "M34 -9L52 5L70 -9", "g2x268"],
    [-1, "d", "M36 5L54 -9L72 5", "M36 6.5L54 -7.5L72 6.5", "g1x292"],
    [-1, "d", "M36.08 -9L54 4L71.92 -9", "M34.08 -9L52 4L69.92 -9", "g1x327"],
    [-1, "d", "M36.62 6L58 -11", "M38.62 6L60 -11", "g4x7729"],
    [-1, "d", "M37 -11L58.38 6", "M37 -8L58.38 9", "g1x192"],
    [-1, "d", "M37 -9L53 4L69 -9", "M37 -6L53 7L69 -6", "g0x327"],
    [-1, "d", "M37 -9L55 5L73 -9", "M37 -7.5L55 6.5L73 -7.5", "g4x381"],
    [-1, "d", "M37.2 115L76.8 115", "M37.2 116.5L76.8 116.5", "g4x7774"],
    [-1, "d", "M37.33 13L60.85 -4", "M37.33 14.5L60.85 -2.5", "g4x263"],
    [-1, "d", "M37.5 -11L52.5 3L67.5 -11", "M37.5 -8L52.5 6L67.5 -8", "g1x486"],
    [
      -1,
      "d",
      "M37.5 -9L55.5 5L73.5 -9",
      "M37.5 -7.5L55.5 6.5L73.5 -7.5",
      "g2x270 g2x327 g2x542",
    ],
    [-1, "d", "M37.5 113L73.5 113", "M37.5 110.5L73.5 110.5", "g2x7752"],
    [-1, "d", "M37.5 113L73.5 113", "M37.5 116L73.5 116", "g2x7694"],
    [
      -1,
      "d",
      "M37.5 5L55.5 -9L73.5 5",
      "M37.5 2.5L55.5 -11.5L73.5 2.5",
      "g2x292",
    ],
    [-1, "d", "M37.5 5L55.5 -9L73.5 5", "M37.5 8L55.5 -6L73.5 8", "g2x212"],
    [
      -1,
      "d",
      "M37.5 6L49.88 -11M57.75 6L70.12 -11",
      "M35.5 6L47.88 -11M55.75 6L68.12 -11",
      "g2x336",
    ],
    [-1, "d", "M37.62 6L59 -11", "M35.62 6L57 -11", "g1x346"],
    [-1, "d", "M38 5L56 -9L74 5", "M38 8L56 -6L74 8", "g2x284"],
    [-1, "d", "M38 5L56 -9L74 5", "M40 5L58 -9L76 5", "g1x212"],
    [-1, "d", "M38.33 13L61.85 -4", "M38.33 14.5L61.85 -2.5", "g4x233"],
    [-1, "d", "M39.12 6L60.5 -11", "M41.12 6L62.5 -11", "g4x313"],
    [-1, "d", "M39.5 -9L57.5 5L75.5 -9", "M37.5 -9L55.5 5L73.5 -9", "g4x488"],
    [
      -1,
      "d",
      "M4.8 5Q14.65 -16 24.5 -2Q36.32 12 44.2 -10",
      "M4.8 8Q14.65 -13 24.5 1Q36.32 15 44.2 -7",
      "g2x296",
    ],
    [
      -1,
      "d",
      "M4.8 7Q13.24 -11 27 -1Q41.65 9 49.2 -9",
      "M4.8 8.5Q13.24 -9.5 27 0.5Q41.65 10.5 49.2 -7.5",
      "g1x296",
    ],
    [-1, "d", "M40 -11L56 3L72 -11", "M42 -11L58 3L74 -11", "g2x486"],
    [-1, "d", "M40 113L76 113", "M40 110.5L76 110.5", "g4x7694"],
    [-1, "d", "M40.04 12L65.7 -5", "M42.04 12L67.7 -5", "g4x243"],
    [-1, "d", "M40.12 6L61.5 -11", "M40.12 7.5L61.5 -9.5", "g1x377"],
    [-1, "d", "M40.5 -11L61.88 6", "M40.5 -8L61.88 9", "g1x504"],
    [-1, "d", "M40.7 3L60.5 -10L80.3 3", "M38.7 3L58.5 -10L78.3 3", "g4x264"],
    [-1, "d", "M40.88 -10L64.83 7", "M38.88 -10L62.83 7", "g1x210"],
    [-1, "d", "M41 -11L56 3L71 -11", "M41 -8L56 6L71 -8", "g1x465"],
    [-1, "d", "M41.12 6L62.5 -11", "M41.12 7.5L62.5 -9.5", "g2x377"],
    [-1, "d", "M41.12 6L62.5 -11", "M43.12 6L64.5 -11", "g0x7728"],
    [-1, "d", "M41.5 5L59.5 -9L77.5 5", "M41.5 8L59.5 -6L77.5 8", "g4x284"],
    [
      -1,
      "d",
      "M41.9 5L56.76 -12M66.2 5L81.04 -12",
      "M39.9 5L54.76 -12M64.2 5L79.04 -12",
      "g4x336",
    ],
    [-1, "d", "M42.12 6L63.5 -11", "M42.12 9L63.5 -8", "g1x7728"],
    [-1, "d", "M42.2 115L81.8 115", "M42.2 116.5L81.8 116.5", "g4x7752"],
    [-1, "d", "M42.85 -11L62.09 6", "M42.85 -9.5L62.09 7.5", "g0x210"],
    [
      -1,
      "d",
      "M42.88 2Q47.38 -11 62 -2Q75.5 7 81.12 -6",
      "M42.88 -0.5Q47.38 -13.5 62 -4.5Q75.5 4.5 81.12 -8.5",
      "g4x209",
    ],
    [-1, "d", "M43.12 6L64.5 -11", "M41.12 6L62.5 -11", "g2x7728"],
    [
      -1,
      "d",
      "M43.25 99L36.5 109C59 109 50 128 30.88 122",
      "M45.25 99L38.5 109C61 109 52 128 32.88 122",
      "g0x7697",
    ],
    [
      -1,
      "d",
      "M43.74 -1C43.74 3.97 40.27 8 36 8C31.73 8 28.26 3.97 28.26 -1C28.26 -5.97 31.73 -10 36 -10C40.27 -10 43.74 -5.97 43.74 -1Z",
      "M41.74 -1C41.74 3.97 38.27 8 34 8C29.73 8 26.26 3.97 26.26 -1C26.26 -5.97 29.73 -10 34 -10C38.27 -10 41.74 -5.97 41.74 -1Z",
      "g3x366",
    ],
    [-1, "d", "M44 -9L62 5L80 -9", "M42 -9L60 5L78 -9", "g4x542"],
    [-1, "d", "M44 -9L62 5L80 -9", "M44 -6L62 8L80 -6", "g4x327"],
    [-1, "d", "M44.12 6L65.5 -11", "M44.12 7.5L65.5 -9.5", "g0x500"],
    [-1, "d", "M44.12 6L65.5 -11", "M46.12 6L67.5 -11", "g0x218"],
    [-1, "d", "M45.62 6L67 -11", "M43.62 6L65 -11", "g4x346"],
    [
      -1,
      "d",
      "M45.9 5C45.9 9.97 41.47 14 36 14C30.53 14 26.1 9.97 26.1 5C26.1 0.03 30.53 -4 36 -4C41.47 -4 45.9 0.03 45.9 5Z",
      "M46.9 4L46.14 7.83L43.97 11.07L40.73 13.24L36.9 14L33.07 13.24L29.83 11.07L27.66 7.83L26.9 4L27.66 0.17L29.83 -3.07L33.07 -5.24L36.9 -6L40.73 -5.24L43.97 -3.07L46.14 0.17Z",
      "g3x367",
    ],
    [-1, "d", "M46.12 6L67.5 -11", "M46.12 7.5L67.5 -9.5", "g1x323"],
    [-1, "d", "M46.22 -9L73.59 8", "M46.22 -7.5L73.59 9.5", "g4x210"],
    [-1, "d", "M47.15 -11L70.67 6", "M45.15 -11L68.67 6", "g4x504"],
    [-1, "d", "M47.33 6L70.85 -11", "M45.33 6L68.85 -11", "g4x7764"],
    [-1, "d", "M47.62 7L69 -10", "M49.62 7L71 -10", "g2x323"],
    [
      -1,
      "d",
      "M47.98 99L40.55 109C65.3 109 55.4 128 34.37 122",
      "M45.98 99L38.55 109C63.3 109 53.4 128 32.37 122",
      "g1x350",
    ],
    [
      -1,
      "d",
      "M49.0 5C49.0 9.9707 44.9707 14 40.0 14C35.0293 14 31.0 9.9707 31.0 5C31.0 0.029300000000000104 35.0293 -4 40.0 -4C44.9707 -4 49.0 0.029300000000000104 49.0 5Z",
      "M50 4L49.24 7.83L47.07 11.07L43.83 13.24L40 14L36.17 13.24L32.93 11.07L30.76 7.83L30 4L30.76 0.17L32.93 -3.07L36.17 -5.24L40 -6L43.83 -5.24L47.07 -3.07L49.24 0.17Z",
      "g0x367",
    ],
    [-1, "d", "M49.12 7L70.5 -10", "M51.12 7L72.5 -10", "g4x340"],
    [
      -1,
      "d",
      "M49.25 99L42.5 109C65 109 56 128 36.88 122",
      "M49.25 100.5L42.5 110.5C65 110.5 56 129.5 36.88 123.5",
      "g0x354",
    ],
    [-1, "d", "M49.41 8L76.78 -9", "M49.41 9.5L76.78 -7.5", "g4x500"],
    [
      -1,
      "d",
      "M49.5 5C49.5 9.9707 45.4707 14 40.5 14C35.5293 14 31.5 9.9707 31.5 5C31.5 0.029300000000000104 35.5293 -4 40.5 -4C45.4707 -4 49.5 0.029300000000000104 49.5 5Z",
      "M50.5 4L49.74 7.83L47.57 11.07L44.33 13.24L40.5 14L36.67 13.24L33.43 11.07L31.26 7.83L30.5 4L31.26 0.17L33.43 -3.07L36.67 -5.24L40.5 -6L44.33 -5.24L47.57 -3.07L49.74 0.17Z",
      "g2x367",
    ],
    [-1, "d", "M49.62 6L71 -11", "M51.62 6L73 -11", "g4x7728"],
    [-1, "d", "M5 -4L43 -4", "M5 -6.5L43 -6.5", "g1x299"],
    [-1, "d", "M5 -7L43 -7", "M3 -7L41 -7", "g0x298"],
    [-1, "d", "M5 -7L44 -7", "M3 -7L42 -7", "g2x298"],
    [-1, "d", "M5 -7L49 -7", "M5 -9.5L49 -9.5", "g1x298"],
    [-1, "d", "M5 14L24 -3L43 14", "M5 11.5L24 -5.5L43 11.5", "g2x238"],
    [-1, "d", "M5 15L24 -2L43 15", "M5 16.5L24 -0.5L43 16.5", "g2x309"],
    [
      -1,
      "d",
      "M50.4 5C50.4 9.97 45.97 14 40.5 14C35.03 14 30.6 9.97 30.6 5C30.6 0.03 35.03 -4 40.5 -4C45.97 -4 50.4 0.03 50.4 5Z",
      "M51.4 4L50.64 7.83L48.47 11.07L45.23 13.24L41.4 14L37.57 13.24L34.33 11.07L32.16 7.83L31.4 4L32.16 0.17L34.33 -3.07L37.57 -5.24L41.4 -6L45.23 -5.24L48.47 -3.07L50.64 0.17Z",
      "g1x367",
    ],
    [-1, "d", "M51.12 108L42.12 125", "M51.12 109.5L42.12 126.5", "g1x536"],
    [
      -1,
      "d",
      "M51.25 99Q24.25 126 50.12 124",
      "M51.25 100.5Q24.25 127.5 50.12 125.5",
      "g0x491",
    ],
    [-1, "d", "M51.33 6L74.85 -11", "M51.33 7.5L74.85 -9.5", "g4x193"],
    [-1, "d", "M51.62 13L73 -4", "M51.62 14.5L73 -2.5", "g0x7743"],
    [-1, "d", "M51.67 7L75.62 -10", "M53.67 7L77.62 -10", "g4x262"],
    [-1, "d", "M52.62 6L74 -11", "M54.62 6L76 -11", "g1x7742"],
    [-1, "d", "M54.12 13L75.5 -4", "M56.12 13L77.5 -4", "g2x7743"],
    [
      -1,
      "d",
      "M58.0 5C58.0 9.9707 53.9707 14 49.0 14C44.0293 14 40.0 9.9707 40.0 5C40.0 0.029300000000000104 44.0293 -4 49.0 -4C53.9707 -4 58.0 0.029300000000000104 58.0 5Z",
      "M59 4L58.24 7.83L56.07 11.07L52.83 13.24L49 14L45.17 13.24L41.93 11.07L39.76 7.83L39 4L39.76 0.17L41.93 -3.07L45.17 -5.24L49 -6L52.83 -5.24L56.07 -3.07L58.24 0.17Z",
      "g4x367",
    ],
    [-1, "d", "M6.84 115L41.16 115", "M6.84 116.5L41.16 116.5", "g1x7739"],
    [-1, "d", "M60 5L84 -10", "M62 5L86 -10", "g4x211"],
    [
      -1,
      "d",
      "M61.25 99Q34.25 126 60.12 124",
      "M61.25 100.5Q34.25 127.5 60.12 125.5",
      "g0x260",
    ],
    [-1, "d", "M61.33 6L84.85 -11", "M61.33 9L84.85 -8", "g4x7742"],
    [
      -1,
      "d",
      "M61.57 -2C61.57 2.97 56.61 7 50.5 7C44.39 7 39.43 2.97 39.43 -2C39.43 -6.97 44.39 -11 50.5 -11C56.61 -11 61.57 -6.97 61.57 -2Z",
      "M63.57 -2C63.57 2.97 58.61 7 52.5 7C46.39 7 41.43 2.97 41.43 -2C41.43 -6.97 46.39 -11 52.5 -11C58.61 -11 63.57 -6.97 63.57 -2Z",
      "g1x197",
    ],
    [
      -1,
      "d",
      "M63.25 99Q36.25 126 62.12 124",
      "M63.25 100.5Q36.25 127.5 62.12 125.5",
      "g0x370",
    ],
    [
      -1,
      "d",
      "M66.25 99Q39.25 126 65.12 124",
      "M66.25 100.5Q39.25 127.5 65.12 125.5",
      "g0x490",
    ],
    [
      -1,
      "d",
      "M7.2 -10C8.93 7 63.07 7 64.8 -10",
      "M7.2 -7C8.93 10 63.07 10 64.8 -7",
      "g3x300",
    ],
    [
      -1,
      "d",
      "M7.2 -10C8.93 7 63.07 7 64.8 -10",
      "M7.2 -8.5C8.93 8.5 63.07 8.5 64.8 -8.5",
      "g3x258",
    ],
    [-1, "d", "M7.69 115L46.3 115", "M7.69 116.5L46.3 116.5", "g4x7739"],
    [-1, "d", "M8 2L24 16L40 2", "M10 2L26 16L42 2", "g0x464"],
    [-1, "d", "M8 2L24 16L40 2", "M8 5L24 19L40 5", "g2x464"],
    [-1, "d", "M8.4 -2L24 12L39.6 -2", "M8.4 1L24 15L39.6 1", "g2x496"],
    [-1, "d", "M8.4 113L39.6 113", "M8.4 110.5L39.6 110.5", "g0x7739 g2x7739"],
    [-1, "d", "M8.4 12L24 -2L39.6 12", "M8.4 9.5L24 -4.5L39.6 9.5", "g0x238"],
    [
      -1,
      "d",
      "M8.57 5L24.5 -9L40.42 5",
      "M8.57 6.5L24.5 -7.5L40.42 6.5",
      "g2x206",
    ],
    [
      -1,
      "d",
      "M8.93 -2L25.5 12L42.08 -2",
      "M8.93 -0.5L25.5 13.5L42.08 -0.5",
      "g0x345",
    ],
    [-1, "d", "M9 2L24 16L39 2", "M9 3.5L24 17.5L39 3.5", "g1x464"],
    [-1, "d", "M9.4 -2L27 15L44.6 -2", "M9.4 -0.5L27 16.5L44.6 -0.5", "g4x496"],
    [-1, "d", "M9.45 -2L27 12L44.55 -2", "M11.45 -2L29 12L46.55 -2", "g1x345"],
    [-1, "d", "M9.45 12L27 -2L44.55 12", "M7.45 12L25 -2L42.55 12", "g4x309"],
    [
      -1,
      "d",
      "M9.6 -10C11.18 8 60.82 8 62.4 -10",
      "M9.6 -8.5C11.18 9.5 60.82 9.5 62.4 -8.5",
      "g3x364",
    ],
    [
      -1,
      "d",
      "M9.6 -1C11.18 17 60.82 17 62.4 -1",
      "M7.6 -1C9.18 17 58.82 17 60.4 -1",
      "g3x287",
    ],
    [-1, "r", "10.85", "12", "g2x7766"],
    [-1, "r", "4.82", "10.5", "g2x379"],
    [-1, "r", "4.82", "12", "g2x266 g2x278 g2x7768"],
    [-1, "r", "4.82", "7.5", "g2x7690"],
    [-1, "r", "5.42", "10.5", "g3x7718"],
    [-1, "r", "5.42", "12", "g3x7690 g3x7768"],
    [-1, "r", "5.5", "10.5", "g0x278"],
    [-1, "r", "5.5", "7.5", "g0x7715 g0x7766"],
    [-1, "r", "5.68", "12", "g1x278 g1x379 g1x7744"],
    [-1, "r", "6.4", "12", "g2x196"],
    [-1, "r", "6.4", "7.5", "g2x207 g2x239"],
    [-1, "r", "6.59", "7.5", "g1x288"],
    [-1, "r", "6.7", "7.5", "g0x207 g0x239"],
    [-1, "r", "6.8", "10.5", "g1x207"],
    [-1, "r", "6.8", "12", "g1x246"],
    [-1, "r", "6.8", "7.5", "g1x239"],
    [-1, "r", "7.05", "12", "g4x380 g4x7749"],
    [-1, "r", "7.05", "7.5", "g4x266 g4x379 g4x7714 g4x7715"],
    [-1, "r", "7.05", "9", "g4x7744"],
    [-1, "r", "7.2", "9", "g2x551"],
    [-1, "r", "7.5", "12", "g4x214"],
    [-1, "r", "7.5", "9", "g0x551"],
    [-1, "r", "7.95", "12", "g4x551"],
    [-1, "r", "8.25", "12", "g1x289"],
    [-1, "r", "8.8", "12", "g0x289"],
    [-1, "stroke-width", "10", "14", "g4x243"],
    [-1, "stroke-width", "10.11", "12", "g1x7739"],
    [-1, "stroke-width", "10.17", "12", "g1x210"],
    [-1, "stroke-width", "10.58", "14", "g4x340"],
    [-1, "stroke-width", "10.94", "12", "g4x202 g4x264 g4x7764"],
    [-1, "stroke-width", "10.94", "14", "g4x7742"],
    [-1, "stroke-width", "10.97", "14", "g3x7742"],
    [-1, "stroke-width", "10.99", "12", "g4x262"],
    [-1, "stroke-width", "11.1", "12", "g3x245"],
    [-1, "stroke-width", "11.26", "14", "g3x467"],
    [-1, "stroke-width", "11.34", "14", "g3x7764"],
    [-1, "stroke-width", "11.4", "14", "g0x245 g0x361"],
    [-1, "stroke-width", "11.5", "14", "g4x500"],
    [-1, "stroke-width", "11.7", "14", "g2x309"],
    [-1, "stroke-width", "11.88", "14", "g4x245"],
    [-1, "stroke-width", "12.24", "14", "g2x361"],
    [-1, "stroke-width", "12.3", "14", "g4x309"],
    [-1, "stroke-width", "13.12", "14", "g0x202 g0x209 g0x284"],
    [-1, "stroke-width", "13.44", "14", "g2x265"],
    [-1, "stroke-width", "13.5", "14", "g4x361"],
    [-1, "stroke-width", "13.86", "14", "g2x274"],
    [-1, "stroke-width", "13.94", "14", "g2x195"],
    [-1, "stroke-width", "4.09", "8", "g2x367"],
    [-1, "stroke-width", "4.67", "11", "g0x367"],
    [-1, "stroke-width", "5.3", "8", "g1x197"],
    [-1, "stroke-width", "5.34", "8", "g3x367"],
    [
      -1,
      "stroke-width",
      "5.6",
      "10",
      "g2x237 g2x253 g2x317 g2x324 g2x347 g2x381 g2x488 g2x542 g2x7765",
    ],
    [
      -1,
      "stroke-width",
      "5.6",
      "12",
      "g2x284 g2x327 g2x346 g2x505 g2x7728 g2x7729",
    ],
    [
      -1,
      "stroke-width",
      "5.6",
      "14",
      "g2x206 g2x212 g2x234 g2x336 g2x377 g2x7739",
    ],
    [
      -1,
      "stroke-width",
      "5.6",
      "8",
      "g2x268 g2x270 g2x292 g2x293 g2x303 g2x344 g2x345 g2x352 g2x382 g2x489 g2x496 g2x7743",
    ],
    [-1, "stroke-width", "5.99", "11", "g4x367"],
    [-1, "stroke-width", "6.07", "8", "g3x366"],
    [
      -1,
      "stroke-width",
      "6.3",
      "10",
      "g3x232 g3x242 g3x268 g3x345 g3x353 g3x381 g3x501",
    ],
    [-1, "stroke-width", "6.3", "12", "g3x193 g3x201 g3x202 g3x382"],
    [
      -1,
      "stroke-width",
      "6.3",
      "14",
      "g3x192 g3x200 g3x204 g3x212 g3x238 g3x262 g3x284 g3x377",
    ],
    [
      -1,
      "stroke-width",
      "6.3",
      "8",
      "g3x221 g3x253 g3x270 g3x317 g3x352 g3x356 g3x488 g3x489 g3x496 g3x7743 g3x7765",
    ],
    [
      -1,
      "stroke-width",
      "6.4",
      "10",
      "g0x232 g0x250 g0x316 g0x382 g0x7728 g0x7743",
    ],
    [-1, "stroke-width", "6.4", "12", "g0x253 g0x314 g0x353 g0x7729"],
    [
      -1,
      "stroke-width",
      "6.4",
      "14",
      "g0x194 g0x219 g0x238 g0x292 g0x347 g0x500 g0x505",
    ],
    [
      -1,
      "stroke-width",
      "6.4",
      "8",
      "g0x218 g0x263 g0x268 g0x303 g0x317 g0x344 g0x345 g0x354 g0x370 g0x381 g0x488 g0x489 g0x490 g0x491 g0x539 g0x543 g0x7697 g0x7739 g0x7765",
    ],
    [-1, "stroke-width", "6.43", "8", "g1x367"],
    [-1, "stroke-width", "6.5", "8", "g2x328 g2x353 g2x543"],
    [
      -1,
      "stroke-width",
      "6.6",
      "10",
      "g1x205 g1x212 g1x249 g1x268 g1x346 g1x368 g1x504 g1x505",
    ],
    [
      -1,
      "stroke-width",
      "6.6",
      "12",
      "g1x192 g1x194 g1x250 g1x292 g1x313 g1x324 g1x328 g1x7713",
    ],
    [-1, "stroke-width", "6.6", "14", "g1x7728"],
    [
      -1,
      "stroke-width",
      "6.6",
      "8",
      "g1x232 g1x317 g1x344 g1x345 g1x352 g1x353 g1x381 g1x488 g1x489 g1x536 g1x7765",
    ],
    [-1, "stroke-width", "6.8", "10", "g2x462 g2x464 g2x466"],
    [-1, "stroke-width", "6.8", "12", "g2x486"],
    [-1, "stroke-width", "6.8", "8", "g2x283 g2x468 g2x487"],
    [-1, "stroke-width", "6.83", "10", "g2x194 g2x238"],
    [-1, "stroke-width", "6.83", "12", "g2x242"],
    [-1, "stroke-width", "6.83", "14", "g2x202"],
    [-1, "stroke-width", "6.93", "8", "g3x336"],
    [-1, "stroke-width", "7.22", "14", "g2x323"],
    [-1, "stroke-width", "7.24", "8", "g3x263"],
    [-1, "stroke-width", "7.31", "14", "g3x234 g3x244 g3x285 g3x344"],
    [-1, "stroke-width", "7.31", "8", "g3x323 g3x328"],
    [-1, "stroke-width", "7.36", "8", "g0x260"],
    [-1, "stroke-width", "7.4", "14", "g3x296"],
    [-1, "stroke-width", "7.42", "10", "g0x328"],
    [-1, "stroke-width", "7.42", "14", "g0x204 g0x234"],
    [-1, "stroke-width", "7.48", "10", "g2x501"],
    [-1, "stroke-width", "7.6", "10", "g2x364"],
    [-1, "stroke-width", "7.6", "12", "g3x283 g3x466 g3x468 g3x487"],
    [-1, "stroke-width", "7.6", "8", "g2x276 g2x287 g3x462"],
    [-1, "stroke-width", "7.66", "12", "g1x244"],
    [-1, "stroke-width", "7.66", "8", "g1x350"],
    [-1, "stroke-width", "7.69", "10", "g3x194"],
    [-1, "stroke-width", "7.69", "14", "g3x368 g3x7713"],
    [-1, "stroke-width", "7.7", "10", "g0x283 g0x462 g0x466 g0x487"],
    [-1, "stroke-width", "7.7", "12", "g0x464"],
    [-1, "stroke-width", "7.7", "8", "g0x468 g1x296"],
    [-1, "stroke-width", "7.8", "10", "g1x466 g1x487"],
    [-1, "stroke-width", "7.8", "14", "g1x461 g1x464 g1x465 g1x486"],
    [-1, "stroke-width", "7.8", "8", "g1x282 g1x283 g1x462 g1x468"],
    [-1, "stroke-width", "7.89", "10", "g2x296"],
    [-1, "stroke-width", "8", "10", "g1x335"],
    [-1, "stroke-width", "8.05", "14", "g1x542"],
    [-1, "stroke-width", "8.1", "10", "g0x277"],
    [-1, "stroke-width", "8.1", "12", "g0x258 g0x287"],
    [
      -1,
      "stroke-width",
      "8.2",
      "10",
      "g3x276 g3x277 g4x317 g4x328 g4x345 g4x352 g4x488 g4x489 g4x542 g4x543 g4x7694",
    ],
    [
      -1,
      "stroke-width",
      "8.2",
      "12",
      "g3x286 g4x237 g4x284 g4x313 g4x327 g4x7695 g4x7728 g4x7729 g4x7733",
    ],
    [-1, "stroke-width", "8.2", "14", "g3x365 g4x232 g4x244 g4x381"],
    [-1, "stroke-width", "8.26", "12", "g0x327"],
    [-1, "stroke-width", "8.3", "10", "g2x282"],
    [-1, "stroke-width", "8.3", "12", "g2x360"],
    [-1, "stroke-width", "8.32", "10", "g3x374"],
    [-1, "stroke-width", "8.32", "12", "g3x327"],
    [-1, "stroke-width", "8.4", "10", "g2x7732 g2x7752 g2x7753"],
    [-1, "stroke-width", "8.4", "12", "g2x7694 g2x7695"],
    [-1, "stroke-width", "8.45", "10", "g0x7774"],
    [-1, "stroke-width", "8.45", "12", "g0x7733 g0x7752"],
    [-1, "stroke-width", "8.45", "14", "g0x264"],
    [-1, "stroke-width", "8.6", "10", "g1x467"],
    [-1, "stroke-width", "8.7", "10", "g1x298 g1x299"],
    [-1, "stroke-width", "8.71", "10", "g1x204"],
    [
      -1,
      "stroke-width",
      "8.8",
      "10",
      "g4x283 g4x462 g4x464 g4x466 g4x468 g4x487",
    ],
    [-1, "stroke-width", "8.8", "12", "g4x282"],
    [-1, "stroke-width", "8.8", "14", "g0x298"],
    [-1, "stroke-width", "8.82", "14", "g3x464"],
    [-1, "stroke-width", "8.84", "10", "g1x327"],
    [-1, "stroke-width", "8.98", "12", "g0x243"],
    [-1, "stroke-width", "9.0", "14", "g4x296"],
    [-1, "stroke-width", "9.15", "10", "g2x467"],
    [-1, "stroke-width", "9.2", "14", "g0x210"],
    [-1, "stroke-width", "9.27", "10", "g2x335"],
    [-1, "stroke-width", "9.27", "12", "g3x465"],
    [-1, "stroke-width", "9.39", "12", "g0x461 g0x465"],
    [-1, "stroke-width", "9.4", "10", "g0x334"],
    [-1, "stroke-width", "9.4", "12", "g0x364 g4x211"],
    [-1, "stroke-width", "9.43", "12", "g4x346"],
    [-1, "stroke-width", "9.43", "14", "g4x7738"],
    [-1, "stroke-width", "9.5", "10", "g4x258 g4x286"],
    [-1, "stroke-width", "9.5", "12", "g4x287"],
    [-1, "stroke-width", "9.5", "14", "g4x335 g4x364 g4x365"],
    [-1, "stroke-width", "9.51", "10", "g3x287 g4x496 g4x7739 g4x7752 g4x7774"],
    [
      -1,
      "stroke-width",
      "9.51",
      "12",
      "g3x364 g4x204 g4x205 g4x504 g4x505 g4x7753",
    ],
    [-1, "stroke-width", "9.51", "14", "g4x193 g4x233 g4x263 g4x378"],
    [-1, "stroke-width", "9.87", "10", "g3x297"],
    [-1, "stroke-width", "9.9", "10", "g1x323 g1x377 g1x7742"],
    [-1, "stroke-width", "9.9", "12", "g1x7729"],
    [0, "stroke-width", "10.03", "16.5", "g0x12520"],
    [0, "stroke-width", "10.12", "16.5", "g3x12525"],
    [0, "stroke-width", "10.63", "16.5", "g0x12467"],
    [0, "stroke-width", "10.82", "16", "g1x12525"],
    [0, "stroke-width", "10.82", "16.5", "g1x12491"],
    [0, "stroke-width", "10.86", "16.5", "g3x12456"],
    [0, "stroke-width", "11.48", "16.5", "g1x12467"],
    [0, "stroke-width", "11.5", "13", "g3x12491"],
    [0, "stroke-width", "11.9", "16.5", "g0x12456"],
    [0, "stroke-width", "12.6", "16", "g2x12491"],
    [0, "stroke-width", "2.29", "2.66", "g2x32592"],
    [
      0,
      "stroke-width",
      "2.29",
      "3.21",
      "g2x20769 g2x32894 g2x35186 g2x39524 g2x39529",
    ],
    [0, "stroke-width", "2.29", "3.89", "g2x39981 g2x39998"],
    [0, "stroke-width", "2.29", "4.81", "g2x31798 g2x35264"],
    [0, "stroke-width", "2.3", "3.22", "g2x29912"],
    [
      0,
      "stroke-width",
      "2.3",
      "3.91",
      "g2x27489 g2x29563 g2x29910 g2x29975 g2x32346",
    ],
    [0, "stroke-width", "2.3", "4.83", "g2x39491"],
    [0, "stroke-width", "2.43", "2.82", "g2x22194 g2x25880 g2x28670 g2x37858"],
    [0, "stroke-width", "2.43", "5.1", "g2x23363 g2x26296 g2x35318"],
    [0, "stroke-width", "2.56", "2.97", "g2x29560"],
    [0, "stroke-width", "2.56", "3.58", "g2x34137 g2x35606"],
    [0, "stroke-width", "2.56", "5.38", "g2x31146"],
    [0, "stroke-width", "2.69", "3.12", "g2x25136 g2x33222"],
    [0, "stroke-width", "2.69", "3.77", "g2x27277 g2x31133 g2x31422 g2x34183"],
    [0, "stroke-width", "2.69", "5.65", "g2x25005"],
    [0, "stroke-width", "2.75", "3.85", "g2x35731"],
    [0, "stroke-width", "2.82", "3.27", "g2x20698"],
    [0, "stroke-width", "2.82", "4.79", "g2x28550"],
    [0, "stroke-width", "2.82", "5.92", "g2x23970"],
    [0, "stroke-width", "2.84", "3.98", "g2x22756"],
    [0, "stroke-width", "2.95", "3.42", "g2x23965 g2x25634"],
    [0, "stroke-width", "2.95", "4.13", "g2x20709 g2x28601"],
    [0, "stroke-width", "2.95", "5.02", "g2x22705 g2x25640"],
    [0, "stroke-width", "2.95", "6.2", "g2x25720"],
    [0, "stroke-width", "3", "4.2", "g2x35148"],
    [0, "stroke-width", "3.02", "3.5", "g2x31155"],
    [0, "stroke-width", "3.08", "3.57", "g2x33912"],
    [0, "stroke-width", "3.08", "4.31", "g2x28418"],
    [0, "stroke-width", "3.21", "3.72", "g2x20676"],
    [0, "stroke-width", "3.21", "5.46", "g2x22570"],
    [0, "stroke-width", "3.21", "6.74", "g2x25557"],
    [0, "stroke-width", "3.47", "5.9", "g2x24666"],
    [0, "stroke-width", "3.6", "6.12", "g2x25346 g2x34444"],
    [0, "stroke-width", "3.6", "7.56", "g2x26155"],
    [0, "stroke-width", "3.73", "6.34", "g2x25303"],
    [0, "stroke-width", "3.73", "7.83", "g2x25284 g2x25309"],
    [0, "stroke-width", "3.77", "5.28", "g1x37944 g1x40687"],
    [0, "stroke-width", "3.79", "5.31", "g1x37971 g1x40677"],
    [
      0,
      "stroke-width",
      "3.79",
      "7.96",
      "g1x29910 g1x37848 g1x37942 g1x39230 g1x39243 g1x39848",
    ],
    [0, "stroke-width", "3.86", "6.56", "g2x25259 g2x26464 g2x32922"],
    [0, "stroke-width", "3.86", "8.11", "g2x24535 g2x27754 g2x28790"],
    [0, "stroke-width", "3.95", "8.3", "g2x36791"],
    [0, "stroke-width", "3.99", "5.59", "g2x21620"],
    [0, "stroke-width", "3.99", "6.78", "g2x25182 g2x25203"],
    [0, "stroke-width", "3.99", "8.38", "g2x27746 g2x28783"],
    [0, "stroke-width", "4.12", "7", "g2x25171"],
    [0, "stroke-width", "4.12", "8.65", "g2x25100"],
    [0, "stroke-width", "4.17", "5.84", "g2x22351"],
    [0, "stroke-width", "4.17", "7.09", "g2x26460"],
    [0, "stroke-width", "4.22", "4.9", "g1x33241"],
    [0, "stroke-width", "4.22", "7.17", "g1x35678"],
    [0, "stroke-width", "4.22", "8.86", "g1x39811"],
    [0, "stroke-width", "4.25", "4.93", "g2x20163"],
    [0, "stroke-width", "4.25", "5.95", "g2x21486"],
    [0, "stroke-width", "4.44", "6.22", "g1x37747 g1x38988"],
    [0, "stroke-width", "4.45", "9", "g2x27712"],
    [0, "stroke-width", "4.51", "5.23", "g2x19969"],
    [0, "stroke-width", "4.51", "9", "g2x20128"],
    [0, "stroke-width", "4.65", "6.51", "g1x28512 g1x38352"],
    [0, "stroke-width", "5.08", "5.89", "g1x28418"],
    [
      0,
      "stroke-width",
      "5.29",
      "6.14",
      "g1x27453 g1x37383 g1x37386 g1x37390 g1x37396 g1x37399 g1x37406 g1x37431",
    ],
    [0, "stroke-width", "5.31", "9", "g2x21520"],
    [0, "stroke-width", "5.51", "7.71", "g1x37348"],
    [0, "stroke-width", "5.62", "7.87", "g3x20709"],
    [0, "stroke-width", "5.72", "8.01", "g1x26801"],
    [0, "stroke-width", "6.01", "9", "g4x38343"],
    [0, "stroke-width", "6.16", "8.62", "g4x36674"],
    [0, "stroke-width", "6.16", "9", "g4x35315"],
    [0, "stroke-width", "6.36", "8.9", "g1x25293"],
    [0, "stroke-width", "6.36", "9", "g1x22369"],
    [0, "stroke-width", "6.38", "7.4", "g2x35997"],
    [0, "stroke-width", "6.38", "8.93", "g0x22399 g0x22444 g0x22484 g0x27834"],
    [0, "stroke-width", "6.58", "9", "g1x35997"],
    [0, "stroke-width", "6.61", "9", "g0x22372"],
    [0, "stroke-width", "6.79", "9", "g1x21513"],
    [0, "stroke-width", "6.87", "9", "g1x27754"],
    [0, "stroke-width", "7", "8.12", "g1x20016"],
    [0, "stroke-width", "7", "9", "g1x24320 g1x29579"],
    [0, "stroke-width", "7.07", "9", "g0x22353"],
    [0, "stroke-width", "7.11", "9", "g3x25309 g3x26505 g3x26547"],
    [0, "stroke-width", "7.14", "8.28", "g0x27752"],
    [0, "stroke-width", "7.18", "8.33", "g2x27735"],
    [0, "stroke-width", "7.22", "8.38", "g1x20156"],
    [0, "stroke-width", "7.24", "8.4", "g2x28784"],
    [0, "stroke-width", "7.3", "9", "g0x36795"],
    [0, "stroke-width", "7.35", "8.53", "g3x26460 g3x26464"],
    [0, "stroke-width", "7.35", "9", "g3x25199"],
    [0, "stroke-width", "7.39", "8.57", "g0x22336 g0x22350"],
    [0, "stroke-width", "7.43", "8.62", "g1x24319"],
    [0, "stroke-width", "7.43", "9", "g1x19969"],
    [0, "stroke-width", "7.47", "8.67", "g2x25098"],
    [0, "stroke-width", "7.48", "16.5", "g2x12467 g2x12518 g2x12520"],
    [0, "stroke-width", "7.53", "8.73", "g0x20016"],
    [0, "stroke-width", "7.53", "9", "g0x29579"],
    [0, "stroke-width", "7.6", "9", "g3x25179 g3x25182"],
    [0, "stroke-width", "7.64", "8.86", "g0x21585 g0x35997 g1x20985"],
    [0, "stroke-width", "7.65", "8.87", "g2x20160"],
    [
      0,
      "stroke-width",
      "7.7",
      "8.93",
      "g1x20102 g1x22303 g1x22763 g1x23376 g1x24037 g2x20164",
    ],
    [0, "stroke-width", "7.7", "9", "g1x27490"],
    [0, "stroke-width", "7.76", "9", "g0x24049 g0x33401"],
    [0, "stroke-width", "7.85", "9", "g3x25100 g3x28784 g3x29577"],
    [0, "stroke-width", "7.88", "9", "g0x27713 g0x29577 g2x20867"],
    [0, "stroke-width", "7.94", "9", "g1x36795 g3x23715 g3x33524"],
    [
      0,
      "stroke-width",
      "8",
      "9",
      "g0x20010 g0x20867 g0x21448 g0x36790 g1x20866 g1x21274 g1x21313 g1x21448 g1x24178 g1x36790 g2x20176 g2x36790 g3x23431 g3x33251",
    ],
    [0, "stroke-width", "8.09", "9", "g3x21482 g3x25098 g3x29579 g3x30399"],
    [0, "stroke-width", "8.2", "15.5", "g1x12456"],
    [0, "stroke-width", "8.2", "16.5", "g1x12518"],
    [0, "stroke-width", "8.2", "9", "g0x22763"],
    [0, "stroke-width", "8.22", "9", "g0x20058 g0x20866"],
    [0, "stroke-width", "8.23", "16.5", "g2x12456 g2x12525"],
    [
      0,
      "stroke-width",
      "8.34",
      "9",
      "g3x20010 g3x20164 g3x24049 g3x24178 g3x36790",
    ],
    [0, "stroke-width", "8.5", "16.5", "g0x12491 g0x12518"],
    [0, "stroke-width", "8.59", "9", "g3x20155 g3x20981"],
    [0, "stroke-width", "8.6", "9", "g3x22303"],
    [0, "stroke-width", "9.2", "16.5", "g3x12467 g3x12518 g3x12520"],
    [0, "stroke-width", "9.35", "16.5", "g0x12525"],
    [0, "stroke-width", "9.68", "16.5", "g1x12520"],
    [1, "stroke-width", "11.5", "16.5", "g2x12456"],
    [1, "stroke-width", "15.5", "16.5", "g4x12467 g4x12518 g4x12525"],
    [1, "stroke-width", "4.02", "4.66", "g2x35723 g2x40852"],
    [1, "stroke-width", "4.28", "4.96", "g2x22751"],
    [1, "stroke-width", "4.5", "6.3", "g2x35657"],
    [1, "stroke-width", "4.59", "16.5", "g2x12520 g2x12525"],
    [1, "stroke-width", "4.73", "8.04", "g2x28518"],
    [1, "stroke-width", "5.19", "6.02", "g2x37478"],
    [1, "stroke-width", "5.7", "6.61", "g4x38369"],
    [1, "stroke-width", "6.06", "16.5", "g2x12467 g2x12518"],
    [1, "stroke-width", "6.56", "7.61", "g2x34425"],
    [1, "stroke-width", "6.56", "9", "g2x26492"],
    [1, "stroke-width", "6.61", "7.67", "g4x34045"],
    [1, "stroke-width", "6.78", "9", "g2x25236"],
    [1, "stroke-width", "7.01", "9", "g2x25179"],
    [1, "stroke-width", "7.22", "9", "g4x31604"],
    [1, "stroke-width", "7.7", "8.93", "g2x24049"],
    [1, "stroke-width", "7.98", "9", "g4x35518"],
    [1, "stroke-width", "8.7", "9", "g4x33907 g4x38304"],
    [2, "stroke-width", "15.5", "16", "g4x12456"],
    [2, "stroke-width", "15.5", "16.5", "g4x12520"],
    [2, "stroke-width", "4.32", "5.01", "g2x22303"],
    [3, "stroke-width", "4.5", "5.22", "g2x38560"],
    [3, "stroke-width", "5.57", "9", "g2x19978"],
    [4, "stroke-width", "7.14", "8.28", "g4x38306"],
  ]);
}

function restore023(text: string) {
  return undoDrawingChanges(text, "0.024", 2623, [
    [-2, "r", "10", "13", "g1x7718"],
    [-2, "r", "4.82", "10.85", "g2x7718 g2x7719"],
    [-2, "r", "5.42", "10.84", "g3x7719"],
    [-2, "r", "5.68", "12.78", "g1x7719"],
    [-2, "r", "6.4", "11.52", "g2x214 g2x246"],
    [-2, "r", "6.4", "12.8", "g2x220 g2x235 g2x252"],
    [-2, "r", "6.4", "8.64", "g2x376"],
    [-2, "r", "6.4", "9.92", "g2x203 g2x255"],
    [-2, "r", "6.7", "10.39", "g0x376 g3x207"],
    [
      -2,
      "r",
      "6.7",
      "12.06",
      "g0x203 g0x235 g0x246 g0x252 g3x203 g3x235 g3x239 g3x246 g3x252 g3x376",
    ],
    [-2, "r", "6.7", "13", "g0x196 g0x220 g3x196 g3x214"],
    [-2, "r", "6.7", "7.77", "g3x220"],
    [-2, "r", "6.7", "9.05", "g0x214 g0x255 g3x255"],
    [-2, "r", "6.8", "12.24", "g1x203 g1x214"],
    [-2, "r", "6.8", "13", "g1x196 g1x220 g1x235"],
    [-2, "r", "6.8", "9.18", "g1x252 g1x255 g1x376"],
    [-2, "r", "7.05", "12.69", "g4x7718"],
    [-2, "r", "7.5", "10.13", "g4x235 g4x246 g4x252"],
    [-2, "r", "7.5", "13", "g4x203 g4x207 g4x220"],
    [-2, "r", "7.5", "8.7", "g4x255"],
    [-2, "r", "7.6", "10.26", "g0x7719"],
    [-2, "r", "9.9", "11.48", "g0x7718"],
    [-1, "r", "10", "13", "g1x7718"],
    [-1, "r", "11.6", "13", "g2x289"],
    [-1, "r", "4.82", "10.85", "g2x7710 g2x7718 g2x7719 g2x7766"],
    [-1, "r", "5.42", "10.84", "g3x7719"],
    [-1, "r", "5.42", "9.76", "g3x7683 g3x7710"],
    [-1, "r", "5.5", "12.38", "g0x266 g0x379 g0x7690 g0x7744 g0x7767 g0x7768"],
    [-1, "r", "5.68", "11.36", "g1x7690"],
    [
      -1,
      "r",
      "5.68",
      "12.78",
      "g1x266 g1x279 g1x380 g1x7719 g1x7745 g1x7749 g1x7766 g1x7767 g1x7768",
    ],
    [-1, "r", "5.68", "6.59", "g1x288"],
    [-1, "r", "5.68", "7.67", "g1x7715"],
    [-1, "r", "6.4", "11.52", "g2x214 g2x246"],
    [-1, "r", "6.4", "12.8", "g2x220 g2x235 g2x252"],
    [-1, "r", "6.4", "8.64", "g2x376"],
    [-1, "r", "6.4", "9.92", "g2x203 g2x255"],
    [-1, "r", "6.7", "10.39", "g0x376 g3x207"],
    [
      -1,
      "r",
      "6.7",
      "12.06",
      "g0x203 g0x235 g0x246 g0x252 g3x203 g3x235 g3x239 g3x246 g3x252 g3x376",
    ],
    [-1, "r", "6.7", "13", "g0x196 g0x220 g3x196 g3x214"],
    [-1, "r", "6.7", "7.77", "g3x220"],
    [-1, "r", "6.7", "9.05", "g0x214 g0x255 g3x255"],
    [-1, "r", "6.8", "12.24", "g1x203 g1x214"],
    [-1, "r", "6.8", "13", "g1x196 g1x220 g1x235"],
    [-1, "r", "6.8", "9.18", "g1x252 g1x255 g1x376"],
    [-1, "r", "7.05", "12.69", "g4x7718 g4x7745"],
    [-1, "r", "7.05", "13", "g4x7768"],
    [-1, "r", "7.3", "13", "g2x7714"],
    [-1, "r", "7.3", "9.86", "g2x7715"],
    [-1, "r", "7.5", "10.13", "g4x235 g4x246 g4x252"],
    [-1, "r", "7.5", "13", "g4x203 g4x207 g4x220"],
    [-1, "r", "7.5", "8.7", "g4x255"],
    [-1, "r", "7.6", "10.26", "g0x7719"],
    [-1, "r", "7.6", "13", "g3x7714"],
    [-1, "r", "7.95", "12.32", "g4x7769"],
    [-1, "r", "8", "10.8", "g3x551"],
    [-1, "r", "8.25", "13", "g1x7769"],
    [-1, "r", "8.5", "11.48", "g2x380 g2x7749 g2x7769"],
    [-1, "r", "8.5", "13", "g2x559"],
    [-1, "r", "8.8", "11.88", "g0x7749"],
    [-1, "r", "8.8", "13", "g0x7745 g3x7715"],
    [-1, "r", "8.9", "13", "g1x559"],
    [-1, "r", "9", "12.15", "g2x7745"],
    [-1, "r", "9.1", "12.29", "g2x279"],
    [-1, "r", "9.25", "12.49", "g4x289 g4x7767"],
    [-1, "r", "9.25", "13", "g4x558"],
    [-1, "r", "9.3", "12.56", "g0x380 g3x380 g3x7745 g3x7749 g3x7767 g3x7769"],
    [-1, "r", "9.3", "13", "g0x279 g3x279 g3x289 g3x559"],
    [-1, "r", "9.6", "12.96", "g2x7767"],
    [-1, "r", "9.9", "11.48", "g0x7718"],
    [-1, "stroke-width", "10", "11.5", "g4x500"],
    [-1, "stroke-width", "10", "14", "g4x7712"],
    [-1, "stroke-width", "10.21", "13.48", "g0x362 g0x562"],
    [-1, "stroke-width", "10.5", "12.08", "g4x275 g4x363 g4x563"],
    [-1, "stroke-width", "10.5", "13.86", "g4x299 g4x332"],
    [-1, "stroke-width", "10.5", "14", "g4x256 g4x274 g4x298 g4x362"],
    [-1, "stroke-width", "4.74", "8.53", "g2x197"],
    [-1, "stroke-width", "4.99", "7.49", "g2x366"],
    [-1, "stroke-width", "5.34", "9", "g3x197"],
    [-1, "stroke-width", "5.59", "6.43", "g1x367"],
    [
      -1,
      "stroke-width",
      "5.6",
      "11.48",
      "g2x221 g2x241 g2x251 g2x374 g2x7687 g2x7733 g2x7774",
    ],
    [-1, "stroke-width", "5.6", "13.44", "g2x264 g2x265 g2x348 g2x349 g2x7738"],
    [
      -1,
      "stroke-width",
      "5.6",
      "6.44",
      "g2x290 g2x302 g2x310 g2x311 g2x325 g2x342 g2x343 g2x355 g2x370 g2x371 g2x491 g2x539 g2x553 g2x7696 g2x7697 g2x7720 g2x7721",
    ],
    [-1, "stroke-width", "5.6", "7.39", "g2x260 g2x326 g2x373 g2x490"],
    [
      -1,
      "stroke-width",
      "5.6",
      "8.4",
      "g2x350 g2x375 g2x7694 g2x7695 g2x7732 g2x7752 g2x7753",
    ],
    [-1, "stroke-width", "5.7", "6.56", "g0x197 g0x366"],
    [-1, "stroke-width", "6.16", "11.09", "g2x7742"],
    [-1, "stroke-width", "6.22", "8.21", "g1x366"],
    [
      -1,
      "stroke-width",
      "6.3",
      "11.34",
      "g3x241 g3x7732 g3x7733 g3x7738 g3x7752 g3x7753 g3x7764 g3x7774",
    ],
    [-1, "stroke-width", "6.3", "12.92", "g3x348 g3x375"],
    [-1, "stroke-width", "6.3", "14", "g3x209 g3x309 g3x349"],
    [
      -1,
      "stroke-width",
      "6.3",
      "7.24",
      "g2x280 g3x260 g3x263 g3x354 g3x355 g3x490 g3x491 g3x7696",
    ],
    [-1, "stroke-width", "6.3", "8.32", "g2x281 g3x373 g3x374"],
    [-1, "stroke-width", "6.4", "11.52", "g0x244 g0x251 g0x293 g0x349 g0x7764"],
    [-1, "stroke-width", "6.4", "13.12", "g0x202 g0x209 g0x284 g0x348"],
    [-1, "stroke-width", "6.4", "14", "g0x241 g0x309 g0x7732 g0x7753"],
    [-1, "stroke-width", "6.4", "7.36", "g0x260 g0x302 g0x373 g0x375 g0x538"],
    [
      -1,
      "stroke-width",
      "6.4",
      "8.45",
      "g0x264 g0x355 g0x374 g0x7733 g0x7752 g0x7774",
    ],
    [-1, "stroke-width", "6.4", "9.6", "g0x211"],
    [-1, "stroke-width", "6.44", "14", "g2x368"],
    [-1, "stroke-width", "6.5", "11.7", "g2x226 g2x309 g2x770"],
    [-1, "stroke-width", "6.5", "13.33", "g2x244 g2x285"],
    [-1, "stroke-width", "6.5", "7.48", "g2x209 g2x354 g2x501"],
    [
      -1,
      "stroke-width",
      "6.6",
      "11.88",
      "g1x202 g1x206 g1x234 g1x236 g1x237 g1x242 g1x243 g1x253 g1x263 g1x265 g1x284 g1x341 g1x348 g1x349 g1x369 g1x501 g1x7687 g1x7695 g1x7732 g1x7733 g1x7738 g1x7752 g1x7753 g1x7774",
    ],
    [
      -1,
      "stroke-width",
      "6.6",
      "13.53",
      "g1x209 g1x219 g1x238 g1x309 g1x347 g1x374 g1x375",
    ],
    [-1, "stroke-width", "6.6", "14", "g1x233 g1x285 g1x378 g1x7743"],
    [
      -1,
      "stroke-width",
      "6.6",
      "7.59",
      "g1x221 g1x260 g1x262 g1x302 g1x355 g1x373 g1x491 g1x7764",
    ],
    [
      -1,
      "stroke-width",
      "6.6",
      "8.71",
      "g1x204 g1x231 g1x293 g1x316 g1x354 g1x807",
    ],
    [
      -1,
      "stroke-width",
      "6.6",
      "9.9",
      "g1x241 g1x264 g1x323 g1x377 g1x7729 g1x7742",
    ],
    [-1, "stroke-width", "6.8", "12.24", "g2x361"],
    [-1, "stroke-width", "6.8", "13.94", "g2x195"],
    [-1, "stroke-width", "6.83", "10.25", "g2x263"],
    [-1, "stroke-width", "6.83", "7.85", "g2x504"],
    [-1, "stroke-width", "7.22", "10.83", "g2x316"],
    [-1, "stroke-width", "7.31", "10.97", "g3x264 g3x7742"],
    [-1, "stroke-width", "7.31", "13.16", "g3x226 g3x251 g3x7687 g3x770"],
    [-1, "stroke-width", "7.31", "14", "g3x7694 g3x7739"],
    [-1, "stroke-width", "7.4", "11.1", "g3x245"],
    [-1, "stroke-width", "7.4", "8.51", "g0x281"],
    [-1, "stroke-width", "7.42", "13.36", "g0x265 g0x285 g0x7695"],
    [-1, "stroke-width", "7.42", "14", "g0x7687"],
    [-1, "stroke-width", "7.42", "8.53", "g0x7742"],
    [-1, "stroke-width", "7.6", "11.4", "g0x245 g0x361"],
    [-1, "stroke-width", "7.6", "13.68", "g0x227 g0x771"],
    [-1, "stroke-width", "7.66", "10.11", "g1x7739"],
    [-1, "stroke-width", "7.66", "11.49", "g1x251"],
    [-1, "stroke-width", "7.66", "13.79", "g1x7694"],
    [-1, "stroke-width", "7.69", "10.15", "g3x7695"],
    [-1, "stroke-width", "7.7", "10.16", "g2x275 g2x363"],
    [-1, "stroke-width", "7.7", "11.55", "g1x213 g2x563"],
    [-1, "stroke-width", "7.7", "13.86", "g1x195 g1x245 g1x360 g2x274 g2x562"],
    [-1, "stroke-width", "7.7", "14", "g2x298 g2x299 g2x332 g2x333"],
    [-1, "stroke-width", "7.7", "8.85", "g1x297"],
    [-1, "stroke-width", "7.81", "10.31", "g0x7694 g0x7738"],
    [-1, "stroke-width", "7.81", "14", "g0x341"],
    [-1, "stroke-width", "7.81", "8.98", "g0x243"],
    [-1, "stroke-width", "8", "9.2", "g0x210"],
    [-1, "stroke-width", "8.05", "14", "g1x224 g1x768"],
    [-1, "stroke-width", "8.2", "10.82", "g4x314"],
    [-1, "stroke-width", "8.2", "12.3", "g4x265 g4x309"],
    [
      -1,
      "stroke-width",
      "8.2",
      "14",
      "g4x209 g4x226 g4x234 g4x238 g4x241 g4x348 g4x349 g4x770",
    ],
    [
      -1,
      "stroke-width",
      "8.2",
      "9.43",
      "g4x346 g4x347 g4x374 g4x375 g4x536 g4x539 g4x7738 g4x7765",
    ],
    [-1, "stroke-width", "8.58", "9.87", "g3x213 g3x297"],
    [-1, "stroke-width", "8.7", "10", "g1x562"],
    [-1, "stroke-width", "8.7", "11.48", "g1x275 g1x333 g1x363 g1x563"],
    [-1, "stroke-width", "8.7", "14", "g1x256 g1x274 g1x332 g1x362"],
    [-1, "stroke-width", "8.77", "10.09", "g2x297"],
    [-1, "stroke-width", "8.8", "10.12", "g0x275 g0x333 g0x363 g0x563"],
    [-1, "stroke-width", "8.8", "14", "g0x256 g0x274 g0x299 g0x332"],
    [-1, "stroke-width", "8.82", "10.14", "g0x296 g0x297"],
    [-1, "stroke-width", "8.84", "10.17", "g1x210"],
    [-1, "stroke-width", "8.84", "11.67", "g1x500"],
    [-1, "stroke-width", "8.9", "10.24", "g3x275 g3x299 g3x333 g3x363 g3x563"],
    [
      -1,
      "stroke-width",
      "8.9",
      "14",
      "g3x256 g3x274 g3x298 g3x332 g3x362 g3x562",
    ],
    [-1, "stroke-width", "8.93", "13.4", "g2x256"],
    [-1, "stroke-width", "9.0", "11.88", "g4x245"],
    [-1, "stroke-width", "9.0", "13.5", "g4x361"],
    [-1, "stroke-width", "9.0", "14", "g4x195"],
    [
      -1,
      "stroke-width",
      "9.51",
      "10.94",
      "g4x200 g4x202 g4x264 g4x7742 g4x7743 g4x7764",
    ],
    [-1, "stroke-width", "9.51", "12.55", "g4x285"],
    [-1, "stroke-width", "9.51", "14", "g4x293 g4x7732"],
    [0, "cy", "50", "46", "g3x12539"],
    [0, "cy", "50", "54", "g4x12539"],
    [
      0,
      "d",
      "M19 45L101 38V45L94 52L19 59Z",
      "M19 40L101 33V45L94 52L19 59Z",
      "g4x12540",
    ],
    [0, "r", "11.33", "13.14", "g3x12539"],
    [0, "r", "19.1", "20.25", "g4x12539"],
    [
      0,
      "stroke-width",
      "2.29",
      "2.47",
      "g2x26348 g2x32591 g2x33387 g2x34360 g2x37910 g2x38734 g2x38735 g2x39522 g2x39706 g2x40469",
    ],
    [
      0,
      "stroke-width",
      "2.29",
      "2.68",
      "g2x22209 g2x22217 g2x23372 g2x23423 g2x24017 g2x24023 g2x24398 g2x25087 g2x25885 g2x25886 g2x25890 g2x26333 g2x27347 g2x27409 g2x27421 g2x28689 g2x28743 g2x28750 g2x28766 g2x29190 g2x30316 g2x30320 g2x31833 g2x31990 g2x32393 g2x32400 g2x32401 g2x32403 g2x32408 g2x32410 g2x33248 g2x34311 g2x34323 g2x34875 g2x35741 g2x36504 g2x36522 g2x36705 g2x36706 g2x36708 g2x37312 g2x37969 g2x37970 g2x37978 g2x37997 g2x38002 g2x38005 g2x38014 g2x38718 g2x38721 g2x38733 g2x39025 g2x39027 g2x39333 g2x39486 g2x39887 g2x39946 g2x39949 g2x39954 g2x39972 g2x39984 g2x39993 g2x40007 g2x40018 g2x40023 g2x40039 g2x40056 g2x40423 g2x40429 g2x40434 g2x40572",
    ],
    [
      0,
      "stroke-width",
      "2.29",
      "2.95",
      "g2x24018 g2x27345 g2x27403 g2x27410 g2x27423 g2x28773 g2x31341 g2x31344 g2x31818 g2x34876 g2x35722 g2x35733 g2x35909 g2x37883 g2x37895 g2x37956 g2x37957 g2x37984 g2x39256 g2x40035 g2x40806 g2x40810 g2x40812 g2x40822 g2x40823",
    ],
    [
      0,
      "stroke-width",
      "2.29",
      "3.3",
      "g2x25088 g2x25891 g2x26344 g2x32412 g2x34309 g2x35730 g2x37939 g2x40801",
    ],
    [0, "stroke-width", "2.29", "3.66", "g2x31988 g2x39936"],
    [
      0,
      "stroke-width",
      "2.3",
      "2.48",
      "g2x22748 g2x27256 g2x27368 g2x31020 g2x33243 g2x35724 g2x37323 g2x37827 g2x40378 g2x40384",
    ],
    [
      0,
      "stroke-width",
      "2.3",
      "2.69",
      "g2x22757 g2x27263 g2x27372 g2x29903 g2x30309 g2x32396 g2x32648 g2x33242 g2x34794 g2x35263 g2x35712 g2x36118 g2x37848 g2x37903 g2x37940 g2x37979 g2x38704 g2x38710 g2x38854 g2x39230 g2x39470 g2x39635 g2x39944 g2x40367",
    ],
    [
      0,
      "stroke-width",
      "2.3",
      "2.97",
      "g2x25856 g2x26407 g2x28753 g2x29200 g2x29908 g2x30087 g2x31337 g2x32697 g2x36490 g2x36500 g2x37938 g2x37942 g2x39873 g2x39957 g2x40799 g2x40800",
    ],
    [0, "stroke-width", "2.3", "3.31", "g2x27387 g2x31319 g2x34249"],
    [0, "stroke-width", "2.3", "3.68", "g2x32381 g2x34326 g2x39865"],
    [0, "stroke-width", "2.38", "3.81", "g2x38370"],
    [
      0,
      "stroke-width",
      "2.43",
      "2.62",
      "g2x20791 g2x25074 g2x25139 g2x31019 g2x31331 g2x31807 g2x31811 g2x32345 g2x32379 g2x32383 g2x32891 g2x33219 g2x33380 g2x36692 g2x36700 g2x37636 g2x37772 g2x38617 g2x38622 g2x39460 g2x39889",
    ],
    [
      0,
      "stroke-width",
      "2.43",
      "2.84",
      "g2x22746 g2x22752 g2x22756 g2x25045 g2x25085 g2x26075 g2x26292 g2x28748 g2x29118 g2x29205 g2x31153 g2x32342 g2x32373 g2x32886 g2x32889 g2x34269 g2x34811 g2x34831 g2x34838 g2x35181 g2x35663 g2x35992 g2x36103 g2x36463 g2x36788 g2x37294 g2x37299 g2x37832 g2x37847 g2x37907 g2x37908 g2x38717 g2x38856 g2x39464 g2x39479 g2x39630 g2x39860 g2x40364 g2x40791",
    ],
    [
      0,
      "stroke-width",
      "2.43",
      "3.13",
      "g2x28696 g2x28711 g2x29197 g2x34338 g2x38698 g2x40335",
    ],
    [0, "stroke-width", "2.43", "3.5", "g2x27188 g2x27330 g2x29211 g2x38373"],
    [0, "stroke-width", "2.43", "3.89", "g2x25878 g2x32694 g2x36114"],
    [
      0,
      "stroke-width",
      "2.56",
      "2.76",
      "g2x23333 g2x23350 g2x24509 g2x25033 g2x25078 g2x25793 g2x25861 g2x27281 g2x27315 g2x28638 g2x29158 g2x29849 g2x30704 g2x31321 g2x31805 g2x32305 g2x32883 g2x34251 g2x35141 g2x35168 g2x35172 g2x37290 g2x37852",
    ],
    [
      0,
      "stroke-width",
      "2.56",
      "3",
      "g2x20725 g2x24979 g2x25031 g2x28654 g2x28682 g2x28712 g2x29864 g2x29881 g2x31327 g2x31751 g2x31965 g2x31979 g2x32309 g2x32394 g2x32583 g2x33238 g2x34784 g2x34796 g2x34797 g2x34806 g2x34890 g2x35148 g2x35678 g2x36460 g2x36466 g2x36484 g2x36696 g2x37657 g2x37718 g2x37733 g2x37744 g2x37758 g2x37787 g2x37808 g2x37817 g2x37830 g2x37841 g2x37861 g2x37892 g2x38876 g2x39419 g2x39439 g2x39469 g2x39791 g2x39823 g2x40672",
    ],
    [
      0,
      "stroke-width",
      "2.56",
      "3.3",
      "g2x21234 g2x22184 g2x22739 g2x27386 g2x28655 g2x28677 g2x31745 g2x32265 g2x35624 g2x37672 g2x37675 g2x37679 g2x37799 g2x38692 g2x38998",
    ],
    [0, "stroke-width", "2.56", "3.69", "g2x26330 g2x27567 g2x37740"],
    [0, "stroke-width", "2.56", "4.1", "g2x31782"],
    [0, "stroke-width", "2.56", "4.61", "g2x39811"],
    [0, "stroke-width", "2.61", "2.82", "g2x29914"],
    [
      0,
      "stroke-width",
      "2.69",
      "2.91",
      "g2x22189 g2x25827 g2x26286 g2x27189 g2x27192 g2x27205 g2x27209 g2x27297 g2x29159 g2x29173 g2x29848 g2x29854 g2x29859 g2x30967 g2x30971 g2x31966 g2x32764 g2x33376 g2x34212 g2x34219 g2x34254 g2x34763 g2x34830 g2x35919 g2x36090 g2x36447 g2x36774 g2x37648 g2x37669 g2x39427 g2x39438 g2x39673 g2x40254 g2x40260 g2x40288 g2x40329",
    ],
    [
      0,
      "stroke-width",
      "2.69",
      "3.15",
      "g2x20705 g2x20759 g2x20957 g2x22176 g2x22718 g2x22740 g2x23994 g2x23997 g2x24927 g2x26336 g2x27199 g2x27273 g2x27284 g2x27355 g2x28520 g2x28628 g2x28644 g2x29136 g2x29140 g2x29539 g2x29856 g2x29863 g2x29867 g2x31325 g2x32230 g2x32687 g2x32884 g2x32885 g2x33200 g2x33208 g2x33290 g2x34752 g2x34774 g2x35616 g2x35654 g2x35674 g2x35679 g2x35987 g2x36684 g2x36775 g2x37554 g2x37658 g2x37663 g2x37703 g2x37728 g2x37742 g2x38580 g2x38971 g2x38983 g2x39192 g2x39197 g2x39426 g2x40235 g2x40273 g2x40274 g2x40281 g2x40660 g2x40664 g2x40670",
    ],
    [
      0,
      "stroke-width",
      "2.69",
      "3.47",
      "g2x22743 g2x24974 g2x26406 g2x27156 g2x27208 g2x29131 g2x29138 g2x30290 g2x30375 g2x30649 g2x30973 g2x30977 g2x31476 g2x31957 g2x34175 g2x36776 g2x38326 g2x38362 g2x39782 g2x39796 g2x39797 g2x39818 g2x39822 g2x39830 g2x40257",
    ],
    [0, "stroke-width", "2.69", "3.87", "g2x26312 g2x27214 g2x38579"],
    [0, "stroke-width", "2.69", "4.84", "g2x29887 g2x31324 g2x40802"],
    [
      0,
      "stroke-width",
      "2.82",
      "3.05",
      "g2x20736 g2x20766 g2x22686 g2x23961 g2x23975 g2x24976 g2x24977 g2x25036 g2x25062 g2x25721 g2x27067 g2x27118 g2x27119 g2x27134 g2x27141 g2x27153 g2x27163 g2x27225 g2x28542 g2x28546 g2x28580 g2x28635 g2x28652 g2x29830 g2x31690 g2x32241 g2x32266 g2x32274 g2x34154 g2x34218 g2x34253 g2x34697 g2x35126 g2x35598 g2x35607 g2x35665 g2x36982 g2x37561 g2x37625 g2x37661 g2x37664 g2x37676 g2x38671 g2x38676 g2x38748 g2x38963 g2x38964",
    ],
    [
      0,
      "stroke-width",
      "2.82",
      "3.3",
      "g2x20685 g2x20711 g2x20756 g2x22727 g2x23954 g2x24505 g2x24508 g2x24917 g2x24935 g2x25129 g2x25806 g2x25816 g2x26285 g2x26373 g2x27045 g2x27190 g2x28552 g2x28608 g2x28641 g2x29056 g2x29128 g2x29518 g2x31706 g2x32182 g2x32289 g2x32637 g2x32686 g2x33229 g2x34122 g2x34136 g2x34220 g2x35552 g2x35584 g2x35617 g2x36374 g2x36425 g2x36667 g2x36686 g2x37559 g2x37586 g2x37628 g2x37638 g2x37665 g2x37690 g2x37700 g2x37719 g2x38355 g2x38358 g2x38968 g2x40210 g2x40255",
    ],
    [
      0,
      "stroke-width",
      "2.82",
      "3.64",
      "g2x21123 g2x22685 g2x24501 g2x27123 g2x27287 g2x27296 g2x28417 g2x28598 g2x28606 g2x30634 g2x31469 g2x35627",
    ],
    [0, "stroke-width", "2.82", "4.06", "g2x35580"],
    [0, "stroke-width", "2.82", "4.51", "g2x29107"],
    [
      0,
      "stroke-width",
      "2.95",
      "3.19",
      "g2x20693 g2x22123 g2x22604 g2x22892 g2x23565 g2x24503 g2x24504 g2x24928 g2x26283 g2x27195 g2x27250 g2x28558 g2x28614 g2x29020 g2x29088 g2x29114 g2x30230 g2x30688 g2x31932 g2x34033 g2x34207 g2x36651 g2x36772 g2x37439 g2x37496 g2x37500 g2x37502 g2x37530 g2x37543 g2x37582 g2x37591 g2x37607 g2x37609 g2x37618 g2x38666 g2x38673 g2x40195",
    ],
    [
      0,
      "stroke-width",
      "2.95",
      "3.45",
      "g2x22072 g2x22676 g2x24999 g2x27040 g2x28540 g2x28575 g2x29066 g2x31262 g2x32203 g2x32737 g2x35064 g2x35101 g2x35504 g2x35527 g2x35533 g2x35543 g2x35551 g2x35565 g2x35596 g2x37512 g2x37529 g2x37568 g2x37605 g2x37624 g2x37671 g2x37678 g2x38901 g2x39376 g2x40222",
    ],
    [
      0,
      "stroke-width",
      "2.95",
      "3.81",
      "g2x22745 g2x24880 g2x24944 g2x27106 g2x27167 g2x28639 g2x29096 g2x29157 g2x37521 g2x38675",
    ],
    [0, "stroke-width", "2.95", "4.72", "g2x26905 g2x27262"],
    [0, "stroke-width", "2.95", "5.31", "g2x26244"],
    [
      0,
      "stroke-width",
      "3.08",
      "3.33",
      "g2x20658 g2x20956 g2x22087 g2x24495 g2x24499 g2x24921 g2x26829 g2x27091 g2x27102 g2x28319 g2x28330 g2x28408 g2x28453 g2x28956 g2x29014 g2x29795 g2x29814 g2x30061 g2x30066 g2x31252 g2x31256 g2x31260 g2x31687 g2x32147 g2x32189 g2x36631 g2x36638 g2x37443 g2x37454 g2x37535 g2x38647 g2x38900 g2x39356 g2x39368",
    ],
    [
      0,
      "stroke-width",
      "3.08",
      "3.6",
      "g2x20757 g2x22696 g2x24826 g2x26365 g2x26914 g2x27071 g2x29334 g2x30059 g2x30060 g2x31467 g2x31640 g2x31642 g2x32089 g2x33131 g2x34595 g2x35057 g2x35231 g2x35468 g2x35511 g2x35538 g2x35558 g2x38568 g2x39384",
    ],
    [0, "stroke-width", "3.08", "3.97", "g2x27054 g2x31565 g2x32156"],
    [
      0,
      "stroke-width",
      "3.08",
      "4.44",
      "g2x20955 g2x26220 g2x33750 g2x37434 g2x37444 g2x37503 g2x37531",
    ],
    [0, "stroke-width", "3.08", "7.24", "g2x33948"],
    [
      0,
      "stroke-width",
      "3.21",
      "3.47",
      "g2x20579 g2x20626 g2x21892 g2x22575 g2x26218 g2x26227 g2x26827 g2x26863 g2x26890 g2x26922 g2x27009 g2x28210 g2x29313 g2x31118 g2x31128 g2x36965 g2x37377 g2x37383 g2x37386 g2x37390 g2x37399 g2x37406 g2x37467 g2x39348",
    ],
    [
      0,
      "stroke-width",
      "3.21",
      "3.76",
      "g2x22585 g2x24035 g2x26792 g2x26984 g2x28325 g2x30052 g2x32083 g2x33747 g2x35084 g2x35433 g2x35445 g2x36924 g2x37427 g2x38311",
    ],
    [
      0,
      "stroke-width",
      "3.21",
      "4.14",
      "g2x20513 g2x30570 g2x31530 g2x38924 g2x38929 g2x38930",
    ],
    [0, "stroke-width", "3.21", "4.62", "g2x26201 g2x29754 g2x33107"],
    [0, "stroke-width", "3.21", "5.14", "g2x26181"],
    [
      0,
      "stroke-width",
      "3.34",
      "3.61",
      "g2x20613 g2x26707 g2x26873 g2x31541 g2x31560 g2x33063 g2x35007",
    ],
    [
      0,
      "stroke-width",
      "3.34",
      "3.91",
      "g2x21927 g2x24822 g2x25462 g2x25613 g2x26179 g2x26190 g2x28037 g2x28169 g2x35041 g2x37349 g2x37351",
    ],
    [
      0,
      "stroke-width",
      "3.34",
      "4.31",
      "g2x22517 g2x22612 g2x22628 g2x24717 g2x26187 g2x26206 g2x26210 g2x37361 g2x40778",
    ],
    [0, "stroke-width", "3.34", "4.81", "g2x25645 g2x35387"],
    [0, "stroke-width", "3.34", "5.34", "g2x26160 g2x37357"],
    [0, "stroke-width", "3.34", "6.01", "g2x35440 g2x37356"],
    [
      0,
      "stroke-width",
      "3.47",
      "3.75",
      "g2x21840 g2x22281 g2x22502 g2x26781 g2x28034 g2x28206 g2x29657 g2x30151 g2x37341",
    ],
    [
      0,
      "stroke-width",
      "3.47",
      "4.06",
      "g2x21857 g2x23497 g2x24658 g2x25445 g2x25486 g2x25503 g2x25586 g2x28041 g2x30025 g2x30030 g2x32609 g2x32827 g2x33013 g2x33688 g2x33743 g2x35393 g2x37336",
    ],
    [
      0,
      "stroke-width",
      "3.47",
      "4.48",
      "g2x20495 g2x22479 g2x22524 g2x22558 g2x22617 g2x26124 g2x26143 g2x26622 g2x26774 g2x29674 g2x30789 g2x31204 g2x32611 g2x34531 g2x37350",
    ],
    [0, "stroke-width", "3.47", "5", "g2x22467 g2x26387 g2x33019 g2x33046"],
    [0, "stroke-width", "3.47", "6.25", "g2x26690 g2x28883"],
    [
      0,
      "stroke-width",
      "3.6",
      "3.89",
      "g2x20882 g2x22426 g2x27834 g2x31873 g2x33670",
    ],
    [
      0,
      "stroke-width",
      "3.6",
      "4.21",
      "g2x20931 g2x22282 g2x22448 g2x25290 g2x25347 g2x25429 g2x25454 g2x26576 g2x26608 g2x29621 g2x29647 g2x31487",
    ],
    [
      0,
      "stroke-width",
      "3.6",
      "4.64",
      "g2x22399 g2x22444 g2x27751 g2x28855 g2x32984",
    ],
    [0, "stroke-width", "3.6", "5.18", "g2x24596 g2x33495"],
    [
      0,
      "stroke-width",
      "3.6",
      "5.76",
      "g2x22436 g2x22442 g2x22484 g2x23043 g2x26106 g2x26544 g2x26609 g2x31198",
    ],
    [0, "stroke-width", "3.6", "6.48", "g2x30128 g2x35340 g2x35344"],
    [
      0,
      "stroke-width",
      "3.73",
      "4.03",
      "g2x20291 g2x20294 g2x20365 g2x20451 g2x21669 g2x21687 g2x21745 g2x24614 g2x25275 g2x30008 g2x31176 g2x38585",
    ],
    [
      0,
      "stroke-width",
      "3.73",
      "4.36",
      "g2x20339 g2x20395 g2x21775 g2x22528 g2x22856 g2x26503 g2x31439 g2x31861 g2x33012 g2x33527 g2x33529 g2x33545",
    ],
    [
      0,
      "stroke-width",
      "3.73",
      "4.81",
      "g2x22378 g2x25297 g2x25496 g2x26586 g2x27860 g2x31188 g2x31482 g2x32974 g2x32987 g2x34423",
    ],
    [
      0,
      "stroke-width",
      "3.73",
      "5.37",
      "g2x21703 g2x21720 g2x22372 g2x22377 g2x26097",
    ],
    [0, "stroke-width", "3.73", "5.97", "g2x23006 g2x30343 g2x33261"],
    [0, "stroke-width", "3.73", "6.71", "g2x26505 g2x27752 g2x29608"],
    [0, "stroke-width", "3.77", "4.07", "g1x31798 g1x31833 g1x31852 g1x36782"],
    [0, "stroke-width", "3.77", "4.41", "g1x40388"],
    [
      0,
      "stroke-width",
      "3.77",
      "4.86",
      "g1x34311 g1x34330 g1x39887 g1x39925 g1x39928 g1x39949 g1x39994 g1x40001 g1x40008",
    ],
    [
      0,
      "stroke-width",
      "3.77",
      "5.43",
      "g1x23372 g1x24398 g1x25891 g1x26333 g1x26348 g1x27410 g1x28689 g1x31988 g1x31989 g1x31990 g1x32393 g1x32402 g1x32403 g1x32768 g1x34875 g1x35264 g1x35711 g1x35715 g1x35722 g1x36493 g1x36513 g1x37891 g1x38849 g1x39025 g1x39028 g1x39486 g1x39506 g1x39524 g1x39922 g1x39945 g1x39948 g1x39954 g1x39971 g1x39973 g1x39993 g1x40026 g1x40429 g1x40440 g1x40475",
    ],
    [
      0,
      "stroke-width",
      "3.77",
      "6.03",
      "g1x22209 g1x24023 g1x25087 g1x29190 g1x32401 g1x32410 g1x33387 g1x39501 g1x39908 g1x40019 g1x40386 g1x40423 g1x40469",
    ],
    [0, "stroke-width", "3.77", "6.79", "g1x37312"],
    [0, "stroke-width", "3.79", "4.09", "g1x25856"],
    [0, "stroke-width", "3.79", "4.43", "g1x40384"],
    [0, "stroke-width", "3.79", "4.89", "g1x28720"],
    [
      0,
      "stroke-width",
      "3.79",
      "5.46",
      "g1x22165 g1x27368 g1x27565 g1x29564 g1x29908 g1x32390 g1x35698 g1x35712 g1x39470 g1x39894 g1x39944 g1x39957 g1x40306",
    ],
    [
      0,
      "stroke-width",
      "3.79",
      "6.06",
      "g1x22757 g1x27489 g1x28760 g1x34326 g1x39873",
    ],
    [0, "stroke-width", "3.85", "4.97", "g2x21690"],
    [
      0,
      "stroke-width",
      "3.86",
      "4.17",
      "g2x21599 g2x22351 g2x25269 g2x25301 g2x26460 g2x27822 g2x32596 g2x32941 g2x33500 g2x36763",
    ],
    [0, "stroke-width", "3.86", "4.52", "g2x22395 g2x26092 g2x33433"],
    [
      0,
      "stroke-width",
      "3.86",
      "4.98",
      "g2x20342 g2x21677 g2x23453 g2x25211 g2x25286 g2x31437 g2x32925",
    ],
    [
      0,
      "stroke-width",
      "3.86",
      "5.56",
      "g2x20303 g2x22336 g2x22993 g2x26089 g2x26438 g2x27882 g2x29589 g2x30716 g2x32923",
    ],
    [0, "stroke-width", "3.86", "6.18", "g2x22396 g2x25218"],
    [0, "stroke-width", "3.86", "6.95", "g2x25199 g2x26477 g2x27802"],
    [0, "stroke-width", "3.99", "4.31", "g2x20813 g2x21574 g2x21645 g2x24531"],
    [
      0,
      "stroke-width",
      "3.99",
      "4.67",
      "g2x20851 g2x21576 g2x21623 g2x22324 g2x25239 g2x29282 g2x30100",
    ],
    [0, "stroke-width", "3.99", "5.15", "g2x21653 g2x25178"],
    [0, "stroke-width", "3.99", "5.75", "g2x20225 g2x22904"],
    [
      0,
      "stroke-width",
      "3.99",
      "6.38",
      "g2x22317 g2x24181 g2x27740 g2x30337 g2x32650 g2x35997",
    ],
    [0, "stroke-width", "3.99", "7.18", "g2x27735 g2x27743"],
    [
      0,
      "stroke-width",
      "4.01",
      "4.33",
      "g1x20794 g1x22756 g1x24394 g1x25055 g1x25880 g1x28670 g1x28732 g1x31153 g1x31983 g1x32588 g1x33380 g1x34297 g1x34811 g1x34833 g1x34838 g1x35318 g1x37858",
    ],
    [
      0,
      "stroke-width",
      "4.01",
      "4.69",
      "g1x27188 g1x29118 g1x29897 g1x32377 g1x36461 g1x37673 g1x37722 g1x37908 g1x37911 g1x38698 g1x38987 g1x39460 g1x39847 g1x40791",
    ],
    [
      0,
      "stroke-width",
      "4.01",
      "5.17",
      "g1x27359 g1x34320 g1x36437 g1x36476 g1x37832",
    ],
    [0, "stroke-width", "4.01", "5.77", "g1x27330"],
    [
      0,
      "stroke-width",
      "4.01",
      "6.42",
      "g1x22723 g1x22752 g1x35673 g1x35695 g1x39464 g1x39630",
    ],
    [
      0,
      "stroke-width",
      "4.01",
      "7.22",
      "g1x29183 g1x29197 g1x29211 g1x39826 g1x39851 g1x39853 g1x39878 g1x39881 g1x39889",
    ],
    [
      0,
      "stroke-width",
      "4.05",
      "4.37",
      "g0x24398 g0x25885 g0x25900 g0x27410 g0x31344 g0x31818 g0x31833 g0x32402 g0x32403 g0x32589 g0x32768 g0x34875 g0x35711 g0x35722 g0x35731 g0x35909 g0x37897 g0x37969 g0x38002 g0x38733 g0x38735 g0x39023 g0x39250 g0x39501 g0x39506 g0x39887 g0x39948 g0x39972 g0x39995 g0x40006 g0x40026 g0x40376 g0x40429 g0x40806 g0x40810 g0x40823",
    ],
    [
      0,
      "stroke-width",
      "4.05",
      "4.74",
      "g0x22209 g0x23372 g0x25088 g0x25891 g0x26344 g0x27347 g0x28659 g0x29914 g0x31989 g0x32400 g0x32401 g0x32408 g0x33248 g0x33387 g0x35738 g0x36493 g0x36504 g0x36708 g0x37883 g0x37944 g0x37962 g0x39899 g0x39908 g0x39922 g0x39928 g0x40023 g0x40056",
    ],
    [
      0,
      "stroke-width",
      "4.05",
      "5.22",
      "g0x24018 g0x27344 g0x31988 g0x31990 g0x32412 g0x36706 g0x37957 g0x37984 g0x39925 g0x39945 g0x40801",
    ],
    [0, "stroke-width", "4.05", "5.83", "g0x32393 g0x35715 g0x39954"],
    [
      0,
      "stroke-width",
      "4.08",
      "4.41",
      "g0x29910 g0x30087 g0x32392 g0x34315 g0x37853 g0x37940 g0x39470 g0x39882 g0x39894",
    ],
    [
      0,
      "stroke-width",
      "4.08",
      "4.77",
      "g0x26407 g0x27368 g0x28760 g0x29903 g0x29908 g0x32399 g0x33242 g0x36500 g0x40399",
    ],
    [0, "stroke-width", "4.08", "5.26", "g0x34326 g0x36490 g0x40799 g0x40800"],
    [0, "stroke-width", "4.08", "6.53", "g0x29200"],
    [
      0,
      "stroke-width",
      "4.12",
      "4.45",
      "g2x20028 g2x21558 g2x22901 g2x24196 g2x26354 g2x27712",
    ],
    [0, "stroke-width", "4.12", "4.82", "g2x20189 g2x25174"],
    [0, "stroke-width", "4.12", "5.31", "g2x21520 g2x21636"],
    [0, "stroke-width", "4.12", "5.93", "g2x21513 g2x29577"],
    [0, "stroke-width", "4.12", "7.42", "g2x22310 g2x29976 g2x37030"],
    [
      0,
      "stroke-width",
      "4.22",
      "4.56",
      "g1x23541 g1x24979 g1x28654 g1x28712 g1x30704 g1x31146 g1x31782 g1x31965 g1x33384 g1x34277 g1x34797 g1x34835 g1x36427 g1x36466 g1x39419 g1x39791",
    ],
    [
      0,
      "stroke-width",
      "4.22",
      "4.94",
      "g1x25031 g1x26330 g1x28687 g1x31751 g1x34807 g1x35624 g1x37653 g1x37657 g1x37672 g1x37679 g1x37782 g1x37806 g1x37852 g1x37861 g1x40788",
    ],
    [0, "stroke-width", "4.22", "5.44", "g1x37675 g1x38999"],
    [0, "stroke-width", "4.22", "6.08", "g1x25078 g1x39439 g1x39823"],
    [0, "stroke-width", "4.22", "6.75", "g1x37817 g1x40672"],
    [0, "stroke-width", "4.25", "4.59", "g2x20117 g2x22825 g2x32594"],
    [0, "stroke-width", "4.25", "4.97", "g2x23588"],
    [0, "stroke-width", "4.25", "6.12", "g2x19988 g2x21494 g2x37015"],
    [0, "stroke-width", "4.25", "6.8", "g2x20014"],
    [0, "stroke-width", "4.25", "7.65", "g2x20016 g2x20160 g2x20161 g2x37019"],
    [
      0,
      "stroke-width",
      "4.31",
      "4.65",
      "g0x22746 g0x28693 g0x28698 g0x32371 g0x33380 g0x34811 g0x37673 g0x37713 g0x37873 g0x37908 g0x38997 g0x39013 g0x39464",
    ],
    [
      0,
      "stroke-width",
      "4.31",
      "5.04",
      "g0x22752 g0x22756 g0x27188 g0x27359 g0x28711 g0x29118 g0x29183 g0x34833 g0x35695 g0x39854 g0x39881",
    ],
    [0, "stroke-width", "4.31", "5.56", "g0x29197 g0x34838 g0x40791"],
    [0, "stroke-width", "4.31", "6.21", "g0x20794 g0x27330"],
    [
      0,
      "stroke-width",
      "4.35",
      "4.7",
      "g3x31989 g3x32400 g3x32768 g3x33387 g3x35722 g3x35731 g3x35909 g3x36504 g3x36782 g3x37312 g3x37891 g3x37969 g3x39023 g3x39922 g3x39925 g3x39936 g3x39955 g3x39963 g3x39972 g3x39973 g3x39982 g3x39995 g3x40008 g3x40019 g3x40376 g3x40806",
    ],
    [
      0,
      "stroke-width",
      "4.35",
      "5.09",
      "g3x25088 g3x29914 g3x31988 g3x32408 g3x35733 g3x36493 g3x39892 g3x39907 g3x39920 g3x39945 g3x39983 g3x39994 g3x40370 g3x40801",
    ],
    [
      0,
      "stroke-width",
      "4.35",
      "5.61",
      "g3x23372 g3x24018 g3x31990 g3x39908 g3x39909",
    ],
    [0, "stroke-width", "4.35", "6.96", "g3x36783"],
    [0, "stroke-width", "4.35", "7.83", "g3x39905"],
    [0, "stroke-width", "4.38", "5.65", "g2x19991 g2x33401"],
    [0, "stroke-width", "4.38", "7.01", "g2x21314 g2x23586 g2x24050"],
    [0, "stroke-width", "4.38", "7.88", "g2x20867"],
    [
      0,
      "stroke-width",
      "4.39",
      "4.74",
      "g3x27368 g3x28760 g3x29910 g3x32392 g3x34326 g3x35724 g3x36490 g3x37853 g3x39865 g3x39890 g3x39912 g3x40799 g3x40800",
    ],
    [
      0,
      "stroke-width",
      "4.39",
      "5.14",
      "g2x32207 g3x37308 g3x37840 g3x39848 g3x39906",
    ],
    [0, "stroke-width", "4.39", "5.66", "g3x29200 g3x35698 g3x37304 g3x39957"],
    [
      0,
      "stroke-width",
      "4.44",
      "4.8",
      "g1x20705 g1x22176 g1x22718 g1x23980 g1x24982 g1x27189 g1x29553 g1x30375 g1x30649 g1x31476 g1x33202 g1x33290 g1x34175 g1x35654 g1x37742 g1x39186 g1x39426 g1x39796 g1x39818 g1x39822 g1x40260",
    ],
    [
      0,
      "stroke-width",
      "4.44",
      "5.19",
      "g1x20957 g1x22740 g1x27209 g1x28644 g1x29136 g1x31712 g1x31779 g1x35674 g1x37554 g1x37619 g1x37723 g1x37728 g1x39423 g1x39797 g1x39801 g1x40264 g1x40274 g1x40281",
    ],
    [0, "stroke-width", "4.44", "5.73", "g1x24983 g1x37663 g1x40251 g1x40257"],
    [0, "stroke-width", "4.44", "6.39", "g1x20759 g1x39192 g1x39782"],
    [
      0,
      "stroke-width",
      "4.44",
      "7.1",
      "g1x26406 g1x29138 g1x31420 g1x40660 g1x40664",
    ],
    [0, "stroke-width", "4.5", "5.27", "g2x32326"],
    [0, "stroke-width", "4.51", "5.82", "g2x24319"],
    [
      0,
      "stroke-width",
      "4.54",
      "4.9",
      "g0x24979 g0x25053 g0x28654 g0x28712 g0x29158 g0x31327 g0x33224 g0x34251 g0x34796 g0x34837 g0x35178 g0x35624 g0x37808 g0x37861 g0x39439 g0x39811 g0x39831",
    ],
    [
      0,
      "stroke-width",
      "4.54",
      "5.31",
      "g0x25078 g0x26313 g0x26330 g0x29864 g0x37653 g0x39840",
    ],
    [0, "stroke-width", "4.54", "5.86", "g0x35657 g0x38584 g0x39838"],
    [0, "stroke-width", "4.55", "8", "g2x20176"],
    [0, "stroke-width", "4.59", "6.06", "g2x12461"],
    [0, "stroke-width", "4.61", "4.98", "g2x38893"],
    [
      0,
      "stroke-width",
      "4.63",
      "5",
      "g3x20794 g3x25085 g3x26292 g3x27188 g3x29183 g3x37722 g3x39853 g3x39854 g3x39881 g3x40791",
    ],
    [0, "stroke-width", "4.63", "5.42", "g3x27330 g3x27359 g3x28748 g3x37673"],
    [0, "stroke-width", "4.63", "5.97", "g3x29197 g3x39851"],
    [0, "stroke-width", "4.63", "7.41", "g3x28711 g3x29118 g3x29211"],
    [
      0,
      "stroke-width",
      "4.65",
      "5.02",
      "g1x20698 g1x20756 g1x24508 g1x25986 g1x27123 g1x27225 g1x28641 g1x29102 g1x31690 g1x34122 g1x34697 g1x35126 g1x35552 g1x37604 g1x37724 g1x37804 g1x39180 g1x39405",
    ],
    [
      0,
      "stroke-width",
      "4.65",
      "5.44",
      "g1x20766 g1x22727 g1x25797 g1x27278 g1x27483 g1x28503 g1x28550 g1x28598 g1x28608 g1x29842 g1x31706 g1x37661 g1x37700 g1x38671 g1x38964 g1x38968 g1x39794",
    ],
    [0, "stroke-width", "4.65", "6", "g1x20685 g1x24501 g1x28546"],
    [0, "stroke-width", "4.65", "6.7", "g1x24505 g1x40210 g1x40255"],
    [0, "stroke-width", "4.65", "8", "g1x37628 g1x37719"],
    [
      0,
      "stroke-width",
      "4.77",
      "5.15",
      "g0x20705 g0x24974 g0x27208 g0x27306 g0x28568 g0x28628 g0x29159 g0x29856 g0x30375 g0x30649 g0x30971 g0x35127 g0x35919 g0x36090 g0x36774 g0x36775 g0x37554 g0x37663 g0x37705 g0x38867 g0x38971 g0x39818 g0x39822 g0x40251 g0x40264 g0x40281 g4x25088 g4x35722",
    ],
    [
      0,
      "stroke-width",
      "4.77",
      "5.58",
      "g0x20759 g0x20957 g0x22740 g0x27189 g0x28520 g0x28644 g0x29131 g0x31303 g0x37619 g0x37723 g0x37747 g0x39797 g0x40274 g4x23372 g4x24018",
    ],
    [0, "stroke-width", "4.77", "6.15", "g0x29138 g0x38580 g0x39782"],
    [0, "stroke-width", "4.77", "6.87", "g0x27236 g0x40257"],
    [0, "stroke-width", "4.8", "5.18", "g4x28753"],
    [0, "stroke-width", "4.81", "6.2", "g1x39838"],
    [
      0,
      "stroke-width",
      "4.86",
      "5.25",
      "g1x22604 g1x22676 g1x25703 g1x25844 g1x27462 g1x28351 g1x28508 g1x29835 g1x32183 g1x32737 g1x37496 g1x37582 g1x37607 g1x38673 g1x38901 g1x40222",
    ],
    [
      0,
      "stroke-width",
      "4.86",
      "5.69",
      "g1x22745 g1x28575 g1x31932 g1x32180 g1x32194 g1x35101 g1x37568 g1x37618 g1x37671 g1x40234",
    ],
    [
      0,
      "stroke-width",
      "4.86",
      "6.27",
      "g1x20754 g1x28540 g1x34031 g1x34032 g1x35527 g1x35615 g1x37521 g1x38348 g1x39376",
    ],
    [0, "stroke-width", "4.86", "7", "g1x37478 g1x38675"],
    [
      0,
      "stroke-width",
      "4.88",
      "5.27",
      "g3x37653 g3x37675 g3x37782 g3x39831 g3x39838 g3x39840",
    ],
    [0, "stroke-width", "4.88", "5.71", "g3x39827"],
    [0, "stroke-width", "4.88", "7.81", "g1x38356"],
    [0, "stroke-width", "4.96", "5.8", "g2x29102"],
    [
      0,
      "stroke-width",
      "5",
      "5.4",
      "g0x20711 g0x20756 g0x20766 g0x22134 g0x22685 g0x22686 g0x22727 g0x23954 g0x23961 g0x24501 g0x27118 g0x27123 g0x28417 g0x28635 g0x29102 g0x34122 g0x35580 g0x35585 g0x37627 g0x37690 g0x38671 g0x38963 g0x38964 g0x38968 g0x40210 g0x40255",
    ],
    [0, "stroke-width", "5", "5.85", "g0x29128 g0x37559"],
    [0, "stroke-width", "5", "6.45", "g0x27163 g0x28546 g0x29518"],
    [0, "stroke-width", "5", "7.2", "g0x23970 g0x25747"],
    [0, "stroke-width", "5.07", "5.48", "g4x20791 g4x25871 g4x25880"],
    [0, "stroke-width", "5.07", "5.93", "g4x22752 g4x22756"],
    [0, "stroke-width", "5.07", "7.3", "g4x31774"],
    [
      0,
      "stroke-width",
      "5.08",
      "5.49",
      "g1x20707 g1x24149 g1x24838 g1x27133 g1x28112 g1x28330 g1x28956 g1x31240 g1x31252 g1x31258 g1x31277 g1x34146 g1x35522 g1x35538 g1x38945",
    ],
    [
      0,
      "stroke-width",
      "5.08",
      "5.94",
      "g1x20956 g1x27091 g1x27148 g1x29077 g1x33750 g1x35056 g1x38925 g1x39361 g1x40206",
    ],
    [0, "stroke-width", "5.08", "6.55", "g1x24495 g1x26829 g1x28212 g1x34023"],
    [0, "stroke-width", "5.08", "8", "g1x31632"],
    [
      0,
      "stroke-width",
      "5.13",
      "5.54",
      "g3x25005 g3x27208 g3x27209 g3x36775 g3x39782 g3x39797 g3x39818",
    ],
    [
      0,
      "stroke-width",
      "5.13",
      "6",
      "g3x27189 g3x27214 g3x28518 g3x29131 g3x29136 g3x29140 g3x36776",
    ],
    [0, "stroke-width", "5.19", "5.61", "g2x32194"],
    [0, "stroke-width", "5.19", "6.07", "g2x24920"],
    [
      0,
      "stroke-width",
      "5.23",
      "5.65",
      "g0x20709 g0x22604 g0x22745 g0x22892 g0x26954 g0x27170 g0x28601 g0x28639 g0x29157 g0x31932 g0x37512 g0x37568 g0x37609 g0x37618 g0x37671 g0x38575 g0x40234",
    ],
    [
      0,
      "stroke-width",
      "5.23",
      "6.12",
      "g0x22676 g0x27262 g0x28575 g0x29036 g0x35527 g0x38675",
    ],
    [0, "stroke-width", "5.23", "6.75", "g0x25640 g0x25703 g0x25844 g0x31125"],
    [
      0,
      "stroke-width",
      "5.29",
      "5.71",
      "g1x20513 g1x20626 g1x22038 g1x23917 g1x24035 g1x24152 g1x26219 g1x28960 g1x29076 g1x29078 g1x31257 g1x33870 g1x33871 g1x34618 g1x38565 g1x38924 g1x39348 g1x40176",
    ],
    [0, "stroke-width", "5.29", "6.19", "g1x26863 g1x38894"],
    [0, "stroke-width", "5.29", "7.62", "g1x26227 g1x33747 g1x38929"],
    [0, "stroke-width", "5.29", "8", "g1x20552"],
    [0, "stroke-width", "5.35", "5.78", "g4x34298"],
    [
      0,
      "stroke-width",
      "5.37",
      "5.8",
      "g3x27045 g3x27123 g3x27134 g3x27163 g3x28503 g3x28641 g3x29056 g3x29102 g3x29107 g3x29518",
    ],
    [0, "stroke-width", "5.37", "6.28", "g3x28598"],
    [
      0,
      "stroke-width",
      "5.46",
      "5.9",
      "g0x20956 g0x28460 g0x28956 g0x29028 g0x29077 g0x31604 g0x35468 g0x35522 g0x35538 g0x37443 g0x37444 g0x39384",
    ],
    [
      0,
      "stroke-width",
      "5.46",
      "6.39",
      "g0x20757 g0x26829 g0x26995 g0x27091 g0x27101 g0x27148 g0x31632",
    ],
    [0, "stroke-width", "5.46", "7.04", "g0x29014"],
    [0, "stroke-width", "5.46", "8", "g0x27133"],
    [
      0,
      "stroke-width",
      "5.51",
      "5.95",
      "g1x26210 g1x26707 g1x26786 g1x26847 g1x26873 g1x26893 g1x27073 g1x28142 g1x28892 g1x28935 g1x28940 g1x28975 g1x29001 g1x29063 g1x31890 g1x33809 g1x35386 g1x39341",
    ],
    [
      0,
      "stroke-width",
      "5.51",
      "7.93",
      "g1x29024 g1x30361 g1x35387 g1x37347 g1x37351 g1x37356 g1x37357 g1x37420 g1x38308",
    ],
    [0, "stroke-width", "5.51", "8", "g1x38304"],
    [
      0,
      "stroke-width",
      "5.62",
      "6.07",
      "g3x20739 g3x20754 g3x26954 g3x28575 g3x29036 g4x25827 g4x31329",
    ],
    [0, "stroke-width", "5.62", "6.58", "g4x22740"],
    [0, "stroke-width", "5.62", "7.25", "g3x22892 g3x34068 g4x31712"],
    [0, "stroke-width", "5.62", "8", "g4x34349"],
    [
      0,
      "stroke-width",
      "5.69",
      "6.15",
      "g0x26976 g0x37386 g0x37390 g0x37406 g0x37431 g0x38894 g0x39348",
    ],
    [
      0,
      "stroke-width",
      "5.69",
      "6.66",
      "g0x24035 g0x25623 g0x28325 g0x33747 g0x37377 g0x40180",
    ],
    [0, "stroke-width", "5.69", "7.34", "g0x26181 g0x37383"],
    [0, "stroke-width", "5.69", "8", "g0x40657"],
    [0, "stroke-width", "5.72", "6.18", "g1x23497 g1x37336"],
    [0, "stroke-width", "5.72", "6.69", "g1x20934"],
    [
      0,
      "stroke-width",
      "5.72",
      "7.38",
      "g1x24642 g1x33600 g1x37341 g1x37343 g1x37350 g1x38287",
    ],
    [0, "stroke-width", "5.87", "6.34", "g3x20956"],
    [0, "stroke-width", "5.87", "7.57", "g3x31632"],
    [0, "stroke-width", "5.87", "8", "g3x31565"],
    [0, "stroke-width", "5.88", "6.35", "g0x35388"],
    [0, "stroke-width", "5.88", "8.23", "g2x12456"],
    [
      0,
      "stroke-width",
      "5.89",
      "6.36",
      "g4x22685 g4x22727 g4x25747 g4x25797 g4x27299",
    ],
    [0, "stroke-width", "5.89", "6.89", "g4x31757"],
    [0, "stroke-width", "5.92", "6.39", "g0x20613"],
    [0, "stroke-width", "5.92", "6.93", "g0x22517 g0x26206 g0x26210 g0x31520"],
    [
      0,
      "stroke-width",
      "5.92",
      "7.64",
      "g0x21978 g0x22612 g0x22628 g0x37351 g0x37357",
    ],
    [0, "stroke-width", "5.93", "6.4", "g1x31045"],
    [
      0,
      "stroke-width",
      "5.93",
      "6.94",
      "g1x21829 g1x31185 g1x34444 g1x35340 g1x35347 g1x35349",
    ],
    [0, "stroke-width", "5.93", "7.65", "g1x26482 g1x27834 g1x29647 g1x31046"],
    [0, "stroke-width", "6", "10", "g2x36783 g2x39909"],
    [0, "stroke-width", "6.12", "6.61", "g3x38894"],
    [0, "stroke-width", "6.12", "7.16", "g1x31537"],
    [0, "stroke-width", "6.12", "7.89", "g3x40180"],
    [
      0,
      "stroke-width",
      "6.15",
      "6.64",
      "g0x21105 g0x22467 g0x22502 g0x32044 g0x32072 g0x34990 g0x37350 g1x22377 g1x22528 g1x24448 g1x29608",
    ],
    [
      0,
      "stroke-width",
      "6.15",
      "7.2",
      "g0x22479 g0x22617 g0x24642 g0x26194 g0x26774 g0x32827 g0x37336 g1x24451 g1x27865 g1x33623",
    ],
    [
      0,
      "stroke-width",
      "6.15",
      "7.93",
      "g0x22494 g0x22524 g0x22558 g0x33698 g0x37341 g0x38287 g1x22387 g1x24619 g1x31439 g1x34423 g1x34425",
    ],
    [0, "stroke-width", "6.15", "8", "g0x33729"],
    [0, "stroke-width", "6.16", "7.21", "g4x38348"],
    [0, "stroke-width", "6.33", "8", "g0x33907"],
    [
      0,
      "stroke-width",
      "6.36",
      "6.87",
      "g1x22336 g1x22350 g1x22351 g1x22396 g1x24592 g1x26460 g1x27754 g1x27779 g1x29378 g1x31437 g1x32922 g1x33538 g3x28169 g3x31541 g3x33889 g3x38304",
    ],
    [
      0,
      "stroke-width",
      "6.36",
      "7.44",
      "g1x20315 g1x25199 g1x25218 g1x25236 g1x25286 g1x26438 g1x26464 g1x27789 g1x27802 g1x29589 g1x33503 g3x21978 g3x37356 g3x37357",
    ],
    [0, "stroke-width", "6.36", "8", "g1x20820 g1x28790"],
    [
      0,
      "stroke-width",
      "6.38",
      "6.89",
      "g0x22448 g0x25290 g0x25329 g0x25340 g0x25347 g0x25429 g0x25454 g0x26482 g0x27927 g0x28020 g0x28088 g0x30020 g0x31199",
    ],
    [
      0,
      "stroke-width",
      "6.38",
      "7.46",
      "g0x21690 g0x22442 g0x30128 g0x33495 g0x34966 g0x34969 g0x38278 g0x38279",
    ],
    [0, "stroke-width", "6.38", "8", "g0x26609 g0x31198 g0x34444"],
    [0, "stroke-width", "6.55", "7.07", "g1x35336"],
    [
      0,
      "stroke-width",
      "6.58",
      "7.11",
      "g1x20813 g1x20913 g1x22324 g1x24181 g1x25179 g1x27743 g1x28783 g1x30100",
    ],
    [
      0,
      "stroke-width",
      "6.58",
      "7.7",
      "g1x22256 g1x25178 g1x25203 g1x25239 g1x27735",
    ],
    [0, "stroke-width", "6.58", "8", "g1x22338 g1x22353"],
    [
      0,
      "stroke-width",
      "6.61",
      "7.14",
      "g0x20291 g0x20924 g0x20933 g0x21746 g0x24451 g0x25275 g0x25297 g0x25309 g0x25496 g0x27752 g0x27865 g0x29608 g0x30008 g0x33497 g0x34425 g3x20495 g3x21105",
    ],
    [
      0,
      "stroke-width",
      "6.61",
      "7.73",
      "g0x21775 g0x22377 g0x22528 g0x24448 g0x26547 g0x26586 g0x26596 g0x31190 g0x31439 g3x28041 g3x32609 g3x37336",
    ],
    [
      0,
      "stroke-width",
      "6.61",
      "8",
      "g0x22387 g0x26492 g0x26575 g3x33600 g3x37341",
    ],
    [0, "stroke-width", "6.65", "7.32", "g2x12483"],
    [0, "stroke-width", "6.79", "7.33", "g1x20186 g1x22240"],
    [0, "stroke-width", "6.79", "7.94", "g1x21520 g1x29577 g1x33405 g1x36795"],
    [
      0,
      "stroke-width",
      "6.84",
      "7.39",
      "g0x21698 g0x22336 g0x22350 g0x22351 g0x22369 g0x22396 g0x24592 g0x26092 g0x26477",
    ],
    [
      0,
      "stroke-width",
      "6.84",
      "8",
      "g0x22376 g0x22395 g0x23715 g0x26460 g0x32922 g0x32923 g0x33503",
    ],
    [
      0,
      "stroke-width",
      "6.86",
      "7.41",
      "g3x20378 g3x26483 g3x30013 g3x38278 g3x38279",
    ],
    [0, "stroke-width", "6.86", "8", "g3x27834 g3x29647"],
    [0, "stroke-width", "6.88", "10.32", "g2x12517"],
    [0, "stroke-width", "6.88", "7.57", "g2x12526"],
    [0, "stroke-width", "7", "10", "g2x39905"],
    [
      0,
      "stroke-width",
      "7",
      "7.56",
      "g1x20160 g1x20163 g1x21486 g1x21494 g1x23588 g1x25098",
    ],
    [0, "stroke-width", "7", "8", "g1x21482"],
    [0, "stroke-width", "7.04", "8", "g2x20154 g2x28779"],
    [
      0,
      "stroke-width",
      "7.07",
      "7.64",
      "g0x21574 g0x21585 g0x23449 g0x24088 g0x29995 g0x35997",
    ],
    [
      0,
      "stroke-width",
      "7.07",
      "8",
      "g0x25178 g0x25179 g0x25239 g0x27743 g0x27746 g0x36554",
    ],
    [0, "stroke-width", "7.11", "7.68", "g3x30008"],
    [0, "stroke-width", "7.11", "8", "g3x25284 g3x33539 g3x33634"],
    [0, "stroke-width", "7.22", "7.8", "g1x20109 g1x20867 g1x23586"],
    [0, "stroke-width", "7.22", "8", "g1x20010 g1x24178 g1x36790"],
    [0, "stroke-width", "7.24", "8", "g2x27710"],
    [0, "stroke-width", "7.27", "7.85", "g1x20307"],
    [
      0,
      "stroke-width",
      "7.3",
      "7.88",
      "g0x20028 g0x21513 g0x21520 g0x25174 g0x27713 g0x29577",
    ],
    [
      0,
      "stroke-width",
      "7.35",
      "7.94",
      "g3x21677 g3x23715 g3x27802 g3x32922 g3x33503 g3x33524",
    ],
    [0, "stroke-width", "7.35", "8", "g3x26092"],
    [0, "stroke-width", "7.43", "8", "g1x20961 g1x21448"],
    [0, "stroke-width", "7.48", "8.23", "g2x12525"],
    [0, "stroke-width", "7.5", "8.25", "g2x12540"],
    [
      0,
      "stroke-width",
      "7.53",
      "8",
      "g0x19988 g0x21494 g0x25098 g0x30399 g0x37019",
    ],
    [0, "stroke-width", "7.6", "8", "g3x20317 g3x21574 g3x27746"],
    [0, "stroke-width", "7.64", "8", "g1x20058 g1x20866 g1x20960 g1x21274"],
    [0, "stroke-width", "7.7", "8", "g1x21313 g2x20011 g2x36790"],
    [0, "stroke-width", "7.76", "8", "g0x20010 g0x20867 g0x24040 g0x36790"],
    [0, "stroke-width", "7.85", "8", "g3x22240 g3x23431 g3x33251 g3x33405"],
    [0, "stroke-width", "7.99", "8", "g0x21448"],
    [0, "stroke-width", "8.2", "10.82", "g1x12491 g1x12525"],
    [0, "stroke-width", "8.2", "11.48", "g1x12467 g1x12504"],
    [0, "stroke-width", "8.2", "13", "g1x12522"],
    [0, "stroke-width", "8.2", "9.68", "g1x12426 g1x12520"],
    [0, "stroke-width", "8.5", "10.03", "g0x12520"],
    [0, "stroke-width", "8.5", "10.63", "g0x12467"],
    [0, "stroke-width", "8.5", "11.9", "g0x12456 g0x12504"],
    [0, "stroke-width", "8.5", "9.35", "g0x12525"],
    [0, "stroke-width", "9.2", "10.12", "g3x12525"],
    [0, "stroke-width", "9.2", "10.86", "g3x12456"],
    [0, "stroke-width", "9.2", "11.5", "g3x12491"],
    [
      1,
      "stroke-width",
      "4.02",
      "4.34",
      "g2x26348 g2x32591 g2x33387 g2x34360 g2x37910 g2x38734 g2x38735 g2x39522 g2x39706 g2x40469",
    ],
    [
      1,
      "stroke-width",
      "4.02",
      "4.7",
      "g2x22209 g2x22217 g2x23372 g2x23423 g2x24017 g2x24023 g2x24398 g2x25087 g2x25885 g2x25886 g2x25890 g2x26333 g2x27347 g2x27409 g2x27421 g2x28689 g2x28743 g2x28750 g2x28766 g2x29190 g2x30316 g2x30320 g2x31833 g2x31990 g2x32393 g2x32400 g2x32401 g2x32403 g2x32408 g2x32410 g2x33248 g2x34311 g2x34323 g2x34875 g2x35741 g2x36504 g2x36522 g2x36705 g2x36706 g2x36708 g2x37312 g2x37969 g2x37970 g2x37978 g2x37997 g2x38002 g2x38005 g2x38014 g2x38718 g2x38721 g2x38733 g2x39025 g2x39027 g2x39333 g2x39486 g2x39887 g2x39946 g2x39949 g2x39954 g2x39972 g2x39984 g2x39993 g2x40007 g2x40018 g2x40023 g2x40039 g2x40056 g2x40423 g2x40429 g2x40434 g2x40572",
    ],
    [
      1,
      "stroke-width",
      "4.02",
      "5.19",
      "g2x24018 g2x27345 g2x27403 g2x27410 g2x27423 g2x28773 g2x31341 g2x31344 g2x31818 g2x34876 g2x35722 g2x35733 g2x35909 g2x37883 g2x37895 g2x37956 g2x37957 g2x37984 g2x39256 g2x40035 g2x40806 g2x40810 g2x40812 g2x40822 g2x40823",
    ],
    [
      1,
      "stroke-width",
      "4.02",
      "5.79",
      "g2x25088 g2x25891 g2x26344 g2x32412 g2x34309 g2x35730 g2x37939 g2x40801",
    ],
    [1, "stroke-width", "4.02", "6.43", "g2x31988 g2x39936"],
    [1, "stroke-width", "4.02", "9.45", "g2x36783 g2x39905"],
    [
      1,
      "stroke-width",
      "4.05",
      "4.37",
      "g2x22748 g2x27256 g2x27368 g2x31020 g2x33243 g2x35724 g2x37323 g2x37827 g2x40378 g2x40384",
    ],
    [
      1,
      "stroke-width",
      "4.05",
      "4.74",
      "g2x22757 g2x27263 g2x27372 g2x29903 g2x30309 g2x32396 g2x32648 g2x33242 g2x34794 g2x35263 g2x35712 g2x36118 g2x37848 g2x37903 g2x37940 g2x37979 g2x38704 g2x38710 g2x38854 g2x39230 g2x39470 g2x39635 g2x39944 g2x40367",
    ],
    [
      1,
      "stroke-width",
      "4.05",
      "5.22",
      "g2x25856 g2x26407 g2x28753 g2x29200 g2x29908 g2x30087 g2x31337 g2x32697 g2x36490 g2x36500 g2x37938 g2x37942 g2x39873 g2x39957 g2x40799 g2x40800",
    ],
    [1, "stroke-width", "4.05", "5.83", "g2x27387 g2x31319 g2x34249"],
    [1, "stroke-width", "4.05", "6.48", "g2x32381 g2x34326"],
    [1, "stroke-width", "4.19", "6.7", "g2x38370"],
    [1, "stroke-width", "4.24", "4.96", "g2x32207"],
    [
      1,
      "stroke-width",
      "4.28",
      "4.62",
      "g2x20791 g2x25074 g2x25139 g2x31019 g2x31331 g2x31807 g2x31811 g2x32345 g2x32379 g2x32383 g2x32891 g2x33219 g2x33380 g2x36692 g2x36700 g2x37636 g2x37772 g2x38617 g2x38622 g2x39460 g2x39889",
    ],
    [
      1,
      "stroke-width",
      "4.28",
      "5.01",
      "g2x22746 g2x22752 g2x22756 g2x25045 g2x25085 g2x26075 g2x26292 g2x28748 g2x29118 g2x29205 g2x31153 g2x32342 g2x32373 g2x32886 g2x32889 g2x34269 g2x34811 g2x34831 g2x34838 g2x35181 g2x35663 g2x35992 g2x36103 g2x36463 g2x36788 g2x37294 g2x37299 g2x37832 g2x37847 g2x37907 g2x37908 g2x38717 g2x38856 g2x39464 g2x39479 g2x39630 g2x39860 g2x40364 g2x40791",
    ],
    [
      1,
      "stroke-width",
      "4.28",
      "5.52",
      "g2x28696 g2x28711 g2x29197 g2x34338 g2x38698 g2x40335",
    ],
    [1, "stroke-width", "4.28", "6.16", "g2x27188 g2x27330 g2x29211 g2x38373"],
    [1, "stroke-width", "4.28", "6.85", "g2x25878 g2x32694 g2x36114"],
    [1, "stroke-width", "4.32", "4.67", "g2x21313"],
    [1, "stroke-width", "4.32", "5.05", "g2x23544"],
    [1, "stroke-width", "4.32", "6.91", "g2x22823"],
    [
      1,
      "stroke-width",
      "4.5",
      "4.86",
      "g2x23333 g2x23350 g2x24509 g2x25033 g2x25078 g2x25793 g2x25861 g2x27281 g2x27315 g2x28638 g2x29158 g2x29849 g2x30704 g2x31321 g2x31805 g2x32305 g2x32883 g2x34251 g2x35141 g2x35168 g2x35172 g2x37290 g2x37852",
    ],
    [
      1,
      "stroke-width",
      "4.5",
      "5.27",
      "g2x20725 g2x24979 g2x25031 g2x28654 g2x28682 g2x28712 g2x29864 g2x29881 g2x31327 g2x31751 g2x31965 g2x31979 g2x32309 g2x32394 g2x32583 g2x33238 g2x34784 g2x34796 g2x34797 g2x34806 g2x34890 g2x35148 g2x35678 g2x36460 g2x36466 g2x36484 g2x36696 g2x37657 g2x37718 g2x37733 g2x37744 g2x37758 g2x37787 g2x37808 g2x37817 g2x37830 g2x37841 g2x37861 g2x37892 g2x38876 g2x39419 g2x39439 g2x39469 g2x39791 g2x39823 g2x40672",
    ],
    [
      1,
      "stroke-width",
      "4.5",
      "5.81",
      "g2x21234 g2x22184 g2x22739 g2x27386 g2x28655 g2x28677 g2x31745 g2x32265 g2x35624 g2x37672 g2x37675 g2x37679 g2x37799 g2x38692 g2x38998",
    ],
    [1, "stroke-width", "4.5", "6.48", "g2x26330 g2x27567 g2x37740"],
    [1, "stroke-width", "4.5", "7.2", "g2x31782"],
    [1, "stroke-width", "4.5", "8", "g2x39811"],
    [1, "stroke-width", "4.58", "4.95", "g2x29914"],
    [1, "stroke-width", "4.59", "6.06", "g2x12467 g2x12518"],
    [
      1,
      "stroke-width",
      "4.73",
      "5.11",
      "g2x22189 g2x25827 g2x26286 g2x27189 g2x27192 g2x27205 g2x27209 g2x27297 g2x29159 g2x29173 g2x29848 g2x29854 g2x29859 g2x30967 g2x30971 g2x31966 g2x32764 g2x33376 g2x34212 g2x34219 g2x34254 g2x34763 g2x34830 g2x35919 g2x36090 g2x36447 g2x36774 g2x37648 g2x37669 g2x39427 g2x39438 g2x39673 g2x40254 g2x40260 g2x40288 g2x40329",
    ],
    [
      1,
      "stroke-width",
      "4.73",
      "5.53",
      "g2x20705 g2x20759 g2x20957 g2x22176 g2x22718 g2x22740 g2x23994 g2x23997 g2x24927 g2x26336 g2x27199 g2x27273 g2x27284 g2x27355 g2x28520 g2x28628 g2x28644 g2x29136 g2x29140 g2x29539 g2x29856 g2x29863 g2x29867 g2x31325 g2x32230 g2x32687 g2x32884 g2x32885 g2x33200 g2x33208 g2x33290 g2x34752 g2x34774 g2x35616 g2x35654 g2x35674 g2x35679 g2x35987 g2x36684 g2x36775 g2x37554 g2x37658 g2x37663 g2x37703 g2x37728 g2x37742 g2x38580 g2x38971 g2x38983 g2x39192 g2x39197 g2x39426 g2x40235 g2x40273 g2x40274 g2x40281 g2x40660 g2x40664 g2x40670",
    ],
    [
      1,
      "stroke-width",
      "4.73",
      "6.1",
      "g2x22743 g2x24974 g2x26406 g2x27156 g2x27208 g2x29131 g2x29138 g2x30290 g2x30375 g2x30649 g2x30973 g2x30977 g2x31476 g2x31957 g2x34175 g2x36776 g2x38326 g2x38362 g2x39782 g2x39796 g2x39797 g2x39818 g2x39822 g2x39830 g2x40257",
    ],
    [1, "stroke-width", "4.73", "6.81", "g2x26312 g2x27214 g2x38579"],
    [1, "stroke-width", "4.73", "8", "g2x29887 g2x31324 g2x40802"],
    [1, "stroke-width", "4.94", "5.78", "g2x32094"],
    [
      1,
      "stroke-width",
      "4.96",
      "5.36",
      "g2x20736 g2x20766 g2x22686 g2x23961 g2x23975 g2x24976 g2x24977 g2x25036 g2x25062 g2x25721 g2x27067 g2x27118 g2x27119 g2x27134 g2x27141 g2x27153 g2x27163 g2x27225 g2x28542 g2x28546 g2x28580 g2x28635 g2x28652 g2x29830 g2x31690 g2x32241 g2x32266 g2x32274 g2x34154 g2x34218 g2x34253 g2x34697 g2x35126 g2x35598 g2x35607 g2x35665 g2x36982 g2x37561 g2x37625 g2x37661 g2x37664 g2x37676 g2x38671 g2x38676 g2x38748 g2x38963 g2x38964",
    ],
    [
      1,
      "stroke-width",
      "4.96",
      "5.8",
      "g2x20685 g2x20711 g2x20756 g2x22727 g2x23954 g2x24505 g2x24508 g2x24917 g2x24935 g2x25129 g2x25806 g2x25816 g2x26285 g2x26373 g2x27045 g2x27190 g2x28552 g2x28608 g2x28641 g2x29056 g2x29128 g2x29518 g2x31706 g2x32182 g2x32289 g2x32637 g2x32686 g2x33229 g2x34122 g2x34136 g2x34220 g2x35552 g2x35584 g2x35617 g2x36374 g2x36425 g2x36667 g2x36686 g2x37559 g2x37586 g2x37628 g2x37638 g2x37665 g2x37690 g2x37700 g2x37719 g2x38355 g2x38358 g2x38968 g2x40210 g2x40255",
    ],
    [
      1,
      "stroke-width",
      "4.96",
      "6.4",
      "g2x21123 g2x22685 g2x24501 g2x27123 g2x27287 g2x27296 g2x28417 g2x28598 g2x28606 g2x30634 g2x31469 g2x35627",
    ],
    [1, "stroke-width", "4.96", "7.14", "g2x35580"],
    [1, "stroke-width", "4.96", "7.94", "g2x29107"],
    [
      1,
      "stroke-width",
      "5.19",
      "5.61",
      "g2x20693 g2x22123 g2x22604 g2x22892 g2x23565 g2x24503 g2x24504 g2x24928 g2x26283 g2x27195 g2x27250 g2x28558 g2x28614 g2x29020 g2x29088 g2x29114 g2x30230 g2x30688 g2x31932 g2x34033 g2x34207 g2x36651 g2x36772 g2x37439 g2x37496 g2x37500 g2x37502 g2x37530 g2x37543 g2x37582 g2x37591 g2x37607 g2x37609 g2x37618 g2x38666 g2x38673 g2x40195",
    ],
    [
      1,
      "stroke-width",
      "5.19",
      "6.07",
      "g2x22072 g2x22676 g2x24999 g2x27040 g2x28540 g2x28575 g2x29066 g2x31262 g2x32203 g2x32737 g2x35064 g2x35101 g2x35504 g2x35527 g2x35533 g2x35543 g2x35551 g2x35565 g2x35596 g2x37512 g2x37529 g2x37568 g2x37605 g2x37624 g2x37671 g2x37678 g2x38901 g2x39376 g2x40222",
    ],
    [
      1,
      "stroke-width",
      "5.19",
      "6.7",
      "g2x22745 g2x24880 g2x24944 g2x27106 g2x27167 g2x28639 g2x29096 g2x29157 g2x37521 g2x38675",
    ],
    [1, "stroke-width", "5.19", "8", "g2x26244 g2x26905 g2x27262"],
    [1, "stroke-width", "5.21", "5.63", "g2x24120"],
    [1, "stroke-width", "5.36", "5.79", "g4x25088 g4x35722"],
    [1, "stroke-width", "5.36", "6.27", "g4x23372 g4x24018"],
    [1, "stroke-width", "5.4", "5.83", "g4x28753"],
    [
      1,
      "stroke-width",
      "5.42",
      "5.85",
      "g2x20658 g2x20956 g2x22087 g2x24495 g2x24499 g2x24921 g2x26829 g2x27091 g2x27102 g2x28319 g2x28330 g2x28408 g2x28453 g2x28956 g2x29014 g2x29795 g2x29814 g2x30061 g2x30066 g2x31252 g2x31256 g2x31260 g2x31687 g2x32147 g2x32189 g2x36631 g2x36638 g2x37443 g2x37454 g2x37535 g2x38647 g2x38900 g2x39356 g2x39368",
    ],
    [
      1,
      "stroke-width",
      "5.42",
      "6.34",
      "g2x20757 g2x22696 g2x24826 g2x26365 g2x26914 g2x27071 g2x29334 g2x30059 g2x30060 g2x31467 g2x31640 g2x31642 g2x32089 g2x33131 g2x34595 g2x35057 g2x35231 g2x35468 g2x35511 g2x35538 g2x35558 g2x38568 g2x39384",
    ],
    [1, "stroke-width", "5.42", "6.99", "g2x27054 g2x31565 g2x32156"],
    [
      1,
      "stroke-width",
      "5.42",
      "7.8",
      "g2x20955 g2x26220 g2x33750 g2x37434 g2x37444 g2x37503 g2x37531",
    ],
    [1, "stroke-width", "5.59", "8", "g2x39865"],
    [
      1,
      "stroke-width",
      "5.64",
      "6.09",
      "g2x20579 g2x20626 g2x21892 g2x22575 g2x26218 g2x26227 g2x26827 g2x26863 g2x26890 g2x26922 g2x27009 g2x28210 g2x29313 g2x31118 g2x31128 g2x36965 g2x37377 g2x37383 g2x37386 g2x37390 g2x37399 g2x37406 g2x37467 g2x39348",
    ],
    [
      1,
      "stroke-width",
      "5.64",
      "6.6",
      "g2x22585 g2x24035 g2x26792 g2x26984 g2x28325 g2x30052 g2x32083 g2x33747 g2x35084 g2x35433 g2x35445 g2x36924 g2x37427 g2x38311",
    ],
    [
      1,
      "stroke-width",
      "5.64",
      "7.28",
      "g2x20513 g2x30570 g2x31530 g2x38924 g2x38929 g2x38930",
    ],
    [1, "stroke-width", "5.64", "8", "g2x26181 g2x26201 g2x29754 g2x33107"],
    [1, "stroke-width", "5.7", "6.16", "g4x20791 g4x25871 g4x25880"],
    [1, "stroke-width", "5.7", "6.67", "g4x22752 g4x22756"],
    [1, "stroke-width", "5.7", "8", "g4x31774"],
    [
      1,
      "stroke-width",
      "5.87",
      "6.34",
      "g2x20613 g2x26707 g2x26873 g2x31541 g2x31560 g2x33063 g2x35007",
    ],
    [
      1,
      "stroke-width",
      "5.87",
      "6.87",
      "g2x21927 g2x24822 g2x25462 g2x25613 g2x26179 g2x26190 g2x28037 g2x28169 g2x35041 g2x37349 g2x37351",
    ],
    [
      1,
      "stroke-width",
      "5.87",
      "7.57",
      "g2x22517 g2x22612 g2x22628 g2x24717 g2x26187 g2x26206 g2x26210 g2x37361 g2x40778",
    ],
    [
      1,
      "stroke-width",
      "5.87",
      "8",
      "g2x25645 g2x26160 g2x35387 g2x35440 g2x37356 g2x37357",
    ],
    [1, "stroke-width", "6.01", "6.49", "g4x34298"],
    [
      1,
      "stroke-width",
      "6.1",
      "6.59",
      "g2x21840 g2x22281 g2x22502 g2x26781 g2x28034 g2x28206 g2x29657 g2x30151 g2x37341",
    ],
    [
      1,
      "stroke-width",
      "6.1",
      "7.14",
      "g2x21857 g2x23497 g2x24658 g2x25445 g2x25486 g2x25503 g2x25586 g2x28041 g2x30025 g2x30030 g2x32609 g2x32827 g2x33013 g2x33688 g2x33743 g2x35393 g2x37336",
    ],
    [
      1,
      "stroke-width",
      "6.1",
      "7.87",
      "g2x20495 g2x22479 g2x22524 g2x22558 g2x22617 g2x26124 g2x26143 g2x26622 g2x26774 g2x29674 g2x30789 g2x31204 g2x32611 g2x34531 g2x37350",
    ],
    [
      1,
      "stroke-width",
      "6.1",
      "8",
      "g2x22467 g2x26387 g2x26690 g2x28883 g2x33019 g2x33046",
    ],
    [1, "stroke-width", "6.31", "6.81", "g4x25827 g4x31329"],
    [1, "stroke-width", "6.31", "7.38", "g4x22740"],
    [1, "stroke-width", "6.31", "8", "g4x31712 g4x34349"],
    [
      1,
      "stroke-width",
      "6.33",
      "6.84",
      "g2x20882 g2x22426 g2x27834 g2x31873 g2x33670",
    ],
    [
      1,
      "stroke-width",
      "6.33",
      "7.41",
      "g2x20931 g2x22282 g2x22448 g2x25290 g2x25347 g2x25429 g2x25454 g2x26576 g2x26608 g2x29621 g2x29647 g2x31487",
    ],
    [
      1,
      "stroke-width",
      "6.33",
      "8",
      "g2x22399 g2x22436 g2x22442 g2x22444 g2x22484 g2x23043 g2x24596 g2x26106 g2x26544 g2x26609 g2x27751 g2x28855 g2x30128 g2x31198 g2x32984 g2x33495 g2x35340 g2x35344",
    ],
    [
      1,
      "stroke-width",
      "6.56",
      "7.08",
      "g2x20291 g2x20294 g2x20365 g2x20451 g2x21669 g2x21687 g2x21745 g2x24614 g2x25275 g2x30008 g2x31176 g2x38585",
    ],
    [
      1,
      "stroke-width",
      "6.56",
      "7.68",
      "g2x20339 g2x20395 g2x21775 g2x22528 g2x22856 g2x26503 g2x31439 g2x31861 g2x33012 g2x33527 g2x33529 g2x33545",
    ],
    [
      1,
      "stroke-width",
      "6.56",
      "8",
      "g2x21703 g2x21720 g2x22372 g2x22377 g2x22378 g2x23006 g2x25297 g2x25496 g2x26097 g2x26505 g2x26586 g2x27752 g2x27860 g2x29608 g2x30343 g2x31188 g2x31482 g2x32974 g2x32987 g2x33261 g2x34423",
    ],
    [
      1,
      "stroke-width",
      "6.61",
      "7.14",
      "g4x22685 g4x22727 g4x25747 g4x25797 g4x27299",
    ],
    [1, "stroke-width", "6.61", "7.73", "g4x31757"],
    [1, "stroke-width", "6.77", "8", "g2x21690"],
    [
      1,
      "stroke-width",
      "6.78",
      "7.32",
      "g2x21599 g2x22351 g2x25269 g2x25301 g2x26460 g2x27822 g2x32596 g2x32941 g2x33500 g2x36763",
    ],
    [1, "stroke-width", "6.78", "7.93", "g2x22395 g2x26092 g2x33433"],
    [
      1,
      "stroke-width",
      "6.78",
      "8",
      "g2x20303 g2x20342 g2x21677 g2x22336 g2x22396 g2x22993 g2x23453 g2x25199 g2x25211 g2x25218 g2x25286 g2x26089 g2x26438 g2x26477 g2x27802 g2x27882 g2x29589 g2x30716 g2x31437 g2x32923 g2x32925",
    ],
    [1, "stroke-width", "6.8", "8", "g2x28779"],
    [1, "stroke-width", "6.92", "8", "g4x38348"],
    [1, "stroke-width", "7.01", "7.57", "g2x20813 g2x21574 g2x21645 g2x24531"],
    [
      1,
      "stroke-width",
      "7.01",
      "8",
      "g2x20225 g2x20851 g2x21576 g2x21623 g2x21653 g2x22317 g2x22324 g2x22904 g2x24181 g2x25178 g2x25239 g2x27735 g2x27740 g2x27743 g2x29282 g2x30100 g2x30337 g2x32650 g2x35997",
    ],
    [1, "stroke-width", "7.04", "7.6", "g2x20241"],
    [1, "stroke-width", "7.04", "8", "g2x23376"],
    [
      1,
      "stroke-width",
      "7.24",
      "7.82",
      "g2x20028 g2x21558 g2x22901 g2x24196 g2x26354 g2x27712",
    ],
    [
      1,
      "stroke-width",
      "7.24",
      "8",
      "g2x20189 g2x21513 g2x21520 g2x21636 g2x22310 g2x25174 g2x29577 g2x29976 g2x37030",
    ],
    [
      1,
      "stroke-width",
      "7.47",
      "8",
      "g2x19988 g2x20014 g2x20016 g2x20117 g2x20160 g2x20161 g2x21494 g2x22825 g2x23588 g2x32594 g2x37015 g2x37019",
    ],
    [1, "stroke-width", "7.48", "8.83", "g2x12514"],
    [1, "stroke-width", "7.7", "16", "g2x12306"],
    [
      1,
      "stroke-width",
      "7.7",
      "8",
      "g2x19991 g2x20867 g2x21314 g2x23586 g2x24050 g2x33401",
    ],
    [1, "stroke-width", "7.93", "8", "g2x24319"],
    [1, "stroke-width", "7.99", "8", "g2x20176"],
    [2, "stroke-width", "4.16", "4.87", "g2x24907"],
    [2, "stroke-width", "4.32", "6.22", "g2x22763 g2x24037"],
    [2, "stroke-width", "4.32", "6.91", "g2x23376"],
    [2, "stroke-width", "4.33", "7.79", "g2x36984"],
    [2, "stroke-width", "4.52", "5.29", "g2x31246"],
    [2, "stroke-width", "4.53", "5.3", "g2x32178"],
    [2, "stroke-width", "4.56", "5.34", "g2x32154"],
    [2, "stroke-width", "4.77", "5.58", "g2x32094"],
    [2, "stroke-width", "4.86", "5.25", "g2x28187"],
    [2, "stroke-width", "4.87", "5.26", "g2x32117"],
    [2, "stroke-width", "5.05", "5.45", "g2x28155"],
    [2, "stroke-width", "6.18", "7.23", "g2x32207"],
    [2, "stroke-width", "6.63", "7.16", "g2x20307"],
    [2, "stroke-width", "7.04", "8", "g2x22823 g2x23544 g2x26376"],
    [2, "stroke-width", "7.61", "8", "g2x24120"],
    [3, "stroke-width", "2.87", "3.36", "g2x31246"],
    [3, "stroke-width", "3.21", "3.47", "g2x28155"],
    [3, "stroke-width", "3.3", "3.56", "g2x25431"],
    [3, "stroke-width", "3.98", "4.3", "g2x35069"],
    [3, "stroke-width", "4.01", "4.69", "g2x24907"],
    [3, "stroke-width", "4.32", "4.67", "g2x20241"],
    [3, "stroke-width", "4.32", "5.57", "g2x19978 g2x26376 g2x27491"],
    [3, "stroke-width", "4.32", "6.91", "g2x27490"],
    [3, "stroke-width", "4.37", "5.11", "g2x32178"],
    [3, "stroke-width", "4.4", "5.15", "g2x32154"],
    [3, "stroke-width", "4.48", "8", "g2x36984"],
    [3, "stroke-width", "4.71", "5.09", "g2x32117"],
    [3, "stroke-width", "4.85", "5.24", "g2x31526"],
    [3, "stroke-width", "4.94", "5.78", "g2x38548"],
    [3, "stroke-width", "5.04", "5.44", "g2x28187"],
    [3, "stroke-width", "5.28", "5.7", "g2x25369"],
    [3, "stroke-width", "5.4", "5.83", "g2x24120"],
    [3, "stroke-width", "6.8", "7.96", "g2x23544"],
    [3, "stroke-width", "6.8", "8", "g2x20027"],
    [3, "stroke-width", "6.96", "8", "g2x32094"],
    [4, "stroke-width", "2.53", "2.73", "g2x35069"],
    [4, "stroke-width", "2.55", "2.98", "g2x24907"],
    [4, "stroke-width", "2.62", "2.83", "g2x25539"],
    [4, "stroke-width", "3.03", "3.55", "g2x32094 g2x38548"],
    [4, "stroke-width", "3.08", "3.33", "g2x31526"],
    [4, "stroke-width", "3.09", "3.34", "g2x28187"],
    [4, "stroke-width", "3.31", "3.57", "g2x24120"],
    [4, "stroke-width", "3.36", "3.63", "g2x25369"],
    [4, "stroke-width", "4.07", "4.4", "g2x20307"],
    [4, "stroke-width", "4.32", "6.22", "g2x20027"],
    [4, "stroke-width", "4.7", "5.08", "g2x36321"],
    [4, "stroke-width", "4.86", "5.25", "g2x35373"],
    [4, "stroke-width", "4.99", "5.39", "g2x32068"],
    [4, "stroke-width", "5.06", "5.46", "g2x38918"],
    [4, "stroke-width", "5.11", "5.52", "g2x26223"],
    [4, "stroke-width", "5.23", "5.65", "g2x28155"],
    [4, "stroke-width", "5.37", "5.8", "g2x25431"],
    [4, "stroke-width", "6.32", "8", "g2x36984"],
    [4, "stroke-width", "6.38", "7.46", "g2x32178"],
    [4, "stroke-width", "6.43", "7.52", "g2x32154"],
    [4, "stroke-width", "6.59", "7.71", "g2x31246"],
    [4, "stroke-width", "6.87", "7.42", "g2x32117"],
    [5, "stroke-width", "2.75", "4.95", "g2x36984"],
    [5, "stroke-width", "2.78", "3.25", "g2x32178"],
    [5, "stroke-width", "2.8", "3.28", "g2x32154"],
    [5, "stroke-width", "2.88", "3.11", "g2x36321"],
    [5, "stroke-width", "2.99", "3.23", "g2x32117"],
    [5, "stroke-width", "3.09", "3.34", "g2x35373"],
    [5, "stroke-width", "3.14", "3.39", "g2x26223"],
    [5, "stroke-width", "3.46", "4.05", "g2x30495"],
    [5, "stroke-width", "4.07", "4.4", "g2x38989"],
    [5, "stroke-width", "4.12", "4.45", "g2x35069"],
    [5, "stroke-width", "4.27", "4.61", "g2x25539"],
    [5, "stroke-width", "4.68", "5.48", "g2x31246"],
    [5, "stroke-width", "4.77", "5.58", "g2x38548"],
    [5, "stroke-width", "4.82", "5.21", "g2x32068"],
    [5, "stroke-width", "4.85", "5.24", "g2x31561"],
    [5, "stroke-width", "4.97", "7.95", "g2x30701"],
    [5, "stroke-width", "5.02", "5.42", "g2x31526"],
    [5, "stroke-width", "5.19", "5.61", "g2x25431"],
    [5, "stroke-width", "5.47", "5.91", "g2x25369"],
    [5, "stroke-width", "5.62", "8", "g2x35330"],
    [5, "stroke-width", "5.74", "8", "g2x35336"],
    [5, "stroke-width", "6.07", "7.1", "g2x38750"],
    [5, "stroke-width", "7.14", "7.71", "g2x38918"],
    [6, "stroke-width", "2.78", "3.25", "g2x22659"],
    [6, "stroke-width", "2.84", "3.07", "g2x26367"],
    [6, "stroke-width", "3.08", "3.33", "g2x31561"],
    [6, "stroke-width", "3.11", "3.36", "g2x38918"],
    [6, "stroke-width", "3.16", "5.06", "g2x30701"],
    [6, "stroke-width", "3.57", "5.14", "g2x35330"],
    [6, "stroke-width", "3.65", "5.26", "g2x35336"],
    [6, "stroke-width", "4.04", "5.82", "g2x26332"],
    [6, "stroke-width", "4.12", "4.45", "g2x25539 g2x31684"],
    [6, "stroke-width", "4.12", "4.82", "g2x35242"],
    [6, "stroke-width", "4.22", "4.56", "g2x38989"],
    [6, "stroke-width", "4.94", "5.34", "g2x26223"],
    [6, "stroke-width", "4.97", "7.95", "g2x35413"],
    [6, "stroke-width", "5.04", "5.44", "g2x35373"],
    [6, "stroke-width", "5.81", "6.27", "g2x35069"],
    [6, "stroke-width", "6.62", "7.15", "g2x36321"],
    [6, "stroke-width", "6.95", "8", "g2x38548"],
    [6, "stroke-width", "7.03", "7.59", "g2x32068"],
    [6, "stroke-width", "7.07", "7.64", "g2x31526"],
    [6, "stroke-width", "7.57", "8", "g2x25431"],
    [6, "stroke-width", "7.94", "8", "g2x30495"],
    [7, "stroke-width", "2.48", "3.57", "g2x26332"],
    [7, "stroke-width", "2.59", "2.8", "g2x38989"],
    [7, "stroke-width", "2.61", "2.82", "g2x31684"],
    [7, "stroke-width", "2.61", "3.05", "g2x35242"],
    [7, "stroke-width", "3.06", "3.3", "g2x32068"],
    [7, "stroke-width", "3.16", "5.06", "g2x35413"],
    [7, "stroke-width", "3.73", "4.36", "g2x38750"],
    [7, "stroke-width", "4.54", "4.9", "g2x36321"],
    [7, "stroke-width", "4.63", "5", "g2x26367"],
    [7, "stroke-width", "4.64", "5.43", "g2x35430"],
    [7, "stroke-width", "4.77", "5.15", "g2x35443"],
    [7, "stroke-width", "4.77", "5.58", "g2x35388"],
    [7, "stroke-width", "4.89", "5.28", "g2x38918"],
    [7, "stroke-width", "5.14", "8", "g2x30701"],
    [7, "stroke-width", "5.64", "6.6", "g2x30495"],
    [7, "stroke-width", "5.82", "8", "g2x35330"],
    [7, "stroke-width", "5.94", "8", "g2x35336"],
    [7, "stroke-width", "6.01", "6.49", "g2x25539"],
    [7, "stroke-width", "6.38", "7.46", "g2x22659"],
    [7, "stroke-width", "7.07", "7.64", "g2x31561"],
    [8, "stroke-width", "2.95", "3.45", "g2x35430"],
    [8, "stroke-width", "3.03", "3.27", "g2x35443"],
    [8, "stroke-width", "3.03", "3.55", "g2x35388"],
    [8, "stroke-width", "3.9", "5.62", "g2x26332"],
    [8, "stroke-width", "4.26", "4.6", "g2x31684"],
    [8, "stroke-width", "4.37", "5.11", "g2x22659"],
    [8, "stroke-width", "5.02", "5.42", "g2x31561"],
    [8, "stroke-width", "5.14", "8", "g2x35413"],
    [8, "stroke-width", "5.44", "6.36", "g2x30495"],
    [8, "stroke-width", "5.87", "6.87", "g2x38750"],
    [8, "stroke-width", "6", "7.02", "g2x35242"],
    [9, "stroke-width", "2.14", "2.31", "g2x39015"],
    [9, "stroke-width", "4.26", "4.98", "g2x35242"],
    [9, "stroke-width", "4.29", "6.18", "g2x35531"],
    [9, "stroke-width", "4.53", "5.3", "g2x22659"],
    [9, "stroke-width", "4.8", "5.62", "g2x35430"],
    [9, "stroke-width", "4.94", "5.34", "g2x35443"],
    [9, "stroke-width", "4.94", "5.78", "g2x35388"],
    [9, "stroke-width", "5.69", "8", "g2x26332"],
    [9, "stroke-width", "6", "6.48", "g2x31684"],
    [9, "stroke-width", "7.25", "8", "g2x35413"],
    [10, "stroke-width", "2.72", "3.92", "g2x35531"],
    [10, "stroke-width", "3.49", "3.77", "g2x39015"],
    [10, "stroke-width", "6.77", "7.92", "g2x35430"],
    [10, "stroke-width", "6.96", "7.52", "g2x35443"],
    [10, "stroke-width", "6.96", "8", "g2x35388"],
    [11, "stroke-width", "4.44", "6.39", "g2x35531"],
    [11, "stroke-width", "4.92", "5.31", "g2x39015"],
    [12, "stroke-width", "3.37", "3.64", "g2x39015"],
    [12, "stroke-width", "6.25", "8", "g2x35531"],
  ]);
}

function restore022(text: string) {
  return undoDrawingChanges(text, "0.023", 87, [
    [-1, "cy", "5", "-3", "g4x267 g4x775"],
    [-1, "d", "M11 5L21 26M40 0L50 21", "M11 7L21 28M40 2L50 23", "g3x65438"],
    [-1, "d", "M11 5L21 26M40 0L50 21", "M9 9L19 34M38 4L48 29", "g2x65438"],
    [
      -1,
      "d",
      "M37.62 108L28.62 125",
      "M45.62 108Q45.62 122 31.62 129",
      "g2x537 g2x806",
    ],
    [-1, "d", "M40.12 108L31.12 125", "M48.12 108L34.12 129", "g0x537 g0x806"],
    [-1, "d", "M41.12 108L32.12 125", "M49.12 108L31.12 129", "g1x537 g1x806"],
    [-1, "d", "M41.62 108L32.62 125", "M37.62 108L15.62 129", "g3x537 g3x806"],
    [
      -1,
      "d",
      "M47.25 99Q20.25 126 46.12 124",
      "M55.25 99Q35.25 126 57.25 124",
      "g3x261 g3x808",
    ],
    [
      -1,
      "d",
      "M48.25 99Q21.25 126 47.12 124",
      "M56.25 99Q36.25 126 58.25 124",
      "g2x261 g2x808",
    ],
    [-1, "d", "M49.12 108L40.12 125", "M53.12 108L39.12 129", "g4x537 g4x806"],
    [
      -1,
      "d",
      "M49.25 99Q22.25 126 48.12 124",
      "M44.25 99Q12.25 126 48.25 128",
      "g0x261 g0x808",
    ],
    [
      -1,
      "d",
      "M78 -8L87 5M107 -11L116 2",
      "M80 -8L89 9M109 -11L118 6",
      "g0x12364 g0x12441",
    ],
    [-1, "r", "7.05", "11", "g4x267 g4x775"],
    [-1, "stroke-width", "5.6", "9", "g2x261 g2x537 g2x806 g2x808"],
    [-1, "stroke-width", "5.98", "9", "g2x65438"],
    [-1, "stroke-width", "6.3", "9", "g3x261 g3x537 g3x806 g3x808"],
    [-1, "stroke-width", "6.4", "10", "g0x261 g0x808"],
    [-1, "stroke-width", "6.4", "10.5", "g0x537 g0x806"],
    [-1, "stroke-width", "6.6", "9", "g1x537 g1x806"],
    [-1, "stroke-width", "7.24", "11", "g0x65438"],
    [-1, "stroke-width", "7.82", "9", "g3x65438"],
    [-1, "stroke-width", "8.2", "9", "g4x537 g4x806"],
    [-1, "stroke-width", "9", "14", "g2x12364 g2x12441"],
    [
      0,
      "d",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M52.86 0.41L78.55 0.41L78.55 44.51L69.53 44.51M56.41 6.51L66.25 17.77M52.86 36.07L70.62 24.34M83.67 0.41L109.36 0.41L109.36 44.51L100.34 44.51M87.23 6.51L97.06 17.77M83.67 36.07L101.44 24.34M81.93 53.06Q72.05 61.11 52.86 66.21M81.93 53.06Q89.49 60.44 111 66.21M99.37 70.15Q81.35 76.69 56.93 79.19M104.02 79.81Q85.42 86.35 59.84 89.16M108.67 89.47Q86 97.88 54.6 100.69",
      "M11.81 54.14Q27.87 53.49 43.93 54.14M9 101Q27.87 100.35 46.74 101M15.42 37.99Q27.87 37.34 40.32 37.99M27.87 -1Q16.23 31.49 9.4 34.74M27.87 -1Q39.51 31.49 46.34 34.74M27.87 33.32L27.87 100.27M14.62 67.23L21.44 84.56M40.72 67.23L34.29 84.56M52.86 0.41L78.55 0.41L78.55 44.51L69.53 44.51M56.41 6.51L66.25 17.77M52.86 36.07L70.62 24.34M83.67 0.41L109.36 0.41L109.36 44.51L100.34 44.51M87.23 6.51L97.06 17.77M82.17 36.07L99.94 24.34M81.93 53.06Q72.05 61.11 52.86 66.21M81.93 53.06Q89.49 60.44 111 66.21M99.37 70.15Q81.35 76.69 56.93 79.19M104.02 79.81Q85.42 86.35 59.84 89.16M108.67 89.47Q86 97.88 54.6 100.69",
      "g1x37840",
    ],
    [
      0,
      "d",
      "M13.79 23.48Q32.01 22.83 50.23 23.48M13.79 43.88Q32.01 43.23 50.23 43.88M63.06 -0.39Q87.03 -1.04 111 -0.39M65.46 28.68Q87.03 28.03 108.6 28.68M68.16 38.03Q87.03 37.38 105.9 38.03M63.06 65.66Q87.03 65.01 111 65.66M52.15 3.08L13.79 3.08L13.79 69.38M13.79 64.28L55.02 64.28L51.19 98.96L43.52 98.96M32.49 3.08L32.49 64.28M15.23 73.46L9.48 99.98M24.34 73.46L26.26 95.9M32.97 73.46L37.28 94.88M41.6 73.46L46.39 90.8M65.46 29.6L65.46 11.24L108.6 11.24L108.6 29.6M80.32 -0.39L80.32 28.68M93.74 -0.39L93.74 28.68M86.54 63.73L86.54 97.58Q86.54 101 79.68 99.48M74.29 74Q71.84 85.03 64.98 93.01M99.28 74Q105.16 86.17 109.08 92.25",
      "M14.79 23.48Q33.01 22.83 51.23 23.48M14.79 43.88Q33.01 43.23 51.23 43.88M64.06 -0.39Q88.03 -1.04 112 -0.39M66.46 28.68Q88.03 28.03 109.6 28.68M69.16 38.03Q88.03 37.38 106.9 38.03M64.06 65.66Q88.03 65.01 112 65.66M53.15 3.08L14.79 3.08L14.79 69.38M14.79 64.28L56.02 64.28L52.19 98.96L44.52 98.96M33.49 3.08L33.49 64.28M16.23 73.46L10.48 99.98M25.34 73.46L27.26 95.9M33.97 73.46L38.28 94.88M42.6 73.46L47.39 90.8M66.46 29.6L66.46 11.24L109.6 11.24L109.6 29.6M81.32 -0.39L81.32 28.68M94.74 -0.39L94.74 28.68M87.54 63.73L87.54 97.58Q87.54 101 80.68 99.48M75.29 74Q72.84 85.03 65.98 93.01M100.28 74Q106.16 86.17 110.08 92.25",
      "g1x39491",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M61.02 68.01Q86.01 67.36 111 68.01M61.02 83.47Q86.01 82.82 111 83.47M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M82.44 -1L82.44 43.1M57.31 5.1L68.73 44.51M106.43 1.82L95.01 42.17M61.02 53.06L111 53.06L111 98.94L100.61 98.94M61.02 53.06L61.02 82.96Q61.02 96.88 53.88 101",
      "M12.02 20.93Q26.65 20.27 41.27 20.93M12.02 71.52Q26.65 70.86 41.27 71.52M12.02 45.69Q26.65 45.02 41.27 45.69M59.94 67.82Q85.43 67.16 110.92 67.82M59.94 83.59Q85.43 82.93 110.92 83.59M20.46 -2.57L9.26 17.62M16.62 4.29L38.4 4.29L28.79 18.03M12.02 19.28L12.02 74.42M41.27 19.28L41.27 74.42M26.65 20.93L26.65 71.52M12.02 79.62L7.28 101.03M20.32 80.94L23.09 100.15M30.21 80.71L34.15 100.59M39.3 80.27L46.02 99.29M81.79 -2.57L81.79 42.41M56.16 3.65L67.8 43.85M106.26 0.31L94.61 41.46M59.94 52.57L110.92 52.57L110.92 99.37L100.32 99.37M59.94 52.57L59.94 83.07Q59.94 97.27 52.66 101.47",
      "g1x39865",
    ],
    [
      0,
      "d",
      "M14.04 22.04Q28.38 21.39 42.72 22.04M14.04 71.64Q28.38 70.99 42.72 71.64M14.04 46.31Q28.38 45.66 42.72 46.31M78.44 11.24Q91.58 10.59 104.72 11.24M22.31 -1L11.33 18.79M18.55 5.73L39.9 5.73L30.48 19.2M14.04 20.42L14.04 74.48M42.72 20.42L42.72 74.48M28.38 22.04L28.38 71.64M14.04 79.58L9.39 100.57M22.18 80.87L24.89 99.71M31.87 80.65L35.74 100.14M40.78 80.22L47.37 98.86M78.44 -1L78.44 25.52M53.88 101Q60.73 78.56 60.73 25.52L109.86 25.52L105.29 43.88M67.02 52.04L99.58 40.82M80.16 31.64L80.16 59.18Q80.16 66.32 88.72 66.32L102.43 66.32L105.86 53.06M79.77 71.42Q80.21 93.31 67.9 99.82M93.41 71.42L93.41 95.38Q93.41 99.82 97.81 99.82L105.72 99.82Q109.68 100.11 110.12 89.46",
      "M12.57 22.58Q27.2 21.92 41.82 22.58M12.57 73.17Q27.2 72.51 41.82 73.17M12.57 47.34Q27.2 46.67 41.82 47.34M78.26 11.56Q91.66 10.9 105.06 11.56M21.01 -0.92L9.81 19.27M17.17 5.94L38.95 5.94L29.34 19.68M12.57 20.93L12.57 76.07M41.82 20.93L41.82 76.07M27.2 22.58L27.2 73.17M12.57 81.27L7.83 102.68M20.87 82.59L23.64 101.8M30.76 82.36L34.7 102.24M39.85 81.92L46.57 100.94M78.26 -0.92L78.26 26.13M53.21 103.12Q60.19 80.23 60.19 26.13L110.31 26.13L105.65 44.86M66.61 53.18L99.82 41.74M80.01 32.37L80.01 60.46Q80.01 67.75 88.74 67.75L102.73 67.75L106.23 54.22M79.62 72.95Q80.06 95.28 67.51 101.92M93.53 72.95L93.53 97.39Q93.53 101.92 98.02 101.92L106.08 101.92Q110.12 102.21 110.57 91.35",
      "g1x39921",
    ],
    [
      0,
      "d",
      "M14.43 21.48L57.57 21.48M7.84 78.52L64.16 78.52",
      "M16.43 21.48L59.57 21.48M9.84 78.52L66.16 78.52",
      "g0x65414",
    ],
    [
      0,
      "d",
      "M21.21 -1.5L9.89 18.48M17.33 5.3L39.3 5.3L29.61 18.89M12.69 20.13L12.69 74.72M12.69 21.77L42.21 21.77M42.21 20.13L42.21 74.72M12.69 71.85L42.21 71.85M12.69 46.28L42.21 46.28M27.45 21.77L27.45 71.85M12.69 79.87L7.9 101.07M21.07 81.17L23.86 100.2M31.04 80.95L35.03 100.63M40.22 80.52L47 99.34M58.08 11.05L108.12 11.05M83.1 -1.5L83.1 38.84M53.7 39.29L112.5 39.29M70.75 44.05Q71.34 60.65 54.88 65.58M88.98 44.05L88.98 62.22Q88.98 65.58 94.86 65.58L105.44 65.58Q110.74 65.81 111.32 57.73M58.08 82.25L108.12 82.25M83.1 73.69L83.1 101.2M53.7 101.5L112.5 101.5",
      "M21.21 -0.5L9.89 19.48M17.33 6.3L39.3 6.3L29.61 19.89M12.69 21.13L12.69 75.72M12.69 22.77L42.21 22.77M42.21 21.13L42.21 75.72M12.69 72.85L42.21 72.85M12.69 47.28L42.21 47.28M27.45 22.77L27.45 72.85M12.69 80.87L7.9 102.07M21.07 82.17L23.86 101.2M31.04 81.95L35.03 101.63M40.22 81.52L47 100.34M58.08 12.05L108.12 12.05M83.1 -0.5L83.1 39.84M53.7 40.29L112.5 40.29M70.75 45.05Q71.34 61.65 54.88 66.58M88.98 45.05L88.98 63.22Q88.98 66.58 94.86 66.58L105.44 66.58Q110.74 66.81 111.32 58.73M58.08 83.25L108.12 83.25M83.1 74.69L83.1 102.2M53.7 102.5L112.5 102.5",
      "g0x39909",
    ],
    [0, "d", "M23.04 51 96.96 51", "M29 56L91 56", "g2x8722"],
    [0, "d", "M23.74 51 96.26 51", "M29 58L91 58", "g1x8722"],
    [
      0,
      "d",
      "M28.72 82.94C28.72 93.82 24.8 99.68 17.52 99.68C10.24 99.68 6.32 93.82 6.32 82.94C6.32 72.05 10.24 66.19 17.52 66.19C24.8 66.19 28.72 72.05 28.72 82.94ZM24.24 82.94C24.24 89.47 21.89 92.98 17.52 92.98C13.15 92.98 10.8 89.47 10.8 82.94C10.8 76.4 13.15 72.89 17.52 72.89C21.89 72.89 24.24 76.4 24.24 82.94Z",
      "M30.06 82.94C30.06 93.82 25.67 99.68 17.52 99.68C9.37 99.68 4.98 93.82 4.98 82.94C4.98 72.05 9.37 66.19 17.52 66.19C25.67 66.19 30.06 72.05 30.06 82.94ZM23.9 82.94C23.9 89.14 21.67 92.48 17.52 92.48C13.37 92.48 11.14 89.14 11.14 82.94C11.14 76.73 13.37 73.39 17.52 73.39C21.67 73.39 23.9 76.73 23.9 82.94Z",
      "g2x65377",
    ],
    [
      0,
      "d",
      "M29.28 80.36C29.28 91.03 24.02 99.68 17.52 99.68C11.02 99.68 5.76 91.03 5.76 80.36C5.76 69.69 11.02 61.04 17.52 61.04C24.02 61.04 29.28 69.69 29.28 80.36ZM24.8 80.36C24.8 86.97 21.54 92.32 17.52 92.32C13.5 92.32 10.24 86.97 10.24 80.36C10.24 73.75 13.5 68.4 17.52 68.4C21.54 68.4 24.8 73.75 24.8 80.36Z",
      "M29.28 80.36C29.28 91.03 24.02 99.68 17.52 99.68C11.02 99.68 5.76 91.03 5.76 80.36C5.76 69.69 11.02 61.04 17.52 61.04C24.02 61.04 29.28 69.69 29.28 80.36ZM24.44 80.36C24.44 86.64 21.34 91.72 17.52 91.72C13.7 91.72 10.6 86.64 10.6 80.36C10.6 74.08 13.7 69 17.52 69C21.34 69 24.44 74.08 24.44 80.36Z",
      "g1x65377",
    ],
    [0, "d", "M29.65 51.08 114.35 51.08", "M32 52L112 52", "g3x8722"],
    [0, "d", "M31 -7H41V107H31Z", "M30 -7H42V107H30Z", "g3x124"],
    [0, "d", "M36 48L84 48", "M40 46L80 46", "g2x8211"],
    [0, "d", "M36 50L84 50", "M40 50L80 50", "g1x8211"],
    [0, "d", "M60 2L60 98", "M64 -2L64 84", "g2x20008"],
    [
      0,
      "d",
      "M67.1 61C67.1 64.85 63.91 67.97 60 67.97C56.09 67.97 52.9 64.85 52.9 61C52.9 57.15 56.09 54.03 60 54.03C63.91 54.03 67.1 57.15 67.1 61Z",
      "M78.23 61C78.23 69.8 70.94 76.93 62 76.93C53.06 76.93 45.77 69.8 45.77 61C45.77 52.2 53.06 45.07 62 45.07C70.94 45.07 78.23 52.2 78.23 61Z",
      "g2x183",
    ],
    [
      0,
      "d",
      "M9 17.73Q26.85 17.08 44.7 17.73M13.56 34.39Q26.85 33.74 40.14 34.39M13.56 50Q26.85 49.35 40.14 50M12.47 98.2Q26.83 97.55 41.18 98.2M54.66 7.15Q80.91 6.5 107.16 7.15M50.82 29.58Q80.91 28.93 111 29.58M58.93 66.48Q81.17 65.83 103.41 66.48M58.93 52.19Q81.17 51.54 103.41 52.19M23.43 -1L29.51 11.49M12.47 101L12.47 64.24L41.18 64.24L41.18 101M76.43 -1L82.83 5.78M64.9 10.89L73.87 25.51M98.2 10.89L86.03 29.24M58.93 68.81L58.93 38.21L103.41 38.21L103.41 68.81M59.05 79.47Q57.14 83.12 51.44 93.72M68.55 76.49L68.55 95.37Q68.55 101 94.53 100L97.7 99.67L100.24 89.4M72.36 71.18L88.2 83.12M100.24 78.47L110.38 93.05",
      "M9 17.43Q26.85 16.78 44.7 17.43M13.56 34.09Q26.85 33.44 40.14 34.09M13.56 49.7Q26.85 49.05 40.14 49.7M12.47 97.9Q26.83 97.25 41.18 97.9M54.66 6.85Q80.91 6.2 107.16 6.85M50.82 29.28Q80.91 28.63 111 29.28M58.93 66.18Q81.17 65.53 103.41 66.18M58.93 51.89Q81.17 51.24 103.41 51.89M23.43 -1.3L29.51 11.19M12.47 100.7L12.47 63.94L41.18 63.94L41.18 100.7M76.43 -1.3L82.83 5.48M64.9 10.59L73.87 25.21M98.2 10.59L86.03 28.94M58.93 68.51L58.93 37.91L103.41 37.91L103.41 68.51M59.05 79.17Q57.14 82.82 51.44 93.42M68.55 76.19L68.55 95.07Q68.55 100.7 94.53 99.7L97.7 99.37L100.24 89.1M72.36 70.88L88.2 82.82M100.24 78.17L110.38 92.75",
      "g1x35689",
    ],
    [0, "stroke-width", "2.29", "3.55", "g2x40386"],
    [0, "stroke-width", "2.29", "6", "g2x36783 g2x39909 g2x40019"],
    [0, "stroke-width", "2.29", "7", "g2x39905"],
    [0, "stroke-width", "2.3", "6", "g2x34306"],
    [0, "stroke-width", "2.43", "6", "g2x35689"],
    [0, "stroke-width", "2.47", "3.33", "g2x35737"],
    [0, "stroke-width", "2.47", "6", "g2x37857"],
    [0, "stroke-width", "2.62", "6", "g2x39882"],
    [0, "stroke-width", "2.76", "4.28", "g2x39952"],
    [0, "stroke-width", "2.77", "3.74", "g2x36106"],
    [0, "stroke-width", "2.86", "3.86", "g2x39244"],
    [0, "stroke-width", "3.04", "4.1", "g2x29191"],
    [0, "stroke-width", "3.04", "4.71", "g2x32390"],
    [0, "stroke-width", "3.46", "7", "g2x65386"],
    [0, "stroke-width", "3.76", "6.77", "g2x65396"],
    [0, "stroke-width", "3.77", "5.84", "g1x35726"],
    [0, "stroke-width", "3.77", "7.54", "g1x39490"],
    [0, "stroke-width", "3.77", "8.11", "g1x39909"],
    [0, "stroke-width", "3.79", "3.87", "g1x37840 g1x39491 g1x39865"],
    [0, "stroke-width", "3.79", "4.28", "g1x39921"],
    [0, "stroke-width", "4.01", "4.29", "g1x35689"],
    [0, "stroke-width", "4.08", "4.69", "g0x39912"],
    [0, "stroke-width", "4.22", "6.54", "g2x12455"],
    [0, "stroke-width", "4.25", "10", "g2x29579"],
    [0, "stroke-width", "4.26", "7", "g2x13025"],
    [0, "stroke-width", "4.44", "4.65", "g1x35571"],
    [0, "stroke-width", "4.44", "4.88", "g1x27236"],
    [0, "stroke-width", "4.6", "8.28", "g2x9321 g2x9331"],
    [0, "stroke-width", "5.29", "9", "g2x12306"],
    [0, "stroke-width", "5.32", "7.18", "g2x9322"],
    [0, "stroke-width", "5.64", "10", "g2x65389"],
    [0, "stroke-width", "6.72", "12", "g1x65396"],
    [0, "stroke-width", "6.81", "9", "g2x65391"],
    [0, "stroke-width", "6.97", "10", "g0x65414"],
    [0, "stroke-width", "7", "8.05", "g2x12301"],
    [0, "stroke-width", "7.05", "9", "g1x65386"],
    [0, "stroke-width", "7.07", "10.5", "g1x8211"],
    [0, "stroke-width", "7.34", "16", "g2x8211"],
    [0, "stroke-width", "7.56", "11", "g2x8722"],
    [0, "stroke-width", "8", "13", "g2x20008"],
    [0, "stroke-width", "8.09", "10.84", "g2x65380"],
    [0, "stroke-width", "8.2", "12.5", "g1x8722"],
    [0, "stroke-width", "9", "10.5", "g0x8211"],
    [0, "stroke-width", "9.2", "13", "g3x8722"],
    [1, "stroke-width", "3.76", "10", "g2x65430"],
    [1, "stroke-width", "4.15", "8", "g2x65390"],
    [1, "stroke-width", "4.5", "6.98", "g2x26313"],
    [1, "stroke-width", "5.42", "6.23", "g2x33948"],
    [1, "stroke-width", "9.33", "12", "g2x65396"],
    [2, "stroke-width", "5.4", "13", "g2x20108"],
    [2, "stroke-width", "5.61", "8", "g2x13046"],
    [3, "stroke-width", "5.96", "6.85", "g2x19977"],
    [8, "stroke-width", "5.53", "7", "g2x35686"],
  ]);
}

function restore021(text: string) {
  return undoDrawingChanges(text, "0.022", 275, [
    [-2, "cy", "5", "-1", "g1x228 g1x776"],
    [-2, "r", "6.4", "12", "g2x228 g2x776"],
    [-2, "r", "6.7", "12", "g0x228 g0x776 g3x228 g3x776"],
    [-2, "r", "6.8", "11", "g1x228 g1x776"],
    [-1, "cx", "36", "39", "g3x267 g3x775"],
    [-1, "cx", "38", "41", "g1x267 g1x775"],
    [-1, "cy", "4", "-2", "g3x267 g3x775"],
    [-1, "cy", "5", "-1", "g1x228 g1x267 g1x775 g1x776"],
    [
      -1,
      "d",
      "M18 -2L36 12L54 -2",
      "M10.5 -5.5L33 12L55.5 -5.5",
      "g3x269 g3x780",
    ],
    [
      -1,
      "d",
      "M18 13L30.38 -4M38.25 13L50.62 -4",
      "M10.5 13.25L25.98 -8M35.81 13.25L51.28 -8",
      "g3x337 g3x779",
    ],
    [
      -1,
      "d",
      "M18.5 -2L36.5 12L54.5 -2",
      "M21.5 -3L39.5 11L57.5 -3",
      "g0x269 g0x780",
    ],
    [
      -1,
      "d",
      "M18.9 -2L36.5 15L54.1 -2",
      "M17.5 -5.5L39.5 15.75L61.5 -5.5",
      "g2x269 g2x780",
    ],
    [-1, "d", "M20.07 -5L45.3 12", "M13.09 -9.25L44.63 12", "g3x224 g3x768"],
    [
      -1,
      "d",
      "M20.2 13L33.82 -4M42.48 13L56.08 -4",
      "M12.25 13.25L29.28 -8M40.1 13.25L57.1 -8",
      "g0x337 g0x779",
    ],
    [
      -1,
      "d",
      "M21 13L33.38 -4M41.25 13L53.62 -4",
      "M18 12L30.38 -5M38.25 12L50.62 -5",
      "g2x337 g2x779",
    ],
    [-1, "d", "M23.5 -4L44.88 13", "M16.75 -8L48.82 17.5", "g2x224 g2x768"],
    [-1, "d", "M24.5 -4L45.88 13", "M17.75 -8L49.82 17.5", "g0x224 g0x768"],
    [-1, "d", "M26.7 12L51.93 -5", "M27.38 12L58.91 -9.25", "g3x225 g3x769"],
    [-1, "d", "M28.33 13L51.85 -4", "M24.86 17.6L57.79 -6.2", "g2x225 g2x769"],
    [-1, "d", "M30.12 13L51.5 -4", "M26.18 17.5L58.25 -8", "g0x225 g0x769"],
    [-1, "d", "M32.12 13L53.5 -4", "M30.7 11.62L55.93 -8.44", "g1x225 g1x769"],
    [-1, "d", "M33.5 -4L54.88 13", "M30.13 -6L56.85 15.25", "g4x224 g4x768"],
    [
      -1,
      "d",
      "M38.75 99L32 109C54.5 109 45.5 128 26.38 122",
      "M38.75 96L32 106C54.5 106 45.5 125 26.38 119",
      "g2x231 g2x807",
    ],
    [
      -1,
      "d",
      "M45.0 5C45.0 9.9707 40.9707 14 36.0 14C31.0293 14 27.0 9.9707 27.0 5C27.0 0.029300000000000104 31.0293 -4 36.0 -4C40.9707 -4 45.0 0.029300000000000104 45.0 5Z",
      "M48.6 6C48.6 12.96 42.96 18.6 36 18.6C29.04 18.6 23.4 12.96 23.4 6C23.4 -0.96 29.04 -6.6 36 -6.6C42.96 -6.6 48.6 -0.96 48.6 6Z",
      "g3x229 g3x778",
    ],
    [
      -1,
      "d",
      "M46.9 5C46.9 9.97 42.47 14 37 14C31.53 14 27.1 9.97 27.1 5C27.1 0.03 31.53 -4 37 -4C42.47 -4 46.9 0.03 46.9 5Z",
      "M49.38 5C49.38 11.21 43.84 16.25 37 16.25C30.16 16.25 24.63 11.21 24.63 5C24.63 -1.21 30.16 -6.25 37 -6.25C43.84 -6.25 49.38 -1.21 49.38 5Z",
      "g2x229 g2x778",
    ],
    [-1, "r", "5.68", "12.6", "g1x267 g1x775"],
    [-1, "r", "6.4", "12", "g2x228 g2x776"],
    [-1, "r", "6.7", "12", "g0x228 g0x776 g3x228 g3x776"],
    [-1, "r", "6.8", "11", "g1x228 g1x776"],
    [-1, "r", "9.3", "12.6", "g3x267 g3x775"],
    [-1, "stroke-width", "4.6", "10", "g3x229 g3x778"],
    [-1, "stroke-width", "4.74", "7", "g2x229 g2x778"],
    [-1, "stroke-width", "4.82", "10", "g1x229 g1x778"],
    [-1, "stroke-width", "5.42", "10.8", "g0x229 g0x778"],
    [-1, "stroke-width", "5.6", "11.5", "g2x224 g2x768"],
    [-1, "stroke-width", "5.6", "12", "g2x337 g2x779"],
    [-1, "stroke-width", "5.6", "8", "g2x231 g2x807"],
    [-1, "stroke-width", "6.3", "12.6", "g3x269 g3x780"],
    [-1, "stroke-width", "6.3", "9.5", "g3x337 g3x779"],
    [-1, "stroke-width", "6.4", "11.5", "g0x224 g0x225 g0x768 g0x769"],
    [-1, "stroke-width", "6.4", "14.5", "g0x269 g0x780"],
    [-1, "stroke-width", "6.5", "10.5", "g2x269 g2x780"],
    [-1, "stroke-width", "6.5", "11.5", "g2x225 g2x769"],
    [-1, "stroke-width", "6.6", "10.5", "g1x225 g1x769"],
    [-1, "stroke-width", "7.42", "10.5", "g0x337 g0x779"],
    [-1, "stroke-width", "8.2", "14.5", "g4x224 g4x768"],
    [-1, "stroke-width", "8.32", "10.5", "g3x224 g3x225 g3x768 g3x769"],
    [
      0,
      "d",
      "M10.57 51.03Q60.53 50.13 110.49 50.03",
      "M10.57 49.03Q60.53 48.13 110.49 48.03",
      "g1x19968",
    ],
    [0, "d", "M13 -9H22V117H13Z", "M12 -9H23V117H12Z", "g2x124"],
    [
      0,
      "d",
      "M13.88 50.57L131.38 50.57",
      "M13.88 46.57L131.38 46.57",
      "g3x19968",
    ],
    [0, "d", "M15 61H105", "M15 59H105", "g2x65293"],
    [
      0,
      "d",
      "M67.05 61C67.05 64.9 63.9 68.05 60 68.05C56.1 68.05 52.95 64.9 52.95 61C52.95 57.1 56.1 53.95 60 53.95C63.9 53.95 67.05 57.1 67.05 61Z",
      "M70.57 61C70.57 66.85 65.85 71.57 60 71.57C54.15 71.57 49.43 66.85 49.43 61C49.43 55.15 54.15 50.43 60 50.43C65.85 50.43 70.57 55.15 70.57 61Z",
      "g1x183",
    ],
    [
      0,
      "d",
      "M67.15 61C67.15 64.87 63.95 68.01 60 68.01C56.05 68.01 52.85 64.87 52.85 61C52.85 57.13 56.05 53.99 60 53.99C63.95 53.99 67.15 57.13 67.15 61Z",
      "M70.01 61C70.01 66.42 65.53 70.81 60 70.81C54.47 70.81 49.99 66.42 49.99 61C49.99 55.58 54.47 51.19 60 51.19C65.53 51.19 70.01 55.58 70.01 61Z",
      "g0x183",
    ],
    [
      0,
      "d",
      "M67.9 61C67.9 65.36 64.36 68.9 60 68.9C55.64 68.9 52.1 65.36 52.1 61C52.1 56.64 55.64 53.1 60 53.1C64.36 53.1 67.9 56.64 67.9 61Z",
      "M70.11 61C70.11 66.58 65.58 71.11 60 71.11C54.42 71.11 49.89 66.58 49.89 61C49.89 55.42 54.42 50.89 60 50.89C65.58 50.89 70.11 55.42 70.11 61Z",
      "g4x183",
    ],
    [
      0,
      "d",
      "M79.2 61C79.2 64.98 75.98 68.2 72 68.2C68.02 68.2 64.8 64.98 64.8 61C64.8 57.02 68.02 53.8 72 53.8C75.98 53.8 79.2 57.02 79.2 61Z",
      "M83.66 64C83.66 70.45 78.45 75.66 72 75.66C65.55 75.66 60.34 70.45 60.34 64C60.34 57.55 65.55 52.34 72 52.34C78.45 52.34 83.66 57.55 83.66 64Z",
      "g3x183",
    ],
    [
      0,
      "d",
      "M8.62 50.53L112.49 50.53",
      "M8.62 52.53L112.49 52.53",
      "g0x19968",
    ],
    [0, "r", "6.37", "13", "g2x8229"],
    [0, "r", "7.28", "11.6", "g2x58"],
    [0, "r", "7.28", "14", "g2x46"],
    [0, "r", "7.57", "12", "g2x65306"],
    [0, "r", "7.57", "14", "g2x65294"],
    [0, "r", "8", "14", "g2x65381"],
    [0, "stroke-width", "2.29", "2.47", "g2x35737 g2x37857"],
    [0, "stroke-width", "2.29", "2.61", "g2x29914"],
    [0, "stroke-width", "2.29", "2.75", "g2x35731"],
    [0, "stroke-width", "2.29", "2.86", "g2x39244"],
    [
      0,
      "stroke-width",
      "2.29",
      "3.02",
      "g2x31155 g2x37825 g2x37904 g2x39506 g2x39525 g2x39973",
    ],
    [0, "stroke-width", "2.29", "3.16", "g2x35738"],
    [0, "stroke-width", "2.3", "2.62", "g2x31808 g2x39882"],
    [0, "stroke-width", "2.3", "2.76", "g2x39952"],
    [0, "stroke-width", "2.3", "2.88", "g2x37853"],
    [0, "stroke-width", "2.3", "3.04", "g2x32390"],
    [0, "stroke-width", "2.3", "3.17", "g2x37831"],
    [0, "stroke-width", "2.43", "2.62", "g2x31758"],
    [0, "stroke-width", "2.43", "2.77", "g2x34281 g2x36106"],
    [0, "stroke-width", "2.43", "2.92", "g2x28702 g2x34308 g2x35668"],
    [0, "stroke-width", "2.43", "3.04", "g2x29191"],
    [0, "stroke-width", "2.43", "3.21", "g2x28732"],
    [0, "stroke-width", "2.43", "3.35", "g2x39854 g2x40300"],
    [0, "stroke-width", "2.56", "2.92", "g2x38999"],
    [0, "stroke-width", "2.56", "3.53", "g2x29145"],
    [0, "stroke-width", "2.69", "3.71", "g2x39661 g2x39682"],
    [0, "stroke-width", "2.82", "3.38", "g2x25799"],
    [0, "stroke-width", "2.82", "3.89", "g2x25747"],
    [0, "stroke-width", "3.47", "4.79", "g2x38287"],
    [0, "stroke-width", "3.77", "4.52", "g1x28765"],
    [
      0,
      "stroke-width",
      "3.77",
      "4.98",
      "g1x24018 g1x31480 g1x34271 g1x37857 g1x39023 g1x39892 g1x39907 g1x39920 g1x39955 g1x39963 g1x39982 g1x39983",
    ],
    [0, "stroke-width", "3.77", "5.2", "g1x25088 g1x36783 g1x39905"],
    [
      0,
      "stroke-width",
      "3.79",
      "5",
      "g1x32392 g1x35676 g1x36112 g1x40385 g1x40399",
    ],
    [0, "stroke-width", "3.79", "5.23", "g1x34306 g1x39872 g1x39906 g1x39912"],
    [0, "stroke-width", "3.81", "5.03", "g1x31774"],
    [0, "stroke-width", "4.01", "4.33", "g1x38907"],
    [0, "stroke-width", "4.01", "4.57", "g1x36499"],
    [0, "stroke-width", "4.01", "4.81", "g1x35668 g1x39854"],
    [0, "stroke-width", "4.05", "4.62", "g0x39936"],
    [0, "stroke-width", "4.05", "4.86", "g0x39920"],
    [0, "stroke-width", "4.08", "5.39", "g0x34306 g0x39865"],
    [0, "stroke-width", "4.22", "4.81", "g1x35657 g1x39838 g1x39840"],
    [0, "stroke-width", "4.26", "4.6", "g2x9321 g2x9331"],
    [0, "stroke-width", "4.26", "5.11", "g2x12978 g2x13045 g2x9417"],
    [
      0,
      "stroke-width",
      "4.26",
      "5.32",
      "g2x12890 g2x12893 g2x13017 g2x13037 g2x13044 g2x9322",
    ],
    [0, "stroke-width", "4.26", "5.62", "g2x13019 g2x13028"],
    [0, "stroke-width", "4.26", "5.88", "g2x13011 g2x13022 g2x13032 g2x13036"],
    [0, "stroke-width", "4.65", "5.3", "g1x29124"],
    [0, "stroke-width", "4.9", "5.29", "g2x12306"],
    [0, "stroke-width", "5.08", "5.79", "g1x12978 g1x13036"],
    [0, "stroke-width", "5.17", "5.58", "g0x13036"],
    [0, "stroke-width", "5.2", "5.62", "g2x9341"],
    [0, "stroke-width", "5.2", "5.93", "g2x9347"],
    [0, "stroke-width", "5.2", "6.24", "g2x9344"],
    [0, "stroke-width", "5.2", "6.86", "g2x9350"],
    [0, "stroke-width", "5.2", "7.18", "g2x9346 g2x9348"],
    [0, "stroke-width", "5.45", "5.89", "g2x13008"],
    [0, "stroke-width", "5.45", "6.81", "g2x65391"],
    [0, "stroke-width", "5.51", "5.95", "g1x26187"],
    [0, "stroke-width", "5.72", "11.6", "g1x40165"],
    [0, "stroke-width", "6.13", "6.99", "g2x65435"],
    [0, "stroke-width", "6.13", "8.09", "g2x65380"],
    [0, "stroke-width", "6.15", "9", "g0x40165"],
    [0, "stroke-width", "6.18", "7.05", "g1x65386"],
    [0, "stroke-width", "6.18", "8.16", "g1x65389"],
    [0, "stroke-width", "6.36", "10", "g1x38274"],
    [0, "stroke-width", "6.61", "9", "g3x40165"],
    [0, "stroke-width", "6.72", "7.66", "g1x65402"],
    [0, "stroke-width", "6.77", "8.94", "g2x65402"],
    [0, "stroke-width", "6.84", "10", "g0x38274"],
    [0, "stroke-width", "6.97", "8.71", "g0x65396"],
    [0, "stroke-width", "7.35", "10", "g3x38274"],
    [0, "stroke-width", "7.56", "14", "g2x65293"],
    [0, "stroke-width", "7.6", "9", "g0x8211"],
    [0, "stroke-width", "8.01", "15", "g1x19968"],
    [0, "stroke-width", "8.05", "10", "g4x40165"],
    [0, "stroke-width", "8.4", "13.5", "g2x8212"],
    [0, "stroke-width", "8.5", "14", "g1x8212"],
    [0, "stroke-width", "8.5", "15", "g0x8722"],
    [0, "stroke-width", "8.53", "16", "g0x19968"],
    [0, "stroke-width", "8.8", "14", "g0x8212"],
    [0, "stroke-width", "8.92", "9.63", "g0x65380"],
    [0, "stroke-width", "8.94", "12.5", "g3x19968"],
    [0, "stroke-width", "8.95", "11", "g4x38274"],
    [0, "stroke-width", "9", "11", "g3x8212"],
    [0, "stroke-width", "9.5", "16", "g0x65293"],
    [0, "stroke-width", "9.72", "16", "g1x65293"],
    [1, "r", "6.37", "13", "g2x8229"],
    [1, "r", "7.28", "11.6", "g2x58"],
    [1, "r", "7.57", "12", "g2x65306"],
    [1, "stroke-width", "3.44", "4.75", "g2x13011"],
    [1, "stroke-width", "3.46", "4.15", "g2x65390"],
    [1, "stroke-width", "3.98", "4.97", "g2x31731"],
    [1, "stroke-width", "4.02", "4.34", "g2x40431"],
    [1, "stroke-width", "4.02", "4.58", "g2x29914 g2x40026"],
    [
      1,
      "stroke-width",
      "4.02",
      "4.82",
      "g2x28765 g2x34271 g2x35715 g2x35731 g2x39928 g2x39942 g2x39948 g2x39969 g2x40006 g2x40388",
    ],
    [1, "stroke-width", "4.02", "5.02", "g2x22744 g2x31821 g2x39982 g2x39994"],
    [
      1,
      "stroke-width",
      "4.02",
      "5.31",
      "g2x37944 g2x39892 g2x39920 g2x39922 g2x39945 g2x39963 g2x39971 g2x39973 g2x40008",
    ],
    [1, "stroke-width", "4.02", "5.55", "g2x39899 g2x39925 g2x39955"],
    [1, "stroke-width", "4.05", "4.62", "g2x31808 g2x32392 g2x39243"],
    [1, "stroke-width", "4.05", "4.86", "g2x39872 g2x39921"],
    [1, "stroke-width", "4.05", "5.06", "g2x37191 g2x37853 g2x39890 g2x39894"],
    [1, "stroke-width", "4.05", "5.35", "g2x39848 g2x39912"],
    [1, "stroke-width", "4.05", "5.59", "g2x39865 g2x39906 g2x40677"],
    [1, "stroke-width", "4.15", "5.48", "g2x65402"],
    [1, "stroke-width", "4.28", "4.88", "g2x25846 g2x29883 g2x34304 g2x39850"],
    [1, "stroke-width", "4.28", "5.14", "g2x24304 g2x31774 g2x35668 g2x37722"],
    [1, "stroke-width", "4.28", "5.35", "g2x39013 g2x39853"],
    [1, "stroke-width", "4.28", "5.91", "g2x37673 g2x39854"],
    [1, "stroke-width", "4.33", "4.68", "g2x37971"],
    [1, "stroke-width", "4.49", "16", "g2x19968"],
    [1, "stroke-width", "4.5", "5.13", "g2x39840"],
    [1, "stroke-width", "4.5", "5.4", "g2x31767 g2x36427 g2x40316"],
    [1, "stroke-width", "4.5", "5.94", "g2x39827 g2x39838"],
    [1, "stroke-width", "4.73", "5.11", "g2x15716"],
    [1, "stroke-width", "4.73", "5.68", "g2x35571"],
    [1, "stroke-width", "4.96", "6.2", "g2x30074 g2x35594"],
    [1, "stroke-width", "5.02", "6.02", "g2x12978"],
    [1, "stroke-width", "5.02", "6.28", "g2x12893"],
    [1, "stroke-width", "5.42", "7.48", "g2x28112"],
    [1, "stroke-width", "5.47", "6.56", "g1x12887"],
    [1, "stroke-width", "5.61", "6.06", "g2x13048"],
    [1, "stroke-width", "5.61", "7.01", "g2x13017"],
    [1, "stroke-width", "5.61", "7.41", "g2x13024"],
    [1, "stroke-width", "5.61", "7.74", "g2x13032"],
    [1, "stroke-width", "5.64", "7.05", "g2x167184"],
    [1, "stroke-width", "5.87", "7.75", "g2x38304"],
    [1, "stroke-width", "6.17", "7.4", "g2x13045"],
    [1, "stroke-width", "6.28", "7.85", "g2x13044"],
    [1, "stroke-width", "8.64", "9.33", "g2x65396"],
    [2, "stroke-width", "3.44", "4.3", "g2x13017"],
    [2, "stroke-width", "3.78", "4.54", "g2x13045"],
    [2, "stroke-width", "3.85", "4.81", "g2x13044"],
    [2, "stroke-width", "4.32", "5.4", "g2x20108"],
    [2, "stroke-width", "4.43", "6.11", "g2x9346 g2x9348"],
    [2, "stroke-width", "5.02", "6.02", "g2x12978 g2x12980"],
    [2, "stroke-width", "5.02", "6.28", "g2x12887 g2x12893"],
    [2, "stroke-width", "5.47", "5.91", "g1x12882"],
    [2, "stroke-width", "5.47", "6.56", "g1x12892"],
    [2, "stroke-width", "7.9", "10.9", "g2x13011"],
    [3, "stroke-width", "4.32", "5.96", "g2x19977"],
    [3, "stroke-width", "4.46", "4.82", "g2x38555"],
    [4, "stroke-width", "4.58", "5.5", "g2x24847"],
    [6, "stroke-width", "2.66", "3.33", "g2x36991"],
    [6, "stroke-width", "5.04", "5.44", "g2x35215"],
    [7, "stroke-width", "2.23", "2.41", "g2x35686"],
    [7, "stroke-width", "4.56", "5.2", "g2x35500"],
    [8, "stroke-width", "4.49", "5.39", "g2x38957"],
    [8, "stroke-width", "5.12", "5.53", "g2x35686"],
    [9, "stroke-width", "3.51", "3.79", "g2x35686"],
    [10, "stroke-width", "3.63", "3.92", "g2x35686"],
    [10, "stroke-width", "3.94", "5.44", "g2x35672"],
  ]);
}

function restore020(text: string) {
  return undoDrawingChanges(text, "0.021", 352, [
    [-1, "cx", "24", "18.0", "g0x7735 g2x7735"],
    [-1, "cx", "25.5", "19.5", "g0x7771"],
    [-1, "cx", "27", "21.0", "g1x7771"],
    [-1, "cx", "29.5", "23.5", "g2x7771"],
    [-1, "cx", "34", "28.0", "g4x7771"],
    [
      -1,
      "cx",
      "36",
      "30.0",
      "g3x7685 g3x7735 g3x7746 g3x7747 g3x7692 g3x7693 g3x7716 g3x7717 g3x7730 g3x7731 g3x7734 g3x7750 g3x7751 g3x7770 g3x7771",
    ],
    [-1, "cx", "38", "32.0", "g0x7731"],
    [-1, "cx", "39.5", "33.5", "g2x7731"],
    [-1, "cx", "40", "34.0", "g0x7717 g0x7734"],
    [-1, "cx", "40.5", "34.5", "g1x7693 g1x7751 g2x7693"],
    [-1, "cx", "41", "35.0", "g0x7685 g1x7717 g1x7734"],
    [-1, "cx", "42", "36.0", "g1x7685"],
    [-1, "cx", "43", "37.0", "g2x7685"],
    [-1, "cx", "44.5", "38.5", "g4x7731"],
    [-1, "cx", "47", "41.0", "g4x7717 g4x7734"],
    [-1, "cx", "47.5", "41.5", "g0x7770"],
    [-1, "cx", "48", "42.0", "g4x7685"],
    [-1, "cx", "49", "43.0", "g4x7751"],
    [-1, "cx", "49.5", "43.5", "g4x7693"],
    [-1, "cx", "50", "44.0", "g1x7730"],
    [-1, "cx", "51.5", "45.5", "g2x7770"],
    [-1, "cx", "52.5", "46.5", "g0x7692 g1x7692"],
    [-1, "cx", "53", "47.0", "g0x7716 g0x7750"],
    [-1, "cx", "55.5", "49.5", "g2x7716 g2x7692"],
    [-1, "cx", "57", "51.0", "g4x7770"],
    [-1, "cx", "57.5", "51.5", "g4x7730"],
    [-1, "cx", "59.5", "53.5", "g0x7747"],
    [-1, "cx", "60.5", "54.5", "g1x7746"],
    [-1, "cx", "61", "55.0", "g1x7747"],
    [-1, "cx", "62", "56.0", "g0x7746 g2x7747 g4x7716 g4x7750"],
    [-1, "cx", "66", "60.0", "g2x7746"],
    [-1, "cx", "69.5", "63.5", "g4x7747"],
    [-1, "cx", "70", "64.0", "g4x7746"],
    [
      -1,
      "cy",
      "111",
      "122",
      "g0x7685 g0x7747 g1x7685 g1x7747 g2x7685 g2x7731 g2x7746 g2x7747 g3x7685 g3x7735 g3x7747 g4x7685 g4x7746 g4x7747 g0x7692 g0x7734 g0x7771 g1x7692 g1x7693 g1x7771 g2x7692 g2x7693 g2x7771 g3x7692 g3x7693 g3x7771 g4x7693 g4x7716 g4x7717 g4x7730 g4x7731 g4x7734 g4x7750 g4x7751 g4x7770 g4x7771",
    ],
    [
      -1,
      "cy",
      "115",
      "122",
      "g0x7746 g1x7746 g2x7716 g3x7746 g0x7716 g0x7717 g1x7717 g1x7730 g1x7734 g1x7751",
    ],
    [-1, "cy", "123", "122", "g0x7735 g2x7735 g3x7734"],
    [
      -1,
      "r",
      "4.82",
      "12",
      "g2x7685 g2x7731 g2x7746 g2x7747 g2x7692 g2x7693 g2x7771",
    ],
    [-1, "r", "5.42", "12", "g3x7685 g3x7735 g3x7747 g3x7692 g3x7693 g3x7771"],
    [-1, "r", "5.5", "12", "g0x7685 g0x7747 g0x7692 g0x7734 g0x7771"],
    [-1, "r", "5.68", "12", "g1x7685 g1x7747 g1x7692 g1x7693 g1x7771"],
    [
      -1,
      "r",
      "7.05",
      "12",
      "g4x7685 g4x7746 g4x7747 g4x7693 g4x7716 g4x7717 g4x7730 g4x7731 g4x7734 g4x7750 g4x7751 g4x7770 g4x7771",
    ],
    [-1, "r", "7.3", "12", "g2x7716"],
    [-1, "r", "7.6", "12", "g0x7746 g3x7746 g0x7716 g0x7717"],
    [-1, "r", "7.7", "12", "g1x7746 g1x7717 g1x7730 g1x7734 g1x7751"],
    [-1, "r", "8.2", "12", "g2x7735"],
    [-1, "r", "8.5", "12", "g0x7735 g3x7734"],
    [-1, "r", "9.5", "12", "g2x7770"],
    [
      -1,
      "r",
      "9.8",
      "12",
      "g0x7731 g0x7750 g0x7770 g3x7716 g3x7717 g3x7730 g3x7731 g3x7750 g3x7751 g3x7770",
    ],
    [0, "r", "5.2", "11.25", "g2x9361 g2x9368"],
    [0, "r", "6.37", "11.25", "g2x8230"],
    [0, "r", "7.28", "11.25", "g3x46 g3x58"],
    [0, "r", "7.57", "11.25", "g3x65294 g3x65306"],
    [0, "r", "7.84", "11.25", "g0x46 g0x58 g1x46 g1x58"],
    [0, "r", "8.15", "11.25", "g0x65294 g0x65306 g1x65294 g1x65306"],
    [
      0,
      "stroke-width",
      "2.29",
      "2.93",
      "g2x14963 g2x22213 g2x27344 g2x28659 g2x30090 g2x31480 g2x31823 g2x31838 g2x31854 g2x31989 g2x32402 g2x32589 g2x32768 g2x33386 g2x34330 g2x34367 g2x34914 g2x35711 g2x35726 g2x35728 g2x35732 g2x36493 g2x36505 g2x36513 g2x36782 g2x37891 g2x37897 g2x37946 g2x37962 g2x37995 g2x38849 g2x39023 g2x39237 g2x39250 g2x39490 g2x39501 g2x39515 g2x39907 g2x39908 g2x39983 g2x39995 g2x40370 g2x40376 g2x40422 g2x40455 g2x40807 g2x160057",
    ],
    [
      0,
      "stroke-width",
      "2.3",
      "2.94",
      "g2x17195 g2x22165 g2x24305 g2x25080 g2x27565 g2x28707 g2x28760 g2x34315 g2x35676 g2x35698 g2x35703 g2x36104 g2x36112 g2x37840 g2x37912 g2x37913 g2x38881 g2x39498 g2x40306 g2x40385 g2x40399",
    ],
    [
      0,
      "stroke-width",
      "2.43",
      "3.11",
      "g2x22188 g2x22723 g2x23542 g2x24394 g2x25055 g2x28629 g2x28693 g2x28698 g2x29183 g2x29847 g2x29897 g2x30078 g2x31793 g2x31795 g2x32325 g2x32338 g2x32341 g2x32350 g2x32371 g2x32377 g2x32588 g2x34193 g2x34320 g2x35316 g2x35673 g2x35695 g2x36116 g2x36437 g2x36461 g2x36476 g2x36499 g2x37775 g2x37855 g2x37873 g2x37877 g2x37911 g2x38851 g2x38907 g2x38987 g2x38997 g2x39480 g2x39826 g2x39851 g2x39878 g2x39881 g2x40289 g2x40403 g2x166553",
    ],
    [
      0,
      "stroke-width",
      "2.56",
      "3.28",
      "g2x28687 g2x29180 g2x30081 g2x32296 g2x34186 g2x35628 g2x35646 g2x35675 g2x37653 g2x37768 g2x37782 g2x37806 g2x39003 g2x39204",
    ],
    [
      0,
      "stroke-width",
      "2.69",
      "3.44",
      "g2x28541 g2x28665 g2x35586 g2x38343 g2x40251 g2x40263 g2x147606",
    ],
    [
      0,
      "stroke-width",
      "2.82",
      "3.61",
      "g2x26263 g2x28512 g2x28545 g2x29124 g2x33184 g2x34123 g2x35610",
    ],
    [0, "stroke-width", "2.95", "3.78", "g2x28361"],
    [
      0,
      "stroke-width",
      "3.08",
      "3.94",
      "g2x24432 g2x24838 g2x28271 g2x28287 g2x34074 g2x35482",
    ],
    [0, "stroke-width", "3.21", "4.11", "g2x38312 g2x38894"],
    [0, "stroke-width", "3.34", "4.28", "g2x146752"],
    [0, "stroke-width", "3.47", "9", "g2x40165"],
    [0, "stroke-width", "3.6", "4.61", "g2x38893"],
    [0, "stroke-width", "3.77", "4.83", "g1x34360 g1x40370 g1x40376"],
    [0, "stroke-width", "3.79", "4.85", "g1x34315 g1x39882"],
    [0, "stroke-width", "3.86", "4.94", "g2x33463"],
    [0, "stroke-width", "3.86", "9", "g2x38274"],
    [
      0,
      "stroke-width",
      "4.01",
      "5.13",
      "g1x28629 g1x28693 g1x29205 g1x38997 g1x39013 g1x40364",
    ],
    [
      0,
      "stroke-width",
      "4.05",
      "5.18",
      "g0x36782 g0x36783 g0x39892 g0x39905 g0x39907 g0x39955 g0x39963 g0x39973 g0x39982 g0x39983 g0x39994 g0x40370",
    ],
    [
      0,
      "stroke-width",
      "4.08",
      "5.22",
      "g0x32390 g0x37840 g0x39848 g0x39872 g0x39890 g0x39906 g0x39921 g0x39957 g0x40306 g0x40385",
    ],
    [0, "stroke-width", "4.22", "5.4", "g1x32326 g1x35628"],
    [
      0,
      "stroke-width",
      "4.26",
      "5.45",
      "g2x9328 g2x9433 g2x12894 g2x12979 g2x12991 g2x13008 g2x13016 g2x13026 g2x13033 g2x13034 g2x13039 g2x13040 g2x13042 g2x13049 g2x13051",
    ],
    [0, "stroke-width", "4.26", "6.3", "g2x13029"],
    [0, "stroke-width", "4.31", "5.52", "g0x28629 g0x29205"],
    [0, "stroke-width", "4.35", "5.57", "g3x20769"],
    [0, "stroke-width", "4.38", "5.61", "g2x20109"],
    [0, "stroke-width", "4.39", "5.62", "g3x40385"],
    [0, "stroke-width", "4.44", "5.68", "g1x36774 g1x36776 g1x147606"],
    [0, "stroke-width", "4.54", "5.81", "g0x35628 g0x36427 g0x37675"],
    [0, "stroke-width", "4.59", "5.88", "g2x12456"],
    [0, "stroke-width", "4.63", "5.93", "g3x38907"],
    [0, "stroke-width", "4.65", "5.95", "g1x28545"],
    [0, "stroke-width", "4.77", "6.11", "g0x35571 g0x36776"],
    [0, "stroke-width", "4.88", "6.25", "g3x35628"],
    [0, "stroke-width", "4.9", "6.27", "g2x247"],
    [0, "stroke-width", "5", "6.4", "g0x29124"],
    [0, "stroke-width", "5.08", "6.3", "g1x13029"],
    [0, "stroke-width", "5.08", "6.5", "g1x9432"],
    [0, "stroke-width", "5.17", "6.3", "g0x13029"],
    [0, "stroke-width", "5.17", "6.62", "g0x9432 g0x9433 g0x13011"],
    [0, "stroke-width", "5.2", "6.66", "g2x9345"],
    [0, "stroke-width", "5.58", "7.14", "g3x9420 g3x9422 g3x12978"],
    [0, "stroke-width", "5.64", "7.22", "g2x65383"],
    [0, "stroke-width", "5.65", "7.23", "g1x9671"],
    [0, "stroke-width", "5.72", "7.32", "g1x21077 g1x26124"],
    [0, "stroke-width", "6.18", "7.91", "g1x65390"],
    [0, "stroke-width", "6.41", "8.2", "g0x65386 g0x65390"],
    [0, "stroke-width", "6.72", "8.6", "g1x65380"],
    [0, "stroke-width", "6.94", "8.88", "g3x65386"],
    [0, "stroke-width", "6.97", "8.92", "g0x65380"],
    [0, "stroke-width", "7", "8.96", "g2x12300"],
    [0, "stroke-width", "7.07", "9.05", "g1x176"],
    [0, "stroke-width", "7.43", "9.51", "g1x20994"],
    [0, "stroke-width", "7.48", "9.57", "g2x12289"],
    [0, "stroke-width", "7.54", "9.65", "g3x65380 g3x65414"],
    [0, "stroke-width", "7.93", "10.15", "g2x20981"],
    [0, "stroke-width", "8.15", "10.43", "g2x21274"],
    [0, "stroke-width", "8.84", "11.32", "g3x20101"],
    [0, "stroke-width", "8.84", "12.6", "g3x20008"],
    [0, "stroke-width", "9.08", "12.6", "g0x20008"],
    [1, "r", "3.87", "11.25", "g0x9433 g2x9433"],
    [1, "r", "6.37", "11.25", "g2x8230"],
    [1, "r", "6.44", "11.25", "g2x247"],
    [1, "r", "7.28", "11.25", "g3x58"],
    [1, "r", "7.57", "11.25", "g3x65306"],
    [1, "r", "7.84", "11.25", "g0x58 g1x58"],
    [1, "r", "8.15", "11.25", "g0x65306 g1x65306"],
    [1, "stroke-width", "10.54", "11.5", "g2x12456"],
    [1, "stroke-width", "3.44", "4.4", "g2x13026 g2x13042"],
    [
      1,
      "stroke-width",
      "4.02",
      "5.15",
      "g2x14963 g2x22213 g2x27344 g2x28659 g2x30090 g2x31480 g2x31823 g2x31838 g2x31854 g2x31989 g2x32402 g2x32589 g2x32768 g2x33386 g2x34330 g2x34367 g2x34914 g2x35711 g2x35726 g2x35728 g2x35732 g2x36493 g2x36505 g2x36513 g2x36782 g2x37891 g2x37897 g2x37946 g2x37962 g2x37995 g2x38849 g2x39023 g2x39237 g2x39250 g2x39490 g2x39501 g2x39515 g2x39907 g2x39908 g2x39983 g2x39995 g2x40370 g2x40376 g2x40422 g2x40455 g2x40807 g2x160057",
    ],
    [
      1,
      "stroke-width",
      "4.05",
      "5.18",
      "g2x17195 g2x22165 g2x24305 g2x25080 g2x27565 g2x28707 g2x28760 g2x34315 g2x35676 g2x35698 g2x35703 g2x36104 g2x36112 g2x37840 g2x37912 g2x37913 g2x38881 g2x39498 g2x40306 g2x40385 g2x40399",
    ],
    [1, "stroke-width", "4.06", "5.2", "g2x13029"],
    [
      1,
      "stroke-width",
      "4.28",
      "5.48",
      "g2x22188 g2x22723 g2x23542 g2x24394 g2x25055 g2x28629 g2x28693 g2x28698 g2x29183 g2x29847 g2x29897 g2x30078 g2x31793 g2x31795 g2x32325 g2x32338 g2x32341 g2x32350 g2x32371 g2x32377 g2x32588 g2x34193 g2x34320 g2x35316 g2x35673 g2x35695 g2x36116 g2x36437 g2x36461 g2x36476 g2x36499 g2x37775 g2x37855 g2x37873 g2x37877 g2x37911 g2x38851 g2x38907 g2x38987 g2x38997 g2x39480 g2x39826 g2x39851 g2x39878 g2x39881 g2x40289 g2x40403 g2x166553",
    ],
    [
      1,
      "stroke-width",
      "4.5",
      "5.76",
      "g2x28687 g2x29180 g2x30081 g2x32296 g2x34186 g2x35628 g2x35646 g2x35675 g2x37653 g2x37768 g2x37782 g2x37806 g2x39003 g2x39204",
    ],
    [
      1,
      "stroke-width",
      "4.73",
      "6.05",
      "g2x28541 g2x28665 g2x35586 g2x38343 g2x40251 g2x40263 g2x147606",
    ],
    [
      1,
      "stroke-width",
      "4.96",
      "6.35",
      "g2x26263 g2x28512 g2x28545 g2x29124 g2x33184 g2x34123 g2x35610",
    ],
    [1, "stroke-width", "5.02", "6.43", "g2x12894 g2x12979 g2x12991"],
    [1, "stroke-width", "5.15", "6.59", "g3x9420"],
    [1, "stroke-width", "5.19", "6.64", "g2x28361"],
    [1, "stroke-width", "5.35", "6.85", "g3x12978"],
    [
      1,
      "stroke-width",
      "5.42",
      "6.94",
      "g2x24432 g2x24838 g2x28271 g2x28287 g2x34074 g2x35482",
    ],
    [
      1,
      "stroke-width",
      "5.61",
      "7.18",
      "g2x13016 g2x13033 g2x13034 g2x13039 g2x13040 g2x13049 g2x13051",
    ],
    [1, "stroke-width", "5.64", "7.22", "g2x38312 g2x38894"],
    [1, "stroke-width", "5.87", "7.51", "g2x146752"],
    [1, "stroke-width", "6.15", "7.87", "g1x13029"],
    [1, "stroke-width", "6.33", "8.1", "g2x38893"],
    [1, "stroke-width", "6.38", "8.17", "g0x13011"],
    [1, "stroke-width", "6.68", "8.55", "g3x9422"],
    [1, "stroke-width", "6.78", "8.68", "g2x33463"],
    [1, "stroke-width", "7.43", "9.51", "g1x9432"],
    [1, "stroke-width", "7.66", "9.8", "g0x13029"],
    [1, "stroke-width", "7.7", "9.86", "g2x20109"],
    [2, "r", "4.51", "11.25", "g1x9432"],
    [2, "r", "6.37", "11.25", "g2x8230"],
    [2, "r", "6.44", "11.25", "g2x247"],
    [2, "stroke-width", "3.44", "4.4", "g2x13016 g2x13040"],
    [2, "stroke-width", "4.43", "5.67", "g2x9345"],
    [2, "stroke-width", "4.57", "5.85", "g2x12979"],
    [2, "stroke-width", "4.89", "6.26", "g2x33021"],
    [2, "stroke-width", "5.02", "6.43", "g2x12894"],
    [2, "stroke-width", "5.1", "6.53", "g2x28040"],
    [2, "stroke-width", "5.35", "6.85", "g3x12978"],
    [2, "stroke-width", "5.42", "6.94", "g2x13039"],
    [2, "stroke-width", "5.52", "7.07", "g2x9328"],
    [2, "stroke-width", "5.61", "7.18", "g2x9368 g2x13026 g2x13042"],
    [2, "stroke-width", "6.74", "8.63", "g2x9433"],
    [2, "stroke-width", "7.66", "9.8", "g0x9433"],
    [3, "stroke-width", "2.58", "3.3", "g2x38651"],
    [3, "stroke-width", "4.71", "6.03", "g2x36039"],
    [3, "stroke-width", "4.72", "6.04", "g2x33021"],
    [3, "stroke-width", "4.82", "6.17", "g2x33073"],
    [3, "stroke-width", "4.89", "6.26", "g2x28204"],
    [3, "stroke-width", "4.94", "6.32", "g2x28151"],
    [3, "stroke-width", "5.25", "6.72", "g2x21069"],
    [3, "stroke-width", "7.44", "9.52", "g2x28040"],
    [4, "stroke-width", "2.96", "3.79", "g2x33073"],
    [4, "stroke-width", "3", "3.84", "g2x33021"],
    [4, "stroke-width", "3.33", "4.26", "g2x21069"],
    [4, "stroke-width", "4.21", "5.39", "g2x38651"],
    [4, "stroke-width", "4.32", "5.53", "g2x35469"],
    [4, "stroke-width", "4.58", "5.86", "g2x24433"],
    [4, "stroke-width", "4.87", "6.23", "g2x36039"],
    [4, "stroke-width", "4.97", "6.36", "g2x31572"],
    [4, "stroke-width", "5.06", "6.48", "g2x28204"],
    [4, "stroke-width", "5.11", "6.54", "g2x28151"],
    [4, "stroke-width", "5.16", "6.6", "g2x35379"],
    [4, "stroke-width", "5.28", "6.76", "g2x28040"],
    [5, "stroke-width", "2.74", "3.51", "g2x35469"],
    [5, "stroke-width", "2.81", "3.6", "g2x24433"],
    [5, "stroke-width", "2.99", "3.83", "g2x36039"],
    [5, "stroke-width", "3.11", "3.98", "g2x28204"],
    [5, "stroke-width", "3.14", "4.02", "g2x28151"],
    [5, "stroke-width", "3.16", "4.04", "g2x31572"],
    [5, "stroke-width", "3.24", "4.15", "g2x28040"],
    [5, "stroke-width", "3.28", "4.2", "g2x35379"],
    [5, "stroke-width", "4.66", "5.96", "g2x33073"],
    [5, "stroke-width", "4.71", "6.03", "g2x35442"],
    [5, "stroke-width", "5.43", "6.95", "g2x21069"],
    [5, "stroke-width", "5.93", "7.59", "g2x38651"],
    [6, "stroke-width", "2.99", "3.83", "g2x35442"],
    [6, "stroke-width", "3.7", "4.74", "g2x31478"],
    [6, "stroke-width", "4.07", "5.21", "g2x38651"],
    [6, "stroke-width", "4.4", "5.63", "g2x35501"],
    [6, "stroke-width", "4.43", "5.67", "g2x24433"],
    [6, "stroke-width", "4.47", "5.72", "g2x35469"],
    [6, "stroke-width", "4.52", "5.79", "g2x35492"],
    [6, "stroke-width", "5.14", "6.58", "g2x31572"],
    [6, "stroke-width", "5.19", "6.64", "g2x35377"],
    [6, "stroke-width", "5.34", "6.84", "g2x35379"],
    [6, "stroke-width", "7.14", "9.14", "g2x28204"],
    [6, "stroke-width", "7.66", "9.8", "g2x21069"],
    [7, "stroke-width", "2.35", "3.01", "g2x31478"],
    [7, "stroke-width", "2.8", "3.58", "g2x35501"],
    [7, "stroke-width", "2.87", "3.67", "g2x35492"],
    [7, "stroke-width", "3.3", "4.22", "g2x35377"],
    [7, "stroke-width", "4.19", "5.36", "g2x35519"],
    [7, "stroke-width", "4.87", "6.23", "g2x35442"],
    [8, "stroke-width", "2.66", "3.4", "g2x35519"],
    [8, "stroke-width", "3.83", "4.9", "g2x31478"],
    [8, "stroke-width", "4.56", "5.84", "g2x35501"],
    [8, "stroke-width", "4.68", "5.99", "g2x35492"],
    [8, "stroke-width", "5.37", "6.87", "g2x35377"],
    [9, "stroke-width", "4.34", "5.56", "g2x35519"],
    [9, "stroke-width", "6.43", "8.23", "g2x35501"],
    [9, "stroke-width", "7.57", "9.69", "g2x35377"],
    [10, "stroke-width", "6.11", "7.82", "g2x35519"],
  ]);
}

// Roll back the exact set of approved last-part width/radius changes.
function restore019(text: string) {
  const edits: Record<string, [string, string, string]> = {
    g0x257: ["stroke-width", "8.8", "12.6"],
    g0x772: ["stroke-width", "8.8", "12.6"],
    g0x65378: ["stroke-width", "7.22", "12.6"],
    g0x65379: ["stroke-width", "7.22", "12.6"],
    g0x65381: ["r", "8", "10.8"],
    g1x257: ["stroke-width", "8.7", "12.6"],
    g1x337: ["stroke-width", "6.6", "12"],
    g1x772: ["stroke-width", "8.7", "12.6"],
    g1x779: ["stroke-width", "6.6", "12"],
    g1x65378: ["stroke-width", "7.38", "12.6"],
    g1x65381: ["r", "8", "10.8"],
    g2x257: ["stroke-width", "7.7", "12.6"],
    g2x772: ["stroke-width", "7.7", "12.6"],
    g2x65343: ["stroke-width", "6", "12.6"],
    g2x65378: ["stroke-width", "5.74", "12.6"],
    g2x65379: ["stroke-width", "5.74", "12.6"],
    g3x257: ["stroke-width", "8.9", "12.6"],
    g3x772: ["stroke-width", "8.9", "12.6"],
    g3x65343: ["stroke-width", "8.38", "12.6"],
    g3x65378: ["stroke-width", "7.71", "12.6"],
    g3x65381: ["r", "8", "10.8"],
    g4x65381: ["r", "8", "10.8"],
  };
  const previous = text.replace(
    /"id": "(g[0-4]x\d+)",[^\]]+?\n {10}\]/g,
    (record, id: string) => {
      if (!Object.hasOwn(edits, id)) return record;
      const [field, before, after] = edits[id];
      delete edits[id];
      const pos = record.lastIndexOf('"' + field + '": ');
      const tail = record.slice(pos);
      assert(
        pos >= 0 && tail.startsWith('"' + field + '": "' + after + '"'),
        "last component " + id,
      );
      return record.slice(0, pos) +
        tail.replace('"' + after + '"', '"' + before + '"');
    },
  );
  assertEquals(Object.keys(edits), [], "0.020 edits");
  return previous;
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
  // 0.028 recalibrates three of the 160 drawings. Keep the original
  // digests and also check the live outlines, coverage and advances.
  const subset = (face: Face) => {
    const glyphs = face.glyphs.filter((g) =>
      " 0126ADGIMORSadefilnoprsuyかたちの未来".includes(
        String.fromCodePoint(g.code),
      )
    );
    assertEquals(glyphs.length, 32, face.family);
    return glyphs;
  };
  const live = await mapSources(subset);
  const { text, rows } = sourceData();
  const records = mapDrawings(restore027(restore028(text)), rows, (face) => ({
    family: face.family,
    previous: subset(face),
  }));
  for (const [i, { family, previous }] of records.entries()) {
    const changed: string[] = [];
    for (const [j, glyph] of previous.entries()) {
      const current = live[i][j];
      assertEquals(current.code, glyph.code, family + " code");
      assertEquals(current.advance, glyph.advance, family + " advance");
      if (JSON.stringify(current.contours) !== JSON.stringify(glyph.contours)) {
        changed.push(String.fromCodePoint(glyph.code));
      }
    }
    assertEquals(changed.join(""), ["", "", "I", "DI", ""][i], family);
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
  const copy = JSON.parse(
    restore017(
      restore018(
        restore019(
          restore020(
            restore021(
              restore022(
                restore023(
                  restore024(
                    restore025(restore026(restore027(restore028(text)))),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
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
    // Verify the actual glyph coordinates after offsets and rounding.
    // The donor's final contours must match the zero-advance mark.
    for (const c of "àáċäåőčçșąが") {
      const base = glyphs.get(c)!;
      const mark = glyphs.get(c.normalize("NFD")[1])!;
      assertEquals(mark.advance, 0, face.family + " advance " + c);
      assertEquals(
        mark.contours.map((loop) =>
          loop.map(([x, y]) => [x + base.advance, y])
        ),
        base.contours.slice(-mark.contours.length),
        face.family + " donor " + c,
      );
    }
    const [left, right] = glyphs.get("\u0308")!.contours;
    assert(
      Math.max(...left.map(([x]) => x)) < Math.min(...right.map(([x]) => x)),
      face.family + " separate diaeresis dots",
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
    for (const c of ["Ḍ", "ḳ"]) {
      const g = glyphs.get(c)!;
      const dot = g.contours.at(-1)!;
      const xs = dot.map(([x]) => x), ys = dot.map(([, y]) => y);
      assert(
        Math.max(...xs) - Math.min(...xs) >= 190 &&
          Math.max(...ys) - Math.min(...ys) >= 190 &&
          Math.max(...ys) < -80 && Math.min(...ys) >= -340,
        face.family + " visible " + c,
      );
    }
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
  // Keep the malformed source and its encoded outline in sync. A plain
  // round trip cannot detect a mark that shrank in both representations.
  for (
    const [code, error] of [
      [0x308, "diaeresis bounds"],
      [0x30a, "ring above bounds"],
      [0x326, "comma below bounds"],
    ] as const
  ) {
    const reduced = { ...face, glyphs: face.glyphs.slice() };
    const index = face.glyphs.findIndex((g) => g.code === code);
    const mark = structuredClone(face.glyphs[index]);
    reduced.glyphs[index] = mark;
    for (const loop of mark.contours) {
      for (const p of loop) p[0] = Math.round(p[0] / 2);
    }
    const undersized = makeFont(reduced);
    rejects(() => verifyFont(undersized, reduced), error);
  }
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
  const original028 = restore028(current).replace(
    '"version": 29',
    '"version": 28',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original028)),
    "3dde73bb102311fd0f8da479412c4cfd083fc81d8056a897899c333a7bafffcd",
    "all 0.028 records",
  );
  const original027 = restore027(original028).replace(
    '"version": 28',
    '"version": 27',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original027)),
    "58d38fa914bd01e40696efc33968e14cf95dd9afe1887b8c905bd39b6885a654",
    "all 0.027 records",
  );
  const original026 = restore026(original027).replace(
    '"version": 27',
    '"version": 26',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original026)),
    "8bcfe5972b97af0670192c8aea8b916438883e6e8113152c2996a1a196b3b495",
    "all 0.026 records",
  );
  const original025 = restore025(original026).replace(
    '"version": 26',
    '"version": 25',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original025)),
    "e2999d3be37c160f1b0b8a8325fd4a508ce1aa1d5f03e55fe66b64edb9366691",
    "all 0.025 records",
  );
  const original024 = restore024(original025).replace(
    '"version": 25',
    '"version": 24',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original024)),
    "df2927b7f0d074fbb56206f45333a87117837d3b5933b11da6a767b9f94b9e06",
    "all 0.024 records",
  );
  const original023 = restore023(original024).replace(
    '"version": 24',
    '"version": 23',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original023)),
    "2d4efa6bbc04318bc19d46c626ea27f51fa6be09c933e3960d23349904e6ac8b",
    "all 0.023 records",
  );
  const original022 = restore022(original023).replace(
    '"version": 23',
    '"version": 22',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original022)),
    "2336044feaf24dd1c4f386644ad6bd82dadcb34ba87683c85f6ddcdf45e0ce19",
    "all 0.022 records",
  );
  const original021 = restore021(original022).replace(
    '"version": 22',
    '"version": 21',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original021)),
    "6faa8ff308fba01fd69b36b043706a2fe988e242d94976703105314e1d5622bf",
    "all 0.021 records",
  );
  const original020 = restore020(original021).replace(
    '"version": 21',
    '"version": 20',
  );
  assertEquals(
    await digest(new TextEncoder().encode(original020)),
    "e51dc59a08e75739c7731597c52d2cd7b595113feca7271dcf4069be4efdf6f8",
    "all 0.020 records",
  );
  const original019 = restore019(original020);
  assertEquals(
    await digest(
      new TextEncoder().encode(
        original019.replace('"version": 20', '"version": 19'),
      ),
    ),
    "d5bbe28ecc9b1c89b35a720ea758c563b427e56c04ab71dc088803cc58cec471",
    "all 0.019 records",
  );
  const previous = restore018(original019).replace(
    '"version": 20',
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
    29,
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

Deno.test("Typography: detect stale RTF point size, face and text before transfer", async () => {
  const dir = await Deno.makeTempDir({ dir: "/tmp" });
  const a = dir + "/original", b = dir + "/document.rtf";
  const name = "AdlaireDisplay-ExtraBold", text = "\uFEFFe\u0301\r\n𠮷";
  const exact = proofRtf(text, name, 16);
  try {
    Deno.writeTextFileSync(a, text);
    for (
      const body of [
        exact,
        proofRtf(text, name, 14),
        proofRtf(text, "AdlaireSans-Regular", 16),
        proofRtf(text.normalize("NFC"), name, 16),
        proofRtf(text.slice(1), name, 16),
        proofRtf(text.replace("\r", ""), name, 16),
        exact.slice(0, -1),
        exact + "\n",
      ]
    ) {
      Deno.writeTextFileSync(b, body);
      const result = await checkProofRtf(a, b, name, 16);
      assertEquals(result.code, body === exact ? 0 : 1, "canonical RTF only");
      assert(
        result.text.includes(await digest(Deno.readFileSync(b))),
        "saved bytes",
      );
      assertEquals(Deno.readTextFileSync(b), body, "preserve document");
      assertEquals(Deno.readTextFileSync(a), text, "preserve original");
    }
    Deno.writeFileSync(a, new Uint8Array([255]));
    let invalid = false;
    try {
      await checkProofRtf(a, b, name, 16);
    } catch (error) {
      invalid = error instanceof TypeError;
    }
    assert(invalid, "invalid original must stop the check");
  } finally {
    await Deno.remove(dir, { recursive: true });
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

Deno.test("rev.185 shortest reversible edits on repeated graphemes", () => {
  const samples = [""];
  for (let i = 0; i < 31; i++) {
    samples.push(samples[i] + "甲", samples[i] + "乙");
  }
  for (const before of samples) {
    for (const after of samples) {
      let row = Array.from({ length: after.length + 1 }, (_, i) => i);
      for (const a of before) {
        const next = [row[0] + 1];
        for (let j = 0; j < after.length; j++) {
          next.push(
            Math.min(
              row[j + 1] + 1,
              next[j] + 1,
              row[j] + Number(a !== after[j]),
            ),
          );
        }
        row = next;
      }
      const edits = proofDifferences(before, after);
      assertEquals(edits.length, row[after.length], "minimal");
      assertEquals(replayProof(before, edits), after, "forward");
      assertEquals(replayProof(after, edits, true), before, "reverse");
    }
  }
  const mixed = proofDifferences("甲甲e\u0301共通Z", "乙é共通Y");
  assert(mixed.some((c) => c.kind === "canonical"), "canonical pair");
  assertEquals(
    compareProofText("a\nb", "ab").kind,
    "line-endings",
    "removed newline",
  );
});

Deno.test("rev.185 recovery publishes once and rejects aliases and symlinks", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  try {
    const source = dir + "/source",
      actual = dir + "/actual",
      proof = dir + "/proof",
      out = dir + "/out";
    Deno.writeTextFileSync(source, "\uFEFF A\r\ne\u0301");
    Deno.writeTextFileSync(actual, " A\né");
    const report = await proofReport(source, actual);
    Deno.writeTextFileSync(proof, report.text);
    await recoverProofFile(actual, proof, report.sha256, out);
    assertEquals(
      Deno.readFileSync(out),
      Deno.readFileSync(source),
      "published",
    );
    for (
      const [a, b, h, d] of [
        [actual, proof, report.sha256, out],
        [actual, proof, report.sha256, actual],
        [actual, actual, report.sha256, dir + "/other"],
        ["/proc/self/exe", proof, report.sha256, dir + "/other"],
        [actual, proof, "0".repeat(64), dir + "/other"],
      ]
    ) {
      let rejected = false;
      try {
        await recoverProofFile(a, b, h, d);
      } catch {
        rejected = true;
      }
      assert(rejected, "unsafe recovery");
    }
    assertEquals([...Deno.readDirSync(dir)].length, 4, "no partial output");
    assertEquals(Deno.readTextFileSync(actual), " A\né", "original readback");
  } finally {
    Deno.removeSync(dir, { recursive: true });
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

Deno.test("rev.188 reject contradictory proof metadata even with a new digest", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const a = dir + "/original", b = dir + "/readback", doc = dir + "/doc";
  try {
    const actual = new TextEncoder().encode("é\n");
    Deno.writeFileSync(b, actual);
    Deno.writeTextFileSync(doc, "document");
    for (const original of ["é\n", "e\u0301\r\n"]) {
      Deno.writeTextFileSync(a, original);
      const { text, sha256 } = await proofReport(a, b, doc);
      const encode = (s: string) => new TextEncoder().encode(s);
      assertEquals(
        await recoverProof(actual, encode(text), sha256),
        encode(original),
        "valid report",
      );
      for (
        const invalid of [
          text.replace("バイト数 原文 ", "バイト数 原文 9"),
          text.replace("符号位置の個数 原文 ", "符号位置の個数 原文 0"),
          text.replace("比較結果 ", "比較結果 invalid-"),
          text.replace("文書 SHA-256 ", "文書 SHA-256 x"),
          text + "extra\n",
          ...(original.startsWith("e")
            ? [
              text.replace("| canonical |", "| other |"),
              text.replace("最初の差 0", "最初の差 1"),
            ]
            : []),
        ]
      ) {
        assert(invalid !== text, "mutation applied");
        const bytes = encode(invalid);
        let refused = false;
        try {
          await recoverProof(actual, bytes, await digest(bytes));
        } catch {
          refused = true;
        }
        assert(refused, "inconsistent report");
      }
    }
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.188 write proof RTF without losing UTF-8 or replacing a file", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const original = dir + "/source",
    output = dir + "/proof.rtf",
    name = "AdlaireMono-Regular";
  const input = new TextEncoder().encode(
    "\uFEFFa\r\n\r\n\tがか\u3099e\u0301𠮷　",
  );
  try {
    Deno.writeFileSync(original, input);
    const saved = await writeProofRtf(original, output, name, 14);
    const doc = Deno.readFileSync(output);
    assertEquals(saved, {
      originalHash: await digest(input),
      documentHash: await digest(doc),
    }, "digests");
    assertEquals(
      (await checkProofRtf(original, output, name, 14)).code,
      0,
      "canonical",
    );
    for (
      const [path, size] of [[original, 14], [output, 16], [
        dir + "/other",
        20,
      ]] as const
    ) {
      let stopped = false;
      try {
        await writeProofRtf(original, path, name, size);
      } catch {
        stopped = true;
      }
      assert(stopped, "overlap or invalid size");
      assertEquals(Deno.readFileSync(original), input, "preserve source");
      assertEquals(Deno.readFileSync(output), doc, "preserve document");
    }
    Deno.writeFileSync(original, new Uint8Array([255]));
    let invalid = false;
    try {
      await writeProofRtf(original, dir + "/invalid", name, 14);
    } catch (e) {
      invalid = e instanceof TypeError;
    }
    assert(invalid, "invalid UTF-8");
    assertEquals([...Deno.readDirSync(dir)].map((x) => x.name).sort(), [
      "proof.rtf",
      "source",
    ], "no pending files");
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.188 proof wrapping preserves separators, whitespace and Japanese clusters", () => {
  const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
  const text = "「『か\u3099は\u309a』」  /é/𠮷/|\u0301A\tA　A\r\n";
  for (
    const value of [
      text,
      text.normalize("NFD"),
      "",
      "|a/|b",
      "|/\u0301/か\u3099/é",
      " /文　字/\n/未 末",
      "【（𠮷髙）】",
    ]
  ) {
    for (const narrow of [false, true]) {
      const runs = proofRuns(value, narrow, seg);
      assertEquals(
        runs.flatMap((r) => r.units),
        Array.from(seg.segment(value), (p) => p.segment),
        "every cluster",
      );
      assert(
        runs.every((r) => r.kind === "text" || !/\s/u.test(r.units.join(""))),
        "no whitespace grouped",
      );
      assertEquals(runs.flatMap((r) => r.units).join(""), value, "unchanged");
    }
  }
  assertEquals(proofRuns(text, true, seg).map((r) => r.kind), [
    "opening",
    "closing",
    "text",
    "word",
    "word",
    "text",
  ], "punctuation");
  assertEquals(proofRuns(text, false, seg).map((r) => r.kind), [
    "text",
    "word",
    "word",
    "text",
  ], "wide");
});

async function expectProofFailure(
  run: () => Promise<unknown>,
  message: string,
) {
  try {
    await run();
  } catch (e) {
    assert(String(e).includes(message), String(e));
    return;
  }
  throw Error("Expected failure: " + message);
}

Deno.test("rev.189 bind proof recovery to the supplied document", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const a = dir + "/a",
    b = dir + "/b",
    doc = dir + "/doc",
    report = dir + "/report",
    out = dir + "/out";
  try {
    Deno.writeTextFileSync(a, "e\u0301\r\n");
    Deno.writeTextFileSync(b, "é\n");
    Deno.writeTextFileSync(doc, "RTF");
    for (const source of [undefined, doc]) {
      const r = await proofReport(a, b, source);
      Deno.writeTextFileSync(report, r.text);
      const restore = (file: string) =>
        recoverProofFile(b, report, r.sha256, out, file);
      await expectProofFailure(() => restore(b), "separate");
      await expectProofFailure(() => restore(report), "separate");
      Deno.writeTextFileSync(doc, "PDF");
      await expectProofFailure(() => restore(doc), "Wrong proof document");
      Deno.writeTextFileSync(doc, "");
      await expectProofFailure(() => restore(doc), "Empty");
      Deno.writeTextFileSync(doc, "RTF");
      if (!source) {
        await expectProofFailure(() => restore(doc), "Wrong proof document");
      } else await restore(doc);
    }
    assertEquals(Deno.readFileSync(out), Deno.readFileSync(a), "restored");
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.189 strict proof RTF readback accepts only complete signed UTF-16", () => {
  const face = "AdlaireRound-Regular";
  const encode = (s: string) => new TextEncoder().encode(s);
  const read = (s: string) => readProofRtf(encode(s), face, 12);
  for (
    const text of ["", "\uFEFFe\u0301𠮷\r\n\t  {}\\\0", "\u7fff\u8000\uffff"]
  ) {
    assertEquals(
      read(proofRtf(text, face, 12)),
      encode(text),
      "strict readback",
    );
  }
  const one = proofRtf("A", face, 12);
  for (
    const token of [
      "\\u-0 ",
      "\\u065 ",
      "\\u32768 ",
      "\\u-32769 ",
      "\\u-10240 ",
      "\\u-9216 ",
      "\\u65",
      "\\u65  ",
      "\\par ",
      "A",
      "}{",
    ]
  ) {
    rejects(() => read(one.replace("\\u65 ", token)), "Invalid proof RTF");
  }
  for (
    const invalid of [
      "\uFEFF" + one,
      one + "\n",
      one.slice(0, -1),
      one.replace("Round", "Mono"),
      one.replace("fs24", "fs32"),
    ]
  ) {
    rejects(() => read(invalid), "Invalid proof RTF");
  }
  rejects(() => proofRtf("\ud800", face, 12), "Invalid proof text");
});

Deno.test("rev.189 restore only the expected UTF-8 from a proof RTF into a new file", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const file = dir + "/proof.rtf",
    out = dir + "/out",
    face = "AdlaireMono-Regular";
  const text = "\uFEFF𠮷 e\u0301\t\r\n";
  const bytes = new TextEncoder().encode(text), hash = await digest(bytes);
  const restore = () => recoverProofRtf(file, face, 16, hash, out);
  try {
    Deno.writeTextFileSync(file, proofRtf(text.normalize(), face, 16));
    await expectProofFailure(restore, "Wrong proof original hash");
    Deno.writeTextFileSync(file, proofRtf(text, face, 16));
    assertEquals(await restore(), hash, "hash of recovered text");
    Deno.writeTextFileSync(out, "existing");
    await expectProofFailure(restore, "AlreadyExists");
    assertEquals(
      Deno.readTextFileSync(out),
      "existing",
      "preserve existing bytes",
    );
    assertEquals(
      Array.from(Deno.readDirSync(dir)).length,
      2,
      "no temporary files",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.189 align sparse edits within the cell budget and replay the earlier report", async () => {
  for (const length of [5, 508, 509, 600, 4096, 30000]) {
    const middle = "共".repeat(length);
    const a = "甲乙甲" + middle + "A", b = "乙乙甲" + middle + "B";
    for (
      const [left, right] of [[a, b], [b, a], [a, b + "𠮷"], [b + "𠮷", a]]
    ) {
      const edits = proofDifferences(left, right);
      assertEquals(
        edits.length,
        left.length === right.length ? 2 : 3,
        "sparse edits",
      );
      assertEquals(replayProof(left, edits), right, "forward");
      assertEquals(replayProof(right, edits, true), left, "reverse");
    }
  }
  const text = "共".repeat(600);
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  try {
    const a = dir + "/original", b = dir + "/readback";
    Deno.writeTextFileSync(a, "甲乙甲" + text + "A");
    Deno.writeTextFileSync(b, "乙乙甲" + text + "B");
    const report = await proofReport(a, b);
    const legacy = report.text.replace(
      "| 0 | 0 | other | U+7532 | U+4E59 |",
      "| 0 | 0 | other | U+7532 | なし |\n| 2 | 1 | other | なし | U+4E59 |",
    );
    const bytes = new TextEncoder().encode(legacy);
    const hash =
      "41f862a61b0161d19adfd6344a3653a7d2d2d124fe652fddb9eeb5633a4dac7a";
    assertEquals(await digest(bytes), hash, "rev.188 report");
    assertEquals(
      await recoverProof(Deno.readFileSync(b), bytes, hash),
      Deno.readFileSync(a),
      "older alignment",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.189 narrow proof protects paired Japanese delimiters and edge spaces", () => {
  const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
  for (
    const text of [
      "〈《議機》〉",
      "〔［がパ］〕",
      "「〔e\u0301か\u3099〕，",
      "［【𠮷文】．",
    ]
  ) {
    const runs = proofRuns(text, true, seg);
    assertEquals(
      runs.map((r) => r.kind),
      ["opening", "closing"],
      "keep both pairs",
    );
    const spaced = "  /" + text + "/　 ";
    assertEquals(
      proofRuns(spaced, true, seg).flatMap((r) => r.units).join(""),
      spaced,
      "exact selection",
    );
    assertEquals(
      proofRuns(text, false, seg).map((r) => r.kind),
      ["text"],
      "ordinary line",
    );
  }
});

Deno.test("rev.190 proof PDF preserves clusters, validates font, widths and xref", async () => {
  await mapSources((face, i) => {
    const text = "A　e\u0301é  𠮷\r\nか\u3099パ";
    const pdf = proofPdf(text, face, 16);
    assertEquals(
      readProofPdf(pdf, face, 16),
      new TextEncoder().encode(text),
      "exact source",
    );
    rejects(() => readProofPdf(pdf, face, 14), "Changed PDF");
    const spaced = "A  A　A A  e\u0301　𠮷  ";
    const sheet = proofPdf(spaced, face, 14);
    const map = new TextDecoder().decode(sheet).split("beginbfchar\n")[1].split(
      "endbfchar",
    )[0];
    assertEquals(
      map.split("\n").filter(Boolean),
      [
        "<0001> <004100200020>",
        "<0002> <00413000>",
        "<0003> <00410020>",
        "<0004> <006503013000>",
        "<0005> <D842DFB700200020>",
      ],
      "ToUnicode retains repeated, wide and trailing spaces for separate CIDs",
    );
    assertEquals(
      readProofPdf(sheet, face, 14),
      new TextEncoder().encode(spaced),
      "spacing",
    );
    const lead = "　  𠮷  \r\n A  ";
    assertEquals(
      readProofPdf(proofPdf(lead, face, 12), face, 12),
      new TextEncoder().encode(lead),
      "leading spaces",
    );
    if (i) return;
    for (const separator of ["\r", "\n"]) {
      const sample = text.replace("\r\n", separator);
      assertEquals(
        readProofPdf(proofPdf(sample, face, 48), face, 48),
        new TextEncoder().encode(sample),
        "line ending",
      );
    }
    for (const index of [0, Math.floor(pdf.length / 2), pdf.length - 8]) {
      const copy = pdf.slice();
      copy[index] ^= 1;
      rejects(() => readProofPdf(copy, face, 16), "Changed PDF");
    }
    rejects(() => proofPdf("한", face, 16), "Unsupported");
    rejects(() => proofPdf("e\u0301\u0301", face, 16), "Unsupported");
    rejects(() => proofPdf("  ", face, 16), "Empty PDF");
    rejects(() => proofPdf("a\nb\nc", face, 16), "one or two");
    rejects(() => proofPdf("A".repeat(300), face, 48), "too wide");
    rejects(() => proofPdf("A", face, 13), "Invalid PDF");
    rejects(() => proofPdf("\ud800", face, 12), "Invalid PDF");
    rejects(() => readProofPdf(pdf.subarray(0, 90), face, 16), "Missing PDF");
  });
});

Deno.test("rev.190 rebuild a proof copy only with its matching report and document", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const original = dir + "/original",
    actual = dir + "/actual",
    document = dir + "/doc",
    report = dir + "/report",
    output = dir + "/new.rtf";
  const text = "e\u0301  𠮷\r\n", name = "AdlaireSans-Regular";
  try {
    Deno.writeTextFileSync(original, text);
    Deno.writeTextFileSync(actual, "é  𠮷\n");
    Deno.writeTextFileSync(document, "application RTF");
    const record = await proofReport(original, actual, document);
    Deno.writeTextFileSync(report, record.text);
    Deno.removeSync(original);
    const rebuild = () =>
      rebuildProofRtf(
        actual,
        report,
        record.sha256,
        document,
        output,
        name,
        14,
      );
    Deno.writeTextFileSync(document, "changed RTF");
    await expectProofFailure(rebuild, "Wrong proof document");
    Deno.writeTextFileSync(document, "application RTF");
    Deno.writeTextFileSync(report, record.text + " ");
    await expectProofFailure(rebuild, "Changed proof report");
    Deno.writeTextFileSync(report, record.text);
    const result = await rebuild();
    assertEquals(
      result.originalHash,
      await digest(new TextEncoder().encode(text)),
      "restored source",
    );
    await expectProofFailure(rebuild, "AlreadyExists");
    assertEquals(
      Deno.readTextFileSync(output),
      proofRtf(text, name, 14),
      "canonical RTF",
    );
    assertEquals(
      Deno.readTextFileSync(document),
      "application RTF",
      "document preserved",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.192 rebuild PDF from a document-bound report without changing the extraction", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const orig = dir + "/input",
    doc = dir + "/doc.pdf",
    actual = dir + "/read",
    report = dir + "/report",
    out = dir + "/out.pdf",
    restored = dir + "/restored.txt";
  const name = "AdlaireRound-Regular", text = "A  B　e\u0301\r\nか\u3099 𠮷";
  const extracted = "A B é\nが 𠮷";
  try {
    Deno.writeTextFileSync(orig, text);
    Deno.writeTextFileSync(actual, extracted);
    Deno.writeTextFileSync(doc, "native export");
    const r = await proofReport(orig, actual, doc);
    Deno.removeSync(orig);
    Deno.writeTextFileSync(report, r.text);
    const save = (source = doc) =>
      rebuildProofPdf(actual, report, r.sha256, source, out, name, 16);
    await expectProofFailure(() => save(""), "Missing proof document");
    Deno.writeTextFileSync(doc, "wrong");
    await expectProofFailure(save, "Wrong proof document");
    Deno.writeTextFileSync(doc, "native export");
    Deno.writeTextFileSync(report, r.text + " ");
    await expectProofFailure(save, "Changed proof report");
    Deno.writeTextFileSync(report, r.text);
    Deno.writeTextFileSync(actual, "different");
    await expectProofFailure(save, "Wrong proof inputs");
    Deno.writeTextFileSync(actual, extracted);
    assertEquals(
      Array.from(Deno.readDirSync(dir)).length,
      3,
      "no rejected output",
    );
    const result = await save();
    const bytes = Deno.readFileSync(out);
    assertEquals(result.documentHash, await digest(bytes), "document hash");
    await processProofPdf(out, restored, name, 16, result.originalHash);
    assertEquals(
      Deno.readTextFileSync(restored),
      text,
      "preserve whitespace, combining marks and CRLF",
    );
    await expectProofFailure(save, "AlreadyExists");
    assertEquals(Deno.readFileSync(out), bytes, "published PDF preserved");
    assertEquals(
      Deno.readTextFileSync(actual),
      extracted,
      "readback preserved",
    );
    assertEquals(
      Deno.readTextFileSync(doc),
      "native export",
      "export preserved",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.192 keep accented words at spaces and Japanese stops without changing the source", () => {
  const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  for (const form of ["NFC", "NFD"] as const) {
    for (const narrow of [true, false]) {
      for (
        const [input, expected] of [
          ["前 |éééé 後 /éééé 末", ["|éééé", "/éééé"]],
          ["éééé/éééé。 末", ["/ééé"]],
          ["/ÁȦ」 末", ["/Á"]],
          ["/é。", []],
          ["/é\t末", ["/é"]],
          ["/普通 末", []],
        ] as const
      ) {
        const text = input.normalize(form);
        const runs = proofRuns(text, narrow, segmenter);
        assertEquals(
          runs.flatMap((r) => r.units),
          Array.from(segmenter.segment(text), (p) => p.segment),
          "unchanged source graphemes",
        );
        assertEquals(
          runs.filter((r) => r.kind === "word").map((r) => r.units.join("")),
          expected.map((word) => word.normalize(form)),
          "preserve following whitespace and punctuation",
        );
      }
    }
  }
});

Deno.test("rev.193 reject replacement during proof recovery and identify the changed input", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  const source = dir + "/source",
    text = dir + "/readback",
    doc = dir + "/document",
    report = dir + "/report",
    out = dir + "/output";
  try {
    Deno.writeTextFileSync(source, "a\r\nb");
    Deno.writeTextFileSync(text, "a\nb");
    Deno.writeTextFileSync(doc, "RTF");
    const r = await proofReport(source, text, doc);
    Deno.writeTextFileSync(report, r.text);
    for (
      const [path, label] of [[text, "Proof input 1"], [
        report,
        "Proof input 2",
      ], [doc, "Document"]]
    ) {
      const bytes = Deno.readFileSync(path);
      const pending = recoverProofFile(text, report, r.sha256, out, doc);
      Deno.renameSync(path, path + ".old");
      Deno.writeFileSync(path, bytes, { createNew: true });
      await expectProofFailure(
        () => pending,
        label + " changed while reading (ino",
      );
      assert(
        ![...Deno.readDirSync(dir)].some((x) =>
          x.name === "output" || x.name.startsWith(".proof-")
        ),
        "no partial result",
      );
      Deno.removeSync(path + ".old");
    }
    // Retaining the original handle must not hide a path replacement.
    const pdf = rebuildProofPdf(
      text,
      report,
      r.sha256,
      doc,
      out,
      "AdlaireSans-Regular",
      16,
    );
    Deno.renameSync(doc, doc + ".old");
    Deno.writeTextFileSync(doc, "RTF", { createNew: true });
    await expectProofFailure(() => pdf, "Document changed while reading (ino");
    assert(
      ![...Deno.readDirSync(dir)].some((x) =>
        x.name === "output" || x.name.startsWith(".proof-")
      ),
      "no PDF output after replacement",
    );
    Deno.removeSync(doc + ".old");
    await recoverProofFile(text, report, r.sha256, out, doc);
    assertEquals(
      Deno.readFileSync(out),
      Deno.readFileSync(source),
      "unchanged proof still recovers",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.193 keep one Latin grapheme within both delimiters and preserve surrounding text", () => {
  const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  for (const form of ["NFC", "NFD"] as const) {
    for (const narrow of [true, false]) {
      for (const value of ["「Á」", "「『é』」", "〈Å〉", "［9］"]) {
        const source = ("前 " + value + "　末").normalize(form);
        const runs = proofRuns(source, narrow, segmenter);
        assertEquals(
          runs.map((r) => r.kind),
          ["text", "enclosed", "text"],
          "one protected letter",
        );
        assertEquals(
          runs[1].units.join(""),
          value.normalize(form),
          "both sides",
        );
        assertEquals(runs.flatMap((r) => r.units).join(""), source, "source");
      }
      for (const value of ["『A」", "『xy』", "『A", "「「"]) {
        assert(
          !proofRuns(value, narrow, segmenter).some((r) =>
            r.kind === "enclosed"
          ),
          "other sequences",
        );
      }
    }
  }
});

Deno.test("rev.194 match nested pairs and preserve Japanese graphemes with trailing punctuation", () => {
  const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
  for (const narrow of [true, false]) {
    for (
      const value of [
        "『あ』",
        "「𠮷」",
        "「『か\u3099』」",
        "【〔〈1〉〕】",
        "『「（A）」』。",
        "「e\u0301」、",
        "〈ハ\u309a〉．",
      ]
    ) {
      const text = "前" + value + "　後";
      const runs = proofRuns(text, narrow, seg);
      assertEquals(
        runs.map((r) => r.kind),
        ["text", "enclosed", "text"],
        "keep the complete run",
      );
      assertEquals(runs[1].units.join(""), value, "one cluster and marks");
      assertEquals(runs.flatMap((r) => r.units).join(""), text, "exact text");
    }
    for (const value of ["『「が』」", "〔〔〕〕", "（ ）", "『「（a」）』"]) {
      assert(
        !proofRuns(value, narrow, seg).some((r) => r.kind === "enclosed"),
        "unmatched pair",
      );
    }
  }
});

Deno.test("rev.194 verify the saved proof PDF against the exact source without overwriting", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  try {
    const a = dir + "/source", b = dir + "/saved", face = "AdlaireSans-Regular";
    Deno.writeTextFileSync(a, "e\u0301  𠮷\r\nか\u3099");
    const result = await processProofPdf(a, b, face, 16);
    const original = Deno.readFileSync(b);
    const good = await checkProofPdf(a, b, face, 16);
    assertEquals(good.code, 0, "canonical bytes");
    assert(
      good.text.includes(result.originalHash) &&
        good.text.includes(result.documentHash) &&
        good.text.includes("PDF の受け渡し"),
      "both hashes",
    );
    const copy = original.slice();
    copy[copy.length - 8] ^= 1;
    Deno.writeFileSync(b, copy);
    const changed = await checkProofPdf(a, b, face, 16);
    assertEquals(changed.code, 1, "changed document");
    assert(
      changed.text.includes(await digest(copy)) &&
        changed.text.includes("不一致"),
      "stored hash",
    );
    assertEquals(Deno.readFileSync(b), copy, "preserve saved file");
    await expectProofFailure(
      () => checkProofPdf(a, a, face, 16),
      "distinct proof files",
    );
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("rev.194 report recovery binds the original byte views before asynchronous hashing", async () => {
  const dir = Deno.makeTempDirSync({ dir: "/tmp" });
  try {
    const a = dir + "/a", b = dir + "/b", doc = dir + "/doc";
    Deno.writeTextFileSync(a, "é\r\n");
    Deno.writeTextFileSync(b, "e\u0301\n");
    Deno.writeTextFileSync(doc, "document");
    const r = await proofReport(a, b, doc);
    const input = Deno.readFileSync(b),
      report = new TextEncoder().encode(r.text),
      document = Deno.readFileSync(doc);
    const pending = recoverProof(input, report, r.sha256, document);
    report.fill(0);
    input.fill(1);
    document.fill(2);
    assertEquals(await pending, Deno.readFileSync(a), "only the initial bytes");
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});
