import { assertReadable, contractBytes } from "../JavaScript/manifest.ts";
import { digest, type Face, mapSources, verifiedInputs } from "./source.ts";
import { makeFont } from "./truetype.ts";
import { verifyFont } from "./readback.ts";

// The original ledger is never normalized in place. Use the same corpus in
// the editor, the RTF proof and the host application readback tests.
export function proofInputs(ledger: string) {
  return {
    ledger,
    decomposed: ledger.normalize("NFD"),
    spaces: "  A　　B  C　 ",
    lf: "が\n\nか\u3099\n",
    crlf: "a\r\nb\r\n\r\n",
    tabs: "\tAV\t\tTo\t",
    supplementary: "𠮷髙𠮟😀",
    marks: "\u0301\u0301q\u0301あ\u3099e\u0301\u0301\u309a",
  };
}

// Report scalar offsets, not UTF-16 indices. Canonically equivalent text
// is still a change for RTF, PDF extraction and the saved document.
export function firstTextChange(original: string, actual: string) {
  const left = original[Symbol.iterator](), right = actual[Symbol.iterator]();
  for (let offset = 0;; offset++) {
    const a = left.next(), b = right.next();
    if (a.value !== b.value) {
      return {
        offset,
        expected: a.value?.codePointAt(0) ?? null,
        received: b.value?.codePointAt(0) ?? null,
      };
    }
    if (a.done) return null;
  }
}

// RTF proof only. Keep every UTF-16 unit explicit, including spaces and
// combining marks that AppKit may compose when exporting attributed text.
export function proofRtf(text: string, postScriptName: string, points: number) {
  if (
    !/^Adlaire(?:(?:Sans|Round|Serif|Mono)-Regular|Display-ExtraBold)$/.test(
      postScriptName,
    ) ||
    ![12, 14, 16, 24, 48].includes(points)
  ) throw Error("Invalid proof font or size");
  let body = "";
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    body += "\\u" + (unit >= 32768 ? unit - 65536 : unit) + " ";
  }
  return "{\\rtf1\\ansi\\uc0{\\fonttbl{\\f0\\fnil " + postScriptName +
    ";}}\\f0\\fs" + points * 2 + " " + body + "}";
}

function equalBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function verifyCopy(copy: Uint8Array, original: Uint8Array, face: Face) {
  verifyFont(copy, face);
  if (!equalBytes(copy, original)) {
    throw Error("Font bytes changed: " + face.family);
  }
}

export async function generateTrial(out: string) {
  assertReadable();
  if (!Deno.lstatSync(out).isDirectory || [...Deno.readDirSync(out)].length) {
    throw Error("Expected a new empty output directory");
  }
  // The caller only promotes the pending directory after all five pass.
  // Keep only the current face’s contours during generation and readback.
  const candidates = await mapSources((face) => {
    const filename = face.family.replaceAll(" ", "") + "-" + face.weight +
      ".ttf";
    const bytes = makeFont(face);
    verifyCopy(makeFont(face), bytes, face);
    const path = out + "/" + filename;
    Deno.writeFileSync(path, bytes, { createNew: true });
    verifyCopy(Deno.readFileSync(path), bytes, face);
    return { filename, bytes };
  });
  const hashes = await Promise.all(
    candidates.map(({ bytes }) => digest(bytes)),
  );
  const { trialFonts } = JSON.parse(new TextDecoder().decode(contractBytes))
    .assetInventory.typography;
  if (
    !Array.isArray(trialFonts) || trialFonts.length !== candidates.length ||
    candidates.some(({ filename, bytes }, i) =>
      trialFonts[i]?.filename !== filename ||
      trialFonts[i].bytes !== bytes.length ||
      trialFonts[i].sha256 !== hashes[i]
    )
  ) throw Error("Trial fonts differ from the approved inventory");
  await verifiedInputs();
  // Catch changes to an earlier file while the remaining faces were built.
  for (const { filename, bytes } of candidates) {
    const path = out + "/" + filename;
    if (
      !Deno.lstatSync(path).isFile ||
      !equalBytes(Deno.readFileSync(path), bytes)
    ) {
      throw Error("Font bytes changed: " + filename);
    }
  }
  if ([...Deno.readDirSync(out)].length !== candidates.length) {
    throw Error("Unexpected trial files");
  }
  assertReadable();
  for (const [i, { filename, bytes }] of candidates.entries()) {
    console.log(filename, bytes.length, hashes[i]);
  }
}

if (import.meta.main) {
  if (Deno.args.length !== 1 || Deno.args[0] !== await digest(contractBytes)) {
    throw Error(
      "Run sh Tools/check/generate.sh --typography with the inspected contract",
    );
  }
  await generateTrial("/out");
}
