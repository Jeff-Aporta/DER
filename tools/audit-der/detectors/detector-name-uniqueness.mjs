/**
 * Detector `unicidad-nombres`: el singular y el plural son ÚNICOS entre todos los plugins (tablas, rutas y alias no se pisan).
 */
import { searchEnPlugin, routesOf } from "../lib.mjs";

export const nombre = "unicidad-nombres";
export const titulo = "Singular/plural repetidos entre plugins";

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  const vistos = new Map();
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    for (const r of routesOf(p.def)) {
      if (!r.valor) continue;
      const clave = `${r.campo}:${r.valor}`;
      const previos = vistos.get(clave) ?? [];
      previos.push({ plugin: p, entidad: r.clave || "(raíz)" });
      vistos.set(clave, previos);
    }
  }
  for (const [clave, lista] of vistos) {
    // sólo es hallazgo si lo usan plugins DISTINTOS (dentro del mismo plugin puede repetirse).
    const plugins = new Set(lista.map((x) => x.plugin.rel));
    if (plugins.size < 2) continue;
    const [campo, valor] = clave.split(":");
    const donde = searchEnPlugin(ctx.raiz, lista[0].plugin, new RegExp(`\\b${campo}\\s*:`));
    hallazgos.push({
      regla: nombre,
      fichero: donde.fichero,
      linea: donde.linea,
      mensaje: `${campo} '${valor}' lo usan ${plugins.size} plugins: ${
        lista.map((x) => `${x.plugin.rel}:${x.entidad}`).join(", ")
      }`,
      detalle: clave,
    });
  }
  return { hallazgos };
}
