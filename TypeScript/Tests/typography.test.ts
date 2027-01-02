import { assert, assertEquals, withGlobals } from "./assertions.ts";
import { contractBytes } from "../JavaScript/manifest.ts";
import {
  checkProofRtf,
  compareProofFiles,
  compareProofText,
  firstTextChange,
  generateTrial,
  proofDifferences,
  proofInputs,
  proofReport,
  proofRtf,
  proofRuns,
  readProofRtf,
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
  const copy = JSON.parse(
    restore017(
      restore018(
        restore019(restore020(restore021(restore022(restore023(text))))),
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
  const original023 = restore023(current).replace(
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
    24,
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
