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
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/client.ts";

/** Alias con el NOMBRE del plugin (sin sufijo `Plugin`): `permisos`, `tks`, `pagos`… el mismo idioma para todos. */
export { permisosPlugin as permisos } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/client.ts";
export { rolesPlugin as roles } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/client.ts";
export { tksPlugin as tks } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/client.ts";
export { erroresPlugin as errores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/client.ts";
export { disparadoresPlugin as disparadores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/client.ts";
export { historialPlugin as historial } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/client.ts";
export { cartPlugin as cart } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/client.ts";
export { pagosPlugin as pagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/client.ts";
export { penalizacionesPlugin as penalizaciones } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/client.ts";
export { appsPlugin as apps } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/client.ts";
export { mcpPlugin as mcp } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/client.ts";
export { vozPlugin as voz } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/client.ts";
export { vistasPlugin as vistas } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/client.ts";
export { atencionPlugin as atencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/client.ts";
export { notificacionesPlugin as notificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/client.ts";
export { mensajesPlugin as mensajes } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/client.ts";
export { reaccionesPlugin as reacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/client.ts";
export { calificacionesPlugin as calificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/client.ts";
export { archivosPlugin as archivos } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/client.ts";
export { cdnPlugin as cdn } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/client.ts";
export { cuturlPlugin as cuturl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/client.ts";
export { pluginsPlugin as plugins } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/client.ts";
export { ragPlugin as rag } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/client.ts";

export { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
