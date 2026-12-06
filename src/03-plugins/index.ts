/**
 * 03 plugins (server) — todo lo transversal de DER, por DOMINIO. Cada plugin es un JSON que el consumidor arma con
 * `createServer(json, { db, cfg })` y pasa al Router en `plugins`; las puertas (`extract`, `permissions`) entran al
 * registro global sólo donde el consumidor no definió las suyas: cualquiera de los dos se reemplaza por un sistema propio.
 *
 * Las carpetas llevan el prefijo del dominio al que pertenecen, y las tablas también (`<prefijo>_<tabla>`), para que al
 * ordenar se agrupen solas:
 *
 * | prefijo | dominio | plugins |
 * |---|---|---|
 * | `id-` | identidad y acceso | `id-identity` (usuarios, sesiones, JWT), `id-permisos` (RBAC: roles, acciones, matriz), `id-roles` (roles globales y por app) |
 * | `com-` | comunicación | `com-mensajes`, `com-reacciones`, `com-calificaciones`, `com-notificaciones`, `com-atencion`, `com-canal`, `com-canal-vps` |
 * | `pag-` | pagos | `pag-pagos` |
 * | `ops-` | operación y soporte | `ops-tks` (tiquetes), `ops-errores`, `ops-reportes`, `ops-penalizaciones` |
 * | `dat-` | datos | `dat-archivos`, `dat-embeddings`, `dat-cdn`, `dat-url`, `dat-rag` |
 * | `sis-` | sistema | `sis-apps`, `sis-mcp`, `sis-voz`, `sis-vistas`, `sis-websocket` |
 *
 * El contrato (el que sirve `GET contratos`) y el WebSocket viven en el CORE (`src/02-controllers/contratos`).
 *
 * ```ts
 * const auth = createServer(identityServer, { db, cfg: { secret: "env:JWT_SECRET", admin: { usuario: "admin", password: "env:ADMIN_PASSWORD" } } });
 * const permisos = createServer(permisosServer, { db, cfg: { admins: ["admin"] } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos] });
 * await router.seed();
 * ```
 * Dependencias: `zod` + `kysely` (las del server).
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/common/auditoria.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/almacen-disco.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/crypto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/device.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/llm.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/jwt.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/r2.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/servicios.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/common/tareas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-reportes/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/server.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/server.ts";
// El canal propio (el que vive en el VPS con su SQLite): se exporta con nombre para no chocar con los tipos del
// plugin de referencia (Mensaje, Adjunto, Reaccion...) y con los demas plugins.
export { canalVpsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/index.ts";
export { canalVpsServer, purgar as purgarCanalVps } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/server.ts";
// El WebSocket: el contrato en vivo (avisos y consultas de solo lectura) que comparten servidor y cliente.
// No es un plugin de datos (no tiene entidades): es el transporte en vivo con el mismo contrato en los dos lados.
export { SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/server.ts";
export { crearClienteWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/client.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/protocolo.ts";
