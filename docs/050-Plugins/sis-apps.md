---
title: Apps
tags: [plugin, sis-apps, der]
aliases: [sis-apps, apps, 190-Apps]
---

# Apps

## Qué resuelve

Cada negocio como una app aislada: su identificador, su marca, su modo y la limpieza de sus datos.

Una **app** es el clon que se **aísla** del resto: su `iapp` (el identificador de la instancia) viaja en la cabecera
`X-App` —o en la sesión— y **toda** entidad de su ámbito lo filtra. Una empresa del CRM puede tener varias apps
(`riogo24`, `hotel-bogota`…), y cada una es **removible**: un comando de purga borra todo lo suyo.

La app guarda lo que el front necesita para **pintarse** (marca, modo, servidor) y lo que el CRM necesita para
**administrarla** (empresa, si es demo, soporte de WhatsApp). No guarda el negocio: el catalogo, los pedidos y los pagos
viven en sus propios plugins, siempre con `iapp`.

## Cuándo usarlo

- Un negocio debe vivir como una app aislada, con su marca, su modo y su servidor.
- Quieres poder borrar todo lo de una app con un comando de purga.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-apps/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { appsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `apps.app` | `sis_apps` | `app` · `apps` | no se publica por CRUD | Una app (instancia de negocio): su nombre, modo, empresa, marca y datos de contacto por WhatsApp. |

## Columnas por entidad

### `sis_apps` (apps.app)

Tabla de las apps: una fila por instancia de negocio, con la marca que pinta el front y la marca de demo para poder purgar sus datos.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iapp` | varchar(40) | PK | no | — | — | Identificador de la app: el que viaja en la cabecera `X-App`; se deduce del nombre si no se da. |
| `nombre` | varchar(160) |  | no | — | — | Nombre visible de la app. |
| `modo` | string |  | no | — | — | Modo de la app: decide la plantilla, los textos y el flujo; el catálogo de modos lo declara cada app. |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa del CRM que administra la app (la del claim `iempresa` de la sesión); vacío si no tiene. |
| `bdemo` | bool |  | sí | `false` | — | Si la app es de demostración (por defecto no): permite purgar sus datos. |
| `servidor` | varchar(300) |  | sí | — | — | Dirección del servidor de la app, que el front recibe en su vista pública. |
| `marca` | json |  | sí | — | — | Marca de la app (JSON): lo que pinta el front, como logo y colores. |
| `soporte_wa` | bool |  | sí | `false` | — | Si la app ofrece soporte por WhatsApp (por defecto no). |
| `contacto_wa` | varchar(60) |  | sí | — | — | Número de contacto de WhatsApp de la app; se muestra en su vista pública. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se creó la app. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/apps/{iapp}/publica` | `publica` | pública | Devuelve la app tal como la ve el front (nombre, modo, marca, servidor y contacto de WhatsApp), sin sesión y sin datos internos. |
| GET | `/apps` | `listarApps` | pública | Lista las apps del ámbito (la del `X-App` si viene; si no, las de la empresa), filtrables por modo, empresa y texto `q`. Requiere el permiso `apps.administrar`. |
| POST | `/apps` | `crearApp` | pública | Crea una app; si no se da el `iapp`, el servidor lo deduce del nombre. Requiere el permiso `apps.administrar`. |
| PUT | `/apps/{iapp}` | `cambiarApp` | pública | Cambia lo editable de la app `iapp` (el `iapp` no cambia). Requiere el permiso `apps.administrar`. |
| PUT | `/apps` | `cambiarAppCuerpo` | pública | Cambia lo editable de una app llevando el `iapp` en el cuerpo en vez de en la ruta. Requiere el permiso `apps.administrar`. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `cabecera` | texto | `"x-app"` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `apps.app` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 5: `GET /apps/{iapp}/publica`, `GET /apps`, `POST /apps`, `PUT /apps/{iapp}`, `PUT /apps` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

| Acción | Qué protege |
|---|---|
| `apps.administrar` | la lista, el alta y el cambio de apps |

La puerta la trae el plugin `permissions` (matriz rol × acción en la base). Sin ese plugin, las rutas exigirán sesión y
listo.

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/sis-apps-01.json","alt":"Diagrama er 1 de sis-apps","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":1320}
```

Versión estática: [SVG](../999-Adjuntos/er/sis-apps.svg) · [PNG](../999-Adjuntos/er/sis-apps.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/sis-apps-02.json","alt":"Diagrama component-diagram 2 de sis-apps","atributos":"diagram-style=paradigm","ancho":934,"alto":192}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### publica · `GET /apps/{iapp}/publica`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-apps-03.json","alt":"Diagrama flowchart 3 de sis-apps","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":469}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-apps-04.json","alt":"Diagrama sequence 4 de sis-apps","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":904}
```

---

### listarApps · `GET /apps`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-apps-05.json","alt":"Diagrama flowchart 5 de sis-apps","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-apps-06.json","alt":"Diagrama sequence 6 de sis-apps","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":870}
```

---

### crearApp · `POST /apps`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-apps-07.json","alt":"Diagrama flowchart 7 de sis-apps","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":695}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-apps-08.json","alt":"Diagrama sequence 8 de sis-apps","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":711}
```

---

### cambiarApp · `PUT /apps/{iapp}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-apps-09.json","alt":"Diagrama flowchart 9 de sis-apps","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-apps-10.json","alt":"Diagrama sequence 10 de sis-apps","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":711}
```

---

### cambiarAppCuerpo · `PUT /apps`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-apps-11.json","alt":"Diagrama flowchart 11 de sis-apps","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":695}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-apps-12.json","alt":"Diagrama sequence 12 de sis-apps","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":711}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { appsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";

const apps = createServer(appsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [apps] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { appsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";

const apps = createClient(appsPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Tabla

| Tabla | Columnas |
|---|---|
| `sis_apps` | `iapp` (pk), `nombre`, `modo`, `iempresa`, `bdemo`, `servidor`, `marca` (json), `soporte_wa`, `contacto_wa`, `fhcre` |

- `iapp`: la clave de la instancia (`riogo24`). Es texto libre, pero se normaliza a minúsculas y sin espacios.
- `modo`: el modo de la app (texto libre, lo declara cada app: `restaurante` y `tienda` son productos con carrito;
  `hotel`, `barberia` y `salon` son servicios con reserva). Decide la plantilla, los textos y el flujo.
- `iempresa`: la empresa del CRM que administra la app (puede estar vacía: una app de prueba vive suelta).
- `bdemo`: la app es de demostración. **Solo** una app demo se puede purgar sin `forzar`.
- `servidor`: la URL del API que atiende la app (la lee el front para hablar con el backend).
- `marca`: json `{ colores: [], logo, favicon }` (lo que pinta el front).
- `soporte_wa` / `contacto_wa`: si la empresa contrató soporte por WhatsApp y el número de contacto.
- `fhcre`: cuándo se creó.

### Rutas

| Ruta | Seguridad | Que hace |
|---|---|---|
| `GET apps/{iapp}/publica` | publica | la app tal como la ve el front: `nombre`, `modo`, `marca`, `servidor`, `contacto_wa` (nada de datos internos) |
| `GET apps?modo=&iempresa=&q=` | `apps.administrar` | las apps del ámbito (la del `X-App` si lo hay; si no, las de la empresa de la sesión) |
| `POST apps` | `apps.administrar` | crea la app (el `iapp` se deduce del nombre si no viene) |
| `PUT apps/{iapp}` | `apps.administrar` | cambia lo editable de la app (el `iapp` **no** cambia) |
| `PUT apps` | `apps.administrar` | lo mismo, con el `iapp` en el cuerpo |

La **publica** no exige sesión y filtra: no devuelve ni la empresa, ni si es demo, ni la fecha de creación, ni la clave.
Solo lo que el front puede pintar.

### El ámbito (`ambitoApp`)

```ts
import { ambitoApp } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";

const iapp = ambitoApp(ctx);        // la cabecera X-App o el claim iapp de la sesión; 400 si no hay ninguna
```

Es el helper que usan los demás plugins (catalogo, pedidos, pagos, reservas): **toda** ruta de datos filtra por `iapp`, y
si la petición no trae ámbito, la respuesta es un **400** ("Falta el ambito de la app: usa la cabecera X-APP"), nunca un
listado entero.

La lista de apps también respeta el aislamiento: con `X-App` devuelve **solo** esa app; sin él, las de la empresa de la
sesión (`iempresa` de la sesión o cabecera `X-Empresa`); sin empresa tampoco (el instalador), todas.

### La purga (el clon removible)

```ts
const r = await apps.purgarApp("riogo24", ["sis_apps", "catalogo_productos", "pag_intentos"]);
// { iapp: "riogo24", tablas: [{ tabla: "catalogo_productos", borrados: 171 }], total: 171 }
```

- Borra **todas** las filas con ese `iapp` en las tablas indicadas (cada tabla debe ser una entidad de DER de la **misma
  base** que el plugin y tener la columna `iapp`).
- Si `sis_apps` va en la lista, también se borra la fila de la app (el clon desaparece entero).
- Solo se purga una app **demo** (`bdemo`); para las demás hace falta `forzar` (403 sin él).
- Una app que no existe da 404 y una tabla que no administra ningún controller de esa base da 400.

### Errores comunes

- **400** "Falta el ambito de la app": la petición no trae `X-App` ni claim `iapp`.
- **403** "La app «x» no es demo: la purga exige forzar": la purga de una app real necesita `forzar`.
- **404** "Esa app no existe": el `iapp` no está dado de alta.
- **409** "Ya existe una app con ese iapp": la clave es única.
- Un `PUT` no cambia el `iapp`: para cambiarlo hay que dar de alta otra app.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `190-Apps`.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-apps/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
