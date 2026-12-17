---
title: Voz
tags: [plugin, sis-voice, der]
aliases: [sis-voice, voz, 160-Voz]
---

# Voz

## Qué resuelve

La voz con la que habla cada app: qué motor, qué voz y con qué tono convierte el texto en audio.

## Cuándo usarlo

- Cada app debe tener su voz: qué motor, qué voz y con qué tono se convierte el texto en audio.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-system/sis-voice/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { voicePlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-voice/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `voz.app` | `sis_voz_app` | `voz/app` · `voz/s/apps` | completo | La voz de una app: con qué motor, voz y perfil habla, y si está activa. |

## Columnas por entidad

### `sis_voz_app` (voz.app)

Tabla de voces por app: una fila por app con su configuración de síntesis.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iapp` | varchar(60) | PK | no | — | — | App a la que pertenece esta voz. |
| `motor` | varchar(20) |  | no | — | — | Motor que sintetiza la voz; lo implementa el consumidor. |
| `voz` | varchar(60) |  | no | — | — | Clave de la voz dentro del catálogo del motor. |
| `perfil` | varchar(20) |  | no | — | — | Perfil de generación: `rapido` (respuestas en vivo, sin tono) o `video` (texto con tono). |
| `idioma` | varchar(10) |  | no | — | — | Idioma de referencia (por ejemplo `es`) que el motor puede usar para elegir voz. |
| `tono` | varchar(40) |  | sí | — | — | Dirección actoral opcional, como suave, alegre o serio. |
| `activa` | bool |  | no | — | — | Si la voz está activa; en false la app responde solo por texto. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `voz.app` | `/voz/s/apps` | `/voz/app/{iapp}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/voz/s/config` | `config` | sesión | Devuelve la voz de la app indicada en `iapp`, o la de por defecto si no tiene la suya. |
| POST | `/voz/s/config` | `guardarConfig` | sesión | Cambia la voz de una app (motor, voz, perfil, idioma, tono y si está activa). |
| POST | `/voz/s/sintetizar` | `sintetizar` | sesión | Sintetiza el texto con la voz de la app y devuelve el audio binario (OGG/Opus). |
| GET | `/voz/s/voces` | `voces` | sesión | Lista las voces que tiene el motor, para el selector del panel de administración. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `porDefecto` | objeto | — |
| `vidaDias` | número | `30` |
| `guardar` | sí/no | `true` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `voz.app` | sí | sí | todas | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 4: `GET /voz/s/config`, `POST /voz/s/config`, `POST /voz/s/sintetizar`, `GET /voz/s/voces` | una sesión válida |
| sesión y permiso | 6: `GET /voz/app/{iapp}`, `POST /voz/app`, `PUT /voz/app/{iapp}`, `DELETE /voz/app/{iapp}`, `GET /voz/s/apps`, `GET /voz/s/apps?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "voz.app",
        "name": "voz/app",
        "attributes": [
          {
            "name": "iapp",
            "type": "varchar(60)",
            "key": "PK",
            "description": "App a la que pertenece esta voz."
          },
          {
            "name": "motor",
            "type": "varchar(20)",
            "description": "Motor que sintetiza la voz; lo implementa el consumidor."
          },
          {
            "name": "voz",
            "type": "varchar(60)",
            "description": "Clave de la voz dentro del catálogo del motor."
          },
          {
            "name": "perfil",
            "type": "varchar(20)",
            "description": "Perfil de generación: `rapido` (respuestas en vivo, sin tono) o `video` (texto con tono)."
          },
          {
            "name": "idioma",
            "type": "varchar(10)",
            "description": "Idioma de referencia (por ejemplo `es`) que el motor puede usar para elegir voz."
          },
          {
            "name": "tono",
            "type": "varchar(40)",
            "description": "Dirección actoral opcional, como suave, alegre o serio."
          },
          {
            "name": "activa",
            "type": "bool",
            "description": "Si la voz está activa; en false la app responde solo por texto."
          }
        ],
        "description": "Tabla de voces por app: una fila por app con su configuración de síntesis.",
        "group": "g_voz_sistema"
      }
    ],
    "relations": [],
    "title": "Voz · DER",
    "groups": [
      {
        "id": "g_voz",
        "name": "Voz · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_voz_sistema",
        "name": "sistema",
        "hue": 190,
        "parent": "g_voz",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/sis-voice.svg) · [PNG](../999-Adjuntos/er/sis-voice.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Voz · Componentes",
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
        "name": "Voz",
        "stereotype": "DER · sistema",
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
        "id": "grp-voz-app",
        "name": "voz/s/apps",
        "stereotype": "sis_voz_app",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /voz/app/{iapp}",
          "POST /voz/app",
          "PUT /voz/app/{iapp}",
          "DELETE /voz/app/{iapp}",
          "GET /voz/s/apps",
          "GET /voz/s/apps?q=\u003cQuerySpec>"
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
          "GET /voz/s/config",
          "POST /voz/s/config",
          "POST /voz/s/sintetizar",
          "GET /voz/s/voces"
        ],
        "itemDescriptions": {
          "GET /voz/s/config": "Devuelve la voz de la app indicada en `iapp`, o la de por defecto si no tiene la suya.",
          "POST /voz/s/config": "Cambia la voz de una app (motor, voz, perfil, idioma, tono y si está activa).",
          "POST /voz/s/sintetizar": "Sintetiza el texto con la voz de la app y devuelve el audio binario (OGG/Opus).",
          "GET /voz/s/voces": "Lista las voces que tiene el motor, para el selector del panel de administración."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-voz-app",
        "label": "HTTP"
      },
      {
        "from": "grp-voz-app",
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

### post · `POST /voz/app`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /voz/app)",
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
            "label": "ClientController(voz/s/apps)",
            "kind": "class",
            "class": {
              "name": "VozSAppsClient",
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
            "label": "Propios (Voz)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Voz",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "voz/s/apps",
              "stereotype": "DER · sistema",
              "items": [
                "POST /voz/app"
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
        "label": "DER · ServerController(voz/s/apps)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de voz/app (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en sis_voz_app",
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
            "label": "ServerController(voz/s/apps)",
            "kind": "class",
            "class": {
              "name": "VozSAppsController",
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
            "id": "voz-sistema",
            "label": "Voz · sistema"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "sis_voz_app",
            "kind": "tableder",
            "group": "voz-sistema",
            "table": {
              "name": "sis_voz_app",
              "attributes": [
                {
                  "name": "iapp",
                  "type": "varchar(60)",
                  "key": "PK",
                  "description": "App a la que pertenece esta voz."
                },
                {
                  "name": "motor",
                  "type": "varchar(20)",
                  "description": "Motor que sintetiza la voz; lo implementa el consumidor."
                },
                {
                  "name": "voz",
                  "type": "varchar(60)",
                  "description": "Clave de la voz dentro del catálogo del motor."
                },
                {
                  "name": "perfil",
                  "type": "varchar(20)",
                  "description": "Perfil de generación: `rapido` (respuestas en vivo, sin tono) o `video` (texto con tono)."
                },
                {
                  "name": "idioma",
                  "type": "varchar(10)",
                  "description": "Idioma de referencia (por ejemplo `es`) que el motor puede usar para elegir voz."
                },
                {
                  "name": "tono",
                  "type": "varchar(40)",
                  "description": "Dirección actoral opcional, como suave, alegre o serio."
                },
                {
                  "name": "activa",
                  "type": "bool",
                  "description": "Si la voz está activa; en false la app responde solo por texto."
                }
              ]
            },
            "description": "Tabla de voces por app: una fila por app con su configuración de síntesis."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /voz/app"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /voz/app"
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
    "title": "post (POST /voz/app)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(voz/s/apps)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(voz/s/apps)",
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
        "label": "POST /voz/app",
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
        "label": "Valida el cuerpo con el molde Zod de voz/app (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "P",
        "label": "INSERT · Inserta en sis_voz_app",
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

### list · `GET /voz/s/apps`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /voz/s/apps)",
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
            "label": "ClientController(voz/s/apps)",
            "kind": "class",
            "class": {
              "name": "VozSAppsClient",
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
            "label": "Propios (Voz)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Voz",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "voz/s/apps",
              "stereotype": "DER · sistema",
              "items": [
                "GET /voz/s/apps"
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
        "label": "DER · ServerController(voz/s/apps)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en sis_voz_app",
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
            "label": "ServerController(voz/s/apps)",
            "kind": "class",
            "class": {
              "name": "VozSAppsController",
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
            "id": "voz-sistema",
            "label": "Voz · sistema"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "sis_voz_app",
            "kind": "tableder",
            "group": "voz-sistema",
            "table": {
              "name": "sis_voz_app",
              "attributes": [
                {
                  "name": "iapp",
                  "type": "varchar(60)",
                  "key": "PK",
                  "description": "App a la que pertenece esta voz."
                },
                {
                  "name": "motor",
                  "type": "varchar(20)",
                  "description": "Motor que sintetiza la voz; lo implementa el consumidor."
                },
                {
                  "name": "voz",
                  "type": "varchar(60)",
                  "description": "Clave de la voz dentro del catálogo del motor."
                },
                {
                  "name": "perfil",
                  "type": "varchar(20)",
                  "description": "Perfil de generación: `rapido` (respuestas en vivo, sin tono) o `video` (texto con tono)."
                },
                {
                  "name": "idioma",
                  "type": "varchar(10)",
                  "description": "Idioma de referencia (por ejemplo `es`) que el motor puede usar para elegir voz."
                },
                {
                  "name": "tono",
                  "type": "varchar(40)",
                  "description": "Dirección actoral opcional, como suave, alegre o serio."
                },
                {
                  "name": "activa",
                  "type": "bool",
                  "description": "Si la voz está activa; en false la app responde solo por texto."
                }
              ]
            },
            "description": "Tabla de voces por app: una fila por app con su configuración de síntesis."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /voz/s/apps"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /voz/s/apps"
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
    "title": "list (GET /voz/s/apps)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(voz/s/apps)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(voz/s/apps)",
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
        "label": "GET /voz/s/apps",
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
        "label": "SELECT · Lee en sis_voz_app",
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

### config · `GET /voz/s/config`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "config (GET /voz/s/config)",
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
                "config()"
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
            "label": "Propios (Voz)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Voz",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Voz",
              "stereotype": "DER · sistema",
              "items": [
                "GET /voz/s/config"
              ]
            },
            "description": "Devuelve la voz de la app indicada en `iapp`, o la de por defecto si no tiene la suya."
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
        "label": "DER · Voz",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta config()",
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
            "label": "Voz",
            "kind": "class",
            "class": {
              "name": "VozController",
              "stereotype": "ServerController",
              "methods": [
                "config()"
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
        "label": "HTTP GET /voz/s/config"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /voz/s/config"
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
    "title": "config (GET /voz/s/config)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Voz",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /voz/s/config",
        "kind": "sync",
        "description": "Devuelve la voz de la app indicada en `iapp`, o la de por defecto si no tiene la suya."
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
        "label": "Ejecuta config()",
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

### guardarConfig · `POST /voz/s/config`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "guardarConfig (POST /voz/s/config)",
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
                "guardarConfig()"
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
            "label": "Propios (Voz)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Voz",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Voz",
              "stereotype": "DER · sistema",
              "items": [
                "POST /voz/s/config"
              ]
            },
            "description": "Cambia la voz de una app (motor, voz, perfil, idioma, tono y si está activa)."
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
        "label": "DER · Voz",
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
            "label": "Ejecuta guardarConfig()",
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
            "label": "Voz",
            "kind": "class",
            "class": {
              "name": "VozController",
              "stereotype": "ServerController",
              "methods": [
                "guardarConfig()"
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
        "label": "HTTP POST /voz/s/config"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /voz/s/config"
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
    "title": "guardarConfig (POST /voz/s/config)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Voz",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /voz/s/config",
        "kind": "sync",
        "description": "Cambia la voz de una app (motor, voz, perfil, idioma, tono y si está activa)."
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
        "label": "Ejecuta guardarConfig()",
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

### sintetizar · `POST /voz/s/sintetizar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "sintetizar (POST /voz/s/sintetizar)",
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
                "sintetizar()"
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
            "label": "Propios (Voz)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Voz",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Voz",
              "stereotype": "DER · sistema",
              "items": [
                "POST /voz/s/sintetizar"
              ]
            },
            "description": "Sintetiza el texto con la voz de la app y devuelve el audio binario (OGG/Opus)."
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
        "label": "DER · Voz",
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
            "label": "Ejecuta sintetizar()",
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
            "label": "Voz",
            "kind": "class",
            "class": {
              "name": "VozController",
              "stereotype": "ServerController",
              "methods": [
                "sintetizar()"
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
        "label": "HTTP POST /voz/s/sintetizar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /voz/s/sintetizar"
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
    "title": "sintetizar (POST /voz/s/sintetizar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Voz",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /voz/s/sintetizar",
        "kind": "sync",
        "description": "Sintetiza el texto con la voz de la app y devuelve el audio binario (OGG/Opus)."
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
        "label": "Ejecuta sintetizar()",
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

### voces · `GET /voz/s/voces`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "voces (GET /voz/s/voces)",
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
                "voces()"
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
            "label": "Propios (Voz)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Voz",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Voz",
              "stereotype": "DER · sistema",
              "items": [
                "GET /voz/s/voces"
              ]
            },
            "description": "Lista las voces que tiene el motor, para el selector del panel de administración."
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
        "label": "DER · Voz",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta voces()",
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
            "label": "Voz",
            "kind": "class",
            "class": {
              "name": "VozController",
              "stereotype": "ServerController",
              "methods": [
                "voces()"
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
        "label": "HTTP GET /voz/s/voces"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /voz/s/voces"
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
    "title": "voces (GET /voz/s/voces)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Voz",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /voz/s/voces",
        "kind": "sync",
        "description": "Lista las voces que tiene el motor, para el selector del panel de administración."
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
        "label": "Ejecuta voces()",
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
import { voiceServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-voice/index.ts";

const voz = createServer(voiceServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [voz] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { voicePlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-voice/index.ts";

const voz = createClient(voicePlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Por que es un transversal

La voz es **parte de la configuracion de la app**, no un parametro de cada mensaje. Por eso:

- se cambia en cualquier momento (panel de administracion) y **todos los bots** (WhatsApp, Telegram…) usan la misma;
- el motor de sintesis lo pone el consumidor: DER no conoce ningun TTS;
- el audio guardado caduca a los 30 dias (`vidaDias`) para poder escucharlo después.

### La tabla

`sis_voz_app` (iapp, motor, voz, perfil, idioma, tono, activa)

| columna | que es |
|---|---|
| `iapp` | que app habla asi (por ejemplo `chat-assistant`) |
| `motor` | el motor de sintesis (lo implementa el consumidor; DER no quema ninguno) |
| `voz` | la clave de la voz (`aiden`, `serena`) |
| `perfil` | `rapido` (en vivo, sin tono) o `video` (con tono) |
| `idioma`, `tono` | pistas para el motor |
| `activa` | con `false` la app responde solo por texto |

### El contrato del motor

```ts
type MotorVoz = {
  sintetizar(p: { texto: string; voz: string; perfil: "rapido" | "video"; idioma: string; tono?: string }): Promise<Uint8Array>;
  voces?(): Promise<{ clave: string; nombre: string; genero?: string }[]>;
};
```

El consumidor tambien puede dar `guardar`: el audio se guarda con su origen (`origin` + `idorigin`) para poder escucharlo.

### Los verbos

```ts
await voz.configDe("chat-assistant");
await voz.configurar("chat-assistant", { voz: "serena", perfil: "rapido" });
const a = await voz.sintetizar({ texto: "Listo", iapp: "chat-assistant" });
```

### Rutas

- `GET /api/voz/s/config?iapp=`
- `POST /api/voz/s/config`
- `GET /api/voz/s/voces`
- `POST /api/voz/s/sintetizar` (devuelve el audio binario)

### Lo que no hace

La transcripción (de voz a texto) no es de este plugin: la hace la app con su propio motor y guarda el texto donde le sirva. Si no hay motor, el texto queda pendiente; nunca se inventa.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `160-Voz`.

## Código

La carpeta del plugin es `src/03-plugins/01-system/sis-voice/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
