/**
 * Detector de `ops`: las rutas ya NO declaran `ops`; declaran su `action` principal y, si la misma url tiene otras formas,
 * sus `variant` (con sus ajustes en `cfgVariants`).
 *
 * Comprueba (y falla si encuentra algo):
 * 1. que no quede NI UN `ops:` de ruta en el repo (src, agents, docs, tests, labs);
 * 2. que la acción de cada ruta sea la de SU clave (si no, tiene que declarar su `nombre`): el nombre público no cambia;
 * 3. que la acción no se llame a sí misma por su nombre (la función con nombre tapa al import del mismo nombre);
 * 4. que las claves de `cfgVariants` sean las de `variant`.
 *
 * Uso: `node agents/scripts/codemods/detectar-ops.ts [--json] [carpeta…]`
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { Stats } from "node:fs";
import { join } from "node:path";

const IGNORAR = new Set(["node_modules", "vendor", "dist", ".git", "_wt-"]);

/** Un `action: {` de un fichero: su bloque, la clave de su ruta y su línea. */
type Accion = { bloque: string; clave: string | null; linea: number };

/** Un `variant: {` de un fichero: su bloque y su línea. */
type Variante = { bloque: string; linea: number };

/** Un `cfgVariants: {` de un fichero: su bloque, su línea y la línea de su `variant`. */
type Cfg = { bloque: string; linea: number; lineaVariant: number };

/** Un problema que encuentra el detector en un fichero. */
type Problema = { regla: string; fichero: string; linea: number; detalle: string };

/** Los ficheros de código del repo (los `.ts`, `.tsx`, `.mjs`, `.js` y `.md`). */
function ficheros(raiz: string): string[] {
  const out: string[] = [];
  const pila = [raiz];
  while (pila.length) {
    const dir = pila.pop()!;
    let entradas: string[] = [];
    try {
      entradas = readdirSync(dir);
    } catch {
      continue;
    }
    for (const e of entradas) {
      if (IGNORAR.has(e)) continue;
      const p = join(dir, e);
      let st: Stats | null = null;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) pila.push(p);
      else if (/\.(ts|tsx|mjs|js|md)$/.test(e)) out.push(p);
    }
  }
  return out;
}

/** El final del bloque que abre en `i`. */
function finDeBloque(src: string, i: number): number {
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return j;
    } else if (c === '"' || c === "'" || c === "`") {
      j = finDeCadena(src, j) - 1;
    }
  }
  return src.length;
}

/** El final de la cadena que abre en `i`. */
function finDeCadena(src: string, i: number): number {
  const comilla = src[i];
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === "\\") {
      j += 2;
      continue;
    }
    if (src[j] === comilla) return j + 1;
    j++;
  }
  return src.length;
}

/** La línea (1-based) donde está el índice `i`. */
function lineaDe(src: string, i: number): number { return src.slice(0, i).split("\n").length; }

