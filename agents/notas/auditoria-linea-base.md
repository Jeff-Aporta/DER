---
title: Auditoría DER · línea base
Estado: vigente
Autor: Jeff Aporta
tags: [auditoria, detectores, der, linea-base]
aliases: [auditoria-der, linea-base]
---

# Auditoría DER · línea base

Generado por `deno task audit` (detectores en `tools/audit-der/`). Los detectores **informan**;
`undefined-opcional` y `exports-muertos` son además **BLOQUEANTES** (los vigilan
`tests/arch/code/optional-undefined.test.ts` y `tests/arch/code/dead-exports.test.ts`: si el detector encuentra algo, el gate se pone en rojo).

| detector | qué mira | hallazgos |
|---|---|---:|
| `undefined-opcional` | Props opcionales con `| undefined` · BLOQUEANTE | 0 |
| `exports-muertos` | Exports que nadie importa · BLOQUEANTE | 0 |
| `html-quemado` | HTML quemado en `server.ts` | 0 |
| `nullable` | Columnas con `nullable:` (deben usar `nonNullable: true`) | 6 |
| `prefijo-der` | Nombres con el prefijo `der_` | 0 |
| `snake-kebab` | Singular/plural con `_` o `-` | 2 |
| `unicidad-nombres` | Singular/plural repetidos entre plugins | 0 |
| `mcp-faltante` | Plugins sin MCP | 1 |
| `constantes-fuera-de-schemas` | Constantes exportadas fuera de `schemas.ts` | 45 |
| `estructura-plugin` | Estructura de la carpeta del plugin | 0 |
| **TOTAL** | | **54** |

## undefined-opcional — Props opcionales con `| undefined` (0)

Desde 7-dic-2026 este detector **bloquea**: lo vigila `tests/arch/code/optional-undefined.test.ts`, que falla si
aparece un `?: Tipo | undefined`. El que lo arregla es el codemod
`deno task codemod:undefined -- --aplicar` (`tools/codemod-optional-undefined.mjs`).

Sin hallazgos.

Desde el 15-dic-2026 la regla la hace cumplir además el COMPILADOR: `deno.json` lleva
`exactOptionalPropertyTypes` **activo** (el 7-dic se desactivó para poder pasar el type-check; la auditoría lo
marcó como un control debilitado). Con la bandera, una prop opcional (`campo?: Tipo`) no admite `undefined`
explícito: el código omite la prop cuando el valor puede faltar. Los schemas cuyo tipo se comparte con otro
módulo se anotan con `ZodOf<T>` (`src/00-common/schemas.ts`), que declara la salida real de Zod (`undefined` en
las props opcionales) sin reescribir el `T` del repo.

## exports-muertos — Exports que nadie importa (0)

Desde 7-dic-2026 este detector **bloquea**: lo vigila `tests/arch/code/dead-exports.test.ts`, que falla si
queda un export que nadie importa. El que lo arregla es el codemod
`deno task codemod:exports -- --aplicar` (`tools/codemod-dead-exports.mjs`).

La regla: un export está justificado si **alguien lo importa** (dentro de DER o en un repo consumidor del
árbol de repos). Si nadie lo importa pero se usa en su propio fichero → **pierde el `export`**; si no lo usa
nadie → **se borra**. Las excepciones son explícitas y auditables: `tools/audit-der/api-public.json` (API
documentada) y la regla de arquitectura (el `PluginDef` de cada plugin y su `ServerPluginDef` con `Obj.insert`).

Sin hallazgos.

## html-quemado — HTML quemado en `server.ts` (0)

Sin hallazgos.

## nullable — Columnas con `nullable:` (deben usar `nonNullable: true`) (6)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/05-operations-and-payments/ops-reportes/index.ts` | 6 |

Detalle línea a línea: `deno task audit -- --json`.

## prefijo-der — Nombres con el prefijo `der_` (0)

Sin hallazgos.

