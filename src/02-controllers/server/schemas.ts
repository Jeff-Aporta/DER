/**
 * schemas.ts (server) — tipos del lado servidor, uno por línea. Viven aparte de `00-common/schemas.ts` porque dependen
 * de Kysely: así el cliente nunca necesita instalarlo.
 *
 * Secciones: motor · controller · database / router · rutas · plugins · hosts · doc · drivers
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import type { ColumnDefinitionBuilder, Dialect, Kysely, RawBuilder, SelectQueryBuilder } from "kysely";
import type { z } from "zod";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { AccionDeclarada, Action, AuthDecision, BaseCtx, Capacidad, FalloMiddleware, FuncionRuta, McpPluginDef, MigracionDatos, Proveedores, ColumnDef, ControllerOptions, EndpointDef, ExposedName, HttpMethod, Include, IrregularPath, OrderBy, PermissionContext, PluginDef, PluginEntity, RenombreTabla, RouteSecurity, SecurityDef, SecurityHooks, SessionInfo, Where } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";

export type Raw = RawBuilder<unknown>;

// ===================================================================================== motor

/** Motores incluidos: `pg` (también PGlite), `sqlite`, `mysql` y `mssql`. */
type EngineName = "pg" | "sqlite" | "mysql" | "mssql" | (string & Record<never, never>);
export type IdentifierCase = "preserve" | "lower" | "upper";
/** Campo de salida de un SELECT: necesario para armar los objetos JSON de las relaciones en cada motor. */
export type OutField = { name: string; kind: "col" | "json" | "rel" };
/** Cómo devuelve filas una escritura: `returning` (PG/SQLite), `output` (MSSQL `OUTPUT inserted.*`) o `none` (MySQL: se relee). */
type ReturningMode = "returning" | "output" | "none";
/** Índice resuelto (nombres en BD) listo para crear. */
export type ResolvedIndex = { name: string; table: string; columns: string[]; unique: boolean };
/**
 * Contrato de un motor: tipos SQL, lectura/escritura de valores, agregación JSON de las relaciones, LIKE sin mayúsculas,
 * paginación, identity, secuencias (`createSequence`, `nextValue`, `setValue`) e índices. El ServerController arma la consulta sólo con estas primitivas.
 */
export type Engine = { name: EngineName; returning: ReturningMode; ifNotExists: boolean; escape: Raw | null; defaultValues: Raw; columnType(c: ColumnDef): string; selectExpr(ref: Raw, c: ColumnDef): Raw; toDb(c: ColumnDef, v: unknown): unknown; readJson(v: unknown): unknown; jsonOne(sub: Raw, alias: string, fields: OutField[]): Raw; jsonMany(sub: Raw, alias: string, fields: OutField[]): Raw; ilike(left: Raw, pattern: unknown): Raw; page(limit: number | undefined, offset: number | undefined): Raw | null; autoincrement(cb: ColumnDefinitionBuilder): ColumnDefinitionBuilder; createSequence(exec: Kysely<any>, name: string, start: number, increment: number): Promise<void>; nextValue(exec: Kysely<any>, name: string): Promise<number>; setValue(exec: Kysely<any>, name: string, value: number): Promise<void>; createIndex(exec: Kysely<any>, ix: ResolvedIndex): Promise<void> };

// ===================================================================================== controller

/** `exec` = la conexión o la transacción en curso; `state` = bolsa del request (`session`, `permiso`, `route`, `can`...). `body` = la entrada ya leída (la saneará quien la reporte). */
export type ServerCtx = BaseCtx & { request?: Request; exec: Kysely<any>; inTransaction?: boolean; state: Record<string, unknown>; body?: unknown };
/**
 * Los helpers de una columna calculada: `col` (una columna PROPIA, con el caso del motor), `alias` (el alias de la tabla
 * en la consulta), `engine`, `table` (la tabla real de la entidad, con el caso del motor) y, para las subconsultas: `db`/`kysely` (el
 * constructor de consultas), `ref` (una columna de otra tabla, calificada y con el caso del motor; el propio alias de la fila no se cambia) y `sub` (una
 * subconsulta sobre otra tabla).
 */
