/**
 * Detector `alias-rutas`: avisa de los PREFIJOS DE RUTA repetidos que no usan un alias.
 *
 * Una ruta puede declarar su alias detrás de su `path` (`path: "notificaciones/avisos", alias: "avisos"`); las demás
 * rutas del MISMO plugin escriben su path como `@avisos/…` y el motor lo expande. Este detector informa de los plugins
 * que repiten un prefijo literal (el prefijo de la campana, el del dominio…) en lugar de usar un alias.
 *
 * Sólo informa: el barrido de todos los plugins (compactarlos) es otra tarea.
 */
import { buscarEnPlugin } from "./lib.mjs";

export const nombre = "alias-rutas";
export const titulo = "Prefijos de ruta repetidos sin alias";

/**
 * Las rutas declaradas por un plugin (las irregulares, las de raíz y las `paths` de sus entidades), con su `path` SIN
 * resolver (el declarado).
 *
 * @param {any} def la `PluginDef`
 * @returns {{clave: string, ruta: any, origen: string}[]}
 */
function rutasDe(def) {
  const salida = [];
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) {
    salida.push({ clave, ruta, origen: `irregularPaths.${clave}` });
  }
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) {
    salida.push({ clave, ruta, origen: `rootPaths.${clave}` });
  }
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entidad.paths ?? {})) {
      salida.push({ clave: nombre, ruta, origen: `entities.${clave}.paths.${nombre}` });
    }
  }
  return salida;
}

/**
 * El prefijo de segmentos que TODAS las rutas comparten (el más largo).
 *
 * @param {string[][]} listas las listas de segmentos
 * @returns {string[]}
 */
function prefijoComun(listas) {
  if (!listas.length) return [];
  let largo = listas[0].length;
  for (const lista of listas) largo = Math.min(largo, lista.length);
  const comunes = [];
  for (let i = 0; i < largo; i++) {
    const seg = listas[0][i];
    if (listas.every((lista) => lista[i] === seg)) comunes.push(seg);
    else break;
  }
  return comunes;
}

/**
 * Escapa un texto para usarlo como patrón de expresión regular.
 *
 * @param {string} texto
 * @returns {string}
 */
function escapa(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @param {{raiz: string, cargados: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    const rutas = rutasDe(p.def);
    const literales = rutas.filter((r) => typeof r.ruta?.path === "string" && !r.ruta.path.includes("@"));
    const grupos = new Map();
    for (const r of literales) {
      const seg = r.ruta.path.split("/").filter(Boolean);
      if (seg.length < 2) continue;
      const clave = seg[0];
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave).push({ ...r, seg });
    }
    for (const miembros of grupos.values()) {
      if (miembros.length < 2) continue;
      const comun = prefijoComun(miembros.map((m) => m.seg));
      if (!comun.length) continue;
      const prefijo = comun.join("/");
      const nombres = miembros.map((m) => m.clave).join(", ");
      const donde = buscarEnPlugin(ctx.raiz, p, new RegExp(`path\\s*:\\s*"${escapa(prefijo)}`));
      const como = comun.length > 1
        ? `declara un alias de ruta (\`alias: "…"\` detrás de su \`path\`) y escribe el resto como \`@<alias>/…\``
        : `usa el token del espacio de nombres del plugin (\`@plural/…\` o \`@singular/…\`)`;
      hallazgos.push({
        regla: nombre,
        fichero: donde.fichero,
        linea: donde.linea,
        mensaje: `las rutas ${nombres} repiten el prefijo "${prefijo}": ${como}`,
        detalle: `plugin=${p.nombre} prefijo=${prefijo} rutas=${nombres}`,
      });
    }
    // Un alias declarado y nunca usado: sobra (o falta el `@<alias>` en las rutas que lo repiten).
    const declarados = rutas.filter((r) => typeof r.ruta?.alias === "string" && r.ruta.alias);
    for (const r of declarados) {
      const usados = rutas.some((o) => o !== r && typeof o.ruta?.path === "string" && o.ruta.path.includes(`@${r.ruta.alias}`));
      if (usados) continue;
      const donde = buscarEnPlugin(ctx.raiz, p, new RegExp(`alias\\s*:\\s*"${escapa(r.ruta.alias)}"`));
      hallazgos.push({
        regla: nombre,
        fichero: donde.fichero,
        linea: donde.linea,
        mensaje: `el alias "${r.ruta.alias}" (${r.origen}) no lo usa ninguna otra ruta: o se usa (\`@${r.ruta.alias}/…\`) o sobra`,
        detalle: `plugin=${p.nombre} alias=${r.ruta.alias} origen=${r.origen}`,
      });
    }
  }
  return { hallazgos };
}
