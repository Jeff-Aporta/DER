/**
 * Plugin de calificaciones: el JSON TRANSVERSAL. Toda entidad puede ser calificada con un entero de -10 a 10.
 *
 *   calificaciones_calificaciones (tdespacio, iref, iusuario, valor)
 *
 * La PK es (tdespacio, iref, iusuario): una calificación por usuario y entidad. No hay borrado: quien califica
 * puede cambiar de opinión (hasta poner 0, que es neutro) pero el registro no se borra.
 *
 * Aquí NO hay lógica: el JSON, los contratos (`schemas.ts`) y las operaciones (`fns/logic.ts`). El server lo reusa tal cual
 * con sus particularidades inyectadas (`server.ts`).
 *
 * ```ts
 * const calificaciones = createClient(ratingsPlugin, { baseUrl: "/api", headers: auth.headers });
 * await calificaciones.calificar({ tdespacio: "tks", iref: "42", valor: 8 });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */
import { administrable, exposed, listar, nonNullable, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRatingValue } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { COLUMNAS_VOTO } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { ZCalificar } from "./schemas.ts";
import type { Rating, CalificarInput } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/logic.ts";

/** JSON transversal de calificaciones: la entidad `calificaciones` (CRUD) y el path `calificar`. */
export const ratingsPlugin: PluginDef = {
  name: "calificaciones",
  description: "Calificaciones de -10 a 10 que cualquier entidad puede recibir, una por usuario; se puede cambiar de opinión pero nunca borrar.",
  singular: "calificacion",
  plural: "calificaciones",
  entities: {
    calificaciones: {
      description: "Calificación de un usuario sobre una entidad referenciada, un entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro.",
      name: "@name.calificacion",
      singular: "@singular",
      plural: "@plural",
      table: "com_calificaciones",
      exposed,
      administrable,
      security,
      schema: {
        description: "Una fila por usuario y entidad calificada (PK espacio, referencia y usuario); no admite borrado.",
        columns: {
          ...COLUMNAS_VOTO,
          valor: { type: "int", nonNullable, zod: ZRatingValue, listar, description: "Calificación entera de -10 (lo peor) a 10 (lo mejor); 0 es neutro y equivale a no calificado." },
        },
      },
      paths: {
        calificar: {
          description: "Califica o recalifica la entidad indicada con la sesión como autora; fuera de rango responde 400.",
          method: "POST",
          path: "calificar",
          prefix: "plural",
          zod: ZCalificar,
          returns: "json",
          action: {
            /** `POST calificaciones/calificar`: califica (o recalifica) la entidad de la sesión. */
            fn: function calificar(this: ClientPlugin, input: CalificarInput): Promise<Rating> {
              return this.call<Rating>("calificar", input);
            },
          },
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ratingsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificacionesPlugin = ratingsPlugin;
