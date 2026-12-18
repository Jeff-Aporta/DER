/**
 * COLISIONES entre el singular y el plural: el espacio del singular (las acciones sobre UNO) y el del plural (las
 * acciones en LOTE) no pueden ser el MISMO, ni sus rutas pueden cruzarse.
 *
 * El GENERADOR de paths (el que arma las rutas de cada entidad y de cada plugin) las detecta al CARGAR el plugin y
 * LANZA un error que dice el plugin, la entidad, las dos rutas en choque y la corrección sugerida
 * (`plural: "<x>/s"`). Nunca corrige en silencio: el comodín "/s" lo pone el AUTOR en el JSON del plugin.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 * Skill del plugin JSON: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { SpaceRoute, PluginDef, RouteSpace } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { WILDCARD_PLURAL, ZPluginRoutes } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { aliasOfRoutes, scopeOf, resolvesEntity, resolvesPaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";

/** La clave de una ruta para comparar dos (mismo método + mismo path, con los parámetros normalizados). */
function keyRoute(method: string, route: string): string {
  return `${method.toUpperCase()} ${route.toLowerCase().replace(/\{[^}]+\}/g, "{}").replace(/^\/+|\/+$/g, "")}`;
}

/** De qué espacio cuelga un path CRUDO (con sus tokens): "@singular…" → uno, "@plural…" → lote, "%alias" → el de su alias; si no, neutro. */
function spaceOfPath(def: PluginDef, path: string, alias: Map<string, { valor: string; origen: string }>, profundidad = 0): SpaceRoute {
  if (path.startsWith("@singular")) return "uno";
  if (path.startsWith("@plural")) return "lote";
  if (path.startsWith("%") && profundidad < 4) {
    const value = alias.get(path.slice(1).split("/")[0] ?? "");
    return value === undefined ? "neutro" : spaceOfPath(def, value.valor, alias, profundidad + 1);
  }
  return "neutro";
}

/** La ruta de un path de entidad (su base + sus pks + su path), como la arma el generador. */
function routeOfPath(base: string, pks: string[], path: string): string {
  return [...base.split("/"), ...pks, ...path.split("/")].filter(Boolean).join("/");
}

/** Las pk de una entidad (las del schema): sus nombres (para armar la ruta de uno). */
function pksOf(entity: { schema?: { columns?: Record<string, { pk?: boolean }>; primaryKey?: readonly string[] } }): readonly string[] {
  const columns = entity.schema?.columns ?? {};
  const primary = entity.schema?.primaryKey;
  if (Array.isArray(primary) && primary.length) return primary;
  return Object.keys(columns).filter((n) => columns[n]?.pk === true);
}

/**
 * Todas las rutas del plugin con su espacio: las de UNO (el CRUD de uno y los paths con prefijo singular), las de LOTE
 * (el CRUD de lote y los paths con prefijo plural) y las neutras (las que no cuelgan de ningún espacio).
 */
function routesOfPlugin(def: PluginDef): RouteSpace[] {
  const salida: RouteSpace[] = [];
  const alias = aliasOfRoutes(def);
  const scope = scopeOf(def);
  for (const [key, defEntity] of Object.entries(def.entities ?? {})) {
    const entity = resolvesEntity(defEntity, scope, `la entidad "${key}"`);
    const uno = [...(entity.singular ?? "").split("/"), ...(entity.singularSuffix ? entity.singularSuffix.split("/") : [])].join("/");
    const batch = [...(entity.plural ?? "").split("/"), ...(entity.pluralSuffix ? entity.pluralSuffix.split("/") : [])].join("/");
    const pks = pksOf(entity).map((k) => `{${k}}`);
    const pksRoute = pks.join("/");
    salida.push({ metodo: "POST", ruta: uno, espacio: "uno", entidad: key, origen: "el CRUD de uno" });
    if (pksRoute !== "") {
      salida.push({ metodo: "GET", ruta: `${uno}/${pksRoute}`, espacio: "uno", entidad: key, origen: "el CRUD de uno" });
      salida.push({ metodo: "PUT", ruta: `${uno}/${pksRoute}`, espacio: "uno", entidad: key, origen: "el CRUD de uno" });
      salida.push({ metodo: "DELETE", ruta: `${uno}/${pksRoute}`, espacio: "uno", entidad: key, origen: "el CRUD de uno" });
    }
    for (const method of ["GET", "POST", "PUT", "DELETE"]) salida.push({ metodo: method, ruta: batch, espacio: "lote", entidad: key, origen: "el CRUD de lote" });
    for (const [nombre, p] of Object.entries(entity.paths ?? {})) {
      const prefix = p.prefix ?? "plural";
      const space = prefix === "singular" ? "uno" : prefix === "plural" ? "lote" : spaceOfPath(def, p.path, alias);
      const base = prefix === "singular" ? uno : prefix === "plural" ? batch : "";
      salida.push({ metodo: p.method, ruta: routeOfPath(base, p.pks ? pks : [], p.path), espacio: space, entidad: key, origen: `paths.${nombre}` });
    }
  }
  const resolved = resolvesPaths(def.irregularPaths, scope, "irregularPaths") ?? {};
  for (const [nombre, p] of Object.entries(resolved)) {
    salida.push({ metodo: p.method, ruta: p.path, espacio: spaceOfPath(def, def.irregularPaths?.[nombre]?.path ?? p.path, alias), entidad: "", origen: `irregularPaths.${nombre}` });
  }
  const ofRoot = resolvesPaths(def.rootPaths, scope, "rootPaths") ?? {};
  for (const [nombre, p] of Object.entries(ofRoot)) {
    salida.push({ metodo: p.method, ruta: p.path, espacio: spaceOfPath(def, def.rootPaths?.[nombre]?.path ?? p.path, alias), entidad: "", origen: `rootPaths.${nombre}` });
  }
  return salida;
}

