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
import type { ConMime, ConNombre, ConNombreEn, ConTitulo, ConTituloEs, ConUri, EsquemaJson, FichaAccion, McpCtxPlugin, McpHerramientaPlugin, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { JSON_SCHEMA_DRAFT, ZFichaAccion, ZMcpHerramientaPlugin, ZMcpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/**
 * Lo que el plugin publica por MCP (su `def.mcp`): sus procedimientos de endpoint (`mcp`, `mcpDePlugin`, `catalogo`
 * y `oauth`). No tiene entidades propias: lo que publica como herramientas son las rutas que publica el API.
 */

/** La version del protocolo MCP que habla el servidor por defecto. */
export const VERSION_MCP = "2026-07-28";

/** La version anterior del protocolo MCP (la segunda que acepta el servidor por defecto). */
export const MCP_VERSION_ANTERIOR = "2025-11-25";

/** La version del protocolo MCP que habla el cliente. */
export const VERSION_MCP_CLIENTE = VERSION_MCP;

/** Las versiones que acepta el servidor si el consumidor no dice otra cosa (la nueva y la anterior). */
export const VERSIONES_MCP: readonly string[] = [VERSION_MCP, MCP_VERSION_ANTERIOR];

/** JSON-RPC: la peticion no es valida. */
export const CODIGO_REQUEST = -32600;

/** JSON-RPC: el metodo no existe. */
export const CODIGO_METODO = -32601;

/** JSON-RPC: los parametros no valen. */
export const CODIGO_PARAMS = -32602;

/** JSON-RPC: fallo interno del servidor. */
export const CODIGO_INTERNO = -32603;

/** MCP: la peticion no esta autorizada (falta la sesion o el permiso). */
export const CODIGO_AUTOR = -32001;

/** MCP: el recurso pedido no existe. */
export const CODIGO_RECURSO = -32002;

// ===================================================================================== rutas y cabeceras

/** La ruta por defecto del endpoint MCP (en la raiz del origen). */
export const MCP_RUTA = "mcp";

/** El nombre del parametro de ruta que dice de que plugin es la peticion. */
export const MCP_PARAMETRO_PLUGIN = "plugin";

/** La ruta del endpoint MCP de un solo plugin. */
export const MCP_RUTA_PLUGIN = "mcp/{plugin}";

/** La ruta del catalogo MCP (las herramientas publicadas). */
export const MCP_RUTA_CATALOGO = "mcp/catalogo";

/** La ruta de los metadatos del recurso protegido OAuth (RFC 9728). */
export const MCP_RUTA_OAUTH = ".well-known/oauth-protected-resource";

/** El prefijo de las rutas del endpoint MCP (para personalizarlas). */
export const MCP_PREFIJO_RUTA = "mcp/";

/** El tipo de contenido JSON (el de las respuestas del endpoint y el de los recursos). */
export const MCP_MIME_JSON = "application/json";

/** La cabecera de autenticacion del recurso protegido (RFC 9728). */
export const MCP_CABECERA_AUTENTICACION = 'Bearer realm="mcp"';

/** La cabecera con la version del protocolo MCP. */
export const MCP_CABECERA_VERSION = "mcp-protocol-version";

/** La cabecera con el metodo JSON-RPC. */
export const MCP_CABECERA_METODO = "mcp-method";

/** La cabecera con el nombre de la herramienta (o el de la URI del recurso). */
export const MCP_CABECERA_NOMBRE = "mcp-name";

/** La cabecera del tipo de contenido de la respuesta. */
export const MCP_CABECERA_CONTENIDO = "content-type";

/** La cabecera que pide la credencial al cliente (la del recurso protegido). */
export const MCP_CABECERA_WWW = "www-authenticate";

/** La cabecera del origen de la peticion (la que filtra `cfg.origenes`). */
export const MCP_CABECERA_ORIGEN = "origin";

/** La cabecera de autorizacion (la del registro de DER). */
export const MCP_CABECERA_AUTOR = "authorization";

/** La cabecera de la clave de maquina. */
export const MCP_CABECERA_CLAVE = "x-api-key";

/** El esquema de la cabecera `Authorization` (Bearer). */
export const MCP_ESQUEMA_BEARER = /^Bearer\s+(.+)$/i;

/** La cabecera `Accept` del cliente MCP. */
export const MCP_ACEPTE = "application/json, text/event-stream";

/** La clave de la version del protocolo en `_meta`. */
export const MCP_META_VERSION = "io.modelcontextprotocol/protocolVersion";

/** La clave de los datos del servidor en `_meta`. */
export const MCP_META_SERVIDOR = "io.modelcontextprotocol/serverInfo";

/** La clave de los metadatos de la peticion. */
export const MCP_CLAVE_META = "_meta";

/** La clave del nombre (de la herramienta o del prompt) en los parametros. */
export const MCP_CLAVE_NOMBRE = "name";

/** La clave de la URI del recurso en los parametros. */
export const MCP_CLAVE_URI = "uri";

/** La clave de los argumentos de la herramienta en los parametros. */
export const MCP_CLAVE_ARGUMENTOS = "arguments";

/** La clave de la version del protocolo JSON-RPC. */
export const MCP_CLAVE_JSONRPC = "jsonrpc";

/** La version del protocolo JSON-RPC. */
export const MCP_VERSION_JSONRPC = "2.0";

/** La clave de la configuracion que personaliza la ruta del endpoint. */
export const MCP_CLAVE_CFG_RUTA = "ruta";

/** El servicio (en `services`) con las implementaciones de las herramientas propias. */
export const MCP_SERVICIO_HERRAMIENTAS = "mcp.herramientas";

/** El servicio (en `services`) con las implementaciones de los recursos propios. */
export const MCP_SERVICIO_RECURSOS = "mcp.recursos";

/** El prefijo de las URIs de los recursos del API. */
export const MCP_PREFIJO_URI = "der://";

// ===================================================================================== el protocolo MCP

/** Los metodos JSON-RPC del protocolo MCP (la tabla de metodos). */
export const MCP_METODOS = {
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
} as const;

/** Los metodos que NO exigen sesion (el apreton de manos). */
export const MCP_METODOS_PUBLICOS: readonly string[] = [
  MCP_METODOS.initialize,
  MCP_METODOS.discover,
  MCP_METODOS.ping,
  MCP_METODOS.initialized,
];

/** El tipo de contenido de un texto (el de los resultados y el de los mensajes). */
export const MCP_TIPO_TEXTO = "text";

/** El tipo de resultado del protocolo MCP. */
export const MCP_TIPO_RESULTADO = "complete";

/** Los roles de un mensaje de prompt. */
export const MCP_ROL_MENSAJE = { user: "user", assistant: "assistant" } as const;

/** El nombre por defecto de una clave de maquina (la que no dice quien es). */
export const MCP_NOMBRE_CLAVE = "maquina";

/** El nombre por defecto del servidor MCP. */
export const MCP_NOMBRE_SERVIDOR = "der";

/** La version por defecto del servidor MCP. */
export const MCP_VERSION_SERVIDOR = "1.0.0";

/** El alcance de la cache de un resultado del protocolo. */
export const MCP_ALCANCE = { publico: "public", privado: "private" } as const;

/** El tiempo de vida de la cache de la respuesta de descubrimiento (en milisegundos). */
export const MCP_TTL_DESCUBRIMIENTO = 3600000;

/** El tiempo de vida de la cache del catalogo de herramientas (en milisegundos). */
export const MCP_TTL_HERRAMIENTAS = 300000;

/** El tiempo de vida de la cache de las listas de recursos y de prompts (en milisegundos). */
export const MCP_TTL_LISTAS = 600000;

/** El modo del catalogo MCP (los plugins publican sus herramientas). */
export const MCP_MODO_PLUGINS = "plugins";

/** El modo heredado del catalogo MCP (el de una sola version). */
export const MCP_MODO_HEREDADO = "heredado";

/** La accion CRUD de listar (la herramienta que devuelve la coleccion). */
export const MCP_ACCION_LISTAR = "listar";

/** La accion CRUD de consultar (la consulta con filtros, orden y paginacion). */
export const MCP_ACCION_CONSULTAR = "consultar";

/** La accion CRUD de ver (un registro por su clave primaria). */
export const MCP_ACCION_VER = "ver";

/** La accion CRUD de crear (un registro nuevo). */
export const MCP_ACCION_CREAR = "crear";

/** La accion CRUD de editar (un registro por su clave primaria). */
export const MCP_ACCION_EDITAR = "editar";

/** La accion CRUD de borrar (un registro por su clave primaria). */
export const MCP_ACCION_BORRAR = "borrar";

/** El nombre de la herramienta MCP de cada accion del CRUD (en espanol, como las rutas de DER). */
export const ACCIONES: Record<string, string> = { list: MCP_ACCION_LISTAR, get: MCP_ACCION_VER, post: MCP_ACCION_CREAR, put: MCP_ACCION_EDITAR, delete: MCP_ACCION_BORRAR };

/** El modo del esquema de entrada de cada accion del CRUD (la forma del JSON Schema de la herramienta). */
export const MCP_MODOS_ESQUEMA: Record<string, McpModo> = { [MCP_ACCION_LISTAR]: "listar", [MCP_ACCION_VER]: "clave", [MCP_ACCION_CREAR]: "crear", [MCP_ACCION_EDITAR]: "editar", [MCP_ACCION_BORRAR]: "clave" };

/** La accion de permiso propia de la herramienta de registro de entidades (la que evalua `registry.decide`). */
export const ACCION_REGISTRO = "MCP:/entidades";

/** El nombre de la herramienta que registra entidades nuevas en caliente. */
export const MCP_NOMBRE_HERRAMIENTA_REGISTRO = "entidades_registrar";

/** El prefijo de la accion por defecto de una herramienta propia (la que no declara `accion`). */
export const MCP_PREFIJO_ACCION = "mcp.";

/** El JSON Schema de la entrada de `entidades_registrar` (lo que lee el modelo). */
export const ESQUEMA_REGISTRO = {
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
};

/** Un JSON Schema (draft 2020-12) como el que produce `z.toJSONSchema` (zod 4). */
export type McpEsquema = EsquemaJson;

/** El modo del esquema de entrada de una herramienta del CRUD (la forma de su JSON Schema). */
export type McpModo = "listar" | "consultar" | "clave" | "crear" | "editar";

/** Las pistas de una herramienta (lo que el modelo lee para decidir si la llama). */
export type McpAnotaciones = ConTitulo & { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean};

/** Una herramienta MCP: su nombre, su descripcion y el esquema de su entrada. */
export type McpHerramienta = ConNombreEn & ConTitulo & { inputSchema: McpEsquema; outputSchema?: McpEsquema; annotations?: McpAnotaciones};

/** Un recurso MCP: una URI, su nombre y su tipo de contenido. */
export type McpRecurso = ConNombreEn & ConUri & ConTitulo & ConMime;

/** El contenido de un recurso (la parte que se lee). */
export type McpContenido = ConUri & ConMime & { text?: string};

/** Un argumento de un prompt (con su descripcion y si es obligatorio). */
export type McpArgumento = ConNombreEn & ConTitulo & { required?: boolean};

/** Un prompt MCP: una plantilla reutilizable con sus argumentos. */
export type McpPrompt = ConNombreEn & ConTitulo & { arguments?: McpArgumento[]};

/** Un mensaje de un prompt (el texto con los argumentos ya puestos). */
export type McpMensaje = { role: "user" | "assistant"; content: { type: "text"; text: string } };

/** La peticion JSON-RPC 2.0 que llega al endpoint MCP. */
export type McpPeticion = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> | undefined };

/** El error JSON-RPC 2.0 (con su codigo y su mensaje). */
export type McpError = { code: number; message: string; data?: unknown };

/** La respuesta JSON-RPC 2.0 (el resultado o el error, nunca los dos). */
export type McpRespuesta = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: McpError };

