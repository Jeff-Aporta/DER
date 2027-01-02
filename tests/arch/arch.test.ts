/**
 * Guardianes de arquitectura:
 *  1. Aislamiento de dependencias por dimensión (lo que un consumidor por CDN debe tener instalado).
 *  2. Tipos y Zod sólo en archivos `schemas.ts`; `type` (nunca `interface`) y cada tipo en una línea.
 *  3. Cada entrada consumible (`index.ts`) referencia el punto de entrada de docs para agentes.
 *  4. Imports internos por alias `@Jeff-Aporta/DER/` con `.ts`, uno por línea; lo de iswc por alias `@Jeff-Aporta/wc-*` fijado a SHA.
 *  5. Capas, cliente ⟂ servidor, estructura de plugins y carpetas con al menos dos elementos.
 *  6. Ninguna carpeta `schemas/`: los tipos y schemas de un módulo viven en un solo `schemas.ts`.
 */
import { assert, assertEquals } from "@std/assert";
import { rutaPlugin } from "@Jeff-Aporta/DER/agents/scripts/docs/docs-plugins.ts";

const ROOT = new URL("../../", import.meta.url);
const DOCS = "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md";

async function files(dir: URL, out: string[] = []): Promise<string[]> {
  for await (const e of Deno.readDir(dir)) {
    const u = new URL(e.name + (e.isDirectory ? "/" : ""), dir);
    if (e.isDirectory) await files(u, out);
    else if (e.name.endsWith(".ts")) out.push(decodeURIComponent(u.pathname));
  }
  return out;
}

const SRC = (await files(new URL("src/", ROOT))).map((p) => p.slice(p.indexOf("/src/") + 1));
/** La ruta de un fichero RELATIVA a la raíz del repo (la raíz puede estar en cualquier sitio: un worktree, un clon). */
const relativaRaiz = (url: URL): string => decodeURIComponent(url.pathname).slice(decodeURIComponent(ROOT.pathname).length);
const read = (rel: string) => Deno.readTextFile(new URL(rel, ROOT));
/** Alias de los imports internos de la librería (lo mapea el import map: el propio y el del consumidor). */
const ALIAS = "@Jeff-Aporta/DER/";
/** Lo de is-webcomponents (Obj, contratos, tipos de diagramas) viene por CDN con estos alias. */
const ISWC = "@Jeff-Aporta/wc-";
const isInternal = (spec: string): boolean => spec.startsWith(ALIAS) || spec.startsWith(".");

