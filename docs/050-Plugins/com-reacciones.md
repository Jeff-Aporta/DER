---
title: Reacciones
tags: [plugin, com-reacciones, der]
aliases: [com-reacciones, reacciones, 090-Calificaciones-y-reacciones]
---

# Reacciones

## Qué resuelve

Reacciones con emoji sobre cualquier registro (un mensaje, un producto, una publicación).

Dos plugins hermanos, con el mismo DER: toda entidad puede ser calificada o reaccionar. Son la base de las métricas
de calidad (promedios, reacciones más y menos usadas) y de los "likes" sin inventar un modelo nuevo.

## Cuándo usarlo

- Quieres reacciones con emoji (los «likes») sobre cualquier registro.
- Necesitas medir qué reacciones se usan más y menos.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-comunicacion/com-reacciones/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { reaccionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `reacciones.reaccion` | `com_reacciones` | `reaccion` · `reacciones` | completo | Reacción de un usuario sobre una entidad referenciada, de un tipo del catálogo de la app; una persona puede dejar una o varias según la configuración. |

## Columnas por entidad

### `com_reacciones` (reacciones.reaccion)

Una fila por usuario, entidad y tipo de reacción (PK espacio, referencia, usuario y reacción); de ahí salen los conteos y los votantes.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `tdespacio` | varchar(60) | PK | no | — | — | Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK. |
| `iref` | varchar(120) | PK | no | — | — | Identificador de la entidad referenciada dentro de su tipo de contexto. |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que reaccionó; es el de la sesión. |
| `reaccion` | varchar(64) | PK | no | — | — | Tipo de reacción: el código del catálogo de la app o el propio emoji. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `reacciones.reaccion` | `/reacciones` | `/reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/reacciones/reaccionar` | `reaccionar` | pública | Conmuta la reacción de la sesión sobre la entidad: si ya la tenía la quita, si no la pone (y con una sola permitida reemplaza la anterior). |
| POST | `/reacciones/cambiar` | `cambiar` | pública | Deja la reacción de la sesión sobre la entidad exactamente en el tipo que se pide, sin conmutar. |
| POST | `/reacciones/quitar` | `quitar` | pública | Retira la reacción de la sesión sobre la entidad: la de un tipo concreto o todas si no se indica. |
| GET | `/reacciones/resumen` | `resumen` | pública | Devuelve el resumen de reacciones de varias entidades de un mismo espacio, con las de la sesión en `mias`. |
| GET | `/reacciones/votantes` | `votantes` | pública | Lista paginada de quién reaccionó a una entidad, opcionalmente filtrada por tipo de reacción. |
| GET | `/reacciones/catalogo` | `catalogo` | pública | Devuelve los tipos de reacción de la app y cuántas reacciones admite cada persona. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `catalogo` | mapa | `{}` |
| `maxPorUsuario` | número | `1` |
| `permitirCodigoLibre` | sí/no | `true` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `reacciones.reaccion` | sí | sí | todas | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 6: `POST /reacciones/reaccionar`, `POST /reacciones/cambiar`, `POST /reacciones/quitar`, `GET /reacciones/resumen`, `GET /reacciones/votantes`, `GET /reacciones/catalogo` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 6: `GET /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}`, `POST /reaccion`, `PUT /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}`, `DELETE /reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}`, `GET /reacciones`, `GET /reacciones?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/com-reacciones-01.json","alt":"Diagrama er 1 de com-reacciones","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":984}
```

Versión estática: [SVG](../999-Adjuntos/er/com-reacciones.svg) · [PNG](../999-Adjuntos/er/com-reacciones.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/com-reacciones-02.json","alt":"Diagrama component-diagram 2 de com-reacciones","atributos":"diagram-style=paradigm","ancho":934,"alto":273}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /reaccion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-03.json","alt":"Diagrama flowchart 3 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":564}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-04.json","alt":"Diagrama sequence 4 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":522}
```

---

### list · `GET /reacciones`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-05.json","alt":"Diagrama flowchart 5 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":470}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-06.json","alt":"Diagrama sequence 6 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":470}
```

---

### reaccionar · `POST /reacciones/reaccionar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-07.json","alt":"Diagrama flowchart 7 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":604}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-08.json","alt":"Diagrama sequence 8 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":706}
```

---

### cambiar · `POST /reacciones/cambiar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-09.json","alt":"Diagrama flowchart 9 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":613}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-10.json","alt":"Diagrama sequence 10 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":706}
```

---

### quitar · `POST /reacciones/quitar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-11.json","alt":"Diagrama flowchart 11 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":621}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-12.json","alt":"Diagrama sequence 12 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":706}
```

---

### resumen · `GET /reacciones/resumen`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-13.json","alt":"Diagrama flowchart 13 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":460}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-14.json","alt":"Diagrama sequence 14 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":846}
```

---

