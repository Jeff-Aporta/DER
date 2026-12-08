/**
 * Detector `mcp-faltante`: TODOS los plugins (sin excepción) exponen MCP (activo por defecto).
 *
 * El MCP de un plugin se declara en su `PluginDef` (el `index.ts`) o en su `ServerPluginDef` (el `server.ts`): ya no
 * existe el `mcp.ts` (la definición vive con el cableado del plugin).
 */
import { leer } from "./lib.mjs";
import { join } from "node:path";

export const nombre = "mcp-faltante";
export const titulo = "Plugins sin MCP";

/**
 * @param {{raiz: string, plugins: any[], cargados?: any[]}} ctx
 */
export function detectar(ctx) {
  const hallazgos = [];
  const cargados = new Map((ctx.cargados ?? []).map((p) => [p.nombre, p]));
  for (const p of ctx.plugins ?? []) {
    const enIndex = /(^|[\s{,])mcp\s*:/.test(leer(join(p.dir, "index.ts")));
    const enServer = /(^|[\s{,])mcp\s*:/.test(leer(join(p.dir, "server.ts")));
    const enSchemas = /export\s+const\s+mcp\b/.test(leer(join(p.dir, "schemas.ts")));
    const enDef = cargados.get(p.nombre)?.def ? "mcp" in cargados.get(p.nombre).def : false;
    if (enIndex || enServer || enSchemas || enDef) continue;
    hallazgos.push({
      regla: nombre,
      fichero: p.rel,
      linea: 0,
      mensaje: `el plugin '${p.nombre}' no expone MCP (mcp en su PluginDef o en su ServerPluginDef)`,
      detalle: p.rel,
    });
  }
  return { hallazgos };
}
