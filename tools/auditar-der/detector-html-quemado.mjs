/**
 * Detector `html-quemado`: en DER no hay HTML quemado. `server.ts` (de cualquier plugin) no puede traer `<!DOCTYPE` ni `<html`.
 */
import { leer, lineaDe, listarFicheros, relativa } from "./lib.mjs";
import { join } from "node:path";

export const nombre = "html-quemado";
export const titulo = "HTML quemado en `server.ts`";

/**
 * @param {{raiz: string}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  const ficheros = listarFicheros(join(ctx.raiz, "src")).filter((f) => /(^|[\\/])server\.ts$/.test(f));
  for (const fichero of ficheros) {
    const texto = leer(fichero);
    const re = /<!DOCTYPE|<html[\s>]/gi;
    let m;
    while ((m = re.exec(texto)) !== null) {
      hallazgos.push({
        regla: nombre,
        fichero: relativa(ctx.raiz, fichero),
        linea: lineaDe(texto, m.index),
        mensaje: `HTML quemado ('${m[0].trim()}') en un server.ts: en DER no se escribe HTML`,
        detalle: m[0].trim(),
      });
    }
  }
  return { hallazgos };
}
