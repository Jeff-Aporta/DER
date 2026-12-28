/**
 * `agents/scripts/docs/docs-plugins.ts` — la documentación de CADA plugin vive en `docs/050-Plugins/<plugin>.md` (una hoja por
 * plugin) y su fuente JSON del diagrama de tablas en `docs/999-Adjuntos/er/fuentes/<plugin>.json`.
 *
 * ```bash
 * deno task docs:plugins        # genera las hojas en docs/050-Plugins/, las fuentes de los ER y el índice del visor
 * deno task er:diagramas         # renderiza los SVG de docs/999-Adjuntos/er/ (usa el kit; necesita el navegador)
 * ```
 *
 * En `src/` NO queda documentación: solo código. La hoja de cada plugin se lee en `docs/050-Plugins/<plugin>.md`
 * (el visor único es `docs/index.html`).
 *
 * La hoja de cada plugin sale de UNA plantilla (`agents/scripts/docs/secciones.ts`: una función por sección, en un
 * orden fijo, con la misma profundidad). Los datos se INFIEREN de la definición del plugin (entidades, rutas, seguridad,
 * SSE, `cfg`, banderas) y los diagramas (ER por dominios, componentes y rutas enriquecidas con su secuencia) los produce
 * `src/01-objects/diagram-rich.ts`. El texto de una persona (qué resuelve, cuándo usarlo, ejemplos, reglas) vive en
 * `agents/scripts/docs/humano/<plugin>.md`. Si una hoja no cumple la plantilla, lo dice la prueba
 * `tests/arch/docs-plugins.test.ts`.
 *
 * El visor (`docs/index.html`) es DECLARATIVO: `<docs-book>` (del plugin `iswc-docs-kit`) trae el armazón, el índice de
 * hojas con buscador, la hoja, el índice de la hoja, el pager y el estado de navegación; la página solo declara la
 * lista de hojas (el bloque `application/json` con `id="lista"`, el PRIMERO del `body`) y los plugins del kit (el
 * bloque `data-iswc-plugin`). El `body` va entero, sin comentarios: lo que se explica aquí, en el script.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { pluginEntity } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { cargar, defDelModulo, fuenteRica } from "./fuente.ts";
import type { Cargado } from "./fuente.ts";
import { faltasHumano, humanoDe } from "./humano.ts";
import { FUNCIONES_SECCION, SECCIONES } from "./secciones.ts";
import type { ContextoHoja } from "./secciones.ts";
import type { EntidadPlugin } from "../construccion/schemas.ts";

export { SECCIONES };

/** La subcarpeta numerada de cada dominio en `src/03-plugins/` (por el prefijo de la carpeta del plugin). */
export const CATEGORIAS_PLUGINS: Readonly<Record<string, string>> = {
  "sis-": "01-sistema",
  "id-": "02-identidad",
  "com-": "03-comunicacion",
  "dat-": "04-datos",
  "ops-": "05-operacion-y-pagos",
  "pag-": "05-operacion-y-pagos",
  "car-": "05-operacion-y-pagos",
};

/** La ruta de un plugin bajo `src/03-plugins/` (`id-identity` → `02-identidad/id-identity`); falla si el prefijo no tiene categoría. */
export function rutaPlugin(carpeta: string): string {
  const prefijo = `${carpeta.split("-")[0]}-`;
  const categoria = CATEGORIAS_PLUGINS[prefijo];
  if (!categoria) throw new Error(`el plugin ${carpeta} no tiene categoría (prefijo ${prefijo})`);
  return `${categoria}/${carpeta}`;
}

/**
 * La carpeta de las pruebas de un plugin: la PROPIA (`tests/plugins/<plugin>/`) si el plugin tiene al menos dos
 * pruebas (una carpeta con un solo fichero se agrupa con las de su dominio, en `tests/plugins/<dominio>/`).
 * `null` si el plugin no tiene pruebas propias.
 */
export function carpetaPruebas(carpeta: string): string | null {
  const propia = new URL(`../../../tests/plugins/${carpeta}/`, import.meta.url);
  if (existsSync(propia)) return carpeta;
  const dominio = rutaPlugin(carpeta).split("/")[0] ?? "";
  if (dominio && existsSync(new URL(`../../../tests/plugins/${dominio}/`, import.meta.url))) return dominio;
  return null;
}

