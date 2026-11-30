/**
 * `tools/docs-plugins.ts` — genera la documentación de CADA plugin: `doc/README.md` (la hoja homogénea) y
 * `doc/index.html` (el visor con el layout de `docs/index.html`), más la fuente JSON del diagrama de sus tablas.
 *
 * ```bash
 * deno task docs:plugins        # genera los README.md, los index.html y las fuentes de los diagramas
 * deno task docs:plugins:svg    # renderiza los SVG (usa la herramienta del kit is-webcomponents; necesita red)
 * ```
 *
 * La hoja de cada plugin tiene SIEMPRE las mismas secciones (qué es, cuándo usarlo, montar, tablas, rutas,
 * configuración, roles, eventos, ejemplo de consumo, pruebas y la frontera con la app). Si un plugin no cumple la
 * plantilla, lo dice la prueba `tests/arch/docs-plugins.test.ts`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/skills/plugins.md
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { pluginEntity } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { erDiagramPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import type { IrregularPath, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los plugins (por carpeta) de los que se genera la documentación. */
export const PLUGINS: readonly { carpeta: string; titulo: string; dominio: string; exportePlugin?: string; manual?: boolean }[] = [
  { carpeta: "id-identity", titulo: "Identidad", dominio: "identidad y acceso", exportePlugin: "identity" },
  { carpeta: "id-permisos", titulo: "Permisos (RBAC)", dominio: "identidad y acceso" },
  { carpeta: "com-mensajes", titulo: "Mensajes", dominio: "comunicación" },
  { carpeta: "com-reacciones", titulo: "Reacciones", dominio: "comunicación" },
  { carpeta: "com-calificaciones", titulo: "Calificaciones", dominio: "comunicación" },
  { carpeta: "com-notificaciones", titulo: "Notificaciones", dominio: "comunicación" },
  { carpeta: "com-atencion", titulo: "Atención omnicanal", dominio: "comunicación" },
  { carpeta: "com-canal", titulo: "Canal de bots", dominio: "comunicación" },
  { carpeta: "com-canal-vps", titulo: "Canal del VPS", dominio: "comunicación" },
  { carpeta: "pag-pagos", titulo: "Pagos", dominio: "pagos" },
  { carpeta: "ops-tks", titulo: "Tiquetes", dominio: "operación y soporte" },
  { carpeta: "ops-errores", titulo: "Errores", dominio: "operación y soporte" },
  { carpeta: "ops-reportes", titulo: "Reportes", dominio: "operación y soporte" },
  { carpeta: "ops-penalizaciones", titulo: "Penalizaciones", dominio: "operación y soporte", exportePlugin: "penalizaciones" },
  { carpeta: "dat-archivos", titulo: "Archivos", dominio: "datos" },
  { carpeta: "dat-embeddings", titulo: "Embeddings", dominio: "datos", exportePlugin: "embeddings" },
  { carpeta: "dat-cdn", titulo: "CDN", dominio: "datos" },
  { carpeta: "dat-url", titulo: "Acortador de URLs", dominio: "datos" },
  { carpeta: "dat-rag", titulo: "RAG (índice compartido)", dominio: "datos" },
  { carpeta: "sis-apps", titulo: "Apps", dominio: "sistema" },
  { carpeta: "sis-voz", titulo: "Voz", dominio: "sistema" },
  // El WebSocket NO es un plugin JSON (es el contrato en vivo): su hoja se escribe a mano, no se genera.
  { carpeta: "sis-websocket", titulo: "WebSocket", dominio: "sistema", manual: true },
];

/**
 * El alias de un plugin: el nombre de la carpeta sin el prefijo de dominio, en camelCase (`com-canal-vps` → `canalVps`).
 * Es el nombre de la variable en los ejemplos y la base de los nombres de los exportes (`<alias>Plugin`, `<alias>Server`).
 */
export function aliasDe(carpeta: string): string {
  const sinPrefijo = carpeta.split("-").slice(1).join("-");
  return sinPrefijo.split("-").map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join("");
}

/** La raíz del repo (el script vive en `tools/`). */
const RAIZ = new URL("../", import.meta.url);

/** El SHA de DER que se pone en los ejemplos de consumo (el consumidor fija el SHA: no hay alias). */
export const SHA_EJEMPLO = "2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1";

