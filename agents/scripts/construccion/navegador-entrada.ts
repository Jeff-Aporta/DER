/**
 * Entrada del bundle del MOTOR DE NAVEGADOR (`src/02-controllers/navegador/navegador.js`): el motor de datos del
 * navegador (IndexedDB con respaldo a `localStorage`), sus almacenes y sus consultas.
 *
 * Lo construye `deno task navegador:bundle` y el navegador lo importa por CDN (con el SHA de DER): es un módulo ESM
 * sin dependencias (el IndexedDB es el nativo).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
export * from "@Jeff-Aporta/DER/src/02-controllers/navegador/index.ts";