export type ComputedHelpers = { col(field: string): Raw; alias: string; engine: Engine; table: string; db: Database; kysely: Kysely<any>; ref(calificador: string, campo: string): Raw; sub(tabla: string): SelectQueryBuilder<any, any, any>; concatTexto(columna: Raw, sufijo: string): Raw };
/** SQL quemado para columnas virtuales: string con `{campo}`, `{ pg, sqlite, mysql, mssql }` por motor, o función con helpers. */
export type ComputedSql = string | Partial<Record<EngineName, string>> | ((h: ComputedHelpers) => Raw | string);
type SseHandler<Ctl> = (this: Ctl, arg: any, send: (text: string) => void, ctx: ServerCtx) => Promise<void> | void;
export type ServerEndpoint<P extends Pojo> = { handler?(this: ServerController<P>, arg: any, ctx: ServerCtx): unknown; sse?: SseHandler<ServerController<P>> };
/** Tabla de configuración de las entidades (`plural/cfg`): una fila por entidad (pk = plural). Se declara en `Database` o por controller; sin ella `/cfg` no se expone. */
export type CfgTableDef = { table: string; columns: { pk: string; json: string; fecha: string } };
/** Índice de una tabla (columnas por nombre de campo del POJO). Default `ix_<tabla>_<columnas>` (o `ux_` si es único). */
type IndexDef = { columns: string[]; unique?: boolean; name?: string};
/** Relaciones (y sus detalles anidados) que propaga la escritura. `true` = sin anidar más. */
export type WritePropagation = { [relation: string]: true | WritePropagation };
/**
 * Config del ServerController. `table` default: la de la entidad (plural). `doc` fuentes `.md`; `columnNames` nombres en BD;
 * `computed` SQL de las columnas virtuales; `sse` handlers por acción; `endpoints` implementación de los especiales; `cfg`
 * tabla de `/cfg` (o `false`); `expose` qué rutas se registran; `routes` irregulares; `security` (default: la de la
 * entidad); `hidden` columnas que nunca salen; `getPropagation`/`setPropagation` detalles que se leen/escriben con el padre;
 * `validarSalida` cómo se valida la salida (el Zod derivado de las columnas y las relaciones) y `onSalidaInvalida` el aviso.
 */
export type ServerControllerConfig<P extends Pojo> = ControllerOptions<P, ServerController<P>, ServerCtx> & { db: Database; migraciones?: readonly MigracionDatos[]; plugin?: ServerPlugin; table?: string; doc?: DocSources<ServerController<P>>; exposeDoc?: boolean; docBase?: string | URL; identifierCase?: IdentifierCase; columnNames?: Record<string, string>; computed?: Record<string, ComputedSql>; relations?: Record<string, { controller?: () => ServerController<any> }>; sse?: Partial<Record<Action, SseHandler<ServerController<P>>>>; endpoints?: Record<string, ServerEndpoint<P>>; paths?: Record<string, PathImpl<any>>; cfg?: CfgTableDef | false; expose?: ExposedName[]; routes?: ExtraRoute<ServerController<P>>[]; security?: boolean | SecurityDef; hidden?: string[]; indexes?: IndexDef[]; autoIndexes?: boolean; getPropagation?(this: ServerController<P>): Include; setPropagation?(this: ServerController<P>): WritePropagation; defaultOrder?: OrderBy; register?: boolean; validarSalida?: ModoSalida; onSalidaInvalida?: (aviso: AvisoSalida) => void };
/** Implementación en el server de un `path` declarado en la entidad (`this` = el controller, o el plugin si viene de uno). */
export type PathImpl<Ctl> = { handler?(this: Ctl, input: ExtraRouteInput, ctx: ServerCtx): unknown; sse?(this: Ctl, input: ExtraRouteInput, send: (text: string) => void, ctx: ServerCtx): Promise<void> | void };
export type SelectOptions = { alias?: string; fields?: string[]; where?: Where; orderBy?: OrderBy; limit?: number; offset?: number; include?: Include; extra?: Raw[]};
/** Opciones de `syncSchema()`: `migrate` recibe la fila ANTERIOR y retorna los valores nuevos; `keepExtra` (default `true`) conserva las columnas sobrantes y sólo `keepExtra: false` las borra; `dryRun` sólo planea. */
export type SyncSchemaOptions = { migrate?(previous: Record<string, unknown>): Record<string, unknown> | undefined | Promise<Record<string, unknown> | undefined>; keepExtra?: boolean; dryRun?: boolean};
export type SyncSchemaResult = { table: string; created: boolean; added: string[]; dropped: string[]; migrated: number; dryRun: boolean };
/** Relación cuyo detalle vive en OTRA base: se resuelve con un join de aplicación por POJOs (`IN` en lote). */
export type DeferredInclude = { path: string[]; rel: string; owner: ServerController<any>; include: Include | undefined };
/** SELECT armado: SQL, campos de salida y relaciones diferidas (cross-db). */
export type BuiltSelect = { query: Raw; fields: OutField[]; deferred: DeferredInclude[] };
/**
 * Cómo se comporta la validación de la SALIDA (el Zod derivado de las columnas y las relaciones):
 * `estricto` falla (pruebas y desarrollo), `aviso` registra el campo y la fila (producción) y `off` no valida.
 */
