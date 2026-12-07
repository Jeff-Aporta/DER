/**
 * Plugin de PUBLIC-CONTROLLERS (server): el endpoint único `GET public-controllers`.
 *
 * - QUÉ SIRVE: el manifiesto (el contrato del servidor + el núcleo + los módulos), el núcleo `core.<hash>.js` (el lado
 *   cliente de DER + zod: UNA sola copia, un solo `registry`) y un módulo `<nombre>.<hash>.js` por cada plugin montado y
 *   por las entidades del consumidor. Cada módulo exporta `crear(config)`, que devuelve lo mismo que `createClient` con
 *   el JSON del plugin: `controllers`, `call`, `token`, `setToken` y las ops como métodos.
 * - QUÉ NO SIRVE: nada de lo que el servidor no publica. No salen columnas `hidden`, ni hooks, ni el `zod` de columnas
 *   y de paths, ni el `cfg` del plugin (con sus `env:`), ni las puertas de seguridad, ni el seed, ni las entidades sin
 *   rutas publicadas.
 * - LAS OPS: las de cada path viajan como CÓDIGO cuando se bastan solas (sólo `this`, globales y lo que exporta el
 *   núcleo). Las que usan auxiliares del propio plugin no se pueden emitir: quedan en `call()` y el manifiesto lo dice
 *   (`ops[].emitido: false` y `falta`); si el núcleo trae ese plugin de cliente, sus ops sí quedan como métodos.
 * - LA VERSIÓN: el sha256 del contenido (sin `generado`). Los módulos llevan el hash en el nombre y se cachean para
 *   siempre; el manifiesto se revalida en cada arranque (ETag + 304).
 * - CORS: la respuesta trae `access-control-allow-origin: *` (es pública y sin credenciales); si el Router tiene `cors`
 *   activo, su origen manda.
 *
 * ```ts
 * const publico = createServer(publicControllersServer, { db, cfg: {} });
 * const router = createRouter(ctrls, { basePath: "/api", cors: true, plugins: [catalogo, publico] });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { HttpError, Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ColumnDef, EndpointDef, IrregularPath, PojoClass, RelationDef, Schema } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import * as nucleo from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { contratoDelRouter, hashDe } from "@Jeff-Aporta/DER/src/02-controllers/contratos/server.ts";
import { routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { controllerRouteSpecs, joinPath } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { publicControllersPlugin } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";
import type { AnalisisOp, ArchivoServido, CabeceraNucleo, ConfigPublicControllers, DefEndpoint, DefEntidad, DefModulo, DefPath, EntradaPath, MarcoOp, ModuloEnConstruccion, NucleoCargado, OpModulo, OpsDeModulo, Publicado, PublicControllers, PublicModulo, PublicNucleo, PublicOp, PublicRuta, ServiciosPublicControllers, TokenOp } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllersConfig } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";

/** El prefijo de las rutas del endpoint (relativo al `basePath` del router). */
const PREFIJO = "public-controllers";
/** Un año: los módulos llevan el hash de su contenido en el nombre, así que no cambian nunca. */
const TTL_INMUTABLE = "public, max-age=31536000, immutable";
/** La cabecera con la que `core.js` declara de qué DER y de qué zod salió y qué plugins de cliente trae. */
const CABECERA_NUCLEO = /^\/\* der=(\S+) zod=(\S+) plugins=(\S*) \*\//;
/** La forma que debe tener el código de una op para poder emitirse (método, función o flecha). */
const FORMA_DE_OP = /^(?:async\s+)?(?:function\b|\(|(?:\*\s*)?[A-Za-z_$][\w$]*\s*(?:\(|=>))/;
/** Las palabras que abren un paréntesis de EXPRESIÓN (no una lista de parámetros). */
const NO_LISTA: ReadonlySet<string> = new Set([
  "if",
  "for",
  "while",
  "switch",
  "with",
  "return",
  "typeof",
  "await",
  "yield",
  "new",
  "delete",
  "void",
  "in",
  "of",
  "instanceof",
  "do",
  "else",
  "case",
  "throw",
]);
/** Las palabras que abren una expresión regular. */
const ANTES_DE_REGEX: ReadonlySet<string> = new Set([
  "return",
  "typeof",
  "case",
  "in",
  "of",
  "instanceof",
  "new",
  "delete",
  "void",
  "do",
  "else",
  "yield",
  "await",
]);
/** Lo que una op usa sin que el módulo lo importe: palabras del lenguaje y valores sin referencia. */
const PALABRAS: ReadonlySet<string> = new Set([
  "arguments",
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "Infinity",
  "instanceof",
  "let",
  "NaN",
  "new",
  "null",
  "of",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "undefined",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);
/** Los globales que existen en un navegador (y en Deno o un Worker): lo que una op usa sin importarlo. */
const GLOBALES: ReadonlySet<string> = new Set([
  "AbortController",
  "AbortSignal",
  "Array",
  "ArrayBuffer",
  "atob",
  "BigInt",
  "Blob",
  "Boolean",
  "btoa",
  "clearInterval",
  "clearTimeout",
  "console",
  "crypto",
  "CustomEvent",
  "DataView",
  "Date",
  "decodeURI",
  "decodeURIComponent",
  "encodeURI",
  "encodeURIComponent",
  "Error",
  "EvalError",
  "Event",
  "EventTarget",
  "fetch",
  "File",
  "Float32Array",
  "Float64Array",
  "FormData",
  "globalThis",
  "Headers",
  "Int16Array",
  "Int32Array",
  "Int8Array",
  "Intl",
  "isFinite",
  "isNaN",
  "JSON",
  "Map",
  "Math",
  "MessageChannel",
  "navigator",
  "Number",
  "Object",
  "parseFloat",
  "parseInt",
  "performance",
  "Promise",
  "Proxy",
  "queueMicrotask",
  "RangeError",
  "ReadableStream",
  "ReferenceError",
  "Reflect",
  "RegExp",
  "Request",
  "Response",
  "setInterval",
  "setTimeout",
  "Set",
  "String",
  "structuredClone",
  "Symbol",
  "SyntaxError",
  "TextDecoder",
  "TextEncoder",
  "TransformStream",
  "TypeError",
  "Uint16Array",
  "Uint32Array",
  "Uint8Array",
  "URIError",
  "URL",
  "URLSearchParams",
  "WeakMap",
  "WeakRef",
  "WeakSet",
  "WebSocket",
  "WritableStream",
]);
/** Los nombres que exporta el núcleo (`core.js`): el barrel de cliente y `z`; lo que un módulo puede importar. */
const NOMBRES_NUCLEO: ReadonlySet<string> = new Set(
  [...Object.keys(nucleo), "z"].filter((n) => /^[A-Za-z_$][\w$]*$/.test(n)),
);

// ===================================================================================== análisis de las ops

/** ¿El `/` que sigue abre una expresión regular? (lo que va antes es un operador o una palabra clave, no un valor). */
function abreRegex(previo: TokenOp | undefined): boolean {
  if (!previo) return true;
  if (previo.tipo === "id") return ANTES_DE_REGEX.has(previo.valor);
  if (previo.tipo === "v") return false;
  return ![")", "]", "}"].includes(previo.valor);
}

/** El final de una cadena (comilla simple o doble) que empieza en `i`. */
function finDeCadena(src: string, i: number): number {
  const comilla = src[i];
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === "\\") {
      j += 2;
      continue;
    }
    if (src[j] === comilla) return j + 1;
    j++;
  }
  return src.length;
}

/** El final de una expresión regular que empieza en `i` (con sus banderas). */
function finDeRegex(src: string, i: number): number {
  let j = i + 1;
  let clase = false;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (c === "[") clase = true;
    else if (c === "]") clase = false;
    else if (c === "/" && !clase) {
      j++;
      while (j < src.length && /[a-z]/.test(src[j]!)) j++;
      return j;
    } else if (c === "\n") return i + 1;
    j++;
  }
  return src.length;
}

