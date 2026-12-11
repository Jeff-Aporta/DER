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
 * El detector avisa de estas cosas:
 *   1. un path (irregular, de raíz o de una entidad) que repite el prefijo LITERAL del plugin (`embeddings/embeber` → `@plural/embeber`);
 *   2. un path que repite el prefijo LITERAL de una entidad (`embeddings/usuarios/perfil` → `@usuarios#plural/perfil`);
 *   3. el singular o el plural de una entidad que repite el prefijo LITERAL del plugin (`archivos/carpeta` → `@plural/carpeta`);
 *   4. dos paths del mismo plugin que sirven la MISMA URL (el repetido usa `$<clave>`).
 * Y de una más: un path que repite el path RESUELTO de OTRO path del plugin (un PREFIXO, no la URL
 * entera) → lo reutiliza con `$<clave>/<resto>` (`notificaciones/preferencias/{canal}` = `$preferencias/{canal}`).
 * No se avisa cuando el prefijo repetido es el de una entidad (se cita con `@<clave>#<attr>`) ni el espacio de nombres
 * del plugin (se cita con `@plural`/`@singular`).
 *
 * Los comodines son OPCIONALES (un path literal y extenso sigue siendo válido): el detector sólo señala lo que se
 * puede compactar SIN cambiar la URL. Lo vigila la prueba bloqueante `tests/arch/alias-comodines.test.ts` y lo
 * aplica el codemod `tools/codemod-alias-comodines.mjs` (`--aplicar`).
 */
import { join } from "node:path";
import { ambitoDe, resuelveEntity, resuelvePaths } from "../../src/02-controllers/fns/alias.ts";
import { resuelveTokens } from "../../src/02-controllers/fns/comodines.ts";
import { escanearRepo, leer, lineaDe } from "./lib.mjs";

export const nombre = "alias-comodines";
export const titulo = "Prefijos de ruta que se pueden compactar con un comodín";

/**
 * Las rutas declaradas por un plugin (las irregulares, las de raíz y las `paths`/`endpoints` de sus entidades), con
 * su `path` CRUDO (el declarado) y su espacio.
 *
 * @param {any} def la `PluginDef`
 * @returns {{clave: string, origen: string, espacio: string, path: string, entidad?: string}[]}
 */
