#!/usr/bin/env node
/**
 * Chequeo de las REGLAS DE FORMATO del autor (11-dic-2026), las tres primeras, obligatorias
 * para TODO el código del ecosistema (`ts`, `js`, `mjs`):
 *
 *   1. `una-sentencia-por-linea` — una línea, una sentencia (la más importante).
 *   2. `un-type-por-linea` — un type por línea: cada declaración de tipo en su propia línea
 *      (y un type no se reparte en varias líneas).
 *   3. `type-en-vez-de-interface` — `type`, nunca `interface`.
 *
 * Fuente de las reglas: `ESTANDARES-FORMATO.md` (repo `dsh-agentes`). Sin dependencias: solo Node.
 *
 * Uso:
 *   node agents/scripts/formato/check-formato.mjs --repo .
 *   node agents/scripts/formato/check-formato.mjs --raiz /root/work
 *   node agents/scripts/formato/check-formato.mjs --repo . --json
 *
 * Salida: 0 si no hay violaciones; 1 si hay alguna. Cada violación se reporta como
 * `archivo:línea` (con la regla y el detalle).
 *
 * Como librería (lo usan las pruebas del repo):
 *   import { analizarRepo, analizarArchivo } from "./agents/scripts/formato/check-formato.mjs";
 */

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ES_MODULO = !process.argv[1] || fileURLToPath(import.meta.url) !== process.argv[1];

/** Carpetas que no se barren: código ajeno (vendor, node_modules, artefactos). */
const SALTAR = new Set([
  'node_modules', '.git', 'dist', 'vendor', 'build', 'coverage', '.deno', '.tmp',
  '_cuarentena-2026-12-05', 'WT', '_apartados', 'out', '.cache',
]);

/** Extensiones que se barren. */
const EXTENSIONES = new Set(['.ts', '.tsx', '.mts', '.js', '.mjs', '.cjs']);

/**
 * Un artefacto GENERADO no es código del autor: son los bundles que construye el repo
 * (`deno task navegador:bundle`, `deno task public-controllers:core`), minificados y con
 * una cabecera con la marca `der=`. No se barren (igual que `dist/`).
 */
const RE_GENERADO = /^\/\*\s*der=/;

/** Caracteres tras los que SÍ puede empezar un literal de expresión regular. */
const REGEX_PERMITIDA_ANTES = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '^', '~', '>', '<', '`',
]);

/** Palabras tras las que SÍ puede empezar un literal de expresión regular. */
const PALABRAS_ANTES_DE_REGEX = new Set([
  'return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'instanceof', 'else', 'do', 'await', 'yield', 'throw',
]);

/**
 * Un marco del enmascarado: en qué contexto está el cursor.
 *
 * @typedef {{tipo: 'codigo'|'interp'|'cadena'|'plantilla'|'regex'|'bloque', cierre?: string, llaves: number, clase: boolean, base?: number}} Marco
 */

/**
 * El estado del enmascarado entre líneas (un comentario de bloque, una plantilla o un regex
 * pueden cruzar líneas).
 *
 * @typedef {{pila: Marco[], llaves: ('bloque'|'objeto')[], nuevas: ('bloque'|'objeto')[]}} Estado
 */

/** @returns {Estado} */
function estadoInicial() {
  return { pila: [{ tipo: 'codigo', llaves: 0, clase: false }], llaves: [], nuevas: [] };
}


/** Palabras tras las que la llave abre un BLOQUE (y no un literal de objeto). */
const PALABRAS_BLOQUE = new Set(['else', 'try', 'catch', 'finally', 'do', 'return']);

/**
 * ¿La llave abre un literal de objeto (un type, un objeto) o un bloque de código?
 *
 * @param {string[]} out - La línea enmascarada hasta aquí.
 * @param {number} i - La posición de la llave.
 * @param {string} ultimoChar - El último carácter de código.
 * @param {string} ultimaPalabra - La última palabra de código.
 * @returns {boolean} true si es un literal de objeto.
 */
function tipoDeLlave(out, i, ultimoChar, ultimaPalabra) {
  // `=> {` es el cuerpo de una función: es un bloque
  const dos = (out[i - 1] ?? '') + (out[i - 2] ?? '');
  if (dos.endsWith('=>')) return false;
  // `) {`, `try {`, `catch {`…: un bloque
  if (ultimoChar === ')') return false;
  if (PALABRAS_BLOQUE.has(ultimaPalabra) && ultimaPalabra !== 'return') return false;
  // `type X = {`, `interface X {`: el cuerpo de un type NO es un bloque de sentencias
  const antes = out.slice(0, i).join('');
  if (/(?:^|[;}]|\s)(?:export\s+)?(?:declare\s+)?(?:type|interface)\s+[A-Za-z_$][\w$]*\s*(?:=\s*)?$/.test(antes)) return true;
  return true;
}

