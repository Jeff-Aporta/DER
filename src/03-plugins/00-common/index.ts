/**
 * 00-common (plugins) — lo que comparten los plugins y no es de ninguno: auditoría, cripto, JWT, dispositivo, almacén en
 * disco, R2, LLM, servicios, tareas y las tablas (las filas y las consultas contra la base).
 *
 * Es el barrel del grupo: los plugins importan de aquí (o del fichero concreto) y el consumidor toma todo de una vez.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "./auditoria.ts";
export * from "./almacen-disco.ts";
export * from "./controladores.ts";
export * from "./crypto.ts";
export * from "./device.ts";
export * from "./llm.ts";
export * from "./jwt.ts";
export * from "./r2.ts";
export * from "./schemas.ts";
export * from "./servicios.ts";
export * from "./social.ts";
export * from "./tablas.ts";
export * from "./tareas.ts";
