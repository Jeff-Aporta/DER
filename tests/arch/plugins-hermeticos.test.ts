/**
 * Guardián BLOQUEANTE de la HERMETICIDAD de los plugins: cada plugin de `src/03-plugins/<grupo>/<plugin>/` es
 * autocontenido y se puede copiar a un repo aparte sin tocar nada de fuera.
 *
 * - **Internos privados**: dentro de la carpeta de un plugin, todo lo que no sea su ENTRADA PÚBLICA (`index.ts` y
 *   `client.ts`) es interno (`fns/`, `schemas.ts`, `server.ts`): nadie fuera de la carpeta lo importa (ni otro
 *   plugin, ni una prueba, ni una herramienta).
 * - **Imports relativos**: un plugin importa SUS PROPIOS ficheros con rutas relativas (si no, la carpeta no se copia
 *   tal cual a otro repo).
 * - **El núcleo no conoce plugins**: `src/00-common`, `src/01-objects` y `src/02-controllers` no importan nada de
 *   `src/03-plugins` ni nombran (en código) las tablas ni las carpetas de un plugin concreto: lo que el núcleo
 *   necesita de un plugin lo lee de su `def` (el registro).
 *
 * El detector `hermeticidad-plugins` (agents/scripts/auditoria/) es el que informa; esta prueba es la que BLOQUEA: si un
 * plugin se acopla a otro, o el núcleo se acopla a un plugin, el gate se pone en rojo.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../agents/scripts/auditoria/detector-hermeticidad-plugins.ts";
import { descubrirPlugins, RAIZ } from "../../agents/scripts/auditoria/lib.ts";

Deno.test({
  name: "plugins-hermeticos: cada plugin es autocontenido (el núcleo no conoce plugins y nadie entra en sus internos) (bloqueante)",
  fn: () => {
    const r = detectar({ raiz: RAIZ, plugins: descubrirPlugins(RAIZ) });
    const lista = r.hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
    assertEquals(
      lista,
      [],
      `plugins no herméticos (de un plugin, sólo su entrada pública; dentro de la carpeta, imports relativos; el núcleo, sin conocer plugins):\n${
        lista.join("\n")
      }`,
    );
  },
});