/** El resultado de una herramienta: su contenido (texto) y si termino en error. */
export type McpResultado = { resultType: "complete"; content: { type: "text"; text: string }[]; structuredContent?: unknown; isError?: boolean };

/** Lo que el servidor MCP dice de si mismo (lo que devuelve `initialize`). */
export type McpServidor = { protocolVersion: string; capabilities: { tools?: Record<string, unknown> | undefined; resources?: Record<string, unknown> | undefined; prompts?: Record<string, unknown> | undefined }; serverInfo: ConNombreEn & { version: string; title?: string}; instructions?: string};

/** Una clave de maquina (un token que no es de un usuario): quien es y que puede hacer. */
export type McpClave = { nombre?: string; rol?: string; iapp?: string; acciones?: string[]};

/** Los metadatos del recurso protegido OAuth (RFC 9728): donde esta el servidor de autorizacion. */
export type McpOauth = { servidor: string; recursos?: string[]; scopes?: string[]; audiencia?: string};

/** Una herramienta PROPIA de la app (la declara el consumidor en el JSON de configuracion). */
export type McpHerramientaPropia = ConNombre & ConTituloEs & { entrada?: McpEsquema; salida?: McpEsquema; anotaciones?: McpAnotaciones; accion?: string; soloLectura?: boolean};

