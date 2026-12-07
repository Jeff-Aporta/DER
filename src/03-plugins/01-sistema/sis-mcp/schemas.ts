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
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { McpHerramientaPlugin, McpPluginDef, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZMcpHerramientaPlugin, ZMcpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { z } from "zod";

/** Un JSON Schema (draft 2020-12) como el que produce `z.toJSONSchema` (zod 4). */
export type McpEsquema = { type?: string | undefined; properties?: Record<string, McpEsquema> | undefined; required?: string[] | undefined; [k: string]: unknown };

/** Las pistas de una herramienta (lo que el modelo lee para decidir si la llama). */
export type McpAnotaciones = { title?: string | undefined; readOnlyHint?: boolean | undefined; destructiveHint?: boolean | undefined; idempotentHint?: boolean | undefined; openWorldHint?: boolean | undefined };

/** Una herramienta MCP: su nombre, su descripcion y el esquema de su entrada. */
export type McpHerramienta = { name: string; title?: string | undefined; description?: string | undefined; inputSchema: McpEsquema; outputSchema?: McpEsquema | undefined; annotations?: McpAnotaciones | undefined };

/** Un recurso MCP: una URI, su nombre y su tipo de contenido. */
export type McpRecurso = { uri: string; name: string; title?: string | undefined; description?: string | undefined; mimeType?: string | undefined };

/** El contenido de un recurso (la parte que se lee). */
export type McpContenido = { uri: string; mimeType?: string | undefined; text?: string | undefined };

/** Un argumento de un prompt (con su descripcion y si es obligatorio). */
export type McpArgumento = { name: string; description?: string | undefined; required?: boolean | undefined };

/** Un prompt MCP: una plantilla reutilizable con sus argumentos. */
export type McpPrompt = { name: string; title?: string | undefined; description?: string | undefined; arguments?: McpArgumento[] | undefined };

/** Un mensaje de un prompt (el texto con los argumentos ya puestos). */
export type McpMensaje = { role: "user" | "assistant"; content: { type: "text"; text: string } };

/** La peticion JSON-RPC 2.0 que llega al endpoint MCP. */
export type McpPeticion = { jsonrpc: "2.0"; id?: string | number | null | undefined; method: string; params?: Record<string, unknown> | undefined };

/** El error JSON-RPC 2.0 (con su codigo y su mensaje). */
export type McpError = { code: number; message: string; data?: unknown };

/** La respuesta JSON-RPC 2.0 (el resultado o el error, nunca los dos). */
export type McpRespuesta = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: McpError };

/** El resultado de una herramienta: su contenido (texto) y si termino en error. */
export type McpResultado = { resultType: "complete"; content: { type: "text"; text: string }[]; structuredContent?: unknown; isError?: boolean };

/** Lo que el servidor MCP dice de si mismo (lo que devuelve `initialize`). */
export type McpServidor = { protocolVersion: string; capabilities: { tools?: Record<string, unknown> | undefined; resources?: Record<string, unknown> | undefined; prompts?: Record<string, unknown> | undefined }; serverInfo: { name: string; version: string; title?: string | undefined }; instructions?: string | undefined };

/** Una clave de maquina (un token que no es de un usuario): quien es y que puede hacer. */
export type McpClave = { nombre?: string | undefined; rol?: string | undefined; iapp?: string | undefined; acciones?: string[] | undefined };

/** Los metadatos del recurso protegido OAuth (RFC 9728): donde esta el servidor de autorizacion. */
export type McpOauth = { servidor: string; recursos?: string[] | undefined; scopes?: string[] | undefined; audiencia?: string | undefined };

/** Una herramienta PROPIA de la app (la declara el consumidor en el JSON de configuracion). */
export type McpHerramientaPropia = { nombre: string; titulo?: string | undefined; descripcion?: string | undefined; entrada?: McpEsquema | undefined; salida?: McpEsquema | undefined; anotaciones?: McpAnotaciones | undefined; accion?: string | undefined; soloLectura?: boolean | undefined };

/** Un recurso PROPIO de la app (la declaracion; el contenido lo da el servicio). */
export type McpRecursoPropio = { uri: string; nombre: string; titulo?: string | undefined; descripcion?: string | undefined; mimeType?: string | undefined };

/** Un prompt PROPIO de la app (la plantilla y sus textos). */
export type McpPromptPropio = { nombre: string; titulo?: string | undefined; descripcion?: string | undefined; argumentos?: { nombre: string; descripcion?: string | undefined; requerido?: boolean | undefined }[] | undefined; texto: string };

