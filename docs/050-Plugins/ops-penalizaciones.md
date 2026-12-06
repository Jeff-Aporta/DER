---
title: Penalizaciones · plugin de DER
tags: [plugin, ops-penalizaciones, der]
aliases: [ops-penalizaciones, penalizaciones]
---

# Penalizaciones

Plugin `penalizaciones` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: penalizaciones. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/ops-penalizaciones.svg]]

[Diagrama entidad-relación de Penalizaciones (SVG)](../999-Adjuntos/er/ops-penalizaciones.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { penalizacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/server.ts";

const penalizaciones = createServer(penalizacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [penalizaciones] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `ops_penalizaciones` | `penalizaciones.penalizacion` | `penalizacion` | `penalizaciones` | `id`, `intentos`, `fhmod` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /penalizaciones | listar (y `?q=` para consultar) |
| GET | /penalizacion/:pk | leer |
| POST | /penalizacion | crear |
| PUT | /penalizacion/:pk | cambiar |
| DELETE | /penalizacion/:pk | borrar |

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
import { penalizaciones as penalizacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts";

const penalizaciones = createClient(penalizacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
