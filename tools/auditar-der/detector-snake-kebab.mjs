/**
 * Detector `snake-kebab`: el singular y el plural NO llevan `_` ni `-` (son palabras: `app`, `apps`).
 */
import { buscarEnPlugin, entidadesDe } from "./lib.mjs";

export const nombre = "snake-kebab";
export const titulo = "Singular/plural con `_` o `-`";

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    for (const ent of entidadesDe(p.def)) {
      for (const campo of ["singular", "plural"]) {
        const valor = ent[campo];
        if (!valor) continue;
        if (!/[_-]/.test(valor)) continue;
        const donde = buscarEnPlugin(ctx.raiz, p, new RegExp(`\\b${campo}\\s*:`));
        hallazgos.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje:
            `${campo} '${valor}' de '${ent.clave}' usa '_' o '-': el singular y el plural son palabras`,
          detalle: `entidad=${ent.clave} campo=${campo} valor=${valor}`,
        });
      }
    }
  }
  return { hallazgos };
}