function rutasDe(def) {
  const salida = [];
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) {
    salida.push({ clave, origen: `irregularPaths.${clave}`, espacio: "raiz", path: ruta.path });
  }
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) {
    salida.push({ clave, origen: `rootPaths.${clave}`, espacio: "raiz", path: ruta.path });
  }
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entidad.paths ?? {})) {
      salida.push({ clave: nombre, origen: `entities.${clave}.paths.${nombre}`, espacio: "entidad", path: ruta.path, entidad: clave });
    }
    for (const [nombre, ep] of Object.entries(entidad.endpoints ?? {})) {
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
function escapa(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Los prefijos que se pueden citar con un comodín: el del plugin y el de cada entidad (con su token).
 *
 * @param {any} def la `PluginDef`
 * @param {any} ambito el ámbito del plugin
 * @returns {{prefijo: string, token: string, segmentos: number}[]}
 */
function prefijosDe(def, ambito) {
  const salida = [];
  const anota = (prefijo, token) => {
    if (typeof prefijo !== "string" || !prefijo) return;
    salida.push({ prefijo, token, segmentos: prefijo.split("/").length });
  };
  anota(ambito.plural, "@plural");
  if (ambito.singular !== ambito.plural) anota(ambito.singular, "@singular");
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    const r = resuelveEntity(entidad, ambito, `entities.${clave}`);
    anota(r.plural, `@${clave}#plural`);
    if (r.singular !== r.plural) anota(r.singular, `@${clave}#singular`);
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
function empiezaPor(texto, prefijo) {
  if (!texto.startsWith(prefijo)) return false;
  return texto.length === prefijo.length || texto[prefijo.length] === "/";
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
function lineaDeRuta(raiz, p, clave, pathViejo) {
  const fichero = `${p.rel}/index.ts`;
  const texto = leer(join(raiz, fichero));
  const bloque = new RegExp(`\\b${escapa(clave)}\\s*:\\s*\\{[^}]*?path\\s*:\\s*"${escapa(pathViejo)}"`).exec(texto);
  if (!bloque) return { fichero, linea: 0 };
  const dentro = /path\s*:\s*"/.exec(bloque[0]);
  if (!dentro) return { fichero, linea: lineaDe(texto, bloque.index) };
  return { fichero, linea: lineaDe(texto, bloque.index + dentro.index) };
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
function lineaDeEntidad(raiz, p, clave, campo, valor) {
  const fichero = `${p.rel}/index.ts`;
  const texto = leer(join(raiz, fichero));
  const bloque = new RegExp(`\\b${escapa(clave)}\\s*:\\s*\\{[^}]*?${campo}\\s*:\\s*"${escapa(valor)}"`).exec(texto);
  if (!bloque) return { fichero, linea: 0 };
  const dentro = new RegExp(`${campo}\\s*:\\s*"`).exec(bloque[0]);
  if (!dentro) return { fichero, linea: lineaDe(texto, bloque.index) };
  return { fichero, linea: lineaDe(texto, bloque.index + dentro.index) };
}

/**
 * El prefijo (por segmentos) que TODAS las rutas del grupo comparten.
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
 * Los paths RESUELTOS de las entidades (su `singular` y su `plural`): un prefijo que es el de una entidad se cita
 * con `@<clave>#<attr>` (no con `$`), así que no sirve de base para la regla de `$`.
 *
 * @param {any} def la `PluginDef`
 * @param {any} ambito el ámbito del plugin
 * @returns {Set<string>}
 */
function pathsDeEntidad(def, ambito) {
  const salida = new Set();
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    const r = resuelveEntity(entidad, ambito, `entities.${clave}`);
    if (r.singular !== undefined) salida.add(r.singular);
    if (r.plural !== undefined) salida.add(r.plural);
  }
  return salida;
}

/**
 * @param {{raiz: string, cargados: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  for (const p of ctx.cargados ?? []) {
    if (!p.def) continue;
    const def = p.def;
    let ambito;
    try {
      ambito = ambitoDe(def);
    } catch (e) {
      hallazgos.push({
        regla: nombre,
        fichero: `${p.rel}/index.ts`,
        linea: 0,
        mensaje: `el plugin "${def.name}" no se puede cargar: ${e && e.message ? e.message : e}`,
        detalle: `plugin=${def.name}`,
      });
      continue;
    }
    const rutas = rutasDe(def);
    const prefijos = prefijosDe(def, ambito);
    const resueltos = new Map();
    const irregulares = resuelvePaths(def.irregularPaths, ambito, "irregularPaths") ?? {};
    const deRaiz = resuelvePaths(def.rootPaths, ambito, "rootPaths") ?? {};
    for (const r of rutas) {
      if (r.espacio !== "raiz") continue;
      const resueltosR = r.origen.startsWith("irregularPaths.") ? irregulares[r.clave] : deRaiz[r.clave];
      resueltos.set(r.origen, resueltosR ? resueltosR.path : r.path);
    }
    // Las rutas que sirven la MISMA URL (la repetida usa `$<clave>`): se calculan primero, porque su regla manda
    // sobre la del prefijo literal (la repetida se cita con `$`, no con `@plural`).
    const grupos = new Map();
    for (const r of rutas) {
      if (r.espacio !== "raiz") continue;
      const url = resueltos.get(r.origen);
      if (!grupos.has(url)) grupos.set(url, []);
      grupos.get(url).push(r);
    }
    const repetidas = new Set();
    for (const miembros of grupos.values()) {
      if (miembros.length < 2) continue;
      for (const otra of miembros.slice(1)) repetidas.add(otra.origen);
    }
    // 1 y 2: el prefijo LITERAL del plugin o de una entidad.
    for (const r of rutas) {
      if (r.espacio !== "raiz") continue;
      if (repetidas.has(r.origen)) continue;
      if (/[@$%]/.test(r.path)) continue;
      for (const pre of prefijos) {
        if (!empiezaPor(r.path, pre.prefijo)) continue;
        const resto = r.path.slice(pre.prefijo.length);
        const nuevo = `${pre.token}${resto}`;
        const donde = lineaDeRuta(ctx.raiz, p, r.clave, r.path);
        if (!donde.linea) continue;
        hallazgos.push({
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
    for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
      for (const campo of ["singular", "plural"]) {
        const valor = entidad[campo];
        if (typeof valor !== "string" || valor === "") continue;
        if (/[@$%]/.test(valor)) continue;
        for (const pre of prefijos) {
          if (!pre.token.startsWith("@plural") && !pre.token.startsWith("@singular")) continue;
          if (!empiezaPor(valor, pre.prefijo)) continue;
          const resto = valor.slice(pre.prefijo.length);
          const nuevo = `${pre.token}${resto}`;
          const donde = lineaDeEntidad(ctx.raiz, p, clave, campo, valor);
          if (!donde.linea) continue;
          hallazgos.push({
            regla: nombre,
            fichero: donde.fichero,
            linea: donde.linea,
            mensaje: `la entidad "${clave}" (su ${campo}) repite el prefijo literal "${pre.prefijo}": escribe "${nuevo}"`,
            detalle: `plugin=${def.name} entidad=${clave} campo=${campo} viejo=${valor} nuevo=${nuevo}`,
            campo,
            clave,
            viejo: valor,
            nuevo,
          });
          break;
        }
      }
    }
    // 4: dos rutas del mismo plugin que sirven la MISMA URL (la repetida usa `$<clave>`).
    for (const [url, miembros] of grupos) {
      if (miembros.length < 2) continue;
      const canonica = miembros[0];
      for (const otra of miembros.slice(1)) {
        if (otra.path.includes("$")) continue;
        const donde = lineaDeRuta(ctx.raiz, p, otra.clave, otra.path);
        if (!donde.linea) continue;
        hallazgos.push({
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
    // 6: un path que repite el path RESUELTO de OTRA ruta del plugin: lo reutiliza con `$<clave>`.
    // No se tocan: los paths que ya son un comodín (`$`/`%`), los que son el espacio de nombres del plugin
    // (éste se cita con `@plural`/`@singular`) y los que son el path de una entidad (se citan con `@<clave>#<attr>`).
    const deEntidad = pathsDeEntidad(def, ambito);
    const conPrefijoDeRuta = new Set();
    const deRuta = rutas.filter((r) => r.espacio === "raiz" && !/^[$%]/.test(r.path) && !repetidas.has(r.origen));
    const todasRaiz = rutas.filter((r) => r.espacio === "raiz");
    for (const r of deRuta) {
      const url = resueltos.get(r.origen);
      if (typeof url !== "string" || url === "") continue;
      const bases = todasRaiz.filter((o) => {
        if (o.clave === r.clave) return false;
        const base = resueltos.get(o.origen);
        if (typeof base !== "string" || base === "") return false;
        if (!url.startsWith(`${base}/`)) return false;
        if (base === ambito.singular || base === ambito.plural) return false;
        if (deEntidad.has(base)) return false;
        // una base que lleva PARÁMETROS es una instancia de ruta: la forma canónica es la de la entidad (`@<clave>#plural/…`)
        if (base.includes("{")) return false;
        return true;
      });
      if (!bases.length) continue;
      const largo = Math.max(...bases.map((o) => resueltos.get(o.origen).length));
      const base = bases.filter((o) => resueltos.get(o.origen).length === largo).sort((a, b) => (a.clave < b.clave ? -1 : 1))[0];
      const prefijo = resueltos.get(base.origen);
      const nuevo = `$${base.clave}${url.slice(prefijo.length)}`;
      if (r.path === nuevo) continue;
      const donde = lineaDeRuta(ctx.raiz, p, r.clave, r.path);
      if (!donde.linea) continue;
      conPrefijoDeRuta.add(r.origen);
      hallazgos.push({
        regla: nombre,
        fichero: donde.fichero,
        linea: donde.linea,
        mensaje: `la ruta "${r.origen}" repite el path de "${base.origen}" ("${prefijo}"): escribe "${nuevo}"`,
        detalle: `plugin=${def.name} origen=${r.origen} base=${base.origen} viejo=${r.path} nuevo=${nuevo}`,
        campo: "path",
        clave: r.clave,
        viejo: r.path,
        nuevo,
      });
    }
    // 5: un prefijo repetido SIN entidad (ni del plugin): entra en la tabla de alias y se cita con `%`.
    const literales = rutas.filter((r) => r.espacio === "raiz" && !/[@$%]/.test(r.path) && !conPrefijoDeRuta.has(r.origen));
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
      const comun = prefijoComun(miembros.map((m) => m.seg));
      if (comun.length < 2) continue;
      const prefijo = comun.join("/");
      // si el prefijo es el del plugin o el de una entidad, lo cubre la regla de los comodines
      if (prefijos.some((pre) => empiezaPor(prefijo, pre.prefijo))) continue;
      const nombres = miembros.map((m) => `${m.origen}`).join(" y ");
      const donde = lineaDeRuta(ctx.raiz, p, miembros[0].clave, miembros[0].path);
      if (!donde.linea) continue;
      hallazgos.push({
        regla: nombre,
        fichero: donde.fichero,
        linea: donde.linea,
        mensaje: `las rutas ${nombres} repiten el prefijo "${prefijo}": declara el alias "${comun[0]}" en la tabla "alias" del plugin y cita "%${comun[0]}/…"`,
        detalle: `plugin=${def.name} prefijo=${prefijo} rutas=${nombres}`,
      });
    }
    // El `@<alias>` viejo (ahora es `%<alias>`).
    for (const r of rutas) {
      for (const nombreAlias of Object.keys(ambito.alias)) {
        const viejo = new RegExp(`@${escapa(nombreAlias)}(?![A-Za-z0-9_])`);
        if (!viejo.test(r.path)) continue;
        const donde = lineaDeRuta(ctx.raiz, p, r.clave, r.path);
        hallazgos.push({
          regla: nombre,
          fichero: donde.fichero,
          linea: donde.linea,
          mensaje: `la ruta "${r.origen}" usa el alias con "@" ("@${nombreAlias}"): los alias se citan con "%" ("%${nombreAlias}")`,
          detalle: `plugin=${def.name} origen=${r.origen} alias=${nombreAlias}`,
          campo: "path",
          clave: r.clave,
          viejo: r.path,
          nuevo: r.path.replace(viejo, `%${nombreAlias}`),
        });
      }
    }
  }
  return { hallazgos };
}

/**
 * El análisis completo (el detector y el contexto que necesita): lo usa el codemod.
 *
 * @param {string} raiz raíz del repo
 * @returns {Promise<{hallazgos: any[], ctx: any}>}
 */
export async function analizar(raiz) {
  const ctx = escanearRepo(raiz, ["src"]);
  ctx.cargados = await (await import("./lib.mjs")).cargarPlugins(ctx);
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
export function expansionDe(ambito, clave) {
  return resuelveTokens(ambito, ambito.alias[clave] ?? "", [], `el alias "%${clave}"`);
}
