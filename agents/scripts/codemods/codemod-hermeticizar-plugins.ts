/**
 * Codemod: deja cada plugin de `src/03-plugins/<grupo>/<plugin>/` HERMÉTICO (carpeta y definición autocontenidas,
 * extraíble a un repo aparte).
 *
 * Hace dos cosas:
 *
 * 1. **ESTRUCTURA**: cada plugin queda con DOS entradas públicas en su raíz —`client.ts` (el JSON transversal del
 *    cliente: sólo `zod`) e `index.ts` (la entrada completa: transversal + tipos + catálogo de funciones + JSON del
 *    server)— y sus internos (`fns/`, `schemas.ts`) dejan de ser públicos. Los plugins que no tenían `fns/index.ts`
 *    lo reciben (el catálogo de funciones, con su entrada).
 * 2. **IMPORTS**: los imports de un plugin a SUS PROPIOS ficheros pasan a ser RELATIVOS (para que la carpeta se
 *    pueda copiar tal cual a otro repo); los imports a OTRO plugin pasan por su entrada pública (`index.ts`, o
 *    `client.ts` para el catálogo de cliente); los imports al núcleo público (`src/00-common`, `src/01-objects`,
 *    `src/02-controllers`) se quedan como estaban. Los del NÚCLEO a un plugin se AVISAN (el núcleo no puede saber de
 *    un plugin concreto): hay que mover ese código al plugin o al núcleo.
 *
 * Uso: `deno run -A agents/scripts/codemods/codemod-hermeticizar-plugins.ts [--fase estructura|imports]`
 */
import { relative, sep as SEPARATOR } from "node:path";

const RAIZ = new URL("../../../", import.meta.url);
const PREFIJO = "src/03-plugins/";
const COMPARTIDA = "00-common";
const NUCLEO = ["src/00-common/", "src/01-objects/", "src/02-controllers/"];

/** El URL de un fichero del repo. */
function urlDe(ruta: string): URL { return new URL(ruta, RAIZ); }

/** Los plugins del disco: `src/03-plugins/<grupo>/<plugin>/`. */
async function plugins(): Promise<{ grupo: string; plugin: string; dir: string }[]> {
  const out: { grupo: string; plugin: string; dir: string }[] = [];
  const base = urlDe(PREFIJO);
  for await (const g of Deno.readDir(base)) {
    if (!g.isDirectory || g.name === COMPARTIDA) continue;
    for await (const p of Deno.readDir(new URL(`${g.name}/`, base))) {
      if (!p.isDirectory) continue;
      out.push({ grupo: g.name, plugin: p.name, dir: `${PREFIJO}${g.name}/${p.name}` });
    }
  }
  return out;
}

/** Los nombres exportados por un fichero (para saber qué colisiona). */
function exportados(txt: string): string[] {
  const out: string[] = [];
  for (const m of txt.matchAll(/^export\s+(?:async\s+)?(?:const|function|class|type|interface|enum|let|var)\s+([A-Za-z0-9_$]+)/gm)) out.push(m[1]!);
  return out;
}

// ===================================================================================== fase: estructura

/** ¿Existe un fichero? */
async function existe(ruta: string): Promise<boolean> {
  try {
    await Deno.stat(urlDe(ruta));
    return true;
  } catch {
    return false;
  }
}

/** Reexporta en cada módulo el nombre que otro módulo del plugin ya define (una sola implementación). */
async function deduplicar(dir: string): Promise<string[]> {
  const cambios: string[] = [];
  const fns = new URL(`${dir}/fns/`, RAIZ);
  if (!(await existe(`${dir}/fns`))) return cambios;
  const apariciones = new Map<string, string[]>();
  const modulos: string[] = [];
  for await (const f of Deno.readDir(fns)) {
    if (!f.isFile || !f.name.endsWith(".ts")) continue;
    modulos.push(f.name);
    const txt = await Deno.readTextFile(new URL(f.name, fns));
    for (const n of exportados(txt)) apariciones.set(n, [...(apariciones.get(n) ?? []), f.name]);
  }
  modulos.sort();
  for (const [nombre, ficheros] of apariciones) {
    if (ficheros.length < 2) continue;
    const queda = ficheros[0]!;
    for (const otro of ficheros.slice(1)) {
      const ruta = new URL(otro, fns);
      const txt = await Deno.readTextFile(ruta);
      const patron = new RegExp(`^export (?:async )?function ${nombre}\\([^]*?^\\}\\n`, "m");
      if (!patron.test(txt)) continue;
      await Deno.writeTextFile(ruta, txt.replace(patron, `export { ${nombre} } from "./${queda}";\n`));
      cambios.push(`${dir}/fns/${otro}: ${nombre}`);
    }
  }
  return cambios;
}