/** El final de una plantilla que empieza en `i`; las expresiones `${…}` se tokenizan (sus identificadores cuentan). */
function plantilla(src: string, inicio: number, out: TokenOp[]): number {
  let i = inicio + 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === "`") return i + 1;
    if (c === "$" && src[i + 1] === "{") {
      i = escanear(src, i + 2, out, "}");
      continue;
    }
    i++;
  }
  return src.length;
}

/** Tokeniza el código de una op (sin comentarios, cadenas ni regex) hasta `cierre` (la llave que cierra una expresión de plantilla) o hasta el final. */
function escanear(src: string, i: number, out: TokenOp[], cierre: string | null): number {
  let nivel = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (cierre !== null && c === cierre && nivel === 0) return i + 1;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const fin = src.indexOf("*/", i + 2);
      i = fin < 0 ? src.length : fin + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      i = finDeCadena(src, i);
      out.push({ tipo: "v", valor: '"' });
      continue;
    }
    if (c === "`") {
      i = plantilla(src, i, out);
      continue;
    }
    if (c === "/" && abreRegex(out[out.length - 1])) {
      i = finDeRegex(src, i);
      out.push({ tipo: "v", valor: "/" });
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[\w$]/.test(src[j]!)) j++;
      out.push({ tipo: "id", valor: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[\w.]/.test(src[j]!)) j++;
      out.push({ tipo: "v", valor: "0" });
      i = j;
      continue;
    }
    const tres = src.slice(i, i + 3);
    if (tres === "...") {
      out.push({ tipo: "p", valor: "..." });
      i += 3;
      continue;
    }
    const dos = src.slice(i, i + 2);
    if (dos === "?." || dos === "=>") {
      out.push({ tipo: "p", valor: dos });
      i += 2;
      continue;
    }
    if (c === "{") nivel++;
    else if (c === "}" && nivel > 0) nivel--;
    out.push({ tipo: "p", valor: c });
    i++;
  }
  return i;
}

