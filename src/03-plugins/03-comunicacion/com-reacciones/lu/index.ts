/**
 * lu/index.ts (plugin de reacciones) — el barrel de la LÓGICA: las reglas del plugin (`lu/reacciones.ts`) y la
 * migración de la tabla (`lu/migracion.ts`). El `server.ts` cablea; el `index.ts` es el JSON transversal.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/migracion.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/reacciones.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/servidor.ts";