/** Un recurso PROPIO de la app (la declaracion; el contenido lo da el servicio). */
export type McpRecursoPropio = ConNombre & ConUri & ConTituloEs & ConMime;

/** Un prompt PROPIO de la app (la plantilla y sus textos). */
export type McpPromptPropio = ConNombre & ConTituloEs & { argumentos?: { nombre: string; descripcion?: string; requerido?: boolean}[]; texto: string };

/** Un fallo del protocolo MCP (con su codigo HTTP y su codigo JSON-RPC). */
export type McpFallo = { status: number; codigo: number; mensaje: string; datos?: unknown };

/** El contexto que recibe una herramienta MCP (el del request: la sesion, el estado y la conexion). */
export type McpCtx = McpCtxPlugin;

/** La ejecucion de una herramienta MCP: recibe los argumentos del modelo y el contexto del request. */
export type McpEjecutor = (args: Record<string, unknown>, ctx: McpCtx) => Promise<unknown>;

/** Una herramienta del catalogo MCP: su declaracion (lo que ve el modelo) y como se ejecuta. */
export type McpHerramientaInterna = { herramienta: McpHerramienta; plugin?: string | null; accion: string | null; entidad: string | null; metodo: string; ruta: string; requiereSesion: boolean; pidePermisos: boolean; ejecutar: McpEjecutor; patron?: string; objetivo?: string; molde?: McpMolde; ficha?: FichaAccion };

