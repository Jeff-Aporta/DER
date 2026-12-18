/**
 * Piezas comunes de los plugins "sociales" (mensajes, calificaciones, reacciones): las columnas que se repiten y la
 * lógica del índice de un hilo. Así los cuatro se comportan igual sin atarse entre sí: cada plugin es autónomo y el
 * consumidor puede instalar uno, todos o ninguno.
 *
 * - `COLUMNAS_ESPACIO`: la entidad referenciada (espacio + id), sin FK: la coherencia la mantiene el sistema.
 * - `COLUMNAS_VOTO`: lo de un voto por usuario (calificaciones y reacciones).
 * - `COLUMNAS_MENSAJE`: lo de un mensaje (índice en el hilo, historial, cita, autor).
 * - Índice: `x`, `x.y`, `x.y.z`…; el padre de `10.0` es `10` y el de `10` no existe.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { list, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Assigned, ProfileAssigned } from "./schemas.ts";

/** Columnas que apuntan a la entidad referenciada: el espacio y su id (definiciones abiertas, sin restricciones). */
export const COLUMNS_SPACE: Record<string, ColumnDef> = {
  tdespacio: { type: "string", pk, length: 60, listar: list, description: "Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK." },
  iref: { type: "string", pk, length: 120, listar: list, description: "Identificador de la entidad referenciada dentro de su tipo de contexto." },
}
/** @deprecated Renombrado a `COLUMNS_SPACE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COLUMNAS_ESPACIO = COLUMNS_SPACE;
;

/** Columnas de un voto por usuario (calificaciones y reacciones): la PK es espacio + referencia + usuario. */
export const COLUMNS_VOTE: Record<string, ColumnDef> = {
  ...COLUMNS_SPACE,
  iusuario: { type: "string", pk, length: 120, listar: list, description: "Usuario que emite el voto; es el de la sesión." },
}
/** @deprecated Renombrado a `COLUMNS_VOTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COLUMNAS_VOTO = COLUMNS_VOTE;
;

/** Columnas de una reacción: la PK es espacio + referencia + usuario + TIPO (una persona puede dejar varias). */
export const COLUMNS_REACCION: Record<string, ColumnDef> = {
  ...COLUMNS_SPACE,
  iusuario: { type: "string", pk, length: 120, listar: list, description: "Usuario que reaccionó; es el de la sesión." },
  reaccion: { type: "string", pk, length: 64, listar: list, description: "Tipo de reacción: el código del catálogo de la app o el propio emoji." },
}
/** @deprecated Renombrado a `COLUMNS_REACCION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COLUMNAS_REACCION = COLUMNS_REACCION;
;

/** Columnas de un mensaje: su índice en el hilo, el historial de contenido, la cita y el autor. */
export const COLUMNS_MESSAGE: Record<string, ColumnDef> = {
  imensaje: { type: "string", pk, length: 300, listar: list, description: "Índice del mensaje en el hilo (`0`, `1`, `10.0`, `10.0.1`…); el padre de `10.0` es `10`." },
  jcontenido: { type: "json", description: "Historial de versiones del contenido del mensaje; la última es la vigente." },
  indexcita: { type: "string", length: 300, listar: list, description: "Índice del mensaje que este cita, si responde citando otro del mismo hilo." },
  bactivo: { type: "bool", default: true, listar: list, description: "Si el mensaje está activo (visible); verdadero por defecto." },
  iusuario: { type: "string", length: 120, listar: list, description: "Autor del mensaje; por defecto el de la sesión, aunque quien publica puede fijarlo." },
}
/** @deprecated Renombrado a `COLUMNS_MESSAGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COLUMNAS_MENSAJE = COLUMNS_MESSAGE;
;

/** Segmentos numéricos de un índice (`10.0.1` → `[10, 0, 1]`). Un índice inválido da `[]`. */
export function segmentosIndex(index: string): number[] {
  if (!/^\d+(\.\d+)*$/.test(index)) return [];
  return index.split(".").map((s) => Number(s));
}
/** @deprecated Renombrado a `segmentosIndex` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const segmentosIndice = segmentosIndex;


/** Índice padre de un índice (`10.0.1` → `10.0`; `10` → `null`). */
export function parentIndex(index: string): string | null {
  const segs = segmentosIndex(index);
  if (segs.length < 2) return null;
  return segs.slice(0, -1).join(".");
}

/** Índice hijo `n` de un padre (`10` + 0 → `10.0`; sin padre → `0`). */
export function childIndex(parent: string | null, n: number): string {
  return parent ? `${parent}.${n}` : String(n);
}

/** Compara dos índices por sus segmentos (numérico): el de más niveles va después. */
export function compareIndices(a: string, b: string): number {
  const sa = segmentosIndex(a);
  const sb = segmentosIndex(b);
  const n = Math.min(sa.length, sb.length);
  for (let i = 0; i < n; i++) {
    const d = (sa[i] ?? 0) - (sb[i] ?? 0);
    if (d !== 0) return d;
  }
  return sa.length - sb.length;
}
/** @deprecated Renombrado a `compareIndices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const compararIndices = compareIndices;


/** ¿`indice` es descendiente de `prefijo`? (`10.0.1` lo es de `10` y de `10.0`). */
export function esDescendant(index: string, prefix: string): boolean {
  if (!index.startsWith(`${prefix}.`)) return false;
  return segmentosIndex(index).length > segmentosIndex(prefix).length;
}
/** @deprecated Renombrado a `esDescendant` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esDescendiente = esDescendant;


/**
 * ¿El perfil de la sesión tiene acceso por las asignaciones? `*` en grupos significa todos.
 * Sin asignación (o sin ninguna que coincida) no hay acceso: el creador lo tiene aparte.
 */
export function matchesAssigned(assigned: Assigned | null | undefined, profile: ProfileAssigned): boolean {
  if (!assigned) return false;
  const groups = assigned.grupos ?? [];
  if (groups.includes("*")) return true;
  if ((assigned.usuarios ?? []).includes(profile.usuario)) return true;
  if ((assigned.roles ?? []).some((r) => (profile.roles ?? []).includes(r))) return true;
  if (groups.some((g) => (profile.grupos ?? []).includes(g))) return true;
  return false;
}
/** @deprecated Renombrado a `matchesAssigned` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const coincideAsignado = matchesAssigned;

