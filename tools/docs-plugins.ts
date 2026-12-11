/**
 * `tools/docs-plugins.ts` — la documentación de CADA plugin vive en `docs/050-Plugins/<plugin>.md` (una hoja por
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
 * La hoja de cada plugin tiene SIEMPRE las mismas secciones (qué es, cuándo usarlo, montar, tablas, rutas,
 * configuración, roles, eventos, ejemplo de consumo, pruebas y la frontera con la app). Si un plugin no cumple la
 * plantilla, lo dice la prueba `tests/arch/docs-plugins.test.ts`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { ambitoDe, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/alias.ts";
import { pluginEntity } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { IrregularPath, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La subcarpeta numerada de cada dominio en `src/03-plugins/` (por el prefijo de la carpeta del plugin). */
export const CATEGORIAS_PLUGINS: Readonly<Record<string, string>> = {
  "sis-": "01-sistema",
  "id-": "02-identidad",
  "com-": "03-comunicacion",
  "dat-": "04-datos",
  "ops-": "05-operacion-y-pagos",
  "pag-": "05-operacion-y-pagos",
};

/** La ruta de un plugin bajo `src/03-plugins/` (`id-identity` → `02-identidad/id-identity`); falla si el prefijo no tiene categoría. */
export function rutaPlugin(carpeta: string): string {
  const prefijo = `${carpeta.split("-")[0]}-`;
  const categoria = CATEGORIAS_PLUGINS[prefijo];
  if (!categoria) throw new Error(`el plugin ${carpeta} no tiene categoría (prefijo ${prefijo})`);
  return `${categoria}/${carpeta}`;
}

/**
 * La nota de un plugin que se genera en su hoja (una sección propia): aquí, la auditoría del modelo de las
 * notificaciones (qué había y qué se añadió). Vive en el generador para que la hoja no se pierda al regenerarla.
 */
const NOTA_NOTIFICACIONES = [
  "## El modelo y su auditoría",
  "",
  "**Qué había** (antes de la auditoría): las notificaciones para todos (`*`) con su contador de no leídas y su bandeja;",
  "las suscripciones de push (`webpush`/`fcm`) con `services.enviarPush`; y la campana por usuario (`com_avisos`) con sus",
  "preferencias por canal y por origen, el contador, la paginación por cursor, la marca de leída y el aviso en vivo",
  "(el evento «notificacion», el de `sis-websocket`).",
  "",
  "**Qué se añadió** (el modelo tipo Facebook):",
  "",
  "| Pieza | Antes | Ahora |",
  "|---|---|---|",
  "| Destinatario | `iusuario` (o `*` = todos) | igual, y el aviso es por usuario: lo ve sólo él |",
  "| Actores agrupados | un solo `iactor`/`actor` (el nombre) | `actores` (hasta 5, con avatar) y `resumen`: «Ana y 3 más» |",
  "| Verbo | — | `verbo`: lo que hizo el actor (comentó, reaccionó, publicó…) |",
  "| Objeto | `tdespacio`/`iref` sólo en las notificaciones | también en los avisos: el `RefDespacio` del aviso |",
  "| Enlace profundo | `enlace` libre | si no viene, se arma con el objeto: `/<espacio>/<ref>` |",
  "| Estados | `leida` / `leida_en` | vista, leída y archivada (`marcarEstado`: ver, leer, archivar) |",
  "| Contador de no leídas | lo no leído | lo no leído, sin lo archivado, lo silenciado ni lo caducado |",
  "| Preferencias | por canal y por origen | también por tipo (`tipos`): los tipos que el usuario quiere |",
  "| Silenciar | — | `com_silencios`: de un objeto silenciado no llega nada (se guarda, pero no se ve ni cuenta) |",
  "| Digest | — | `digestAvisos`: lo acumulado, agrupado por tipo y origen (lo que se envía en vez de N avisos) |",
  "| Tiempo real | `services.alAviso` o `services.sala.publicar` | igual (el evento «notificacion»), con el filtro de canal, tipo y silencio |",
  "| Expiración | — | `expira_en` y `cfg.expiracion` (días): lo caducado no se ve, no cuenta y `purgar` lo borra |",
  "",
  "El MCP del plugin se declara en su `server.ts` (el `ServerPluginDef`), con sus entidades y sus procedimientos reales.",
  "",
].join("\n");

