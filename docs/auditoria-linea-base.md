---
title: Auditoría DER · línea base
Estado: vigente
Autor: Jeff Aporta
tags: [auditoria, detectores, der, linea-base]
aliases: [auditoria-der, linea-base]
---

# Auditoría DER · línea base

Generado por `deno task auditar` (detectores en `tools/auditar-der/`). **Modo informe**: los detectores no bloquean todavía.

| detector | qué mira | hallazgos |
|---|---|---:|
| `undefined-opcional` | Props opcionales con `| undefined` | 813 |
| `exports-muertos` | Exports que nadie importa | 261 |
| `html-quemado` | HTML quemado en `server.ts` | 4 |
| `nullable` | Columnas con `nullable:` (deben usar `nonNullable: true`) | 154 |
| `prefijo-der` | Nombres con el prefijo `der_` | 3 |
| `snake-kebab` | Singular/plural con `_` o `-` | 34 |
| `unicidad-nombres` | Singular/plural repetidos entre plugins | 6 |
| `mcp-faltante` | Plugins sin MCP | 16 |
| `constantes-fuera-de-schemas` | Constantes exportadas fuera de `schemas.ts` | 99 |
| `estructura-plugin` | Estructura de la carpeta del plugin | 31 |
| **TOTAL** | | **1421** |

## undefined-opcional — Props opcionales con `| undefined` (813)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/01-sistema/sis-mcp/schemas.ts` | 85 |
| `src/03-plugins/04-datos/dat-embeddings/schemas.ts` | 80 |
| `src/00-common/schemas.ts` | 60 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts` | 60 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts` | 57 |
| `src/03-plugins/03-comunicacion/com-atencion/schemas.ts` | 38 |
| `src/03-plugins/02-identidad/id-identity/schemas.ts` | 35 |
| `src/02-controllers/server/schemas.ts` | 29 |
| `src/02-controllers/public-controllers/schemas.ts` | 28 |
| `src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts` | 28 |
| `src/03-plugins/01-sistema/sis-apps/schemas.ts` | 25 |
| `src/03-plugins/02-identidad/id-permisos/schemas.ts` | 24 |
| `src/03-plugins/04-datos/dat-archivos/schemas.ts` | 23 |
| `src/02-controllers/contratos/schemas.ts` | 18 |
| `src/03-plugins/03-comunicacion/com-canal/schemas.ts` | 16 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/schemas.ts` | 16 |
| `src/03-plugins/04-datos/dat-rag/index.ts` | 15 |
| `src/03-plugins/04-datos/dat-url/index.ts` | 15 |
| `src/03-plugins/04-datos/dat-url/server.ts` | 14 |
| `src/03-plugins/03-comunicacion/com-mensajes/schemas.ts` | 13 |
| `src/03-plugins/04-datos/dat-rag/server.ts` | 13 |
| `src/03-plugins/01-sistema/sis-vistas/schemas.ts` | 12 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts` | 11 |
| `src/03-plugins/common/schemas.ts` | 11 |
| `src/03-plugins/02-identidad/id-roles/schemas.ts` | 9 |
| `src/03-plugins/04-datos/dat-cdn/schemas.ts` | 9 |
| `src/03-plugins/01-sistema/sis-websocket/schemas.ts` | 8 |
| `src/03-plugins/01-sistema/sis-voz/server.ts` | 6 |
| `src/03-plugins/04-datos/dat-rag/schemas.ts` | 6 |
| `src/02-controllers/server/plugin.ts` | 4 |
| `src/03-plugins/03-comunicacion/com-mensajes/index.ts` | 4 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/index.ts` | 4 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/server.ts` | 4 |
| `src/02-controllers/client/controller.ts` | 3 |
| `src/03-plugins/03-comunicacion/com-canal-vps/schemas.ts` | 3 |
| `src/03-plugins/common/almacen-disco.ts` | 3 |
| `src/03-plugins/common/crypto.ts` | 3 |
| `tools/renombrar-tablas.ts` | 3 |
| `src/03-plugins/01-sistema/sis-voz/index.ts` | 2 |
| `src/03-plugins/01-sistema/sis-voz/schemas.ts` | 2 |
| `src/03-plugins/04-datos/dat-url/schemas.ts` | 2 |
| `src/03-plugins/common/auditoria.ts` | 2 |
| `src/03-plugins/common/servicios.ts` | 2 |
| `src/02-controllers/contratos/index.ts` | 1 |
| `src/03-plugins/01-sistema/sis-apps/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-cdn/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/cache.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/proveedores.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts` | 1 |

