---
title: Permisos (RBAC)
tags: [plugin, id-permissions, der]
aliases: [id-permissions, permisos, 180-Permisos]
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

El plugin vive en `src/03-plugins/02-identity/id-permissions/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { permissionsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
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
| POST | `/permisos/s/roles` | `createRole` | sesión | Crea un rol nuevo, de la empresa activa o global, y opcionalmente su matriz de acciones. |
| PUT | `/permisos/s/roles/{irol}` | `editarRol` | sesión | Cambia el nombre, la descripción, la etiqueta, el nivel o la baja de un rol. |
| DELETE | `/permisos/s/roles/{irol}` | `borrarRol` | sesión | Borra un rol de empresa; los roles de sistema no se pueden borrar. |
| GET | `/permisos/s/roles/{irol}/matriz` | `matriz` | sesión | Devuelve la matriz de un rol contra todo el catálogo de acciones. |
| PUT | `/permisos/s/roles/{irol}/matriz` | `ponerMatriz` | sesión | Cambia celdas de la matriz de un rol y devuelve la matriz resultante. |
| GET | `/permisos/s/acciones` | `acciones` | sesión | Lista el catálogo completo de acciones del sistema. |
| PUT | `/permisos/s/acciones` | `createAction` | sesión | Da de alta o edita una acción del catálogo sin necesidad de desplegar. |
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
createServer(permissionsServer, {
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
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "permisos.rol",
        "name": "permisos/rol",
        "attributes": [
          {
            "name": "irol",
            "type": "varchar(160)",
            "key": "PK",
            "description": "Identificador del rol: la clave si es global (`root`) o `empresa:clave` si es de una empresa (`acme:supervisor`)."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del rol; nulo significa rol global, que aplica en cualquier empresa."
          },
          {
            "name": "grupo",
            "type": "varchar(60)",
            "description": "Grupo con que se agrupa el rol para mostrarlo."
          },
          {
            "name": "clave",
            "type": "varchar(60)",
            "description": "Clave corta del rol dentro de su ámbito (por ejemplo `admin`)."
          },
          {
            "name": "nombre",
            "type": "varchar(120)",
            "description": "Nombre legible del rol."
          },
          {
            "name": "descripcion",
            "type": "text",
            "description": "Texto que explica para qué sirve el rol."
          },
          {
            "name": "etiqueta",
            "type": "varchar(30)",
            "description": "Rótulo corto del rol para el badge de la interfaz."
          },
          {
            "name": "nivel",
            "type": "int",
            "description": "Número que ordena los roles y desempata el rol principal; nadie edita ni asigna un rol de nivel igual o superior al suyo. No concede permisos."
          },
          {
            "name": "sistema",
            "type": "bool",
            "description": "Si el rol es de fábrica: no se borra, pero su matriz sí se edita."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Si el rol está activo; un rol dado de baja deja de contar."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se creó el rol."
          }
        ],
        "description": "Tabla `id_roles`: un rol por fila, global o de una empresa.",
        "group": "g_permisos-rbac_identidad-y-acceso"
      },
      {
        "id": "permisos.accion",
        "name": "permisos/accion",
        "attributes": [
          {
            "name": "clave",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Clave de la acción, con forma `modulo.accion` (por ejemplo `tiquetes.ver`); es la llave primaria."
          },
          {
            "name": "grupo",
            "type": "varchar(60)",
            "description": "Grupo (módulo) al que pertenece la acción."
          },
          {
            "name": "descripcion",
            "type": "varchar(300)",
            "description": "Texto que explica qué permite la acción."
          },
          {
            "name": "orden",
            "type": "int",
            "description": "Posición con que se ordena la acción dentro de su grupo."
          },
          {
            "name": "sistema",
            "type": "bool",
            "description": "Si la acción es de fábrica: no se borra."
          }
        ],
        "description": "Tabla `id_acciones`: el catálogo de acciones comprobables.",
        "group": "g_permisos-rbac_identidad-y-acceso"
      },
      {
        "id": "permisos.rolaccion",
        "name": "permisos/celda",
        "attributes": [
          {
            "name": "irol",
            "type": "varchar(160)",
            "key": "PK",
            "description": "Rol al que pertenece la celda."
          },
          {
            "name": "clave",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Acción del catálogo a la que se refiere la celda."
          },
          {
            "name": "permitido",
            "type": "bool",
            "description": "Si el rol tiene concedida la acción; la celda explícita gana sobre el comodín `*` del mismo rol."
          }
        ],
        "description": "Tabla `id_matriz`: una fila por par rol y acción, con si está permitido.",
        "group": "g_permisos-rbac_identidad-y-acceso"
      },
      {
        "id": "permisos.usuariorol",
        "name": "permisos/asignacion",
        "attributes": [
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Usuario al que se le asigna el rol."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Empresa en la que vale la asignación (la global se escribe `*`)."
          },
          {
            "name": "irol",
            "type": "varchar(160)",
            "key": "PK",
            "description": "Rol asignado."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se creó la asignación."
          },
          {
            "name": "fhasigno",
            "type": "datetime",
            "description": "Fecha y hora en que se asignó el rol al usuario."
          },
          {
            "name": "finicial",
            "type": "datetime",
            "description": "Inicio de la vigencia de la asignación."
          },
          {
            "name": "ffinal",
            "type": "datetime",
            "description": "Fin de la vigencia de la asignación."
          },
          {
            "name": "bprincipal",
            "type": "bool",
            "description": "Si es el rol principal del usuario en esa empresa."
          }
        ],
        "description": "Tabla `id_asignaciones`: una fila por usuario, empresa y rol asignado.",
        "group": "g_permisos-rbac_identidad-y-acceso"
      }
    ],
    "relations": [
      {
        "id": "permisos.rol.permisos",
        "from": "permisos.rol",
        "to": "permisos.rolaccion",
        "fromCard": "one",
        "toCard": "many",
        "label": "1 a N · permisos",
        "identifying": true
      },
      {
        "id": "permisos.rolaccion.accion",
        "from": "permisos.rolaccion",
        "to": "permisos.accion",
        "fromCard": "many",
        "toCard": "one",
        "label": "N a 1 · accion",
        "identifying": false
      },
      {
        "id": "permisos.usuariorol.rol",
        "from": "permisos.usuariorol",
        "to": "permisos.rol",
        "fromCard": "many",
        "toCard": "one",
        "label": "N a 1 · rol",
        "identifying": false
      }
    ],
    "title": "Permisos (RBAC) · DER",
    "groups": [
      {
        "id": "g_permisos-rbac",
        "name": "Permisos (RBAC) · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_permisos-rbac_identidad-y-acceso",
        "name": "identidad y acceso",
        "hue": 190,
        "parent": "g_permisos-rbac",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_permisos-rbac_identidad-y-acceso_catalogo",
        "name": "Catálogo",
        "hue": 190,
        "parent": "g_permisos-rbac_identidad-y-acceso",
        "description": "Los roles y las acciones que existen en la app (los declara el consumidor y se editan sin desplegar)."
      },
      {
        "id": "g_permisos-rbac_identidad-y-acceso_asignacion",
        "name": "Matriz y asignaciones",
        "hue": 190,
        "parent": "g_permisos-rbac_identidad-y-acceso",
        "description": "Lo que concede cada rol (matriz rol por acción) y a quién se le asignó cada rol en cada empresa."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/id-permissions.svg) · [PNG](../999-Adjuntos/er/id-permissions.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Permisos (RBAC) · Componentes",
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
        "name": "Permisos (RBAC)",
        "stereotype": "DER · identidad y acceso",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 230,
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
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /permisos/s/mios",
          "GET /permisos/s/puede",
          "GET /permisos/s/roles",
          "POST /permisos/s/roles",
          "PUT /permisos/s/roles/{irol}",
          "DELETE /permisos/s/roles/{irol}",
          "GET /permisos/s/roles/{irol}/matriz",
          "PUT /permisos/s/roles/{irol}/matriz",
          "GET /permisos/s/acciones",
          "PUT /permisos/s/acciones",
          "GET /permisos/s/usuarios/{iusuario}/roles",
          "PUT /permisos/s/usuarios/{iusuario}/roles"
        ],
        "itemDescriptions": {
          "GET /permisos/s/mios": "Devuelve el rol de la sesión y el mapa completo acción a permitido, que es lo que pinta el front.",
          "GET /permisos/s/puede": "Responde si la sesión tiene permitida la acción indicada en `clave` en la empresa activa.",
          "GET /permisos/s/roles": "Lista el catálogo de roles visibles: los globales y los de la empresa activa.",
          "POST /permisos/s/roles": "Crea un rol nuevo, de la empresa activa o global, y opcionalmente su matriz de acciones.",
          "PUT /permisos/s/roles/{irol}": "Cambia el nombre, la descripción, la etiqueta, el nivel o la baja de un rol.",
          "DELETE /permisos/s/roles/{irol}": "Borra un rol de empresa; los roles de sistema no se pueden borrar.",
          "GET /permisos/s/roles/{irol}/matriz": "Devuelve la matriz de un rol contra todo el catálogo de acciones.",
          "PUT /permisos/s/roles/{irol}/matriz": "Cambia celdas de la matriz de un rol y devuelve la matriz resultante.",
          "GET /permisos/s/acciones": "Lista el catálogo completo de acciones del sistema.",
          "PUT /permisos/s/acciones": "Da de alta o edita una acción del catálogo sin necesidad de desplegar.",
          "GET /permisos/s/usuarios/{iusuario}/roles": "Lista los roles asignados a un usuario en la empresa activa.",
          "PUT /permisos/s/usuarios/{iusuario}/roles": "Reemplaza los roles de un usuario en la empresa activa por los indicados."
        }
      }
    ],
    "links": [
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

### mios · `GET /permisos/s/mios`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "mios (GET /permisos/s/mios)",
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
                "mios()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /permisos/s/mios"
              ]
            },
            "description": "Devuelve el rol de la sesión y el mapa completo acción a permitido, que es lo que pinta el front."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta mios()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "mios()"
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
        "label": "HTTP GET /permisos/s/mios"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /permisos/s/mios"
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
    "title": "mios (GET /permisos/s/mios)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /permisos/s/mios",
        "kind": "sync",
        "description": "Devuelve el rol de la sesión y el mapa completo acción a permitido, que es lo que pinta el front."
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
        "label": "Ejecuta mios()",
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

### puede · `GET /permisos/s/puede`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "puede (GET /permisos/s/puede)",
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
                "puede()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /permisos/s/puede"
              ]
            },
            "description": "Responde si la sesión tiene permitida la acción indicada en `clave` en la empresa activa."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta puede()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "puede()"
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
        "label": "HTTP GET /permisos/s/puede"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /permisos/s/puede"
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
    "title": "puede (GET /permisos/s/puede)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /permisos/s/puede",
        "kind": "sync",
        "description": "Responde si la sesión tiene permitida la acción indicada en `clave` en la empresa activa."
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
        "label": "Ejecuta puede()",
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

### roles · `GET /permisos/s/roles`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "roles (GET /permisos/s/roles)",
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
                "roles()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /permisos/s/roles"
              ]
            },
            "description": "Lista el catálogo de roles visibles: los globales y los de la empresa activa."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta roles()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "roles()"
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
        "label": "HTTP GET /permisos/s/roles"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /permisos/s/roles"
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
    "title": "roles (GET /permisos/s/roles)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /permisos/s/roles",
        "kind": "sync",
        "description": "Lista el catálogo de roles visibles: los globales y los de la empresa activa."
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
        "label": "Ejecuta roles()",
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

### createRole · `POST /permisos/s/roles`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "crearRol (POST /permisos/s/roles)",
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
                "crearRol()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "POST /permisos/s/roles"
              ]
            },
            "description": "Crea un rol nuevo, de la empresa activa o global, y opcionalmente su matriz de acciones."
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
        "label": "DER · Permisos (RBAC)",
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
            "label": "Ejecuta crearRol()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "crearRol()"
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
        "label": "HTTP POST /permisos/s/roles"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /permisos/s/roles"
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
    "title": "crearRol (POST /permisos/s/roles)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /permisos/s/roles",
        "kind": "sync",
        "description": "Crea un rol nuevo, de la empresa activa o global, y opcionalmente su matriz de acciones."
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
        "label": "Ejecuta crearRol()",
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

### editarRol · `PUT /permisos/s/roles/{irol}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "editarRol (PUT /permisos/s/roles/{irol})",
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
                "editarRol()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "PUT /permisos/s/roles/{irol}"
              ]
            },
            "description": "Cambia el nombre, la descripción, la etiqueta, el nivel o la baja de un rol."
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
        "label": "DER · Permisos (RBAC)",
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
            "label": "Ejecuta editarRol()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "editarRol()"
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
        "label": "HTTP PUT /permisos/s/roles/{irol}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /permisos/s/roles/{irol}"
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
    "title": "editarRol (PUT /permisos/s/roles/{irol})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /permisos/s/roles/{irol}",
        "kind": "sync",
        "description": "Cambia el nombre, la descripción, la etiqueta, el nivel o la baja de un rol."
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
        "label": "Ejecuta editarRol()",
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

