/**
 * El TEXTO HUMANO de cada plugin: `tools/docs-plugins/human/<plugin>.md`. Lo escribe una persona (nunca se genera) y la
 * plantilla lo incrusta en su sección. Cada fichero se parte por sus encabezados de nivel 2, que son las claves de abajo.
 */
import { existsSync, readFileSync } from "node:fs";

/** Las claves del texto humano (los `## ` del fichero) en el orden en que se escriben. */
export const KEYS_HUMANO = ["Qué resuelve", "Cuándo usarlo", "Configuración", "Permisos y seguridad", "Rutas", "Ejemplos", "Detalle y reglas"] as const;

/** El texto humano de un plugin por clave (vacío = la persona no escribió nada en esa clave). */
export type Humano = Record<(typeof KEYS_HUMANO)[number], string>;

/** La carpeta de los textos humanos. */
const FOLDER_HUMANO = new URL("./human/", import.meta.url);

/** Parte un markdown por sus `## ` (sin contar los que están dentro de un bloque de código). */
export function partirPorH2(md: string): Map<string, string> {
  const out = new Map<string, string[]>();
  let actual: string[] | null = null;
  let cerca = false;
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    if (/^```/.test(line)) cerca = !cerca;
    const m = cerca ? null : /^## (.+)$/.exec(line);
    if (m) {
      actual = [];
      out.set(m[1]!.trim(), actual);
      continue;
    }
    actual?.push(line);
  }
  return new Map([...out].map(([k, v]) => [k, v.join("\n").trim()]));
}

/** El texto humano de un plugin; `null` si no tiene fichero. */
export function humanoOf(folder: string): Humano | null {
  const route = new URL(`${folder}.md`, FOLDER_HUMANO);
  if (!existsSync(route)) return null;
  const parts = partirPorH2(readFileSync(route, "utf-8"));
  const out = {} as Humano;
  for (const key of KEYS_HUMANO) out[key] = parts.get(key) ?? "";
  return out;
}

/** Las claves obligatorias que le faltan al texto humano de un plugin (la prueba las marca en rojo). */
export function faltasHumano(h: Humano | null): string[] {
  if (!h) return ["no tiene fichero en tools/docs-plugins/human/"];
  const faltas: string[] = [];
  for (const key of ["Qué resuelve", "Cuándo usarlo"] as const) {
    if (!h[key]) faltas.push(`falta «${key}»`);
  }
  return faltas;
}
