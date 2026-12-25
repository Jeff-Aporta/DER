/**
 * Zod como estándar de contratos: cada schema JSON genera sus schemas Zod, iguales en client y server.
 *
 *   zodOf(Producto).row     lectura / formularios / validación de acciones parciales
 *   zodOf(Producto).insert  POST: requeridos = no nullable, sin default y no autoincrement
 *   zodOf(Producto).update  PUT: pks requeridas, el resto opcional
 *   zodOf(Producto).pk      GET/DELETE: sólo pks requeridas
 *   zodOf(Producto).molde   molde de `Obj.insert`: `null` → null si la columna es nullable; si no, se quita
 *
 * Una columna puede refinar su tipo con `zod: z.email()`; en columnas `json` el `zod` es su molde.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */
import { z } from "zod";
import { ISO_DATETIME } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { isRequiredOnInsert, schemaMeta } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ColumnDef, PojoClass, Schema, SchemaZod } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

const EXPECTED: Record<ColumnDef["type"], string> = { string: "texto", text: "texto", uuid: "texto", int: "un entero", bigint: "un entero", float: "un número", decimal: "un número", bool: "un booleano", date: "una fecha YYYY-MM-DD", datetime: "una fecha/hora ISO 8601 (2024-02-29T10:00:00Z)", time: "una hora HH:MM:SS", json: "JSON" };

/** Mensajes en español: falta / nulo / tipo. */
function err(name: string, c: ColumnDef) {
  return (iss: { input?: unknown }) => {
    if (iss.input === undefined) return `Falta el campo requerido "${name}"`;
    if (iss.input === null) return `"${name}" no puede ser nulo`;
    return `"${name}" debe ser ${EXPECTED[c.type]}`;
  };
}

/** Zod del valor (no nulo) de una columna. */
export function columnZod(name: string, c: ColumnDef): z.ZodType {
  if (c.zod) return c.zod;
  const error = err(name, c);
  if (c.enum) {
    const msg = `"${name}" debe ser uno de: ${c.enum.join(", ")}`;
    const literals: z.ZodLiteral[] = c.enum.map((v: string | number): z.ZodLiteral => z.literal(v));
    return z.union(literals as [z.ZodLiteral, z.ZodLiteral, ...z.ZodLiteral[]], { error: (iss: { input?: unknown }): string => (iss.input == null ? error(iss) : msg) });
  }
  const typeMsg = error({ input: "" });
  switch (c.type) {
    case "string": {
      const s = z.string({ error });
      return c.length ? s.max(c.length, `"${name}" supera ${c.length} caracteres`) : s;
    }
    case "text":
    case "uuid":
      return z.string({ error });
    case "int":
    case "bigint":
      return z.number({ error }).int(typeMsg);
    case "float":
    case "decimal":
      return z.number({ error });
    case "bool":
      return z.boolean({ error });
    case "date":
      return z.string({ error }).regex(/^\d{4}-\d{2}-\d{2}$/, typeMsg);
    case "datetime":
      return z.union([z.date(), z.string().regex(ISO_DATETIME)], { error: () => typeMsg });
    case "time":
      return z.string({ error }).regex(/^\d{2}:\d{2}:\d{2}$/, typeMsg);
    case "json":
      return z.unknown();
  }
}

const cache = new WeakMap<Schema, SchemaZod>();

/** Los cinco Zod de un schema (`row`, `insert`, `update`, `pk`, `molde`), cacheados por schema. */
export function schemaZod(schema: Schema): SchemaZod {
  const cached = cache.get(schema);
  if (cached) return cached;
  const meta = schemaMeta(schema);
  const row: Record<string, z.ZodType> = {};
  const insert: Record<string, z.ZodType> = {};
  const update: Record<string, z.ZodType> = {};
  const pk: Record<string, z.ZodType> = {};
  const molde: Record<string, z.ZodType> = {};
  for (const [k, c] of Object.entries(meta.columns)) {
    const base = columnZod(k, c);
    const isPk = meta.pks.includes(k);
    const notNull = isPk || c.nullable === false;
    const opt = notNull ? base.optional() : base.nullable().optional();
    row[k] = base.nullable().optional();
    molde[k] = notNull ? base.optional() : base.nullable();
    if (c.virtual) continue;
    insert[k] = isRequiredOnInsert(c, isPk) ? base : opt;
    update[k] = isPk ? base : opt;
    if (isPk) pk[k] = base;
  }
  for (const [k, rel] of Object.entries(meta.relations)) {
    const tRow = z.lazy(() => schemaZod(resolvePojo(rel.target).schema).row);
    const tMolde = z.lazy(() => schemaZod(resolvePojo(rel.target).schema).molde);
    row[k] = rel.kind === "many" ? z.array(tRow).optional() : tRow.nullable().optional();
    molde[k] = rel.kind === "many" ? z.array(tMolde) : tMolde.nullable();
  }
  const r: SchemaZod = { row: z.object(row), insert: z.object(insert), update: z.object(update), pk: z.object(pk), molde: z.object(molde) };
  cache.set(schema, r);
  return r;
}

/** Los Zod del schema de una clase POJO. */
export function zodOf(pojo: PojoClass<any>): SchemaZod { return schemaZod(pojo.schema); }

const cacheSalida = new WeakMap<Schema, z.ZodObject>();

/**
 * Zod ESTRICTO de la SALIDA de una fila: una clave por columna y una por relación (1:1 → objeto, 1:n → lista).
 *
 * - Lo que no está en el schema es un fallo (`strictObject`): una columna o una relación que no existe.
 * - Una columna que no admite nulos no puede llegar nula; las que sí, pueden.
 * - Las relaciones se derivan del schema de su destino (mismo árbol), así que el Zod baja solo por ellas.
 */
export function zodSalida(schema: Schema): z.ZodObject {
  const cached = cacheSalida.get(schema);
  if (cached) return cached;
  const meta = schemaMeta(schema);
  const shape: Record<string, z.ZodType> = {};
  for (const [k, c] of Object.entries(meta.columns)) {
    const base = columnZod(k, c);
    const notNull = meta.pks.includes(k) || c.nullable === false;
    shape[k] = notNull ? base.optional() : base.nullable().optional();
  }
  for (const [k, rel] of Object.entries(meta.relations)) {
    const destino = z.lazy(() => zodSalida(resolvePojo(rel.target).schema));
    shape[k] = rel.kind === "many" ? z.array(destino).optional() : destino.nullable().optional();
  }
  const out = z.strictObject(shape);
  cacheSalida.set(schema, out);
  return out;
}

/** Valores de columnas definidos (sin `undefined`) tal como los dejaron los setters. */
export function pojoValues(p: Pojo): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const self = p as unknown as Record<string, unknown>;
  for (const k of Object.keys(p.$meta.columns)) if (self[k] !== undefined) out[k] = self[k];
  return out;
}

/** Primer issue de Zod como mensaje legible (`ruta: mensaje` cuando es anidado). */
export function zodMessage(e: z.ZodError): string {
  const i = e.issues[0];
  if (!i) return "Datos inválidos";
  const path = i.path.length > 1 ? `${i.path.join(".")}: ` : "";
  return path + i.message;
}
