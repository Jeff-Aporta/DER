/**
 * fns/policy.ts (plugin `tks`) — las REGLAS del tablero: como se normaliza un tipo o un estado, que estados admite un
 * tipo, cuando se cierra un tiquete, que datos valen y quien ve cada tiquete. Funciones PURAS: sin base de datos, sin
 * HTTP y sin reloj (el reloj lo pone el server).
 *
 * - El TIPO y el ESTADO se comparan en MAYUSCULAS: "Mi Tipo", "mi_tipo" y "MITIPO" son el mismo tipo.
 * - La REGLA DE CIERRE la manda la configuracion (`cfg.estadosCierran`): si no hay estados de cierre, decide el usuario.
 * - La VISIBILIDAD: ve el tiquete quien lo creo, quien lo tiene asignado o quien esta en un rol o grupo asignado (`*` = todos).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ProfileAssigned } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { matchesAssigned } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { FieldTk, ListFilters, Tk, TksConfig, TipoFieldTk, TipoTkRow } from "../schemas.ts";
import { CFG_DEFAULT_TK, STATES_CLOSING_TK, STATES_TK } from "../schemas.ts";

/** Texto normalizado del tipo: MAYUSCULAS, sin espacios y con _ (asi "Mi Tipo" y "mi_tipo" son el mismo). */
export function normalizeTipo(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}
/** @deprecated Renombrado a `normalizeTipo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizaTipo = normalizeTipo;


/** El estado normalizado a MAYUSCULAS (el tablero compara sin distinguir mayusculas). */
export function normalizeState(v: string): string { return v.trim().toUpperCase().slice(0, 40); }
/** @deprecated Renombrado a `normalizeState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizaEstado = normalizeState;


/** Fecha ISO valida (o null); una fecha invalida es 400 de validacion. */
export function dateOfTk(v: string | null | undefined, field: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new ValidationError("«" + field + "» no es una fecha valida");
  return new Date(t).toISOString();
}
/** @deprecated Renombrado a `dateOfTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fechaDeTk = dateOfTk;


/** Titulo corto a partir de un texto libre (para el clasificador). */
export function reportTitle(text: string): string {
  const primera = text.trim().split(/\r?\n/)[0]?.trim() ?? "";
  return (primera || "Reporte del cliente").slice(0, 200);
}

/** Quita las claves vacias (una query `?x=undefined` romperia el filtro) y vuelve texto el resto. */
export function cleanFilters(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}
/** @deprecated Renombrado a `cleanFilters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limpiarFiltros = cleanFilters;


/** Filtros de la lista a partir de la query HTTP. */
export function filtersDesdeQuery(query: URLSearchParams): ListFilters {
  const text = (k: string): string | undefined => query.get(k) ?? undefined;
  const number = (k: string): number | undefined => {
    const n = Number(query.get(k));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const bandera = (k: string): boolean => query.get(k) === "true" || query.get(k) === "1";
  const state = text("estado");
  const tipo = text("tipo");
  const priority = text("prioridad");
  const assigned = text("asignado");
  const desde = text("desde");
  const hasta = text("hasta");
  const q = text("q");
  const page = number("page");
  const pageSize = number("pageSize");
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  return { ...(state === undefined ? {} : { estado: state }), ...(tipo === undefined ? {} : { tipo }), ...(priority === undefined ? {} : { prioridad: priority }), ...(assigned === undefined ? {} : { asignado: assigned }), sinAsignar: bandera("sinAsignar"), ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }), ...(q === undefined ? {} : { q }), incluirArchivados: bandera("incluirArchivados"), ...(page === undefined ? {} : { page }), ...(pageSize === undefined ? {} : { pageSize }) };
}
/** @deprecated Renombrado a `filtersDesdeQuery` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtrosDesdeQuery = filtersDesdeQuery;


/** Perfil de la sesion (usuario, roles y grupos) para evaluar las asignaciones. */
export function profileOfTks(session: SessionInfo | null | undefined): ProfileAssigned {
  const claims = (session?.claims ?? {}) as { roles?: unknown; grupos?: unknown };
  const roles = Array.isArray(claims.roles) ? claims.roles.map(String) : session?.role ? [String(session.role)] : [];
  const groups = Array.isArray(claims.grupos) ? claims.grupos.map(String) : [];
  return { usuario: String(session?.id ?? ""), roles, grupos: groups };
}
/** @deprecated Renombrado a `profileOfTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const perfilDeTks = profileOfTks;


/** ¿La sesion ve este tiquete? El creador siempre; los demas, si estan asignados por usuario, rol o grupo (`*` = todos). */
export function visibleEnBoard(tk: Tk, profile: ProfileAssigned): boolean {
  if (tk.iusuario && tk.iusuario === profile.usuario) return true;
  if (tk.iusuarioAsignado && tk.iusuarioAsignado === profile.usuario) return true;
  return matchesAssigned(tk.jasignados, profile);
}
/** @deprecated Renombrado a `visibleEnBoard` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const visibleEnTablero = visibleEnBoard;


/** La regla de cierre: un estado de cierre marca `bfinalizado`; sin estado de cierre, manda lo que ponga el usuario. */
export function ruleOfClosing(cfg: TksConfig, tk: Tk): void {
  const states = cfg.estadosCierran ?? [];
  if (states.length) {
    const actual = normalizeState(String(tk.estado ?? ""));
    tk.bfinalizado = states.some((e) => normalizeState(String(e)) === actual);
  } else if (!cfg.permitirFinalizadoManual) tk.bfinalizado = false;
}
/** @deprecated Renombrado a `ruleOfClosing` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reglaDeCierre = ruleOfClosing;


/** Los estados que admite un tipo (los suyos o, si no declaro, los de fabrica). */
export function allowedStates(t: TipoTkRow | null, cfg: TksConfig): string[] {
  if (t && Array.isArray(t.estados) && t.estados.length) return t.estados.map(normalizeState);
  return (cfg.estados ?? [...STATES_TK]).map(normalizeState);
}

