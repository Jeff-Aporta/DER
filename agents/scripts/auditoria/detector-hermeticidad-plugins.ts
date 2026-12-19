/**
 * Detector `hermeticidad-plugins`: cada plugin de DER es HERMÉTICO (su carpeta y su definición son autocontenidas:
 * se pueden copiar a un repo aparte sin tocar nada de fuera).
 *
 * Las reglas:
 *
 * 1. **Internos privados**: dentro de la carpeta de un plugin, todo lo que no sea su ENTRADA PÚBLICA (`index.ts` y
 *    `client.ts`) es interno: `fns/`, `schemas.ts` y `server.ts`. Nadie fuera de la carpeta los importa (ni otro
 *    plugin, ni una prueba, ni una herramienta).
 * 2. **Imports relativos**: un plugin importa SUS PROPIOS ficheros con rutas RELATIVAS (si no, la carpeta no se puede
 *    copiar tal cual a otro repo: sus imports apuntan a la ruta de DER).
 * 3. **El núcleo no conoce plugins**: `src/00-common`, `src/01-objects` y `src/02-controllers` no importan nada de
 *    `src/03-plugins` ni nombran (en código) las tablas ni las carpetas de un plugin concreto: lo que el núcleo
 *    necesita de un plugin lo lee de su `def` (el registro).
 */
import { join } from "node:path";
import { leer, relativa, listarFicheros } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "hermeticidad-plugins";
export const titulo = "Hermeticidad de los plugins";

/** Las entradas públicas de un plugin (lo único que se puede importar desde fuera de su carpeta). */
export const ENTRADAS_PUBLICAS = new Set(["index.ts", "client.ts"]);

/** La carpeta de la librería compartida de plugins (no es un plugin: tiene su propia entrada). */
export const COMPARTIDA = "src/03-plugins/00-common";

/** Los ficheros GENERADOS (no son código fuente: el núcleo del navegador lleva los JSON de cliente de los plugins). */
export const GENERADOS = new Set(["src/02-controllers/public-controllers/core.js"]);

/** Las carpetas del NÚCLEO (no conocen ningún plugin). */
export const NUCLEO = ["src/00-common/", "src/01-objects/", "src/02-controllers/"];

/** Quita los comentarios del texto (lo que se mira es el CÓDIGO: los comentarios no cuentan). */
export function sinComentarios(txt: string): string {
  return txt.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** La ruta del repo de un fichero, con separadores "/". */
function rel(raiz: string, ruta: string): string { return relativa(raiz, ruta); }

/** ¿El fichero está dentro de la carpeta del plugin? */
function dentroDe(relFichero: string, relDir: string): boolean { return relFichero === relDir || relFichero.startsWith(`${relDir}/`); }

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  const raiz = ctx.raiz;
  const plugins = ctx.plugins ?? [];
  // los LABS no se miran: consumen DER por CDN (con su SHA), y su import lo manda la versión publicada
  const carpetas = ["src", "tests", "tools"];
  const ficheros = [];
  for (const c of carpetas) for (const f of listarFicheros(join(raiz, c))) ficheros.push(f);

  // las carpetas de plugin (con su ruta relativa) y las tablas que declara cada uno
  const dirs = new Map();
  for (const p of plugins) dirs.set(p.rel, p);
  const tablas = new Map();
  for (const p of plugins) {
    const txt = sinComentarios(leer(join(p.dir, "client.ts")));
    const set = new Set();
    for (const m of txt.matchAll(/table:\s*"([^"]+)"/g)) set.add(m[1]);
    tablas.set(p.nombre, set);
  }

  for (const ruta of ficheros) {
    const relFichero = rel(raiz, ruta);
    if (GENERADOS.has(relFichero)) continue;
    const txt = leer(ruta);
    if (!txt) continue;

    // 1) y 2) los imports hacia la capa de plugins
    for (const m of txt.matchAll(/(["'])(@Jeff-Aporta\/DER\/src\/03-plugins\/[^"']+)\1/g)) {
      const spec = m[2]!;
      const resto = spec.slice("@Jeff-Aporta/DER/src/03-plugins/".length);
      const partes = resto.split("/");
      if (partes.length < 2) continue;
      const grupo = partes[0];
      const esCompartida = grupo === "00-common";
      const plugin = esCompartida ? COMPARTIDA.split("/").pop() : partes[1];
      const dentro = esCompartida ? partes.slice(1).join("/") : partes.slice(2).join("/");
      const relDir = `src/03-plugins/${grupo}/${plugin}`;
      const linea = txt.slice(0, m.index).split("\n").length;

      // el núcleo no importa nada de la capa de plugins
      if (NUCLEO.some((n) => relFichero.startsWith(n))) {
        hallazgos.push({
          regla: nombre,
          fichero: relFichero,
          linea,
          mensaje: `el núcleo importa de la capa de plugins (${spec}): el núcleo no conoce ningún plugin`,
          detalle: spec,
        });
        continue;
      }

      // dentro del plugin: el import tiene que ser RELATIVO (la carpeta se copia tal cual)
      if (dentroDe(relFichero, relDir)) {
        const destino = dentro === "" ? "index.ts" : dentro;
        const relativo = `../${destino}`;
        hallazgos.push({
          regla: nombre,
          fichero: relFichero,
          linea,
          mensaje: `import absoluto dentro del plugin (${spec}): dentro de la carpeta el import es relativo (${relativo})`,
          detalle: spec,
        });
        continue;
      }

      // fuera del plugin: sólo su entrada pública
      const fichero = resto.split("/").pop() ?? "";
      if (!ENTRADAS_PUBLICAS.has(fichero)) {
        const que = dentro.startsWith("fns/") ? "el catálogo de funciones" : dentro === "schemas.ts" ? "los tipos" : "los internos";
        hallazgos.push({
          regla: nombre,
          fichero: relFichero,
          linea,
          mensaje: `importa ${que} de otro plugin (${spec}): de otro plugin sólo se importa su entrada pública (index.ts o client.ts)`,
          detalle: spec,
        });
      }
    }

    // 3) el núcleo no NOMBRA las cosas de un plugin concreto (en código)
    if (!NUCLEO.some((n) => relFichero.startsWith(n))) continue;
    const codigo = sinComentarios(txt);
    for (const p of plugins) {
      if (codigo.includes(p.nombre)) {
        hallazgos.push({
          regla: nombre,
          fichero: relFichero,
          linea: 0,
          mensaje: `el núcleo nombra al plugin '${p.nombre}': el núcleo no conoce plugins (lo que necesita lo lee de su def)`,
          detalle: p.nombre,
        });
      }
      for (const tabla of tablas.get(p.nombre) ?? []) {
        if (!codigo.includes(tabla)) continue;
        hallazgos.push({
          regla: nombre,
          fichero: relFichero,
          linea: 0,
          mensaje: `el núcleo nombra la tabla '${tabla}' del plugin '${p.nombre}': el núcleo no conoce plugins`,
          detalle: tabla,
        });
      }
    }
  }
  return { hallazgos };
}
