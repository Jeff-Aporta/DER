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

## Configuración

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto): `secreto`
(el JWT que autentica el socket), `emisor` (el nombre de quien publica) y los límites del protocolo
(`VERSION_PROTOCOLO`, `MAX_BYTES`, `MAX_POR_MINUTO`, `TIMEOUT_SILENCIO_MS`, `INTERVALO_LATIDO_MS`).

Para abrir el canal con un pase, la sala además lleva `pases` (el `AlmacenPases` con los pases vivos) y `soloPase`
(cuando es `true`, una credencial en la dirección —un token— no entra: solo entra un pase). El almacén trae su propio
tope y su propia caducidad (`TOPE_PASES` y `TTL_PASE_MS`).

## Permisos y seguridad

La seguridad la pone quien lo monta: la sala vuelve a comprobar la sesión (`sesionValida`) al entrar, y deduce la
identidad del servidor de los claims del pase (nunca de lo que dice el cliente).

## Rutas

No tiene rutas HTTP: el socket es su propio transporte.

| Mensaje | Dirección | Qué es |
|---|---|---|
| `aviso` | servidor → cliente | el estado que se difunde (`hola`, `latido`, `cambio`, `notificacion`, `puesto`, `consulta`, `error`, `cerrado`) |
| `peticion` | cliente → servidor | `suscribir` o `consultar` (de **solo lectura**) |

Lo que muta datos SIEMPRE va por HTTP (POST con token), nunca por el socket.

La ruta que **pide el pase** también es HTTP y la monta el consumidor (con la sesión en la cabecera): responde
`{ pase, segundos }`.

## Ejemplos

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