Detalle línea a línea: `deno task auditar -- --json`.

## exports-muertos — Exports que nadie importa (261)

| fichero | hallazgos |
|---|---:|
| `src/00-common/schemas.ts` | 21 |
| `src/03-plugins/common/schemas.ts` | 15 |
| `src/02-controllers/server/schemas.ts` | 14 |
| `src/03-plugins/01-sistema/sis-mcp/schemas.ts` | 13 |
| `src/03-plugins/03-comunicacion/com-canal-vps/server.ts` | 13 |
| `src/03-plugins/04-datos/dat-embeddings/schemas.ts` | 12 |
| `labs/megaretail/front/src/js/consts/schemas/ui.schemas.ts` | 8 |
| `src/03-plugins/02-identidad/id-identity/schemas.ts` | 8 |
| `labs/megaretail/api/src/domain/schemas.ts` | 7 |
| `src/03-plugins/01-sistema/sis-mcp/protocolo.ts` | 7 |
| `src/02-controllers/public-controllers/schemas.ts` | 6 |
| `src/03-plugins/02-identidad/id-permisos/rules.ts` | 6 |
| `src/02-controllers/server/migraciones.ts` | 5 |
| `src/03-plugins/01-sistema/sis-vistas/schemas.ts` | 5 |
| `src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts` | 5 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts` | 5 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts` | 5 |
| `src/03-plugins/common/almacen-disco.ts` | 5 |
| `labs/megaretail/front/src/js/base/componente.ts` | 4 |
| `labs/megaretail/front/src/js/consts/schemas/componentes.schemas.ts` | 4 |
| `src/02-controllers/server/hosts/azure.ts` | 4 |
| `src/03-plugins/02-identidad/id-permisos/schemas.ts` | 4 |
| `src/03-plugins/02-identidad/id-roles/schemas.ts` | 4 |
| `labs/megaretail/api/src/schemas.ts` | 3 |
| `labs/megaretail/api/src/security.ts` | 3 |
| `src/02-controllers/server/engines.ts` | 3 |
| `src/03-plugins/03-comunicacion/com-atencion/schemas.ts` | 3 |
| `labs/megaretail/api/src/domain/domain.ts` | 2 |
| `labs/megaretail/front/src/js/core/grid-model.ts` | 2 |
| `src/02-controllers/contratos/schemas.ts` | 2 |
| `src/02-controllers/server/d1.ts` | 2 |
| `src/02-controllers/server/sqlite.ts` | 2 |
| `src/03-plugins/01-sistema/sis-apps/server.ts` | 2 |
| `src/03-plugins/01-sistema/sis-websocket/schemas.ts` | 2 |
| `src/03-plugins/03-comunicacion/com-canal-vps/protocolo.ts` | 2 |
| `src/03-plugins/03-comunicacion/com-canal-vps/schemas.ts` | 2 |
| `src/03-plugins/04-datos/dat-archivos/server.ts` | 2 |
| `src/03-plugins/04-datos/dat-cdn/schemas.ts` | 2 |
| `src/03-plugins/04-datos/dat-cdn/server.ts` | 2 |
| `src/03-plugins/04-datos/dat-embeddings/cache.ts` | 2 |
| `src/03-plugins/04-datos/dat-embeddings/conexion.ts` | 2 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts` | 2 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/server.ts` | 2 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/proveedores.ts` | 2 |
| `src/03-plugins/common/r2.ts` | 2 |
| `labs/megaretail/api/src/flows.ts` | 1 |
| `labs/megaretail/api/src/front.ts` | 1 |
| `labs/megaretail/api/src/reports.ts` | 1 |
| `labs/megaretail/api/src/seed.ts` | 1 |
| `labs/megaretail/front/src/js/core/entidades.ts` | 1 |
| `labs/megaretail/front/src/js/core/form-model.ts` | 1 |
| `labs/megaretail/front/src/js/core/ui-config.ts` | 1 |
| `labs/megaretail/front/src/js/kit-tags.ts` | 1 |
| `src/02-controllers/server/capacidades.ts` | 1 |
| `src/02-controllers/server/controller.ts` | 1 |
| `src/02-controllers/server/doc.ts` | 1 |
| `src/02-controllers/server/pglite.ts` | 1 |
| `src/02-controllers/server/router.ts` | 1 |
| `src/02-controllers/server/routes.ts` | 1 |
| `src/02-controllers/server/sqlite-http.ts` | 1 |
| `src/03-plugins/01-sistema/sis-apps/schemas.ts` | 1 |
| `src/03-plugins/01-sistema/sis-mcp/entidades.ts` | 1 |
| `src/03-plugins/02-identidad/id-permisos/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal-vps/realtime.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal/schemas.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-mensajes/schemas.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-reacciones/schemas.ts` | 1 |
| `src/03-plugins/04-datos/dat-archivos/schemas.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/vectores.ts` | 1 |
| `src/03-plugins/04-datos/dat-url/server.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/server.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/vectores.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/schemas.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/server.ts` | 1 |
| `src/03-plugins/common/device.ts` | 1 |
| `src/03-plugins/common/jwt.ts` | 1 |
| `src/03-plugins/common/tablas.ts` | 1 |

Detalle línea a línea: `deno task auditar -- --json`.

## html-quemado — HTML quemado en `server.ts` (4)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/01-sistema/sis-vistas/server.ts` | 4 |

