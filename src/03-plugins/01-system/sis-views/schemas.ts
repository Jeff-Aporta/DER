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
export type ValueTemplate = string | number | boolean;
/** @deprecated Renombrado a `ValueTemplate` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ValorTemplate = ValueTemplate;

/** Variables de una plantilla: `{{nombre}}` → valor. */
export type VarsTemplate = Record<string, ValueTemplate>;
/** Dónde vive una plantilla: URL (jsdelivr u otra) y, opcional, el SHA que la fija. */
export type TemplateRef = z.infer<typeof ZTemplateRef>;
/** El `fetch` que usa `cargarTemplate` (inyectable en pruebas). */
export type FetchTemplate = (url: string) => Promise<Response>;
/** Opciones de `cargarTemplate`: `cache` (default `true`) guarda el HTML en memoria por URL resuelta. */
export type LoadTemplateOptions = TemplateRef & { cache?: boolean; fetch?: FetchTemplate};
/** El código del error tipado de variable faltante. */
export const VIEW_CODE_VARIABLE_MISSING = "variable_faltante"
/** @deprecated Renombrado a `VIEW_CODE_VARIABLE_MISSING` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_CODIGO_VARIABLE_FALTA = VIEW_CODE_VARIABLE_MISSING;
;
/** Error tipado de `renderTemplate`: falta al menos una variable (`variable` es la primera, `variables` todas). */
export type VariableMissingError = Error & { codigo: typeof VIEW_CODE_VARIABLE_MISSING; variable: string; variables: string[] };
/** @deprecated Renombrado a `VariableMissingError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VariableFaltanteError = VariableMissingError;

/** El acceso público de una vista (sin sesión: la sirve cualquiera). */
export const VIEW_ACCESS_PUBLIC = "publico"
/** @deprecated Renombrado a `VIEW_ACCESS_PUBLIC` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_ACCESO_PUBLICO = VIEW_ACCESS_PUBLIC;
;
/** El acceso protegido de una vista (con sesión y, si la hay, la política de la app). */
export const VIEW_ACCESS_PROTECTED = "protegido"
/** @deprecated Renombrado a `VIEW_ACCESS_PROTECTED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_ACCESO_PROTEGIDO = VIEW_ACCESS_PROTECTED;
;
/** Los accesos admitidos de una vista. */
export const VIEW_ACCESSES_VIEW = [VIEW_ACCESS_PUBLIC, VIEW_ACCESS_PROTECTED] as const
/** @deprecated Renombrado a `VIEW_ACCESSES_VIEW` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_ACCESOS_VISTA = VIEW_ACCESSES_VIEW;
;
/** Acceso de una vista: `publico` (sin sesión) o `protegido` (sesión y, si la hay, la política de la app). */
export type AccessView = (typeof VIEW_ACCESSES_VIEW)[number];
/** @deprecated Renombrado a `AccessView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccesoVista = AccessView;

/** Lo que recibe la vista para calcular sus variables: la sesión (enriquecida), la app, el request y su query. */
export type ViewCtx = { sesion: SessionInfo | null; app: string | null; request: Request; query: URLSearchParams; nombre: string };
/** @deprecated Renombrado a `ViewCtx` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VistaCtx = ViewCtx;

/** Política de acceso de una vista protegida: la define la app, nunca DER. */
export type PoliticaView = (sesion: SessionInfo, app: string | null) => boolean | Promise<boolean>;
/** @deprecated Renombrado a `PoliticaView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PoliticaVista = PoliticaView;

/** Variables de una vista calculadas por la app para cada request. */
export type VarsView = (ctx: ViewCtx) => VarsTemplate | Promise<VarsTemplate>;
/** @deprecated Renombrado a `VarsView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VarsVista = VarsView;

/** Enriquece la sesión antes de la política (p. ej. con los roles del plugin `id-roles`). */
export type EnrichSession = (sesion: SessionInfo) => SessionInfo | Promise<SessionInfo>;
/** Una vista registrada por la app: nombre (segmento de `/views/<nombre>`), plantilla, acceso, variables, política y app fija opcional. */
export type ViewDef = z.infer<typeof ZViewDef>;
/** @deprecated Renombrado a `ViewDef` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VistaDef = ViewDef;

/** Configuración JSON del plugin: `login` (URL a la que redirige una vista protegida sin sesión), `loginEndpoint` (el POST de la página de login), `errorHtml` (URL del HTML de error), `loginHtml` (URL del HTML de login) y `cache` (plantillas y páginas en memoria, default `true`). */
export type ViewsConfig = { login?: string; loginEndpoint?: string; errorHtml?: string; loginHtml?: string; cache?: boolean};
/** @deprecated Renombrado a `ViewsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VistasConfig = ViewsConfig;

/** Servicios del plugin (lo que no es JSON): las vistas iniciales, el enriquecedor de sesión y el `fetch` de plantillas y páginas. */
export type ViewsServices = { vistas?: ViewDef[]; enriquecer?: EnrichSession; fetch?: FetchTemplate};
/** @deprecated Renombrado a `ViewsServices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VistasServicios = ViewsServices;

/** Opciones de `cargarPagina`: `cache` (default `true`) guarda el HTML en memoria por URL. */
export type LoadPageOptions = { cache?: boolean; fetch?: FetchTemplate };
/** Opciones de `renderizarVista`: la caché de la plantilla y el `fetch` con el que se trae. */
export type RenderOptions = { cache?: boolean; fetch?: FetchTemplate };
/** La respuesta de un `fetch` de una página remota (error o login): su URL, su status y su HTML. */
export type PageRemote = { url: string; status: number; html: string };
/** @deprecated Renombrado a `PageRemote` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaRemota = PageRemote;

/** La decisión que se sirve: la propia vista. */
export const VIEW_TIPO_DECISION_VIEW = "vista"
/** @deprecated Renombrado a `VIEW_TIPO_DECISION_VIEW` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_TIPO_DECISION_VISTA = VIEW_TIPO_DECISION_VIEW;
;
/** La decisión que se sirve: el login (con redirección si la hay). */
export const VIEW_TIPO_DECISION_LOGIN = "login"
/** @deprecated Renombrado a `VIEW_TIPO_DECISION_LOGIN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_TIPO_DECISION_LOGIN = VIEW_TIPO_DECISION_LOGIN;
;
/** La decisión que se sirve: un error. */
export const VIEW_TIPO_DECISION_ERROR = "error"
/** @deprecated Renombrado a `VIEW_TIPO_DECISION_ERROR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_TIPO_DECISION_ERROR = VIEW_TIPO_DECISION_ERROR;
;
/** Los tipos de decisión de una petición a una vista. */
export const VIEW_TIPOS_DECISION = [VIEW_TIPO_DECISION_VIEW, VIEW_TIPO_DECISION_LOGIN, VIEW_TIPO_DECISION_ERROR] as const
/** @deprecated Renombrado a `VIEW_TIPOS_DECISION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_TIPOS_DECISION = VIEW_TIPOS_DECISION;
;
/** Qué se sirve ante una petición a una vista: la vista, el login (con redirección si la hay) o un error. */
export type ViewDecision = { tipo: typeof VIEW_TIPO_DECISION_VIEW; vista: ViewDef } | { tipo: typeof VIEW_TIPO_DECISION_LOGIN; redireccion: string | null } | { tipo: typeof VIEW_TIPO_DECISION_ERROR; status: number; mensaje: string };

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
export const ZNameView = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, "El nombre de la vista es un segmento kebab/snake en minúsculas")
/** @deprecated Renombrado a `ZNameView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZNombreVista = ZNameView;
;
/** Zod de `VistaDef` (las funciones se comprueban como funciones). */
export const ZViewDef = z.strictObject({ nombre: ZNameView, template: ZTemplateRef, acceso: z.enum(VIEW_ACCESSES_VIEW), vars: z.custom<VarsView>((v) => typeof v === "function", "vars debe ser una función").optional(), politica: z.custom<PoliticaView>((v) => typeof v === "function", "politica debe ser una función").optional(), app: z.string().min(1).optional() })
/** @deprecated Renombrado a `ZViewDef` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZVistaDef = ZViewDef;
;
/** Zod de `VistasConfig` (las URL de error y de login son http(s)). */
export const ZViewsConfig: ZodOf<ViewsConfig> = z.strictObject({ login: z.string().min(1).optional(), loginEndpoint: z.string().min(1).optional(), errorHtml: z.string().regex(/^https?:\/\//, "La URL del HTML de error debe ser http(s)").optional(), loginHtml: z.string().regex(/^https?:\/\//, "La URL del HTML de login debe ser http(s)").optional(), cache: z.boolean().optional() })
/** @deprecated Renombrado a `ZViewsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZVistasConfig = ZViewsConfig;
;
/** Zod de `VistasServicios`. */
export const ZViewsServices: ZodOf<ViewsServices> = z.object({ vistas: z.array(ZViewDef).optional(), enriquecer: z.custom<EnrichSession>((v) => typeof v === "function", "enriquecer debe ser una función").optional(), fetch: z.custom<FetchTemplate>((v) => typeof v === "function", "fetch debe ser una función").optional() })
/** @deprecated Renombrado a `ZViewsServices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZVistasServicios = ZViewsServices;
;

/** `{{ nombre }}` (con espacios opcionales): letras, dígitos, `_`, `.` y `-`. */
export const VARIABLE = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;
/** Ref de jsdelivr: `cdn.jsdelivr.net/gh/<dueño>/<repo>[@ref]/…`. */
export const JSDELIVR_GH = /^(https?:\/\/cdn\.jsdelivr\.net\/gh\/[^/@]+\/[^/@]+)(@[^/]+)?\//;
/** Escapes HTML (texto y valores de atributo). */
export const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };

/** La clave del estado del plugin donde viven las vistas registradas. */
export const KEY_VIEWS = "vistas"
/** @deprecated Renombrado a `KEY_VIEWS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CLAVE_VISTAS = KEY_VIEWS;
;
/** Status HTTP: la respuesta con el HTML de la vista. */
export const VIEW_HTTP_OK = 200
/** @deprecated Renombrado a `VIEW_HTTP_OK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_OK = VIEW_HTTP_OK;
;
/** Status HTTP: el último status de la familia 2xx (el rango válido de una página remota). */
export const VIEW_HTTP_END_2XX = 299
/** @deprecated Renombrado a `VIEW_HTTP_END_2XX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_FIN_2XX = VIEW_HTTP_END_2XX;
;
/** Status HTTP: la redirección al login. */
export const VIEW_HTTP_REDIRECT = 302
/** @deprecated Renombrado a `VIEW_HTTP_REDIRECT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_REDIRECCION = VIEW_HTTP_REDIRECT;
;
/** Status HTTP: falta la sesión. */
export const VIEW_HTTP_WITHOUT_SESSION = 401
/** @deprecated Renombrado a `VIEW_HTTP_WITHOUT_SESSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_SIN_SESION = VIEW_HTTP_WITHOUT_SESSION;
;
/** Status HTTP: la sesión no tiene permiso para la vista. */
export const VIEW_HTTP_WITHOUT_PERMISSION = 403
/** @deprecated Renombrado a `VIEW_HTTP_WITHOUT_PERMISSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_SIN_PERMISO = VIEW_HTTP_WITHOUT_PERMISSION;
;
/** Status HTTP: la vista no existe. */
export const VIEW_HTTP_NO_EXISTS = 404
/** @deprecated Renombrado a `VIEW_HTTP_NO_EXISTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_NO_EXISTE = VIEW_HTTP_NO_EXISTS;
;
/** Status HTTP: fallo del servidor (una variable de la plantilla que falta). */
export const VIEW_HTTP_FAILURE = 500
/** @deprecated Renombrado a `VIEW_HTTP_FAILURE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_HTTP_FALLO = VIEW_HTTP_FAILURE;
;
/** El mensaje que se responde cuando falta la sesión. */
export const VIEW_MSG_WITHOUT_SESSION = "Necesitas iniciar sesión"
/** @deprecated Renombrado a `VIEW_MSG_WITHOUT_SESSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_MSG_SIN_SESION = VIEW_MSG_WITHOUT_SESSION;
;
/** El mensaje que se responde cuando la sesión no tiene permiso para la vista. */
export const VIEW_MSG_WITHOUT_PERMISSION = "No tienes permiso para ver esta vista"
/** @deprecated Renombrado a `VIEW_MSG_WITHOUT_PERMISSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_MSG_SIN_PERMISO = VIEW_MSG_WITHOUT_PERMISSION;
;
/** El mensaje que se responde cuando la vista no existe (va con el nombre detrás). */
export const VIEW_MSG_NO_EXISTS = "No existe la vista"
/** @deprecated Renombrado a `VIEW_MSG_NO_EXISTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_MSG_NO_EXISTE = VIEW_MSG_NO_EXISTS;
;
/** El mensaje de una variable que falta (va con el nombre de la vista y el de las variables detrás). */
export const VIEW_MSG_VARIABLE_MISSING = "no recibió la variable"
/** @deprecated Renombrado a `VIEW_MSG_VARIABLE_MISSING` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_MSG_VARIABLE_FALTA = VIEW_MSG_VARIABLE_MISSING;
;
/** El endpoint de login por defecto (si el consumidor no declara `cfg.loginEndpoint`). */
export const VIEW_LOGIN_ENDPOINT_POR_DEFAULT = "/api/usuarios/login"
/** @deprecated Renombrado a `VIEW_LOGIN_ENDPOINT_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_LOGIN_ENDPOINT_POR_DEFECTO = VIEW_LOGIN_ENDPOINT_POR_DEFAULT;
;
/** La cabecera `content-type` de una respuesta HTML. */
export const VIEW_TIPO_HTML = "text/html; charset=utf-8"
/** @deprecated Renombrado a `VIEW_TIPO_HTML` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_TIPO_HTML = VIEW_TIPO_HTML;
;
/** La cabecera `content-type` de una respuesta de texto. */
export const VIEW_TIPO_TEXT = "text/plain; charset=utf-8"
/** @deprecated Renombrado a `VIEW_TIPO_TEXT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_TIPO_TEXTO = VIEW_TIPO_TEXT;
;
/** La cabecera `cache-control` que impide que un intermediario guarde la respuesta. */
export const VIEW_CACHE_NO_STORE = "no-store"
/** @deprecated Renombrado a `VIEW_CACHE_NO_STORE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_CACHE_NO_STORE = VIEW_CACHE_NO_STORE;
;
/** La cabecera `location` de la redirección al login. */
export const VIEW_HEADER_LOCATION = "location"
/** @deprecated Renombrado a `VIEW_HEADER_LOCATION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VISTA_CABECERA_LOCATION = VIEW_HEADER_LOCATION;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_VIEWS: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["vista"],
  descripciones: {
    vista: "El HTML de una vista registrada por la app (plantilla por CDN con su SHA y sus variables).",
    registrar: "Registra (o reemplaza) una vista: nombre, plantilla, acceso, variables y política (operación del servidor).",
    vistas: "Los nombres de las vistas registradas en el servidor.",
    renderizar: "Renderiza una vista en proceso (plantilla por CDN y las variables de la app), sin aplicar la política.",
  },
}
/** @deprecated Renombrado a `MCP_VIEWS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_VISTAS = MCP_VIEWS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `LoadTemplateOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CargarTemplateOpciones = LoadTemplateOptions;
/** @deprecated Renombrado a `EnrichSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EnriquecerSession = EnrichSession;
/** @deprecated Renombrado a `EnriquecerSession` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EnriquecerSesion = EnriquecerSession;

/** @deprecated Renombrado a `LoadPageOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CargarPaginaOpciones = LoadPageOptions;
/** @deprecated Renombrado a `RenderOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RenderOpciones = RenderOptions;
/** @deprecated Renombrado a `ViewDecision` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DecisionView = ViewDecision;
/** @deprecated Renombrado a `DecisionView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DecisionVista = DecisionView;

