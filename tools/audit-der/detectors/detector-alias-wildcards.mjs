/**
 * Detector `alias-comodines`: avisa de los PREFIJOS DE RUTA que se escriben a mano cuando hay un COMODÍN que los
 * compacta (y de los usos del `@<alias>` viejo, que ahora es `%<alias>`).
 *
 * La gramática de los comodines (`@ # $ %`) está en `agents/specs/foundation/50-plugins.md`:
 *
 * | Comodín | Cita a | Se expande a |
 * |---|---|---|
 * | `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | su valor |
 * | `@<clave>#<attr>` | una ENTIDAD (su clave en `entities`) | su `singular`/`plural`/`name` RESUELTO |
 * | `$<clave>` | un PATH IRREGULAR (su clave en `irregularPaths` o `rootPaths`) | su `path` RESUELTO |
 * | `%<clave>` | un ALIAS (la tabla `alias`, o el `alias:` de una ruta) | su valor RESUELTO |
 *
 * El detector avisa de CUATRO cosas:
 *   1. un path (irregular, de raíz o de una entidad) que repite el prefijo LITERAL del plugin (`embeddings/s/embeber` → `@plural/embeber`);
 *   2. un path que repite el prefijo LITERAL de una entidad (`embeddings/s/usuarios/perfil` → `@usuarios#plural/perfil`);
 *   3. el singular o el plural de una entidad que repite el prefijo LITERAL del plugin (`tks/s/flujos` → `@plural/flujos`);
 *   4. dos paths del mismo plugin que sirven la MISMA URL (el repetido usa `$<clave>`).
 *
 * Los comodines son OPCIONALES (un path literal y extenso sigue siendo válido): el detector sólo señala lo que se
 * puede compactar SIN cambiar la URL. Lo vigila la prueba bloqueante `tests/arch/code/alias-wildcards.test.ts` y lo
 * aplica el codemod `tools/codemod-alias-wildcards.mjs` (`--aplicar`).
 */
import { join } from "node:path";
import { scopeOf, resolvesEntity, resolvesPaths } from "../../../src/02-controllers/fns/alias.ts";
import { resolvesTokens } from "../../../src/02-controllers/fns/wildcards.ts";
import { escanearRepo, read, lineOf } from "../lib.mjs";

export const nombre = "alias-comodines";
export const title = "Prefijos de ruta que se pueden compactar con un comodín";

/**
 * Las rutas declaradas por un plugin (las irregulares, las de raíz y las `paths`/`endpoints` de sus entidades), con
 * su `path` CRUDO (el declarado) y su espacio.
 *
 * @param {any} def la `PluginDef`
 * @returns {{clave: string, origen: string, espacio: string, path: string, entidad?: string}[]}
 */
function routesOf(def) {
  const salida = [];
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) {
    salida.push({ clave, origen: `irregularPaths.${clave}`, espacio: "raiz", path: ruta.path });
  }
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) {
    salida.push({ clave, origen: `rootPaths.${clave}`, espacio: "raiz", path: ruta.path });
  }
  for (const [clave, entity] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entity.paths ?? {})) {
      salida.push({ clave: nombre, origen: `entities.${clave}.paths.${nombre}`, espacio: "entidad", path: ruta.path, entidad: clave });
    }
    for (const [nombre, ep] of Object.entries(entity.endpoints ?? {})) {
      if (typeof ep?.path !== "string") continue;
      salida.push({ clave: nombre, origen: `entities.${clave}.endpoints.${nombre}`, espacio: "entidad", path: ep.path, entidad: clave });
    }
  }
  return salida;
}

/**
 * Escapa un texto para usarlo como patrón de expresión regular.
 *
 * @param {string} texto
 * @returns {string}
 */
