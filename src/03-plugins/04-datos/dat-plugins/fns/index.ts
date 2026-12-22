/**
 * El catálogo de funciones del plugin `plugins` (lo que hay dentro de su carpeta): el manifiesto, la integridad, la
 * identidad de las apps, los permisos, la carga y el lado servidor.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 */
export * from "./auth.ts";
export * from "./carga.ts";
export * from "./integridad.ts";
export * from "./manifiesto.ts";
export * from "./permisos.ts";
export * from "./servidor.ts";
