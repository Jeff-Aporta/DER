---
title: Mensajes
tags: [plugin, com-mensajes, der]
aliases: [com-mensajes, mensajes, 080-Mensajes]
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

El plugin vive en `src/03-plugins/03-comunicacion/com-mensajes/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { mensajesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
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
| sesión y permiso | 12: `GET /mensaje/{tdespacio}/{iref}/{imensaje}`, `POST /mensaje`, `PUT /mensaje/{tdespacio}/{iref}/{imensaje}`, `DELETE /mensaje/{tdespacio}/{iref}/{imensaje}`, `GET /mensajes`, `GET /mensajes?q=<QuerySpec>`, … | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/com-mensajes-01.json","alt":"Diagrama er 1 de com-mensajes","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":688}
```

Versión estática: [SVG](../999-Adjuntos/er/com-mensajes.svg) · [PNG](../999-Adjuntos/er/com-mensajes.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/com-mensajes-02.json","alt":"Diagrama component-diagram 2 de com-mensajes","atributos":"diagram-style=paradigm","ancho":934,"alto":383}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /mensaje`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-03.json","alt":"Diagrama flowchart 3 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":708}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-04.json","alt":"Diagrama sequence 4 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":574}
```

---

### list · `GET /mensajes`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-05.json","alt":"Diagrama flowchart 5 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":513}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-06.json","alt":"Diagrama sequence 6 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":483}
```

---

### publicar · `POST /mensajes/publicar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-07.json","alt":"Diagrama flowchart 7 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":630}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-08.json","alt":"Diagrama sequence 8 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### editar · `PUT /mensaje/{tdespacio}/{iref}/{imensaje}/editar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-09.json","alt":"Diagrama flowchart 9 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":392}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-10.json","alt":"Diagrama sequence 10 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### raices · `GET /mensajes/raices`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-11.json","alt":"Diagrama flowchart 11 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":496}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-12.json","alt":"Diagrama sequence 12 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":887}
```

---

### respuestas · `GET /mensajes/respuestas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-13.json","alt":"Diagrama flowchart 13 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":457}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-14.json","alt":"Diagrama sequence 14 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":838}
```

---

### hilo · `GET /mensajes/hilo`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-15.json","alt":"Diagrama flowchart 15 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":482}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-16.json","alt":"Diagrama sequence 16 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":922}
```

---

### post · `POST /adjunto`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-17.json","alt":"Diagrama flowchart 17 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":716}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-18.json","alt":"Diagrama sequence 18 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":574}
```

---

### list · `GET /adjuntos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-19.json","alt":"Diagrama flowchart 19 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":534}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-20.json","alt":"Diagrama sequence 20 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":483}
```

---

### registrarAdjunto · `POST /adjuntos/registrar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-mensajes-21.json","alt":"Diagrama flowchart 21 de com-mensajes","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":448}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-mensajes-22.json","alt":"Diagrama sequence 22 de com-mensajes","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":782}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { mensajesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";

const mensajes = createServer(mensajesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { mensajesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";

const mensajes = createClient(mensajesPlugin, { baseUrl: "/api", headers: auth.headers });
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
const mensajes = createServer(mensajesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();
```

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `080-Mensajes`.

## Código

La carpeta del plugin es `src/03-plugins/03-comunicacion/com-mensajes/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
