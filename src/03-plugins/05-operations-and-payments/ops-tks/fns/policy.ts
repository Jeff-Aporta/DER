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
import type { PerfilAsignado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { coincideAsignado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { CampoTk, ListaFiltros, Tk, TksConfig, TipoCampoTk, TipoTkFila } from "../schemas.ts";
import { CFG_DEFECTO_TK, ESTADOS_CIERRE_TK, ESTADOS_TK } from "../schemas.ts";

/** Texto normalizado del tipo: MAYUSCULAS, sin espacios y con _ (asi "Mi Tipo" y "mi_tipo" son el mismo). */
export function normalizaTipo(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}

/** El estado normalizado a MAYUSCULAS (el tablero compara sin distinguir mayusculas). */
export function normalizaEstado(v: string): string { return v.trim().toUpperCase().slice(0, 40); }

/** Fecha ISO valida (o null); una fecha invalida es 400 de validacion. */
export function fechaDeTk(v: string | null | undefined, campo: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new ValidationError("«" + campo + "» no es una fecha valida");
  return new Date(t).toISOString();
}

/** Titulo corto a partir de un texto libre (para el clasificador). */
export function reportTitle(texto: string): string {
  const primera = texto.trim().split(/\r?\n/)[0]?.trim() ?? "";
  return (primera || "Reporte del cliente").slice(0, 200);
}

/** Quita las claves vacias (una query `?x=undefined` romperia el filtro) y vuelve texto el resto. */
export function limpiarFiltros(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/** Filtros de la lista a partir de la query HTTP. */
export function filtrosDesdeQuery(query: URLSearchParams): ListaFiltros {
  const texto = (k: string): string | undefined => query.get(k) ?? undefined;
  const numero = (k: string): number | undefined => {
    const n = Number(query.get(k));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const bandera = (k: string): boolean => query.get(k) === "true" || query.get(k) === "1";
  const estado = texto("estado");
  const tipo = texto("tipo");
  const prioridad = texto("prioridad");
  const asignado = texto("asignado");
  const desde = texto("desde");
  const hasta = texto("hasta");
  const q = texto("q");
  const page = numero("page");
  const pageSize = numero("pageSize");
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  return { ...(estado === undefined ? {} : { estado }), ...(tipo === undefined ? {} : { tipo }), ...(prioridad === undefined ? {} : { prioridad }), ...(asignado === undefined ? {} : { asignado }), sinAsignar: bandera("sinAsignar"), ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }), ...(q === undefined ? {} : { q }), incluirArchivados: bandera("incluirArchivados"), ...(page === undefined ? {} : { page }), ...(pageSize === undefined ? {} : { pageSize }) };
}

/** Perfil de la sesion (usuario, roles y grupos) para evaluar las asignaciones. */
export function perfilDeTks(sesion: SessionInfo | null | undefined): PerfilAsignado {
  const claims = (sesion?.claims ?? {}) as { roles?: unknown; grupos?: unknown };
  const roles = Array.isArray(claims.roles) ? claims.roles.map(String) : sesion?.role ? [String(sesion.role)] : [];
  const grupos = Array.isArray(claims.grupos) ? claims.grupos.map(String) : [];
  return { usuario: String(sesion?.id ?? ""), roles, grupos };
}

/** ¿La sesion ve este tiquete? El creador siempre; los demas, si estan asignados por usuario, rol o grupo (`*` = todos). */
export function visibleEnTablero(tk: Tk, perfil: PerfilAsignado): boolean {
  if (tk.iusuario && tk.iusuario === perfil.usuario) return true;
  if (tk.iusuarioAsignado && tk.iusuarioAsignado === perfil.usuario) return true;
  return coincideAsignado(tk.jasignados, perfil);
}

/** La regla de cierre: un estado de cierre marca `bfinalizado`; sin estado de cierre, manda lo que ponga el usuario. */
export function reglaDeCierre(cfg: TksConfig, tk: Tk): void {
  const estados = cfg.estadosCierran ?? [];
  if (estados.length) {
    const actual = normalizaEstado(String(tk.estado ?? ""));
    tk.bfinalizado = estados.some((e) => normalizaEstado(String(e)) === actual);
  } else if (!cfg.permitirFinalizadoManual) tk.bfinalizado = false;
}

/** Los estados que admite un tipo (los suyos o, si no declaro, los de fabrica). */
export function allowedStates(t: TipoTkFila | null, cfg: TksConfig): string[] {
  if (t && Array.isArray(t.estados) && t.estados.length) return t.estados.map(normalizaEstado);
  return (cfg.estados ?? [...ESTADOS_TK]).map(normalizaEstado);
}

/** Los estados que cierran un tipo (los suyos o los de fabrica). */
export function closingStates(t: TipoTkFila | null, cfg: TksConfig): string[] {
  if (t && Array.isArray(t.cierran) && t.cierran.length) return t.cierran.map(normalizaEstado);
  return (cfg.estadosCierran ?? [...ESTADOS_CIERRE_TK]).map(normalizaEstado);
}

/** Un valor encaja con el tipo declarado del campo. */
function valorCumpleTipo(tipo: TipoCampoTk, v: unknown): boolean {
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
export function validateTypeData(campos: CampoTk[] | null, datos: unknown): Record<string, unknown> {
  const d = datos ?? {};
  if (typeof d !== "object" || d === null || Array.isArray(d)) throw new ValidationError("datos debe ser un objeto JSON");
  const props = d as Record<string, unknown>;
  for (const campo of campos ?? []) {
    const v = props[campo.clave];
    if (campo.requerido && (v === undefined || v === null || v === "")) throw new ValidationError("Falta «" + campo.clave + "» (" + campo.etiqueta + ")");
    if (v === undefined || v === null) continue;
    if (!valorCumpleTipo(campo.tipo, v)) throw new ValidationError("«" + campo.clave + "» debe ser " + campo.tipo);
    const opciones = campo.opciones ?? [];
    if (opciones.length && campo.tipo === "texto" && !opciones.includes(String(v))) throw new ValidationError("«" + campo.clave + "» solo admite: " + opciones.join(", "));
    if (opciones.length && campo.tipo === "lista" && !(v as unknown[]).every((x) => opciones.includes(String(x)))) throw new ValidationError("«" + campo.clave + "» solo admite: " + opciones.join(", "));
  }
  return props;
}

/** Los estados terminales no admiten asignacion ni adopcion. */
export function exigirAbiertoTk(t: Tk, cfg: TksConfig): void {
  if (closingStates(null, cfg).includes(normalizaEstado(String(t.estado ?? "")))) throw new HttpError(409, "El tiquete esta cerrado o cancelado");
}

/** Configuración efectiva del plugin (la del consumidor sobre la de fábrica). */
export function configDe(cfg: Partial<TksConfig> | undefined): TksConfig {
  return { ...CFG_DEFECTO_TK, ...(cfg ?? {}) };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `reportTitle` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tituloDeReporte = reportTitle;
/** @deprecated Renombrado a `allowedStates` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadosAdmmitidos = allowedStates;
/** @deprecated Renombrado a `closingStates` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadosQueCierran = closingStates;
/** @deprecated Renombrado a `validateTypeData` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarDatosDelTipo = validateTypeData;
