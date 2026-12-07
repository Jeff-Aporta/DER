/**
 * MCP del plugin: lo que publica como herramientas de un modelo cuando sis-mcp lo registra (`cfg.plugins: { <nombre>: true }`).
 * Sólo los procedimientos de búsqueda e indexación (no el CRUD crudo de documentos). La seguridad de cada herramienta es la de su ruta REST.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

export const mcp: McpPluginDef = { entidades: [], procedimientos: ["indexar", "buscar", "listar", "olvidar"] };
