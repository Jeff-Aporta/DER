/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el `index.ts` del plugin).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
export * from "./cache.ts";
export * from "./connection.ts";
export * from "./crossing.ts";
export * from "./providers.ts";
export * from "./purge.ts";
export * from "./rules.ts";
export * from "./users.ts";
export * from "./vectors.ts";
