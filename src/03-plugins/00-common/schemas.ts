/**
 * Tipos de lo común de los plugins: auditoría, singleton de servicios, controller de proveedor de LLM y el dominio
 * social (mensajes, calificaciones y reacciones) que comparten los plugins de tiquetes y conversación.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { z } from "zod";
import type { ConMimeFile, ConName } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Qué es el dueño de una fila. */
type TipoOwner = "usuario" | "pagina" | "ninguno";
/** Dueño de una fila: un usuario, una página con su ruta o nadie. */
export type Owner = { propietario_tipo: TipoOwner; propietario: string | null };
/** @deprecated Renombrado a `Owner` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Propietario = Owner;

/** Lo que el consumidor aporta al sello de un alta. */
export type DataStamp = { apporigin?: string | null; pagina?: string | null; ip?: string | null};
/** @deprecated Renombrado a `DataStamp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DatosSello = DataStamp;

/** Columnas de auditoría ya selladas. */
export type StampAudit = Owner & { apporigin: string | null; iporigin: string | null; fhcre: Date; fhmod: Date };
/** @deprecated Renombrado a `StampAudit` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SelloAuditoria = StampAudit;


/** Datos de una credencial (`apiKey`, `url`…); sus valores admiten `"env:NOMBRE"`. */
export type Credential = Record<string, string>;
/** @deprecated Renombrado a `Credential` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Credencial = Credential;

/** Configuración del singleton de servicios. */
export type ConfigServices = { credenciales?: Record<string, Credential> | undefined; vinculos?: Record<string, unknown> | undefined };
/** @deprecated Renombrado a `ConfigServices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConfigServicios = ConfigServices;


/** Lo que recibe una acción del proveedor de LLM. */
export type InputLlm = { bytes?: Uint8Array; mime?: string; nombre?: string; texto?: string};
/** @deprecated Renombrado a `InputLlm` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntradaLlm = InputLlm;

/** Una acción del consumidor: recibe la entrada y su credencial, devuelve texto. */
export type LlmAction = (entrada: InputLlm, credential: Credential) => Promise<string>;
/** Qué hacer con una entrada de cierto mime: qué acción correrle y si el original se conserva. */
export type RuleInput = { mime: string; accion?: string; conservar: boolean };
/** @deprecated Renombrado a `RuleInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReglaEntrada = RuleInput;

/** Definición del proveedor de LLM: credencial del singleton, acciones y reglas. */
export type ProviderLlmDef = { credencial?: string; acciones: Record<string, LlmAction>; reglas: RuleInput[] };
/** @deprecated Renombrado a `ProviderLlmDef` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorLlmDef = ProviderLlmDef;

/** El controller de proveedor de LLM ya armado. */
export type ProviderLlm = { planPara(mime: string): RuleInput | null; disponible(accion: string): boolean; ejecutar(accion: string, entrada: InputLlm): Promise<string> };
/** @deprecated Renombrado a `ProviderLlm` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorLlm = ProviderLlm;

/** Una imagen de la entrada de un modelo. */
export type ImageInput = { url: string };
/** @deprecated Renombrado a `ImageInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ImagenEntrada = ImageInput;

/** Una parte de un mensaje de entrada. */
type PartInput = { type: "input_text"; text: string } | { type: "input_image"; image_url: string };
/** Mensaje de entrada de un modelo tipo «responses». */
export type MessageInput = { role: "user"; content: PartInput[] };
/** @deprecated Renombrado a `MessageInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MensajeEntrada = MessageInput;

// ===================================================================================== social (mensajes, calificaciones, reacciones)

/** Una versión del contenido de un mensaje: el texto, cuándo se escribió y sus adjuntos. */
export type MessageVersion = { contenido: string; fhcre: string; adjuntos: string[] };
/** Historial de versiones de un mensaje (la última es la vigente; las anteriores se conservan). */
export type ContentMessage = MessageVersion[];
/** @deprecated Renombrado a `ContentMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContenidoMensaje = ContentMessage;

/** Perfil de una sesión para evaluar las asignaciones: usuario, roles y grupos. */
export type ProfileAssigned = { usuario: string; roles: string[]; grupos: string[] };
/** @deprecated Renombrado a `ProfileAssigned` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PerfilAsignado = ProfileAssigned;

/** A quién se asigna un tk: usuarios, roles y grupos; §*§ en grupos significa "todos". */
export type Assigned = { usuarios: string[]; roles: string[]; grupos: string[] };
/** @deprecated Renombrado a `Assigned` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Asignados = Assigned;

/** Un pendiente de un tk: si está hecho, su contenido y la última edición. */
type Pendiente = { hecho: boolean; contenido: string; jedit: { fh: string; iusuario: string } | null };
/** Los pendientes de un tk. */
export type Pendientes = Pendiente[];
/** Calificación de una entidad: entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro. */
export type RatingValue = number;
/** Reacción de un usuario sobre una entidad: el emoji (o clave corta) que puso. */

