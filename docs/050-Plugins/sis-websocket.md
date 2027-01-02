---
title: WebSocket
tags: [plugin, sis-websocket, der]
aliases: [sis-websocket, websocket]
---

# WebSocket

## Qué resuelve

Avisos en vivo del servidor al navegador y **lecturas por el mismo canal**, con un contrato único para los dos lados.

No tiene entidades: no toca la base de datos. Es el **contrato en vivo** que comparten el servidor y el cliente: los
dos lados leen las MISMAS definiciones (`schemas.ts`), así que no puede haber una violación del contrato entre ellos.

El canal se abre con un **pase** de un solo uso: la credencial de la sesión no viaja en la dirección (una dirección
acaba en los registros del proxy y en el historial del navegador).

El socket es **otro transporte, no otra API**: lo que se pide por el canal entra al **mismo Router** que una HTTP
(misma sesión, mismo permiso, mismo Zod y mismos ganchos). Lo que muta datos sigue yendo por HTTP.

## Cuándo usarlo

- Quieres avisar al navegador en vivo y leer datos por un canal abierto, con los mismos permisos que por HTTP.
- Quieres que el servidor y el cliente compartan el mismo contrato de mensajes.
- Quieres abrir el canal sin que la sesión (ni el token) viaje en la dirección.
- Quieres que quien esté mirando una pantalla reciba los cambios de lo que mira, sin sondeos.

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
| `pedir` | cliente → servidor | lee: `{ id, accion: "GET", ruta: "casos?q=…" }` (la respuesta es la de HTTP) |
| `entrar` / `salir` | cliente → servidor | entra o sale de una sala: `{ id, sala: "caso/42" }` |
| `respuesta` | servidor → cliente | lo que contestaría la HTTP: `{ id, estado, datos }` |
| `presencia` | servidor → cliente | quien hay en la sala: `{ sala, total, personas }` (una vez por persona) |
| `permisos` | servidor → cliente | cambió lo que puedes hacer: vuelve a pedir lo que tienes en pantalla |
| `cambio` / `notificacion` | servidor → cliente | los avisos del servidor (los publica la app) |
| `hola` / `latido` / `error` / `cerrado` | servidor → cliente | el latido y los errores del canal |
| `suscribir` / `consultar` | cliente → servidor | la versión 1 del contrato: **sigue entrando** |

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

Para el canal de la versión 2, la sala además lleva:

| Opción | Qué es |
|---|---|
| `enrutador` | el `Router` de DER: por él entran las lecturas del canal (sin él, el canal solo avisa) |
| `bus` | por donde viajan los avisos (por defecto, uno en memoria; la interfaz es la misma para otro proceso) |
| `revisionMs` | cada cuánto se revisa en vivo la sesión y los permisos de quien está conectado (por defecto, 1 s) |
| `sesionValida` | si la sesión de los claims sigue abierta (se mira al entrar y en cada revisión) |
| `cabeceraEmpresa` | la cabecera con la empresa activa (la misma que usa HTTP; por defecto, `x-empresa`) |
| `origen` | el origen que se pone a las peticiones internas (la URL solo se lee por su camino y su consulta) |

Para abrir el canal con un pase, la sala además lleva `pases` (el `AlmacenPases` con los pases vivos) y `soloPase`
(cuando es `true`, una credencial en la dirección —un token— no entra: solo entra un pase). El almacén trae su propio
tope y su propia caducidad (`TOPE_PASES` y `TTL_PASE_MS`).

### Banderas de las entidades

Este plugin no guarda datos: no tiene banderas de entidad.

## Permisos y seguridad

Este plugin no tiene rutas HTTP: la seguridad la pone quien lo monta.

La seguridad la pone quien lo monta: la sala vuelve a comprobar la sesión (`sesionValida`) al entrar, y deduce la
identidad del servidor de los claims del pase (nunca de lo que dice el cliente).

Para **leer** por el canal, el pase guarda las cabeceras de la petición HTTP que lo pidió
(`pases.crear(claims, { authorization })`, o `cookie`): cada lectura las lleva al `Router`, que comprueba la sesión
(cerrada, vencida, persona inactiva) como en cualquier petición. Se quedan en el servidor. Un pase sin cabeceras abre
el canal pero no lee nada (401). `sesionValida` es además lo que cierra el socket de quien no está en ninguna sala.

