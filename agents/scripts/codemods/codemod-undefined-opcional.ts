/**
 * Codemod `undefined-opcional`: quita el `| undefined` de las props (y parámetros) opcionales.
 *
 * Una prop opcional `campo?: Tipo` ya significa "puede no venir"; declarar `campo?: Tipo | undefined` sobra.
 * Con `exactOptionalPropertyTypes` desactivado (decisión de 7-dic-2026), el `| undefined` solo abre la puerta a
 * asignar `undefined` explícito sin que el tipo lo diga.
 *
 *   deno task codemod:undefined             → informa (no escribe)
 *   deno task codemod:undefined -- --aplicar → escribe
 *   deno run -A agents/scripts/codemods/codemod-undefined-opcional.mjs --aplicar src tests
 *
 * Usa el mismo escáner que el detector `undefined-opcional` (agents/scripts/auditoria/lib.mjs): solo se toca el
 * `undefined` que es MIEMBRO de la union del tipo opcional (no el de un genérico como `Array<string | undefined>`).
 */
import { listarFicheros, leer, relativa, propsOpcionales, RAIZ } from "../auditoria/lib.ts";
import type { OpcionesBarrer } from "./schemas.ts";

/** Carpetas que se barren por defecto. */
export const CARPETAS = ["src", "tests", "agents"];

/**
 * Quita el `undefined` de la union de un tipo opcional y devuelve el texto nuevo.
 *
 * @param {string} texto texto completo
 * @returns {{texto: string, cambios: number}}
 */
export function aplicar(texto: string): { texto: string; cambios: number } {
  let actual = texto;
  let cambios = 0;
  // un tipo opcional por vuelta (el más interno primero): los rangos se recalculan en cada vuelta
  for (let vuelta = 0; vuelta < 500; vuelta++) {
    const props = propsOpcionales(actual);
    if (props.length === 0) break;
    const p = props.reduce((a, b) => (b.fin - b.inicio < a.fin - a.inicio ? b : a));
    const miembros = p.miembros.filter((mi) => mi.texto.trim() !== "undefined");
    if (miembros.length === p.miembros.length) break; // caso raro: el tipo es solo `undefined`
    const nuevo = miembros.map((mi) => mi.texto.trim()).join(" | ");
    actual = actual.slice(0, p.inicio) + nuevo + actual.slice(p.fin);
    cambios++;
  }
  return { texto: actual, cambios };
}

/**
 * Barre las carpetas y (si `escribir`) guarda los ficheros corregidos.
 *
 * @param {{raiz?: string, carpetas?: string[], escribir?: boolean}} opciones
 */
export function barrer(opciones: OpcionesBarrer = {}) {
  const raiz = opciones.raiz ?? RAIZ;
  const carpetas = opciones.carpetas ?? CARPETAS;
  const escribir = opciones.escribir === true;
  let ficheros = 0;
  let cambios = 0;
  const tocados: { fichero: string; cambios: number }[] = [];
  for (const c of carpetas) {
    for (const ruta of listarFicheros(`${raiz}/${c}`)) {
      if (!/\.(ts|tsx|mts)$/.test(ruta)) continue;
      const texto = leer(ruta);
      const r = aplicar(texto);
      if (r.cambios === 0) continue;
      ficheros++;
      cambios += r.cambios;
      tocados.push({ fichero: relativa(raiz, ruta), cambios: r.cambios });
      if (escribir) Deno.writeTextFileSync(ruta, r.texto);
    }
  }
  return { raiz, carpetas, ficheros, cambios, tocados };
}

/** Punto de entrada de CLI. */
function main() {
  const args = Deno.args;
  const escribir = args.includes("--aplicar");
  const carpetas = args.filter((a) => !a.startsWith("--"));
  const r = barrer({
    escribir,
    carpetas: carpetas.length > 0 ? carpetas : CARPETAS,
  });
  console.log(
    `codemod undefined-opcional: ${r.cambios} props en ${r.ficheros} ficheros (${escribir ? "escrito" : "informe"})`,
  );
  for (const t of r.tocados.slice(0, 40)) console.log(`  ${t.fichero}: ${t.cambios}`);
  if (r.tocados.length > 40) console.log(`  … y ${r.tocados.length - 40} ficheros más`);
}

if (import.meta.main) main();