### borrarRol · `DELETE /permisos/s/roles/{irol}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "borrarRol (DELETE /permisos/s/roles/{irol})",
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
                "borrarRol()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "DELETE /permisos/s/roles/{irol}"
              ]
            },
            "description": "Borra un rol de empresa; los roles de sistema no se pueden borrar."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta borrarRol()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "borrarRol()"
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
        "label": "HTTP DELETE /permisos/s/roles/{irol}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "DELETE /permisos/s/roles/{irol}"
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
    "title": "borrarRol (DELETE /permisos/s/roles/{irol})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "DELETE /permisos/s/roles/{irol}",
        "kind": "sync",
        "description": "Borra un rol de empresa; los roles de sistema no se pueden borrar."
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
        "label": "Ejecuta borrarRol()",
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

### matriz · `GET /permisos/s/roles/{irol}/matriz`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "matriz (GET /permisos/s/roles/{irol}/matriz)",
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
                "matriz()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /permisos/s/roles/{irol}/matriz"
              ]
            },
            "description": "Devuelve la matriz de un rol contra todo el catálogo de acciones."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta matriz()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "matriz()"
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
        "label": "HTTP GET /permisos/s/roles/{irol}/matriz"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /permisos/s/roles/{irol}/matriz"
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
    "title": "matriz (GET /permisos/s/roles/{irol}/matriz)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /permisos/s/roles/{irol}/matriz",
        "kind": "sync",
        "description": "Devuelve la matriz de un rol contra todo el catálogo de acciones."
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
        "label": "Ejecuta matriz()",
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

