/**
 * Detector `exports-muertos`: un `export` que NADIE importa es código muerto.
 *
 * Regla (la del autor): un export está justificado si algún fichero lo importa.
 *  - si lo importa alguien de FUERA de DER → es API pública: se queda;
 *  - si lo importa otro fichero de DER → hace falta para el import: se queda;
 *  - si no lo importa nadie pero se usa en su propio fichero → pierde la palabra `export`;
 *  - si no lo usa nadie (ni dentro ni fuera) → se borra.
 *
 * Por eso el detector NO cuenta "apariciones del identificador" (eso daba falsos positivos: un
 * `obj.COSA` o un nombre repetido en otro repo no son un consumidor). Cuenta IMPORTS:
 *  - dentro de DER (ficheros del repo, incluidas las pruebas y los labs),
 *  - fuera de DER (los repos consumidores de todo el árbol de repos del equipo: la carpeta que
 *    contiene `transversales`).
 *
 * El árbol de consumidores se localiza con `git worktree list` (el checkout CANÓNICO del repo): así
 * el detector funciona igual desde el checkout y desde un WORKTREE (encargo). El checkout canónico NO
 * cuenta como consumidor de sí mismo (es el mismo DER).
 *
 * El consumo se reconoce por el ORIGEN del import:
 *  - `@Jeff-Aporta/DER...` o una URL de CDN de `Jeff-Aporta/DER` → es DER;
 *  - una ruta relativa que resuelve dentro del repo DER → es DER (interno);
 *  - una ruta relativa que resuelve dentro de otro repo → ese import NO consume DER.
 *
 * Los imports de espacio de nombres (`import * as ns from "..."`) consumen TODA la superficie
 * exportada del módulo (por eso hay que resolver la superficie con los `export *`).
 */
import { esComentario, esDeprecated, exportsDeclarados, leer, listarFicheros, relativa } from "./lib.mjs";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export const nombre = "exports-muertos";
export const titulo = "Exports que nadie importa";

/** Extensiones de código que se leen para buscar consumidores. */
const CODIGO = [".ts", ".tsx", ".mts", ".js", ".mjs", ".jsx"];

/** Carpetas que nunca se recorren al buscar consumidores (trabajo, respaldos, dependencias). */
const NO_RECORRER = new Set(["node_modules", "wt", "WT", "vendor", "dist", "build", "coverage"]);

/** Cache del análisis (una por raíz barrida). */
const cache = new Map();

/**
 * API pública declarada a mano: símbolos que el repo documenta como puerta de entrada para los
 * consumidores (aunque hoy ningun repo los importe todavia). Vive en `api-public.json`, junto al
 * detector, para que la excepción sea visible y auditable (no un nombre suelto en el código).
 *
 * @returns {Map<string, string>} símbolo -> motivo
 */
export function apiPublica() {
  const ruta = new URL("./api-public.json", import.meta.url);
  try {
    const datos = JSON.parse(readFileSync(ruta, "utf8"));
    return new Map(Object.entries(datos));
  } catch {
    return new Map();
  }
}

