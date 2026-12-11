/**
 * Detector `alias-rutas`: avisa de los PREFIJOS DE RUTA repetidos que no usan un alias.
 *
 * Una ruta puede declarar su alias detrás de su `path` (`path: "notificaciones/avisos", alias: "avisos"`); las demás
 * rutas del MISMO plugin escriben su path como `@avisos/…` y el motor lo expande. Este detector informa de los plugins
 * que repiten un prefijo literal (el prefijo de la campana, el del dominio…) en lugar de usar un alias.
 *
 * Vigila DOS cosas:
 * 1. El JSON de los plugins: un prefijo literal repetido (o un alias declarado y sin usar).
 * 2. Los EJEMPLOS del repo (los `.md`: skills, docs, hojas): una ruta que se muestra con el prefijo repetido y SIN
 *    alias (ni token). La URL real se puede decir (es la que se sirve), pero junto al token: `@plural/mios`
 *    (= `permisos/mios`). Las hojas GENERADAS de plugin (las de `docs/050-Plugins/<plugin>.md`) muestran la ruta
 *    resuelta y quedan fuera.
 */
import { buscarEnPlugin, listarFicheros, relativa } from "./lib.mjs";
import { ambitoDe, resuelveTokens } from "../../src/02-controllers/alias.ts";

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
  hallazgos.push(...hallazgosDeEjemplos(ctx));
  return { hallazgos };
}

/** El primer token de un path (`@plural/…`, `@avisos/…`). */
const PRIMER_TOKEN = /^@([A-Za-z][A-Za-z0-9_]*)/;

/** Los tokens que el plugin puede usar (los del espacio de nombres y los de sus alias). */
function tokensDe(ambito) {
  return ["name", "singular", "plural", ...Object.keys(ambito.alias ?? {})];
}

/**
 * Los PREFIJOS que un plugin compacta con un token: el valor resuelto del primer token de sus rutas
 * (`@plural/mios` → `permisos`; `@codigo/anular` → `url/{codigo}`).
 *
 * @param {{cargados: any[]}} ctx
 * @returns {{plugin: string, prefijo: string, tokens: string[]}[]}
 */
function prefijosCompactados(ctx) {
  const salida = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    let ambito;
    try {
      ambito = ambitoDe(p.def);
    } catch {
      continue;
    }
    const tokens = tokensDe(ambito);
    for (const r of rutasDe(p.def)) {
      const path = r.ruta?.path;
      if (typeof path !== "string" || !path.includes("@")) continue;
      const m = PRIMER_TOKEN.exec(path);
      if (!m) continue;
      let valor;
      try {
        valor = resuelveTokens(ambito, `@${m[1]}`);
      } catch {
        continue;
      }
      if (!valor || valor.includes("@")) continue;
      salida.push({ plugin: p.nombre, prefijo: valor, tokens });
    }
  }
  const vistos = new Set();
  return salida.filter((s) => {
    const clave = `${s.plugin}|${s.prefijo}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

/** Los informes de auditoría (históricos): no son ejemplos de rutas. */
function fueraDelAlcance(rel) {
  return rel === "docs/auditoria-linea-base.md" || rel === "docs/auditoria-cierre.md";
}

/** ¿La línea es la de un id de acción estable (`GET:/permisos/roles`)? Es un valor resuelto, no una declaración. */
function esIdDeAccion(linea) {
  return /(?:GET|POST|PUT|DELETE|PATCH):\//.test(linea);
}

/**
 * Los EJEMPLOS del repo (los `.md`): una línea que muestra una ruta con el prefijo repetido y SIN el token ni el alias.
 *
 * @param {{raiz: string, cargados: any[]}} ctx
 * @returns {any[]}
 */
function hallazgosDeEjemplos(ctx) {
  const prefijos = prefijosCompactados(ctx);
  if (!prefijos.length) return [];
  const salida = [];
  for (const fichero of listarFicheros(ctx.raiz, [".md"])) {
    const rel = relativa(ctx.raiz, fichero);
    if (fueraDelAlcance(rel)) continue;
    let texto;
    try {
      texto = Deno.readTextFileSync(fichero);
    } catch {
      continue;
    }
    if (texto.includes("· plugin de DER")) continue;
    const lineas = texto.split("\n");
    for (let i = 0; i < lineas.length; i++) {
      const linea = lineas[i];
      for (const p of prefijos) {
        const marca = `${p.prefijo}/`;
        const at = linea.indexOf(marca);
        if (at < 0) continue;
        // El prefijo tiene que empezar la palabra: `id-permisos/` no es la ruta `permisos/…`.
        if (at > 0 && /[\w-]/.test(linea[at - 1])) continue;
        // La línea tiene que MOSTRAR una ruta (con su verbo o como `path:`): el plural de una entidad
        // (`permisos/roles`) no es una ruta y no se toca.
        const antes = linea.slice(0, at);
        if (!/(?:GET|POST|PUT|DELETE|PATCH)\s/.test(antes) && !antes.includes("path:")) continue;
        // Con el token o el alias en la misma línea: es la forma compacta (o su equivalencia): vale.
        if (p.tokens.some((t) => linea.includes(`@${t}`))) continue;
        // La línea que DECLARA el alias: es el ancla de la ruta (el prefijo literal, por definición).
        if (linea.includes("alias:")) continue;
        // El id de una acción es un valor resuelto (`GET:/permisos/roles`): no es una declaración.
        if (esIdDeAccion(linea)) continue;
        salida.push({
          regla: nombre,
          fichero: rel,
          linea: i + 1,
          mensaje: `el ejemplo muestra la ruta con el prefijo repetido "${p.prefijo}" sin alias: usa el token (\`@plural/…\`, \`@singular/…\`) o el alias del plugin`,
          detalle: `plugin=${p.plugin} prefijo=${p.prefijo}`,
        });
        break;
      }
    }
  }
  return salida;
}