/** Los plugins (por carpeta) de los que se genera la documentación. */
export const PLUGINS: readonly { carpeta: string; titulo: string; dominio: string; exportePlugin?: string }[] = [
  { carpeta: "id-identity", titulo: "Identidad", dominio: "identidad y acceso", exportePlugin: "identity" },
  { carpeta: "id-permisos", titulo: "Permisos (RBAC)", dominio: "identidad y acceso" },
  { carpeta: "id-roles", titulo: "Roles globales y por app", dominio: "identidad y acceso" },
  { carpeta: "com-mensajes", titulo: "Mensajes", dominio: "comunicación" },
  { carpeta: "com-reacciones", titulo: "Reacciones", dominio: "comunicación" },
  { carpeta: "com-calificaciones", titulo: "Calificaciones", dominio: "comunicación" },
  { carpeta: "com-notificaciones", titulo: "Notificaciones", dominio: "comunicación" },
  { carpeta: "com-atencion", titulo: "Atención omnicanal", dominio: "comunicación" },
  { carpeta: "pag-pagos", titulo: "Pagos", dominio: "pagos" },
  { carpeta: "ops-tks", titulo: "Tiquetes", dominio: "operación y soporte" },
  { carpeta: "sis-errores", titulo: "Errores", dominio: "sistema" },
  { carpeta: "sis-disparadores", titulo: "Disparadores", dominio: "sistema" },
  { carpeta: "sis-historial", titulo: "Historial de acciones", dominio: "sistema" },
  { carpeta: "ops-penalizaciones", titulo: "Penalizaciones", dominio: "operación y soporte", exportePlugin: "penalizaciones" },
  { carpeta: "dat-archivos", titulo: "Archivos", dominio: "datos" },
  { carpeta: "dat-embeddings", titulo: "Embeddings", dominio: "datos", exportePlugin: "embeddings" },
  { carpeta: "dat-cdn", titulo: "CDN", dominio: "datos" },
  { carpeta: "dat-cuturl", titulo: "Acortador de URLs", dominio: "datos" },
  { carpeta: "dat-plugins", titulo: "Registro de plugins", dominio: "datos" },
  { carpeta: "dat-rag", titulo: "RAG (índice compartido)", dominio: "datos" },
  { carpeta: "sis-vistas", titulo: "Vistas por plantilla", dominio: "sistema" },
  { carpeta: "sis-apps", titulo: "Apps", dominio: "sistema" },
  { carpeta: "sis-mcp", titulo: "MCP (Model Context Protocol)", dominio: "sistema" },
  { carpeta: "sis-voz", titulo: "Voz", dominio: "sistema" },
  // El WebSocket NO es un plugin JSON (es el contrato en vivo): su hoja sale de la misma plantilla, con su definición vacía.
  { carpeta: "sis-websocket", titulo: "WebSocket", dominio: "sistema" },
];

/**
 * El alias de un plugin: el nombre de la carpeta sin el prefijo de dominio, en camelCase (`com-atencion` → `atencion`).
 * Es el nombre de la variable en los ejemplos y la base de los nombres de los exportes (`<alias>Plugin`, `<alias>Server`).
 */
export function aliasDe(carpeta: string): string {
  const sinPrefijo = carpeta.split("-").slice(1).join("-");
  return sinPrefijo.split("-").map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join("");
}

/** La raíz del repo (el script vive en `agents/scripts/`). */
const RAIZ = new URL("../../../", import.meta.url);

/** El SHA de DER que se pone en los ejemplos de consumo (el consumidor fija el SHA: no hay alias). */
export const SHA_EJEMPLO = "2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1";

