/**
 * lu/index.ts (plugin de notificaciones) — el barrel de la LÓGICA: las reglas del plugin (`lu/logica.ts`) y el puente
 * con el server (`lu/contexto.ts`). El `server.ts` cablea; el `index.ts` es el JSON transversal.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/lu/contexto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/lu/logica.ts";
