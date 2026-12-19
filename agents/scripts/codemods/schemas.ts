/**
 * Los tipos COMPARTIDOS del grupo de codemods (`agents/scripts/codemods/`).
 *
 * Los tipos que usa un solo fichero viven en ese fichero; los que usan más de uno, aquí (un `type`
 * por línea, nunca `interface`).
 */

/** Un miembro de un bloque de código: sus líneas (el comentario y el código, tal cual). */
export type Miembro = { lineas: string[] };

/** Las opciones de un barrido de codemod: qué se barre y si se escribe el resultado. */
export type OpcionesBarrer = { raiz?: string; carpetas?: string[]; escribir?: boolean };
