/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el `index.ts` del plugin).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
export * from "./clasificacion.ts";
export * from "./computed.ts";
export * from "./controladores.ts";
export * from "./flujos.ts";
export * from "./invariantes.ts";
export * from "./migracion.ts";
export * from "./normas.ts";
export * from "./servidor.ts";
export * from "./tablero.ts";
export * from "./tableros.ts";
export * from "./transicion.ts";
