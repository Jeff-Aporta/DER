/**
 * 03 plugins (cliente): los JSON transversales de DER, por DOMINIO, listos para `createClient(json, { baseUrl })`.
 * Sólo `zod`: nada del servidor. Las carpetas llevan el prefijo del dominio (`id-`, `com-`, `pag-`, `ops-`, `dat-`,
 * `sis-`) y las tablas el mismo (`<prefijo>_<tabla>`): al ordenar, cada dominio cae junto.
 *
 * El contrato (el que sirve `GET contratos`) vive en el CORE (`src/02-controllers/contracts`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-ratings/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-triggers/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-embeddings/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-apps/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-voice/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-views/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-cdn/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-cuturl/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-rag/client.ts";

/** Alias con el NOMBRE del plugin (sin sufijo `Plugin`): `permisos`, `tks`, `pagos`… el mismo idioma para todos. */
export { permisosPlugin as permisos } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/client.ts";
export { rolesPlugin as roles } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/client.ts";
export { tksPlugin as tks } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/client.ts";
export { erroresPlugin as errores } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/client.ts";
export { disparadoresPlugin as disparadores } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-triggers/client.ts";
export { pagosPlugin as pagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/pag-payments/client.ts";
export { penalizacionesPlugin as penalizaciones } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/client.ts";
export { appsPlugin as apps } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-apps/client.ts";
export { mcpPlugin as mcp } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/client.ts";
export { vozPlugin as voz } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-voice/client.ts";
export { vistasPlugin as vistas } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-views/client.ts";
export { atencionPlugin as atencion } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/client.ts";
export { notificacionesPlugin as notificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/client.ts";
export { mensajesPlugin as mensajes } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/client.ts";
export { reaccionesPlugin as reacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/client.ts";
export { calificacionesPlugin as calificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-ratings/client.ts";
export { archivosPlugin as archivos } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/client.ts";
export { cdnPlugin as cdn } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-cdn/client.ts";
export { cuturlPlugin as cuturl } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-cuturl/client.ts";
export { ragPlugin as rag } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-rag/client.ts";

export { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
