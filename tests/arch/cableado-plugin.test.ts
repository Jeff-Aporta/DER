/**
 * Guardián BLOQUEANTE de `cableado-plugin`: el `server.ts` y el `index.ts` de cada plugin de DER son SOLO cableado
 * (imports, re-exports, el `PluginDef`/`ServerPluginDef` y los handlers que llaman al catálogo de funciones).
 * Cero funciones con lógica y cero `const` de valor: la lógica va en `fns.ts`/`fns/` y las constantes en `schemas.ts`.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../agents/scripts/auditoria/detector-cableado-plugin.ts";
import { escanearRepo, RAIZ } from "../../agents/scripts/auditoria/lib.ts";

Deno.test({
  name: "cableado-plugin: ningún server.ts ni index.ts declara funciones ni constantes de valor (bloqueante)",
  fn: () => {
    const r = detectar(escanearRepo(RAIZ));
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `el cableado de un plugin no lleva lógica (la lógica va en fns.ts/fns/, las constantes en schemas.ts):\n${
        lista.join("\n")
      }`,
    );
  },
});
