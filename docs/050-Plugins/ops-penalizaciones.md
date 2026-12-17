---
title: Penalizaciones
tags: [plugin, ops-penalizaciones, der]
aliases: [ops-penalizaciones, penalizaciones, 050-Penalizaciones]
---

# Penalizaciones

## Qué resuelve

Frena los ataques de fuerza bruta: cuenta los intentos fallidos (por IP y en total) y hace esperar cada vez más a quien sigue fallando.

Tabla `ops_penalizaciones (id, intentos, fhmod)`: un id de vector y los últimos intentos fallidos en JSON. Solo lectura por API; se usa desde el server con `verificar`, `fallo` y `acierto`.

## Cuándo usarlo

- Quieres frenar la fuerza bruta en un login o una ruta pública.
- Quieres que quien sigue fallando espere cada vez más.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/05-operations-and-payments/ops-penalizaciones/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { penalizaciones as penalizacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `penalizaciones.penalizacion` | `ops_penalizaciones` | `penalizacion` · `penalizaciones` | solo lectura | Un vector de intentos fallidos: el de una IP (`<ambito>:ip:<ip>`) o el global de un ámbito (`<ambito>:global`). |

## Columnas por entidad

### `ops_penalizaciones` (penalizaciones.penalizacion)

Una fila por vector, con los últimos intentos fallidos guardados como lista JSON de marcas de tiempo.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(200) | PK | no | — | — | Id del vector: `<ambito>:ip:<ip>` para una dirección o `<ambito>:global` para todas las IP del ámbito. |
| `intentos` | json |  | no | — | — | Lista JSON de los instantes (en milisegundos) de los últimos intentos fallidos; la escala de minutos decide cuánto penaliza cada uno. |
| `fhmod` | datetime |  | sí | — | — | Fecha y hora de la última modificación del vector, o sea del último intento registrado. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `penalizaciones.penalizacion` | `/penalizaciones` | `/penalizacion/{id}` | leer · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

Este plugin no tiene rutas propias más allá del CRUD.

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `escalaMin` | lista | `[0,0,5,10,15,20,25,30]` |
| `umbralGlobal` | número | `10` |
| `ventanaGlobalMin` | número | `60` |
| `ventanaMin` | número | `1440` |
| `maxIntentos` | número | `50` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `penalizaciones.penalizacion` | sí | no | todas | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 3: `GET /penalizacion/{id}`, `GET /penalizaciones`, `GET /penalizaciones?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "penalizaciones.penalizacion",
        "name": "penalizacion",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(200)",
            "key": "PK",
            "description": "Id del vector: `\u003cambito>:ip:\u003cip>` para una dirección o `\u003cambito>:global` para todas las IP del ámbito."
          },
          {
            "name": "intentos",
            "type": "json",
            "description": "Lista JSON de los instantes (en milisegundos) de los últimos intentos fallidos; la escala de minutos decide cuánto penaliza cada uno."
          },
          {
            "name": "fhmod",
            "type": "datetime",
            "description": "Fecha y hora de la última modificación del vector, o sea del último intento registrado."
          }
        ],
        "description": "Una fila por vector, con los últimos intentos fallidos guardados como lista JSON de marcas de tiempo.",
        "group": "g_penalizaciones_operacion-y-soporte"
      }
    ],
    "relations": [],
    "title": "Penalizaciones · DER",
    "groups": [
      {
        "id": "g_penalizaciones",
        "name": "Penalizaciones · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_penalizaciones_operacion-y-soporte",
        "name": "operación y soporte",
        "hue": 190,
        "parent": "g_penalizaciones",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/ops-penalizaciones.svg) · [PNG](../999-Adjuntos/er/ops-penalizaciones.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Penalizaciones · Componentes",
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
        "name": "Penalizaciones",
        "stereotype": "DER · operación y soporte",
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
        "id": "grp-penalizaciones-penalizacion",
        "name": "penalizaciones",
        "stereotype": "ops_penalizaciones",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /penalizacion/{id}",
          "GET /penalizaciones",
          "GET /penalizaciones?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-penalizaciones-penalizacion",
        "label": "HTTP"
      },
      {
        "from": "grp-penalizaciones-penalizacion",
        "to": "db",
        "label": "SQL"
      }
    ]
  }
}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### list · `GET /penalizaciones`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /penalizaciones)",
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
            "label": "ClientController(penalizaciones)",
            "kind": "class",
            "class": {
              "name": "PenalizacionesClient",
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
            "label": "Propios (Penalizaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Penalizaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "penalizaciones",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /penalizaciones"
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
        "label": "DER · ServerController(penalizaciones)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en ops_penalizaciones",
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
            "label": "ServerController(penalizaciones)",
            "kind": "class",
            "class": {
              "name": "PenalizacionesController",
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
            "id": "penalizaciones-operacion-y-soporte",
            "label": "Penalizaciones · operación y soporte"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "ops_penalizaciones",
            "kind": "tableder",
            "group": "penalizaciones-operacion-y-soporte",
            "table": {
              "name": "ops_penalizaciones",
              "attributes": [
                {
                  "name": "id",
                  "type": "varchar(200)",
                  "key": "PK",
                  "description": "Id del vector: `\u003cambito>:ip:\u003cip>` para una dirección o `\u003cambito>:global` para todas las IP del ámbito."
                },
                {
                  "name": "intentos",
                  "type": "json",
                  "description": "Lista JSON de los instantes (en milisegundos) de los últimos intentos fallidos; la escala de minutos decide cuánto penaliza cada uno."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Fecha y hora de la última modificación del vector, o sea del último intento registrado."
                }
              ]
            },
            "description": "Una fila por vector, con los últimos intentos fallidos guardados como lista JSON de marcas de tiempo."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /penalizaciones"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /penalizaciones"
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
    "title": "list (GET /penalizaciones)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(penalizaciones)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(penalizaciones)",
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
        "label": "GET /penalizaciones",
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
        "label": "SELECT · Lee en ops_penalizaciones",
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

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { penalizacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";

const penalizaciones = createServer(penalizacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [penalizaciones] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { penalizaciones as penalizacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts";

const penalizaciones = createClient(penalizacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Reglas

[![Un intento](../999-Adjuntos/010-Diagramas/intento-penalizacion.svg)](../999-Adjuntos/010-Diagramas/intento-penalizacion.svg)

| Fallo n.º | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 en adelante |
|---|---|---|---|---|---|---|---|---|
| Minutos | 0 | 0 | 5 | 10 | 15 | 20 | 25 | 30 |

- Decide el vector de la IP; sin IP decide el global.
- Con `umbralGlobal` (10) fallos entre todos en `ventanaGlobalMin` (60) se ignora la IP y decide el global: señal de fuerza bruta.
- Un intento rechazado por estar penalizado no cuenta.
- Durante la penalización ni el secreto correcto pasa.
- Un acierto limpia la IP; los fallos caducan a los `ventanaMin` (1440).

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `050-Penalizaciones`.

## Código

La carpeta del plugin es `src/03-plugins/05-operations-and-payments/ops-penalizaciones/`:

- `client.ts`
- `fns.ts`
- `index.ts`
- `schemas.ts`
- `server.ts`
