---
title: Registro de plugins
tags: [plugin, dat-plugins, der]
aliases: [dat-plugins, plugins]
---

# Registro de plugins

## Qué resuelve

El registro de los **plugins transversales que una app adopta**: cada plugin entra por su **manifiesto** (qué es, de dónde sale, qué hash tiene su contenido y a qué apps se concede) y el servidor **verifica la integridad** de lo que llega antes de admitirlo. Un plugin público se carga con su SHA (40 hex: el commit exacto) y con su hash (sha-256 del contenido); si el contenido no coincide con el hash que dice el manifiesto, la carga se rechaza (400) y el plugin no queda registrado. Un plugin privado exige el **token de una app** (un JWT HS256 con `tipo: "app"`): un usuario humano nunca carga un plugin privado. Los permisos entre apps están **cerrados por defecto** (lo que no está concedido en la configuración, no se carga) y cada carga queda **auditada** (quién pidió qué).

## Cuándo usarlo

- Cuando una app (o una API) va a **consumir plugins de otros repositorios** y quiere saber de dónde salió cada uno, con qué hash y quién lo autorizó.
- Cuando un plugin **privado** (el de una app concreta) lo consume otra: hace falta el token de la app y la lista de permisos que la concede.
- Cuando se quiere **una sola puerta de entrada** para los plugins que se instalan en una app (en vez de un `import` distinto por plugin).
- **NO** cuando lo que se quiere es sólo un plugin propio de la app: eso no se registra, se importa (y el plugin propio se queda en su repo).

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/04-datos/dat-plugins/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { pluginsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `plugins.plugin` | `dat_plugins` | `plugin` · `plugins` | no se publica por CRUD | Un plugin adoptado: su manifiesto (de dónde sale, su hash y su SHA), las apps a las que se concede y si está protegido. |

## Columnas por entidad

### `dat_plugins` (plugins.plugin)

Los plugins adoptados por la app: su manifiesto, su hash, su SHA y las apps que pueden cargarlos.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `nombre` | varchar(80) | PK | no | — | — | Nombre del plugin adoptado (es su llave). |
| `origen` | varchar(20) |  | no | `"publico"` | — | De dónde sale el plugin: `publico` (un repo o un CDN) o `privado` (lo expone una app). |
| `url` | varchar(500) |  | sí | — | — | La URL de donde se descarga el plugin (su repo o su CDN). |
| `api` | varchar(500) |  | sí | — | — | El endpoint de la app que expone el plugin (cuando es privado). |
| `sha` | varchar(40) |  | sí | — | — | El commit exacto del que se carga el plugin (obligatorio en lo público). |
| `hash` | varchar(64) |  | no | — | — | El hash sha-256 del contenido del plugin: es lo que se verifica al cargarlo. |
| `ruta` | varchar(300) |  | sí | — | — | La ruta del plugin dentro de su carpeta (relativa y segura). |
| `apps` | varchar(500) |  | sí | — | — | Las apps a las que se concede el plugin (en JSON). |
| `expuesto` | bool |  | sí | `true` | — | Si el plugin se puede servir sin token (lo público). |
| `protegido` | bool |  | sí | `false` | — | Si el plugin exige el token de una app para cargarlo. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se registró el plugin. |
| `fhmod` | datetime |  | sí | — | — | Fecha y hora del último cambio del plugin. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/plugins/cargar` | `cargar` | pública | `POST plugins/cargar`: carga un plugin por su manifiesto; verifica el hash de su contenido y los permisos de la app que lo pide. |
| GET | `/plugins/consultar` | `consultar` | pública | `GET plugins/consultar?nombre=`: el manifiesto del plugin registrado con ese nombre. |
| GET | `/plugins/listar` | `listar` | pública | `GET plugins/listar`: los plugins que esta app ha adoptado (los registrados). |

La tabla (`dat_plugins`) **no** se publica por CRUD: se toca por las rutas del plugin (`cargar` la carga y el registro, `consultar` y `listar` lo que ya está adoptado).

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `secreto` | texto | — |
| `apps` | mapa | — |

| Clave | Qué es | Por defecto |
|---|---|---|
| `secreto` | El secreto (HS256, mínimo 32 caracteres) con el que se firman y verifican los tokens de las apps. Admite `"env:NOMBRE"`. | — (sin secreto, los plugins privados no se pueden cargar) |
| `apps` | Qué app puede cargar qué plugin: `{ "mi-app": ["wompi"] }`. **Cerrado por defecto**: lo que no está aquí, no se puede cargar. | `{}` (nadie puede cargar nada) |

Los servicios opcionales (los que le pasa el consumidor al montar el plugin):

| Servicio | Qué es |
|---|---|
| `auditoria` | `{ registrar(evento) }`: donde se anota cada carga (la acción, la app que la pidió y el plugin). Si no está, la carga sigue funcionando (sin auditar). |
| `descargar` | `(url) => Promise<string>`: cómo se baja el contenido de un plugin cuando el manifiesto no lo trae en la petición. Sin él, se usa `fetch`. |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `plugins.plugin` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 3: `POST /plugins/cargar`, `GET /plugins/consultar`, `GET /plugins/listar` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

- Las tres rutas (`POST plugins/cargar`, `GET plugins/consultar`, `GET plugins/listar`) son **públicas** en el sentido de que no exigen sesión de usuario: quien las llama es una **app** (con su token) o un operador.
- Un plugin **protegido** (todo privado, y también un público que se declare protegido) exige el token de una app: sin token, **401**; con un token que no es de una app (el de un usuario), **401**; con una app sin permiso, **403**.
- La identidad de la app sale del token (`claims.tipo === "app"`, `claims.app`): el **usuario nunca** obtiene un token de app. El token lo emite el consumidor (con su propia puerta), con el verbo `emitirTokenApp`.
- Los permisos son de **app a plugin**: la configuración del servidor (`cfg.apps`) dice qué app puede cargar qué plugin, y el manifiesto dice a qué apps se concede ese plugin (si su lista está vacía, no se restringe).

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-er diagram-style=paradigm color=viewer
{
  "erDiagram": {
    "direction": "LR",
    "ratio": 1.6,
    "entities": [
      {
        "id": "plugins.plugin",
        "name": "plugin",
        "attributes": [
          {
            "name": "nombre",
            "type": "varchar(80)",
            "key": "PK",
            "description": "Nombre del plugin adoptado (es su llave)."
          },
          {
            "name": "origen",
            "type": "varchar(20)",
            "description": "De dónde sale el plugin: `publico` (un repo o un CDN) o `privado` (lo expone una app)."
          },
          {
            "name": "url",
            "type": "varchar(500)",
            "description": "La URL de donde se descarga el plugin (su repo o su CDN)."
          },
          {
            "name": "api",
            "type": "varchar(500)",
            "description": "El endpoint de la app que expone el plugin (cuando es privado)."
          },
          {
            "name": "sha",
            "type": "varchar(40)",
            "description": "El commit exacto del que se carga el plugin (obligatorio en lo público)."
          },
          {
            "name": "hash",
            "type": "varchar(64)",
            "description": "El hash sha-256 del contenido del plugin: es lo que se verifica al cargarlo."
          },
          {
            "name": "ruta",
            "type": "varchar(300)",
            "description": "La ruta del plugin dentro de su carpeta (relativa y segura)."
          },
          {
            "name": "apps",
            "type": "varchar(500)",
            "description": "Las apps a las que se concede el plugin (en JSON)."
          },
          {
            "name": "expuesto",
            "type": "bool",
            "description": "Si el plugin se puede servir sin token (lo público)."
          },
          {
            "name": "protegido",
            "type": "bool",
            "description": "Si el plugin exige el token de una app para cargarlo."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se registró el plugin."
          },
          {
            "name": "fhmod",
            "type": "datetime",
            "description": "Fecha y hora del último cambio del plugin."
          }
        ],
        "description": "Los plugins adoptados por la app: su manifiesto, su hash, su SHA y las apps que pueden cargarlos.",
        "group": "g_registro-de-plugins_datos"
      }
    ],
    "relations": [],
    "title": "Registro de plugins · DER",
    "groups": [
      {
        "id": "g_registro-de-plugins",
        "name": "Registro de plugins · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_registro-de-plugins_datos",
        "name": "datos",
        "hue": 190,
        "parent": "g_registro-de-plugins",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Registro de plugins · Componentes",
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
        "name": "Registro de plugins",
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
          "POST /plugins/cargar",
          "GET /plugins/consultar",
          "GET /plugins/listar"
        ],
        "itemDescriptions": {
          "POST /plugins/cargar": "`POST plugins/cargar`: carga un plugin por su manifiesto; verifica el hash de su contenido y los permisos de la app que lo pide.",
          "GET /plugins/consultar": "`GET plugins/consultar?nombre=`: el manifiesto del plugin registrado con ese nombre.",
          "GET /plugins/listar": "`GET plugins/listar`: los plugins que esta app ha adoptado (los registrados)."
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

### cargar · `POST /plugins/cargar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "cargar (POST /plugins/cargar)",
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
                "cargar()"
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
            "label": "Propios (Registro de plugins)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Registro de plugins",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Registro de plugins",
              "stereotype": "DER · datos",
              "items": [
                "POST /plugins/cargar"
              ]
            },
            "description": "`POST plugins/cargar`: carga un plugin por su manifiesto; verifica el hash de su contenido y los permisos de la app que lo pide."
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
        "label": "DER · Registro de plugins",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta cargar()",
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
            "label": "Registro de plugins",
            "kind": "class",
            "class": {
              "name": "RegistroDePluginsController",
              "stereotype": "ServerController",
              "methods": [
                "cargar()"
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
        "label": "HTTP POST /plugins/cargar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /plugins/cargar"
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
    "title": "cargar (POST /plugins/cargar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Registro de plugins",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /plugins/cargar",
        "kind": "sync",
        "description": "`POST plugins/cargar`: carga un plugin por su manifiesto; verifica el hash de su contenido y los permisos de la app que lo pide."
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
        "label": "Ejecuta cargar()",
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

### consultar · `GET /plugins/consultar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "consultar (GET /plugins/consultar)",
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
                "consultar()"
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
            "label": "Propios (Registro de plugins)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Registro de plugins",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Registro de plugins",
              "stereotype": "DER · datos",
              "items": [
                "GET /plugins/consultar"
              ]
            },
            "description": "`GET plugins/consultar?nombre=`: el manifiesto del plugin registrado con ese nombre."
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
        "label": "DER · Registro de plugins",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta consultar()",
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
            "label": "Registro de plugins",
            "kind": "class",
            "class": {
              "name": "RegistroDePluginsController",
              "stereotype": "ServerController",
              "methods": [
                "consultar()"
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
        "label": "HTTP GET /plugins/consultar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /plugins/consultar"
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
    "title": "consultar (GET /plugins/consultar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Registro de plugins",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /plugins/consultar",
        "kind": "sync",
        "description": "`GET plugins/consultar?nombre=`: el manifiesto del plugin registrado con ese nombre."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta consultar()",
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

### listar · `GET /plugins/listar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "listar (GET /plugins/listar)",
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
            "label": "Propios (Registro de plugins)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Registro de plugins",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Registro de plugins",
              "stereotype": "DER · datos",
              "items": [
                "GET /plugins/listar"
              ]
            },
            "description": "`GET plugins/listar`: los plugins que esta app ha adoptado (los registrados)."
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
        "label": "DER · Registro de plugins",
        "tipo": "flujo",
        "nodes": [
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
            "label": "Registro de plugins",
            "kind": "class",
            "class": {
              "name": "RegistroDePluginsController",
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
        "label": "HTTP GET /plugins/listar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /plugins/listar"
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
    "title": "listar (GET /plugins/listar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Registro de plugins",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /plugins/listar",
        "kind": "sync",
        "description": "`GET plugins/listar`: los plugins que esta app ha adoptado (los registrados)."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta listar()",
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
import { pluginsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";

const plugins = createServer(pluginsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [plugins] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { pluginsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";

const plugins = createClient(pluginsPlugin, { baseUrl: "/api", headers: auth.headers });
```

```ts
// el servidor
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { pluginsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";

const plugins = createServer(pluginsServer, {
  db,
  cfg: { secreto: "env:PLUGINS_SECRET", apps: { "mi-app": ["wompi"] } },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [plugins] });
await router.seed();
```

```ts
// el cliente: la app pide un plugin privado con su token
const plugins = createClient(pluginsPlugin, { baseUrl: "/api", headers: { authorization: `Bearer ${tokenDeApp}` } });
await plugins.cargar({
  nombre: "wompi",
  origen: "privado",
  api: "https://muestralo-wompi-api.com/api/plugins/wompi",
  hash: "…",
  contenido: "…",
});
```

```ts
// el consumidor emite el token de su app (con su propia puerta, no por HTTP)
const token = await plugins.emitirTokenApp("mi-app", ["wompi"], 3600);
```

## Detalle y reglas

- **El manifiesto** es lo único que se acepta: `{ nombre, origen, url | api, sha, hash, ruta, apps, expuesto, protegido }`. Lo público necesita `url` y `sha` (40 hex); lo privado necesita `url` o `api` y siempre queda protegido.
- **La ruta** del plugin (dentro de su carpeta) se valida con la regla del núcleo (`rutaSegura`, la misma del CDN): no puede ser absoluta ni llevar `..`.
- **El hash** es sha-256 del contenido, en hexadecimal (64 caracteres). Se compara con el del manifiesto ANTES de registrar nada.
- **La tabla** es `dat_plugins` (prefijo del dominio) y su llave es el nombre del plugin: cargar dos veces el mismo plugin lo **actualiza**, no lo duplica.
- **El registro** es lo que la app consulta después (`consultar` y `listar`): de dónde sale el plugin, su hash, su SHA y las apps a las que se concede.
- **El MCP** del plugin publica tres procedimientos: `cargar`, `consultar` y `listar`.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/dat-plugins.md
- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/04-datos/dat-plugins/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
