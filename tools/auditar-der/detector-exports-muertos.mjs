/**
 * Detector `exports-muertos`: un `export` que nadie importa (ni dentro de DER, ni en los repos consumidores
 * hermanos —muestralo-api y demás—) es código muerto.
 *
 * Se cruzan los `export` declarados con los identificadores que aparecen en código (no en comentarios) en:
 *  - el propio repo DER (todo el repo, incluidas las pruebas),
 *  - los repos consumidores de DER que se autodetectan por su `deno.json`/`package.json`.
 */
import { esComentario, existsFile, exportsDeclarados, leer, listarFicheros, relativa } from "./lib.mjs";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const nombre = "exports-muertos";
export const titulo = "Exports que nadie importa";

/** Extensiones de código que se leen para buscar consumidores. */
const CODIGO = [".ts", ".tsx", ".mts", ".js", ".mjs", ".jsx"];

/** Carpetas que no se leen (documentación, dependencias, builds). */
const OMITIR = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".deno",
  ".serena",
  "vendor",
  "docs",
  "agents",
]);

/** Cache de la foto de identificadores (una por raíz barrida). */
const cache = new Map();

/**
 * Repos consumidores de DER bajo `transversales` (los que lo declaran en su `deno.json` o `package.json`).
 *
 * @param {string} transversales raíz de los repos transversales
 * @returns {{repo: string, dir: string}[]}
 */
export function consumidoresDe(transversales) {
  let entradas = [];
  try {
    entradas = readdirSync(transversales, { withFileTypes: true });
  } catch {
    return [];
  }
  const salida = [];
  for (const e of entradas) {
    if (!e.isDirectory()) continue;
    if (e.name.startsWith("_") || e.name.startsWith(".")) continue;
    const dir = join(transversales, e.name);
    let consume = false;
    const denoJson = join(dir, "deno.json");
    if (existsFile(denoJson) && /Jeff-Aporta\/DER|jeff-aporta\/der/i.test(leer(denoJson))) consume = true;
    const pkg = join(dir, "package.json");
    if (!consume && existsFile(pkg) && /jeff-aporta\/der/i.test(leer(pkg))) consume = true;
    if (consume) salida.push({ repo: e.name, dir });
  }
  return salida;
}

/** Identificadores que aparecen en código (líneas que no son comentarios) de un fichero. */
export function identificadoresDe(texto) {
  const ids = new Set();
  for (const linea of texto.split("\n")) {
    if (esComentario(linea)) continue;
    const re = /[A-Za-z_$][\w$]*/g;
    let m;
    while ((m = re.exec(linea)) !== null) ids.add(m[0]);
  }
  return ids;
}

/** Foto: mapa `identificador -> ficheros (hasta 6) donde aparece`. */
function fotografiar(raiz, extra) {
  const mapa = new Map();
  const meter = (fichero, ids) => {
    for (const id of ids) {
      let lista = mapa.get(id);
      if (!lista) {
        lista = [];
        mapa.set(id, lista);
      }
      if (lista.length < 6) lista.push(fichero);
    }
  };
  for (const f of listarFicheros(raiz, CODIGO)) meter(f, identificadoresDe(leer(f)));
  for (const c of extra) {
    for (const f of listarFicheros(c.dir, CODIGO)) {
      if (OMITIR.has(f.split(/[\\/]/).slice(-2)[0])) continue;
      meter(f, identificadoresDe(leer(f)));
    }
  }
  return mapa;
}

/**
 * @param {{raiz: string, transversales: string}} ctx
 */
export function detectar(ctx) {
  const clave = `${ctx.raiz}|${ctx.transversales}`;
  if (!cache.has(clave)) {
    const consum = consumidoresDe(ctx.transversales);
    cache.set(clave, { foto: fotografiar(ctx.raiz, consum), consumidores: consum.map((c) => c.repo) });
  }
  const foto = cache.get(clave).foto;
  const hallazgos = [];
  const codigo = listarFicheros(ctx.raiz, CODIGO).filter((f) =>
    /(^|[\\/])src[\\/]/.test(f) || /(^|[\\/])index\.ts$/.test(f)
  );
  for (const fichero of codigo) {
    const texto = leer(fichero);
    for (const e of exportsDeclarados(texto)) {
      const donde = foto.get(e.nombre) ?? [];
      const otros = donde.filter((f) => f !== fichero);
      if (otros.length > 0) continue;
      hallazgos.push({
        regla: nombre,
        fichero: relativa(ctx.raiz, fichero),
        linea: e.linea,
        mensaje: `export '${e.nombre}' no lo importa nadie (ni DER ni sus consumidores)`,
        detalle: e.nombre,
      });
    }
  }
  return { hallazgos };
}

/** Nombres de los repos consumidores detectados (para el informe). */
export function consumidoresDetectados(ctx) {
  const clave = `${ctx.raiz}|${ctx.transversales}`;
  const entrada = cache.get(clave);
  return entrada ? entrada.consumidores : [];
}

/** ¿El repositorio `transversales` existe? (para la prueba) */
export function existeTransversales(dir) {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}
