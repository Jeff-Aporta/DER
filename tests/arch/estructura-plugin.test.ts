/**
 * Guardián BLOQUEANTE de `estructura-plugin`: la carpeta de un plugin de DER sólo puede tener
 * `index.ts` (el JSON transversal y su alias) · `schemas.ts` (los tipos, el Zod y las constantes) ·
 * `fns.ts` (el catálogo de funciones; o `fns/` si crece, con `fns/index.ts` como entrada) ·
 * `server.ts` (el cableado y el MCP del plugin) · `client.ts`.
 *
 * Y además: NO hay un fichero suelto junto a su carpeta (`fns.ts` junto a `fns/`): la lógica se consolida
 * dentro de la carpeta y el fichero suelto desaparece (autor, 11-dic-2026).
 *
 * El detector `estructura-plugin` (agents/scripts/auditoria/) es el que informa; esta prueba es la que
 * BLOQUEA: si un plugin trae un fichero o una carpeta de más, el gate se pone en rojo.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../agents/scripts/auditoria/detector-estructura-plugin.ts";
import { descubrirPlugins, RAIZ } from "../../agents/scripts/auditoria/lib.ts";

Deno.test({
  name: "estructura-plugin: la carpeta de cada plugin sólo tiene los ficheros homologados (bloqueante)",
  fn: () => {
    const r = detectar({ raiz: RAIZ, plugins: descubrirPlugins(RAIZ) });
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `estructura fuera de la homologación (deja el fichero dentro de index.ts, schemas.ts, fns.ts, fns/ o server.ts; y suelta ningún fichero junto a su carpeta):\n${
        lista.join("\n")
      }`,
    );
  },
});
