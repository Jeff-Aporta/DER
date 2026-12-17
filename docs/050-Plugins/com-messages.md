---
title: Mensajes
tags: [plugin, com-messages, der]
aliases: [com-messages, mensajes, 080-Mensajes]
---

# Mensajes

## Qué resuelve

El hilo de conversación que cualquier registro puede tener: comentarios, mensajes privados o reseñas, con respuestas anidadas.

El sistema de conversación transversal: comentarios, mensajes privados, reseñas o el detalle de un tiquete usan el mismo
DER. Solo cambian el componente y las reglas del controlador; el modelo es uno.

## Cuándo usarlo

- Un registro necesita su hilo de conversación: comentarios, mensajes privados, reseñas o el detalle de un tiquete.
- Necesitas respuestas anidadas con un solo modelo para todos esos casos.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-communication/com-messages/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { messagesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `mensajes.mensaje` | `com_mensajes` | `mensaje` · `mensajes` | completo | Mensaje de un hilo sobre una entidad referenciada; el índice ordena el árbol y el contenido guarda el historial de versiones. |
| `mensajes.adjunto` | `com_adjuntos` | `adjunto` · `adjuntos` | completo | Ficha de un archivo adjunto ya subido al almacén (R2), con su nombre, tipo, tamaño y ubicación. |

## Columnas por entidad

### `com_mensajes` (mensajes.mensaje)

Una fila por mensaje (PK espacio, referencia e índice del hilo), sin FK: el sistema mantiene la coherencia.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `tdespacio` | varchar(60) | PK | no | — | — | Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK. |
| `iref` | varchar(120) | PK | no | — | — | Identificador de la entidad referenciada dentro de su tipo de contexto. |
| `imensaje` | varchar(300) | PK | no | — | — | Índice del mensaje en el hilo (`0`, `1`, `10.0`, `10.0.1`…); el padre de `10.0` es `10`. |
| `jcontenido` | json |  | sí | — | — | Historial de versiones del contenido del mensaje; la última es la vigente. |
| `indexcita` | varchar(300) |  | sí | — | — | Índice del mensaje que este cita, si responde citando otro del mismo hilo. |
| `bactivo` | bool |  | sí | `true` | — | Si el mensaje está activo (visible); verdadero por defecto. |
| `iusuario` | varchar(120) |  | sí | — | — | Autor del mensaje; por defecto el de la sesión, aunque quien publica puede fijarlo. |

### `com_adjuntos` (mensajes.adjunto)

Fichas de adjuntos: los datos del archivo guardado, no el archivo en sí.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iadjunto` | varchar(64) | PK | no | — | — | Identificador único del adjunto. |
| `nombre` | varchar(300) |  | no | — | — | Nombre del archivo adjunto. |
| `mime` | varchar(120) |  | sí | — | — | Tipo MIME del archivo adjunto. |
| `bytes` | int |  | sí | — | — | Tamaño del archivo adjunto en bytes. |
| `clave` | varchar(400) |  | sí | — | — | Clave del objeto en el almacén (R2) donde está el archivo. |
| `url` | varchar(1000) |  | sí | — | — | Dirección desde la que se puede descargar el archivo. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se registró la ficha del adjunto. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario que registró el adjunto. |
| `jmeta` | json |  | sí | — | — | Metadatos libres del adjunto en JSON. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `mensajes.mensaje` | `/mensajes` | `/mensaje/{tdespacio}/{iref}/{imensaje}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |
| `mensajes.adjunto` | `/adjuntos` | `/adjunto/{iadjunto}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/mensajes/publicar` | `publicar` | pública | Publica un mensaje y calcula el índice siguiente del hilo; `iusuario` y `fhcre` son opcionales y, si faltan, el autor es la sesión y la fecha es la de ahora. |
| PUT | `/mensaje/{tdespacio}/{iref}/{imensaje}/editar` | `editar` | pública | Agrega una versión nueva al mensaje conservando las anteriores; `fhcre` fija la fecha de esa versión. |
| GET | `/mensajes/raices` | `raices` | pública | Lista paginada del primer nivel del hilo de una entidad, con el conteo de respuestas de cada mensaje. |
| GET | `/mensajes/respuestas` | `respuestas` | pública | Lista paginada de las respuestas directas de un mensaje padre. |
| GET | `/mensajes/hilo` | `hilo` | pública | Devuelve el hilo completo de una entidad en árbol, con el primer nivel y sus respuestas. |
| POST | `/adjuntos/registrar` | `registrarAdjunto` | pública | Registra la ficha de un adjunto ya subido al almacén (R2) y devuelve su identificador. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

Este plugin no declara claves de configuración que se lean de su esquema.

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `mensajes.mensaje` | sí | sí | todas | `prePost` · `prePut` |
| `mensajes.adjunto` | sí | sí | todas | `prePost` |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 6: `POST /mensajes/publicar`, `PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar`, `GET /mensajes/raices`, `GET /mensajes/respuestas`, `GET /mensajes/hilo`, `POST /adjuntos/registrar` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 12: `GET /mensaje/{tdespacio}/{iref}/{imensaje}`, `POST /mensaje`, `PUT /mensaje/{tdespacio}/{iref}/{imensaje}`, `DELETE /mensaje/{tdespacio}/{iref}/{imensaje}`, `GET /mensajes`, `GET /mensajes?q=<QuerySpec>`, … | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "mensajes.mensaje",
        "name": "mensaje",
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
            "name": "imensaje",
            "type": "varchar(300)",
            "key": "PK",
            "description": "Índice del mensaje en el hilo (`0`, `1`, `10.0`, `10.0.1`…); el padre de `10.0` es `10`."
          },
          {
            "name": "jcontenido",
            "type": "json",
            "description": "Historial de versiones del contenido del mensaje; la última es la vigente."
          },
          {
            "name": "indexcita",
            "type": "varchar(300)",
            "description": "Índice del mensaje que este cita, si responde citando otro del mismo hilo."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Si el mensaje está activo (visible); verdadero por defecto."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Autor del mensaje; por defecto el de la sesión, aunque quien publica puede fijarlo."
          }
        ],
        "description": "Una fila por mensaje (PK espacio, referencia e índice del hilo), sin FK: el sistema mantiene la coherencia.",
        "group": "g_mensajes_comunicacion"
      },
      {
        "id": "mensajes.adjunto",
        "name": "adjunto",
        "attributes": [
          {
            "name": "iadjunto",
            "type": "varchar(64)",
            "key": "PK",
            "description": "Identificador único del adjunto."
          },
          {
            "name": "nombre",
            "type": "varchar(300)",
            "description": "Nombre del archivo adjunto."
          },
          {
            "name": "mime",
            "type": "varchar(120)",
            "description": "Tipo MIME del archivo adjunto."
          },
          {
            "name": "bytes",
            "type": "int",
            "description": "Tamaño del archivo adjunto en bytes."
          },
          {
            "name": "clave",
            "type": "varchar(400)",
            "description": "Clave del objeto en el almacén (R2) donde está el archivo."
          },
          {
            "name": "url",
            "type": "varchar(1000)",
            "description": "Dirección desde la que se puede descargar el archivo."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se registró la ficha del adjunto."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario que registró el adjunto."
          },
          {
            "name": "jmeta",
            "type": "json",
            "description": "Metadatos libres del adjunto en JSON."
          }
        ],
        "description": "Fichas de adjuntos: los datos del archivo guardado, no el archivo en sí.",
        "group": "g_mensajes_comunicacion"
      }
    ],
    "relations": [],
    "title": "Mensajes · DER",
    "groups": [
      {
        "id": "g_mensajes",
        "name": "Mensajes · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_mensajes_comunicacion",
        "name": "comunicación",
        "hue": 190,
        "parent": "g_mensajes",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_mensajes_comunicacion_hilo",
        "name": "Hilo de mensajes",
        "hue": 190,
        "parent": "g_mensajes_comunicacion",
        "description": "Los mensajes de una entidad organizados en árbol, con su historial de versiones."
      },
      {
        "id": "g_mensajes_comunicacion_adjuntos",
        "name": "Adjuntos",
        "hue": 190,
        "parent": "g_mensajes_comunicacion",
        "description": "Fichas de los archivos que acompañan a los mensajes."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/com-messages.svg) · [PNG](../999-Adjuntos/er/com-messages.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Mensajes · Componentes",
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
        "name": "Mensajes",
        "stereotype": "DER · comunicación",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 450,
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
        "id": "grp-mensajes-mensaje",
        "name": "mensajes",
        "stereotype": "com_mensajes",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /mensaje/{tdespacio}/{iref}/{imensaje}",
          "POST /mensaje",
          "PUT /mensaje/{tdespacio}/{iref}/{imensaje}",
          "DELETE /mensaje/{tdespacio}/{iref}/{imensaje}",
          "GET /mensajes",
          "GET /mensajes?q=\u003cQuerySpec>"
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
          "POST /mensajes/publicar",
          "PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar",
          "GET /mensajes/raices",
          "GET /mensajes/respuestas",
          "GET /mensajes/hilo",
          "POST /adjuntos/registrar"
        ],
        "itemDescriptions": {
          "POST /mensajes/publicar": "Publica un mensaje y calcula el índice siguiente del hilo; `iusuario` y `fhcre` son opcionales y, si faltan, el autor es la sesión y la fecha es la de ahora.",
          "PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar": "Agrega una versión nueva al mensaje conservando las anteriores; `fhcre` fija la fecha de esa versión.",
          "GET /mensajes/raices": "Lista paginada del primer nivel del hilo de una entidad, con el conteo de respuestas de cada mensaje.",
          "GET /mensajes/respuestas": "Lista paginada de las respuestas directas de un mensaje padre.",
          "GET /mensajes/hilo": "Devuelve el hilo completo de una entidad en árbol, con el primer nivel y sus respuestas.",
          "POST /adjuntos/registrar": "Registra la ficha de un adjunto ya subido al almacén (R2) y devuelve su identificador."
        }
      },
      {
        "id": "grp-mensajes-adjunto",
        "name": "adjuntos",
        "stereotype": "com_adjuntos",
        "package": "pkg-api",
        "x": 380,
        "y": 340,
        "w": 420,
        "h": 90,
        "items": [
          "GET /adjunto/{iadjunto}",
          "POST /adjunto",
          "PUT /adjunto/{iadjunto}",
          "DELETE /adjunto/{iadjunto}",
          "GET /adjuntos",
          "GET /adjuntos?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-mensajes-mensaje",
        "label": "HTTP"
      },
      {
        "from": "grp-mensajes-mensaje",
        "to": "db",
        "label": "SQL"
      },
      {
        "from": "app",
        "to": "grp-sin",
        "label": "HTTP"
      },
      {
        "from": "app",
        "to": "grp-mensajes-adjunto",
        "label": "HTTP"
      },
      {
        "from": "grp-mensajes-adjunto",
        "to": "db",
        "label": "SQL"
      }
    ]
  }
}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /mensaje`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /mensaje)",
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
            "label": "ClientController(mensajes)",
            "kind": "class",
            "class": {
              "name": "MensajesClient",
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /mensaje"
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
        "label": "DER · ServerController(mensajes)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de mensaje (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "h-prepost",
            "label": "Verificación prePost (texto = 400)",
            "icon": "mdi:filter-check-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en com_mensajes",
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
            "label": "ServerController(mensajes)",
            "kind": "class",
            "class": {
              "name": "MensajesController",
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
            "id": "mensajes-comunicacion",
            "label": "Mensajes · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_mensajes",
            "kind": "tableder",
            "group": "mensajes-comunicacion",
            "table": {
              "name": "com_mensajes",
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
                  "name": "imensaje",
                  "type": "varchar(300)",
                  "key": "PK",
                  "description": "Índice del mensaje en el hilo (`0`, `1`, `10.0`, `10.0.1`…); el padre de `10.0` es `10`."
                },
                {
                  "name": "jcontenido",
                  "type": "json",
                  "description": "Historial de versiones del contenido del mensaje; la última es la vigente."
                },
                {
                  "name": "indexcita",
                  "type": "varchar(300)",
                  "description": "Índice del mensaje que este cita, si responde citando otro del mismo hilo."
                },
                {
                  "name": "bactivo",
                  "type": "bool",
                  "description": "Si el mensaje está activo (visible); verdadero por defecto."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "description": "Autor del mensaje; por defecto el de la sesión, aunque quien publica puede fijarlo."
                }
              ]
            },
            "description": "Una fila por mensaje (PK espacio, referencia e índice del hilo), sin FK: el sistema mantiene la coherencia."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /mensaje"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /mensaje"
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
    "title": "post (POST /mensaje)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(mensajes)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(mensajes)",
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
        "label": "POST /mensaje",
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
        "label": "Valida el cuerpo con el molde Zod de mensaje (400)",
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
        "label": "INSERT · Inserta en com_mensajes",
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

### list · `GET /mensajes`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /mensajes)",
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
            "label": "ClientController(mensajes)",
            "kind": "class",
            "class": {
              "name": "MensajesClient",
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /mensajes"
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
        "label": "DER · ServerController(mensajes)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en com_mensajes",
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
            "label": "ServerController(mensajes)",
            "kind": "class",
            "class": {
              "name": "MensajesController",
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
            "id": "mensajes-comunicacion",
            "label": "Mensajes · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_mensajes",
            "kind": "tableder",
            "group": "mensajes-comunicacion",
            "table": {
              "name": "com_mensajes",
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
                  "name": "imensaje",
                  "type": "varchar(300)",
                  "key": "PK",
                  "description": "Índice del mensaje en el hilo (`0`, `1`, `10.0`, `10.0.1`…); el padre de `10.0` es `10`."
                },
                {
                  "name": "jcontenido",
                  "type": "json",
                  "description": "Historial de versiones del contenido del mensaje; la última es la vigente."
                },
                {
                  "name": "indexcita",
                  "type": "varchar(300)",
                  "description": "Índice del mensaje que este cita, si responde citando otro del mismo hilo."
                },
                {
                  "name": "bactivo",
                  "type": "bool",
                  "description": "Si el mensaje está activo (visible); verdadero por defecto."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "description": "Autor del mensaje; por defecto el de la sesión, aunque quien publica puede fijarlo."
                }
              ]
            },
            "description": "Una fila por mensaje (PK espacio, referencia e índice del hilo), sin FK: el sistema mantiene la coherencia."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /mensajes"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /mensajes"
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
    "title": "list (GET /mensajes)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(mensajes)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(mensajes)",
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
        "label": "GET /mensajes",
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
        "label": "SELECT · Lee en com_mensajes",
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

### publicar · `POST /mensajes/publicar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "publicar (POST /mensajes/publicar)",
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
                "publicar()"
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /mensajes/publicar"
              ]
            },
            "description": "Publica un mensaje y calcula el índice siguiente del hilo; `iusuario` y `fhcre` son opcionales y, si faltan, el autor es la sesión y la fecha es la de ahora."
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
        "label": "DER · Mensajes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta publicar()",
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
            "label": "Mensajes",
            "kind": "class",
            "class": {
              "name": "MensajesController",
              "stereotype": "ServerController",
              "methods": [
                "publicar()"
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
        "label": "HTTP POST /mensajes/publicar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /mensajes/publicar"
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
    "title": "publicar (POST /mensajes/publicar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Mensajes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /mensajes/publicar",
        "kind": "sync",
        "description": "Publica un mensaje y calcula el índice siguiente del hilo; `iusuario` y `fhcre` son opcionales y, si faltan, el autor es la sesión y la fecha es la de ahora."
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
        "label": "Ejecuta publicar()",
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

### editar · `PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "editar (PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar)",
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
                "editar()"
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar"
              ]
            },
            "description": "Agrega una versión nueva al mensaje conservando las anteriores; `fhcre` fija la fecha de esa versión."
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
        "label": "DER · Mensajes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta editar()",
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
            "label": "Mensajes",
            "kind": "class",
            "class": {
              "name": "MensajesController",
              "stereotype": "ServerController",
              "methods": [
                "editar()"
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
        "label": "HTTP PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar"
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
    "title": "editar (PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Mensajes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar",
        "kind": "sync",
        "description": "Agrega una versión nueva al mensaje conservando las anteriores; `fhcre` fija la fecha de esa versión."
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
        "label": "Ejecuta editar()",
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

### raices · `GET /mensajes/raices`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "raices (GET /mensajes/raices)",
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
                "raices()"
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /mensajes/raices"
              ]
            },
            "description": "Lista paginada del primer nivel del hilo de una entidad, con el conteo de respuestas de cada mensaje."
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
        "label": "DER · Mensajes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta raices()",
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
            "label": "Mensajes",
            "kind": "class",
            "class": {
              "name": "MensajesController",
              "stereotype": "ServerController",
              "methods": [
                "raices()"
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
        "label": "HTTP GET /mensajes/raices"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /mensajes/raices"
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
    "title": "raices (GET /mensajes/raices)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Mensajes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /mensajes/raices",
        "kind": "sync",
        "description": "Lista paginada del primer nivel del hilo de una entidad, con el conteo de respuestas de cada mensaje."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta raices()",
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

### respuestas · `GET /mensajes/respuestas`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "respuestas (GET /mensajes/respuestas)",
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
                "respuestas()"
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /mensajes/respuestas"
              ]
            },
            "description": "Lista paginada de las respuestas directas de un mensaje padre."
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
        "label": "DER · Mensajes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta respuestas()",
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
            "label": "Mensajes",
            "kind": "class",
            "class": {
              "name": "MensajesController",
              "stereotype": "ServerController",
              "methods": [
                "respuestas()"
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
        "label": "HTTP GET /mensajes/respuestas"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /mensajes/respuestas"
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
    "title": "respuestas (GET /mensajes/respuestas)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Mensajes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /mensajes/respuestas",
        "kind": "sync",
        "description": "Lista paginada de las respuestas directas de un mensaje padre."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta respuestas()",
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

### hilo · `GET /mensajes/hilo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "hilo (GET /mensajes/hilo)",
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
                "hilo()"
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /mensajes/hilo"
              ]
            },
            "description": "Devuelve el hilo completo de una entidad en árbol, con el primer nivel y sus respuestas."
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
        "label": "DER · Mensajes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta hilo()",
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
            "label": "Mensajes",
            "kind": "class",
            "class": {
              "name": "MensajesController",
              "stereotype": "ServerController",
              "methods": [
                "hilo()"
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
        "label": "HTTP GET /mensajes/hilo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /mensajes/hilo"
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
    "title": "hilo (GET /mensajes/hilo)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Mensajes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /mensajes/hilo",
        "kind": "sync",
        "description": "Devuelve el hilo completo de una entidad en árbol, con el primer nivel y sus respuestas."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta hilo()",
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

### post · `POST /adjunto`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /adjunto)",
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
            "label": "ClientController(adjuntos)",
            "kind": "class",
            "class": {
              "name": "AdjuntosClient",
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "adjuntos",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /adjunto"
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
        "label": "DER · ServerController(adjuntos)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de adjunto (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "h-prepost",
            "label": "Verificación prePost (texto = 400)",
            "icon": "mdi:filter-check-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en com_adjuntos",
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
            "label": "ServerController(adjuntos)",
            "kind": "class",
            "class": {
              "name": "AdjuntosController",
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
            "id": "mensajes-comunicacion",
            "label": "Mensajes · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_adjuntos",
            "kind": "tableder",
            "group": "mensajes-comunicacion",
            "table": {
              "name": "com_adjuntos",
              "attributes": [
                {
                  "name": "iadjunto",
                  "type": "varchar(64)",
                  "key": "PK",
                  "description": "Identificador único del adjunto."
                },
                {
                  "name": "nombre",
                  "type": "varchar(300)",
                  "description": "Nombre del archivo adjunto."
                },
                {
                  "name": "mime",
                  "type": "varchar(120)",
                  "description": "Tipo MIME del archivo adjunto."
                },
                {
                  "name": "bytes",
                  "type": "int",
                  "description": "Tamaño del archivo adjunto en bytes."
                },
                {
                  "name": "clave",
                  "type": "varchar(400)",
                  "description": "Clave del objeto en el almacén (R2) donde está el archivo."
                },
                {
                  "name": "url",
                  "type": "varchar(1000)",
                  "description": "Dirección desde la que se puede descargar el archivo."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Fecha y hora en que se registró la ficha del adjunto."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "description": "Usuario que registró el adjunto."
                },
                {
                  "name": "jmeta",
                  "type": "json",
                  "description": "Metadatos libres del adjunto en JSON."
                }
              ]
            },
            "description": "Fichas de adjuntos: los datos del archivo guardado, no el archivo en sí."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /adjunto"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /adjunto"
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
    "title": "post (POST /adjunto)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(adjuntos)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(adjuntos)",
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
        "label": "POST /adjunto",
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
        "label": "Valida el cuerpo con el molde Zod de adjunto (400)",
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
        "label": "INSERT · Inserta en com_adjuntos",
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

### list · `GET /adjuntos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /adjuntos)",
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
            "label": "ClientController(adjuntos)",
            "kind": "class",
            "class": {
              "name": "AdjuntosClient",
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "adjuntos",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /adjuntos"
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
        "label": "DER · ServerController(adjuntos)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en com_adjuntos",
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
            "label": "ServerController(adjuntos)",
            "kind": "class",
            "class": {
              "name": "AdjuntosController",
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
            "id": "mensajes-comunicacion",
            "label": "Mensajes · comunicación"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "com_adjuntos",
            "kind": "tableder",
            "group": "mensajes-comunicacion",
            "table": {
              "name": "com_adjuntos",
              "attributes": [
                {
                  "name": "iadjunto",
                  "type": "varchar(64)",
                  "key": "PK",
                  "description": "Identificador único del adjunto."
                },
                {
                  "name": "nombre",
                  "type": "varchar(300)",
                  "description": "Nombre del archivo adjunto."
                },
                {
                  "name": "mime",
                  "type": "varchar(120)",
                  "description": "Tipo MIME del archivo adjunto."
                },
                {
                  "name": "bytes",
                  "type": "int",
                  "description": "Tamaño del archivo adjunto en bytes."
                },
                {
                  "name": "clave",
                  "type": "varchar(400)",
                  "description": "Clave del objeto en el almacén (R2) donde está el archivo."
                },
                {
                  "name": "url",
                  "type": "varchar(1000)",
                  "description": "Dirección desde la que se puede descargar el archivo."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Fecha y hora en que se registró la ficha del adjunto."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "description": "Usuario que registró el adjunto."
                },
                {
                  "name": "jmeta",
                  "type": "json",
                  "description": "Metadatos libres del adjunto en JSON."
                }
              ]
            },
            "description": "Fichas de adjuntos: los datos del archivo guardado, no el archivo en sí."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /adjuntos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /adjuntos"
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
    "title": "list (GET /adjuntos)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(adjuntos)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(adjuntos)",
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
        "label": "GET /adjuntos",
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
        "label": "SELECT · Lee en com_adjuntos",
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

### registrarAdjunto · `POST /adjuntos/registrar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "registrarAdjunto (POST /adjuntos/registrar)",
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
                "registrarAdjunto()"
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
            "label": "Propios (Mensajes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Mensajes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Mensajes",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /adjuntos/registrar"
              ]
            },
            "description": "Registra la ficha de un adjunto ya subido al almacén (R2) y devuelve su identificador."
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
        "label": "DER · Mensajes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta registrarAdjunto()",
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
            "label": "Mensajes",
            "kind": "class",
            "class": {
              "name": "MensajesController",
              "stereotype": "ServerController",
              "methods": [
                "registrarAdjunto()"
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
        "label": "HTTP POST /adjuntos/registrar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /adjuntos/registrar"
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
    "title": "registrarAdjunto (POST /adjuntos/registrar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Mensajes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /adjuntos/registrar",
        "kind": "sync",
        "description": "Registra la ficha de un adjunto ya subido al almacén (R2) y devuelve su identificador."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta registrarAdjunto()",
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
import { messagesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";

const mensajes = createServer(messagesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { messagesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";

const mensajes = createClient(messagesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidad `mensajes` (tabla `com_mensajes`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto (`tks`, `privado`, `video`…) |
| `iref` | string 120 (pk) | el id de la entidad comentada |
| `imensaje` | string 300 (pk) | el índice en el hilo: `0`, `1`, `10.0`, `10.0.1`… |
| `jcontenido` | json | el historial de versiones: `[{ contenido, fhcre, adjuntos }]` (la última es la vigente) |
| `indexcita` | string 300 | el índice del mensaje citado |
| `bactivo` | bool | baja lógica |
| `iusuario` | string 120 | quién lo escribió |
| `qtotalrespuestas` | virtual | cuántas respuestas anidadas tiene |

### Entidad `adjuntos` (tabla `com_adjuntos`)

`iadjunto` (uuid, pk), `nombre`, `mime`, `bytes`, `clave` (la clave en el almacén del consumidor, R2), `url`, `fhcre`,
`iusuario` y `jmeta`. Los bytes los mueve el almacén que vincula la API: el plugin solo guarda la ficha.

### El índice del hilo

- El primer nivel se numera `0`, `1`, `2`… en el orden de publicación.
- La respuesta a `10` es `10.0`, `10.1`…; la respuesta a `10.0` es `10.0.0`.
- No hay límite de niveles: el controlador decide hasta dónde se anida.
- `indexcita` guarda el índice del mensaje citado, así se sabe a qué responde sin recorrer el árbol.
- Editar agrega una versión al historial: lo anterior nunca se pierde y siempre se puede recuperar.

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST mensajes/publicar` | sesión | publica y calcula el índice siguiente del hilo |
| `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar` | sesión | agrega una versión (lo anterior no se pierde) |
| `GET mensajes/hilo?tdespacio=&iref=` | sesión | el hilo en árbol: primer nivel y respuestas anidadas |
| CRUD `mensajes` | sesión | completo (quien llama pone el `imensaje`) |
| CRUD `adjuntos` | sesión | fichas de los adjuntos |
| `POST adjuntos/registrar` | sesión | registra un adjunto ya subido al almacén |

### El autor y la fecha (opcionales)

Quien publica puede fijar dos cosas más, para que un mensaje que viene de otro sistema conserve su autoría y su hora:

| Campo | Dónde | Qué es |
|---|---|---|
| `iusuario` | `publicar` | quién escribe (si no, el de la sesión) |
| `fhcre` | `publicar` y `editar` | la fecha de esa versión, ISO (`2026-11-13T10:00:00.000Z`); si no, la de ahora |

El `fhcre` de la **primera** versión es la hora del mensaje; el de las siguientes, la de cada edición. Sirve para
ordenar el hilo por su tiempo real (el índice es el orden de publicación, no necesariamente el cronológico).

### Montar

```ts
const mensajes = createServer(messagesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();
```

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `080-Mensajes`.

## Código

La carpeta del plugin es `src/03-plugins/03-communication/com-messages/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
