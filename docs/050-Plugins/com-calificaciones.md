---
title: Calificaciones
tags: [plugin, com-calificaciones, der]
aliases: [com-calificaciones, calificaciones]
---

# Calificaciones

## Qué resuelve

Calificar cualquier registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.

## Cuándo usarlo

- Quieres puntuar un registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.
- Necesitas promedios de calidad sin inventar un modelo nuevo.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-comunicacion/com-calificaciones/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { calificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `calificaciones.calificacion` | `com_calificaciones` | `calificacion` · `calificaciones` | completo | Calificación de un usuario sobre una entidad referenciada, un entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro. |

## Columnas por entidad

### `com_calificaciones` (calificaciones.calificacion)

Una fila por usuario y entidad calificada (PK espacio, referencia y usuario); no admite borrado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `tdespacio` | varchar(60) | PK | no | — | — | Tipo de contexto de la entidad referenciada (por ejemplo `tks`); relación abierta, sin FK. |
| `iref` | varchar(120) | PK | no | — | — | Identificador de la entidad referenciada dentro de su tipo de contexto. |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que emite el voto; es el de la sesión. |
| `valor` | int |  | no | — | — | Calificación entera de -10 (lo peor) a 10 (lo mejor); 0 es neutro y equivale a no calificado. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `calificaciones.calificacion` | `/calificaciones` | `/calificacion/{tdespacio}/{iref}/{iusuario}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/calificaciones/calificar` | `calificar` | pública | Califica o recalifica la entidad indicada con la sesión como autora; fuera de rango responde 400. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

Este plugin no declara claves de configuración que se lean de su esquema.

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `calificaciones.calificacion` | sí | sí | todas | `prePost` · `prePut` |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 1: `POST /calificaciones/calificar` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 6: `GET /calificacion/{tdespacio}/{iref}/{iusuario}`, `POST /calificacion`, `PUT /calificacion/{tdespacio}/{iref}/{iusuario}`, `DELETE /calificacion/{tdespacio}/{iref}/{iusuario}`, `GET /calificaciones`, `GET /calificaciones?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/com-calificaciones-01.json","alt":"Diagrama er 1 de com-calificaciones","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":984}
```

Versión estática: [SVG](../999-Adjuntos/er/com-calificaciones.svg) · [PNG](../999-Adjuntos/er/com-calificaciones.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/com-calificaciones-02.json","alt":"Diagrama component-diagram 2 de com-calificaciones","atributos":"diagram-style=paradigm","ancho":934,"alto":214}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /calificacion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-calificaciones-03.json","alt":"Diagrama flowchart 3 de com-calificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":614}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-calificaciones-04.json","alt":"Diagrama sequence 4 de com-calificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":556}
```

---

### list · `GET /calificaciones`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-calificaciones-05.json","alt":"Diagrama flowchart 5 de com-calificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":443}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-calificaciones-06.json","alt":"Diagrama sequence 6 de com-calificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":468}
```

---

### calificar · `POST /calificaciones/calificar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-calificaciones-07.json","alt":"Diagrama flowchart 7 de com-calificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":580}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-calificaciones-08.json","alt":"Diagrama sequence 8 de com-calificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":692}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { calificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";

const calificaciones = createServer(calificacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [calificaciones] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { calificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";

const calificaciones = createClient(calificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Cómo funciona

- Cada usuario tiene **una** calificación por registro: si vuelve a calificar, cambia su valor (0 es neutro). No se borra.
- El registro calificado se identifica por su espacio (`tdespacio`, por ejemplo `tks`) y su id (`iref`), así que cualquier tabla, presente o futura, puede recibir calificaciones sin migrar nada.

```ts
await calificaciones.calificar({ tdespacio: "tks", iref: "42", valor: 8 });
```

Comparte el modelo con [[com-reacciones|las reacciones]]; juntos son la base de las métricas de calidad.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/03-comunicacion/com-calificaciones/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
