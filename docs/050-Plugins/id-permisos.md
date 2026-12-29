---
title: Permisos (RBAC)
tags: [plugin, id-permisos, der]
aliases: [id-permisos, permisos, 180-Permisos]
---

# Permisos (RBAC)

## Qué resuelve

Qué puede hacer cada quien: roles, el catálogo de acciones y la matriz rol × acción guardada en la base.

El transversal de **roles y permisos**: el codigo no conoce nombres de rol, solo comprueba **ACCIONES**
(`usuarios.rol`, `tiquetes.ver`). Los roles, el catalogo de acciones y la matriz (rol x accion) viven **en la base**:
cambiar un permiso es un `PUT`, no un despliegue.

Este es **EL** plugin de permisos de DER (fusiono el antiguo `permissions`, que traia grupos, roles y un vector de
acciones por verbo): trae el catalogo de acciones del **negocio** (bandeja, chat, tiquetes, errores, empresa) con su
matriz por rol, y ademas es la **puerta del registro** (`security.permissions`), de modo que el servidor decide con la
misma matriz que ven los front.

Los tres roles base son **root**, **admin** y **auditor** (mas los de trabajo: `gerente`, `agente`, `wrkr`, `lector`,
`cliente`).

## Cuándo usarlo

- El código debe comprobar acciones y no nombres de rol.
- Quieres cambiar un permiso con un `PUT` y no con un despliegue.
- Necesitas que el servidor y los front decidan con la misma matriz rol × acción.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/02-identidad/id-permisos/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { permisosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `permisos.rol` | `id_roles` | `permisos/rol` · `permisos/s/roles` | no se publica por CRUD | Un rol, global (sin empresa) o propio de una empresa, con su nombre, etiqueta y nivel; el nivel ordena y limita quién puede editarlo, pero no concede permisos. |
| `permisos.accion` | `id_acciones` | `permisos/accion` · `permisos/s/acciones` | no se publica por CRUD | Una acción del catálogo (por ejemplo `usuarios.rol`): lo único que el código comprueba para permitir o negar. |
| `permisos.rolaccion` | `id_matriz` | `permisos/celda` · `permisos/s/celdas` | no se publica por CRUD | Una celda de la matriz: si un rol tiene permitida o no una acción del catálogo. |
| `permisos.usuariorol` | `id_asignaciones` | `permisos/asignacion` · `permisos/s/asignaciones` | no se publica por CRUD | La asignación de un rol a un usuario en una empresa, con su vigencia y si es el rol principal. |

## Columnas por entidad

### `id_roles` (permisos.rol)

Tabla `id_roles`: un rol por fila, global o de una empresa.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `irol` | varchar(160) | PK | no | — | — | Identificador del rol: la clave si es global (`root`) o `empresa:clave` si es de una empresa (`acme:supervisor`). |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa dueña del rol; nulo significa rol global, que aplica en cualquier empresa. |
| `grupo` | varchar(60) |  | sí | — | — | Grupo con que se agrupa el rol para mostrarlo. |
| `clave` | varchar(60) |  | no | — | — | Clave corta del rol dentro de su ámbito (por ejemplo `admin`). |
| `nombre` | varchar(120) |  | no | — | — | Nombre legible del rol. |
| `descripcion` | text |  | sí | — | — | Texto que explica para qué sirve el rol. |
| `etiqueta` | varchar(30) |  | sí | — | — | Rótulo corto del rol para el badge de la interfaz. |
| `nivel` | int |  | sí | `0` | — | Número que ordena los roles y desempata el rol principal; nadie edita ni asigna un rol de nivel igual o superior al suyo. No concede permisos. |
| `sistema` | bool |  | sí | `false` | — | Si el rol es de fábrica: no se borra, pero su matriz sí se edita. |
| `bactivo` | bool |  | sí | `true` | — | Si el rol está activo; un rol dado de baja deja de contar. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se creó el rol. |

Relaciones:

- `permisos` (uno a muchos) con `permisos.rolaccion` por `irol` → `irol`.

### `id_acciones` (permisos.accion)

Tabla `id_acciones`: el catálogo de acciones comprobables.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `clave` | varchar(120) | PK | no | — | — | Clave de la acción, con forma `modulo.accion` (por ejemplo `tiquetes.ver`); es la llave primaria. |
| `grupo` | varchar(60) |  | no | — | — | Grupo (módulo) al que pertenece la acción. |
| `descripcion` | varchar(300) |  | sí | — | — | Texto que explica qué permite la acción. |
| `orden` | int |  | sí | `0` | — | Posición con que se ordena la acción dentro de su grupo. |
| `sistema` | bool |  | sí | `false` | — | Si la acción es de fábrica: no se borra. |

### `id_matriz` (permisos.rolaccion)

Tabla `id_matriz`: una fila por par rol y acción, con si está permitido.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `irol` | varchar(160) | PK | no | — | — | Rol al que pertenece la celda. |
| `clave` | varchar(120) | PK | no | — | — | Acción del catálogo a la que se refiere la celda. |
| `permitido` | bool |  | sí | `false` | — | Si el rol tiene concedida la acción; la celda explícita gana sobre el comodín `*` del mismo rol. |

Relaciones:

- `rol` (muchos a uno) con `permisos.rol` por `irol` → `irol`.
- `accion` (muchos a uno) con `permisos.accion` por `clave` → `clave`.

### `id_asignaciones` (permisos.usuariorol)

Tabla `id_asignaciones`: una fila por usuario, empresa y rol asignado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario al que se le asigna el rol. |
| `iempresa` | varchar(40) | PK | no | — | — | Empresa en la que vale la asignación (la global se escribe `*`). |
| `irol` | varchar(160) | PK | no | — | — | Rol asignado. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora en que se creó la asignación. |
| `fhasigno` | datetime |  | sí | — | — | Fecha y hora en que se asignó el rol al usuario. |
| `finicial` | datetime |  | sí | — | — | Inicio de la vigencia de la asignación. |
| `ffinal` | datetime |  | sí | — | — | Fin de la vigencia de la asignación. |
| `bprincipal` | bool |  | sí | `false` | — | Si es el rol principal del usuario en esa empresa. |

Relaciones:

- `rol` (muchos a uno) con `permisos.rol` por `irol` → `irol`.

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/permisos/s/mios` | `mios` | sesión | Devuelve el rol de la sesión y el mapa completo acción a permitido, que es lo que pinta el front. |
| GET | `/permisos/s/puede` | `puede` | sesión | Responde si la sesión tiene permitida la acción indicada en `clave` en la empresa activa. |
| GET | `/permisos/s/roles` | `roles` | sesión | Lista el catálogo de roles visibles: los globales y los de la empresa activa. |
| POST | `/permisos/s/roles` | `crearRol` | sesión | Crea un rol nuevo, de la empresa activa o global, y opcionalmente su matriz de acciones. |
| PUT | `/permisos/s/roles/{irol}` | `editarRol` | sesión | Cambia el nombre, la descripción, la etiqueta, el nivel o la baja de un rol. |
| DELETE | `/permisos/s/roles/{irol}` | `borrarRol` | sesión | Borra un rol de empresa; los roles de sistema no se pueden borrar. |
| GET | `/permisos/s/roles/{irol}/matriz` | `matriz` | sesión | Devuelve la matriz de un rol contra todo el catálogo de acciones. |
| PUT | `/permisos/s/roles/{irol}/matriz` | `ponerMatriz` | sesión | Cambia celdas de la matriz de un rol y devuelve la matriz resultante. |
| GET | `/permisos/s/acciones` | `acciones` | sesión | Lista el catálogo completo de acciones del sistema. |
| PUT | `/permisos/s/acciones` | `crearAccion` | sesión | Da de alta o edita una acción del catálogo sin necesidad de desplegar. |
| GET | `/permisos/s/usuarios/{iusuario}/roles` | `rolesUsuario` | sesión | Lista los roles asignados a un usuario en la empresa activa. |
| PUT | `/permisos/s/usuarios/{iusuario}/roles` | `asignarRoles` | sesión | Reemplaza los roles de un usuario en la empresa activa por los indicados. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `cabeceraEmpresa` | texto | — |
| `empresaGlobal` | texto | — |
| `acciones` | lista | — |
| `roles` | lista | — |
| `accionesExtra` | lista | — |
| `asignaciones` | lista | — |
| `aliases` | mapa | — |
| `denyByDefault` | sí/no | — |
| `admins` | lista | — |
| `rolAdmin` | texto | — |

```ts
createServer(permisosServer, {
  db,
  cfg: { cabeceraEmpresa: "x-empresa", empresaGlobal: "*", accionesExtra: [{ clave: "miapp.facturar", grupo: "miapp" }], asignaciones: [{ iusuario: "u1", iempresa: "acme", roles: ["propietario"] }] },
  services: { contexto },
});
```

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `permisos.rol` | no | no | ninguna | — |
| `permisos.accion` | no | no | ninguna | — |
| `permisos.rolaccion` | no | no | ninguna | — |
| `permisos.usuariorol` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 12: `GET /permisos/s/mios`, `GET /permisos/s/puede`, `GET /permisos/s/roles`, `POST /permisos/s/roles`, `PUT /permisos/s/roles/{irol}`, `DELETE /permisos/s/roles/{irol}`, … | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/id-permisos-01.json","alt":"Diagrama er 1 de id-permisos","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":351}
```

Versión estática: [SVG](../999-Adjuntos/er/id-permisos.svg) · [PNG](../999-Adjuntos/er/id-permisos.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/id-permisos-02.json","alt":"Diagrama component-diagram 2 de id-permisos","atributos":"diagram-style=paradigm","ancho":934,"alto":192}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### mios · `GET /permisos/s/mios`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-03.json","alt":"Diagrama flowchart 3 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":534}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-04.json","alt":"Diagrama sequence 4 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### puede · `GET /permisos/s/puede`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-05.json","alt":"Diagrama flowchart 5 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":531}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-06.json","alt":"Diagrama sequence 6 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### roles · `GET /permisos/s/roles`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-07.json","alt":"Diagrama flowchart 7 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":534}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-08.json","alt":"Diagrama sequence 8 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### crearRol · `POST /permisos/s/roles`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-09.json","alt":"Diagrama flowchart 9 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":636}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-10.json","alt":"Diagrama sequence 10 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":763}
```

---

### editarRol · `PUT /permisos/s/roles/{irol}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-11.json","alt":"Diagrama flowchart 11 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":610}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-12.json","alt":"Diagrama sequence 12 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":763}
```

---

### borrarRol · `DELETE /permisos/s/roles/{irol}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-13.json","alt":"Diagrama flowchart 13 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-14.json","alt":"Diagrama sequence 14 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### matriz · `GET /permisos/s/roles/{irol}/matriz`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-15.json","alt":"Diagrama flowchart 15 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":498}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-16.json","alt":"Diagrama sequence 16 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### ponerMatriz · `PUT /permisos/s/roles/{irol}/matriz`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-17.json","alt":"Diagrama flowchart 17 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":685}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-18.json","alt":"Diagrama sequence 18 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":763}
```

---

### acciones · `GET /permisos/s/acciones`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-19.json","alt":"Diagrama flowchart 19 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":604}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-20.json","alt":"Diagrama sequence 20 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### crearAccion · `PUT /permisos/s/acciones`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-21.json","alt":"Diagrama flowchart 21 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":723}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-22.json","alt":"Diagrama sequence 22 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":763}
```

