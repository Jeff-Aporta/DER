/**
 * Entrada publica del ASISTENTE de IA de las apps (solo servidor): el controller, su configuracion y el proveedor de modelos.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/asistente.md
 */
export { AsistenteController } from "@Jeff-Aporta/DER/src/02-controllers/asistente/controller.ts";
export { openRouter } from "@Jeff-Aporta/DER/src/02-controllers/asistente/openrouter.ts";
export type { AsistenteCfg, AsistenteEntrega, AsistenteIntento, AsistenteMensaje, AsistentePeticion, AsistenteRespuesta, McpDeApp, ProveedorIA } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";
