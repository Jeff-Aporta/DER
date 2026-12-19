/**
 * Codemod `estilo`: deja el repo con las dos reglas de estilo del encargo G6.
 *
 * 1. `import-type-propio`: los tipos se importan en su PROPIA línea (`import type { X } from "…"`).
 *    Un import que mezcla `type X` con valores se parte en DOS líneas; un import que sólo
 *    traía tipos pasa a `import type`.
 * 2. `funcion-una-sentencia`: toda función (declarada, flecha o método) cuyo cuerpo es UNA
 *    sola sentencia se escribe COMPLETA en una línea (firma + cuerpo). Si la línea resultante
 *    no cabe en `ANCHO_MAXIMO` (110, el `fmt.lineWidth` del repo), se deja como está.
 *
 * El ARREGLO lo hace el plugin `agents/scripts/lint/estilo.ts` (la fuente única de la verdad): este
 * script lo ejecuta con `deno lint --fix` sobre una config temporal que deja activas SÓLO
 * las dos reglas de estilo, para que ningún otro arreglo del linter toque el código.
 *
 *   deno task codemod:estilo              → informe (no escribe)
 *   deno task codemod:estilo -- --aplicar → escribe
 *   deno run -A agents/scripts/codemods/codemod-estilo.mjs --aplicar src tests
 */
import { listarFicheros, relativa, RAIZ } from "../auditoria/lib.ts";
import {
  ANCHO_MAXIMO,
  NOMBRE_PLUGIN,
  REGLA_FUNCIONES,
  REGLA_IMPORTS,
} from "../lint/estilo.ts";
import type { OpcionesBarrer } from "./schemas.ts";

/** La salida JSON de `deno lint --json`: los diagnósticos (por regla) y los errores. */
type SalidaLint = { diagnostics?: { code?: string | number }[]; errors?: { message?: string }[] };

/** Carpetas que se barren por defecto (el encargo: src, pruebas y scripts). */
export const CARPETAS = ["src", "tests", "agents"];

/** Ficheros que no se tocan (generados: los escribe el build, no el autor). */
const EXCLUIDOS = new Set(["src/02-controllers/public-controllers/core.js"]);

/** Reglas que aplica este codemod. */
export const REGLAS = [REGLA_IMPORTS, REGLA_FUNCIONES];

/**
 * Los ficheros de código que hay que revisar.
 *
 * @param {string} raiz raíz del repo
 * @param {string[]} carpetas carpetas a barrer
 * @returns {string[]} rutas absolutas
 */
export function ficheros(raiz: string, carpetas: string[]): string[] {
  const salida: string[] = [];
  for (const carpeta of carpetas) {
    for (const ruta of listarFicheros(`${raiz}/${carpeta}`)) {
      if (!/\.(ts|tsx|mts|js|mjs|jsx)$/.test(ruta)) continue;
      if (EXCLUIDOS.has(relativa(raiz, ruta))) continue;
      salida.push(ruta);
    }
  }
  return salida;
}

/**
 * Escribe la config temporal que deja activas SÓLO las reglas de estilo.
 *
 * @param {string} raiz raíz del repo
 * @returns {Promise<string>} ruta de la config
 */
async function configTemporal(raiz: string): Promise<string> {
  const dir = await Deno.makeTempDir({ prefix: "deno-estilo-" });
  const ruta = `${dir}/deno.json`;
  const plugin = `${raiz}/agents/scripts/lint/estilo.ts`;
  await Deno.writeTextFile(ruta, JSON.stringify({
    lint: {
      plugins: [plugin],
      rules: { tags: [], include: REGLAS.map((r) => `${NOMBRE_PLUGIN}/${r}`) },
    },
  }, null, 2));
  return ruta;
}

/**
 * Lanza `deno lint` con la config temporal y devuelve los diagnósticos por regla.
 *
 * @param {string} config ruta de la config temporal
 * @param {string[]} rutas ficheros a revisar
 * @returns {Promise<{reglas: Record<string, number>, total: number, errores: string[]}>}
 */
