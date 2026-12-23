---
title: Acortador de URLs
tags: [plugin, dat-cuturl, der]
aliases: [dat-cuturl, cuturl, 240-Cuturl]
---

# Acortador de URLs

## Qué resuelve

Enlaces cortos con un código público, por ejemplo para los links de pago.

Plugin transversal (`src/03-plugins/04-datos/dat-cuturl/`): una tabla de enlaces cortos con un **id en base 36** y su
destino. Sirve para los links de pago (y de lo que la app quiera): el enlace público es `sitio.com/x/<id>` y el servidor
lo **redirige** (302).

Es TRANSVERSAL: no sabe de pagos ni de catálogos. El `tipo` (`pago`, `login`…) y el `origin` + `idorigin` los pone
la app; el plugin sólo acorta, redirige, **anula** y (si lo pides) **gasta** el enlace al abrirlo.

## Cuándo usarlo

- Necesitas enlaces cortos con un código público (por ejemplo, los links de pago).
- Quieres anular un enlace o que se gaste al abrirlo (un solo uso).

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/04-datos/dat-cuturl/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `cuturl.urlcorta` | `dat_urls` | `cuturl` · `cuturls` | no se publica por CRUD | Un enlace corto: su id en base 36, el destino al que redirige y su estado; puede caducar, ser de un solo uso o anularse. |

## Columnas por entidad

### `dat_urls` (cuturl.urlcorta)

Enlaces cortos con su destino, su estado, sus visitas y su origen.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `idurl` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Id del enlace en base 36, que pone el motor; es el que va en `/x/<id>`. |
| `destino` | text |  | no | — | — | URL a la que redirige el enlace corto. |
| `tipo` | varchar(40) |  | no | `"pago"` | — | Clase de enlace (por ejemplo `pago`); `pago` por defecto. |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa dueña del enlace, para aislar por empresa. |
| `origin` | varchar(80) |  | sí | — | — | Origen que generó el enlace (por ejemplo `pago`); junto con `idorigin` permite anular los enlaces anteriores. |
| `idorigin` | varchar(120) |  | sí | — | — | Id del objeto del origen al que pertenece el enlace. |
| `estado` | varchar(20) |  | no | `"activo"` | — | Estado del enlace: `activo` por defecto; pasa a `usado` o `anulado` y 410 cuando ya no sirve. |
| `expira` | datetime |  | sí | — | — | Fecha y hora en que caduca el enlace; vacío si no caduca. |
| `visitas` | int |  | sí | `0` | — | Cuántas veces se ha abierto el enlace. |
| `unSoloUso` | bool |  | sí | `false` | — | Si es true, el enlace se consume al abrirlo y la segunda vez responde 410. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora de creación del enlace. |
| `fhmod` | datetime |  | sí | — | — | Fecha y hora del último cambio del enlace (visita, uso o anulación). |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/url` | `crear` | sesión | `POST url`: crea un enlace corto y devuelve su id y su URL pública. |
| GET | `/url/{id}` | `resolver` | pública | `GET url/{id}`: el destino del enlace o su estado si ya no sirve, en JSON y sin redirigir. |
| POST | `/url/{id}/anular` | `anular` | sesión | `POST url/{id}/anular`: anula el enlace para que ya no resuelva. |
| POST | `/urls/anular` | `anularVarios` | sesión | `POST urls/anular`: anula todos los enlaces activos de un origen, menos el que se conserva. |
| GET | `/urls` | `listar` | sesión | `GET urls`: los enlaces del consumidor, filtrables por origen, empresa y tipo. |
| GET | `/x/{id}` (raíz del origen) | `gateway` | pública | `GET x/{id}`: el gateway público; responde 302 al destino si el enlace está activo y 410 si ya no sirve. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `basePublica` | texto | — |

| Campo | Qué es |
|---|---|
| `basePublica` | la URL con la que se arman los enlaces (`basePublica/x/<id>`) |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `cuturl.urlcorta` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 2: `GET /url/{id}`, `GET /x/{id}` | ninguna sesión |
| sesión | 4: `POST /url`, `POST /url/{id}/anular`, `POST /urls/anular`, `GET /urls` | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/dat-cuturl-01.json","alt":"Diagrama er 1 de dat-cuturl","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":1516}
```

