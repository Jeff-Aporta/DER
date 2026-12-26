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

El canal se abre con un **pase** de un solo uso: la credencial de la sesión no viaja en la dirección (una dirección
acaba en los registros del proxy y en el historial del navegador).

## Cuándo usarlo

- Quieres avisar al navegador en vivo y consultar datos de solo lectura por un canal abierto.
- Quieres que el servidor y el cliente compartan el mismo contrato de mensajes.
- Quieres abrir el canal sin que la sesión (ni el token) viaje en la dirección.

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

La ruta que **pide el pase** también es HTTP y la monta el consumidor (con la sesión en la cabecera): responde
`{ pase, segundos }`.

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

Este plugin no declara claves de configuración que se lean de su esquema.

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto): `secreto`
(el JWT que autentica el socket), `emisor` (el nombre de quien publica) y los límites del protocolo
(`VERSION_PROTOCOLO`, `MAX_BYTES`, `MAX_POR_MINUTO`, `TIMEOUT_SILENCIO_MS`, `INTERVALO_LATIDO_MS`).

Para abrir el canal con un pase, la sala además lleva `pases` (el `AlmacenPases` con los pases vivos) y `soloPase`
(cuando es `true`, una credencial en la dirección —un token— no entra: solo entra un pase). El almacén trae su propio
tope y su propia caducidad (`TOPE_PASES` y `TTL_PASE_MS`).

### Banderas de las entidades

Este plugin no guarda datos: no tiene banderas de entidad.

## Permisos y seguridad

Este plugin no tiene rutas HTTP: la seguridad la pone quien lo monta.

La seguridad la pone quien lo monta: la sala vuelve a comprobar la sesión (`sesionValida`) al entrar, y deduce la
identidad del servidor de los claims del pase (nunca de lo que dice el cliente).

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

// el pase se pide por HTTP (con la sesion en la cabecera) y vale una vez
const ws = crearClienteWebSocket({ url: "wss://api.miapp.com/api/ws", pase: async () => (await pedirPase()).pase });
ws.alRecibir("cambio", (datos) => { ... });
```

## Detalle y reglas

### Montarlo en el servidor

```ts
import { AlmacenPases, SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/server.ts";

const pases = new AlmacenPases();
const sala = new SalaWebSocket({ secreto: env.JWT_SECRET, emisor: "mi-api", pases, soloPase: true });

// la ruta que pide el pase (por HTTP, con la sesion en la cabecera): responde { pase, segundos }
const { pase, segundos } = pases.crear(claims);

// en el manejador: Deno.upgradeWebSocket(req) -> sala.entrar(adaptarWebSocket(ws), pase)
```

### El pase

- Vale **una vez** y **30 segundos** (`TTL_PASE_MS`): la segunda vez ya no existe.
- Es aleatorio (128 bits o más) y **no es la sesión**: con él no se puede llamar al API.
- Al conectar se vuelve a comprobar la sesión: si se cerró entre pedir el pase y abrir el canal, no entra.
- Cada reconexión pide un pase nuevo; si pedirlo falla, el cliente reintenta con su espera creciente.
- Con el tope lleno (`TOPE_PASES`) no hay pase: lo que nadie gastó y venció se va, y la memoria no crece. El
  consumidor responde 429 cuando `pases.crear` devuelve `null`.
- El cliente abre el canal con `?pase=<pase>`: la dirección **no** lleva la sesión ni el token.
- `token` (la sesión en la dirección) queda **obsoleta**: sigue funcionando en DER hasta que nadie la use.

### En Deno, entra cuando el socket esté abierto

`Deno.upgradeWebSocket` devuelve el socket en estado `CONNECTING`: entra a la sala cuando esté `OPEN` (si no, el
«hola» se pierde porque el handshake todavía no se ha enviado).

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