En el canal **no hay ninguna comprobación de permisos escrita a mano**: la lectura se pasa al `Router` y la decide la
misma puerta que la HTTP. Lo único que decide el canal es *qué* se puede pedir por el socket: las acciones de lectura
que la entidad declara en `vivo.lee` (`{"lee": ["get", "list", "query"]}`). Una entidad que no lo declara, no se lee
por el canal (405), aunque por HTTP sí.

Las **salas** (a las que se entra con `entrar`) son la ruta de lo que la sala mira: solo entra quien puede leerlo, y
el permiso se vuelve a comprobar mientras se está dentro (si a alguien le quitan el rol, se sale y se le avisa).

## Diagrama entidad-relación

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Diagrama de componentes

Este plugin no tiene rutas HTTP: no hay componentes que dibujar.

## Rutas ilustradas

Este plugin no tiene rutas HTTP: no hay rutas que ilustrar.

## Ejemplos

Este plugin no se monta con `createServer` ni `createClient`: su ejemplo es el de abajo.

```ts
import { crearVivo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/client.ts";

// el pase se pide por HTTP (con la sesion en la cabecera) y vale una vez
const vivo = crearVivo({ url: "wss://api.miapp.com/api/ws", pase: async () => (await pedirPase()).pase });
vivo.oir("cambio", (datos) => { ... });
```

El canal de siempre (un socket, avisos y reconexión) también sigue: `crearClienteWebSocket` (`alRecibir`, `pedir`,
`cerrar`, `conectado`).

## Detalle y reglas

### El canal del navegador (`crearVivo`)

`crearVivo` es el canal completo del navegador: **un solo socket para todas las entidades** (los componentes no abren
sockets ni temporizadores).

```ts
const vivo = crearVivo({ url: "wss://api.miapp.com/api/ws", pase: () => pedirPase() });

vivo.oir("cambio", (datos) => { ... });       // los avisos, por tipo
vivo.oir("puesta", (datos) => { ... });        // "ponte al dia" (una vez): vuelve a pedir lo de la pantalla
vivo.entrar("casos/42");                      // la sala (solo entra quien puede mirar lo que mira)
await vivo.salir("casos/42");
const datos = await vivo.pedir("casos?q=..."); // la MISMA lectura que por HTTP
vivo.estado;                                  // "desconectado" | "conectando" | "conectado" | "reintentando"
vivo.abierto;                                 // ¿está vivo ahora mismo?
vivo.cerrar();                                // no deja socket, temporizador ni oyente
```

Los estados del canal son cuatro (`EstadoCanal`): `desconectado`, `conectando`, `conectado` y `reintentando`. Quien
falsea el entorno (las pruebas) implementa `EntornoVivo`: el reloj, el socket y los oyentes de la ventana o del
documento (`ObjetivoVivo`).

```ts
import type { EstadoCanal, ObjetivoVivo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
```

Lo que garantiza:

- **Las ráfagas se juntan**: 50 cambios en 200 ms son **una sola petición** (`VENTANA_RAFTA_MS`), y dos pantallas que
  piden lo mismo **comparten la respuesta**.
- **Vuelve solo tras una caída**: espera creciente de 0,5 a 30 s (`ESPERA_MIN_MS` y `ESPERA_MAX_MS`), y **al instante**
  si la red vuelve o la pestaña se ve otra vez (`online`, `focus`, `pageshow` y `visibilitychange`). Mientras tanto,
  el canal avisa de que está sin conexión en vivo. No sondea.
- **La puesta al día es ÚNICA**: si falta un número de mensaje (`n`) o el canal vuelve, avisa **una vez** (`puesta`) para
  que la app vuelva a pedir lo que tiene en pantalla. Nada más.
- **Al cerrar no queda nada**: ni socket, ni temporizador, ni oyente (`vivo.diagnostico()` lo dice).

#### El `ClientController` con canal

Si al controller se le da un canal (`canal`), las lecturas que la entidad declare en `vivo.lee` van **por el socket**;
las demás, por HTTP. La validación de la respuesta es la misma en los dos caminos (400 → `ValidationError`, ≥400 →
`HttpError`, el 404 lo decide la acción), así que **quien lo usa no nota la diferencia**.