### ponerMatriz · `PUT /permisos/s/roles/{irol}/matriz`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "ponerMatriz (PUT /permisos/s/roles/{irol}/matriz)",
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
                "ponerMatriz()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "PUT /permisos/s/roles/{irol}/matriz"
              ]
            },
            "description": "Cambia celdas de la matriz de un rol y devuelve la matriz resultante."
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
        "label": "DER · Permisos (RBAC)",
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
            "label": "Ejecuta ponerMatriz()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "ponerMatriz()"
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
        "label": "HTTP PUT /permisos/s/roles/{irol}/matriz"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /permisos/s/roles/{irol}/matriz"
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
    "title": "ponerMatriz (PUT /permisos/s/roles/{irol}/matriz)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /permisos/s/roles/{irol}/matriz",
        "kind": "sync",
        "description": "Cambia celdas de la matriz de un rol y devuelve la matriz resultante."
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
        "label": "Ejecuta ponerMatriz()",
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

### acciones · `GET /permisos/s/acciones`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "acciones (GET /permisos/s/acciones)",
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
                "acciones()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /permisos/s/acciones"
              ]
            },
            "description": "Lista el catálogo completo de acciones del sistema."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta acciones()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "acciones()"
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
        "label": "HTTP GET /permisos/s/acciones"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /permisos/s/acciones"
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
    "title": "acciones (GET /permisos/s/acciones)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /permisos/s/acciones",
        "kind": "sync",
        "description": "Lista el catálogo completo de acciones del sistema."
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
        "label": "Ejecuta acciones()",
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

