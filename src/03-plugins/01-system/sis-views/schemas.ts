/**
 * schemas.ts (plugin de vistas) — tipos (uno por línea), contratos Zod y constantes de las plantillas y de las vistas que
 * registra la app (`GET /views/<nombre>`). Sólo `zod`.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import { z } from "zod";
import type { McpPluginDef, SessionInfo, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Valor admitido en una variable de plantilla (se escapa para HTML al sustituir). */
export type ValorTemplate = string | number | boolean;
/** Variables de una plantilla: `{{nombre}}` → valor. */
export type VarsTemplate = Record<string, ValorTemplate>;
/** Dónde vive una plantilla: URL (jsdelivr u otra) y, opcional, el SHA que la fija. */
export type TemplateRef = z.infer<typeof ZTemplateRef>;
/** El `fetch` que usa `cargarTemplate` (inyectable en pruebas). */
export type FetchTemplate = (url: string) => Promise<Response>;
/** Opciones de `cargarTemplate`: `cache` (default `true`) guarda el HTML en memoria por URL resuelta. */
export type LoadTemplateOptions = TemplateRef & { cache?: boolean; fetch?: FetchTemplate};
/** El código del error tipado de variable faltante. */
export const VISTA_CODIGO_VARIABLE_FALTA = "variable_faltante";
/** Error tipado de `renderTemplate`: falta al menos una variable (`variable` es la primera, `variables` todas). */
export type VariableFaltanteError = Error & { codigo: typeof VISTA_CODIGO_VARIABLE_FALTA; variable: string; variables: string[] };
/** El acceso público de una vista (sin sesión: la sirve cualquiera). */
export const VISTA_ACCESO_PUBLICO = "publico";
/** El acceso protegido de una vista (con sesión y, si la hay, la política de la app). */
export const VISTA_ACCESO_PROTEGIDO = "protegido";
/** Los accesos admitidos de una vista. */
export const VISTA_ACCESOS_VISTA = [VISTA_ACCESO_PUBLICO, VISTA_ACCESO_PROTEGIDO] as const;
/** Acceso de una vista: `publico` (sin sesión) o `protegido` (sesión y, si la hay, la política de la app). */
export type AccesoVista = (typeof VISTA_ACCESOS_VISTA)[number];
/** Lo que recibe la vista para calcular sus variables: la sesión (enriquecida), la app, el request y su query. */
export type VistaCtx = { sesion: SessionInfo | null; app: string | null; request: Request; query: URLSearchParams; nombre: string };
/** Política de acceso de una vista protegida: la define la app, nunca DER. */
export type PoliticaVista = (sesion: SessionInfo, app: string | null) => boolean | Promise<boolean>;
/** Variables de una vista calculadas por la app para cada request. */
export type VarsVista = (ctx: VistaCtx) => VarsTemplate | Promise<VarsTemplate>;
/** Enriquece la sesión antes de la política (p. ej. con los roles del plugin `id-roles`). */
export type EnrichSession = (sesion: SessionInfo) => SessionInfo | Promise<SessionInfo>;
/** Una vista registrada por la app: nombre (segmento de `/views/<nombre>`), plantilla, acceso, variables, política y app fija opcional. */
export type VistaDef = z.infer<typeof ZVistaDef>;
/** Configuración JSON del plugin: `login` (URL a la que redirige una vista protegida sin sesión), `loginEndpoint` (el POST de la página de login), `errorHtml` (URL del HTML de error), `loginHtml` (URL del HTML de login) y `cache` (plantillas y páginas en memoria, default `true`). */
export type VistasConfig = { login?: string; loginEndpoint?: string; errorHtml?: string; loginHtml?: string; cache?: boolean};
/** Servicios del plugin (lo que no es JSON): las vistas iniciales, el enriquecedor de sesión y el `fetch` de plantillas y páginas. */
export type VistasServicios = { vistas?: VistaDef[]; enriquecer?: EnrichSession; fetch?: FetchTemplate};
/** Opciones de `cargarPagina`: `cache` (default `true`) guarda el HTML en memoria por URL. */
export type LoadPageOptions = { cache?: boolean; fetch?: FetchTemplate };
/** Opciones de `renderizarVista`: la caché de la plantilla y el `fetch` con el que se trae. */
export type RenderOptions = { cache?: boolean; fetch?: FetchTemplate };
/** La respuesta de un `fetch` de una página remota (error o login): su URL, su status y su HTML. */
export type PaginaRemota = { url: string; status: number; html: string };
/** La decisión que se sirve: la propia vista. */
export const VISTA_TIPO_DECISION_VISTA = "vista";
/** La decisión que se sirve: el login (con redirección si la hay). */
export const VISTA_TIPO_DECISION_LOGIN = "login";
/** La decisión que se sirve: un error. */
export const VISTA_TIPO_DECISION_ERROR = "error";
/** Los tipos de decisión de una petición a una vista. */
export const VISTA_TIPOS_DECISION = [VISTA_TIPO_DECISION_VISTA, VISTA_TIPO_DECISION_LOGIN, VISTA_TIPO_DECISION_ERROR] as const;
/** Qué se sirve ante una petición a una vista: la vista, el login (con redirección si la hay) o un error. */
export type ViewDecision = { tipo: typeof VISTA_TIPO_DECISION_VISTA; vista: VistaDef } | { tipo: typeof VISTA_TIPO_DECISION_LOGIN; redireccion: string | null } | { tipo: typeof VISTA_TIPO_DECISION_ERROR; status: number; mensaje: string };

