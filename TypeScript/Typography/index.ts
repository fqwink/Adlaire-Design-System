import { assertReadable, contractBytes } from "../JavaScript/manifest.ts";
import { digest, type Face, readSources } from "./source.ts";
import { makeFont } from "./truetype.ts";
import { verifyFont } from "./readback.ts";

function verifyCopy(copy: Uint8Array, original: Uint8Array, face: Face) {
  verifyFont(copy, face);
  if (
    copy.length !== original.length || copy.some((v, i) => v !== original[i])
  ) {
    throw Error("Font bytes changed: " + face.family);
  }
}

export async function generateTrial(out: string) {
  assertReadable();
  if (!Deno.lstatSync(out).isDirectory || [...Deno.readDirSync(out)].length) {
    throw Error("Expected a new empty output directory");
  }
  const faces = await readSources();
  const candidates = faces.map((face) => {
    const bytes = makeFont(face);
    verifyCopy(makeFont(face), bytes, face);
    const filename = face.family.replaceAll(" ", "") + "-" + face.weight +
      ".ttf";
    return { face, filename, bytes };
  });
  for (const { filename, bytes } of candidates) {
    Deno.writeFileSync(out + "/" + filename, bytes, { createNew: true });
  }
  for (const { face, filename, bytes } of candidates) {
    const data = Deno.readFileSync(out + "/" + filename);
    verifyCopy(data, bytes, face);
    console.log(filename, data.length, await digest(data));
  }
  if ([...Deno.readDirSync(out)].length !== faces.length) {
    throw Error("Unexpected trial files");
  }
  assertReadable();
}

if (import.meta.main) {
  if (Deno.args.length !== 1 || Deno.args[0] !== await digest(contractBytes)) {
    throw Error(
      "Run sh Tools/check/generate.sh --typography with the inspected contract",
    );
  }
  await generateTrial("/out");
}
