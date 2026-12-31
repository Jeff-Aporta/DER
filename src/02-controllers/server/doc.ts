/**
 * Documentación servida por los controllers (`/doc` y `/doc?v=1`).
 *
 * - La base es SIEMPRE el md autogenerado (contrato de la entidad / índice del API).
 * - El controller (o el router) puede definir fuentes `.md` (ruta local, `file:` o URL; indistinto) que se
 *   CONCATENAN como secciones al final (sus encabezados bajan un nivel).
 * - `plural/doc` → ese markdown compuesto, en texto plano.
 * - `plural/doc?v=1` → HTML con `<docs-book>` (kit is-webcomponents y sus plugins por CDN, pineados por SHA).
 * Mismo patrón de página que `ISS-AyudasCPIA/docs/index.html`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { componentsPayload, entityRoutes, erDomainPayload, routeSequencePayload, routeVectorPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import type { RichSource } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import type { ColumnDef, PropagationSpec } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { diagramPayloads } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import type { DocSheet, DocViewOptions } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** Pin del kit iswc (el mismo que usa ISS en su `docs/index.html`). */
export const ISWC_PIN = "bf4028d1d8f538a32ad7b5b30e16e8fb465c581b";
/** Punto de entrada de la documentación de esta librería. */
const LIB_DOCS = "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md";

const URL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Lee una fuente `.md`: http(s) por fetch, `file:` o ruta local por el sistema de archivos. */
export async function readDocSource(source: string, base?: string | URL): Promise<string> {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`doc: ${source} respondió ${res.status}`);
    return await res.text();
  }
  // node: se importa en diferido: el core carga en runtimes sin sistema de archivos (Workers) si no hay fuentes locales.
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  if (source.startsWith("file:")) return await readFile(fileURLToPath(source), "utf8");
  if (base instanceof URL || (typeof base === "string" && URL_RE.test(base))) {
    return await readDocSource(new URL(source, base).href);
  }
  const { isAbsolute, resolve } = await import("node:path");
  const { cwd } = await import("node:process");
  const path = isAbsolute(source) ? source : resolve(base ?? cwd(), source);
  return await readFile(path, "utf8");
}

