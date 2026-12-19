/**
 * Codemod: los imports del AGREGADO de plugins (`src/03-plugins/index.ts`) pasan al plugin que los tiene.
 *
 * El agregado es un CATÁLOGO: exporta el JSON de cada plugin (y el del server). Lo demás (los tipos, el catálogo de
 * funciones) vive en la ENTRADA PÚBLICA del plugin que lo tiene: `@Jeff-Aporta/DER/src/03-plugins/<dominio>-<plugin>/index.ts`.
 * Así nadie depende de un plugin por el rodeo del catálogo, sino por su entrada.
 *
 * Uso: `deno run -A agents/scripts/codemods/codemod-agregado-a-plugins.ts`
 */
const RAIZ = new URL("../../../", import.meta.url);
const PREFIJO = "src/03-plugins/";
const AGREGADO = `${PREFIJO}index.ts`;
const COMPARTIDA = `${PREFIJO}00-common`;

/** El URL de un fichero del repo. */
function urlDe(ruta: string): URL { return new URL(ruta, RAIZ); }

/** Los plugins del disco. */
async function plugins(): Promise<{ grupo: string; plugin: string; dir: string }[]> {
  const out: { grupo: string; plugin: string; dir: string }[] = [];
  for await (const g of Deno.readDir(urlDe(PREFIJO))) {
    if (!g.isDirectory || g.name === "00-common") continue;
    for await (const p of Deno.readDir(urlDe(`${PREFIJO}${g.name}/`))) {
      if (!p.isDirectory) continue;
      out.push({ grupo: g.name, plugin: p.name, dir: `${PREFIJO}${g.name}/${p.name}` });
    }
  }
  return out;
}

/** Los ficheros de un plugin (su entrada y lo que exporta). */
async function ficherosDe(dir: string): Promise<string[]> {
  const out: string[] = [];
  for await (const f of Deno.readDir(urlDe(dir))) {
    if (f.isFile && f.name.endsWith(".ts")) out.push(`${dir}/${f.name}`);
    if (f.isDirectory && f.name === "fns") {
      for await (const g of Deno.readDir(urlDe(`${dir}/fns/`))) {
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
for (const f of await ficherosDe(COMPARTIDA)) {
  for (const s of simbolos(await Deno.readTextFile(urlDe(f)))) {
    if (!duenos.has(s.nombre)) duenos.set(s.nombre, { ruta: `${COMPARTIDA}/index.ts`, tipo: s.tipo });
  }
}
for (const { dir } of await plugins()) {
  for (const f of await ficherosDe(dir)) {
    for (const s of simbolos(await Deno.readTextFile(urlDe(f)))) {
      if (!duenos.has(s.nombre)) duenos.set(s.nombre, { ruta: `${dir}/index.ts`, tipo: s.tipo });
    }
  }
}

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

let cambios = 0;
const perdidos: string[] = [];
for await (const ruta of await ficheros()) {
  const txt = await Deno.readTextFile(urlDe(ruta));
  if (!txt.includes(AGREGADO)) continue;
  const nuevo = txt.replace(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"@Jeff-Aporta\/DER\/src\/03-plugins\/index\.ts";/g, (_m, _tipo: string, lista: string) => {
    const nombres = lista.split(",").map((s) => s.trim().replace(/^type\s+/, "")).filter((s) => s.length);
    const porRuta = new Map<string, { valores: string[]; tipos: string[] }>();
    for (const n of nombres) {
      const dueno = duenos.get(n);
      if (!dueno) {
        perdidos.push(`${ruta}: ${n}`);
        continue;
      }
      const grupo = porRuta.get(dueno.ruta) ?? { valores: [], tipos: [] };
      if (dueno.tipo) grupo.tipos.push(n);
      else grupo.valores.push(n);
      porRuta.set(dueno.ruta, grupo);
    }
    const lineas: string[] = [];
    for (const [destino, grupo] of porRuta) {
      if (grupo.tipos.length) lineas.push(`import type { ${grupo.tipos.join(", ")} } from "@Jeff-Aporta/DER/${destino}";`);
      if (grupo.valores.length) lineas.push(`import { ${grupo.valores.join(", ")} } from "@Jeff-Aporta/DER/${destino}";`);
    }
    if (!lineas.length) return _m;
    return lineas.join("\n");
  });
  if (nuevo === txt) continue;
  await Deno.writeTextFile(urlDe(ruta), nuevo);
  cambios++;
  console.log(`  agregado: ${ruta}`);
}
console.log(`agregado: ${cambios} ficheros`);
for (const p of perdidos) console.log(`PERDIDO ${p}`);
