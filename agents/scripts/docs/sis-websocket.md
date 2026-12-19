## Qué resuelve

Avisos en vivo del servidor al navegador y consultas de solo lectura, con un contrato único para los dos lados.

No tiene entidades: no toca la base de datos. Es el **contrato en vivo** (avisos y consultas de solo lectura) que
comparten el servidor y el cliente: los dos lados leen las MISMAS definiciones (`schemas.ts`), así que no puede haber
una violación del contrato entre ellos.

## Cuándo usarlo

- Quieres avisar al navegador en vivo y consultar datos de solo lectura por un canal abierto.
- Quieres que el servidor y el cliente compartan el mismo contrato de mensajes.

## Configuración

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto): `secreto`
(el JWT que autentica el socket), `emisor` (el nombre de quien publica) y los límites del protocolo
(`VERSION_PROTOCOLO`, `MAX_BYTES`, `MAX_POR_MINUTO`, `TIMEOUT_SILENCIO_MS`, `INTERVALO_LATIDO_MS`).

## Permisos y seguridad

## Rutas

No tiene rutas HTTP: el socket es su propio transporte.

| Mensaje | Dirección | Qué es |
|---|---|---|
| `aviso` | servidor → cliente | el estado que se difunde (`hola`, `latido`, `cambio`, `notificacion`, `puesto`, `consulta`, `error`, `cerrado`) |
| `peticion` | cliente → servidor | `suscribir` o `consultar` (de **solo lectura**) |

Lo que muta datos SIEMPRE va por HTTP (POST con token), nunca por el socket.

## Ejemplos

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