Versión estática: [SVG](../999-Adjuntos/er/dat-cuturl.svg) · [PNG](../999-Adjuntos/er/dat-cuturl.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/dat-cuturl-02.json","alt":"Diagrama component-diagram 2 de dat-cuturl","atributos":"diagram-style=paradigm","ancho":934,"alto":192}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### crear · `POST /url`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-cuturl-03.json","alt":"Diagrama flowchart 3 de dat-cuturl","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":771}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-cuturl-04.json","alt":"Diagrama sequence 4 de dat-cuturl","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":753}
```

---

### resolver · `GET /url/{id}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-cuturl-05.json","alt":"Diagrama flowchart 5 de dat-cuturl","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":542}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-cuturl-06.json","alt":"Diagrama sequence 6 de dat-cuturl","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":816}
```

---

### anular · `POST /url/{id}/anular`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-cuturl-07.json","alt":"Diagrama flowchart 7 de dat-cuturl","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":613}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-cuturl-08.json","alt":"Diagrama sequence 8 de dat-cuturl","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":687}
```

---

### anularVarios · `POST /urls/anular`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-cuturl-09.json","alt":"Diagrama flowchart 9 de dat-cuturl","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":672}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-cuturl-10.json","alt":"Diagrama sequence 10 de dat-cuturl","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":753}
```

---

### listar · `GET /urls`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-cuturl-11.json","alt":"Diagrama flowchart 11 de dat-cuturl","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":644}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-cuturl-12.json","alt":"Diagrama sequence 12 de dat-cuturl","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":687}
```

---

### gateway · `GET /x/{id}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/dat-cuturl-13.json","alt":"Diagrama flowchart 13 de dat-cuturl","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":542}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/dat-cuturl-14.json","alt":"Diagrama sequence 14 de dat-cuturl","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":802}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