/** El pin del kit en el visor de la documentación (el mismo que `docs/index.html`). */
const PIN_ISWC = "37cc1b34c123ddbbeaad220cbddefd57f832ebe4";

/** Las secciones que TODA hoja de plugin tiene que tener (la plantilla). */
export const SECCIONES = [
  "Qué es",
  "Cuándo usarlo",
  "Montar",
  "Tablas",
  "Rutas",
  "Configuración",
  "Roles",
  "Eventos",
  "Consumo",
  "Pruebas",
  "Frontera con la app",
];

/** El PluginDef que exporta el módulo de un plugin (el JSON transversal). */
function defDelModulo(mod: Record<string, unknown>, nombre: string): PluginDef {
  for (const valor of Object.values(mod)) {
    if (!valor || typeof valor !== "object") continue;
    const v = valor as PluginDef & { entities?: unknown; irregularPaths?: unknown };
    if (typeof v.name !== "string") continue;
    if (v.entities === undefined && v.irregularPaths === undefined) continue;
    return v;
  }
  // Un plugin que no es JSON (el WebSocket: sólo un contrato) se documenta igual, con su definición vacía.
  return { name: nombre, entities: {}, irregularPaths: {} };
}

/** La ruta de una ruta irregular (con sus `{param}`). */
function rutaDe(p: IrregularPath): string {
  return "/" + p.path.split("/").filter(Boolean).join("/");
}

/** La hoja `doc/README.md` del plugin. */
export function hojaDe(carpeta: string, titulo: string, dominio: string, def: PluginDef, entidades: { nombre: string; tabla: string; singular: string; plural: string; columnas: { nombre: string; tipo: string }[]; crud: boolean }[], exportePlugin?: string): string {
  const alias = aliasDe(carpeta);
  const exporte = exportePlugin ?? `${alias}Plugin`;
  // El import del JSON transversal: con alias si su nombre no es `<alias>Plugin` (para que la variable del ejemplo no lo tape).
  const importPlugin = exporte === `${alias}Plugin` ? `import { ${exporte} }` : `import { ${exporte} as ${alias}Plugin }`;
  const server = `${alias}Server`;
  const l: string[] = [];
  l.push("---");
  l.push(`Titulo: ${titulo} · plugin de DER`);
  l.push("Estado: vigente");
  l.push("Autor:");
  l.push(`tags: [plugin, ${carpeta}]`);
  l.push("---");
  l.push("");
  l.push(`# ${titulo}`);
  l.push("");
  l.push(`Plugin \`${def.name}\` del dominio **${dominio}**. Su carpeta es \`src/03-plugins/${carpeta}/\` y sus tablas llevan el prefijo del dominio.`);
  l.push("");
  l.push("## Qué es");
  l.push("");
  l.push(`${def.entities && Object.keys(def.entities).length ? "Entidades: " + Object.keys(def.entities).join(", ") + "." : "No tiene entidades (sirve archivos o contratos)."} Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.`);
  l.push("");
  l.push("## Cuándo usarlo");
  l.push("");
  l.push("- Cuando la app necesita esta capacidad en más de un negocio (es transversal).");
  l.push("- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).");
  l.push("");
  l.push("## Montar");
  l.push("");
  l.push("```ts");
  l.push(`import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";`);
  l.push(`import { ${server} } from "@Jeff-Aporta/DER/src/03-plugins/${carpeta}/server.ts";`);
  l.push("");
  l.push(`const ${alias} = createServer(${server}, { db, cfg: {} });`);
  l.push(`const router = createRouter(ctrls, { basePath: "/api", plugins: [${alias}] });`);
  l.push("await router.seed();");
  l.push("```");
  l.push("");
  l.push("## Tablas");
  l.push("");
  if (entidades.length) {
    l.push("| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |");
    l.push("|---|---|---|---|---|");
    for (const e of entidades) l.push(`| \`${e.tabla}\` | \`${e.nombre}\` | \`${e.singular}\` | \`${e.plural}\` | ${e.columnas.map((c) => `\`${c.nombre}\``).join(", ")} |`);
  } else l.push("Sin tablas: este plugin no guarda datos.");
  l.push("");
  l.push("## Rutas");
  l.push("");
  l.push("| Método | Ruta | Qué hace |");
  l.push("|---|---|---|");
  for (const e of entidades) {
    if (e.crud) {
      l.push(`| GET | /${e.plural} | listar (y \`?q=\` para consultar) |`);
      l.push(`| GET | /${e.singular}/:pk | leer |`);
      l.push(`| POST | /${e.singular} | crear |`);
      l.push(`| PUT | /${e.singular}/:pk | cambiar |`);
      l.push(`| DELETE | /${e.singular}/:pk | borrar |`);
    }
  }
  for (const [nombre, p] of Object.entries(def.irregularPaths ?? {})) l.push(`| ${p.method} | \`${rutaDe(p)}\` | \`${nombre}\` |`);
  l.push("");
  l.push("## Configuración");
  l.push("");
  l.push("La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto).");
  l.push("");
  l.push("## Roles");
  l.push("");
  l.push("Los permisos se resuelven con el plugin `id-permisos` (roles `root`, `admin` y `auditor`, y la matriz rol × acción). Este plugin no tiene su propio sistema de roles: si necesita uno, es que lo que necesita es particular de la app.");
  l.push("");
  l.push("## Eventos");
  l.push("");
  l.push("Los eventos en vivo (WebSocket) los publica el plugin `sis-websocket` con el MISMO contrato en el servidor y en el cliente: `aviso` (servidor → cliente) y `peticion` (cliente → servidor).");
  l.push("");
  l.push("## Consumo");
  l.push("");
  l.push("```ts");
  l.push(`// import map del consumidor (el SHA es fijo: no hay alias)`);
  l.push(`// "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@${SHA_EJEMPLO}/"`);
  l.push(`import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";`);
  l.push(`${importPlugin} from "@Jeff-Aporta/DER/src/03-plugins/${carpeta}/index.ts";`);
  l.push("");
  l.push(`const ${alias} = createClient(${alias}Plugin, { baseUrl: "/api", headers: auth.headers });`);
  l.push("```");
  l.push("");
  l.push("## Pruebas");
  l.push("");
  l.push(`Las pruebas del plugin están en \`tests/plugins/\` y las de la plantilla de esta hoja en \`tests/arch/docs-plugins.test.ts\`.`);
  l.push("");
  l.push("## Frontera con la app");
  l.push("");
  l.push("Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.");
  l.push("");
  return l.join("\n");
}

