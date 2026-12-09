/**
 * Detector `estructura-plugin`: un plugin es `index.ts` (JSON+alias) · `schemas.ts` (tipos, zod y constantes) ·
 * `fns.ts` (el catálogo de funciones; o `fns/` si crece, SIN barrel) · `server.ts` (cableado + el MCP del plugin) ·
 * `client.ts`. Cualquier otro fichero o carpeta dentro de la carpeta del plugin es un desvío.
 *
 * En `fns/` no hay barrel: cada import va DIRECTO al archivo que necesita (un `fns/index.ts` es un desvío) y
 * tampoco hay subcarpetas.
 *
 * `lu.ts`/`lu/` siguen admitidos mientras la migración al catálogo `fns/` no sea completa (cada área migra la suya).
 */
import { readdirSync } from "node:fs";

export const nombre = "estructura-plugin";
export const titulo = "Estructura de la carpeta del plugin";

/** Ficheros permitidos en la raíz de la carpeta del plugin. */
export const FICHEROS_PERMITIDOS = new Set(["index.ts", "schemas.ts", "server.ts", "client.ts", "fns.ts", "lu.ts"]);

/** Carpetas permitidas en la carpeta del plugin. */
export const CARPETAS_PERMITIDAS = new Set(["fns", "lu"]);

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  for (const p of ctx.plugins ?? []) {
    let entradas = [];
    try {
      entradas = readdirSync(p.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entradas) {
      if (e.isDirectory()) {
        if (!CARPETAS_PERMITIDAS.has(e.name)) {
          hallazgos.push({
            regla: nombre,
            fichero: `${p.rel}/${e.name}`,
            linea: 0,
            mensaje: `carpeta '${e.name}' no permitida: solo 'fns/' (el catalogo de funciones, sin barrel) o 'lu/' (migracion pendiente)`,
            detalle: e.name,
          });
          continue;
        }
        hallazgos.push(...detectarFns(p, e.name));
        continue;
      }
      if (FICHEROS_PERMITIDOS.has(e.name)) continue;
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/${e.name}`,
        linea: 0,
        mensaje: `fichero '${e.name}' no permitido: solo index.ts, schemas.ts, fns.ts, lu.ts, server.ts y client.ts`,
        detalle: e.name,
      });
    }
  }
  return { hallazgos };
}

/**
 * El interior de `fns/`: sin barrel (`index.ts`) y sin subcarpetas (cada import va al archivo que necesita).
 * En `lu/` (migración pendiente) el barrel `index.ts` sigue siendo lo esperado.
 *
 * @param {{nombre: string, dir: string, rel: string}} p
 * @param {string} carpeta
 */
function detectarFns(p, carpeta) {
  const hallazgos = [];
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
      continue;
    }
    if (e.name === "index.ts" && carpeta === "fns") {
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/${carpeta}/${e.name}`,
        linea: 0,
        mensaje: `barrel '${carpeta}/index.ts': no aporta; cada import va DIRECTO al archivo que necesita`,
        detalle: e.name,
      });
    }
  }
  return hallazgos;
}
