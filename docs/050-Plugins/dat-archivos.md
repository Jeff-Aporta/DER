---
title: Archivos
tags: [plugin, dat-archivos, der]
aliases: [dat-archivos, archivos, 030-Archivos]
---

# Archivos

## Qué resuelve

Guarda archivos y carpetas como un disco, con URLs firmadas para descargar y la posibilidad de colgar un archivo de cualquier registro de la app.

Carpetas y archivos como en un sistema de ficheros, con CRUD, árbol, URLs firmadas y relación libre con cualquier tabla. DER no conoce ningún servicio de almacenamiento: el consumidor vincula un `AlmacenArchivos` con `subir`, `bajar` y `borrar`, y puede cambiarlo sin tocar nada más.

## Cuándo usarlo

- Tu app guarda archivos y carpetas como en un disco, con URLs firmadas para descargar.
- Quieres colgar un archivo de cualquier registro de la app.
- Piensas cambiar de servicio de almacenamiento sin tocar el resto.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/04-datos/dat-archivos/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { archivosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `archivos.carpeta` | `dat_carpetas` | `archivos/carpeta` · `archivos/s/carpetas` | completo | Una carpeta del árbol de archivos; puede colgar de otra carpeta y guarda su ruta completa. |
| `archivos.archivo` | `dat_archivos` | `archivo` · `archivos/s` | completo | Un archivo guardado en el almacén: sus metadatos, su clave de objeto y, opcionalmente, el registro de la app del que cuelga. |

## Columnas por entidad

### `dat_carpetas` (archivos.carpeta)

Tabla `dat_carpetas`: una fila por carpeta del árbol.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `icarpeta` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador de la carpeta: texto en base 36 que genera el motor y es la llave primaria. |
| `ipadre` | string | FK | sí | — | — | Carpeta que contiene a esta; nulo significa que cuelga de la raíz. |
| `nombre` | varchar(200) |  | no | — | — | Nombre de la carpeta. |
| `ruta` | varchar(1000) |  | no | — | — | Ruta completa de la carpeta desde la raíz. |
| `propietario_tipo` | varchar(20) |  | no | `"ninguno"` | — | Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`. |
| `propietario` | varchar(400) |  | sí | — | — | Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`. |
| `apporigin` | varchar(120) |  | sí | — | — | De qué app vino el alta del registro. |
| `iporigin` | varchar(64) |  | sí | — | — | Desde qué IP se hizo el alta del registro. |
| `fhcre` | datetime |  | sí | — | — | Cuándo se creó el registro. |
| `fhmod` | datetime |  | sí | — | — | Cuándo se modificó por última vez el registro. |

Relaciones:

- `padre` (muchos a uno) con `archivos.carpeta` por `ipadre` → `icarpeta`.

### `dat_archivos` (archivos.archivo)

Tabla `dat_archivos`: una fila por archivo guardado, con sus metadatos.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iarchivo` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador del archivo: texto en base 36 que genera el motor y es la llave primaria. |
| `icarpeta` | string | FK | sí | — | — | Carpeta que contiene el archivo; nulo significa la raíz. |
| `nombre` | varchar(200) |  | no | — | — | Nombre original del archivo (máximo 200 caracteres). |
| `clave` | varchar(400) | único | no | — | — | Clave única del objeto en el almacén, con forma `prefijo/año/mes/uuid-nombre`. |
| `mime` | varchar(120) |  | no | — | — | Tipo MIME del contenido. |
| `bytes` | int |  | no | — | — | Tamaño del archivo en bytes. |
| `ancho` | int |  | sí | — | — | Ancho en píxeles, si el archivo es una imagen o un video. |
| `alto` | int |  | sí | — | — | Alto en píxeles, si el archivo es una imagen o un video. |
| `duracion` | decimal |  | sí | — | — | Duración en segundos, si el archivo es de audio o video. |
| `origin` | varchar(60) |  | sí | — | — | Tabla u origen del registro del que cuelga el archivo (por ejemplo `errores`); junto a `idorigin` forma una relación libre sin llave foránea. |
| `idorigin` | varchar(120) |  | sí | — | — | Identificador del registro de `origin` del que cuelga el archivo. |
| `propietario_tipo` | varchar(20) |  | no | `"ninguno"` | — | Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`. |
| `propietario` | varchar(400) |  | sí | — | — | Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`. |
| `apporigin` | varchar(120) |  | sí | — | — | De qué app vino el alta del registro. |
| `iporigin` | varchar(64) |  | sí | — | — | Desde qué IP se hizo el alta del registro. |
| `fhcre` | datetime |  | sí | — | — | Cuándo se creó el registro. |
| `fhmod` | datetime |  | sí | — | — | Cuándo se modificó por última vez el registro. |

Relaciones:

- `carpeta` (muchos a uno) con `archivos.carpeta` por `icarpeta` → `icarpeta`.

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `archivos.carpeta` | `/archivos/s/carpetas` | `/archivos/carpeta/{icarpeta}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |
| `archivos.archivo` | `/archivos/s` | `/archivo/{iarchivo}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/archivos/s/subir` | `subirArchivo` | sesión y permiso | Sube un archivo con cuerpo binario (el mime va en `x-archivo-mime`) y devuelve el archivo con su URL firmada. |
| GET | `/archivo/{iarchivo}/url` | `urlArchivo` | sesión y permiso | Devuelve el archivo con una URL firmada de corta vida, que sirve en etiquetas `img` o `audio`. |
| GET | `/archivos/s/descarga` | `descargarArchivo` | pública | Descarga el contenido con una URL firmada (`clave`, `exp` y `sig`); es pública para que funcione en `img` y `audio`, que no mandan Authorization. |
| POST | `/archivo/{iarchivo}/mover` | `moverArchivo` | sesión y permiso | Cambia el archivo de carpeta; `null` lo lleva a la raíz. |
| GET | `/archivos/s/arbol` | `arbolArchivos` | sesión y permiso | Devuelve el contenido de una carpeta (o de la raíz): la carpeta, sus subcarpetas y sus archivos, filtrado por lo que la sesión puede ver. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `secret` | texto | — |
| `ttlSeg` | número | `900` |
| `maxMb` | número | `30` |

| Clave | Default | Qué es |
|---|---|---|
| `secret` | — | firma de las URLs (`env:`) |
| `ttlSeg` | 900 | vida de una URL firmada |
| `maxMb` | 30 | tamaño máximo sin política |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `archivos.carpeta` | sí | sí | todas | `prePost` |
| `archivos.archivo` | sí | sí | todas | `afterDelete` · `afterDeleteList` |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 1: `GET /archivos/s/descarga` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 16: `GET /archivos/carpeta/{icarpeta}`, `POST /archivos/carpeta`, `PUT /archivos/carpeta/{icarpeta}`, `DELETE /archivos/carpeta/{icarpeta}`, `GET /archivos/s/carpetas`, `GET /archivos/s/carpetas?q=<QuerySpec>`, … | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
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
        "id": "archivos.carpeta",
        "name": "archivos/carpeta",
        "attributes": [
          {
            "name": "icarpeta",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador de la carpeta: texto en base 36 que genera el motor y es la llave primaria."
          },
          {
            "name": "ipadre",
            "type": "varchar",
            "key": "FK",
            "description": "Carpeta que contiene a esta; nulo significa que cuelga de la raíz."
          },
          {
            "name": "nombre",
            "type": "varchar(200)",
            "description": "Nombre de la carpeta."
          },
          {
            "name": "ruta",
            "type": "varchar(1000)",
            "description": "Ruta completa de la carpeta desde la raíz."
          },
          {
            "name": "propietario_tipo",
            "type": "varchar(20)",
            "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
          },
          {
            "name": "propietario",
            "type": "varchar(400)",
            "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
          },
          {
            "name": "apporigin",
            "type": "varchar(120)",
            "description": "De qué app vino el alta del registro."
          },
          {
            "name": "iporigin",
            "type": "varchar(64)",
            "description": "Desde qué IP se hizo el alta del registro."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Cuándo se creó el registro."
          },
          {
            "name": "fhmod",
            "type": "datetime",
            "description": "Cuándo se modificó por última vez el registro."
          }
        ],
        "description": "Tabla `dat_carpetas`: una fila por carpeta del árbol.",
        "group": "g_archivos_datos"
      },
      {
        "id": "archivos.archivo",
        "name": "archivo",
        "attributes": [
          {
            "name": "iarchivo",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del archivo: texto en base 36 que genera el motor y es la llave primaria."
          },
          {
            "name": "icarpeta",
            "type": "varchar",
            "key": "FK",
            "description": "Carpeta que contiene el archivo; nulo significa la raíz."
          },
          {
            "name": "nombre",
            "type": "varchar(200)",
            "description": "Nombre original del archivo (máximo 200 caracteres)."
          },
          {
            "name": "clave",
            "type": "varchar(400)",
            "description": "Clave única del objeto en el almacén, con forma `prefijo/año/mes/uuid-nombre`."
          },
          {
            "name": "mime",
            "type": "varchar(120)",
            "description": "Tipo MIME del contenido."
          },
          {
            "name": "bytes",
            "type": "int",
            "description": "Tamaño del archivo en bytes."
          },
          {
            "name": "ancho",
            "type": "int",
            "description": "Ancho en píxeles, si el archivo es una imagen o un video."
          },
          {
            "name": "alto",
            "type": "int",
            "description": "Alto en píxeles, si el archivo es una imagen o un video."
          },
          {
            "name": "duracion",
            "type": "decimal",
            "description": "Duración en segundos, si el archivo es de audio o video."
          },
          {
            "name": "origin",
            "type": "varchar(60)",
            "description": "Tabla u origen del registro del que cuelga el archivo (por ejemplo `errores`); junto a `idorigin` forma una relación libre sin llave foránea."
          },
          {
            "name": "idorigin",
            "type": "varchar(120)",
            "description": "Identificador del registro de `origin` del que cuelga el archivo."
          },
          {
            "name": "propietario_tipo",
            "type": "varchar(20)",
            "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
          },
          {
            "name": "propietario",
            "type": "varchar(400)",
            "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
          },
          {
            "name": "apporigin",
            "type": "varchar(120)",
            "description": "De qué app vino el alta del registro."
          },
          {
            "name": "iporigin",
            "type": "varchar(64)",
            "description": "Desde qué IP se hizo el alta del registro."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Cuándo se creó el registro."
          },
          {
            "name": "fhmod",
            "type": "datetime",
            "description": "Cuándo se modificó por última vez el registro."
          }
        ],
        "description": "Tabla `dat_archivos`: una fila por archivo guardado, con sus metadatos.",
        "group": "g_archivos_datos"
      }
    ],
    "relations": [
      {
        "id": "archivos.carpeta.padre",
        "from": "archivos.carpeta",
        "to": "archivos.carpeta",
        "fromCard": "many",
        "toCard": "one",
        "label": "N a 1 · padre",
        "identifying": false
      },
      {
        "id": "archivos.archivo.carpeta",
        "from": "archivos.archivo",
        "to": "archivos.carpeta",
        "fromCard": "many",
        "toCard": "one",
        "label": "N a 1 · carpeta",
        "identifying": false
      }
    ],
    "title": "Archivos · DER",
    "groups": [
      {
        "id": "g_archivos",
        "name": "Archivos · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_archivos_datos",
        "name": "datos",
        "hue": 190,
        "parent": "g_archivos",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/dat-archivos.svg) · [PNG](../999-Adjuntos/er/dat-archivos.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Archivos · Componentes",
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
        "name": "Archivos",
        "stereotype": "DER · datos",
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
        "id": "grp-archivos-carpeta",
        "name": "archivos/s/carpetas",
        "stereotype": "dat_carpetas",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /archivos/carpeta/{icarpeta}",
          "POST /archivos/carpeta",
          "PUT /archivos/carpeta/{icarpeta}",
          "DELETE /archivos/carpeta/{icarpeta}",
          "GET /archivos/s/carpetas",
          "GET /archivos/s/carpetas?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-archivos-archivo",
        "name": "archivos/s",
        "stereotype": "dat_archivos",
        "package": "pkg-api",
        "x": 380,
        "y": 230,
        "w": 420,
        "h": 90,
        "items": [
          "GET /archivo/{iarchivo}",
          "POST /archivo",
          "PUT /archivo/{iarchivo}",
          "DELETE /archivo/{iarchivo}",
          "GET /archivos/s",
          "GET /archivos/s?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 340,
        "w": 420,
        "h": 90,
        "items": [
          "POST /archivos/s/subir",
          "GET /archivo/{iarchivo}/url",
          "GET /archivos/s/descarga",
          "POST /archivo/{iarchivo}/mover",
          "GET /archivos/s/arbol"
        ],
        "itemDescriptions": {
          "POST /archivos/s/subir": "Sube un archivo con cuerpo binario (el mime va en `x-archivo-mime`) y devuelve el archivo con su URL firmada.",
          "GET /archivo/{iarchivo}/url": "Devuelve el archivo con una URL firmada de corta vida, que sirve en etiquetas `img` o `audio`.",
          "GET /archivos/s/descarga": "Descarga el contenido con una URL firmada (`clave`, `exp` y `sig`); es pública para que funcione en `img` y `audio`, que no mandan Authorization.",
          "POST /archivo/{iarchivo}/mover": "Cambia el archivo de carpeta; `null` lo lleva a la raíz.",
          "GET /archivos/s/arbol": "Devuelve el contenido de una carpeta (o de la raíz): la carpeta, sus subcarpetas y sus archivos, filtrado por lo que la sesión puede ver."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-archivos-carpeta",
        "label": "HTTP"
      },
      {
        "from": "grp-archivos-carpeta",
        "to": "db",
        "label": "SQL"
      },
      {
        "from": "app",
        "to": "grp-archivos-archivo",
        "label": "HTTP"
      },
      {
        "from": "grp-archivos-archivo",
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

### post · `POST /archivos/carpeta`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /archivos/carpeta)",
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
            "label": "ClientController(archivos/s/carpetas)",
            "kind": "class",
            "class": {
              "name": "ArchivosSCarpetasClient",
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "archivos/s/carpetas",
              "stereotype": "DER · datos",
              "items": [
                "POST /archivos/carpeta"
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
        "label": "DER · ServerController(archivos/s/carpetas)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de archivos/carpeta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "h-prepost",
            "label": "Verificación prePost (texto = 400)",
            "icon": "mdi:filter-check-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en dat_carpetas",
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
            "label": "ServerController(archivos/s/carpetas)",
            "kind": "class",
            "class": {
              "name": "ArchivosSCarpetasController",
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
            "id": "archivos-datos",
            "label": "Archivos · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_carpetas",
            "kind": "tableder",
            "group": "archivos-datos",
            "table": {
              "name": "dat_carpetas",
              "attributes": [
                {
                  "name": "icarpeta",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador de la carpeta: texto en base 36 que genera el motor y es la llave primaria."
                },
                {
                  "name": "ipadre",
                  "type": "string",
                  "key": "FK",
                  "description": "Carpeta que contiene a esta; nulo significa que cuelga de la raíz."
                },
                {
                  "name": "nombre",
                  "type": "varchar(200)",
                  "description": "Nombre de la carpeta."
                },
                {
                  "name": "ruta",
                  "type": "varchar(1000)",
                  "description": "Ruta completa de la carpeta desde la raíz."
                },
                {
                  "name": "propietario_tipo",
                  "type": "varchar(20)",
                  "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
                },
                {
                  "name": "propietario",
                  "type": "varchar(400)",
                  "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
                },
                {
                  "name": "apporigin",
                  "type": "varchar(120)",
                  "description": "De qué app vino el alta del registro."
                },
                {
                  "name": "iporigin",
                  "type": "varchar(64)",
                  "description": "Desde qué IP se hizo el alta del registro."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Cuándo se creó el registro."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Cuándo se modificó por última vez el registro."
                }
              ]
            },
            "description": "Tabla `dat_carpetas`: una fila por carpeta del árbol."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /archivos/carpeta"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /archivos/carpeta"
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
    "title": "post (POST /archivos/carpeta)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(archivos/s/carpetas)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(archivos/s/carpetas)",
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
        "label": "POST /archivos/carpeta",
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
        "label": "Valida el cuerpo con el molde Zod de archivos/carpeta (400)",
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
        "label": "INSERT · Inserta en dat_carpetas",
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

### list · `GET /archivos/s/carpetas`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /archivos/s/carpetas)",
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
            "label": "ClientController(archivos/s/carpetas)",
            "kind": "class",
            "class": {
              "name": "ArchivosSCarpetasClient",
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "archivos/s/carpetas",
              "stereotype": "DER · datos",
              "items": [
                "GET /archivos/s/carpetas"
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
        "label": "DER · ServerController(archivos/s/carpetas)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_carpetas",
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
            "label": "ServerController(archivos/s/carpetas)",
            "kind": "class",
            "class": {
              "name": "ArchivosSCarpetasController",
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
            "id": "archivos-datos",
            "label": "Archivos · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_carpetas",
            "kind": "tableder",
            "group": "archivos-datos",
            "table": {
              "name": "dat_carpetas",
              "attributes": [
                {
                  "name": "icarpeta",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador de la carpeta: texto en base 36 que genera el motor y es la llave primaria."
                },
                {
                  "name": "ipadre",
                  "type": "string",
                  "key": "FK",
                  "description": "Carpeta que contiene a esta; nulo significa que cuelga de la raíz."
                },
                {
                  "name": "nombre",
                  "type": "varchar(200)",
                  "description": "Nombre de la carpeta."
                },
                {
                  "name": "ruta",
                  "type": "varchar(1000)",
                  "description": "Ruta completa de la carpeta desde la raíz."
                },
                {
                  "name": "propietario_tipo",
                  "type": "varchar(20)",
                  "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
                },
                {
                  "name": "propietario",
                  "type": "varchar(400)",
                  "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
                },
                {
                  "name": "apporigin",
                  "type": "varchar(120)",
                  "description": "De qué app vino el alta del registro."
                },
                {
                  "name": "iporigin",
                  "type": "varchar(64)",
                  "description": "Desde qué IP se hizo el alta del registro."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Cuándo se creó el registro."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Cuándo se modificó por última vez el registro."
                }
              ]
            },
            "description": "Tabla `dat_carpetas`: una fila por carpeta del árbol."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /archivos/s/carpetas"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /archivos/s/carpetas"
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
    "title": "list (GET /archivos/s/carpetas)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(archivos/s/carpetas)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(archivos/s/carpetas)",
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
        "label": "GET /archivos/s/carpetas",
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
        "label": "SELECT · Lee en dat_carpetas",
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

### post · `POST /archivo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /archivo)",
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
            "label": "ClientController(archivos/s)",
            "kind": "class",
            "class": {
              "name": "ArchivosSClient",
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "archivos/s",
              "stereotype": "DER · datos",
              "items": [
                "POST /archivo"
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
        "label": "DER · ServerController(archivos/s)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de archivo (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en dat_archivos",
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
            "label": "ServerController(archivos/s)",
            "kind": "class",
            "class": {
              "name": "ArchivosSController",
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
            "id": "archivos-datos",
            "label": "Archivos · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_archivos",
            "kind": "tableder",
            "group": "archivos-datos",
            "table": {
              "name": "dat_archivos",
              "attributes": [
                {
                  "name": "iarchivo",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador del archivo: texto en base 36 que genera el motor y es la llave primaria."
                },
                {
                  "name": "icarpeta",
                  "type": "string",
                  "key": "FK",
                  "description": "Carpeta que contiene el archivo; nulo significa la raíz."
                },
                {
                  "name": "nombre",
                  "type": "varchar(200)",
                  "description": "Nombre original del archivo (máximo 200 caracteres)."
                },
                {
                  "name": "clave",
                  "type": "varchar(400)",
                  "description": "Clave única del objeto en el almacén, con forma `prefijo/año/mes/uuid-nombre`."
                },
                {
                  "name": "mime",
                  "type": "varchar(120)",
                  "description": "Tipo MIME del contenido."
                },
                {
                  "name": "bytes",
                  "type": "int",
                  "description": "Tamaño del archivo en bytes."
                },
                {
                  "name": "ancho",
                  "type": "int",
                  "description": "Ancho en píxeles, si el archivo es una imagen o un video."
                },
                {
                  "name": "alto",
                  "type": "int",
                  "description": "Alto en píxeles, si el archivo es una imagen o un video."
                },
                {
                  "name": "duracion",
                  "type": "decimal",
                  "description": "Duración en segundos, si el archivo es de audio o video."
                },
                {
                  "name": "origin",
                  "type": "varchar(60)",
                  "description": "Tabla u origen del registro del que cuelga el archivo (por ejemplo `errores`); junto a `idorigin` forma una relación libre sin llave foránea."
                },
                {
                  "name": "idorigin",
                  "type": "varchar(120)",
                  "description": "Identificador del registro de `origin` del que cuelga el archivo."
                },
                {
                  "name": "propietario_tipo",
                  "type": "varchar(20)",
                  "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
                },
                {
                  "name": "propietario",
                  "type": "varchar(400)",
                  "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
                },
                {
                  "name": "apporigin",
                  "type": "varchar(120)",
                  "description": "De qué app vino el alta del registro."
                },
                {
                  "name": "iporigin",
                  "type": "varchar(64)",
                  "description": "Desde qué IP se hizo el alta del registro."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Cuándo se creó el registro."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Cuándo se modificó por última vez el registro."
                }
              ]
            },
            "description": "Tabla `dat_archivos`: una fila por archivo guardado, con sus metadatos."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /archivo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /archivo"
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
    "title": "post (POST /archivo)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(archivos/s)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(archivos/s)",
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
        "label": "POST /archivo",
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
        "label": "Valida el cuerpo con el molde Zod de archivo (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "P",
        "label": "INSERT · Inserta en dat_archivos",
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

### list · `GET /archivos/s`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /archivos/s)",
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
            "label": "ClientController(archivos/s)",
            "kind": "class",
            "class": {
              "name": "ArchivosSClient",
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "archivos/s",
              "stereotype": "DER · datos",
              "items": [
                "GET /archivos/s"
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
        "label": "DER · ServerController(archivos/s)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_archivos",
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
            "label": "ServerController(archivos/s)",
            "kind": "class",
            "class": {
              "name": "ArchivosSController",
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
            "id": "archivos-datos",
            "label": "Archivos · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_archivos",
            "kind": "tableder",
            "group": "archivos-datos",
            "table": {
              "name": "dat_archivos",
              "attributes": [
                {
                  "name": "iarchivo",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador del archivo: texto en base 36 que genera el motor y es la llave primaria."
                },
                {
                  "name": "icarpeta",
                  "type": "string",
                  "key": "FK",
                  "description": "Carpeta que contiene el archivo; nulo significa la raíz."
                },
                {
                  "name": "nombre",
                  "type": "varchar(200)",
                  "description": "Nombre original del archivo (máximo 200 caracteres)."
                },
                {
                  "name": "clave",
                  "type": "varchar(400)",
                  "description": "Clave única del objeto en el almacén, con forma `prefijo/año/mes/uuid-nombre`."
                },
                {
                  "name": "mime",
                  "type": "varchar(120)",
                  "description": "Tipo MIME del contenido."
                },
                {
                  "name": "bytes",
                  "type": "int",
                  "description": "Tamaño del archivo en bytes."
                },
                {
                  "name": "ancho",
                  "type": "int",
                  "description": "Ancho en píxeles, si el archivo es una imagen o un video."
                },
                {
                  "name": "alto",
                  "type": "int",
                  "description": "Alto en píxeles, si el archivo es una imagen o un video."
                },
                {
                  "name": "duracion",
                  "type": "decimal",
                  "description": "Duración en segundos, si el archivo es de audio o video."
                },
                {
                  "name": "origin",
                  "type": "varchar(60)",
                  "description": "Tabla u origen del registro del que cuelga el archivo (por ejemplo `errores`); junto a `idorigin` forma una relación libre sin llave foránea."
                },
                {
                  "name": "idorigin",
                  "type": "varchar(120)",
                  "description": "Identificador del registro de `origin` del que cuelga el archivo."
                },
                {
                  "name": "propietario_tipo",
                  "type": "varchar(20)",
                  "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
                },
                {
                  "name": "propietario",
                  "type": "varchar(400)",
                  "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
                },
                {
                  "name": "apporigin",
                  "type": "varchar(120)",
                  "description": "De qué app vino el alta del registro."
                },
                {
                  "name": "iporigin",
                  "type": "varchar(64)",
                  "description": "Desde qué IP se hizo el alta del registro."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Cuándo se creó el registro."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Cuándo se modificó por última vez el registro."
                }
              ]
            },
            "description": "Tabla `dat_archivos`: una fila por archivo guardado, con sus metadatos."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /archivos/s"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /archivos/s"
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
    "title": "list (GET /archivos/s)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(archivos/s)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(archivos/s)",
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
        "label": "GET /archivos/s",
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
        "label": "SELECT · Lee en dat_archivos",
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

### subirArchivo · `POST /archivos/s/subir`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "subirArchivo (POST /archivos/s/subir)",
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
                "subirArchivo()"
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Archivos",
              "stereotype": "DER · datos",
              "items": [
                "POST /archivos/s/subir"
              ]
            },
            "description": "Sube un archivo con cuerpo binario (el mime va en `x-archivo-mime`) y devuelve el archivo con su URL firmada."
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
        "label": "DER · Archivos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta subirArchivo()",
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
            "label": "Archivos",
            "kind": "class",
            "class": {
              "name": "ArchivosController",
              "stereotype": "ServerController",
              "methods": [
                "subirArchivo()"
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
        "label": "HTTP POST /archivos/s/subir"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /archivos/s/subir"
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
    "title": "subirArchivo (POST /archivos/s/subir)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Archivos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /archivos/s/subir",
        "kind": "sync",
        "description": "Sube un archivo con cuerpo binario (el mime va en `x-archivo-mime`) y devuelve el archivo con su URL firmada."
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
        "label": "Ejecuta subirArchivo()",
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

### urlArchivo · `GET /archivo/{iarchivo}/url`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "urlArchivo (GET /archivo/{iarchivo}/url)",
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
                "urlArchivo()"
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Archivos",
              "stereotype": "DER · datos",
              "items": [
                "GET /archivo/{iarchivo}/url"
              ]
            },
            "description": "Devuelve el archivo con una URL firmada de corta vida, que sirve en etiquetas `img` o `audio`."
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
        "label": "DER · Archivos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta urlArchivo()",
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
            "label": "Archivos",
            "kind": "class",
            "class": {
              "name": "ArchivosController",
              "stereotype": "ServerController",
              "methods": [
                "urlArchivo()"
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
        "label": "HTTP GET /archivo/{iarchivo}/url"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /archivo/{iarchivo}/url"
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
    "title": "urlArchivo (GET /archivo/{iarchivo}/url)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Archivos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /archivo/{iarchivo}/url",
        "kind": "sync",
        "description": "Devuelve el archivo con una URL firmada de corta vida, que sirve en etiquetas `img` o `audio`."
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
        "label": "Ejecuta urlArchivo()",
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

### descargarArchivo · `GET /archivos/s/descarga`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "descargarArchivo (GET /archivos/s/descarga)",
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
                "descargarArchivo()"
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Archivos",
              "stereotype": "DER · datos",
              "items": [
                "GET /archivos/s/descarga"
              ]
            },
            "description": "Descarga el contenido con una URL firmada (`clave`, `exp` y `sig`); es pública para que funcione en `img` y `audio`, que no mandan Authorization."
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
        "label": "DER · Archivos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta descargarArchivo()",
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
            "label": "Archivos",
            "kind": "class",
            "class": {
              "name": "ArchivosController",
              "stereotype": "ServerController",
              "methods": [
                "descargarArchivo()"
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
        "label": "HTTP GET /archivos/s/descarga"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /archivos/s/descarga"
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
    "title": "descargarArchivo (GET /archivos/s/descarga)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Archivos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /archivos/s/descarga",
        "kind": "sync",
        "description": "Descarga el contenido con una URL firmada (`clave`, `exp` y `sig`); es pública para que funcione en `img` y `audio`, que no mandan Authorization."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta descargarArchivo()",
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

### moverArchivo · `POST /archivo/{iarchivo}/mover`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "moverArchivo (POST /archivo/{iarchivo}/mover)",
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
                "moverArchivo()"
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Archivos",
              "stereotype": "DER · datos",
              "items": [
                "POST /archivo/{iarchivo}/mover"
              ]
            },
            "description": "Cambia el archivo de carpeta; `null` lo lleva a la raíz."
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
        "label": "DER · Archivos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta moverArchivo()",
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
            "label": "Archivos",
            "kind": "class",
            "class": {
              "name": "ArchivosController",
              "stereotype": "ServerController",
              "methods": [
                "moverArchivo()"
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
        "label": "HTTP POST /archivo/{iarchivo}/mover"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /archivo/{iarchivo}/mover"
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
    "title": "moverArchivo (POST /archivo/{iarchivo}/mover)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Archivos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /archivo/{iarchivo}/mover",
        "kind": "sync",
        "description": "Cambia el archivo de carpeta; `null` lo lleva a la raíz."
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
        "label": "Ejecuta moverArchivo()",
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

### arbolArchivos · `GET /archivos/s/arbol`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "arbolArchivos (GET /archivos/s/arbol)",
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
                "arbolArchivos()"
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
            "label": "Propios (Archivos)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Archivos",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Archivos",
              "stereotype": "DER · datos",
              "items": [
                "GET /archivos/s/arbol"
              ]
            },
            "description": "Devuelve el contenido de una carpeta (o de la raíz): la carpeta, sus subcarpetas y sus archivos, filtrado por lo que la sesión puede ver."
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
        "label": "DER · Archivos",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta arbolArchivos()",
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
            "label": "Archivos",
            "kind": "class",
            "class": {
              "name": "ArchivosController",
              "stereotype": "ServerController",
              "methods": [
                "arbolArchivos()"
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
        "label": "HTTP GET /archivos/s/arbol"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /archivos/s/arbol"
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
    "title": "arbolArchivos (GET /archivos/s/arbol)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Archivos",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /archivos/s/arbol",
        "kind": "sync",
        "description": "Devuelve el contenido de una carpeta (o de la raíz): la carpeta, sus subcarpetas y sus archivos, filtrado por lo que la sesión puede ver."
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
        "label": "Ejecuta arbolArchivos()",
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
import { archivosServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";

const archivos = createServer(archivosServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [archivos] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { archivosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";

const archivos = createClient(archivosPlugin, { baseUrl: "/api", headers: auth.headers });
```

### Ejemplos de uso

- **Adjuntos de un chat**: `origin` = el plugin del chat e `idorigin` = el id del mensaje; el mensaje guarda el `iarchivo` y la URL.
- **Foto de perfil**: `origin` = la app e `idorigin` = el usuario; la foto anterior se borra con `olvidarDe` antes de guardar la nueva.
- **Archivos con caducidad**: con el almacén en disco (`discoAlmacen`) y su purga (`purgarDisco`), los objetos viejos se borran solos; la app renueva la URL firmada cada vez que la muestra.

## Detalle y reglas

### Entidades

| Entidad | Tabla | Columnas propias | pk |
|---|---|---|---|
| `carpetas` | `dat_carpetas` | `icarpeta`, `ipadre`, `nombre`, `ruta` | `icarpeta`: texto en base 36 (`b36`) |
| `archivos` | `dat_archivos` | `iarchivo`, `icarpeta`, `nombre`, `clave`, `mime`, `bytes`, `ancho`, `alto`, `duracion`, `origin`, `idorigin` | `iarchivo`: texto en base 36 (`b36`) |

Las dos llevan las columnas de auditoría: `propietario_tipo`, `propietario`, `apporigin`, `iporigin`, `fhcre` y `fhmod`.

**Ids en base 36:** las pk `icarpeta` e `iarchivo` son **texto** con la bandera `b36`: las **genera el motor** (un contador
por entidad) y guarda el número en base 36 (`1`, `2`… `9`, `a`… `z`, `10`…), así que el cliente nunca las manda. Son las
que van en la URL (`archivo/{iarchivo}`, `archivos/carpeta/{icarpeta}`) y las que se filtran y ordenan por la **secuencia
numérica** (el texto base 36 no ordena: `"10"` va antes que `"9"`). Las FKs siguen al mismo tipo: `dat_archivos.icarpeta`
(apunta a `dat_carpetas.icarpeta`) y `dat_carpetas.ipadre` (el árbol) son texto.

**Relación libre:** `origin` nombra la tabla u origen y `idorigin` la fila (`errores` / `h`, el id del error en base 36). Índice por `(origin, idorigin)`. No hay FK rígida: cualquier tabla presente o futura se relaciona sin migrar.

**Propiedad:** el dueño puede ser un usuario, una página (`propietario_tipo: "pagina"`, con su ruta) o nadie.

### Flujo de una subida

[![Flujo de una subida](../999-Adjuntos/010-Diagramas/subida-archivo.svg)](../999-Adjuntos/010-Diagramas/subida-archivo.svg)

La clave queda `<prefijo>/<año>/<mes>/<uuid>-<nombre seguro>`.

Las rutas del plugin se escriben en el JSON transversal con los **comodines** de la gramática (`@ # $ %`): el espacio de
nombres del plugin (`@name`, `@singular`, `@plural`) y el de cada entidad (`@<clave>#plural`). Un comodín NO cambia la
URL servida: sólo la compacta, y **todos son opcionales**. La gramática completa está en
[[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

### Descarga

`publico(fila, ctx)` da una URL `archivos/s/descarga?clave=&exp=&sig=` firmada con HMAC-SHA256 y `ttlSeg` de vida (900 por defecto). Es pública para que sirva en `<img>` y `<audio>`, que no mandan `Authorization`.

### Para un explorador de archivos

`GET archivos/s/arbol[?icarpeta=]` devuelve `{ carpeta, carpetas, archivos }` ya filtrado por lo que la sesión puede ver (el `icarpeta` de la query es el id en base 36 de la carpeta; sin él, la raíz). Con eso, `mover` y el CRUD de carpetas, un web component puede pintar carpetas y archivos sin más endpoints.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `030-Archivos`.

## Código

La carpeta del plugin es `src/03-plugins/04-datos/dat-archivos/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
