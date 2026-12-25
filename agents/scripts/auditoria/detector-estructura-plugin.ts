/**
 * Detector `estructura-plugin`: un plugin es `index.ts` (JSON+alias) · `schemas.ts` (tipos, zod y constantes) ·
 * `fns.ts` (el catálogo de funciones; o `fns/` si crece) · `server.ts` (cableado + el MCP del plugin) ·
 * `client.ts`. Cualquier otro fichero o carpeta dentro de la carpeta del plugin es un desvío.
 *
 * Un plugin que publica un contrato de datos para quien no compila TypeScript lo lleva en `contrato/`: su `index.ts` es la
 * fuente y al lado quedan los artefactos que se generan de ella. No es un cajón: sin `index.ts` es un hallazgo.
 *
 * En `fns/` la entrada es `index.ts` (el catálogo: las reglas que comparten los ficheros de la carpeta) y no hay
 * subcarpetas.
 *
 * Además, un plugin NUNCA tiene un fichero suelto junto a su carpeta (`fns.ts` junto a `fns/`): la lógica se
 * consolida DENTRO de la carpeta y el fichero suelto desaparece (autor, 11-dic-2026).
 */
import { existsSync, readdirSync } from "node:fs";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";
import type { Dirent } from "node:fs";

export const nombre = "estructura-plugin";
export const titulo = "Estructura de la carpeta del plugin";

/** Ficheros permitidos en la raíz de la carpeta del plugin. */
export const FICHEROS_PERMITIDOS = new Set(["index.ts", "schemas.ts", "server.ts", "client.ts", "fns.ts"]);

/** Carpetas permitidas en la carpeta del plugin. */
export const CARPETAS_PERMITIDAS = new Set(["fns", "contrato"]);

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.plugins ?? []) {
    let entradas: Dirent[] = [];
    try {
      entradas = readdirSync(p.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entradas) {
      if (e.isDirectory()) {
        const isContract = e.name === "contrato" && existsSync(`${p.dir}/contrato/index.ts`);
        if (!CARPETAS_PERMITIDAS.has(e.name) || (e.name === "contrato" && !isContract)) {
          hallazgos.push({
            regla: nombre,
            fichero: `${p.rel}/${e.name}`,
            linea: 0,
            mensaje: `carpeta '${e.name}' no permitida: solo 'fns/' (el catalogo de funciones) y 'contrato/' con su index.ts`,
            detalle: e.name,
          });
          continue;
        }
        hallazgos.push(...detectarSuelto(p, e.name));
        hallazgos.push(...detectarFns(p, e.name));
        continue;
      }
      if (FICHEROS_PERMITIDOS.has(e.name)) continue;
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/${e.name}`,
        linea: 0,
        mensaje: `fichero '${e.name}' no permitido: solo index.ts, schemas.ts, fns.ts, server.ts y client.ts`,
        detalle: e.name,
      });
    }
  }
  return { hallazgos };
}

/**
 * El interior de `fns/`: la entrada es `index.ts` (el catálogo que comparten los ficheros de la carpeta) y no hay
 * subcarpetas.
 *
 * @param {{nombre: string, dir: string, rel: string}} p
 * @param {string} carpeta
 */
function detectarFns(p: { nombre: string; dir: string; rel: string }, carpeta: string): Hallazgo[] {
  const hallazgos: Hallazgo[] = [];
  let entradas = [];
  try {
    entradas = readdirSync(`${p.dir}/${carpeta}`, { withFileTypes: true });
  } catch {
    return hallazgos;
  }
  for (const e of entradas) {
    if (e.isDirectory()) {
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/${carpeta}/${e.name}`,
        linea: 0,
        mensaje: `subcarpeta '${e.name}' en '${carpeta}/': el catálogo de funciones son archivos sueltos`,
        detalle: e.name,
      });
    }
  }
  return hallazgos;
}

/**
 * Un fichero suelto junto a su carpeta (`fns.ts` junto a `fns/`): la lógica se consolida DENTRO de la carpeta
 * (la entrada es `fns/index.ts`) y el fichero suelto desaparece.
 *
 * @param {{nombre: string, dir: string, rel: string}} p
 * @param {string} carpeta
 */
function detectarSuelto(p: { nombre: string; dir: string; rel: string }, carpeta: string): Hallazgo[] {
  const hallazgos: Hallazgo[] = [];
  const suelto = `${p.dir}/${carpeta}.ts`;
  if (!existsSync(suelto)) return hallazgos;
  hallazgos.push({
    regla: nombre,
    fichero: `${p.rel}/${carpeta}.ts`,
    linea: 0,
    mensaje: `archivo suelto '${carpeta}.ts' junto a la carpeta '${carpeta}/': la lógica va dentro de la carpeta (la entrada es '${carpeta}/index.ts')`,
    detalle: `${carpeta}.ts`,
  });
  return hallazgos;
}