/**
 * La nota del ALIAS DE RUTA de un plugin (su sección en la hoja): las rutas se declaran con el token del espacio de
 * nombres y el motor las expande dentro del plugin. La URL servida no cambia.
 *
 * @param {string} url el prefijo real de las rutas del plugin
 * @param {string} ejemplo un ejemplo de ruta (la parte que va detrás del prefijo)
 */
function notaToken(url: string, ejemplo: string): string {
  return [
    "## El alias de ruta",
    "",
    "Las rutas de este plugin se declaran en el JSON transversal con el **token del espacio de nombres** `@plural`: su `path` se escribe `@plural/…` y el motor lo expande dentro del plugin. **La URL servida no cambia**: `@plural/" + ejemplo + "` = `" + url + "/" + ejemplo + "`.",
    "",
    "Es **hermético** (el token sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo de alias. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).",
  ].join("\n");
}

/**
 * La nota del ALIAS DE RUTA de un plugin que usa un alias propio (no el token del espacio de nombres).
 *
 * @param {string} alias el nombre del alias de ruta
 * @param {string} url el `path` de la ruta que lo declara
 * @param {string} ejemplo un ejemplo de ruta (la parte que va detrás del prefijo)
 */
function notaAliasRuta(alias: string, url: string, ejemplo: string): string {
  return [
    "## El alias de ruta",
    "",
    "Las rutas de este plugin que se repiten se declaran en el JSON transversal con un **alias de ruta** (`alias: \"" + alias + "\"` detrás de su `path`): las demás escriben su `path` como `@" + alias + "/…` y el motor lo expande al `path` de quien lo declara. **La URL servida no cambia**: `@" + alias + "/" + ejemplo + "` = `" + url + "/" + ejemplo + "`.",
    "",
    "El alias es **hermético** (sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).",
  ].join("\n");
}

/**
 * La nota del ALIAS DE RUTA de las notificaciones: el token del espacio de nombres para el resto de rutas y el alias
 * propio de la campana (`avisos`). Vive en el generador para que la hoja no se pierda al regenerarla.
 */
const NOTA_ALIAS_NOTIFICACIONES = [
  "## El alias de ruta",
  "",
  "Las rutas de este plugin se declaran en el JSON transversal con el **token del espacio de nombres** `@plural`: su `path` se escribe `@plural/…` y el motor lo expande dentro del plugin. **La URL servida no cambia**: `@plural/bandeja` = `notificaciones/bandeja`.",
  "",
  "Las rutas de la campana se declaran con el **alias de ruta** `avisos`: la ruta que las anuncia declara `path: \"notificaciones/avisos\", alias: \"avisos\"` y las demás escriben su `path` como `@avisos/…` (`@avisos/contador`, `@avisos/leer`, `@avisos/digest`…). El motor expande el alias al `path` de quien lo declara, así que **la URL servida no cambia** (`@avisos/contador` = `/notificaciones/avisos/contador`).",
  "",
  "El alias es **hermético**: sólo vale dentro de este plugin (nunca se ve el de otro). Y el motor **falla al cargar** el plugin si un alias se repite (el error dice dónde está cada `alias:`), si un `@x/` no existe o si hay un ciclo de alias. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).",
].join("\n");

