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
import { exposed, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/fns.ts";

/** JSON transversal de penalizaciones: una entidad de solo lectura. */
export const penalizacionesPlugin: PluginDef = {
  name: "penalizaciones",
  singular: "penalizacion",
  plural: "penalizaciones",
  entities: {
    penalizaciones: {
      name: "@name.penalizacion",
      singular: "@singular",
      plural: "@plural",
      table: "ops_penalizaciones",
      exposed,
      administrable: false,
      security,
      schema: {
        columns: {
          id: { type: "string", pk, length: 200 },
          intentos: { type: "json", nonNullable },
          fhmod: { type: "datetime" },
        },
      },
    },
  },
};
