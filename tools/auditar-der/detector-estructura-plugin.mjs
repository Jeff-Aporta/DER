/**
 * Detector `estructura-plugin`: un plugin es `index.ts` (JSON+alias) · `schemas.ts` (tipos, zod y constantes) ·
 * `fns.ts` (el catálogo de funciones; o `fns/` si crece) · `server.ts` (cableado + el MCP del plugin) · `client.ts`.
 * Los plugins que aún no han migrado usan `lu.ts` (o `lu/` con su barrel `index.ts`): los dos valen, pero no a la vez
 * (eso lo vigila el detector `logica-fuera-del-cableado`).
 * Cualquier otro fichero o carpeta dentro de la carpeta del plugin es un desvío.
 */
import { readdirSync } from "node:fs";

export const nombre = "estructura-plugin";
export const titulo = "Estructura de la carpeta del plugin";

/** Ficheros permitidos en la raíz de la carpeta del plugin. */
export const FICHEROS_PERMITIDOS = new Set(["index.ts", "schemas.ts", "server.ts", "client.ts", "lu.ts", "fns.ts"]);

/** Carpetas permitidas en la carpeta del plugin. */
export const CARPETAS_PERMITIDAS = new Set(["lu", "fns"]);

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
        if (CARPETAS_PERMITIDAS.has(e.name)) continue;
        hallazgos.push({
          regla: nombre,
          fichero: `${p.rel}/${e.name}`,
          linea: 0,
          mensaje: `carpeta '${e.name}' no permitida: solo 'lu/' o 'fns/' (el catálogo de funciones)`,
          detalle: e.name,
        });
        continue;
      }
      if (FICHEROS_PERMITIDOS.has(e.name)) continue;
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/${e.name}`,
        linea: 0,
        mensaje: `fichero '${e.name}' no permitido: solo index.ts, schemas.ts, lu.ts, fns.ts, server.ts y client.ts`,
        detalle: e.name,
      });
    }
  }
  return { hallazgos };
}