/** Los plugins (por carpeta) de los que se genera la documentación. */
export const PLUGINS: readonly { carpeta: string; titulo: string; dominio: string; exportePlugin?: string; manual?: boolean; nota?: string }[] = [
  { carpeta: "id-identity", titulo: "Identidad", dominio: "identidad y acceso", exportePlugin: "identity" },
  { carpeta: "id-permisos", titulo: "Permisos (RBAC)", dominio: "identidad y acceso", nota: notaToken("permisos", "mios") },
  { carpeta: "id-roles", titulo: "Roles globales y por app", dominio: "identidad y acceso" },
  { carpeta: "com-mensajes", titulo: "Mensajes", dominio: "comunicación" },
  { carpeta: "com-reacciones", titulo: "Reacciones", dominio: "comunicación" },
  { carpeta: "com-calificaciones", titulo: "Calificaciones", dominio: "comunicación" },
  { carpeta: "com-notificaciones", titulo: "Notificaciones", dominio: "comunicación", nota: NOTA_NOTIFICACIONES + "\n" + NOTA_ALIAS_NOTIFICACIONES },
  { carpeta: "com-atencion", titulo: "Atención omnicanal", dominio: "comunicación", nota: notaToken("atencion", "capacidades") },
  { carpeta: "pag-pagos", titulo: "Pagos", dominio: "pagos", nota: notaToken("pagos", "intento") },
  { carpeta: "ops-tks", titulo: "Tiquetes", dominio: "operación y soporte", nota: notaToken("tks", "mis") },
  { carpeta: "sis-errores", titulo: "Errores", dominio: "sistema" },
  { carpeta: "ops-penalizaciones", titulo: "Penalizaciones", dominio: "operación y soporte", exportePlugin: "penalizaciones" },
  { carpeta: "dat-archivos", titulo: "Archivos", dominio: "datos" },
  { carpeta: "dat-embeddings", titulo: "Embeddings", dominio: "datos", exportePlugin: "embeddings", nota: notaToken("embeddings", "embeber") },
  { carpeta: "dat-cdn", titulo: "CDN", dominio: "datos" },
  { carpeta: "dat-cuturl", titulo: "Acortador de URLs", dominio: "datos", nota: notaAliasRuta("codigo", "url/{codigo}", "anular") },
  { carpeta: "dat-rag", titulo: "RAG (índice compartido)", dominio: "datos", nota: notaToken("rag", "buscar") },
  { carpeta: "sis-vistas", titulo: "Vistas por plantilla", dominio: "sistema" },
  { carpeta: "sis-apps", titulo: "Apps", dominio: "sistema", nota: notaAliasRuta("app", "apps/{iapp}", "publica") },
  { carpeta: "sis-mcp", titulo: "MCP (Model Context Protocol)", dominio: "sistema", manual: true },
  { carpeta: "sis-voz", titulo: "Voz", dominio: "sistema", nota: notaToken("voz", "config") },
  // El WebSocket NO es un plugin JSON (es el contrato en vivo): su hoja se escribe a mano, no se genera.
  { carpeta: "sis-websocket", titulo: "WebSocket", dominio: "sistema", manual: true },
];

/**
 * El alias de un plugin: el nombre de la carpeta sin el prefijo de dominio, en camelCase (`com-atencion` → `atencion`).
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

/** La carpeta (dentro de `docs/`) donde vive la hoja de cada plugin. */
export const CARPETA_HOJAS = "050-Plugins";

/** La carpeta (dentro de `docs/`) donde viven los diagramas entidad-relación. */
export const CARPETA_ER = "999-Adjuntos/er";

/** La ruta (relativa al repo) de la hoja de un plugin. */
export function rutaHoja(carpeta: string): string {
  return `docs/${CARPETA_HOJAS}/${carpeta}.md`;
}

/** La ruta (relativa al repo) del SVG del diagrama entidad-relación de un plugin. */
export function rutaSvgEr(carpeta: string): string {
  return `docs/${CARPETA_ER}/${carpeta}.svg`;
}

