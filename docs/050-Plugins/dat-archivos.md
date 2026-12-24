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

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/dat-archivos-01.json","alt":"Diagrama er 1 de dat-archivos","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":751}
```

Versión estática: [SVG](../999-Adjuntos/er/dat-archivos.svg) · [PNG](../999-Adjuntos/er/dat-archivos.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/dat-archivos-02.json","alt":"Diagrama component-diagram 2 de dat-archivos","atributos":"diagram-style=paradigm","ancho":934,"alto":371}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /archivos/carpeta`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-03.json","alt":"Diagrama flowchart 3 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":597}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-04.json","alt":"Diagrama sequence 4 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":533}
```

---

### list · `GET /archivos/s/carpetas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-05.json","alt":"Diagrama flowchart 5 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":470}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-06.json","alt":"Diagrama sequence 6 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":468}
```

---

### post · `POST /archivo`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-07.json","alt":"Diagrama flowchart 7 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":638}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-08.json","alt":"Diagrama sequence 8 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":522}
```

---

### list · `GET /archivos/s`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-09.json","alt":"Diagrama flowchart 9 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":513}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-10.json","alt":"Diagrama sequence 10 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":470}
```

---

### subirArchivo · `POST /archivos/s/subir`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-11.json","alt":"Diagrama flowchart 11 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":630}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-12.json","alt":"Diagrama sequence 12 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### urlArchivo · `GET /archivo/{iarchivo}/url`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-13.json","alt":"Diagrama flowchart 13 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":613}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-14.json","alt":"Diagrama sequence 14 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### descargarArchivo · `GET /archivos/s/descarga`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-15.json","alt":"Diagrama flowchart 15 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":445}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-16.json","alt":"Diagrama sequence 16 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### moverArchivo · `POST /archivo/{iarchivo}/mover`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-17.json","alt":"Diagrama flowchart 17 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":604}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-18.json","alt":"Diagrama sequence 18 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### arbolArchivos · `GET /archivos/s/arbol`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-archivos-19.json","alt":"Diagrama flowchart 19 de dat-archivos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":555}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-archivos-20.json","alt":"Diagrama sequence 20 de dat-archivos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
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