/**
 * Enmascara una línea: lo que NO es código (comentarios, cadenas, plantillas, regex) se
 * sustituye por espacios, para que los detectores no se-tripen con un `;` dentro de un texto.
 *
 * @param {string} linea - La línea original.
 * @param {Estado} estado - El estado que viene de la línea anterior (se muta).
 * @returns {string} La línea enmascarada (MISMA longitud que la original).
 */
export function enmascararLinea(linea, estado) {
  const out = new Array(linea.length).fill(' ');
  /** @type {string} */
  let ultimoChar = '';
  /** @type {string} */
  let ultimaPalabra = '';
  let i = 0;

  /** El marco de arriba de la pila. */
  const marco = () => estado.pila[estado.pila.length - 1];

  /** remembers the last significant char/word of the CODE (not of a string). */
  const apoda = (/** @type {string} */ c) => {
    if (/[A-Za-z0-9_$]/.test(c)) {
      ultimaPalabra += c;
      ultimoChar = c;
    } else if (c !== ' ' && c !== '\t') {
      // un espacio NO rompe la palabra: `catch {` sigue siendo `catch`
      ultimaPalabra = '';
      ultimoChar = c;
    }
  };

  while (i < linea.length) {
    const m = marco();
    const c = linea[i];
    const s = linea[i + 1];

    // --- comentario de línea: el resto de la línea es comentario -------------------------
    if (m.tipo === 'codigo' || m.tipo === 'interp') {
      if (c === '/' && s === '/') {
        for (let k = i; k < linea.length; k++) out[k] = ' ';
        break;
      }
      // --- comentario de bloque ---------------------------------------------------------
      if (c === '/' && s === '*') {
        out[i] = ' ';
        out[i + 1] = ' ';
        estado.pila.push({ tipo: 'bloque', llaves: 0, clase: false });
        i += 2;
        continue;
      }
      // --- cadenas ----------------------------------------------------------------------
      if (c === '"' || c === "'") {
        out[i] = ' ';
        estado.pila.push({ tipo: 'cadena', cierre: c, llaves: 0, clase: false });
        i++;
        continue;
      }
      // --- plantillas (con `${ … }` anidado) ---------------------------------------------
      if (c === '`') {
        out[i] = ' ';
        estado.pila.push({ tipo: 'plantilla', llaves: 0, clase: false });
        i++;
        continue;
      }
      // --- expresión regular o división -------------------------------------------------
      if (c === '/') {
        const esRegex = ultimoChar === '' || REGEX_PERMITIDA_ANTES.has(ultimoChar) ||
          PALABRAS_ANTES_DE_REGEX.has(ultimaPalabra);
        if (esRegex) {
          out[i] = ' ';
          estado.pila.push({ tipo: 'regex', llaves: 0, clase: false });
          i++;
          continue;
        }
        out[i] = '/';
        apoda(c);
        i++;
        continue;
      }
      // --- la interpolación se cierra con `}` ---------------------------------------------
      if (m.tipo === 'interp' && c === '}' && m.llaves === 0) {
        out[i] = ' ';
        estado.llaves.length = m.base ?? estado.llaves.length;
        estado.pila.pop();
        i++;
        continue;
      }
      // --- llaves: se distinguen bloque y objeto literal --------------------------------
      if (c === '{') {
        m.llaves++;
        const tipo = tipoDeLlave(out, i, ultimoChar, ultimaPalabra) ? 'objeto' : 'bloque';
        estado.llaves.push(tipo);
        estado.nuevas.push(tipo);
        out[i] = '{';
        apoda(c);
        i++;
        continue;
      }
      if (c === '}') {
        if (m.llaves > 0) m.llaves--;
        estado.llaves.pop();
        out[i] = '}';
        apoda(c);
        i++;
        continue;
      }
      // --- identificadores ---------------------------------------------------------------
      if (/[A-Za-z0-9_$]/.test(c)) {
        let j = i;
        while (j < linea.length && /[A-Za-z0-9_$]/.test(linea[j])) j++;
        out[i] = linea[i];
        apoda(linea[i]);
        i++;
        continue;
      }
      // --- resto -------------------------------------------------------------------------
      out[i] = c;
      apoda(c);
      i++;
      continue;
    }

    // --- comentario de bloque -------------------------------------------------------------
    if (m.tipo === 'bloque') {
      if (c === '*' && s === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        estado.pila.pop();
        i += 2;
        continue;
      }
      out[i] = ' ';
      i++;
      continue;
    }

    // --- cadena ---------------------------------------------------------------------------
    if (m.tipo === 'cadena') {
      if (c === '\\') {
        out[i] = ' ';
        if (i + 1 < linea.length) out[i + 1] = ' ';
        i += 2;
        continue;
      }
      if (c === m.cierre) {
        out[i] = ' ';
        estado.pila.pop();
        i++;
        continue;
      }
      out[i] = ' ';
      i++;
      continue;
    }

    // --- plantilla ------------------------------------------------------------------------
    if (m.tipo === 'plantilla') {
      if (c === '\\') {
        out[i] = ' ';
        if (i + 1 < linea.length) out[i + 1] = ' ';
        i += 2;
        continue;
      }
      if (c === '$' && s === '{') {
        out[i] = ' ';
        out[i + 1] = ' ';
        estado.pila.push({ tipo: 'interp', llaves: 0, clase: false, base: estado.llaves.length });
        i += 2;
        continue;
      }
      if (c === '`') {
        out[i] = ' ';
        estado.pila.pop();
        i++;
        continue;
      }
      out[i] = ' ';
      i++;
      continue;
    }

    // --- interpolación dentro de una plantilla ---------------------------------------------
    if (m.tipo === 'interp') {
      // ya se ha tratado arriba (el marco 'interp' se gestiona en el bloque de código)
      out[i] = ' ';
      i++;
      continue;
    }

    // --- expresión regular -----------------------------------------------------------------
    if (m.tipo === 'regex') {
      if (c === '\\') {
        out[i] = ' ';
        if (i + 1 < linea.length) out[i + 1] = ' ';
        i += 2;
        continue;
      }
      if (c === '[') {
        out[i] = ' ';
        m.clase = true;
        i++;
        continue;
      }
      if (c === ']') {
        out[i] = ' ';
        m.clase = false;
        i++;
        continue;
      }
      if (c === '/' && !m.clase) {
        out[i] = ' ';
        estado.pila.pop();
        i++;
        // las banderas (`g`, `i`, `m`, `u`, `s`, `y`) vuelven a ser código
        while (i < linea.length && /[gimsuy]/.test(linea[i])) {
          out[i] = linea[i];
          apoda(linea[i]);
          i++;
        }
        continue;
      }
      out[i] = ' ';
      i++;
      continue;
    }
  }

  // Al final de la línea solo siguen abiertos los comentarios de bloque, las plantillas
  // (y sus interpolaciones) y las cadenas: una cadena o un regex no cruzan líneas.
  while (estado.pila.length > 1) {
    const m = marco();
    if (m.tipo === 'cadena' || m.tipo === 'regex') estado.pila.pop();
    else break;
  }

  return out.join('');
}

