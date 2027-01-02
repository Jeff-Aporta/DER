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
import { security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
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
 * el lugar de su declaración); `filtra` = la columna se puede filtrar en los listados (con qué control); `ordena` =
 * la columna se puede ordenar en los listados.
 *
 * Las banderas que se activan (`pk`, `unique`, `autoincrement`, `b36`, `virtual`, `sequence`, `listar`, `requerido`) se escriben
 * con la constante `true` de `src/00-common/banderas.ts` y la propiedad abreviada (`{ type: "string", pk, listar }`).
 */
/**
 * El control con que se filtra una columna en los listados: `select` (un valor de una lista), `texto` (búsqueda
 * parcial), `rango` (entre dos números), `fecha` (entre dos fechas) o `si-no` (verdadero o falso).
 */
export type ControlFiltro = "select" | "texto" | "rango" | "fecha" | "si-no";
export type ColumnDef = { type: ColumnType; pk?: true; autoincrement?: true; b36?: true; nullable?: boolean; requerido?: true; nonNullable?: true; length?: number; precision?: number; scale?: number; unique?: true; default?: JsonPrimitive | { sql: string }; enum?: readonly (string | number)[]; virtual?: true; sequence?: true | SequenceDef; zod?: z.ZodType; listar?: true; orden?: number; filtra?: ControlFiltro; ordena?: true; description?: string };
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
export type FilaId = { id: string };
/** La fila con la fecha de creación (`fhcre`). */
export type FilaCreada = { fhcre: string };
/** La fila con las fechas de auditoría: cuándo se creó y cuándo se movió por última vez. */
export type FilaFechas = FilaCreada & { fhact: string | null };
/** La fila que pertenece a una empresa. */
export type FilaEmpresa = { iempresa: string };
/** La fila que tiene autor (quién la hizo). */
export type FilaAutor = { iusuario: string };
/** Una invariante rota: el caso que se rompió, el objeto que lo rompe y el motivo (lo que va al reporte). */
export type ViolacionInvariante = { caso: string; objeto: string; detalle: string; evidencia?: string };
/** La fila que dice de dónde viene: la entidad y la fila de origen. */
export type FilaOrigen = { origin: string | null; idorigin: string | null };
/** La fila de un evento (el rastro): qué pasó, de qué estado a qué estado, con qué datos y cuándo. */
export type FilaEvento<S = string> = FilaId & FilaCreada & { clase: string; estadoAnterior: S | null; estado: S | null; datos: unknown };

// ===================================================================================== tipos base

/**
 * TIPOS BASE: las FORMAS que se repiten en varios plugins. Un tipo que ya existe NO se re-declara:
 * se hereda con `&` (tipos base + herencia), así la forma vive en un único sitio.
 */

/** Lo que tiene nombre. */
export type ConNombre = { nombre: string };
/** Lo que tiene nombre en inglés (el contrato del protocolo MCP). */
export type ConNombreEn = { name: string };
/** Lo que se identifica por una URI. */
export type ConUri = { uri: string };
/** Lo que tiene título y descripción (opcionales). */
export type ConTitulo = { title?: string; description?: string};
/** Lo que tiene título y descripción en español (las declaraciones propias del consumidor). */
export type ConTituloEs = { titulo?: string; descripcion?: string};
/** Lo que declara su tipo MIME (el nombre del contrato MCP). */
export type ConMime = { mimeType?: string};
/** Lo que guarda el tipo MIME de un fichero (los plugins que almacenan adjuntos). */
export type ConMimeArchivo = { mime: string };
/** La referencia a una entidad: el espacio (el tipo de contexto) y el id de esa entidad. */
export type RefDespacio = { tdespacio: string; iref: string };
/** Zod de la referencia a una entidad (el espacio y su id). */
export const ZRefDespacio = z.strictObject({ tdespacio: z.string().min(1).max(60), iref: z.string().min(1).max(120) });
/** La configuración que aplica a una app: su id y su configuración. */
export type AppConfig<T = unknown> = { iapp: string; config: T };

// ===================================================================================== json schema

/** El draft de JSON Schema que publica el API (el que entiende un modelo). */
export const JSON_SCHEMA_DRAFT = "https://json-schema.org/draft/2020-12/schema" as const;

/** La forma de un JSON Schema (draft 2020-12): sus props opcionales, aún sin la laxitud de `undefined`. */
type EsquemaJsonForma = { type?: string; properties?: Record<string, EsquemaJson> | undefined; required?: string[]; [k: string]: unknown };
/**
 * Un JSON Schema (draft 2020-12). Las props OPCIONALES admiten `undefined` (así las produce el Zod que lo valida): con
 * `exactOptionalPropertyTypes` la bandera obliga a decirlo, y el tipo sale del Zod (`ZodOf`) para que tipo y Zod no diverjan.
 */
export type EsquemaJson = ZodOf<EsquemaJsonForma>["_output"];

