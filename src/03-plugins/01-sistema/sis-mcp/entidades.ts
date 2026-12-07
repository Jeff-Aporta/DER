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
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { ColumnDef, EntityDef, PojoOf, RelationDef, Schema } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { JSON_SCHEMA_DRAFT } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { defineEntity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { controllerRouteSpecs, routeId } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { CODIGO_INTERNO, CODIGO_PARAMS, falloMcp } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/protocolo.ts";
import type { McpColumna, McpEntidad, McpEntidadRegistrada, McpHerramientaInterna, McpRelacion } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";
import { ZMcpRegistro } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";

/** La acción de permiso propia de la herramienta (la que evalúa `registry.decide` para dejarla pasar). */
export const ACCION_REGISTRO = "MCP:/entidades";

/** El JSON Schema de la entrada de `entidades_registrar` (lo que lee el modelo). */
const ESQUEMA_REGISTRO = {
  $schema: JSON_SCHEMA_DRAFT,
  type: "object",
  properties: {
    entidades: {
      type: "array",
      description: "Las entidades a registrar (una o varias).",
      items: {
        type: "object",
        properties: {
          singular: { type: "string", description: "Ruta de un registro: `tarea`." },
          plural: { type: "string", description: "Ruta de la coleccion: `tareas`." },
          nombre: { type: "string", description: "Nombre logico de la entidad (default: el singular)." },
          tabla: { type: "string", description: "Nombre de la tabla en la base (default: el plural)." },
          columnas: {
            type: "object",
            description: "Las columnas: `{ campo: { type, pk, autoincrement, nullable, requerido, length, unique, default, enum, listar, orden } }`. `type`: string | text | int | bigint | float | decimal | bool | date | datetime | time | json | uuid.",
          },
          relaciones: {
            type: "object",
            description: "Las relaciones: `{ campo: { kind: \"one\" | \"many\", target: \"entidad\", on: { columnaLocal: columnaDelDetalle } } }`.",
          },
        },
        required: ["singular", "plural", "columnas"],
      },
    },
    sembrar: { type: "boolean", description: "Crear la tabla de cada entidad (default: true)." },
  },
  required: ["entidades"],
};

/** La columna del schema de DER que pide el modelo (sin lo que no viaja en JSON: `zod`, `sequence` y `virtual`). */
function columnaDe(c: McpColumna): ColumnDef {
  const out: ColumnDef = { type: c.type as ColumnDef["type"] };
  if (c.pk) out.pk = true;
  if (c.autoincrement) out.autoincrement = true;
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
function relacionDe(r: McpRelacion): RelationDef {
  return { kind: r.kind, target: r.target, on: r.on };
}

/** La definicion de la entidad que pide el modelo, ya con el schema de DER. */
function defDe(e: McpEntidad): Omit<EntityDef<PojoOf<Schema>>, "schema" | "pojo"> & { schema: Schema } {
  const columns: Record<string, ColumnDef> = {};
  for (const [nombre, c] of Object.entries(e.columnas)) columns[nombre] = columnaDe(c);
  const schema: Schema = { columns };
  if (e.relaciones) {
    const relations: Record<string, RelationDef> = {};
    for (const [nombre, r] of Object.entries(e.relaciones)) relations[nombre] = relacionDe(r);
    schema.relations = relations;
  }
  const def: Omit<EntityDef<PojoOf<Schema>>, "schema" | "pojo"> & { schema: Schema } = { schema, singular: e.singular, plural: e.plural };
  if (e.nombre) def.name = e.nombre;
  if (e.tabla) def.table = e.tabla;
  return def;
}

/** Define la entidad (si el plural o el nombre ya existen, el registro lo dice y no se registra nada). */
function defineEntidad(e: McpEntidad): ReturnType<typeof defineEntity> {
  try {
    return defineEntity(defDe(e));
  } catch (err) {
    throw falloMcp(409, CODIGO_PARAMS, err instanceof Error ? err.message : String(err));
  }
}

/** Registra las entidades pedidas: las define, las monta en el router y crea su tabla. */
async function registrar(plugin: ServerPlugin, args: Record<string, unknown>): Promise<{ registradas: McpEntidadRegistrada[] }> {
  const parsed = ZMcpRegistro.safeParse(args);
  if (!parsed.success) {
    const detalle = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw falloMcp(400, CODIGO_PARAMS, `La entrada de entidades_registrar no es valida: ${detalle}`);
  }
  const router = plugin.router;
  if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
  const sembrar = parsed.data.sembrar !== false;
  const registradas: McpEntidadRegistrada[] = [];
  for (const def of parsed.data.entidades) {
    const entity = defineEntidad(def);
    const ctrl = new ServerController(entity, { db: plugin.db });
    try {
      router.registrar(ctrl);
    } catch (err) {
      throw falloMcp(409, CODIGO_PARAMS, err instanceof Error ? err.message : String(err));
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
export function herramientaRegistrar(plugin: ServerPlugin): McpHerramientaInterna {
  return {
    herramienta: {
      name: "entidades_registrar",
      title: "registrar entidades",
      description: "Registra entidades nuevas en el API (su schema, su tabla y sus rutas REST y MCP). Exige el permiso «MCP:/entidades».",
      inputSchema: ESQUEMA_REGISTRO,
      annotations: { title: "registrar entidades", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    accion: ACCION_REGISTRO,
    entidad: null,
    plugin: null,
    metodo: "POST",
    ruta: ACCION_REGISTRO,
    requiereSesion: true,
    pidePermisos: true,
    ejecutar: (args) => registrar(plugin, args),
  };
}