/** El PluginDef que exporta el módulo de un plugin (el JSON transversal). */
function defDelModulo(mod: Record<string, unknown>, nombre: string): PluginDef {
  for (const valor of Object.values(mod)) {
    if (!valor || typeof valor !== "object") continue;
    const v = valor as PluginDef & { entities?: unknown; irregularPaths?: unknown; rootPaths?: unknown };
    if (typeof v.name !== "string") continue;
    if (v.entities === undefined && v.irregularPaths === undefined && v.rootPaths === undefined) continue;
    return v;
  }
  // Un plugin que no es JSON (el WebSocket: sólo un contrato) se documenta igual, con su definición vacía.
  return { name: nombre, entities: {}, irregularPaths: {} };
}

/** La ruta de una ruta irregular (con sus `{param}`). */
function rutaDe(p: IrregularPath): string {
  return "/" + p.path.split("/").filter(Boolean).join("/");
}

/** Una entidad de plugin con lo que la hoja y el diagrama necesitan. */
export interface EntidadPlugin {
  nombre: string;
  tabla: string;
  singular: string;
  plural: string;
  columnas: { nombre: string; tipo: string }[];
  crud: boolean;
}

/**
 * El `PluginDef` y las entidades de un plugin (leídos de su módulo; `null` si no es un plugin JSON).
 * Se devuelve como TUPLA (`[def, entidades]`): con un objeto, el motor perdía la propiedad `crudas` al
 * salir del módulo (la hoja salía sin diagrama y el generador de ER se caía).
 */