/** Los tokens del código de una op. */
function tokensDe(codigo: string): TokenOp[] {
  const out: TokenOp[] = [];
  escanear(codigo, 0, out, null);
  return out;
}

/** El paréntesis que cierra cada paréntesis abierto (por su posición en los tokens). */
function paresDe(tokens: TokenOp[]): Map<number, number> {
  const pares = new Map<number, number>();
  const abiertos: number[] = [];
  tokens.forEach((t, k) => {
    if (t.tipo !== "p") return;
    if (t.valor === "(") abiertos.push(k);
    else if (t.valor === ")" && abiertos.length) pares.set(abiertos.pop()!, k);
  });
  return pares;
}

/** ¿Este paréntesis abre una lista de parámetros? (función, método, flecha o `catch`; no una llamada ni una condición). */
function esListaDeParametros(previo: TokenOp | undefined, cierre: TokenOp | undefined): boolean {
  if (!cierre) return false;
  if (cierre.valor === "=>") return true;
  if (previo?.tipo !== "id") return false;
  if (previo.valor === "function" || previo.valor === "catch") return true;
  return cierre.valor === "{" && !NO_LISTA.has(previo.valor);
}

/**
 * Analiza el código de una op: qué identificadores usa que el módulo no puede resolver (`libres`: auxiliares del propio
 * plugin) y cuáles salen del núcleo (`nucleo`). Una op con `libres` vacíos se puede emitir tal cual en el módulo.
 */
