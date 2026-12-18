/**
 * schemas.ts — TODAS las definiciones de tipos y contratos Zod del núcleo común (client + server).
 * Los módulos (`base`, `pojo`, `entity`, `query`, `registry`, `controller`, `zod`, `sse`) importan sus tipos de aquí.
 * Aquí no hay lógica, sólo tipos (uno por línea), constantes de contrato y schemas Zod.
 * Los tipos propios del servidor que dependen de Kysely viven en `02-controllers/server/schemas.ts`.
 *
 * Secciones: columnas · tipos base · json schema · pojo · query · entidad · seguridad · controller · client · plugins · sse · zod · diagramas
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */
import { z } from "zod";
import { security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { ClientController } from "@Jeff-Aporta/DER/src/02-controllers/client/controller.ts";
import type { TConsulta } from "@Jeff-Aporta/wc-base/schemas.ts";
import type { ClassSpec, DiagramGroup, ErSpec, ErSpecEntity } from "@Jeff-Aporta/wc-diagrams/diagram-types.schemas.ts";

export { type TAccionObj, type TCodigoObj, type TConsulta, type TJson, ZAccionObj, ZConsulta, ZJson } from "@Jeff-Aporta/wc-base/schemas.ts";

// ===================================================================================== columnas

export type ColumnType = "string" | "text" | "int" | "bigint" | "float" | "decimal" | "bool" | "date" | "datetime" | "time" | "json" | "uuid";
export type JsonPrimitive = string | number | boolean | null;
/**
 * Secuencia de una columna: global (`CREATE SEQUENCE` en PG/MSSQL; tabla `_sequences` en SQLite/MySQL) con `name` para
 * compartirla, `start` e `increment`; `scope` = consecutivo por grupo (máximo + incremento dentro del grupo); `pattern`
 * = el número formateado (`"FAC-{n:5}"` → `FAC-00042`); `base` (2..36, default 10) = base en la que se quema el
 * número (base > 10 exige columna string); `as` = `number` (sólo base 10 en columna numérica) o `string`;
 * `mayus` = quema el número en mayúsculas (`base` > 10).
 */
export type SequenceDef = { name?: string; start?: number; increment?: number; scope?: string[]; pattern?: string; base?: number; as?: "number" | "string"; mayus?: boolean};
/**
 * `pk` forma parte de la llave; `autoincrement` = identity del motor (sólo pks enteras); `b36` = la pk es un id en
 * BASE 36 (texto): el motor infiere la secuencia (contador por entidad) y guarda `n.toString(36)`; `nullable` default true
 * salvo pks; `requerido` = la columna es obligatoria y el schema lo TRADUCE a `nullable: false` (`requerido` junto a
 * `nullable: true` es error); `nonNullable` = lo mismo que `requerido` (la forma nueva: las columnas son nulas por
 * defecto y las obligatorias se marcan con `nonNullable: true`); `default` literal o `{ sql }`; `enum` valores permitidos (Zod automático); `virtual` no
 * se persiste (`computed` en el server); `sequence` valor generado al insertar; `zod` refina el valor (en `json` es su
 * molde); `listar` = la columna sale en `list()`; `orden` = su posición en esa lista (1 = la primera; sin `orden` va en
 * el lugar de su declaración).
 *
 * Las banderas que se activan (`pk`, `unique`, `autoincrement`, `b36`, `virtual`, `sequence`, `listar`, `requerido`) se escriben
 * con la constante `true` de `src/00-common/flags.ts` y la propiedad abreviada (`{ type: "string", pk, listar }`).
 */
export type ColumnDef = { type: ColumnType; pk?: true; autoincrement?: true; b36?: true; nullable?: boolean; requerido?: true; nonNullable?: true; length?: number; precision?: number; scale?: number; unique?: true; default?: JsonPrimitive | { sql: string }; enum?: readonly (string | number)[]; virtual?: true; sequence?: true | SequenceDef; zod?: z.ZodType; listar?: true; orden?: number; description?: string };
/** `one` → objeto (1:1 / N:1), `many` → lista (1:N). `target` = nombre de la entidad (JSON puro, se resuelve en diferido) o thunk a la clase. `on` = `columnaLocal: columnaDelDetalle`. */
export type RelationDef = { kind: "one" | "many"; target: string | (() => PojoClass<any>); on: Record<string, string>; description?: string };
/** Cómo aplica el PUT singular el cuerpo sobre el registro actual (acciones de `Obj`): `insert` (default, parcial), `insertIgnore`, `update` o `replace`. */
export type PutMode = "insert" | "insertIgnore" | "update" | "replace";
/** `description` (md o html) describe la tabla y cada `ColumnDef.description` su columna: el seed los vuelve comentarios del motor si los admite, y la doc y los diagramas los muestran. */
export type Schema = { columns: Record<string, ColumnDef>; relations?: Record<string, RelationDef>; primaryKey?: readonly string[]; put?: PutMode; description?: string };
type TSOf<T extends ColumnType> = T extends "int" | "bigint" | "float" | "decimal" ? number : T extends "bool" ? boolean : T extends "datetime" ? Date : T extends "json" ? any : string;
type ColValue<C extends ColumnDef> = C extends { zod: z.ZodType<infer Z> } ? Z : C extends { enum: readonly (infer E)[] } ? E : TSOf<C["type"]>;
/** Campos (columnas) de un schema con sus tipos TS. */
export type ColumnsOf<S extends Schema> = { -readonly [K in keyof S["columns"]]: ColValue<S["columns"][K]> | null | undefined };
/** Metadata resuelta de un schema. */
export type SchemaMeta = { schema: Schema; columns: Record<string, ColumnDef>; persisted: string[]; virtual: string[]; pks: string[]; relations: Record<string, RelationDef>; column(name: string): ColumnDef; relation(name: string): RelationDef; isColumn(name: string): boolean; isRelation(name: string): boolean };

// ===================================================================================== filas (base)

/** La fila que tiene identificador (`id`). */
export type RowId = { id: string };
/** @deprecated Renombrado a `RowId` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaId = RowId;

/** La fila con la fecha de creación (`fhcre`). */
export type RowCreada = { fhcre: string };
/** @deprecated Renombrado a `RowCreada` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaCreada = RowCreada;

/** La fila con las fechas de auditoría: cuándo se creó y cuándo se movió por última vez. */
export type RowDates = RowCreada & { fhact: string | null };
/** @deprecated Renombrado a `RowDates` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaFechas = RowDates;

/** La fila que pertenece a una empresa. */
export type RowCompany = { iempresa: string };
/** @deprecated Renombrado a `RowCompany` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaEmpresa = RowCompany;

/** La fila que tiene autor (quién la hizo). */
export type RowAuthor = { iusuario: string };
/** @deprecated Renombrado a `RowAuthor` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaAutor = RowAuthor;

/** La fila que dice de dónde viene: la entidad y la fila de origen. */
export type RowOrigin = { origin: string | null; idorigin: string | null };
/** @deprecated Renombrado a `RowOrigin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaOrigen = RowOrigin;

/** La fila de un evento (el rastro): qué pasó, de qué estado a qué estado, con qué datos y cuándo. */
export type RowEvent<S = string> = RowId & RowCreada & { clase: string; estadoAnterior: S | null; estado: S | null; datos: unknown };
/** @deprecated Renombrado a `RowEvent` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaEvento<S = string> = RowEvent<S>;


// ===================================================================================== tipos base

/**
 * TIPOS BASE: las FORMAS que se repiten en varios plugins. Un tipo que ya existe NO se re-declara:
 * se hereda con `&` (tipos base + herencia), así la forma vive en un único sitio.
 */

/** Lo que tiene nombre. */
export type ConName = { nombre: string };
/** @deprecated Renombrado a `ConName` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConNombre = ConName;

/** Lo que tiene nombre en inglés (el contrato del protocolo MCP). */
export type ConNameEn = { name: string };
/** @deprecated Renombrado a `ConNameEn` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConNombreEn = ConNameEn;

/** Lo que se identifica por una URI. */
export type ConUri = { uri: string };
/** Lo que tiene título y descripción (opcionales). */
export type ConTitle = { title?: string; description?: string};
/** @deprecated Renombrado a `ConTitle` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConTitulo = ConTitle;

/** Lo que tiene título y descripción en español (las declaraciones propias del consumidor). */
export type ConTitleEs = { titulo?: string; descripcion?: string};
/** @deprecated Renombrado a `ConTitleEs` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConTituloEs = ConTitleEs;

/** Lo que declara su tipo MIME (el nombre del contrato MCP). */
export type ConMime = { mimeType?: string};
/** Lo que guarda el tipo MIME de un fichero (los plugins que almacenan adjuntos). */
export type ConMimeFile = { mime: string };
/** @deprecated Renombrado a `ConMimeFile` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConMimeArchivo = ConMimeFile;

/** La referencia a una entidad: el espacio (el tipo de contexto) y el id de esa entidad. */
export type RefSlow = { tdespacio: string; iref: string };
/** @deprecated Renombrado a `RefSlow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RefDespacio = RefSlow;

/** Zod de la referencia a una entidad (el espacio y su id). */
export const ZRefSlow = z.strictObject({ tdespacio: z.string().min(1).max(60), iref: z.string().min(1).max(120) })
/** @deprecated Renombrado a `ZRefSlow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZRefDespacio = ZRefSlow;
;
/** La configuración que aplica a una app: su id y su configuración. */
export type AppConfig<T = unknown> = { iapp: string; config: T };

// ===================================================================================== json schema

/** El draft de JSON Schema que publica el API (el que entiende un modelo). */
export const JSON_SCHEMA_DRAFT = "https://json-schema.org/draft/2020-12/schema" as const;

/** La forma de un JSON Schema (draft 2020-12): sus props opcionales, aún sin la laxitud de `undefined`. */
type SchemaJsonShape = { type?: string; properties?: Record<string, SchemaJson> | undefined; required?: string[]; [k: string]: unknown };
/**
 * Un JSON Schema (draft 2020-12). Las props OPCIONALES admiten `undefined` (así las produce el Zod que lo valida): con
 * `exactOptionalPropertyTypes` la bandera obliga a decirlo, y el tipo sale del Zod (`ZodOf`) para que tipo y Zod no diverjan.
 */
export type SchemaJson = ZodOf<SchemaJsonShape>["_output"];
/** @deprecated Renombrado a `SchemaJson` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EsquemaJson = SchemaJson;


/** Un JSON Schema de objeto: sus propiedades y las requeridas (con el `$schema` del draft de DER). */
export function schemaObject(properties: Record<string, SchemaJson> = {}, required: string[] = []): SchemaJson {
  return { $schema: JSON_SCHEMA_DRAFT, type: "object", properties, required };
}
/** @deprecated Renombrado a `schemaObject` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esquemaObjeto = schemaObject;


// ===================================================================================== pojo

export type PojoInit = Record<string, unknown>;
/** Constructor de un POJO concreto (clase hija de Pojo con `schema`). */
export type PojoClass<T extends Pojo = Pojo> = { new (init?: PojoInit | Pojo): T; schema: Schema; readonly meta: SchemaMeta; fromJSON<X extends Pojo>(this: new (init?: PojoInit) => X, obj: unknown): X; fromList<X extends Pojo>(this: new (init?: PojoInit) => X, list: unknown): X[]; prototype: T };
export type PojoOf<S extends Schema> = Pojo & ColumnsOf<S>;
export type GeneratedPojoClass<S extends Schema> = { new (init?: PojoInit | Pojo): PojoOf<S>; schema: S; readonly meta: SchemaMeta; fromJSON<X extends Pojo>(this: new (init?: PojoInit) => X, obj: unknown): X; fromList<X extends Pojo>(this: new (init?: PojoInit) => X, list: unknown): X[]; prototype: PojoOf<S> };
/** Llaves de datos de un POJO (excluye métodos y miembros de la base). */
export type FieldsOf<P> = Exclude<{ [K in keyof P]: P[K] extends (...a: any[]) => any ? never : K }[keyof P], keyof Pojo | "$meta"> & string;
type PatchValue<V> = V extends Date ? V | string | null : V extends (infer E)[] ? (E extends Pojo ? (Patch<E> | E)[] : V) | null : V extends Pojo ? Patch<V> | V | null : V extends Record<string, unknown> ? { [K in keyof V]?: PatchValue<V[K]> } | null : V | null;
export type PojoPartialOp = "insert" | "insertIgnore" | "update";
/** Cambios parciales tipados para `pojo.insert/insertIgnore/update` (`null` = quitar, según el molde). */
export type Patch<P> = { [K in FieldsOf<P>]?: PatchValue<NonNullable<P[K]>> } & Record<string, unknown>;
/** Consulta tipada (`true` marca la hoja; objetos descienden; `"*"` y `"[campo=valor]"` de Obj). */
export type PojoQuery<P> = { [K in FieldsOf<P>]?: TConsulta } & Record<string, TConsulta>;

// ===================================================================================== query

export type FieldOps = { eq?: unknown; ne?: unknown; gt?: unknown; gte?: unknown; lt?: unknown; lte?: unknown; in?: unknown[]; nin?: unknown[]; between?: [unknown, unknown]; like?: string; ilike?: string; contains?: string; startsWith?: string; endsWith?: string; isNull?: boolean };
/** Operadores admitidos en `where` (`campo: { op: valor }`). */
export const FIELD_OPS: ReadonlySet<string> = new Set(["eq", "ne", "gt", "gte", "lt", "lte", "in", "nin", "between", "like", "ilike", "contains", "startsWith", "endsWith", "isNull"]);
/** Filtro: `campo: valor` (igualdad; `null` → IS NULL; array → IN), `campo: { op: valor }`, `relacion: { ...filtro del detalle }` (EXISTS) y los lógicos `$and`, `$or`, `$not`. */
export type Where<P = any> = { [K in FieldsOf<P>]?: unknown } & { $and?: Where<P>[]; $or?: Where<P>[]; $not?: Where<P> };
/** JData de relaciones (es una TConsulta de Obj): `true` incluye, objeto anida, `"*"` = todas. */
export type Include = { [relation: string]: boolean | Include | undefined };
/** Un ítem de `orderBy`: texto (`"-campo"`) u objeto `{ field, dir }` (el tipo sale del Zod, declarado más abajo). */
export type OrderItem = z.infer<typeof ZOrderItem>;
export type OrderBy = OrderItem | OrderItem[];
/** `query()`: por GET viaja como `?q=<JSON>`. `orderBy`: `"campo"` asc, `"-campo"` desc, o `{ field, dir }`. `page` 1-based; `pageSize` default el de la entidad (50), tope `maxPageSize` (1000). */
export type QuerySpec<P = any> = { select?: FieldsOf<P>[] | string[]; where?: Where<P>; orderBy?: OrderBy; page?: number; pageSize?: number; include?: Include };
export type NormalizedOrder = { field: string; dir: "asc" | "desc" };
export type PageLimits = { pageSize: number; maxPageSize: number };

// ===================================================================================== entidad

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
/** Las nueve acciones CRUD/colección de todo controller. */
export const ACTIONS = ["get", "post", "put", "delete", "list", "query", "postList", "putList", "deleteList"] as const;
export type Action = typeof ACTIONS[number];
/** Acciones de configuración JSON (`plural/cfg`). */
export type CfgAction = "getCfg" | "putCfg";
/** Documentación (`plural/doc` → md autogenerado + secciones; `plural/doc?v=1` → vista iswc). */
export type DocAction = "doc" | "docView";
/** Resultado de un pre*: truthy = mensaje de error (string literal, o `true` = "Datos inválidos"), falsy = OK. */
export type Check = string | boolean | null | undefined | void | 0;
export type CheckResult = Check | Promise<Check>;
/** Entrada de `preConfirm`: unión discriminada por `action` (cada acción con su forma exacta de argumento). */
export type ConfirmInput<P> = { action: "get" | "post" | "put" | "delete"; arg: P } | { action: "getCfg"; arg: undefined } | { action: "putCfg"; arg: undefined; cambios: Record<string, unknown> } | { action: "list"; arg: undefined } | { action: "query"; arg: QuerySpec<P> } | { action: "postList" | "putList" | "deleteList"; arg: P[] } | { action: "endpoint"; name: string; arg: P | P[] };
/** Resultado de un hook `after*` (efecto secundario tras escribir: no corta ni cambia el resultado; si lanza, el error sube al llamador). */
export type AfterResult = void | Promise<void>;
/** Verificaciones (`pre*`) y efectos posteriores (`after*`: tras `post`/`put`/`delete` y sus listas, con la fila guardada o borrada; no corren si `put`/`delete` no encontraron la fila). `this` es el controller que las ejecuta (client o server). `preConfirm` corre en todas las acciones antes del pre* específico. */
export type Hooks<P extends Pojo, Ctl = any, Ctx = any> = { preConfirm?(this: Ctl, input: ConfirmInput<P>, ctx: Ctx): CheckResult; preGet?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; prePost?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; prePut?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; preDelete?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; preList?(this: Ctl, ctx: Ctx): CheckResult; preQuery?(this: Ctl, query: QuerySpec<P>, ctx: Ctx): CheckResult; prePostList?(this: Ctl, list: P[], ctx: Ctx): CheckResult; prePutList?(this: Ctl, list: P[], ctx: Ctx): CheckResult; preDeleteList?(this: Ctl, list: P[], ctx: Ctx): CheckResult; preGetCfg?(this: Ctl, ctx: Ctx): CheckResult; prePutCfg?(this: Ctl, changes: Record<string, unknown>, ctx: Ctx): CheckResult; afterPost?(this: Ctl, saved: P, ctx: Ctx): AfterResult; afterPut?(this: Ctl, saved: P, ctx: Ctx): AfterResult; afterDelete?(this: Ctl, deleted: P, ctx: Ctx): AfterResult; afterPostList?(this: Ctl, list: P[], ctx: Ctx): AfterResult; afterPutList?(this: Ctl, list: P[], ctx: Ctx): AfterResult; afterDeleteList?(this: Ctl, list: P[], ctx: Ctx): AfterResult };
/** Configuración JSON de la ENTIDAD (`GET/PUT plural/cfg`): `zod` = molde con defaults; el PUT aplica `Obj.update` (sólo llaves del molde). */
export type CfgDef = { zod: z.ZodType };
/** Endpoint especial: `one` → singular/pks.../nombre con un pojo; `many` → plural/nombre con pojo[]. `returns` cómo castea el client. */
export type EndpointDef<P extends Pojo = any> = { method: HttpMethod; scope: "one" | "many"; returns?: "pojo" | "list" | "json"; path?: string; alias?: string; pre?(this: any, arg: P | P[], ctx: any): CheckResult; description?: string };
/**
 * Definición de una entidad REST. `pojo` (clase) o `schema` (JSON: el POJO se genera); `name` para relaciones (default
 * `singular`); `table` nombre en BD (default: plural, luego singular, con `/` → `_`); `security` compartida con el
 * client (qué acciones son públicas/protegidas); `doc` fuentes `.md` para `plural/doc`; `exposeDoc` expone `plural/doc` (por defecto NO: la doc de una entidad se publica solo si se pide).
 *
 * Las columnas que salen en `list()` las marca cada columna con `listar` (ver `ColumnDef`): no hay lista aparte.
 */
export type EntityDef<P extends Pojo = Pojo> = { pojo?: PojoClass<P>; schema?: Schema; name?: string; singular: string; plural: string; table?: string; singularSuffix?: string; pluralSuffix?: string; getInclude?: Include; pageSize?: number; maxPageSize?: number; hooks?: Hooks<P>; endpoints?: Record<string, EndpointDef<P>>; paths?: Record<string, IrregularPath>; cfg?: CfgDef; doc?: string[]; exposeDoc?: boolean; itemHooksOnLists?: boolean; security?: boolean | SecurityDef; exposed?: boolean; administrable?: boolean; description?: string; groups?: readonly string[] };
export type RouteMatch = { name: Action | string; endpoint?: EndpointDef; pks: string[]; sse: boolean };

// ===================================================================================== seguridad (transversal)

/** Nombre lógico que puede exponer un controller: acción CRUD, cfg, doc o endpoint especial. */
export type ExposedName = Action | CfgAction | "doc" | (string & Record<never, never>);
/** Seguridad EFECTIVA de una ruta: `protected` exige sesión; `permissions` evalúa además `permissions()` del registro con `action` (default: id de la ruta). */
export type RouteSecurity = { protected: boolean; permissions: boolean; action?: string};
/** Detalle de la seguridad DECLARADA de una ruta: cada llave es opcional; `action` arrastra `permissions` y `protected` (inferencia `action ⇒ permissions ⇒ protected`). */
export type SecurityObject = { protected?: boolean; permissions?: boolean; action?: string};
/** Seguridad declarada en una entidad o controller: `public` gana; `protected` `true` = todas las no públicas; `actions` ids personalizados por acción. */
export type SecurityDef = { public?: ExposedName[]; protected?: true | ExposedName[]; permissions?: boolean; actions?: Partial<Record<ExposedName, string>> };
/**
 * Seguridad DECLARADA de una ruta irregular, en su FORMA MÍNIMA (se infiere, no se escribe a mano): nada/`false`/`"public"` =
 * pública; `"protected"` = sólo sesión; `true` = sesión + permisos con el id de la ruta; `{ action }` = sesión + permisos
 * con esa acción. La forma larga `{ protected, permissions, action }` sigue valiendo (compatibilidad); lo que contradiga
 * la inferencia da ERROR al registrar la ruta.
 */
export type SecurityInput = boolean | "public" | "protected" | SecurityObject;
/** Sesión autenticada (la entrega `extract()` del registro; viaja en `ctx.session` y, en el server, en `ctx.state.session`). */
export type SessionInfo = { id: string; role?: string | null; claims?: Record<string, unknown> | undefined; [k: string]: unknown };
/** Resultado de `permissions()`: `value` es el valor efectivo del permiso (viaja en `ctx.state.permiso`). */
export type AuthDecision = { allowed: boolean; value?: unknown; reason?: string };
/** Contexto extra de una decisión de permisos (verbo HTTP y, en el server, la ruta). */
export type PermissionContext = { method?: string; route?: unknown };
/**
 * Puertas del registro global (de libre definición por el consumidor; los plugins sólo aportan implementaciones):
 * `extract(req)` saca la sesión del request (p.ej. del JWT); `protected(info)` decide si hay sesión válida (default:
 * `info !== null`); `permissions(info, action, entity, ctx)` decide si la acción se permite. Sin `extract` no hay
 * seguridad: toda ruta se sirve (skip).
 */
export type SecurityHooks = { extract?: ((req: Request) => Promise<SessionInfo | null> | SessionInfo | null); protected?: ((info: SessionInfo | null) => boolean | Promise<boolean>); permissions?: ((info: SessionInfo | null, action: string, entity: string | null, ctx: PermissionContext) => AuthDecision | Promise<AuthDecision>)};
/** `ctx.state.can(action, entity?)`: evalúa una acción de seguridad para la sesión del request (sin puertas: permitido). */
export type CanFn = (action: string, entity?: string | null) => Promise<AuthDecision>;
/**
 * Lo que el MIDDLEWARE GLOBAL de un plugin recibe cuando una ruta falla: la causa, el estado HTTP, la petición, la ruta
 * que se ejecutó, la sesión que la llevaba y la entrada que se recibió.
 */
export type FailureMiddleware = { error: unknown; status: number; request: Request; ruta: { id: string; method: string; path: string; entity?: string }; sesion: SessionInfo | null; entrada?: unknown };
/** @deprecated Renombrado a `FailureMiddleware` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FalloMiddleware = FailureMiddleware;


// ===================================================================================== controller

export type BaseCtx = { signal?: AbortSignal; include?: Include; session?: SessionInfo | null; [key: string]: unknown };
export type ActionArgs<P> = { get: P; post: P; put: P; delete: P; list: undefined; query: QuerySpec<P>; postList: P[]; putList: P[]; deleteList: P[] };
export type ActionResults<P> = { get: P | null; post: P; put: P | null; delete: P | null; list: P[]; query: P[]; postList: P[]; putList: P[]; deleteList: P[] };
/** Reemplaza la implementación de una acción. `next()` ejecuta la implementación por defecto. */
export type ActionOverride<P, Ctl, Ctx, A extends Action> = (this: Ctl, arg: ActionArgs<P>[A], ctx: Ctx, next: (arg?: ActionArgs<P>[A]) => Promise<ActionResults<P>[A]>) => Promise<ActionResults<P>[A]> | ActionResults<P>[A];
/** Overrides: SOLO las 9 acciones CRUD/colección. NO cubren cfg, endpoints, `/sse` ni `doc`. */
export type ActionOverrides<P, Ctl, Ctx> = { [A in Action]?: ActionOverride<P, Ctl, Ctx, A> };
export type ControllerOptions<P extends Pojo, Ctl, Ctx> = { hooks?: Hooks<P, Ctl, Ctx>; actions?: ActionOverrides<P, Ctl, Ctx> };

// ===================================================================================== client

export type ClientCtx = BaseCtx & { headers?: HeadersInit };
export type HeadersSource = HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
/** `baseUrl` incluye el basePath (`http://localhost:8000/api`); `fetch` inyectable; `headers` fijas o función (p.ej. el token). */
/** Fallo de una petición del cliente (≥ 400 salvo 404, o error de red): lo que recibe `onFail`. */
export type ClientFail = { method: string; path: string; status: number; message: string; body?: unknown; stack?: string; controller?: string; url?: string };
export type ClientConfig<P extends Pojo, Ctl = any> = ControllerOptions<P, Ctl, ClientCtx> & { baseUrl: string; fetch?: typeof fetch; headers?: HeadersSource; onFail?: ((fallo: ClientFail) => void)};

// ===================================================================================== constantes de banderas

/**
 * La puerta de las entidades que el plugin sirve por sus rutas (no se publican por CRUD): `exposed` y
 * `administrable` a `false` y la seguridad activada. Es la misma constante para todos los plugins (no se reescribe
 * en cada `index.ts`).
 */
export const BASE_HIDDEN = { exposed: false, administrable: false, security } as const
/** @deprecated Renombrado a `BASE_HIDDEN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const BASE_OCULTA = BASE_HIDDEN;
;

// ===================================================================================== plugins (JSON transversal)

/** Dónde cuelga un path: del `singular` de la entidad, de su `plural` o de ninguna entidad (`none`). */
export type RoutePrefix = "singular" | "plural" | "none";
/** Una función de ruta: la acción principal de una ruta o una de sus variantes (`this` = el plugin armado). */
export type RouteFunction = (this: any, ...args: any[]) => unknown;
/**
 * La acción PRINCIPAL de una ruta: su función y su nombre público. El nombre público es, por defecto, la CLAVE de la ruta
 * (`action: { fn }` en la ruta `crear` → `plugin.crear`); si la operación tiene otro nombre histórico, se declara
 * (`action: { fn, nombre: "misPermisos" }` → `plugin.misPermisos`) y NUNCA se cambia el nombre ya publicado.
 */
export type RouteAction = { fn: RouteFunction; nombre?: string };
/** Las variantes de una ruta: otra forma de la MISMA url (mismo path, método y seguridad): se declaran con su nombre. */
export type VariantsRoute = Record<string, RouteFunction>;
/** @deprecated Renombrado a `VariantsRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VariantesRuta = VariantsRoute;

/** Lo que una variante puede CAMBIAR de la acción principal: el zod de la entrada y el `returns` (lo que no aparece, se hereda). */
export type CfgVariant = { zod?: z.ZodType; returns?: "pojo" | "list" | "json" | "void" };
/** @deprecated Renombrado a `CfgVariant` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CfgVariante = CfgVariant;

/** Los ajustes de las variantes: un vector PARALELO a `variant` (sus claves son las de `variant`; una de más no compila). */
export type CfgVariants<V extends VariantsRoute = VariantsRoute> = { [K in keyof V]?: CfgVariant };
/** @deprecated Renombrado a `CfgVariants` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CfgVariantes<V extends VariantesRuta = VariantesRuta> = CfgVariants<V>;

/** La parte TRANSVERSAL de una ruta: su método, su path y lo demás (sin sus operaciones). */
export type RouteBase = { method: HttpMethod; path: string; alias?: string; prefix?: RoutePrefix; pks?: boolean; security?: SecurityInput; zod?: z.ZodType; returns?: "pojo" | "list" | "json" | "void"; id?: string; description?: string };
/** @deprecated Renombrado a `RouteBase` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RutaBase = RouteBase;

/**
 * Path irregular (no sigue las reglas REST). A nivel de plugin (`irregularPaths`) no pertenece a ninguna entidad (`prefix` `none`);
 * dentro de una entidad (`paths`) cuelga de su `plural` (default) o `singular`; con `pks` (solo `singular`) lleva las pks de la
 * entidad (`usuario/{iusuario}/sufijo`) y el handler las recibe en `input.pks`. `zod` valida el body en el client; `returns` cómo
 * castea el client.
 *
 * SUS OPERACIONES: `action` (la acción PRINCIPAL de la ruta: la función de esa url) y, si la misma url tiene otras formas,
 * `variant` (un objeto `{ nombre: función }`) con sus ajustes en `cfgVariants` (las mismas claves que `variant`). Una ruta que
 * declara operaciones SIEMPRE tiene `action`: el TIPO no deja declarar `variant` sin `action` (ni las dos cosas a la vez: son
 * campos distintos, no se pueden mezclar).
 *
 * `alias` (tras `path`) declara el ALIAS DE RUTA de esa ruta: las demás rutas del MISMO plugin escriben su path como
 * `@<alias>/…` y el motor lo expande al `path` de la ruta que lo declara (`path: "notificaciones/avisos", alias: "avisos"`
 * → `path: "@avisos/contador"` = `notificaciones/avisos/contador`). Es HERMÉTICO: el alias solo vale dentro de su plugin.
 */
export type IrregularPath<V extends VariantsRoute = VariantsRoute> = RouteBase & { action?: RouteAction; variant?: V; cfgVariants?: CfgVariants<V> };
/**
 * Declara una ruta con sus variantes: INFIERE las claves de `variant` y EXIGE que `cfgVariants` hable de esas mismas
 * (un cfg de una acción que no existe NO compila). Las rutas sin variantes se escriben como una ruta normal.
 */
export function defineRoute<const V extends VariantsRoute, const C extends CfgVariants<V>>(
  route: RouteBase & { action: RouteAction; variant?: V; cfgVariants?: C },
): RouteBase & { action: RouteAction; variant?: V; cfgVariants?: C } {
  return route;
}
/** @deprecated Renombrado a `defineRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const defineRuta = defineRoute;

/** Entidad de un plugin: la definición compartida con su schema JSON y, EXPLÍCITOS, `exposed` (se publica por API), `administrable` (admite escrituras por CRUD) y `expose` (qué acciones se publican: si no está, todas; sin `get`/`put`/`delete` la pk NO sale en ninguna URL). */
export type PluginEntity = Omit<EntityDef<any>, "pojo" | "schema" | "exposed" | "administrable"> & { schema: Schema; exposed: boolean; administrable: boolean; expose?: ExposedName[] };
/**
 * Plugin = JSON transversal: entidades (schema, rutas regulares REST y sus `paths`), `irregularPaths` (los que no pertenecen a
 * ninguna entidad) y `rootPaths` (los que se montan en la RAÍZ del origen, fuera del `basePath` del API: el MCP). El server lo reusa tal cual y le INYECTA sus particularidades (`Obj.insert`): handlers, hidden, puertas…
 */
/**
 * Plugin = JSON transversal: entidades (schema, rutas regulares REST y sus `paths`), `irregularPaths` (los que no pertenecen a
 * ninguna entidad) y `rootPaths` (los que se montan en la RAÍZ del origen, fuera del `basePath` del API: el MCP). El server lo reusa tal cual y le INYECTA sus particularidades (`Obj.insert`): handlers, hidden, puertas…
 *
 * `singular` y `plural` son el espacio de nombres del plugin (sus rutas raíz) y `alias` sus atajos de ruta. Los tres se
 * escriben con TOKENS `@…` que se resuelven DENTRO del plugin (herméticos): `@name` (el nombre del plugin), `@singular`,
 * `@plural` y `@<clave>` (un alias declarado por el plugin). El singular y el plural NO llevan `_` ni `-`.
 */
/**
 * Los atributos de ruta de una entidad que se pueden CITAR con `#…` (`name`, `singular` y `plural`): son los que
 * el motor resuelve cuando se cita `@<clave>#<attr>`.
 */
export type AliasEntity = { name?: string; singular?: string; plural?: string };
/** @deprecated Renombrado a `AliasEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AliasEntidad = AliasEntity;

/** Los tokens RESERVADOS del plugin: no se pueden declarar como alias ni como entidad (`@name`, `@singular`, `@plural`). */
export const TOKENS_RESERVED: readonly string[] = ["name", "singular", "plural"]
/** @deprecated Renombrado a `TOKENS_RESERVED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TOKENS_RESERVADOS = TOKENS_RESERVED;
;
/**
 * Los prefijos de ruta de RAÍZ RESERVADOS: cada uno es de un plugin y NADIE MÁS puede pisarlo (el motor avisa al
 * registrar la ruta y nombra a los dos). Hoy: `x` → el acortador de URLs (`dat-cuturl`), que sirve el GATEWAY
 * `GET /x/<id>` (el prefijo comodín de acortamiento: una letra, corto a propósito).
 */
export const PREFIXES_ROOT_RESERVED: Readonly<Record<string, string>> = { x: "cuturl" }
/** @deprecated Renombrado a `PREFIXES_ROOT_RESERVED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PREFIJOS_RAIZ_RESERVADOS = PREFIXES_ROOT_RESERVED;
;
/**
 * El tipo de un schema de Zod cuya SALIDA se declara con `T`: la salida de Zod lleva `undefined` en las props
 * OPCIONALES (así la produce `.optional()`), y con `exactOptionalPropertyTypes` la bandera obliga a decirlo.
 * Sin este tipo, cada `z.ZodType<T>` chocaba con el `T` de DER (el mismo error en cada schema con `.optional()`).
 * Las props obligatorias siguen siendo obligatorias: el schema no puede omitirlas.
 */
export type ZodOf<T> = z.ZodType<{ [K in keyof T]: T[K] | undefined }>;
/** Los atributos de ruta de una entidad que se pueden CITAR con `#…` (`#name`, `#singular`, `#plural`). */
export const ATTRIBUTES_QUOTE: readonly string[] = ["name", "singular", "plural"]
/** @deprecated Renombrado a `ATTRIBUTES_QUOTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ATRIBUTOS_CITA = ATTRIBUTES_QUOTE;
;
/**
 * ÁMBITO de resolución de los comodines de UN plugin (hermético: sólo se ven sus entidades, sus paths y sus alias).
 *
 * - `name`, `singular` y `plural`: el espacio de nombres del plugin (`@name`, `@singular`, `@plural`), ya RESUELTOS.
 * - `entidades`: las entidades del plugin por clave (`@<clave>#<attr>`), con sus atributos CRUDOS.
 * - `irregulares`: los paths irregulares y de raíz por clave (`$<clave>`), con su `path` CRUDO.
 * - `alias`: los alias del plugin por clave (`%<clave>`), con su valor CRUDO.
 *
 * Los valores CRUDOS se resuelven al CITARLOS (así una entidad puede citar a otra sin ciclos de carga).
 */
export type ScopeAlias = { name: string; singular: string; plural: string; alias: Record<string, string>; entidades: Record<string, AliasEntity>; irregulares: Record<string, string> };
/** @deprecated Renombrado a `ScopeAlias` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AmbitoAlias = ScopeAlias;

/** Grupo documental: una etiqueta que las entidades declaran en `groups`; los diagramas lo dibujan como región con su descripción. */
export type DocGroup = { name: string; description?: string; palette?: string; parent?: string };
export type PluginDef = { name: string; singular?: string; plural?: string; alias?: Record<string, string>; entities?: Record<string, PluginEntity>; irregularPaths?: Record<string, IrregularPath>; rootPaths?: Record<string, IrregularPath>; mcp?: McpPluginDef; description?: string; groups?: Record<string, DocGroup> };
/**
 * El comodín del plural: "/s" (el ÚNICO que admite el JSON de un plugin). Cuando el singular y el plural de un plugin
 * son iguales, el AUTOR lo resuelve en el JSON (`plural: "embeddings/s"`): las rutas de lote cuelgan de `.../embeddings/s`
 * y las de uno de `.../embeddings`. El motor NUNCA lo añade por su cuenta (nunca corrige en silencio).
 */
export const WILDCARD_PLURAL: string = "/s"
/** @deprecated Renombrado a `WILDCARD_PLURAL` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COMODIN_PLURAL = WILDCARD_PLURAL;
;
/** Una ruta de plugin: segmentos separados por "/" (letras, números, "_", ".", "~" y "-"). */
const ROUTE_PLUGIN: RegExp = /^[A-Za-z0-9_.~-]+(\/[A-Za-z0-9_.~-]+)*$/;
/** El singular de un plugin: su espacio de nombres (las acciones sobre UNO). */
export const ZSingularPlugin: z.ZodType<string> = z.string().trim().min(1).max(240).regex(ROUTE_PLUGIN, "el singular del plugin son segmentos separados por \"/\"");
/** El plural de un plugin: su espacio de nombres (las acciones en LOTE); puede acabar en el comodín "/s" (el único admitido). */
export const ZPluralPlugin: z.ZodType<string> = z.string().trim().min(1).max(240).regex(ROUTE_PLUGIN, "el plural del plugin son segmentos separados por \"/\"");
/** Las rutas raíz de un plugin: su singular y su plural (el plural admite el comodín "/s"). */
type PluginRoutes = { name: string; singular?: string; plural?: string };
/** Zod de las rutas raíz de un plugin: valida su singular y su plural (con el comodín "/s"). */
export const ZPluginRoutes: ZodOf<PluginRoutes> = z.strictObject({ name: z.string().trim().min(1).max(80), singular: ZSingularPlugin.optional(), plural: ZPluralPlugin.optional() })
/** @deprecated Renombrado a `ZPluginRoutes` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPluginRutas = ZPluginRoutes;
;
/** De qué espacio cuelga una ruta: "uno" (acción sobre uno), "lote" (acción en lote) o "neutro" (de ningún espacio). */
export type SpaceRoute = "uno" | "lote" | "neutro";
/** @deprecated Renombrado a `SpaceRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EspacioRuta = SpaceRoute;

/** Una ruta del plugin con su espacio: método, path y de dónde sale. */
export type RouteSpace = { metodo: string; ruta: string; espacio: SpaceRoute; entidad: string; origen: string };
/** @deprecated Renombrado a `RouteSpace` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RutaEspacio = RouteSpace;

/** Config de `createClient`: `baseUrl` del API, `fetch` inyectable, `headers` fijas o función, `token` inicial, `onToken` para persistirlo y `cfg` (la configuración del plugin, en JSON). */
export type ClientPluginConfig = { baseUrl: string; fetch?: typeof fetch; headers?: HeadersSource; token?: string | null; onToken?: ((token: string | null) => void); onFail?: ((fallo: ClientFail) => void); cfg?: Record<string, unknown> | undefined };
/** Plugin armado en el cliente: un `ClientController` por entidad (clave del JSON), `call(path, body?, pks?)` para cualquier path irregular (del plugin o de una entidad), token de sesión y las acciones de los paths (su `action` y sus `variant`) como métodos. */
export type ClientPlugin = { name: string; def: PluginDef; config: ClientPluginConfig; cfg: Record<string, unknown>; controllers: Record<string, ClientController<any>>; state: Record<string, unknown>; token: string | null; setToken(token: string | null): void; headers(): HeadersInit | Promise<HeadersInit>; request(method: string, path: string, body?: unknown, ctx?: ClientCtx): Promise<Response>; call<R = unknown>(path: string, body?: unknown, keys?: Record<string, string> | Pojo, cfg?: CfgVariant): Promise<R> } & Record<string, any>;

// ===================================================================================== sse

export type SseEvent = { event: string; data: string };

// ===================================================================================== zod

/** Zod de la parte transversal de una ruta. */
const ZRouteBase = z.object({
  method: z.enum(["GET", "POST", "PUT", "DELETE", "PATCH"]),
  path: z.string().min(1),
  alias: z.string().min(1).optional(),
  prefix: z.enum(["singular", "plural", "none"]).optional(),
  pks: z.boolean().optional(),
  security: z.unknown().optional(),
  zod: z.custom<z.ZodType>((v) => v instanceof z.ZodType, "el zod de la ruta debe ser un Zod").optional(),
  returns: z.enum(["pojo", "list", "json", "void"]).optional(),
  id: z.string().optional(),
  description: z.string().optional(),
});
/** Zod de una función de ruta (la acción principal o una variante). */
const ZFuncionRoute = z.custom<RouteFunction>((v) => typeof v === "function", "la operación de una ruta debe ser una función");
/** Zod de la acción principal de una ruta. */
const ZActionRoute = z.object({ fn: ZFuncionRoute, nombre: z.string().min(1).optional() });
/** Zod de los ajustes de una variante (lo que cambia de la acción principal). */
const ZCfgVariant = z.object({
  zod: z.custom<z.ZodType>((v) => v instanceof z.ZodType, "el zod de la variante debe ser un Zod").optional(),
  returns: z.enum(["pojo", "list", "json", "void"]).optional(),
});
/**
 * Zod de una ruta: la acción principal es OBLIGATORIA en cuanto la ruta declara operaciones, `variant` necesita al menos una
 * variante y `cfgVariants` solo puede hablar de las variantes DECLARADAS (sus claves son las de `variant`).
 */
export const ZRoute = ZRouteBase.extend({
  action: ZActionRoute.optional(),
  variant: z.record(z.string(), ZFuncionRoute).optional(),
  cfgVariants: z.record(z.string(), ZCfgVariant).optional(),
}).superRefine((route, ctx) => {
  const declara = route.variant !== undefined || route.cfgVariants !== undefined;
  if (declara && route.action === undefined) {
    ctx.addIssue({ code: "custom", message: "la ruta declara operaciones y necesita su acción principal (`action`)", path: ["action"] });
    return;
  }
  if (route.variant !== undefined && Object.keys(route.variant).length === 0) {
    ctx.addIssue({ code: "custom", message: "`variant` necesita al menos una variante (con una sola, se usa `action`)", path: ["variant"] });
  }
  const variants = Object.keys(route.variant ?? {});
  for (const clave of Object.keys(route.cfgVariants ?? {})) {
    if (!variants.includes(clave)) {
      ctx.addIssue({ code: "custom", message: `el cfg de «${clave}» no tiene variante: sus claves son las de \`variant\``, path: ["cfgVariants", clave] });
    }
  }
})
/** @deprecated Renombrado a `ZRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZRuta = ZRoute;
;
/** Una ruta validada por `ZRuta`. */
export type RouteValidada = z.infer<typeof ZRoute>;
/** @deprecated Renombrado a `RouteValidada` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RutaValidada = RouteValidada;


/** Schemas Zod generados de un schema JSON (ver `zodOf`): `row` lectura (todo opcional), `insert` POST, `update` PUT (pks requeridas), `pk` GET/DELETE, `molde` de `Obj.insert`. */
export type SchemaZod = { row: z.ZodObject; insert: z.ZodObject; update: z.ZodObject; pk: z.ZodObject; molde: z.ZodObject };
/** Zod de un ítem de `orderBy`: texto (`"-campo"`) u objeto `{ field, dir }` (de aquí sale el tipo `OrderItem`). */
export const ZOrderItem = z.union([z.string(), z.object({ field: z.string(), dir: z.enum(["asc", "desc"]).optional() })]);
/** Zod recursivo del `include` (JData de relaciones). */
export const ZInclude: z.ZodType<Include> = z.lazy(() => z.record(z.string(), z.union([z.boolean(), z.undefined(), ZInclude])));
export type QuerySpecShape = { select?: string[]; where?: Record<string, unknown> | undefined; orderBy?: OrderBy; page?: number; pageSize?: number; include?: Include};
/** Forma de `query()` (la validación semántica de campos/relaciones la hace `validateQuery`). */
export const ZQuerySpec: ZodOf<QuerySpecShape> = z.object({ select: z.array(z.string()).optional(), where: z.record(z.string(), z.unknown()).optional(), orderBy: z.union([ZOrderItem, z.array(ZOrderItem)]).optional(), page: z.number().int().min(1, "page debe ser un entero >= 1").optional(), pageSize: z.number().int().min(1, "pageSize debe ser un entero >= 1").optional(), include: ZInclude.optional() }).strict();

// ===================================================================================== diagramas

// Los tipos del payload son EXACTAMENTE los del kit is-webcomponents (por CDN): lo que DER genera es lo que el componente lee.
export type { ClassRelationKind, ClassSpec, ClassSpecClass, ClassSpecRelation, DiagramGroup, ErCardinality, ErDashStyle, ErSpec, ErSpecAttribute, ErSpecEntity, ErSpecRelation } from "@Jeff-Aporta/wc-diagrams/diagram-types.schemas.ts";
/** Payload listo para <iswc-er-diagram> (`ErSpec` del kit, ya normalizado: direction, ratio, ids, identifying). */
export type ErPayload = { erDiagram: ErSpec };
/** Payload listo para <iswc-class-diagram> (`ClassSpec` del kit). */
export type ClassPayload = { classDiagram: ClassSpec };
/** Relaciones que se propagan por entidad: { pedido: ["lineas"] }. */
export type PropagationSpec = Record<string, readonly string[]>;
/** `groupOf` asigna cada entidad a un grupo; `propagations` → arista punteada; `nullableCards` FK nullable → zeroOrOne/zeroOrMany; `ratio` guía ancho/alto del ER (default 1.4, el del kit). */
export type DiagramOptions = { title?: string; subtitle?: string; direction?: ErSpec["direction"]; ratio?: number; groups?: DiagramGroup[]; groupOf?: (entity: { readonly name: string }) => ErSpecEntity["group"]; propagations?: PropagationSpec; nullableCards?: boolean };
/** Lo que `registry.entities()` entrega: la entidad y su clave (pluralPath). */
export type RegisteredEntity = { key: string; entity: Entity<any> };

// ===================================================================================== MCP por plugin (lo declara su server.ts)

/** El contexto que recibe una herramienta propia de un plugin (el del request: la sesión, el estado y la petición). */
export type McpCtxPlugin = { request?: Request; session?: SessionInfo | null; state?: Record<string, unknown>; [k: string]: unknown };
/** Zod de las acciones CRUD que un plugin publica como herramientas MCP de sus entidades. */
const ZActionsCrud = z.enum(["listar", "ver", "crear", "editar", "borrar"]);
/** Las acciones CRUD que un plugin publica como herramientas MCP de sus entidades. */
export type McpCrudAction = z.infer<typeof ZActionsCrud>;
/** Zod del handler de una herramienta propia de un plugin (recibe los argumentos del modelo y el contexto del request). */
const ZHandlerMcp = z.custom<(args: Record<string, unknown>, ctx: McpCtxPlugin) => unknown>((v) => typeof v === "function", "debe ser una función");
/** Zod del lector de un recurso propio de un plugin (recibe el contexto del request). */
const ZLectorMcp = z.custom<(ctx: McpCtxPlugin) => unknown>((v) => typeof v === "function", "debe ser una función");
/** Zod de una herramienta propia de un plugin. */
export const ZMcpToolPlugin = z.object({ nombre: z.string().min(1).regex(/^[A-Za-z0-9_-]+$/), descripcion: z.string().optional(), entrada: z.record(z.string(), z.unknown()).optional(), soloLectura: z.boolean().optional(), ruta: z.string().optional(), action: z.string().optional(), handler: ZHandlerMcp })
/** @deprecated Renombrado a `ZMcpToolPlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpHerramientaPlugin = ZMcpToolPlugin;
;
/**
 * Una herramienta PROPIA de un plugin (la declara su `server.ts`): su código va en `handler`. Su seguridad es la de su ruta: con
 * `ruta` (nombre de un path irregular del plugin) hereda la de esa ruta; con `action`, sesión + permiso de esa acción;
 * sin ninguna de las dos, sesión (nunca pública por omisión).
 */
export type McpToolPlugin = z.infer<typeof ZMcpToolPlugin>;
/** @deprecated Renombrado a `McpToolPlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpHerramientaPlugin = McpToolPlugin;

/** Zod de un recurso propio de un plugin. */
export const ZMcpResourcePlugin = z.object({ uri: z.string().min(1), nombre: z.string().min(1), descripcion: z.string().optional(), mimeType: z.string().optional(), leer: ZLectorMcp })
/** @deprecated Renombrado a `ZMcpResourcePlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZMcpRecursoPlugin = ZMcpResourcePlugin;
;
/** Un recurso PROPIO de un plugin (lo declara su `server.ts`): su URI y cómo se lee. */
export type McpResourcePlugin = z.infer<typeof ZMcpResourcePlugin>;
/** @deprecated Renombrado a `McpResourcePlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type McpRecursoPlugin = McpResourcePlugin;

/** Zod de la definición MCP de un plugin (lo valida sis-mcp al arrancar). */
export const ZMcpPluginDef = z.strictObject({ entidades: z.union([z.literal(true), z.array(z.string())]).optional(), acciones: z.array(ZActionsCrud).optional(), procedimientos: z.union([z.literal(true), z.array(z.string())]).optional(), herramientas: z.array(ZMcpToolPlugin).optional(), recursos: z.array(ZMcpResourcePlugin).optional(), descripciones: z.record(z.string(), z.string()).optional() });
/**
 * Lo que un plugin publica por MCP (lo declara su `server.ts`, en el `ServerPluginDef`). Inferencias: `entidades` y
 * `procedimientos` omitidos = todos los del plugin (`true`); `acciones` omitidas = todo el CRUD que el servidor publica.
 * La seguridad de cada herramienta es la de su ruta (el CRUD, la de la entidad; un procedimiento, la de su path).
 * `descripciones` es la personalización del plugin: la descripción propia de cada procedimiento o herramienta (por su
 * nombre), que sustituye a la genérica.
 *
 * El tipo lo DERIVA el Zod (`z.infer`): el tipo y el Zod no pueden divergir.
 */
export type McpPluginDef = z.infer<typeof ZMcpPluginDef>;

// ===================================================================================== capacidades declarativas

/** Zod del catálogo de capacidades que un plugin puede requerir, usar (opcional) u ofrecer. */
export const ZCapability = z.enum(["sesion", "permisos", "contexto", "identidad", "almacen", "notificar", "auditoria"])
/** @deprecated Renombrado a `ZCapability` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCapacidad = ZCapability;
;
/** Una capacidad del catálogo (los proveedores son intercambiables: cualquiera que la ofrezca sirve). */
export type Capability = z.infer<typeof ZCapability>;
/** @deprecated Renombrado a `Capability` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Capacidad = Capability;

/** El ámbito de una petición: la app y la empresa en las que se actúa (`null` = sin ámbito). */
export type Scope = { app: string | null; empresa: string | null };
/** @deprecated Renombrado a `Scope` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Ambito = Scope;

/** Lo que el proveedor de `contexto` recibe para resolver el ámbito: la petición, la sesión y el patrón de la ruta. */
export type InputContext = { request: Request; sesion: SessionInfo | null; patron: string };
/** @deprecated Renombrado a `InputContext` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntradaContexto = InputContext;

/** Lo que el proveedor de `permisos` recibe para decidir: el ámbito, el método y el id de la ruta. */
export type ContextPermission = { ambito: Scope; metodo: string; ruta: string };
/** @deprecated Renombrado a `ContextPermission` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoPermiso = ContextPermission;

/** Proveedor de `sesion`: la sesión de una petición (`null` = anónima). */
export type SessionProvider = { sesion(request: Request): Promise<SessionInfo | null> | SessionInfo | null };
/** Proveedor de `permisos`: decide una acción; `null` = no opina (en un compuesto decide el siguiente). */
export type ProviderPermissions = { decidir(session: SessionInfo, accion: string, ctx: ContextPermission): Promise<AuthDecision | null> | AuthDecision | null };
/** @deprecated Renombrado a `ProviderPermissions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorPermisos = ProviderPermissions;

/** Proveedor de `contexto`: el ámbito (app/empresa) de la petición. */
export type ProviderContext = { ambito(entrada: InputContext): Promise<Scope> | Scope };
/** @deprecated Renombrado a `ProviderContext` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorContexto = ProviderContext;

/** Proveedor de `identidad`: los datos públicos de un usuario. */
export type IdentityProvider = { usuario(id: string): Promise<{ id: string; nombre: string | null } | null> };
/** Proveedor de `almacen`: guarda y lee bytes por clave. */
export type ProviderStorage = { guardar(clave: string, bytes: Uint8Array): Promise<void>; leer(clave: string): Promise<Uint8Array | null> };
/** @deprecated Renombrado a `ProviderStorage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorAlmacen = ProviderStorage;

/** Proveedor de `notificar`: envía un mensaje a un destino (usuario, canal…). */
export type ProviderNotificar = { notificar(target: string, message: string): Promise<void> };
/** @deprecated Renombrado a `ProviderNotificar` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorNotificar = ProviderNotificar;

/** Proveedor de `auditoria`: registra un evento. */
export type ProviderAudit = { registrar(event: { accion: string; actor: string | null; detalle?: Record<string, unknown> | undefined }): Promise<void> };
/** @deprecated Renombrado a `ProviderAudit` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorAuditoria = ProviderAudit;

/** El proveedor de cada capacidad (tipado por capacidad: sin casts al pedirlo). */
export type Providers = { sesion: SessionProvider; permisos: ProviderPermissions; contexto: ProviderContext; identidad: IdentityProvider; almacen: ProviderStorage; notificar: ProviderNotificar; auditoria: ProviderAudit };
/** @deprecated Renombrado a `Providers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Proveedores = Providers;

/** Una acción que un plugin declara (alimenta la semilla del catálogo de id-permissions). */
export type DeclaredAction = { clave: string; grupo: string; descripcion?: string};
/** Zod de una acción declarada. */
export const ZDeclaredAction = z.object({ clave: z.string().trim().min(1).max(120), grupo: z.string().trim().min(1).max(60), descripcion: z.string().max(300).optional() });

// ===================================================================================== contratos compartidos (los usan plugins y el núcleo)

/** Zod de los claims aceptados al verificar un token. */
export const ZJwtClaims = z.object({ sub: z.string().min(1), jti: z.string().min(1), iat: z.number().int(), exp: z.number().int(), iss: z.string().optional(), nombre: z.string().optional() });
/**
 * Claims de un JWT (identidad, nunca permisos: el rol se lee en cada request). `jti` = id de la sesión (permite revocar).
 * El tipo SALE del Zod (`z.infer`): la salida de Zod lleva `undefined` en las claves opcionales y con `exactOptionalPropertyTypes`
 * la bandera obliga a decirlo (las props obligatorias siguen siendo obligatorias: `sub`, `jti`, `iat` y `exp` no admiten `undefined`).
 */
export type JwtClaims = z.infer<typeof ZJwtClaims>;
/** Datos del cliente derivados del request (auditoría y detección): IP real, user-agent, tipo de equipo, SO, navegador y huella estable. */
export type DeviceInfo = { ip: string; userAgent: string; dispositivo: string; so: string; navegador: string; huella: string };
/** Un objeto guardado en el almacén de ficheros (el cuerpo y su tipo). */
export type ObjectStorage = { cuerpo: BodyInit | null; mime?: string; bytes?: number };
/** @deprecated Renombrado a `ObjectStorage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ObjetoAlmacen = ObjectStorage;

/** El almacén de ficheros que aporta el consumidor (disco, R2, S3…): lo que el plugin de archivos usa. */
export type StorageFiles = { subir(clave: string, bytes: Uint8Array, meta: ConName & ConMimeFile): Promise<void>; bajar(clave: string): Promise<ObjectStorage | null>; borrar(clave: string): Promise<void> };
/** @deprecated Renombrado a `StorageFiles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlmacenArchivos = StorageFiles;

/** Los metadatos de un fichero en disco (nombre, tipo, caducidad y tamaño). */
export type MetaDisk = ConName & ConMimeFile & { expira: number; bytes: number };
/** @deprecated Renombrado a `MetaDisk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MetaDisco = MetaDisk;

/** Las opciones del almacén en disco (vida por defecto y reloj). */
export type DiskOptions = { ttlSeg?: number; ahora?: (() => number) };

/** El renombre de una tabla (el nombre viejo y el nuevo): lo declara el plugin que es su dueño. */
export type TableRename = { de: string; a: string };
/** La migración de DATOS de una tabla (la vieja, la nueva y el mapeo de columnas): la declara el plugin que es su dueño. */
export type DataMigration = { de: string; a: string; copiar(row: Record<string, unknown>): Record<string, unknown> };

// ===================================================================================== diagramas ricos

/** Operación CRUD de una ruta sobre su tabla (la del puente `-(O=`). */
export type CrudOp = "C" | "R" | "U" | "D";
/** Una ruta tal como la declara la definición: acción, método, ruta y, si toca, su entidad (`sse`: responde por Server-Sent Events; `validates`: una ruta sin entidad valida su cuerpo sólo si declara su molde Zod). */
export type RichRoute = { name: string; method: string; path: string; entity?: string; sse?: boolean; secured?: boolean; validates?: boolean; hooks?: readonly string[]; details?: readonly string[]; description?: string; };
/** La fuente de los diagramas: un plugin (o un API) con sus entidades, sus rutas, sus grupos documentales y de quién es cada tabla. */
export type RichSource = { name: string; domain: string; engine?: string; entities: readonly Entity<any>[]; routes: readonly RichRoute[]; foreign?: readonly Entity<any>[]; domainOf?: (entity: Entity<any>) => string; groups?: Record<string, DocGroup>; description?: string; focus?: string; };
/** Un paso del flujo de una ruta (el modelo neutral del que salen el vector y la secuencia). */
export type RichStep = { id: string; label: string; icon: string; op?: CrudOp; error?: string; sse?: boolean };
/** @deprecated Renombrado a `RichStep` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RichPaso = RichStep;