export type ModoSalida = "estricto" | "aviso" | "off";
/** Un problema de la salida: el campo que falla, la ruta exacta (`lineas[2].precio`) y el motivo. */
export type ProblemaSalida = { campo: string; ruta: string; mensaje: string };
/** Un aviso de salida inválida: la entidad, el campo, la ruta, el motivo y la identidad de la fila (sin su contenido). */
export type AvisoSalida = ProblemaSalida & { entidad: string; fila: string };

// ===================================================================================== database / router

export type DatabaseOptions = { engine: Engine; dialect: Dialect; identifierCase?: IdentifierCase; cfg?: CfgTableDef };
export type DbFactoryOptions = { identifierCase?: IdentifierCase; cfg?: CfgTableDef };
/**
 * `context(req)` se mezcla en el ctx; `guard(route, req, ctx)` autoriza por id de ruta (retornar un Response corta);
 * `plugins` = resultados de `createServer` (sus controllers y rutas se registran; sus puertas entran al registro si el
 * consumidor no definió las suyas); `doc`/`docView` documentación general; `cors` preflight y cabeceras.
 */
export type RouterOptions = { basePath?: string; context?(req: Request): Partial<ServerCtx> | Promise<Partial<ServerCtx>>; exposeErrors?: boolean; onError?(error: unknown, req: Request, info?: RouteInfo, ctx?: Partial<ServerCtx>): void; doc?: DocSources<unknown>; docBase?: string | URL; docView?: DocViewOptions; routes?: ExtraRoute<Router>[]; raiz?: ExtraRoute<Router>[]; cors?: boolean | CorsOptions; guard?(route: RouteInfo, req: Request, ctx: Partial<ServerCtx>): Response | undefined | void | Promise<Response | undefined | void>; plugins?: ServerPlugin[]; capacidades?: Partial<Proveedores>};
export type CorsOptions = { origin?: string; methods?: string; headers?: string; maxAge?: number };

// ===================================================================================== rutas

