/**
 * La LOGICA del plugin MCP: el protocolo (JSON-RPC), el catalogo de herramientas, el registro de entidades y la
 * sesion de la peticion. Todo lo que NO es cableado del servidor vive aqui.
 *
 * - `protocolo.ts`: el JSON-RPC y el catalogo (que se publica de las rutas del API).
 * - `entidades.ts`: la herramienta `entidades_registrar` (entidades nuevas en caliente).
 * - `sesion.ts`: la sesion de la peticion (la clave de maquina o la del registro).
 * - `ejecucion.ts`: la ejecucion de la peticion (que herramienta se pide, que recurso se lee).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/ejecucion.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/entidades.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/protocolo.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/sesion.ts";
