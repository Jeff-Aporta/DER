/**
 * Detector `mcp-faltante`: TODOS los plugins (sin excepción) exponen MCP (activo por defecto).
 * El MCP de un plugin se declara en su `PluginDef` (el `index.ts`) o en un `mcp.ts` propio que exporte `mcp`.
 */
import { existsFile, leer } from "./lib.mjs";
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
    const mcpFile = join(p.dir, "mcp.ts");
    const enMcpFile = existsFile(mcpFile) && /export\s+const\s+mcp\b/.test(leer(mcpFile));
    const enIndex = /(^|[\s{,])mcp\s*:/.test(leer(join(p.dir, "index.ts")));
    const enDef = cargados.get(p.nombre)?.def ? "mcp" in cargados.get(p.nombre).def : false;
    if (enMcpFile || enIndex || enDef) continue;
    hallazgos.push({
      regla: nombre,
      fichero: p.rel,
      linea: 0,
      mensaje: `el plugin '${p.nombre}' no expone MCP (mcp en su PluginDef o un mcp.ts propio)`,
      detalle: p.rel,
    });
  }
  return { hallazgos };
}
