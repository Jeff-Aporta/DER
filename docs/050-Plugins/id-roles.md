---
title: Roles globales y por app
tags: [plugin, id-roles, der]
aliases: [id-roles, roles]
---

# Roles globales y por app

## Qué resuelve

Los roles de cada usuario, en dos niveles: los que tiene en todo el sistema (por ejemplo `root`) y los que tiene dentro de una app concreta (por ejemplo, administrador de la app 7).

## Cuándo usarlo

- Un usuario tiene roles en todo el sistema (por ejemplo `root`) y también roles dentro de una app concreta.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/02-identity/id-roles/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `roles.global` | `id_roles_globales` | `roles/global` · `roles/s/globales` | no se publica por CRUD | Un rol que un usuario tiene en todo el sistema, sin importar la app. |
| `roles.app` | `id_roles_app` | `roles/app` · `roles/s/apps` | no se publica por CRUD | Un rol que un usuario tiene dentro de una app concreta. |

## Columnas por entidad

### `id_roles_globales` (roles.global)

Tabla `id_roles_globales`: un renglón por usuario y rol global.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que tiene el rol. |
| `rol` | varchar(80) | PK | no | — | — | Nombre del rol global (por ejemplo `root`); cada app decide sus nombres. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se asignó el rol. |

### `id_roles_app` (roles.app)

Tabla `id_roles_app`: un renglón por usuario, app y rol.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que tiene el rol. |
| `iapp` | varchar(120) | PK | no | — | — | Identificador de la app en la que vale el rol. |
| `rol` | varchar(80) | PK | no | — | — | Nombre del rol dentro de esa app (por ejemplo `admn_main`). |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se asignó el rol. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/roles/s/mios` | `mios` | sesión | Devuelve los roles globales y por app del usuario de la sesión. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `catalogo` | objeto | — |
| `semilla` | objeto | — |
| `politicas` | mapa | — |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `roles.global` | no | no | ninguna | — |
| `roles.app` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 1: `GET /roles/s/mios` | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "roles.global",
        "name": "roles/global",
        "attributes": [
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Usuario que tiene el rol."
          },
          {
            "name": "rol",
            "type": "varchar(80)",
            "key": "PK",
            "description": "Nombre del rol global (por ejemplo `root`); cada app decide sus nombres."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se asignó el rol."
          }
        ],
        "description": "Tabla `id_roles_globales`: un renglón por usuario y rol global.",
        "group": "g_roles-globales-y-por-app_identidad-y-acceso"
      },
      {
        "id": "roles.app",
        "name": "roles/app",
        "attributes": [
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Usuario que tiene el rol."
          },
          {
            "name": "iapp",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Identificador de la app en la que vale el rol."
          },
          {
            "name": "rol",
            "type": "varchar(80)",
            "key": "PK",
            "description": "Nombre del rol dentro de esa app (por ejemplo `admn_main`)."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se asignó el rol."
          }
        ],
        "description": "Tabla `id_roles_app`: un renglón por usuario, app y rol.",
        "group": "g_roles-globales-y-por-app_identidad-y-acceso"
      }
    ],
    "relations": [],
    "title": "Roles globales y por app · DER",
    "groups": [
      {
        "id": "g_roles-globales-y-por-app",
        "name": "Roles globales y por app · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_roles-globales-y-por-app_identidad-y-acceso",
        "name": "identidad y acceso",
        "hue": 190,
        "parent": "g_roles-globales-y-por-app",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/id-roles.svg) · [PNG](../999-Adjuntos/er/id-roles.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Roles globales y por app · Componentes",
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
        "name": "Roles globales y por app",
        "stereotype": "DER · identidad y acceso",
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
          "GET /roles/s/mios"
        ],
        "itemDescriptions": {
          "GET /roles/s/mios": "Devuelve los roles globales y por app del usuario de la sesión."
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

### mios · `GET /roles/s/mios`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "mios (GET /roles/s/mios)",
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
                "mios()"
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
            "label": "Propios (Roles globales y por app)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Roles globales y por app",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Roles globales y por app",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /roles/s/mios"
              ]
            },
            "description": "Devuelve los roles globales y por app del usuario de la sesión."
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
        "label": "DER · Roles globales y por app",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta mios()",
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
            "label": "Roles globales y por app",
            "kind": "class",
            "class": {
              "name": "RolesGlobalesYPorAppController",
              "stereotype": "ServerController",
              "methods": [
                "mios()"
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
        "label": "HTTP GET /roles/s/mios"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /roles/s/mios"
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
    "title": "mios (GET /roles/s/mios)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Roles globales y por app",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /roles/s/mios",
        "kind": "sync",
        "description": "Devuelve los roles globales y por app del usuario de la sesión."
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
        "label": "Ejecuta mios()",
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
import { rolesServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/index.ts";

const roles = createServer(rolesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [roles] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/index.ts";

const roles = createClient(rolesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Cómo se usa

- Los nombres de los roles los decide cada app (puede declarar su catálogo en la configuración); DER solo da el modelo y las herramientas.
- Al iniciar sesión, `conRoles` carga los roles en la sesión; `tieneRolGlobal` y `tieneRolEnApp` responden si alguien los tiene.
- `misRoles()` devuelve los roles de quien pregunta: `{ globales: ["root"], apps: { "7": ["admn_main"] } }`.

No depende de [[id-identity|identidad]] ni de [[id-permissions|permisos]]: los roles dicen **quién es** alguien; los permisos dicen **qué puede hacer** cada rol.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/02-identity/id-roles/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
