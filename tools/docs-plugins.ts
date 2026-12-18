/**
 * `tools/docs-plugins.ts` — la documentación de CADA plugin vive en `docs/050-Plugins/<plugin>.md` (una hoja por
 * plugin) y su fuente JSON del diagrama de tablas en `docs/999-Adjuntos/er/fuentes/<plugin>.json`.
 *
 * ```bash
 * deno task docs:plugins        # genera las hojas en docs/050-Plugins/, las fuentes de los ER y el índice del visor
 * deno task er:diagrams         # renderiza los SVG de docs/999-Adjuntos/er/ (usa el kit; necesita el navegador)
 * ```
 *
 * En `src/` NO queda documentación: solo código. La hoja de cada plugin se lee en `docs/050-Plugins/<plugin>.md`
 * (el visor único es `docs/index.html`).
 *
 * La hoja de cada plugin sale de UNA plantilla (`tools/docs-plugins/sections.ts`: una función por sección, en un
 * orden fijo, con la misma profundidad). Los datos se INFIEREN de la definición del plugin (entidades, rutas, seguridad,
 * SSE, `cfg`, banderas) y los diagramas (ER por dominios, componentes y rutas enriquecidas con su secuencia) los produce
 * `src/01-objects/diagram-rich.ts`. El texto de una persona (qué resuelve, cuándo usarlo, ejemplos, reglas) vive en
 * `tools/docs-plugins/human/<plugin>.md`. Si una hoja no cumple la plantilla, lo dice la prueba
 * `tests/arch/plugins/docs-plugins.test.ts`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { pluginEntity } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { load, defOfModule, sourceRica } from "./docs-plugins/source.ts";
import type { Loaded } from "./docs-plugins/source.ts";
import { faltasHumano, humanoOf } from "./docs-plugins/human.ts";
import { FUNCIONES_SECCION, SECCIONES } from "./docs-plugins/sections.ts";
import type { ContextSheet } from "./docs-plugins/sections.ts";
import type { EntityPlugin } from "./schemas.ts";

export { SECCIONES };

/** La subcarpeta numerada de cada dominio en `src/03-plugins/` (por el prefijo de la carpeta del plugin). */
export const CATEGORIES_PLUGINS: Readonly<Record<string, string>> = {
  "sis-": "01-system",
  "id-": "02-identity",
  "com-": "03-communication",
  "dat-": "04-data",
  "ops-": "05-operations-and-payments",
  "pag-": "05-operations-and-payments",
};

/** La ruta de un plugin bajo `src/03-plugins/` (`id-identity` → `02-identity/id-identity`); falla si el prefijo no tiene categoría. */
export function routePlugin(folder: string): string {
  const prefix = `${folder.split("-")[0]}-`;
  const category = CATEGORIES_PLUGINS[prefix];
  if (!category) throw new Error(`el plugin ${folder} no tiene categoría (prefijo ${prefix})`);
  return `${category}/${folder}`;
}

/**
 * La carpeta de las pruebas de un plugin: la PROPIA (`tests/plugins/<plugin>/`) si el plugin tiene al menos dos
 * pruebas (una carpeta con un solo fichero se agrupa con las de su dominio, en `tests/plugins/<dominio>/`).
 * `null` si el plugin no tiene pruebas propias.
 */
export function folderTests(folder: string): string | null {
  const own = new URL(`../tests/plugins/${folder}/`, import.meta.url);
  if (existsSync(own)) return folder;
  const domain = routePlugin(folder).split("/")[0] ?? "";
  if (domain && existsSync(new URL(`../tests/plugins/${domain}/`, import.meta.url))) return domain;
  return null;
}

