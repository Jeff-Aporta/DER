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
import type { EspacioRuta, PluginDef, RutaEspacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COMODIN_PLURAL, ZPluginRutas } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { aliasDeRutas, ambitoDe, resuelveEntity, resuelvePaths } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";

/** La clave de una ruta para comparar dos (mismo método + mismo path, con los parámetros normalizados). */
function claveRuta(metodo: string, ruta: string): string {
  return `${metodo.toUpperCase()} ${ruta.toLowerCase().replace(/\{[^}]+\}/g, "{}").replace(/^\/+|\/+$/g, "")}`;
}

/** De qué espacio cuelga un path CRUDO (con sus tokens): "@singular…" → uno, "@plural…" → lote, "%alias" → el de su alias; si no, neutro. */
function espacioDePath(def: PluginDef, path: string, alias: Map<string, { valor: string; origen: string }>, profundidad = 0): EspacioRuta {
  if (path.startsWith("@singular")) return "uno";
  if (path.startsWith("@plural")) return "lote";
  if (path.startsWith("%") && profundidad < 4) {
    const valor = alias.get(path.slice(1).split("/")[0] ?? "");
    return valor === undefined ? "neutro" : espacioDePath(def, valor.valor, alias, profundidad + 1);
  }
  return "neutro";
}

/** La ruta de un path de entidad (su base + sus pks + su path), como la arma el generador. */
function rutaDePath(base: string, pks: string[], path: string): string {
  return [...base.split("/"), ...pks, ...path.split("/")].filter(Boolean).join("/");
}

/** Las pk de una entidad (las del schema): sus nombres (para armar la ruta de uno). */
function pksDe(entidad: { schema?: { columns?: Record<string, { pk?: boolean }>; primaryKey?: readonly string[] } }): readonly string[] {
  const columnas = entidad.schema?.columns ?? {};
  const primary = entidad.schema?.primaryKey;
  if (Array.isArray(primary) && primary.length) return primary;
  return Object.keys(columnas).filter((n) => columnas[n]?.pk === true);
}

/**
 * Todas las rutas del plugin con su espacio: las de UNO (el CRUD de uno y los paths con prefijo singular), las de LOTE
 * (el CRUD de lote y los paths con prefijo plural) y las neutras (las que no cuelgan de ningún espacio).
 */
function rutasDelPlugin(def: PluginDef): RutaEspacio[] {
  const salida: RutaEspacio[] = [];
  const alias = aliasDeRutas(def);
  const ambito = ambitoDe(def);
  for (const [clave, defEntidad] of Object.entries(def.entities ?? {})) {
    const entidad = resuelveEntity(defEntidad, ambito, `la entidad "${clave}"`);
    const uno = [...(entidad.singular ?? "").split("/"), ...(entidad.singularSuffix ? entidad.singularSuffix.split("/") : [])].join("/");
    const lote = [...(entidad.plural ?? "").split("/"), ...(entidad.pluralSuffix ? entidad.pluralSuffix.split("/") : [])].join("/");
    const pks = pksDe(entidad).map((k) => `{${k}}`);
    const pksRuta = pks.join("/");
    salida.push({ metodo: "POST", ruta: uno, espacio: "uno", entidad: clave, origen: "el CRUD de uno" });
    if (pksRuta !== "") {
      salida.push({ metodo: "GET", ruta: `${uno}/${pksRuta}`, espacio: "uno", entidad: clave, origen: "el CRUD de uno" });
      salida.push({ metodo: "PUT", ruta: `${uno}/${pksRuta}`, espacio: "uno", entidad: clave, origen: "el CRUD de uno" });
      salida.push({ metodo: "DELETE", ruta: `${uno}/${pksRuta}`, espacio: "uno", entidad: clave, origen: "el CRUD de uno" });
    }
    for (const metodo of ["GET", "POST", "PUT", "DELETE"]) salida.push({ metodo, ruta: lote, espacio: "lote", entidad: clave, origen: "el CRUD de lote" });
    for (const [nombre, p] of Object.entries(entidad.paths ?? {})) {
      const prefijo = p.prefix ?? "plural";
      const espacio = prefijo === "singular" ? "uno" : prefijo === "plural" ? "lote" : espacioDePath(def, p.path, alias);
      const base = prefijo === "singular" ? uno : prefijo === "plural" ? lote : "";
      salida.push({ metodo: p.method, ruta: rutaDePath(base, p.pks ? pks : [], p.path), espacio, entidad: clave, origen: `paths.${nombre}` });
    }
  }
  const resueltos = resuelvePaths(def.irregularPaths, ambito, "irregularPaths") ?? {};
  for (const [nombre, p] of Object.entries(resueltos)) {
    salida.push({ metodo: p.method, ruta: p.path, espacio: espacioDePath(def, def.irregularPaths?.[nombre]?.path ?? p.path, alias), entidad: "", origen: `irregularPaths.${nombre}` });
  }
  const deRaiz = resuelvePaths(def.rootPaths, ambito, "rootPaths") ?? {};
  for (const [nombre, p] of Object.entries(deRaiz)) {
    salida.push({ metodo: p.method, ruta: p.path, espacio: espacioDePath(def, def.rootPaths?.[nombre]?.path ?? p.path, alias), entidad: "", origen: `rootPaths.${nombre}` });
  }
  return salida;
}

