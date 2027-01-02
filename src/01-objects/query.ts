/**
 * Especificación de `query()`: filtrado, selección de columnas, orden, paginación e include de relaciones.
 * Es JSON puro: viaja igual en el body del client y se valida igual en ambos lados.
 *
 * ```ts
 * {
 *   select: ["iproducto", "nombre", "precio"],
 *   where: {
 *     precio: { gte: 10, lt: 100 },
 *     nombre: { contains: "cafe" },          // like '%cafe%' (escapado)
 *     categoria: { nombre: "Bebidas" },      // filtro por relación → EXISTS(...)
 *     $or: [{ bactivo: true }, { stock: { gt: 0 } }],
 *   },
 *   orderBy: ["-precio", "nombre"],          // "-" = desc
 *   page: 1, pageSize: 20,
 *   include: { categoria: true, detalles: { producto: true } },
 * }
 * ```
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ColumnDef, ControlFiltro, FieldOps, FiltroSpec, Include, NormalizedOrder, OrderBy, OrdenSpec, PageLimits, QuerySpec, SchemaMeta, Where } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { FIELD_OPS, OPERADORES_FILTRO, ZQuerySpec } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";

/** `orderBy` normalizado: `"-campo"` → desc, `"campo"`/`"+campo"` → asc, `{ field, dir }` tal cual. */
export function normalizeOrder(o: OrderBy | undefined): NormalizedOrder[] {
  if (o == null) return [];
  const list = Array.isArray(o) ? o : [o];
  return list.map((it) => {
    if (typeof it !== "string") return { field: it.field, dir: it.dir === "desc" ? "desc" : "asc" };
    if (it.startsWith("-")) return { field: it.slice(1), dir: "desc" };
    return { field: it.replace(/^\+/, ""), dir: "asc" };
  });
}

/** Expande `"*"` y normaliza `true`/objeto. Devuelve pares [relación, include anidado]. */
export function expandInclude(meta: SchemaMeta, inc: Include | undefined): [string, Include | undefined][] {
  if (!inc) return [];
  const out = new Map<string, Include | undefined>();
  if (inc["*"]) for (const r of Object.keys(meta.relations)) out.set(r, undefined);
  for (const [k, v] of Object.entries(inc)) {
    if (k === "*" || !v) continue;
    out.set(k, v === true ? undefined : v);
  }
  return [...out];
}

/** Validación estructural compartida (client y server). Retorna el mensaje de error o `null`. */
export function validateQuery(meta: SchemaMeta, q: QuerySpec, limits: PageLimits): string | null {
  if (q == null || typeof q !== "object" || Array.isArray(q)) return "La consulta debe ser un objeto";
  const shape = ZQuerySpec.safeParse(q);
  if (!shape.success) return zodMessage(shape.error);
  for (const f of q.select ?? []) if (!meta.isColumn(f)) return `select: "${f}" no es una columna`;
  for (const o of normalizeOrder(q.orderBy)) if (!meta.isColumn(o.field)) return `orderBy: "${o.field}" no es una columna`;
  if (q.page !== undefined && !(Number.isInteger(q.page) && q.page >= 1)) return "page debe ser un entero >= 1";
  if (q.pageSize !== undefined && !(Number.isInteger(q.pageSize) && q.pageSize >= 1)) return "pageSize debe ser un entero >= 1";
  if (q.pageSize !== undefined && q.pageSize > limits.maxPageSize) return `pageSize no puede superar ${limits.maxPageSize}`;
  return validateWhere(meta, q.where, "where") ?? validateFiltros(meta, q.filtros, "filtros") ?? validateOrden(meta, q.orden, "orden") ?? validateInclude(meta, q.include, "include");
}

/**
 * Lo que una entidad DECLARA para sus listados: el control de filtro de cada columna y las columnas que se pueden
 * ordenar. Se lee del `columns` de un schema (el que viaja en el manifiesto): la pantalla se arma sola.
 */
export function filtrosDeclarados(columns: Record<string, ColumnDef>): { filtros: Record<string, ControlFiltro>; orden: string[] } {
  const filtros: Record<string, ControlFiltro> = {};
  for (const [nombre, col] of Object.entries(columns)) {
    if (col.filtra) filtros[nombre] = col.filtra;
  }
  const orden = Object.entries(columns).filter(([, col]) => col.ordena === true).map(([nombre]) => nombre);
  return { filtros, orden };
}

/** Valida los filtros declarados (columna, control, operador y valor); mensaje con la ruta (`filtros[0]`) o `null`. */
export function validateFiltros(meta: SchemaMeta, filtros: FiltroSpec[] | undefined, path: string): string | null {
  if (filtros === undefined) return null;
  for (const [i, f] of filtros.entries()) {
    const col = meta.columns[f.columna];
    if (!col) return `${path}[${i}]: "${f.columna}" no es una columna`;
    if (!col.filtra) return `${path}[${i}]: "${f.columna}" no declara filtro`;
    const operadores = OPERADORES_FILTRO[col.filtra];
    if (!operadores.includes(f.operador)) return `${path}[${i}]: el operador "${f.operador}" no lo admite el control "${col.filtra}"`;
    const e = validateValorFiltro(f, col.filtra, path, i);
    if (e) return e;
  }
  return null;
}

