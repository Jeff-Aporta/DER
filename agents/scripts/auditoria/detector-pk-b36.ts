/**
 * Detector `pk-b36`: una pk NUMÉRICA que sale en una URL está prohibida: el id que viaja por la URL debe ser
 * `b36` (texto base 36 que genera el motor) o una clave de negocio de la entidad (texto, la pone la entidad).
 *
 * La regla del autor (8-dic-2026): todo id que pueda aparecer en una URL (rutas REST con `:id`, enlaces, QR, cuturl,
 * compartir, deep links, query params) es `b36`; sólo los ids puramente internos (tablas puente, logs, contadores que
 * nunca salen) pueden quedarse en autoincrement base 10.
 *
 * Una entidad "expuesta" publica el CRUD (`GET/PUT/DELETE <singular>/<pk>`); si además declara `paths` con `pks`, su
 * pk también viaja en esas rutas. Las pks de texto (la clave de la entidad: el slug de la app, el id del usuario, la
 * clave del rol…) NO son de este detector: no las genera el motor y base 36 no les aporta nada.
 */
import type { CtxDetector, EntidadAuditada, Hallazgo, Resultado } from "./schemas.ts";
import type { ColumnDef } from "../../../src/00-common/schemas.ts";
export const nombre = "pk-b36";
export const titulo = "Pk numéricas expuestas en rutas";

/** ¿La columna es numérica (o la genera el motor con autoincrement)? */
function esNumerica(col: { autoincrement?: boolean; type?: string } | undefined): boolean {
  if (!col) return false;
  if (col.autoincrement === true) return true;
  const t = String(col.type ?? "").toLowerCase();
  return t === "int" || t === "bigint" || t === "float" || t === "decimal";
}

/** Las pk de una entidad (las columnas marcadas `pk`, o la `primaryKey` del schema). */
function pksDe(ent: EntidadAuditada | null | undefined): { nombre: string; col: Partial<ColumnDef> }[] {
  const cols = ent?.schema?.columns ?? {};
  const primary = ent?.schema?.primaryKey;
  const nombres: string[] = Array.isArray(primary) && primary.length ? primary : Object.keys(cols).filter((n) => cols[n]?.pk === true);
  return nombres.map((n) => ({ nombre: n, col: cols[n] ?? {} }));
}

/**
 * ¿La pk de la entidad puede aparecer en una URL? La entidad expuesta publica el CRUD (`GET/PUT/DELETE
 * <singular>/<pk>`), salvo que declare `expose` (qué acciones se publican): sin `get`/`put`/`delete` la pk no sale.
 * Una entidad con `paths` que llevan las pks (`pks: true`) también las saca, expuesta o no.
 */
function saleEnUrl(ent: EntidadAuditada | null | undefined): boolean {
  const rutas = ent?.paths ?? {};
  if (Object.values(rutas).some((p) => p && p.pks === true)) return true;
  if (ent?.exposed === false) return false;
  const expose = ent?.expose;
  if (!Array.isArray(expose)) return true;
  return expose.includes("get") || expose.includes("put") || expose.includes("delete");
}

/**
 * @param {{cargados?: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.cargados ?? []) {
    const def = p.def;
    if (!def || !def.entities) continue;
    for (const [clave, ent] of Object.entries(def.entities)) {
      if (!saleEnUrl(ent)) continue;
      const pks = pksDe(ent);
      if (pks.length !== 1) continue;
      for (const { nombre: campo, col } of pks) {
        if (!esNumerica(col)) continue;
        hallazgos.push({
          regla: nombre,
          fichero: p.rel,
          linea: 0,
          mensaje: `la pk '${campo}' de la entidad '${clave}' es numérica y sale en una URL: usa b36 (texto base 36 que genera el motor)`,
          detalle: `${p.rel}#${clave}.${campo}`,
        });
      }
    }
  }
  return { hallazgos };
}