/** Con qué se valida la entrada de una acción antes de proponerla: los parámetros de su ruta y el Zod de su cuerpo. */
export type McpMolde = { parametros: string[]; cuerpo?: z.ZodType | undefined };

// ===================================================================================== propuestas

/** El prefijo de las rutas de una propuesta (cuelgan de la ruta del MCP). */
export const MCP_RUTA_PROPUESTAS = "mcp/propuestas";
/** Cuánto vive una propuesta sin aprobar (en milisegundos). */
export const MCP_PROPUESTA_MS = 15 * 60_000;
/** Cuántos pasos caben en una propuesta. */
export const MCP_PASOS_MAX = 20;
/** El nombre de la herramienta que propone varios pasos juntos. */
export const MCP_HERRAMIENTA_PROPONER = "acciones_proponer";
/** El principio del id de sesión de una clave de máquina (no es una persona: ni propone ni aprueba). */
export const MCP_PREFIJO_CLAVE = "clave:";
/** La cabecera que dice desde qué app llega la petición. */
export const MCP_CABECERA_APP = "x-app";
/** Las cabeceras del sobre MCP que NO pasan a la petición REST de un paso (las demás dicen quién es y desde dónde). */
export const MCP_CABECERAS_FUERA = ["content-length", "content-type", "transfer-encoding", "host", "connection", "accept", MCP_CABECERA_VERSION, MCP_CABECERA_METODO, MCP_CABECERA_NOMBRE] as const;
/** Los estados de una propuesta. */
export const MCP_ESTADO = { pendiente: "pendiente", ejecutando: "ejecutando", hecha: "hecha", aMedias: "a_medias", fallida: "fallida", descartada: "descartada", caducada: "caducada" } as const;
/** Los estados de un paso al aprobar. */
export const MCP_ESTADO_PASO = { hecho: "hecho", fallo: "fallo", sinHacer: "sin_hacer" } as const;
/** Por qué no se ejecutó una propuesta al aprobarla. */
export const MCP_MOTIVO = { estado: "estado", caducada: "caducada", cambio: "cambio", confirmar: "confirmar", alcance: "alcance", permiso: "permiso", sinAccion: "sin_accion" } as const;

