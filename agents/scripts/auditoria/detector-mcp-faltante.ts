/**
 * Detector `mcp-faltante`: TODOS los plugins (sin excepción) exponen MCP (activo por defecto).
 *
 * El MCP de un plugin se declara en su `PluginDef` (el `index.ts`) o en su `ServerPluginDef` (el `server.ts`): ya no
 * existe el `mcp.ts` (la definición vive con el cableado del plugin).
 *
 * QUÉ ES UN PLUGIN: una carpeta que exporta su `PluginDef` (el JSON del plugin). Las carpetas que NO exportan un
 * `PluginDef` (p. ej. `sis-websocket`, que es el CONTRATO del transporte en vivo, sin entidades ni servidor) no son
 * plugins: no se montan en el servidor, así que no pueden exponer MCP y no se miran aquí.
 */
import { leer } from "./lib.ts";
import { join } from "node:path";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "mcp-faltante";
export const titulo = "Plugins sin MCP";

/** Lo que dice el cargador cuando la carpeta NO exporta `PluginDef` (no es un plugin). */
const SIN_PLUGIN_DEF = "no se encontró la PluginDef exportada";

/**
 * @param {{raiz: string, plugins: any[], cargados?: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  const cargados = new Map((ctx.cargados ?? []).map((p) => [p.nombre, p]));
  for (const p of ctx.plugins ?? []) {
    const cargado = cargados.get(p.nombre);
    if (cargado && !cargado.def) {
      // No es un plugin (la carpeta no exporta `PluginDef`): no se monta, no puede exponer MCP.
      if (cargado.error && cargado.error !== SIN_PLUGIN_DEF) {
        hallazgos.push({
          regla: nombre,
          fichero: p.rel,
          linea: 0,
          mensaje: `el plugin '${p.nombre}' no se pudo cargar (${cargado.error})`,
          detalle: p.rel,
        });
      }
      continue;
    }
    const enIndex = /(^|[\s{,])mcp\s*:/.test(leer(join(p.dir, "index.ts")));
    const enServer = /(^|[\s{,])mcp\s*:/.test(leer(join(p.dir, "server.ts")));
    const enSchemas = /export\s+const\s+mcp\b/.test(leer(join(p.dir, "schemas.ts")));
    const enDef = cargado?.def ? "mcp" in cargado.def : false;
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