/**
 * Enmascara un fichero entero (o un bloque de líneas).
 *
 * @param {string[]} lineas
 * @returns {string[]} Las líneas enmascaradas (misma longitud, una a una).
 */
export function enmascararLineas(lineas) {
  const estado = estadoInicial();
  return lineas.map((l) => enmascararLinea(l, estado));
}

/**
 * Enmascara un fichero y devuelve, además, el tipo de cada llave que se abre en cada línea
 * (`bloque` u `objeto`): un `;` dentro de un objeto literal NO es una sentencia.
 *
 * @param {string[]} lineas
 * @returns {{codigo: string[], llaves: ('bloque'|'objeto')[][]}}
 */
export function enmascararLineasDetalle(lineas) {
  const estado = estadoInicial();
  /** @type {string[]} */
  const codigo = [];
  /** @type {('bloque'|'objeto')[][]} */
  const llaves = [];
  for (const l of lineas) {
    estado.nuevas = [];
    codigo.push(enmascararLinea(l, estado));
    llaves.push(estado.nuevas);
  }
  return { codigo, llaves };
}

/**
 * Una declaración de tipo: `type X = …` o `interface X …` (con `export`/`declare` opcionales).
 * Un `type` dentro de un `import { type X }` NO es una declaración (el `{` no vale como contexto).
 *
 * @param {string} codigo
 */
const RE_DECL_TIPO = /(?:^|[;}])[ \t]*(?:export[ \t]+)?(?:declare[ \t]+)?(type|interface)[ \t]+([A-Za-z_$][\w$]*)/g;

