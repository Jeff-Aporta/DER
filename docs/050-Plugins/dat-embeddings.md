---
title: Embeddings
tags: [plugin, dat-embeddings, der]
aliases: [dat-embeddings, embeddings, 020-Embeddings]
---

# Embeddings

## Qué resuelve

Busca por significado y no solo por palabras: guarda los embeddings de los textos (sin repetir llamadas al modelo) y los compara.

La búsqueda por embeddings es estándar en DER. En el server los embeddings son una **caché simple**: si la huella del texto ya está, se incrementa y se devuelve sin llamar al modelo. Es un plugin JSON como identidad y permisos: `createClient(embeddings, ...)` y `createServer(embeddingsServer, { db, cfg, services })`.

## Cuándo usarlo

- Quieres buscar por significado y no solo por palabras.
- Quieres no repetir llamadas al modelo de embeddings para un mismo texto.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/04-datos/dat-embeddings/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { embeddings as embeddingsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `embeddings.cache` | `dat_embeddings_cache` | `embeddings/entrada` · `embeddings/s/entradas` | solo lectura | Una fila de la caché de embeddings por referencia y huella de texto; guarda el vector reducido sin guardar el texto. |
| `embeddings.proyeccion` | `dat_embeddings_proyecciones` | `embeddings/proyeccion` · `embeddings/s/proyecciones` | solo lectura | La reducción de dimensiones aplicada a un modelo, guardada para repetirla igual en documentos y consultas. |
| `embeddings.contador` | `dat_embeddings_contadores` | `embeddings/contador` · `embeddings/s/contadores` | solo lectura | Contadores acumulados de aciertos, fallos y purgas por modelo, dimensiones, tipo y entidad. |
| `embeddings.cursor` | `dat_embeddings_cursores` | `embeddings/cursor` · `embeddings/s/cursores` | solo lectura | El avance de la alimentación periódica de la caché, uno por entidad. |
| `embeddings.usuario` | `dat_embeddings_usuarios` | `embeddings/usuario` · `embeddings/s/usuarios` | solo lectura | El perfil embebido de un usuario: su vector, su modelo y sus preferencias. |

## Columnas por entidad

### `dat_embeddings_cache` (embeddings.cache)

Tabla `dat_embeddings_cache`: una fila por referencia y huella, con el vector reducido.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `icache` | int | PK | no | — | — | Identificador autoincremental de la fila de caché. |
| `huella` | varchar(64) |  | no | — | — | SHA-256 del texto canónico; si ya existe, se devuelve el vector sin llamar al modelo. |
| `modelo` | varchar(120) |  | no | — | — | Modelo de embeddings con que se calculó el vector. |
| `dims` | int |  | no | — | — | Dimensiones del vector guardado (tras la reducción). |
| `iproyeccion` | varchar(40) |  | no | — | — | Proyección aplicada al vector, que apunta a la tabla de proyecciones. |
| `tipo` | varchar(20) |  | no | — | — | Si la fila es un `documento` o una `consulta`. |
| `entidad` | varchar(120) |  | no | — | — | Entidad (en plural) a la que pertenece la referencia; `*` si es una consulta sin entidad. |
| `id` | varchar(200) |  | no | — | — | Identificador del registro de la entidad, en texto tal como lo da la entidad de origen; vacío en las consultas. |
| `vector` | text |  | no | — | — | Vector codificado en texto; columna oculta. |
| `bytes` | int |  | no | — | — | Tamaño en bytes de la fila de caché. |
| `hits` | int |  | no | `0` | — | Veces que la fila se reutilizó sin llamar al modelo. |
| `fultimohit` | datetime |  | sí | — | — | Fecha y hora del último uso de la fila; se usa para purgar lo que no tiene hits. |
| `fcreado` | datetime |  | no | — | — | Fecha y hora en que se creó la fila. |

### `dat_embeddings_proyecciones` (embeddings.proyeccion)

Tabla `dat_embeddings_proyecciones`: una fila por reducción aplicada.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iproyeccion` | varchar(40) | PK | no | — | — | Identificador derivado de los parámetros de la proyección; es la llave primaria. |
| `modelo` | varchar(120) |  | no | — | — | Modelo de embeddings al que se aplica la proyección. |
| `dimsorigen` | int |  | no | — | — | Dimensiones originales del modelo. |
| `dims` | int |  | no | — | — | Dimensiones resultantes tras la reducción. |
| `decimales` | int |  | sí | — | — | Decimales a los que se redondea cada componente; nulo si se guarda en float32. |
| `metodo` | varchar(20) |  | no | — | — | Método de reducción: `aleatoria`, `truncar` o `ninguna`. |
| `semilla` | bigint |  | no | — | — | Semilla que define la matriz de la proyección aleatoria (0 en los demás métodos). |
| `version` | int |  | no | — | — | Versión del algoritmo de proyección; cambia si el algoritmo cambia. |
| `fcreado` | datetime |  | no | — | — | Fecha y hora en que se registró la proyección. |

### `dat_embeddings_contadores` (embeddings.contador)

Tabla `dat_embeddings_contadores`: contadores acumulados por modelo, dimensiones, tipo y entidad.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `modelo` | varchar(120) | PK | no | — | — | Modelo de embeddings al que se refiere el contador. |
| `dims` | int | PK | no | — | — | Dimensiones del vector del contador. |
| `tipo` | varchar(20) | PK | no | — | — | Si el contador es de `documento` o de `consulta`. |
| `entidad` | varchar(120) | PK | no | — | — | Entidad (en plural) a la que se refiere el contador. |
| `hits` | int |  | no | `0` | — | Veces acumuladas que se reutilizó un vector de la caché. |
| `misses` | int |  | no | `0` | — | Veces acumuladas que hubo que llamar al modelo por no estar en la caché. |
| `purgadas` | int |  | no | `0` | — | Filas acumuladas que la purga eliminó. |
| `factualizado` | datetime |  | no | — | — | Fecha y hora de la última actualización del contador. |

### `dat_embeddings_cursores` (embeddings.cursor)

Tabla `dat_embeddings_cursores`: una fila por entidad con el avance de la alimentación.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `entidad` | varchar(120) | PK | no | — | — | Entidad (plural) que se está alimentando; es la llave primaria. |
| `cursor` | varchar(200) |  | sí | — | — | Posición hasta donde la alimentación periódica ya procesó la entidad; la siguiente tanda sigue desde aquí. |
| `factualizado` | datetime |  | no | — | — | Fecha y hora en que se movió el cursor por última vez. |

### `dat_embeddings_usuarios` (embeddings.usuario)

Tabla `dat_embeddings_usuarios`: una fila por usuario con su perfil embebido; vive en la base principal y no caduca por antigüedad.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario dueño del perfil (el mismo id de la entidad de usuarios); es la llave primaria. |
| `vector` | text |  | sí | — | — | Vector del perfil codificado en base64url, ya proyectado; es nulo si el perfil perdió el vector por inactividad. |
| `dims` | int |  | no | `0` | — | Dimensiones del vector del perfil; 0 cuando el perfil no tiene vector. |
| `modelo` | varchar(120) |  | sí | — | — | Modelo de embeddings con que se calculó el vector del perfil. |
| `preferencias` | json |  | sí | — | — | JSON libre con las preferencias del usuario (categorías, productos, etc.) que acompañan al perfil. |
| `fhactualizado` | datetime |  | sí | — | — | Fecha y hora de la última escritura del perfil. |
| `fhinteraccion` | datetime |  | sí | — | — | Fecha y hora de la última interacción del usuario; con ella se decide cuándo pierde el vector por inactividad. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `embeddings.cache` | `/embeddings/s/entradas` | `/embeddings/entrada/{icache}` | listar · consultar (`?q=`) | sesión y permiso |
| `embeddings.proyeccion` | `/embeddings/s/proyecciones` | `/embeddings/proyeccion/{iproyeccion}` | leer · listar · consultar (`?q=`) | sesión y permiso |
| `embeddings.contador` | `/embeddings/s/contadores` | `/embeddings/contador/{modelo}/{dims}/{tipo}/{entidad}` | leer · listar · consultar (`?q=`) | sesión y permiso |
| `embeddings.cursor` | `/embeddings/s/cursores` | `/embeddings/cursor/{entidad}` | leer · listar · consultar (`?q=`) | sesión y permiso |
| `embeddings.usuario` | `/embeddings/s/usuarios` | `/embeddings/usuario/{iusuario}` | leer · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/embeddings/s/embeber` | `embeber` | sesión y permiso | Calcula los vectores reducidos de una lista de textos reutilizando la caché por huella y llamando al modelo solo por los que faltan. |
| POST | `/embeddings/s/buscar` | `buscar` | sesión y permiso | Busca por una consulta: primero coincidencias exactas o por contenido, luego por similitud de embeddings, y devuelve entidad, id, puntaje y origen. |
| GET | `/embeddings/s/estadisticas` | `estadisticas` | sesión y permiso | Devuelve aciertos, fallos, tasa, filas, bytes y purgadas, en total, por modelo y por referencia. |
| POST | `/embeddings/s/purgar` | `purgar` | sesión y permiso | Ejecuta la purga de la caché bajo demanda; con `simular` informa lo que borraría sin borrar. |
| GET | `/embeddings/s/reglas` | `reglas` | sesión y permiso | Explica las reglas de purga vigentes: el orden efectivo, sus errores contra las entidades y las proyecciones. |
| POST | `/embeddings/s/alimentar` | `alimentar` | sesión y permiso | Procesa una tanda de registros por entidad desde su cursor para llenar la caché. |
| POST | `/embeddings/s/usuarios/perfil` | `perfil` | sesión y permiso | Crea o actualiza el perfil embebido de un usuario (a partir de textos o de un vector) y sus preferencias. |
| POST | `/embeddings/s/usuarios/similares` | `similares` | sesión y permiso | Devuelve los usuarios más parecidos a uno dado por coseno, con sus preferencias. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `modeloDefecto` | texto | — |
| `modelos` | mapa | — |
| `normalizacion` | objeto | — |
| `alimentacion` | mapa | — |
| `busqueda` | objeto | — |
| `purga` | objeto | — |
| `db` | texto | — |
| `ruta` | texto | — |
| `usuarios` | objeto | — |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `embeddings.cache` | sí | no | `list` · `query` · `doc` | — |
| `embeddings.proyeccion` | sí | no | todas | — |
| `embeddings.contador` | sí | no | todas | — |
| `embeddings.cursor` | sí | no | todas | — |
| `embeddings.usuario` | sí | no | todas | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 22: `GET /embeddings/s/entradas`, `GET /embeddings/s/entradas?q=<QuerySpec>`, `GET /embeddings/proyeccion/{iproyeccion}`, `GET /embeddings/s/proyecciones`, `GET /embeddings/s/proyecciones?q=<QuerySpec>`, `GET /embeddings/contador/{modelo}/{dims}/{tipo}/{entidad}`, … | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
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
        "id": "embeddings.cache",
        "name": "embeddings/entrada",
        "attributes": [
          {
            "name": "icache",
            "type": "int",
            "key": "PK",
            "description": "Identificador autoincremental de la fila de caché."
          },
          {
            "name": "huella",
            "type": "varchar(64)",
            "description": "SHA-256 del texto canónico; si ya existe, se devuelve el vector sin llamar al modelo."
          },
          {
            "name": "modelo",
            "type": "varchar(120)",
            "description": "Modelo de embeddings con que se calculó el vector."
          },
          {
            "name": "dims",
            "type": "int",
            "description": "Dimensiones del vector guardado (tras la reducción)."
          },
          {
            "name": "iproyeccion",
            "type": "varchar(40)",
            "description": "Proyección aplicada al vector, que apunta a la tabla de proyecciones."
          },
          {
            "name": "tipo",
            "type": "varchar(20)",
            "description": "Si la fila es un `documento` o una `consulta`."
          },
          {
            "name": "entidad",
            "type": "varchar(120)",
            "description": "Entidad (en plural) a la que pertenece la referencia; `*` si es una consulta sin entidad."
          },
          {
            "name": "id",
            "type": "varchar(200)",
            "description": "Identificador del registro de la entidad, en texto tal como lo da la entidad de origen; vacío en las consultas."
          },
          {
            "name": "vector",
            "type": "text",
            "description": "Vector codificado en texto; columna oculta."
          },
          {
            "name": "bytes",
            "type": "int",
            "description": "Tamaño en bytes de la fila de caché."
          },
          {
            "name": "hits",
            "type": "int",
            "description": "Veces que la fila se reutilizó sin llamar al modelo."
          },
          {
            "name": "fultimohit",
            "type": "datetime",
            "description": "Fecha y hora del último uso de la fila; se usa para purgar lo que no tiene hits."
          },
          {
            "name": "fcreado",
            "type": "datetime",
            "description": "Fecha y hora en que se creó la fila."
          }
        ],
        "description": "Tabla `dat_embeddings_cache`: una fila por referencia y huella, con el vector reducido.",
        "group": "g_embeddings_datos"
      },
      {
        "id": "embeddings.proyeccion",
        "name": "embeddings/proyeccion",
        "attributes": [
          {
            "name": "iproyeccion",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador derivado de los parámetros de la proyección; es la llave primaria."
          },
          {
            "name": "modelo",
            "type": "varchar(120)",
            "description": "Modelo de embeddings al que se aplica la proyección."
          },
          {
            "name": "dimsorigen",
            "type": "int",
            "description": "Dimensiones originales del modelo."
          },
          {
            "name": "dims",
            "type": "int",
            "description": "Dimensiones resultantes tras la reducción."
          },
          {
            "name": "decimales",
            "type": "int",
            "description": "Decimales a los que se redondea cada componente; nulo si se guarda en float32."
          },
          {
            "name": "metodo",
            "type": "varchar(20)",
            "description": "Método de reducción: `aleatoria`, `truncar` o `ninguna`."
          },
          {
            "name": "semilla",
            "type": "bigint",
            "description": "Semilla que define la matriz de la proyección aleatoria (0 en los demás métodos)."
          },
          {
            "name": "version",
            "type": "int",
            "description": "Versión del algoritmo de proyección; cambia si el algoritmo cambia."
          },
          {
            "name": "fcreado",
            "type": "datetime",
            "description": "Fecha y hora en que se registró la proyección."
          }
        ],
        "description": "Tabla `dat_embeddings_proyecciones`: una fila por reducción aplicada.",
        "group": "g_embeddings_datos"
      },
      {
        "id": "embeddings.contador",
        "name": "embeddings/contador",
        "attributes": [
          {
            "name": "modelo",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Modelo de embeddings al que se refiere el contador."
          },
          {
            "name": "dims",
            "type": "int",
            "key": "PK",
            "description": "Dimensiones del vector del contador."
          },
          {
            "name": "tipo",
            "type": "varchar(20)",
            "key": "PK",
            "description": "Si el contador es de `documento` o de `consulta`."
          },
          {
            "name": "entidad",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Entidad (en plural) a la que se refiere el contador."
          },
          {
            "name": "hits",
            "type": "int",
            "description": "Veces acumuladas que se reutilizó un vector de la caché."
          },
          {
            "name": "misses",
            "type": "int",
            "description": "Veces acumuladas que hubo que llamar al modelo por no estar en la caché."
          },
          {
            "name": "purgadas",
            "type": "int",
            "description": "Filas acumuladas que la purga eliminó."
          },
          {
            "name": "factualizado",
            "type": "datetime",
            "description": "Fecha y hora de la última actualización del contador."
          }
        ],
        "description": "Tabla `dat_embeddings_contadores`: contadores acumulados por modelo, dimensiones, tipo y entidad.",
        "group": "g_embeddings_datos"
      },
      {
        "id": "embeddings.cursor",
        "name": "embeddings/cursor",
        "attributes": [
          {
            "name": "entidad",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Entidad (plural) que se está alimentando; es la llave primaria."
          },
          {
            "name": "cursor",
            "type": "varchar(200)",
            "description": "Posición hasta donde la alimentación periódica ya procesó la entidad; la siguiente tanda sigue desde aquí."
          },
          {
            "name": "factualizado",
            "type": "datetime",
            "description": "Fecha y hora en que se movió el cursor por última vez."
          }
        ],
        "description": "Tabla `dat_embeddings_cursores`: una fila por entidad con el avance de la alimentación.",
        "group": "g_embeddings_datos"
      },
      {
        "id": "embeddings.usuario",
        "name": "embeddings/usuario",
        "attributes": [
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Usuario dueño del perfil (el mismo id de la entidad de usuarios); es la llave primaria."
          },
          {
            "name": "vector",
            "type": "text",
            "description": "Vector del perfil codificado en base64url, ya proyectado; es nulo si el perfil perdió el vector por inactividad."
          },
          {
            "name": "dims",
            "type": "int",
            "description": "Dimensiones del vector del perfil; 0 cuando el perfil no tiene vector."
          },
          {
            "name": "modelo",
            "type": "varchar(120)",
            "description": "Modelo de embeddings con que se calculó el vector del perfil."
          },
          {
            "name": "preferencias",
            "type": "json",
            "description": "JSON libre con las preferencias del usuario (categorías, productos, etc.) que acompañan al perfil."
          },
          {
            "name": "fhactualizado",
            "type": "datetime",
            "description": "Fecha y hora de la última escritura del perfil."
          },
          {
            "name": "fhinteraccion",
            "type": "datetime",
            "description": "Fecha y hora de la última interacción del usuario; con ella se decide cuándo pierde el vector por inactividad."
          }
        ],
        "description": "Tabla `dat_embeddings_usuarios`: una fila por usuario con su perfil embebido; vive en la base principal y no caduca por antigüedad.",
        "group": "g_embeddings_datos"
      }
    ],
    "relations": [],
    "title": "Embeddings · DER",
    "groups": [
      {
        "id": "g_embeddings",
        "name": "Embeddings · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_embeddings_datos",
        "name": "datos",
        "hue": 190,
        "parent": "g_embeddings",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_embeddings_datos_cache",
        "name": "Caché de embeddings",
        "hue": 190,
        "parent": "g_embeddings_datos",
        "description": "Los vectores y su contabilidad, en la base propia de embeddings: caché, proyecciones, contadores y cursores. Se puede recalcular."
      },
      {
        "id": "g_embeddings_datos_perfiles",
        "name": "Perfiles de usuario",
        "hue": 190,
        "parent": "g_embeddings_datos",
        "description": "El perfil embebido de cada usuario, en la base principal, para recomendaciones y usuarios parecidos."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/dat-embeddings.svg) · [PNG](../999-Adjuntos/er/dat-embeddings.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Embeddings · Componentes",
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
        "name": "Embeddings",
        "stereotype": "DER · datos",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 780,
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
        "id": "grp-embeddings-cache",
        "name": "embeddings/s/entradas",
        "stereotype": "dat_embeddings_cache",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /embeddings/s/entradas",
          "GET /embeddings/s/entradas?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-embeddings-proyeccion",
        "name": "embeddings/s/proyecciones",
        "stereotype": "dat_embeddings_proyecciones",
        "package": "pkg-api",
        "x": 380,
        "y": 230,
        "w": 420,
        "h": 90,
        "items": [
          "GET /embeddings/proyeccion/{iproyeccion}",
          "GET /embeddings/s/proyecciones",
          "GET /embeddings/s/proyecciones?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-embeddings-contador",
        "name": "embeddings/s/contadores",
        "stereotype": "dat_embeddings_contadores",
        "package": "pkg-api",
        "x": 380,
        "y": 340,
        "w": 420,
        "h": 90,
        "items": [
          "GET /embeddings/contador/{modelo}/{dims}/{tipo}/{entidad}",
          "GET /embeddings/s/contadores",
          "GET /embeddings/s/contadores?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-embeddings-cursor",
        "name": "embeddings/s/cursores",
        "stereotype": "dat_embeddings_cursores",
        "package": "pkg-api",
        "x": 380,
        "y": 450,
        "w": 420,
        "h": 90,
        "items": [
          "GET /embeddings/cursor/{entidad}",
          "GET /embeddings/s/cursores",
          "GET /embeddings/s/cursores?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-embeddings-usuario",
        "name": "embeddings/s/usuarios",
        "stereotype": "dat_embeddings_usuarios",
        "package": "pkg-api",
        "x": 380,
        "y": 560,
        "w": 420,
        "h": 90,
        "items": [
          "GET /embeddings/usuario/{iusuario}",
          "GET /embeddings/s/usuarios",
          "GET /embeddings/s/usuarios?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 670,
        "w": 420,
        "h": 90,
        "items": [
          "POST /embeddings/s/embeber",
          "POST /embeddings/s/buscar",
          "GET /embeddings/s/estadisticas",
          "POST /embeddings/s/purgar",
          "GET /embeddings/s/reglas",
          "POST /embeddings/s/alimentar",
          "POST /embeddings/s/usuarios/perfil",
          "POST /embeddings/s/usuarios/similares"
        ],
        "itemDescriptions": {
          "POST /embeddings/s/embeber": "Calcula los vectores reducidos de una lista de textos reutilizando la caché por huella y llamando al modelo solo por los que faltan.",
          "POST /embeddings/s/buscar": "Busca por una consulta: primero coincidencias exactas o por contenido, luego por similitud de embeddings, y devuelve entidad, id, puntaje y origen.",
          "GET /embeddings/s/estadisticas": "Devuelve aciertos, fallos, tasa, filas, bytes y purgadas, en total, por modelo y por referencia.",
          "POST /embeddings/s/purgar": "Ejecuta la purga de la caché bajo demanda; con `simular` informa lo que borraría sin borrar.",
          "GET /embeddings/s/reglas": "Explica las reglas de purga vigentes: el orden efectivo, sus errores contra las entidades y las proyecciones.",
          "POST /embeddings/s/alimentar": "Procesa una tanda de registros por entidad desde su cursor para llenar la caché.",
          "POST /embeddings/s/usuarios/perfil": "Crea o actualiza el perfil embebido de un usuario (a partir de textos o de un vector) y sus preferencias.",
          "POST /embeddings/s/usuarios/similares": "Devuelve los usuarios más parecidos a uno dado por coseno, con sus preferencias."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-embeddings-cache",
        "label": "HTTP"
      },
      {
        "from": "grp-embeddings-cache",
        "to": "db",
        "label": "SQL"
      },
      {
        "from": "app",
        "to": "grp-embeddings-proyeccion",
        "label": "HTTP"
      },
      {
        "from": "grp-embeddings-proyeccion",
        "to": "db",
        "label": "SQL"
      },
      {
        "from": "app",
        "to": "grp-embeddings-contador",
        "label": "HTTP"
      },
      {
        "from": "grp-embeddings-contador",
        "to": "db",
        "label": "SQL"
      },
      {
        "from": "app",
        "to": "grp-embeddings-cursor",
        "label": "HTTP"
      },
      {
        "from": "grp-embeddings-cursor",
        "to": "db",
        "label": "SQL"
      },
      {
        "from": "app",
        "to": "grp-embeddings-usuario",
        "label": "HTTP"
      },
      {
        "from": "grp-embeddings-usuario",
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

### list · `GET /embeddings/s/entradas`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /embeddings/s/entradas)",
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
            "label": "ClientController(embeddings/s/entradas)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSEntradasClient",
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "embeddings/s/entradas",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/entradas"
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
        "label": "DER · ServerController(embeddings/s/entradas)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_embeddings_cache",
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
            "label": "ServerController(embeddings/s/entradas)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSEntradasController",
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
            "id": "embeddings-datos",
            "label": "Embeddings · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_embeddings_cache",
            "kind": "tableder",
            "group": "embeddings-datos",
            "table": {
              "name": "dat_embeddings_cache",
              "attributes": [
                {
                  "name": "icache",
                  "type": "int",
                  "key": "PK",
                  "description": "Identificador autoincremental de la fila de caché."
                },
                {
                  "name": "huella",
                  "type": "varchar(64)",
                  "description": "SHA-256 del texto canónico; si ya existe, se devuelve el vector sin llamar al modelo."
                },
                {
                  "name": "modelo",
                  "type": "varchar(120)",
                  "description": "Modelo de embeddings con que se calculó el vector."
                },
                {
                  "name": "dims",
                  "type": "int",
                  "description": "Dimensiones del vector guardado (tras la reducción)."
                },
                {
                  "name": "iproyeccion",
                  "type": "varchar(40)",
                  "description": "Proyección aplicada al vector, que apunta a la tabla de proyecciones."
                },
                {
                  "name": "tipo",
                  "type": "varchar(20)",
                  "description": "Si la fila es un `documento` o una `consulta`."
                },
                {
                  "name": "entidad",
                  "type": "varchar(120)",
                  "description": "Entidad (en plural) a la que pertenece la referencia; `*` si es una consulta sin entidad."
                },
                {
                  "name": "id",
                  "type": "varchar(200)",
                  "description": "Identificador del registro de la entidad, en texto tal como lo da la entidad de origen; vacío en las consultas."
                },
                {
                  "name": "vector",
                  "type": "text",
                  "description": "Vector codificado en texto; columna oculta."
                },
                {
                  "name": "bytes",
                  "type": "int",
                  "description": "Tamaño en bytes de la fila de caché."
                },
                {
                  "name": "hits",
                  "type": "int",
                  "description": "Veces que la fila se reutilizó sin llamar al modelo."
                },
                {
                  "name": "fultimohit",
                  "type": "datetime",
                  "description": "Fecha y hora del último uso de la fila; se usa para purgar lo que no tiene hits."
                },
                {
                  "name": "fcreado",
                  "type": "datetime",
                  "description": "Fecha y hora en que se creó la fila."
                }
              ]
            },
            "description": "Tabla `dat_embeddings_cache`: una fila por referencia y huella, con el vector reducido."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /embeddings/s/entradas"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/entradas"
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
    "title": "list (GET /embeddings/s/entradas)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(embeddings/s/entradas)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(embeddings/s/entradas)",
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
        "label": "GET /embeddings/s/entradas",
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
        "label": "SELECT · Lee en dat_embeddings_cache",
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

### list · `GET /embeddings/s/proyecciones`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /embeddings/s/proyecciones)",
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
            "label": "ClientController(embeddings/s/proyecciones)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSProyeccionesClient",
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "embeddings/s/proyecciones",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/proyecciones"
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
        "label": "DER · ServerController(embeddings/s/proyecciones)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_embeddings_proyecciones",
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
            "label": "ServerController(embeddings/s/proyecciones)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSProyeccionesController",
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
            "id": "embeddings-datos",
            "label": "Embeddings · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_embeddings_proyecciones",
            "kind": "tableder",
            "group": "embeddings-datos",
            "table": {
              "name": "dat_embeddings_proyecciones",
              "attributes": [
                {
                  "name": "iproyeccion",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador derivado de los parámetros de la proyección; es la llave primaria."
                },
                {
                  "name": "modelo",
                  "type": "varchar(120)",
                  "description": "Modelo de embeddings al que se aplica la proyección."
                },
                {
                  "name": "dimsorigen",
                  "type": "int",
                  "description": "Dimensiones originales del modelo."
                },
                {
                  "name": "dims",
                  "type": "int",
                  "description": "Dimensiones resultantes tras la reducción."
                },
                {
                  "name": "decimales",
                  "type": "int",
                  "description": "Decimales a los que se redondea cada componente; nulo si se guarda en float32."
                },
                {
                  "name": "metodo",
                  "type": "varchar(20)",
                  "description": "Método de reducción: `aleatoria`, `truncar` o `ninguna`."
                },
                {
                  "name": "semilla",
                  "type": "bigint",
                  "description": "Semilla que define la matriz de la proyección aleatoria (0 en los demás métodos)."
                },
                {
                  "name": "version",
                  "type": "int",
                  "description": "Versión del algoritmo de proyección; cambia si el algoritmo cambia."
                },
                {
                  "name": "fcreado",
                  "type": "datetime",
                  "description": "Fecha y hora en que se registró la proyección."
                }
              ]
            },
            "description": "Tabla `dat_embeddings_proyecciones`: una fila por reducción aplicada."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /embeddings/s/proyecciones"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/proyecciones"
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
    "title": "list (GET /embeddings/s/proyecciones)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(embeddings/s/proyecciones)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(embeddings/s/proyecciones)",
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
        "label": "GET /embeddings/s/proyecciones",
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
        "label": "SELECT · Lee en dat_embeddings_proyecciones",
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

### list · `GET /embeddings/s/contadores`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /embeddings/s/contadores)",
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
            "label": "ClientController(embeddings/s/contadores)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSContadoresClient",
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "embeddings/s/contadores",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/contadores"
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
        "label": "DER · ServerController(embeddings/s/contadores)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_embeddings_contadores",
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
            "label": "ServerController(embeddings/s/contadores)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSContadoresController",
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
            "id": "embeddings-datos",
            "label": "Embeddings · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_embeddings_contadores",
            "kind": "tableder",
            "group": "embeddings-datos",
            "table": {
              "name": "dat_embeddings_contadores",
              "attributes": [
                {
                  "name": "modelo",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Modelo de embeddings al que se refiere el contador."
                },
                {
                  "name": "dims",
                  "type": "int",
                  "key": "PK",
                  "description": "Dimensiones del vector del contador."
                },
                {
                  "name": "tipo",
                  "type": "varchar(20)",
                  "key": "PK",
                  "description": "Si el contador es de `documento` o de `consulta`."
                },
                {
                  "name": "entidad",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Entidad (en plural) a la que se refiere el contador."
                },
                {
                  "name": "hits",
                  "type": "int",
                  "description": "Veces acumuladas que se reutilizó un vector de la caché."
                },
                {
                  "name": "misses",
                  "type": "int",
                  "description": "Veces acumuladas que hubo que llamar al modelo por no estar en la caché."
                },
                {
                  "name": "purgadas",
                  "type": "int",
                  "description": "Filas acumuladas que la purga eliminó."
                },
                {
                  "name": "factualizado",
                  "type": "datetime",
                  "description": "Fecha y hora de la última actualización del contador."
                }
              ]
            },
            "description": "Tabla `dat_embeddings_contadores`: contadores acumulados por modelo, dimensiones, tipo y entidad."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /embeddings/s/contadores"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/contadores"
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
    "title": "list (GET /embeddings/s/contadores)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(embeddings/s/contadores)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(embeddings/s/contadores)",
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
        "label": "GET /embeddings/s/contadores",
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
        "label": "SELECT · Lee en dat_embeddings_contadores",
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

### list · `GET /embeddings/s/cursores`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /embeddings/s/cursores)",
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
            "label": "ClientController(embeddings/s/cursores)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSCursoresClient",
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "embeddings/s/cursores",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/cursores"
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
        "label": "DER · ServerController(embeddings/s/cursores)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_embeddings_cursores",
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
            "label": "ServerController(embeddings/s/cursores)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSCursoresController",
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
            "id": "embeddings-datos",
            "label": "Embeddings · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_embeddings_cursores",
            "kind": "tableder",
            "group": "embeddings-datos",
            "table": {
              "name": "dat_embeddings_cursores",
              "attributes": [
                {
                  "name": "entidad",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Entidad (plural) que se está alimentando; es la llave primaria."
                },
                {
                  "name": "cursor",
                  "type": "varchar(200)",
                  "description": "Posición hasta donde la alimentación periódica ya procesó la entidad; la siguiente tanda sigue desde aquí."
                },
                {
                  "name": "factualizado",
                  "type": "datetime",
                  "description": "Fecha y hora en que se movió el cursor por última vez."
                }
              ]
            },
            "description": "Tabla `dat_embeddings_cursores`: una fila por entidad con el avance de la alimentación."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /embeddings/s/cursores"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/cursores"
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
    "title": "list (GET /embeddings/s/cursores)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(embeddings/s/cursores)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(embeddings/s/cursores)",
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
        "label": "GET /embeddings/s/cursores",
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
        "label": "SELECT · Lee en dat_embeddings_cursores",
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

### list · `GET /embeddings/s/usuarios`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /embeddings/s/usuarios)",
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
            "label": "ClientController(embeddings/s/usuarios)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSUsuariosClient",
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "embeddings/s/usuarios",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/usuarios"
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
        "label": "DER · ServerController(embeddings/s/usuarios)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en dat_embeddings_usuarios",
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
            "label": "ServerController(embeddings/s/usuarios)",
            "kind": "class",
            "class": {
              "name": "EmbeddingsSUsuariosController",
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
            "id": "embeddings-datos",
            "label": "Embeddings · datos"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "dat_embeddings_usuarios",
            "kind": "tableder",
            "group": "embeddings-datos",
            "table": {
              "name": "dat_embeddings_usuarios",
              "attributes": [
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "key": "PK",
                  "description": "Usuario dueño del perfil (el mismo id de la entidad de usuarios); es la llave primaria."
                },
                {
                  "name": "vector",
                  "type": "text",
                  "description": "Vector del perfil codificado en base64url, ya proyectado; es nulo si el perfil perdió el vector por inactividad."
                },
                {
                  "name": "dims",
                  "type": "int",
                  "description": "Dimensiones del vector del perfil; 0 cuando el perfil no tiene vector."
                },
                {
                  "name": "modelo",
                  "type": "varchar(120)",
                  "description": "Modelo de embeddings con que se calculó el vector del perfil."
                },
                {
                  "name": "preferencias",
                  "type": "json",
                  "description": "JSON libre con las preferencias del usuario (categorías, productos, etc.) que acompañan al perfil."
                },
                {
                  "name": "fhactualizado",
                  "type": "datetime",
                  "description": "Fecha y hora de la última escritura del perfil."
                },
                {
                  "name": "fhinteraccion",
                  "type": "datetime",
                  "description": "Fecha y hora de la última interacción del usuario; con ella se decide cuándo pierde el vector por inactividad."
                }
              ]
            },
            "description": "Tabla `dat_embeddings_usuarios`: una fila por usuario con su perfil embebido; vive en la base principal y no caduca por antigüedad."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /embeddings/s/usuarios"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/usuarios"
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
    "title": "list (GET /embeddings/s/usuarios)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(embeddings/s/usuarios)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(embeddings/s/usuarios)",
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
        "label": "GET /embeddings/s/usuarios",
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
        "label": "SELECT · Lee en dat_embeddings_usuarios",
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

### embeber · `POST /embeddings/s/embeber`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "embeber (POST /embeddings/s/embeber)",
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
                "embeber()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "POST /embeddings/s/embeber"
              ]
            },
            "description": "Calcula los vectores reducidos de una lista de textos reutilizando la caché por huella y llamando al modelo solo por los que faltan."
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
        "label": "DER · Embeddings",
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
            "label": "Ejecuta embeber()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "embeber()"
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
        "label": "HTTP POST /embeddings/s/embeber"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /embeddings/s/embeber"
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
    "title": "embeber (POST /embeddings/s/embeber)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /embeddings/s/embeber",
        "kind": "sync",
        "description": "Calcula los vectores reducidos de una lista de textos reutilizando la caché por huella y llamando al modelo solo por los que faltan."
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
        "label": "Ejecuta embeber()",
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

### buscar · `POST /embeddings/s/buscar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "buscar (POST /embeddings/s/buscar)",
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
                "buscar()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "POST /embeddings/s/buscar"
              ]
            },
            "description": "Busca por una consulta: primero coincidencias exactas o por contenido, luego por similitud de embeddings, y devuelve entidad, id, puntaje y origen."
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
        "label": "DER · Embeddings",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta buscar()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "buscar()"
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
        "label": "HTTP POST /embeddings/s/buscar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /embeddings/s/buscar"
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
    "title": "buscar (POST /embeddings/s/buscar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /embeddings/s/buscar",
        "kind": "sync",
        "description": "Busca por una consulta: primero coincidencias exactas o por contenido, luego por similitud de embeddings, y devuelve entidad, id, puntaje y origen."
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
        "label": "Ejecuta buscar()",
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

### estadisticas · `GET /embeddings/s/estadisticas`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "estadisticas (GET /embeddings/s/estadisticas)",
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
                "estadisticas()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/estadisticas"
              ]
            },
            "description": "Devuelve aciertos, fallos, tasa, filas, bytes y purgadas, en total, por modelo y por referencia."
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
        "label": "DER · Embeddings",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta estadisticas()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "estadisticas()"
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
        "label": "HTTP GET /embeddings/s/estadisticas"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/estadisticas"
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
    "title": "estadisticas (GET /embeddings/s/estadisticas)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /embeddings/s/estadisticas",
        "kind": "sync",
        "description": "Devuelve aciertos, fallos, tasa, filas, bytes y purgadas, en total, por modelo y por referencia."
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
        "label": "Ejecuta estadisticas()",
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

### purgar · `POST /embeddings/s/purgar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "purgar (POST /embeddings/s/purgar)",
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
                "purgar()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "POST /embeddings/s/purgar"
              ]
            },
            "description": "Ejecuta la purga de la caché bajo demanda; con `simular` informa lo que borraría sin borrar."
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
        "label": "DER · Embeddings",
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
            "label": "Ejecuta purgar()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "purgar()"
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
        "label": "HTTP POST /embeddings/s/purgar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /embeddings/s/purgar"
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
    "title": "purgar (POST /embeddings/s/purgar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /embeddings/s/purgar",
        "kind": "sync",
        "description": "Ejecuta la purga de la caché bajo demanda; con `simular` informa lo que borraría sin borrar."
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
        "label": "Ejecuta purgar()",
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

