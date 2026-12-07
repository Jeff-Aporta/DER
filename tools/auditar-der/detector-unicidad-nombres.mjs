/**
 * Detector `unicidad-nombres`: el singular y el plural son ÚNICOS entre todos los plugins (tablas, rutas y alias no se pisan).
 */
import { buscarEnPlugin, entidadesDe } from "./lib.mjs";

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
    for (const ent of entidadesDe(p.def)) {
      for (const campo of ["singular", "plural"]) {
        const valor = ent[campo];
        if (!valor) continue;
        const clave = `${campo}:${valor}`;
        const previos = vistos.get(clave) ?? [];
        previos.push({ plugin: p, entidad: ent.clave });
        vistos.set(clave, previos);
      }
    }
  }
  for (const [clave, lista] of vistos) {
    if (lista.length < 2) continue;
    const [campo, valor] = clave.split(":");
    const donde = buscarEnPlugin(ctx.raiz, lista[0].plugin, new RegExp(`\\b${campo}\\s*:`));
    hallazgos.push({
      regla: nombre,
      fichero: donde.fichero,
      linea: donde.linea,
      mensaje: `${campo} '${valor}' está repetido en ${lista.length} entidades: ${
        lista.map((x) => `${x.plugin.rel}:${x.entidad}`).join(", ")
      }`,
      detalle: clave,
    });
  }
  return { hallazgos };
}