/** Crea `fns/index.ts` (el catálogo de funciones) si el plugin no lo tiene. */
async function catalogoDeFns(dir: string): Promise<string | null> {
  if (!(await existe(`${dir}/fns`))) return null;
  if (await existe(`${dir}/fns/index.ts`)) return null;
  const fns = new URL(`${dir}/fns/`, RAIZ);
  const modulos: string[] = [];
  for await (const f of Deno.readDir(fns)) {
    if (!f.isFile || !f.name.endsWith(".ts") || f.name === "index.ts") continue;
    modulos.push(f.name);
  }
  modulos.sort();
  const cuerpo = modulos.map((m) => `export * from "./${m}";`).join("\n");
  return `/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el \`index.ts\` del plugin).
 */
${cuerpo}
`;
}

/** Fase 1: las entradas públicas de cada plugin. */
async function estructura(): Promise<void> {
  for (const { plugin, dir } of await plugins()) {
    const indexUrl = urlDe(`${dir}/index.ts`);
    const clientUrl = urlDe(`${dir}/client.ts`);
    const txtIndex = await Deno.readTextFile(indexUrl);
    if (await existe(`${dir}/client.ts`)) {
      // el plugin ya tenía `client.ts` (sus aides de cliente): el JSON transversal se le suma
      const txtClient = await Deno.readTextFile(clientUrl);
      await Deno.writeTextFile(clientUrl, `${txtClient}\n${txtIndex}`);
    } else {
      // el JSON transversal (cliente) pasa a su propio fichero: `client.ts` (sólo `zod`, sin el server)
      await Deno.writeTextFile(clientUrl, txtIndex);
    }
    for (const c of await deduplicar(dir)) console.log(`  dedupe: ${c}`);
    const catalogo = await catalogoDeFns(dir);
    if (catalogo) await Deno.writeTextFile(urlDe(`${dir}/fns/index.ts`), catalogo);
    const fnsArchivo = await existe(`${dir}/fns/index.ts`) ? "./fns/index.ts" : (await existe(`${dir}/fns.ts`) ? "./fns.ts" : null);
    const lineas = [`export * from "./client.ts";`];
    if (fnsArchivo) lineas.push(`export * from "${fnsArchivo}";`);
    lineas.push(`export * from "./server.ts";`);
    const barra = `/**
 * Entrada PÚBLICA del plugin \`${plugin}\`: el JSON transversal (cliente), los tipos, el catálogo de funciones y el JSON
 * del server. Lo que hay dentro de la carpeta y no es esta entrada (\`fns/\`, \`schemas.ts\`) es INTERNO: nadie fuera
 * de la carpeta lo importa.
 */
${lineas.join("\n")}
`;
    await Deno.writeTextFile(indexUrl, barra);
    console.log(`  estructura: ${dir}`);
  }
}

// ===================================================================================== fase: imports

/** Todos los ficheros con código del repo. */
async function* ficheros(base: string = ""): AsyncGenerator<string> {
  const saltar = new Set([".git", "node_modules", "docs", ".codebase-memory", "dist"]);
  for await (const f of Deno.readDir(urlDe(base))) {
    if (saltar.has(f.name)) continue;
    const rel = base ? `${base}/${f.name}` : f.name;
    if (f.isDirectory) {
      yield* ficheros(rel);
      continue;
    }
    if (!/\.(ts|mjs|tsx|js)$/.test(f.name)) continue;
    yield rel;
  }
}