---

### rolesUsuario · `GET /permisos/s/usuarios/{iusuario}/roles`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-23.json","alt":"Diagrama flowchart 23 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":469}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-24.json","alt":"Diagrama sequence 24 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":696}
```

---

### asignarRoles · `PUT /permisos/s/usuarios/{iusuario}/roles`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/id-permisos-25.json","alt":"Diagrama flowchart 25 de id-permisos","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":660}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/id-permisos-26.json","alt":"Diagrama sequence 26 de id-permisos","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":763}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";

const permisos = createServer(permisosServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [permisos] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { permisosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";

const permisos = createClient(permisosPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidades

| Tabla | Columnas |
|---|---|
| `id_roles` | `irol` (pk), `iempresa` (null = GLOBAL), `clave`, `nombre`, `descripcion`, `etiqueta`, `nivel`, `sistema`, `bactivo`, `fhcre` |
| `id_acciones` | `clave` (pk), `grupo`, `descripcion`, `orden`, `sistema` |
| `id_matriz` | `irol` + `clave` (pk), `permitido` — la matriz editable |
| `id_asignaciones` | `iusuario` + `iempresa` + `irol` (pk), `fhcre`, `fhasigno` |

- `irol`: la clave si el rol es global (`root`), `empresa:clave` si es de una empresa (`acme:supervisor`).
- `iempresa` null = rol GLOBAL: aplica en cualquier empresa. La empresa global se escribe `*` (tambien valen "" y "todas").
- `nivel` ordena y desempata (badge, rol principal); **no concede permisos**.
- `sistema: true` = rol o accion de fabrica: no se borra, pero **su matriz se edita**.

### La semilla

**DER no trae ni un rol ni una accion quemados**: el catalogo de permisos es DATO de la app. Lo siembra el
CONSUMIDOR, y `seed()` inserta **solo lo que falta** (si el rol o la accion ya existe, no se toca: el dueno manda).
Para anadir sin desplegar: `PUT permisos/s/acciones` (accion nueva) o `PUT permisos/s/roles/{irol}/matriz` (celdas).

- `cfg.acciones`: el catalogo de acciones que declara la app (`{ clave, grupo, descripcion }`).
- `cfg.roles`: los roles que declara la app (`{ clave, nombre, descripcion, etiqueta, nivel, grupo, permisos }`, donde
  `permisos` es `"*"` —el comodin— o la lista de acciones permitidas).
- `cfg.accionesExtra`: acciones propias de la app que se suman al catalogo (las de un plugin, por ejemplo).
- `cfg.asignaciones`: a quien se le asigna que rol al sembrar.

El catalogo de la base (`muestralo-api`) son **8 roles** (`root`, `gerente`, `admin`, `auditor`, `agente`, `wrkr`,
`lector`, `cliente`) y **55 acciones**; cada app declara los suyos encima. En DER no vive ninguno: vive en la app.

### Rutas

| Ruta | Que hace |
|---|---|
| `GET permisos/s/mios` | el rol de la sesion y el mapa COMPLETO accion -> permitido (lo que pinta el front) |
| `GET permisos/s/puede?clave=usuarios.rol` | decision para la sesion en la empresa activa |
| `GET permisos/s/roles` | catalogo de roles (globales + los de la empresa) — exige `permisos.ver` |
| `POST permisos/s/roles` | crea un rol (de empresa o global) y opcionalmente su matriz |
| `PUT permisos/s/roles/{irol}` | nombre, descripcion, etiqueta, nivel o baja del rol |
| `DELETE permisos/s/roles/{irol}` | borra un rol de empresa (los de sistema no se borran) |
| `GET permisos/s/roles/{irol}/matriz` | la matriz del rol contra TODO el catalogo |
| `PUT permisos/s/roles/{irol}/matriz` | cambia celdas (`{ acciones: [{ clave, permitido }], reemplazar? }`) |
| `GET permisos/s/acciones` | el catalogo completo de acciones |
| `PUT permisos/s/acciones` | alta/edicion de una accion (sin desplegar) |
| `GET permisos/s/usuarios/{iusuario}/roles` | roles del usuario en la empresa activa |
| `PUT permisos/s/usuarios/{iusuario}/roles` | reemplaza los roles del usuario en la empresa activa |

### Verbos (server)

| Verbo | Que hace |
|---|---|
| `puede(usuario, empresa, clave)` | decision (true/false) |
| `exigir(usuario, empresa, clave)` | lanza 403 si no puede |
| `permisosDe(usuario, empresa)` | mapa accion -> permitido |
| `rolesDe(usuario, empresa)` | los roles vigentes del usuario en esa empresa |
| `misPermisos(usuario, empresa)` | rol principal, roles y mapa completo |
| `catalogo()` | el catalogo de acciones |
| `roles(empresa)` | los roles visibles en esa empresa |
| `matriz(irol)` | la matriz del rol contra el catalogo |
| `crearRol` / `editarRol` / `borrarRol` / `ponerMatriz` / `crearAccion` | administracion (exigen actor y nivel) |
| `rolesUsuario` / `asignarRoles` / `quitarRol` / `ponerRoles` | asignacion de roles a usuarios |
| `exigirPermiso(ctx, clave)` / `tienePermiso(ctx, clave)` | en un handler: leen la sesion y la empresa activa |

### Quien puede que (`quienesPueden`)

La pregunta **inversa** de `puede`: no se pregunta persona por persona, se pregunta **quien** puede una accion en una
empresa. Da el MISMO resultado que `decidir` (se comprueba con las dos), pero en una sola consulta.

| Verbo | Que hace |
|---|---|
| `quienesPueden(accion, { empresa })` | los ids de las personas que pueden la accion en esa empresa |
| `invalidarPermisos()` | avisa de que los permisos cambiaron fuera del plugin (la app edita la base) |

- Cuentan los roles **globales** y los de esa empresa, la **vigencia** de la asignacion, el **comodin** `*` y la
  **celda explicita** (que gana sobre el comodin del mismo rol).
- Las personas **de baja** no cuentan: la app las declara con el servicio `personasDeBaja`.
- El resultado se **memoriza** por accion y empresa, y se invalida con cada cambio de rol, de matriz o de asignacion
  (que ademas emite el suceso `permisos`, para que el canal en vivo repida los permisos sin sondeos).

### La capacidad `permisos.quienes`

Otro plugin la pide **por el nombre** (sin importar este) y con ella sabe a quien hay que avisar:

```ts
const permisos = servicioDe<ProveedorPermisos>(otroPlugin, "permisos.quienes");
const personas = await permisos.quienesPueden("tiquetes.ver", { empresa: "acme" });
const quitar = permisos.alCambiar((suceso) => { /* suceso.tipo === "permisos" */ });
```

| Servicio (opcional) | Que declara |
|---|---|
| `personasDeBaja(empresa)` | los ids de las personas que ya no cuentan (cuentas inactivas) |
| `personasPorRol(claveRol, empresa)` | las personas de un rol, cuando la app guarda el rol en su propia tabla |

### La puerta del registro

Este plugin tambien es la puerta de permisos del router (`security.permissions`):

- La **accion** de la ruta es su id estable (`GET:/permisos/s/roles`, `DELETE:/producto/{iproducto}`).
- `cfg.aliases` la traduce a una clave del catalogo (`{ "DELETE:/producto/{iproducto}": "productos.borrar" }`).
- Si la clave **no esta en el catalogo**, se permite (o se **niega** si `cfg.denyByDefault`): la puerta solo empieza a
  negar cuando el consumidor lo configura.
- `cfg.admins` + `cfg.rolAdmin` (la app lo declara; DER no presume ningun nombre de rol): los usuarios que reciben ese
  rol al sembrar (la semilla NO pisa lo que el dueno ya haya cambiado).

### Migracion (del plugin `permissions` viejo)

Al sembrar, los datos del plugin antiguo se copian al esquema nuevo (`permisos_roles` → `id_roles`,
`permisos_acciones` → `id_matriz`, `permisos_rolesusuario` → `id_asignaciones`) y las tablas viejas se borran. Las
tablas `rbac_*` se renombran (idempotente) a `id_*`. Los ids de ruta viejos (`GET /permisos` para el perfil y
`PUT /permisos` para la carga) ya no existen: ahora son `GET /permisos/s/mios` y `GET/PUT /permisos/s/acciones` +
`PUT /permisos/s/roles/{irol}/matriz`.

### Reglas

- El permiso se resuelve por **ACCION**: para cada rol vigente del usuario, la celda explicita gana sobre el comodin
  `*` del mismo rol; los roles se **suman** (union: el permiso de cualquiera vale).
- La empresa sale de `services.contexto` (el que la resuelve y valida) o, si no hay, de la cabecera `x-empresa`.
- Un rol global solo lo edita quien tenga comodin; nadie asigna ni edita un rol de nivel igual o superior al suyo.
- Los roles de una empresa **no aplican** en otra (salvo los globales).
- La **vigencia** de la asignacion cuenta: sin `finicial`/`ffinal` vale siempre; si `ffinal` ya paso (o `finicial` todavia no llega), el rol ya no cuenta (ni en `puede` ni en `quienesPueden`).
- Alias de compatibilidad: si el usuario no tiene filas en `id_asignaciones`, el servidor puede derivar su rol
  del servicio `rolesDerivados` (por ejemplo, el rol que la app guarda por empresa).

### Errores comunes

- Cambiar la semilla no cambia nada: la semilla es de arranque. Edita la **matriz** (`PUT .../matriz`) o la fila.
- `403` en una ruta: al usuario le falta la accion en la **empresa activa**; revisa `x-empresa` y la asignacion.
- Asignar un rol de otra empresa da 403: los roles de empresa no se comparten.
- Poner en la matriz una accion que no esta en el catalogo da 400: primero `PUT permisos/s/acciones`.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `180-Permisos`.

## Código

La carpeta del plugin es `src/03-plugins/02-identidad/id-permisos/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