/** ¿El path es un directorio? */
export function existeDirectorio(dir) {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/**
 * El checkout CANÓNICO del repo (el worktree principal): el resto de worktrees son del MISMO repo y sus
 * imports no son «consumidores». `git worktree list` lo dice (la primera entrada es el principal).
 *
 * @param {string} raiz
 * @returns {string|null}
 */
export function checkoutCanonico(raiz) {
  try {
    const salida = execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    for (const linea of salida.split("\n")) {
      if (linea.startsWith("worktree ")) return linea.slice("worktree ".length).trim();
    }
  } catch {
    // sin git (o sin worktrees): se sigue con la heurística de la carpeta
  }
  return null;
}

/**
 * Raíz del árbol de repos donde viven los consumidores de DER: la carpeta que contiene `transversales`.
 *
 * Desde un WORKTREE (el trabajo de un encargo) el repo vive en una carpeta de trabajo, no en el árbol de
 * repos: por eso se pregunta a git por el checkout canónico, que sí está en él (si no, la carpeta de al lado).
 *
 * @param {string} raiz raíz del repo DER
 * @param {string} [transversales]
 * @returns {string}
 */
export function raizDeConsumidores(raiz, transversales) {
  const canonico = checkoutCanonico(raiz);
  if (canonico && canonico !== raiz) {
    const trans = dirname(canonico);
    if (existeDirectorio(trans)) return dirname(trans);
  }
  if (transversales) return dirname(transversales);
  return dirname(dirname(raiz));
}

/**
 * Ficheros de código de un árbol, saltando carpetas de trabajo, respaldos y dependencias.
 *
 * @param {string} dir
 * @returns {string[]}
 */
export function listarCodigo(dir) {
  const salida = [];
  const visitar = (actual) => {
    let entradas = [];
    try {
      entradas = readdirSync(actual, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entradas) {
      const ruta = join(actual, e.name);
      if (e.isDirectory()) {
        if (e.name.startsWith("_") || e.name.startsWith(".")) continue;
        if (NO_RECORRER.has(e.name)) continue;
        visitar(ruta);
        continue;
      }
      if (!CODIGO.some((x) => e.name.endsWith(x))) continue;
      try {
        if (statSync(ruta).size > 2_000_000) continue;
      } catch {
        continue;
      }
      salida.push(ruta);
    }
  };
  visitar(dir);
  return salida;
}

/**
 * Los imports con nombre de un texto: `import { A, B as C } from "mod"`.
 *
 * @param {string} texto
 * @returns {{modulo: string, importados: string[]}[]}
 */
export function importsDe(texto) {
  const salida = [];
  // La cláusula no puede pasar de un `;` (si no, se traga media Sentencia y se cuelan nombres).
  const re = /(?:^|[\n;])\s*import\s+(?:type\s+)?([^;]*?)\s+from\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(texto)) !== null) {
    const cuerpo = m[1] ?? "";
    const modulo = m[2];
    const llaves = /\{([\s\S]*?)\}/.exec(cuerpo);
    if (!llaves) continue;
    const importados = [];
    for (const parte of llaves[1].split(",")) {
      const limpio = parte.replace(/\/\/.*$/, "").trim();
      if (!limpio) continue;
      const trozos = limpio.split(/\s+as\s+/);
      const nombre = (trozos[0] ?? "").trim().replace(/^type\s+/, "");
      if (nombre) importados.push(nombre);
    }
    if (importados.length > 0) salida.push({ modulo, importados });
  }
  return salida;
}

/**
 * Los imports de espacio de nombres: `import * as ns from "mod"`.
 *
 * @param {string} texto
 * @returns {{modulo: string, alias: string}[]}
 */
export function importsDeNamespace(texto) {
  const salida = [];
  const re = /^import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(texto)) !== null) salida.push({ alias: m[1], modulo: m[2] });
  return salida;
}

/**
 * Los `export { A, B } from "mod"` (reexportaciones: el que exporta es `mod`).
 *
 * @param {string} texto
 * @returns {{modulo: string, nombres: string[]}[]}
 */
export function reexportsDe(texto) {
  const salida = [];
  const re = /^export\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    const nombres = [];
    for (const parte of m[1].split(",")) {
      const limpio = parte.trim();
      if (!limpio) continue;
      const trozos = limpio.split(/\s+as\s+/);
      const nombre = (trozos[0] ?? "").trim().replace(/^type\s+/, "");
      if (nombre) nombres.push(nombre);
    }
    const linea = texto.slice(0, m.index).split("\n").length;
    if (nombres.length > 0) salida.push({ modulo: m[2], nombres, linea });
  }
  return salida;
}

/**
 * Los `export * from "mod"`: la superficie del módulo se propaga.
 *
 * @param {string} texto
 * @returns {string[]}
 */
export function estrellasDe(texto) {
  const salida = [];
  const re = /^export\s*\*\s*from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(texto)) !== null) salida.push(m[1]);
  return salida;
}

/**
 * De dónde viene el import: `interno` (fichero dentro de DER), `externo` (otro repo, pero el
 * módulo apunta a DER) o `nada` (no es DER).
 *
 * @param {string} modulo
 * @param {string} desdeFichero fichero que hace el import
 * @param {string} raiz raíz del repo DER
 * @returns {"interno" | "externo" | "nada"}
 */
