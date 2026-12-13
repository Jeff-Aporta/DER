/**
 * ESTRUCTURA DE LAS PRUEBAS DE PLUGINS: las pruebas viven ordenadas por plugin y ninguna carpeta queda con un solo
 * fichero.
 *
 * Esto es lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - En `tests/plugins/` no hay pruebas sueltas: cada fichero `.test.ts` está en la carpeta de su plugin (o en la de su
 *   dominio, si el plugin trae una sola prueba).
 * - Cada carpeta de `tests/plugins/` tiene al menos DOS ficheros: una carpeta con una sola prueba se agrupa.
 * - Los ficheros sueltos (helpers, fotos) no se cuentan como prueba, pero tampoco pueden quedarse sueltos en la raíz.
 */
import { assertEquals } from "@std/assert";

const RAIZ = new URL("../../", import.meta.url);

/** Los ficheros de una carpeta (los que no son directorios). */
async function ficherosDe(carpeta: URL): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(carpeta)) {
    if (!e.isDirectory) out.push(e.name);
  }
  return out.sort();
}

Deno.test("pruebas de plugins: ninguna prueba suelta en la raíz de tests/plugins", async () => {
  const sueltas = (await ficherosDe(new URL("tests/plugins/", RAIZ))).filter((f) => f.endsWith(".test.ts"));
  assertEquals(sueltas, []);
});

Deno.test("pruebas de plugins: cada carpeta tiene al menos dos ficheros", async () => {
  const cortas: string[] = [];
  for await (const e of Deno.readDir(new URL("tests/plugins/", RAIZ))) {
    if (!e.isDirectory) continue;
    const ficheros = await ficherosDe(new URL(`tests/plugins/${e.name}/`, RAIZ));
    if (ficheros.length < 2) cortas.push(`${e.name} (${ficheros.length})`);
  }
  assertEquals(cortas, []);
});
