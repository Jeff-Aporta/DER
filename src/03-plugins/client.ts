/**
 * 03 plugins (cliente): los JSON transversales de DER, por DOMINIO, listos para `createClient(json, { baseUrl })`.
 * Sólo `zod`: nada del servidor. Las carpetas llevan el prefijo del dominio (`id-`, `com-`, `pag-`, `ops-`, `dat-`,
 * `sis-`) y las tablas el mismo (`<prefijo>_<tabla>`): al ordenar, cada dominio cae junto.
 *
 * El contrato (el que sirve `GET contratos`) vive en el CORE (`src/02-controllers/contratos`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/common/auditoria.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/social.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/id-identity/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/id-permisos/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/com-mensajes/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/com-reacciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/com-calificaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/com-notificaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/com-atencion/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/com-canal/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/pag-pagos/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/ops-tks/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/ops-errores/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/ops-reportes/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/ops-penalizaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/dat-archivos/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/dat-embeddings/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/sis-apps/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/sis-mcp/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/sis-voz/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/dat-cdn/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/dat-url/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/dat-rag/index.ts";

/** Alias con el NOMBRE del plugin (sin sufijo `Plugin`): `permisos`, `tks`, `pagos`… el mismo idioma para todos. */
export { permisosPlugin as permisos } from "@Jeff-Aporta/DER/src/03-plugins/id-permisos/index.ts";
export { tksPlugin as tks } from "@Jeff-Aporta/DER/src/03-plugins/ops-tks/index.ts";
export { erroresPlugin as errores } from "@Jeff-Aporta/DER/src/03-plugins/ops-errores/index.ts";
export { reportesPlugin as reportes } from "@Jeff-Aporta/DER/src/03-plugins/ops-reportes/index.ts";
export { pagosPlugin as pagos } from "@Jeff-Aporta/DER/src/03-plugins/pag-pagos/index.ts";
export { appsPlugin as apps } from "@Jeff-Aporta/DER/src/03-plugins/sis-apps/index.ts";
export { mcpPlugin as mcp } from "@Jeff-Aporta/DER/src/03-plugins/sis-mcp/index.ts";
export { vozPlugin as voz } from "@Jeff-Aporta/DER/src/03-plugins/sis-voz/index.ts";
export { atencionPlugin as atencion } from "@Jeff-Aporta/DER/src/03-plugins/com-atencion/index.ts";
export { notificacionesPlugin as notificaciones } from "@Jeff-Aporta/DER/src/03-plugins/com-notificaciones/index.ts";
export { mensajesPlugin as mensajes } from "@Jeff-Aporta/DER/src/03-plugins/com-mensajes/index.ts";
export { reaccionesPlugin as reacciones } from "@Jeff-Aporta/DER/src/03-plugins/com-reacciones/index.ts";
export { calificacionesPlugin as calificaciones } from "@Jeff-Aporta/DER/src/03-plugins/com-calificaciones/index.ts";
export { canalPlugin as canal } from "@Jeff-Aporta/DER/src/03-plugins/com-canal/index.ts";
export { archivosPlugin as archivos } from "@Jeff-Aporta/DER/src/03-plugins/dat-archivos/index.ts";
export { cdnPlugin as cdn } from "@Jeff-Aporta/DER/src/03-plugins/dat-cdn/index.ts";
export { urlPlugin as url } from "@Jeff-Aporta/DER/src/03-plugins/dat-url/index.ts";
export { ragPlugin as rag } from "@Jeff-Aporta/DER/src/03-plugins/dat-rag/index.ts";

export { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