/** Los nombres viejos de la hoja (las hojas temáticas que se fundieron en ella): siguen siendo enlaces válidos. */
export const ALIAS_VIEJOS: Readonly<Record<string, readonly string[]>> = {
  "id-identity": ["010-Seguridad"],
  "id-permisos": ["180-Permisos"],
  "id-roles": [],
  "com-mensajes": ["080-Mensajes"],
  "com-reacciones": ["090-Calificaciones-y-reacciones"],
  "com-calificaciones": [],
  "com-notificaciones": ["110-Notificaciones"],
  "com-atencion": ["140-Atencion"],
  "pag-pagos": ["210-Pagos"],
  "ops-tks": ["070-Tks", "150-Reportes"],
  "sis-errores": ["040-Errores"],
  "sis-disparadores": [],
  "ops-penalizaciones": ["050-Penalizaciones"],
  "dat-archivos": ["030-Archivos"],
  "dat-embeddings": ["020-Embeddings"],
  "dat-cdn": ["230-CDN"],
  "dat-cuturl": ["240-Cuturl"],
  "dat-rag": ["250-RAG"],
  "sis-vistas": ["260-Vistas-roles-y-JWT"],
  "sis-apps": ["190-Apps"],
  "sis-voz": ["160-Voz"],
};

/** La carpeta (dentro de `docs/`) donde vive la hoja de cada plugin. */
export const CARPETA_HOJAS = "050-Plugins";

/** La carpeta (dentro de `docs/`) donde viven los diagramas entidad-relación. */
export const CARPETA_ER = "999-Adjuntos/er";

/** La ruta (relativa al repo) de la hoja de un plugin. */
export function rutaHoja(carpeta: string): string { return `docs/${CARPETA_HOJAS}/${carpeta}.md`; }

/** La ruta (relativa al repo) del SVG del diagrama entidad-relación de un plugin. */
export function rutaSvgEr(carpeta: string): string { return `docs/${CARPETA_ER}/${carpeta}.svg`; }

/**
 * El `PluginDef` y las entidades de un plugin (leídos de su módulo; `null` si no es un plugin JSON).
 * Se devuelve como TUPLA (`[def, entidades]`): con un objeto, el motor perdía la propiedad `crudas` al
 * salir del módulo (la hoja salía sin diagrama y el generador de ER se caía).
 */
export async function defDe(carpeta: string): Promise<readonly [def: PluginDef, crudas: Entity<any>[]] | null> {
  const mod = await import(new URL(`../../../src/03-plugins/${rutaPlugin(carpeta)}/index.ts`, import.meta.url).href);
  const { def } = defDelModulo(mod as Record<string, unknown>, aliasDe(carpeta));
  const crudas: Entity<any>[] = Object.entries(def.entities ?? {}).map(([clave, e]) => pluginEntity(def, clave, e as never));
  registry.clear();
  return [def, crudas];
}

/** El resumen de las entidades de un plugin (lo que la hoja y el diagrama necesitan). */
export function resumenDe(def: PluginDef, crudas: Entity<any>[]): EntidadPlugin[] {
  return crudas.map((entidad, i) => {
    const e = Object.values(def.entities ?? {})[i] as { name?: string; exposed?: boolean };
    return {
      nombre: entidad.name,
      tabla: entidad.table,
      singular: entidad.singularPath.join("/"),
      plural: entidad.pluralPath.join("/"),
      columnas: entidad.meta.persisted.map((c) => ({ nombre: c, tipo: entidad.meta.column(c).type })),
      crud: e.exposed !== false,
    };
  });
}

/** Los ficheros y carpetas de primer nivel de un plugin (su código). */
function archivosDe(carpeta: string): string[] {
  const dir = new URL(`../../../src/03-plugins/${rutaPlugin(carpeta)}/`, import.meta.url);
  return readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).sort();
}

/** Las skills de los agentes de un plugin: `agents/skills/<carpeta>.md` o `agents/skills/<alias>.md` (y los nombres anteriores de su hoja) si existen. */
function skillsDe(carpeta: string): string[] {
  const candidatos = [carpeta, aliasDe(carpeta), carpeta.split("-").slice(1).join("-")];
  return [...new Set(candidatos)].map((n) => `${n}.md`).filter((n) => existsSync(new URL(`agents/skills/${n}`, RAIZ)));
}

