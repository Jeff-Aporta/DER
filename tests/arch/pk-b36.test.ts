/**
 * Guardián BLOQUEANTE de `pk-b36`: una pk NUMÉRICA que sale en una URL está prohibida. El id que viaja por la URL
 * debe ser `b36` (texto base 36 que genera el motor) o una clave de negocio de la entidad (texto, la pone la entidad:
 * el slug de la app, el id del usuario, la clave del rol…).
 *
 * Regla del autor (8-dic-2026): todo id susceptible de aparecer en una URL es `b36`; sólo los ids puramente internos
 * (tablas puente, logs, contadores que nunca salen) pueden quedarse en autoincrement base 10.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../agents/scripts/auditoria/detector-pk-b36.ts";
import { cargarPlugins, escanearRepo, RAIZ } from "../../agents/scripts/auditoria/lib.ts";

Deno.test({
  name: "pk-b36: ninguna pk numérica sale en una URL (bloqueante)",
  fn: async () => {
    const ctx = escanearRepo(RAIZ);
    const cargados = await cargarPlugins(ctx);
    const r = detectar({ raiz: RAIZ, cargados });
    const lista = r.hallazgos.map((h) => `${h.fichero} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `pk numérica expuesta en una URL (usa b36: texto base 36 que genera el motor):\n${lista.join("\n")}`,
    );
  },
});
