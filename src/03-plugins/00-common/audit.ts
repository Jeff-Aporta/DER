/**
 * Auditoría común de las entidades con dueño (archivos, errores…): UNA definición de las columnas y de cómo se sellan.
 * `propietario_tipo` dice qué es el dueño (`usuario`, `pagina` con su ruta, o `ninguno`) y `propietario` lo identifica;
 * `apporigin`, `iporigin`, `fhcre` y `fhmod` dicen de dónde vino y cuándo se escribió.
 *
 * ```ts
 * schema: { columns: { ierror: { type: "int", pk, autoincrement }, ...COLUMNAS_AUDITORIA } }
 * const sello = selloAlta(ctx, { apporigin: "mi-app", pagina: "/panel" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { nonNullable } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { BaseCtx, ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { DataStamp, Owner, StampAudit } from "./schemas.ts";

/** Columnas de auditoría: se esparcen en el `schema.columns` de cada entidad con dueño. */
export const COLUMNS_AUDIT: Record<string, ColumnDef> = {
  propietario_tipo: { type: "string", length: 20, nonNullable, default: "ninguno", description: "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`." },
  propietario: { type: "string", length: 400, description: "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`." },
  apporigin: { type: "string", length: 120, description: "De qué app vino el alta del registro." },
  iporigin: { type: "string", length: 64, description: "Desde qué IP se hizo el alta del registro." },
  fhcre: { type: "datetime", description: "Cuándo se creó el registro." },
  fhmod: { type: "datetime", description: "Cuándo se modificó por última vez el registro." },
}
/** @deprecated Renombrado a `COLUMNS_AUDIT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COLUMNAS_AUDITORIA = COLUMNS_AUDIT;
;

/** Dueño de una escritura: la sesión si la hay; si no, la página indicada; si no, nadie. */
export function ownerOf(session: { id?: string | number} | null | undefined, page?: string | null): Owner {
  if (session?.id !== undefined && session.id !== null) return { propietario_tipo: "usuario", propietario: String(session.id) };
  if (page) return { propietario_tipo: "pagina", propietario: page.slice(0, 400) };
  return { propietario_tipo: "ninguno", propietario: null };
}
/** @deprecated Renombrado a `ownerOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const propietarioDe = ownerOf;


/** Sello de un alta: dueño, origen y fechas. La IP la aporta quien sella (ver `ipReal`, del lado servidor). */
export function stampSignup(ctx: Partial<BaseCtx>, data: DataStamp = {}): StampAudit {
  const ahora = new Date();
  return { ...ownerOf(ctx.session as { id?: string } | null | undefined, data.pagina), apporigin: data.apporigin?.slice(0, 120) ?? null, iporigin: data.ip?.slice(0, 64) ?? null, fhcre: ahora, fhmod: ahora };
}
/** @deprecated Renombrado a `stampSignup` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const selloAlta = stampSignup;


/** Sello de un cambio: solo `fhmod`. */
export function stampChange(): { fhmod: Date } { return { fhmod: new Date() }; }
/** @deprecated Renombrado a `stampChange` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const selloCambio = stampChange;

