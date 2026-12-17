/**
 * CONSULTA del motor de navegador: la evaluación en memoria de la consulta de DER (filtros, selección, orden y
 * paginación). Los operadores son los de `query.ts`; aquí no hay SQL: se compara en JavaScript.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import type { NormalizedOrder } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ConsultaNavegador, EntidadResuelta, Fila } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";

/** Los operadores de campo que admite un `where` (los mismos que el server). */
const OPERADORES = new Set(["eq", "ne", "gt", "gte", "lt", "lte", "in", "nin", "between", "like", "ilike", "contains", "startsWith", "endsWith", "isNull"]);

/** `orderBy` normalizado: `"-campo"` → desc, `"campo"`/`"+campo"` → asc, `{ field, dir }` tal cual. */
export function normalizeOrder(o: ConsultaNavegador["orderBy"]): NormalizedOrder[] {
  if (o == null) return [];
  const list = Array.isArray(o) ? o : [o];
  return list.map((it) => {
    if (typeof it !== "string") return { field: it.field, dir: it.dir === "desc" ? "desc" : "asc" };
    if (it.startsWith("-")) return { field: it.slice(1), dir: "desc" };
    return { field: it.replace(/^\+/, ""), dir: "asc" };
  });
}

/** Un `LIKE` con `%` (cualquiera) y `_` (uno): devuelve si el texto casa. */
function casaLike(valor: unknown, patron: string, sinMayus: boolean): boolean {
  if (valor == null) return false;
  const regex = new RegExp(`^${regexDePatron(patron)}$`, sinMayus ? "i" : "");
  return regex.test(String(valor));
}