/** ¿La ruta cuelga del espacio `ns` (es su prefijo de segmentos)? */
function cuelgaOf(route: string, ns: string): boolean { return route === ns || route.startsWith(`${ns}/`); }

/**
 * Lanza si el espacio del singular y el del plural son el MISMO y el plugin usa los dos (las acciones sobre uno y las
 * acciones en lote no pueden vivir en el mismo espacio). La corrección la pone el AUTOR en el JSON del plugin.
 */
function compruebaEspacios(def: PluginDef): void {
  if (def.singular === undefined && def.plural === undefined) return;
  const scope = scopeOf(def);
  if (scope.singular !== scope.plural) return;
  const routes = routesOfPlugin(def);
  const uno = routes.find((r) => r.espacio === "uno" && cuelgaOf(r.ruta, scope.singular));
  const batch = routes.find((r) => r.espacio === "lote" && cuelgaOf(r.ruta, scope.plural));
  if (uno === undefined || batch === undefined) return;
  throw new Error(`El plugin "${def.name}" choca sus rutas: el singular "${scope.singular}" y el plural "${scope.plural}" son la MISMA ruta, y las acciones sobre uno y las acciones en lote no pueden colgar del mismo espacio (la entidad "${uno.entidad || batch.entidad}": "${uno.metodo} ${uno.ruta}" y "${batch.metodo} ${batch.ruta}"). Declara el plural con el comodín "${WILDCARD_PLURAL}": plural: "${scope.singular}${WILDCARD_PLURAL}"`);
}

/**
 * Lanza si una ruta de UNO y una ruta de LOTE son la misma (mismo método + mismo path, tras expandir alias y
 * parámetros). La corrección la pone el AUTOR en el JSON del plugin.
 */
function compruebaRoutes(def: PluginDef): void {
  const routes = routesOfPlugin(def);
  const unos = routes.filter((r) => r.espacio === "uno");
  const batches = routes.filter((r) => r.espacio === "lote");
  for (const u of unos) {
    for (const l of batches) {
      if (keyRoute(u.metodo, u.ruta) !== keyRoute(l.metodo, l.ruta)) continue;
      const base = u.entidad !== "" ? u.ruta : l.ruta;
      throw new Error(`El plugin "${def.name}" choca sus rutas en la entidad "${u.entidad || l.entidad}": "${u.metodo} ${u.ruta}" (${u.origen}) y "${l.metodo} ${l.ruta}" (${l.origen}) son la misma ruta. Declara el plural con el comodín "${WILDCARD_PLURAL}": plural: "${base}${WILDCARD_PLURAL}"`);
    }
  }
}

/** Las dos comprobaciones: el espacio del singular y del plural no se cruzan. */
export function checkCollisions(def: PluginDef): void {
  const routes = ZPluginRoutes.safeParse({ name: def.name, singular: def.singular, plural: def.plural });
  if (!routes.success) throw new Error(`El plugin "${def.name}" declara mal sus rutas raíz: ${routes.error.issues[0]?.message ?? "el singular y el plural no son rutas"}`);
  compruebaEspacios(def);
  compruebaRoutes(def);
}
