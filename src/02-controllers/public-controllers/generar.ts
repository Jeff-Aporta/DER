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
import type { ColumnDef, ColumnType, EndpointDef, FuncionRuta, IrregularPath, PojoClass, RelationDef, Schema } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { resolvePojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import * as nucleo from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { contratoDelRouter, hashDe, jsonDeZod } from "@Jeff-Aporta/DER/src/02-controllers/contratos/server.ts";
import type { Contratos, JsonSchema } from "@Jeff-Aporta/DER/src/02-controllers/contratos/schemas.ts";
import { routePath } from "@Jeff-Aporta/DER/src/02-controllers/plugin.ts";
import { ambitoDe, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { controllerRouteSpecs, joinPath } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import type { ExtraRoute, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { AccionModulo, AccionesDeModulo, AnalisisAccion, ArchivoServido, ArtefactoControllers, CabeceraNucleo, CandidatoOp, ConfigPublicControllers, DefEndpoint, DefEntidad, DefModulo, DefPath, EntradaPath, ManifiestoCanonico, MarcoAccion, ModuloEnConstruccion, ModuloGenerado, NucleoCargado, Publicado, PublicAccion, PublicModulo, PublicNucleo, PublicOp, PublicRuta, ServiciosPublicControllers, TokenAccion } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { publicControllersPlugin } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/index.ts";
import { ZArtefactoControllers, ZCrudoArtefacto, ZPublicControllersConfig } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";


/** El prefijo de las rutas del endpoint (relativo al `basePath` del router). */
const PREFIJO = "public-controllers";
/** Un año: los módulos llevan el hash de su contenido en el nombre, así que no cambian nunca. */
export const TTL_INMUTABLE = "public, max-age=31536000, immutable";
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

// ===================================================================================== análisis de las acciones

/** ¿El `/` que sigue abre una expresión regular? (lo que va antes es un operador o una palabra clave, no un valor). */
function abreRegex(previo: TokenAccion | undefined): boolean {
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
function plantilla(src: string, inicio: number, out: TokenAccion[]): number {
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
function escanear(src: string, i: number, out: TokenAccion[], cierre: string | null): number {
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
function tokensDe(codigo: string): TokenAccion[] {
  const out: TokenAccion[] = [];
  escanear(codigo, 0, out, null);
  return out;
}

/** El paréntesis que cierra cada paréntesis abierto (por su posición en los tokens). */
function paresDe(tokens: TokenAccion[]): Map<number, number> {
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
function esListaDeParametros(previo: TokenAccion | undefined, cierre: TokenAccion | undefined): boolean {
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
export function analizarAccion(codigo: string): AnalisisAccion {
  const fuente = codigo.trim();
  if (/\[native code\]/.test(fuente) || !FORMA_DE_OP.test(fuente)) {
    return { libres: ["<sintaxis>"], nucleo: [] };
  }
  const tokens = tokensDe(fuente);
  const pares = paresDe(tokens);
  const locales = new Set<string>();
  const candidatos: string[] = [];
  const pila: MarcoAccion[] = [];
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

/** Un path tal como viaja: su parte transversal (sin `zod` ni acciones). */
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

/** Las rutas del plugin YA RESUELTAS (los tokens `@…` del JSON, incluidos los alias de ruta). */
function rutasResueltas(plugin: ServerPlugin): { irregulares: Record<string, IrregularPath>; raiz: Record<string, IrregularPath> } {
  const ambito = ambitoDe(plugin.def);
  return {
    irregulares: resuelvePaths(plugin.def.irregularPaths, ambito, "irregularPaths") ?? {},
    raiz: resuelvePaths(plugin.def.rootPaths, ambito, "rootPaths") ?? {},
  };
}

/** Los paths que expone el módulo de un plugin: sus irregulares, sus rutas de raíz y los de cada entidad publicada. */
function entradasDePlugin(plugin: ServerPlugin): EntradaPath[] {
  const out: EntradaPath[] = [];
  const resueltas = rutasResueltas(plugin);
  for (const [nombre, def] of Object.entries(resueltas.irregulares)) {
    out.push({ ruta: ["irregularPaths", nombre], def });
  }
  for (const [nombre, def] of Object.entries(resueltas.raiz)) {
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
  const resueltas = rutasResueltas(plugin);
  const irregulares = pathsDe(resueltas.irregulares);
  if (irregulares) def.irregularPaths = irregulares;
  const raiz = pathsDe(resueltas.raiz);
  if (raiz) def.rootPaths = raiz;
  return { nombre: plugin.name, def, entradas: entradasDePlugin(plugin), entidades: nombres };
}

/** Las rutas extra del CONSUMIDOR (las suyas: las `routes` del router y las de sus controllers). */
function extrasDelConsumidor(router: Router): ExtraRoute[] {
  const out: ExtraRoute[] = [];
  for (const extra of router.options.routes ?? []) out.push(extra);
  for (const ctrl of router.controllers) {
    for (const extra of ctrl.config.routes ?? []) out.push(extra);
  }
  return out;
}

/** El módulo de las entidades del consumidor (las que van al router sin plugin) y de sus rutas extra; `null` si no publica ninguna. */
function moduloDelDominio(
  nombre: string,
  ctrls: ServerController<any>[],
  extras: ExtraRoute[],
): ModuloEnConstruccion | null {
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
  for (const extra of extras) {
    entradas.push({ ruta: ["extra", extra.id ?? extra.path.replace(/[^A-Za-z0-9_-]+/g, "-")], def: extra });
  }
  if (!nombres.length && !extras.length) return null;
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
function codigoDeAccion(fuente: string): string {
  if (!/^(?:async\s+)?(?:\*\s*)?(?!function\b)[A-Za-z_$][\w$]*\s*\(/.test(fuente)) return fuente;
  return fuente.replace(/^(async\s+)?/, (p) => `${p ?? ""}function `);
}

/**
 * Las acciones y las rutas de un módulo: las rutas que el servidor publica de sus paths, las acciones que se pueden emitir como
 * código (las que se bastan solas) y las que no (con lo que les falta), y los nombres del núcleo que el módulo importa.
 */
function accionesDeModulo(router: Router, m: ModuloEnConstruccion, nucleo: NucleoCargado): AccionesDeModulo {
  const acciones: PublicAccion[] = [];
  const rutas: PublicRuta[] = [];
  const emitidas: AccionModulo[] = [];
  const imports = new Set<string>();
  const irregulares = irregularesDelRouter(router);
  for (const e of m.entradas) {
    const registrada = irregulares.find((r) =>
      r.method === e.def.method && r.path === joinPath(routePath(e.def, e.entity))
    );
    if (!registrada) continue;
    rutas.push({ metodo: registrada.method, path: registrada.path, publica: !registrada.security.protected });
    // La acción PRINCIPAL de la ruta y sus VARIANTES: cada una es un método del plugin del módulo.
    const accionesRuta: [string, FuncionRuta, "accion" | "variante"][] = [];
    if (e.def.action) accionesRuta.push([e.def.action.nombre ?? e.ruta[e.ruta.length - 1] ?? "", e.def.action.fn, "accion"]);
    for (const [nombre, fn] of Object.entries(e.def.variant ?? {})) accionesRuta.push([nombre, fn, "variante"]);
    for (const [nombre, fn, clase] of accionesRuta) {
      const codigo = String(fn);
      const analisis = analizarAccion(codigo);
      const autocontenida = analisis.libres.length === 0;
      if (autocontenida) {
        emitidas.push({ ruta: e.ruta, nombre, codigo: codigoDeAccion(codigo), clase });
        for (const n of analisis.nucleo) imports.add(n);
      }
      const accion: PublicAccion = {
        nombre,
        path: registrada.path,
        emitido: autocontenida || nucleo.plugins.has(m.nombre),
      };
      if (!accion.emitido) accion.falta = analisis.libres;
      acciones.push(accion);
    }
  }
  return { acciones, rutas, emitidas, imports: [...imports].sort() };
}

/** El nombre del archivo de un módulo: el nombre del plugin saneado y el hash de su contenido. */
function archivoDe(nombre: string, sha: string): string {
  const base = nombre.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "modulo";
  return `${base}.${sha.slice(0, 16)}.js`;
}

// ===================================================================================== las ops

/** La seguridad de cada ruta montada (si pide sesión): la clave es "MÉTODO /ruta". */
function seguridadDe(router: Router): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const r of [...router.routes, ...router.rootRoutes]) out.set(`${r.method} ${r.path}`, r.security.protected);
  return out;
}

/** La salida de una ruta: la del Zod declarado, la del POJO de su entidad o la de su lista; `null` si no se sabe. */
function outputOfRoute(
  def: IrregularPath,
  entidad: string | null,
  esquemas: Map<string, JsonSchema>,
): JsonSchema | null {
  if (def.salida) return jsonDeZod(def.salida);
  if (!entidad) return null;
  const esquema = esquemas.get(entidad);
  if (!esquema) return null;
  if (def.returns === "list") return { type: "array", items: esquema };
  if (def.returns === "pojo") return esquema;
  return null;
}

/** El nombre de una op de ruta: el del módulo y el de la ruta (la de una entidad, con su clave). */
function nameOfOp(modulo: string, ruta: string[]): string {
  if (ruta[0] === "extra") return `extra.${ruta[1]}`;
  if (ruta[0] === "entities") return `${modulo}.${ruta[1]}.${ruta[3]}`;
  if (ruta[0] === "rootPaths") return `${modulo}.raiz.${ruta[1]}`;
  return `${modulo}.${ruta[1]}`;
}

/**
 * LAS OPS del manifiesto: el CRUD de cada entidad publicada, las rutas de cada módulo (las irregulares y las de sus
 * entidades) y las rutas extra del CONSUMIDOR. Cada op declara su entrada y su salida (los JSON Schema que salen del Zod
 * del servidor); una ruta cuya salida no se sabe NO se publica como op (queda en `call()`).
 */
function opsDe(router: Router, modulos: ModuloEnConstruccion[], contrato: Contratos): PublicOp[] {
  const ops: PublicOp[] = [];
  const vistos = new Set<string>();
  const seguridad = seguridadDe(router);
  const esquemas = new Map(contrato.entidades.map((e) => [e.nombre, e.esquema]));
  const meter = (op: PublicOp): void => {
    if (vistos.has(op.nombre)) throw new HttpError(500, `public-controllers: dos ops se llaman "${op.nombre}"`);
    vistos.add(op.nombre);
    ops.push(op);
  };
  const publica = (metodo: string, path: string): boolean => seguridad.get(`${metodo} ${path}`) === false;
  for (const m of modulos) {
    for (const [clave, e] of Object.entries(m.def.entities ?? {})) {
      const c = contrato.entidades.find((x) => x.nombre === e.name);
      if (!c) continue;
      const cruds: [string, string, string][] = [
        ["list", "GET", c.rutas.list],
        ["get", "GET", c.rutas.get],
        ["post", "POST", c.rutas.post],
        ["put", "PUT", c.rutas.put],
        ["delete", "DELETE", c.rutas.delete],
      ];
      for (const [accion, metodo, path] of cruds) {
        if (!path) continue;
        const output: JsonSchema = accion === "list" ? { type: "array", items: c.esquema } : c.esquema;
        const input = accion === "post" || accion === "put" ? c.esquema : undefined;
        meter({
          nombre: `${m.nombre}.${clave}.${accion}`,
          metodo,
          path,
          clase: "crud",
          entidad: clave,
          publica: publica(metodo, path),
          ...(input ? { entrada: input } : {}),
          salida: output,
          emitido: true,
          modulo: m.nombre,
        });
      }
    }
  }
  const candidatos: CandidatoOp[] = [];
  for (const m of modulos) {
    for (const e of m.entradas) {
      if (e.ruta[0] === "rootPaths") continue;
      const esExtra = e.ruta[0] === "extra";
      candidatos.push({
        nombre: esExtra ? `extra.${e.def.id}` : nameOfOp(m.nombre, e.ruta),
        clase: esExtra ? "extra" : "ruta",
        def: e.def,
        path: joinPath(routePath(e.def, e.entity)),
        entidad: e.entity?.name ?? null,
        modulo: m.nombre,
      });
    }
  }
  for (const c of candidatos) {
    const route = router.routes.find((r) => r.method === c.def.method && r.path === c.path && !r.sse);
    const sse = router.routes.find((r) => r.method === c.def.method && r.path === `${c.path}/sse`);
    const output = outputOfRoute(c.def, c.entidad, esquemas);
    if (route && output) {
      meter({
        nombre: c.nombre,
        metodo: c.def.method,
        path: c.path,
        clase: c.def.clase === "archivo" ? "archivo" : c.clase,
        publica: publica(c.def.method, c.path),
        ...(c.def.zod ? { entrada: jsonDeZod(c.def.zod) } : {}),
        salida: output,
        emitido: true,
        ...(c.modulo ? { modulo: c.modulo } : {}),
      });
    }
    if (sse && c.def.salida) {
      meter({
        nombre: `${c.nombre}.evento`,
        metodo: c.def.method,
        path: `${c.path}/sse`,
        clase: "evento",
        publica: publica(c.def.method, `${c.path}/sse`),
        salida: jsonDeZod(c.def.salida),
        emitido: true,
        ...(c.modulo ? { modulo: c.modulo } : {}),
      });
    }
  }
  return ops;
}

/** El código de un módulo: importa el núcleo, monta la definición del estado montado y exporta `crear(config)`. */
function codigoDeModulo(
  m: ModuloEnConstruccion,
  acciones: AccionModulo[],
  nucleo: NucleoCargado,
  imports: string[],
  conPlugins: boolean,
  ops: PublicOp[],
): string {
  const nombres = [
    "buildClient",
    "fusionarDefinicion",
    "instalarAcciones",
    ...(conPlugins ? ["plugins"] : []),
    ...imports,
  ];
  const fuente = conPlugins ? `plugins[${JSON.stringify(m.nombre)}] ?? null` : "null";
  const lista = acciones.map((o) => {
    const clave = /^[A-Za-z_$][\w$]*$/.test(o.nombre) ? o.nombre : JSON.stringify(o.nombre);
    if (o.clase === "variante") return `{ ruta: ${JSON.stringify(o.ruta)}, variant: { ${clave}: ${o.codigo} } }`;
    return `{ ruta: ${JSON.stringify(o.ruta)}, accion: { fn: ${o.codigo}, nombre: ${JSON.stringify(o.nombre)} } }`;
  }).join(", ");
  return [
    `// DER · public-controllers · módulo "${m.nombre}" · lo genera el servidor: NO EDITAR.`,
    `import { ${nombres.join(", ")} } from "./${nucleo.archivo}";`,
    `const montado = ${JSON.stringify(m.def)};`,
    `const ACCIONES = [${lista}];`,
    `const OPS = ${JSON.stringify(ops)};`,
    `const def = instalarAcciones(fusionarDefinicion(${fuente}, montado), ACCIONES);`,
    `export const nombre = ${JSON.stringify(m.nombre)};`,
    "export const definicion = def;",
    "export function crear(config) { return buildClient([def], OPS, config); }",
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
function claveTs(nombre: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(nombre) ? nombre : JSON.stringify(nombre);
}

/** Los esquemas de una lista del JSON Schema (`anyOf`, `prefixItems`…); vacía si no la hay. */
const schemasOf = (v: unknown): JsonSchema[] => Array.isArray(v) ? v.filter((x) => typeof x === "object" && x !== null) as JsonSchema[] : [];

/** Una unión de tipos sin repetidos. */
const unionTs = (tipos: string[]): string => [...new Set(tipos)].join(" | ");

/** Un tipo listo para llevar algo detrás (`[]`) o al lado (`&`): una unión o una intersección va entre paréntesis. */
function groupTs(tipo: string): string {
  // Lo que va entre comillas (un valor de una enumeración) no cuenta: puede llevar cualquier signo.
  const bare = tipo.split('"').filter((_, i) => i % 2 === 0).join("_");
  let depth = 0;
  for (const c of bare) {
    if ("{([<".includes(c)) depth++;
    else if ("})]>".includes(c)) depth--;
    else if (depth === 0 && (c === "|" || c === "&")) return `(${tipo})`;
  }
  return tipo;
}

/** Los campos de un objeto y, si admite más claves, su diccionario. */
function objectTs(esquema: JsonSchema): string {
  const requeridos = new Set(esquema.required ?? []);
  const partes = Object.entries(esquema.properties ?? {}).map(([nombre, p]) =>
    `${claveTs(nombre)}${requeridos.has(nombre) ? "" : "?"}: ${tsDeJsonSchema(p)}`
  );
  const mas = esquema["additionalProperties"];
  const dict = mas && typeof mas === "object" ? `Record<string, ${tsDeJsonSchema(mas as JsonSchema)}>` : null;
  if (!partes.length) return dict ?? "Record<string, unknown>";
  const objeto = `{ ${partes.join("; ")} }`;
  return mas === true || dict ? `${objeto} & ${mas === true ? "Record<string, unknown>" : dict}` : objeto;
}

/** El tipo TypeScript de un JSON Schema (el que sale del Zod del servidor): lo que declara el `.d.ts` de una op. */
export function tsDeJsonSchema(esquema: JsonSchema): string {
  if (Array.isArray(esquema["enum"])) return unionTs(esquema["enum"].map((v) => JSON.stringify(v)));
  if ("const" in esquema) return JSON.stringify(esquema["const"]);
  const opciones = [...schemasOf(esquema["anyOf"]), ...schemasOf(esquema["oneOf"])];
  if (opciones.length) return unionTs(opciones.map((o) => tsDeJsonSchema(o)));
  const todas = schemasOf(esquema["allOf"]);
  if (todas.length) return todas.map((t) => groupTs(tsDeJsonSchema(t))).join(" & ");
  const tipo: unknown = esquema.type;
  if (Array.isArray(tipo)) return unionTs(tipo.map((t) => tsDeJsonSchema({ ...esquema, type: t })));
  if (tipo === "array") {
    const tupla = schemasOf(esquema["prefixItems"]);
    if (tupla.length) return `[${tupla.map((t) => tsDeJsonSchema(t)).join(", ")}]`;
    const items = esquema["items"];
    return items && typeof items === "object" ? `${groupTs(tsDeJsonSchema(items as JsonSchema))}[]` : "unknown[]";
  }
  if (tipo === "string") return "string";
  if (tipo === "number" || tipo === "integer") return "number";
  if (tipo === "boolean") return "boolean";
  if (tipo === "null") return "null";
  if (tipo === "object" || esquema.properties) return objectTs(esquema);
  return "unknown";
}

/** Las llaves de la ruta de una op (las que van entre llaves en su path). */
function keysOf(op: PublicOp): string[] { return [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? ""); }

/**
 * El `.d.ts` de un módulo: las filas de sus entidades, sus controllers, sus ops (con la firma EXACTA: la entrada y la salida
 * que declara el manifiesto), sus acciones y `crear(config)` (para `deno check` del front).
 */
function tiposDeModulo(m: ModuloEnConstruccion, acciones: PublicAccion[], ops: PublicOp[]): string {
  const lineas: string[] = [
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
  const rows = new Map<string, string>();
  Object.entries(m.def.entities ?? {}).forEach(([clave, e], i) => {
    const row = `Fila${i}`;
    rows.set(clave, row);
    lineas.push(`/** Fila de \`${clave}\`. */`);
    lineas.push(`export interface ${row} {`);
    for (const [col, def] of Object.entries(e.schema.columns)) {
      lineas.push(`  ${claveTs(col)}?: ${TIPO_TS[def.type] ?? "unknown"} | null;`);
    }
    lineas.push("}");
    controllers.push(`    ${claveTs(clave)}: Controller<${row}>;`);
  });
  lineas.push("export type OpcionesOp = { signal?: AbortSignal; headers?: HeadersInit };");
  lineas.push("export interface Cliente {");
  lineas.push("  readonly name: string;");
  lineas.push("  readonly controllers: {");
  lineas.push(...controllers);
  lineas.push("  };");
  lineas.push("  readonly ops: {");
  for (const op of ops) {
    const row = op.entidad ? rows.get(op.entidad) : undefined;
    const input = op.entrada ? (row ?? tsDeJsonSchema(op.entrada)) : undefined;
    const output = op.clase === "crud" && row ? (op.nombre.endsWith(".list") ? `${row}[]` : row) : tsDeJsonSchema(op.salida);
    const keys = keysOf(op);
    const params = `{ ${keys.map((k) => `${claveTs(k)}: string`).join("; ")} }`;
    const query = op.metodo === "GET" && !keys.length ? "?" : "";
    // La entrada va SIEMPRE primero (una op sin entrada recibe `undefined`): es el orden con el que se llama de verdad.
    const args = [
      input ? `entrada${query}: ${input}` : keys.length ? "entrada: undefined" : "entrada?: undefined",
      keys.length ? `llaves: ${params}` : "llaves?: Record<string, never>",
      "opciones?: OpcionesOp",
    ].join(", ");
    const extra: string[] = [];
    const conLlaves = keys.length ? `params: ${params}` : "params?: Record<string, never>";
    if (op.clase === "archivo" && op.metodo === "GET") extra.push(`bajar(${args}): Promise<Blob>`);
    if (op.clase === "archivo" && op.metodo !== "GET") extra.push(`subir(archivo: Blob, opciones${keys.length ? "" : "?"}: OpcionesOp & { ${conLlaves}; campo?: string; datos?: Record<string, string>; onProgreso?: (porcentaje: number) => void }): Promise<${output}>`);
    if (op.clase === "evento") extra.push(`eventos(opciones${keys.length ? "" : "?"}: { ${conLlaves}; signal?: AbortSignal }): AsyncIterable<${output}>`);
    lineas.push(`    ${JSON.stringify(op.nombre)}: { ${[`(${args}): Promise<${output}>`, ...extra].join("; ")} };`);
  }
  lineas.push("  };");
  lineas.push("  readonly token: string | null;");
  lineas.push("  setToken(token: string | null): void;");
  lineas.push("  call<R = unknown>(path: string, body?: unknown, keys?: Record<string, string>): Promise<R>;");
  const vistas = new Set<string>();
  for (const accion of acciones) {
    if (!accion.emitido || vistas.has(accion.nombre)) continue;
    vistas.add(accion.nombre);
    lineas.push(`  ${claveTs(accion.nombre)}(...args: unknown[]): Promise<unknown>;`);
  }
  lineas.push("}");
  lineas.push(`export declare const nombre: ${JSON.stringify(m.nombre)};`);
  lineas.push("export declare const definicion: unknown;");
  lineas.push("export declare function crear(config: ConfigCliente): Cliente;");
  lineas.push("");
  return lineas.join("\n");
}

/** Los módulos a generar de un router: uno por plugin montado y el de las entidades del consumidor (si publica alguna). */
function modulosDe(router: Router, cfg: ConfigPublicControllers): ModuloEnConstruccion[] {
  const duenios = dueniosDe(router);
  const modulos = router.plugins.map(moduloDePlugin);
  const extras = extrasDelConsumidor(router);
  const dominio = moduloDelDominio(cfg.dominio, router.controllers.filter((c) => !duenios.has(c)), extras);
  if (dominio) modulos.push(dominio);
  return modulos;
}

/**
 * La huella de lo montado: el contrato, el núcleo y la definición y el código de las acciones de cada módulo. Si la del router
 * vivo no coincide con la del artefacto construido, el artefacto está viejo y el runtime lo regenera.
 */
function huellaDe(
  router: Router,
  modulos: ModuloEnConstruccion[],
  nucleoEtag: string,
  contrato: Contratos,
  ops: PublicOp[],
): Promise<string> {
  const defs = modulos.map((m) => ({
    nombre: m.nombre,
    def: m.def,
    acciones: m.entradas.map((e) => [
      e.def.action ? `${e.def.action.nombre ?? e.ruta[e.ruta.length - 1] ?? ""}:${String(e.def.action.fn)}` : "",
      ...Object.entries(e.def.variant ?? {}).map(([n, fn]) => `${n}:${String(fn)}`),
    ]),
  }));
  return hashDe({
    formato: 1,
    basePath: router.basePathStr,
    nucleo: nucleoEtag,
    entidades: contrato.entidades,
    rutasExtra: contrato.rutasExtra,
    ops,
    modulos: defs,
  });
}

/** El sha256 de integridad de un artefacto: el de todo menos el propio `sha256`. */
function integridadDe(a: Omit<ArtefactoControllers, "sha256">): Promise<string> {
  return sha256De(JSON.stringify({ formato: a.formato, version: a.version, contrato: a.contrato, manifiesto: a.manifiesto, archivos: a.archivos }));
}

/** Un módulo generado: su `.js`, su `.d.ts` y su entrada del manifiesto. */
async function generarModulo(
  router: Router,
  m: ModuloEnConstruccion,
  nucleo: NucleoCargado,
  ops: PublicOp[],
): Promise<ModuloGenerado> {
  const { acciones, rutas, emitidas, imports } = accionesDeModulo(router, m, nucleo);
  const text = codigoDeModulo(m, emitidas, nucleo, imports, nucleo.plugins.has(m.nombre), ops);
  const sha = await sha256De(text);
  const archivo = archivoDe(m.nombre, sha);
  const tipos = archivo.replace(/\.js$/, ".d.ts");
  return {
    publico: {
      nombre: m.nombre,
      url: `${PREFIJO}/${archivo}`,
      tipos: `${PREFIJO}/${tipos}`,
      etag: `"${sha}"`,
      bytes: new TextEncoder().encode(text).length,
      entidades: m.entidades,
      rutas,
      acciones,
      def: m.def,
    },
    archivos: { [archivo]: text, [tipos]: tiposDeModulo(m, acciones, ops) },
  };
}

/**
 * LA función única que genera los controllers de cliente de un router: el manifiesto canónico, el núcleo, un módulo ESM
 * (con su `.d.ts`) por plugin y por las entidades del consumidor. La usan IGUAL el build (`deno task controllers:build`,
 * que escribe el artefacto en la API) y el runtime «si falta»: por eso los dos dan los mismos bytes.
 */
export async function generarControllersCliente(
  router: Router,
  cfg: ConfigPublicControllers,
  servicios?: ServiciosPublicControllers,
): Promise<ArtefactoControllers> {
  const contrato = await contratoDelRouter(router);
  const nucleo = await cargarNucleo(servicios);
  const modulos = modulosDe(router, cfg);
  const ops = opsDe(router, modulos, contrato);
  const archivos: Record<string, string> = { [nucleo.archivo]: nucleo.texto };
  const publicados: PublicModulo[] = [];
  const vistos = new Set<string>();
  for (const m of modulos) {
    if (vistos.has(m.nombre)) {
      throw new HttpError(500, `public-controllers: dos plugins se llaman "${m.nombre}"`);
    }
    vistos.add(m.nombre);
    const generado = await generarModulo(router, m, nucleo, ops.filter((o) => o.modulo === m.nombre));
    Object.assign(archivos, generado.archivos);
    publicados.push(generado.publico);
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
    ops,
    entidades: contrato.entidades,
    rutasExtra: contrato.rutasExtra,
  };
  const version = await hashDe(contenido);
  const manifiesto: ManifiestoCanonico = { version, ...contenido };
  const huella = await huellaDe(router, modulos, nucleo.etag, contrato, ops);
  const cuerpo = { formato: 1 as const, version, contrato: huella, manifiesto, archivos };
  const sha256 = await integridadDe(cuerpo);
  return { ...cuerpo, sha256 };
}

/** El texto del artefacto (lo que escribe el build y lo que recibe `services.guardar`): JSON en una línea y salto final. */
function serializarArtefacto(a: ArtefactoControllers): string { return `${JSON.stringify(a)}\n`; }

/** El artefacto de un texto si es válido y está íntegro (sha256); `null` si no (y entonces el runtime regenera). */
export async function leerArtefacto(texto: string): Promise<ArtefactoControllers | null> {
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return null;
  }
  const r = ZArtefactoControllers.safeParse(crudo);
  if (!r.success) return null;
  // la integridad se mide sobre el JSON tal como llegó (el Zod reordena las claves al validar)
  const tal = ZCrudoArtefacto.parse(crudo);
  const sha = await sha256De(JSON.stringify({ formato: tal.formato, version: tal.version, contrato: tal.contrato, manifiesto: tal.manifiesto, archivos: tal.archivos }));
  return sha === r.data.sha256 ? r.data : null;
}

/** El texto del artefacto construido: el que entrega el consumidor (`services.artefacto`) o el de `cfg.artefacto` (Deno). */
async function textoDelArtefacto(cfg: ConfigPublicControllers, servicios: ServiciosPublicControllers | undefined): Promise<string | null> {
  if (servicios?.artefacto) {
    const dado = await servicios.artefacto();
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
  servicios: ServiciosPublicControllers | undefined,
  artefacto: ArtefactoControllers,
): Promise<string> {
  const contrato = await contratoDelRouter(router);
  const puedeLeer = Boolean(servicios?.nucleo) || typeof Deno !== "undefined";
  const etag = puedeLeer ? (await cargarNucleo(servicios)).etag : artefacto.manifiesto.core.etag;
  const modulos = modulosDe(router, cfg);
  return huellaDe(router, modulos, etag, contrato, opsDe(router, modulos, contrato));
}

/** Cachea el artefacto regenerado: `services.guardar` si lo hay; si no, lo escribe en `cfg.artefacto` (Deno, si se puede). */
async function guardarArtefacto(cfg: ConfigPublicControllers, servicios: ServiciosPublicControllers | undefined, a: ArtefactoControllers): Promise<void> {
  const texto = serializarArtefacto(a);
  if (servicios?.guardar) {
    await servicios.guardar(texto, a.version);
    return;
  }
  if (!cfg.artefacto || typeof Deno === "undefined") return;
  try {
    await Deno.writeTextFile(cfg.artefacto, texto);
  } catch {
    // sin permiso de escritura (Worker, solo lectura): queda la caché en memoria
  }
}

/** El tipo MIME de un archivo servido por su extensión. */
function tipoDe(nombre: string): string {
  return nombre.endsWith(".d.ts") ? "application/typescript" : "text/javascript";
}

/** Los archivos listos para servir de un artefacto (bytes, ETag = sha256 del texto, tipo y el `.d.ts` de cada `.js`). */
async function archivosDe(a: ArtefactoControllers): Promise<Map<string, ArchivoServido>> {
  const out = new Map<string, ArchivoServido>();
  for (const [nombre, texto] of Object.entries(a.archivos)) {
    const tipos = nombre.replace(/\.js$/, ".d.ts");
    const servido: ArchivoServido = { bytes: new TextEncoder().encode(texto), etag: `"${await sha256De(texto)}"`, tipo: tipoDe(nombre) };
    if (nombre.endsWith(".js") && a.archivos[tipos] !== undefined) servido.tipos = tipos;
    out.set(nombre, servido);
  }
  return out;
}

/** Los artefactos ya generados, por versión (dos routers con lo mismo montado comparten el suyo). */
const POR_VERSION = new Map<string, ArtefactoControllers>();

/**
 * Lo que se sirve según `cfg.runtime`: «si-falta» (defecto) = el artefacto construido si está íntegro y coincide con lo
 * montado, si no se regenera y se cachea; «siempre» = se genera en el runtime sin mirar el artefacto; «nunca» = sólo el
 * artefacto (si falta o está viejo, error 500 que pide correr el build).
 */
async function resolver(
  router: Router,
  cfg: ConfigPublicControllers,
  servicios: ServiciosPublicControllers | undefined,
): Promise<Publicado> {
  const generado = new Date().toISOString();
  const modo = cfg.runtime ?? "si-falta";
  if (modo !== "siempre") {
    const texto = await textoDelArtefacto(cfg, servicios);
    const construido = texto === null ? null : await leerArtefacto(texto);
    const vigente = construido !== null && construido.contrato === await huellaViva(router, cfg, servicios, construido);
    if (construido && vigente) {
      return { manifiesto: construido.manifiesto, archivos: await archivosDe(construido), origen: "artefacto", generado };
    }
    if (modo === "nunca") {
      const motivo = construido ? "no coincide con lo montado (huella distinta)" : "falta o no es íntegro (sha256)";
      throw new HttpError(500, `public-controllers: el artefacto ${motivo} y cfg.runtime es "nunca": corra deno task controllers:build`);
    }
  }
  const nuevo = await generarControllersCliente(router, cfg, servicios);
  const previo = POR_VERSION.get(nuevo.version);
  const artefacto = previo ?? nuevo;
  if (!previo) {
    POR_VERSION.set(nuevo.version, nuevo);
    await guardarArtefacto(cfg, servicios, nuevo);
  }
  return { manifiesto: artefacto.manifiesto, archivos: await archivosDe(artefacto), origen: "generado", generado };
}

/**
 * El artefacto de un router listo para escribir (lo que hace `deno task controllers:build`): toma la `cfg` y los servicios
 * del plugin `public-controllers` montado en el router (o la configuración por defecto si no lo monta).
 */
export async function construirArtefacto(router: Router): Promise<{ texto: string; version: string }> {
  const plugin = router.plugins.find((p) => p.name === publicControllersPlugin.name);
  const cfg: ConfigPublicControllers = plugin ? cfgDelPlugin(plugin) : cfgNormalizada(ZPublicControllersConfig.parse({}));
  const servicios: ServiciosPublicControllers = plugin ? serviciosDelPlugin(plugin) : {};
  const a = await generarControllersCliente(router, cfg, servicios);
  return { texto: serializarArtefacto(a), version: a.version };
}

/** La configuración del plugin (con sus defaults ya aplicados por su Zod): las props sin valor NO se escriben. */
export function cfgDelPlugin(p: ServerPlugin): ConfigPublicControllers {
  return cfgNormalizada(ZPublicControllersConfig.parse(p.cfg ?? {}));
}

/** La configuración ya validada por el Zod, sin las props opcionales sin valor (la bandera las prohíbe). */
function cfgNormalizada(cfg: z.infer<typeof ZPublicControllersConfig>): ConfigPublicControllers {
  return { dominio: cfg.dominio, ...(cfg.artefacto === undefined ? {} : { artefacto: cfg.artefacto }), ...(cfg.runtime === undefined ? {} : { runtime: cfg.runtime }) };
}

/** Los servicios del consumidor que lleva el plugin. */
export function serviciosDelPlugin(p: ServerPlugin): ServiciosPublicControllers {
  const s = p.services ?? {};
  const out: ServiciosPublicControllers = {};
  const nucleo = s["nucleo"];
  const artefacto = s["artefacto"];
  const guardar = s["guardar"];
  if (typeof nucleo === "function") out.nucleo = () => nucleo();
  if (typeof artefacto === "function") out.artefacto = () => artefacto();
  if (typeof guardar === "function") out.guardar = (texto: string, version: string) => guardar(texto, version);
  return out;
}

const PUBLICADO = new WeakMap<Router, Promise<Publicado>>();

/**
 * Lo que publica un router: el manifiesto y los archivos. Se resuelve una vez por router (el estado montado no cambia
 * después de construirlo), así que cada petición es un mapa ya calculado.
 */
export function publicar(
  router: Router,
  cfg: ConfigPublicControllers,
  servicios?: ServiciosPublicControllers,
): Promise<Publicado> {
  const previo = PUBLICADO.get(router);
  if (previo) return previo;
  const nuevo = resolver(router, cfg, servicios);
  PUBLICADO.set(router, nuevo);
  return nuevo;
}