### reglas · `GET /embeddings/s/reglas`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "reglas (GET /embeddings/s/reglas)",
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
                "reglas()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "GET /embeddings/s/reglas"
              ]
            },
            "description": "Explica las reglas de purga vigentes: el orden efectivo, sus errores contra las entidades y las proyecciones."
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
        "label": "DER · Embeddings",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta reglas()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "reglas()"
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
        "label": "HTTP GET /embeddings/s/reglas"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /embeddings/s/reglas"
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
    "title": "reglas (GET /embeddings/s/reglas)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /embeddings/s/reglas",
        "kind": "sync",
        "description": "Explica las reglas de purga vigentes: el orden efectivo, sus errores contra las entidades y las proyecciones."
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
        "label": "Ejecuta reglas()",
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

### alimentar · `POST /embeddings/s/alimentar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "alimentar (POST /embeddings/s/alimentar)",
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
                "alimentar()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "POST /embeddings/s/alimentar"
              ]
            },
            "description": "Procesa una tanda de registros por entidad desde su cursor para llenar la caché."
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
        "label": "DER · Embeddings",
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
            "label": "Ejecuta alimentar()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "alimentar()"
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
        "label": "HTTP POST /embeddings/s/alimentar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /embeddings/s/alimentar"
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
    "title": "alimentar (POST /embeddings/s/alimentar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /embeddings/s/alimentar",
        "kind": "sync",
        "description": "Procesa una tanda de registros por entidad desde su cursor para llenar la caché."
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
        "label": "Ejecuta alimentar()",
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

