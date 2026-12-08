/**
 * schemas.ts (plugin de vistas) — tipos (uno por línea), contratos Zod y constantes de las plantillas y de las vistas que
 * registra la app (`GET /views/<nombre>`). Sólo `zod`.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import { z } from "zod";
import type { McpPluginDef, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Valor admitido en una variable de plantilla (se escapa para HTML al sustituir). */
export type ValorTemplate = string | number | boolean;
/** Variables de una plantilla: `{{nombre}}` → valor. */
export type VarsTemplate = Record<string, ValorTemplate>;
/** Dónde vive una plantilla: URL (jsdelivr u otra) y, opcional, el SHA que la fija. */
export type TemplateRef = { url: string; sha?: string};
/** El `fetch` que usa `cargarTemplate` (inyectable en pruebas). */
export type FetchTemplate = (url: string) => Promise<Response>;
/** Opciones de `cargarTemplate`: `cache` (default `true`) guarda el HTML en memoria por URL resuelta. */
export type CargarTemplateOpciones = TemplateRef & { cache?: boolean; fetch?: FetchTemplate};
/** Error tipado de `renderTemplate`: falta al menos una variable (`variable` es la primera, `variables` todas). */
export type VariableFaltanteError = Error & { codigo: "variable_faltante"; variable: string; variables: string[] };
/** Acceso de una vista: `publico` (sin sesión) o `protegido` (sesión y, si la hay, la política de la app). */
export type AccesoVista = "publico" | "protegido";
/** Lo que recibe la vista para calcular sus variables: la sesión (enriquecida), la app, el request y su query. */
export type VistaCtx = { sesion: SessionInfo | null; app: string | null; request: Request; query: URLSearchParams; nombre: string };
/** Política de acceso de una vista protegida: la define la app, nunca DER. */
export type PoliticaVista = (sesion: SessionInfo, app: string | null) => boolean | Promise<boolean>;
/** Variables de una vista calculadas por la app para cada request. */
export type VarsVista = (ctx: VistaCtx) => VarsTemplate | Promise<VarsTemplate>;
/** Enriquece la sesión antes de la política (p. ej. con los roles del plugin `id-roles`). */
export type EnriquecerSesion = (sesion: SessionInfo) => SessionInfo | Promise<SessionInfo>;
/** Una vista registrada por la app: nombre (segmento de `/views/<nombre>`), plantilla, acceso, variables, política y app fija opcional. */
export type VistaDef = { nombre: string; template: TemplateRef; acceso: AccesoVista; vars?: VarsVista; politica?: PoliticaVista; app?: string};
/** Configuración JSON del plugin: `login` (URL a la que redirige una vista protegida sin sesión), `loginEndpoint` (el POST de la página de login), `errorHtml` (URL del HTML de error), `loginHtml` (URL del HTML de login) y `cache` (plantillas y páginas en memoria, default `true`). */
export type VistasConfig = { login?: string; loginEndpoint?: string; errorHtml?: string; loginHtml?: string; cache?: boolean};
/** Servicios del plugin (lo que no es JSON): las vistas iniciales, el enriquecedor de sesión y el `fetch` de plantillas y páginas. */
export type VistasServicios = { vistas?: VistaDef[]; enriquecer?: EnriquecerSesion; fetch?: FetchTemplate};
/** Opciones de `cargarPagina`: `cache` (default `true`) guarda el HTML en memoria por URL. */
export type CargarPaginaOpciones = { cache?: boolean; fetch?: FetchTemplate };
/** Opciones de `renderizarVista`: la caché de la plantilla y el `fetch` con el que se trae. */
export type RenderOpciones = { cache?: boolean; fetch?: FetchTemplate };
/** La respuesta de un `fetch` de una página remota (error o login): su URL, su status y su HTML. */
export type PaginaRemota = { url: string; status: number; html: string };
/** Qué se sirve ante una petición a una vista: la vista, el login (con redirección si la hay) o un error. */
export type DecisionVista = { tipo: "vista"; vista: VistaDef } | { tipo: "login"; redireccion: string | null } | { tipo: "error"; status: number; mensaje: string };

/** Zod de `TemplateRef` (URL http(s) y SHA de 7 a 40 hex). */
export const ZTemplateRef: z.ZodType<TemplateRef> = z.strictObject({ url: z.string().regex(/^https?:\/\//, "La URL de la plantilla debe ser http(s)"), sha: z.string().regex(/^[0-9a-f]{7,40}$/i, "El SHA debe ser hexadecimal (7 a 40)").optional() });
/** Zod de un nombre de vista: un segmento de URL legible. */
export const ZNombreVista = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, "El nombre de la vista es un segmento kebab/snake en minúsculas");
/** Zod de `VistaDef` (las funciones se comprueban como funciones). */
export const ZVistaDef: z.ZodType<VistaDef> = z.strictObject({ nombre: ZNombreVista, template: ZTemplateRef, acceso: z.enum(["publico", "protegido"]), vars: z.custom<VarsVista>((v) => typeof v === "function", "vars debe ser una función").optional(), politica: z.custom<PoliticaVista>((v) => typeof v === "function", "politica debe ser una función").optional(), app: z.string().min(1).optional() });
/** Zod de `VistasConfig` (las URL de error y de login son http(s)). */
export const ZVistasConfig: z.ZodType<VistasConfig> = z.strictObject({ login: z.string().min(1).optional(), loginEndpoint: z.string().min(1).optional(), errorHtml: z.string().regex(/^https?:\/\//, "La URL del HTML de error debe ser http(s)").optional(), loginHtml: z.string().regex(/^https?:\/\//, "La URL del HTML de login debe ser http(s)").optional(), cache: z.boolean().optional() });
/** Zod de `VistasServicios`. */
export const ZVistasServicios: z.ZodType<VistasServicios> = z.object({ vistas: z.array(ZVistaDef).optional(), enriquecer: z.custom<EnriquecerSesion>((v) => typeof v === "function", "enriquecer debe ser una función").optional(), fetch: z.custom<FetchTemplate>((v) => typeof v === "function", "fetch debe ser una función").optional() });

/** `{{ nombre }}` (con espacios opcionales): letras, dígitos, `_`, `.` y `-`. */
export const VARIABLE = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;
/** Ref de jsdelivr: `cdn.jsdelivr.net/gh/<dueño>/<repo>[@ref]/…`. */
export const JSDELIVR_GH = /^(https?:\/\/cdn\.jsdelivr\.net\/gh\/[^/@]+\/[^/@]+)(@[^/]+)?\//;
/** Escapes HTML (texto y valores de atributo). */
export const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_VISTAS: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["vista"],
  descripciones: {
    vista: "El HTML de una vista registrada por la app (plantilla por CDN y sus variables).",
  },
};
