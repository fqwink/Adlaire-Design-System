import { assertReadable, contractBytes } from "../JavaScript/manifest.ts";
import { digest, type Face, mapSources, verifiedInputs } from "./source.ts";
import { makeFont } from "./truetype.ts";
import { verifyFont } from "./readback.ts";

function equalBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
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