/** Zod de lo que pide `acciones_proponer`: los pasos, en orden. */
export const ZMcpProponer = z.strictObject({ pasos: z.array(z.strictObject({ accion: z.string().min(1), datos: z.record(z.string(), z.unknown()).optional() })).min(1).max(MCP_PASOS_MAX) });
/** Un paso pedido: la acción y sus datos. */
export type McpPasoPedido = { accion: string; datos?: Record<string, unknown> | undefined };
/** Un paso ya resuelto: su herramienta del catálogo y los datos con que se va a llamar. */
export type McpResuelto = { h: McpHerramientaInterna; datos: Record<string, unknown> };
/** Un paso de una propuesta, como lo ve quien aprueba. Todo lo escribe el código; nada, el modelo. */
export type McpPaso = { accion: string; datos: Record<string, unknown>; resumen: string; delicada: boolean; antes: unknown; despues: unknown };
/** Cómo acabó un paso al ejecutarse. */
export type McpPasoResultado = { accion: string; resumen: string; estado: "hecho" | "fallo" | "sin_hacer"; resultado?: unknown; error?: string };
/** Una propuesta: lo que se hará si la persona la aprueba. */
export type McpPropuesta = { id: string; estado: string; pasos: McpPaso[]; caduca: string; alcance: string; resultado?: McpPasoResultado[] | undefined };
/** La fila guardada de una propuesta. */
export type McpPropuestaFila = { ipropuesta: string; iusuario: string; alcance: string; pasos: McpPaso[]; huella: string; estado: string; caduca: string; fhcre: string; fhresuelta: string | null; resultado: McpPasoResultado[] | null };
/** La respuesta a aprobar: cómo quedó, o por qué no se hizo nada. */
export type McpAprobacion = { id: string; estado: string; pasos?: McpPasoResultado[]; motivo?: string; error?: string; efectos?: string[] };

/** La configuracion del plugin MCP (la declara el consumidor; lo que no digas, toma su valor por defecto). */
export type McpConfig = { ruta?: string; nombre?: string; version?: string; descripcion?: string; instrucciones?: string; requiereSesion?: boolean; versiones?: string[]; origenes?: string[]; claves?: Record<string, McpClave> | undefined; oauth?: McpOauth; herramientas?: McpHerramientaPropia[]; recursos?: McpRecursoPropio[]; prompts?: McpPromptPropio[]; plugins?: Record<string, true | McpPluginDef | false> | undefined; extra?: McpHerramientaPlugin[]; registro?: boolean; fichas?: Record<string, FichaAccion>; propuestaMs?: number};

/** Zod de un JSON Schema (lo que declara el consumidor en sus herramientas propias). */
export const ZMcpEsquema = z.looseObject({ type: z.string().optional(), properties: z.record(z.string(), z.any()).optional(), required: z.array(z.string()).optional() });

/** Zod de las anotaciones de una herramienta. */
export const ZMcpAnotaciones = z.looseObject({ title: z.string().optional(), readOnlyHint: z.boolean().optional(), destructiveHint: z.boolean().optional(), idempotentHint: z.boolean().optional(), openWorldHint: z.boolean().optional() });

/** Zod de una clave de maquina. */
export const ZMcpClave = z.object({ nombre: z.string().optional(), rol: z.string().optional(), iapp: z.string().optional(), acciones: z.array(z.string()).optional() });

/** Zod de los metadatos OAuth. */
export const ZMcpOauth = z.object({ servidor: z.string().min(1), recursos: z.array(z.string()).optional(), scopes: z.array(z.string()).optional(), audiencia: z.string().optional() });

/** Zod de una herramienta propia de la app. */
export const ZMcpHerramientaPropia = z.object({ nombre: z.string().min(1), titulo: z.string().optional(), descripcion: z.string().optional(), entrada: ZMcpEsquema.optional(), salida: ZMcpEsquema.optional(), anotaciones: ZMcpAnotaciones.optional(), accion: z.string().optional(), soloLectura: z.boolean().optional() });

/** Zod de un recurso propio de la app. */
export const ZMcpRecursoPropio = z.object({ uri: z.string().min(1), nombre: z.string().min(1), titulo: z.string().optional(), descripcion: z.string().optional(), mimeType: z.string().optional() });

/** Zod de un prompt propio de la app. */
export const ZMcpPromptPropio = z.object({ nombre: z.string().min(1), titulo: z.string().optional(), descripcion: z.string().optional(), argumentos: z.array(z.object({ nombre: z.string(), descripcion: z.string().optional(), requerido: z.boolean().optional() })).optional(), texto: z.string() });

