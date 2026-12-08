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
import type { ConMime, ConNombre, ConNombreEn, ConTitulo, ConTituloEs, ConUri, EsquemaJson, McpCtxPlugin, McpHerramientaPlugin, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { JSON_SCHEMA_DRAFT, ZMcpHerramientaPlugin, ZMcpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/**
 * Lo que el plugin publica por MCP (su `def.mcp`): sus procedimientos de endpoint (`mcp`, `mcpDePlugin`, `catalogo`
 * y `oauth`). No tiene entidades propias: lo que publica como herramientas son las rutas que publica el API.
 */

/** La version del protocolo MCP que habla el servidor por defecto. */
export const VERSION_MCP = "2026-07-28";

/** La version del protocolo MCP que habla el cliente. */
export const VERSION_MCP_CLIENTE = "2026-07-28";

/** Las versiones que acepta el servidor si el consumidor no dice otra cosa (la nueva y la anterior). */
export const VERSIONES_MCP: readonly string[] = [VERSION_MCP, "2025-11-25"];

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

/** El nombre de la herramienta MCP de cada accion del CRUD (en espanol, como las rutas de DER). */
export const ACCIONES: Record<string, string> = { list: "listar", get: "ver", post: "crear", put: "editar", delete: "borrar" };

/** La accion de permiso propia de la herramienta de registro de entidades (la que evalua `registry.decide`). */
export const ACCION_REGISTRO = "MCP:/entidades";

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
            description: "Las columnas: `{ campo: { type, pk, autoincrement, nullable, requerido, length, unique, default, enum, listar, orden } }`. `type`: string | text | int | bigint | float | decimal | bool | date | datetime | time | json | uuid.",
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
export type McpHerramientaInterna = { herramienta: McpHerramienta; plugin?: string | null; accion: string | null; entidad: string | null; metodo: string; ruta: string; requiereSesion: boolean; pidePermisos: boolean; ejecutar: McpEjecutor };

/** La configuracion del plugin MCP (la declara el consumidor; lo que no digas, toma su valor por defecto). */
export type McpConfig = { ruta?: string; nombre?: string; version?: string; descripcion?: string; instrucciones?: string; requiereSesion?: boolean; versiones?: string[]; origenes?: string[]; claves?: Record<string, McpClave> | undefined; oauth?: McpOauth; herramientas?: McpHerramientaPropia[]; recursos?: McpRecursoPropio[]; prompts?: McpPromptPropio[]; plugins?: Record<string, true | McpPluginDef | false> | undefined; extra?: McpHerramientaPlugin[]; registro?: boolean};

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
export const ZMcpConfig = z.object({ ruta: z.string().optional(), nombre: z.string().optional(), version: z.string().optional(), descripcion: z.string().optional(), instrucciones: z.string().optional(), requiereSesion: z.boolean().optional(), versiones: z.array(z.string()).optional(), origenes: z.array(z.string()).optional(), claves: z.record(z.string(), ZMcpClave).optional(), oauth: ZMcpOauth.optional(), herramientas: z.array(ZMcpHerramientaPropia).optional(), recursos: z.array(ZMcpRecursoPropio).optional(), prompts: z.array(ZMcpPromptPropio).optional(), plugins: z.record(z.string(), z.union([z.literal(true), z.literal(false), ZMcpPluginDef])).optional(), extra: z.array(ZMcpHerramientaPlugin).optional(), registro: z.boolean().optional() });

/** Una entrada del catálogo `GET /mcp/catalogo`: la herramienta, su plugin y su seguridad. */
export type McpEntradaCatalogo = { nombre: string; plugin: string | null; descripcion: string | undefined; accion: string | null; requiereSesion: boolean; pidePermisos: boolean };
/** El catálogo MCP agregado: el modo (plugins = los plugins que publican MCP) y sus herramientas. */
export type McpCatalogo = { modo: "heredado" | "plugins"; plugins: string[]; herramientas: McpEntradaCatalogo[] };
/** La seguridad efectiva de una herramienta MCP (la de su ruta): sesión, permisos y la acción que se comprueba. */
export type McpSeguridad = { protected: boolean; permissions: boolean; action: string | null };

/** Una columna de la entidad que se registra desde el MCP (el JSON que manda el modelo). */
export type McpColumna = { type: string; pk?: boolean; autoincrement?: boolean; nullable?: boolean; requerido?: boolean; length?: number; unique?: boolean; default?: string | number | boolean | null; enum?: (string | number)[]; listar?: boolean; orden?: number};
/** Una relacion de la entidad que se registra desde el MCP (`target` es el nombre de la otra entidad). */
export type McpRelacion = { kind: "one" | "many"; target: string; on: Record<string, string> };
/** Una entidad que se registra desde el MCP: su schema en JSON y sus rutas. */
export type McpEntidad = { singular: string; plural: string; nombre?: string; tabla?: string; columnas: Record<string, McpColumna>; relaciones?: Record<string, McpRelacion> | undefined };
/** La entrada de `entidades_registrar`: las entidades a registrar y si se crea su tabla. */
export type McpRegistro = { entidades: McpEntidad[]; sembrar?: boolean};
/** Lo que devuelve `entidades_registrar` por cada entidad registrada. */
export type McpEntidadRegistrada = { nombre: string; plural: string; tabla: string; rutas: string[]; sembrada: boolean };

/** Zod de una columna de la entidad que se registra desde el MCP. */
export const ZMcpColumna = z.object({ type: z.enum(["string", "text", "int", "bigint", "float", "decimal", "bool", "date", "datetime", "time", "json", "uuid"]), pk: z.boolean().optional(), autoincrement: z.boolean().optional(), nullable: z.boolean().optional(), requerido: z.boolean().optional(), length: z.number().int().positive().optional(), unique: z.boolean().optional(), default: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(), enum: z.array(z.union([z.string(), z.number()])).optional(), listar: z.boolean().optional(), orden: z.number().int().optional() });

/** Zod de una relacion de la entidad que se registra desde el MCP. */
export const ZMcpRelacion = z.object({ kind: z.enum(["one", "many"]), target: z.string().min(1), on: z.record(z.string(), z.string()) });

/** Zod de una entidad que se registra desde el MCP. */
export const ZMcpEntidad = z.object({ singular: z.string().min(1), plural: z.string().min(1), nombre: z.string().optional(), tabla: z.string().optional(), columnas: z.record(z.string(), ZMcpColumna), relaciones: z.record(z.string(), ZMcpRelacion).optional() });

/** Zod de la entrada de `entidades_registrar`. */
export const ZMcpRegistro = z.object({ entidades: z.array(ZMcpEntidad).min(1), sembrar: z.boolean().optional() });

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_MCP: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["catalogo"],
  descripciones: {
    catalogo: "El catalogo MCP del servidor: los plugins registrados y las herramientas de cada uno.",
  },
};
