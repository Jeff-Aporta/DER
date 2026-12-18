/**
 * Tipos y Zod del plugin MCP (Model Context Protocol): el servidor que publica las rutas de un API como
 * herramientas de un modelo, con el mismo contrato JSON-RPC 2.0 que usan Claude, el MCP Inspector y cualquier
 * cliente del ecosistema.
 *
 * - El JSON-RPC es el de MCP 2026-07-28 (transporte HTTP sin estado: cada POST es una peticion y una respuesta).
 * - Las HERRAMIENTAS se generan solas de las rutas que el servidor publica (el CRUD de cada entidad y sus
 *   procedimientos); las herramientas PROPIAS de la app las declara el consumidor en el JSON de configuracion.
 * - La AUTENTICACION es la de DER: la sesion del registro (Bearer) y, si el consumidor quiere, claves de maquina
 *   (cfg.claves) para los bots. Los metadatos OAuth (RFC 9728) los publica el propio plugin.
 *
 * ```ts
 * const mcp = createServer(mcpServer, { db, cfg: { ruta: "/mcp", claves: { "clave-del-bot": { nombre: "bot", rol: "admin" } } } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, mcp] });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { ConMime, ConName, ConNameEn, ConTitle, ConTitleEs, ConUri, SchemaJson, McpCtxPlugin, McpToolPlugin, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { JSON_SCHEMA_DRAFT, ZMcpToolPlugin, ZMcpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/**
 * Lo que el plugin publica por MCP (su `def.mcp`): sus procedimientos de endpoint (`mcp`, `mcpDePlugin`, `catalogo`
 * y `oauth`). No tiene entidades propias: lo que publica como herramientas son las rutas que publica el API.
 */

/** La version del protocolo MCP que habla el servidor por defecto. */
export const VERSION_MCP = "2026-07-28";

/** La version anterior del protocolo MCP (la segunda que acepta el servidor por defecto). */
export const MCP_VERSION_PREVIOUS = "2025-11-25"
/** @deprecated Renombrado a `MCP_VERSION_PREVIOUS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_VERSION_ANTERIOR = MCP_VERSION_PREVIOUS;
;

/** La version del protocolo MCP que habla el cliente. */
export const VERSION_MCP_CLIENT = VERSION_MCP
/** @deprecated Renombrado a `VERSION_MCP_CLIENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VERSION_MCP_CLIENTE = VERSION_MCP_CLIENT;
;

/** Las versiones que acepta el servidor si el consumidor no dice otra cosa (la nueva y la anterior). */
export const VERSIONS_MCP: readonly string[] = [VERSION_MCP, MCP_VERSION_PREVIOUS]
/** @deprecated Renombrado a `VERSIONS_MCP` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VERSIONES_MCP = VERSIONS_MCP;
;

/** JSON-RPC: la peticion no es valida. */
export const CODE_REQUEST = -32600
/** @deprecated Renombrado a `CODE_REQUEST` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGO_REQUEST = CODE_REQUEST;
;

/** JSON-RPC: el metodo no existe. */
export const CODE_METHOD = -32601
/** @deprecated Renombrado a `CODE_METHOD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGO_METODO = CODE_METHOD;
;

/** JSON-RPC: los parametros no valen. */
export const CODE_PARAMS = -32602
/** @deprecated Renombrado a `CODE_PARAMS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGO_PARAMS = CODE_PARAMS;
;

/** JSON-RPC: fallo interno del servidor. */
export const CODE_INTERNO = -32603
/** @deprecated Renombrado a `CODE_INTERNO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGO_INTERNO = CODE_INTERNO;
;

/** MCP: la peticion no esta autorizada (falta la sesion o el permiso). */
export const CODE_AUTHOR = -32001
/** @deprecated Renombrado a `CODE_AUTHOR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGO_AUTOR = CODE_AUTHOR;
;

/** MCP: el recurso pedido no existe. */
export const CODE_RESOURCE = -32002
/** @deprecated Renombrado a `CODE_RESOURCE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CODIGO_RECURSO = CODE_RESOURCE;
;

// ===================================================================================== rutas y cabeceras

/** La ruta por defecto del endpoint MCP (en la raiz del origen). */
export const MCP_ROUTE = "mcp"
/** @deprecated Renombrado a `MCP_ROUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_RUTA = MCP_ROUTE;
;

/** El nombre del parametro de ruta que dice de que plugin es la peticion. */
export const MCP_PARAMETER_PLUGIN = "plugin"
/** @deprecated Renombrado a `MCP_PARAMETER_PLUGIN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PARAMETRO_PLUGIN = MCP_PARAMETER_PLUGIN;
;

/** La ruta del endpoint MCP de un solo plugin. */
export const MCP_ROUTE_PLUGIN = "mcp/{plugin}"
/** @deprecated Renombrado a `MCP_ROUTE_PLUGIN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_RUTA_PLUGIN = MCP_ROUTE_PLUGIN;
;

/** La ruta del catalogo MCP (las herramientas publicadas). */
export const MCP_ROUTE_CATALOG = "mcp/catalogo"
/** @deprecated Renombrado a `MCP_ROUTE_CATALOG` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_RUTA_CATALOGO = MCP_ROUTE_CATALOG;
;

/** La ruta de los metadatos del recurso protegido OAuth (RFC 9728). */
export const MCP_ROUTE_OAUTH = ".well-known/oauth-protected-resource"
/** @deprecated Renombrado a `MCP_ROUTE_OAUTH` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_RUTA_OAUTH = MCP_ROUTE_OAUTH;
;

/** El prefijo de las rutas del endpoint MCP (para personalizarlas). */
export const MCP_PREFIX_ROUTE = "mcp/"
/** @deprecated Renombrado a `MCP_PREFIX_ROUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PREFIJO_RUTA = MCP_PREFIX_ROUTE;
;

/** El tipo de contenido JSON (el de las respuestas del endpoint y el de los recursos). */
export const MCP_MIME_JSON = "application/json";