/** Zod de las asignaciones (usuarios, roles y grupos). */
export const ZAssigned = z.strictObject({ usuarios: z.array(z.string()), roles: z.array(z.string()), grupos: z.array(z.string()) })
/** @deprecated Renombrado a `ZAssigned` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAsignados = ZAssigned;
;
/** Zod de un pendiente de un tk. */
export const ZPending = z.strictObject({ hecho: z.boolean(), contenido: z.string(), jedit: z.object({ fh: z.string(), iusuario: z.string() }).nullable() })
/** @deprecated Renombrado a `ZPending` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPendiente = ZPending;
;
/** Zod de la calificación: entero de -10 a 10 (0 es neutro). */
export const ZRatingValue = z.number().int().min(-10).max(10);

// ===================================================================================== JWT HS256 para bots

/** Claims de un token HS256: `sub` identifica al bot; `exp` se exige al verificar. */
export type JwtHs256Claims = { sub: string; exp?: number; iat?: number; nbf?: number; jti?: string; iss?: string; aud?: string | string[]; [key: string]: unknown };
/** Opciones para firmar un token HS256: vida, emisor, audiencia y reloj (ms). */
export type JwtHs256SignOptions = { expiresIn?: number; issuer?: string; audience?: string; now?: number };
/** Opciones para verificar un token HS256: emisor, audiencia, reloj (ms) y tolerancia (s). */
export type JwtHs256VerifyOptions = { issuer?: string; audience?: string; now?: number; clockToleranceSec?: number };
/** Configuración del middleware HS256 reutilizable por un Worker. */
export type JwtHs256MiddlewareOptions = { secret: string; issuer?: string; audience?: string; now?: number; clockToleranceSec?: number };
/** Opciones para tomar el secreto HS256 del entorno. */
export type JwtHs256EnvOptions = { secretEnv?: string; issuer?: string; audience?: string; now?: number; clockToleranceSec?: number };

// ===================================================================================== R2

