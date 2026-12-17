---
title: Calificaciones
tags: [plugin, com-calificaciones, der]
aliases: [com-calificaciones, calificaciones]
---

# Calificaciones

## Qué resuelve

Calificar cualquier registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.

## Cuándo usarlo

- Quieres puntuar un registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.
- Necesitas promedios de calidad sin inventar un modelo nuevo.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-comunicacion/com-calificaciones/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { calificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `calificaciones.calificacion` | `com_calificaciones` | `calificacion` · `calificaciones` | completo | Calificación de un usuario sobre una entidad referenciada, un entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro. |

## Columnas por entidad

### `com_calificaciones` (calificaciones.calificacion)

Una fila por usuario y entidad calificada (PK espacio, referencia y usuario); no admite borrado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `tdespacio` | varchar(60) | PK | no | — | — | Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK. |
| `iref` | varchar(120) | PK | no | — | — | Identificador de la entidad referenciada dentro de su tipo de contexto. |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que emite el voto; es el de la sesión. |
| `valor` | int |  | no | — | — | Calificación entera de -10 (lo peor) a 10 (lo mejor); 0 es neutro y equivale a no calificado. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `calificaciones.calificacion` | `/calificaciones` | `/calificacion/{tdespacio}/{iref}/{iusuario}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/calificaciones/calificar` | `calificar` | pública | Califica o recalifica la entidad indicada con la sesión como autora; fuera de rango responde 400. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

Este plugin no declara claves de configuración que se lean de su esquema.

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `calificaciones.calificacion` | sí | sí | todas | `prePost` · `prePut` |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 1: `POST /calificaciones/calificar` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 6: `GET /calificacion/{tdespacio}/{iref}/{iusuario}`, `POST /calificacion`, `PUT /calificacion/{tdespacio}/{iref}/{iusuario}`, `DELETE /calificacion/{tdespacio}/{iref}/{iusuario}`, `GET /calificaciones`, `GET /calificaciones?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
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
        "id": "calificaciones.calificacion",
        "name": "calificacion",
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
            "description": "Usuario que emite el voto; es el de la sesión."
          },
          {
            "name": "valor",
            "type": "int",
            "description": "Calificación entera de -10 (lo peor) a 10 (lo mejor); 0 es neutro y equivale a no calificado."
          }
        ],
        "description": "Una fila por usuario y entidad calificada (PK espacio, referencia y usuario); no admite borrado.",
        "group": "g_calificaciones_comunicacion"
      }
    ],
    "relations": [],
    "title": "Calificaciones · DER",
    "groups": [
      {
        "id": "g_calificaciones",
        "name": "Calificaciones · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_calificaciones_comunicacion",
        "name": "comunicación",
        "hue": 190,
        "parent": "g_calificaciones",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/com-calificaciones.svg) · [PNG](../999-Adjuntos/er/com-calificaciones.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Calificaciones · Componentes",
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
        "name": "Calificaciones",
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
        "id": "grp-calificaciones-calificacion",
        "name": "calificaciones",
        "stereotype": "com_calificaciones",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /calificacion/{tdespacio}/{iref}/{iusuario}",
          "POST /calificacion",
          "PUT /calificacion/{tdespacio}/{iref}/{iusuario}",
          "DELETE /calificacion/{tdespacio}/{iref}/{iusuario}",
          "GET /calificaciones",
          "GET /calificaciones?q=\u003cQuerySpec>"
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
          "POST /calificaciones/calificar"
        ],
        "itemDescriptions": {
          "POST /calificaciones/calificar": "Califica o recalifica la entidad indicada con la sesión como autora; fuera de rango responde 400."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-calificaciones-calificacion",
        "label": "HTTP"
      },
      {
        "from": "grp-calificaciones-calificacion",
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

### post · `POST /calificacion`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /calificacion)",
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
            "label": "ClientController(calificaciones)",
            "kind": "class",
            "class": {
              "name": "CalificacionesClient",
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
            "label": "Propios (Calificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Calificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "calificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /calificacion"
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
        "label": "DER · ServerController(calificaciones)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de calificacion (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "h-prepost",
            "label": "Verificación prePost (texto = 400)",
            "icon": "mdi:filter-check-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en com_calificaciones",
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
            "label": "ServerController(calificaciones)",
            "kind": "class",
            "class": {
              "name": "CalificacionesController",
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
            "id": "calificaciones-comunicacion",
            "label": "Calificaciones · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_calificaciones",
            "kind": "tableder",
            "group": "calificaciones-comunicacion",
            "table": {
              "name": "com_calificaciones",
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
                  "description": "Usuario que emite el voto; es el de la sesión."
                },
                {
                  "name": "valor",
                  "type": "int",
                  "description": "Calificación entera de -10 (lo peor) a 10 (lo mejor); 0 es neutro y equivale a no calificado."
                }
              ]
            },
            "description": "Una fila por usuario y entidad calificada (PK espacio, referencia y usuario); no admite borrado."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /calificacion"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /calificacion"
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
        "to": "h-prepost"
      },
      {
        "from": "h-prepost",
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
    "title": "post (POST /calificacion)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(calificaciones)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(calificaciones)",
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
        "label": "POST /calificacion",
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
        "label": "Valida el cuerpo con el molde Zod de calificacion (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Verificación prePost (texto = 400)",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "P",
        "label": "INSERT · Inserta en com_calificaciones",
        "kind": "sync"
      },
      {
        "id": "m6",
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

### list · `GET /calificaciones`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /calificaciones)",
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
            "label": "ClientController(calificaciones)",
            "kind": "class",
            "class": {
              "name": "CalificacionesClient",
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
            "label": "Propios (Calificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Calificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "calificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /calificaciones"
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
        "label": "DER · ServerController(calificaciones)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en com_calificaciones",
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
            "label": "ServerController(calificaciones)",
            "kind": "class",
            "class": {
              "name": "CalificacionesController",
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
            "id": "calificaciones-comunicacion",
            "label": "Calificaciones · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_calificaciones",
            "kind": "tableder",
            "group": "calificaciones-comunicacion",
            "table": {
              "name": "com_calificaciones",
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
                  "description": "Usuario que emite el voto; es el de la sesión."
                },
                {
                  "name": "valor",
                  "type": "int",
                  "description": "Calificación entera de -10 (lo peor) a 10 (lo mejor); 0 es neutro y equivale a no calificado."
                }
              ]
            },
            "description": "Una fila por usuario y entidad calificada (PK espacio, referencia y usuario); no admite borrado."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /calificaciones"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /calificaciones"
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
    "title": "list (GET /calificaciones)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(calificaciones)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(calificaciones)",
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
        "label": "GET /calificaciones",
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
        "label": "SELECT · Lee en com_calificaciones",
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

### calificar · `POST /calificaciones/calificar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "calificar (POST /calificaciones/calificar)",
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
                "calificar()"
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
            "label": "Propios (Calificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Calificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Calificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /calificaciones/calificar"
              ]
            },
            "description": "Califica o recalifica la entidad indicada con la sesión como autora; fuera de rango responde 400."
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
        "label": "DER · Calificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta calificar()",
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
            "label": "Calificaciones",
            "kind": "class",
            "class": {
              "name": "CalificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "calificar()"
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
        "label": "HTTP POST /calificaciones/calificar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /calificaciones/calificar"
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
    "title": "calificar (POST /calificaciones/calificar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Calificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /calificaciones/calificar",
        "kind": "sync",
        "description": "Califica o recalifica la entidad indicada con la sesión como autora; fuera de rango responde 400."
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
        "label": "Ejecuta calificar()",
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
import { calificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";

const calificaciones = createServer(calificacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [calificaciones] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { calificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";

const calificaciones = createClient(calificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Cómo funciona

- Cada usuario tiene **una** calificación por registro: si vuelve a calificar, cambia su valor (0 es neutro). No se borra.
- El registro calificado se identifica por su espacio (`tdespacio`, por ejemplo `tks`) y su id (`iref`), así que cualquier tabla, presente o futura, puede recibir calificaciones sin migrar nada.

```ts
await calificaciones.calificar({ tdespacio: "tks", iref: "42", valor: 8 });
```

Comparte el modelo con [[com-reacciones|las reacciones]]; juntos son la base de las métricas de calidad.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/03-comunicacion/com-calificaciones/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