```ts
const vivo = crearVivo({ url: "wss://api.miapp.com/api/ws", pase: () => pedirPase() });
const casos = createClient(def, { baseUrl: "https://api.miapp.com/api", canal: vivo });

await casos.controllers["casos"].list();   // por el socket si el canal está abierto; por HTTP si no
casos.controllers["casos"].alCambiar((datos) => { ... });  // lo que hay en pantalla, al día
```

El `ClientController` se pone al día solo: cuando el canal avisa (`puesta`), vuelve a leer lo último que leyó y se lo
pasa a quien oye (`alCambiar`). Una petición por vista, y ninguna de más.

#### Por CDN

El canal del navegador se sirve como un bundle ESM (`vivo.js`), con la cabecera que dice de qué DER salió:

```html
<script type="module">
  import { crearVivo, ESTADOS_CANAL } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha40>/src/03-plugins/01-sistema/sis-websocket/fns/vivo.js";
</script>
```

Se construye con `deno task vivo:bundle`.

### Montarlo en el servidor

```ts
import { AlmacenPases, SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/server.ts";

const pases = new AlmacenPases();
const sala = new SalaWebSocket({ secreto: env.JWT_SECRET, emisor: "mi-api", pases, soloPase: true, enrutador: router, sesionValida });

// la ruta que pide el pase (por HTTP, con la sesion en la cabecera): responde { pase, segundos }
const { pase, segundos } = pases.crear(claims, { authorization: req.headers.get("authorization") ?? "" });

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

### La versión 2 del contrato

- `VERSION_PROTOCOLO` es `2.0.0`; la **versión 1 sigue entrando** (`suscribir` y `consultar`): el DER no rompe a quien
  todavía habla el contrato viejo.
- Cada mensaje lleva su número (`n`) dentro de `datos`: si al navegador le falta uno, vuelve a pedir **una vez** lo que
  tiene en pantalla.
- `pedir` solo admite `GET`: escribir por el canal no se puede (405), y tampoco se puede leer una acción que la
  entidad no declare en `vivo.lee`.
- La `empresa` del mensaje (`pedir` y `entrar`) viaja al `Router` en la cabecera de empresa (`cabeceraEmpresa`), igual
  que en HTTP: la valida el `contexto` del consumidor, no el canal.

### Las salas

- Una sala se nombra con la **ruta de lo que mira** (`caso/42`): el canal la resuelve en la tabla de rutas del
  `Router`, así que una sala es siempre algo que existe en el API.
- Solo entra quien puede leerlo (el permiso se comprueba con la **misma** lectura que por HTTP, con sus filtros de
  fila). Si no puede, la respuesta es `403` y **no dice si el registro existe**.
- Cada sala es de **una empresa**: la que resuelve el `contexto` del `Router` (o la del token). Una empresa pedida que
  ninguno de los dos confirma se rechaza. Para publicar: `publicarEnSala(sala, aviso, empresa)`; la presencia,
  `presencia(sala, empresa)`.
- Un flujo (`/sse`) no se lee ni se entra por el canal (405).
- La presencia se cuenta **por persona**, no por pestaña: la misma persona con tres pestañas es una persona.
- A una sala solo le llega a quien sigue dentro: la revisión en vivo saca a quien pierde el permiso (en el acto si el
  cambio lo anuncian los permisos; si no, en `revisionMs`).

### La revisión en vivo

- Cada `revisionMs` (1 s por defecto) se comprueba la sesión de quien está conectado y el permiso de cada sala.
- Cuando cambian los permisos (el suceso de la capacidad `permisos.quienes`), la revisión ocurre **en el acto**, sin
  esperar al reloj: quien pierde el permiso sale de la sala y recibe el aviso `permisos`.
- Una sesión cerrada (en otra pestaña) cierra el socket; una persona de baja deja de ver lo que no puede ver.

### El bus

- Los avisos viajan por un **bus** (interfaz: `publicar` y `suscribir`). La implementación de hoy es **en memoria**;
  la interfaz está pensada para que otro proceso (una cola, un Durable Object) la sustituya sin tocar el canal.
- Por el bus también salen los avisos que publica la app (`publicar` y `publicarEnSala`), con el `tipo` de la app.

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