function escapa(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/**
 * Los prefijos que se pueden citar con un comodín: el del plugin y el de cada entidad (con su token).
 *
 * @param {any} def la `PluginDef`
 * @param {any} ambito el ámbito del plugin
 * @returns {{prefijo: string, token: string, segmentos: number}[]}
 */
function prefixesOf(def, scope) {
  const salida = [];
  const anota = (prefix, token) => {
    if (typeof prefix !== "string" || !prefix) return;
    salida.push({ prefijo: prefix, token, segmentos: prefix.split("/").length });
  };
  anota(scope.plural, "@plural");
  if (scope.singular !== scope.plural) anota(scope.singular, "@singular");
  for (const [key, entity] of Object.entries(def.entities ?? {})) {
    const r = resolvesEntity(entity, scope, `entities.${key}`);
    anota(r.plural, `@${key}#plural`);
    if (r.singular !== r.plural) anota(r.singular, `@${key}#singular`);
  }
  return salida.sort((a, b) => b.segmentos - a.segmentos);
}

/**
 * ¿El texto empieza por el prefijo, en un límite de segmento?
 *
 * @param {string} texto
 * @param {string} prefijo
 * @returns {boolean}
 */
function empiezaPor(text, prefix) {
  if (!text.startsWith(prefix)) return false;
  return text.length === prefix.length || text[prefix.length] === "/";
}

/**
 * La línea (1-based) del `path:` de una ruta concreta del plugin (la que declara la clave `clave`).
 *
 * @param {string} raiz raíz del repo
 * @param {{rel: string}} p el plugin
 * @param {string} clave la clave de la ruta
 * @param {string} pathViejo el `path` declarado
 * @returns {{fichero: string, linea: number}}
 */
function lineOfRoute(root, p, key, pathOld) {
  const file = `${p.rel}/index.ts`;
  const text = read(join(root, file));
  const bloque = new RegExp(`\\b${escapa(key)}\\s*:\\s*\\{[^}]*?path\\s*:\\s*"${escapa(pathOld)}"`).exec(text);
  if (!bloque) return { fichero: file, linea: 0 };
  const dentro = /path\s*:\s*"/.exec(bloque[0]);
  if (!dentro) return { fichero: file, linea: lineOf(text, bloque.index) };
  return { fichero: file, linea: lineOf(text, bloque.index + dentro.index) };
}

/**
 * La línea (1-based) de un campo (`singular:`/`plural:`) de una entidad.
 *
 * @param {string} raiz raíz del repo
 * @param {{rel: string}} p el plugin
 * @param {string} clave la clave de la entidad
 * @param {string} campo `singular` o `plural`
 * @param {string} valor el valor declarado
 * @returns {{fichero: string, linea: number}}
 */
function lineOfEntity(root, p, key, field, value) {
  const file = `${p.rel}/index.ts`;
  const text = read(join(root, file));
  const bloque = new RegExp(`\\b${escapa(key)}\\s*:\\s*\\{[^}]*?${field}\\s*:\\s*"${escapa(value)}"`).exec(text);
  if (!bloque) return { fichero: file, linea: 0 };
  const dentro = new RegExp(`${field}\\s*:\\s*"`).exec(bloque[0]);
  if (!dentro) return { fichero: file, linea: lineOf(text, bloque.index) };
  return { fichero: file, linea: lineOf(text, bloque.index + dentro.index) };
}

/**
 * El prefijo (por segmentos) que TODAS las rutas del grupo comparten.
 *
 * @param {string[][]} listas las listas de segmentos
 * @returns {string[]}
 */
function prefixComun(lists) {
  if (!lists.length) return [];
  let long = lists[0].length;
  for (const lista of lists) long = Math.min(long, lista.length);
  const comunes = [];
  for (let i = 0; i < long; i++) {
    const seg = lists[0][i];
    if (lists.every((lista) => lista[i] === seg)) comunes.push(seg);
    else break;
  }
  return comunes;
}

/**
 * @param {{raiz: string, cargados: any[]}} ctx
 */
export function detectar(ctx) {
  const findings = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    const def = p.def;
    let scope;
    try {
      scope = scopeOf(def);
    } catch (e) {
      findings.push({
        regla: nombre,
        fichero: `${p.rel}/index.ts`,
        linea: 0,
        mensaje: `el plugin "${def.name}" no se puede cargar: ${e && e.message ? e.message : e}`,
        detalle: `plugin=${def.name}`,
      });
      continue;
    }
    const routes = routesOf(def);
    const prefixes = prefixesOf(def, scope);
    const resolved = new Map();
    const irregulares = resolvesPaths(def.irregularPaths, scope, "irregularPaths") ?? {};
    const ofRoot = resolvesPaths(def.rootPaths, scope, "rootPaths") ?? {};
    for (const r of routes) {
      if (r.espacio !== "raiz") continue;
      const resolvedR = r.origen.startsWith("irregularPaths.") ? irregulares[r.clave] : ofRoot[r.clave];
      resolved.set(r.origen, resolvedR ? resolvedR.path : r.path);
    }
    // Las rutas que sirven la MISMA URL (la repetida usa `$<clave>`): se calculan primero, porque su regla manda
    // sobre la del prefijo literal (la repetida se cita con `$`, no con `@plural`).
    const groups = new Map();
    for (const r of routes) {
      if (r.espacio !== "raiz") continue;
      const url = resolved.get(r.origen);
      if (!groups.has(url)) groups.set(url, []);
      groups.get(url).push(r);
    }
    const repetidas = new Set();
    for (const miembros of groups.values()) {
      if (miembros.length < 2) continue;
      for (const otra of miembros.slice(1)) repetidas.add(otra.origen);
    }
    // 1 y 2: el prefijo LITERAL del plugin o de una entidad.
    for (const r of routes) {
      if (r.espacio !== "raiz") continue;
      if (repetidas.has(r.origen)) continue;
      if (/[@$%]/.test(r.path)) continue;
      for (const pre of prefixes) {
        if (!empiezaPor(r.path, pre.prefijo)) continue;
        const resto = r.path.slice(pre.prefijo.length);
        const nuevo = `${pre.token}${resto}`;
        const donde = lineOfRoute(ctx.raiz, p, r.clave, r.path);
        if (!donde.linea) continue;
        findings.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje: `la ruta "${r.origen}" repite el prefijo literal "${pre.prefijo}": escribe "${nuevo}"`,
          detalle: `plugin=${def.name} origen=${r.origen} viejo=${r.path} nuevo=${nuevo}`,
          campo: "path",
          clave: r.clave,
          viejo: r.path,
          nuevo,
        });
        break;
      }
    }
    // 3: el singular o el plural de una entidad que repite el prefijo LITERAL del plugin.
    for (const [clave, entity] of Object.entries(def.entities ?? {})) {
      for (const field of ["singular", "plural"]) {
        const value = entity[field];
        if (typeof value !== "string" || value === "") continue;
        if (/[@$%]/.test(value)) continue;
        for (const pre of prefixes) {
          if (!pre.token.startsWith("@plural") && !pre.token.startsWith("@singular")) continue;
          if (!empiezaPor(value, pre.prefijo)) continue;
          const resto = value.slice(pre.prefijo.length);
          const nuevo = `${pre.token}${resto}`;
          const donde = lineOfEntity(ctx.raiz, p, clave, field, value);
          if (!donde.linea) continue;
          findings.push({
            regla: nombre,
            fichero: donde.fichero,
            linea: donde.linea,
            mensaje: `la entidad "${clave}" (su ${field}) repite el prefijo literal "${pre.prefijo}": escribe "${nuevo}"`,
            detalle: `plugin=${def.name} entidad=${clave} campo=${field} viejo=${value} nuevo=${nuevo}`,
            campo: field,
            clave,
            viejo: value,
            nuevo,
          });
          break;
        }
      }
    }
    // 4: dos rutas del mismo plugin que sirven la MISMA URL (la repetida usa `$<clave>`).
    for (const [url, miembros] of groups) {
      if (miembros.length < 2) continue;
      const canonica = miembros[0];
      for (const otra of miembros.slice(1)) {
        if (otra.path.includes("$")) continue;
        const donde = lineOfRoute(ctx.raiz, p, otra.clave, otra.path);
        if (!donde.linea) continue;
        findings.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje: `las rutas "${canonica.origen}" y "${otra.origen}" sirven la misma URL "${url}": la repetida escribe "$${canonica.clave}"`,
          detalle: `plugin=${def.name} origen=${otra.origen} clave=${canonica.clave} url=${url}`,
          campo: "path",
          clave: otra.clave,
          viejo: otra.path,
          nuevo: `$${canonica.clave}`,
        });
      }
    }
    // 5: un prefijo repetido SIN entidad (ni del plugin): entra en la tabla de alias y se cita con `%`.
    const literales = routes.filter((r) => r.espacio === "raiz" && !/[@$%]/.test(r.path));
    const porPrimero = new Map();
    for (const r of literales) {
      const seg = r.path.split("/").filter(Boolean);
      if (seg.length < 2) continue;
      const clave = seg[0];
      if (!porPrimero.has(clave)) porPrimero.set(clave, []);
      porPrimero.get(clave).push({ ...r, seg });
    }
    for (const miembros of porPrimero.values()) {
      if (miembros.length < 2) continue;
      const comun = prefixComun(miembros.map((m) => m.seg));
      if (comun.length < 2) continue;
      const prefix = comun.join("/");
      // si el prefijo es el del plugin o el de una entidad, lo cubre la regla de los comodines
      if (prefixes.some((pre) => empiezaPor(prefix, pre.prefijo))) continue;
      const names = miembros.map((m) => `${m.origen}`).join(" y ");
      const donde = lineOfRoute(ctx.raiz, p, miembros[0].clave, miembros[0].path);
      if (!donde.linea) continue;
      findings.push({
        regla: nombre,
        fichero: donde.fichero,
        linea: donde.linea,
        mensaje: `las rutas ${names} repiten el prefijo "${prefix}": declara el alias "${comun[0]}" en la tabla "alias" del plugin y cita "%${comun[0]}/…"`,
        detalle: `plugin=${def.name} prefijo=${prefix} rutas=${names}`,
      });
    }
    // El `@<alias>` viejo (ahora es `%<alias>`).
    for (const r of routes) {
      for (const nameAlias of Object.keys(scope.alias)) {
        const old = new RegExp(`@${escapa(nameAlias)}(?![A-Za-z0-9_])`);
        if (!old.test(r.path)) continue;
        const donde = lineOfRoute(ctx.raiz, p, r.clave, r.path);
        findings.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje: `la ruta "${r.origen}" usa el alias con "@" ("@${nameAlias}"): los alias se citan con "%" ("%${nameAlias}")`,
          detalle: `plugin=${def.name} origen=${r.origen} alias=${nameAlias}`,
          campo: "path",
          clave: r.clave,
          viejo: r.path,
          nuevo: r.path.replace(old, `%${nameAlias}`),
        });
      }
    }
  }
  return { hallazgos: findings };
}

/**
 * El análisis completo (el detector y el contexto que necesita): lo usa el codemod.
 *
 * @param {string} raiz raíz del repo
 * @returns {Promise<{hallazgos: any[], ctx: any}>}
 */
export async function analyze(root) {
  const ctx = escanearRepo(root, ["src"]);
  ctx.cargados = await (await import("../lib.mjs")).loadPlugins(ctx);
  const r = detectar({ raiz: ctx.raiz, cargados: ctx.cargados });
  return { hallazgos: r.hallazgos, ctx };
}

/**
 * La expansión RESUELTA de un alias del plugin (para el mensaje del detector).
 *
 * @param {any} ambito el ámbito del plugin
 * @param {string} clave la clave del alias
 * @returns {string}
 */
export function expansionOf(scope, key) {
  return resolvesTokens(scope, scope.alias[key] ?? "", [], `el alias "%${key}"`);
}