/** La cabecera de autenticacion del recurso protegido (RFC 9728). */
export const MCP_HEADER_AUTHENTICATION = 'Bearer realm="mcp"'
/** @deprecated Renombrado a `MCP_HEADER_AUTHENTICATION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_AUTENTICACION = MCP_HEADER_AUTHENTICATION;
;

/** La cabecera con la version del protocolo MCP. */
export const MCP_HEADER_VERSION = "mcp-protocol-version"
/** @deprecated Renombrado a `MCP_HEADER_VERSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_VERSION = MCP_HEADER_VERSION;
;

/** La cabecera con el metodo JSON-RPC. */
export const MCP_HEADER_METHOD = "mcp-method"
/** @deprecated Renombrado a `MCP_HEADER_METHOD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_METODO = MCP_HEADER_METHOD;
;

/** La cabecera con el nombre de la herramienta (o el de la URI del recurso). */
export const MCP_HEADER_NAME = "mcp-name"
/** @deprecated Renombrado a `MCP_HEADER_NAME` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_NOMBRE = MCP_HEADER_NAME;
;

/** La cabecera del tipo de contenido de la respuesta. */
export const MCP_HEADER_CONTENT = "content-type"
/** @deprecated Renombrado a `MCP_HEADER_CONTENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_CONTENIDO = MCP_HEADER_CONTENT;
;

/** La cabecera que pide la credencial al cliente (la del recurso protegido). */
export const MCP_HEADER_WWW = "www-authenticate"
/** @deprecated Renombrado a `MCP_HEADER_WWW` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_WWW = MCP_HEADER_WWW;
;

/** La cabecera del origen de la peticion (la que filtra `cfg.origenes`). */
export const MCP_HEADER_ORIGIN = "origin"
/** @deprecated Renombrado a `MCP_HEADER_ORIGIN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_ORIGEN = MCP_HEADER_ORIGIN;
;

/** La cabecera de autorizacion (la del registro de DER). */
export const MCP_HEADER_AUTHOR = "authorization"
/** @deprecated Renombrado a `MCP_HEADER_AUTHOR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_AUTOR = MCP_HEADER_AUTHOR;
;

/** La cabecera de la clave de maquina. */
export const MCP_HEADER_KEY = "x-api-key"
/** @deprecated Renombrado a `MCP_HEADER_KEY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CABECERA_CLAVE = MCP_HEADER_KEY;
;

/** El esquema de la cabecera `Authorization` (Bearer). */
export const MCP_SCHEMA_BEARER = /^Bearer\s+(.+)$/i
/** @deprecated Renombrado a `MCP_SCHEMA_BEARER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ESQUEMA_BEARER = MCP_SCHEMA_BEARER;
;

/** La cabecera `Accept` del cliente MCP. */
export const MCP_ACCEPT = "application/json, text/event-stream"
/** @deprecated Renombrado a `MCP_ACCEPT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACEPTE = MCP_ACCEPT;
;

/** La clave de la version del protocolo en `_meta`. */
export const MCP_META_VERSION = "io.modelcontextprotocol/protocolVersion";