export type ExtraRouteInput = { request: Request; params: Record<string, string>; query: URLSearchParams; body: unknown; pks?: string[]};
/** Ruta irregular del server: el path transversal (`IrregularPath`) más `handler` (un `Response` pasa tal cual; `undefined` → 204; otro valor → JSON 200) y/o `sse`. */
export type ExtraRoute<Ctl = unknown> = IrregularPath & PathImpl<Ctl>;
export type ActionRouteSpec = { name: string; method: HttpMethod; path: string; pkParams: string[]; sse: boolean; endpoint?: EndpointDef};
/** Descripción de una ruta registrada: `id` estable `METHOD:/ruta` (seguridad por ruta), `kind`, `name`, `entity` dueña, `security` efectiva. */
export type RouteInfo = { id: string; method: HttpMethod; path: string; kind: "action" | "extra" | "doc"; name: string; entity?: string; sse: boolean; security: RouteSecurity };
/** Ruta registrada con su handler (Web `Request` → `Response`); `params` los del host o los del matcher genérico. */
export type RouteDef = RouteInfo & { handle(req: Request, params: Record<string, string>, opciones?: OpcionesPeticion): Promise<Response> };
/**
 * Las opciones de una peticion INTERNA (la que no llega por la red): la sesion ya resuelta (no se vuelve a extraer) y
 * la empresa activa. La usa el canal en vivo: su peticion entra al MISMO Router que una HTTP (permiso, Zod y ganchos).
 */
export type OpcionesPeticion = { sesion?: SessionInfo | null; empresa?: string | null; app?: string | null };

// ===================================================================================== plugins (server)

/** Path de plugin en el server: el transversal más `handler`/`sse` con `this` = el plugin armado. */
export type ServerPath = IrregularPath & PathImpl<ServerPlugin>;
/** Particularidades de servidor de una entidad de plugin (todo lo de `ServerControllerConfig` salvo `db`), inyectadas sobre la transversal. */
type ServerEntityExtras = Omit<ServerControllerConfig<any>, "db" | "endpoints" | "paths"> & { endpoints?: Record<string, EndpointDef<any> & ServerEndpoint<any>>; paths?: Record<string, ServerPath> };
export type ServerPluginEntity = Omit<PluginEntity, "paths"> & ServerEntityExtras;
/** Implementaciones de las puertas que el plugin ofrece (`this` = el plugin armado). El consumidor decide cuáles usa. */
type ServerSecurityDef = { extract?(this: ServerPlugin, req: Request): Promise<SessionInfo | null> | SessionInfo | null; protected?(this: ServerPlugin, info: SessionInfo | null): boolean | Promise<boolean>; permissions?(this: ServerPlugin, info: SessionInfo | null, action: string, entity: string | null, ctx: PermissionContext): AuthDecision | Promise<AuthDecision> };
/** JSON del server de un plugin: el transversal con sus particularidades, `cfg` (Zod de la configuración), `security`, `seed` y `setup`. */
export type ServerPluginDef = Omit<PluginDef, "entities" | "irregularPaths" | "rootPaths"> & { entities?: Record<string, ServerPluginEntity>; irregularPaths?: Record<string, ServerPath>; rootPaths?: Record<string, ServerPath>; cfg?: z.ZodType; renombres?: readonly RenombreTabla[]; security?: ServerSecurityDef; seed?(this: ServerPlugin): Promise<void> | void; setup?(this: ServerPlugin): void; mounted?(this: ServerPlugin): void; mcp?: McpPluginDef; requiere?: Capacidad[]; usa?: Capacidad[]; ofrece?(this: ServerPlugin): Partial<Proveedores>; acciones?: AccionDeclarada[]; enProceso?: Record<string, FuncionRuta>; onFallo?(this: ServerPlugin, fallo: FalloMiddleware): void | Promise<void> };
/** `db` donde viven las tablas del plugin; `cfg` su configuración JSON (admite `"env:NOMBRE"`); `env` variables para resolverlas (default: el proceso); `services` dependencias vivas que no son JSON (bindings, proveedores), a las que `cfg` se refiere por clave. */
export type ServerPluginRuntime = { db: Database; cfg?: Record<string, unknown> | undefined; env?: Record<string, string | undefined> | undefined; services?: Record<string, unknown> | undefined };
/** Plugin armado en el server: `controllers.<clave>`, `list`, `routes` ya resueltas (irregulares y de entidades), `security` enlazada, `seed()`, `state` y las acciones de los paths como métodos. */
export type ServerPlugin = { name: string; def: ServerPluginDef; db: Database; cfg: Record<string, any>; env: Record<string, string | undefined> | undefined; services: Record<string, unknown> | undefined; controllers: Record<string, ServerController<any>>; list: ServerController<any>[]; routes: ExtraRoute<ServerPlugin>[]; rootRoutes: ExtraRoute<ServerPlugin>[]; security: SecurityHooks; state: Record<string, unknown>; router: Router | null; seed(): Promise<void> } & Record<string, any>;

