/**
 * Codemod: los imports del AGREGADO de plugins (`src/03-plugins/index.ts`) pasan al plugin que los tiene.
 *
 * El agregado es un CATÁLOGO: exporta el JSON de cada plugin (y el del server). Lo demás (los tipos, el catálogo de
 * funciones) vive en la ENTRADA PÚBLICA del plugin que lo tiene: `@Jeff-Aporta/DER/src/03-plugins/<dominio>-<plugin>/index.ts`.
 * Así nadie depende de un plugin por el rodeo del catálogo, sino por su entrada.
 *
 * Uso: `deno run -A tools/codemod-merge-into-plugins.ts`
 */
const ROOT = new URL("../", import.meta.url);
const PREFIX = "src/03-plugins/";
const AGREGADO = `${PREFIX}index.ts`;
const COMPARTIDA = `${PREFIX}00-common`;

/** El URL de un fichero del repo. */
function urlOf(ruta: string): URL { return new URL(ruta, ROOT); }

/** Los plugins del disco. */
async function plugins(): Promise<{ grupo: string; plugin: string; dir: string }[]> {
  const out: { grupo: string; plugin: string; dir: string }[] = [];
  for await (const g of Deno.readDir(urlOf(PREFIX))) {
    if (!g.isDirectory || g.name === "00-common") continue;
    for await (const p of Deno.readDir(urlOf(`${PREFIX}${g.name}/`))) {
      if (!p.isDirectory) continue;
      out.push({ grupo: g.name, plugin: p.name, dir: `${PREFIX}${g.name}/${p.name}` });
    }
  }
  return out;
}

/** Los ficheros de un plugin (su entrada y lo que exporta). */
async function filesOf(dir: string): Promise<string[]> {
  const out: string[] = [];
  for await (const f of Deno.readDir(urlOf(dir))) {
    if (f.isFile && f.name.endsWith(".ts")) out.push(`${dir}/${f.name}`);
    if (f.isDirectory && f.name === "fns") {
      for await (const g of Deno.readDir(urlOf(`${dir}/fns/`))) {
        if (g.isFile && g.name.endsWith(".ts")) out.push(`${dir}/fns/${g.name}`);
      }
    }
  }
  return out;
}

/** Los símbolos que exporta un fichero, y si son tipos. */
function simbolos(txt: string): { nombre: string; tipo: boolean }[] {
  const out: { nombre: string; tipo: boolean }[] = [];
  for (const m of txt.matchAll(/^export\s+(?:(type|interface)\s+|(?:async\s+)?(?:const|function|class|enum|let|var)\s+)([A-Za-z0-9_$]+)/gm)) {
    out.push({ nombre: m[2]!, tipo: m[1] === "type" || m[1] === "interface" });
  }
  return out;
}

// ===================================================================================== main

/** Quién exporta cada símbolo (el primer plugin que lo tiene). */
const duenos = new Map<string, { ruta: string; tipo: boolean }>();
// la librería compartida manda: un nombre genérico vive allí, no en un plugin concreto
for (const f of await filesOf(COMPARTIDA)) {
  for (const s of simbolos(await Deno.readTextFile(urlOf(f)))) {
    if (!duenos.has(s.nombre)) duenos.set(s.nombre, { ruta: `${COMPARTIDA}/index.ts`, tipo: s.tipo });
  }
}
for (const { dir } of await plugins()) {
  for (const f of await filesOf(dir)) {
    for (const s of simbolos(await Deno.readTextFile(urlOf(f)))) {
      if (!duenos.has(s.nombre)) duenos.set(s.nombre, { ruta: `${dir}/index.ts`, tipo: s.tipo });
    }
  }
}

/** Todos los ficheros con código del repo. */
async function* files(base: string = ""): AsyncGenerator<string> {
  const saltar = new Set([".git", "node_modules", "docs", ".codebase-memory", "dist"]);
  for await (const f of Deno.readDir(urlOf(base))) {
    if (saltar.has(f.name)) continue;
    const rel = base ? `${base}/${f.name}` : f.name;
    if (f.isDirectory) {
      yield* files(rel);
      continue;
    }
    if (!/\.(ts|mjs|tsx|js)$/.test(f.name)) continue;
    yield rel;
  }
}

let changes = 0;
const perdidos: string[] = [];
for await (const ruta of await files()) {
  const txt = await Deno.readTextFile(urlOf(ruta));
  if (!txt.includes(AGREGADO)) continue;
  const nuevo = txt.replace(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"@Jeff-Aporta\/DER\/src\/03-plugins\/index\.ts";/g, (_m, _tipo: string, list: string) => {
    const names = list.split(",").map((s) => s.trim().replace(/^type\s+/, "")).filter((s) => s.length);
    const porRoute = new Map<string, { valores: string[]; tipos: string[] }>();
    for (const n of names) {
      const dueno = duenos.get(n);
      if (!dueno) {
        perdidos.push(`${ruta}: ${n}`);
        continue;
      }
      const grupo = porRoute.get(dueno.ruta) ?? { valores: [], tipos: [] };
      if (dueno.tipo) grupo.tipos.push(n);
      else grupo.valores.push(n);
      porRoute.set(dueno.ruta, grupo);
    }
    const lines: string[] = [];
    for (const [target, grupo] of porRoute) {
      if (grupo.tipos.length) lines.push(`import type { ${grupo.tipos.join(", ")} } from "@Jeff-Aporta/DER/${target}";`);
      if (grupo.valores.length) lines.push(`import { ${grupo.valores.join(", ")} } from "@Jeff-Aporta/DER/${target}";`);
    }
    if (!lines.length) return _m;
    return lines.join("\n");
  });
  if (nuevo === txt) continue;
  await Deno.writeTextFile(urlOf(ruta), nuevo);
  changes++;
  console.log(`  agregado: ${ruta}`);
}
console.log(`agregado: ${changes} ficheros`);
for (const p of perdidos) console.log(`PERDIDO ${p}`);