/** Slug legible para el nombre de una hoja (el visor lo usa como título). */
function slug(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Baja un nivel todos los encabezados (`#` → `##`, hasta `######`), sin tocar bloques de código. */
export function demoteHeadings(md: string): string {
  let fence = false;
  return md.split(/\r?\n/).map((line) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) return line;
    return line.replace(/^(#{1,5})(\s)/, "#$1$2");
  }).join("\n");
}

/** Markdown compuesto: el autogenerado como base y cada fuente concatenada como sección. */
export function composeDoc(base: string, sections: string[]): string {
  const parts = [base.trimEnd(), ...sections.map((s) => demoteHeadings(s.trim()))].filter(Boolean);
  return parts.join("\n\n") + "\n";
}

/** Lee las fuentes `.md` (en orden) y las concatena como secciones sobre el md autogenerado. */
export async function composeFromSources(base: string, sources: string[], docBase?: string | URL): Promise<string> {
  const sections = await Promise.all(sources.map((s) => readDocSource(s, docBase)));
  return composeDoc(base, sections);
}

const cell = (v: unknown): string => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

function columnNotes(c: ColumnDef): string {
  const notes: string[] = [];
  if (c.autoincrement) notes.push("autoincrement");
  if (c.b36) notes.push("id en base 36 (lo pone el motor)");
  if (c.unique) notes.push("unique");
  if (c.virtual) notes.push("virtual (calculada en el server)");
  if (c.length) notes.push(`máx ${c.length}`);
  if (c.enum) notes.push(`uno de: ${c.enum.join(", ")}`);
  if (c.zod) notes.push("molde Zod");
  if (c.sequence) notes.push(c.sequence === true || !c.sequence.scope ? "secuencia" : `secuencia por ${c.sequence.scope.join(", ")}`);
  return notes.join("; ");
}

/** Dominio de una entidad: el plugin que sirve su ruta, o la app que la define. */
export function dominioDe(e: Entity<any>): string {
  return registry.rutasPlugin()[e.pluralPath.join("/")] ?? "app";
}

const nombreDominio = (d: string): string => (d === "app" ? "la app" : `plugin ${d}`);

/** La fuente rica de la hoja de una entidad: ella y sus vecinas de su dominio; las de otros dominios, como ajenas. */
function fuenteDe(entity: Entity<any>, vecinas: Entity<any>[], _table: string): RichSource {
  const propio = dominioDe(entity);
  return {
    name: propio === "app" ? "API" : `plugin ${propio}`,
    domain: propio === "app" ? "la app" : propio,
    entities: [entity, ...vecinas.filter((v) => dominioDe(v) === propio)],
    foreign: vecinas.filter((v) => dominioDe(v) !== propio),
    domainOf: (e) => nombreDominio(dominioDe(e)),
    focus: entity.name,
    routes: entityRoutes(entity).map((r) => ({ ...r, entity: entity.name })),
    engine: "SQL",
  };
}

/** ER por dominios: la base, el dominio con la entidad resaltada y los dominios ajenos aparte. */
function erSection(entity: Entity<any>, vecinas: Entity<any>[], table: string): string[] {
  const payload = erDomainPayload(fuenteDe(entity, vecinas, table));
  return ["## Diagrama entidad-relación", "", "La entidad (en su propio cajón), las demás tablas de su dominio y, aparte, las de otros dominios con las que se relaciona. Una relación y su inversa son una sola línea.", "", "```iswc-er diagram-style=paradigm color=viewer", prettyJson(payload), "```", ""];
}

/** Componentes: quién consume la entidad, quién la sirve, dónde se guarda y con qué dominios se relaciona. */
function componentsSection(entity: Entity<any>, vecinas: Entity<any>[], table: string): string[] {
  const src = fuenteDe(entity, vecinas, table);
  const payload = componentsPayload({ ...src, entities: [entity] });
  return ["## Diagrama de componentes", "", "Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.", "", "```iswc-component-diagram diagram-style=paradigm", prettyJson(payload), "```", ""];
}

/** Una ruta enriquecida por acción (carriles por contexto) y su secuencia derivada, el enriquecido primero. */
function routesFlowSection(entity: Entity<any>, vecinas: Entity<any>[], table: string, rows: readonly (readonly string[])[]): string[] {
  // las mismas filas de la tabla «Rutas» (con su prefijo real), menos las de la propia doc
  const routes = rows.filter(([n]) => n !== "doc" && n !== "docView").map(([name, method, path]) => ({ name: name!, method: method!, path: path!, entity: entity.name, hooks: name === "post" || name === "put" ? Object.keys(entity.hooks).filter((h) => h === (name === "post" ? "prePost" : "prePut")) : [] }));
  const src = { ...fuenteDe(entity, vecinas, table), routes };
  const out = ["## Rutas ilustradas", "", "Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base), y en la pestaña de al lado la misma ruta como secuencia.", ""];
  for (const r of src.routes) {
    out.push(`### ${r.name} · \`${r.method} ${r.path}\``, "", "---", "", '```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"', prettyJson(routeVectorPayload(src, r)), "```", "", '```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"', prettyJson(routeSequencePayload(src, r)), "```", "", "---", "");
  }
  return out;
}

/** ¿Alguna relación de `e` apunta a la entidad `nombre`? */
function apuntaA(e: Entity<any>, nombre: string): boolean {
  return Object.values(e.meta.relations).some((r) => {
    if (typeof r.target === "string") return r.target === nombre;
    try {
      return resolvePojo(r.target).name === nombre;
    } catch {
      return false;
    }
  });
}

/** Markdown del contrato de una entidad, generado desde la definición compartida. */
export function entityContractMd(
  entity: Entity<any>,
  opts: {
    table?: string;
    basePath?: string;
    entities?: Entity<any>[];
    propagations?: PropagationSpec;
    diagram?: boolean;
    /** ¿El server expone `plural/cfg`? (necesita la tabla de cfg). Default: si la entidad define `cfg`. */
    cfg?: boolean;
  } = {},
): string {
  const meta = entity.meta;
  const base = (opts.basePath ?? "").replace(/\/+$/, "");
  const S = `${base}/${entity.singularPath.join("/")}`;
  const L = `${base}/${entity.pluralPath.join("/")}`;
  const P = meta.pks.map((k) => `{${k}}`).join("/");
  const out: string[] = [];
  out.push(`# ${entity.singular} · ${entity.plural}`, "");
  out.push(
    `> Contrato generado por Controllers desde la definición compartida de la entidad.` +
      (opts.table ? ` Tabla: \`${opts.table}\`.` : "") + ` Librería: [docs](${LIB_DOCS}).`,
    "",
  );

  out.push("## Rutas", "", "| acción | método | ruta | parámetro |", "| --- | --- | --- | --- |");
  const rows: [string, string, string, string][] = [
    ["get", "GET", `${S}/${P}`, "pks (`?include=<json>`)"],
    ["post", "POST", S, "pojo (body)"],
    ["put", "PUT", `${S}/${P}`, `pojo parcial (body) · modo \`${meta.schema.put ?? "insert"}\``],
    ["delete", "DELETE", `${S}/${P}`, "pks"],
    ["list", "GET", L, "—"],
    ["query", "GET", `${L}?q=<QuerySpec en base64url>`, "QuerySpec (sin `q` es `list`)"],
    ["postList", "POST", L, "pojo[]"],
    ["putList", "PUT", L, "pojo[]"],
    ["deleteList", "DELETE", L, "pojo[] (pks)"],
  ];
  for (const [name, ep] of Object.entries(entity.endpoints)) {
    const seg = ep.path ?? name;
    rows.push([
      name,
      ep.method,
      ep.scope === "one" ? `${S}/${P}/${seg}` : `${L}/${seg}`,
      `${ep.scope === "one" ? "pojo" : "pojo[]"} → ${ep.returns ?? "json"}`,
    ]);
  }
  const conCfg = opts.cfg ?? Boolean(entity.def.cfg);
  if (conCfg) {
    rows.push(["getCfg", "GET", `${L}/cfg`, "→ JSON de la entidad"]);
    rows.push(["putCfg", "PUT", `${L}/cfg`, "JSON parcial (`Obj.update`) → JSON"]);
  }
  rows.push(["doc", "GET", `${L}/doc`, "→ markdown"], ["docView", "GET", `${L}/doc?v=1`, "→ HTML"]);
  for (const r of rows) out.push(`| ${r.map(cell).join(" | ")} |`);
  out.push("", "Cualquier acción admite su variante Server-Sent Events agregando `/sse` (si el server la define).", "");

  if (meta.schema.description) out.push(meta.schema.description, "");
  out.push("## Columnas", "", "| campo | tipo | pk | nulo | default | descripción | notas |", "| --- | --- | --- | --- | --- | --- | --- |");
  for (const [k, c] of Object.entries(meta.columns)) {
    const isPk = meta.pks.includes(k);
    const nullable = !isPk && c.nullable !== false;
    const def = c.default === undefined ? "" : typeof c.default === "object" && c.default !== null
      ? `SQL: ${c.default.sql}`
      : JSON.stringify(c.default);
    out.push(`| ${[k, c.type, isPk ? "sí" : "", nullable ? "sí" : "no", def, c.description ?? "", columnNotes(c)].map(cell).join(" | ")} |`);
  }
  out.push("");

  const rels = Object.entries(meta.relations);
  const relationTargets = new Set<string>([entity.name]);
  if (rels.length) {
    out.push("## Relaciones", "", "| relación | tipo | destino | on |", "| --- | --- | --- | --- |");
    for (const [k, r] of rels) {
      let target = typeof r.target === "string" ? r.target : "";
      try {
        target ||= resolvePojo(r.target).name;
      } catch { /* sin resolver */ }
      if (target) relationTargets.add(target);
      const on = Object.entries(r.on).map(([a, b]) => `${a} = ${b}`).join(", ");
      out.push(`| ${[k, r.kind === "many" ? "1:N (arreglo)" : "1:1 (objeto)", target, on].map(cell).join(" | ")} |`);
    }
    out.push("", "Se incluyen con `include` (JData): `true`, objeto anidado o `\"*\"` para todas.", "");
  }

  const vivo = entity.def.vivo;
  if (vivo) {
    out.push("## Vivo (el canal en vivo)", "");
    const lee = vivo.lee ?? [];
    out.push(`- Se lee por el socket: ${lee.length ? lee.map((a) => `\`${a}\``).join(", ") : "nada"}.`);
    const avisa = Object.entries(vivo.avisa ?? {});
    if (avisa.length) {
      const partes = avisa.map(([accion, conf]) => {
        const lleva = conf.lleva?.length ? ` (lleva: ${conf.lleva.map((c) => `\`${c}\``).join(", ")})` : "";
        const si = conf.si?.length ? ` (solo si cambia: ${conf.si.map((c) => `\`${c}\``).join(", ")})` : "";
        return `\`${accion}\`${lleva}${si}`;
      });
      out.push(`- Avisa al escribir: ${partes.join(", ")}.`);
    }
    out.push(`- Para recibirlo hay que poder hacer \`${vivo.ve ?? "get"}\`.`);
    if (vivo.sala?.length) out.push(`- Le interesa a: ${vivo.sala.map((s) => `\`${s}\``).join(", ")}.`);
    for (const notificacion of vivo.notifica ?? []) {
      out.push(`- Además se notifica: \`${notificacion.cuando}\` → \`${notificacion.tipo}\` (lo protege \`${notificacion.ve ?? vivo.ve ?? "get"}\`).`);
    }
    out.push("");
  }

  if (opts.diagram !== false) {
    // La entidad y sus vecinas en los dos sentidos: a las que apunta y las que la apuntan a ella.
    const pool = opts.entities ?? registry.entities().map((r) => r.entity);
    const vecinas = pool.filter((e) => e !== entity && (relationTargets.has(e.name) || apuntaA(e, entity.name)));
    out.push(...erSection(entity, vecinas, opts.table ?? entity.plural));
    out.push(...componentsSection(entity, vecinas, opts.table ?? entity.plural));
    out.push(...routesFlowSection(entity, vecinas, opts.table ?? entity.plural, rows));
  }

  out.push("## Consulta", "");
  out.push(`- \`list()\` columnas: ${entity.listFields.map((c) => `\`${c}\``).join(", ")}.`);
  out.push(`- \`query()\` pageSize ${entity.pageSize} (máx ${entity.maxPageSize}); orden por defecto: pks.`);
  if (entity.def.getInclude) out.push(`- \`get()\` include por defecto: \`${JSON.stringify(entity.def.getInclude)}\`.`);
  out.push(`- \`put\` singular: el cuerpo se aplica sobre el registro actual en modo \`${meta.schema.put ?? "insert"}\` (\`schema.put\`).`);
  if (conCfg) {
    out.push("- `plural/cfg`: configuración de la entidad (valores por defecto), tipada con su molde Zod; el PUT sólo ajusta llaves que el molde define (`Obj.update`). Los singulares no tienen `/cfg`.");
  }
  const hooks = Object.keys(entity.hooks);
  if (hooks.length) out.push(`- Verificaciones compartidas: ${hooks.map((h) => `\`${h}\``).join(", ")}.`);
  out.push("");
  return out.join("\n");
}

const json = (v: unknown): string =>
  JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** JSON indentado y seguro para incrustar en markdown. */
const prettyJson = (v: unknown): string => JSON.stringify(v, null, 2).replace(/</g, "\\u003c");

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Plugins del kit que usa la vista, fijados por SHA de 40 (`tipo: componentes`: solo se bajan estos tags). */
export const DOC_PLUGINS = [
  { usuario: "Jeff-Aporta", repo: "iswc-ui-kit", sha: "dc361a07da9ad03fa31256f58548339ce7be7b56", tipo: "componentes", tags: ["iswc-button", "iswc-drawer", "iswc-split-panel", "iswc-copy-button", "iswc-code", "iswc-theme-toggle", "iswc-palette-selector", "iswc-input", "iswc-tab-group", "iswc-tab", "iswc-tab-panel"] },
  { usuario: "Jeff-Aporta", repo: "iswc-docs-kit", sha: "d5090de10293ffc58ffb9cdfaabd158197fc3f32", tipo: "componentes", tags: ["docs-book", "docs-layout"] },
  { usuario: "Jeff-Aporta", repo: "iswc-data-kit", sha: "b5953251b4d4fe74c4d84d4674605de7fced4c6c", tipo: "componentes", tags: ["iswd-er-diagram", "iswd-class-diagram", "iswd-component-diagram", "iswd-flowchart", "iswd-sequence-diagram"] },
] as const;

/**
 * Página HTML con `<docs-book>` (el mismo visor del libro de DER y de los demos) y las hojas embebidas.
 * El libro se crea por script con sus hojas ya adentro (`script type="text/markdown"` con `data-ruta`),
 * antes de que el loader defina el tag; los diagramas ` ```iswc-er ` los dibuja el plugin de diagramas.
 */