/** El contexto de una hoja: todo lo que las secciones necesitan, inferido del plugin cargado. */
export function contextoDe(c: Cargado, todos: readonly Cargado[], exportePlugin?: string): ContextoHoja {
  const alias = aliasDe(c.carpeta);
  const exporte = exportePlugin ?? `${alias}Plugin`;
  return {
    carpeta: c.carpeta,
    alias,
    ruta: rutaPlugin(c.carpeta),
    titulo: c.titulo,
    dominio: c.dominio,
    cargado: c,
    fuente: fuenteRica(c, todos),
    humano: humanoDe(c.carpeta) ?? { "Qué resuelve": "", "Cuándo usarlo": "", "Configuración": "", "Permisos y seguridad": "", "Rutas": "", "Ejemplos": "", "Detalle y reglas": "" },
    exporte,
    importPlugin: exporte === `${alias}Plugin` ? `import { ${exporte} }` : `import { ${exporte} as ${alias}Plugin }`,
    sha: SHA_EJEMPLO,
    skills: skillsDe(c.carpeta),
    viejos: [...(ALIAS_VIEJOS[c.carpeta] ?? [])],
    archivos: archivosDe(c.carpeta),
    estatico: existsSync(new URL(rutaSvgEr(c.carpeta), RAIZ)) && c.entidades.length > 0,
    esJson: Object.keys(c.def.entities ?? {}).length + Object.keys(c.def.irregularPaths ?? {}).length + Object.keys(c.def.rootPaths ?? {}).length > 0,
  };
}

