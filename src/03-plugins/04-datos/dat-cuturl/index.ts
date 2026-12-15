/**
 * Entrada PÚBLICA del plugin `dat-cuturl`: el JSON transversal (cliente), los tipos, el catálogo de funciones y el JSON del server. Lo que hay dentro de la carpeta y no es esta entrada (`fns/`, `schemas.ts`) es INTERNO: nadie fuera de la carpeta lo importa.
 *
 * El GATEWAY (`GET /x/<id>` → 302) y el id en base 36 se cuentan en `client.ts` y en `docs/050-Plugins/240-Cuturl.md`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
export * from "./client.ts";
export * from "./fns/index.ts";
export * from "./server.ts";