/**
 * Analiza UN fichero y devuelve sus violaciones de formato.
 *
 * @param {string} ruta - Ruta del fichero.
 * @param {string} [raiz] - Raíz para las rutas relativas del informe.
 * @returns {{regla: string, archivo: string, linea: number, detalle: string}[]}
 */
export function analizarArchivo(ruta, raiz = process.cwd()) {
  /** @type {{regla: string, archivo: string, linea: number, detalle: string}[]} */
  const out = [];
  let texto;
  try {
    texto = readFileSync(ruta, 'utf8');
  } catch {
    return out;
  }
  // la primera línea puede ser un shebang: se enmascara (NO se quita: las líneas cuentan)
  if (texto.startsWith('#!')) {
    const salto = texto.indexOf('\n');
    texto = ' '.repeat(salto) + texto.slice(salto);
  }
  const lineas = texto.split(/\r?\n/);
  const archivo = relative(raiz, ruta).split(sep).join('/');

  const detalle = enmascararLineasDetalle(lineas);
  /** @type {string[]} */
  const codigoLineas = detalle.codigo;

  // ---- Regla 1: una sentencia por línea ------------------------------------------------
  /** @type {('bloque'|'objeto')[]} */
  const pilaLlaves = [];
  for (let n = 0; n < lineas.length; n++) {
    const codigo = codigoLineas[n];
    const abiertas = detalle.llaves[n];
    // DEFENSA: si el enmascarado no ha conservado la longitud de la línea, no se analiza.
    if (codigo.length !== lineas[n].length) continue;

    // Contadores por línea (los del detector de origen): un `;` cuenta como separador de
    // sentencias cuando no está dentro de paréntesis ni de llaves.
    let dentroParen = 0;
    let dentroLlave = 0;
    // Separadores de sentencia ya vistos en esta línea, por nivel de bloque.
    /** @type {number[]} */
    const semis = new Array(pilaLlaves.length + 1).fill(0);
    for (let i = 0; i < codigo.length; i++) {
      const c = codigo[i];
      if (c === '(' || c === '[') dentroParen++;
      else if (c === ')' || c === ']') dentroParen--;
      else if (c === '{') {
        const tipo = abiertas.shift() ?? 'bloque';
        dentroLlave++;
        pilaLlaves.push(tipo);
        semis.push(0);
      } else if (c === '}') {
        dentroLlave--;
        pilaLlaves.pop();
        semis.pop();
      } else if (c === ';' && dentroParen === 0) {
        // Un `;` dentro de un literal de objeto (o de un type) NO es una sentencia: es un campo.
        const enObjeto = pilaLlaves.length > 0 && pilaLlaves[pilaLlaves.length - 1] === 'objeto';
        if (enObjeto) continue;
        const resto = codigo.slice(i + 1).trim();
        if (!resto) continue;
        // (a) el separador está al nivel de bloque: hay otra sentencia detrás
        const origen = dentroLlave === 0 && !resto.startsWith('//') && !resto.startsWith('*');
        // (b) en el mismo bloque de la misma línea ya hubo otro separador de sentencia
        semis[semis.length - 1]++;
        const dosEnLaLinea = semis[semis.length - 1] >= 2;
        if (!origen && !dosEnLaLinea) continue;
        out.push({
          regla: 'una-sentencia-por-linea',
          archivo,
          linea: n + 1,
          detalle: 'dos sentencias en la misma línea',
        });
        break;
      }
    }
  }

  // ---- Reglas 2 y 3: los tipos ----------------------------------------------------------
  for (let n = 0; n < lineas.length; n++) {
    const codigo = codigoLineas[n];
    if (codigo.length !== lineas[n].length) continue;
    let tiposEnLinea = 0;
    RE_DECL_TIPO.lastIndex = 0;
    let m;
    while ((m = RE_DECL_TIPO.exec(codigo)) !== null) {
      tiposEnLinea++;
      const palabra = m[1];
      const nombre = m[2];
      if (palabra === 'interface') {
        out.push({
          regla: 'type-en-vez-de-interface',
          archivo,
          linea: n + 1,
          detalle: `interface ${nombre} (se usa type ${nombre})`,
        });
      }
    }
    if (tiposEnLinea > 1) {
      out.push({
        regla: 'un-type-por-linea',
        archivo,
        linea: n + 1,
        detalle: `${tiposEnLinea} declaraciones de tipo en la misma línea`,
      });
    }
    // ¿el tipo se abre en esta línea y sigue en la siguiente?
    if (tiposEnLinea === 1 && /(^|[;}])\s*(export\s+)?(declare\s+)?type\s+[A-Za-z_$][\w$]*[^\n]*[={]\s*$/.test(codigo)) {
      const sig = n + 1 < codigoLineas.length ? codigoLineas[n + 1] : '';
      if (sig.trim() && !sig.trim().startsWith('}') && !/^\s*(export\s+)?(type|interface)\b/.test(sig)) {
        out.push({
          regla: 'un-type-por-linea',
          archivo,
          linea: n + 1,
          detalle: 'el tipo se reparte en varias líneas (un type por línea)',
        });
      }
    }
  }

  return out;
}