/** La clave de los datos del servidor en `_meta`. */
export const MCP_META_SERVER = "io.modelcontextprotocol/serverInfo"
/** @deprecated Renombrado a `MCP_META_SERVER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_META_SERVIDOR = MCP_META_SERVER;
;

/** La clave de los metadatos de la peticion. */
export const MCP_KEY_META = "_meta"
/** @deprecated Renombrado a `MCP_KEY_META` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CLAVE_META = MCP_KEY_META;
;

/** La clave del nombre (de la herramienta o del prompt) en los parametros. */
export const MCP_KEY_NAME = "name"
/** @deprecated Renombrado a `MCP_KEY_NAME` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CLAVE_NOMBRE = MCP_KEY_NAME;
;

/** La clave de la URI del recurso en los parametros. */
export const MCP_KEY_URI = "uri"
/** @deprecated Renombrado a `MCP_KEY_URI` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CLAVE_URI = MCP_KEY_URI;
;

/** La clave de los argumentos de la herramienta en los parametros. */
export const MCP_KEY_ARGS = "arguments"
/** @deprecated Renombrado a `MCP_KEY_ARGS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CLAVE_ARGUMENTOS = MCP_KEY_ARGS;
;

/** La clave de la version del protocolo JSON-RPC. */
export const MCP_KEY_JSONRPC = "jsonrpc"
/** @deprecated Renombrado a `MCP_KEY_JSONRPC` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CLAVE_JSONRPC = MCP_KEY_JSONRPC;
;

/** La version del protocolo JSON-RPC. */
export const MCP_VERSION_JSONRPC = "2.0";

/** La clave de la configuracion que personaliza la ruta del endpoint. */
export const MCP_KEY_CFG_ROUTE = "ruta"
/** @deprecated Renombrado a `MCP_KEY_CFG_ROUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CLAVE_CFG_RUTA = MCP_KEY_CFG_ROUTE;
;

/** El servicio (en `services`) con las implementaciones de las herramientas propias. */
export const MCP_SERVICE_TOOLS = "mcp.herramientas"
/** @deprecated Renombrado a `MCP_SERVICE_TOOLS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_SERVICIO_HERRAMIENTAS = MCP_SERVICE_TOOLS;
;

/** El servicio (en `services`) con las implementaciones de los recursos propios. */
export const MCP_SERVICE_RESOURCES = "mcp.recursos"
/** @deprecated Renombrado a `MCP_SERVICE_RESOURCES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_SERVICIO_RECURSOS = MCP_SERVICE_RESOURCES;
;

/** El prefijo de las URIs de los recursos del API. */
export const MCP_PREFIX_URI = "der://"
/** @deprecated Renombrado a `MCP_PREFIX_URI` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PREFIJO_URI = MCP_PREFIX_URI;
;

// ===================================================================================== el protocolo MCP

/** Los metodos JSON-RPC del protocolo MCP (la tabla de metodos). */
export const MCP_METHODS = {
  initialize: "initialize",
  discover: "server/discover",
  ping: "ping",
  initialized: "notifications/initialized",
  toolsList: "tools/list",
  toolsCall: "tools/call",
  resourcesList: "resources/list",
  resourcesRead: "resources/read",
  promptsList: "prompts/list",
  promptsGet: "prompts/get",
} as const
/** @deprecated Renombrado a `MCP_METHODS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_METODOS = MCP_METHODS;
;

/** Los metodos que NO exigen sesion (el apreton de manos). */
export const MCP_METHODS_PUBLIC: readonly string[] = [
  MCP_METHODS.initialize,
  MCP_METHODS.discover,
  MCP_METHODS.ping,
  MCP_METHODS.initialized,
]
/** @deprecated Renombrado a `MCP_METHODS_PUBLIC` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_METODOS_PUBLICOS = MCP_METHODS_PUBLIC;
;

/** El tipo de contenido de un texto (el de los resultados y el de los mensajes). */
export const MCP_TIPO_TEXT = "text"
/** @deprecated Renombrado a `MCP_TIPO_TEXT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_TIPO_TEXTO = MCP_TIPO_TEXT;
;

/** El tipo de resultado del protocolo MCP. */
export const MCP_TIPO_RESULT = "complete"
/** @deprecated Renombrado a `MCP_TIPO_RESULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_TIPO_RESULTADO = MCP_TIPO_RESULT;
;

/** Los roles de un mensaje de prompt. */
export const MCP_ROLE_MESSAGE = { user: "user", assistant: "assistant" } as const
/** @deprecated Renombrado a `MCP_ROLE_MESSAGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ROL_MENSAJE = MCP_ROLE_MESSAGE;
;

/** El nombre por defecto de una clave de maquina (la que no dice quien es). */
export const MCP_NAME_KEY = "maquina"
/** @deprecated Renombrado a `MCP_NAME_KEY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_NOMBRE_CLAVE = MCP_NAME_KEY;
;

/** El nombre por defecto del servidor MCP. */
export const MCP_NAME_SERVER = "der"
/** @deprecated Renombrado a `MCP_NAME_SERVER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_NOMBRE_SERVIDOR = MCP_NAME_SERVER;
;

/** La version por defecto del servidor MCP. */
export const MCP_VERSION_SERVER = "1.0.0"
/** @deprecated Renombrado a `MCP_VERSION_SERVER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_VERSION_SERVIDOR = MCP_VERSION_SERVER;
;

/** El alcance de la cache de un resultado del protocolo. */
export const MCP_ALCANCE = { publico: "public", privado: "private" } as const;