export function origenDelImport(modulo, desdeFichero, raiz) {
  if (/Jeff-Aporta\/DER/i.test(modulo)) {
    return desdeFichero.startsWith(raiz) ? "interno" : "externo";
  }
  if (modulo.startsWith(".")) {
    const destino = resolve(dirname(desdeFichero), modulo);
    const rel = relative(raiz, destino);
    const dentro = rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
    if (dentro) return "interno";
    const partes = rel.split(/[\\/]/);
    if (partes.includes("der")) return "externo";
    return "nada";
  }
  return "nada";
}

/**
 * Resuelve un módulo de DER a su fichero: alias `@Jeff-Aporta/DER/...`, URL de CDN o ruta relativa.
 *
 * @param {string} modulo
 * @param {string} desdeFichero
 * @param {string} raiz
 * @returns {string|null}
 */
export function resolverModulo(modulo, desdeFichero, raiz) {
  let destino = null;
  const alias = modulo.match(/@Jeff-Aporta\/DER\/(.*)$/);
  const cdn = modulo.match(/Jeff-Aporta\/DER@[^/]*\/(.*)$/);
  if (alias) destino = join(raiz, alias[1]);
  else if (cdn) destino = join(raiz, cdn[1]);
  else if (modulo.startsWith(".")) destino = resolve(dirname(desdeFichero), modulo);
  if (!destino) return null;
  const rel = relative(raiz, destino);
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  try {
    if (statSync(destino).isDirectory()) return join(destino, "index.ts");
  } catch {
    return null;
  }
  return destino;
}

/**
 * Cuántas veces aparece cada identificador en el código (no en comentarios) de un fichero.
 *
 * @param {string} texto
 * @returns {Map<string, number>}
 */
export function conteoDeIdentificadores(texto) {
  const mapa = new Map();
  for (const linea of texto.split("\n")) {
    if (esComentario(linea)) continue;
    const re = /[A-Za-z_$][\w$]*/g;
    let m;
    while ((m = re.exec(linea)) !== null) {
      const id = m[0];
      mapa.set(id, (mapa.get(id) ?? 0) + 1);
    }
  }
  return mapa;
}

/** Los `export { A, B as C }` (sin `from`): exportan algo local. */
export function exportsLocales(texto) {
  const salida = [];
  const re = /^export\s*(?:type\s*)?\{([^}]*)\}(?!\s*from)/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    for (const parte of m[1].split(",")) {
      const limpio = parte.trim();
      if (!limpio) continue;
      const trozos = limpio.split(/\s+as\s+/);
      const nombre = (trozos[0] ?? "").trim().replace(/^type\s+/, "");
      const linea = texto.slice(0, m.index).split("\n").length;
      if (nombre) salida.push({ clase: "local", nombre, pos: m.index, linea });
    }
  }
  return salida;
}

/**
 * Superficie exportada de cada fichero de DER: lo que declara + lo que reexporta + lo que hereda
 * de los `export *`.
 *
 * @param {string} raiz
 * @param {Map<string, string>} ficheros ruta -> texto
 * @returns {Map<string, Set<string>>}
 */
export function superficiesDe(raiz, ficheros) {
  const directas = new Map();
  const estrellas = new Map();
  for (const [ruta, texto] of ficheros) {
    const propias = new Set();
    for (const e of exportsDeclarados(texto)) propias.add(e.nombre);
    for (const e of exportsLocales(texto)) propias.add(e.nombre);
    for (const r of reexportsDe(texto)) for (const n of r.nombres) propias.add(n);
    directas.set(ruta, propias);
    estrellas.set(ruta, estrellasDe(texto));
  }
  const memo = new Map();
  const calcular = (ruta, pila = new Set()) => {
    if (memo.has(ruta)) return memo.get(ruta);
    if (pila.has(ruta)) return new Set();
    pila.add(ruta);
    const salida = new Set(directas.get(ruta) ?? []);
    for (const mod of estrellas.get(ruta) ?? []) {
      const destino = resolverModulo(mod, ruta, raiz);
      if (!destino) continue;
      for (const n of calcular(destino, pila)) salida.add(n);
    }
    pila.delete(ruta);
    memo.set(ruta, salida);
    return salida;
  };
  for (const ruta of ficheros.keys()) calcular(ruta);
  return memo;
}

