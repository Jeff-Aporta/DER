/**
 * Guardian BLOQUEANTE de `exports-muertos`: en DER ningún export se queda sin consumidor.
 *
 * La regla: un export está justificado si **alguien lo importa** (otro fichero de DER o un repo
 * consumidor del árbol de repos). Si nadie lo importa:
 *  - pero se usa en su propio fichero → le sobra el `export` (lo quita el codemod);
 *  - y no lo usa nadie → es código muerto (lo borra el codemod).
 *
 * El detector `exports-muertos` (agents/scripts/auditoria/) es el que informa; esta prueba es la que
 * BLOQUEA: si queda un export sin consumidor, el gate se pone en rojo.
 *
 * El que lo arregla es el codemod `deno task codemod:exports -- --aplicar`
 * (`agents/scripts/codemods/codemod-exports-muertos.mjs`).
 */
import { assertEquals } from "@std/assert";
import { dirname } from "node:path";
import {
  detectar,
  existeDirectorio,
  raizDeConsumidores,
} from "../../agents/scripts/auditoria/detector-exports-muertos.ts";

const ROOT = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const TRANSVERSALES = dirname(ROOT);
const RAIZ_CONSUMIDORES = raizDeConsumidores(ROOT, TRANSVERSALES);

/** Sin el árbol de repos de los consumidores no se puede afirmar nada: la prueba se salta. */
const HAY_CONSUMIDORES = existeDirectorio(RAIZ_CONSUMIDORES);

Deno.test({
  name: "exports-muertos: ningún export se queda sin consumidor (bloqueante)",
  ignore: !HAY_CONSUMIDORES,
  fn: () => {
    const r = detectar({ raiz: ROOT, transversales: TRANSVERSALES });
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `exports sin consumidor (arregla con el codemod 'deno task codemod:exports -- --aplicar'):\n${
        lista.join("\n")
      }`,
    );
  },
});