/** Lo que contesta `router.autoriza`: si la ruta dejaría pasar la petición, con qué código la negaría y el estado que deja (`permiso`, `ambito`). */
export type Autorizacion = { autorizada: boolean; status: number; motivo: string; state: Record<string, unknown> };

// ===================================================================================== hosts

export type AzureHttpRequest = { method: string; url: string; headers: Iterable<[string, string]>; params: Record<string, string>; arrayBuffer(): Promise<ArrayBuffer> };
export type AzureHttpResponseInit = { status: number; headers: Record<string, string>; body?: string | Uint8Array | ReadableStream<Uint8Array> };
type AzureAuthLevel = "anonymous" | "function" | "admin";
/** Lo mínimo de `app` de `@azure/functions` v4 (estructural: no hace falta instalar el paquete aquí). */
export type AzureApp = { http(name: string, options: { methods: string[]; route: string; authLevel: AzureAuthLevel; handler: (req: AzureHttpRequest, ctx: unknown) => Promise<AzureHttpResponseInit> }): void };
/** `stream` pasa el body como stream (SSE en vivo; requiere `app.setup({ enableHttpStream: true })`), default true. */
export type AzureOptions = { authLevel?: AzureAuthLevel; stream?: boolean; functionPrefix?: string };
export type WorkerExecutionContext = { waitUntil(promise: Promise<unknown>): void };
export type WorkerExport<Env> = { fetch(req: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> };

// ===================================================================================== doc

/** Fuentes `.md` (ruta local, `file:` o URL http(s): es indistinto) o función que las retorna. */
type DocSources<Ctl> = string[] | ((this: Ctl) => string[] | Promise<string[]>);
export type DocSheet = { path: string; content: string };
/** Página `/doc?v=1`: `docs-book` del kit de docs por CDN, pineado por SHA. */
export type DocViewOptions = { pin?: string; title?: string; theme?: "light" | "dark"; palette?: string };

// ===================================================================================== drivers

/** Driver SQLite asíncrono estilo `sqlite3` (node-sqlite3): `all`/`run` con callback. */
export type AsyncSqlite = { all(sql: string, params: unknown[], cb: (err: Error | null, rows: unknown[]) => void): unknown; run(sql: string, params: unknown[], cb: (this: { changes?: number; lastID?: number }, err: Error | null) => void): unknown; close?(cb?: (err: Error | null) => void): unknown };

/** Metadatos de una ejecución D1: filas afectadas y último id insertado. */
type D1Meta = { changes?: number | null; last_row_id?: number | null };
/** Resultado de `D1PreparedStatement.all()`/`run()`: filas en `results`, contadores en `meta`. */
export type D1RunResult = { results?: unknown[]; meta?: D1Meta };
/** Función `bind` de una sentencia D1. */
type D1Bind = (...values: unknown[]) => D1StatementLike;
/** Métodos de ejecución de una sentencia D1. */
type D1Execute = { all(): Promise<D1RunResult>; run?(): Promise<D1RunResult> };
/** Sentencia D1: `bind`, `all`/`run` y `first` (la primera fila). */
export type D1StatementLike = { bind: D1Bind } & D1Execute & { first?(columnName?: string): Promise<unknown | null> };
/** Binding `D1Database` de un Worker de Cloudflare (lo mínimo que usa el driver). */
export type D1Like = { prepare(sql: string): D1StatementLike };
/** Adaptador de D1 por HTTP: endpoint de query, token Bearer y `fetch` inyectable para pruebas. */
export type D1HttpOptions = { endpoint: string; token: string; fetch?: typeof fetch };
/** Variables de entorno que alimentan el adaptador HTTP de D1. */
export type D1HttpEnv = { D1_HTTP_ENDPOINT?: string; D1_HTTP_TOKEN?: string };
/** Fila de `pragma_table_info` unida a su tabla (introspector de D1). */
export type D1ColumnRow = { tabla: string; name: string; type: string; notnull: number; dflt_value: unknown; pk: number };

/** Valor que viaja por el protocolo SQLite HTTP: escalar JSON o un binario como `{ $b64 }`. */
export type SqliteHttpValue = string | number | boolean | null | { $b64: string };
/** Sentencia del protocolo: SQL con sus parámetros posicionales. */
export type SqliteHttpStmt = { sql: string; params?: SqliteHttpValue[] };
/** Petición del protocolo: `exec` (una sentencia, dentro o fuera de `tx`), `batch` (lista atómica), `begin`, `commit` y `rollback`. */
export type SqliteHttpRequest = { op: "exec" | "batch" | "begin" | "commit" | "rollback"; db: string; sql?: string; params?: SqliteHttpValue[]; stmts?: SqliteHttpStmt[]; tx?: string };
/** Resultado de una sentencia: filas, filas afectadas y último id insertado. */
export type SqliteHttpResult = { rows: Record<string, SqliteHttpValue>[]; changes: number; lastId: number | null };
/** Respuesta del protocolo: el resultado de `exec`, los de `batch`, el `tx` de `begin` o el `error`. */
export type SqliteHttpResponse = Partial<SqliteHttpResult> & { results?: SqliteHttpResult[]; tx?: string; error?: string };
/** Opciones del cliente: `endpoint` del anfitrión, `db` (nombre lógico de la base), `secreto` HMAC (≥ 32), `token` Bearer opcional y `fetch` inyectable. */
export type SqliteHttpOptions = { endpoint: string | (() => string | Promise<string>); db: string; secreto: string; token?: string | (() => string | Promise<string>); fetch?: typeof fetch };
/** Opciones del anfitrión: carpeta de las bases, secreto HMAC, ventana de la firma, vida máxima de una transacción, filtro de bases y puerta extra. */
/** Temporizador del anfitrión SQLite HTTP (inyectable: las pruebas vencen transacciones sin carreras de reloj). */
export type RelojTx = { programar(fn: () => void, ms: number): number; cancelar(id: number): void };
export type SqliteHttpHostOptions = { dir: string; secreto: string; ventanaMs?: number; txTimeoutMs?: number; reloj?: RelojTx; permitir?(db: string): boolean; autorizar?(req: Request): boolean | Promise<boolean> };
/** Anfitrión armado: `fetch` atiende el protocolo y `close` cierra las bases abiertas. */
export type SqliteHttpHost = { fetch(req: Request): Promise<Response>; close(): void };

/**
 * El resultado de migrar una pk (o una FK que la apunta) a base 36: `cambiada` dice si se tocó el tipo de la columna.
 */
export type MigracionB36 = { tabla: string; columna: string; filas: number; cambiada: boolean };
/** Renombre de tabla: `de` (la vieja) pasa a `a` (la nueva). */

/** Migraci?n de DATOS: la tabla `de` (vieja) se copia a la `a` (la nueva, ya creada con el esquema actual). */
/** Una fila del estado previo de una migración (el registro de lo que se renombró: tabla vieja, nueva y nº de filas). */
export type EstadoMigracion = { id: string; fecha: string; de: string; a: string; filas: number };

/** De dónde sale un dato del ámbito en la petición: un parámetro de query, un parámetro del path, una cabecera o un claim de la sesión. */
export type FuenteAmbito = { query: string } | { param: string } | { cabecera: string } | { sesion: string };
/** Cómo resuelve `contextoDesdePeticion` la app y la empresa de la petición (lo que no se diga queda `null`). */
export type FuentesAmbito = { app?: FuenteAmbito; empresa?: FuenteAmbito};
/** Las capacidades resueltas de un router: el proveedor de cada una y el orden de los plugins (proveedores antes que quien los requiere). */
export type CapacidadesResueltas = { proveedores: Partial<Proveedores>; orden: ServerPlugin[] };
