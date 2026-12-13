---
title: WebSocket · plugin de DER
tags: [plugin, sis-websocket, der]
aliases: [[sis-websocket, websocket]]
---

# WebSocket

Plugin `websocket` del dominio **sistema**. Su carpeta es `src/03-plugins/01-sistema/sis-websocket/` y sus tablas llevan el prefijo del dominio.

## Qué es

No tiene entidades: no toca la base de datos. Es el **contrato en vivo** (avisos y consultas de solo lectura) que
comparten el servidor y el cliente: los dos lados leen las MISMAS definiciones (`schemas.ts`), así que no puede haber
una violación del contrato entre ellos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/server.ts";

const sala = new SalaWebSocket({ secreto: env.JWT_SECRET, emisor: "mi-api" });
// en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(socket, token)
```

## Tablas

Sin tablas: este plugin no guarda datos.

## Rutas

No tiene rutas HTTP: el socket es su propio transporte.

| Mensaje | Dirección | Qué es |
|---|---|---|
| `aviso` | servidor → cliente | el estado que se difunde (`hola`, `latido`, `cambio`, `notificacion`, `puesto`, `consulta`, `error`, `cerrado`) |
| `peticion` | cliente → servidor | `suscribir` o `consultar` (de **solo lectura**) |

Lo que muta datos SIEMPRE va por HTTP (POST con token), nunca por el socket.

## Configuración

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto): `secreto`
(el JWT que autentica el socket), `emisor` (el nombre de quien publica) y los límites del protocolo
(`VERSION_PROTOCOLO`, `MAX_BYTES`, `MAX_POR_MINUTO`, `TIMEOUT_SILENCIO_MS`, `INTERVALO_LATIDO_MS`).

## Roles

Los permisos se resuelven con el plugin [[id-permisos]] (roles `root`, `admin` y `auditor`, y la matriz rol × acción). Este plugin no tiene su propio sistema de roles: si necesita uno, es que lo que necesita es particular de la app.

## Eventos

Los eventos en vivo (WebSocket) los publica el plugin [[sis-websocket]] con el MISMO contrato en el servidor y en el cliente: `aviso` (servidor → cliente) y `peticion` (cliente → servidor).

## Consumo

```ts
// import map del consumidor (el SHA es fijo: no hay alias)
// "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
import { crearClienteWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/client.ts";

const ws = crearClienteWebSocket({ url: "wss://api.miapp.com/api/ws", token });
ws.alRecibir("cambio", (datos) => { ... });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/01-sistema/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Hermeticidad

La carpeta del plugin es AUTOCONTENIDA: se puede copiar a un repo aparte sin tocar nada de fuera.

- De este plugin, fuera de su carpeta, sólo se importan sus ENTRADAS PÚBLICAS: `index.ts` (la completa) y `client.ts` (la del cliente). `fns/`, `schemas.ts` y `server.ts` son internos.
- Dentro de la carpeta, sus propios ficheros se importan con ruta RELATIVA; el núcleo, la librería compartida y la entrada de otro plugin, con el alias `@Jeff-Aporta/DER/…`.
- El NÚCLEO no conoce plugins: lo que necesita de este plugin lo lee de su `def` (sus renombres de tablas y las migraciones de datos de sus entidades).

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · modelo de datos: [[060-Modelo-de-datos]].