/** Metadatos HTTP de un objeto R2. */
type R2HttpMetadata = { contentType?: string; contentDisposition?: string; cacheControl?: string; cacheExpiry?: Date };
/** Opciones mínimas de `R2Bucket.put`. */
type R2PutOptionsLike = { httpMetadata?: R2HttpMetadata; customMetadata?: Record<string, string> };
/** Objeto R2 con su cuerpo opcional (lo devuelve `get`; `head` no trae cuerpo). */
export type R2ObjectLike = { key: string; size: number; uploaded: Date; httpMetadata?: R2HttpMetadata; customMetadata?: Record<string, string>; body?: ReadableStream<Uint8Array> };
/** Opciones mínimas de `R2Bucket.list`. */
type R2ListOptionsLike = { prefix?: string; cursor?: string; limit?: number; include?: string[] };
/** Página de objetos R2. */
type R2ObjectsLike = { objects: R2ObjectLike[]; truncated: boolean; cursor?: string };
/** Binding `R2Bucket` de Cloudflare (la superficie que usa el helper). */
export type R2BucketLike = { put(key: string, value: Uint8Array, options?: R2PutOptionsLike): Promise<unknown>; get(key: string): Promise<R2ObjectLike | null>; delete(key: string | string[]): Promise<void>; list(options?: R2ListOptionsLike): Promise<R2ObjectsLike> };
/** Opciones del almacén R2: vida, prefijo y reloj (ms). */
export type R2Options = { ttlSeg?: number; prefix?: string; now?: () => number };
/** Ficha de un objeto subido a R2. */
export type R2Descriptor = ConMimeFile & { clave: string; bytes: number; expira: string };
/** Resultado de purgar objetos vencidos. */
export type R2PurgeResult = { escaneados: number; borrados: number };
/** Almacén R2 compatible con el contrato de archivos de DER. */
export type R2Storage = { subir(clave: string, bytes: Uint8Array, meta: ConName & ConMimeFile): Promise<void>; subirConCaducidad(clave: string, bytes: Uint8Array, meta: ConName & ConMimeFile & { ttlSeg?: number }): Promise<R2Descriptor>; bajar(clave: string): Promise<{ cuerpo: BodyInit | null; mime?: string; bytes?: number } | null>; borrar(clave: string): Promise<void>; purgarVencidos(): Promise<R2PurgeResult> };
/** @deprecated Renombrado a `R2Storage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type R2Almacen = R2Storage;


/** Host que dispara las tareas programadas: `deno` (VPS, `Deno.cron`), `cloudflare` (cron triggers), `azure` (temporizadores) o `manual` (pruebas). */
export type HostTasks = "deno" | "cloudflare" | "azure" | "manual";
/** @deprecated Renombrado a `HostTasks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type HostTareas = HostTasks;

/** Tarea programada declarada por un plugin: nombre estable, cron de 5 campos en UTC y qué hacer. */
export type TaskScheduled = { nombre: string; cron: string; handler(): Promise<unknown> | unknown };
/** @deprecated Renombrado a `TaskScheduled` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TareaProgramada = TaskScheduled;

/** Lo que devuelve `declararTareas`: los crons (para `wrangler.toml`), el `scheduled` de Cloudflare, `detener` (Azure) y `ejecutar` por nombre. */
export type TasksDeclared = { host: HostTasks; crons: string[]; scheduled(event: { cron?: string; scheduledTime?: number }): Promise<void>; detener(): void; ejecutar(name: string): Promise<unknown> };
/** @deprecated Renombrado a `TasksDeclared` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TareasDeclaradas = TasksDeclared;


/** Un POJO de la entidad (el que instancia el controller): sabe serializarse. */
type PojoRow = { toJSON(): Record<string, unknown> };

/** El controller del servidor (el que trae el motor), tal y como lo ve la lógica. */
export type ControllerServer = { pojo(content?: unknown): PojoRow; get(pojo: PojoRow, ctx?: unknown): Promise<PojoRow | null>; post(pojo: PojoRow, ctx?: unknown): Promise<PojoRow>; put(pojo: PojoRow, ctx?: unknown): Promise<PojoRow | null>; delete(pojo: PojoRow, ctx?: unknown): Promise<PojoRow | null>; deleteList(lista: Record<string, unknown>[], ctx?: unknown): Promise<PojoRow[]>; query(spec: Record<string, unknown>, ctx?: unknown): Promise<PojoRow[]> };
/** @deprecated Renombrado a `ControllerServer` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorServidor = ControllerServer;


/** Un controller de filas planas (lo que la lógica usa): sin POJOs y sin relaciones. */
export type ControllerTable = { get(pk: Record<string, unknown>, ctx?: unknown): Promise<Record<string, unknown> | null>; post(fila: Record<string, unknown>, ctx?: unknown): Promise<Record<string, unknown>>; put(fila: Record<string, unknown>, ctx?: unknown): Promise<Record<string, unknown>>; delete(pk: Record<string, unknown>, ctx?: unknown): Promise<void>; deleteList(lista: Record<string, unknown>[], ctx?: unknown): Promise<void>; query(query: Record<string, unknown>, ctx?: unknown): Promise<Record<string, unknown>[]> };
/** @deprecated Renombrado a `ControllerTable` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorTabla = ControllerTable;

