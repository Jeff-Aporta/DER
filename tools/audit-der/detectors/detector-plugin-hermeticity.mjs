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
import { read, relativa, listFiles } from "../lib.mjs";

export const name = "hermeticidad-plugins";
export const title = "Hermeticidad de los plugins";

/** Las entradas públicas de un plugin (lo único que se puede importar desde fuera de su carpeta). */
export const ENTRADAS_PUBLICAS = new Set(["index.ts", "client.ts"]);

/** La carpeta de la librería compartida de plugins (no es un plugin: tiene su propia entrada). */
export const COMPARTIDA = "src/03-plugins/00-common";

/** Los ficheros GENERADOS (no son código fuente: el núcleo del navegador lleva los JSON de cliente de los plugins). */
export const GENERADOS = new Set(["src/02-controllers/public-controllers/core.js"]);

/** Las carpetas del NÚCLEO (no conocen ningún plugin). */
export const CORE = ["src/00-common/", "src/01-objects/", "src/02-controllers/"];

/** Quita los comentarios del texto (lo que se mira es el CÓDIGO: los comentarios no cuentan). */
export function withoutComentarios(txt) {
  return txt.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** La ruta del repo de un fichero, con separadores "/". */
function rel(root, route) { return relativa(root, route); }

/** ¿El fichero está dentro de la carpeta del plugin? */
function dentroOf(relFile, relDir) { return relFile === relDir || relFile.startsWith(`${relDir}/`); }

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx) {
  const findings = [];
  const root = ctx.raiz;
  const plugins = ctx.plugins ?? [];
  // los LABS no se miran: consumen DER por CDN (con su SHA), y su import lo manda la versión publicada
  const folders = ["src", "tests", "tools"];
  const files = [];
  for (const c of folders) for (const f of listFiles(join(root, c))) files.push(f);

  // las carpetas de plugin (con su ruta relativa) y las tablas que declara cada uno
  const dirs = new Map();
  for (const p of plugins) dirs.set(p.rel, p);
  const tables = new Map();
  for (const p of plugins) {
    const txt = withoutComentarios(read(join(p.dir, "client.ts")));
    const set = new Set();
    for (const m of txt.matchAll(/table:\s*"([^"]+)"/g)) set.add(m[1]);
    tables.set(p.nombre, set);
  }

  for (const route of files) {
    const relFile = rel(root, route);
    if (GENERADOS.has(relFile)) continue;
    const txt = read(route);
    if (!txt) continue;

    // 1) y 2) los imports hacia la capa de plugins
    for (const m of txt.matchAll(/(["'])(@Jeff-Aporta\/DER\/src\/03-plugins\/[^"']+)\1/g)) {
      const spec = m[2];
      const rest = spec.slice("@Jeff-Aporta/DER/src/03-plugins/".length);
      const parts = rest.split("/");
      if (parts.length < 2) continue;
      const group = parts[0];
      const esCompartida = group === "00-common";
      const plugin = esCompartida ? COMPARTIDA.split("/").pop() : parts[1];
      const dentro = esCompartida ? parts.slice(1).join("/") : parts.slice(2).join("/");
      const relDir = `src/03-plugins/${group}/${plugin}`;
      const line = txt.slice(0, m.index).split("\n").length;

      // el núcleo no importa nada de la capa de plugins
      if (CORE.some((n) => relFile.startsWith(n))) {
        findings.push({
          regla: name,
          fichero: relFile,
          linea: line,
          mensaje: `el núcleo importa de la capa de plugins (${spec}): el núcleo no conoce ningún plugin`,
          detalle: spec,
        });
        continue;
      }

      // dentro del plugin: el import tiene que ser RELATIVO (la carpeta se copia tal cual)
      if (dentroOf(relFile, relDir)) {
        const target = dentro === "" ? "index.ts" : dentro;
        const relativo = `../${target}`;
        findings.push({
          regla: name,
          fichero: relFile,
          linea: line,
          mensaje: `import absoluto dentro del plugin (${spec}): dentro de la carpeta el import es relativo (${relativo})`,
          detalle: spec,
        });
        continue;
      }

      // fuera del plugin: sólo su entrada pública
      const file = rest.split("/").pop() ?? "";
      if (!ENTRADAS_PUBLICAS.has(file)) {
        const que = dentro.startsWith("fns/") ? "el catálogo de funciones" : dentro === "schemas.ts" ? "los tipos" : "los internos";
        findings.push({
          regla: name,
          fichero: relFile,
          linea: line,
          mensaje: `importa ${que} de otro plugin (${spec}): de otro plugin sólo se importa su entrada pública (index.ts o client.ts)`,
          detalle: spec,
        });
      }
    }

    // 3) el núcleo no NOMBRA las cosas de un plugin concreto (en código)
    if (!CORE.some((n) => relFile.startsWith(n))) continue;
    const code = withoutComentarios(txt);
    for (const p of plugins) {
      if (code.includes(p.nombre)) {
        findings.push({
          regla: name,
          fichero: relFile,
          linea: 0,
          mensaje: `el núcleo nombra al plugin '${p.nombre}': el núcleo no conoce plugins (lo que necesita lo lee de su def)`,
          detalle: p.nombre,
        });
      }
      for (const table of tables.get(p.nombre) ?? []) {
        if (!code.includes(table)) continue;
        findings.push({
          regla: name,
          fichero: relFile,
          linea: 0,
          mensaje: `el núcleo nombra la tabla '${table}' del plugin '${p.nombre}': el núcleo no conoce plugins`,
          detalle: table,
        });
      }
    }
  }
  return { hallazgos: findings };
}
