---
title: RAG (índice compartido)
tags: [plugin, dat-rag, der]
aliases: [dat-rag, rag, 250-RAG]
---

# RAG (índice compartido)

## Qué resuelve

El índice donde una app guarda los textos que su asistente debe recordar para contestar mejor.

Plugin transversal (`src/03-plugins/04-datos/dat-rag/`): el índice donde una app **deja** los textos que un asistente va a
**recuperar** para contestar (las preferencias de un cliente, sus interacciones, la ficha de un producto, las
preguntas frecuentes…).

Cada documento tiene:

| Pieza | Qué es |
|---|---|
| **tipo** | `familia.clase`: la familia es el **prefijo** (`usr.preferencia`, `usr.interaccion`, `cat.producto`…) |
| **clave** | la llave que da la app (una preferencia, un evento): con (tipo, clave) el documento es único |
| **texto** | el contenido: es el **contexto** que se devuelve al recuperar |
| **alcance** | `iusuario`, `iempresa`, `iapp`: de quién es (lo que no tiene alcance es compartido) |

Es TRANSVERSAL: no sabe de usuarios ni de catálogos. Lo particular de cada app son sus tipos y su alcance; lo que la
trilogía comparte es la **misma base**: si el CRM, el front y el agente montan el plugin sobre la misma base, lo que uno
aprende lo saben los otros.

## Cuándo usarlo