/** El valor de un filtro tiene la forma del control: texto (cadena), rango (número), fecha (cadena) o si-no (booleano). */
function validateValorFiltro(f: FiltroSpec, control: ControlFiltro, path: string, i: number): string | null {
  const valores = f.operador === "between" ? (Array.isArray(f.valor) ? f.valor : []) : [f.valor];
  if (f.operador === "between" && valores.length !== 2) return `${path}[${i}]: "between" espera [desde, hasta]`;
  if (f.operador === "in" && !Array.isArray(f.valor)) return `${path}[${i}]: "in" espera un arreglo`;
  for (const v of valores) {
    if (control === "texto" && typeof v !== "string") return `${path}[${i}]: el control "texto" espera un texto`;
    if (control === "si-no" && typeof v !== "boolean") return `${path}[${i}]: el control "si-no" espera verdadero o falso`;
    if (control === "rango" && typeof v !== "number") return `${path}[${i}]: el control "rango" espera un número`;
    if (control === "fecha" && typeof v !== "string") return `${path}[${i}]: el control "fecha" espera una fecha (texto)`;
  }
  return null;
}

/** Valida el orden declarado (la columna existe y declara `ordena`); mensaje con la ruta (`orden[0]`) o `null`. */
export function validateOrden(meta: SchemaMeta, orden: OrdenSpec[] | undefined, path: string): string | null {
  if (orden === undefined) return null;
  for (const [i, o] of orden.entries()) {
    if (!meta.isColumn(o.columna)) return `${path}[${i}]: "${o.columna}" no es una columna`;
    if (meta.column(o.columna).ordena !== true) return `${path}[${i}]: "${o.columna}" no declara orden`;
  }
  return null;
}

/**
 * Traduce los filtros y el orden DECLARADOS de una consulta a lo que el motor entiende: los `filtros` se vuelven
 * condiciones del `where` (un filtro por columna, con su operador) y el `orden` se suma al `orderBy`.
 *
 * Sin filtros ni orden, la consulta es la de antes (no se toca ni el `where` ni el `orderBy`).
 */
export function aplicaFiltros(q: QuerySpec): { where: Where | undefined; orderBy: NormalizedOrder[] | undefined } {
  const activos = (q.filtros ?? []).filter((f) => f.activo !== false);
  const piezas: Where[] = activos.map((f) => ({ [f.columna]: { [f.operador]: f.valor } }) as Where);
  let where: Where | undefined = q.where;
  if (piezas.length) {
    const propio = piezas.length === 1 ? piezas[0]! : ({ $and: piezas } as Where);
    where = where && Object.keys(where).length ? ({ $and: [where, propio] } as Where) : propio;
  }
  const declarados = (q.orden ?? []).map((o) => ({ field: o.columna, dir: o.dir }));
  const orden = [...normalizeOrder(q.orderBy), ...declarados];
  return { where, orderBy: orden.length ? orden : undefined };
}

/** Valida un `where` (campos, relaciones, operadores, formas de `in`/`nin`/`between`); mensaje con la ruta (`where.$and[0]`) o `null`. */
export function validateWhere(meta: SchemaMeta, w: unknown, path: string): string | null {
  if (w === undefined) return null;
  if (w == null || typeof w !== "object" || Array.isArray(w)) return `${path} debe ser un objeto`;
  for (const [k, v] of Object.entries(w as Record<string, unknown>)) {
    if (k === "$and" || k === "$or") {
      if (!Array.isArray(v)) return `${path}.${k} debe ser un arreglo`;
      for (let i = 0; i < v.length; i++) {
        const e = validateWhere(meta, v[i], `${path}.${k}[${i}]`);
        if (e) return e;
      }
      continue;
    }
    if (k === "$not") {
      const e = validateWhere(meta, v, `${path}.$not`);
      if (e) return e;
      continue;
    }
    if (meta.isRelation(k)) {
      const e = validateWhere(resolvePojo(meta.relation(k).target).meta, v, `${path}.${k}`);
      if (e) return e;
      continue;
    }
    if (!meta.isColumn(k)) return `${path}: "${k}" no es columna ni relación`;
    if (!isOpsObject(v)) continue;
    for (const op of Object.keys(v)) if (!FIELD_OPS.has(op)) return `${path}.${k}: operador desconocido "${op}"`;
    const ops = v as FieldOps;
    if (ops.in !== undefined && !Array.isArray(ops.in)) return `${path}.${k}.in debe ser un arreglo`;
    if (ops.nin !== undefined && !Array.isArray(ops.nin)) return `${path}.${k}.nin debe ser un arreglo`;
    if (ops.between !== undefined && !(Array.isArray(ops.between) && ops.between.length === 2)) return `${path}.${k}.between debe ser [desde, hasta]`;
  }
  return null;
}

/** Valida un `include` (solo relaciones, anidado); mensaje con la ruta o `null`. */
export function validateInclude(meta: SchemaMeta, inc: unknown, path: string): string | null {
  if (inc === undefined) return null;
  if (inc == null || typeof inc !== "object" || Array.isArray(inc)) return `${path} debe ser un objeto`;
  for (const [k, v] of Object.entries(inc as Record<string, unknown>)) {
    if (k === "*") continue;
    if (!meta.isRelation(k)) return `${path}: "${k}" no es una relación`;
    if (v && typeof v === "object") {
      const e = validateInclude(resolvePojo(meta.relation(k).target).meta, v, `${path}.${k}`);
      if (e) return e;
      continue;
    }
    if (typeof v !== "boolean" && v !== undefined) return `${path}.${k} debe ser bool u objeto`;
  }
  return null;
}

/** `{ gt: 1 }` vs un valor plano (Date y arrays son valores). */
export function isOpsObject(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
}

/** Valor del parámetro `?q=`: el JSON en base64url (sin relleno, UTF-8), pegable tal cual en la barra del navegador. */
export function encodeQuery(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Lee `?q=`: base64url (lo normal) o, por comodidad, JSON plano (`{…}`/`[…]`). Lanza `SyntaxError` si no es ninguno. */
export function decodeQuery(text: string): unknown {
  const plano = text.trim();
  if (plano.startsWith("{") || plano.startsWith("[")) return JSON.parse(plano);
  const b64 = plano.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(plano.length / 4) * 4, "=");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}