/** El visor `doc/index.html` del plugin (el mismo layout que `docs/index.html`). */
export function visorDe(titulo: string): string {
  const hojas = JSON.stringify(["README.md"], null, 2);
  return `<html lang="es" data-theme="light" data-palette="delfin">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${titulo} · DER</title>
    <meta name="description" content="Documentación del plugin ${titulo} de DER: qué es, rutas, tablas y configuración.">
    <meta name="robots" content="noindex">
    <style>
      html[data-theme="dark"] { background: #0b0d10; color: #e6e8eb; }
      html[data-theme="light"] { background: #fff; color: #1f2328; }
    </style>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${PIN_ISWC}/dist/cdn/core/is-base.min.css">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${PIN_ISWC}/dist/cdn/core/palettes.min.css">
    <style>
      html, body { margin: 0; height: 100%; }
      body { background: var(--iswc-bg); color: var(--iswc-text); }
      iswc-md-docs-vault { display: block; height: 100vh; height: 100dvh; }
      .marca { display: flex; flex-direction: column; line-height: 1.2; min-width: 0; }
      .marca strong { font: 600 0.94em system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .marca span { font: 0.75em system-ui, sans-serif; color: var(--iswc-text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      iswc-theme-toggle:not(:defined), iswc-palette-selector:not(:defined), iswc-prefs-clear:not(:defined) { visibility: hidden; }
    </style>
    <script type="module">
      import { initApp } from 'https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${PIN_ISWC}/dist/cdn/core/app-init.min.mjs';
      initApp({ theme: 'light', palette: 'delfin' });
    </script>
    <script type="module" src="https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@${PIN_ISWC}/dist/cdn/core/loader.min.mjs"></script>
  </head>
  <body>
    <iswc-md-docs-vault id="vault" main="README.md">
      <div slot="brand" class="marca">
        <strong>DER · ${titulo}</strong>
        <span id="hojaActual">${titulo}</span>
      </div>
      <iswc-prefs-clear slot="actions" scope="cache" color="brand" title="Borrar la caché de esta app y recargar" aria-label="Borrar caché"></iswc-prefs-clear>
      <iswc-palette-selector slot="actions" scope="root" aria-label="Elegir paleta"></iswc-palette-selector>
      <iswc-theme-toggle slot="actions" scope="root" dark="true"></iswc-theme-toggle>
      <script type="application/json">
  ${hojas}
      </script>
    </iswc-md-docs-vault>
    <script type="module">
      for (let i = 0; i < 100 && !globalThis.iswcLoader; i++) await new Promise((r) => setTimeout(r, 30));
      const L = globalThis.iswcLoader;
      if (L) await Promise.all(['iswc-md-docs-vault', 'iswc-theme-toggle', 'iswc-palette-selector', 'iswc-prefs-clear'].map((t) => L.ensure(t).catch(() => false)));
      document.getElementById('vault').addEventListener('iswc-md-docs-vault-page', (e) => {
        document.getElementById('hojaActual').textContent = e.detail.titulo;
        document.title = e.detail.titulo.startsWith("DER") ? e.detail.titulo : \`\${e.detail.titulo} · DER · ${titulo}\`;
      });
    </script>
  </body>
</html>
`;
}

