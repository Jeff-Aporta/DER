/**
 * Resolución de un schema JSON: pks, columnas persistidas/virtuales, relaciones, secuencias y validaciones de definición.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */
import type { ColumnDef, Schema, SchemaMeta } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { sequenceOf } from "@Jeff-Aporta/DER/src/00-common/secuencias.ts";

/** Identidad tipada: conserva los literales del JSON para inferir los tipos de los campos. */
export function defineSchema<const S extends Schema>(schema: S): S { return schema; }

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TEXT = new Set(["string", "text"]);
const metaCache = new WeakMap<Schema, SchemaMeta>();

/**
 * Definición normalizada de una pk `b36` (`null` si la columna no la es): texto en base 36 con la secuencia del motor.
 * La columna es de texto, la marca sola (ni `autoincrement` ni `sequence`) y sólo puede ser la pk.
 */
export function b36Of(name: string, c: ColumnDef): { base: 36 } | null {
  if (!c.b36) return null;
  if (c.sequence !== undefined) throw new Error(`"${name}": b36 y sequence son incompatibles (b36 ya lleva su secuencia)`);
  if (c.autoincrement) throw new Error(`"${name}": b36 y autoincrement son incompatibles (b36 genera el id en texto)`);
  if (!TEXT.has(c.type)) throw new Error(`"${name}": b36 exige una columna de texto (string/text)`);
  return { base: 36 };
}

/** ¿La columna es una pk en base 36? */
export function isB36(c: ColumnDef): boolean { return c.b36 === true; }

/**
 * Las columnas que devuelve `list()`: las que marcan `listar`. El orden es el de declaración, salvo que una
 * columna declare `orden` (su posición en la lista, contada desde 1): las que lo declaran ocupan ese lugar y
 * las demás llenan los huecos que quedan, en su orden de declaración.
 *
 * Si ninguna columna marca `listar`, se listan todas las persistidas (el comportamiento de siempre).
 */
export function columnasDeListado(meta: SchemaMeta): string[] {
  const marcadas = meta.persisted.filter((k) => meta.column(k).listar);
  if (!marcadas.length) return [...meta.persisted];
  const salida: (string | null)[] = new Array(marcadas.length).fill(null);
  const sueltos: string[] = [];
  for (const k of marcadas) {
    const orden = meta.column(k).orden;
    const puesto = orden === undefined ? -1 : Math.min(Math.max(orden - 1, 0), salida.length - 1);
    if (puesto < 0 || salida[puesto] !== null) sueltos.push(k);
    else salida[puesto] = k;
  }
  const huecos = salida.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  for (const k of sueltos) {
    const hueco = huecos.shift();
    if (hueco === undefined) break;
    salida[hueco] = k;
  }
  return salida.filter((v): v is string => v !== null);
}

/**
 * Columnas resueltas: la que marca `requerido` o `nonNullable` queda como `nullable: false`; cualquiera de las dos
 * junto a `nullable: true` es error. `nonNullable` es la forma nueva (las columnas son nulas por defecto).
 */
function resolveColumns(columns: Record<string, ColumnDef>): Record<string, ColumnDef> {
  const out: Record<string, ColumnDef> = {};
  for (const [name, c] of Object.entries(columns)) {
    const obligatoria = c.requerido === true || c.nonNullable === true;
    if (obligatoria && c.nullable === true) throw new Error(`"${name}": la columna marca requerido (o nonNullable) y además acepta nulos; requerido implica nullable: false`);
    out[name] = obligatoria ? { ...c, nullable: false } : c;
  }
  return out;
}

/** Metadata de un schema (cacheada): resuelve columnas (`requerido` → `nullable: false`) y valida nombres, pks, relaciones y secuencias; lanza con el detalle si algo está mal definido. */
export function schemaMeta(schema: Schema): SchemaMeta {
  const cached = metaCache.get(schema);
  if (cached) return cached;
  const columns = resolveColumns(schema.columns);
  const relations = schema.relations ?? {};
  for (const name of [...Object.keys(columns), ...Object.keys(relations)]) {
    if (!IDENT.test(name)) throw new Error(`Nombre de campo inválido "${name}" (use [A-Za-z_][A-Za-z0-9_]*)`);
  }
  for (const name of Object.keys(relations)) {
    if (name in columns) throw new Error(`"${name}" no puede ser columna y relación a la vez`);
  }
  for (const [name, c] of Object.entries(columns)) sequenceOf(name, c);
  const pks = schema.primaryKey ? [...schema.primaryKey] : Object.entries(columns).filter(([, c]) => c.pk).map(([k]) => k);
  if (!pks.length) throw new Error("El schema debe definir al menos una pk");
  for (const pk of pks) {
    if (!columns[pk]) throw new Error(`La pk "${pk}" no es una columna`);
    if (columns[pk].virtual) throw new Error(`La pk "${pk}" no puede ser virtual`);
  }
  const b36s = Object.entries(columns).filter(([, c]) => c.b36);
  for (const [name, c] of b36s) {
    b36Of(name, c);
    if (!pks.includes(name)) throw new Error(`"${name}": sólo la pk puede ser b36`);
  }
  if (b36s.length > 1) throw new Error("Sólo una columna por entidad puede ser b36");
  if (b36s.length === 1 && pks.length > 1) throw new Error("b36 exige una pk de una sola columna");
  const column = (n: string): ColumnDef => {
    const c = Object.hasOwn(columns, n) ? columns[n] : undefined;
    if (!c) throw new Error(`"${n}" no es una columna`);
    return c;
  };
  const relation = (n: string) => {
    const r = Object.hasOwn(relations, n) ? relations[n] : undefined;
    if (!r) throw new Error(`"${n}" no es una relación`);
    return r;
  };
  const m: SchemaMeta = { schema, columns, persisted: Object.keys(columns).filter((k) => !columns[k]?.virtual), virtual: Object.keys(columns).filter((k) => columns[k]?.virtual), pks, relations, column, relation, isColumn: (n) => Object.hasOwn(columns, n), isRelation: (n) => Object.hasOwn(relations, n) };
  metaCache.set(schema, m);
  return m;
}

/** Columna obligatoria al insertar: no nullable (o `requerido`, que el schema traduce a `nullable: false`), sin default, sin `sequence` (la genera el motor), sin `autoincrement`, sin `b36` (la genera el motor) y sin `virtual`. */
export function isRequiredOnInsert(c: ColumnDef, isPk: boolean): boolean {
  if (c.virtual || c.autoincrement || c.b36 || c.sequence || c.default !== undefined) return false;
  return isPk || c.nullable === false;
}
