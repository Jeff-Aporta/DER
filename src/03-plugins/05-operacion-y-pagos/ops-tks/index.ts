/**
 * Entrada PÚBLICA del plugin `ops-tks`: el JSON transversal (cliente), los tipos, el catálogo de funciones y el JSON del server. Lo que hay dentro de la carpeta y no es esta entrada (`fns/`, `schemas.ts`) es INTERNO: nadie fuera de la carpeta lo importa.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
export * from "./client.ts";
export * from "./fns/index.ts";
export * from "./fns/normas.ts";
export * from "./fns/tablero.ts";
export * from "./server.ts";