/** Un JSON Schema de objeto: sus propiedades y las requeridas (con el `$schema` del draft de DER). */
export function esquemaObjeto(properties: Record<string, EsquemaJson> = {}, required: string[] = []): EsquemaJson {
  return { $schema: JSON_SCHEMA_DRAFT, type: "object", properties, required };
}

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
/**
 * El operador con que se filtra una columna en un listado (los que admite cada control: ver `OPERADORES_FILTRO`).
 */
export type OperadorFiltro = "eq" | "ne" | "in" | "contains" | "startsWith" | "between" | "gte" | "lte" | "gt" | "lt";
/** Los operadores que admite cada control de filtro. */
export const OPERADORES_FILTRO: Readonly<Record<ControlFiltro, readonly OperadorFiltro[]>> = {
  select: ["eq", "ne", "in"],
  texto: ["eq", "ne", "contains", "startsWith"],
  rango: ["eq", "ne", "gt", "gte", "lt", "lte", "between"],
  fecha: ["eq", "ne", "gt", "gte", "lt", "lte", "between"],
  "si-no": ["eq", "ne"],
};
/** Un filtro DECLARADO de un listado: la columna, el operador, el valor y si está activo (`activo: false` = se ignora). */
export type FiltroSpec = { columna: string; operador: OperadorFiltro; valor: unknown; activo?: boolean };
/** Un orden DECLARADO de un listado: la columna y la dirección. */
export type OrdenSpec = { columna: string; dir: "asc" | "desc" };
/**
 * `query()`: por GET viaja como `?q=<JSON>`. `orderBy`: `"campo"` asc, `"-campo"` desc, o `{ field, dir }`. `page` 1-based; `pageSize` default el de la entidad (50), tope `maxPageSize` (1000).
 *
 * `filtros` y `orden` son la capa GENÉRICA de los listados: cada filtro apunta a una columna que DECLARA su control
 * (`filtra`) y cada orden a una que declara `ordena`; el servidor los traduce a la consulta y rechaza lo que no está
 * declarado (400).
 */
export type QuerySpec<P = any> = { select?: FieldsOf<P>[] | string[]; where?: Where<P>; orderBy?: OrderBy; filtros?: FiltroSpec[]; orden?: OrdenSpec[]; page?: number; pageSize?: number; include?: Include };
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
export type Hooks<P extends Pojo, Ctl = any, Ctx = any> = { preConfirm?(this: Ctl, input: ConfirmInput<P>, ctx: Ctx): CheckResult; preGet?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; prePost?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; prePut?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; preDelete?(this: Ctl, pojo: P, ctx: Ctx): CheckResult; preList?(this: Ctl, ctx: Ctx): CheckResult; preQuery?(this: Ctl, query: QuerySpec<P>, ctx: Ctx): CheckResult; prePostList?(this: Ctl, list: P[], ctx: Ctx): CheckResult; prePutList?(this: Ctl, list: P[], ctx: Ctx): CheckResult; preDeleteList?(this: Ctl, list: P[], ctx: Ctx): CheckResult; preGetCfg?(this: Ctl, ctx: Ctx): CheckResult; prePutCfg?(this: Ctl, cambios: Record<string, unknown>, ctx: Ctx): CheckResult; afterPost?(this: Ctl, saved: P, ctx: Ctx): AfterResult; afterPut?(this: Ctl, saved: P, ctx: Ctx): AfterResult; afterDelete?(this: Ctl, deleted: P, ctx: Ctx): AfterResult; afterPostList?(this: Ctl, list: P[], ctx: Ctx): AfterResult; afterPutList?(this: Ctl, list: P[], ctx: Ctx): AfterResult; afterDeleteList?(this: Ctl, list: P[], ctx: Ctx): AfterResult };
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
export type EntityDef<P extends Pojo = Pojo> = { pojo?: PojoClass<P>; schema?: Schema; name?: string; singular: string; plural: string; table?: string; singularSuffix?: string; pluralSuffix?: string; getInclude?: Include; pageSize?: number; maxPageSize?: number; hooks?: Hooks<P>; endpoints?: Record<string, EndpointDef<P>>; paths?: Record<string, IrregularPath>; cfg?: CfgDef; doc?: string[]; exposeDoc?: boolean; itemHooksOnLists?: boolean; security?: boolean | SecurityDef; exposed?: boolean; administrable?: boolean; description?: string; groups?: readonly string[]; vivo?: VivoDef };
/**
 * Lo que la entidad DECLARA para el canal en vivo (`vivo`). Por defecto, no: una entidad sin `vivo` no se lee por el
 * socket ni avisa de nada.
 *
 * - `lee`: las acciones de lectura que tambien se pueden pedir por el socket (las mismas que por HTTP, con los mismos
 *   permisos). Lo demas, por HTTP.
 * - `avisa`: que se avisa al escribir (`post`, `put`, `delete` o un endpoint propio): `lleva` = los campos que viajan
 *   en el aviso (sin `lleva`, solo la entidad, la accion y el id) y `si` = avisar solo si cambio alguno de esos campos.
 * - `ve`: la accion que hay que poder hacer para RECIBIR el aviso (por defecto, `get`).
 * - `sala`: a quien le interesa el aviso (su empresa, quien mira ese registro, o un campo).
 * - `notifica`: ademas de avisar, se guarda una notificacion (el tipo, la accion que la protege y la empresa).
 */
