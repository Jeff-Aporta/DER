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
export type Fila = Record<string, unknown>;
/** Los valores de la pk de una fila (uno por pk, en el orden del schema). */
export type ValorPk = string | number | boolean | null;
/** La definición de una entidad para el motor: el MISMO schema que usa el servidor (una entidad de DER también vale). */
export type EntidadNavegador = { schema?: Schema; pojo?: { schema: Schema }; plural: string; singular?: string; name?: string; listFields?: string[]; pageSize?: number; maxPageSize?: number };
/** Dónde viven los datos: `auto` elige IndexedDB si el navegador lo tiene y `localStorage` si no. */
export type TipoAlmacen = "auto" | "indexeddb" | "localstorage";
/** La caducidad: por tabla (los milisegundos que vive una fila) y por fila (el instante en ms en que caduca). */
export type OpcionesCaducidad = { tablas?: Record<string, number>; porFila?: (tabla: string, fila: Fila) => number | null };
/** Las opciones del motor: la base (namespace), las entidades, el almacén, la caducidad, la versión y el reloj. */
export type OpcionesMotor = { base: string; entidades: EntidadNavegador[]; almacen?: TipoAlmacen; caducidad?: OpcionesCaducidad; version?: number; ahora?: () => number };
/** Una consulta: la de DER (filtros, selección, orden y paginación). */
export type ConsultaNavegador = { select?: string[]; where?: Record<string, unknown>; orderBy?: OrderBy; page?: number; pageSize?: number };
/** El contexto de una transacción del almacén: las filas de las tablas, atómicas. */
export type CtxAlmacen = { get(tabla: string, clave: string): Promise<Fila | null>; getAll(tabla: string): Promise<Fila[]>; put(tabla: string, clave: string, fila: Fila): Promise<void>; delete(tabla: string, clave: string): Promise<void> };
/** El almacén (IndexedDB o `localStorage`): el motor no sabe cuál es. */
export type Almacen = { readonly tipo: "indexeddb" | "localstorage"; abrir(tablas: string[]): Promise<void>; transaccion<T>(tablas: string[], fn: (ctx: CtxAlmacen) => Promise<T>): Promise<T>; cerrar(): void };
/** La entidad ya resuelta por el motor (con su metadata y sus campos de lista). */
export type EntidadResuelta = { plural: string; singular: string; name: string; meta: SchemaMeta; listFields: string[]; pageSize: number; maxPageSize: number };

/** La tabla donde viven los contadores de las secuencias (una fila por secuencia y por ámbito). */
export const TABLA_SECUENCIAS = "__secuencias";
/** La tabla donde viven las caducidades de las filas (una fila por fila con caducidad). */
export const TABLA_CADUCIDAD = "__caducidad";
/** La tabla donde vive la metadata del esquema (la versión y su huella). */
export const TABLA_META = "__meta";

/** Una petición de IndexedDB (el resultado y su error). */
export type PeticionIdb<T> = { result: T; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };
/** Un store de IndexedDB (las operaciones que usa el motor). */
type AlmacenIdb = { get(clave: string): PeticionIdb<Fila | undefined>; getAll(): PeticionIdb<Fila[]>; put(valor: Fila, clave: string): PeticionIdb<Fila>; delete(clave: string): PeticionIdb<undefined> };
/** Una transacción de IndexedDB (atómica). */
export type TransaccionIdb = { objectStore(nombre: string): AlmacenIdb; oncomplete: (() => void) | null; onerror: (() => void) | null; onabort: (() => void) | null; error: unknown; abort(): void };
/** La base de datos de IndexedDB (los stores y las transacciones). */
export type BaseIdb = { objectStoreNames: { contains(nombre: string): boolean }; createObjectStore(nombre: string): AlmacenIdb; transaction(tablas: string[], modo: "readwrite"): TransaccionIdb; version: number; close(): void };
/** La petición de apertura de la base (con su `onupgradeneeded`). */
type PeticionAbiertaIdb = { result: BaseIdb; error: unknown; onupgradeneeded: (() => void) | null; onsuccess: (() => void) | null; onerror: (() => void) | null; onblocked: (() => void) | null };
/** La fábrica de IndexedDB del entorno. */
export type FabricaIdb = { open(nombre: string): PeticionAbiertaIdb; open(nombre: string, version: number): PeticionAbiertaIdb };
/** El estado completo de una base en `localStorage`: las tablas (por clave) y la metadata. */
export type EstadoAlmacen = { tablas: Record<string, Record<string, Fila>>; meta: Record<string, Fila> };