async function diagnosticar(config: string, rutas: string[]): Promise<{ reglas: Record<string, number>; total: number; errores: string[] }> {
  const proceso = new Deno.Command(Deno.execPath(), {
    args: ["lint", "--json", "--config", config, ...rutas],
    stdout: "piped",
    stderr: "piped",
  });
  const salida = await proceso.output();
  const texto = new TextDecoder().decode(salida.stdout);
  let datos: SalidaLint;
  try {
    datos = JSON.parse(texto) as SalidaLint;
  } catch {
    return { reglas: {}, total: 0, errores: [texto.slice(0, 500)] };
  }
  const reglas: Record<string, number> = {};
  for (const d of datos.diagnostics ?? []) {
    // El `code` del diagnóstico es el id completo: `<plugin>/<regla>`.
    const id = String(d.code ?? "");
    reglas[id] = (reglas[id] ?? 0) + 1;
  }
  const errores = (datos.errors ?? []).map((e) => String(e?.message ?? e));
  const total = Object.values(reglas).reduce((a, b) => a + b, 0);
  return { reglas, total, errores };
}

/**
 * Aplica los arreglos: `deno lint --fix` con la config temporal.
 *
 * @param {string} config ruta de la config temporal
 * @param {string[]} rutas ficheros a revisar
 * @returns {Promise<string[]>} errores del linter
 */
async function arreglar(config: string, rutas: string[]): Promise<string[]> {
  const proceso = new Deno.Command(Deno.execPath(), {
    args: ["lint", "--fix", "--config", config, ...rutas],
    stdout: "piped",
    stderr: "piped",
  });
  const salida = await proceso.output();
  const texto = new TextDecoder().decode(salida.stdout) +
    new TextDecoder().decode(salida.stderr);
  const errores: string[] = [];
  for (const linea of texto.split("\n")) {
    if (/error|Error/i.test(linea) && !/^\s*$/.test(linea)) errores.push(linea.trim());
  }
  return errores;
}

/**
 * Barre el repo y (si `escribir`) deja los ficheros arreglados.
 *
 * @param {{raiz?: string, carpetas?: string[], escribir?: boolean}} opciones
 */
export async function barrer(opciones: OpcionesBarrer = {}) {
  const raiz = opciones.raiz ?? RAIZ;
  const carpetas = opciones.carpetas ?? CARPETAS;
  const escribir = opciones.escribir === true;
  const rutas = ficheros(raiz, carpetas);
  const config = await configTemporal(raiz);
  try {
    const antes = await diagnosticar(config, rutas);
    let errores = antes.errores;
    if (escribir) errores = [...errores, ...await arreglar(config, rutas)];
    const despues = await diagnosticar(config, rutas);
    const cuenta = (r: string): number => antes.reglas[`${NOMBRE_PLUGIN}/${r}`] ?? 0;
    const quedan = (r: string): number => despues.reglas[`${NOMBRE_PLUGIN}/${r}`] ?? 0;
    return {
      raiz,
      carpetas,
      ficheros: rutas.length,
      anchoMaximo: ANCHO_MAXIMO,
      importsPartidos: cuenta(REGLA_IMPORTS),
      funcionesCompactadas: cuenta(REGLA_FUNCIONES),
      sinArreglar: quedan(REGLA_IMPORTS) + quedan(REGLA_FUNCIONES),
      errores: [...new Set(errores)],
      escrito: escribir,
    };
  } finally {
    await Deno.remove(config.replace(/\/deno\.json$/, ""), { recursive: true }).catch(() => {});
  }
}

/** Punto de entrada de CLI. */
async function main() {
  const args = Deno.args;
  const escribir = args.includes("--aplicar");
  const carpetas = args.filter((a) => !a.startsWith("--"));
  const r = await barrer({
    escribir,
    carpetas: carpetas.length > 0 ? carpetas : CARPETAS,
  });
  console.log(
    `codemod estilo: ${r.importsPartidos} imports partidos · ${r.funcionesCompactadas} funciones compactadas` +
      ` (en ${r.ficheros} ficheros, ancho máximo ${r.anchoMaximo})` +
      `${r.escrito ? " · escrito" : " · informe"}`,
  );
  if (r.sinArreglar > 0) console.log(`  quedan ${r.sinArreglar} sin arreglar`);
  for (const e of r.errores.slice(0, 10)) console.log(`  ! ${e}`);
}

if (import.meta.main) await main();