/** ¿El fichero está dentro de un plugin? Devuelve `grupo/plugin` o null. */
function pluginDe(ruta: string): string | null {
  if (!ruta.startsWith(PREFIJO)) return null;
  const partes = ruta.slice(PREFIJO.length).split("/");
  if (partes.length < 3) return null;
  if (partes[0] === COMPARTIDA) return null;
  return `${partes[0]}/${partes[1]}`;
}

/** La ruta RELATIVA del import (para que la carpeta se pueda copiar tal cual). */
function relativa(importer: string, destino: string): string {
  const dir = importer.split("/").slice(0, -1).join("/");
  const r = relative(dir === "" ? "." : dir, destino).split(SEPARATOR).join("/");
  return r.startsWith(".") ? r : `./${r}`;
}

/** Fase 2: los imports (relativos dentro del plugin; entradas públicas fuera). */
async function imports(): Promise<void> {
  const catalogo = new Map<string, string>();
  for (const { grupo, plugin } of await plugins()) catalogo.set(`${grupo}/${plugin}`, `${PREFIJO}${grupo}/${plugin}`);
  const avisos: string[] = [];
  let cambios = 0;
  for await (const ruta of ficheros()) {
    const txt = await Deno.readTextFile(urlDe(ruta));
    if (!txt.includes(PREFIJO)) continue;
    const mio = pluginDe(ruta);
    const esCliente = ruta === `${PREFIJO}client.ts`;
    const esNucleo = NUCLEO.some((n) => ruta.startsWith(n));
    const nuevo = txt.replace(/(["'])(@Jeff-Aporta\/DER\/src\/03-plugins\/[^"']+)\1/g, (m, q: string, spec: string) => {
      const resto = spec.slice("@Jeff-Aporta/DER/".length + PREFIJO.length);
      const partes = resto.split("/");
      // la librería compartida de plugins (`00-common`): su entrada pública es su `index.ts`
      if (partes[0] === COMPARTIDA) {
        if (ruta.startsWith(`${PREFIJO}${COMPARTIDA}/`)) {
          const destino = `${PREFIJO}${COMPARTIDA}/${partes.slice(1).join("/")}`;
          return `${q}${relativa(ruta, destino)}${q}`;
        }
        return `${q}@Jeff-Aporta/DER/${PREFIJO}${COMPARTIDA}/index.ts${q}`;
      }
      // los agregados de la capa de plugins (`client.ts`, `index.ts`): se quedan como están
      if (partes.length < 3) return m;
      const clave = `${partes[0]}/${partes[1]}`;
      const dentro = partes.slice(2).join("/");
      // el NÚCLEO no puede depender de un plugin concreto: se avisa y se deja el import
      if (esNucleo) {
        avisos.push(`nucleo -> plugin: ${ruta} importa ${spec}`);
        return m;
      }
      // dentro del plugin: relativo (la carpeta se copia tal cual)
      if (mio === clave) {
        const destino = dentro === "index.ts" ? `${catalogo.get(clave)}/client.ts` : `${catalogo.get(clave)}/${dentro}`;
        return `${q}${relativa(ruta, destino)}${q}`;
      }
      // fuera del plugin: su entrada pública
      if (esCliente) return `${q}@Jeff-Aporta/DER/${catalogo.get(clave)}/client.ts${q}`;
      return `${q}@Jeff-Aporta/DER/${catalogo.get(clave)}/index.ts${q}`;
    });
    if (nuevo === txt) continue;
    await Deno.writeTextFile(urlDe(ruta), nuevo);
    cambios++;
    console.log(`  imports: ${ruta}`);
  }
  console.log(`imports: ${cambios} ficheros`);
  for (const a of avisos) console.log(`AVISO ${a}`);
}

// ===================================================================================== main

const fase = Deno.args.includes("--fase") ? Deno.args[Deno.args.indexOf("--fase") + 1] : "todo";
if (fase === "estructura" || fase === "todo") await estructura();
if (fase === "imports" || fase === "todo") await imports();
