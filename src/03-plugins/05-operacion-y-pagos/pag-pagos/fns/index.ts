/**
 * Catálogo de funciones del plugin: su entrada (lo que el plugin sabe hacer). Los módulos de aquí son INTERNOS:
 * nadie fuera de la carpeta los importa (sólo el `index.ts` del plugin).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
export * from "./fabrica.ts";
export * from "./cifrado.ts";
export * from "./invariantes.ts";
export * from "./operaciones.ts";
export * from "./pasarelas.ts";
export * from "./proveedores.ts";
export * from "./reparto.ts";
export * from "./reglas.ts";
export * from "./servidor.ts";
