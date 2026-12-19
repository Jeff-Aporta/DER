/**
 * Ayuda de las pruebas: plugins falsos (sin tocar el disco) para los detectores que leen la `PluginDef`.
 *
 * @module
 */
import type { EntidadAuditada, PluginCargado } from "./schemas.ts";
import type { ColumnDef, PluginDef } from "../../../src/00-common/schemas.ts";

/**
 * Un plugin de mentira con la `PluginDef` que se le pase.
 *
 * @param {{rel?: string, nombre?: string, def?: any}} opciones
 */
export function pluginFalso(opciones: { rel?: string; nombre?: string; def?: unknown } = {}): PluginCargado {
  const rel = opciones.rel ?? "src/03-plugins/01-sistema/x";
  return {
    grupo: "01-sistema",
    nombre: opciones.nombre ?? "x",
    dir: `/tmp/${opciones.nombre ?? "x"}`,
    rel,
    ficheros: [],
    def: (opciones.def ?? { name: "x", entities: {} }) as PluginDef,
    error: null,
  };
}

/**
 * Una entidad de mentira.
 *
 * @param {string} clave clave de la entidad
 * @param {any} campos `{ singular, plural, name, table, columnas }`
 */
export function entidadFalsa(clave: string, campos: { name?: string; singular?: string; plural?: string; table?: string; columnas?: Record<string, Partial<ColumnDef>> }): EntidadAuditada {
  const columnas: Record<string, Partial<ColumnDef>> = {};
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
export async function limpiar(dir: string): Promise<void> {
  try {
    await Deno.remove(dir, { recursive: true });
  } catch {
    // si ya no está, no hay nada que limpiar
  }
}