/** Los plugins (por carpeta) de los que se genera la documentación. */
export const PLUGINS: readonly { carpeta: string; titulo: string; dominio: string; exportePlugin?: string }[] = [
  { carpeta: "id-identity", titulo: "Identidad", dominio: "identidad y acceso", exportePlugin: "identity" },
  { carpeta: "id-permissions", titulo: "Permisos (RBAC)", dominio: "identidad y acceso" },
  { carpeta: "id-roles", titulo: "Roles globales y por app", dominio: "identidad y acceso" },
  { carpeta: "com-messages", titulo: "Mensajes", dominio: "comunicación" },
  { carpeta: "com-reactions", titulo: "Reacciones", dominio: "comunicación" },
  { carpeta: "com-ratings", titulo: "Calificaciones", dominio: "comunicación" },
  { carpeta: "com-notifications", titulo: "Notificaciones", dominio: "comunicación" },
  { carpeta: "com-attention", titulo: "Atención omnicanal", dominio: "comunicación" },
  { carpeta: "pag-payments", titulo: "Pagos", dominio: "pagos" },
  { carpeta: "ops-tks", titulo: "Tiquetes", dominio: "operación y soporte" },
  { carpeta: "sis-errors", titulo: "Errores", dominio: "sistema" },
  { carpeta: "sis-triggers", titulo: "Disparadores", dominio: "sistema" },
  { carpeta: "ops-penalizaciones", titulo: "Penalizaciones", dominio: "operación y soporte", exportePlugin: "penalizaciones" },
  { carpeta: "dat-files", titulo: "Archivos", dominio: "datos" },
  { carpeta: "dat-embeddings", titulo: "Embeddings", dominio: "datos", exportePlugin: "embeddings" },
  { carpeta: "dat-cdn", titulo: "CDN", dominio: "datos" },
  { carpeta: "dat-cuturl", titulo: "Acortador de URLs", dominio: "datos" },
  { carpeta: "dat-rag", titulo: "RAG (índice compartido)", dominio: "datos" },
  { carpeta: "sis-views", titulo: "Vistas por plantilla", dominio: "sistema" },
  { carpeta: "sis-apps", titulo: "Apps", dominio: "sistema" },
  { carpeta: "sis-mcp", titulo: "MCP (Model Context Protocol)", dominio: "sistema" },
  { carpeta: "sis-voice", titulo: "Voz", dominio: "sistema" },
  // El WebSocket NO es un plugin JSON (es el contrato en vivo): su hoja sale de la misma plantilla, con su definición vacía.
  { carpeta: "sis-websocket", titulo: "WebSocket", dominio: "sistema" },
];

/**
 * El alias de un plugin: el nombre de la carpeta sin el prefijo de dominio, en camelCase (`com-attention` → `atencion`).
 * Es el nombre de la variable en los ejemplos y la base de los nombres de los exportes (`<alias>Plugin`, `<alias>Server`).
 */
export function aliasOf(folder: string): string {
  const withoutPrefix = folder.split("-").slice(1).join("-");
  return withoutPrefix.split("-").map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join("");
}

/** La raíz del repo (el script vive en `tools/`). */
const ROOT = new URL("../", import.meta.url);

/** El SHA de DER que se pone en los ejemplos de consumo (el consumidor fija el SHA: no hay alias). */
export const SHA_EXAMPLE = "2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1";

/** Los nombres viejos de la hoja (las hojas temáticas que se fundieron en ella): siguen siendo enlaces válidos. */
export const ALIAS_OLD: Readonly<Record<string, readonly string[]>> = {
  "id-identity": ["010-Seguridad"],
  "id-permissions": ["180-Permisos"],
  "id-roles": [],
  "com-messages": ["080-Mensajes"],
  "com-reactions": ["090-Calificaciones-y-reacciones"],
  "com-ratings": [],
  "com-notifications": ["110-Notificaciones"],
  "com-attention": ["140-Atencion"],
  "pag-payments": ["210-Pagos"],
  "ops-tks": ["070-Tks", "150-Reportes"],
  "sis-errors": ["040-Errores"],
  "sis-triggers": [],
  "ops-penalizaciones": ["050-Penalizaciones"],
  "dat-files": ["030-Archivos"],
  "dat-embeddings": ["020-Embeddings"],
  "dat-cdn": ["230-CDN"],
  "dat-cuturl": ["240-Cuturl"],
  "dat-rag": ["250-RAG"],
  "sis-views": ["260-Vistas-roles-y-JWT"],
  "sis-apps": ["190-Apps"],
  "sis-voice": ["160-Voz"],
};

/** La carpeta (dentro de `docs/`) donde vive la hoja de cada plugin. */
export const FOLDER_HOJAS = "050-Plugins";

/** La carpeta (dentro de `docs/`) donde viven los diagramas entidad-relación. */
export const FOLDER_ER = "999-Adjuntos/er";

/** La ruta (relativa al repo) de la hoja de un plugin. */
export function routeSheet(folder: string): string { return `docs/${FOLDER_HOJAS}/${folder}.md`; }

/** La ruta (relativa al repo) del SVG del diagrama entidad-relación de un plugin. */
export function routeSvgEr(folder: string): string { return `docs/${FOLDER_ER}/${folder}.svg`; }

