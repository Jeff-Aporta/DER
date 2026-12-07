/**
 * Ayuda de las pruebas: plugins falsos (sin tocar el disco) para los detectores que leen la `PluginDef`.
 *
 * @module
 */

/**
 * Un plugin de mentira con la `PluginDef` que se le pase.
 *
 * @param {{rel?: string, nombre?: string, def?: any}} opciones
 */
export function pluginFalso(opciones = {}) {
  const rel = opciones.rel ?? "src/03-plugins/01-sistema/x";
  return {
    grupo: "01-sistema",
    nombre: opciones.nombre ?? "x",
    dir: `/tmp/${opciones.nombre ?? "x"}`,
    rel,
    ficheros: [],
    def: opciones.def ?? { name: "x", entities: {} },
    error: null,
  };
}

/**
 * Una entidad de mentira.
 *
 * @param {string} clave clave de la entidad
 * @param {any} campos `{ singular, plural, name, table, columnas }`
 */
export function entidadFalsa(clave, campos) {
  const columnas = {};
  for (const [nombre, col] of Object.entries(campos.columnas ?? {})) columnas[nombre] = col;
  return {
    clave,
    name: campos.name ?? `${clave}.x`,
    singular: campos.singular ?? "",
    plural: campos.plural ?? "",
    table: campos.table ?? "",
    schema: { columns: columnas },
  };
}

/**
 * Borra un temporal de una prueba (no deja basura en `/tmp`).
 *
 * @param {string} dir
 */
export async function limpiar(dir) {
  try {
    await Deno.remove(dir, { recursive: true });
  } catch {
    // si ya no está, no hay nada que limpiar
  }
}
