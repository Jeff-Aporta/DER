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
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/almacen-disco.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/crypto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/device.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/llm.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/jwt.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/r2.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/social.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/tareas.ts";