export function analizarOp(codigo: string): AnalisisOp {
  const fuente = codigo.trim();
  if (/\[native code\]/.test(fuente) || !FORMA_DE_OP.test(fuente)) {
    return { libres: ["<sintaxis>"], nucleo: [] };
  }
  const tokens = tokensDe(fuente);
  const pares = paresDe(tokens);
  const locales = new Set<string>();
  const candidatos: string[] = [];
  const pila: MarcoOp[] = [];
  tokens.forEach((t, k) => {
    const previo = tokens[k - 1];
    const siguiente = tokens[k + 1];
    const marco = pila[pila.length - 1];
    if (t.tipo === "p") {
      if (t.valor === "(") {
        pila.push({
          tipo: esListaDeParametros(previo, tokens[(pares.get(k) ?? -1) + 1]) ? "lista" : "paren",
          igual: false,
          patron: false,
        });
      } else if (t.valor === ")" || t.valor === "]" || t.valor === "}") {
        while (pila[pila.length - 1]?.tipo === "decl") pila.pop();
        pila.pop();
      } else if (t.valor === "{" || t.valor === "[") {
        pila.push({
          tipo: t.valor === "{" ? "llave" : "corchete",
          igual: false,
          patron: !!marco && !marco.igual &&
            (marco.tipo === "lista" || marco.tipo === "decl" || marco.patron),
        });
      } else if (t.valor === "=") {
        if (marco) marco.igual = true;
      } else if (t.valor === ",") {
        if (marco) marco.igual = false;
      } else if (t.valor === ";") {
        while (pila[pila.length - 1]?.tipo === "decl") pila.pop();
      }
      return;
    }
    if (t.tipo !== "id") return;
    if (previo?.tipo === "p" && (previo.valor === "." || previo.valor === "?.")) return;
    if (previo?.tipo === "id" && (previo.valor === "function" || previo.valor === "class")) {
      locales.add(t.valor);
      return;
    }
    if (marco?.tipo === "decl" && (t.valor === "of" || t.valor === "in")) {
      pila.pop();
      return;
    }
    if (siguiente?.valor === ":" && marco?.tipo === "llave") return;
    if (t.valor === "const" || t.valor === "let" || t.valor === "var") {
      pila.push({ tipo: "decl", igual: false, patron: true });
      return;
    }
    if (siguiente?.valor === "(" && tokens[(pares.get(k + 1) ?? -1) + 1]?.valor === "{") {
      locales.add(t.valor);
      return;
    }
    if (siguiente?.valor === "=>" && previo?.valor !== ")") {
      locales.add(t.valor);
      return;
    }
    if (marco && !marco.igual && (marco.tipo === "lista" || marco.tipo === "decl" || marco.patron)) {
      locales.add(t.valor);
      return;
    }
    candidatos.push(t.valor);
  });
  const propios = (n: string): boolean => !locales.has(n) && !PALABRAS.has(n) && !GLOBALES.has(n);
  const libres = [...new Set(candidatos)].filter((n) => propios(n) && !NOMBRES_NUCLEO.has(n)).sort();
  const delNucleo = [...new Set(candidatos)].filter((n) => propios(n) && NOMBRES_NUCLEO.has(n)).sort();
  return { libres, nucleo: delNucleo };
}

// ===================================================================================== la definición serializable

/** El nombre de la entidad dueña de una clase POJO (la que está en el registro); `null` si no está registrada. */
function nombreDePojo(target: () => PojoClass<any>): string | null {
  const clase = resolvePojo(target);
  return registry.entities().find((r) => r.entity.pojo === clase)?.entity.name ?? null;
}

/** Las relaciones del schema con su `target` como nombre de entidad (las que apuntan a una clase sin registrar no viajan). */
function relacionesDe(
  relations: Record<string, RelationDef> | undefined,
): Record<string, RelationDef> | undefined {
  if (!relations) return undefined;
  const out: Record<string, RelationDef> = {};
  for (const [nombre, rel] of Object.entries(relations)) {
    const target = typeof rel.target === "string" ? rel.target : nombreDePojo(rel.target);
    if (target) out[nombre] = { kind: rel.kind, target, on: rel.on };
  }
  return out;
}

/** El schema de la entidad tal como viaja: sin columnas ocultas y sin el `zod` de las columnas (reglas de negocio). */
function esquemaDe(ctrl: ServerController<any>): Schema {
  const schema = ctrl.entity.pojo.schema;
  const columns: Record<string, ColumnDef> = {};
  for (const [nombre, col] of Object.entries(schema.columns)) {
    if (ctrl.isHidden(nombre)) continue;
    const copia: ColumnDef = { ...col };
    delete copia.zod;
    columns[nombre] = copia;
  }
  const out: Schema = { columns };
  const relations = relacionesDe(schema.relations);
  if (relations) out.relations = relations;
  if (schema.primaryKey) out.primaryKey = schema.primaryKey;
  if (schema.put) out.put = schema.put;
  return out;
}

/** Los endpoints especiales de la entidad: su contrato, sin el `pre` (es un hook). */
function endpointsDe(endpoints: Record<string, EndpointDef<any>>): Record<string, DefEndpoint> | undefined {
  const nombres = Object.keys(endpoints);
  if (!nombres.length) return undefined;
  const out: Record<string, DefEndpoint> = {};
  for (const nombre of nombres) {
    const ep = endpoints[nombre]!;
    const def: DefEndpoint = { method: ep.method, scope: ep.scope };
    if (ep.returns) def.returns = ep.returns;
    if (ep.path) def.path = ep.path;
    out[nombre] = def;
  }
  return out;
}