### perfil · `POST /embeddings/s/usuarios/perfil`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "perfil (POST /embeddings/s/usuarios/perfil)",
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
                "perfil()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "POST /embeddings/s/usuarios/perfil"
              ]
            },
            "description": "Crea o actualiza el perfil embebido de un usuario (a partir de textos o de un vector) y sus preferencias."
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
        "label": "DER · Embeddings",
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
            "label": "Ejecuta perfil()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "perfil()"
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
        "label": "HTTP POST /embeddings/s/usuarios/perfil"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /embeddings/s/usuarios/perfil"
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
    "title": "perfil (POST /embeddings/s/usuarios/perfil)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /embeddings/s/usuarios/perfil",
        "kind": "sync",
        "description": "Crea o actualiza el perfil embebido de un usuario (a partir de textos o de un vector) y sus preferencias."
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
        "label": "Ejecuta perfil()",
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

### similares · `POST /embeddings/s/usuarios/similares`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "similares (POST /embeddings/s/usuarios/similares)",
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
                "similares()"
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
            "label": "Propios (Embeddings)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Embeddings",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Embeddings",
              "stereotype": "DER · datos",
              "items": [
                "POST /embeddings/s/usuarios/similares"
              ]
            },
            "description": "Devuelve los usuarios más parecidos a uno dado por coseno, con sus preferencias."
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
        "label": "DER · Embeddings",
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
            "label": "Ejecuta similares()",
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
            "label": "Embeddings",
            "kind": "class",
            "class": {
              "name": "EmbeddingsController",
              "stereotype": "ServerController",
              "methods": [
                "similares()"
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
        "label": "HTTP POST /embeddings/s/usuarios/similares"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /embeddings/s/usuarios/similares"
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
    "title": "similares (POST /embeddings/s/usuarios/similares)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Embeddings",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /embeddings/s/usuarios/similares",
        "kind": "sync",
        "description": "Devuelve los usuarios más parecidos a uno dado por coseno, con sus preferencias."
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
        "label": "Ejecuta similares()",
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

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const embeddings = createServer(embeddingsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [embeddings] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { embeddings as embeddingsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const embeddings = createClient(embeddingsPlugin, { baseUrl: "/api", headers: auth.headers });
```

### Ejemplo: un API con la caché en su propia base

La base principal de la app guarda sus datos; la caché de embeddings va a su propio archivo:

```ts
import { workersAi } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";
import { embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const emb = createServer(embeddingsServer, {
  db: op.db,                                   // base principal: empresas, usuarios, contactos...
  cfg: {
    ruta: `${dir}/embeddings.sqlite`,          // base PROPIA de la caché
    modelos: { "bge-m3": { id: "@cf/baai/bge-m3", dims: 1024, proveedor: "ai", reduccion: { metodo: "aleatoria", dims: 256, decimales: 3 } } },
    modeloDefecto: "bge-m3",
    busqueda: { exactas: { productos: ["nombre", "sku"] } },
    alimentacion: { productos: { columnas: ["nombre", "descripcion"], lote: 50 } },
    purga: { general: { sinHitsDias: 180 }, presion: { maxFilas: 200000, objetivoPct: 80 } },
    usuarios: { diasSinInteraccion: 720, limiteSimilares: 10 },
  },
  services: { ai: workersAi(env.AI) },         // el proveedor lo pone la app
});
// añadirlo a la lista de plugins del router: plugins: [auth, permisos, ..., emb]
```

Después de `await router.seed()` la caché queda en `datos/embeddings.sqlite` y `dat_embeddings_usuarios` en la base principal. Si la app no tiene binding de Workers AI, inyecta tu proveedor HTTP en `services.ai`; sin proveedor, un hit de caché sigue sirviendo y `embeber` de un texto nuevo responde 503.

## Detalle y reglas

### Dos bases separadas (leer esto primero)

El plugin trabaja con **dos conexiones**:

| Base | Dónde se configura | Qué guarda | Entorno |
|---|---|---|---|
| **Base de embeddings** (SQLite propia) | `cfg.db` o `cfg.ruta` (p. ej. `datos/embeddings.sqlite`). Sin ruta: `:memory:`, para tests | `dat_embeddings_cache`, `dat_embeddings_proyecciones`, `dat_embeddings_contadores`, `dat_embeddings_cursores` | Lo **embebido**: vectores, huellas, proyecciones, contadores y cursores. Es reemplazable: si se borra el archivo, se recalcula llamando al modelo |
| **Base principal** (`db` de `createServer`) | La misma del CRM | `dat_embeddings_usuarios` | La **sólida**: empresas, usuarios, contactos, chats... y el perfil embebido de cada usuario, que NO caduca |

El plugin abre su propia conexión `node:sqlite` (`sqliteDatabase` de `src/02-controllers/server/sqlite.ts`; la **carpeta del archivo debe existir**, el plugin no importa `node:fs`) y monta allí los controllers de la caché (el `seed()` del router crea sus tablas en esa base, no en la principal). Si la base de embeddings es inyectable se pasa en `services.embeddingsDb` (tests y hosts con varias bases): `createServer(embeddingsServer, { db, cfg, services: { ai, embeddingsDb } })`.

Las reglas de purga con `donde`/`huerfanos` cruzan con las **entidades de la base principal**. Como están en bases distintas, no hay join: el plugin resuelve los ids contra la principal y los carga en una tabla temporal de la base de embeddings; la simulación y la corrida real usan el mismo predicado.

### Tablas

| Tabla | Base | Clave en el plugin | Ruta (solo lectura) | Para qué |
|---|---|---|---|---|
| `dat_embeddings_cache` | embeddings | `cache` | `embeddings/entrada(s)` | una fila por referencia y huella; `vector` oculto |
| `dat_embeddings_proyecciones` | embeddings | `proyecciones` | `embeddings/proyeccion(es)` | la reducción aplicada, para repetirla igual en las consultas |
| `dat_embeddings_contadores` | embeddings | `contadores` | `embeddings/contador(es)` | hits, misses y purgadas acumulados por modelo y referencia |
| `dat_embeddings_cursores` | embeddings | `cursores` | `embeddings/cursor(es)` | avance de la alimentación periódica |
| `dat_embeddings_usuarios` | **principal** | `usuarios` | `embeddings/usuario(s)` | perfil embebido del usuario: vector, dimensiones, modelo, preferencias y fechas |

Columnas de la caché: `icache`, `huella` (SHA-256 del texto canónico), `modelo`, `dims`, `iproyeccion`, `tipo` (`documento` | `consulta`), `entidad` (plural; `*` si la consulta no tiene), `id` (vacío en consultas), `vector`, `bytes`, `hits`, `fultimohit`, `fcreado`. Modelo y dimensiones son columnas: no hay una tabla por modelo. El texto no se guarda.

**Una fila por referencia.** Dos registros con el mismo texto cuestan una sola llamada al modelo, pero tienen una fila cada uno: así una regla por entidad borra exactamente lo suyo y no deja sin vector al otro. Un documento cuyo texto cambia pierde su fila anterior.

**El `id` de la caché es de TEXTO**, tal como lo da la entidad de origen. Para los documentos del RAG es el id en base 36 que genera el motor (`1`, `2`… `z`, `10`…): al migrar la pk de `dat_rag_documentos` los valores de la caché pasan de `17` a `h`. No hace falta migrarlos —la caché **caduca** (TTL de 180 días) y se puede purgar—: la siguiente indexación vuelve a escribir la fila con el id nuevo.

Columnas de `dat_embeddings_usuarios`: `iusuario` (pk, el mismo id de `usuarios`), `vector` (base64url — oculto por CRUD), `dims`, `modelo`, `preferencias` (JSON libre: categorías, productos, etc.), `fhactualizado` (última escritura del perfil) y `fhinteraccion` (última interacción del usuario; manda para la caducidad).

### Tablas de tiempos de vida (TTL)

| Qué | Ventana | Efecto | Regla | Configurable |
|---|---|---|---|---|
| Embeddings (caché) | **180 días** | la fila se purga aunque se use | `caducidad` (`edadDias: 180`) | sí, por nombre (ver abajo) |
| Caché sin hit | **15 días** | la entrada se purga; cada hit refresca la ventana (`fultimohit`) | `cache-sin-hit` (`sinHitsDias: 15`) | sí, por nombre |
| Tiempo general | **180 días** | filas sin uso (`purga.general.sinHitsDias`) | `general` | sí (`purga.general`) |
| Perfil de usuario | **720 días** sin interacción | pierde el **vector**; la fila y `preferencias` se conservan (se puede recalcular cuando vuelva) | paso `usuarios` | sí (`usuarios.diasSinInteraccion`) |

Las reglas de caducidad vienen puestas. Para **reemplazar** una, declara una regla con el mismo nombre; para **apagarla**, declara la misma regla con `"activa": false`:

```json
{ "purga": { "reglas": [{ "nombre": "cache-sin-hit", "activa": false, "sinHitsDias": 15 }] } }
```

### Operaciones

[![Embeber con caché](../999-Adjuntos/010-Diagramas/embeber-cache.svg)](../999-Adjuntos/010-Diagramas/embeber-cache.svg)

| Op (server y client) | Ruta | Qué hace |
|---|---|---|
| `embeber({ items, modelo? })` | `POST embeddings/s/embeber` | `items`: textos o `{ texto, entidad?, id?, tipo? }`. Devuelve `{ modelo, dims, iproyeccion, vectores, hits, misses }` |
| `buscar({ q, entidades?, limite?, filtros?, filtroIndice? })` | `POST embeddings/s/buscar` | `{ q, semantica, resultados: [{ entidad, id, score, origen }] }` |
| `estadisticas()` | `GET embeddings/s/estadisticas` | hits, misses, tasa, filas, bytes y purgadas: total, por modelo y por referencia |
| `purgar({ simular?, reglas?, solo?, ahora? })` | `POST embeddings/s/purgar` | informe con pasos, muestra, tamaño antes y después, presión y `usuarios` |
| `reglas()` | `GET embeddings/s/reglas` | orden efectivo (con las caducidades puestas), errores contra las entidades y proyecciones vigentes |
| `alimentar({ entidad?, lote?, reiniciar? })` | `POST embeddings/s/alimentar` | una tanda por entidad desde su cursor |
| `perfil({ iusuario, textos?, vector?, preferencias?, modelo?, interaccion? })` | `POST embeddings/s/usuarios/perfil` | crea/actualiza el perfil embebido del usuario (vector y preferencias) |
| `similares({ iusuario, limite?, minimo?, modelo? })` | `POST embeddings/s/usuarios/similares` | `{ iusuario, modelo, dims, resultados: [{ iusuario, score, preferencias }] }` |
| `indexar(docs, modelo?)` (server) | — | embeber documentos y subirlos al índice externo |
| `olvidar(entidad, ids)` (server) | — | borrar referencias (hook `afterDelete`) y sacarlas del índice |

Todas las rutas llevan `security: true`. `buscar` devuelve solo `entidad` + `id`: quien muestra el resultado resuelve la visibilidad. Con varios inquilinos usa `filtros` por entidad (where de DER), que se aplica a todas las fuentes, y llama la operación en proceso (`enProceso`) desde tu propia ruta.

#### Perfiles de usuario

El propósito es saber qué compra, consulta o repite un usuario y a quién se parece, para recomendaciones. `perfil` acepta `textos` (se embeben y promedian) **o** un `vector` crudo del modelo (se proyecta igual que los documentos), y `preferencias` libres. `similares` compara por coseno contra los perfiles del **mismo modelo y dimensiones**, excluye al propio usuario, filtra por `minimo` (coseno, default 0) y devuelve `limite` (default `cfg.usuarios.limiteSimilares` o 10).

```ts
await emb.perfil({ iusuario: "beto", textos: ["compró café molido y una prensa"], preferencias: { categoria: "café" } });
const { resultados } = await emb.similares({ iusuario: "beto", limite: 5 });
// [{ iusuario: "ana", score: 0.93, preferencias: { categoria: "café" } }, ...]
```

Los perfiles **no caducan** por antigüedad: solo pierden el vector a los 720 días sin interacción (`fhinteraccion`, o `fhactualizado` si nunca hubo). La fila queda con `dims: 0`, `modelo: null` y sus `preferencias`; el siguiente `perfil` lo recalcula.

### Proveedor e índice inyectables

Lo que no es JSON va en `services` y `cfg` lo nombra por clave. Un proveedor es `{ embeber(textos, modelo) }`; un índice es `{ dims?, buscar(vector, { topK, entidades, filtro }), subir?(docs), borrar?(refs) }`.

```ts
const emb = createServer(embeddingsServer, { db, cfg, services: { ai: workersAi(env.AI), vectores: vectorizeIndice(env.VECTORES, { dims: 1024 }) } });
```

Sin índice, `buscar` calcula coseno sobre las filas `documento` de la caché (hasta `maxCandidatos`, las más recientes). Sin proveedor, un hit sigue sirviendo, `embeber` de un texto nuevo responde 503 y `buscar` degrada a texto (`semantica: false`).

### Prioridad de resultados

1. `exacta`: una columna de `busqueda.exactas` es igual a la consulta (sin mayúsculas), o el documento completo tiene su misma huella.
2. `contiene`: una de esas columnas contiene la consulta.
3. `embedding`: por similitud, con `minScore`.

Un mismo registro queda con su mejor origen.

### Reducción

Por modelo, en `reduccion`:

| Campo | Valores | Efecto |
|---|---|---|
| `metodo` | `aleatoria` (default), `truncar`, `ninguna` | `aleatoria`: proyección dispersa con semilla, sirve para modelos no entrenados para truncarse, como bge-m3. `truncar`: primeras N dimensiones, para modelos que sí lo admiten |
| `dims` | menor que las del modelo | dimensiones guardadas |
| `decimales` | 1 a 4 | 1-2: un byte por dimensión; 3-4: dos. Sin decimales, float32 |
| `semilla` | entero | define la matriz |

El vector se normaliza (L2), se proyecta, se normaliza otra vez y se redondea. La proyección queda en `dat_embeddings_proyecciones` con un id derivado de sus parámetros; cada fila guarda `iproyeccion`, y documentos y consultas pasan por la misma función. Cambiar la reducción crea otra proyección: las filas viejas no se mezclan y el paso `obsoletas` las retira. Los perfiles de usuario guardan su vector en esa misma proyección (`dims` y `modelo` en la fila).

**Sugerencia:** `{ "metodo": "aleatoria", "dims": 256, "decimales": 3 }`. Una fila de 1024 float32 ocupa 5462 caracteres; reducida, 683 (12.5 %). No uses 1 o 2 decimales con muchas dimensiones: los componentes de un vector unitario de 1024 rondan 0.03 y se perderían. La prueba del repo conserva el vecino más cercano en datos sintéticos; mide el recall con tus datos antes de activarla en producción.

Un índice externo debe tener las dimensiones de la proyección. `vectorizeIndice(binding, { dims })` hace que `buscar` falle con un mensaje claro si no coinciden. Un front que hornea vectores puede leer la proyección de `embeddings/s/proyecciones`, pero hoy solo `proyectar` en TypeScript la implementa.

### Reglas de purga

Las reglas son datos. Zod valida su forma, y sus columnas se validan contra la definición de la entidad en `seed()`, en `purgar` y en `GET embeddings/s/reglas`. No hay SQL libre ni `eval`: los identificadores salen del metadata de los controllers y los valores van como parámetros. El cruce con la base principal se resuelve por ids (tabla temporal), no por join.

```json
{ "nombre": "mensajes-inactivos", "alcance": { "entidad": "mensajes" }, "sinHitsDias": 3, "donde": [{ "columna": "bactivo", "op": "eq", "valor": false }] }
```

| Campo | Significado |
|---|---|
| `alcance` | `entidad` (plural), `tipo`, `modelo`. Vacío: toda la caché |
| `sinHitsDias` | último hit (o creación si nunca hubo) más viejo que N días |
| `edadDias` | creación más vieja que N días |
| `hitsMenorQue` | menos de N hits |
| `donde` | condiciones en AND sobre la entidad: `eq`, `ne`, `lt`, `lte`, `gt`, `gte`, `in`, `nulo`, `noNulo`, `masDeDias` |
| `huerfanos` | el registro ya no existe. Junto a `donde` es O: cumple `donde` o ya no existe |
| `todo` | confirma borrar todo el alcance: una regla sin criterio se rechaza |
| `soloPresion` | solo corre bajo presión |
| `excluirDeGeneral` | su alcance no lo toca el tiempo general |
| `prioridad`, `activa` | orden (menor primero, default 100) y encendido |

Los criterios van en AND. `donde` y `huerfanos` exigen `alcance.entidad` con pk simple en la base principal y aplican a documentos. Una columna oculta, virtual o json se rechaza. Máximo 20 reglas y 90 parámetros en total, por el límite de 100 de D1.

### Corrida

1. `obsoletas`: filas de una proyección que ya no es la vigente de su modelo (`"obsoletas": false` la apaga).
2. Reglas normales por prioridad (con las caducidades puestas: `cache-sin-hit` y `caducidad`).
3. `general`: filas sin hits en `purga.general.sinHitsDias` (default 180), salvo los alcances excluidos.
4. Si la caché sigue sobre `maxFilas` o `maxBytes`: reglas de `presion.orden` y, si `ultimoRecurso` es `lru`, cualquier fila, siempre lo menos usado primero, hasta `objetivoPct`.
5. `usuarios`: el perfil de quien no interactúa desde hace `usuarios.diasSinInteraccion` (default 720) pierde el vector.

`lote` × `maxLotes` acota una corrida de la caché; si se agota, el informe trae `pendiente: true` y la siguiente sigue. `solo` limita a unos pasos por nombre (`presion` activa la fase de presión; `usuarios` el paso de perfiles). `reglas` reemplaza las configuradas, útil para probar una regla antes de escribirla en el JSON.

`{ "simular": true }` recorre el mismo plan contando, excluye de cada paso lo que tomaron los anteriores y trae una muestra de cinco filas. Solo en la fase de presión la cifra parcial de un paso va marcada `estimado: true`. El informe trae además `usuarios: { dias, expirados, muestra }`.

Por cron, en el Worker (DER no define `scheduled`; lo exporta el consumidor):

```ts
export default {
  fetch,
  scheduled(_e, env, ctx) {
    ctx.waitUntil(appDe(env).then(async ({ emb }) => { await emb.alimentar(); await emb.purgar(); }));
  },
};
```

### Depuración

```ts
const emb = createClient(embeddings, { baseUrl: "/api", headers: auth.headers });
await emb.controllers.cache.query({ where: { entidad: "mensajes", hits: { gt: 3 } }, orderBy: "-hits" }); // JSON de DER, sin vector
await emb.controllers.contadores.query({ where: { entidad: "productos" } });
await emb.controllers.usuarios.query({ where: { modelo: "@cf/baai/bge-m3" } });                            // sin vector (oculto)
await emb.estadisticas();
await emb.reglas();
await emb.purgar({ simular: true });
```

### D1

Sin transacciones: una caída entre escrituras deja como mucho un contador sin sumar o una fila por repetir, y la caché se recupera sola. Toda sentencia va troceada bajo 100 parámetros. Un `embeber` con un lote de misses hace varias consultas; tenlo en cuenta en el límite de consultas por invocación. No hay tipo binario en DER: el vector es texto base64url, un tercio más que los bytes. La caché ya no vive en D1: si la base de embeddings se inyecta por `services.embeddingsDb` puede ser otra SQLite o un adaptador; por defecto es `node:sqlite`.

### Sin proveedor

Sin proveedor (o sin credencial) el plugin conserva lo que ya tiene en caché, pero no puede embeber texto nuevo: responde un error claro y nunca inventa vectores. Una búsqueda de la app puede caer entonces a la búsqueda por texto y avisarlo.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `020-Embeddings`.

## Código

La carpeta del plugin es `src/03-plugins/04-datos/dat-embeddings/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