export function vaultHtml(sheets: DocSheet[], title: string, view: DocViewOptions = {}): string {
  const pin = view.pin ?? ISWC_PIN;
  if (!/^[0-9a-f]{40}$/.test(pin)) throw new Error("docView.pin debe ser un SHA de 40 caracteres");
  const cdn = `https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${pin}/dist/cdn`;
  const theme = view.theme ?? "light";
  const palette = view.palette ?? "delfin";
  const main = sheets[0]?.path ?? "README.md";
  return [
    "<!DOCTYPE html>",
    `<html lang="es" data-theme="${escapeHtml(theme)}" data-palette="${escapeHtml(palette)}">`,
    "<head>",
    "  <meta charset=\"UTF-8\">",
    "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    `  <title>${escapeHtml(title)}</title>`,
    "  <meta name=\"robots\" content=\"noindex\">",
    "  <style>",
    "    /* El visor ocupa la ventana: el scroll es del panel central, no de la página. */",
    "    html, body { margin: 0; block-size: 100%; overflow: hidden; }",
    "  </style>",
    "</head>",
    "<body>",
    `  <script type="application/json" id="doc-data">${json({ title, main, sheets })}</script>`,
    `  <script type="application/json" data-iswc-plugin>${json(DOC_PLUGINS)}</script>`,
    "  <script type=\"module\">",
    "    const data = JSON.parse(document.getElementById('doc-data').textContent);",
    "    const book = document.createElement('docs-book');",
    "    book.setAttribute('brand', data.title);",
    "    book.setAttribute('icon', 'mdi:database-cog');",
    "    book.setAttribute('main', data.main);",
    "    // la lista de hojas es el PRIMER bloque JSON del libro",
    "    const lista = document.createElement('script');",
    "    lista.type = 'application/json';",
    "    lista.textContent = JSON.stringify(data.sheets.map((s) => s.path));",
    "    const tema = document.createElement('iswc-theme-toggle');",
    "    tema.slot = 'cabecera';",
    "    tema.setAttribute('scope', 'root');",
    "    tema.setAttribute('dark', 'true');",
    "    tema.setAttribute('aria-label', 'Cambiar entre claro y oscuro');",
    "    const paleta = document.createElement('iswc-palette-selector');",
    "    paleta.slot = 'cabecera';",
    "    paleta.setAttribute('scope', 'root');",
    "    paleta.setAttribute('aria-label', 'Elegir paleta');",
    "    book.append(tema, paleta, lista);",
    "    for (const s of data.sheets) {",
    "      const md = document.createElement('script');",
    "      md.type = 'text/markdown';",
    "      md.dataset.ruta = s.path;",
    "      md.textContent = s.content;",
    "      book.append(md);",
    "    }",
    "    document.body.append(book);",
    `    const { iswcLoader: L } = await import('${cdn}/core/loader.min.mjs');`,
    "    await Promise.all([L.loadPageStyles(['iswc-palettes-default']), L.cargarDeclarativos()]);",
    "    await L.observar();",
    "  </script>",
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** Índice general del API: una línea por entidad con sus rutas de documentación y su contrato. */
export function apiIndexMd(
  entities: Entity<any>[],
  basePath = "",
  opts: { title?: string; propagations?: PropagationSpec; diagram?: boolean } = {},
): string {
  const base = basePath.replace(/\/+$/, "");
  const out: string[] = ["# API · Documentación", ""];
  out.push(
    `> Generado por Controllers. Cada entidad expone \`plural/doc\` (markdown) y \`plural/doc?v=1\` (vista).` +
      ` Librería: [docs](${LIB_DOCS}).`,
    "",
    "| entidad | singular | plural | doc | hoja |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const e of entities) {
    const L = e.pluralPath.join("/");
    out.push(
      `| ${cell(e.name)} | \`${base}/${e.singularPath.join("/")}\` | \`${base}/${L}\` | \`${base}/${L}/doc\` | [${cell(e.plural)}](${entitySheetPath(e)}) |`,
    );
  }
  out.push("");
  if (opts.diagram !== false) {
    const { er, class: cls } = diagramPayloads(entities, {
      ...(opts.title !== undefined ? { title: opts.title } : {}),
      ...(opts.propagations !== undefined ? { propagations: opts.propagations } : {}),
    });
    out.push(
      "## Diagrama entidad-relación",
      "",
      "Todas las entidades documentadas del API y cómo se relacionan.",
      "",
      "```iswc-er diagram-style=paradigm color=viewer",
      prettyJson(er),
      "```",
      "",
      "## Diagrama de clases",
      "",
      "```iswc-class diagram-style=paradigm",
      prettyJson(cls),
      "```",
      "",
    );
  }
  return out.join("\n");
}

/** Ruta de la hoja de una entidad en el libro (`productos.md`, `pedido-lineas.md`). */
export function entitySheetPath(entity: Entity<any>): string {
  return `${slug(entity.plural) || slug(entity.name) || "entidad"}.md`;
}