## snake-kebab — Singular/plural con `_` o `-` (2)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/05-operations-and-payments/ops-reportes/index.ts` | 2 |

Detalle línea a línea: `deno task audit -- --json`.

## unicidad-nombres — Singular/plural repetidos entre plugins (0)

Sin hallazgos.

## mcp-faltante — Plugins sin MCP (1)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/01-system/sis-websocket` | 1 |

Detalle línea a línea: `deno task audit -- --json`.

## constantes-fuera-de-schemas — Constantes exportadas fuera de `schemas.ts` (45)

| fichero | hallazgos |
|---|---:|
| `src/03-plugins/01-system/sis-apps/index.ts` | 1 |
| `src/03-plugins/01-system/sis-apps/server.ts` | 1 |
| `src/03-plugins/01-system/sis-mcp/index.ts` | 1 |
| `src/03-plugins/01-system/sis-mcp/server.ts` | 1 |
| `src/03-plugins/01-system/sis-views/index.ts` | 1 |
| `src/03-plugins/01-system/sis-views/server.ts` | 1 |
| `src/03-plugins/01-system/sis-voice/index.ts` | 1 |
| `src/03-plugins/01-system/sis-voice/server.ts` | 1 |
| `src/03-plugins/02-identity/id-identity/index.ts` | 1 |
| `src/03-plugins/02-identity/id-identity/server.ts` | 1 |
| `src/03-plugins/02-identity/id-permissions/index.ts` | 1 |
| `src/03-plugins/02-identity/id-permissions/server.ts` | 1 |
| `src/03-plugins/02-identity/id-roles/index.ts` | 1 |
| `src/03-plugins/02-identity/id-roles/server.ts` | 1 |
| `src/03-plugins/03-communication/com-attention/index.ts` | 1 |
| `src/03-plugins/03-communication/com-attention/server.ts` | 1 |
| `src/03-plugins/03-communication/com-ratings/index.ts` | 1 |
| `src/03-plugins/03-communication/com-ratings/server.ts` | 1 |
| `src/03-plugins/03-communication/com-messages/index.ts` | 1 |
| `src/03-plugins/03-communication/com-messages/server.ts` | 1 |
| `src/03-plugins/03-communication/com-notifications/index.ts` | 1 |
| `src/03-plugins/03-communication/com-notifications/fns/logic.ts` | 1 |
| `src/03-plugins/03-communication/com-notifications/server.ts` | 1 |
| `src/03-plugins/03-communication/com-reactions/index.ts` | 1 |
| `src/03-plugins/03-communication/com-reactions/server.ts` | 1 |
| `src/03-plugins/04-data/dat-files/index.ts` | 1 |
| `src/03-plugins/04-data/dat-files/server.ts` | 1 |
| `src/03-plugins/04-data/dat-cdn/index.ts` | 1 |
| `src/03-plugins/04-data/dat-cdn/server.ts` | 1 |
| `src/03-plugins/04-data/dat-cuturl/index.ts` | 1 |
| `src/03-plugins/04-data/dat-cuturl/server.ts` | 1 |
| `src/03-plugins/04-data/dat-embeddings/index.ts` | 1 |
| `src/03-plugins/04-data/dat-embeddings/server.ts` | 1 |
| `src/03-plugins/04-data/dat-rag/index.ts` | 1 |
| `src/03-plugins/04-data/dat-rag/server.ts` | 1 |
| `src/03-plugins/01-system/sis-errors/index.ts` | 1 |
| `src/03-plugins/01-system/sis-errors/server.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/ops-penalizaciones/server.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/ops-reportes/index.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/ops-reportes/server.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/ops-tks/index.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/ops-tks/server.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/pag-payments/index.ts` | 1 |
| `src/03-plugins/05-operations-and-payments/pag-payments/server.ts` | 1 |

Detalle línea a línea: `deno task audit -- --json`.

## estructura-plugin — Estructura de la carpeta del plugin (0)

Sin hallazgos.

