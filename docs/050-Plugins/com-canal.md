---
title: Canal de bots · plugin de DER
tags: [plugin, com-canal, der]
aliases: [com-canal, canal]
---

# Canal de bots

Plugin `canal` del dominio **comunicación**. Su carpeta es `src/03-plugins/03-comunicacion/com-canal/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: mensajes, reacciones, adjuntos. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/com-canal.svg]]

[Diagrama entidad-relación de Canal de bots (SVG)](../999-Adjuntos/er/com-canal.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { canalServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal/server.ts";

const canal = createServer(canalServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [canal] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `com_canal_mensajes` | `der_canal.mensaje` | `canal/mensaje` | `canal/mensajes` | `idmensaje`, `canal`, `hilo`, `de`, `texto`, `tipo`, `msgorigen`, `ts`, `jcontenido`, `indexcita`, `bactivo`, `adjuntos` |
| `com_canal_reacciones` | `der_canal.reaccion` | `canal/reaccion` | `canal/reacciones` | `idmensaje`, `de`, `reaccion`, `ts` |
| `com_canal_adjuntos` | `der_canal.adjunto` | `canal/adjunto` | `canal/adjuntos` | `idadjunto`, `idmensaje`, `nombre`, `mime`, `bytes`, `clave`, `fhexpira`, `ts` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /canal/mensajes | listar (y `?q=` para consultar) |
| GET | /canal/mensaje/:pk | leer |
| POST | /canal/mensaje | crear |
| PUT | /canal/mensaje/:pk | cambiar |
| DELETE | /canal/mensaje/:pk | borrar |
| GET | /canal/reacciones | listar (y `?q=` para consultar) |
| GET | /canal/reaccion/:pk | leer |
| POST | /canal/reaccion | crear |
| PUT | /canal/reaccion/:pk | cambiar |
| DELETE | /canal/reaccion/:pk | borrar |
| GET | /canal/adjuntos | listar (y `?q=` para consultar) |
| GET | /canal/adjunto/:pk | leer |
| POST | /canal/adjunto | crear |
| PUT | /canal/adjunto/:pk | cambiar |
| DELETE | /canal/adjunto/:pk | borrar |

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
import { canalPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal/index.ts";

const canal = createClient(canalPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