/** El tiempo de vida de la cache de la respuesta de descubrimiento (en milisegundos). */
export const MCP_TTL_DISCOVERY = 3600000
/** @deprecated Renombrado a `MCP_TTL_DISCOVERY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_TTL_DESCUBRIMIENTO = MCP_TTL_DISCOVERY;
;

/** El tiempo de vida de la cache del catalogo de herramientas (en milisegundos). */
export const MCP_TTL_TOOLS = 300000
/** @deprecated Renombrado a `MCP_TTL_TOOLS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_TTL_HERRAMIENTAS = MCP_TTL_TOOLS;
;

/** El tiempo de vida de la cache de las listas de recursos y de prompts (en milisegundos). */
export const MCP_TTL_LISTS = 600000
/** @deprecated Renombrado a `MCP_TTL_LISTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_TTL_LISTAS = MCP_TTL_LISTS;
;

/** El modo del catalogo MCP (los plugins publican sus herramientas). */
export const MCP_MODE_PLUGINS = "plugins"
/** @deprecated Renombrado a `MCP_MODE_PLUGINS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_MODO_PLUGINS = MCP_MODE_PLUGINS;
;

/** El modo heredado del catalogo MCP (el de una sola version). */
export const MCP_MODE_HEREDADO = "heredado"
/** @deprecated Renombrado a `MCP_MODE_HEREDADO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_MODO_HEREDADO = MCP_MODE_HEREDADO;
;

/** La accion CRUD de listar (la herramienta que devuelve la coleccion). */
export const MCP_ACTION_LIST = "listar"
/** @deprecated Renombrado a `MCP_ACTION_LIST` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACCION_LISTAR = MCP_ACTION_LIST;
;

/** La accion CRUD de consultar (la consulta con filtros, orden y paginacion). */
export const MCP_ACTION_QUERY = "consultar"
/** @deprecated Renombrado a `MCP_ACTION_QUERY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACCION_CONSULTAR = MCP_ACTION_QUERY;
;

/** La accion CRUD de ver (un registro por su clave primaria). */
export const MCP_ACTION_SEE = "ver"
/** @deprecated Renombrado a `MCP_ACTION_SEE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACCION_VER = MCP_ACTION_SEE;
;

/** La accion CRUD de crear (un registro nuevo). */
export const MCP_ACTION_CREATE = "crear"
/** @deprecated Renombrado a `MCP_ACTION_CREATE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACCION_CREAR = MCP_ACTION_CREATE;
;

/** La accion CRUD de editar (un registro por su clave primaria). */
export const MCP_ACTION_EDITAR = "editar"
/** @deprecated Renombrado a `MCP_ACTION_EDITAR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACCION_EDITAR = MCP_ACTION_EDITAR;
;

/** La accion CRUD de borrar (un registro por su clave primaria). */
export const MCP_ACTION_DELETE = "borrar"
/** @deprecated Renombrado a `MCP_ACTION_DELETE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ACCION_BORRAR = MCP_ACTION_DELETE;
;

/** El nombre de la herramienta MCP de cada accion del CRUD (en espanol, como las rutas de DER). */
export const ACCIONES: Record<string, string> = { list: MCP_ACTION_LIST, get: MCP_ACTION_SEE, post: MCP_ACTION_CREATE, put: MCP_ACTION_EDITAR, delete: MCP_ACTION_DELETE };

