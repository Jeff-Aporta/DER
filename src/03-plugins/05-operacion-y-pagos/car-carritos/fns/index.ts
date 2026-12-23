/**
 * fns/index.ts (plugin de carrito) — la ENTRADA del catálogo de funciones del plugin: la lógica (`logica.ts`), las reglas
 * puras (`reglas.ts`), el puente con el server (`contexto.ts`) y la fábrica (`fabrica.ts`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "./contexto.ts";
export * from "./fabrica.ts";
export * from "./logica.ts";
export * from "./reglas.ts";
