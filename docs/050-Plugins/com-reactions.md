---
title: Reacciones
tags: [plugin, com-reactions, der]
aliases: [com-reactions, reacciones, 090-Calificaciones-y-reacciones]
---

# Reacciones

## Qué resuelve

Reacciones con emoji sobre cualquier registro (un mensaje, un producto, una publicación).

Dos plugins hermanos, con el mismo DER: toda entidad puede ser calificada o reaccionar. Son la base de las métricas
de calidad (promedios, reacciones más y menos usadas) y de los "likes" sin inventar un modelo nuevo.

## Cuándo usarlo

- Quieres reacciones con emoji (los «likes») sobre cualquier registro.
- Necesitas medir qué reacciones se usan más y menos.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-communication/com-reactions/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { reaccionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `reacciones.reaccion` | `com_reacciones` | `reaccion` · `reacciones` | completo | Reacción de un usuario sobre una entidad referenciada, de un tipo del catálogo de la app; una persona puede dejar una o varias según la configuración. |

## Columnas por entidad

### `com_reacciones` (reacciones.reaccion)

Una fila por usuario, entidad y tipo de reacción (PK espacio, referencia, usuario y reacción); de ahí salen los conteos y los votantes.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `tdespacio` | varchar(60) | PK | no | — | — | Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK. |
| `iref` | varchar(120) | PK | no | — | — | Identificador de la entidad referenciada dentro de su tipo de contexto. |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que reaccionó; es el de la sesión. |
| `reaccion` | varchar(64) | PK | no | — | — | Tipo de reacción: el código del catálogo de la app o el propio emoji. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `reacciones.reaccion` | `/reacciones` | `/reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/reacciones/reaccionar` | `reaccionar` | pública | Conmuta la reacción de la sesión sobre la entidad: si ya la tenía la quita, si no la pone (y con una sola permitida reemplaza la anterior). |
| POST | `/reacciones/cambiar` | `cambiar` | pública | Deja la reacción de la sesión sobre la entidad exactamente en el tipo que se pide, sin conmutar. |
| POST | `/reacciones/quitar` | `quitar` | pública | Retira la reacción de la sesión sobre la entidad: la de un tipo concreto o todas si no se indica. |
| GET | `/reacciones/resumen` | `resumen` | pública | Devuelve el resumen de reacciones de varias entidades de un mismo espacio, con las de la sesión en `mias`. |
| GET | `/reacciones/votantes` | `votantes` | pública | Lista paginada de quién reaccionó a una entidad, opcionalmente filtrada por tipo de reacción. |
| GET | `/reacciones/catalogo` | `catalogo` | pública | Devuelve los tipos de reacción de la app y cuántas reacciones admite cada persona. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `catalogo` | mapa | `{}` |
| `maxPorUsuario` | número | `1` |
| `permitirCodigoLibre` | sí/no | `true` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `reacciones.reaccion` | sí | sí | todas | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 6: `POST /reacciones/reaccionar`, `POST /reacciones/cambiar`, `POST /reacciones/quitar`, `GET /reacciones/resumen`, `GET /reacciones/votantes`, `GET /reacciones/catalogo` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 6: `GET /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}`, `POST /reaccion`, `PUT /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}`, `DELETE /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}`, `GET /reacciones`, `GET /reacciones?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "reacciones.reaccion",
        "name": "reaccion",
        "attributes": [
          {
            "name": "tdespacio",
            "type": "varchar(60)",
            "key": "PK",
            "description": "Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK."
          },
          {
            "name": "iref",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Identificador de la entidad referenciada dentro de su tipo de contexto."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Usuario que reaccionó; es el de la sesión."
          },
          {
            "name": "reaccion",
            "type": "varchar(64)",
            "key": "PK",
            "description": "Tipo de reacción: el código del catálogo de la app o el propio emoji."
          }
        ],
        "description": "Una fila por usuario, entidad y tipo de reacción (PK espacio, referencia, usuario y reacción); de ahí salen los conteos y los votantes.",
        "group": "g_reacciones_comunicacion"
      }
    ],
    "relations": [],
    "title": "Reacciones · DER",
    "groups": [
      {
        "id": "g_reacciones",
        "name": "Reacciones · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_reacciones_comunicacion",
        "name": "comunicación",
        "hue": 190,
        "parent": "g_reacciones",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/com-reactions.svg) · [PNG](../999-Adjuntos/er/com-reactions.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Reacciones · Componentes",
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
        "name": "Reacciones",
        "stereotype": "DER · comunicación",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 340,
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
        "id": "grp-reacciones-reaccion",
        "name": "reacciones",
        "stereotype": "com_reacciones",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}",
          "POST /reaccion",
          "PUT /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}",
          "DELETE /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}",
          "GET /reacciones",
          "GET /reacciones?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 230,
        "w": 420,
        "h": 90,
        "items": [
          "POST /reacciones/reaccionar",
          "POST /reacciones/cambiar",
          "POST /reacciones/quitar",
          "GET /reacciones/resumen",
          "GET /reacciones/votantes",
          "GET /reacciones/catalogo"
        ],
        "itemDescriptions": {
          "POST /reacciones/reaccionar": "Conmuta la reacción de la sesión sobre la entidad: si ya la tenía la quita, si no la pone (y con una sola permitida reemplaza la anterior).",
          "POST /reacciones/cambiar": "Deja la reacción de la sesión sobre la entidad exactamente en el tipo que se pide, sin conmutar.",
          "POST /reacciones/quitar": "Retira la reacción de la sesión sobre la entidad: la de un tipo concreto o todas si no se indica.",
          "GET /reacciones/resumen": "Devuelve el resumen de reacciones de varias entidades de un mismo espacio, con las de la sesión en `mias`.",
          "GET /reacciones/votantes": "Lista paginada de quién reaccionó a una entidad, opcionalmente filtrada por tipo de reacción.",
          "GET /reacciones/catalogo": "Devuelve los tipos de reacción de la app y cuántas reacciones admite cada persona."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-reacciones-reaccion",
        "label": "HTTP"
      },
      {
        "from": "grp-reacciones-reaccion",
        "to": "db",
        "label": "SQL"
      },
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

### post · `POST /reaccion`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /reaccion)",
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
            "label": "ClientController(reacciones)",
            "kind": "class",
            "class": {
              "name": "ReaccionesClient",
              "stereotype": "ClientController",
              "methods": [
                "post()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /reaccion"
              ]
            }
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
        "label": "DER · ServerController(reacciones)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de reaccion (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en com_reacciones",
            "icon": "mdi:database-outline"
          },
          {
            "id": "ok",
            "label": "201 con el registro creado",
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
            "label": "ServerController(reacciones)",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "post()"
              ]
            }
          },
          {
            "id": "ctl-C",
            "label": "post()",
            "shape": "bridge",
            "of": "ctl",
            "op": "C"
          }
        ]
      },
      {
        "id": "P",
        "label": "SQL",
        "tipo": "tablas",
        "groups": [
          {
            "id": "reacciones-comunicacion",
            "label": "Reacciones · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_reacciones",
            "kind": "tableder",
            "group": "reacciones-comunicacion",
            "table": {
              "name": "com_reacciones",
              "attributes": [
                {
                  "name": "tdespacio",
                  "type": "varchar(60)",
                  "key": "PK",
                  "description": "Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK."
                },
                {
                  "name": "iref",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Identificador de la entidad referenciada dentro de su tipo de contexto."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Usuario que reaccionó; es el de la sesión."
                },
                {
                  "name": "reaccion",
                  "type": "varchar(64)",
                  "key": "PK",
                  "description": "Tipo de reacción: el código del catálogo de la app o el propio emoji."
                }
              ]
            },
            "description": "Una fila por usuario, entidad y tipo de reacción (PK espacio, referencia, usuario y reacción); de ahí salen los conteos y los votantes."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /reaccion"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /reaccion"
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
      },
      {
        "from": "ctl-C",
        "to": "tabla",
        "kind": "dashed"
      },
      {
        "from": "acc",
        "to": "ctl-C",
        "kind": "dashed",
        "label": "INSERT"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "post (POST /reaccion)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(reacciones)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(reacciones)",
        "icon": "mdi:server",
        "kind": "participant"
      },
      {
        "id": "P",
        "label": "SQL",
        "icon": "mdi:database",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /reaccion",
        "kind": "sync"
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
        "label": "Valida el cuerpo con el molde Zod de reaccion (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "P",
        "label": "INSERT · Inserta en com_reacciones",
        "kind": "sync"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "201 con el registro creado",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### list · `GET /reacciones`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /reacciones)",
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
            "label": "ClientController(reacciones)",
            "kind": "class",
            "class": {
              "name": "ReaccionesClient",
              "stereotype": "ClientController",
              "methods": [
                "list()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /reacciones"
              ]
            }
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
        "label": "DER · ServerController(reacciones)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en com_reacciones",
            "icon": "mdi:database-outline"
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
            "label": "ServerController(reacciones)",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "list()"
              ]
            }
          },
          {
            "id": "ctl-R",
            "label": "list()",
            "shape": "bridge",
            "of": "ctl",
            "op": "R"
          }
        ]
      },
      {
        "id": "P",
        "label": "SQL",
        "tipo": "tablas",
        "groups": [
          {
            "id": "reacciones-comunicacion",
            "label": "Reacciones · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_reacciones",
            "kind": "tableder",
            "group": "reacciones-comunicacion",
            "table": {
              "name": "com_reacciones",
              "attributes": [
                {
                  "name": "tdespacio",
                  "type": "varchar(60)",
                  "key": "PK",
                  "description": "Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK."
                },
                {
                  "name": "iref",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Identificador de la entidad referenciada dentro de su tipo de contexto."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Usuario que reaccionó; es el de la sesión."
                },
                {
                  "name": "reaccion",
                  "type": "varchar(64)",
                  "key": "PK",
                  "description": "Tipo de reacción: el código del catálogo de la app o el propio emoji."
                }
              ]
            },
            "description": "Una fila por usuario, entidad y tipo de reacción (PK espacio, referencia, usuario y reacción); de ahí salen los conteos y los votantes."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /reacciones"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /reacciones"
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
      },
      {
        "from": "ctl-R",
        "to": "tabla",
        "kind": "dashed"
      },
      {
        "from": "acc",
        "to": "ctl-R",
        "kind": "dashed",
        "label": "SELECT"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "list (GET /reacciones)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(reacciones)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(reacciones)",
        "icon": "mdi:server",
        "kind": "participant"
      },
      {
        "id": "P",
        "label": "SQL",
        "icon": "mdi:database",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /reacciones",
        "kind": "sync"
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
        "to": "P",
        "label": "SELECT · Lee en com_reacciones",
        "kind": "sync"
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

### reaccionar · `POST /reacciones/reaccionar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "reaccionar (POST /reacciones/reaccionar)",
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
                "reaccionar()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /reacciones/reaccionar"
              ]
            },
            "description": "Conmuta la reacción de la sesión sobre la entidad: si ya la tenía la quita, si no la pone (y con una sola permitida reemplaza la anterior)."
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
        "label": "DER · Reacciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta reaccionar()",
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
            "label": "Reacciones",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "reaccionar()"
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
        "label": "HTTP POST /reacciones/reaccionar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /reacciones/reaccionar"
      },
      {
        "from": "ctl",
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
    "title": "reaccionar (POST /reacciones/reaccionar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Reacciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /reacciones/reaccionar",
        "kind": "sync",
        "description": "Conmuta la reacción de la sesión sobre la entidad: si ya la tenía la quita, si no la pone (y con una sola permitida reemplaza la anterior)."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta reaccionar()",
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

### cambiar · `POST /reacciones/cambiar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "cambiar (POST /reacciones/cambiar)",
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
                "cambiar()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /reacciones/cambiar"
              ]
            },
            "description": "Deja la reacción de la sesión sobre la entidad exactamente en el tipo que se pide, sin conmutar."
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
        "label": "DER · Reacciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta cambiar()",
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
            "label": "Reacciones",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "cambiar()"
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
        "label": "HTTP POST /reacciones/cambiar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /reacciones/cambiar"
      },
      {
        "from": "ctl",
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
    "title": "cambiar (POST /reacciones/cambiar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Reacciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /reacciones/cambiar",
        "kind": "sync",
        "description": "Deja la reacción de la sesión sobre la entidad exactamente en el tipo que se pide, sin conmutar."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta cambiar()",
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

### quitar · `POST /reacciones/quitar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "quitar (POST /reacciones/quitar)",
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
                "quitar()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /reacciones/quitar"
              ]
            },
            "description": "Retira la reacción de la sesión sobre la entidad: la de un tipo concreto o todas si no se indica."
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
        "label": "DER · Reacciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta quitar()",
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
            "label": "Reacciones",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "quitar()"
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
        "label": "HTTP POST /reacciones/quitar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /reacciones/quitar"
      },
      {
        "from": "ctl",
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
    "title": "quitar (POST /reacciones/quitar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Reacciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /reacciones/quitar",
        "kind": "sync",
        "description": "Retira la reacción de la sesión sobre la entidad: la de un tipo concreto o todas si no se indica."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta quitar()",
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

### resumen · `GET /reacciones/resumen`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "resumen (GET /reacciones/resumen)",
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
                "resumen()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /reacciones/resumen"
              ]
            },
            "description": "Devuelve el resumen de reacciones de varias entidades de un mismo espacio, con las de la sesión en `mias`."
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
        "label": "DER · Reacciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta resumen()",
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
            "label": "Reacciones",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "resumen()"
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
        "label": "HTTP GET /reacciones/resumen"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /reacciones/resumen"
      },
      {
        "from": "ctl",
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
    "title": "resumen (GET /reacciones/resumen)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Reacciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /reacciones/resumen",
        "kind": "sync",
        "description": "Devuelve el resumen de reacciones de varias entidades de un mismo espacio, con las de la sesión en `mias`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta resumen()",
        "kind": "self"
      },
      {
        "id": "m3",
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

### votantes · `GET /reacciones/votantes`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "votantes (GET /reacciones/votantes)",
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
                "votantes()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /reacciones/votantes"
              ]
            },
            "description": "Lista paginada de quién reaccionó a una entidad, opcionalmente filtrada por tipo de reacción."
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
        "label": "DER · Reacciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta votantes()",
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
            "label": "Reacciones",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "votantes()"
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
        "label": "HTTP GET /reacciones/votantes"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /reacciones/votantes"
      },
      {
        "from": "ctl",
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
    "title": "votantes (GET /reacciones/votantes)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Reacciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /reacciones/votantes",
        "kind": "sync",
        "description": "Lista paginada de quién reaccionó a una entidad, opcionalmente filtrada por tipo de reacción."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta votantes()",
        "kind": "self"
      },
      {
        "id": "m3",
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

### catalogo · `GET /reacciones/catalogo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "catalogo (GET /reacciones/catalogo)",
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
                "catalogo()"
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
            "label": "Propios (Reacciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Reacciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Reacciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /reacciones/catalogo"
              ]
            },
            "description": "Devuelve los tipos de reacción de la app y cuántas reacciones admite cada persona."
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
        "label": "DER · Reacciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta catalogo()",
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
            "label": "Reacciones",
            "kind": "class",
            "class": {
              "name": "ReaccionesController",
              "stereotype": "ServerController",
              "methods": [
                "catalogo()"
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
        "label": "HTTP GET /reacciones/catalogo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /reacciones/catalogo"
      },
      {
        "from": "ctl",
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
    "title": "catalogo (GET /reacciones/catalogo)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Reacciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /reacciones/catalogo",
        "kind": "sync",
        "description": "Devuelve los tipos de reacción de la app y cuántas reacciones admite cada persona."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta catalogo()",
        "kind": "self"
      },
      {
        "id": "m3",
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
import { reaccionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/index.ts";

const reacciones = createServer(reaccionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [reacciones] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { reaccionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/index.ts";

const reacciones = createClient(reaccionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidad `calificaciones` (tabla `com_calificaciones`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad calificada |
| `iusuario` | string 120 (pk) | quién calibre |
| `valor` | int | de -10 (lo peor) a 10 (lo mejor); 0 es neutro |

- Con -10 y 10 se cubren el dislike y el like; 0 es "no calificado".
- Quien califica es la sesión: el `iusuario` de la fila es el de la sesión.
- **No hay borrado**: una calificación se cambia (hasta 0, que es neutro) pero nunca se elimina (`DELETE` responde 400).
- Fuera de rango: 400 con el detalle.

### Entidad `reacciones` (tabla `com_reacciones`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad |
| `iusuario` | string 120 (pk) | quién reaccionó |
| `reaccion` | string 64 (pk) | el TIPO de reacción (el código del catálogo) |

- El modelo es el de una red social (Facebook/Teams): la reacción es un **tipo del catálogo** de la app (su código y su
  emoji), y la PK incluye el tipo: una persona puede dejar **una o varias** según lo que diga la configuración.
- Quien reacciona es la sesión: el `iusuario` de la fila es el de la sesión.
- **Conmutar**: `POST reacciones/reaccionar` con el mismo tipo lo quita; con otro, lo pone (y si la app admite una sola,
  cambia la que hubiera). `POST reacciones/cambiar` deja exactamente el tipo que se pide.
- A diferencia de la calificación, la reacción se puede retirar (`POST reacciones/quitar`: la de un tipo o todas).
- Sin catálogo (o con `permitirCodigoLibre`), el código es el propio emoji: lo que había antes sigue valiendo.

#### Configuración (por app)

```ts
const reacciones = createServer(reaccionesServer, {
  db,
  cfg: {
    maxPorUsuario: 1, // el defecto: una reacción por persona (Facebook)
    permitirCodigoLibre: true, // si la app no tiene catálogo, vale cualquier código
    catalogo: {
      app1: {
        maxPorUsuario: 3, // esta app admite tres (Teams)
        tipos: [
          { codigo: "like", emoji: "👍", nombre: "Me gusta", orden: 0 },
          { codigo: "celebrar", emoji: "🎉", nombre: "Celebrar", orden: 1 },
        ],
      },
    },
  },
});
```

- `GET reacciones/catalogo?iapp=` → los tipos de la app y cuántas reacciones admite cada persona (el picker del front).
- La app activa sale de `services.contexto`, de la cabecera `X-App` o de la sesión.

#### Conteos y votantes

- `GET reacciones/resumen?tdespacio=&irefs=a,b` → `{ [iref]: { total, porTipo: { like: 3 }, mias: [...] } }`: el total, los
  conteos por tipo y las reacciones de la sesión. Las entidades sin reacciones también vienen.
- `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=` → quién reaccionó y con qué (no es anónimo).

#### Evento hacia las notificaciones

La reacción avisa al consumidor con `services.alReaccionar(evento)`: `{ tipo, tdespacio, iref, iusuario, reaccion, emoji,
anterior, iapp }`. El consumidor lo cablea a su campana (`com-notifications`):

```ts
const reacciones = createServer(reaccionesServer, {
  db,
  cfg: { catalogo: CATALOGO },
  services: { alReaccionar: (e) => notif.notificar({ destinatarios: [dueñoDe(e.tdespacio, e.iref)], titulo: "Reacción", tipo: "reaccion" }) },
});
```

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST calificaciones/calificar` | sesión | califica o recalifica la entidad de la sesión |
| CRUD `calificaciones` | sesión | completo (el `iusuario` lo pone la sesión) |
| `POST reacciones/reaccionar` | sesión | conmuta la reacción de la sesión (la misma la quita) |
| `POST reacciones/cambiar` | sesión | la reacción de la sesión es exactamente la que se pide |
| `POST reacciones/quitar` | sesión | retira la reacción de la sesión (la de un tipo o todas) |
| `GET reacciones/resumen` | sesión | el total, los conteos por tipo y las reacciones de la sesión |
| `GET reacciones/votantes` | sesión | quién reaccionó (paginado) |
| `GET reacciones/catalogo` | — | los tipos de la app y cuántas reacciones admite cada persona |
| CRUD `reacciones` | sesión | completo |

### Montar

```ts
const calificaciones = createServer(calificacionesServer, { db, cfg: {} });
const reacciones = createServer(reaccionesServer, { db, cfg: { catalogo: { app1: { tipos: [{ codigo: "like", emoji: "👍" }] } } } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [calificaciones, reacciones] });
await router.seed();
```

La reacción migra sola la tabla que venía del modelo viejo (una reacción por persona): la recrea con la PK nueva (tipo
incluido) y copia las filas.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `090-Calificaciones-y-reacciones`.

## Código

La carpeta del plugin es `src/03-plugins/03-communication/com-reactions/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
