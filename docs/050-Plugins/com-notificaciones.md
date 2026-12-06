---
title: Notificaciones · plugin de DER
tags: [plugin, com-notificaciones, der]
aliases: [com-notificaciones, notificaciones]
---

# Notificaciones

Plugin `notificaciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/03-comunicacion/com-notificaciones/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: notificaciones, lecturas, suscripciones, avisos, preferencias. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/com-notificaciones.svg]]

[Diagrama entidad-relación de Notificaciones (SVG)](../999-Adjuntos/er/com-notificaciones.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { notificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/server.ts";

const notificaciones = createServer(notificacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [notificaciones] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `com_notificaciones` | `notificaciones.notificacion` | `notificacion` | `notificaciones` | `id`, `iusuario`, `iactor`, `actor`, `titulo`, `texto`, `tipo`, `enlace`, `tdespacio`, `iref`, `leida`, `fhcre` |
| `com_lecturas` | `notificaciones.lectura` | `lectura` | `lecturas` | `inotificacion`, `iusuario`, `fhcre` |
| `com_suscripciones` | `notificaciones.suscripcion` | `suscripcion` | `suscripciones` | `id`, `iusuario`, `canal`, `endpoint`, `claves`, `agente`, `activa`, `fhcre` |
| `com_avisos` | `notificaciones.aviso` | `aviso` | `avisos` | `id`, `iusuario`, `iempresa`, `iapp`, `tipo`, `titulo`, `cuerpo`, `enlace`, `icono`, `prioridad`, `leida_en`, `creada_en`, `origen`, `datos` |
| `com_preferencias` | `notificaciones.preferencia` | `preferencia` | `preferencias` | `id`, `iusuario`, `iempresa`, `canal`, `origenes`, `bactivo`, `fhcre`, `fhmod` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/notificaciones/bandeja` | `bandeja` |
| POST | `/notificaciones/leer` | `leer` |
| POST | `/notificaciones/notificar` | `notificar` |
| POST | `/notificaciones/suscribir` | `suscribir` |
| POST | `/notificaciones/desuscribir` | `desuscribir` |
| GET | `/notificaciones/avisos` | `avisos` |
| GET | `/notificaciones/avisos/contador` | `contadorAvisos` |
| GET | `/notificaciones/avisos/resumen` | `resumenAvisos` |
| POST | `/notificaciones/avisos/leer` | `leerAvisos` |
| POST | `/notificaciones/avisos/leer-todas` | `leerTodasAvisos` |
| POST | `/notificaciones/avisos` | `crearAviso` |
| GET | `/notificaciones/preferencias` | `preferencias` |
| PUT | `/notificaciones/preferencias/{canal}` | `guardarPreferencia` |
| DELETE | `/notificaciones/preferencias/{canal}` | `borrarPreferencia` |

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
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";

const notificaciones = createClient(notificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
