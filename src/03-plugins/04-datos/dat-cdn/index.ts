/**
 * Plugin `cdn`: servir carpetas del servidor por HTTP, para que otra app las importe por URL (controladores de cliente
 * o plugins de reuso) sin que el repo tenga que ser público.
 *
 * - Las carpetas se declaran en la CONFIGURACION (`cfg.carpetas`); el prefijo con el que se sirven sale de la regla del
 *   consumidor (`services.prefijo`: por defecto, la unión de las DOS ÚLTIMAS carpetas).
 * - Si dos carpetas dan el MISMO prefijo, el plugin NO se registra: es un error (dos carpetas con la misma ruta pública).
 * - Los archivos se sirven en `/cdn/<prefijo>/<ruta>` (el `{*ruta}` final es un comodín: lo que queda de la ruta).
 * - Nunca se listan directorios ni se sale de la carpeta: la ruta relativa se valida antes de leer.
 * - Cada respuesta lleva su tipo MIME, su ETag (hash del contenido) y su caché; con `If-None-Match` contesta 304.
 *
 * ```ts
 * const cdn = createServer(cdnServer, { db, cfg: { carpetas: [{ ruta: "dist/cdn/iswc-diagrams" }] }, services: { almacen: discoAlmacen("dist") } });
 * await router.seed();
 * // GET /api/cdn/iswc-diagrams/index.html
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ESPACIO_CDN } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/fns/cdn.ts";

/** JSON transversal del CDN: no tiene entidades (sirve archivos), sólo la ruta de lectura. */
export const cdnPlugin: PluginDef = {
  name: ESPACIO_CDN,
  singular: ESPACIO_CDN,
  plural: ESPACIO_CDN,
  irregularPaths: {
    archivo: {
      method: "GET",
      path: "@plural/{prefijo}/{*ruta}",
      security: "public",
      returns: "void",
      action: {
        /** La URL pública de un archivo del CDN (lo que se importa por URL desde otra app). */
        fn: function url(this: ClientPlugin, prefijo: string, ruta: string): string {
          const base = String(this.config?.baseUrl ?? "").replace(/\/+$/, "");
          return `${base}/${ESPACIO_CDN}/${encodeURIComponent(prefijo)}/${ruta.split("/").map(encodeURIComponent).join("/")}`;
        },
        nombre: "url",
      },
      variant: {
        /** Importa dinámicamente un módulo del CDN por URL (Deno): `await cdn.importar("mi-app", "mod.ts")`. */
        importar(this: ClientPlugin, prefijo: string, ruta: string): Promise<unknown> {
          return import(this["url"](prefijo, ruta));
        },
      },
    },
  },
};
