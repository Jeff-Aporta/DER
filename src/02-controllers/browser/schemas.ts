/**
 * MOTOR DE NAVEGADOR: los tipos del motor de datos del navegador (IndexedDB, con `localStorage` como respaldo).
 *
 * El motor usa las MISMAS entidades y schemas que el servidor: la definición viaja tal cual (schema JSON + plural),
 * así que un frente puede tener los datos de una app sin API.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import type { OrderBy, Schema, SchemaMeta } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Una fila del motor: el POJO en JSON plano (las claves son las columnas). */
export type Row = Record<string, unknown>;
/** @deprecated Renombrado a `Row` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Fila = Row;

/** Los valores de la pk de una fila (uno por pk, en el orden del schema). */
export type ValuePk = string | number | boolean | null;
/** @deprecated Renombrado a `ValuePk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ValorPk = ValuePk;

/** La definición de una entidad para el motor: el MISMO schema que usa el servidor (una entidad de DER también vale). */
export type EntityNavegador = { schema?: Schema; pojo?: { schema: Schema }; plural: string; singular?: string; name?: string; listFields?: string[]; pageSize?: number; maxPageSize?: number };
/** @deprecated Renombrado a `EntityNavegador` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntidadNavegador = EntityNavegador;

/** Dónde viven los datos: `auto` elige IndexedDB si el navegador lo tiene y `localStorage` si no. */
export type TipoStorage = "auto" | "indexeddb" | "localstorage";
/** @deprecated Renombrado a `TipoStorage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoAlmacen = TipoStorage;

/** La caducidad: por tabla (los milisegundos que vive una fila) y por fila (el instante en ms en que caduca). */
export type ExpiryOptions = { tablas?: Record<string, number>; porFila?: (tabla: string, fila: Row) => number | null };
/** Las opciones del motor: la base (namespace), las entidades, el almacén, la caducidad, la versión y el reloj. */
export type EngineOptions = { base: string; entidades: EntityNavegador[]; almacen?: TipoStorage; caducidad?: ExpiryOptions; version?: number; ahora?: () => number };
/** Una consulta: la de DER (filtros, selección, orden y paginación). */
export type QueryNavegador = { select?: string[]; where?: Record<string, unknown>; orderBy?: OrderBy; page?: number; pageSize?: number };
/** @deprecated Renombrado a `QueryNavegador` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConsultaNavegador = QueryNavegador;

/** El contexto de una transacción del almacén: las filas de las tablas, atómicas. */
export type CtxStorage = { get(tabla: string, clave: string): Promise<Row | null>; getAll(tabla: string): Promise<Row[]>; put(tabla: string, clave: string, fila: Row): Promise<void>; delete(tabla: string, clave: string): Promise<void> };
/** @deprecated Renombrado a `CtxStorage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CtxAlmacen = CtxStorage;

/** El almacén (IndexedDB o `localStorage`): el motor no sabe cuál es. */
export type Almacen = { readonly tipo: "indexeddb" | "localstorage"; abrir(tablas: string[]): Promise<void>; transaccion<T>(tablas: string[], fn: (ctx: CtxStorage) => Promise<T>): Promise<T>; cerrar(): void };
/** La entidad ya resuelta por el motor (con su metadata y sus campos de lista). */
export type EntityResolved = { plural: string; singular: string; name: string; meta: SchemaMeta; listFields: string[]; pageSize: number; maxPageSize: number };
/** @deprecated Renombrado a `EntityResolved` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntidadResuelta = EntityResolved;


/** La tabla donde viven los contadores de las secuencias (una fila por secuencia y por ámbito). */
export const TABLE_SEQUENCES = "__secuencias";
/** La tabla donde viven las caducidades de las filas (una fila por fila con caducidad). */
export const TABLE_EXPIRY = "__caducidad";
/** La tabla donde vive la metadata del esquema (la versión y su huella). */
export const TABLE_META = "__meta";

/** Una petición de IndexedDB (el resultado y su error). */
export type IdbRequest<T> = { result: T; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };
/** Un store de IndexedDB (las operaciones que usa el motor). */
type StorageIdb = { get(clave: string): IdbRequest<Row | undefined>; getAll(): IdbRequest<Row[]>; put(value: Row, clave: string): IdbRequest<Row>; delete(clave: string): IdbRequest<undefined> };
/** Una transacción de IndexedDB (atómica). */
export type IdbTransaction = { objectStore(nombre: string): StorageIdb; oncomplete: (() => void) | null; onerror: (() => void) | null; onabort: (() => void) | null; error: unknown; abort(): void };
/** La base de datos de IndexedDB (los stores y las transacciones). */
export type BaseIdb = { objectStoreNames: { contains(nombre: string): boolean }; createObjectStore(nombre: string): StorageIdb; transaction(tablas: string[], mode: "readwrite"): IdbTransaction; version: number; close(): void };
/** La petición de apertura de la base (con su `onupgradeneeded`). */
type RequestAbiertaIdb = { result: BaseIdb; error: unknown; onupgradeneeded: (() => void) | null; onsuccess: (() => void) | null; onerror: (() => void) | null; onblocked: (() => void) | null };
/** La fábrica de IndexedDB del entorno. */
export type FactoryIdb = { open(nombre: string): RequestAbiertaIdb; open(nombre: string, version: number): RequestAbiertaIdb };
/** @deprecated Renombrado a `FactoryIdb` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FabricaIdb = FactoryIdb;

/** El estado completo de una base en `localStorage`: las tablas (por clave) y la metadata. */
export type StateStorage = { tablas: Record<string, Record<string, Row>>; meta: Record<string, Row> };
/** @deprecated Renombrado a `StateStorage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoAlmacen = StateStorage;

