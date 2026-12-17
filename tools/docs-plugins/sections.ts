/**
 * Las SECCIONES de la hoja de un plugin: una función por sección, todas con la misma forma (reciben el contexto y
 * devuelven las líneas del markdown). La plantilla es única: el orden está en `SECCIONES` y una sección que no aplica al
 * plugin NUNCA se omite: dice en una línea que no aplica («Este plugin no expone SSE.»).
 */
import { componentsPayload, erDomainPayload, routeSequencePayload, routeVectorPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import type { RichSource } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";
import type { Cargado, RutaDoc } from "./source.ts";
import { clavesCfg } from "./source.ts";
import type { Humano } from "./human.ts";

/** Lo que cada sección necesita saber del plugin (se arma una vez por hoja). */
export type ContextoHoja = { carpeta: string; alias: string; ruta: string; titulo: string; dominio: string; cargado: Cargado; fuente: RichSource; humano: Humano; exporte: string; importPlugin: string; sha: string; skills: string[]; viejos: string[]; archivos: string[]; estatico: boolean; esJson: boolean };

/** Las secciones (`## `) de TODA hoja de plugin, en el orden fijo de la plantilla. */
export const SECCIONES: readonly string[] = [
  "Qué resuelve",
  "Cuándo usarlo",
  "Consumo por CDN",
  "Entidades",
  "Columnas por entidad",
  "Rutas",
  "Configuración y banderas",
  "Permisos y seguridad",
  "Diagrama entidad-relación",
  "Diagrama de componentes",
  "Rutas ilustradas",
  "Ejemplos",
  "Detalle y reglas",
  "Guías y skill relacionada",
  "Código",
];

/** Los `### ` fijos de la sección «Rutas»: siempre están, aunque sea para decir que no aplican. */
export const SUBSECCIONES_RUTAS: readonly string[] = ["CRUD de las entidades", "Rutas del plugin", "Rutas SSE"];

/** Los encabezados de los bloques de diagrama (los dibuja el plugin de diagramas del kit; DER sólo emite el JSON). */
export const FENCE_ER = "```iswc-er diagram-style=paradigm color=viewer";
export const FENCE_COMPONENTES = "```iswc-component-diagram diagram-style=paradigm";
export const FENCE_FLUJO = '```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"';
export const FENCE_SECUENCIA = '```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"';

/** Las acciones CRUD de cada entidad que se ilustran (las demás tienen la misma forma). */
export const ILUSTRADAS_CRUD: readonly string[] = ["list", "post"];

/** JSON legible de un payload (el `<` se escapa para que el markdown no lo confunda con HTML). */
const json = (v: unknown): string => JSON.stringify(v, null, 2).replace(/</g, "\\u003c");

/** Una descripción en una sola línea (para una celda de tabla); `—` si no hay. */
const oneLine = (d: string | undefined): string => (d ? d.replace(/\s*\n\s*/g, " ").trim() : "—");

/** Escapa las barras de una celda de tabla. */
const celda = (s: string): string => s.replace(/\|/g, "\\|");

/** El texto de una clave humana, o la línea explícita que dice que no hay. */
const humanoO = (texto: string, vacio: string): string[] => (texto ? [texto] : [vacio]);

/** Una ruta como la ve el lector: método y ruta. */
const rutaTexto = (r: { method: string; path: string }): string => `\`${r.method} ${r.path}\``;

/** Las rutas que no son CRUD de entidad (las del plugin, las de sus entidades, las de raíz). */
const propiasDe = (c: Cargado): RutaDoc[] => c.rutas.filter((r) => r.origen !== "crud");

/** Las rutas que responden por SSE. */
const sseDe = (c: Cargado): RutaDoc[] => c.rutas.filter((r) => r.sse);

/** Qué resuelve: el texto humano del plugin (si falta, la prueba lo marca en rojo y aquí se dice sin inventar). */
export function seccionQueResuelve(x: ContextoHoja): string[] {
  return ["## Qué resuelve", "", ...humanoO(x.humano["Qué resuelve"], `Plugin del dominio **${x.dominio}**.`), ""];
}

/** Cuándo usarlo: el texto humano. */
export function seccionCuandoUsarlo(x: ContextoHoja): string[] {
  return ["## Cuándo usarlo", "", ...humanoO(x.humano["Cuándo usarlo"], "Sin texto escrito."), ""];
}

/** Consumo por CDN: el import map con el SHA fijo y los imports del plugin. */
export function seccionConsumoCdn(x: ContextoHoja): string[] {
  const l: string[] = ["## Consumo por CDN", "", "El consumidor fija el SHA de DER en su import map (nunca `@main`):", ""];
  l.push("```json", "{", '  "imports": {', `    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@${x.sha}/"`, "  }", "}", "```", "");
  l.push(`El plugin vive en \`src/03-plugins/${x.ruta}/\`; sus entradas públicas son \`index.ts\` (todo) y \`client.ts\` (lo del navegador).`, "");
  if (x.esJson) {
    l.push("```ts", `${x.importPlugin} from "@Jeff-Aporta/DER/src/03-plugins/${x.ruta}/index.ts";`, "```", "");
  } else {
    l.push("Este plugin no es un plugin JSON (no se monta con `createServer` ni `createClient`): sus imports están en los ejemplos.", "");
  }
  return l;
}

/** Entidades: una fila por entidad con su tabla, sus rutas y qué publica el CRUD. */
export function seccionEntidades(x: ContextoHoja): string[] {
  const c = x.cargado;
  const l: string[] = ["## Entidades", ""];
  if (!c.entidades.length) return [...l, "Este plugin no guarda datos: no tiene entidades ni tablas.", ""];
  l.push("| Entidad | Tabla | Singular · plural | CRUD | Qué es |", "| --- | --- | --- | --- | --- |");
  c.entidades.forEach((e, i) => {
    const pe = (c.def.entities ?? {})[c.claves[i]!] as { exposed?: boolean; administrable?: boolean; description?: string };
    const crud = pe.exposed === false ? "no se publica por CRUD" : pe.administrable === false ? "solo lectura" : "completo";
    l.push(`| \`${e.name}\` | \`${e.table ?? e.plural}\` | \`${e.singularPath.join("/")}\` · \`${e.pluralPath.join("/")}\` | ${crud} | ${celda(oneLine(pe.description))} |`);
  });
  l.push("");
  return l;
}

/** El texto de una columna: tipo SQL, clave, nulo, valor por defecto y valores permitidos. */
function filaColumna(e: ContextoEntidad, nombre: string): string {
  const col = e.meta.column(nombre) as { type: string; length?: number; pk?: boolean; b36?: boolean; unique?: boolean; nullable?: boolean; nonNullable?: boolean; requerido?: boolean; default?: unknown; enum?: readonly (string | number)[]; description?: string };
  const fks = new Set(Object.values(e.meta.relations).flatMap((r) => Object.keys(r.on)));
  const clave = e.meta.pks.includes(nombre) ? "PK" : fks.has(nombre) ? "FK" : col.unique ? "único" : "";
  const nulo = e.meta.pks.includes(nombre) || col.nonNullable || col.requerido ? "no" : "sí";
  const tipo = col.type === "string" && col.length ? `varchar(${col.length})` : col.type;
  const porDefecto = col.default === undefined ? "—" : typeof col.default === "object" && col.default && "sql" in col.default ? `\`${(col.default as { sql: string }).sql}\`` : `\`${JSON.stringify(col.default)}\``;
  const valores = col.enum ? col.enum.map((v) => `\`${v}\``).join(" · ") : col.b36 ? "texto base 36 que genera el motor" : "";
  return `| \`${nombre}\` | ${tipo} | ${clave} | ${nulo} | ${celda(porDefecto)} | ${celda(valores || "—")} | ${celda(oneLine(col.description))} |`;
}

/** La entidad tal como la ve esta sección (sólo lo que usa). */
type ContextoEntidad = Cargado["entidades"][number];

/** Columnas por entidad: una tabla por entidad (tipo, clave, nulo, valor por defecto, valores) y sus relaciones. */
export function seccionColumnas(x: ContextoHoja): string[] {
  const c = x.cargado;
  const l: string[] = ["## Columnas por entidad", ""];
  if (!c.entidades.length) return [...l, "Este plugin no guarda datos: no tiene columnas.", ""];
  for (const e of c.entidades) {
    l.push(`### \`${e.table ?? e.plural}\` (${e.name})`, "");
    if (e.meta.schema.description) l.push(e.meta.schema.description, "");
    l.push("| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |", "| --- | --- | --- | --- | --- | --- | --- |");
    for (const nombre of e.meta.persisted) l.push(filaColumna(e, nombre));
    l.push("");
    const rels = Object.entries(e.meta.relations);
    if (rels.length) {
      l.push("Relaciones:", "");
      for (const [nombre, r] of rels) {
        const on = Object.entries(r.on).map(([a, b]) => `\`${a}\` → \`${b}\``).join(", ");
        l.push(`- \`${nombre}\` (${r.kind === "many" ? "uno a muchos" : "muchos a uno"}) con \`${typeof r.target === "string" ? r.target : "otra entidad"}\` por ${on}.`);
      }
      l.push("");
    }
  }
  return l;
}

/** Rutas: el CRUD de las entidades, las rutas propias del plugin (con su seguridad) y las SSE; siempre las tres. */
export function seccionRutas(x: ContextoHoja): string[] {
  const c = x.cargado;
  const l: string[] = ["## Rutas", ""];
  l.push(`### ${SUBSECCIONES_RUTAS[0]}`, "");
  const crud = c.claves.map((clave, i) => ({ clave, e: c.entidades[i]!, rutas: c.rutas.filter((r) => r.origen === "crud" && r.clave === clave) })).filter((f) => f.rutas.length);
  if (crud.length) {
    l.push("| Entidad | Colección | Un registro | Acciones | Seguridad |", "| --- | --- | --- | --- | --- |");
    for (const f of crud) {
      const acciones = f.rutas.map((r) => ({ list: "listar", query: "consultar (`?q=`)", get: "leer", post: "crear", put: "actualizar", delete: "borrar" })[r.name] ?? r.name).join(" · ");
      l.push(`| \`${f.e.name}\` | \`/${f.e.pluralPath.join("/")}\` | \`/${f.e.singularPath.join("/")}/{${f.e.meta.pks.join("}/{")}}\` | ${acciones} | ${f.rutas[0]!.seguridad} |`);
    }
  } else l.push("Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.");
  l.push("", `### ${SUBSECCIONES_RUTAS[1]}`, "");
  const propias = propiasDe(c);
  if (propias.length) {
    l.push("| Método | Ruta | Acción | Seguridad | Qué hace |", "| --- | --- | --- | --- | --- |");
    for (const r of propias) l.push(`| ${r.method} | \`${r.path}\`${r.origen === "raíz" ? " (raíz del origen)" : ""} | \`${r.name}\` | ${r.seguridad} | ${celda(oneLine(r.description))} |`);
  } else l.push("Este plugin no tiene rutas propias más allá del CRUD.");
  if (x.humano["Rutas"]) l.push("", x.humano["Rutas"]);
  l.push("", `### ${SUBSECCIONES_RUTAS[2]}`, "");
  const sse = sseDe(c);
  if (sse.length) {
    l.push("| Método | Ruta | Acción | Seguridad | Qué hace |", "| --- | --- | --- | --- | --- |");
    for (const r of sse) l.push(`| ${r.method} | \`${r.path}\` | \`${r.name}\` | ${r.seguridad} | ${celda(oneLine(r.description))} |`);
  } else l.push("Este plugin no expone SSE.");
  l.push("");
  return l;
}

/** Configuración y banderas: las claves de `cfg`, las banderas de cada entidad y el texto humano. */
export function seccionConfiguracion(x: ContextoHoja): string[] {
  const c = x.cargado;
  const l: string[] = ["## Configuración y banderas", "", "### Configuración (`cfg`)", ""];
  const claves = clavesCfg(c.def);
  if (claves.length) {
    l.push("| Clave | Tipo | Por defecto |", "| --- | --- | --- |");
    for (const k of claves) l.push(`| \`${k.clave}\` | ${k.tipo} | ${k.porDefecto} |`);
  } else l.push("Este plugin no declara claves de configuración que se lean de su esquema.");
  if (x.humano["Configuración"]) l.push("", x.humano["Configuración"]);
  l.push("", "### Banderas de las entidades", "");
  if (c.entidades.length) {
    l.push("| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |", "| --- | --- | --- | --- | --- |");
    c.entidades.forEach((e, i) => {
      const pe = (c.def.entities ?? {})[c.claves[i]!] as { exposed?: boolean; administrable?: boolean; expose?: string[] };
      const hooks = Object.keys(e.hooks);
      l.push(`| \`${e.name}\` | ${pe.exposed === false ? "no" : "sí"} | ${pe.administrable === false ? "no" : "sí"} | ${pe.exposed === false ? "ninguna" : pe.expose ? pe.expose.map((a) => `\`${a}\``).join(" · ") : "todas"} | ${hooks.length ? hooks.map((h) => `\`${h}\``).join(" · ") : "—"} |`);
    });
  } else l.push("Este plugin no guarda datos: no tiene banderas de entidad.");
  l.push("");
  return l;
}

/** Permisos y seguridad: qué rutas son públicas, de sesión o con permiso, y el texto humano. */
export function seccionPermisos(x: ContextoHoja): string[] {
  const c = x.cargado;
  const l: string[] = ["## Permisos y seguridad", ""];
  if (c.rutas.length) {
    l.push("| Nivel | Rutas | Qué exige |", "| --- | --- | --- |");
    const niveles: [string, string][] = [["pública", "ninguna sesión"], ["sesión", "una sesión válida"], ["sesión y permiso", "una sesión y el permiso de la acción (lo resuelve [[id-permissions]])"], ["según la acción", "lo que decida la definición de seguridad de la entidad, acción por acción"]];
    for (const [nivel, exige] of niveles) {
      const rutas = c.rutas.filter((r) => r.seguridad === nivel);
      l.push(`| ${nivel} | ${rutas.length ? `${rutas.length}: ${rutas.slice(0, 6).map(rutaTexto).join(", ")}${rutas.length > 6 ? ", …" : ""}` : "ninguna"} | ${exige} |`);
    }
  } else l.push("Este plugin no tiene rutas HTTP: la seguridad la pone quien lo monta.");
  if (x.humano["Permisos y seguridad"]) l.push("", x.humano["Permisos y seguridad"]);
  l.push("");
  return l;
}

/** Diagrama entidad-relación: el ER por dominios (grupo raíz del plugin, su dominio dentro y los dominios ajenos aparte). */
export function seccionEr(x: ContextoHoja): string[] {
  const l: string[] = ["## Diagrama entidad-relación", ""];
  if (!x.cargado.entidades.length) return [...l, "Este plugin no guarda datos: no tiene diagrama entidad-relación.", ""];
  l.push("Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.", "");
  l.push(FENCE_ER, json(erDomainPayload(x.fuente)), "```", "");
  if (x.estatico) l.push(`Versión estática: [SVG](../999-Adjuntos/er/${x.carpeta}.svg) · [PNG](../999-Adjuntos/er/${x.carpeta}.png).`, "");
  return l;
}

/** Diagrama de componentes: quién consume al plugin, sus rutas por entidad, la base y los dominios ajenos. */
export function seccionComponentes(x: ContextoHoja): string[] {
  const l: string[] = ["## Diagrama de componentes", ""];
  if (!x.cargado.rutas.length) return [...l, "Este plugin no tiene rutas HTTP: no hay componentes que dibujar.", ""];
  l.push("Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.", "");
  l.push(FENCE_COMPONENTES, json(componentsPayload(x.fuente)), "```", "");
  return l;
}

/** Las rutas que se ilustran: todas las propias del plugin y, de cada entidad, `list` y `post` (las demás tienen su misma forma). */
export function ilustradasDe(c: Cargado): RutaDoc[] {
  return c.rutas.filter((r) => r.origen !== "crud" || ILUSTRADAS_CRUD.includes(r.name));
}

/** Rutas ilustradas: por ruta, el diagrama enriquecido (carriles por contexto) y su secuencia, entre dos `---` (pestañas). */
export function seccionIlustradas(x: ContextoHoja): string[] {
  const l: string[] = ["## Rutas ilustradas", ""];
  const rutas = ilustradasDe(x.cargado);
  if (!rutas.length) return [...l, "Este plugin no tiene rutas HTTP: no hay rutas que ilustrar.", ""];
  l.push("Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.", "");
  for (const r of rutas) {
    l.push(`### ${r.name} · \`${r.method} ${r.path}\``, "", "---", "", FENCE_FLUJO, json(routeVectorPayload(x.fuente, r)), "```", "", FENCE_SECUENCIA, json(routeSequencePayload(x.fuente, r)), "```", "", "---", "");
  }
  return l;
}

/** Ejemplos: montarlo en el servidor, consumirlo desde el cliente y los ejemplos humanos del plugin. */
export function seccionEjemplos(x: ContextoHoja): string[] {
  const l: string[] = ["## Ejemplos", ""];
  if (x.esJson) {
    const server = `${x.alias}Server`;
    l.push("### Montarlo en el servidor", "", "```ts", 'import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";', `import { ${server} } from "@Jeff-Aporta/DER/src/03-plugins/${x.ruta}/index.ts";`, "", `const ${x.alias} = createServer(${server}, { db, cfg: {} });`, `const router = createRouter(ctrls, { basePath: "/api", plugins: [${x.alias}] });`, "await router.seed();", "```", "");
    l.push("### Consumirlo desde el cliente", "", "```ts", 'import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";', `${x.importPlugin} from "@Jeff-Aporta/DER/src/03-plugins/${x.ruta}/index.ts";`, "", `const ${x.alias} = createClient(${x.alias}Plugin, { baseUrl: "${x.cargado.def.rootPaths ? "https://api.miapp.com" : "/api"}", headers: auth.headers });`, "```", "");
  } else l.push("Este plugin no se monta con `createServer` ni `createClient`: su ejemplo es el de abajo.", "");
  if (x.humano["Ejemplos"]) l.push(x.humano["Ejemplos"], "");
  else if (!x.esJson) l.push("Sin más ejemplos.", "");
  return l;
}

/** Detalle y reglas: el texto humano largo del plugin (sus reglas, su modelo, sus casos). */
export function seccionDetalle(x: ContextoHoja): string[] {
  return ["## Detalle y reglas", "", ...humanoO(x.humano["Detalle y reglas"], "Este plugin no necesita más detalle: todo está en las secciones de arriba."), ""];
}

/** Guías y skill relacionada: la skill de los agentes, el mapa de plugins y las hojas hermanas. */
export function seccionGuias(x: ContextoHoja): string[] {
  const l: string[] = ["## Guías y skill relacionada", ""];
  if (x.skills.length) for (const s of x.skills) l.push(`- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/${s}`);
  else l.push("- Este plugin no tiene skill propia: lo cubre la skill general de plugins.");
  l.push("- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md");
  l.push("- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).");
  l.push("- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.");
  if (x.viejos.length) l.push(`- Nombres anteriores de esta hoja (siguen valiendo como enlaces): ${x.viejos.map((v) => `\`${v}\``).join(", ")}.`);
  l.push("");
  return l;
}

/** Código: la carpeta del plugin y sus ficheros. */
export function seccionCodigo(x: ContextoHoja): string[] {
  const l: string[] = ["## Código", "", `La carpeta del plugin es \`src/03-plugins/${x.ruta}/\`:`, ""];
  for (const a of x.archivos) l.push(`- \`${a}\``);
  l.push("");
  return l;
}

/** Las funciones de sección en el orden de `SECCIONES` (la prueba comprueba que cada una abre su propio `## `). */
export const FUNCIONES_SECCION: readonly ((x: ContextoHoja) => string[])[] = [
  seccionQueResuelve,
  seccionCuandoUsarlo,
  seccionConsumoCdn,
  seccionEntidades,
  seccionColumnas,
  seccionRutas,
  seccionConfiguracion,
  seccionPermisos,
  seccionEr,
  seccionComponentes,
  seccionIlustradas,
  seccionEjemplos,
  seccionDetalle,
  seccionGuias,
  seccionCodigo,
];
