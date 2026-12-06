---
title: Canal del VPS · plugin de DER
tags: [plugin, com-canal-vps, der]
aliases: [com-canal-vps, canalVps]
---

# Canal del VPS

Plugin `canal-vps` del dominio **comunicación**. Su carpeta es `src/03-plugins/03-comunicacion/com-canal-vps/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: canales, mensajes, reacciones, presencias, adjuntos, tuneles. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/com-canal-vps.svg]]

[Diagrama entidad-relación de Canal del VPS (SVG)](../999-Adjuntos/er/com-canal-vps.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { canalVpsServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/server.ts";

const canalVps = createServer(canalVpsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [canalVps] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `com_canal_vps_canales` | `canal.canal` | `canal` | `canales` | `canal`, `nombre`, `descripcion`, `ambito`, `activo`, `creado`, `creadoPor` |
| `com_canal_vps_mensajes` | `canal.mensaje` | `mensaje` | `mensajes` | `idmensaje`, `canal`, `autor`, `tipo`, `texto`, `adjuntos`, `para`, `fhcre`, `fhmod`, `borrado`, `caduca`, `jmeta` |
| `com_canal_vps_reacciones` | `canal.reaccion` | `reaccion` | `reacciones` | `idreaccion`, `idmensaje`, `bot`, `emoji`, `fhcre` |
| `com_canal_vps_presencia` | `canal.presencia` | `presencia` | `presencias` | `bot`, `canal`, `estado`, `nodo`, `fhconexion`, `fhultimo` |
| `com_canal_vps_adjuntos` | `canal.adjunto` | `adjunto` | `adjuntos` | `idadjunto`, `nombre`, `mime`, `bytes`, `clave`, `canal`, `propietario`, `fhcre`, `caduca`, `estado` |
| `com_canal_vps_tunel` | `canal.tunel` | `tunel` | `tuneles` | `idtunel`, `hostname`, `actualizado` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/salud` | `salud` |
| GET | `/protocolo` | `protocolo` |
| POST | `/instalar` | `instalar` |
| GET | `/canales` | `canales` |
| POST | `/canales` | `crearCanal` |
| GET | `/mensajes` | `mensajes` |
| POST | `/mensajes` | `publicarMensaje` |
| GET | `/mensajes/{idmensaje}` | `verMensaje` |
| PATCH | `/mensajes/{idmensaje}` | `editarMensaje` |
| DELETE | `/mensajes/{idmensaje}` | `bajaMensaje` |
| POST | `/reacciones` | `reaccionar` |
| GET | `/reacciones` | `reacciones` |
| GET | `/presencia` | `presencia` |
| POST | `/presencia/latido` | `latido` |
| POST | `/archivos` | `subirArchivo` |
| GET | `/archivos` | `archivos` |
| GET | `/archivos/{idadjunto}` | `descargarArchivo` |
| GET | `/archivos/{idadjunto}/firma` | `firmaArchivo` |
| GET | `/archivos/{idadjunto}/descarga` | `descargarFirmado` |
| GET | `/tunel` | `tunel` |
| POST | `/tunel` | `publicarTunel` |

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
import { canalVpsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-canal-vps/index.ts";

const canalVps = createClient(canalVpsPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