export type VivoDef = { lee?: readonly string[]; avisa?: Record<string, ZodOf<VivoAccion>["_output"]>; ve?: string; sala?: readonly string[]; notifica?: readonly ZodOf<VivoNotifica>["_output"][] };
/** La salida del molde de `vivo`: lo que devuelve el Zod (lo que no vino, `undefined`). */
export type VivoLeido = ZodOf<VivoDef>["_output"];
/** Lo que declara UNA accion que avisa: los campos que viajan (`lleva`) y los que, si cambian, disparan el aviso (`si`). */
export type VivoAccion = { lleva?: readonly string[]; si?: readonly string[] };
/** Una notificacion que ademas se guarda cuando ocurre algo (`notifica`): el momento, el tipo y la accion que la protege. */
export type VivoNotifica = { cuando: string; tipo: string; ve?: string };
/** Molde Zod de lo que declara una accion que avisa. */
export const ZVivoAccion: ZodOf<VivoAccion> = z.strictObject({ lleva: z.array(z.string()).optional(), si: z.array(z.string()).optional() });
/** Molde Zod de una notificacion (`notifica`). */
export const ZVivoNotifica: ZodOf<VivoNotifica> = z.strictObject({ cuando: z.string().min(1), tipo: z.string().min(1), ve: z.string().optional() });
/** Molde Zod de lo que la entidad declara en `vivo` (la forma, no el sentido: el sentido lo comprueba el server). */
export const ZVivo: ZodOf<VivoDef> = z.strictObject({ lee: z.array(z.string()).optional(), avisa: z.record(z.string(), ZVivoAccion).optional(), ve: z.string().optional(), sala: z.array(z.string()).optional(), notifica: z.array(ZVivoNotifica).optional() });
/**
 * Un AVISO en vivo: que cambio, de que entidad y a quien le interesa. Lo publica el server al escribir y lo reparte
 * el canal (el socket) solo a quien puede ver lo que avisa.
 *
 * - `id` = el registro que cambio (una escritura); `ids` = los registros de una escritura en lote (un aviso por lote).
 * - `lleva` = los campos que la entidad declara (un objeto en una escritura, uno por registro en un lote).
 * - `ve` = la accion que hay que poder hacer para RECIBIR el aviso; `sala` = a quien le interesa (su empresa, el registro...).
 */
export type AvisoVivo = { entidad: string; accion: string; id?: string; ids?: string[]; lleva?: Record<string, unknown> | Record<string, unknown>[]; ve: string; sala?: string[] };
/** Quien recibe los avisos en vivo y los reparte (el canal): si falla, la escritura ya quedo guardada. */
export type PublicadorAviso = (aviso: AvisoVivo) => void | Promise<void>;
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
export type FalloMiddleware = { error: unknown; status: number; request: Request; ruta: { id: string; method: string; path: string; entity?: string }; sesion: SessionInfo | null; entrada?: unknown };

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
/**
 * Lo que el canal en vivo devuelve de una lectura: el MISMO estado y los MISMOS datos que por HTTP (lo que contesta
 * el Router es lo que vuelve).
 */
export type RespuestaCanal = { estado: number; datos: unknown };
/** Lo que se le pide al canal en vivo: el método (`GET`) y la empresa, si la hay. */
export type PeticionCanal = { metodo?: string; empresa?: string };
/**
 * El canal en vivo que el cliente puede usar (lo implementa el plugin `sis-websocket`): UNA lectura por el socket.
 *
 * - `abierto`: el canal está vivo (si no, la lectura va por HTTP).
 * - `pedir`: la MISMA lectura que por HTTP (mismo estado, mismos datos) o `null` si el canal no está (entonces va
 *   por HTTP: quien lo usa no nota la diferencia).
 * - `alPonerAlDia`: el canal avisa (una vez) de que la app se ponga al día (volvió el canal o falta un mensaje).
 */
export type CanalCliente = { readonly abierto: boolean; pedir(ruta: string, peticion?: PeticionCanal): Promise<RespuestaCanal | null>; alPonerAlDia(fn: (motivo: string) => void): () => void };
export type ClientConfig<P extends Pojo, Ctl = any> = ControllerOptions<P, Ctl, ClientCtx> & { baseUrl: string; fetch?: typeof fetch; headers?: HeadersSource; onFail?: ((fallo: ClientFail) => void); canal?: CanalCliente};

// ===================================================================================== constantes de banderas

/**
 * La puerta de las entidades que el plugin sirve por sus rutas (no se publican por CRUD): `exposed` y
 * `administrable` a `false` y la seguridad activada. Es la misma constante para todos los plugins (no se reescribe
 * en cada `index.ts`).
 */
export const BASE_OCULTA = { exposed: false, administrable: false, security } as const;

// ===================================================================================== plugins (JSON transversal)

