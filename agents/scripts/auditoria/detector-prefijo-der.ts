/**
 * Detector `prefijo-der`: nada en DER lleva el prefijo `der_` (ni en singular/plural, ni en tabla, ni en nombre).
 */
import { buscarEnPlugin, entidadesDe } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "prefijo-der";
export const titulo = "Nombres con el prefijo `der_`";

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    for (const ent of entidadesDe(p.def)) {
      const campos = [
        ["singular", ent.singular],
        ["plural", ent.plural],
        ["name", ent.name],
        ["table", ent.table],
      ];
      for (const [campo, valor] of campos) {
        if (!valor) continue;
        if (!valor.startsWith("der_")) continue;
        const donde = buscarEnPlugin(ctx.raiz, p, new RegExp(`\\b${campo}\\s*:`));
        hallazgos.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje: `'${valor}' (${campo} de '${ent.clave}') lleva el prefijo 'der_': en DER no se usa`,
          detalle: `entidad=${ent.clave} campo=${campo} valor=${valor}`,
        });
      }
    }
  }
  return { hallazgos };
}
