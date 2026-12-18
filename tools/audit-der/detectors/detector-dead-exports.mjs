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
import { esComentario, esDeprecated, exportsDeclarados, read, listFiles, relativa } from "../lib.mjs";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export const nombre = "exports-muertos";
export const title = "Exports que nadie importa";

/** Extensiones de código que se leen para buscar consumidores. */
const CODE = [".ts", ".tsx", ".mts", ".js", ".mjs", ".jsx"];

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
export function apiPublic() {
  const route = new URL("../api-public.json", import.meta.url);
  try {
    const data = JSON.parse(readFileSync(route, "utf8"));
    return new Map(Object.entries(data));
  } catch {
    return new Map();
  }
}

/** ¿El path es un directorio? */
export function existsDirectorio(dir) {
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
export function checkoutCanonical(root) {
  try {
    const salida = execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    for (const line of salida.split("\n")) {
      if (line.startsWith("worktree ")) return line.slice("worktree ".length).trim();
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
export function rootOfConsumidores(root, transversales) {
  const canonical = checkoutCanonical(root);
  if (canonical && canonical !== root) {
    const trans = dirname(canonical);
    if (existsDirectorio(trans)) return dirname(trans);
  }
  if (transversales) return dirname(transversales);
  return dirname(dirname(root));
}

/**
 * Ficheros de código de un árbol, saltando carpetas de trabajo, respaldos y dependencias.
 *
 * @param {string} dir
 * @returns {string[]}
 */
export function listCode(dir) {
  const salida = [];
  const visitar = (actual) => {
    let entradas = [];
    try {
      entradas = readdirSync(actual, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entradas) {
      const route = join(actual, e.name);
      if (e.isDirectory()) {
        if (e.name.startsWith("_") || e.name.startsWith(".")) continue;
        if (NO_RECORRER.has(e.name)) continue;
        visitar(route);
        continue;
      }
      if (!CODE.some((x) => e.name.endsWith(x))) continue;
      try {
        if (statSync(route).size > 2_000_000) continue;
      } catch {
        continue;
      }
      salida.push(route);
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
export function importsOf(text) {
  const salida = [];
  // La cláusula no puede pasar de un `;` (si no, se traga media Sentencia y se cuelan nombres).
  const re = /(?:^|[\n;])\s*import\s+(?:type\s+)?([^;]*?)\s+from\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const body = m[1] ?? "";
    const module = m[2];
    const keys = /\{([\s\S]*?)\}/.exec(body);
    if (!keys) continue;
    const importados = [];
    for (const part of keys[1].split(",")) {
      const clean = part.replace(/\/\/.*$/, "").trim();
      if (!clean) continue;
      const trozos = clean.split(/\s+as\s+/);
      const nombre = (trozos[0] ?? "").trim().replace(/^type\s+/, "");
      if (nombre) importados.push(nombre);
    }
    if (importados.length > 0) salida.push({ modulo: module, importados });
  }
  return salida;
}

/**
 * Los imports de espacio de nombres: `import * as ns from "mod"`.
 *
 * @param {string} texto
 * @returns {{modulo: string, alias: string}[]}
 */
export function importsOfNamespace(text) {
  const salida = [];
  const re = /^import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(text)) !== null) salida.push({ alias: m[1], modulo: m[2] });
  return salida;
}

/**
 * Los `export { A, B } from "mod"` (reexportaciones: el que exporta es `mod`).
 *
 * @param {string} texto
 * @returns {{modulo: string, nombres: string[]}[]}
 */
export function reexportsOf(text) {
  const salida = [];
  const re = /^export\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    const names = [];
    for (const part of m[1].split(",")) {
      const clean = part.trim();
      if (!clean) continue;
      const trozos = clean.split(/\s+as\s+/);
      const nombre = (trozos[0] ?? "").trim().replace(/^type\s+/, "");
      if (nombre) names.push(nombre);
    }
    const line = text.slice(0, m.index).split("\n").length;
    if (names.length > 0) salida.push({ modulo: m[2], nombres: names, linea: line });
  }
  return salida;
}

/**
 * Los `export * from "mod"`: la superficie del módulo se propaga.
 *
 * @param {string} texto
 * @returns {string[]}
 */
export function estrellasOf(text) {
  const salida = [];
  const re = /^export\s*\*\s*from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(text)) !== null) salida.push(m[1]);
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
export function originOfImport(module, desdeFile, root) {
  if (/Jeff-Aporta\/DER/i.test(module)) {
    return desdeFile.startsWith(root) ? "interno" : "externo";
  }
  if (module.startsWith(".")) {
    const target = resolve(dirname(desdeFile), module);
    const rel = relative(root, target);
    const dentro = rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
    if (dentro) return "interno";
    const parts = rel.split(/[\\/]/);
    if (parts.includes("der")) return "externo";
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
export function resolveModule(module, desdeFile, root) {
  let target = null;
  const alias = module.match(/@Jeff-Aporta\/DER\/(.*)$/);
  const cdn = module.match(/Jeff-Aporta\/DER@[^/]*\/(.*)$/);
  if (alias) target = join(root, alias[1]);
  else if (cdn) target = join(root, cdn[1]);
  else if (module.startsWith(".")) target = resolve(dirname(desdeFile), module);
  if (!target) return null;
  const rel = relative(root, target);
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  try {
    if (statSync(target).isDirectory()) return join(target, "index.ts");
  } catch {
    return null;
  }
  return target;
}

/**
 * Cuántas veces aparece cada identificador en el código (no en comentarios) de un fichero.
 *
 * @param {string} texto
 * @returns {Map<string, number>}
 */
export function conteoOfIdentificadores(text) {
  const map = new Map();
  for (const line of text.split("\n")) {
    if (esComentario(line)) continue;
    const re = /[A-Za-z_$][\w$]*/g;
    let m;
    while ((m = re.exec(line)) !== null) {
      const id = m[0];
      map.set(id, (map.get(id) ?? 0) + 1);
    }
  }
  return map;
}

/** Los `export { A, B as C }` (sin `from`): exportan algo local. */
export function exportsLocales(text) {
  const salida = [];
  const re = /^export\s*(?:type\s*)?\{([^}]*)\}(?!\s*from)/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    for (const part of m[1].split(",")) {
      const clean = part.trim();
      if (!clean) continue;
      const trozos = clean.split(/\s+as\s+/);
      const nombre = (trozos[0] ?? "").trim().replace(/^type\s+/, "");
      const line = text.slice(0, m.index).split("\n").length;
      if (nombre) salida.push({ clase: "local", nombre, pos: m.index, linea: line });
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
export function superficiesOf(root, files) {
  const directas = new Map();
  const estrellas = new Map();
  for (const [ruta, text] of files) {
    const propias = new Set();
    for (const e of exportsDeclarados(text)) propias.add(e.nombre);
    for (const e of exportsLocales(text)) propias.add(e.nombre);
    for (const r of reexportsOf(text)) for (const n of r.nombres) propias.add(n);
    directas.set(ruta, propias);
    estrellas.set(ruta, estrellasOf(text));
  }
  const memo = new Map();
  const calcular = (ruta, pila = new Set()) => {
    if (memo.has(ruta)) return memo.get(ruta);
    if (pila.has(ruta)) return new Set();
    pila.add(ruta);
    const salida = new Set(directas.get(ruta) ?? []);
    for (const mod of estrellas.get(ruta) ?? []) {
      const target = resolveModule(mod, ruta, root);
      if (!target) continue;
      for (const n of calcular(target, pila)) salida.add(n);
    }
    pila.delete(ruta);
    memo.set(ruta, salida);
    return salida;
  };
  for (const ruta of files.keys()) calcular(ruta);
  return memo;
}

/**
 * Los imports que hace la DOCUMENTACIÓN del repo (`docs/` y `agents/`): son el contrato que se
 * copian las apps, así que sus símbolos son API pública aunque hoy ningún repo los importe.
 *
 * @param {string} raiz
 * @returns {Set<string>}
 */
export function importsOfLaDocumentacion(root) {
  const salida = new Set();
  for (const f of listFiles(root, [".md"])) {
    const rel = relativa(root, f);
    if (!rel.startsWith("docs/") && !rel.startsWith("agents/")) continue;
    const text = read(f);
    for (const imp of importsOf(text)) {
      if (!/Jeff-Aporta\/DER/i.test(imp.modulo)) continue;
      for (const nombre of imp.importados) salida.add(nombre);
    }
  }
  return salida;
}

/**
 * Exports públicos POR ARQUITECTURA (no por consumo): el `PluginDef` de cada plugin y su
 * `ServerPluginDef` con el push (`Obj.insert`). Los exige el test de arquitectura
 * (`tests/arch/structure/arch.test.ts`): son la superficie de cada plugin, la use quien la use.
 *
 * @param {string} raiz
 * @returns {Set<string>}
 */
export function exportsOfArquitectura(root) {
  const salida = new Set();
  const rePlugin = /export\s+const\s+([A-Za-z_$][\w$]*)\s*:\s*PluginDef\s*=\s*\{/g;
  const reServer = /export\s+const\s+([A-Za-z_$][\w$]*Server)\s*:\s*ServerPluginDef\s*=\s*Obj\.insert\(/g;
  for (const f of listFiles(root, CODE)) {
    const text = read(f);
    let m;
    while ((m = rePlugin.exec(text)) !== null) salida.add(m[1]);
    while ((m = reServer.exec(text)) !== null) salida.add(m[1]);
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
export function mapOfImports(root, rootVPS) {
  const internos = new Set();
  const externos = new Set();
  const labels = new Set();
  const files = new Map();
  for (const f of listFiles(root, CODE)) files.set(f, read(f));
  const superficies = superficiesOf(root, files);

  const barrer = (file) => {
    const dentroOfDer = file.startsWith(root + "/") || file.startsWith(root + "\\");
    const text = read(file);
    for (const imp of importsOf(text)) {
      const origin = originOfImport(imp.modulo, file, root);
      if (origin === "nada") continue;
      for (const nombre of imp.importados) {
        if (origin === "interno") internos.add(nombre);
        else {
          externos.add(nombre);
          labels.add(labelOfRepo(file, rootVPS));
        }
      }
    }
    for (const ns of importsOfNamespace(text)) {
      const target = resolveModule(ns.modulo, file, root);
      if (!target) continue;
      const superficie = superficies.get(target);
      if (!superficie) continue;
      for (const nombre of superficie) {
        if (dentroOfDer) internos.add(nombre);
        else {
          externos.add(nombre);
          labels.add(labelOfRepo(file, rootVPS));
        }
      }
    }
    if (dentroOfDer) return;
    for (const re of reexportsOf(text)) {
      if (originOfImport(re.modulo, file, root) === "nada") continue;
      for (const nombre of re.nombres) {
        externos.add(nombre);
        labels.add(labelOfRepo(file, rootVPS));
      }
    }
  };

  for (const f of listFiles(root, CODE)) barrer(f);
  if (rootVPS && existsDirectorio(rootVPS)) {
    // El checkout canónico del repo NO es un consumidor de sí mismo (es el mismo DER).
    const canonical = checkoutCanonical(root);
    for (const f of listCode(rootVPS)) {
      if (f.startsWith(root + "/") || f.startsWith(root + "\\")) continue;
      if (canonical && (f === canonical || f.startsWith(canonical + "/") || f.startsWith(canonical + "\\"))) continue;
      barrer(f);
    }
  }
  return { internos, externos, etiquetas: [...labels].sort() };
}

/**
 * Nombre del repo al que pertenece un fichero (para el informe: qué repos consumen DER).
 *
 * @param {string} fichero
 * @param {string} raizVPS
 * @returns {string}
 */
export function labelOfRepo(file, rootVPS) {
  const rel = relative(rootVPS, file);
  const parts = rel.split(/[\\/]/).filter((p) => p && p !== "..");
  return parts.slice(0, 2).join("/");
}

/**
 * @param {{raiz: string, transversales?: string, raizVPS?: string}} ctx
 */
export function detectar(ctx) {
  const root = ctx.raiz;
  const rootVPS = ctx.raizVPS ?? rootOfConsumidores(root, ctx.transversales);
  const key = `${root}|${rootVPS}`;
  if (!cache.has(key)) {
    cache.set(key, mapOfImports(root, rootVPS));
  }
  const imports = cache.get(key);
  const permitidos = apiPublic();
  const usados = new Set([
    ...imports.internos,
    ...imports.externos,
    ...permitidos.keys(),
    ...exportsOfArquitectura(root),
    ...importsOfLaDocumentacion(root),
  ]);
  const findings = [];
  const code = listFiles(root, CODE).filter((f) =>
    /(^|[\\/])src[\\/]/.test(f) || /(^|[\\/])index\.ts$/.test(f) || /(^|[\\/])labs[\\/]/.test(f)
  );
  for (const fichero of code) {
    const texto = read(fichero);
    const conteo = conteoOfIdentificadores(texto);
    const declarados = [...exportsDeclarados(texto), ...exportsLocales(texto)];
    for (const e of declarados) {
      const nombre = e.nombre;
      if (usados.has(nombre)) continue;
      // un alias `@deprecated` es compatibilidad para los consumidores de fuera: no es código muerto
      if (esDeprecated(texto, e.pos)) continue;
      // ¿Se usa dentro de su propio fichero (además de la declaración)? → solo pierde el `export`.
      const usos = (conteo.get(nombre) ?? 0) - 1;
      const uso = usos > 0 ? "propio" : "ninguno";
      findings.push({
        regla: nombre,
        fichero: relativa(root, fichero),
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
  for (const fichero of code) {
    const texto = read(fichero);
    for (const r of reexportsOf(texto)) {
      for (const nombre of r.nombres) {
        if (usados.has(nombre)) continue;
        findings.push({
          regla: nombre,
          fichero: relativa(root, fichero),
          linea: r.linea,
          mensaje: `reexport '${nombre}' no lo importa nadie: se quita del barrel`,
          detalle: nombre,
          uso: "reexport",
        });
      }
    }
  }
  return { hallazgos: findings };
}

/** Nombres de los repos consumidores detectados (para el informe). */
export function consumidoresDetectados(ctx) {
  const rootVPS = ctx.raizVPS ?? rootOfConsumidores(ctx.raiz, ctx.transversales);
  const key = `${ctx.raiz}|${rootVPS}`;
  const input = cache.get(key);
  return input ? input.etiquetas : [];
}

/** ¿El repositorio `transversales` existe? (para la prueba) */
export function existsTransversales(dir) { return existsDirectorio(dir); }
