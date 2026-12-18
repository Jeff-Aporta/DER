/**
 * Generación de PUBLIC-CONTROLLERS: `generarControllersCliente`, LA función única que usan el build (`deno task controllers:build`) y el runtime del plugin (`server.ts`) del endpoint `GET public-controllers`.
 *
 * - QUÉ SIRVE: el manifiesto (el contrato del servidor + el núcleo + los módulos), el núcleo `core.<hash>.js` (el lado
 *   cliente de DER + zod: UNA sola copia, un solo `registry`) y un módulo `<nombre>.<hash>.js` por cada plugin montado y
 *   por las entidades del consumidor. Cada módulo exporta `crear(config)`, que devuelve lo mismo que `createClient` con
 *   el JSON del plugin: `controllers`, `call`, `token`, `setToken` y las acciones como métodos.
 * - QUÉ NO SIRVE: nada de lo que el servidor no publica. No salen columnas `hidden`, ni hooks, ni el `zod` de columnas
 *   y de paths, ni el `cfg` del plugin (con sus `env:`), ni las puertas de seguridad, ni el seed, ni las entidades sin
 *   rutas publicadas.
 * - LAS OPS: las de cada path viajan como CÓDIGO cuando se bastan solas (sólo `this`, globales y lo que exporta el
 *   núcleo). Las que usan auxiliares del propio plugin no se pueden emitir: quedan en `call()` y el manifiesto lo dice
 *   (`acciones[].emitido: false` y `falta`); si el núcleo trae ese plugin de cliente, sus acciones sí quedan como métodos.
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
import type { z } from "zod";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ColumnDef, ColumnType, EndpointDef, RouteFunction, IrregularPath, PojoClass, RelationDef, Schema } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import * as rootdshagentesjobworktreesidiomadersrc02controllersclientindex from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { contractOfRouter, hashOf } from "@Jeff-Aporta/DER/src/02-controllers/contracts/server.ts";
import type { Contracts } from "@Jeff-Aporta/DER/src/02-controllers/contracts/schemas.ts";
import { routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { scopeOf, resolvesPaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { controllerRouteSpecs, joinPath } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ModuleAction, ModuleActions, ActionAnalysis, FileServed, ArtifactControllers, HeaderCore, ConfigPublicControllers, DefEndpoint, DefEntity, DefModule, DefPath, InputPath, ManifiestoCanonical, ActionFrame, ModuleUnderConstruction, ModuleGenerated, CoreLoaded, Published, PublicAction, PublicModule, PublicCore, PublicRoute, ServicesPublicControllers, ActionToken } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { publicControllersPlugin } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";
import { ZArtifactControllers, ZCrudoArtifact, ZPublicControllersConfig } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";


/** El prefijo de las rutas del endpoint (relativo al `basePath` del router). */
const PREFIX = "public-controllers";
/** Un año: los módulos llevan el hash de su contenido en el nombre, así que no cambian nunca. */
export const TTL_INMUTABLE = "public, max-age=31536000, immutable";
/** La cabecera con la que `core.js` declara de qué DER y de qué zod salió y qué plugins de cliente trae. */
const HEADER_CORE = /^\/\* der=(\S+) zod=(\S+) plugins=(\S*) \*\//;
/** La forma que debe tener el código de una op para poder emitirse (método, función o flecha). */
const SHAPE_OF_OP = /^(?:async\s+)?(?:function\b|\(|(?:\*\s*)?[A-Za-z_$][\w$]*\s*(?:\(|=>))/;
/** Las palabras que abren un paréntesis de EXPRESIÓN (no una lista de parámetros). */
const NO_LIST: ReadonlySet<string> = new Set([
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
const ANTES_OF_REGEX: ReadonlySet<string> = new Set([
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
const NAMES_CORE: ReadonlySet<string> = new Set(
  [...Object.keys(rootdshagentesjobworktreesidiomadersrc02controllersclientindex), "z"].filter((n) => /^[A-Za-z_$][\w$]*$/.test(n)),
);

// ===================================================================================== análisis de las acciones

/** ¿El `/` que sigue abre una expresión regular? (lo que va antes es un operador o una palabra clave, no un valor). */
function abreRegex(previo: ActionToken | undefined): boolean {
  if (!previo) return true;
  if (previo.tipo === "id") return ANTES_OF_REGEX.has(previo.valor);
  if (previo.tipo === "v") return false;
  return ![")", "]", "}"].includes(previo.valor);
}

/** El final de una cadena (comilla simple o doble) que empieza en `i`. */
function endOfCadena(src: string, i: number): number {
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
function endOfRegex(src: string, i: number): number {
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
function template(src: string, inicio: number, out: ActionToken[]): number {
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
function escanear(src: string, i: number, out: ActionToken[], closing: string | null): number {
  let nivel = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (closing !== null && c === closing && nivel === 0) return i + 1;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end < 0 ? src.length : end + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      i = endOfCadena(src, i);
      out.push({ tipo: "v", valor: '"' });
      continue;
    }
    if (c === "`") {
      i = template(src, i, out);
      continue;
    }
    if (c === "/" && abreRegex(out[out.length - 1])) {
      i = endOfRegex(src, i);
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
function tokensOf(code: string): ActionToken[] {
  const out: ActionToken[] = [];
  escanear(code, 0, out, null);
  return out;
}

/** El paréntesis que cierra cada paréntesis abierto (por su posición en los tokens). */
function paresOf(tokens: ActionToken[]): Map<number, number> {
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
function esListOfParameters(previo: ActionToken | undefined, closing: ActionToken | undefined): boolean {
  if (!closing) return false;
  if (closing.valor === "=>") return true;
  if (previo?.tipo !== "id") return false;
  if (previo.valor === "function" || previo.valor === "catch") return true;
  return closing.valor === "{" && !NO_LIST.has(previo.valor);
}

/**
 * Analiza el código de una op: qué identificadores usa que el módulo no puede resolver (`libres`: auxiliares del propio
 * plugin) y cuáles salen del núcleo (`nucleo`). Una op con `libres` vacíos se puede emitir tal cual en el módulo.
 */
export function analyzeAction(code: string): ActionAnalysis {
  const source = code.trim();
  if (/\[native code\]/.test(source) || !SHAPE_OF_OP.test(source)) {
    return { libres: ["<sintaxis>"], nucleo: [] };
  }
  const tokens = tokensOf(source);
  const pares = paresOf(tokens);
  const locales = new Set<string>();
  const candidatos: string[] = [];
  const pila: ActionFrame[] = [];
  tokens.forEach((t, k) => {
    const previo = tokens[k - 1];
    const siguiente = tokens[k + 1];
    const frame = pila[pila.length - 1];
    if (t.tipo === "p") {
      if (t.valor === "(") {
        pila.push({
          tipo: esListOfParameters(previo, tokens[(pares.get(k) ?? -1) + 1]) ? "lista" : "paren",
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
          patron: !!frame && !frame.igual &&
            (frame.tipo === "lista" || frame.tipo === "decl" || frame.patron),
        });
      } else if (t.valor === "=") {
        if (frame) frame.igual = true;
      } else if (t.valor === ",") {
        if (frame) frame.igual = false;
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
    if (frame?.tipo === "decl" && (t.valor === "of" || t.valor === "in")) {
      pila.pop();
      return;
    }
    if (siguiente?.valor === ":" && frame?.tipo === "llave") return;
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
    if (frame && !frame.igual && (frame.tipo === "lista" || frame.tipo === "decl" || frame.patron)) {
      locales.add(t.valor);
      return;
    }
    candidatos.push(t.valor);
  });
  const propios = (n: string): boolean => !locales.has(n) && !PALABRAS.has(n) && !GLOBALES.has(n);
  const libres = [...new Set(candidatos)].filter((n) => propios(n) && !NAMES_CORE.has(n)).sort();
  const ofCore = [...new Set(candidatos)].filter((n) => propios(n) && NAMES_CORE.has(n)).sort();
  return { libres, nucleo: ofCore };
}

// ===================================================================================== la definición serializable

/** El nombre de la entidad dueña de una clase POJO (la que está en el registro); `null` si no está registrada. */
function nameOfPojo(target: () => PojoClass<any>): string | null {
  const clase = resolvePojo(target);
  return registry.entities().find((r) => r.entity.pojo === clase)?.entity.name ?? null;
}

/** Las relaciones del schema con su `target` como nombre de entidad (las que apuntan a una clase sin registrar no viajan). */
function relationsOf(
  relations: Record<string, RelationDef> | undefined,
): Record<string, RelationDef> | undefined {
  if (!relations) return undefined;
  const out: Record<string, RelationDef> = {};
  for (const [name, rel] of Object.entries(relations)) {
    const target = typeof rel.target === "string" ? rel.target : nameOfPojo(rel.target);
    if (target) out[name] = { kind: rel.kind, target, on: rel.on };
  }
  return out;
}

/** El schema de la entidad tal como viaja: sin columnas ocultas y sin el `zod` de las columnas (reglas de negocio). */
function schemaOf(ctrl: ServerController<any>): Schema {
  const schema = ctrl.entity.pojo.schema;
  const columns: Record<string, ColumnDef> = {};
  for (const [name, col] of Object.entries(schema.columns)) {
    if (ctrl.isHidden(name)) continue;
    const copia: ColumnDef = { ...col };
    delete copia.zod;
    columns[name] = copia;
  }
  const out: Schema = { columns };
  const relations = relationsOf(schema.relations);
  if (relations) out.relations = relations;
  if (schema.primaryKey) out.primaryKey = schema.primaryKey;
  if (schema.put) out.put = schema.put;
  return out;
}

/** Los endpoints especiales de la entidad: su contrato, sin el `pre` (es un hook). */
function endpointsOf(endpoints: Record<string, EndpointDef<any>>): Record<string, DefEndpoint> | undefined {
  const names = Object.keys(endpoints);
  if (!names.length) return undefined;
  const out: Record<string, DefEndpoint> = {};
  for (const name of names) {
    const ep = endpoints[name]!;
    const def: DefEndpoint = { method: ep.method, scope: ep.scope };
    if (ep.returns) def.returns = ep.returns;
    if (ep.path) def.path = ep.path;
    out[name] = def;
  }
  return out;
}

/** Un path tal como viaja: su parte transversal (sin `zod` ni acciones). */
function pathOf(p: IrregularPath): DefPath {
  const out: DefPath = { method: p.method, path: p.path };
  if (p.prefix !== undefined) out.prefix = p.prefix;
  if (p.pks !== undefined) out.pks = p.pks;
  if (p.security !== undefined) out.security = p.security;
  if (p.returns !== undefined) out.returns = p.returns;
  if (p.id !== undefined) out.id = p.id;
  return out;
}

/** Los paths tal como viajan (`undefined` si no hay ninguno). */
function pathsOf(paths: Record<string, IrregularPath> | undefined): Record<string, DefPath> | undefined {
  if (!paths || !Object.keys(paths).length) return undefined;
  return Object.fromEntries(Object.entries(paths).map(([name, p]) => [name, pathOf(p)]));
}

/** La entidad tal como viaja: su parte transversal (sin hooks, sin columnas ocultas, sin `zod` y sin fuentes de `doc`). */
function entityOf(ctrl: ServerController<any>): DefEntity {
  const e = ctrl.entity;
  const def = e.def;
  const out: DefEntity = {
    schema: schemaOf(ctrl),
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
  const endpoints = endpointsOf(e.endpoints);
  if (endpoints) out.endpoints = endpoints;
  const paths = pathsOf(def.paths);
  if (paths) out.paths = paths;
  return out;
}

/** De qué plugin es cada controller (los del consumidor no tienen plugin). */
function dueniosOf(router: Router): Map<ServerController<any>, string> {
  const out = new Map<ServerController<any>, string>();
  for (const plugin of router.plugins) for (const ctrl of plugin.list) out.set(ctrl, plugin.name);
  return out;
}

/** Las rutas del plugin YA RESUELTAS (los tokens `@…` del JSON, incluidos los alias de ruta). */
function routesResolved(plugin: ServerPlugin): { irregulares: Record<string, IrregularPath>; raiz: Record<string, IrregularPath> } {
  const scope = scopeOf(plugin.def);
  return {
    irregulares: resolvesPaths(plugin.def.irregularPaths, scope, "irregularPaths") ?? {},
    raiz: resolvesPaths(plugin.def.rootPaths, scope, "rootPaths") ?? {},
  };
}

/** Los paths que expone el módulo de un plugin: sus irregulares, sus rutas de raíz y los de cada entidad publicada. */
function entradasOfPlugin(plugin: ServerPlugin): InputPath[] {
  const out: InputPath[] = [];
  const resolved = routesResolved(plugin);
  for (const [nombre, def] of Object.entries(resolved.irregulares)) {
    out.push({ ruta: ["irregularPaths", nombre], def });
  }
  for (const [nombre, def] of Object.entries(resolved.raiz)) {
    out.push({ ruta: ["rootPaths", nombre], def });
  }
  for (const [key, ctrl] of Object.entries(plugin.controllers)) {
    if (!controllerRouteSpecs(ctrl).length) continue;
    for (const [nombre, def] of Object.entries(ctrl.entity.def.paths ?? {})) {
      out.push({ ruta: ["entities", key, "paths", nombre], def, entity: ctrl.entity });
    }
  }
  return out;
}

/** El módulo de un plugin montado: sus entidades publicadas, sus paths y sus rutas. */
function moduleOfPlugin(plugin: ServerPlugin): ModuleUnderConstruction {
  const def: DefModule = { name: plugin.name };
  const entities: Record<string, DefEntity> = {};
  const names: string[] = [];
  for (const [key, ctrl] of Object.entries(plugin.controllers)) {
    if (!controllerRouteSpecs(ctrl).length) continue;
    entities[key] = entityOf(ctrl);
    names.push(ctrl.entity.name);
  }
  if (names.length) def.entities = entities;
  const resolved = routesResolved(plugin);
  const irregulares = pathsOf(resolved.irregulares);
  if (irregulares) def.irregularPaths = irregulares;
  const root = pathsOf(resolved.raiz);
  if (root) def.rootPaths = root;
  return { nombre: plugin.name, def, entradas: entradasOfPlugin(plugin), entidades: names };
}

/** El módulo de las entidades del consumidor (las que van al router sin plugin); `null` si no publica ninguna. */
function moduleOfDomain(name: string, ctrls: ServerController<any>[]): ModuleUnderConstruction | null {
  const entities: Record<string, DefEntity> = {};
  const names: string[] = [];
  const entradas: InputPath[] = [];
  for (const ctrl of ctrls) {
    if (!controllerRouteSpecs(ctrl).length) continue;
    const key = ctrl.entity.name;
    if (entities[key]) continue;
    entities[key] = entityOf(ctrl);
    names.push(key);
    for (const [n, def] of Object.entries(ctrl.entity.def.paths ?? {})) {
      entradas.push({ ruta: ["entities", key, "paths", n], def, entity: ctrl.entity });
    }
  }
  if (!names.length) return null;
  return { nombre: name, def: { name: name, entities: entities }, entradas, entidades: names };
}

// ===================================================================================== los módulos

/** El sha256 en hexadecimal de un texto (el ETag de lo que se sirve). */
async function sha256Of(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Lo que declara la cabecera de `core.js`; lo que no declare queda como desconocido. */
function headerOfCore(text: string): HeaderCore {
  const m = HEADER_CORE.exec(text);
  return {
    der: m?.[1] ?? "desconocido",
    zod: m?.[2] ?? "desconocido",
    plugins: (m?.[3] ?? "").split(",").filter(Boolean),
  };
}

/** El texto de `core.js`: el que inyecta el consumidor (`services.nucleo`) o el fichero que acompaña a este plugin. */
function textOfCore(services: ServicesPublicControllers | undefined): Promise<string> {
  if (services?.nucleo) return Promise.resolve(services.nucleo());
  if (typeof Deno === "undefined") {
    throw new HttpError(
      500,
      "public-controllers: este entorno no puede leer core.js del disco; pase services.nucleo con el texto del núcleo",
    );
  }
  return Deno.readTextFile(new URL("./core.js", import.meta.url));
}

/** El núcleo listo para servir: sus bytes, su ETag, lo que declara su cabecera y el nombre de su archivo (con hash). */
async function loadCore(services: ServicesPublicControllers | undefined): Promise<CoreLoaded> {
  const text = await textOfCore(services);
  const sha = await sha256Of(text);
  const header = headerOfCore(text);
  return {
    texto: text,
    bytes: new TextEncoder().encode(text),
    etag: `"${sha}"`,
    der: header.der,
    zod: header.zod,
    plugins: new Set(header.plugins),
    archivo: `core.${sha.slice(0, 16)}.js`,
  };
}

/** Las rutas irregulares que el servidor tiene registradas (las del API y las de raíz), sin las variantes SSE. */
function irregularesOfRouter(
  router: Router,
): { method: string; path: string; security: { protected: boolean } }[] {
  return [...router.routes, ...router.rootRoutes].filter((r) => r.kind === "extra" && !r.sse);
}

/** El código de una op listo para emitir como valor de una propiedad: un método (`login (a) {}`) pasa a función (`function login (a) {}`). */
function codeOfAction(source: string): string {
  if (!/^(?:async\s+)?(?:\*\s*)?(?!function\b)[A-Za-z_$][\w$]*\s*\(/.test(source)) return source;
  return source.replace(/^(async\s+)?/, (p) => `${p ?? ""}function `);
}

/**
 * Las acciones y las rutas de un módulo: las rutas que el servidor publica de sus paths, las acciones que se pueden emitir como
 * código (las que se bastan solas) y las que no (con lo que les falta), y los nombres del núcleo que el módulo importa.
 */
function actionsOfModule(router: Router, m: ModuleUnderConstruction, core: CoreLoaded): ModuleActions {
  const actions: PublicAction[] = [];
  const routes: PublicRoute[] = [];
  const emitidas: ModuleAction[] = [];
  const imports = new Set<string>();
  const irregulares = irregularesOfRouter(router);
  for (const e of m.entradas) {
    const registered = irregulares.find((r) =>
      r.method === e.def.method && r.path === joinPath(routePath(e.def, e.entity))
    );
    if (!registered) continue;
    routes.push({ metodo: registered.method, path: registered.path, publica: !registered.security.protected });
    // La acción PRINCIPAL de la ruta y sus VARIANTES: cada una es un método del plugin del módulo.
    const actionsRoute: [string, RouteFunction, "accion" | "variante"][] = [];
    if (e.def.action) actionsRoute.push([e.def.action.nombre ?? e.ruta[e.ruta.length - 1] ?? "", e.def.action.fn, "accion"]);
    for (const [nombre, fn] of Object.entries(e.def.variant ?? {})) actionsRoute.push([nombre, fn, "variante"]);
    for (const [nombre, fn, clase] of actionsRoute) {
      const code = String(fn);
      const analisis = analyzeAction(code);
      const autocontenida = analisis.libres.length === 0;
      if (autocontenida) {
        emitidas.push({ ruta: e.ruta, nombre, codigo: codeOfAction(code), clase });
        for (const n of analisis.nucleo) imports.add(n);
      }
      const action: PublicAction = {
        nombre,
        path: registered.path,
        emitido: autocontenida || core.plugins.has(m.nombre),
      };
      if (!action.emitido) action.falta = analisis.libres;
      actions.push(action);
    }
  }
  return { acciones: actions, rutas: routes, emitidas, imports: [...imports].sort() };
}

/** El nombre del archivo de un módulo: el nombre del plugin saneado y el hash de su contenido. */
function fileOf(name: string, sha: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "modulo";
  return `${base}.${sha.slice(0, 16)}.js`;
}

/** El código de un módulo: importa el núcleo, monta la definición del estado montado y exporta `crear(config)`. */
function codeOfModule(
  m: ModuleUnderConstruction,
  actions: ModuleAction[],
  core: CoreLoaded,
  imports: string[],
  conPlugins: boolean,
): string {
  const names = [
    "createClient",
    "mergeDefinition",
    "installActions",
    ...(conPlugins ? ["plugins"] : []),
    ...imports,
  ];
  const source = conPlugins ? `plugins[${JSON.stringify(m.nombre)}] ?? null` : "null";
  const list = actions.map((o) => {
    const key = /^[A-Za-z_$][\w$]*$/.test(o.nombre) ? o.nombre : JSON.stringify(o.nombre);
    if (o.clase === "variante") return `{ ruta: ${JSON.stringify(o.ruta)}, variant: { ${key}: ${o.codigo} } }`;
    return `{ ruta: ${JSON.stringify(o.ruta)}, accion: { fn: ${o.codigo}, nombre: ${JSON.stringify(o.nombre)} } }`;
  }).join(", ");
  return [
    `// DER · public-controllers · módulo "${m.nombre}" · lo genera el servidor: NO EDITAR.`,
    `import { ${names.join(", ")} } from "./${core.archivo}";`,
    `const montado = ${JSON.stringify(m.def)};`,
    `const ACCIONES = [${list}];`,
    `const def = installActions(mergeDefinition(${source}, montado), ACCIONES);`,
    `export const nombre = ${JSON.stringify(m.nombre)};`,
    "export const definicion = def;",
    "export function crear(config) { return createClient(def, config); }",
    "",
  ].join("\n");
}

/** El tipo TypeScript de una columna tal como llega al cliente (JSON). */
const TIPO_TS: Record<ColumnType, string> = {
  string: "string",
  text: "string",
  int: "number",
  bigint: "number",
  float: "number",
  decimal: "number",
  bool: "boolean",
  date: "string",
  datetime: "string",
  time: "string",
  json: "unknown",
  uuid: "string",
};

/** Una clave de objeto en TypeScript: tal cual si es un identificador, entre comillas si no. */
function keyTs(name: string): string { return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name); }

/** El `.d.ts` de un módulo: las filas de sus entidades, sus controllers, sus acciones y `crear(config)` (para `deno check` del front). */
function tiposOfModule(m: ModuleUnderConstruction, actions: PublicAction[]): string {
  const lines: string[] = [
    `// DER · public-controllers · tipos del módulo "${m.nombre}" · lo genera el servidor: NO EDITAR.`,
    "export interface Controller<F> {",
    "  get(fila: Partial<F>): Promise<F | null>;",
    "  post(fila: Partial<F>): Promise<F>;",
    "  put(fila: Partial<F>): Promise<F | null>;",
    "  delete(fila: Partial<F>): Promise<F | null>;",
    "  list(): Promise<F[]>;",
    "  postList(filas: Partial<F>[]): Promise<F[]>;",
    "  putList(filas: Partial<F>[]): Promise<F[]>;",
    "  deleteList(filas: Partial<F>[]): Promise<F[]>;",
    "}",
    "export interface ConfigCliente {",
    "  baseUrl: string;",
    "  fetch?: typeof fetch;",
    "  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);",
    "  token?: string | null;",
    "  onToken?: (token: string | null) => void;",
    "  onFail?: (fallo: { status: number; mensaje: string }) => void;",
    "  cfg?: Record<string, unknown>;",
    "}",
  ];
  const controllers: string[] = [];
  Object.entries(m.def.entities ?? {}).forEach(([key, e], i) => {
    const row = `Fila${i}`;
    lines.push(`/** Fila de \`${key}\`. */`);
    lines.push(`export interface ${row} {`);
    for (const [col, def] of Object.entries(e.schema.columns)) {
      lines.push(`  ${keyTs(col)}?: ${TIPO_TS[def.type] ?? "unknown"} | null;`);
    }
    lines.push("}");
    controllers.push(`    ${keyTs(key)}: Controller<${row}>;`);
  });
  lines.push("export interface Cliente {");
  lines.push("  readonly name: string;");
  lines.push("  readonly controllers: {");
  lines.push(...controllers);
  lines.push("  };");
  lines.push("  readonly token: string | null;");
  lines.push("  setToken(token: string | null): void;");
  lines.push("  call<R = unknown>(path: string, body?: unknown, keys?: Record<string, string>): Promise<R>;");
  const views = new Set<string>();
  for (const action of actions) {
    if (!action.emitido || views.has(action.nombre)) continue;
    views.add(action.nombre);
    lines.push(`  ${keyTs(action.nombre)}(...args: unknown[]): Promise<unknown>;`);
  }
  lines.push("}");
  lines.push(`export declare const nombre: ${JSON.stringify(m.nombre)};`);
  lines.push("export declare const definicion: unknown;");
  lines.push("export declare function crear(config: ConfigCliente): Cliente;");
  lines.push("");
  return lines.join("\n");
}

/** Los módulos a generar de un router: uno por plugin montado y el de las entidades del consumidor (si publica alguna). */
function modulesOf(router: Router, cfg: ConfigPublicControllers): ModuleUnderConstruction[] {
  const duenios = dueniosOf(router);
  const modules = router.plugins.map(moduleOfPlugin);
  const domain = moduleOfDomain(cfg.dominio, router.controllers.filter((c) => !duenios.has(c)));
  if (domain) modules.push(domain);
  return modules;
}

/**
 * La huella de lo montado: el contrato, el núcleo y la definición y el código de las acciones de cada módulo. Si la del router
 * vivo no coincide con la del artefacto construido, el artefacto está viejo y el runtime lo regenera.
 */
function fingerprintOf(router: Router, modules: ModuleUnderConstruction[], coreEtag: string, contract: Contracts): Promise<string> {
  const defs = modules.map((m) => ({
    nombre: m.nombre,
    def: m.def,
    acciones: m.entradas.map((e) => [
      e.def.action ? `${e.def.action.nombre ?? e.ruta[e.ruta.length - 1] ?? ""}:${String(e.def.action.fn)}` : "",
      ...Object.entries(e.def.variant ?? {}).map(([n, fn]) => `${n}:${String(fn)}`),
    ]),
  }));
  return hashOf({
    formato: 1,
    basePath: router.basePathStr,
    nucleo: coreEtag,
    entidades: contract.entidades,
    rutasExtra: contract.rutasExtra,
    modulos: defs,
  });
}

/** El sha256 de integridad de un artefacto: el de todo menos el propio `sha256`. */
function integridadOf(a: Omit<ArtifactControllers, "sha256">): Promise<string> {
  return sha256Of(JSON.stringify({ formato: a.formato, version: a.version, contrato: a.contrato, manifiesto: a.manifiesto, archivos: a.archivos }));
}

/** Un módulo generado: su `.js`, su `.d.ts` y su entrada del manifiesto. */
async function generateModule(router: Router, m: ModuleUnderConstruction, core: CoreLoaded): Promise<ModuleGenerated> {
  const { acciones: actions, rutas: routes, emitidas, imports } = actionsOfModule(router, m, core);
  const text = codeOfModule(m, emitidas, core, imports, core.plugins.has(m.nombre));
  const sha = await sha256Of(text);
  const file = fileOf(m.nombre, sha);
  const tipos = file.replace(/\.js$/, ".d.ts");
  return {
    publico: {
      nombre: m.nombre,
      url: `${PREFIX}/${file}`,
      tipos: `${PREFIX}/${tipos}`,
      etag: `"${sha}"`,
      bytes: new TextEncoder().encode(text).length,
      entidades: m.entidades,
      rutas: routes,
      acciones: actions,
    },
    archivos: { [file]: text, [tipos]: tiposOfModule(m, actions) },
  };
}

/**
 * LA función única que genera los controllers de cliente de un router: el manifiesto canónico, el núcleo, un módulo ESM
 * (con su `.d.ts`) por plugin y por las entidades del consumidor. La usan IGUAL el build (`deno task controllers:build`,
 * que escribe el artefacto en la API) y el runtime «si falta»: por eso los dos dan los mismos bytes.
 */
export async function generateControllersClient(
  router: Router,
  cfg: ConfigPublicControllers,
  services?: ServicesPublicControllers,
): Promise<ArtifactControllers> {
  const contract = await contractOfRouter(router);
  const nucleo = await loadCore(services);
  const modules = modulesOf(router, cfg);
  const files: Record<string, string> = { [nucleo.archivo]: nucleo.texto };
  const publicados: PublicModule[] = [];
  const vistos = new Set<string>();
  for (const m of modules) {
    if (vistos.has(m.nombre)) {
      throw new HttpError(500, `public-controllers: dos plugins se llaman "${m.nombre}"`);
    }
    vistos.add(m.nombre);
    const generated = await generateModule(router, m, nucleo);
    Object.assign(files, generated.archivos);
    publicados.push(generated.publico);
  }
  const core: PublicCore = {
    url: `${PREFIX}/${nucleo.archivo}`,
    etag: nucleo.etag,
    bytes: nucleo.bytes.length,
    der: nucleo.der,
    zod: nucleo.zod,
  };
  const content = {
    basePath: router.basePathStr,
    core,
    modulos: publicados,
    entidades: contract.entidades,
    rutasExtra: contract.rutasExtra,
  };
  const version = await hashOf(content);
  const manifiesto: ManifiestoCanonical = { version, ...content };
  const huella = await fingerprintOf(router, modules, nucleo.etag, contract);
  const body = { formato: 1 as const, version, contrato: huella, manifiesto, archivos: files };
  const sha256 = await integridadOf(body);
  return { ...body, sha256 };
}
/** @deprecated Renombrado a `generateControllersClient` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const generarControllersCliente = generateControllersClient;


/** El texto del artefacto (lo que escribe el build y lo que recibe `services.guardar`): JSON en una línea y salto final. */
function serializarArtifact(a: ArtifactControllers): string { return `${JSON.stringify(a)}\n`; }

/** El artefacto de un texto si es válido y está íntegro (sha256); `null` si no (y entonces el runtime regenera). */
export async function readArtifact(text: string): Promise<ArtifactControllers | null> {
  let crudo: unknown;
  try {
    crudo = JSON.parse(text);
  } catch {
    return null;
  }
  const r = ZArtifactControllers.safeParse(crudo);
  if (!r.success) return null;
  // la integridad se mide sobre el JSON tal como llegó (el Zod reordena las claves al validar)
  const tal = ZCrudoArtifact.parse(crudo);
  const sha = await sha256Of(JSON.stringify({ formato: tal.formato, version: tal.version, contrato: tal.contrato, manifiesto: tal.manifiesto, archivos: tal.archivos }));
  return sha === r.data.sha256 ? r.data : null;
}
/** @deprecated Renombrado a `readArtifact` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const leerArtefacto = readArtifact;


/** El texto del artefacto construido: el que entrega el consumidor (`services.artefacto`) o el de `cfg.artefacto` (Deno). */
async function textOfArtifact(cfg: ConfigPublicControllers, services: ServicesPublicControllers | undefined): Promise<string | null> {
  if (services?.artefacto) {
    const dado = await services.artefacto();
    return dado;
  }
  if (!cfg.artefacto || typeof Deno === "undefined") return null;
  let leido: string | null = null;
  try {
    leido = await Deno.readTextFile(cfg.artefacto);
  } catch {
    leido = null;
  }
  return leido;
}

/** La huella del router vivo, con el núcleo que haya (el del disco o `services.nucleo`; si no hay, el del artefacto). */
async function huellaViva(
  router: Router,
  cfg: ConfigPublicControllers,
  services: ServicesPublicControllers | undefined,
  artifact: ArtifactControllers,
): Promise<string> {
  const contract = await contractOfRouter(router);
  const canRead = Boolean(services?.nucleo) || typeof Deno !== "undefined";
  const etag = canRead ? (await loadCore(services)).etag : artifact.manifiesto.core.etag;
  return fingerprintOf(router, modulesOf(router, cfg), etag, contract);
}

/** Cachea el artefacto regenerado: `services.guardar` si lo hay; si no, lo escribe en `cfg.artefacto` (Deno, si se puede). */
async function saveArtifact(cfg: ConfigPublicControllers, services: ServicesPublicControllers | undefined, a: ArtifactControllers): Promise<void> {
  const text = serializarArtifact(a);
  if (services?.guardar) {
    await services.guardar(text, a.version);
    return;
  }
  if (!cfg.artefacto || typeof Deno === "undefined") return;
  try {
    await Deno.writeTextFile(cfg.artefacto, text);
  } catch {
    // sin permiso de escritura (Worker, solo lectura): queda la caché en memoria
  }
}

/** El tipo MIME de un archivo servido por su extensión. */
function tipoOf(name: string): string {
  return name.endsWith(".d.ts") ? "application/typescript" : "text/javascript";
}

/** Los archivos listos para servir de un artefacto (bytes, ETag = sha256 del texto, tipo y el `.d.ts` de cada `.js`). */
async function filesOf(a: ArtifactControllers): Promise<Map<string, FileServed>> {
  const out = new Map<string, FileServed>();
  for (const [name, text] of Object.entries(a.archivos)) {
    const tipos = name.replace(/\.js$/, ".d.ts");
    const served: FileServed = { bytes: new TextEncoder().encode(text), etag: `"${await sha256Of(text)}"`, tipo: tipoOf(name) };
    if (name.endsWith(".js") && a.archivos[tipos] !== undefined) served.tipos = tipos;
    out.set(name, served);
  }
  return out;
}

/** Los artefactos ya generados, por versión (dos routers con lo mismo montado comparten el suyo). */
const POR_VERSION = new Map<string, ArtifactControllers>();

/**
 * Lo que se sirve según `cfg.runtime`: «si-falta» (defecto) = el artefacto construido si está íntegro y coincide con lo
 * montado, si no se regenera y se cachea; «siempre» = se genera en el runtime sin mirar el artefacto; «nunca» = sólo el
 * artefacto (si falta o está viejo, error 500 que pide correr el build).
 */
async function resolve(
  router: Router,
  cfg: ConfigPublicControllers,
  services: ServicesPublicControllers | undefined,
): Promise<Published> {
  const generated = new Date().toISOString();
  const mode = cfg.runtime ?? "si-falta";
  if (mode !== "siempre") {
    const text = await textOfArtifact(cfg, services);
    const construido = text === null ? null : await readArtifact(text);
    const current = construido !== null && construido.contrato === await huellaViva(router, cfg, services, construido);
    if (construido && current) {
      return { manifiesto: construido.manifiesto, archivos: await filesOf(construido), origen: "artefacto", generado: generated };
    }
    if (mode === "nunca") {
      const reason = construido ? "no coincide con lo montado (huella distinta)" : "falta o no es íntegro (sha256)";
      throw new HttpError(500, `public-controllers: el artefacto ${reason} y cfg.runtime es "nunca": corra deno task controllers:build`);
    }
  }
  const nuevo = await generateControllersClient(router, cfg, services);
  const previo = POR_VERSION.get(nuevo.version);
  const artifact = previo ?? nuevo;
  if (!previo) {
    POR_VERSION.set(nuevo.version, nuevo);
    await saveArtifact(cfg, services, nuevo);
  }
  return { manifiesto: artifact.manifiesto, archivos: await filesOf(artifact), origen: "generado", generado: generated };
}

/**
 * El artefacto de un router listo para escribir (lo que hace `deno task controllers:build`): toma la `cfg` y los servicios
 * del plugin `public-controllers` montado en el router (o la configuración por defecto si no lo monta).
 */
export async function buildArtifact(router: Router): Promise<{ texto: string; version: string }> {
  const plugin = router.plugins.find((p) => p.name === publicControllersPlugin.name);
  const cfg: ConfigPublicControllers = plugin ? cfgOfPlugin(plugin) : cfgNormalizada(ZPublicControllersConfig.parse({}));
  const services: ServicesPublicControllers = plugin ? servicesOfPlugin(plugin) : {};
  const a = await generateControllersClient(router, cfg, services);
  return { texto: serializarArtifact(a), version: a.version };
}
/** @deprecated Renombrado a `buildArtifact` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const construirArtefacto = buildArtifact;


/** La configuración del plugin (con sus defaults ya aplicados por su Zod): las props sin valor NO se escriben. */
export function cfgOfPlugin(p: ServerPlugin): ConfigPublicControllers {
  return cfgNormalizada(ZPublicControllersConfig.parse(p.cfg ?? {}));
}

/** La configuración ya validada por el Zod, sin las props opcionales sin valor (la bandera las prohíbe). */
function cfgNormalizada(cfg: z.infer<typeof ZPublicControllersConfig>): ConfigPublicControllers {
  return { dominio: cfg.dominio, ...(cfg.artefacto === undefined ? {} : { artefacto: cfg.artefacto }), ...(cfg.runtime === undefined ? {} : { runtime: cfg.runtime }) };
}

/** Los servicios del consumidor que lleva el plugin. */
export function servicesOfPlugin(p: ServerPlugin): ServicesPublicControllers {
  const s = p.services ?? {};
  const out: ServicesPublicControllers = {};
  const core = s["nucleo"];
  const artifact = s["artefacto"];
  const save = s["guardar"];
  if (typeof core === "function") out.nucleo = () => core();
  if (typeof artifact === "function") out.artefacto = () => artifact();
  if (typeof save === "function") out.guardar = (text: string, version: string) => save(text, version);
  return out;
}

const PUBLISHED = new WeakMap<Router, Promise<Published>>();

/**
 * Lo que publica un router: el manifiesto y los archivos. Se resuelve una vez por router (el estado montado no cambia
 * después de construirlo), así que cada petición es un mapa ya calculado.
 */
export function publish(
  router: Router,
  cfg: ConfigPublicControllers,
  services?: ServicesPublicControllers,
): Promise<Published> {
  const previo = PUBLISHED.get(router);
  if (previo) return previo;
  const nuevo = resolve(router, cfg, services);
  PUBLISHED.set(router, nuevo);
  return nuevo;
}
/** @deprecated Renombrado a `publish` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const publicar = publish;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `analyzeAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const analizarAccion = analyzeAction;