/** El modo del esquema de entrada de cada accion del CRUD (la forma del JSON Schema de la herramienta). */
export const MCP_MODES_SCHEMA: Record<string, McpMode> = { [MCP_ACTION_LIST]: "listar", [MCP_ACTION_SEE]: "clave", [MCP_ACTION_CREATE]: "crear", [MCP_ACTION_EDITAR]: "editar", [MCP_ACTION_DELETE]: "clave" }
/** @deprecated Renombrado a `MCP_MODES_SCHEMA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_MODOS_ESQUEMA = MCP_MODES_SCHEMA;
;

/** La accion de permiso propia de la herramienta de registro de entidades (la que evalua `registry.decide`). */
export const ACTION_RECORD = "MCP:/entidades"
/** @deprecated Renombrado a `ACTION_RECORD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ACCION_REGISTRO = ACTION_RECORD;
;

/** El nombre de la herramienta que registra entidades nuevas en caliente. */
export const MCP_NAME_TOOL_RECORD = "entidades_registrar"
/** @deprecated Renombrado a `MCP_NAME_TOOL_RECORD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_NOMBRE_HERRAMIENTA_REGISTRO = MCP_NAME_TOOL_RECORD;
;

/** El prefijo de la accion por defecto de una herramienta propia (la que no declara `accion`). */
export const MCP_PREFIX_ACTION = "mcp."
/** @deprecated Renombrado a `MCP_PREFIX_ACTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PREFIJO_ACCION = MCP_PREFIX_ACTION;
;

/** El JSON Schema de la entrada de `entidades_registrar` (lo que lee el modelo). */
export const SCHEMA_RECORD = {
  $schema: JSON_SCHEMA_DRAFT,
  type: "object",
  properties: {
    entidades: {
      type: "array",
      description: "Las entidades a registrar (una o varias).",
      items: {
        type: "object",
        properties: {
          singular: { type: "string", description: "Ruta de un registro: `tarea`." },
          plural: { type: "string", description: "Ruta de la coleccion: `tareas`." },
          nombre: { type: "string", description: "Nombre logico de la entidad (default: el singular)." },
          tabla: { type: "string", description: "Nombre de la tabla en la base (default: el plural)." },
          columnas: {
            type: "object",
            description: "Las columnas: `{ campo: { type, pk, autoincrement, b36, nullable, requerido, length, unique, default, enum, listar, orden } }`. `type`: string | text | int | bigint | float | decimal | bool | date | datetime | time | json | uuid.",
          },
          relaciones: {
            type: "object",
            description: "Las relaciones: `{ campo: { kind: \"one\" | \"many\", target: \"entidad\", on: { columnaLocal: columnaDelDetalle } } }`.",
          },
        },
        required: ["singular", "plural", "columnas"],
      },
    },
    sembrar: { type: "boolean", description: "Crear la tabla de cada entidad (default: true)." },
  },
  required: ["entidades"],
}
/** @deprecated Renombrado a `SCHEMA_RECORD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESQUEMA_REGISTRO = SCHEMA_RECORD;
;

/** Un JSON Schema (draft 2020-12) como el que produce `z.toJSONSchema` (zod 4). */
export type McpSchema = SchemaJson;
/** @deprecated Renombrado a `McpSchema` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpEsquema = McpSchema;


/** El modo del esquema de entrada de una herramienta del CRUD (la forma de su JSON Schema). */
export type McpMode = "listar" | "consultar" | "clave" | "crear" | "editar";
/** @deprecated Renombrado a `McpMode` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpModo = McpMode;


/** Las pistas de una herramienta (lo que el modelo lee para decidir si la llama). */
export type McpAnnotations = ConTitle & { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean};

