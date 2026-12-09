/**
 * Detector `cableado-plugin`: en un plugin, `server.ts` e `index.ts` son SOLO CABLEADO.
 *
 * - No puede existir un `mcp.ts` (el MCP vive en el `ServerPluginDef` de `server.ts`).
 * - El catálogo de funciones es uno solo: `fns.ts` o `fns/` (nunca `lu.ts` y `fns.ts` a la vez).
 * - `server.ts` e `index.ts` no declaran funciones ni constantes de valor a nivel de módulo (sólo el `PluginDef` /
 *   `ServerPluginDef` exportado, los imports, los re-exports y los handlers que llaman al catálogo).
 * - `server.ts` e `index.ts` no llevan lógica dentro (ni `if`, ni bucles, ni `try`): la lógica vive en `fns/`.
 *
 * El alcance por defecto es el área ya migrada (`04-datos`); las demás áreas se migran en encargos posteriores.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { leer, relativa } from "./lib.mjs";

export const nombre = "cableado-plugin";
export const titulo = "Lógica y constantes fuera del cableado del plugin";

/** Las áreas de plugins donde el detector es bloqueante (las migradas al catálogo `fns/`). */
export const AREAS = ["04-datos"];

/** Las palabras de control de flujo que delatan lógica dentro del cableado. */
const CONTROL_FLUJO = [/\bif\s*\(/, /\bfor\s*\(/, /\bwhile\s*\(/, /\bswitch\s*\(/, /\btry\s*\{/, /\bthrow\b/];

/** Quita comentarios y cadenas (para no leer lógica dentro de un texto). */
export function sinTextos(texto) {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .replace(/`(?:\\.|[^`\\])*`/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, '""');
}

/**
 * @param {{raiz: string, plugins: any[], areas?: string[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  const areas = ctx.areas ?? AREAS;
  for (const p of ctx.plugins ?? []) {
    if (areas.length && !areas.includes(p.grupo)) continue;
    const rel = relativa(ctx.raiz, p.dir);
    // (1) el MCP no puede vivir en un fichero propio: vive en el `ServerPluginDef` de `server.ts`.
    for (const prohibido of ["mcp.ts", "mcp"]) {
      if (existsSync(join(p.dir, prohibido))) {
        hallazgos.push({
          regla: nombre,
          fichero: `${rel}/${prohibido}`,
          linea: 0,
          mensaje: `el MCP no puede vivir en '${prohibido}': se declara en el ServerPluginDef de server.ts`,
          detalle: prohibido,
        });
      }
    }
    // (2) el catálogo de funciones es uno solo: `fns.ts` o `fns/` (nunca los dos, ni `lu.ts` junto a `fns.ts`).
    const tieneLu = existsSync(join(p.dir, "lu.ts")) || existsSync(join(p.dir, "lu"));
    const tieneFns = existsSync(join(p.dir, "fns.ts")) || existsSync(join(p.dir, "fns"));
    if (tieneLu && tieneFns) {
      hallazgos.push({
        regla: nombre,
        fichero: rel,
        linea: 0,
        mensaje: "el plugin tiene dos catálogos de funciones (lu y fns): se mueve el de lu con git mv a fns",
        detalle: "lu+fns",
      });
    }
    // (3) y (4) `server.ts` e `index.ts` son sólo cableado.
    for (const base of ["server.ts", "index.ts"]) {
      const ruta = join(p.dir, base);
      if (!existsSync(ruta)) continue;
      const texto = leer(ruta);
      const limpio = sinTextos(texto);
      const lineas = limpio.split("\n");
      let profundidad = 0;
      for (const [i, linea] of lineas.entries()) {
        const nivel = profundidad;
        for (const c of linea) {
          if (c === "{" || c === "(" || c === "[") profundidad++;
          else if (c === "}" || c === ")" || c === "]") profundidad--;
        }
        if (nivel === 0) {
          const decl = /^(export\s+)?(async\s+)?(function|const|let|var|class)\b/.exec(linea.trim());
          const esDef = /^export\s+const\s+\w+\s*:\s*(PluginDef|ServerPluginDef)\s*=/.test(linea.trim()) ||
            /^export\s+const\s+\w*(Plugin|Server)\w*\s*=/.test(linea.trim());
          if (decl && !esDef) {
            hallazgos.push({
              regla: nombre,
              fichero: `${rel}/${base}`,
              linea: i + 1,
              mensaje: `declaración de módulo en ${base} (${linea.trim().slice(0, 60)}): la lógica va en fns/ y las constantes en schemas.ts`,
              detalle: linea.trim().slice(0, 60),
            });
          }
        }
        for (const re of CONTROL_FLUJO) {
          if (re.test(linea)) {
            hallazgos.push({
              regla: nombre,
              fichero: `${rel}/${base}`,
              linea: i + 1,
              mensaje: `lógica dentro del cableado de ${base} (${re.source}): el handler sólo llama al catálogo de funciones`,
              detalle: re.source,
            });
            break;
          }
        }
      }
    }
  }
  return { hallazgos };
}