export async function defDe(carpeta: string): Promise<readonly [def: PluginDef, crudas: Entity<any>[]] | null> {
  const mod = await import(new URL(`../src/03-plugins/${rutaPlugin(carpeta)}/index.ts`, import.meta.url).href);
  const def = defDelModulo(mod as Record<string, unknown>, aliasDe(carpeta));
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

/** La hoja `docs/050-Plugins/<plugin>.md` del plugin. */
export function hojaDe(
  carpeta: string,
  titulo: string,
  dominio: string,
  def: PluginDef,
  entidades: EntidadPlugin[],
  exportePlugin?: string,
  nota?: string,
): string {
  const alias = aliasDe(carpeta);
  const exporte = exportePlugin ?? `${alias}Plugin`;
  // El import del JSON transversal: con alias si su nombre no es `<alias>Plugin` (para que la variable del ejemplo no lo tape).
  const importPlugin = exporte === `${alias}Plugin` ? `import { ${exporte} }` : `import { ${exporte} as ${alias}Plugin }`;
  const server = `${alias}Server`;
  const l: string[] = [];
  l.push("---");
  l.push(`title: ${titulo} · plugin de DER`);
  l.push(`tags: [plugin, ${carpeta}, der]`);
  l.push(`aliases: [${carpeta}, ${alias}]`);
  l.push("---");
  l.push("");
  l.push(`# ${titulo}`);
  l.push("");
  l.push(`Plugin \`${def.name}\` del dominio **${dominio}**. Su carpeta es \`src/03-plugins/${rutaPlugin(carpeta)}/\` y sus tablas llevan el prefijo del dominio.`);
  l.push("");
  l.push("## Qué es");
  l.push("");
  const que = def.entities && Object.keys(def.entities).length ? "Entidades: " + Object.keys(def.entities).join(", ") + "." : def.rootPaths ? "No tiene entidades (publica un endpoint en la raíz del origen)." : "No tiene entidades (sirve archivos o contratos).";
  l.push(`${que} Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.`);
  l.push("");
  l.push("## Cuándo usarlo");
  l.push("");
  l.push("- Cuando la app necesita esta capacidad en más de un negocio (es transversal).");
  l.push("- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).");
  l.push("");
  l.push("## Diagrama");
  l.push("");
  if (entidades.length) {
    l.push(`![[er/${carpeta}.svg]]`);
    l.push("");
    l.push(`[Diagrama entidad-relación de ${titulo} (SVG)](../${CARPETA_ER}/${carpeta}.svg).`);
  } else {
    l.push("Este plugin no guarda datos: no tiene diagrama entidad-relación.");
  }
  l.push("");
  l.push("## Montar");
  l.push("");
  l.push("```ts");
  l.push(`import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";`);
  l.push(`import { ${server} } from "@Jeff-Aporta/DER/src/03-plugins/${rutaPlugin(carpeta)}/server.ts";`);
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
  const ambito = ambitoDe(def);
  for (const [nombre, p] of Object.entries(resuelvePaths(def.irregularPaths, ambito) ?? {})) l.push(`| ${p.method} | \`${rutaDe(p)}\` | \`${nombre}\` |`);
  for (const [nombre, p] of Object.entries(resuelvePaths(def.rootPaths, ambito) ?? {})) l.push(`| ${p.method} | \`${rutaDe(p)}\` (raiz) | \`${nombre}\` |`);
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
  l.push(`${importPlugin} from "@Jeff-Aporta/DER/src/03-plugins/${rutaPlugin(carpeta)}/index.ts";`);
  l.push("");
  l.push(`const ${alias} = createClient(${alias}Plugin, { baseUrl: "${def.rootPaths ? "https://api.miapp.com" : "/api"}", headers: auth.headers });`);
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
  if (nota) {
    l.push(nota);
    l.push("");
  }
  l.push("## Ver también");
  l.push("");
  l.push("- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].");
  l.push("- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].");
  l.push("");
  return l.join("\n");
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
  l.push("> público `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`). La entrada es [[transversales/der/docs/050-Plugins/100-Canal|100-Canal]].");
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

/** Escribe la lista de hojas del visor en `docs/index.html` (el bloque `application/json`). */
export function escribirIndice(): string {
  const ruta = new URL("docs/index.html", RAIZ);
  const html = Deno.readTextFileSync(ruta);
  const hojas = hojasDelLibro();
  const bloque = `<script type="application/json" id="lista">\n${JSON.stringify(hojas, null, 2)}\n</script>`;
  // El bloque se busca por su etiqueta; si el texto sale igual (la lista ya estaba al día), no hay error.
  const patron = /<script type="application\/json"[^>]*>[\s\S]*?<\/script>/;
  if (!patron.test(html)) throw new Error("docs/index.html: no se encontró el bloque de la lista de hojas");
  writeFileSync(ruta, html.replace(patron, bloque), "utf-8");
  return `docs/index.html (${hojas.length} hojas)`;
}

/** Genera la documentación de TODOS los plugins (las hojas, el índice del visor y el mapa de `src/`). */
export async function generar(): Promise<string[]> {
  const escritos: string[] = [];
  for (const { carpeta, titulo, dominio, exportePlugin, manual, nota } of PLUGINS) {
    // Un plugin `manual` (el WebSocket: no es un plugin JSON) tiene su hoja escrita a mano: no se genera.
    if (manual) continue;
    const leido = await defDe(carpeta);
    if (!leido) continue;
    const [def, crudas] = leido;
    const md = hojaDe(carpeta, titulo, dominio, def, resumenDe(def, crudas), exportePlugin, nota);
    const destino = new URL(rutaHoja(carpeta), RAIZ);
    mkdirSync(new URL(`docs/${CARPETA_HOJAS}/`, RAIZ), { recursive: true });
    writeFileSync(destino, md, "utf-8");
    escritos.push(rutaHoja(carpeta));
  }
  const readme = new URL("src/03-plugins/README.md", RAIZ);
  writeFileSync(readme, readmeDeSrc(), "utf-8");
  escritos.push("src/03-plugins/README.md");
  escritos.push(escribirIndice());
  return escritos;
}

if (import.meta.main) {
  const escritos = await generar();
  console.log(`Documentación de plugins generada (${escritos.length} ficheros).`);
}
