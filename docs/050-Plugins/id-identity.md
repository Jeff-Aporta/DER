---
title: Identidad · plugin de DER
tags: [plugin, id-identity, der]
aliases: [id-identity, identity]
---

# Identidad

Plugin `identity` del dominio **identidad y acceso**. Su carpeta es `src/03-plugins/02-identidad/id-identity/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: usuarios, sesiones, intentos, eventos. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/id-identity.svg]]

[Diagrama entidad-relación de Identidad (SVG)](../999-Adjuntos/er/id-identity.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/server.ts";

const identity = createServer(identityServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [identity] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `id_usuarios` | `identity.usuarios` | `usuario` | `usuarios` | `iusuario`, `nombre`, `email`, `bactivo`, `jdata`, `creado`, `hash` |
| `id_sesiones` | `identity.sesiones` | `sesion` | `sesiones` | `jti`, `iusuario`, `emitido`, `expira`, `brevocado`, `ip`, `user_agent`, `dispositivo`, `so`, `navegador`, `huella`, `ultimo_acceso` |
| `id_intentos` | `identity.intentos` | `intento` | `intentos` | `iintento`, `iusuario`, `ip`, `user_agent`, `dispositivo`, `so`, `navegador`, `resultado`, `motivo`, `creado` |
| `id_eventos` | `identity.eventos` | `evento` | `eventos` | `ievento`, `iusuario`, `accion`, `entidad`, `entidad_id`, `ip`, `user_agent`, `dispositivo`, `jdata`, `creado` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /usuarios | listar (y `?q=` para consultar) |
| GET | /usuario/:pk | leer |
| POST | /usuario | crear |
| PUT | /usuario/:pk | cambiar |
| DELETE | /usuario/:pk | borrar |
| GET | `/.well-known/jwks.json` | `jwks` |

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
import { identity as identityPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";

const identity = createClient(identityPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
