/**
 * El CDN rechaza a ratos un paquete de más de 50 MB (403 «Package size exceeded»): lo que lo llena son las capturas de los
 * diagramas. Con color indexado se ven igual y pesan una fracción. Solo se escribe el que baja de peso.
 *
 *   deno task docs:png            encoge los que hagan falta
 */
import sharp from "npm:sharp@0.34.4";

/** La carpeta de los documentos. */
const DOCS = new URL("../../../docs/", import.meta.url).pathname;

/** El tipo de color de un PNG (byte 25 de su cabecera): 3 es indexado. */
export const isIndexed = (png: Uint8Array): boolean => png[25] === 3;

/** Todos los PNG de una carpeta. */
export async function* pngsOf(dir: string): AsyncGenerator<string> {
  for await (const entry of Deno.readDir(dir)) {
    const path = `${dir}/${entry.name}`.replaceAll("//", "/");
    if (entry.isDirectory) yield* pngsOf(path);
    else if (entry.name.endsWith(".png")) yield path;
  }
}

/** Encoge un PNG: devuelve los bytes que ahorra. */
async function shrink(path: string): Promise<number> {
  const before = await Deno.readFile(path);
  if (isIndexed(before)) return 0;
  const after = await sharp(before).png({ palette: true, quality: 92, effort: 5, compressionLevel: 9 }).toBuffer();
  if (after.length >= before.length) return 0;
  await Deno.writeFile(path, after);
  return before.length - after.length;
}

if (import.meta.main) {
  let saved = 0;
  let count = 0;
  for await (const path of pngsOf(DOCS)) {
    const bytes = await shrink(path);
    if (bytes) count++;
    saved += bytes;
  }
  console.log(`[docs:png] ${count} imagen(es), ${(saved / 1048576).toFixed(1)} MB menos`);
}