/** Dónde cuelga un path: del `singular` de la entidad, de su `plural` o de ninguna entidad (`none`). */
export type RoutePrefix = "singular" | "plural" | "none";
/** Una función de ruta: la acción principal de una ruta o una de sus variantes (`this` = el plugin armado). */
export type FuncionRuta = (this: any, ...args: any[]) => unknown;
/**
 * La acción PRINCIPAL de una ruta: su función y su nombre público. El nombre público es, por defecto, la CLAVE de la ruta
 * (`action: { fn }` en la ruta `crear` → `plugin.crear`); si la operación tiene otro nombre histórico, se declara
 * (`action: { fn, nombre: "misPermisos" }` → `plugin.misPermisos`) y NUNCA se cambia el nombre ya publicado.
 */
export type AccionRuta = { fn: FuncionRuta; nombre?: string };
/** Las variantes de una ruta: otra forma de la MISMA url (mismo path, método y seguridad): se declaran con su nombre. */
export type VariantesRuta = Record<string, FuncionRuta>;
/** Lo que una variante puede CAMBIAR de la acción principal: el zod de la entrada y el `returns` (lo que no aparece, se hereda). */
export type CfgVariante = { zod?: z.ZodType; returns?: "pojo" | "list" | "json" | "void" };
/** Los ajustes de las variantes: un vector PARALELO a `variant` (sus claves son las de `variant`; una de más no compila). */
export type CfgVariantes<V extends VariantesRuta = VariantesRuta> = { [K in keyof V]?: CfgVariante };
/**
 * La parte TRANSVERSAL de una ruta: su método, su path y lo demás (sin sus operaciones).
 *
 * `zod` es la ENTRADA (el cuerpo que se valida) y `salida` es la SALIDA (lo que el servidor devuelve): con los dos, la ruta
 * se publica como una op TIPADA (el manifiesto lleva su JSON Schema y el `.d.ts` su firma exacta). `clase` dice cómo se
 * consume: `json` (una petición y una respuesta), `archivo` (una subida, con progreso y cancelación) o `evento` (un flujo
 * en vivo). Sin `salida`, la ruta no se publica como op: se llama con `call()`.
 */
export type RutaBase = { method: HttpMethod; path: string; alias?: string; prefix?: RoutePrefix; pks?: boolean; security?: SecurityInput; zod?: z.ZodType; salida?: z.ZodType; clase?: "json" | "archivo" | "evento"; returns?: "pojo" | "list" | "json" | "void"; id?: string; description?: string };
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
export type IrregularPath<V extends VariantesRuta = VariantesRuta> = RutaBase & { action?: AccionRuta; variant?: V; cfgVariants?: CfgVariantes<V> };
/**
 * Declara una ruta con sus variantes: INFIERE las claves de `variant` y EXIGE que `cfgVariants` hable de esas mismas
 * (un cfg de una acción que no existe NO compila). Las rutas sin variantes se escriben como una ruta normal.
 */
export function defineRuta<const V extends VariantesRuta, const C extends CfgVariantes<V>>(
  ruta: RutaBase & { action: AccionRuta; variant?: V; cfgVariants?: C },
): RutaBase & { action: AccionRuta; variant?: V; cfgVariants?: C } {
  return ruta;
}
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
export type AliasEntidad = { name?: string; singular?: string; plural?: string };
/** Los tokens RESERVADOS del plugin: no se pueden declarar como alias ni como entidad (`@name`, `@singular`, `@plural`). */
export const TOKENS_RESERVADOS: readonly string[] = ["name", "singular", "plural"];
/**
 * Los prefijos de ruta de RAÍZ RESERVADOS: cada uno es de un plugin y NADIE MÁS puede pisarlo (el motor avisa al
 * registrar la ruta y nombra a los dos). Hoy: `x` → el acortador de URLs (`dat-cuturl`), que sirve el GATEWAY
 * `GET /x/<id>` (el prefijo comodín de acortamiento: una letra, corto a propósito).
 */
export const PREFIJOS_RAIZ_RESERVADOS: Readonly<Record<string, string>> = { x: "cuturl" };
/**
 * El tipo de un schema de Zod cuya SALIDA se declara con `T`: la salida de Zod lleva `undefined` en las props
 * OPCIONALES (así la produce `.optional()`), y con `exactOptionalPropertyTypes` la bandera obliga a decirlo.
 * Sin este tipo, cada `z.ZodType<T>` chocaba con el `T` de DER (el mismo error en cada schema con `.optional()`).
 * Las props obligatorias siguen siendo obligatorias: el schema no puede omitirlas.
 */
export type ZodOf<T> = z.ZodType<{ [K in keyof T]: T[K] | undefined }>;
/** Los atributos de ruta de una entidad que se pueden CITAR con `#…` (`#name`, `#singular`, `#plural`). */
export const ATRIBUTOS_CITA: readonly string[] = ["name", "singular", "plural"];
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
export type AmbitoAlias = { name: string; singular: string; plural: string; alias: Record<string, string>; entidades: Record<string, AliasEntidad>; irregulares: Record<string, string> };
/** Grupo documental: una etiqueta que las entidades declaran en `groups`; los diagramas lo dibujan como región con su descripción. */
export type DocGroup = { name: string; description?: string; palette?: string; parent?: string };
export type PluginDef = { name: string; singular?: string; plural?: string; alias?: Record<string, string>; entities?: Record<string, PluginEntity>; irregularPaths?: Record<string, IrregularPath>; rootPaths?: Record<string, IrregularPath>; mcp?: McpPluginDef; description?: string; groups?: Record<string, DocGroup> };
/**
 * El comodín del plural: "/s" (el ÚNICO que admite el JSON de un plugin). Cuando el singular y el plural de un plugin
 * son iguales, el AUTOR lo resuelve en el JSON (`plural: "embeddings/s"`): las rutas de lote cuelgan de `.../embeddings/s`
 * y las de uno de `.../embeddings`. El motor NUNCA lo añade por su cuenta (nunca corrige en silencio).
 */
