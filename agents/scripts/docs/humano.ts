/**
 * El TEXTO HUMANO de cada plugin: `agents/scripts/docs/humano/<plugin>.md`. Lo escribe una persona (nunca se genera) y la
 * plantilla lo incrusta en su sección. Cada fichero se parte por sus encabezados de nivel 2, que son las claves de abajo.
 */
import { existsSync, readFileSync } from "node:fs";

/** Las claves del texto humano (los `## ` del fichero) en el orden en que se escriben. */
export const CLAVES_HUMANO = ["Qué resuelve", "Cuándo usarlo", "Configuración", "Permisos y seguridad", "Rutas", "Ejemplos", "Detalle y reglas"] as const;

/** El texto humano de un plugin por clave (vacío = la persona no escribió nada en esa clave). */
export type Humano = Record<(typeof CLAVES_HUMANO)[number], string>;

/** La carpeta de los textos humanos. */
const CARPETA_HUMANO = new URL("./", import.meta.url);

/** Parte un markdown por sus `## ` (sin contar los que están dentro de un bloque de código). */
export function partirPorH2(md: string): Map<string, string> {
  const out = new Map<string, string[]>();
  let actual: string[] | null = null;
  let cerca = false;
  for (const linea of md.replace(/\r\n/g, "\n").split("\n")) {
    if (/^```/.test(linea)) cerca = !cerca;
    const m = cerca ? null : /^## (.+)$/.exec(linea);
    if (m) {
      actual = [];
      out.set(m[1]!.trim(), actual);
      continue;
    }
    actual?.push(linea);
  }
  return new Map([...out].map(([k, v]) => [k, v.join("\n").trim()]));
}

/** El texto humano de un plugin; `null` si no tiene fichero. */
export function humanoDe(carpeta: string): Humano | null {
  const ruta = new URL(`${carpeta}.md`, CARPETA_HUMANO);
  if (!existsSync(ruta)) return null;
  const partes = partirPorH2(readFileSync(ruta, "utf-8"));
  const out = {} as Humano;
  // el texto enlaza desde su carpeta (`agents/scripts/docs/`); la hoja vive en `docs/050-Plugins/`
  for (const clave of CLAVES_HUMANO) out[clave] = (partes.get(clave) ?? "").replaceAll("](../../../docs/", "](../").replaceAll("](../../../", "](../../");
  return out;
}

/** Las claves obligatorias que le faltan al texto humano de un plugin (la prueba las marca en rojo). */
export function faltasHumano(h: Humano | null): string[] {
  if (!h) return ["no tiene fichero en agents/scripts/docs/humano/"];
  const faltas: string[] = [];
  for (const clave of ["Qué resuelve", "Cuándo usarlo"] as const) {
    if (!h[clave]) faltas.push(`falta «${clave}»`);
  }
  return faltas;
}
