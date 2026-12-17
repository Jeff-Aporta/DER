/**
 * Aplica el mapa de rutas (español -> inglés) del repo DER: mueve los ficheros con `git mv` y reescribe
 * TODAS las referencias (imports, rutas en `.md`/`.json`, tareas de `deno.json`, scripts, documentación).
 *
 * Uso: `deno task idioma:rutas` (aplica) · `deno task idioma:rutas -- --verificar` (solo informa).
 *
 * Verifica: `git status` solo enseña renombrados; el gate del repo (`deno task test:all`) en verde.
 */
import { CARPETAS, CARPETAS_RELATIVAS, FICHEROS, FICHEROS_PLUGIN, NOMBRES, PLUGIN_IDS } from "./idioma-rutas.mjs";

const raiz = new URL("../../", import.meta.url);
const ruta = (p) => decodeURIComponent(new URL(p, raiz).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

async function git(args) {
  const { success, stdout, stderr } = await new Deno.Command("git", { args, cwd: ruta(".") }).output();
  const txt = new TextDecoder().decode(stdout);
  if (!success) throw new Error(`git ${args.join(" ")}: ${new TextDecoder().decode(stderr)}`);
  return txt;
}

const soloVerificar = Deno.args.includes("--verificar");
const soloReferencias = Deno.args.includes("--solo-referencias");

const versionados = (await git(["ls-files"])).trim().split("\n").filter(Boolean);

/** Reglas de directorio y de fichero, ordenadas de más larga a más corta (para que la más larga gane). */
const reglasRuta = [...CARPETAS, ...FICHEROS, ...FICHEROS_PLUGIN].sort((a, b) => b[0].length - a[0].length);
const reglasNombre = NOMBRES.filter(([a, b]) => a !== b).sort((a, b) => b[0].length - a[0].length);

/** La ruta nueva de un fichero: primero las carpetas, luego el fichero completo, luego el nombre base. */
function rutaNueva(f) {
  for (const [viejo, nuevo] of reglasRuta) {
    if (f === viejo) return nuevo;
    if (f.startsWith(`${viejo}/`)) return nuevo + f.slice(viejo.length);
  }
  const partes = f.split("/");
  const base = partes[partes.length - 1];
  for (const [viejo, nuevo] of reglasNombre) {
    if (base === viejo) {
      partes[partes.length - 1] = nuevo;
      return partes.join("/");
    }
  }
  return f;
}

/** Aplica una lista de reemplazos literales a un texto. */
function reescribir(contenido, reemplazos) {
  let salida = contenido;
  for (const [viejo, nuevo] of reemplazos) {
    if (viejo === nuevo) continue;
    salida = salida.split(viejo).join(nuevo);
  }
  return salida;
}

const movimientos = versionados.map((f) => [f, rutaNueva(f)]).filter(([a, b]) => a !== b);

if (soloVerificar) {
  console.log(`ficheros por renombrar: ${movimientos.length}`);
  for (const [a, b] of movimientos) console.log(`  ${a} -> ${b}`);
  Deno.exit(0);
}

// 1. Mover cada fichero con `git mv` (las carpetas se crean solas).
if (!soloReferencias) {
  for (const [viejo, nuevo] of movimientos) {
    const padre = nuevo.slice(0, nuevo.lastIndexOf("/"));
    await new Deno.Command("mkdir", { args: ["-p", ruta(padre)], cwd: ruta(".") }).output();
    await git(["mv", viejo, nuevo]);
  }
  console.log(`ficheros movidos: ${movimientos.length}`);
}

// 2. Reescribir las referencias en todos los ficheros de texto (la lista se toma DESPUÉS de mover).
const texto = (await git(["ls-files"])).trim().split("\n").filter(Boolean)
  .filter((f) => /\.(ts|mjs|js|json|md|html|css|scss|yml|yaml|txt|svg)$/.test(f));
const reemplazosTexto = [
  ...reglasRuta,
  ...reglasNombre,
  ...CARPETAS_RELATIVAS,
  ...PLUGIN_IDS,
];
let tocados = 0;
for (const f of texto) {
  const rutaFichero = ruta(f);
  let contenido;
  try {
    contenido = await Deno.readTextFile(rutaFichero);
  } catch {
    continue;
  }
  const antes = contenido;
  contenido = reescribir(contenido, reemplazosTexto);
  if (contenido !== antes) {
    await Deno.writeTextFile(rutaFichero, contenido);
    tocados++;
  }
}
console.log(`referencias reescritas en ${tocados} ficheros`);
