/**
 * Plugin de disparadores: el JSON TRANSVERSAL de la herramienta de DISPARADORES.
 *
 * Un disparador mira una entidad (cualquiera: la de errores, la de tiquetes, la que sea), se queda con lo que llega
 * NUEVO desde la última tanda y lo agrupa en una ventana (15 minutos por defecto) para entregarlo a una acción. El
 * estado (hasta dónde se atendió) vive en la tabla del plugin: sobrevive a los reinicios.
 *
 *   sis_disparadores  (nombre, entidad, ultimo_id, ultima_fecha, ultima_entrega, entregas, fhcre)
 *
 * DER sólo DEFINE: el modelo, el contrato y los helpers. Lanzar el agente es un ADAPTADOR que inyecta el consumidor
 * (`services.agente`), con sus tiempos, sus instrucciones y su modelo: aquí no hay ningún modelo ni comando por defecto.
 *
 * ```ts
 * const disparadores = createClient(disparadoresPlugin, { baseUrl: "/api", headers: auth.headers });
 * await disparadores.ejecutarDisparadores();      // { resultados: [...] }
 * await disparadores.estadoDisparadores();         // el cursor de cada uno
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import { listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { CursorDisparador, ResultadoDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { NOMBRE_DISPARADORES, PERMISO_EJECUTAR, PLURAL_DISPARADORES, SINGULAR_DISPARADOR, TABLA_SIS_DISPARADORES } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/agente.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/tanda.ts";

/** JSON transversal de los disparadores: el estado (el cursor) y las rutas que los ejecutan. */
export const disparadoresPlugin: PluginDef = {
  name: NOMBRE_DISPARADORES,
  singular: SINGULAR_DISPARADOR,
  plural: PLURAL_DISPARADORES,
  entities: {
    disparadores: {
      name: "@name.disparador",
      singular: "@singular",
      plural: "@plural",
      table: TABLA_SIS_DISPARADORES,
      ...BASE_OCULTA,
      schema: {
        columns: {
          nombre: { type: "string", pk, length: 120, listar },
          entidad: { type: "string", length: 120, nonNullable, listar },
          ultimo_id: { type: "string", length: 120 },
          ultima_fecha: { type: "datetime" },
          ultima_entrega: { type: "datetime" },
          entregas: { type: "int", nonNullable, default: 0, listar },
          fhcre: { type: "datetime", nonNullable },
        },
      },
    },
  },
  irregularPaths: {
    ejecutarDisparadores: {
      method: "POST",
      path: "disparadores/ejecutar",
      security: { action: PERMISO_EJECUTAR },
      returns: "json",
      ops: {
        /** `POST disparadores/ejecutar`: ejecuta los disparadores (lo nuevo, agrupado por ventana). */
        ejecutarDisparadores(this: ClientPlugin): Promise<{ resultados: ResultadoDisparador[] }> {
          return this.call<{ resultados: ResultadoDisparador[] }>("ejecutarDisparadores");
        },
      },
    },
    estadoDisparadores: {
      method: "GET",
      path: "disparadores/estado",
      security: { action: PERMISO_EJECUTAR },
      returns: "json",
      ops: {
        /** `GET disparadores/estado`: el cursor de cada disparador (hasta dónde se atendió). */
        estadoDisparadores(this: ClientPlugin): Promise<CursorDisparador[]> {
          return this.call<CursorDisparador[]>("estadoDisparadores");
        },
      },
    },
  },
};