const imports = (s: string): string[] => [
  ...[...s.matchAll(/(?:^|\n)(?:import|export)[^"']*?from\s+["']([^"']+)["']/g)].flatMap((m) => (m[1] ? [m[1]] : [])),
  ...[...s.matchAll(/(?:^|\n)import\s+["']([^"']+)["']/g)].flatMap((m) => (m[1] ? [m[1]] : [])),
  ...[...s.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].flatMap((m) => (m[1] ? [m[1]] : [])),
];

/** Paquetes externos permitidos por carpeta/archivo (el resto de imports deben ser internos). */
const ALLOWED: [string, string[]][] = [
  ["src/02-controllers/asistente/", ["zod", "node:path", "node:os"]],
  ["src/02-controllers/server/pglite.ts", ["zod", "kysely", "@electric-sql/pglite"]],
  ["src/02-controllers/server/doc.ts", ["node:fs/promises", "node:path", "node:process", "node:url", "${cdn}/core/loader.min.mjs"]],
  ["src/02-controllers/server/sqlite.ts", ["zod", "kysely", "node:sqlite"]],
  ["src/02-controllers/server/d1.ts", ["zod", "kysely"]],
  ["src/02-controllers/server/sqlite-http-host.ts", ["node:sqlite", "node:fs", "node:path"]],
  ["src/02-controllers/server/sqlite-http.ts", ["zod", "kysely"]],
  ["src/02-controllers/server/", ["zod", "kysely"]],
  ["src/03-plugins/", ["zod", "kysely"]],
  ["src/", ["zod"]],
];

Deno.test("arch: cada dimensión sólo importa sus dependencias", async () => {
  for (const f of SRC) {
    const allowed = ALLOWED.find(([p]) => f.startsWith(p))![1];
    for (const spec of imports(await read(f))) {
      if (isInternal(spec) || spec.startsWith(ISWC)) continue;
      assert(allowed.includes(spec), `${f} importa "${spec}" (permitidos: ${allowed.join(", ")})`);
    }
  }
});

Deno.test("arch: las capas no importan hacia arriba (common ← objects ← controllers ← plugins; client ⟂ server)", async () => {
  for (const f of SRC) {
    // `import type` se borra al compilar: schemas.ts puede nombrar clases de arriba sin depender de ellas en runtime.
    const src = (await read(f)).replace(/import type [^;]+;/g, "");
    for (const spec of imports(src).filter(isInternal)) {
      if (f.startsWith("src/00-common/")) assert(!/01-objects|02-controllers|03-plugins/.test(spec), `${f} → ${spec}`);
      if (f.startsWith("src/01-objects/")) assert(!/02-controllers|03-plugins/.test(spec), `${f} → ${spec}`);
      if (f.startsWith("src/02-controllers/")) assert(!spec.includes("03-plugins"), `${f} → ${spec}`);
      if (f.includes("/client/")) assert(!spec.includes("server/"), `${f} → ${spec}`);
      if (f.includes("/server/")) assert(!spec.includes("client/"), `${f} → ${spec}`);
    }
  }
});

Deno.test("arch: imports internos por alias @Jeff-Aporta/DER/ (relativos sólo dentro de la carpeta del plugin), con .ts y uno por línea", async () => {
  for (const f of [...SRC, "index.ts"]) {
    const text = await read(f);
    // dentro de la carpeta de un plugin, sus PROPIOS ficheros se importan con ruta RELATIVA (así la carpeta se
    // puede copiar tal cual a otro repo); el núcleo y los demás plugins, por el alias.
    const carpeta = f.match(/^(src\/03-plugins\/(?:\d\d-[a-z-]+\/)?[a-z0-9-]+)\//)?.[1] ?? null;
    for (const spec of imports(text).filter(isInternal)) {
      if (!carpeta) {
        assert(spec.startsWith(ALIAS), `${f}: "${spec}" es relativo; use ${ALIAS}<ruta>`);
      } else if (spec.startsWith(ALIAS)) {
        const dentro = spec.slice(ALIAS.length);
        assert(!dentro.startsWith(`${carpeta.slice("src/03-plugins/".length)}/`), `${f}: "${spec}" es de su propia carpeta: dentro de la carpeta el import es relativo`);
      } else {
        assert(spec.startsWith("."), `${f}: "${spec}" debería ser relativo (dentro de la carpeta del plugin)`);
      }
      assert(spec.endsWith(".ts"), `${f}: "${spec}" sin .ts`);
    }
    for (const [i, line] of text.split("\n").entries()) {
      assert(!/^(import|export)\s+(type\s+)?\{[^}]*$/.test(line), `${f}:${i + 1} import de varias líneas (1 import = 1 línea)`);
    }
  }
});

Deno.test("arch: lo de iswc viene por alias @Jeff-Aporta/wc-* fijado a un SHA (hermético)", async () => {
  const cfg = JSON.parse(await read("deno.json")) as { imports: Record<string, string> };
  const aliases = Object.entries(cfg.imports).filter(([k]) => k.startsWith(ISWC));
  assert(aliases.length >= 2, "faltan los alias wc-base y wc-diagrams");
  for (const [k, v] of aliases) assert(/is-webcomponents\/[0-9a-f]{40}\//.test(v), `${k} debe fijar un SHA de 40: ${v}`);
  for (const f of SRC) {
    for (const spec of imports(await read(f))) assert(!spec.includes("raw.githubusercontent.com") && !spec.includes("jsdelivr"), `${f} importa por URL directa: use el alias`);
  }
});

Deno.test("arch: types (nunca interface) y Zod sólo en schemas.ts, cada tipo en una línea", async () => {
  const bad: string[] = [];
  for (const f of SRC) {
    const lines = (await read(f)).split("\n");
    const isSchemas = f.endsWith("/schemas.ts");
    lines.forEach((l, i) => {
      if (/^\s*(export\s+)?(declare\s+)?interface\s+\w+/.test(l)) bad.push(`${f}:${i + 1} interface → type: ${l.trim()}`);
      if (!isSchemas && /^\s*(export\s+)?(declare\s+)?type\s+\w+\s*(<|=)/.test(l)) bad.push(`${f}:${i + 1} ${l.trim()}`);
      if (!isSchemas && /^\s*(export\s+)?const\s+Z[A-Z]\w*\s*[:=]/.test(l)) bad.push(`${f}:${i + 1} ${l.trim()}`);
      if (isSchemas && /^(export\s+)?type\s+\w+(<[^>]*>)?\s*=/.test(l) && !/;\s*$/.test(l)) bad.push(`${f}:${i + 1} tipo en varias líneas`);
    });
  }
  assertEquals(bad, []);
});

Deno.test("arch: toda entrada index.ts referencia docs/README.md", async () => {
  const entries = ["index.ts", ...SRC.filter((f) => f.endsWith("/index.ts"))];
  for (const f of entries) assert((await read(f)).includes(DOCS), `${f} no referencia ${DOCS}`);
  await Deno.stat(new URL("docs/README.md", ROOT));
});

// La centralización de la documentación (visor único, frontmatter Obsidian, ER por plugin) la comprueba
// `tests/arch/docs-plugins.test.ts`: aquí no se repite.

/** Cierre transitivo de imports (incluye `import type`: Deno también los descarga al verificar tipos). */
async function closure(entry: string): Promise<Map<string, string[]>> {
  const seen = new Map<string, string[]>();
  const pending = [entry];
  while (pending.length) {
    const rel = pending.pop() ?? "";
    if (seen.has(rel)) continue;
    const text = await read(rel);
    const specs = [...[...text.matchAll(/(?:^|\n)\s*(?:import|export)[^"']*?from\s+["']([^"']+)["']/g)], ...[...text.matchAll(/(?:^|\n)\s*import\s+["']([^"']+)["']/g)]].flatMap((m) => (m[1] ? [m[1]] : []));
    seen.set(rel, specs.filter((s) => !isInternal(s)));
    for (const s of specs.filter(isInternal)) {
      // los imports relativos se resuelven contra la carpeta del fichero que los declara
      if (s.startsWith(".")) {
        const dir = rel.split("/").slice(0, -1).join("/");
        pending.push(relativaRaiz(new URL(s, new URL(`${dir === "" ? "" : `${dir}/`}`, ROOT))));
        continue;
      }
      pending.push(s.slice(ALIAS.length));
    }
  }
  return seen;
}

Deno.test("arch: las entradas de cliente no alcanzan nada del servidor (ni kysely, pglite o node:)", async () => {
  const entries = ["index.ts", "src/02-controllers/client/index.ts", "src/02-controllers/contratos/index.ts", "src/02-controllers/navegador/index.ts", "src/03-plugins/client.ts", "src/03-plugins/02-identidad/id-identity/client.ts", "src/03-plugins/02-identidad/id-permisos/client.ts", "src/03-plugins/02-identidad/id-roles/client.ts", "src/03-plugins/01-sistema/sis-apps/client.ts", "src/03-plugins/01-sistema/sis-voz/client.ts", "src/03-plugins/01-sistema/sis-vistas/client.ts", "src/03-plugins/05-operacion-y-pagos/pag-pagos/client.ts", "src/03-plugins/05-operacion-y-pagos/ops-tks/client.ts", "src/03-plugins/01-sistema/sis-errores/client.ts", "src/03-plugins/01-sistema/sis-disparadores/client.ts", "src/03-plugins/01-sistema/sis-historial/client.ts", "src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/client.ts", "src/03-plugins/03-comunicacion/com-mensajes/client.ts", "src/03-plugins/03-comunicacion/com-reacciones/client.ts", "src/03-plugins/03-comunicacion/com-calificaciones/client.ts", "src/03-plugins/03-comunicacion/com-notificaciones/client.ts", "src/03-plugins/03-comunicacion/com-atencion/client.ts", "src/03-plugins/04-datos/dat-archivos/client.ts", "src/03-plugins/04-datos/dat-embeddings/client.ts", "src/03-plugins/04-datos/dat-cdn/client.ts", "src/03-plugins/04-datos/dat-cuturl/client.ts", "src/03-plugins/04-datos/dat-rag/client.ts"];
  for (const entry of entries) {
    for (const [file, externos] of await closure(entry)) {
      assert(!file.includes("02-controllers/server/"), `${entry} alcanza ${file}`);
      assert(!/03-plugins\/(00-common\/crypto|.*\/server|.*\/rules)\.ts$/.test(file), `${entry} alcanza ${file}`);
      for (const ext of externos) if (!ext.startsWith(ISWC)) assertEquals(ext, "zod", `${entry} → ${file} importa "${ext}"`);
    }
  }
});

Deno.test("arch: cada plugin es JSON: schemas.ts, client.ts (transversal), index.ts (entrada pública) y server.ts (push de particularidades); common/ con crypto y device", async () => {
  for (const plugin of ["id-identity", "id-permisos", "id-roles", "sis-apps", "sis-mcp", "sis-voz", "sis-vistas", "pag-pagos", "ops-tks", "sis-errores", "sis-disparadores", "sis-historial", "ops-penalizaciones", "com-mensajes", "com-reacciones", "com-calificaciones", "com-notificaciones", "com-atencion", "dat-archivos", "dat-embeddings", "dat-cdn", "dat-cuturl", "dat-plugins", "dat-rag"]) {
    for (const f of ["schemas.ts", "client.ts", "index.ts", "server.ts"]) await Deno.stat(new URL(`src/03-plugins/${rutaPlugin(plugin)}/${f}`, ROOT));
    const index = await read(`src/03-plugins/${rutaPlugin(plugin)}/client.ts`);
    assert(/export const \w+: PluginDef = \{/.test(index), `${plugin}/client.ts debe exportar el JSON transversal (PluginDef)`);
    assert(!/^\s+(routes|ops): \{/m.test(index.replace(/^\s+ops: \{/gm, "")), `${plugin}/client.ts: las rutas van en irregularPaths o en paths de la entidad (no routes/ops sueltos)`);
    assert(!/\bclass\b/.test(index.replace(/\/\*[\s\S]*?\*\//g, "")), `${plugin}/client.ts no debe definir clases`);
    // la ENTRADA PÚBLICA: el def, los tipos, el catálogo y el server (nadie importa los internos)
    const entrada = await read(`src/03-plugins/${rutaPlugin(plugin)}/index.ts`);
    assert(/export \* from "\.\/client\.ts";/.test(entrada), `${plugin}/index.ts (la entrada pública) debe exportar el cliente`);
    assert(/export \* from "\.\/server\.ts";/.test(entrada), `${plugin}/index.ts (la entrada pública) debe exportar el server`);
    const server = await read(`src/03-plugins/${rutaPlugin(plugin)}/server.ts`);
    assert(/export const \w+Server: ServerPluginDef = Obj\.insert\(/.test(server), `${plugin}/server.ts debe ser el transversal con push (Obj.insert)`);
  }
  for (const f of ["crypto.ts", "device.ts"]) await Deno.stat(new URL(`src/03-plugins/00-common/${f}`, ROOT));
});

Deno.test("arch: ninguna carpeta de src/, tests/ ni agents/specs/ tiene menos de dos elementos (estructura plana)", async () => {
  const pocos: string[] = [];
  const walk = async (dir: URL, rel: string) => {
    const names: string[] = [];
    for await (const e of Deno.readDir(dir)) {
      names.push(e.name);
      if (e.isDirectory) await walk(new URL(`${e.name}/`, dir), `${rel}${e.name}/`);
    }
    if (names.length < 2) pocos.push(`${rel} (${names.length})`);
  };
  for (const top of ["src/", "tests/", "agents/specs/"]) await walk(new URL(top, ROOT), top);
  assertEquals(pocos, []);
});

Deno.test("arch: ningún archivo X.ts convive con una carpeta X/ (el contenido vive dentro de la carpeta)", async () => {
  const malos: string[] = [];
  const walk = async (dir: URL, rel: string) => {
    for await (const e of Deno.readDir(dir)) {
      const hijo = new URL(`${e.name}${e.isDirectory ? "/" : ""}`, dir);
      if (e.isDirectory) {
        await walk(hijo, `${rel}${e.name}/`);
        continue;
      }
      if (!e.name.endsWith(".ts")) continue;
      try {
        const st = await Deno.stat(new URL(`${e.name.slice(0, -3)}/`, dir));
        if (st.isDirectory) malos.push(`${rel}${e.name}`);
      } catch {
        // no hay carpeta hermana: nada que avisar
      }
    }
  };
  for (const top of ["src/", "tests/", "agents/specs/"]) await walk(new URL(top, ROOT), top);
  assertEquals(malos, [], `un archivo suelto junto a su carpeta: el contenido va dentro (con index.ts como entrada)`);
});

Deno.test("arch: no hay carpetas `schemas/` (los tipos y schemas viven en un solo `schemas.ts`)", async () => {
  const carpetas: string[] = [];
  const importsViejos: string[] = [];
  const skip = new Set([".git", "node_modules", "dist", "vendor", "entregables"]);
  const walk = async (dir: URL, rel: string) => {
    for await (const e of Deno.readDir(dir)) {
      if (skip.has(e.name)) continue;
      const hijo = new URL(`${e.name}${e.isDirectory ? "/" : ""}`, dir);
      if (e.isDirectory) {
        if (e.name === "schemas") carpetas.push(`${rel}${e.name}/`);
        await walk(hijo, `${rel}${e.name}/`);
        continue;
      }
      if (!e.name.endsWith(".ts")) continue;
      const texto = await Deno.readTextFile(hijo);
      for (const m of texto.matchAll(/from\s+["']([^"']*schemas\/[^"']*\.schemas\.ts)["']/g)) {
        importsViejos.push(`${rel}${e.name} → ${m[1]}`);
      }
    }
  };
  await walk(ROOT, "");
  assertEquals(carpetas, [], `carpeta schemas/ prohibida: sus tipos viven en un solo schemas.ts (${carpetas.join(", ")})`);
  assertEquals(importsViejos, [], `import a un schemas/x.schemas.ts viejo (${importsViejos.join(", ")})`);
});

Deno.test("specs: cada spec del mapa de FOUNDATION existe, tiene IDs [W-*] y ningún ID se repite", async () => {
  const foundation = await read("agents/specs/FOUNDATION.md");
  // El mapa se escribe en formato Obsidian: las specs se enlazan con wikilinks
  // (`[[10-objetos|foundation/10-objetos]]`). Se aceptan tambien los enlaces markdown.
  // Lo que se comprueba es el QUÉ: que el mapa apunte a las specs de `agents/specs/foundation/`.
  const enFundacion = new Set(
    [...Deno.readDirSync(new URL("agents/specs/foundation/", ROOT))]
      .filter((e) => e.isFile && e.name.endsWith(".md"))
      .map((e) => e.name),
  );
  const candidatos = [
    ...[...foundation.matchAll(/\]\((foundation\/[^)]+\.md)\)/g)].map((m) => m[1]!),
    ...[...foundation.matchAll(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g)].map((m) => m[1]!),
  ];
  const mapa: string[] = [];
  for (const c of candidatos) {
    const limpio = c.replace(/\.md$/, "");
    const base = limpio.split("/").pop() ?? limpio;
    if (base.startsWith("_BRIEF")) continue;
    if (limpio.startsWith("foundation/")) mapa.push(`${limpio}.md`);
    else if (enFundacion.has(`${base}.md`)) mapa.push(`foundation/${base}.md`);
  }
  assert(mapa.length >= 6, "el mapa de FOUNDATION.md debe listar las specs");
  const vistos = new Map<string, string>();
  const dup: string[] = [];
  for (const rel of ["agents/specs/FOUNDATION.md", ...mapa.map((p) => `agents/specs/${p}`)]) {
    const text = await read(rel);
    const ids = [...text.matchAll(/\[(W|HW|HS)-[A-Z]+-\d+\]/g)].map((m) => m[0]);
    assert(ids.some((id) => id.startsWith("[W-")), `${rel} sin requisitos [W-*]`);
    for (const id of ids) {
      const previo = vistos.get(id);
      if (previo && previo !== rel) dup.push(`${id} en ${previo} y ${rel}`);
      vistos.set(id, rel);
    }
    const propios = new Set<string>();
    for (const m of text.matchAll(/- \*\*(\[(?:W|HW|HS)-[A-Z]+-\d+\])\*\*/g)) {
      if (propios.has(m[1]!)) dup.push(`${m[1]} repetido en ${rel}`);
      propios.add(m[1]!);
    }
  }
  assertEquals(dup, []);
  await Deno.stat(new URL("agents/specs/W2H.md", ROOT));
});

Deno.test("arch: sin private/protected con nombre (los miembros privados usan #) salvo los abstractos del contrato", async () => {
  const bad: string[] = [];
  for (const f of SRC) {
    (await read(f)).split("\n").forEach((l, i) => {
      if (/^\s+private\s+\w/.test(l)) bad.push(`${f}:${i + 1} ${l.trim()}`);
      if (/^\s+protected\s+(?!abstract|declare|async\s+\*?\w+\(|\*?\w+\()/.test(l)) bad.push(`${f}:${i + 1} ${l.trim()}`);
    });
  }
  assertEquals(bad, []);
});

Deno.test("skills: cada archivo de src/ enlaza por CDN la skill general y la particular de su carpeta", async () => {
  const BASE = "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/";
  const particular = (f: string) => f.startsWith("src/03-plugins/02-identidad/id-roles/") ? "roles.md" : f.startsWith("src/03-plugins/01-sistema/sis-vistas/") ? "vistas.md" : f.startsWith("src/03-plugins/02-identidad/id-identity/") ? "identity.md" : f.startsWith("src/03-plugins/02-identidad/id-permisos/") ? "permisos.md" : f.startsWith("src/03-plugins/04-datos/dat-embeddings/") ? "embeddings.md" : f.startsWith("src/03-plugins/04-datos/dat-archivos/") ? "archivos.md" : f.startsWith("src/03-plugins/04-datos/dat-cdn/") ? "cdn.md" : f.startsWith("src/03-plugins/04-datos/dat-cuturl/") ? "cuturl.md" : f.startsWith("src/03-plugins/04-datos/dat-rag/") ? "rag.md" : f.startsWith("src/03-plugins/01-sistema/sis-errores/") ? "errores.md" : f.startsWith("src/03-plugins/01-sistema/sis-disparadores/") ? "disparadores.md" : f.startsWith("src/03-plugins/01-sistema/sis-historial/") ? "historial.md" : f.startsWith("src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/") ? "penalizaciones.md" : f.startsWith("src/03-plugins/05-operacion-y-pagos/ops-tks/") ? "tks.md" : f.startsWith("src/03-plugins/03-comunicacion/com-mensajes/") ? "mensajes.md" : f.startsWith("src/03-plugins/03-comunicacion/com-calificaciones/") ? "calificaciones.md" : f.startsWith("src/03-plugins/03-comunicacion/com-reacciones/") ? "reacciones.md" : f.startsWith("src/03-plugins/03-comunicacion/com-notificaciones/") ? "notificaciones.md" : f.startsWith("src/03-plugins/03-comunicacion/com-atencion/") ? "atencion.md" : f.startsWith("src/03-plugins/05-operacion-y-pagos/pag-pagos/") ? "pagos.md" : f.startsWith("src/03-plugins/01-sistema/sis-apps/") ? "apps.md" : f.startsWith("src/03-plugins/01-sistema/sis-mcp/") ? "mcp.md" : f.startsWith("src/03-plugins/01-sistema/sis-voz/") ? "voz.md" : f.startsWith("src/03-plugins/01-sistema/sis-websocket/") ? "plugins.md" : f.startsWith("src/03-plugins/00-common/almacen-disco.ts") ? "archivos.md" : f.startsWith("src/03-plugins/") ? "plugins.md" : f.startsWith("src/02-controllers/asistente/") ? "asistente.md" : f.startsWith("src/02-controllers/contratos/") ? "contratos.md" : f.startsWith("src/02-controllers/navegador/") ? "navegador.md" : f.startsWith("src/02-controllers/server/") ? "servidor.md" : f.startsWith("src/02-controllers/") ? "controllers.md" : "objetos.md";
  const bad: string[] = [];
  for (const f of SRC) {
    const head = (await read(f)).split("\nimport ")[0] ?? "";
    if (!head.includes(`${BASE}README.md`)) bad.push(`${f}: sin skill general`);
    if (!head.includes(`${BASE}${particular(f)}`)) bad.push(`${f}: sin skill particular ${particular(f)}`);
  }
  assertEquals(bad, []);
  const index = await read("agents/skills/README.md");
  for (const s of ["consumo-cdn", "objetos", "controllers", "servidor", "navegador", "plugins", "identity", "permisos", "apps", "mcp", "asistente", "pagos", "contratos", "embeddings", "archivos", "errores", "penalizaciones", "tks", "mensajes", "calificaciones", "reacciones", "notificaciones", "atencion", "canal", "cdn", "cuturl", "dat-plugins", "rag", "vistas", "roles", "estilo", "disparadores", "historial"]) {
    assert(index.includes(`${BASE}${s}.md`), `agents/skills/README.md no enlaza ${s}.md por CDN`);
    await Deno.stat(new URL(`agents/skills/${s}.md`, ROOT));
  }
});

Deno.test("jsdoc: todo lo exportado y todo método/propiedad público de clase lleva un comentario /** */", async () => {
  const bad: string[] = [];
  for (const f of SRC) {
    const lines = (await read(f)).split("\n");
    const documented = (i: number): boolean => {
      for (let j = i - 1; j >= 0; j--) {
        const l = lines[j]!.trim();
        if (l === "") continue;
        if (l.endsWith("*/")) return true;
        // sobrecargas: la primera firma lleva el doc
        if (/^export (async )?function \w+/.test(l) && /^export (async )?function \w+/.test(lines[i]!.trim())) return true;
        return l.startsWith("@") || l.startsWith("//") && documented(j);
      }
      return false;
    };
    let inClass = false;
    lines.forEach((l, i) => {
      if (/^(export )?(abstract )?class /.test(l)) inClass = true;
      if (/^\}/.test(l)) inClass = false;
      const exportado = /^export (default |async |abstract )?(function|class|const|let)\s/.test(l);
      const publico = inClass && /^ {2}(static |readonly |get |set |async |\*)*[a-zA-Z]\w*(<[^>]*>)?\s*\(/.test(l) && !/^ {2}(if|for|while|switch|return|constructor)\b/.test(l) && !l.includes(";") && !l.trim().startsWith("//");
      const campo = inClass && /^ {2}(static |readonly )+[a-zA-Z]\w*[?!]?\s*[:=]/.test(l);
      if ((exportado || publico || campo) && !documented(i)) bad.push(`${f}:${i + 1} ${l.trim().slice(0, 70)}`);
    });
  }
  assertEquals(bad, []);
});
