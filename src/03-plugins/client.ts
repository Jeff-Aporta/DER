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
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-reportes/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

/** Alias con el NOMBRE del plugin (sin sufijo `Plugin`): `permisos`, `tks`, `pagos`… el mismo idioma para todos. */
export { permisosPlugin as permisos } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
export { rolesPlugin as roles } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";
export { tksPlugin as tks } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
export { erroresPlugin as errores } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/index.ts";
export { reportesPlugin as reportes } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-reportes/index.ts";
export { pagosPlugin as pagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
export { appsPlugin as apps } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
export { mcpPlugin as mcp } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
export { vozPlugin as voz } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
export { vistasPlugin as vistas } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";
export { atencionPlugin as atencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
export { notificacionesPlugin as notificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
export { mensajesPlugin as mensajes } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
export { reaccionesPlugin as reacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
export { calificacionesPlugin as calificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
export { canalPlugin as canal } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal/index.ts";
export { archivosPlugin as archivos } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
export { cdnPlugin as cdn } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";
export { urlPlugin as url } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/index.ts";
export { ragPlugin as rag } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

export { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