export const COMODIN_PLURAL: string = "/s";
/** Una ruta de plugin: segmentos separados por "/" (letras, números, "_", ".", "~" y "-"). */
const RUTA_PLUGIN: RegExp = /^[A-Za-z0-9_.~-]+(\/[A-Za-z0-9_.~-]+)*$/;
/** El singular de un plugin: su espacio de nombres (las acciones sobre UNO). */
export const ZSingularPlugin: z.ZodType<string> = z.string().trim().min(1).max(240).regex(RUTA_PLUGIN, "el singular del plugin son segmentos separados por \"/\"");
/** El plural de un plugin: su espacio de nombres (las acciones en LOTE); puede acabar en el comodín "/s" (el único admitido). */
export const ZPluralPlugin: z.ZodType<string> = z.string().trim().min(1).max(240).regex(RUTA_PLUGIN, "el plural del plugin son segmentos separados por \"/\"");
/** Las rutas raíz de un plugin: su singular y su plural (el plural admite el comodín "/s"). */
type PluginRutas = { name: string; singular?: string; plural?: string };
/** Zod de las rutas raíz de un plugin: valida su singular y su plural (con el comodín "/s"). */
export const ZPluginRutas: ZodOf<PluginRutas> = z.strictObject({ name: z.string().trim().min(1).max(80), singular: ZSingularPlugin.optional(), plural: ZPluralPlugin.optional() });
/** De qué espacio cuelga una ruta: "uno" (acción sobre uno), "lote" (acción en lote) o "neutro" (de ningún espacio). */
export type EspacioRuta = "uno" | "lote" | "neutro";
/** Una ruta del plugin con su espacio: método, path y de dónde sale. */
export type RutaEspacio = { metodo: string; ruta: string; espacio: EspacioRuta; entidad: string; origen: string };
/** Config de `createClient`: `baseUrl` del API, `fetch` inyectable, `headers` fijas o función, `token` inicial, `onToken` para persistirlo, `canal` (el canal en vivo: si está, las lecturas que la entidad declare van por el socket) y `cfg` (la configuración del plugin, en JSON). */
export type ClientPluginConfig = { baseUrl: string; fetch?: typeof fetch; headers?: HeadersSource; token?: string | null; onToken?: ((token: string | null) => void); onFail?: ((fallo: ClientFail) => void); canal?: CanalCliente; cfg?: Record<string, unknown> | undefined };
/** Plugin armado en el cliente: un `ClientController` por entidad (clave del JSON), `call(path, body?, pks?)` para cualquier path irregular (del plugin o de una entidad), token de sesión y las acciones de los paths (su `action` y sus `variant`) como métodos. */
export type ClientPlugin = { name: string; def: PluginDef; config: ClientPluginConfig; cfg: Record<string, unknown>; controllers: Record<string, ClientController<any>>; state: Record<string, unknown>; token: string | null; setToken(token: string | null): void; headers(): HeadersInit | Promise<HeadersInit>; request(method: string, path: string, body?: unknown, ctx?: ClientCtx): Promise<Response>; call<R = unknown>(path: string, body?: unknown, keys?: Record<string, string> | Pojo, cfg?: CfgVariante): Promise<R> } & Record<string, any>;

// ===================================================================================== sse

export type SseEvent = { event: string; data: string };

// ===================================================================================== zod

/** Zod de la parte transversal de una ruta. */
const ZRutaBase = z.object({
  method: z.enum(["GET", "POST", "PUT", "DELETE", "PATCH"]),
  path: z.string().min(1),
  alias: z.string().min(1).optional(),
  prefix: z.enum(["singular", "plural", "none"]).optional(),
  pks: z.boolean().optional(),
  security: z.unknown().optional(),
  zod: z.custom<z.ZodType>((v) => v instanceof z.ZodType, "el zod de la ruta debe ser un Zod").optional(),
  salida: z.custom<z.ZodType>((v) => v instanceof z.ZodType, "la salida de la ruta debe ser un Zod").optional(),
  clase: z.enum(["json", "archivo", "evento"]).optional(),
  returns: z.enum(["pojo", "list", "json", "void"]).optional(),
  id: z.string().optional(),
  description: z.string().optional(),
});
/** Zod de una función de ruta (la acción principal o una variante). */
const ZFuncionRuta = z.custom<FuncionRuta>((v) => typeof v === "function", "la operación de una ruta debe ser una función");
/** Zod de la acción principal de una ruta. */
const ZAccionRuta = z.object({ fn: ZFuncionRuta, nombre: z.string().min(1).optional() });
/** Zod de los ajustes de una variante (lo que cambia de la acción principal). */
const ZCfgVariante = z.object({
  zod: z.custom<z.ZodType>((v) => v instanceof z.ZodType, "el zod de la variante debe ser un Zod").optional(),
  returns: z.enum(["pojo", "list", "json", "void"]).optional(),
});
/**
 * Zod de una ruta: la acción principal es OBLIGATORIA en cuanto la ruta declara operaciones, `variant` necesita al menos una
 * variante y `cfgVariants` solo puede hablar de las variantes DECLARADAS (sus claves son las de `variant`).
 */
