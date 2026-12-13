/**
 * Entrada PÚBLICA de CLIENTE de la librería compartida de plugins: los tipos, las columnas de auditoría y los tipos
 * sociales (lo que el navegador puede usar). Nada de aquí alcanza el servidor.
 *
 * La entrada completa (con el catálogo, la cripto y los bridges del server) es `index.ts`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "./auditoria.ts";
export type { ControladorServidor, ControladorTabla } from "./schemas.ts";
export * from "./schemas.ts";
export * from "./social.ts";