/** Genera la documentación de TODOS los plugins (las hojas, los visores y las fuentes de los diagramas). */
export async function generar(): Promise<string[]> {
  const escritos: string[] = [];
  for (const { carpeta, titulo, dominio, exportePlugin, manual } of PLUGINS) {
    // Un plugin `manual` (el WebSocket: no es un plugin JSON) tiene su hoja escrita a mano: no se genera.
    if (manual) continue;
    const mod = await import(new URL(`../src/03-plugins/${carpeta}/index.ts`, import.meta.url).href);
    const def = defDelModulo(mod as Record<string, unknown>, aliasDe(carpeta));
    const entidades = Object.entries(def.entities ?? {}).map(([clave, e]) => {
      const entidad = pluginEntity(def.name, clave, e as never);
      return {
        nombre: String(e.name ?? `${def.name}.${clave}`),
        tabla: entidad.table,
        singular: entidad.singularPath.join("/"),
        plural: entidad.pluralPath.join("/"),
        columnas: entidad.meta.persisted.map((c) => ({ nombre: c, tipo: entidad.meta.column(c).type })),
        crud: e.exposed !== false,
      };
    });
    const carpetaDoc = new URL(`src/03-plugins/${carpeta}/doc/`, RAIZ);
    mkdirSync(carpetaDoc, { recursive: true });
    writeFileSync(new URL("README.md", carpetaDoc), hojaDe(carpeta, titulo, dominio, def, entidades, exportePlugin), "utf-8");
    writeFileSync(new URL("index.html", carpetaDoc), visorDe(titulo), "utf-8");
    escritos.push(`${carpeta}/doc/README.md`, `${carpeta}/doc/index.html`);
    // la fuente del diagrama de sus tablas (el SVG lo renderiza la herramienta del kit)
    if (entidades.length) {
      const entidades2 = Object.entries(def.entities ?? {}).map(([clave, e]) => pluginEntity(def.name, clave, e as never));
      const payload = erDiagramPayload(entidades2, { title: titulo });
      const fuente = new URL("docs/999-Adjuntos/010-Diagramas/fuentes/", RAIZ);
      mkdirSync(fuente, { recursive: true });
      const slug = `er-${carpeta}`;
      writeFileSync(new URL(`${slug}.json`, fuente), JSON.stringify({ slug, module: "DER", tag: "iswc-er-diagram", script: "diagrams/er-diagram.min.js", attrs: { "diagram-style": "insoft" }, payload }, null, 1), "utf-8");
      escritos.push(`999-Adjuntos/010-Diagramas/fuentes/${slug}.json`);
    }
    registry.clear();
  }
  return escritos;
}

if (import.meta.main) {
  const escritos = await generar();
  console.log(`Documentación de plugins generada (${escritos.length} ficheros).`);
}