const cuturl = createServer(cuturlServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [cuturl] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

const cuturl = createClient(cuturlPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
```

## Detalle y reglas

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

const urls = createServer(cuturlServer, {
  db,
  cfg: { basePublica: "https://miapp.com" },
  services: { contexto },          // resuelve la empresa activa (opcional)
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [urls] });
await router.seed();
```

### La tabla

| Tabla | Columnas |
|---|---|
| `dat_urls` | `idurl` (pk, **base 36**: la pone el motor), `destino`, `tipo`, `iempresa`, `origin`, `idorigin`, `estado` (`activo`/`anulado`/`usado`), `expira`, `visitas`, `unSoloUso`, `fhcre`, `fhmod` |

### Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/x/{id}` (en el ORIGEN) | el **GATEWAY**: 302 al destino, sin cuerpo (404 si el id no existe; 410 si el enlace ya no sirve) |
| POST | `/url` | crea un enlace corto (destino, tipo, origin/idorigin, expiración, un solo uso) |
| GET | `/url/{id}` | **consulta** el destino (o su estado) en JSON, sin redirigir |
| POST | `/url/{id}/anular` | mata el enlace |
| POST | `/urls/anular` | anula todos los de un `origin`+`idorigin` menos el que se conserva |
| GET | `/urls?origin=&idorigin=&iempresa=&tipo=` | los enlaces del consumidor |

En el JSON transversal estas rutas se escriben con los **comodines** de la gramática (`@ # $ %`): `alias: { url: "url/{id}" }`
(`%url`), `path: "$listar/anular"` (`$listar` → `urls`), `rootPaths: { gateway: { path: "x/{id}" } }` y el espacio de
nombres del plugin (`@name`, `@singular`, `@plural`).
Un comodín NO cambia la URL servida: sólo la compacta, y **todos son opcionales** (un `path` literal y extenso sigue
valiendo). La gramática completa está en [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

### El GATEWAY (`GET /x/<id>`)

Es el camino PRINCIPAL: el enlace corto lleva al destino **de inmediato**.

- **302** con la cabecera `Location` y **sin cuerpo** (tampoco JSON): un navegador, un `<a>`, un QR o un `fetch`
  (`redirect: "follow"`) llegan directo a lo que apunta el enlace (un sitio, un video, un archivo: lo que sea).
- **302** y no 301: los destinos pueden cambiar y el 301 se cachea para siempre.
- **404** si el id no existe o no es válido; **410** (texto plano) si el enlace está anulado, usado o vencido.
- El prefijo `/x/` es el prefijo COMODÍN de acortamiento (una letra: corto a propósito) y está **RESERVADO** a este
  plugin: si otro plugin (o la app) declara una ruta de raíz que empieza por `/x/`, el motor **aborta al montar el
  router** (nadie más lo pisa).
- **Sin redirecciones abiertas**: sólo redirige al destino **REGISTRADO** (el de la fila) y sólo si es `http(s)`
  (nunca `javascript:`, `data:` ni `file:`). Un parámetro del request no cambia el destino.

### Reglas

- El **id** es el autoincremental del motor en **base 36** (`1`, `2`… `z`, `10`…): es también el código público
  (no hay columna `codigo`). El código en base 62 quedó **eliminado** (8-dic-2026).
- Los ids se **normalizan**: espacios fuera y MAYÚSCULAS dentro (`/x/1A` → el enlace `1a`).
- Los **códigos legados** (base 62, con relleno: `00000A`) siguen redirigiendo: la tabla de equivalencias los traduce
  a su id en base 36 (`00000A` → `10`). Los enlaces viejos con `#` NO: ahora el enlace es `/x/<id>`.
- Cada visita suma el contador (`visitas`).
- Un enlace de **un solo uso** (`unSoloUso: true`) se **consume al abrirlo** por el GATEWAY: la segunda vez contesta
  410 `usado`. Consultarlo por JSON (`GET url/{id}`) **no** lo consume.
- Un enlace **caduca** con `expira` (fecha) o con `ttlMinutos` (minutos desde ahora); el alta devuelve cuándo caduca.
- El destino tiene que ser una URL `http(s)`: si no, 400.
- El aislamiento es por empresa (del `services.contexto` del consumidor o de la cabecera `x-empresa`): sin ella, no se
  filtra.

### Anular (el caso de los pagos)

Al generar el link de un pago se **anulan los anteriores del mismo pago** (menos el vigente): así nadie paga dos veces
con un link viejo.

```ts
await urls.anularVarios({ origin: "pago", idorigin: "p1", conservar: idVigente });
```

Un link anulado responde **410** con su estado: la app que lo abre puede avisar («este link ya no sirve») en vez de
redirigir a un pago que ya se hizo.

### Un enlace de un solo uso (el caso del acceso por WhatsApp)

Un enlace que se usa una vez (un acceso, un login) se crea con `unSoloUso: true` y, si hace falta, con `ttlMinutos`:

```ts
const { id, url, expira } = await urls.crear({
  destino: "https://miapp.com/entrar?token=...",
  tipo: "login",
  unSoloUso: true,
  ttlMinutos: 15,
});
// url === "https://miapp.com/x/7" · expira === (dentro de 15 minutos)
```

Al abrirlo, redirige y lo **gasta**: la segunda vez contesta **410**. Preguntar el destino (`GET url/{id}`) no lo
gasta, así el front puede preguntar el destino antes de redirigir.

### Pruebas

`tests/plugins/04-datos/cuturl-gateway.test.ts`: el alta (id en base 36 y URL del GATEWAY), el 302 sin cuerpo, el `fetch` que
sigue la redirección hasta el destino, el 404 (id inexistente o inválido), la normalización (mayúsculas), los códigos
legados, el enlace de un solo uso, el 410 (vencido y anulado), el contador de visitas, la consulta en JSON, la ausencia
de redirección abierta, el rechazo de los destinos que no son `http(s)`, el prefijo `/x/` reservado y la anulación
(individual y en bloque), la caducidad con TTL y el aislamiento por empresa.

### El renombrado (7-dic-2026)

El plugin se llamaba `dat-url` (alias `urlPlugin`/`urlServer`, carpeta `dat-url/`). Ahora es **`dat-cuturl`**
(alias `cuturlPlugin`/`cuturlServer`, carpeta `dat-cuturl/`). Las **rutas no cambian**
(`/url`, `/urls`): lo que cambia es el nombre del import y de la carpeta. La tabla sigue siendo `dat_urls`.

### El cambio del 8-dic-2026 (el GATEWAY)

Antes el enlace público era `sitio.com#u-<tipo>-<codigo>` (con `#` y el **código** en base 62) y `GET url/{codigo}`
redirigía. Ahora:

- El **id** es el autoincremental en **base 36** (la pk `b36`) y el **GATEWAY** `GET /x/<id>` redirige (302, sin cuerpo).
- `GET url/{id}` queda como la **consulta** en JSON (para quien necesita el destino sin ir).
- Los códigos en base 62 que hubieran salido publicados siguen redirigiendo (tabla de equivalencias).

### Frontera con la app

El plugin no sabe **qué** es un enlace: sus tipos (`pago`, `login`…), su expiración y sus textos son de la app. Lo
que sí es de DER: el id, el GATEWAY, la consulta, la anulación, el consumo de un solo uso y el aislamiento.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `240-Cuturl`.

## Código

La carpeta del plugin es `src/03-plugins/04-datos/dat-cuturl/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
