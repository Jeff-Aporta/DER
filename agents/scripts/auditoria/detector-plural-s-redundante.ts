/**
 * Detector `plural-s-redundante`: avisa del comodín "/s" del plural que SOBRA.
 *
 * La regla del autor (8-dic-2026): el singular es para las acciones sobre UNO y el plural para las acciones en LOTE;
 * cuando los dos son iguales, el AUTOR declara el plural con el comodín "/s" (`plural: "embeddings/s"`) y las rutas de
 * lote cuelgan de `.../embeddings/s`. El motor NUNCA lo añade por su cuenta y NUNCA corrige en silencio: el generador de
 * paths FALLA si el singular y el plural son iguales.
 *
 * Este detector sólo INFORMA (no bloquea) del caso contrario: un "/s" puesto donde no hace falta (el singular ya es
 * distinto del plural sin el comodín). El generador lo acepta (el autor manda), pero el gate avisa.
 */
import { buscarEnPlugin } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "plural-s-redundante";
export const titulo = "El comodín /s del plural sobra";

/**
 * @param {{raiz: string, cargados: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.cargados ?? []) {
    const def = p.def;
    if (!def || typeof def.plural !== "string") continue;
    const plural = def.plural;
    if (!plural.endsWith("/s")) continue;
    const singular = typeof def.singular === "string" ? def.singular : def.name;
    if (plural.slice(0, -2) === singular) continue;
    const donde = buscarEnPlugin(ctx.raiz, p, /plural\s*:/);
    hallazgos.push({
      regla: nombre,
      fichero: donde.fichero,
      linea: donde.linea,
      mensaje: `el plural "${plural}" lleva el comodín "/s" pero no hace falta: el singular "${singular}" ya es distinto (el "/s" sólo se pone cuando el singular y el plural son iguales)`,
      detalle: `plugin=${p.nombre} singular=${singular} plural=${plural}`,
    });
  }
  return { hallazgos };
}