/** El patrón de un `LIKE` como regex: `%` es "cualquiera", `_` es "uno" y lo demás es literal. */
function regexDePatron(patron: string): string {
  let out = "";
  for (const ch of patron) {
    if (ch === "%") out += ".*";
    else if (ch === "_") out += ".";
    else out += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return out;
}

/** Dos valores comparables: números si lo son, texto si no (las fechas ISO se comparan como texto). */
function comparable(valor: unknown, otro: unknown): number {
  if (typeof valor === "number" && typeof otro === "number") return valor - otro;
  const a = valor == null ? "" : String(valor);
  const b = otro == null ? "" : String(otro);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** ¿La fila cumple los operadores de un campo? (`{ op: valor }`). */
function cumpleOperadores(valor: unknown, ops: Record<string, unknown>): boolean {
  for (const [op, x] of Object.entries(ops)) {
    if (x === undefined) continue;
    if (op === "eq") {
      if (x === null ? valor !== null && valor !== undefined : valor !== x) return false;
    } else if (op === "ne") {
      if (x === null ? valor === null || valor === undefined : valor === x) return false;
    } else if (op === "gt") {
      if (!(comparable(valor, x) > 0)) return false;
    } else if (op === "gte") {
      if (!(comparable(valor, x) >= 0)) return false;
    } else if (op === "lt") {
      if (!(comparable(valor, x) < 0)) return false;
    } else if (op === "lte") {
      if (!(comparable(valor, x) <= 0)) return false;
    } else if (op === "in") {
      if (!Array.isArray(x) || !x.includes(valor)) return false;
    } else if (op === "nin") {
      if (!Array.isArray(x) || x.includes(valor)) return false;
    } else if (op === "between") {
      if (!Array.isArray(x) || x.length !== 2) return false;
      if (!(comparable(valor, x[0]) >= 0 && comparable(valor, x[1]) <= 0)) return false;
    } else if (op === "like") {
      if (!casaLike(valor, String(x), false)) return false;
    } else if (op === "ilike") {
      if (!casaLike(valor, String(x), true)) return false;
    } else if (op === "contains") {
      if (valor == null || !String(valor).includes(String(x))) return false;
    } else if (op === "startsWith") {
      if (valor == null || !String(valor).startsWith(String(x))) return false;
    } else if (op === "endsWith") {
      if (valor == null || !String(valor).endsWith(String(x))) return false;
    } else if (op === "isNull") {
      const nulo = valor === null || valor === undefined;
      if (x ? !nulo : nulo) return false;
    } else {
      throw new Error(`Operador desconocido "${op}"`);
    }
  }
  return true;
}

/** Valida el `where` (que sus campos sean columnas de la entidad y sus operadores, los conocidos). */
export function validateWhere(ent: EntidadResuelta, where: Record<string, unknown> | undefined, ruta = "where"): void {
  if (!where) return;
  for (const [k, v] of Object.entries(where)) {
    if (k === "$and" || k === "$or") {
      if (!Array.isArray(v)) throw new Error(`${ruta}.${k} debe ser un arreglo`);
      v.forEach((w, i) => validateWhere(ent, w as Record<string, unknown>, `${ruta}.${k}[${i}]`));
      continue;
    }
    if (k === "$not") {
      validateWhere(ent, v as Record<string, unknown>, `${ruta}.$not`);
      continue;
    }
    if (!ent.meta.isColumn(k)) throw new Error(`"${k}" no es una columna de "${ent.plural}"`);
    if (v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      for (const op of Object.keys(v as Record<string, unknown>)) {
        if (!OPERADORES.has(op)) throw new Error(`Operador desconocido "${op}"`);
      }
    }
  }
}

/** ¿La fila cumple el `where`? (los lógicos `$and`, `$or` y `$not` incluidos). */
export function matchesWhere(fila: Fila, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (k === "$and") {
      if (!Array.isArray(v)) throw new Error("where.$and debe ser un arreglo");
      if (!v.every((w) => matchesWhere(fila, w as Record<string, unknown>))) return false;
      continue;
    }
    if (k === "$or") {
      if (!Array.isArray(v)) throw new Error("where.$or debe ser un arreglo");
      if (!v.some((w) => matchesWhere(fila, w as Record<string, unknown>))) return false;
      continue;
    }
    if (k === "$not") {
      if (matchesWhere(fila, v as Record<string, unknown>)) return false;
      continue;
    }
    const valor = fila[k];
    if (v === null) {
      if (valor !== null && valor !== undefined) return false;
      continue;
    }
    if (Array.isArray(v)) {
      if (!v.includes(valor)) return false;
      continue;
    }
    if (v !== null && typeof v === "object" && !(v instanceof Date)) {
      const ops = v as Record<string, unknown>;
      for (const op of Object.keys(ops)) if (!OPERADORES.has(op)) throw new Error(`Operador desconocido "${op}"`);
      if (!cumpleOperadores(valor, ops)) return false;
      continue;
    }
    if (valor !== v) return false;
  }
  return true;
}

/** Ordena las filas por el `orderBy` (estable: el orden de las filas que empatan se conserva). */
export function sortRows(filas: Fila[], orden: NormalizedOrder[]): Fila[] {
  if (!orden.length) return filas;
  return [...filas].sort((a, b) => {
    for (const o of orden) {
      const c = comparable(a[o.field], b[o.field]);
      if (c !== 0) return o.dir === "desc" ? -c : c;
    }
    return 0;
  });
}

/** La página pedida de las filas (1-based; sin `pageSize` salen todas). */
export function paginateRows(filas: Fila[], page: number | undefined, pageSize: number | undefined): Fila[] {
  if (pageSize === undefined && page === undefined) return filas;
  const tam = pageSize ?? 50;
  if (page === undefined) return filas.slice(0, tam);
  const desde = (page - 1) * tam;
  return filas.slice(desde, desde + tam);
}

/** Deja sólo las columnas pedidas (si las hay). */
export function selectFields(filas: Fila[], select: string[] | undefined): Fila[] {
  if (!select?.length) return filas;
  return filas.map((f) => {
    const out: Fila = {};
    for (const c of select) out[c] = f[c] ?? null;
    return out;
  });
}