export const ZRuta = ZRutaBase.extend({
  action: ZAccionRuta.optional(),
  variant: z.record(z.string(), ZFuncionRuta).optional(),
  cfgVariants: z.record(z.string(), ZCfgVariante).optional(),
}).superRefine((ruta, ctx) => {
  const declara = ruta.variant !== undefined || ruta.cfgVariants !== undefined;
  if (declara && ruta.action === undefined) {
    ctx.addIssue({ code: "custom", message: "la ruta declara operaciones y necesita su acción principal (`action`)", path: ["action"] });
    return;
  }
  if (ruta.variant !== undefined && Object.keys(ruta.variant).length === 0) {
    ctx.addIssue({ code: "custom", message: "`variant` necesita al menos una variante (con una sola, se usa `action`)", path: ["variant"] });
  }
  const variantes = Object.keys(ruta.variant ?? {});
  for (const clave of Object.keys(ruta.cfgVariants ?? {})) {
    if (!variantes.includes(clave)) {
      ctx.addIssue({ code: "custom", message: `el cfg de «${clave}» no tiene variante: sus claves son las de \`variant\``, path: ["cfgVariants", clave] });
    }
  }
});
/** Una ruta validada por `ZRuta`. */
export type RutaValidada = z.infer<typeof ZRuta>;

/** Schemas Zod generados de un schema JSON (ver `zodOf`): `row` lectura (todo opcional), `insert` POST, `update` PUT (pks requeridas), `pk` GET/DELETE, `molde` de `Obj.insert`. */
export type SchemaZod = { row: z.ZodObject; insert: z.ZodObject; update: z.ZodObject; pk: z.ZodObject; molde: z.ZodObject };
/** Zod de un ítem de `orderBy`: texto (`"-campo"`) u objeto `{ field, dir }` (de aquí sale el tipo `OrderItem`). */
export const ZOrderItem = z.union([z.string(), z.object({ field: z.string(), dir: z.enum(["asc", "desc"]).optional() })]);
/** Zod recursivo del `include` (JData de relaciones). */
export const ZInclude: z.ZodType<Include> = z.lazy(() => z.record(z.string(), z.union([z.boolean(), z.undefined(), ZInclude])));
export type QuerySpecShape = { select?: string[]; where?: Record<string, unknown> | undefined; orderBy?: OrderBy; filtros?: FiltroSpec[]; orden?: OrdenSpec[]; page?: number; pageSize?: number; include?: Include};
/** Zod de un filtro declarado: la columna, el operador, el valor y si está activo (por defecto, activo). */
export const ZFiltro = z.object({ columna: z.string().min(1), operador: z.enum(["eq", "ne", "in", "contains", "startsWith", "between", "gte", "lte", "gt", "lt"]), valor: z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.unknown())]), activo: z.boolean().default(true) });
/** Zod de un orden declarado: la columna y la dirección. */
export const ZOrden = z.object({ columna: z.string().min(1), dir: z.enum(["asc", "desc"]) });
/** Forma de `query()` (la validación semántica de campos/relaciones la hace `validateQuery`). */
export const ZQuerySpec: ZodOf<QuerySpecShape> = z.object({ select: z.array(z.string()).optional(), where: z.record(z.string(), z.unknown()).optional(), orderBy: z.union([ZOrderItem, z.array(ZOrderItem)]).optional(), filtros: z.array(ZFiltro).optional(), orden: z.array(ZOrden).optional(), page: z.number().int().min(1, "page debe ser un entero >= 1").optional(), pageSize: z.number().int().min(1, "pageSize debe ser un entero >= 1").optional(), include: ZInclude.optional() }).strict();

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
const ZAccionesCrud = z.enum(["listar", "ver", "crear", "editar", "borrar"]);
/** Las acciones CRUD que un plugin publica como herramientas MCP de sus entidades. */
export type McpAccionCrud = z.infer<typeof ZAccionesCrud>;
/** Zod del handler de una herramienta propia de un plugin (recibe los argumentos del modelo y el contexto del request). */
const ZHandlerMcp = z.custom<(args: Record<string, unknown>, ctx: McpCtxPlugin) => unknown>((v) => typeof v === "function", "debe ser una función");
/** Zod del lector de un recurso propio de un plugin (recibe el contexto del request). */
const ZLectorMcp = z.custom<(ctx: McpCtxPlugin) => unknown>((v) => typeof v === "function", "debe ser una función");
/** Zod de una herramienta propia de un plugin. */
export const ZMcpHerramientaPlugin = z.object({ nombre: z.string().min(1).regex(/^[A-Za-z0-9_-]+$/), descripcion: z.string().optional(), entrada: z.record(z.string(), z.unknown()).optional(), soloLectura: z.boolean().optional(), ruta: z.string().optional(), action: z.string().optional(), handler: ZHandlerMcp });
/**
 * Una herramienta PROPIA de un plugin (la declara su `server.ts`): su código va en `handler`. Su seguridad es la de su ruta: con
 * `ruta` (nombre de un path irregular del plugin) hereda la de esa ruta; con `action`, sesión + permiso de esa acción;
 * sin ninguna de las dos, sesión (nunca pública por omisión).
 */
