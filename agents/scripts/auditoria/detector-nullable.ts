/**
 * Detector `nullable`: las columnas son NULAS POR DEFECTO. `nullable: false` (o cualquier `nullable:`) es la forma vieja:
 * la que manda es `nonNullable: true`.
 */
import { buscarEnPlugin, entidadesDe } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "nullable";
export const titulo = "Columnas con `nullable:` (deben usar `nonNullable: true`)";

/**
 * @param {{raiz: string, plugins: any[], cargados?: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    for (const ent of entidadesDe(p.def)) {
      for (const col of ent.columnas) {
        if (!("nullable" in col.col)) continue;
        const valor = col.col.nullable;
        const donde = buscarEnPlugin(ctx.raiz, p, new RegExp(`\\b${col.nombre}\\s*:\\s*\\{`));
        hallazgos.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje: `columna '${col.nombre}' de '${ent.clave}' usa nullable: ${
            JSON.stringify(valor)
          } (usa nonNullable: true)`,
          detalle: `entidad=${ent.clave} columna=${col.nombre}`,
        });
      }
    }
  }
  return { hallazgos };
}
