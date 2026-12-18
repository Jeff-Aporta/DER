/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el `index.ts` del plugin).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
export * from "./anonimos.ts";
export * from "./consulta.ts";
export * from "./contexto.ts";
export * from "./estado.ts";
export * from "./invariantes.ts";
export * from "./middleware.ts";
export * from "./on-error.ts";
export * from "./purga.ts";
export * from "./registro.ts";
export * from "./rutas.ts";
export * from "./servidor.ts";
export * from "./tabla.ts";
export * from "./triggers.ts";