/** Un path tal como viaja: su parte transversal (sin `zod` ni `ops`). */
function pathDe(p: IrregularPath): DefPath {
  const out: DefPath = { method: p.method, path: p.path };
  if (p.prefix !== undefined) out.prefix = p.prefix;
  if (p.pks !== undefined) out.pks = p.pks;
  if (p.security !== undefined) out.security = p.security;
  if (p.returns !== undefined) out.returns = p.returns;
  if (p.id !== undefined) out.id = p.id;
  return out;
}

/** Los paths tal como viajan (`undefined` si no hay ninguno). */
function pathsDe(paths: Record<string, IrregularPath> | undefined): Record<string, DefPath> | undefined {
  if (!paths || !Object.keys(paths).length) return undefined;
  return Object.fromEntries(Object.entries(paths).map(([nombre, p]) => [nombre, pathDe(p)]));
}

/** La entidad tal como viaja: su parte transversal (sin hooks, sin columnas ocultas, sin `zod` y sin fuentes de `doc`). */
function entidadDe(ctrl: ServerController<any>): DefEntidad {
  const e = ctrl.entity;
  const def = e.def;
  const out: DefEntidad = {
    schema: esquemaDe(ctrl),
    name: e.name,
    singular: def.singular,
    plural: def.plural,
    table: e.table,
    exposed: def.exposed !== false,
    administrable: def.administrable !== false,
  };
  if (def.singularSuffix !== undefined) out.singularSuffix = def.singularSuffix;
  if (def.pluralSuffix !== undefined) out.pluralSuffix = def.pluralSuffix;
  if (def.getInclude !== undefined) out.getInclude = def.getInclude;
  if (def.pageSize !== undefined) out.pageSize = def.pageSize;
  if (def.maxPageSize !== undefined) out.maxPageSize = def.maxPageSize;
  if (def.security !== undefined) out.security = def.security;
  if (def.itemHooksOnLists !== undefined) out.itemHooksOnLists = def.itemHooksOnLists;
  if (ctrl.hasCfg()) out.cfg = true;
  const endpoints = endpointsDe(e.endpoints);
  if (endpoints) out.endpoints = endpoints;
  const paths = pathsDe(def.paths);
  if (paths) out.paths = paths;
  return out;
}

/** De qué plugin es cada controller (los del consumidor no tienen plugin). */
function dueniosDe(router: Router): Map<ServerController<any>, string> {
  const out = new Map<ServerController<any>, string>();
  for (const plugin of router.plugins) for (const ctrl of plugin.list) out.set(ctrl, plugin.name);
  return out;
}

/** Los paths que expone el módulo de un plugin: sus irregulares, sus rutas de raíz y los de cada entidad publicada. */
function entradasDePlugin(plugin: ServerPlugin): EntradaPath[] {
  const out: EntradaPath[] = [];
  for (const [nombre, def] of Object.entries(plugin.def.irregularPaths ?? {})) {
    out.push({ ruta: ["irregularPaths", nombre], def });
  }
  for (const [nombre, def] of Object.entries(plugin.def.rootPaths ?? {})) {
    out.push({ ruta: ["rootPaths", nombre], def });
  }
  for (const [clave, ctrl] of Object.entries(plugin.controllers)) {
    if (!controllerRouteSpecs(ctrl).length) continue;
    for (const [nombre, def] of Object.entries(ctrl.entity.def.paths ?? {})) {
      out.push({ ruta: ["entities", clave, "paths", nombre], def, entity: ctrl.entity });
    }
  }
  return out;
}

/** El módulo de un plugin montado: sus entidades publicadas, sus paths y sus rutas. */
function moduloDePlugin(plugin: ServerPlugin): ModuloEnConstruccion {
  const def: DefModulo = { name: plugin.name };
  const entidades: Record<string, DefEntidad> = {};
  const nombres: string[] = [];
  for (const [clave, ctrl] of Object.entries(plugin.controllers)) {
    if (!controllerRouteSpecs(ctrl).length) continue;
    entidades[clave] = entidadDe(ctrl);
    nombres.push(ctrl.entity.name);
  }
  if (nombres.length) def.entities = entidades;
  const irregulares = pathsDe(plugin.def.irregularPaths);
  if (irregulares) def.irregularPaths = irregulares;
  const raiz = pathsDe(plugin.def.rootPaths);
  if (raiz) def.rootPaths = raiz;
  return { nombre: plugin.name, def, entradas: entradasDePlugin(plugin), entidades: nombres };
}