/**
 * Zod de `TemplateRef` (URL http(s) y SHA de 7 a 40 hex).
 *
 * Sin anotación `ZodType`: su tipo se DERIVA del Zod. Es lo que necesitan los schemas que se ANIDAN (este dentro de
 * `ZVistaDef`): la salida de Zod lleva `undefined` en las props opcionales (así las produce `.optional()`) y el tipo
 * derivado lo dice solo; con `ZodOf<T>` la salida se afloja (las props obligatorias pasan a `T | undefined`) y ya no
 * encaja dentro del schema que la contiene.
 */
export const ZTemplateRef = z.strictObject({ url: z.string().regex(/^https?:\/\//, "La URL de la plantilla debe ser http(s)"), sha: z.string().regex(/^[0-9a-f]{7,40}$/i, "El SHA debe ser hexadecimal (7 a 40)").optional() });
/** Zod de un nombre de vista: un segmento de URL legible. */
export const ZNombreVista = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, "El nombre de la vista es un segmento kebab/snake en minúsculas");
/** Zod de `VistaDef` (las funciones se comprueban como funciones). */
export const ZVistaDef = z.strictObject({ nombre: ZNombreVista, template: ZTemplateRef, acceso: z.enum(VISTA_ACCESOS_VISTA), vars: z.custom<VarsVista>((v) => typeof v === "function", "vars debe ser una función").optional(), politica: z.custom<PoliticaVista>((v) => typeof v === "function", "politica debe ser una función").optional(), app: z.string().min(1).optional() });
/** Zod de `VistasConfig` (las URL de error y de login son http(s)). */
export const ZVistasConfig: ZodOf<VistasConfig> = z.strictObject({ login: z.string().min(1).optional(), loginEndpoint: z.string().min(1).optional(), errorHtml: z.string().regex(/^https?:\/\//, "La URL del HTML de error debe ser http(s)").optional(), loginHtml: z.string().regex(/^https?:\/\//, "La URL del HTML de login debe ser http(s)").optional(), cache: z.boolean().optional() });
/** Zod de `VistasServicios`. */
export const ZVistasServicios: ZodOf<VistasServicios> = z.object({ vistas: z.array(ZVistaDef).optional(), enriquecer: z.custom<EnrichSession>((v) => typeof v === "function", "enriquecer debe ser una función").optional(), fetch: z.custom<FetchTemplate>((v) => typeof v === "function", "fetch debe ser una función").optional() });

/** `{{ nombre }}` (con espacios opcionales): letras, dígitos, `_`, `.` y `-`. */
export const VARIABLE = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;
/** Ref de jsdelivr: `cdn.jsdelivr.net/gh/<dueño>/<repo>[@ref]/…`. */
export const JSDELIVR_GH = /^(https?:\/\/cdn\.jsdelivr\.net\/gh\/[^/@]+\/[^/@]+)(@[^/]+)?\//;
/** Escapes HTML (texto y valores de atributo). */
export const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };

/** La clave del estado del plugin donde viven las vistas registradas. */
export const CLAVE_VISTAS = "vistas";
/** Status HTTP: la respuesta con el HTML de la vista. */
export const VISTA_HTTP_OK = 200;
/** Status HTTP: el último status de la familia 2xx (el rango válido de una página remota). */
export const VISTA_HTTP_FIN_2XX = 299;
/** Status HTTP: la redirección al login. */
export const VISTA_HTTP_REDIRECCION = 302;
/** Status HTTP: falta la sesión. */
export const VISTA_HTTP_SIN_SESION = 401;
/** Status HTTP: la sesión no tiene permiso para la vista. */
export const VISTA_HTTP_SIN_PERMISO = 403;
/** Status HTTP: la vista no existe. */
export const VISTA_HTTP_NO_EXISTE = 404;
/** Status HTTP: fallo del servidor (una variable de la plantilla que falta). */
export const VISTA_HTTP_FALLO = 500;
/** El mensaje que se responde cuando falta la sesión. */
export const VISTA_MSG_SIN_SESION = "Necesitas iniciar sesión";
/** El mensaje que se responde cuando la sesión no tiene permiso para la vista. */
export const VISTA_MSG_SIN_PERMISO = "No tienes permiso para ver esta vista";
/** El mensaje que se responde cuando la vista no existe (va con el nombre detrás). */
export const VISTA_MSG_NO_EXISTE = "No existe la vista";
/** El mensaje de una variable que falta (va con el nombre de la vista y el de las variables detrás). */
export const VISTA_MSG_VARIABLE_FALTA = "no recibió la variable";
/** El endpoint de login por defecto (si el consumidor no declara `cfg.loginEndpoint`). */
export const VISTA_LOGIN_ENDPOINT_POR_DEFECTO = "/api/usuarios/login";
/** La cabecera `content-type` de una respuesta HTML. */
export const VISTA_TIPO_HTML = "text/html; charset=utf-8";
/** La cabecera `content-type` de una respuesta de texto. */
export const VISTA_TIPO_TEXTO = "text/plain; charset=utf-8";
/** La cabecera `cache-control` que impide que un intermediario guarde la respuesta. */
export const VISTA_CACHE_NO_STORE = "no-store";
/** La cabecera `location` de la redirección al login. */
export const VISTA_CABECERA_LOCATION = "location";

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_VISTAS: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["vista"],
  descripciones: {
    vista: "El HTML de una vista registrada por la app (plantilla por CDN con su SHA y sus variables).",
    registrar: "Registra (o reemplaza) una vista: nombre, plantilla, acceso, variables y política (operación del servidor).",
    vistas: "Los nombres de las vistas registradas en el servidor.",
    renderizar: "Renderiza una vista en proceso (plantilla por CDN y las variables de la app), sin aplicar la política.",
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `LoadTemplateOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CargarTemplateOpciones = LoadTemplateOptions;
/** @deprecated Renombrado a `EnrichSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EnriquecerSesion = EnrichSession;
/** @deprecated Renombrado a `LoadPageOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CargarPaginaOpciones = LoadPageOptions;
/** @deprecated Renombrado a `RenderOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RenderOpciones = RenderOptions;
/** @deprecated Renombrado a `ViewDecision` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DecisionVista = ViewDecision;
