/**
 * Aplica el mapa de IDENTIFICADORES (español -> inglés) del repo DER: renombra el símbolo en todo el
 * repo (con límites de palabra) y deja, en el fichero donde se declara, un ALIAS `@deprecated` con el
 * nombre viejo si el símbolo es de la SUPERFICIE PÚBLICA (lo que exportan los barrels: lo consumen
 * los otros repos por CDN).
 *
 * Uso: `deno task idioma:identificadores` (aplica) · `-- --solo-informar` (solo lista).
 */
import { IDENTIFICADORES } from "./idioma-identificadores.mjs";

const raiz = new URL("../../", import.meta.url);
const ruta = (p) => decodeURIComponent(new URL(p, raiz).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

async function git(args) {
  const { success, stdout, stderr } = await new Deno.Command("git", { args, cwd: ruta(".") }).output();
  const txt = new TextDecoder().decode(stdout);
  if (!success) throw new Error(`git ${args.join(" ")}: ${new TextDecoder().decode(stderr)}`);
  return txt;
}

const soloInformar = Deno.args.includes("--solo-informar");

/** Los ficheros donde se busca y se cambian referencias (código y documentación). */
const CODIGO = /\.(ts|mjs|js)$/;
const TEXTO = /\.(ts|mjs|js|md|json|html)$/;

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

/** Resuelve un especificador relativo a la ruta del repo. */
function resolver(desde, especificador) {
  const base = new URL(especificador, new URL(desde, raiz)).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  return base.replace(/\/$/, "");
}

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
      if (r.nombres.length === 0) cola.push(resolver(f, r.modulo));
      else for (const n of r.nombres) publicos.add(n);
    }
  }
  return publicos;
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

/** El mapa viejo -> nuevo (sin los que no cambian). */
const mapa = new Map(IDENTIFICADORES.filter(([a, b]) => a !== b));

/**
 * Renombra un identificador con límites de palabra, SIN tocar el interior de una cadena literal
 * (los mensajes de cara al usuario siguen en español: solo cambia el código).
 */
function renombrar(texto) {
  // Se parte el texto en trozos: código y literales de cadena ("..." y '...').
  const trozos = texto.split(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g);
  return trozos.map((trozo, i) => {
    if (i % 2 === 1) return trozo;
    let salida = trozo;
    for (const [viejo, nuevo] of mapa) {
      const re = new RegExp(`(?<![\\w$])${viejo.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}(?![\\w$])`, "g");
      salida = salida.replace(re, nuevo);
    }
    return salida;
  }).join("");
}

const versionados = (await git(["ls-files"])).trim().split("\n").filter(Boolean);
const publicos = superficiePublica();

if (soloInformar) {
  const enSuperficie = [...mapa.keys()].filter((n) => publicos.has(n));
  console.log(`identificadores en el mapa: ${mapa.size}`);
  console.log(`de ellos, en la SUPERFICIE PÚBLICA (llevan alias): ${enSuperficie.length}`);
  for (const n of enSuperficie) console.log(`  ${n} -> ${mapa.get(n)}`);
  Deno.exit(0);
}

// 1. Los alias `@deprecated` de la superficie pública, en el fichero donde se declara el símbolo.
//    (Se calculan ANTES de renombrar: el símbolo viejo es el que se busca en las declaraciones.)
const aliasPorFichero = new Map();
for (const f of versionados) {
  if (!CODIGO.test(f) || !f.startsWith("src/")) continue;
  let texto;
  try {
    texto = read(f);
  } catch {
    continue;
  }
  const alias = [];
  for (const d of declarados(texto)) {
    const nuevo = mapa.get(d.nombre);
    if (!nuevo) continue;
    if (!publicos.has(d.nombre)) continue;
    const doc = `/** @deprecated Renombrado a \`${nuevo}\` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */`;
    if (d.clase === "type" || d.clase === "interface") alias.push(`${doc}\nexport type ${d.nombre} = ${nuevo};`);
    else alias.push(`${doc}\nexport const ${d.nombre} = ${nuevo};`);
  }
  if (alias.length) aliasPorFichero.set(f, alias);
}

// 2. Renombrar en todo el repo.
let tocados = 0;
for (const f of versionados) {
  if (!TEXTO.test(f)) continue;
  let texto;
  try {
    texto = read(f);
  } catch {
    continue;
  }
  const antes = texto;
  texto = renombrar(texto);
  if (texto !== antes) {
    Deno.writeTextFileSync(ruta(f), texto);
    tocados++;
  }
}
console.log(`ficheros con identificadores renombrados: ${tocados}`);

// 3. Se añaden los alias al final de cada fichero.
let conAlias = 0;
for (const [f, alias] of aliasPorFichero) {
  const texto = read(f);
  const bloque = `\n/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para\n   los consumidores que aún lo usan. Se retiran en la Ola 6 del plan de idioma. */\n${alias.join("\n")}\n`;
  Deno.writeTextFileSync(ruta(f), texto.replace(/\n*$/, "\n") + bloque);
  conAlias++;
}
console.log(`ficheros con alias @deprecated: ${conAlias} (${[...aliasPorFichero.values()].flat().length} alias)`);
