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
 * const disparadores = createClient(triggersPlugin, { baseUrl: "/api", headers: auth.headers });
 * await disparadores.ejecutarDisparadores();      // { resultados: [...] }
 * await disparadores.estadoDisparadores();         // el cursor de cada uno
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import { listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { CursorDisparador, ResultadoDisparador } from "./schemas.ts";
import { PERMISO_EJECUTAR } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/index.ts";

/** JSON transversal de los disparadores: el estado (el cursor) y las rutas que los ejecutan. */
export const triggersPlugin: PluginDef = {
  name: "disparadores",
  description: "Disparadores que vigilan una entidad, toman lo que llegó nuevo desde la última tanda y lo agrupan en una ventana de tiempo para entregarlo a una acción. El estado sobrevive a los reinicios.",
  groups: {
    estado: { name: "Estado", description: "El cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo." },
    ejecucion: { name: "Ejecución", description: "Rutas que ejecutan los disparadores y consultan su estado." },
  },
  singular: "disparador",
  plural: "disparadores",
  entities: {
    disparadores: {
      name: "@name.disparador",
      singular: "@singular",
      plural: "@plural",
      table: "sis_disparadores",
      description: "El cursor de un disparador: la entidad que vigila y hasta dónde atendió.",
      groups: ["estado"],
      ...BASE_OCULTA,
      schema: {
        description: "Tabla de cursores: una fila por disparador, con lo último atendido, la última entrega y el conteo de entregas.",
        columns: {
          nombre: { type: "string", pk, length: 120, listar, description: "Nombre único del disparador." },
          entidad: { type: "string", length: 120, nonNullable, listar, description: "Entidad (su plural) que vigila el disparador." },
          ultimo_id: { type: "string", length: 120, description: "Id del último registro atendido: lo que llegue después es lo nuevo." },
          ultima_fecha: { type: "datetime", description: "Fecha de creación del último registro atendido." },
          ultima_entrega: { type: "datetime", description: "Cuándo se hizo la última entrega; de aquí se mide la ventana de la siguiente." },
          entregas: { type: "int", nonNullable, default: 0, listar, description: "Cuántas entregas ha hecho el disparador (empieza en 0)." },
          fhcre: { type: "datetime", nonNullable, description: "Fecha y hora en que se armó el disparador; la ventana se mide desde aquí si aún no hay entregas." },
        },
      },
    },
  },
  irregularPaths: {
    ejecutarDisparadores: {
      method: "POST",
      path: "@disparadores#plural/ejecutar",
      description: "Ejecuta los disparadores: toma lo nuevo de cada entidad, lo agrupa por ventana y lo entrega a la acción. Devuelve el resultado de cada uno.",
      security: { action: PERMISO_EJECUTAR },
      returns: "json",
      action: {
        /** `POST disparadores/ejecutar`: ejecuta los disparadores (lo nuevo, agrupado por ventana). */
        fn: function ejecutarDisparadores(this: ClientPlugin): Promise<{ resultados: ResultadoDisparador[] }> {
          return this.call<{ resultados: ResultadoDisparador[] }>("ejecutarDisparadores");
        },
      },
    },
    estadoDisparadores: {
      method: "GET",
      path: "@disparadores#plural/estado",
      description: "Devuelve el cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo.",
      security: { action: PERMISO_EJECUTAR },
      returns: "json",
      action: {
        /** `GET disparadores/estado`: el cursor de cada disparador (hasta dónde se atendió). */
        fn: function estadoDisparadores(this: ClientPlugin): Promise<CursorDisparador[]> {
          return this.call<CursorDisparador[]>("estadoDisparadores");
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `triggersPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const disparadoresPlugin = triggersPlugin;
