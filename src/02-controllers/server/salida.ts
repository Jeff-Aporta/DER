/**
 * Validación de la SALIDA: el Zod derivado de las columnas y las relaciones contrasta la fila que armó el SQL.
 *
 * - El Zod es `zodSalida` (en `01-objects/zod.ts`): una clave por columna y una por relación (1:1 → objeto, 1:n → lista).
 *   Lo que no está en el schema es un fallo.
 * - Aquí el valor que devolvió el motor se NORMALIZA al tipo que declara la columna (booleano, número, fecha ISO) y
 *   la fila se contrasta con ese Zod.
 * - El modo decide qué pasa: `estricto` (pruebas y desarrollo) falla; `aviso` (producción) registra el campo y la fila
 *   (sin su contenido) y sigue; `off` no valida.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import { toIso } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ColumnDef, RelationDef, SchemaMeta } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { schemaMeta } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { zodSalida } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { ModoSalida, ProblemaSalida } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** El entorno del proceso (o `null` si no se puede leer: sin permiso de entorno). */
function entorno(nombre: string): string | null {
  try {
    return Deno.env.get(nombre) ?? null;
  } catch {
    return null;
  }
}

/**
 * El modo por defecto: `aviso` en producción (registra, no rompe el API) y `estricto` en pruebas y desarrollo (falla).
 * `DER_VALIDAR_SALIDA` lo fija a mano (`estricto`, `aviso` u `off`).
 */
export function modoSalidaPorDefecto(): ModoSalida {
  const env = entorno("DER_VALIDAR_SALIDA") ?? entorno("DENO_ENV") ?? entorno("NODE_ENV");
  if (env === "estricto" || env === "aviso" || env === "off") return env;
  return env === "production" ? "aviso" : "estricto";
}

/**
 * El valor que devolvió el motor, al tipo que declara la columna: booleano (`0`/`1` → `false`/`true`), número (un
 * texto numérico → número), fecha ISO (un `Date` → ISO) y hora. Lo que no se puede convertir se queda como llegó
 * (y el Zod lo rechaza, nombrando el campo).
 */
function normalizaValor(c: ColumnDef, v: unknown): unknown {
  if (v === null || v === undefined) return v;
  switch (c.type) {
    case "bool": {
      if (typeof v === "boolean") return v;
      if (v === 0 || v === 1) return v === 1;
      if (typeof v === "string") {
        const t = v.trim().toLowerCase();
        if (t === "true" || t === "1") return true;
        if (t === "false" || t === "0") return false;
      }
      return v;
    }
    case "int":
    case "bigint":
    case "float":
    case "decimal": {
      if (typeof v === "number") return v;
      if (typeof v === "bigint") return Number(v);
      if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
      return v;
    }
    case "date": {
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      return v;
    }
    case "datetime": {
      if (v instanceof Date) return v.toISOString();
      if (typeof v === "number") return toIso(v) ?? v;
      return v;
    }
    case "time": {
      if (v instanceof Date) return v.toISOString().slice(11, 19);
      return v;
    }
    case "string":
    case "text":
    case "uuid": {
      // una base laxa (SQLite) puede guardar un número en una columna de texto: el POJO lo entrega como texto
      if (typeof v === "number" || typeof v === "bigint" || typeof v === "boolean") return String(v);
      return v;
    }
    default:
      return v;
  }
}

/** La relación, al tipo que declara: 1:1 → objeto (o `null`), 1:n → lista (nunca `null`). */
function normalizaRelacion(rel: RelationDef, v: unknown): unknown {
  if (v === null || v === undefined) return rel.kind === "many" ? [] : null;
  const meta = schemaMeta(resolvePojo(rel.target).schema);
  if (rel.kind === "many") {
    if (!Array.isArray(v)) return v;
    return v.map((x) => (x && typeof x === "object" ? normalizaFila(meta, x as Record<string, unknown>) : x));
  }
  if (typeof v !== "object" || Array.isArray(v)) return v;
  return normalizaFila(meta, v as Record<string, unknown>);
}

/** La fila cruda, normalizada: columnas al tipo que declaran y relaciones al tipo que declaran (baja por el árbol). */
function normalizaFila(meta: SchemaMeta, fila: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fila)) {
    if (meta.isColumn(k)) {
      out[k] = normalizaValor(meta.column(k), v);
      continue;
    }
    if (meta.isRelation(k)) {
      out[k] = normalizaRelacion(meta.relation(k), v);
      continue;
    }
    out[k] = v;
  }
  return out;
}

/** La ruta de un problema: `precio`, `lineas[2].precio` (los índices van entre corchetes). */
function rutaDeCamino(path: ReadonlyArray<PropertyKey>): string {
  let out = "";
  for (const p of path) {
    if (typeof p === "number") {
      out += `[${p}]`;
      continue;
    }
    const s = String(p);
    out += out ? `.${s}` : s;
  }
  return out;
}

/** El campo que falla: el último de la ruta (o la ruta entera si el fallo no tiene campo). */
function campoDeCamino(path: ReadonlyArray<PropertyKey>): string {
  const ultimo = path[path.length - 1];
  if (ultimo === undefined) return "";
  return typeof ultimo === "number" ? String(ultimo) : String(ultimo);
}

/** Los problemas de una fila: el Zod de sus columnas y relaciones contra la fila (normalizada). */
export function problemasDeSalida(meta: SchemaMeta, fila: Record<string, unknown>): ProblemaSalida[] {
  const r = zodSalida(meta.schema).safeParse(normalizaFila(meta, fila));
  if (r.success) return [];
  const issues = r.error.issues as ReadonlyArray<{ path: PropertyKey[]; message: string; code: string; keys?: string[] }>;
  const salida: ProblemaSalida[] = [];
  for (const i of issues) {
    const ruta = rutaDeCamino(i.path);
    if (i.code === "unrecognized_keys") {
      for (const k of i.keys ?? []) {
        salida.push({ campo: k, ruta: ruta ? `${ruta}.${k}` : k, mensaje: `campo desconocido: "${k}"` });
      }
      continue;
    }
    salida.push({ campo: campoDeCamino(i.path), ruta, mensaje: i.message });
  }
  return salida;
}

/** La identidad de la fila (sus pks), sin su contenido: lo que se registra cuando la salida no cumple. */
export function identidadDeFila(meta: SchemaMeta, fila: Record<string, unknown>): string {
  const partes: string[] = [];
  for (const k of meta.pks) {
    const v = fila[k];
    if (v === undefined || v === null) continue;
    partes.push(`${k}=${String(v)}`);
  }
  return partes.length ? partes.join(",") : "(sin pks)";
}
