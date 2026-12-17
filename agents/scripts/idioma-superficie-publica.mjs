/**
 * Calcula la SUPERFICIE PÚBLICA de DER (lo que un consumidor puede importar) y dice qué
 * identificadores renombrados necesitan un alias `@deprecated` y no lo tienen.
 *
 * Uso: `deno run -A agents/scripts/idioma-superficie-publica.mjs [--informar]`
 *
 * - Recorre los barrels públicos (y lo que reexportan, resolviendo el alias `@Jeff-Aporta/DER/`).
 * - Compara con el mapa de `idioma-identificadores.mjs`.
 * - Sin argumentos: escribe los alias que faltan (en el fichero donde se declara el símbolo).
 * - Con `--informar`: solo dice qué falta (no escribe).
 */
import { IDENTIFICADORES } from "./idioma-identificadores.mjs";
import { join, dirname } from "node:path";

const RAIZ = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");
const ruta = (p) => join(RAIZ, p);
const soloInformar = Deno.args.includes("--informar");

/** Los barrels públicos: lo que un consumidor puede importar. */
const ENTRADAS = [
  "src/index.ts",
  "src/00-common/index.ts",
  "src/01-objects/index.ts",
  "src/02-controllers/index.ts",
  "src/02-controllers/client/index.ts",
  "src/02-controllers/contracts/index.ts",
  "src/02-controllers/contracts/server.ts",
  "src/02-controllers/browser/index.ts",
  "src/02-controllers/public-controllers/index.ts",
  "src/02-controllers/public-controllers/server.ts",
  "src/02-controllers/public-controllers/client.ts",
  "src/03-plugins/index.ts",
  "src/03-plugins/client.ts",
];

/** Los plugins: su `index.ts` (entrada pública) y su `server.ts`. */
function entradasDePlugins() {
  const out = [];
  for (const dir of Deno.readDirSync(ruta("src/03-plugins"))) {
    if (!dir.isDirectory || !/^\d\d-/.test(dir.name)) continue;
    for (const sub of Deno.readDirSync(ruta(`src/03-plugins/${dir.name}`))) {
      if (!sub.isDirectory) continue;
      out.push(`src/03-plugins/${dir.name}/${sub.name}/index.ts`);
      out.push(`src/03-plugins/${dir.name}/${sub.name}/server.ts`);
    }
  }
  return out;
}

/** Los nombres declarados en un fichero (`export const|function|type|class … NOMBRE`). */
function declarados(texto) {
  const salida = [];
  const re = /^export\s+(?:declare\s+)?(?:async\s+)?(const|let|var|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(texto)) !== null) salida.push({ clase: m[1], nombre: m[2] });
  return salida;
}

/** Los módulos que un fichero reexporta (`export … from "…"`) y los nombres que menciona. */
function reexporta(texto) {
  const salida = [];
  const re = /^export\s*(?:\*\s*|\{([^}]*)\}\s*)from\s*["']([^"']+)["']/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    const nombres = (m[1] ?? "")
      .split(",")
      .map((p) => p.trim().split(/\s+as\s+/).pop()?.trim())
      .filter(Boolean);
    salida.push({ modulo: m[2], nombres });
  }
  return salida;
}

/** Resuelve un especificador a una ruta del repo (resuelve el alias `@Jeff-Aporta/DER/`). */
function resolver(desde, especificador) {
  let spec = especificador;
  if (spec.startsWith("@Jeff-Aporta/DER/")) spec = `src/${spec.slice("@Jeff-Aporta/DER/src/".length)}`;
  else if (spec === "@Jeff-Aporta/DER") spec = "index.ts";
  else if (!spec.startsWith(".")) return null;
  return join(dirname(desde), spec).replace(/\\/g, "/");
}

function existe(f) {
  try {
    Deno.statSync(ruta(f));
    return true;
  } catch {
    return false;
  }
}

function read(f) { return Deno.readTextFileSync(ruta(f)); }

/** Los símbolos PÚBLICOS: los que exportan los barrels (con `export *` y con `export { … }`). */
function superficiePublica() {
  const visitados = new Set();
  const publicos = new Set();
  const cola = [...ENTRADAS, ...entradasDePlugins()];
  while (cola.length) {
    const f = cola.shift();
    if (visitados.has(f) || !existe(f)) continue;
    visitados.add(f);
    const texto = read(f);
    for (const d of declarados(texto)) publicos.add(d.nombre);
    for (const r of reexporta(texto)) {
      if (r.nombres.length === 0) {
        const destino = resolver(f, r.modulo);
        if (destino) cola.push(destino);
      } else for (const n of r.nombres) publicos.add(n);
    }
  }
  return { publicos, visitados };
}

const mapa = new Map(IDENTIFICADORES.filter(([a, b]) => a !== b));
const { publicos, visitados } = superficiePublica();

// Los símbolos nuevos que son públicos (el mapa ya aplicado): el nombre viejo también es público.
const nuevosPublicos = new Map();
for (const [viejo, nuevo] of mapa) {
  if (publicos.has(nuevo)) nuevosPublicos.set(nuevo, viejo);
}

const faltan = [];
for (const f of visitados) {
  if (!f.startsWith("src/")) continue;
  const texto = read(f);
  for (const d of declarados(texto)) {
    const viejo = nuevosPublicos.get(d.nombre);
    if (!viejo) continue;
    if (new RegExp(`export\\s+(?:const|let|var|type|class|function)\\s+${viejo}\\b`).test(texto)) continue;
    faltan.push({ fichero: f, nombre: d.nombre, viejo });
  }
}

console.log(`ficheros públicos alcanzados: ${visitados.size}`);
const todosSrc = [];
for (const d of Deno.readDirSync(ruta("src"), { recursive: true })) {
  if (!d.isFile || !d.name.endsWith(".ts")) continue;
  todosSrc.push(join("src", d.path).replace(/\\/g, "/"));
}
const noAlcanzados = todosSrc.filter((f) => !visitados.has(f));
console.log(`ficheros de src NO alcanzados: ${noAlcanzados.length}`);
for (const f of noAlcanzados) console.log(`  ${f}`);
console.log(`identificadores renombrados en la superficie pública: ${nuevosPublicos.size}`);
console.log(`alias @deprecated que FALTAN: ${faltan.length}`);
for (const f of faltan) console.log(`  ${f.fichero}: ${f.viejo} -> ${f.nombre}`);

if (soloInformar || faltan.length === 0) Deno.exit(0);

// Se escribe el alias que falta, en el fichero donde se declara el símbolo.
for (const f of faltan) {
  const texto = read(f.fichero);
  const doc =
    `/** @deprecated Renombrado a \`${f.nombre}\` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */\n` +
    `export const ${f.viejo} = ${f.nombre};\n`;
  const re = new RegExp(`(export\\s+(?:const|function|class)\\s+${f.nombre}\\b)`);
  if (!re.test(texto)) {
    console.log(`  (no se puede insertar el alias de ${f.viejo} en ${f.fichero})`);
    continue;
  }
  const salida = texto.replace(re, `${doc}\n$1`);
  Deno.writeTextFileSync(ruta(f.fichero), salida);
  console.log(`  alias escrito: ${f.fichero} (${f.viejo})`);
}
