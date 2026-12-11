/**
 * Plugin de disparadores (server): la herramienta TRANSVERSAL de DISPARADORES. Es el CABLEADO: las rutas, la acción de
 * permisos y el MCP. Toda la lógica vive en `fns/`.
 *
 * - Tanda: cada disparador mira su entidad de origen, se queda con lo NUEVO desde la última tanda y lo agrupa en una
 *   ventana (15 minutos por defecto). Sin nuevos no se entrega nada; con dos llegadas dentro de la ventana tampoco.
 * - Estado: el cursor de cada disparador vive en `sis_disparadores` (sobrevive a los reinicios).
 * - Acción: la del consumidor (una función) o la tool «lanzar-agente». DER no lanza nada: el adaptador lo inyecta el
 *   consumidor en `services.agente`, con sus tiempos, sus instrucciones y su modelo.
 * - Al resolver: el gancho `alResolver` del consumidor (p. ej. borrar el registro atendido).
 *
 * ```ts
 * const disparadores = createServer(disparadoresServer, { db, cfg: { disparadores: [...] }, services: { agente: miAdaptador } });
 * const tareas = declararTareas("deno", disparadores.tareas());
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { disparadoresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";
import { rutaEjecutarDisparadores, rutaEstadoDisparadores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/rutas.ts";
import { instalaDisparadores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/servidor.ts";
import { MCP_DISPARADORES, NOMBRE_DISPARADORES, PERMISO_EJECUTAR, ZDisparadoresConfig } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/ejecutar.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/estado.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/origen.ts";

/** JSON del server de disparadores: `disparadoresPlugin` + handlers + MCP. */
export const disparadoresServer: ServerPluginDef = Obj.insert(disparadoresPlugin, {
  mcp: MCP_DISPARADORES,
  acciones: [{ clave: PERMISO_EJECUTAR, grupo: NOMBRE_DISPARADORES, descripcion: "Ejecutar los disparadores (las tandas de registros nuevos)" }],
  cfg: ZDisparadoresConfig,
  irregularPaths: {
    ejecutarDisparadores: { handler: rutaEjecutarDisparadores },
    estadoDisparadores: { handler: rutaEstadoDisparadores },
  },
  setup(this: ServerPlugin) {
    instalaDisparadores.call(this);
  },
}) as ServerPluginDef;
