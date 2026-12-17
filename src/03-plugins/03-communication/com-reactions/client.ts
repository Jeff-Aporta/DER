/**
 * Plugin de reacciones: el JSON TRANSVERSAL. TODA entidad puede recibir reacciones (publicaciones, comentarios,
 * tiquetes, mensajes…), con el CATÁLOGO de tipos que declara cada app (el código y su emoji) y la política de cuántas
 * reacciones admite cada persona (una: Facebook; varias: Teams).
 *
 *   com_reacciones (tdespacio, iref, iusuario, reaccion)
 *
 * La PK es (tdespacio, iref, iusuario, reaccion): una fila por persona y tipo sobre la entidad. De ahí salen los
 * conteos por tipo, quién reaccionó y las reacciones de cada persona.
 *
 * ```ts
 * const reacciones = createClient(reactionsPlugin, { baseUrl: "/api", headers: auth.headers });
 * await reacciones.reaccionar({ tdespacio: "tks", iref: "42", reaccion: "like" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { administrable, exposed, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_REACCION } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { ZRemoveReaction, ZReaccionar } from "./schemas.ts";
import type { CatalogoVisto, PaginaVotantes, ReaccionarInput, ReactionsSummary, ReactionResult } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/reactions.ts";

/** JSON transversal de reacciones: la entidad `reacciones` (CRUD) y los paths `reaccionar`, `cambiar`, `quitar`, `resumen`, `votantes` y `catalogo`. */
export const reactionsPlugin: PluginDef = {
  name: "reacciones",
  description: "Reacciones con emoji sobre cualquier entidad, con el catálogo de tipos de cada app y la política de cuántas admite cada persona.",
  singular: "reaccion",
  plural: "reacciones",
  entities: {
    reacciones: {
      description: "Reacción de un usuario sobre una entidad referenciada, de un tipo del catálogo de la app; una persona puede dejar una o varias según la configuración.",
      name: "@name.reaccion",
      singular: "@singular",
      plural: "@plural",
      table: "com_reacciones",
      exposed,
      administrable,
      security,
      schema: {
        description: "Una fila por usuario, entidad y tipo de reacción (PK espacio, referencia, usuario y reacción); de ahí salen los conteos y los votantes.",
        columns: {
          ...COLUMNAS_REACCION,
        },
      },
      paths: {
        reaccionar: {
          description: "Conmuta la reacción de la sesión sobre la entidad: si ya la tenía la quita, si no la pone (y con una sola permitida reemplaza la anterior).",
          method: "POST",
          path: "reaccionar",
          prefix: "plural",
          zod: ZReaccionar,
          returns: "json",
          action: {
            /** `POST reacciones/reaccionar`: conmuta la reacción de la sesión (si la tenía, la quita). */
            fn: function reaccionar(this: ClientPlugin, input: ReaccionarInput): Promise<ReactionResult> {
              return this.call<ReactionResult>("reaccionar", input);
            },
          },
        },
        cambiar: {
          description: "Deja la reacción de la sesión sobre la entidad exactamente en el tipo que se pide, sin conmutar.",
          method: "POST",
          path: "cambiar",
          prefix: "plural",
          zod: ZReaccionar,
          returns: "json",
          action: {
            /** `POST reacciones/cambiar`: la reacción de la sesión sobre la entidad es exactamente la que se pide. */
            fn: function cambiar(this: ClientPlugin, input: ReaccionarInput): Promise<ReactionResult> {
              return this.call<ReactionResult>("cambiar", input);
            },
          },
        },
        quitar: {
          description: "Retira la reacción de la sesión sobre la entidad: la de un tipo concreto o todas si no se indica.",
          method: "POST",
          path: "quitar",
          prefix: "plural",
          zod: ZRemoveReaction,
          returns: "json",
          action: {
            /** `POST reacciones/quitar`: retira la reacción de la sesión (la de un tipo o todas). */
            fn: function quitar(this: ClientPlugin, tdespacio: string, iref: string, reaccion: string | null = null): Promise<ReactionResult> {
              return this.call<ReactionResult>("quitar", { tdespacio, iref, ...(reaccion ? { reaccion } : {}) });
            },
          },
        },
        resumen: {
          description: "Devuelve el resumen de reacciones de varias entidades de un mismo espacio, con las de la sesión en `mias`.",
          method: "GET",
          path: "resumen",
          prefix: "plural",
          returns: "json",
          action: {
            /** `GET reacciones/resumen?tdespacio=&irefs=a,b`: resumen de varias entidades (las de la sesión en `mias`). */
            fn: function resumen(this: ClientPlugin, tdespacio: string, irefs: string[]): Promise<Record<string, ReactionsSummary>> {
              return this.call<Record<string, ReactionsSummary>>("resumen", { tdespacio, irefs: irefs.join(",") });
            },
          },
        },
        votantes: {
          description: "Lista paginada de quién reaccionó a una entidad, opcionalmente filtrada por tipo de reacción.",
          method: "GET",
          path: "votantes",
          prefix: "plural",
          returns: "json",
          action: {
            /** `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=`: quién reaccionó (no anónimo). */
            fn: function votantes(this: ClientPlugin, tdespacio: string, iref: string, reaccion: string | null = null, page = 1, pageSize = 20): Promise<PaginaVotantes> {
              return this.call<PaginaVotantes>("votantes", { tdespacio, iref, ...(reaccion ? { reaccion } : {}), page, pageSize });
            },
          },
        },
        catalogo: {
          description: "Devuelve los tipos de reacción de la app y cuántas reacciones admite cada persona.",
          method: "GET",
          path: "catalogo",
          prefix: "plural",
          returns: "json",
          action: {
            /** `GET reacciones/catalogo?iapp=`: los tipos de reacción de la app y cuántas admite cada persona. */
            fn: function catalogo(this: ClientPlugin, iapp: string | null = null): Promise<CatalogoVisto> {
              return this.call<CatalogoVisto>("catalogo", iapp ? { iapp } : undefined);
            },
          },
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `reactionsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reaccionesPlugin = reactionsPlugin;