- Un asistente necesita recordar textos de la app (preferencias, interacciones, fichas, preguntas frecuentes) para contestar mejor.
- Quieres que cada documento tenga un tipo y una clave únicos para actualizarlo sin duplicarlo.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/04-datos/dat-rag/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { ragPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `rag.documento` | `dat_rag_documentos` | `rag/documento` · `rag/s/documentos` | no se publica por CRUD | Un documento del índice: su texto (el contexto que se recupera), su tipo con prefijo de familia (`usr.preferencia`, `cat.producto`) y su alcance. Indexar es idempotente por tipo y clave. |

## Columnas por entidad

### `dat_rag_documentos` (rag.documento)

Documentos indexados, uno por fila, con su texto, su tipo y su alcance por usuario, empresa y app.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `idrag` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Id del documento: lo genera el motor como número en base 36; viaja por la URL y lo usa el motor de embeddings. |
| `tipo` | varchar(60) |  | no | — | — | Tipo del documento con prefijo de familia (`familia.clase`); sirve para filtrar por tipo exacto o por familia. |
| `clave` | varchar(200) |  | no | — | — | Clave del documento dentro de su tipo; junto con el tipo identifica el documento al reindexarlo. |
| `titulo` | varchar(200) |  | sí | — | — | Título opcional del documento; también se busca por texto. |
| `texto` | text |  | no | — | — | Texto del documento: el contexto que se devuelve al buscar. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario al que pertenece el documento, si el alcance es de usuario. |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa a la que pertenece el documento, si el alcance es de empresa. |
| `iapp` | varchar(40) |  | sí | — | — | App a la que pertenece el documento, si el alcance es de app. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se indexó el documento. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/rag/documento` | `indexar` | sesión | `POST rag/documento`: indexa un documento o lo actualiza si ya hay uno con el mismo tipo y clave. |
| POST | `/rag/s/buscar` | `buscar` | sesión | `POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto, por texto y por significado si hay motor de embeddings. |
| GET | `/rag/s/documentos` | `listar` | sesión | `GET rag/s/documentos`: los documentos del consumidor, filtrables por tipo y alcance. |
| DELETE | `/rag/documento/{id}` | `olvidar` | sesión | `DELETE rag/documento/{id}`: olvida un documento para que ya no se recupere. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `limite` | número | `10` |

| Campo | Qué es |
|---|---|
| `limite` | cuántos documentos trae la búsqueda por defecto (por defecto 10) |

El motor de embeddings (el que vectoriza y busca por significado) **no se configura aquí**: se inyecta en
`services.embeddings` (el plugin `dat-embeddings`). Sin él, el índice funciona igual, pero la búsqueda es literal.

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `rag.documento` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 4: `POST /rag/documento`, `POST /rag/s/buscar`, `GET /rag/s/documentos`, `DELETE /rag/documento/{id}` | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-er diagram-style=paradigm color=viewer
{
  "erDiagram": {
    "direction": "LR",
    "ratio": 1.6,
    "entities": [
      {
        "id": "rag.documento",
        "name": "rag/documento",
        "attributes": [
          {
            "name": "idrag",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Id del documento: lo genera el motor como número en base 36; viaja por la URL y lo usa el motor de embeddings."
          },
          {
            "name": "tipo",
            "type": "varchar(60)",
            "description": "Tipo del documento con prefijo de familia (`familia.clase`); sirve para filtrar por tipo exacto o por familia."
          },
          {
            "name": "clave",
            "type": "varchar(200)",
            "description": "Clave del documento dentro de su tipo; junto con el tipo identifica el documento al reindexarlo."
          },
          {
            "name": "titulo",
            "type": "varchar(200)",
            "description": "Título opcional del documento; también se busca por texto."
          },
          {
            "name": "texto",
            "type": "text",
            "description": "Texto del documento: el contexto que se devuelve al buscar."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario al que pertenece el documento, si el alcance es de usuario."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa a la que pertenece el documento, si el alcance es de empresa."
          },
          {
            "name": "iapp",
            "type": "varchar(40)",
            "description": "App a la que pertenece el documento, si el alcance es de app."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se indexó el documento."
          }
        ],
        "description": "Documentos indexados, uno por fila, con su texto, su tipo y su alcance por usuario, empresa y app.",
        "group": "g_rag-indice-compartido_datos"
      }
    ],
    "relations": [],
    "title": "RAG (índice compartido) · DER",
    "groups": [
      {
        "id": "g_rag-indice-compartido",
        "name": "RAG (índice compartido) · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_rag-indice-compartido_datos",
        "name": "datos",
        "hue": 190,
        "parent": "g_rag-indice-compartido",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/dat-rag.svg) · [PNG](../999-Adjuntos/er/dat-rag.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "RAG (índice compartido) · Componentes",
    "layout": {
      "mode": "pack",
      "minGap": 72,
      "rowGap": 160,
      "colGutter": 120,
      "pkgCorridor": 360,
      "lanePitch": 32,
      "allowDiagonal": false
    },
    "packages": [
      {
        "id": "pkg-apps",
        "name": "Aplicaciones",
        "stereotype": "consumidores",
        "x": 40,
        "y": 80,
        "w": 240,
        "h": 200,
        "icon": "mdi:monitor-cellphone"
      },
      {
        "id": "pkg-api",
        "name": "RAG (índice compartido)",
        "stereotype": "DER · datos",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 230,
        "icon": "mdi:api"
      },
      {
        "id": "pkg-db",
        "name": "Base de datos",
        "stereotype": "SQL",
        "x": 900,
        "y": 80,
        "w": 240,
        "h": 160,
        "prohibido": true,
        "icon": "mdi:database"
      }
    ],
    "components": [
      {
        "id": "app",
        "name": "App consumidora",
        "stereotype": "createClient",
        "package": "pkg-apps",
        "x": 60,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "db",
        "name": "SQL",
        "stereotype": "tablas",
        "package": "pkg-db",
        "x": 920,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "POST /rag/documento",
          "POST /rag/s/buscar",
          "GET /rag/s/documentos",
          "DELETE /rag/documento/{id}"
        ],
        "itemDescriptions": {
          "POST /rag/documento": "`POST rag/documento`: indexa un documento o lo actualiza si ya hay uno con el mismo tipo y clave.",
          "POST /rag/s/buscar": "`POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto, por texto y por significado si hay motor de embeddings.",
          "GET /rag/s/documentos": "`GET rag/s/documentos`: los documentos del consumidor, filtrables por tipo y alcance.",
          "DELETE /rag/documento/{id}": "`DELETE rag/documento/{id}`: olvida un documento para que ya no se recupere."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-sin",
        "label": "HTTP"
      }
    ]
  }
}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### indexar · `POST /rag/documento`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "indexar (POST /rag/documento)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "indexar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (RAG (índice compartido))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "RAG (índice compartido)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "RAG (índice compartido)",
              "stereotype": "DER · datos",
              "items": [
                "POST /rag/documento"
              ]
            },
            "description": "`POST rag/documento`: indexa un documento o lo actualiza si ya hay uno con el mismo tipo y clave."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · RAG (índice compartido)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta indexar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "RAG (índice compartido)",
            "kind": "class",
            "class": {
              "name": "RagIndiceCompartidoController",
              "stereotype": "ServerController",
              "methods": [
                "indexar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /rag/documento"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /rag/documento"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "indexar (POST /rag/documento)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · RAG (índice compartido)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /rag/documento",
        "kind": "sync",
        "description": "`POST rag/documento`: indexa un documento o lo actualiza si ya hay uno con el mismo tipo y clave."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta indexar()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### buscar · `POST /rag/s/buscar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "buscar (POST /rag/s/buscar)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "buscar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (RAG (índice compartido))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "RAG (índice compartido)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "RAG (índice compartido)",
              "stereotype": "DER · datos",
              "items": [
                "POST /rag/s/buscar"
              ]
            },
            "description": "`POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto, por texto y por significado si hay motor de embeddings."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · RAG (índice compartido)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta buscar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "RAG (índice compartido)",
            "kind": "class",
            "class": {
              "name": "RagIndiceCompartidoController",
              "stereotype": "ServerController",
              "methods": [
                "buscar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /rag/s/buscar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /rag/s/buscar"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "buscar (POST /rag/s/buscar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · RAG (índice compartido)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /rag/s/buscar",
        "kind": "sync",
        "description": "`POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto, por texto y por significado si hay motor de embeddings."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta buscar()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### listar · `GET /rag/s/documentos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "listar (GET /rag/s/documentos)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "listar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (RAG (índice compartido))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "RAG (índice compartido)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "RAG (índice compartido)",
              "stereotype": "DER · datos",
              "items": [
                "GET /rag/s/documentos"
              ]
            },
            "description": "`GET rag/s/documentos`: los documentos del consumidor, filtrables por tipo y alcance."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · RAG (índice compartido)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta listar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "RAG (índice compartido)",
            "kind": "class",
            "class": {
              "name": "RagIndiceCompartidoController",
              "stereotype": "ServerController",
              "methods": [
                "listar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /rag/s/documentos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /rag/s/documentos"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "listar (GET /rag/s/documentos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · RAG (índice compartido)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /rag/s/documentos",
        "kind": "sync",
        "description": "`GET rag/s/documentos`: los documentos del consumidor, filtrables por tipo y alcance."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta listar()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### olvidar · `DELETE /rag/documento/{id}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "olvidar (DELETE /rag/documento/{id})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "olvidar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (RAG (índice compartido))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "RAG (índice compartido)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "RAG (índice compartido)",
              "stereotype": "DER · datos",
              "items": [
                "DELETE /rag/documento/{id}"
              ]
            },
            "description": "`DELETE rag/documento/{id}`: olvida un documento para que ya no se recupere."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · RAG (índice compartido)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta olvidar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "RAG (índice compartido)",
            "kind": "class",
            "class": {
              "name": "RagIndiceCompartidoController",
              "stereotype": "ServerController",
              "methods": [
                "olvidar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP DELETE /rag/documento/{id}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "DELETE /rag/documento/{id}"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "olvidar (DELETE /rag/documento/{id})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · RAG (índice compartido)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "DELETE /rag/documento/{id}",
        "kind": "sync",
        "description": "`DELETE rag/documento/{id}`: olvida un documento para que ya no se recupere."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta olvidar()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ragServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

const rag = createServer(ragServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [rag] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { ragPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

const rag = createClient(ragPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ragServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";
import { embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const emb = createServer(embeddingsServer, { db: dbEmbeddings, cfg: { ruta: "datos/embeddings.sqlite", modelos: { bge: { id: "@cf/baai/bge-m3", dims: 1024, proveedor: "ai" } } }, services: { ai: workersAi(env.AI) } });
const rag = createServer(ragServer, {
  db,                                   // la base COMPARTIDA de la trilogía
  cfg: { limite: 10 },
  services: { embeddings: emb, contexto },   // `embeddings` es opcional (sin él, la búsqueda es literal)
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [emb, rag] });
await router.seed();
```

Cliente:

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { ragPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

const rag = createClient(ragPlugin, { baseUrl: "/api", headers: auth.headers });
await rag.indexar({ tipo: "usr.preferencia", clave: "idioma", texto: "Prefiere que le hablen en español", iusuario: "ana" });
const { resultados } = await rag.buscar({ q: "como le gusta que le hablen", tipos: ["usr"] });
```

### La tabla

| Tabla | Columnas |
|---|---|
| `dat_rag_documentos` | `idrag` (pk, **texto en base 36**), `tipo` (`familia.clase`), `clave`, `titulo`, `texto`, `iusuario`, `iempresa`, `iapp`, `fhcre` |

### Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/rag/documento` | indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave) |
| POST | `/rag/s/buscar` | los documentos que responden a la pregunta, con su texto |
| GET | `/rag/s/documentos?tipo=&iusuario=&iempresa=&iapp=` | los documentos del consumidor |
| DELETE | `/rag/documento/{id}` | olvida un documento (lo saca del índice y del motor de embeddings) |

### El id del documento

`idrag` es una pk **en base 36** (la bandera `b36`): la columna es de TEXTO y el **motor** genera el id (un contador
entero por entidad) guardando `n.toString(36)`:

| Documento | 1 | 2 | … | 9 | 10 | … | 35 | 36 |
|---|---|---|---|---|---|---|---|---|
| `idrag` | `1` | `2` | … | `9` | `a` | … | `z` | `10` |

- El cliente **no manda el id**: al indexar, el motor lo genera y lo devuelve en la respuesta.
- El id es **texto**, no un número: es el que viaja por la URL (`DELETE rag/documento/{id}`) y el que indexa el motor de
  embeddings (la columna `id` de `dat_embeddings_cache` es de texto). Un id que no sea base 36 (`/^[0-9a-z]+$/i`) se
  rechaza con **400**.
- El **orden** (y los filtros de rango) usan la **secuencia numérica** del motor, no el texto: `"10"` va después de `"9"`.
- Migrar una base con la pk numérica antigua (`idrag` entero) la deja en texto: los ids pasan de `17` a `h`.

### Reglas

- **Indexar es idempotente** por (tipo, clave): volver a indexar el mismo documento lo **actualiza**, no lo duplica.
- El **tipo** se escribe `familia.clase`: un tipo sin familia se rechaza (400). El filtro `tipos: ["usr"]` trae **toda
  la familia**; `tipos: ["usr.preferencia"]` trae sólo ese tipo.
- La búsqueda devuelve el **texto** del documento (el contexto), no sólo una referencia: primero lo que contiene la
  consulta y después lo que se parece (si hay motor de embeddings).
- El **alcance** aísla por dimensión: lo del usuario (o lo compartido), lo de la empresa y lo de la app. Un documento
  de otro usuario no sale nunca.
- Sin motor de embeddings la búsqueda es **literal**: el título o el texto tienen que contener la consulta.
- Olvidar un documento lo saca del índice y del motor de embeddings.
- **No es lo mismo que el perfil de usuario del plugin `dat-embeddings`**: aquel guarda el VECTOR del usuario (para
  comparar usuarios entre sí); el `rag` guarda el TEXTO (la preferencia, la interacción) para devolverlo como contexto.

### Pruebas

`tests/plugins/04-datos/rag.test.ts`: la idempotencia por (tipo, clave), el prefijo de familia (y el rechazo de un tipo sin
familia), que la búsqueda devuelve el texto, el aislamiento por alcance, la búsqueda por significado con motor, el id
en base 36 (y el rechazo de un id que no lo es) y la eliminación de un documento.

### Frontera con la app

El plugin no sabe **qué** es un documento: sus tipos (`usr.preferencia`, `cat.producto`…), sus textos y su alcance son
de la app. Lo que sí es de DER: el tipo con prefijo, la idempotencia, la búsqueda con contexto y el aislamiento por
alcance.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `250-RAG`.

## Código

La carpeta del plugin es `src/03-plugins/04-datos/dat-rag/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
