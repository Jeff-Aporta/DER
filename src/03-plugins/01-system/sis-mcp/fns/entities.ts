/**
 * La herramienta `entidades_registrar` del MCP: registra ENTIDADES NUEVAS en caliente (JSON → `defineEntity` +
 * `ServerController` + tabla) y las publica en el API y en el catálogo MCP.
 *
 * - El modelo manda el schema de cada entidad (columnas y relaciones) y el servidor lo define, crea su controller, lo
 *   AÑADE al router (que reconstruye su tabla de rutas) y, si `sembrar` no dice lo contrario, crea su tabla.
 * - Es la ÚNICA herramienta del catálogo que escribe en la ESTRUCTURA del API, así que exige sesión y el permiso propio
 *   `MCP:/entidades` (el id de acción que evalúa `registry.decide`): el consumidor decide quién puede usarla.
 * - Lo registrado usa el sistema de DER (registro, entidades y controllers); quien quiera otro sistema, lo monta por su
 *   cuenta con `router.registrar()`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { ColumnDef, EntityDef, PojoOf, RelationDef, Schema } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { defineEntity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { controllerRouteSpecs, routeId } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { failureMcp } from "./protocol.ts";
import type { McpColumn, McpEntity, McpEntityRegistered, McpToolInterna, McpRelation } from "../schemas.ts";
import { ACTION_RECORD, CODE_INTERNO, CODE_PARAMS, SCHEMA_RECORD, MCP_NAME_TOOL_RECORD, ZMcpRecord } from "../schemas.ts";

/** La columna del schema de DER que pide el modelo (sin lo que no viaja en JSON: `zod`, `sequence` y `virtual`). */
function columnOf(c: McpColumn): ColumnDef {
  const out: ColumnDef = { type: c.type as ColumnDef["type"] };
  if (c.pk) out.pk = true;
  if (c.autoincrement) out.autoincrement = true;
  if (c.b36) out.b36 = true;
  if (c.nullable !== undefined) out.nullable = c.nullable;
  if (c.requerido) out.requerido = true;
  if (c.length !== undefined) out.length = c.length;
  if (c.unique) out.unique = true;
  if (c.default !== undefined) out.default = c.default;
  if (c.enum) out.enum = c.enum;
  if (c.listar) out.listar = true;
  if (c.orden !== undefined) out.orden = c.orden;
  return out;
}

/** La relacion del schema de DER que pide el modelo. */
function relationOf(r: McpRelation): RelationDef { return { kind: r.kind, target: r.target, on: r.on }; }

/** La definicion de la entidad que pide el modelo, ya con el schema de DER. */
function defOf(e: McpEntity): Omit<EntityDef<PojoOf<Schema>>, "schema" | "pojo"> & { schema: Schema } {
  const columns: Record<string, ColumnDef> = {};
  for (const [nombre, c] of Object.entries(e.columnas)) columns[nombre] = columnOf(c);
  const schema: Schema = { columns };
  if (e.relaciones) {
    const relations: Record<string, RelationDef> = {};
    for (const [nombre, r] of Object.entries(e.relaciones)) relations[nombre] = relationOf(r);
    schema.relations = relations;
  }
  const def: Omit<EntityDef<PojoOf<Schema>>, "schema" | "pojo"> & { schema: Schema } = { schema, singular: e.singular, plural: e.plural };
  if (e.nombre) def.name = e.nombre;
  if (e.tabla) def.table = e.tabla;
  return def;
}

/** Define la entidad (si el plural o el nombre ya existen, el registro lo dice y no se registra nada). */
function defineEntidad(e: McpEntity): ReturnType<typeof defineEntity> {
  try {
    return defineEntity(defOf(e));
  } catch (err) {
    throw failureMcp(409, CODE_PARAMS, err instanceof Error ? err.message : String(err));
  }
}

/** Registra las entidades pedidas: las define, las monta en el router y crea su tabla. */
async function register(plugin: ServerPlugin, args: Record<string, unknown>): Promise<{ registradas: McpEntityRegistered[] }> {
  const parsed = ZMcpRecord.safeParse(args);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw failureMcp(400, CODE_PARAMS, `La entrada de entidades_registrar no es valida: ${detail}`);
  }
  const router = plugin.router;
  if (!router) throw failureMcp(500, CODE_INTERNO, "El plugin MCP no esta montado en un router.");
  const sembrar = parsed.data.sembrar !== false;
  const registradas: McpEntityRegistered[] = [];
  for (const def of parsed.data.entidades) {
    const entity = defineEntidad(def);
    const ctrl = new ServerController(entity, { db: plugin.db });
    try {
      router.registrar(ctrl);
    } catch (err) {
      throw failureMcp(409, CODE_PARAMS, err instanceof Error ? err.message : String(err));
    }
    if (sembrar) await ctrl.seed();
    registradas.push({
      nombre: entity.name,
      plural: entity.pluralPath.join("/"),
      tabla: ctrl.table,
      rutas: controllerRouteSpecs(ctrl).map((s) => routeId(s.method, s.path)),
      sembrada: sembrar,
    });
  }
  return { registradas };
}

/** La herramienta `entidades_registrar` del catálogo MCP (sólo en el endpoint global). */
export function toolRegister(plugin: ServerPlugin): McpToolInterna {
  return {
    herramienta: {
      name: MCP_NAME_TOOL_RECORD,
      title: "registrar entidades",
      description: "Registra entidades nuevas en el API (su schema, su tabla y sus rutas REST y MCP). Exige el permiso «MCP:/entidades».",
      inputSchema: SCHEMA_RECORD,
      annotations: { title: "registrar entidades", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    accion: ACTION_RECORD,
    entidad: null,
    plugin: null,
    metodo: "POST",
    ruta: ACTION_RECORD,
    requiereSesion: true,
    pidePermisos: true,
    ejecutar: (args) => register(plugin, args),
  };
}
/** @deprecated Renombrado a `toolRegister` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const herramientaRegistrar = toolRegister;

