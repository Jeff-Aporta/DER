---
title: Permisos (RBAC) · plugin de DER
tags: [plugin, id-permisos, der]
aliases: [id-permisos, permisos]
---

# Permisos (RBAC)

Plugin `permisos` del dominio **identidad y acceso**. Su carpeta es `src/03-plugins/02-identidad/id-permisos/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: roles, acciones, rolAccion, usuariosRoles. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/id-permisos.svg]]

[Diagrama entidad-relación de Permisos (RBAC) (SVG)](../999-Adjuntos/er/id-permisos.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/server.ts";

const permisos = createServer(permisosServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [permisos] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `id_roles` | `permisos.rol` | `permisos_rol` | `permisos_roles` | `irol`, `iempresa`, `grupo`, `clave`, `nombre`, `descripcion`, `etiqueta`, `nivel`, `sistema`, `bactivo`, `fhcre` |
| `id_acciones` | `permisos.accion` | `permisos_accion` | `permisos_acciones` | `clave`, `grupo`, `descripcion`, `orden`, `sistema` |
| `id_matriz` | `permisos.rolaccion` | `permisos_rolaccion` | `permisos_rolaccion/s` | `irol`, `clave`, `permitido` |
| `id_asignaciones` | `permisos.usuariorol` | `permisos_usuariorol` | `permisos_usuarios_roles` | `iusuario`, `iempresa`, `irol`, `fhcre`, `fhasigno`, `finicial`, `ffinal`, `bprincipal` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/permisos/mios` | `mios` |
| GET | `/permisos/puede` | `puede` |
| GET | `/permisos/roles` | `roles` |
| POST | `/permisos/roles` | `crearRol` |
| PUT | `/permisos/roles/{irol}` | `editarRol` |
| DELETE | `/permisos/roles/{irol}` | `borrarRol` |
| GET | `/permisos/roles/{irol}/matriz` | `matriz` |
| PUT | `/permisos/roles/{irol}/matriz` | `ponerMatriz` |
| GET | `/permisos/acciones` | `acciones` |
| PUT | `/permisos/acciones` | `crearAccion` |
| GET | `/permisos/usuarios/{iusuario}/roles` | `rolesUsuario` |
| PUT | `/permisos/usuarios/{iusuario}/roles` | `asignarRoles` |

## Configuración

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto).

## Roles

Los permisos se resuelven con el plugin `id-permisos` (roles `root`, `admin` y `auditor`, y la matriz rol × acción). Este plugin no tiene su propio sistema de roles: si necesita uno, es que lo que necesita es particular de la app.

## Eventos

Los eventos en vivo (WebSocket) los publica el plugin `sis-websocket` con el MISMO contrato en el servidor y en el cliente: `aviso` (servidor → cliente) y `peticion` (cliente → servidor).

## Consumo

```ts
// import map del consumidor (el SHA es fijo: no hay alias)
// "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { permisosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";

const permisos = createClient(permisosPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