/** Una herramienta MCP: su nombre, su descripcion y el esquema de su entrada. */
export type McpTool = ConNameEn & ConTitle & { inputSchema: McpSchema; outputSchema?: McpSchema; annotations?: McpAnnotations};
/** @deprecated Renombrado a `McpTool` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpHerramienta = McpTool;


/** Un recurso MCP: una URI, su nombre y su tipo de contenido. */
export type McpResource = ConNameEn & ConUri & ConTitle & ConMime;
/** @deprecated Renombrado a `McpResource` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpRecurso = McpResource;


/** El contenido de un recurso (la parte que se lee). */
export type McpContent = ConUri & ConMime & { text?: string};
/** @deprecated Renombrado a `McpContent` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpContenido = McpContent;


/** Un argumento de un prompt (con su descripcion y si es obligatorio). */
export type McpArgument = ConNameEn & ConTitle & { required?: boolean};
/** @deprecated Renombrado a `McpArgument` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpArgumento = McpArgument;


/** Un prompt MCP: una plantilla reutilizable con sus argumentos. */
export type McpPrompt = ConNameEn & ConTitle & { arguments?: McpArgument[]};

/** Un mensaje de un prompt (el texto con los argumentos ya puestos). */
export type McpMessage = { role: "user" | "assistant"; content: { type: "text"; text: string } };
/** @deprecated Renombrado a `McpMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpMensaje = McpMessage;


/** La peticion JSON-RPC 2.0 que llega al endpoint MCP. */
export type McpRequest = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> | undefined };

/** El error JSON-RPC 2.0 (con su codigo y su mensaje). */
export type McpError = { code: number; message: string; data?: unknown };

/** La respuesta JSON-RPC 2.0 (el resultado o el error, nunca los dos). */
export type McpRespuesta = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: McpError };

/** El resultado de una herramienta: su contenido (texto) y si termino en error. */
export type McpResult = { resultType: "complete"; content: { type: "text"; text: string }[]; structuredContent?: unknown; isError?: boolean };
/** @deprecated Renombrado a `McpResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpResultado = McpResult;


/** Lo que el servidor MCP dice de si mismo (lo que devuelve `initialize`). */
export type McpServer = { protocolVersion: string; capabilities: { tools?: Record<string, unknown> | undefined; resources?: Record<string, unknown> | undefined; prompts?: Record<string, unknown> | undefined }; serverInfo: ConNameEn & { version: string; title?: string}; instructions?: string};
/** @deprecated Renombrado a `McpServer` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpServidor = McpServer;


/** Una clave de maquina (un token que no es de un usuario): quien es y que puede hacer. */
export type McpKey = { nombre?: string; rol?: string; iapp?: string; acciones?: string[]};
/** @deprecated Renombrado a `McpKey` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpClave = McpKey;


/** Los metadatos del recurso protegido OAuth (RFC 9728): donde esta el servidor de autorizacion. */
export type McpOauth = { servidor: string; recursos?: string[]; scopes?: string[]; audiencia?: string};

/** Una herramienta PROPIA de la app (la declara el consumidor en el JSON de configuracion). */
export type McpToolOwn = ConName & ConTitleEs & { entrada?: McpSchema; salida?: McpSchema; anotaciones?: McpAnnotations; accion?: string; soloLectura?: boolean};
/** @deprecated Renombrado a `McpToolOwn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpHerramientaPropia = McpToolOwn;


/** Un recurso PROPIO de la app (la declaracion; el contenido lo da el servicio). */
export type McpResourceOwn = ConName & ConUri & ConTitleEs & ConMime;
/** @deprecated Renombrado a `McpResourceOwn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpRecursoPropio = McpResourceOwn;


/** Un prompt PROPIO de la app (la plantilla y sus textos). */
export type McpPromptOwn = ConName & ConTitleEs & { argumentos?: { nombre: string; descripcion?: string; requerido?: boolean}[]; texto: string };
/** @deprecated Renombrado a `McpPromptOwn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpPromptPropio = McpPromptOwn;


/** Un fallo del protocolo MCP (con su codigo HTTP y su codigo JSON-RPC). */
export type McpFailure = { status: number; codigo: number; mensaje: string; datos?: unknown };
/** @deprecated Renombrado a `McpFailure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpFallo = McpFailure;


/** El contexto que recibe una herramienta MCP (el del request: la sesion, el estado y la conexion). */
export type McpCtx = McpCtxPlugin;

/** La ejecucion de una herramienta MCP: recibe los argumentos del modelo y el contexto del request. */
export type McpEjecutor = (args: Record<string, unknown>, ctx: McpCtx) => Promise<unknown>;

