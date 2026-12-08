/**
 * Detector `estructura-plugin`: un plugin es `index.ts` (JSON+alias) · `schemas.ts` (tipos, zod y constantes) ·
 * `lu.ts` (lógica pura; o `lu/` con barrel `index.ts` si crece) · `server.ts` (cableado + el MCP del plugin) · `client.ts`.
 * Cualquier otro fichero o carpeta dentro de la carpeta del plugin es un desvío.
 */
import { readdirSync } from "node:fs";

export const nombre = "estructura-plugin";
export const titulo = "Estructura de la carpeta del plugin";

/** Ficheros permitidos en la raíz de la carpeta del plugin. */
export const FICHEROS_PERMITIDOS = new Set(["index.ts", "schemas.ts", "server.ts", "client.ts", "lu.ts"]);

/** Carpetas permitidas en la carpeta del plugin. */
export const CARPETAS_PERMITIDAS = new Set(["lu"]);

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
          mensaje: `carpeta '${e.name}' no permitida: solo 'lu/' (con barrel index.ts si crece)`,
          detalle: e.name,
        });
        continue;
      }
      if (FICHEROS_PERMITIDOS.has(e.name)) continue;
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/${e.name}`,
        linea: 0,
        mensaje: `fichero '${e.name}' no permitido: solo index.ts, schemas.ts, lu.ts, server.ts y client.ts`,
        detalle: e.name,
      });
    }
  }
  return { hallazgos };
}
