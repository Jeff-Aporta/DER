/**
 * Guardián BLOQUEANTE de `alias-rutas`: el ALIAS DE RUTA es el ESTÁNDAR en TODOS los plugins y en TODOS los ejemplos
 * del repo (md, skills, docs).
 *
 * - Ninguna ruta de un plugin repite su prefijo literal: se escribe con el token del espacio de nombres
 *   (`@plural/…`, `@singular/…`) o con un alias de ruta (`alias:` detrás del `path`).
 * - Ningún ejemplo del repo (un `.md`) muestra una ruta con el prefijo repetido y sin su token.
 *
 * El detector informa (no bloquea) en `deno task auditar`; esta prueba es la que BLOQUEA.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../tools/auditar-der/detector-alias-rutas.mjs";
import { cargarPlugins, escanearRepo, RAIZ } from "../../tools/auditar-der/lib.mjs";

Deno.test({
  name: "alias-rutas: ningún plugin repite el prefijo y ningún ejemplo del repo lo muestra sin token (bloqueante)",
  fn: async () => {
    const base = escanearRepo(RAIZ);
    const ctx = { ...base, cargados: await cargarPlugins(base) };
    const r = detectar(ctx);
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `el prefijo repetido se compacta con el token del espacio de nombres o con un alias de ruta:\n${
        lista.join("\n")
      }`,
    );
  },
});