/**
 * Lista los ficheros de código de un repo (los `.ts`/`.js`/`.mjs`).
 *
 * @param {string} dir
 * @param {string[]} [acc]
 * @returns {string[]}
 */
export function ficherosCodigo(dir, acc = []) {
  let es;
  try {
    es = readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of es) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (SALTAR.has(e.name) || e.name.startsWith('.')) continue;
      if (existsSync(join(p, '.git'))) continue;
      ficherosCodigo(p, acc);
    } else if (EXTENSIONES.has(e.name.slice(e.name.lastIndexOf('.'))) && !e.name.endsWith('.d.ts')) {
      acc.push(p);
    }
  }
  return acc;
}

/**
 * Analiza UN repo entero.
 *
 * @param {string} repo - Carpeta del repo.
 * @returns {{repo: string, ficheros: number, violaciones: {regla: string, archivo: string, linea: number, detalle: string}[]}}
 */
export function analizarRepo(repo) {
  const ficheros = ficherosCodigo(repo).filter((f) => {
    // los artefactos GENERADOS (los bundles minificados del repo) no son código del autor
    try {
      const primera = readFileSync(f, 'utf8').split(/\r?\n/, 1)[0] ?? '';
      return !RE_GENERADO.test(primera);
    } catch {
      return true;
    }
  });
  /** @type {{regla: string, archivo: string, linea: number, detalle: string}[]} */
  const violaciones = [];
  for (const f of ficheros) {
    try {
      if (statSync(f).size > 4e6) continue;
    } catch {
      continue;
    }
    violaciones.push(...analizarArchivo(f, repo));
  }
  return { repo: repo.split(sep).join('/'), ficheros: ficheros.length, violaciones };
}

/**
 * Repos de una base (carpetas con `.git`), sin los apartados ni los worktrees.
 *
 * @param {string} dir
 * @param {number} [prof]
 * @param {string[]} [acc]
 * @returns {string[]}
 */
export function repos(dir, prof = 4, acc = []) {
  if (prof < 0) return acc;
  let es;
  try {
    es = readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of es) {
    if (!e.isDirectory()) continue;
    const p = join(dir, e.name);
    if (SALTAR.has(e.name) || e.name.startsWith('.')) continue;
    if (existsSync(join(p, '.git'))) {
      acc.push(p);
      continue;
    }
    repos(p, prof - 1, acc);
  }
  return acc;
}

if (!ES_MODULO) {
  const args = process.argv.slice(2);
  const opt = (/** @type {string} */ n, /** @type {string} */ d) => {
    const i = args.indexOf(n);
    return i >= 0 ? args[i + 1] : d;
  };
  const REPO = opt('--repo', '');
  const RAIZ = opt('--raiz', '');
  const JSON = args.includes('--json');
  if (!REPO && !RAIZ) {
    console.log('uso: node agents/scripts/formato/check-formato.mjs --repo <carpeta> | --raiz <carpeta>');
    process.exit(2);
  }
  const lista = REPO ? [REPO] : repos(RAIZ);
  /** @type {{regla: string, archivo: string, linea: number, detalle: string}[]} */
  const todas = [];
  let ficheros = 0;
  for (const r of lista) {
    const res = analizarRepo(r);
    ficheros += res.ficheros;
    todas.push(...res.violaciones);
  }
  if (JSON) {
    console.log(JSON.stringify({ repos: lista.length, ficheros, violaciones: todas }, null, 2));
  } else {
    for (const v of todas) {
      console.log(`${v.archivo}:${v.linea}  [${v.regla}] ${v.detalle}`);
    }
    console.log(`\nTOTAL: ${todas.length} violaciones en ${ficheros} ficheros`);
  }
  process.exit(todas.length ? 1 : 0);
}