export type McpHerramientaPlugin = z.infer<typeof ZMcpHerramientaPlugin>;
/** Zod de un recurso propio de un plugin. */
export const ZMcpRecursoPlugin = z.object({ uri: z.string().min(1), nombre: z.string().min(1), descripcion: z.string().optional(), mimeType: z.string().optional(), leer: ZLectorMcp });
/** Un recurso PROPIO de un plugin (lo declara su `server.ts`): su URI y cómo se lee. */
export type McpRecursoPlugin = z.infer<typeof ZMcpRecursoPlugin>;
/** Zod de la ficha de una acción de escritura (lo que falta por declarar para que sea una herramienta). */
export const ZFichaAccion = z.strictObject({ resumen: z.string().min(5).max(200), delicada: z.boolean().optional(), lectura: z.boolean().optional(), objetivo: z.string().min(1).optional(), entrada: z.custom<z.ZodType>((v) => v instanceof z.ZodType, "debe ser un esquema Zod").optional() });
/**
 * La FICHA de una acción de escritura. Lo demás ya está declarado y no se repite: qué hace (la `description` de su ruta),
 * su entrada (el Zod de la ruta) y su permiso (la seguridad de la ruta).
 *
 * - `resumen`: la frase que lee quien aprueba, con sus datos: `"Borrar el rol {irol}"`. La arma el código, no el modelo.
 * - `delicada`: borra, quita accesos, cobra o llega a otras personas: pide una segunda confirmación.
 * - `lectura`: la ruta es `POST` pero solo lee (una búsqueda): se ejecuta sin propuesta.
 * - `objetivo`: la ruta `GET` del registro que se va a cambiar, con los mismos comodines que las rutas del plugin (`"%tk"`, `"$matriz"`): da el antes y permite saber si ya cambió.
 * - `entrada`: el Zod del cuerpo, si la ruta no lo declara.
 */
export type FichaAccion = z.infer<typeof ZFichaAccion>;
/** Zod de la definición MCP de un plugin (lo valida sis-mcp al arrancar). */
export const ZMcpPluginDef = z.strictObject({ entidades: z.union([z.literal(true), z.array(z.string())]).optional(), acciones: z.array(ZAccionesCrud).optional(), procedimientos: z.union([z.literal(true), z.array(z.string())]).optional(), herramientas: z.array(ZMcpHerramientaPlugin).optional(), recursos: z.array(ZMcpRecursoPlugin).optional(), descripciones: z.record(z.string(), z.string()).optional(), fichas: z.record(z.string(), ZFichaAccion).optional(), sinHerramienta: z.record(z.string(), z.string().min(10)).optional() });
/**
 * Lo que un plugin publica por MCP (lo declara su `server.ts`, en el `ServerPluginDef`). Inferencias: `entidades` y
 * `procedimientos` omitidos = todos los del plugin (`true`); `acciones` omitidas = todo el CRUD que el servidor publica.
 * La seguridad de cada herramienta es la de su ruta (el CRUD, la de la entidad; un procedimiento, la de su path).
 * `descripciones` es la personalización del plugin: la descripción propia de cada procedimiento o herramienta (por su
 * nombre), que sustituye a la genérica.
 * `fichas` (por nombre de herramienta o de procedimiento) hace publicable cada acción de escritura: sin ficha no hay
 * herramienta. `sinHerramienta` dice, con su motivo, cuáles no lo serán nunca (contraseñas, códigos, sesiones).
 *
 * El tipo lo DERIVA el Zod (`z.infer`): el tipo y el Zod no pueden divergir.
 */
export type McpPluginDef = z.infer<typeof ZMcpPluginDef>;

// ===================================================================================== capacidades declarativas