### createAction · `PUT /permisos/s/acciones`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "crearAccion (PUT /permisos/s/acciones)",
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
                "crearAccion()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "PUT /permisos/s/acciones"
              ]
            },
            "description": "Da de alta o edita una acción del catálogo sin necesidad de desplegar."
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
        "label": "DER · Permisos (RBAC)",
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
            "label": "Ejecuta crearAccion()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "crearAccion()"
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
        "label": "HTTP PUT /permisos/s/acciones"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /permisos/s/acciones"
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
    "title": "crearAccion (PUT /permisos/s/acciones)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /permisos/s/acciones",
        "kind": "sync",
        "description": "Da de alta o edita una acción del catálogo sin necesidad de desplegar."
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
        "label": "Ejecuta crearAccion()",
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

### rolesUsuario · `GET /permisos/s/usuarios/{iusuario}/roles`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "rolesUsuario (GET /permisos/s/usuarios/{iusuario}/roles)",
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
                "rolesUsuario()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "GET /permisos/s/usuarios/{iusuario}/roles"
              ]
            },
            "description": "Lista los roles asignados a un usuario en la empresa activa."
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
        "label": "DER · Permisos (RBAC)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta rolesUsuario()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "rolesUsuario()"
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
        "label": "HTTP GET /permisos/s/usuarios/{iusuario}/roles"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /permisos/s/usuarios/{iusuario}/roles"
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
    "title": "rolesUsuario (GET /permisos/s/usuarios/{iusuario}/roles)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /permisos/s/usuarios/{iusuario}/roles",
        "kind": "sync",
        "description": "Lista los roles asignados a un usuario en la empresa activa."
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
        "label": "Ejecuta rolesUsuario()",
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

