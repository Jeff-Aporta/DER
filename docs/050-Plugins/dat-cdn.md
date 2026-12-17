---
title: CDN
tags: [plugin, dat-cdn, der]
aliases: [dat-cdn, cdn, 230-CDN]
---

# CDN

## Qué resuelve

Comparte carpetas por HTTP sin publicar el repositorio: tú decides qué se sirve y desde dónde.

Plugin transversal (`src/03-plugins/04-datos/dat-cdn/`) para que un server **comparta carpetas por HTTP** sin hacer público su
repo: los bytes los pone el consumidor (`services.almacen`), el plugin decide el **prefijo** con el que se sirven,
valida la ruta y responde con su tipo MIME, su ETag y su caché.

Pensado para que otras apps **importen dinámicamente módulos por URL** con Deno (controladores de cliente, plugins de
reuso) contra APIs privadas.

## Cuándo usarlo

- Un servidor debe compartir carpetas por HTTP sin publicar su repositorio.
- Otras apps van a importar módulos por URL contra tu API privada.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/04-datos/dat-cdn/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { cdnPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";
```

## Entidades

Este plugin no guarda datos: no tiene entidades ni tablas.

## Columnas por entidad

Este plugin no guarda datos: no tiene columnas.

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/cdn/{prefijo}/{*ruta}` | `archivo` | pública | Lee un archivo de la carpeta con ese prefijo, con su tipo MIME, ETag y caché; con `If-None-Match` responde 304. Nunca lista directorios ni sale de la carpeta. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `carpetas` | lista | `[]` |
| `ttlSeg` | número | `3600` |
| `basePublica` | texto | — |
| `token` | texto | — |

| Campo | Qué es |
|---|---|
| `carpetas[]` | las carpetas a exponer: `{ ruta, prefijo?, nombre? }` (`ruta` es la ruta en el disco del consumidor) |
| `ttlSeg` | el `max-age` del `cache-control` (por defecto 3600) |
| `basePublica` | la URL pública base (informativa) |
| `token` | si está, las peticiones lo exigen (`?token=`) |

### Banderas de las entidades

Este plugin no guarda datos: no tiene banderas de entidad.

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 1: `GET /cdn/{prefijo}/{*ruta}` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "CDN · Componentes",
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
        "name": "CDN",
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
          "GET /cdn/{prefijo}/{*ruta}"
        ],
        "itemDescriptions": {
          "GET /cdn/{prefijo}/{*ruta}": "Lee un archivo de la carpeta con ese prefijo, con su tipo MIME, ETag y caché; con `If-None-Match` responde 304. Nunca lista directorios ni sale de la carpeta."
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

### archivo · `GET /cdn/{prefijo}/{*ruta}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "archivo (GET /cdn/{prefijo}/{*ruta})",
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
                "archivo()"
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
            "label": "Propios (CDN)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "CDN",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "CDN",
              "stereotype": "DER · datos",
              "items": [
                "GET /cdn/{prefijo}/{*ruta}"
              ]
            },
            "description": "Lee un archivo de la carpeta con ese prefijo, con su tipo MIME, ETag y caché; con `If-None-Match` responde 304. Nunca lista directorios ni sale de la carpeta."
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
        "label": "DER · CDN",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta archivo()",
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
            "label": "CDN",
            "kind": "class",
            "class": {
              "name": "CdnController",
              "stereotype": "ServerController",
              "methods": [
                "archivo()"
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
        "label": "HTTP GET /cdn/{prefijo}/{*ruta}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /cdn/{prefijo}/{*ruta}"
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
    "title": "archivo (GET /cdn/{prefijo}/{*ruta})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · CDN",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /cdn/{prefijo}/{*ruta}",
        "kind": "sync",
        "description": "Lee un archivo de la carpeta con ese prefijo, con su tipo MIME, ETag y caché; con `If-None-Match` responde 304. Nunca lista directorios ni sale de la carpeta."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta archivo()",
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
import { cdnServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

const cdn = createServer(cdnServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [cdn] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { cdnPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

const cdn = createClient(cdnPlugin, { baseUrl: "/api", headers: auth.headers });
```

### Consumo (otra app)

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { cdnPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

const cdn = createClient(cdnPlugin, { baseUrl: "https://api.miapp.com/api" });
const mod = await cdn.importar("iswc-diagrams", "index.ts");   // import() por URL
const url = cdn.url("iswc-diagrams", "index.ts");               // la URL pública
```

## Detalle y reglas

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cdnServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

const cdn = createServer(cdnServer, {
  db,
  cfg: { carpetas: [{ ruta: "dist/cdn/iswc-diagrams" }, { ruta: "dist/cdn/mi-app" }] },
  services: { almacen: miAlmacen },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [cdn] });
await router.seed();
```

### Servicios

| Servicio | Para qué |
|---|---|
| `almacen` | `leer(ruta)` → los bytes (`{ bytes, mime? }`) o `null` si no está. El plugin **no toca el disco** |
| `prefijo` | `(carpeta) => string`: la regla del prefijo. Por defecto, la unión de las DOS últimas carpetas |

### Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/cdn/{prefijo}/{*ruta}` | sirve el archivo (con su MIME, su ETag y su caché) |

La ruta del plugin es `cdn/<prefijo>/<ruta>`; en el JSON transversal se escribe con el comodín del espacio de nombres
(`path: "@plural/{prefijo}/{*ruta}"`): un comodín NO cambia la URL servida, sólo la compacta, y **todos son opcionales**.
La gramática completa está en [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

Con el `basePath` del router (`/api`) queda `/api/cdn/<prefijo>/<ruta>`, y
con el **gateway único del VPS** (`/<appid>/<resto>`) se sirve en `/<appid>/api/cdn/<prefijo>/<ruta>` (o
`/<appid>/cdn/<prefijo>/<ruta>` si la app sirve su API sin prefijo).

### Reglas

- El **prefijo** sale de la regla del consumidor; por defecto es la unión de las dos últimas carpetas
  (`dist/cdn/iswc-diagrams` → `cdn-iswc-diagrams`). Una carpeta puede fijar el suyo (`carpeta.prefijo`).
- Si **dos carpetas dan el mismo prefijo**, el registro falla: es un error de configuración.
- La ruta relativa se valida ANTES de leer: no puede ser absoluta, no puede llevar `..` y no puede salir de la carpeta
  (**path traversal**). Un directorio no se lista (no hay índice): lo que no es un archivo es un 404.
- Cada respuesta lleva su **ETag** (sha-256 del contenido) y `cache-control`; con `If-None-Match` se contesta **304**.
- `x-content-type-options: nosniff` siempre.

### Pruebas

`tests/plugins/04-datos/cdn-url.test.ts`: el prefijo por defecto y por callback, la colisión de prefijos, el path traversal, el
ETag (304) y la validación de la ruta.

### Frontera con la app

El plugin no sabe **qué** hay en la carpeta (una app, una biblioteca, un diagrama): sólo cómo servirla. Las carpetas que
sirve, sus nombres y su política de caché son de la app.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `230-CDN`.

## Código

La carpeta del plugin es `src/03-plugins/04-datos/dat-cdn/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
