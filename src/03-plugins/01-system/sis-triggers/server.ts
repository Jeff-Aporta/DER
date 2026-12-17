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
 * const disparadores = createServer(triggersServer, { db, cfg: { disparadores: [...] }, services: { agente: miAdaptador } });
 * const tareas = declararTareas("deno", disparadores.tareas());
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { triggersPlugin } from "./client.ts";
import { rutaEjecutarDisparadores, rutaEstadoDisparadores } from "./fns/routes.ts";
import { instalaDisparadores } from "./fns/server.ts";
import { MCP_DISPARADORES, PERMISO_EJECUTAR, ZDisparadoresConfig } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/execute.ts";
export * from "./fns/state.ts";
export * from "./fns/origin.ts";

/** JSON del server de disparadores: `triggersPlugin` + handlers + MCP. */
export const triggersServer: ServerPluginDef = Obj.insert(triggersPlugin, {
  mcp: MCP_DISPARADORES,
  acciones: [{ clave: PERMISO_EJECUTAR, grupo: triggersPlugin.name, descripcion: "Ejecutar los disparadores (las tandas de registros nuevos)" }],
  cfg: ZDisparadoresConfig,
  irregularPaths: {
    ejecutarDisparadores: { handler: rutaEjecutarDisparadores },
    estadoDisparadores: { handler: rutaEstadoDisparadores },
  },
  setup(this: ServerPlugin) { instalaDisparadores.call(this); },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `triggersServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const disparadoresServer = triggersServer;
