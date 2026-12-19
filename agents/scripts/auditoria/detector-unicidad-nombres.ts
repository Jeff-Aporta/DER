/**
 * Detector `unicidad-nombres`: el singular y el plural son ÚNICOS entre todos los plugins (tablas, rutas y alias no se pisan).
 */
import { buscarEnPlugin, rutasDe } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "unicidad-nombres";
export const titulo = "Singular/plural repetidos entre plugins";

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  const vistos = new Map<string, { plugin: { rel: string }; entidad: string }[]>();
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    for (const r of rutasDe(p.def)) {
      if (!r.valor) continue;
      const clave = `${r.campo}:${r.valor}`;
      const previos: { plugin: { rel: string }; entidad: string }[] = vistos.get(clave) ?? [];
      previos.push({ plugin: p, entidad: r.clave || "(raíz)" });
      vistos.set(clave, previos);
    }
  }
  for (const [clave, lista] of vistos) {
    // sólo es hallazgo si lo usan plugins DISTINTOS (dentro del mismo plugin puede repetirse).
    const plugins = new Set(lista.map((x: { plugin: { rel: string } }) => x.plugin.rel));
    if (plugins.size < 2) continue;
    const [campo, valor] = clave.split(":");
    const donde = buscarEnPlugin(ctx.raiz, lista[0]!.plugin, new RegExp(`\\b${campo}\\s*:`));
    hallazgos.push({
      regla: nombre,
      fichero: donde.fichero,
      linea: donde.linea,
      mensaje: `${campo} '${valor}' lo usan ${plugins.size} plugins: ${
        lista.map((x: { plugin: { rel: string }; entidad: string }) => `${x.plugin.rel}:${x.entidad}`).join(", ")
      }`,
      detalle: clave,
    });
  }
  return { hallazgos };
}