/** Zod de la configuracion del plugin MCP. */
export const ZMcpConfig = z.object({ ruta: z.string().optional(), nombre: z.string().optional(), version: z.string().optional(), descripcion: z.string().optional(), instrucciones: z.string().optional(), requiereSesion: z.boolean().optional(), versiones: z.array(z.string()).optional(), origenes: z.array(z.string()).optional(), claves: z.record(z.string(), ZMcpClave).optional(), oauth: ZMcpOauth.optional(), herramientas: z.array(ZMcpHerramientaPropia).optional(), recursos: z.array(ZMcpRecursoPropio).optional(), prompts: z.array(ZMcpPromptPropio).optional(), plugins: z.record(z.string(), z.union([z.literal(true), z.literal(false), ZMcpPluginDef])).optional(), extra: z.array(ZMcpHerramientaPlugin).optional(), registro: z.boolean().optional(), fichas: z.record(z.string(), ZFichaAccion).optional(), propuestaMs: z.number().int().positive().optional() });

/** Una entrada del catálogo `GET /mcp/catalogo`: la herramienta, su plugin y su seguridad. */
export type McpEntradaCatalogo = { nombre: string; plugin: string | null; descripcion: string | undefined; accion: string | null; requiereSesion: boolean; pidePermisos: boolean; propone: boolean; delicada: boolean };
/** El catálogo MCP agregado: el modo (plugins = los plugins que publican MCP), sus herramientas y las acciones de escritura que no se publican porque les falta la ficha. */
export type McpCatalogo = { modo: "heredado" | "plugins"; plugins: string[]; herramientas: McpEntradaCatalogo[]; sinFicha: string[] };
/** La seguridad efectiva de una herramienta MCP (la de su ruta): sesión, permisos y la acción que se comprueba. */
export type McpSeguridad = { protected: boolean; permissions: boolean; action: string | null };

/** Zod de una columna de la entidad que se registra desde el MCP. */
export const ZMcpColumna = z.object({ type: z.enum(["string", "text", "int", "bigint", "float", "decimal", "bool", "date", "datetime", "time", "json", "uuid"]), pk: z.boolean().optional(), autoincrement: z.boolean().optional(), b36: z.boolean().optional(), nullable: z.boolean().optional(), requerido: z.boolean().optional(), length: z.number().int().positive().optional(), unique: z.boolean().optional(), default: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(), enum: z.array(z.union([z.string(), z.number()])).optional(), listar: z.boolean().optional(), orden: z.number().int().optional() });

/** Una columna de la entidad que se registra desde el MCP (el JSON que manda el modelo). */
export type McpColumna = z.infer<typeof ZMcpColumna>;

/** Zod de una relacion de la entidad que se registra desde el MCP. */
export const ZMcpRelacion = z.object({ kind: z.enum(["one", "many"]), target: z.string().min(1), on: z.record(z.string(), z.string()) });

/** Una relacion de la entidad que se registra desde el MCP (`target` es el nombre de la otra entidad). */
export type McpRelacion = z.infer<typeof ZMcpRelacion>;

/** Zod de una entidad que se registra desde el MCP. */
export const ZMcpEntidad = z.object({ singular: z.string().min(1), plural: z.string().min(1), nombre: z.string().optional(), tabla: z.string().optional(), columnas: z.record(z.string(), ZMcpColumna), relaciones: z.record(z.string(), ZMcpRelacion).optional() });

/** Una entidad que se registra desde el MCP: su schema en JSON y sus rutas. */
export type McpEntidad = z.infer<typeof ZMcpEntidad>;

/** Zod de la entrada de `entidades_registrar`. */
export const ZMcpRegistro = z.object({ entidades: z.array(ZMcpEntidad).min(1), sembrar: z.boolean().optional() });

/** La entrada de `entidades_registrar`: las entidades a registrar y si se crea su tabla. */
export type McpRegistro = z.infer<typeof ZMcpRegistro>;
/** Lo que devuelve `entidades_registrar` por cada entidad registrada. */
export type McpEntidadRegistrada = { nombre: string; plural: string; tabla: string; rutas: string[]; sembrada: boolean };

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_MCP: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["catalogo"],
  descripciones: {
    catalogo: "El catalogo MCP del servidor: los plugins registrados y las herramientas de cada uno.",
  },
};
