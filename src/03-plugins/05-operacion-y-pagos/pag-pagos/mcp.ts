/**
 * MCP del plugin: lo que publica como herramientas de un modelo cuando sis-mcp lo registra (`cfg.plugins: { <nombre>: true }`).
 * Consulta y verificación de pagos; el webhook, la simulación y la subida de comprobantes no se publican. La seguridad de cada herramienta es la de su ruta REST.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp` cuando el plugin está en `cfg.plugins`). */
export const mcp: McpPluginDef = { entidades: [], procedimientos: ["consultaIntento", "historialIntento", "listarPagos", "verificarPago"] };