/** Los `action: {` de un fichero: su bloque, la clave de su ruta y su línea. */
function accionesDe(src: string): Accion[] {
  const out: Accion[] = [];
  let i = src.indexOf("action: {");
  while (i !== -1) {
    const antes = src.slice(0, i);
    const prefijo = antes.split("\n").pop()!;
    const sangria = prefijo.length - prefijo.trimStart().length;
    let clave: string | null = null;
    for (const linea of antes.split("\n").reverse()) {
      const m = linea.match(/^(\s*)(\w+): \{\s*$/);
      if (m && m[1]!.length === sangria - 2) {
        clave = m[2]!;
        break;
      }
    }
    const llave = src.indexOf("{", i);
    const fin = finDeBloque(src, llave);
    out.push({ bloque: src.slice(llave, fin + 1), clave, linea: lineaDe(src, i) });
    i = src.indexOf("action: {", i + 1);
  }
  return out;
}

/** Los `variant: {` de un fichero: su bloque y su línea. */
function variantesDe(src: string): Variante[] {
  const out: Variante[] = [];
  let i = src.indexOf("variant: {");
  while (i !== -1) {
    const llave = src.indexOf("{", i);
    const fin = finDeBloque(src, llave);
    out.push({ bloque: src.slice(llave, fin + 1), linea: lineaDe(src, i) });
    i = src.indexOf("variant: {", i + 1);
  }
  return out;
}

/** Las claves de un bloque de objeto (las de primer nivel). */
function clavesDe(bloque: string): string[] {
  const cuerpo = bloque.slice(1, -1);
  const out: string[] = [];
  let prof = 0;
  for (const linea of cuerpo.split("\n")) {
    const t = linea.trim();
    if (!t) continue;
    if (prof === 0) {
      const m = t.match(/^([A-Za-z_$][\w$]*)\s*[(:,]/);
      if (m) out.push(m[1]!);
    }
    prof += (linea.match(/\{/g) ?? []).length;
    prof -= (linea.match(/\}/g) ?? []).length;
    if (prof < 0) prof = 0;
  }
  return out;
}

/** Los `cfgVariants: {` de un fichero: su bloque, su linea y la linea de su `variant`. */
function cfgDe(src: string): Cfg[] {
  const out: Cfg[] = [];
  let i = src.indexOf("cfgVariants: {");
  while (i !== -1) {
    const llave = src.indexOf("{", i);
    const fin = finDeBloque(src, llave);
    const lineas = src.slice(0, i).split("\n");
    let lineaVariant = -1;
    for (let k = lineas.length - 1; k >= 0; k--) {
      if (/^\s*variant: \{\s*$/.test(lineas[k]!)) {
        lineaVariant = k + 1;
        break;
      }
    }
    out.push({ bloque: src.slice(llave, fin + 1), linea: lineaDe(src, i), lineaVariant });
    i = src.indexOf("cfgVariants: {", i + 1);
  }
  return out;
}

/**
 * Los problemas que encuentra el detector en las carpetas dadas (nada = todo en orden).
 * @param {string[]} [raices] las carpetas donde busca (por defecto, las del repo)
 */
export function detectarOps(raices?: string[]): Problema[] {
  const base = raices && raices.length ? raices : ["src", "agents", "docs", "tests"];
  const problemas: Problema[] = [];
  for (const raiz of base) {
    for (const f of ficheros(raiz)) {
      const src = readFileSync(f, "utf8");
      for (const p of problemasDe(src, f)) problemas.push(p);
    }
  }
  return problemas;
}

/** Los problemas de un fichero. */
function problemasDe(src: string, f: string): Problema[] {
  const problemas: Problema[] = [];
  const lineas = src.split("\n");
  /** Un hallazgo marcado con `detectar-ops: ignorar` no cuenta (los ejemplos deliberados de las pruebas). */
  const ignorado = (linea: number): boolean => {
    for (let k = 1; k <= 3; k++) {
      const l = lineas[linea - k] ?? "";
      if (l.includes("detectar-ops: ignorar")) return true;
    }
    return false;
  };
  const ops = src.match(/^[ \t]*ops: \{/m);
  if (ops && !ignorado(lineaDe(src, src.indexOf(ops[0])))) problemas.push({ regla: "ops", fichero: f, linea: lineaDe(src, src.indexOf(ops[0])), detalle: "las rutas ya no declaran `ops`: usa `action` (y `variant` si la url tiene mas formas)" });
  const esCodigo = /\.(ts|tsx|mjs|js)$/.test(f);
  for (const a of accionesDe(src)) {
    if (!esCodigo) continue;
    const m = a.bloque.match(/fn:\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/) ?? a.bloque.match(/fn:\s*([A-Za-z_$][\w$]*)\s*,/);
    const nombre = m ? m[1]! : null;
    const declaraNombre = /\bnombre:\s*"/.test(a.bloque);
    if (nombre && a.clave && nombre !== a.clave && !declaraNombre && !ignorado(a.linea)) {
      problemas.push({ regla: "nombre", fichero: f, linea: a.linea, detalle: `la accion \u00ab${nombre}\u00bb de la ruta \u00ab${a.clave}\u00bb cambia el nombre publico: declara \`nombre: "${nombre}"\`` });
    }
    if (nombre) {
      const cuerpo = a.bloque.slice(a.bloque.indexOf("fn:"));
      if (!ignorado(a.linea) && new RegExp(`\\b${nombre}\\s*\\(`).test(cuerpo.slice(cuerpo.indexOf(")") + 1))) {
        problemas.push({ regla: "sombra", fichero: f, linea: a.linea, detalle: `la accion \u00ab${nombre}\u00bb se llama a si misma y tapa al import del mismo nombre: renombra el import o la llamada` });
      }
    }
  }
  const variantes = variantesDe(src);
  for (const c of cfgDe(src)) {
    if (c.bloque.includes("\n") === false) continue;
    const v = variantes.find((x) => x.linea === c.lineaVariant);
    if (!v) continue;
    const declaradas = clavesDe(v.bloque);
    for (const clave of clavesDe(c.bloque)) {
      if (!declaradas.includes(clave) && !ignorado(c.linea)) {
        problemas.push({ regla: "cfg", fichero: f, linea: c.linea, detalle: `el cfg de \u00ab${clave}\u00bb no tiene variante: sus claves son las de \`variant\`` });
      }
    }
  }
  return problemas;
}

const args = process.argv.slice(2);
const json = args.includes("--json");
const raices = args.filter((a) => !a.startsWith("--"));
const problemas = detectarOps(raices);
if (json) {
  console.log(JSON.stringify(problemas, null, 2));
} else {
  for (const p of problemas) console.log(`${p.fichero}:${p.linea} [${p.regla}] ${p.detalle}`);
  console.log(`detectar-ops: ${problemas.length} problema(s)`);
}
if (problemas.length) process.exit(1);