/** ¿La ruta cuelga del espacio `ns` (es su prefijo de segmentos)? */
function cuelgaDe(ruta: string, ns: string): boolean {
  return ruta === ns || ruta.startsWith(`${ns}/`);
}

/**
 * Lanza si el espacio del singular y el del plural son el MISMO y el plugin usa los dos (las acciones sobre uno y las
 * acciones en lote no pueden vivir en el mismo espacio). La corrección la pone el AUTOR en el JSON del plugin.
 */
function compruebaEspacios(def: PluginDef): void {
  if (def.singular === undefined && def.plural === undefined) return;
  const ambito = ambitoDe(def);
  if (ambito.singular !== ambito.plural) return;
  const rutas = rutasDelPlugin(def);
  const uno = rutas.find((r) => r.espacio === "uno" && cuelgaDe(r.ruta, ambito.singular));
  const lote = rutas.find((r) => r.espacio === "lote" && cuelgaDe(r.ruta, ambito.plural));
  if (uno === undefined || lote === undefined) return;
  throw new Error(`El plugin "${def.name}" choca sus rutas: el singular "${ambito.singular}" y el plural "${ambito.plural}" son la MISMA ruta, y las acciones sobre uno y las acciones en lote no pueden colgar del mismo espacio (la entidad "${uno.entidad || lote.entidad}": "${uno.metodo} ${uno.ruta}" y "${lote.metodo} ${lote.ruta}"). Declara el plural con el comodín "${COMODIN_PLURAL}": plural: "${ambito.singular}${COMODIN_PLURAL}"`);
}

/**
 * Lanza si una ruta de UNO y una ruta de LOTE son la misma (mismo método + mismo path, tras expandir alias y
 * parámetros). La corrección la pone el AUTOR en el JSON del plugin.
 */
function compruebaRutas(def: PluginDef): void {
  const rutas = rutasDelPlugin(def);
  const unos = rutas.filter((r) => r.espacio === "uno");
  const lotes = rutas.filter((r) => r.espacio === "lote");
  for (const u of unos) {
    for (const l of lotes) {
      if (claveRuta(u.metodo, u.ruta) !== claveRuta(l.metodo, l.ruta)) continue;
      const base = u.entidad !== "" ? u.ruta : l.ruta;
      throw new Error(`El plugin "${def.name}" choca sus rutas en la entidad "${u.entidad || l.entidad}": "${u.metodo} ${u.ruta}" (${u.origen}) y "${l.metodo} ${l.ruta}" (${l.origen}) son la misma ruta. Declara el plural con el comodín "${COMODIN_PLURAL}": plural: "${base}${COMODIN_PLURAL}"`);
    }
  }
}

/** Las dos comprobaciones: el espacio del singular y del plural no se cruzan. */
export function compruebaColisiones(def: PluginDef): void {
  const rutas = ZPluginRutas.safeParse({ name: def.name, singular: def.singular, plural: def.plural });
  if (!rutas.success) throw new Error(`El plugin "${def.name}" declara mal sus rutas raíz: ${rutas.error.issues[0]?.message ?? "el singular y el plural no son rutas"}`);
  compruebaEspacios(def);
  compruebaRutas(def);
}