/** El módulo de las entidades del consumidor (las que van al router sin plugin); `null` si no publica ninguna. */
function moduloDelDominio(nombre: string, ctrls: ServerController<any>[]): ModuloEnConstruccion | null {
  const entidades: Record<string, DefEntidad> = {};
  const nombres: string[] = [];
  const entradas: EntradaPath[] = [];
  for (const ctrl of ctrls) {
    if (!controllerRouteSpecs(ctrl).length) continue;
    const clave = ctrl.entity.name;
    if (entidades[clave]) continue;
    entidades[clave] = entidadDe(ctrl);
    nombres.push(clave);
    for (const [n, def] of Object.entries(ctrl.entity.def.paths ?? {})) {
      entradas.push({ ruta: ["entities", clave, "paths", n], def, entity: ctrl.entity });
    }
  }
  if (!nombres.length) return null;
  return { nombre, def: { name: nombre, entities: entidades }, entradas, entidades: nombres };
}

// ===================================================================================== los módulos

/** El sha256 en hexadecimal de un texto (el ETag de lo que se sirve). */
async function sha256De(texto: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Lo que declara la cabecera de `core.js`; lo que no declare queda como desconocido. */
function cabeceraDelNucleo(texto: string): CabeceraNucleo {
  const m = CABECERA_NUCLEO.exec(texto);
  return {
    der: m?.[1] ?? "desconocido",
    zod: m?.[2] ?? "desconocido",
    plugins: (m?.[3] ?? "").split(",").filter(Boolean),
  };
}

/** El texto de `core.js`: el que inyecta el consumidor (`services.nucleo`) o el fichero que acompaña a este plugin. */
function textoDelNucleo(servicios: ServiciosPublicControllers | undefined): Promise<string> {
  if (servicios?.nucleo) return Promise.resolve(servicios.nucleo());
  if (typeof Deno === "undefined") {
    throw new HttpError(
      500,
      "public-controllers: este entorno no puede leer core.js del disco; pase services.nucleo con el texto del núcleo",
    );
  }
  return Deno.readTextFile(new URL("./core.js", import.meta.url));
}

/** El núcleo listo para servir: sus bytes, su ETag, lo que declara su cabecera y el nombre de su archivo (con hash). */
async function cargarNucleo(servicios: ServiciosPublicControllers | undefined): Promise<NucleoCargado> {
  const texto = await textoDelNucleo(servicios);
  const sha = await sha256De(texto);
  const cabecera = cabeceraDelNucleo(texto);
  return {
    texto,
    bytes: new TextEncoder().encode(texto),
    etag: `"${sha}"`,
    der: cabecera.der,
    zod: cabecera.zod,
    plugins: new Set(cabecera.plugins),
    archivo: `core.${sha.slice(0, 16)}.js`,
  };
}

/** Las rutas irregulares que el servidor tiene registradas (las del API y las de raíz), sin las variantes SSE. */
function irregularesDelRouter(
  router: Router,
): { method: string; path: string; security: { protected: boolean } }[] {
  return [...router.routes, ...router.rootRoutes].filter((r) => r.kind === "extra" && !r.sse);
}

/** El código de una op listo para emitir como valor de una propiedad: un método (`login (a) {}`) pasa a función (`function login (a) {}`). */
function codigoDeOp(fuente: string): string {
  if (!/^(?:async\s+)?(?:\*\s*)?(?!function\b)[A-Za-z_$][\w$]*\s*\(/.test(fuente)) return fuente;
  return fuente.replace(/^(async\s+)?/, (p) => `${p ?? ""}function `);
}

/**
 * Las ops y las rutas de un módulo: las rutas que el servidor publica de sus paths, las ops que se pueden emitir como
 * código (las que se bastan solas) y las que no (con lo que les falta), y los nombres del núcleo que el módulo importa.
 */
function opsDeModulo(router: Router, m: ModuloEnConstruccion, nucleo: NucleoCargado): OpsDeModulo {
  const ops: PublicOp[] = [];
  const rutas: PublicRuta[] = [];
  const emitidas: OpModulo[] = [];
  const imports = new Set<string>();
  const irregulares = irregularesDelRouter(router);
  for (const e of m.entradas) {
    const registrada = irregulares.find((r) =>
      r.method === e.def.method && r.path === joinPath(routePath(e.def, e.entity))
    );
    if (!registrada) continue;
    rutas.push({ metodo: registrada.method, path: registrada.path, publica: !registrada.security.protected });
    for (const [nombre, fn] of Object.entries(e.def.ops ?? {})) {
      const codigo = String(fn);
      const analisis = analizarOp(codigo);
      const autocontenida = analisis.libres.length === 0;
      if (autocontenida) {
        emitidas.push({ ruta: e.ruta, nombre, codigo: codigoDeOp(codigo) });
        for (const n of analisis.nucleo) imports.add(n);
      }
      const op: PublicOp = {
        nombre,
        path: registrada.path,
        emitido: autocontenida || nucleo.plugins.has(m.nombre),
      };
      if (!op.emitido) op.falta = analisis.libres;
      ops.push(op);
    }
  }
  return { ops, rutas, emitidas, imports: [...imports].sort() };
}

/** El nombre del archivo de un módulo: el nombre del plugin saneado y el hash de su contenido. */
function archivoDe(nombre: string, sha: string): string {
  const base = nombre.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "modulo";
  return `${base}.${sha.slice(0, 16)}.js`;
}

/** El código de un módulo: importa el núcleo, monta la definición del estado montado y exporta `crear(config)`. */
function codigoDeModulo(
  m: ModuloEnConstruccion,
  ops: OpModulo[],
  nucleo: NucleoCargado,
  imports: string[],
  conPlugins: boolean,
): string {
  const nombres = [
    "createClient",
    "fusionarDefinicion",
    "instalarOps",
    ...(conPlugins ? ["plugins"] : []),
    ...imports,
  ];
  const fuente = conPlugins ? `plugins[${JSON.stringify(m.nombre)}] ?? null` : "null";
  const lista = ops.map((o) =>
    `{ ruta: ${JSON.stringify(o.ruta)}, ops: { ${
      /^[A-Za-z_$][\w$]*$/.test(o.nombre) ? o.nombre : JSON.stringify(o.nombre)
    }: ${o.codigo} } }`
  ).join(", ");
  return [
    `// DER · public-controllers · módulo "${m.nombre}" · lo genera el servidor: NO EDITAR.`,
    `import { ${nombres.join(", ")} } from "./${nucleo.archivo}";`,
    `const montado = ${JSON.stringify(m.def)};`,
    `const OPS = [${lista}];`,
    `const def = instalarOps(fusionarDefinicion(${fuente}, montado), OPS);`,
    `export const nombre = ${JSON.stringify(m.nombre)};`,
    "export const definicion = def;",
    "export function crear(config) { return createClient(def, config); }",
    "",
  ].join("\n");
}

/** Lo publicado por un router: el manifiesto y los archivos (el núcleo y un módulo por plugin y por el dominio). */
async function construir(
  router: Router,
  cfg: ConfigPublicControllers,
  servicios: ServiciosPublicControllers | undefined,
): Promise<Publicado> {
  const contrato = await contratoDelRouter(router);
  const nucleo = await cargarNucleo(servicios);
  const duenios = dueniosDe(router);
  const modulos = router.plugins.map(moduloDePlugin);
  const dominio = moduloDelDominio(cfg.dominio, router.controllers.filter((c) => !duenios.has(c)));
  if (dominio) modulos.push(dominio);
  const archivos = new Map<string, ArchivoServido>();
  archivos.set(nucleo.archivo, { bytes: nucleo.bytes, etag: nucleo.etag });
  const publicados: PublicModulo[] = [];
  const vistos = new Set<string>();
  for (const m of modulos) {
    if (vistos.has(m.nombre)) {
      throw new HttpError(500, `public-controllers: dos plugins se llaman "${m.nombre}"`);
    }
    vistos.add(m.nombre);
    const { ops, rutas, emitidas, imports } = opsDeModulo(router, m, nucleo);
    const texto = codigoDeModulo(m, emitidas, nucleo, imports, nucleo.plugins.has(m.nombre));
    const sha = await sha256De(texto);
    const archivo = archivoDe(m.nombre, sha);
    const bytes = new TextEncoder().encode(texto);
    archivos.set(archivo, { bytes, etag: `"${sha}"` });
    publicados.push({
      nombre: m.nombre,
      url: `${PREFIJO}/${archivo}`,
      etag: `"${sha}"`,
      bytes: bytes.length,
      entidades: m.entidades,
      rutas,
      ops,
    });
  }
  const core: PublicNucleo = {
    url: `${PREFIJO}/${nucleo.archivo}`,
    etag: nucleo.etag,
    bytes: nucleo.bytes.length,
    der: nucleo.der,
    zod: nucleo.zod,
  };
  const contenido = {
    basePath: router.basePathStr,
    core,
    modulos: publicados,
    entidades: contrato.entidades,
    rutasExtra: contrato.rutasExtra,
  };
  const version = await hashDe(contenido);
  const manifiesto: PublicControllers = { version, generado: new Date().toISOString(), ...contenido };
  return { manifiesto, archivos };
}

const PUBLICADO = new WeakMap<Router, Promise<Publicado>>();

/**
 * Lo que publica un router: el manifiesto y los archivos. Se arma una vez por router (el estado montado no cambia
 * después de construirlo), así que cada petición es un mapa ya calculado.
 */
export function publicar(
  router: Router,
  cfg: ConfigPublicControllers,
  servicios?: ServiciosPublicControllers,
): Promise<Publicado> {
  const previo = PUBLICADO.get(router);
  if (previo) return previo;
  const nuevo = construir(router, cfg, servicios);
  PUBLICADO.set(router, nuevo);
  return nuevo;
}

// ===================================================================================== el plugin

/** La configuración del plugin (con sus defaults ya aplicados). */
function cfgDe(p: ServerPlugin): ConfigPublicControllers {
  return (p.cfg ?? {}) as ConfigPublicControllers;
}

/** Los servicios del consumidor. */
function serviciosDe(p: ServerPlugin): ServiciosPublicControllers {
  return (p.services ?? {}) as ServiciosPublicControllers;
}

/** ¿La petición ya tiene ese ETag? (cabecera `If-None-Match`, con comillas o sin ellas y con varios separados por comas). */
function coincide(req: Request, etag: string): boolean {
  const pedido = req.headers.get("if-none-match");
  if (!pedido) return false;
  const limpio = etag.replace(/"/g, "");
  return pedido.split(",").map((x) => x.trim().replace(/^W\//, "").replace(/"/g, "")).includes(limpio);
}

/** Las cabeceras de una respuesta del endpoint: pública, sin credenciales, sin `sniff` del tipo y con su caché. */
function cabecerasDe(tipo: string, etag: string, cache: string, bytes?: number): Record<string, string> {
  const out: Record<string, string> = {
    "content-type": tipo,
    etag,
    "cache-control": cache,
    "x-content-type-options": "nosniff",
    "access-control-allow-origin": "*",
  };
  if (bytes !== undefined) out["content-length"] = String(bytes);
  return out;
}

/** JSON del server de public-controllers: el manifiesto y los archivos que sirven los controllers de cliente. */
export const publicControllersServer: ServerPluginDef = Obj.insert(publicControllersPlugin, {
  cfg: ZPublicControllersConfig,
  irregularPaths: {
    manifiesto: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const router = this.router;
        if (!router) throw new HttpError(500, "El plugin de public-controllers necesita un router");
        const { manifiesto } = await publicar(router, cfgDe(this), serviciosDe(this));
        const etag = `"${manifiesto.version}"`;
        if (coincide(i.request, etag)) {
          return new Response(null, {
            status: 304,
            headers: cabecerasDe("application/json", etag, "no-cache"),
          });
        }
        return Response.json(manifiesto, { headers: cabecerasDe("application/json", etag, "no-cache") });
      },
    },
    archivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const router = this.router;
        if (!router) throw new HttpError(500, "El plugin de public-controllers necesita un router");
        const { archivos } = await publicar(router, cfgDe(this), serviciosDe(this));
        const archivo = archivos.get(i.params["ruta"] ?? "");
        if (!archivo) {
          return Response.json({ error: "No encontrado" }, {
            status: 404,
            headers: { "access-control-allow-origin": "*" },
          });
        }
        if (coincide(i.request, archivo.etag)) {
          return new Response(null, {
            status: 304,
            headers: cabecerasDe("text/javascript", archivo.etag, TTL_INMUTABLE),
          });
        }
        return new Response(archivo.bytes, {
          status: 200,
          headers: cabecerasDe("text/javascript", archivo.etag, TTL_INMUTABLE, archivo.bytes.length),
        });
      },
    },
  },
}) as ServerPluginDef;
