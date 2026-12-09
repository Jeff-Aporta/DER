/**
 * Guardián BLOQUEANTE de `cableado-plugin`: en el área migrada al catálogo de funciones (`04-datos`), el
 * `server.ts` y el `index.ts` de cada plugin son SOLO CABLEADO (el `PluginDef`/`ServerPluginDef`, los imports, los
 * re-exports y los handlers que llaman a `fns/`). No hay `mcp.ts` y no hay dos catálogos de funciones (`lu` y `fns`).
 *
 * El detector `cableado-plugin` (tools/auditar-der/) es el que informa; esta prueba es la que BLOQUEA.
 */
import { assertEquals } from "@std/assert";
import { AREAS, detectar } from "../../tools/auditar-der/detector-cableado-plugin.mjs";
import { descubrirPlugins, RAIZ } from "../../tools/auditar-der/lib.mjs";

Deno.test({
  name: "cableado-plugin: server.ts e index.ts sólo cablean (bloqueante)",
  fn: () => {
    const r = detectar({ raiz: RAIZ, plugins: descubrirPlugins(RAIZ), areas: AREAS });
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `lógica o constantes fuera del cableado (la lógica va en fns/, las constantes en schemas.ts):\n${
        lista.join("\n")
      }`,
    );
  },
});