Detalle línea a línea: `deno task auditar -- --json`.

## nullable — Columnas con `nullable:` (deben usar `nonNullable: true`) (154)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/03-comunicacion/com-atencion/index.ts` | 35 |
| `src/03-plugins/04-datos/dat-embeddings/index.ts` | 24 |
| `src/03-plugins/03-comunicacion/com-notificaciones/index.ts` | 13 |
| `src/03-plugins/03-comunicacion/com-canal/index.ts` | 12 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts` | 12 |
| `src/03-plugins/03-comunicacion/com-canal-vps/index.ts` | 8 |
| `src/03-plugins/04-datos/dat-archivos/index.ts` | 8 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts` | 7 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/index.ts` | 6 |
| `src/03-plugins/01-sistema/sis-voz/index.ts` | 5 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/index.ts` | 5 |
| `src/03-plugins/01-sistema/sis-apps/index.ts` | 3 |
| `src/03-plugins/02-identidad/id-identity/index.ts` | 3 |
| `src/03-plugins/02-identidad/id-permisos/index.ts` | 3 |
| `src/03-plugins/04-datos/dat-rag/index.ts` | 3 |
| `src/03-plugins/04-datos/dat-url/index.ts` | 3 |
| `src/03-plugins/03-comunicacion/com-calificaciones/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-mensajes/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-reacciones/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts` | 1 |

Detalle línea a línea: `deno task auditar -- --json`.

## prefijo-der — Nombres con el prefijo `der_` (3)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/03-comunicacion/com-canal/index.ts` | 3 |

Detalle línea a línea: `deno task auditar -- --json`.

## snake-kebab — Singular/plural con `_` o `-` (34)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/03-comunicacion/com-atencion/index.ts` | 14 |
| `src/03-plugins/02-identidad/id-permisos/index.ts` | 8 |
| `src/03-plugins/02-identidad/id-roles/index.ts` | 4 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts` | 4 |
| `src/03-plugins/01-sistema/sis-apps/index.ts` | 2 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/index.ts` | 2 |

Detalle línea a línea: `deno task auditar -- --json`.

## unicidad-nombres — Singular/plural repetidos entre plugins (6)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/03-comunicacion/com-canal-vps/index.ts` | 6 |

Detalle línea a línea: `deno task auditar -- --json`.

