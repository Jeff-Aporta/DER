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
import { nonNullable } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { BaseCtx, ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { DatosSello, Propietario, SelloAuditoria } from "./schemas.ts";

/** Columnas de auditoría: se esparcen en el `schema.columns` de cada entidad con dueño. */
export const COLUMNAS_AUDITORIA: Record<string, ColumnDef> = {
  propietario_tipo: { type: "string", length: 20, nonNullable, default: "ninguno", description: "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`." },
  propietario: { type: "string", length: 400, description: "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`." },
  apporigin: { type: "string", length: 120, description: "De qué app vino el alta del registro." },
  iporigin: { type: "string", length: 64, description: "Desde qué IP se hizo el alta del registro." },
  fhcre: { type: "datetime", description: "Cuándo se creó el registro." },
  fhmod: { type: "datetime", description: "Cuándo se modificó por última vez el registro." },
};

/** Dueño de una escritura: la sesión si la hay; si no, la página indicada; si no, nadie. */
export function propietarioDe(session: { id?: string | number} | null | undefined, pagina?: string | null): Propietario {
  if (session?.id !== undefined && session.id !== null) return { propietario_tipo: "usuario", propietario: String(session.id) };
  if (pagina) return { propietario_tipo: "pagina", propietario: pagina.slice(0, 400) };
  return { propietario_tipo: "ninguno", propietario: null };
}

/** Sello de un alta: dueño, origen y fechas. La IP la aporta quien sella (ver `ipReal`, del lado servidor). */
export function selloAlta(ctx: Partial<BaseCtx>, datos: DatosSello = {}): SelloAuditoria {
  const ahora = new Date();
  return { ...propietarioDe(ctx.session as { id?: string } | null | undefined, datos.pagina), apporigin: datos.apporigin?.slice(0, 120) ?? null, iporigin: datos.ip?.slice(0, 64) ?? null, fhcre: ahora, fhmod: ahora };
}

/** Sello de un cambio: solo `fhmod`. */
export function selloCambio(): { fhmod: Date } { return { fhmod: new Date() }; }