/** Zod del catálogo de capacidades que un plugin puede requerir, usar (opcional) u ofrecer. */
export const ZCapacidad = z.enum(["sesion", "permisos", "contexto", "identidad", "almacen", "notificar", "auditoria"]);
/** Una capacidad del catálogo (los proveedores son intercambiables: cualquiera que la ofrezca sirve). */
export type Capacidad = z.infer<typeof ZCapacidad>;
/** El ámbito de una petición: la app y la empresa en las que se actúa (`null` = sin ámbito). */
export type Ambito = { app: string | null; empresa: string | null };
/** Lo que el proveedor de `contexto` recibe para resolver el ámbito: la petición, la sesión y el patrón de la ruta. */
export type EntradaContexto = { request: Request; sesion: SessionInfo | null; patron: string };
/** Lo que el proveedor de `permisos` recibe para decidir: el ámbito, el método y el id de la ruta. */
export type ContextoPermiso = { ambito: Ambito; metodo: string; ruta: string };
/** Proveedor de `sesion`: la sesión de una petición (`null` = anónima). */
export type ProveedorSesion = { sesion(request: Request): Promise<SessionInfo | null> | SessionInfo | null };
/** Proveedor de `permisos`: decide una acción; `null` = no opina (en un compuesto decide el siguiente). */
export type ProveedorPermisos = { decidir(sesion: SessionInfo, accion: string, ctx: ContextoPermiso): Promise<AuthDecision | null> | AuthDecision | null };
/** Proveedor de `contexto`: el ámbito (app/empresa) de la petición. */
export type ProveedorContexto = { ambito(entrada: EntradaContexto): Promise<Ambito> | Ambito };
/** Proveedor de `identidad`: los datos públicos de un usuario. */
export type ProveedorIdentidad = { usuario(id: string): Promise<{ id: string; nombre: string | null } | null> };
/** Proveedor de `almacen`: guarda y lee bytes por clave. */
export type ProveedorAlmacen = { guardar(clave: string, bytes: Uint8Array): Promise<void>; leer(clave: string): Promise<Uint8Array | null> };
/** Proveedor de `notificar`: envía un mensaje a un destino (usuario, canal…). */
export type ProveedorNotificar = { notificar(destino: string, mensaje: string): Promise<void> };
/** Proveedor de `auditoria`: registra un evento. */
export type ProveedorAuditoria = { registrar(evento: { accion: string; actor: string | null; detalle?: Record<string, unknown> | undefined }): Promise<void> };
/** El proveedor de cada capacidad (tipado por capacidad: sin casts al pedirlo). */
export type Proveedores = { sesion: ProveedorSesion; permisos: ProveedorPermisos; contexto: ProveedorContexto; identidad: ProveedorIdentidad; almacen: ProveedorAlmacen; notificar: ProveedorNotificar; auditoria: ProveedorAuditoria };
/** Una acción que un plugin declara (alimenta la semilla del catálogo de id-permisos). */
export type AccionDeclarada = { clave: string; grupo: string; descripcion?: string};
/** Zod de una acción declarada. */
export const ZAccionDeclarada = z.object({ clave: z.string().trim().min(1).max(120), grupo: z.string().trim().min(1).max(60), descripcion: z.string().max(300).optional() });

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
export type ObjetoAlmacen = { cuerpo: BodyInit | null; mime?: string; bytes?: number };
/** El almacén de ficheros que aporta el consumidor (disco, R2, S3…): lo que el plugin de archivos usa. */
export type AlmacenArchivos = { subir(clave: string, bytes: Uint8Array, meta: ConNombre & ConMimeArchivo): Promise<void>; bajar(clave: string): Promise<ObjetoAlmacen | null>; borrar(clave: string): Promise<void> };
/** Los metadatos de un fichero en disco (nombre, tipo, caducidad y tamaño). */
export type MetaDisco = ConNombre & ConMimeArchivo & { expira: number; bytes: number };
/** Las opciones del almacén en disco (vida por defecto y reloj). */
export type OpcionesDisco = { ttlSeg?: number; ahora?: (() => number) };

/** El renombre de una tabla (el nombre viejo y el nuevo): lo declara el plugin que es su dueño. */
export type RenombreTabla = { de: string; a: string };
/** La migración de DATOS de una tabla (la vieja, la nueva y el mapeo de columnas): la declara el plugin que es su dueño. */
export type MigracionDatos = { de: string; a: string; copiar(fila: Record<string, unknown>): Record<string, unknown> };

// ===================================================================================== diagramas ricos

/** Operación CRUD de una ruta sobre su tabla (la del puente `-(O=`). */
export type CrudOp = "C" | "R" | "U" | "D";
/** Una ruta tal como la declara la definición: acción, método, ruta y, si toca, su entidad (`sse`: responde por Server-Sent Events; `validates`: una ruta sin entidad valida su cuerpo sólo si declara su molde Zod). */
export type RichRoute = { name: string; method: string; path: string; entity?: string; sse?: boolean; secured?: boolean; validates?: boolean; hooks?: readonly string[]; details?: readonly string[]; description?: string; };
/** La fuente de los diagramas: un plugin (o un API) con sus entidades, sus rutas, sus grupos documentales y de quién es cada tabla. */
export type RichSource = { name: string; domain: string; engine?: string; entities: readonly Entity<any>[]; routes: readonly RichRoute[]; foreign?: readonly Entity<any>[]; domainOf?: (entity: Entity<any>) => string; groups?: Record<string, DocGroup>; description?: string; focus?: string; };
/** Un paso del flujo de una ruta (el modelo neutral del que salen el vector y la secuencia). */
export type RichPaso = { id: string; label: string; icon: string; op?: CrudOp; error?: string; sse?: boolean };