/** Una herramienta del catalogo MCP: su declaracion (lo que ve el modelo) y como se ejecuta. */
export type McpToolInterna = { herramienta: McpTool; plugin?: string | null; accion: string | null; entidad: string | null; metodo: string; ruta: string; requiereSesion: boolean; pidePermisos: boolean; ejecutar: McpEjecutor };
/** @deprecated Renombrado a `McpToolInterna` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpHerramientaInterna = McpToolInterna;


/** La configuracion del plugin MCP (la declara el consumidor; lo que no digas, toma su valor por defecto). */
export type McpConfig = { ruta?: string; nombre?: string; version?: string; descripcion?: string; instrucciones?: string; requiereSesion?: boolean; versiones?: string[]; origenes?: string[]; claves?: Record<string, McpKey> | undefined; oauth?: McpOauth; herramientas?: McpToolOwn[]; recursos?: McpResourceOwn[]; prompts?: McpPromptOwn[]; plugins?: Record<string, true | McpPluginDef | false> | undefined; extra?: McpToolPlugin[]; registro?: boolean};

/** Zod de un JSON Schema (lo que declara el consumidor en sus herramientas propias). */
export const ZMcpSchema = z.looseObject({ type: z.string().optional(), properties: z.record(z.string(), z.any()).optional(), required: z.array(z.string()).optional() })
/** @deprecated Renombrado a `ZMcpSchema` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpEsquema = ZMcpSchema;
;

/** Zod de las anotaciones de una herramienta. */
export const ZMcpAnnotations = z.looseObject({ title: z.string().optional(), readOnlyHint: z.boolean().optional(), destructiveHint: z.boolean().optional(), idempotentHint: z.boolean().optional(), openWorldHint: z.boolean().optional() });

/** Zod de una clave de maquina. */
export const ZMcpKey = z.object({ nombre: z.string().optional(), rol: z.string().optional(), iapp: z.string().optional(), acciones: z.array(z.string()).optional() })
/** @deprecated Renombrado a `ZMcpKey` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpClave = ZMcpKey;
;

/** Zod de los metadatos OAuth. */
export const ZMcpOauth = z.object({ servidor: z.string().min(1), recursos: z.array(z.string()).optional(), scopes: z.array(z.string()).optional(), audiencia: z.string().optional() });

/** Zod de una herramienta propia de la app. */
export const ZMcpToolOwn = z.object({ nombre: z.string().min(1), titulo: z.string().optional(), descripcion: z.string().optional(), entrada: ZMcpSchema.optional(), salida: ZMcpSchema.optional(), anotaciones: ZMcpAnnotations.optional(), accion: z.string().optional(), soloLectura: z.boolean().optional() })
/** @deprecated Renombrado a `ZMcpToolOwn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpHerramientaPropia = ZMcpToolOwn;
;

/** Zod de un recurso propio de la app. */
export const ZMcpResourceOwn = z.object({ uri: z.string().min(1), nombre: z.string().min(1), titulo: z.string().optional(), descripcion: z.string().optional(), mimeType: z.string().optional() })
/** @deprecated Renombrado a `ZMcpResourceOwn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpRecursoPropio = ZMcpResourceOwn;
;

/** Zod de un prompt propio de la app. */
export const ZMcpPromptOwn = z.object({ nombre: z.string().min(1), titulo: z.string().optional(), descripcion: z.string().optional(), argumentos: z.array(z.object({ nombre: z.string(), descripcion: z.string().optional(), requerido: z.boolean().optional() })).optional(), texto: z.string() })
/** @deprecated Renombrado a `ZMcpPromptOwn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpPromptPropio = ZMcpPromptOwn;
;

/** Zod de la configuracion del plugin MCP. */
export const ZMcpConfig = z.object({ ruta: z.string().optional(), nombre: z.string().optional(), version: z.string().optional(), descripcion: z.string().optional(), instrucciones: z.string().optional(), requiereSesion: z.boolean().optional(), versiones: z.array(z.string()).optional(), origenes: z.array(z.string()).optional(), claves: z.record(z.string(), ZMcpKey).optional(), oauth: ZMcpOauth.optional(), herramientas: z.array(ZMcpToolOwn).optional(), recursos: z.array(ZMcpResourceOwn).optional(), prompts: z.array(ZMcpPromptOwn).optional(), plugins: z.record(z.string(), z.union([z.literal(true), z.literal(false), ZMcpPluginDef])).optional(), extra: z.array(ZMcpToolPlugin).optional(), registro: z.boolean().optional() });

