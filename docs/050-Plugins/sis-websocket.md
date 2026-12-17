---
title: WebSocket
tags: [plugin, sis-websocket, der]
aliases: [sis-websocket, websocket]
---

# WebSocket

## Qué resuelve

Avisos en vivo del servidor al navegador y consultas de solo lectura, con un contrato único para los dos lados.

No tiene entidades: no toca la base de datos. Es el **contrato en vivo** (avisos y consultas de solo lectura) que
comparten el servidor y el cliente: los dos lados leen las MISMAS definiciones (`schemas.ts`), así que no puede haber
una violación del contrato entre ellos.

## Cuándo usarlo

- Quieres avisar al navegador en vivo y consultar datos de solo lectura por un canal abierto.
- Quieres que el servidor y el cliente compartan el mismo contrato de mensajes.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-websocket/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

Este plugin no es un plugin JSON (no se monta con `createServer` ni `createClient`): sus imports están en los ejemplos.

## Entidades

Este plugin no guarda datos: no tiene entidades ni tablas.

## Columnas por entidad

Este plugin no guarda datos: no tiene columnas.

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

Este plugin no tiene rutas propias más allá del CRUD.

No tiene rutas HTTP: el socket es su propio transporte.

| Mensaje | Dirección | Qué es |
|---|---|---|
| `aviso` | servidor → cliente | el estado que se difunde (`hola`, `latido`, `cambio`, `notificacion`, `puesto`, `consulta`, `error`, `cerrado`) |
| `peticion` | cliente → servidor | `suscribir` o `consultar` (de **solo lectura**) |

Lo que muta datos SIEMPRE va por HTTP (POST con token), nunca por el socket.

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

Este plugin no declara claves de configuración que se lean de su esquema.

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto): `secreto`
(el JWT que autentica el socket), `emisor` (el nombre de quien publica) y los límites del protocolo
(`VERSION_PROTOCOLO`, `MAX_BYTES`, `MAX_POR_MINUTO`, `TIMEOUT_SILENCIO_MS`, `INTERVALO_LATIDO_MS`).

### Banderas de las entidades

Este plugin no guarda datos: no tiene banderas de entidad.

## Permisos y seguridad

Este plugin no tiene rutas HTTP: la seguridad la pone quien lo monta.

## Diagrama entidad-relación

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Diagrama de componentes

Este plugin no tiene rutas HTTP: no hay componentes que dibujar.

## Rutas ilustradas

Este plugin no tiene rutas HTTP: no hay rutas que ilustrar.

## Ejemplos

Este plugin no se monta con `createServer` ni `createClient`: su ejemplo es el de abajo.

```ts
import { crearClienteWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/client.ts";

const ws = crearClienteWebSocket({ url: "wss://api.miapp.com/api/ws", token });
ws.alRecibir("cambio", (datos) => { ... });
```

## Detalle y reglas

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/server.ts";

const sala = new SalaWebSocket({ secreto: env.JWT_SECRET, emisor: "mi-api" });
// en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(socket, token)
```

## Guías y skill relacionada

- Este plugin no tiene skill propia: lo cubre la skill general de plugins.
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-websocket/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
