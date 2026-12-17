---
title: Disparadores
tags: [plugin, sis-disparadores, der]
aliases: [sis-disparadores, disparadores]
---

# Disparadores

## Qué resuelve

Vigila una tabla y, cada cierto tiempo, agrupa lo nuevo y lanza una acción con ello (por ejemplo, pasarle a un agente los errores de la última tanda).

## Cuándo usarlo

- Quieres vigilar una tabla y, cada cierto tiempo, agrupar lo nuevo y lanzar una acción con ello.
- Un agente debe recibir por tandas lo que pasó (por ejemplo, los errores nuevos).

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-disparadores/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { disparadoresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `disparadores.disparador` | `sis_disparadores` | `disparador` · `disparadores` | no se publica por CRUD | El cursor de un disparador: la entidad que vigila y hasta dónde atendió. |

## Columnas por entidad

### `sis_disparadores` (disparadores.disparador)

Tabla de cursores: una fila por disparador, con lo último atendido, la última entrega y el conteo de entregas.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `nombre` | varchar(120) | PK | no | — | — | Nombre único del disparador. |
| `entidad` | varchar(120) |  | no | — | — | Entidad (su plural) que vigila el disparador. |
| `ultimo_id` | varchar(120) |  | sí | — | — | Id del último registro atendido: lo que llegue después es lo nuevo. |
| `ultima_fecha` | datetime |  | sí | — | — | Fecha de creación del último registro atendido. |
| `ultima_entrega` | datetime |  | sí | — | — | Cuándo se hizo la última entrega; de aquí se mide la ventana de la siguiente. |
| `entregas` | int |  | no | `0` | — | Cuántas entregas ha hecho el disparador (empieza en 0). |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se armó el disparador; la ventana se mide desde aquí si aún no hay entregas. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/disparadores/ejecutar` | `ejecutarDisparadores` | pública | Ejecuta los disparadores: toma lo nuevo de cada entidad, lo agrupa por ventana y lo entrega a la acción. Devuelve el resultado de cada uno. |
| GET | `/disparadores/estado` | `estadoDisparadores` | pública | Devuelve el cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `disparadores` | lista | `[]` |
| `ventanaMin` | número | `15` |
| `primeraInmediata` | sí/no | `true` |
| `cron` | texto | `"* * * * *"` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `disparadores.disparador` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 2: `POST /disparadores/ejecutar`, `GET /disparadores/estado` | ninguna sesión |
| sesión | ninguna | una sesión válida |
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
        "id": "disparadores.disparador",
        "name": "disparador",
        "attributes": [
          {
            "name": "nombre",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Nombre único del disparador."
          },
          {
            "name": "entidad",
            "type": "varchar(120)",
            "description": "Entidad (su plural) que vigila el disparador."
          },
          {
            "name": "ultimo_id",
            "type": "varchar(120)",
            "description": "Id del último registro atendido: lo que llegue después es lo nuevo."
          },
          {
            "name": "ultima_fecha",
            "type": "datetime",
            "description": "Fecha de creación del último registro atendido."
          },
          {
            "name": "ultima_entrega",
            "type": "datetime",
            "description": "Cuándo se hizo la última entrega; de aquí se mide la ventana de la siguiente."
          },
          {
            "name": "entregas",
            "type": "int",
            "description": "Cuántas entregas ha hecho el disparador (empieza en 0)."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se armó el disparador; la ventana se mide desde aquí si aún no hay entregas."
          }
        ],
        "description": "Tabla de cursores: una fila por disparador, con lo último atendido, la última entrega y el conteo de entregas.",
        "group": "g_disparadores_sistema"
      }
    ],
    "relations": [],
    "title": "Disparadores · DER",
    "groups": [
      {
        "id": "g_disparadores",
        "name": "Disparadores · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_disparadores_sistema",
        "name": "sistema",
        "hue": 190,
        "parent": "g_disparadores",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_disparadores_sistema_estado",
        "name": "Estado",
        "hue": 190,
        "parent": "g_disparadores_sistema",
        "description": "El cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo."
      },
      {
        "id": "g_disparadores_sistema_ejecucion",
        "name": "Ejecución",
        "hue": 190,
        "parent": "g_disparadores_sistema",
        "description": "Rutas que ejecutan los disparadores y consultan su estado."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/sis-disparadores.svg) · [PNG](../999-Adjuntos/er/sis-disparadores.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Disparadores · Componentes",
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
        "name": "Disparadores",
        "stereotype": "DER · sistema",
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
          "POST /disparadores/ejecutar",
          "GET /disparadores/estado"
        ],
        "itemDescriptions": {
          "POST /disparadores/ejecutar": "Ejecuta los disparadores: toma lo nuevo de cada entidad, lo agrupa por ventana y lo entrega a la acción. Devuelve el resultado de cada uno.",
          "GET /disparadores/estado": "Devuelve el cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo."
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

### ejecutarDisparadores · `POST /disparadores/ejecutar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "ejecutarDisparadores (POST /disparadores/ejecutar)",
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
                "ejecutarDisparadores()"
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
            "label": "Propios (Disparadores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Disparadores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Disparadores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /disparadores/ejecutar"
              ]
            },
            "description": "Ejecuta los disparadores: toma lo nuevo de cada entidad, lo agrupa por ventana y lo entrega a la acción. Devuelve el resultado de cada uno."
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
        "label": "DER · Disparadores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta ejecutarDisparadores()",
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
            "label": "Disparadores",
            "kind": "class",
            "class": {
              "name": "DisparadoresController",
              "stereotype": "ServerController",
              "methods": [
                "ejecutarDisparadores()"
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
        "label": "HTTP POST /disparadores/ejecutar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /disparadores/ejecutar"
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
    "title": "ejecutarDisparadores (POST /disparadores/ejecutar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Disparadores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /disparadores/ejecutar",
        "kind": "sync",
        "description": "Ejecuta los disparadores: toma lo nuevo de cada entidad, lo agrupa por ventana y lo entrega a la acción. Devuelve el resultado de cada uno."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta ejecutarDisparadores()",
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

### estadoDisparadores · `GET /disparadores/estado`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "estadoDisparadores (GET /disparadores/estado)",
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
                "estadoDisparadores()"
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
            "label": "Propios (Disparadores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Disparadores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Disparadores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /disparadores/estado"
              ]
            },
            "description": "Devuelve el cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo."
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
        "label": "DER · Disparadores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta estadoDisparadores()",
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
            "label": "Disparadores",
            "kind": "class",
            "class": {
              "name": "DisparadoresController",
              "stereotype": "ServerController",
              "methods": [
                "estadoDisparadores()"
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
        "label": "HTTP GET /disparadores/estado"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /disparadores/estado"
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
    "title": "estadoDisparadores (GET /disparadores/estado)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Disparadores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /disparadores/estado",
        "kind": "sync",
        "description": "Devuelve el cursor de cada disparador: hasta dónde se atendió y cuántas entregas hizo."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta estadoDisparadores()",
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
import { disparadoresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";

const disparadores = createServer(disparadoresServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [disparadores] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { disparadoresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";

const disparadores = createClient(disparadoresPlugin, { baseUrl: "/api", headers: auth.headers });
```

### Ejemplo de consumo: errores → tanda de 15 min → lanzar-agente → al resolver borra el error

```ts
const disparadores = createServer(disparadoresServer, {
  db,
  cfg: {
    disparadores: [
      {
        nombre: "errores-al-agente",
        entidad: "errores",
        filtro: { estado: "abierto" },
        ventanaMin: 15,
        accion: {
          tipo: "lanzar-agente",
          instrucciones: "Atiende los errores de la tanda y borra los que resuelvas.",
          modelo: "el-modelo-del-consumidor",
          comando: "el-comando-del-consumidor",
          cwd: "D:/trabajo/api",
          tiempoMaximoMs: 600000,
        },
        alResolver: async (lote) => { await borrarErroresResueltos(lote.registros); },
      },
    ],
  },
  services: { agente: miAdaptador },
});
```

| Pieza | Qué decide el consumidor |
|---|---|
| La entidad y el filtro | qué se mira (`errores`, sólo los `abiertos`) |
| La ventana | cada cuánto se agrupa (15 min) |
| La acción | la tool «lanzar-agente» (o una función sua) con sus instrucciones, su modelo, su comando y su tiempo máximo |
| El gancho `alResolver` | qué se hace al terminar (aquí: borrar el error atendido) |
| El adaptador (`services.agente`) | quién lanza el agente: DER no lanza nada |

El plugin `errores` no depende de este: lo mira como cualquier otra entidad.

## Detalle y reglas

### La atención de reportes del admin de la API (la receta)

Ésta es **la** forma de atender los reportes de una API: no hay umbrales, ni lotes propios, ni pila de medianoche, ni
temporizadores del consumidor. La ventana y el cursor son de aquí, y el chequeo preventivo (el sistema de salud de ISWC)
entra por la misma puerta (`POST errores/reportar`).

| Pieza | Quién la pone | Para qué |
|---|---|---|
| La entidad y el filtro | la app | qué se mira (los `errores` `abiertos`) |
| La ventana (`ventanaMin`) | la app | cada cuánto se agrupa (15 min por defecto) |
| El cursor | el plugin | qué es «lo nuevo» (sólo lo que llega después) |
| La acción `lanzar-agente` | la app | las instrucciones, el modelo, el comando y el tiempo máximo |
| El adaptador (`services.agente`) | la app | quién lanza el agente (DER no lanza nada) |
| El gancho `alResolver` | la app | qué se hace al terminar (borrar lo atendido) |

**Los ids en base 36** (la pk de los errores) se comparan por su **número**, no por su texto: el texto base 36 no ordena
(«10» va después de «9»). Quien consume la tanda usa el id tal cual (texto).

**Quien atiende toma los errores uno a uno** (`POST error/{id}/tomar`, atómico): el lote lo agrupa la ventana, no el
consumidor.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-disparadores/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
