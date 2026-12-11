/**
 * Guardián BLOQUEANTE de `estructura-plugin`: la carpeta de un plugin de DER sólo puede tener
 * `index.ts` (el JSON transversal y su alias) · `schemas.ts` (los tipos, el Zod y las constantes) ·
 * `fns.ts` (el catálogo de funciones; o `fns/` si crece, SIN barrel `index.ts` e imports directos a cada
 * archivo) · `server.ts` (el cableado y el MCP del plugin) · `client.ts`.
 *
 * Y el catálogo tiene UNA sola forma: `fns.ts` O `fns/`, nunca los dos (si hay carpeta, todo dentro de ella).
 *
 * El detector `estructura-plugin` (tools/auditar-der/) es el que informa; esta prueba es la que
 * BLOQUEA: si un plugin trae un fichero o una carpeta de más, o las dos formas del catálogo, el gate se pone en rojo.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../tools/auditar-der/detector-estructura-plugin.mjs";
import { descubrirPlugins, RAIZ } from "../../tools/auditar-der/lib.mjs";

Deno.test({
  name: "estructura-plugin: la carpeta de cada plugin sólo tiene los ficheros homologados (bloqueante)",
  fn: () => {
    const r = detectar({ raiz: RAIZ, plugins: descubrirPlugins(RAIZ) });
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `estructura fuera de la homologación (deja el fichero dentro de index.ts, schemas.ts, fns.ts, fns/ o server.ts):\n${
        lista.join("\n")
      }`,
    );
  },
});