/** Los estados que cierran un tipo (los suyos o los de fabrica). */
export function closingStates(t: TipoTkRow | null, cfg: TksConfig): string[] {
  if (t && Array.isArray(t.cierran) && t.cierran.length) return t.cierran.map(normalizeState);
  return (cfg.estadosCierran ?? [...STATES_CLOSING_TK]).map(normalizeState);
}

/** Un valor encaja con el tipo declarado del campo. */
function valueCumpleTipo(tipo: TipoFieldTk, v: unknown): boolean {
  switch (tipo) {
    case "texto":
      return typeof v === "string";
    case "numero":
      return typeof v === "number" && Number.isFinite(v);
    case "booleano":
      return typeof v === "boolean";
    case "fecha":
    case "fechaHora":
      return typeof v === "string" && !Number.isNaN(Date.parse(v));
    case "lista":
      return Array.isArray(v);
    case "json":
      return typeof v === "object" && v !== null;
    default:
      return false;
  }
}

/** Valida datos contra los campos del tipo: los requeridos existen y cada valor respeta el tipo (y sus opciones). */
export function validateTypeData(fields: FieldTk[] | null, data: unknown): Record<string, unknown> {
  const d = data ?? {};
  if (typeof d !== "object" || d === null || Array.isArray(d)) throw new ValidationError("datos debe ser un objeto JSON");
  const props = d as Record<string, unknown>;
  for (const field of fields ?? []) {
    const v = props[field.clave];
    if (field.requerido && (v === undefined || v === null || v === "")) throw new ValidationError("Falta «" + field.clave + "» (" + field.etiqueta + ")");
    if (v === undefined || v === null) continue;
    if (!valueCumpleTipo(field.tipo, v)) throw new ValidationError("«" + field.clave + "» debe ser " + field.tipo);
    const options = field.opciones ?? [];
    if (options.length && field.tipo === "texto" && !options.includes(String(v))) throw new ValidationError("«" + field.clave + "» solo admite: " + options.join(", "));
    if (options.length && field.tipo === "lista" && !(v as unknown[]).every((x) => options.includes(String(x)))) throw new ValidationError("«" + field.clave + "» solo admite: " + options.join(", "));
  }
  return props;
}

/** Los estados terminales no admiten asignacion ni adopcion. */
export function requireOpenTk(t: Tk, cfg: TksConfig): void {
  if (closingStates(null, cfg).includes(normalizeState(String(t.estado ?? "")))) throw new HttpError(409, "El tiquete esta cerrado o cancelado");
}
/** @deprecated Renombrado a `requireOpenTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const exigirAbiertoTk = requireOpenTk;


/** Configuración efectiva del plugin (la del consumidor sobre la de fábrica). */
export function configDe(cfg: Partial<TksConfig> | undefined): TksConfig {
  return { ...CFG_DEFAULT_TK, ...(cfg ?? {}) };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `reportTitle` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const titleOfReport = reportTitle
/** @deprecated Renombrado a `titleOfReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tituloDeReporte = titleOfReport;
;
/** @deprecated Renombrado a `allowedStates` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const statesAdmmitidos = allowedStates
/** @deprecated Renombrado a `statesAdmmitidos` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadosAdmmitidos = statesAdmmitidos;
;
/** @deprecated Renombrado a `closingStates` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const statesQueCierran = closingStates
/** @deprecated Renombrado a `statesQueCierran` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadosQueCierran = statesQueCierran;
;
/** @deprecated Renombrado a `validateTypeData` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarDataOfTipo = validateTypeData
/** @deprecated Renombrado a `validarDataOfTipo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarDatosDelTipo = validarDataOfTipo;
;
