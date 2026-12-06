/**
 * Plantillas HTML de las vistas: `cargarTemplate` (por CDN, fijada a SHA, con caché en memoria) y `renderTemplate`
 * (sustituye `{{nombre}}` en texto y atributos, escapa para HTML y falla con un error tipado si falta una variable).
 * DER sólo da el soporte: las plantillas (`<vista>.template.html`) viven en el repo de vistas de cada app.
 *
 * ```ts
 * const html = await cargarTemplate({ url: "https://cdn.jsdelivr.net/gh/org/vistas@main/views/panel.template.html", sha: "0123abc…" });
 * const pagina = renderTemplate(html, { titulo: "Panel", app_id: "7" });
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import type { CargarTemplateOpciones, TemplateRef, ValorTemplate, VariableFaltanteError, VarsTemplate } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";

/** `{{ nombre }}` (con espacios opcionales): letras, dígitos, `_`, `.` y `-`. */
const VARIABLE = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;
/** Ref de jsdelivr: `cdn.jsdelivr.net/gh/<dueño>/<repo>[@ref]/…`. */
const JSDELIVR_GH = /^(https?:\/\/cdn\.jsdelivr\.net\/gh\/[^/@]+\/[^/@]+)(@[^/]+)?\//;
/** Caché en memoria por URL resuelta. */
const cache = new Map<string, string>();
/** Escapes HTML (texto y valores de atributo). */
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };

/** Escapa un valor para HTML (texto y atributos entre comillas): nunca inyecta etiquetas ni cierra el atributo. */
export function escaparHtml(valor: ValorTemplate): string {
  return String(valor).replace(/[&<>"'`]/g, (c) => ESCAPES[c] ?? c);
}

/**
 * La URL efectiva de una plantilla: con `sha`, la ref de jsdelivr se cambia por el SHA (o se añade si no la hay) y un
 * marcador `{sha}` se sustituye. Sin `sha`, la URL tal cual (sin fijar: sólo para desarrollo).
 */
export function resolverUrlTemplate(ref: TemplateRef): string {
  const sha = ref.sha;
  if (!sha) return ref.url;
  if (ref.url.includes("{sha}")) return ref.url.replaceAll("{sha}", sha);
  const m = JSDELIVR_GH.exec(ref.url);
  if (!m) return ref.url;
  return ref.url.replace(JSDELIVR_GH, `${m[1]}@${sha}/`);
}

/** Trae el HTML de una plantilla por CDN; con caché (por defecto) la segunda vez no hay red. Un status no 2xx falla. */
export async function cargarTemplate(opciones: CargarTemplateOpciones): Promise<string> {
  const url = resolverUrlTemplate(opciones);
  const usarCache = opciones.cache ?? true;
  const previa = usarCache ? cache.get(url) : undefined;
  if (previa !== undefined) return previa;
  const traer = opciones.fetch ?? ((u: string): Promise<Response> => fetch(u));
  const res = await traer(url);
  if (!res.ok) throw new Error(`No se pudo cargar la plantilla ${url}: HTTP ${res.status}`);
  const html = await res.text();
  if (usarCache) cache.set(url, html);
  return html;
}

/** Vacía la caché de plantillas (toda, o la de una URL ya resuelta). */
export function limpiarCacheTemplates(url?: string): void {
  if (url === undefined) {
    cache.clear();
    return;
  }
  cache.delete(url);
}

/** Las variables que pide una plantilla (sin repetir, en orden de aparición). */
export function variablesTemplate(html: string): string[] {
  const vistas = new Set<string>();
  for (const m of html.matchAll(VARIABLE)) {
    const nombre = m[1];
    if (nombre) vistas.add(nombre);
  }
  return [...vistas];
}

/** Crea el error tipado de variable faltante. */
function variableFaltante(variables: string[]): VariableFaltanteError {
  const primera = variables[0] ?? "";
  const error = new Error(`Falta la variable de plantilla: ${variables.join(", ")}`);
  error.name = "VariableFaltanteError";
  return Object.assign(error, { codigo: "variable_faltante" as const, variable: primera, variables });
}

/** Guarda de tipo: ¿es el error de variable faltante de `renderTemplate`? */
export function esVariableFaltante(e: unknown): e is VariableFaltanteError {
  return e instanceof Error && "codigo" in e && e.codigo === "variable_faltante";
}

/**
 * Sustituye `{{nombre}}` (en texto y en atributos) por su valor escapado para HTML. Todas las variables que pide la
 * plantilla son obligatorias: si falta alguna, lanza `VariableFaltanteError` (antes de producir HTML a medias).
 */
export function renderTemplate(html: string, vars: VarsTemplate): string {
  const faltan = variablesTemplate(html).filter((v) => !Object.hasOwn(vars, v));
  if (faltan.length) throw variableFaltante(faltan);
  return html.replace(VARIABLE, (_m: string, nombre: string) => escaparHtml(vars[nombre] ?? ""));
}