/**
 * El `PluginDef` y las entidades de un plugin (leídos de su módulo; `null` si no es un plugin JSON).
 * Se devuelve como TUPLA (`[def, entidades]`): con un objeto, el motor perdía la propiedad `crudas` al
 * salir del módulo (la hoja salía sin diagrama y el generador de ER se caía).
 */
export async function defOf(folder: string): Promise<readonly [def: PluginDef, crudas: Entity<any>[]] | null> {
  const mod = await import(new URL(`../src/03-plugins/${routePlugin(folder)}/index.ts`, import.meta.url).href);
  const { def } = defOfModule(mod as Record<string, unknown>, aliasOf(folder));
  const crudas: Entity<any>[] = Object.entries(def.entities ?? {}).map(([key, e]) => pluginEntity(def, key, e as never));
  registry.clear();
  return [def, crudas];
}

/** El resumen de las entidades de un plugin (lo que la hoja y el diagrama necesitan). */
export function summaryOf(def: PluginDef, crudas: Entity<any>[]): EntityPlugin[] {
  return crudas.map((entity, i) => {
    const e = Object.values(def.entities ?? {})[i] as { name?: string; exposed?: boolean };
    return {
      nombre: entity.name,
      tabla: entity.table,
      singular: entity.singularPath.join("/"),
      plural: entity.pluralPath.join("/"),
      columnas: entity.meta.persisted.map((c) => ({ nombre: c, tipo: entity.meta.column(c).type })),
      crud: e.exposed !== false,
    };
  });
}

/** Los ficheros y carpetas de primer nivel de un plugin (su código). */
function filesOf(folder: string): string[] {
  const dir = new URL(`../src/03-plugins/${routePlugin(folder)}/`, import.meta.url);
  return readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).sort();
}

/** Las skills de los agentes de un plugin: `agents/skills/<alias>.md` (y los nombres anteriores de su hoja) si existen. */
function skillsOf(folder: string): string[] {
  const candidatos = [aliasOf(folder), folder.split("-").slice(1).join("-")];
  return [...new Set(candidatos)].map((n) => `${n}.md`).filter((n) => existsSync(new URL(`agents/skills/${n}`, ROOT)));
}

/** El contexto de una hoja: todo lo que las secciones necesitan, inferido del plugin cargado. */
export function contextOf(c: Loaded, todos: readonly Loaded[], exportePlugin?: string): ContextSheet {
  const alias = aliasOf(c.carpeta);
  const exporte = exportePlugin ?? `${alias}Plugin`;
  return {
    carpeta: c.carpeta,
    alias,
    ruta: routePlugin(c.carpeta),
    titulo: c.titulo,
    dominio: c.dominio,
    cargado: c,
    fuente: sourceRica(c, todos),
    humano: humanoOf(c.carpeta) ?? { "Qué resuelve": "", "Cuándo usarlo": "", "Configuración": "", "Permisos y seguridad": "", "Rutas": "", "Ejemplos": "", "Detalle y reglas": "" },
    exporte,
    importPlugin: exporte === `${alias}Plugin` ? `import { ${exporte} }` : `import { ${exporte} as ${alias}Plugin }`,
    sha: SHA_EXAMPLE,
    skills: skillsOf(c.carpeta),
    viejos: [...(ALIAS_OLD[c.carpeta] ?? [])],
    archivos: filesOf(c.carpeta),
    estatico: existsSync(new URL(routeSvgEr(c.carpeta), ROOT)) && c.entidades.length > 0,
    esJson: Object.keys(c.def.entities ?? {}).length + Object.keys(c.def.irregularPaths ?? {}).length + Object.keys(c.def.rootPaths ?? {}).length > 0,
  };
}