### asignarRoles · `PUT /permisos/s/usuarios/{iusuario}/roles`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "asignarRoles (PUT /permisos/s/usuarios/{iusuario}/roles)",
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
                "asignarRoles()"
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
            "label": "Propios (Permisos (RBAC))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Permisos (RBAC)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Permisos (RBAC)",
              "stereotype": "DER · identidad y acceso",
              "items": [
                "PUT /permisos/s/usuarios/{iusuario}/roles"
              ]
            },
            "description": "Reemplaza los roles de un usuario en la empresa activa por los indicados."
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
        "label": "DER · Permisos (RBAC)",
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
            "label": "Ejecuta asignarRoles()",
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
            "label": "Permisos (RBAC)",
            "kind": "class",
            "class": {
              "name": "PermisosRbacController",
              "stereotype": "ServerController",
              "methods": [
                "asignarRoles()"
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
        "label": "HTTP PUT /permisos/s/usuarios/{iusuario}/roles"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /permisos/s/usuarios/{iusuario}/roles"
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
    "title": "asignarRoles (PUT /permisos/s/usuarios/{iusuario}/roles)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Permisos (RBAC)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /permisos/s/usuarios/{iusuario}/roles",
        "kind": "sync",
        "description": "Reemplaza los roles de un usuario en la empresa activa por los indicados."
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
        "label": "Ejecuta asignarRoles()",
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
import { permissionsServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";

const permisos = createServer(permissionsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [permisos] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { permissionsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";

const permisos = createClient(permissionsPlugin, { baseUrl: "/api", headers: auth.headers });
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
| `createRole` / `editarRol` / `borrarRol` / `ponerMatriz` / `createAction` | administracion (exigen actor y nivel) |
| `rolesUsuario` / `asignarRoles` / `quitarRol` / `ponerRoles` | asignacion de roles a usuarios |
| `exigirPermiso(ctx, clave)` / `tienePermiso(ctx, clave)` | en un handler: leen la sesion y la empresa activa |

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
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `180-Permisos`.

## Código

La carpeta del plugin es `src/03-plugins/02-identity/id-permissions/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