## mcp-faltante — Plugins sin MCP (16)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/01-sistema/sis-vistas` | 1 |
| `src/03-plugins/01-sistema/sis-voz` | 1 |
| `src/03-plugins/01-sistema/sis-websocket` | 1 |
| `src/03-plugins/02-identidad/id-identity` | 1 |
| `src/03-plugins/02-identidad/id-permisos` | 1 |
| `src/03-plugins/02-identidad/id-roles` | 1 |
| `src/03-plugins/03-comunicacion/com-calificaciones` | 1 |
| `src/03-plugins/03-comunicacion/com-canal` | 1 |
| `src/03-plugins/03-comunicacion/com-canal-vps` | 1 |
| `src/03-plugins/03-comunicacion/com-notificaciones` | 1 |
| `src/03-plugins/03-comunicacion/com-reacciones` | 1 |
| `src/03-plugins/04-datos/dat-cdn` | 1 |
| `src/03-plugins/04-datos/dat-embeddings` | 1 |
| `src/03-plugins/04-datos/dat-url` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones` | 1 |

Detalle línea a línea: `deno task auditar -- --json`.

## constantes-fuera-de-schemas — Constantes exportadas fuera de `schemas.ts` (99)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/03-comunicacion/com-canal-vps/protocolo.ts` | 13 |
| `src/03-plugins/01-sistema/sis-mcp/protocolo.ts` | 9 |
| `src/03-plugins/01-sistema/sis-websocket/protocolo.ts` | 8 |
| `src/03-plugins/03-comunicacion/com-canal-vps/server.ts` | 4 |
| `src/03-plugins/01-sistema/sis-apps/index.ts` | 2 |
| `src/03-plugins/01-sistema/sis-mcp/index.ts` | 2 |
| `src/03-plugins/02-identidad/id-permisos/seed.ts` | 2 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/server.ts` | 2 |
| `src/03-plugins/01-sistema/sis-apps/mcp.ts` | 1 |
| `src/03-plugins/01-sistema/sis-apps/server.ts` | 1 |
| `src/03-plugins/01-sistema/sis-mcp/entidades.ts` | 1 |
| `src/03-plugins/01-sistema/sis-mcp/server.ts` | 1 |
| `src/03-plugins/01-sistema/sis-vistas/index.ts` | 1 |
| `src/03-plugins/01-sistema/sis-vistas/server.ts` | 1 |
| `src/03-plugins/01-sistema/sis-voz/index.ts` | 1 |
| `src/03-plugins/01-sistema/sis-voz/server.ts` | 1 |
| `src/03-plugins/02-identidad/id-identity/index.ts` | 1 |
| `src/03-plugins/02-identidad/id-identity/server.ts` | 1 |
| `src/03-plugins/02-identidad/id-permisos/index.ts` | 1 |
| `src/03-plugins/02-identidad/id-permisos/rules.ts` | 1 |
| `src/03-plugins/02-identidad/id-permisos/server.ts` | 1 |
| `src/03-plugins/02-identidad/id-roles/index.ts` | 1 |
| `src/03-plugins/02-identidad/id-roles/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-atencion/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-atencion/mcp.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-atencion/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-calificaciones/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-calificaciones/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal-vps/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-mensajes/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-mensajes/mcp.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-mensajes/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-notificaciones/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-notificaciones/server.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-reacciones/index.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-reacciones/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-archivos/index.ts` | 1 |
| `src/03-plugins/04-datos/dat-archivos/mcp.ts` | 1 |
| `src/03-plugins/04-datos/dat-archivos/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-cdn/index.ts` | 1 |
| `src/03-plugins/04-datos/dat-cdn/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/conexion.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/index.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/vectores.ts` | 1 |
| `src/03-plugins/04-datos/dat-rag/index.ts` | 1 |
| `src/03-plugins/04-datos/dat-rag/mcp.ts` | 1 |
| `src/03-plugins/04-datos/dat-rag/server.ts` | 1 |
| `src/03-plugins/04-datos/dat-url/index.ts` | 1 |
| `src/03-plugins/04-datos/dat-url/server.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/server.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/server.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/server.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/clasificacion.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/server.ts` | 1 |

Detalle línea a línea: `deno task auditar -- --json`.

## estructura-plugin — Estructura de la carpeta del plugin (31)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/01-sistema/sis-apps/mcp.ts` | 1 |
| `src/03-plugins/01-sistema/sis-mcp/entidades.ts` | 1 |
| `src/03-plugins/01-sistema/sis-mcp/protocolo.ts` | 1 |
| `src/03-plugins/01-sistema/sis-vistas/templates.ts` | 1 |
| `src/03-plugins/01-sistema/sis-websocket/protocolo.ts` | 1 |
| `src/03-plugins/02-identidad/id-permisos/rules.ts` | 1 |
| `src/03-plugins/02-identidad/id-permisos/seed.ts` | 1 |
| `src/03-plugins/02-identidad/id-roles/roles.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-atencion/mcp.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal-vps/almacen.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal-vps/protocolo.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-canal-vps/realtime.ts` | 1 |
| `src/03-plugins/03-comunicacion/com-mensajes/mcp.ts` | 1 |
| `src/03-plugins/04-datos/dat-archivos/mcp.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/cache.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/conexion.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/cruce.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/proveedores.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/purga.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/rules.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/usuarios.ts` | 1 |
| `src/03-plugins/04-datos/dat-embeddings/vectores.ts` | 1 |
| `src/03-plugins/04-datos/dat-rag/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/anonimos.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/triggers.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/vectores.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-reportes/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/clasificacion.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/ops-tks/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/mcp.ts` | 1 |
| `src/03-plugins/05-operacion-y-pagos/pag-pagos/proveedores.ts` | 1 |

Detalle línea a línea: `deno task auditar -- --json`.