### votantes · `GET /reacciones/votantes`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-15.json","alt":"Diagrama flowchart 15 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":460}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-16.json","alt":"Diagrama sequence 16 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":846}
```

---

### catalogo · `GET /reacciones/catalogo`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-reacciones-17.json","alt":"Diagrama flowchart 17 de com-reacciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":457}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-reacciones-18.json","alt":"Diagrama sequence 18 de com-reacciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":846}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { reaccionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";

const reacciones = createServer(reaccionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [reacciones] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { reaccionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";

const reacciones = createClient(reaccionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidad `calificaciones` (tabla `com_calificaciones`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad calificada |
| `iusuario` | string 120 (pk) | quién calibre |
| `valor` | int | de -10 (lo peor) a 10 (lo mejor); 0 es neutro |

- Con -10 y 10 se cubren el dislike y el like; 0 es "no calificado".
- Quien califica es la sesión: el `iusuario` de la fila es el de la sesión.
- **No hay borrado**: una calificación se cambia (hasta 0, que es neutro) pero nunca se elimina (`DELETE` responde 400).
- Fuera de rango: 400 con el detalle.

### Entidad `reacciones` (tabla `com_reacciones`)

| Columna | Tipo | Qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad |
| `iusuario` | string 120 (pk) | quién reaccionó |
| `reaccion` | string 64 (pk) | el TIPO de reacción (el código del catálogo) |

- El modelo es el de una red social (Facebook/Teams): la reacción es un **tipo del catálogo** de la app (su código y su
  emoji), y la PK incluye el tipo: una persona puede dejar **una o varias** según lo que diga la configuración.
- Quien reacciona es la sesión: el `iusuario` de la fila es el de la sesión.
- **Conmutar**: `POST reacciones/reaccionar` con el mismo tipo lo quita; con otro, lo pone (y si la app admite una sola,
  cambia la que hubiera). `POST reacciones/cambiar` deja exactamente el tipo que se pide.
- A diferencia de la calificación, la reacción se puede retirar (`POST reacciones/quitar`: la de un tipo o todas).
- Sin catálogo (o con `permitirCodigoLibre`), el código es el propio emoji: lo que había antes sigue valiendo.

#### Configuración (por app)

```ts
const reacciones = createServer(reaccionesServer, {
  db,
  cfg: {
    maxPorUsuario: 1, // el defecto: una reacción por persona (Facebook)
    permitirCodigoLibre: true, // si la app no tiene catálogo, vale cualquier código
    catalogo: {
      app1: {
        maxPorUsuario: 3, // esta app admite tres (Teams)
        tipos: [
          { codigo: "like", emoji: "👍", nombre: "Me gusta", orden: 0 },
          { codigo: "celebrar", emoji: "🎉", nombre: "Celebrar", orden: 1 },
        ],
      },
    },
  },
});
```

- `GET reacciones/catalogo?iapp=` → los tipos de la app y cuántas reacciones admite cada persona (el picker del front).
- La app activa sale de `services.contexto`, de la cabecera `X-App` o de la sesión.

#### Conteos y votantes

- `GET reacciones/resumen?tdespacio=&irefs=a,b` → `{ [iref]: { total, porTipo: { like: 3 }, mias: [...] } }`: el total, los
  conteos por tipo y las reacciones de la sesión. Las entidades sin reacciones también vienen.
- `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=` → quién reaccionó y con qué (no es anónimo).

#### Evento hacia las notificaciones

La reacción avisa al consumidor con `services.alReaccionar(evento)`: `{ tipo, tdespacio, iref, iusuario, reaccion, emoji,
anterior, iapp }`. El consumidor lo cablea a su campana (`com-notificaciones`):

```ts
const reacciones = createServer(reaccionesServer, {
  db,
  cfg: { catalogo: CATALOGO },
  services: { alReaccionar: (e) => notif.notificar({ destinatarios: [dueñoDe(e.tdespacio, e.iref)], titulo: "Reacción", tipo: "reaccion" }) },
});
```

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST calificaciones/calificar` | sesión | califica o recalifica la entidad de la sesión |
| CRUD `calificaciones` | sesión | completo (el `iusuario` lo pone la sesión) |
| `POST reacciones/reaccionar` | sesión | conmuta la reacción de la sesión (la misma la quita) |
| `POST reacciones/cambiar` | sesión | la reacción de la sesión es exactamente la que se pide |
| `POST reacciones/quitar` | sesión | retira la reacción de la sesión (la de un tipo o todas) |
| `GET reacciones/resumen` | sesión | el total, los conteos por tipo y las reacciones de la sesión |
| `GET reacciones/votantes` | sesión | quién reaccionó (paginado) |
| `GET reacciones/catalogo` | — | los tipos de la app y cuántas reacciones admite cada persona |
| CRUD `reacciones` | sesión | completo |

### Montar

```ts
const calificaciones = createServer(calificacionesServer, { db, cfg: {} });
const reacciones = createServer(reaccionesServer, { db, cfg: { catalogo: { app1: { tipos: [{ codigo: "like", emoji: "👍" }] } } } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [calificaciones, reacciones] });
await router.seed();
```

La reacción migra sola la tabla que venía del modelo viejo (una reacción por persona): la recrea con la PK nueva (tipo
incluido) y copia las filas.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `090-Calificaciones-y-reacciones`.

## Código

La carpeta del plugin es `src/03-plugins/03-comunicacion/com-reacciones/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
