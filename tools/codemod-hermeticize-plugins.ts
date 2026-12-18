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
 * Uso: `deno run -A tools/codemod-hermeticize-plugins.ts [--fase estructura|imports]`
 */
import { relative, sep as SEPARATOR } from "node:path";

const ROOT = new URL("../", import.meta.url);
const PREFIX = "src/03-plugins/";
const COMPARTIDA = "00-common";
const CORE = ["src/00-common/", "src/01-objects/", "src/02-controllers/"];

/** El URL de un fichero del repo. */
function urlOf(route: string): URL { return new URL(route, ROOT); }

/** Los plugins del disco: `src/03-plugins/<grupo>/<plugin>/`. */
async function plugins(): Promise<{ grupo: string; plugin: string; dir: string }[]> {
  const out: { grupo: string; plugin: string; dir: string }[] = [];
  const base = urlOf(PREFIX);
  for await (const g of Deno.readDir(base)) {
    if (!g.isDirectory || g.name === COMPARTIDA) continue;
    for await (const p of Deno.readDir(new URL(`${g.name}/`, base))) {
      if (!p.isDirectory) continue;
      out.push({ grupo: g.name, plugin: p.name, dir: `${PREFIX}${g.name}/${p.name}` });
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
async function exists(route: string): Promise<boolean> {
  try {
    await Deno.stat(urlOf(route));
    return true;
  } catch {
    return false;
  }
}

/** Reexporta en cada módulo el nombre que otro módulo del plugin ya define (una sola implementación). */
async function deduplicar(dir: string): Promise<string[]> {
  const changes: string[] = [];
  const fns = new URL(`${dir}/fns/`, ROOT);
  if (!(await exists(`${dir}/fns`))) return changes;
  const apariciones = new Map<string, string[]>();
  const modules: string[] = [];
  for await (const f of Deno.readDir(fns)) {
    if (!f.isFile || !f.name.endsWith(".ts")) continue;
    modules.push(f.name);
    const txt = await Deno.readTextFile(new URL(f.name, fns));
    for (const n of exportados(txt)) apariciones.set(n, [...(apariciones.get(n) ?? []), f.name]);
  }
  modules.sort();
  for (const [name, ficheros] of apariciones) {
    if (ficheros.length < 2) continue;
    const queda = ficheros[0]!;
    for (const other of ficheros.slice(1)) {
      const route = new URL(other, fns);
      const txt = await Deno.readTextFile(route);
      const pattern = new RegExp(`^export (?:async )?function ${name}\\([^]*?^\\}\\n`, "m");
      if (!pattern.test(txt)) continue;
      await Deno.writeTextFile(route, txt.replace(pattern, `export { ${name} } from "./${queda}";\n`));
      changes.push(`${dir}/fns/${other}: ${name}`);
    }
  }
  return changes;
}

/** Crea `fns/index.ts` (el catálogo de funciones) si el plugin no lo tiene. */
async function catalogOfFns(dir: string): Promise<string | null> {
  if (!(await exists(`${dir}/fns`))) return null;
  if (await exists(`${dir}/fns/index.ts`)) return null;
  const fns = new URL(`${dir}/fns/`, ROOT);
  const modules: string[] = [];
  for await (const f of Deno.readDir(fns)) {
    if (!f.isFile || !f.name.endsWith(".ts") || f.name === "index.ts") continue;
    modules.push(f.name);
  }
  modules.sort();
  const body = modules.map((m) => `export * from "./${m}";`).join("\n");
  return `/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el \`index.ts\` del plugin).
 */
${body}
`;
}

/** Fase 1: las entradas públicas de cada plugin. */
async function estructura(): Promise<void> {
  for (const { plugin, dir } of await plugins()) {
    const indexUrl = urlOf(`${dir}/index.ts`);
    const clientUrl = urlOf(`${dir}/client.ts`);
    const txtIndex = await Deno.readTextFile(indexUrl);
    if (await exists(`${dir}/client.ts`)) {
      // el plugin ya tenía `client.ts` (sus aides de cliente): el JSON transversal se le suma
      const txtClient = await Deno.readTextFile(clientUrl);
      await Deno.writeTextFile(clientUrl, `${txtClient}\n${txtIndex}`);
    } else {
      // el JSON transversal (cliente) pasa a su propio fichero: `client.ts` (sólo `zod`, sin el server)
      await Deno.writeTextFile(clientUrl, txtIndex);
    }
    for (const c of await deduplicar(dir)) console.log(`  dedupe: ${c}`);
    const catalog = await catalogOfFns(dir);
    if (catalog) await Deno.writeTextFile(urlOf(`${dir}/fns/index.ts`), catalog);
    const fnsFile = await exists(`${dir}/fns/index.ts`) ? "./fns/index.ts" : (await exists(`${dir}/fns.ts`) ? "./fns.ts" : null);
    const lines = [`export * from "./client.ts";`];
    if (fnsFile) lines.push(`export * from "${fnsFile}";`);
    lines.push(`export * from "./server.ts";`);
    const barra = `/**
 * Entrada PÚBLICA del plugin \`${plugin}\`: el JSON transversal (cliente), los tipos, el catálogo de funciones y el JSON
 * del server. Lo que hay dentro de la carpeta y no es esta entrada (\`fns/\`, \`schemas.ts\`) es INTERNO: nadie fuera
 * de la carpeta lo importa.
 */
${lines.join("\n")}
`;
    await Deno.writeTextFile(indexUrl, barra);
    console.log(`  estructura: ${dir}`);
  }
}

// ===================================================================================== fase: imports

/** Todos los ficheros con código del repo. */
async function* ficheros(base: string = ""): AsyncGenerator<string> {
  const saltar = new Set([".git", "node_modules", "docs", ".codebase-memory", "dist"]);
  for await (const f of Deno.readDir(urlOf(base))) {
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
function pluginOf(route: string): string | null {
  if (!route.startsWith(PREFIX)) return null;
  const parts = route.slice(PREFIX.length).split("/");
  if (parts.length < 3) return null;
  if (parts[0] === COMPARTIDA) return null;
  return `${parts[0]}/${parts[1]}`;
}

/** La ruta RELATIVA del import (para que la carpeta se pueda copiar tal cual). */
function relativa(importer: string, target: string): string {
  const dir = importer.split("/").slice(0, -1).join("/");
  const r = relative(dir === "" ? "." : dir, target).split(SEPARATOR).join("/");
  return r.startsWith(".") ? r : `./${r}`;
}

/** Fase 2: los imports (relativos dentro del plugin; entradas públicas fuera). */
async function imports(): Promise<void> {
  const catalog = new Map<string, string>();
  for (const { grupo: group, plugin } of await plugins()) catalog.set(`${group}/${plugin}`, `${PREFIX}${group}/${plugin}`);
  const notices: string[] = [];
  let changes = 0;
  for await (const route of ficheros()) {
    const txt = await Deno.readTextFile(urlOf(route));
    if (!txt.includes(PREFIX)) continue;
    const mio = pluginOf(route);
    const esClient = route === `${PREFIX}client.ts`;
    const esCore = CORE.some((n) => route.startsWith(n));
    const nuevo = txt.replace(/(["'])(@Jeff-Aporta\/DER\/src\/03-plugins\/[^"']+)\1/g, (m, q: string, spec: string) => {
      const rest = spec.slice("@Jeff-Aporta/DER/".length + PREFIX.length);
      const parts = rest.split("/");
      // la librería compartida de plugins (`00-common`): su entrada pública es su `index.ts`
      if (parts[0] === COMPARTIDA) {
        if (route.startsWith(`${PREFIX}${COMPARTIDA}/`)) {
          const destino = `${PREFIX}${COMPARTIDA}/${parts.slice(1).join("/")}`;
          return `${q}${relativa(route, destino)}${q}`;
        }
        return `${q}@Jeff-Aporta/DER/${PREFIX}${COMPARTIDA}/index.ts${q}`;
      }
      // los agregados de la capa de plugins (`client.ts`, `index.ts`): se quedan como están
      if (parts.length < 3) return m;
      const key = `${parts[0]}/${parts[1]}`;
      const dentro = parts.slice(2).join("/");
      // el NÚCLEO no puede depender de un plugin concreto: se avisa y se deja el import
      if (esCore) {
        notices.push(`nucleo -> plugin: ${route} importa ${spec}`);
        return m;
      }
      // dentro del plugin: relativo (la carpeta se copia tal cual)
      if (mio === key) {
        const destino = dentro === "index.ts" ? `${catalog.get(key)}/client.ts` : `${catalog.get(key)}/${dentro}`;
        return `${q}${relativa(route, destino)}${q}`;
      }
      // fuera del plugin: su entrada pública
      if (esClient) return `${q}@Jeff-Aporta/DER/${catalog.get(key)}/client.ts${q}`;
      return `${q}@Jeff-Aporta/DER/${catalog.get(key)}/index.ts${q}`;
    });
    if (nuevo === txt) continue;
    await Deno.writeTextFile(urlOf(route), nuevo);
    changes++;
    console.log(`  imports: ${route}`);
  }
  console.log(`imports: ${changes} ficheros`);
  for (const a of notices) console.log(`AVISO ${a}`);
}

// ===================================================================================== main

const phase = Deno.args.includes("--fase") ? Deno.args[Deno.args.indexOf("--fase") + 1] : "todo";
if (phase === "estructura" || phase === "todo") await estructura();
if (phase === "imports" || phase === "todo") await imports();
