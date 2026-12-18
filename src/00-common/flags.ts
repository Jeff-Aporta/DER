/**
 * Banderas: constantes `true` de las propiedades booleanas de una definición que se activan.
 *
 * Se usan con la propiedad abreviada del objeto (sin función helper y sin repetir el `true`):
 *
 * ```ts
 * import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
 *
 * const ProductoSchema = defineSchema({
 *   columns: {
 *     iproducto: { type: "int", pk, autoincrement, listar },
 *     nombre: { type: "string", length: 100, nullable: false, listar },
 *     creado: { type: "datetime", nullable: false, listar },
 *   },
 * });
 * ```
 *
 * Regla: lo que vale `false` NO se escribe si el valor por defecto del sistema es `false` (lo que no está, no
 * está); sólo se escribe `false` cuando el defecto es `true` (por ejemplo `nullable: false`, porque lo
 * normal es que la columna acepte nulos). `default: true` NO es una bandera: es el valor por defecto de la
 * columna.
 *
 * Las banderas cuyo defecto del sistema ya es `true` (`autoIndexes`, `itemHooksOnLists`) son constantes `false`: escribir
 * `{ autoIndexes }` APAGA el comportamiento (lo único que tiene sentido declarar). El detector de
 * `tests/objects/listing.test.ts` vigila el `true` a mano de las primeras y el `false` a mano de éstas.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */

/** La columna forma parte de la llave primaria. */
export const pk = true;
/** La columna es única. */
export const unique = true;
/** La pk la genera el motor (identity/autoIncrement): sólo en pks enteras. */
export const autoincrement = true;
/**
 * La pk es un id EN BASE 36 (texto): el motor infiere la secuencia (un contador entero por entidad) y guarda el
 * número convertido (`n.toString(36)`: `1`, `2`… `z`, `10`…). Es el ESTÁNDAR para los ids que viajan por una URL
 * (REST con `:id`, enlaces, QR, cuturl, compartir, deep links): compacto y con ordenación por la secuencia numérica.
 * Sólo puede marcar la pk (de una sola columna) y es incompatible con `autoincrement` y con `sequence`.
 */
export const b36 = true;
/** La columna no se persiste: la calcula el server (`computed`). */
export const virtual = true;
/** La columna se llena al insertar (secuencia). */
export const sequence = true;
/** La columna sale en `list()` (el listado se infiere de las que lo marcan). */
export const list = true
/** @deprecated Renombrado a `list` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listar = list;
;
/** La entidad se publica por API. */
export const exposed = true;
/** La entidad admite escrituras por el CRUD. */
export const administrable = true;
/** La entidad o la ruta exigen sesión (y permisos). */
export const security = true;
/** La ruta lleva las pks de la entidad (`singular/{pks}/…`). */
export const pks = true;
/** La columna es obligatoria: el schema lo traduce a `nullable: false` (`requerido` + `nullable: true` es error). */
export const required = true
/** @deprecated Renombrado a `required` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const requerido = required;
;
/** La columna es obligatoria (forma nueva: las columnas son nulas por defecto). */
export const nonNullable = true;
/** El router responde al preflight CORS y pone las cabeceras en cada respuesta. */
export const cors = true;
/** El router devuelve el mensaje del error interno (500) en vez de «Error interno». */
export const exposeErrors = true;
/** La secuencia quema el número en mayúsculas (lo normal con `base` > 10). */
export const mayus = true;
/** La ruta se sirve como stream de eventos (`text/event-stream`). */
export const sse = true;
/** APAGA los índices automáticos de las FK 1:1 (el defecto del sistema es crearlos): `{ autoIndexes }`. */
export const autoIndexes = false;
/** APAGA el pre singular por ítem en las listas (el defecto del sistema es correrlo): `{ itemHooksOnLists }`. */
export const itemHooksOnLists = false;
