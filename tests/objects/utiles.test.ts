/** Las utilidades que se escriben UNA vez en DER: comparar firmas, leer un objeto JSON, limpiar una query y el coseno. */
import { assert, assertEquals } from "@std/assert";
import { cleanQuery, cosine, objectOf, sameSignature } from "@Jeff-Aporta/DER/src/00-common/utiles.ts";

const raiz = new URL("../../src/", import.meta.url);

/** Los `.ts` de una carpeta (sin el núcleo del navegador, que es generado). */
function fuentes(dir: URL): URL[] {
  return [...Deno.readDirSync(dir)].flatMap((e) => {
    const u = new URL(`${e.name}${e.isDirectory ? "/" : ""}`, dir);
    return e.isDirectory ? fuentes(u) : e.name.endsWith(".ts") ? [u] : [];
  });
}

Deno.test("sameSignature: acepta la válida; rechaza la alterada, la corta y la vacía", () => {
  const firma = "a1b2c3d4e5f6";
  assert(sameSignature(firma, "a1b2c3d4e5f6"));
  for (const mala of ["a1b2c3d4e5f7", "b1b2c3d4e5f6", "a1b2c3d4e5f", "a1b2c3d4e5f60", ""]) assert(!sameSignature(firma, mala), `aceptó «${mala}»`);
});

Deno.test("sameSignature: recorre la firma entera, esté donde esté la diferencia", () => {
  let leidos = 0;
  const espia = (texto: string): string => ({ length: texto.length, charCodeAt: (i: number) => (leidos++, texto.charCodeAt(i)) }) as unknown as string;
  sameSignature(espia("xbcdef"), "abcdef");
  assertEquals(leidos, 6, "no corta en la primera diferencia: el tiempo no dice dónde está");
});

Deno.test("objectOf: el objeto, o uno vacío si no lo es", () => {
  assertEquals(objectOf({ a: 1 }), { a: 1 });
  for (const v of [null, undefined, "x", 3, [1]]) assertEquals(objectOf(v), {});
});

Deno.test("cleanQuery: quita lo vacío, pasa a texto y no confunde el 0 ni el false", () => {
  assertEquals(cleanQuery({ a: 1, b: "", c: null, d: undefined, e: false, f: 0 }), { a: "1", e: "false", f: "0" });
  assertEquals(cleanQuery({ a: undefined }), undefined);
  assertEquals(cleanQuery(undefined), undefined);
});

Deno.test("cosine: igual 1, opuesto -1, y 0 si falta alguno o miden distinto", () => {
  assertEquals(cosine([3, 4], [3, 4]), 1);
  assertEquals(cosine([1, 0], [-1, 0]), -1);
  for (const [a, b] of [[[], []], [[1], [1, 2]], [[1, 2], [1]], [[0, 0], [1, 1]]] as [number[], number[]][]) assertEquals(cosine(a, b), 0);
});

Deno.test("arch: nadie vuelve a escribir estas utilidades fuera de 00-common/utiles.ts", () => {
  const copias = [/\|= \w+\.charCodeAt\(\w+\) \^ \w+\.charCodeAt/, /Object\.entries\(q\)\.filter\(\(\[, v\]\) => v !== undefined && v !== null/, /na \+= .*\n?.*nb \+= /];
  const malas = fuentes(raiz).filter((u) => !u.pathname.endsWith("/00-common/utiles.ts")).filter((u) => copias.some((c) => c.test(Deno.readTextFileSync(u))));
  assertEquals(malas.map((u) => u.pathname.split("/src/")[1]), []);
});
