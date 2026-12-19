/**
 * Detector `snake-kebab`: el singular y el plural NO llevan `_` ni `-` (son palabras: `app`, `apps`).
 */
import { buscarEnPlugin, rutasDe } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "snake-kebab";
export const titulo = "Singular/plural con `_` o `-`";

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    for (const r of rutasDe(p.def)) {
      const valor = r.valor;
      if (!valor) continue;
      if (!/[_-]/.test(valor)) continue;
      const donde = buscarEnPlugin(ctx.raiz, p, new RegExp(`\\b${r.campo}\\s*:`));
      hallazgos.push({
        regla: nombre,
        fichero: donde.fichero,
        linea: donde.linea,
        mensaje: `${r.campo} '${valor}' de '${r.clave || "(raíz)"}' usa '_' o '-': el singular y el plural son palabras`,
        detalle: `entidad=${r.clave} campo=${r.campo} valor=${valor}`,
      });
    }
  }
  return { hallazgos };
}
