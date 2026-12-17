/**
 * Plugin de penalizaciones: el JSON TRANSVERSAL. Una tabla con un id y los últimos intentos fallidos en JSON:
 *
 *   penalizaciones (id, intentos, fhmod)     id = `<ambito>:ip:<ip>` | `<ambito>:global`
 *
 * Solo lectura por API; la lógica vive en `fns.ts` (qué vector decide y cuántos minutos tocan) y el server la cablea
 * (`verificar`, `fallo`, `acierto`), que es lo que usa quien protege algo.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md
 */
import { exposed, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

export * from "./schemas.ts";
export * from "./fns.ts";

/** JSON transversal de penalizaciones: una entidad de solo lectura. */
export const penaltiesPlugin: PluginDef = {
  name: "penalizaciones",
  description: "Frena la fuerza bruta: cuenta los intentos fallidos por IP y en total, y hace esperar cada vez más a quien sigue fallando. Solo lectura por API; la lógica se usa desde el server con `verificar`, `fallo` y `acierto`.",
  singular: "penalizacion",
  plural: "penalizaciones",
  entities: {
    penalizaciones: {
      name: "@name.penalizacion",
      description: "Un vector de intentos fallidos: el de una IP (`<ambito>:ip:<ip>`) o el global de un ámbito (`<ambito>:global`).",
      singular: "@singular",
      plural: "@plural",
      table: "ops_penalizaciones",
      exposed,
      administrable: false,
      security,
      schema: {
        description: "Una fila por vector, con los últimos intentos fallidos guardados como lista JSON de marcas de tiempo.",
        columns: {
          id: { type: "string", pk, length: 200, description: "Id del vector: `<ambito>:ip:<ip>` para una dirección o `<ambito>:global` para todas las IP del ámbito." },
          intentos: { type: "json", nonNullable, description: "Lista JSON de los instantes (en milisegundos) de los últimos intentos fallidos; la escala de minutos decide cuánto penaliza cada uno." },
          fhmod: { type: "datetime", description: "Fecha y hora de la última modificación del vector, o sea del último intento registrado." },
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `penaltiesPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const penalizacionesPlugin = penaltiesPlugin;
