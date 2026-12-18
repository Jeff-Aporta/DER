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

const ROOT = new URL("../../..", import.meta.url);

/** Los ficheros de una carpeta (los que no son directorios). */
async function filesOf(folder: URL): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(folder)) {
    if (!e.isDirectory) out.push(e.name);
  }
  return out.sort();
}

/** Los ficheros de una carpeta y de sus subcarpetas (las carpetas de pruebas se agrupan por tema). */
async function filesOfTree(folder: URL): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(folder)) {
    if (e.isDirectory) out.push(...await filesOfTree(new URL(`${e.name}/`, folder)));
    else out.push(e.name);
  }
  return out.sort();
}

Deno.test("pruebas de plugins: ninguna prueba suelta en la raíz de tests/plugins", async () => {
  const sueltas = (await filesOf(new URL("tests/plugins/", ROOT))).filter((f) => f.endsWith(".test.ts"));
  assertEquals(sueltas, []);
});

Deno.test("pruebas de plugins: cada carpeta tiene al menos dos ficheros", async () => {
  const cortas: string[] = [];
  for await (const e of Deno.readDir(new URL("tests/plugins/", ROOT))) {
    if (!e.isDirectory) continue;
    const files = await filesOfTree(new URL(`tests/plugins/${e.name}/`, ROOT));
    if (files.length < 2) cortas.push(`${e.name} (${files.length})`);
  }
  assertEquals(cortas, []);
});