/** La hoja completa de un plugin: el frontmatter, el título y las secciones de la plantilla en su orden fijo. */
export function hojaDe(x: ContextoHoja): string {
  const l: string[] = ["---", `title: ${x.titulo}`, `tags: [plugin, ${x.carpeta}, der]`, `aliases: [${[x.carpeta, x.alias, ...x.viejos].join(", ")}]`, "---", "", `# ${x.titulo}`, ""];
  for (const seccion of FUNCIONES_SECCION) l.push(...seccion(x));
  return l.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** El `src/03-plugins/README.md`: el mapa plugin → hoja (en `src/` solo hay código). */
export function readmeDeSrc(): string {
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
  for (const { carpeta, titulo, dominio } of PLUGINS) {
    l.push(`| \`${rutaPlugin(carpeta)}/\` | ${titulo} | ${dominio} | [[${carpeta}]] |`);
  }
  l.push("");
  return l.join("\n");
}

/**
 * Las hojas del libro (rutas relativas a `docs/`, en orden de lectura): las que hay en el disco, con `README.md` primero.
 * Es la lista que consume el visor (`docs/index.html`).
 */
export function hojasDelLibro(): string[] {
  const out: string[] = [];
  const carpeta = (rel: string): string[] => {
    const dir = new URL(rel, new URL("docs/", RAIZ));
    const nombres: string[] = [];
    for (const e of Deno.readDirSync(dir)) {
      if (e.isDirectory) nombres.push(...carpeta(`${rel}${e.name}/`));
      else if (e.name.endsWith(".md")) nombres.push(`${rel}${e.name}`);
    }
    return nombres;
  };
  for (const e of Deno.readDirSync(new URL("docs/", RAIZ))) {
    if (e.isDirectory) out.push(...carpeta(`${e.name}/`));
    else if (e.name.endsWith(".md")) out.push(e.name);
  }
  out.sort((a, b) => (a === "README.md" ? -1 : b === "README.md" ? 1 : a.localeCompare(b, "es")));
  return out;
}

/**
 * Las hojas del libro agrupadas por carpeta: la raíz (`README.md`) abre la lista y detrás cada carpeta,
 * en el orden de lectura. Cada grupo va en una línea de la lista del visor (así la lista queda compacta).
 */
export function sheetsByFolder(sheets: string[]): string[][] {
  const groups: string[][] = [];
  let folder: string | null = null;
  for (const sheet of sheets) {
    const slash = sheet.indexOf("/");
    const current = slash < 0 ? "" : sheet.slice(0, slash);
    if (current !== folder) {
      groups.push([]);
      folder = current;
    }
    groups.at(-1)!.push(sheet);
  }
  return groups;
}

/** El bloque `application/json` de la lista de hojas del visor: una línea por carpeta y sin comentarios. */
export function listBlock(sheets: string[]): string {
  const lines = sheetsByFolder(sheets).map((group) => `        ${group.map((sheet) => JSON.stringify(sheet)).join(", ")}`);
  return `<script type="application/json" id="lista">\n      [\n${lines.join(",\n")}\n      ]\n    </script>`;
}

/** Escribe la lista de hojas del visor en `docs/index.html` (el bloque `application/json`). */
export function escribirIndice(): string {
  const ruta = new URL("docs/index.html", RAIZ);
  const html = Deno.readTextFileSync(ruta);
  const sheets = hojasDelLibro();
  const block = listBlock(sheets);
  // El bloque se busca por su etiqueta; si el texto sale igual (la lista ya estaba al día), no hay error.
  const patron = /<script type="application\/json" id="lista">[\s\S]*?<\/script>/;
  if (!patron.test(html)) throw new Error("docs/index.html: no se encontró el bloque de la lista de hojas");
  // El reemplazo va por función: el texto del bloque nunca se lee como patrón (`$` y demás).
  writeFileSync(ruta, html.replace(patron, () => block), "utf-8");
  return `docs/index.html (${sheets.length} hojas)`;
}

/** Carga todos los plugins del repo (cada uno con sus entidades y rutas), para poder dibujar las relaciones entre ellos. */
export async function cargarTodos(): Promise<Cargado[]> {
  const out: Cargado[] = [];
  for (const { carpeta, titulo, dominio } of PLUGINS) out.push(await cargar(carpeta, titulo, dominio, new URL(`../../../src/03-plugins/${rutaPlugin(carpeta)}/index.ts`, import.meta.url), aliasDe(carpeta)));
  return out;
}

/** Genera la documentación de TODOS los plugins (las hojas, el índice del visor y el mapa de `src/`). */
export async function generar(): Promise<string[]> {
  const escritos: string[] = [];
  const todos = await cargarTodos();
  const faltas = PLUGINS.flatMap(({ carpeta }) => faltasHumano(humanoDe(carpeta)).map((f) => `${carpeta}: ${f}`));
  if (faltas.length) throw new Error(`falta el texto humano de la plantilla:\n${faltas.join("\n")}`);
  for (const { carpeta, exportePlugin } of PLUGINS) {
    const c = todos.find((x) => x.carpeta === carpeta)!;
    const md = hojaDe(contextoDe(c, todos, exportePlugin));
    mkdirSync(new URL(`docs/${CARPETA_HOJAS}/`, RAIZ), { recursive: true });
    writeFileSync(new URL(rutaHoja(carpeta), RAIZ), md, "utf-8");
    escritos.push(rutaHoja(carpeta));
  }
  const readme = new URL("src/03-plugins/README.md", RAIZ);
  writeFileSync(readme, readmeDeSrc(), "utf-8");
  escritos.push("src/03-plugins/README.md");
  escritos.push(escribirIndice());
  return escritos;
}

/** El commit de iswc-docs-kit cuyo script `prerender-diagramas` convierte los bloques vivos en figuras estáticas. */
export const SHA_PRERENDER = "393a39b70d252223db2094af06d205f61ea2a893";

/** Convierte los diagramas vivos de `docs/` en figuras estáticas (json + svg + png + bloque iswc-figura); idempotente. */
export async function prerenderDiagramas(): Promise<void> {
  const indice = readFileSync(new URL("docs/index.html", RAIZ), "utf-8");
  const kit = indice.match(/https:\/\/cdn\.jsdelivr\.net\/gh\/Jeff-Aporta\/is-webcomponents@[0-9a-f]{40}\/dist\/cdn/)?.[0];
  if (!kit) throw new Error("docs/index.html no trae el loader del kit (is-webcomponents@<sha40>)");
  const script = `https://raw.githubusercontent.com/Jeff-Aporta/iswc-docs-kit/${SHA_PRERENDER}/agents/scripts/prerender-diagramas.ts`;
  const carpeta = decodeURIComponent(new URL("docs/", RAIZ).pathname).replace(/^\/([A-Za-z]:)/, "$1");
  const { code } = await new Deno.Command(Deno.execPath(), { args: ["run", "-A", "--no-check", script, "--carpeta", carpeta, `--kit=${kit}`], stdout: "inherit", stderr: "inherit" }).output();
  if (code !== 0) throw new Error(`prerender-diagramas terminó con código ${code}`);
}

if (import.meta.main) {
  const escritos = await generar();
  console.log(`Documentación de plugins generada (${escritos.length} ficheros).`);
  await prerenderDiagramas();
  console.log("Diagramas de docs/ convertidos a figuras estáticas (docs/**/adjuntos/diagramas/).");
}
