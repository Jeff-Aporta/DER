/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el `index.ts` del plugin).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
export * from "./anonymous.ts";
export * from "./query.ts";
export * from "./context.ts";
export * from "./state.ts";
export * from "./middleware.ts";
export * from "./on-error.ts";
export * from "./purge.ts";
export * from "./log.ts";
export * from "./routes.ts";
export * from "./server.ts";
export * from "./table.ts";
export * from "./triggers.ts";