/**
 * Los imports que hace la DOCUMENTACIÓN del repo (`docs/` y `agents/`): son el contrato que se
 * copian las apps, así que sus símbolos son API pública aunque hoy ningún repo los importe.
 *
 * @param {string} raiz
 * @returns {Set<string>}
 */
export function importsDeLaDocumentacion(raiz) {
  const salida = new Set();
  for (const f of listarFicheros(raiz, [".md"])) {
    const rel = relativa(raiz, f);
    if (!rel.startsWith("docs/") && !rel.startsWith("agents/")) continue;
    const texto = leer(f);
    for (const imp of importsDe(texto)) {
      if (!/Jeff-Aporta\/DER/i.test(imp.modulo)) continue;
      for (const nombre of imp.importados) salida.add(nombre);
    }
  }
  return salida;
}

/**
 * Exports públicos POR ARQUITECTURA (no por consumo): el `PluginDef` de cada plugin y su
 * `ServerPluginDef` con el push (`Obj.insert`). Los exige el test de arquitectura
 * (`tests/arch/arch.test.ts`): son la superficie de cada plugin, la use quien la use.
 *
 * @param {string} raiz
 * @returns {Set<string>}
 */
export function exportsDeArquitectura(raiz) {
  const salida = new Set();
  const rePlugin = /export\s+const\s+([A-Za-z_$][\w$]*)\s*:\s*PluginDef\s*=\s*\{/g;
  const reServer = /export\s+const\s+([A-Za-z_$][\w$]*Server)\s*:\s*ServerPluginDef\s*=\s*Obj\.insert\(/g;
  for (const f of listarFicheros(raiz, CODIGO)) {
    const texto = leer(f);
    let m;
    while ((m = rePlugin.exec(texto)) !== null) salida.add(m[1]);
    while ((m = reServer.exec(texto)) !== null) salida.add(m[1]);
  }
  return salida;
}

/**
 * Nombres que alguien importa (o reexporta) de DER: `internos` y `externos`.
 *
 * @param {string} raiz raíz del repo DER
 * @param {string} raizVPS raíz del árbol de trabajo (donde viven los consumidores)
 * @returns {{internos: Set<string>, externos: Set<string>, etiquetas: string[]}}
 */
export function mapaDeImports(raiz, raizVPS) {
  const internos = new Set();
  const externos = new Set();
  const etiquetas = new Set();
  const ficheros = new Map();
  for (const f of listarFicheros(raiz, CODIGO)) ficheros.set(f, leer(f));
  const superficies = superficiesDe(raiz, ficheros);

  const barrer = (fichero) => {
    const dentroDeDer = fichero.startsWith(raiz + "/") || fichero.startsWith(raiz + "\\");
    const texto = leer(fichero);
    for (const imp of importsDe(texto)) {
      const origen = origenDelImport(imp.modulo, fichero, raiz);
      if (origen === "nada") continue;
      for (const nombre of imp.importados) {
        if (origen === "interno") internos.add(nombre);
        else {
          externos.add(nombre);
          etiquetas.add(etiquetaDeRepo(fichero, raizVPS));
        }
      }
    }
    for (const ns of importsDeNamespace(texto)) {
      const destino = resolverModulo(ns.modulo, fichero, raiz);
      if (!destino) continue;
      const superficie = superficies.get(destino);
      if (!superficie) continue;
      for (const nombre of superficie) {
        if (dentroDeDer) internos.add(nombre);
        else {
          externos.add(nombre);
          etiquetas.add(etiquetaDeRepo(fichero, raizVPS));
        }
      }
    }
    if (dentroDeDer) return;
    for (const re of reexportsDe(texto)) {
      if (origenDelImport(re.modulo, fichero, raiz) === "nada") continue;
      for (const nombre of re.nombres) {
        externos.add(nombre);
        etiquetas.add(etiquetaDeRepo(fichero, raizVPS));
      }
    }
  };

  for (const f of listarFicheros(raiz, CODIGO)) barrer(f);
  if (raizVPS && existeDirectorio(raizVPS)) {
    // El checkout canónico del repo NO es un consumidor de sí mismo (es el mismo DER).
    const canonico = checkoutCanonico(raiz);
    for (const f of listarCodigo(raizVPS)) {
      if (f.startsWith(raiz + "/") || f.startsWith(raiz + "\\")) continue;
      if (canonico && (f === canonico || f.startsWith(canonico + "/") || f.startsWith(canonico + "\\"))) continue;
      barrer(f);
    }
  }
  return { internos, externos, etiquetas: [...etiquetas].sort() };
}

/**
 * Nombre del repo al que pertenece un fichero (para el informe: qué repos consumen DER).
 *
 * @param {string} fichero
 * @param {string} raizVPS
 * @returns {string}
 */
export function etiquetaDeRepo(fichero, raizVPS) {
  const rel = relative(raizVPS, fichero);
  const partes = rel.split(/[\\/]/).filter((p) => p && p !== "..");
  return partes.slice(0, 2).join("/");
}

/**
 * @param {{raiz: string, transversales?: string, raizVPS?: string}} ctx
 */
export function detectar(ctx) {
  const raiz = ctx.raiz;
  const raizVPS = ctx.raizVPS ?? raizDeConsumidores(raiz, ctx.transversales);
  const clave = `${raiz}|${raizVPS}`;
  if (!cache.has(clave)) {
    cache.set(clave, mapaDeImports(raiz, raizVPS));
  }
  const imports = cache.get(clave);
  const permitidos = apiPublica();
  const usados = new Set([
    ...imports.internos,
    ...imports.externos,
    ...permitidos.keys(),
    ...exportsDeArquitectura(raiz),
    ...importsDeLaDocumentacion(raiz),
  ]);
  const hallazgos = [];
  const codigo = listarFicheros(raiz, CODIGO).filter((f) =>
    /(^|[\\/])src[\\/]/.test(f) || /(^|[\\/])index\.ts$/.test(f) || /(^|[\\/])labs[\\/]/.test(f)
  );
  for (const fichero of codigo) {
    const texto = leer(fichero);
    const conteo = conteoDeIdentificadores(texto);
    const declarados = [...exportsDeclarados(texto), ...exportsLocales(texto)];
    for (const e of declarados) {
      const nombre = e.nombre;
      if (usados.has(nombre)) continue;
      // un alias `@deprecated` es compatibilidad para los consumidores de fuera: no es código muerto
      if (esDeprecated(texto, e.pos)) continue;
      // ¿Se usa dentro de su propio fichero (además de la declaración)? → solo pierde el `export`.
      const usos = (conteo.get(nombre) ?? 0) - 1;
      const uso = usos > 0 ? "propio" : "ninguno";
      hallazgos.push({
        regla: nombre,
        fichero: relativa(raiz, fichero),
        linea: e.linea,
        mensaje: uso === "propio"
          ? `export '${nombre}' no lo importa nadie: solo se usa aquí, pierde el 'export'`
          : `export '${nombre}' no lo usa nadie (ni DER ni sus consumidores): se borra`,
        detalle: nombre,
        uso,
      });
    }
  }
  // Los barrels: un `export { X } from "..."` cuyo nombre no importa nadie también es un export muerto.
  for (const fichero of codigo) {
    const texto = leer(fichero);
    for (const r of reexportsDe(texto)) {
      for (const nombre of r.nombres) {
        if (usados.has(nombre)) continue;
        hallazgos.push({
          regla: nombre,
          fichero: relativa(raiz, fichero),
          linea: r.linea,
          mensaje: `reexport '${nombre}' no lo importa nadie: se quita del barrel`,
          detalle: nombre,
          uso: "reexport",
        });
      }
    }
  }
  return { hallazgos };
}

/** Nombres de los repos consumidores detectados (para el informe). */
export function consumidoresDetectados(ctx) {
  const raizVPS = ctx.raizVPS ?? raizDeConsumidores(ctx.raiz, ctx.transversales);
  const clave = `${ctx.raiz}|${raizVPS}`;
  const entrada = cache.get(clave);
  return entrada ? entrada.etiquetas : [];
}

/** ¿El repositorio `transversales` existe? (para la prueba) */
export function existeTransversales(dir) { return existeDirectorio(dir); }
