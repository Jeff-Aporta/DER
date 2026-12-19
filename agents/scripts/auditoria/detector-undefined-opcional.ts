/**
 * Detector `undefined-opcional`: en las props opcionales no se escribe `| undefined` (la opcion ya lo significa).
 *
 * Regla: `campo?: Tipo | undefined` es redundante. Debe ser `campo?: Tipo`.
 */
import { leer, propsOpcionales, relativa } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "undefined-opcional";
export const titulo = "Props opcionales con `| undefined`";

/**
 * @param {{raiz: string, ficheros: string[]}} ctx
 * @returns {{hallazgos: {regla: string, fichero: string, linea: number, mensaje: string}[]}}
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const fichero of ctx.ficheros ?? []) {
    if (!/\.(ts|tsx|mts)$/.test(fichero)) continue;
    const texto = leer(fichero);
    for (const p of propsOpcionales(texto)) {
      hallazgos.push({
        regla: nombre,
        fichero: relativa(ctx.raiz, fichero),
        linea: p.linea,
        mensaje: `prop opcional '${p.prop}' declara '| undefined': sobra (déjalo como '${
          p.tipo.replace(/\s*\|\s*undefined\s*$/, "").trim()
        }')`,
        detalle: p.tipo,
      });
    }
  }
  return { hallazgos };
}