/** Un fallo del protocolo MCP (con su codigo HTTP y su codigo JSON-RPC). */
export type McpFallo = { status: number; codigo: number; mensaje: string; datos?: unknown };

/** El contexto que recibe una herramienta MCP (el del request: la sesion, el estado y la conexion). */
export type McpCtx = { request?: Request | undefined; session?: SessionInfo | null | undefined; state?: Record<string, unknown> | undefined; [k: string]: unknown };

/** La ejecucion de una herramienta MCP: recibe los argumentos del modelo y el contexto del request. */
export type McpEjecutor = (args: Record<string, unknown>, ctx: McpCtx) => Promise<unknown>;

/** Una herramienta del catalogo MCP: su declaracion (lo que ve el modelo) y como se ejecuta. */
export type McpHerramientaInterna = { herramienta: McpHerramienta; plugin?: string | null | undefined; accion: string | null; entidad: string | null; metodo: string; ruta: string; requiereSesion: boolean; pidePermisos: boolean; ejecutar: McpEjecutor };

/** La configuracion del plugin MCP (la declara el consumidor; lo que no digas, toma su valor por defecto). */
export type McpConfig = { ruta?: string | undefined; nombre?: string | undefined; version?: string | undefined; descripcion?: string | undefined; instrucciones?: string | undefined; requiereSesion?: boolean | undefined; versiones?: string[] | undefined; origenes?: string[] | undefined; claves?: Record<string, McpClave> | undefined; oauth?: McpOauth | undefined; herramientas?: McpHerramientaPropia[] | undefined; recursos?: McpRecursoPropio[] | undefined; prompts?: McpPromptPropio[] | undefined; plugins?: Record<string, true | McpPluginDef> | undefined; extra?: McpHerramientaPlugin[] | undefined; todo?: boolean | undefined; registro?: boolean | undefined };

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
export const ZMcpConfig = z.object({ ruta: z.string().optional(), nombre: z.string().optional(), version: z.string().optional(), descripcion: z.string().optional(), instrucciones: z.string().optional(), requiereSesion: z.boolean().optional(), versiones: z.array(z.string()).optional(), origenes: z.array(z.string()).optional(), claves: z.record(z.string(), ZMcpClave).optional(), oauth: ZMcpOauth.optional(), herramientas: z.array(ZMcpHerramientaPropia).optional(), recursos: z.array(ZMcpRecursoPropio).optional(), prompts: z.array(ZMcpPromptPropio).optional(), plugins: z.record(z.string(), z.union([z.literal(true), ZMcpPluginDef])).optional(), extra: z.array(ZMcpHerramientaPlugin).optional(), todo: z.boolean().optional(), registro: z.boolean().optional() });

/** Una entrada del catálogo `GET /mcp/catalogo`: la herramienta, su plugin y su seguridad. */
export type McpEntradaCatalogo = { nombre: string; plugin: string | null; descripcion: string | undefined; accion: string | null; requiereSesion: boolean; pidePermisos: boolean };
/** El catálogo MCP agregado: el modo (heredado = todas las rutas; plugins = los `mcp.ts` registrados) y sus herramientas. */
export type McpCatalogo = { modo: "heredado" | "plugins"; plugins: string[]; herramientas: McpEntradaCatalogo[] };
/** La seguridad efectiva de una herramienta MCP (la de su ruta): sesión, permisos y la acción que se comprueba. */
export type McpSeguridad = { protected: boolean; permissions: boolean; action: string | null };

/** Una columna de la entidad que se registra desde el MCP (el JSON que manda el modelo). */
export type McpColumna = { type: string; pk?: boolean | undefined; autoincrement?: boolean | undefined; nullable?: boolean | undefined; requerido?: boolean | undefined; length?: number | undefined; unique?: boolean | undefined; default?: string | number | boolean | null | undefined; enum?: (string | number)[] | undefined; listar?: boolean | undefined; orden?: number | undefined };
/** Una relacion de la entidad que se registra desde el MCP (`target` es el nombre de la otra entidad). */
export type McpRelacion = { kind: "one" | "many"; target: string; on: Record<string, string> };
/** Una entidad que se registra desde el MCP: su schema en JSON y sus rutas. */
export type McpEntidad = { singular: string; plural: string; nombre?: string | undefined; tabla?: string | undefined; columnas: Record<string, McpColumna>; relaciones?: Record<string, McpRelacion> | undefined };
/** La entrada de `entidades_registrar`: las entidades a registrar y si se crea su tabla. */
export type McpRegistro = { entidades: McpEntidad[]; sembrar?: boolean | undefined };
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
