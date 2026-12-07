/**
 * Detector `constantes-fuera-de-schemas`: TODAS las constantes de un plugin viven en su `schemas.ts`
 * (junto con los tipos y los zod). `index.ts` es el JSON+alias+mcp, `server.ts` el cableado: nada de constantes ahí.
 */
import { exportsDeclarados, leer, relativa } from "./lib.mjs";

export const nombre = "constantes-fuera-de-schemas";
export const titulo = "Constantes exportadas fuera de `schemas.ts`";

/** Ficheros donde sí se admiten constantes: los tipos y el zod. */
const PERMITIDOS = new Set(["schemas.ts"]);

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  for (const p of ctx.plugins ?? []) {
    for (const fichero of p.ficheros) {
      const rel = relativa(ctx.raiz, fichero);
      const base = rel.slice(rel.lastIndexOf("/") + 1);
      if (PERMITIDOS.has(base)) continue;
      const texto = leer(fichero);
      for (const e of exportsDeclarados(texto)) {
        if (e.clase !== "const") continue;
        hallazgos.push({
          regla: nombre,
          fichero: rel,
          linea: e.linea,
          mensaje: `constante '${e.nombre}' fuera de schemas.ts (las constantes van en schemas.ts)`,
          detalle: e.nombre,
        });
      }
    }
  }
  return { hallazgos };
}
