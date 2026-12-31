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
 * | `com-` | comunicación | `com-mensajes`, `com-reacciones`, `com-calificaciones`, `com-notificaciones`, `com-atencion` |
 * | `pag-` | pagos | `pag-pagos` |
 * | `ops-` | operación y soporte | `ops-tks` (tiquetes y máquina de estados), `ops-penalizaciones` |
 * | `car-` | venta | `car-carritos` (el carrito de un cliente o de una conversación, con sus líneas y sus totales) |
 * | `dat-` | datos | `dat-archivos`, `dat-embeddings`, `dat-cdn`, `dat-cuturl`, `dat-rag`, `dat-plugins` |
 * | `sis-` | sistema | `sis-apps`, `sis-errores`, `sis-disparadores`, `sis-historial`, `sis-voz`, `sis-vistas`, `sis-mcp`, `sis-websocket` |
 *
 * Este catálogo importa SÓLO las ENTRADAS PÚBLICAS de cada plugin (su `index.ts`): lo que hay dentro de una carpeta de
 * plugin y no es su entrada es interno, y nadie fuera de la carpeta lo importa. Para lo demás (los tipos, el catálogo de
 * funciones), se entra por la entrada del plugin: `@Jeff-Aporta/DER/src/03-plugins/<dominio>-<plugin>/index.ts`.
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
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";

export { appsPlugin, appsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
export { disparadoresPlugin, disparadoresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";
export { erroresPlugin, erroresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
export { historialPlugin, historialServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/index.ts";
export { mcpPlugin, mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
export { vistasPlugin, vistasServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";
export { vozPlugin, vozServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
export { identity, identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
export { permisosPlugin, permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
export { rolesPlugin, rolesServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";
export { atencionPlugin, atencionServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
export { calificacionesPlugin, calificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
export { mensajesPlugin, mensajesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
export { notificacionesPlugin, notificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
export { reaccionesPlugin, reaccionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
export { archivosPlugin, archivosServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
export { cdnPlugin, cdnServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";
export { cuturlPlugin, cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";
export { embeddings, embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";
export { pluginsPlugin, pluginsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";
export { ragPlugin, ragServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";
export { cartPlugin, cartServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/car-carritos/index.ts";
export { pagosPlugin, pagosServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
export { penalizacionesPlugin, penalizacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts";
export { tksPlugin, tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

// El WebSocket: el contrato en vivo (avisos y consultas de solo lectura) que comparten servidor y cliente.
// No es un plugin de datos (no tiene entidades): es el transporte en vivo con el mismo contrato en los dos lados.
export { AlmacenPases, SalaWebSocket, adaptarWebSocket, crearSalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
export { crearClienteWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
export { crearVivo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
export { ESTADOS_CANAL, FILTROS, INTERVALO_LATIDO_MS, MAX_BYTES, MAX_POR_MINUTO, TIMEOUT_SILENCIO_MS, TIPOS_AVISO, TIPOS_PETICION, TTL_PASE_MS, TOPE_PASES, VERSION_PROTOCOLO } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
