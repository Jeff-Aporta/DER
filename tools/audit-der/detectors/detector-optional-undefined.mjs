/**
 * Detector `undefined-opcional`: en las props opcionales no se escribe `| undefined` (la opcion ya lo significa).
 *
 * Regla: `campo?: Tipo | undefined` es redundante. Debe ser `campo?: Tipo`.
 */
import { read, propsOpcionales, relativa } from "../lib.mjs";

export const name = "undefined-opcional";
export const title = "Props opcionales con `| undefined`";

/**
 * @param {{raiz: string, ficheros: string[]}} ctx
 * @returns {{hallazgos: {regla: string, fichero: string, linea: number, mensaje: string}[]}}
 */
export function detectar(ctx) {
  const findings = [];
  for (const file of ctx.ficheros) {
    if (!/\.(ts|tsx|mts)$/.test(file)) continue;
    const text = read(file);
    for (const p of propsOpcionales(text)) {
      findings.push({
        regla: name,
        fichero: relativa(ctx.raiz, file),
        linea: p.linea,
        mensaje: `prop opcional '${p.prop}' declara '| undefined': sobra (déjalo como '${
          p.tipo.replace(/\s*\|\s*undefined\s*$/, "").trim()
        }')`,
        detalle: p.tipo,
      });
    }
  }
  return { hallazgos: findings };
}