/** La hoja completa de un plugin: el frontmatter, el título y las secciones de la plantilla en su orden fijo. */
export function sheetOf(x: ContextSheet): string {
  const l: string[] = ["---", `title: ${x.titulo}`, `tags: [plugin, ${x.carpeta}, der]`, `aliases: [${[x.carpeta, x.alias, ...x.viejos].join(", ")}]`, "---", "", `# ${x.titulo}`, ""];
  for (const seccion of FUNCIONES_SECCION) l.push(...seccion(x));
  return l.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** El `src/03-plugins/README.md`: el mapa plugin → hoja (en `src/` solo hay código). */
export function readmeOfSrc(): string {
  const l: string[] = [];
  l.push("---");
  l.push("title: Plugins de DER · mapa de la documentación");
  l.push("tags: [plugins, der, mapa]");
  l.push("aliases: [plugins, mapa-de-plugins]");
  l.push("---");
  l.push("");
  l.push("# Plugins de DER");
  l.push("");
  l.push("En `src/` solo hay código. La documentación de cada plugin vive en `docs/050-Plugins/<plugin>.md` y se lee en el visor único (`docs/index.html`).");
  l.push("");
  l.push("> **El canal de bots ya no está en DER**: los plugins `canal` (referencia) y `canal-vps` (canónico) se mudaron al repo");
  l.push("> público `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`). La entrada es `agents/notas/100-Canal.md`.");
  l.push("");
  l.push("| Carpeta | Título | Dominio | Hoja |");
  l.push("|---|---|---|---|");
  for (const { carpeta: folder, titulo: title, dominio: domain } of PLUGINS) {
    l.push(`| \`${routePlugin(folder)}/\` | ${title} | ${domain} | [[${folder}]] |`);
  }
  l.push("");
  return l.join("\n");
}

/**
 * Las hojas del libro (rutas relativas a `docs/`, en orden de lectura): las que hay en el disco, con `README.md` primero.
 * Es la lista que consume el visor (`docs/index.html`).
 */
export function hojasOfLibro(): string[] {
  const out: string[] = [];
  const folder = (rel: string): string[] => {
    const dir = new URL(rel, new URL("docs/", ROOT));
    const names: string[] = [];
    for (const e of Deno.readDirSync(dir)) {
      if (e.isDirectory) names.push(...folder(`${rel}${e.name}/`));
      else if (e.name.endsWith(".md")) names.push(`${rel}${e.name}`);
    }
    return names;
  };
  for (const e of Deno.readDirSync(new URL("docs/", ROOT))) {
    if (e.isDirectory) out.push(...folder(`${e.name}/`));
    else if (e.name.endsWith(".md")) out.push(e.name);
  }
  out.sort((a, b) => (a === "README.md" ? -1 : b === "README.md" ? 1 : a.localeCompare(b, "es")));
  return out;
}

/** Escribe la lista de hojas del visor en `docs/index.html` (el bloque `application/json`). */
export function writeIndex(): string {
  const route = new URL("docs/index.html", ROOT);
  const html = Deno.readTextFileSync(route);
  const hojas = hojasOfLibro();
  const bloque = `<script type="application/json" id="lista">\n${JSON.stringify(hojas, null, 2)}\n</script>`;
  // El bloque se busca por su etiqueta; si el texto sale igual (la lista ya estaba al día), no hay error.
  const pattern = /<script type="application\/json"[^>]*>[\s\S]*?<\/script>/;
  if (!pattern.test(html)) throw new Error("docs/index.html: no se encontró el bloque de la lista de hojas");
  writeFileSync(route, html.replace(pattern, bloque), "utf-8");
  return `docs/index.html (${hojas.length} hojas)`;
}

/** Carga todos los plugins del repo (cada uno con sus entidades y rutas), para poder dibujar las relaciones entre ellos. */
export async function loadTodos(): Promise<Loaded[]> {
  const out: Loaded[] = [];
  for (const { carpeta: folder, titulo: title, dominio: domain } of PLUGINS) out.push(await load(folder, title, domain, new URL(`../src/03-plugins/${routePlugin(folder)}/index.ts`, import.meta.url), aliasOf(folder)));
  return out;
}

/** Genera la documentación de TODOS los plugins (las hojas, el índice del visor y el mapa de `src/`). */
export async function generate(): Promise<string[]> {
  const escritos: string[] = [];
  const todos = await loadTodos();
  const faltas = PLUGINS.flatMap(({ carpeta }) => faltasHumano(humanoOf(carpeta)).map((f) => `${carpeta}: ${f}`));
  if (faltas.length) throw new Error(`falta el texto humano de la plantilla:\n${faltas.join("\n")}`);
  for (const { carpeta, exportePlugin } of PLUGINS) {
    const c = todos.find((x) => x.carpeta === carpeta)!;
    const md = sheetOf(contextOf(c, todos, exportePlugin));
    mkdirSync(new URL(`docs/${FOLDER_HOJAS}/`, ROOT), { recursive: true });
    writeFileSync(new URL(routeSheet(carpeta), ROOT), md, "utf-8");
    escritos.push(routeSheet(carpeta));
  }
  const readme = new URL("src/03-plugins/README.md", ROOT);
  writeFileSync(readme, readmeOfSrc(), "utf-8");
  escritos.push("src/03-plugins/README.md");
  escritos.push(writeIndex());
  return escritos;
}

if (import.meta.main) {
  const escritos = await generate();
  console.log(`Documentación de plugins generada (${escritos.length} ficheros).`);
}