/** Una entrada del catálogo `GET /mcp/catalogo`: la herramienta, su plugin y su seguridad. */
export type McpInputCatalog = { nombre: string; plugin: string | null; descripcion: string | undefined; accion: string | null; requiereSesion: boolean; pidePermisos: boolean };
/** @deprecated Renombrado a `McpInputCatalog` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpEntradaCatalogo = McpInputCatalog;

/** El catálogo MCP agregado: el modo (plugins = los plugins que publican MCP) y sus herramientas. */
export type McpCatalog = { modo: "heredado" | "plugins"; plugins: string[]; herramientas: McpInputCatalog[] };
/** @deprecated Renombrado a `McpCatalog` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpCatalogo = McpCatalog;

/** La seguridad efectiva de una herramienta MCP (la de su ruta): sesión, permisos y la acción que se comprueba. */
export type McpSecurity = { protected: boolean; permissions: boolean; action: string | null };
/** @deprecated Renombrado a `McpSecurity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpSeguridad = McpSecurity;


/** Zod de una columna de la entidad que se registra desde el MCP. */
export const ZMcpColumn = z.object({ type: z.enum(["string", "text", "int", "bigint", "float", "decimal", "bool", "date", "datetime", "time", "json", "uuid"]), pk: z.boolean().optional(), autoincrement: z.boolean().optional(), b36: z.boolean().optional(), nullable: z.boolean().optional(), requerido: z.boolean().optional(), length: z.number().int().positive().optional(), unique: z.boolean().optional(), default: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(), enum: z.array(z.union([z.string(), z.number()])).optional(), listar: z.boolean().optional(), orden: z.number().int().optional() })
/** @deprecated Renombrado a `ZMcpColumn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpColumna = ZMcpColumn;
;

/** Una columna de la entidad que se registra desde el MCP (el JSON que manda el modelo). */
export type McpColumn = z.infer<typeof ZMcpColumn>;
/** @deprecated Renombrado a `McpColumn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpColumna = McpColumn;


/** Zod de una relacion de la entidad que se registra desde el MCP. */
export const ZMcpRelation = z.object({ kind: z.enum(["one", "many"]), target: z.string().min(1), on: z.record(z.string(), z.string()) });

/** Una relacion de la entidad que se registra desde el MCP (`target` es el nombre de la otra entidad). */
export type McpRelation = z.infer<typeof ZMcpRelation>;

/** Zod de una entidad que se registra desde el MCP. */
export const ZMcpEntity = z.object({ singular: z.string().min(1), plural: z.string().min(1), nombre: z.string().optional(), tabla: z.string().optional(), columnas: z.record(z.string(), ZMcpColumn), relaciones: z.record(z.string(), ZMcpRelation).optional() })
/** @deprecated Renombrado a `ZMcpEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpEntidad = ZMcpEntity;
;

/** Una entidad que se registra desde el MCP: su schema en JSON y sus rutas. */
export type McpEntity = z.infer<typeof ZMcpEntity>;
/** @deprecated Renombrado a `McpEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpEntidad = McpEntity;


/** Zod de la entrada de `entidades_registrar`. */
export const ZMcpRecord = z.object({ entidades: z.array(ZMcpEntity).min(1), sembrar: z.boolean().optional() })
/** @deprecated Renombrado a `ZMcpRecord` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpRegistro = ZMcpRecord;
;

/** La entrada de `entidades_registrar`: las entidades a registrar y si se crea su tabla. */
export type McpRecord = z.infer<typeof ZMcpRecord>;
/** @deprecated Renombrado a `McpRecord` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpRegistro = McpRecord;

/** Lo que devuelve `entidades_registrar` por cada entidad registrada. */
export type McpEntityRegistered = { nombre: string; plural: string; tabla: string; rutas: string[]; sembrada: boolean };
/** @deprecated Renombrado a `McpEntityRegistered` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpEntidadRegistrada = McpEntityRegistered;


/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_MCP: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["catalogo"],
  descripciones: {
    catalogo: "El catalogo MCP del servidor: los plugins registrados y las herramientas de cada uno.",
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `McpAnnotations` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpAnotaciones = McpAnnotations;
/** @deprecated Renombrado a `McpRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpPeticion = McpRequest;
/** @deprecated Renombrado a `ZMcpAnnotations` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpAnotaciones = ZMcpAnnotations;
/** @deprecated Renombrado a `ZMcpRelation` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpRelacion = ZMcpRelation;
/** @deprecated Renombrado a `McpRelation` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpRelacion = McpRelation;
