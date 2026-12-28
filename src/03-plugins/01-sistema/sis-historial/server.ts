/**
 * Plugin de historial (server): guarda y lee. Este fichero es CABLEADO; la lógica vive en `fns/`.
 *
 * ```ts
 * const historial = createServer(historialServer, { db, cfg: { nuncaPorEntidad: { empresas: ["nit"] } }, services: { alcance: (sesion) => ({ empresas: empresasDe(sesion) }) } });
 * await historial.registrar({ accion: "usuarios.editar", actor: { id, nombre, apodo }, empresa, entidad: "usuarios", entidadId, antes, despues }, ctx);
 * ```
 *
 * Ofrece la capacidad `auditoria`: un plugin que la `usa` escribe aquí sin conocer este plugin.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Proveedores } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { historialPlugin } from "./client.ts";
import { registraAccion, rutaHistorial } from "./fns/contexto.ts";
import type { AccionHistorial } from "./schemas.ts";
import { MCP_HISTORIAL, PERMISO_VER_HISTORIAL, ZHistorialConfig } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de historial: `historialPlugin` + la lectura, `registrar` y la capacidad `auditoria`. */
export const historialServer: ServerPluginDef = Obj.insert(historialPlugin, {
  mcp: MCP_HISTORIAL,
  cfg: ZHistorialConfig,
  acciones: [{ clave: PERMISO_VER_HISTORIAL, grupo: historialPlugin.name, descripcion: "Ver quién hizo cada cosa" }],
  entities: {
    historial: {
      indexes: [
        { columns: ["iempresa", "ihistorial"], name: "ix_sis_historial_empresa" },
        { columns: ["iusuario", "ihistorial"], name: "ix_sis_historial_persona" },
      ],
    },
  },
  irregularPaths: { historial: { handler: rutaHistorial } },
  /** La capacidad `auditoria`: el evento genérico (acción, quién y detalle) queda como una acción más. */
  ofrece(this: ServerPlugin): Partial<Proveedores> {
    return { auditoria: { registrar: async (e) => { await registraAccion(this, { accion: e.accion, actor: e.actor ? { id: e.actor } : null, detalle: e.detalle }); } } };
  },
  /** Las operaciones EN PROCESO del plugin: quedan como métodos. */
  enProceso: {
    /** Guarda una acción y devuelve su id; con el `ctx` de la escritura entra en su transacción. */
    registrar(this: ServerPlugin, accion: AccionHistorial, ctx?: Partial<ServerCtx>): Promise<string> { return registraAccion(this, accion, ctx); },
  },
}) as ServerPluginDef;
