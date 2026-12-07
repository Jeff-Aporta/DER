---
title: Auditoría DER · línea base
Estado: vigente
Autor: Jeff Aporta
tags: [auditoria, detectores, der, linea-base]
aliases: [auditoria-der, linea-base]
---

# Auditoría DER · línea base

Generado por `deno task auditar` (detectores en `tools/auditar-der/`). Los detectores **informan**;
`undefined-opcional` y `exports-muertos` son además **BLOQUEANTES** (los vigilan
`tests/arch/undefined-opcional.test.ts` y `tests/arch/exports-muertos.test.ts`: si el detector encuentra algo, el gate se pone en rojo).

| detector | qué mira | hallazgos |
|---|---|---:|
| `undefined-opcional` | Props opcionales con `| undefined` · BLOQUEANTE | 0 |
| `exports-muertos` | Exports que nadie importa · BLOQUEANTE | 0 |
| `html-quemado` | HTML quemado en `server.ts` | 4 |
| `nullable` | Columnas con `nullable:` (deben usar `nonNullable: true`) | 154 |
| `prefijo-der` | Nombres con el prefijo `der_` | 3 |
| `snake-kebab` | Singular/plural con `_` o `-` | 34 |
| `unicidad-nombres` | Singular/plural repetidos entre plugins | 6 |
| `mcp-faltante` | Plugins sin MCP | 16 |
| `constantes-fuera-de-schemas` | Constantes exportadas fuera de `schemas.ts` | 89 |
| `estructura-plugin` | Estructura de la carpeta del plugin | 31 |
| **TOTAL** | | **337** |

## undefined-opcional — Props opcionales con `| undefined` (0)

Desde 7-dic-2026 este detector **bloquea**: lo vigila `tests/arch/undefined-opcional.test.ts`, que falla si
aparece un `?: Tipo | undefined`. El que lo arregla es el codemod
`deno task codemod:undefined -- --aplicar` (`tools/codemod-undefined-opcional.mjs`).

Sin hallazgos.

## exports-muertos — Exports que nadie importa (0)

Desde 7-dic-2026 este detector **bloquea**: lo vigila `tests/arch/exports-muertos.test.ts`, que falla si
queda un export que nadie importa. El que lo arregla es el codemod
`deno task codemod:exports -- --aplicar` (`tools/codemod-exports-muertos.mjs`).

La regla: un export está justificado si **alguien lo importa** (dentro de DER o en un repo consumidor del
árbol de repos). Si nadie lo importa pero se usa en su propio fichero → **pierde el `export`**; si no lo usa
nadie → **se borra**. Las excepciones son explícitas y auditables: `tools/auditar-der/api-publica.json` (API
documentada) y la regla de arquitectura (el `PluginDef` de cada plugin y su `ServerPluginDef` con `Obj.insert`).

Sin hallazgos.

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

## constantes-fuera-de-schemas — Constantes exportadas fuera de `schemas.ts` (89)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/03-comunicacion/com-canal-vps/protocolo.ts` | 11 |
| `src/03-plugins/01-sistema/sis-websocket/protocolo.ts` | 8 |
| `src/03-plugins/01-sistema/sis-mcp/protocolo.ts` | 7 |
| `src/03-plugins/01-sistema/sis-apps/index.ts` | 2 |
| `src/03-plugins/01-sistema/sis-mcp/index.ts` | 2 |
| `src/03-plugins/02-identidad/id-permisos/seed.ts` | 2 |
| `src/03-plugins/01-sistema/sis-apps/mcp.ts` | 1 |
| `src/03-plugins/01-sistema/sis-apps/server.ts` | 1 |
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
| `src/03-plugins/03-comunicacion/com-canal-vps/server.ts` | 1 |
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
| `src/03-plugins/05-operacion-y-pagos/ops-tks/server.ts` | 1 |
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

