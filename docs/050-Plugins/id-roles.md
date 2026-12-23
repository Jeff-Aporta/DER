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

El plugin vive en `src/03-plugins/02-identidad/id-roles/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";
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
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/id-roles-01.json","alt":"Diagrama er 1 de id-roles","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":1546}
```

Versión estática: [SVG](../999-Adjuntos/er/id-roles.svg) · [PNG](../999-Adjuntos/er/id-roles.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/id-roles-02.json","alt":"Diagrama component-diagram 2 de id-roles","atributos":"diagram-style=paradigm","ancho":934,"alto":192}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### mios · `GET /roles/s/mios`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-roles-03.json","alt":"Diagrama flowchart 3 de id-roles","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":580}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-roles-04.json","alt":"Diagrama sequence 4 de id-roles","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":665}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { rolesServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";

const roles = createServer(rolesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [roles] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";

const roles = createClient(rolesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Cómo se usa

- Los nombres de los roles los decide cada app (puede declarar su catálogo en la configuración); DER solo da el modelo y las herramientas.
- Al iniciar sesión, `conRoles` carga los roles en la sesión; `tieneRolGlobal` y `tieneRolEnApp` responden si alguien los tiene.
- `misRoles()` devuelve los roles de quien pregunta: `{ globales: ["root"], apps: { "7": ["admn_main"] } }`.

No depende de [[id-identity|identidad]] ni de [[id-permisos|permisos]]: los roles dicen **quién es** alguien; los permisos dicen **qué puede hacer** cada rol.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/02-identidad/id-roles/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
