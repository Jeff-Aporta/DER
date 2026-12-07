---
title: "Skill: notificaciones"
tags: [der, skills]
aliases: [notificaciones]
---

# Skill: notificaciones

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/110-Notificaciones.md`

## Cuando usarla

- Necesitas la **campana de avisos** con contador de no leidas para una app.
- Quieres avisos para un usuario, para todos (`destinatarios: ["*"]`) o **push** al navegador/Android.
- Quieres la **notificación por usuario** (estilo Facebook): una fila por usuario, paginada por cursor, con sus
  preferencias por canal y el evento en vivo «notificacion».

```ts
await notif.notificar({ destinatarios: ["ana"], titulo: "Chat asignado", enlace: "/chat/abc" });
const { items, noLeidas } = await notif.bandeja("ana", 30);
```

## Qué es

Avisos para un usuario (o para todos) con **contador de no leídas**: la campana de cualquier app. Una notificación
tiene destinatario, título, texto, tipo, un enlace libre (lo interpreta el front: `noticias:12`, `/tks/42`…) y, si
viene de una entidad, su origen (`tdespacio` + `iref`, la misma relación libre de mensajes y reacciones).

Y, desde la v2, la **campana por usuario** (la parte nueva, al final de esta skill): un `aviso` por usuario y
destinatario, con empresa/app, prioridad, origen (`tiquete`/`pago`/`error`/`mensaje`/`sistema`), datos libres, lectura
propia, cursor, preferencias por canal y evento en vivo. **No rompe nada de lo de arriba**: son rutas y tablas nuevas.

## Tablas

| tabla | columnas | qué es |
|---|---|---|
| `com_notificaciones` | `id` (pk), `iusuario`, `titulo`, `texto`, `tipo`, `enlace`, `tdespacio`, `iref`, `leida`, `fhcre` | una fila por destinatario; `iusuario = "*"` es para todos |
| `com_lecturas` | `inotificacion` + `iusuario` (pk), `fhcre` | quién leyó cada notificación para todos (una fila general sirve a todos) |
| `com_avisos` | `id` (pk), `iusuario`, `iempresa`, `iapp`, `tipo`, `titulo`, `cuerpo`, `enlace`, `icono`, `prioridad`, `leida_en`, `creada_en`, `origen`, `datos` | **la campana**: un aviso por usuario (lo ve sólo él) |
| `com_preferencias` | `id` (pk), `iusuario`, `iempresa`, `canal`, `origenes`, `bactivo`, `fhcre`, `fhmod` | la configuración del usuario por canal |

Las cuatro entidades van con `exposed: false`: **nunca** se publican por CRUD (cada quien ve solo lo suyo).

## Montar (con las puertas del registro)

```ts
import { crearNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/server.ts";

const notif = crearNotificaciones({ db, services: { alNotificar: (filas) => emitirEnVivo(filas) } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [notif] });
await router.seed();
```

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `GET notificaciones/bandeja?limite=50` | protected | las últimas de la sesión (propias + `*`, con `leida` resuelta para ella) y `noLeidas` |
| `POST notificaciones/leer` `{ ids? , todas? }` | protected | marca leídas; solo toca las suyas y las de todos |
| `POST notificaciones/notificar` `{ destinatarios, titulo, texto?, tipo?, enlace?, tdespacio?, iref? }` | protected (+ `permissions` del consumidor) | crea una por destinatario (repetidos fuera) |

## Montar (API con rutas propias, sin puertas del registro)

El plugin armado trae los mismos verbos como métodos de servidor; las tablas se crean con `notif.seed()`:

```ts
const notif = crearNotificaciones({ db });
await notif.seed();
await notif.notificar({ destinatarios: ["*"], titulo: "Hay una noticia nueva", enlace: "noticias:7" });
const { items, noLeidas } = await notif.bandeja(cedula, 30);
await notif.leer(cedula, { todas: true });
await notif.noLeidas(cedula);
```

## Tiempo real

`services.alNotificar(filas)` se llama después de crear (todas las filas de esa llamada). El consumidor decide el
transporte: SSE, WebSocket, canal de Cloudflare. Sin el servicio, la campana se entera al refrescar.

## Cliente

```ts
const notif = createClient(notificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
await notif.bandeja();  await notif.leer({ todas: true });  await notif.notificar({ destinatarios: ["ana"], titulo: "Hola" });
```

## Quién lo hizo (estilo red social)

`notificar` acepta `iactor` (id de quien lo hizo) y `actor` (su nombre): el front pinta su avatar y el texto
«Ana registró a Luz». Nadie recibe la notificación de algo que hizo él mismo (ni en la suya ni en las `*`).

## Push fuera de la app (navegador y Android)

| tabla | columnas |
|---|---|
| `com_suscripciones` | `id` (sha256 del endpoint), `iusuario`, `canal` (`webpush` · `fcm`), `endpoint`, `claves` (p256dh/auth), `agente`, `activa`, `fhcre` |

| Ruta | Qué hace |
|---|---|
| `POST notificaciones/suscribir` `{ canal, endpoint, claves? }` | guarda la suscripción del dispositivo de la sesión (sin duplicados) |
| `POST notificaciones/desuscribir` `{ endpoint }` | la desactiva |

DER **no envía** push: tras crear, llama `services.enviarPush(suscripcion, notificacion)` por cada suscripción activa
del destinatario (las `*` a todas). Si devuelve `"caducada"`, la suscripción se desactiva.

- **Navegador (Web Push)**: el consumidor genera claves VAPID (`VAPID_PUBLICA`/`VAPID_PRIVADA` en el entorno), el
  front pide permiso, registra un service worker y hace `registration.pushManager.subscribe({ userVisibleOnly: true,
  applicationServerKey })`; manda `subscription.toJSON()` a `suscribir` con `canal: "webpush"`. `enviarPush` cifra y
  envía con la librería de Web Push que elija el consumidor.
- **Android (FCM vía Capacitor)**: al migrar, `@capacitor/push-notifications` da el token → `suscribir` con
  `canal: "fcm"` y el token en `endpoint`; `enviarPush` llama a la API HTTP v1 de FCM con la cuenta de servicio.
- Sin `enviarPush`, las suscripciones se guardan y no se envía nada (la campana y el SSE siguen funcionando).

## Errores comunes

- `leer` sin `ids` ni `todas` → 400.
- Una notificación `*` no tiene `leida` propia en la tabla: se resuelve por usuario en la bandeja.
- `notificar` por HTTP queda tras `protected`; quién puede crear lo decide la puerta `permissions` del consumidor.

## Como lo usa el CRM del estudio (hoy, sin este plugin)

El CRM **no** monta este plugin: sus avisos son del **navegador** (permiso, service worker `sw.js` y el centro de
notificaciones del front) y el tiempo real viaja por WebSocket (`/api/ws`: avisos `mensaje`, `borrador`, `presencia`,
`modo`). El centro guarda lo recibido para que no se pierda si el navegador no muestra avisos, y cada fila abre su
chat. (PENDIENTE) si se quiere push nativo o campana persistente en el servidor: ahi entra este plugin.

---

# La campana (notificación POR USUARIO)

Lo de arriba difunde a todos (`*`) y no recuerda qué leyó cada quien. La campana es lo contrario: **una fila por
usuario y destinatario**, con su lectura propia, su empresa/app, su origen y sus preferencias. Es el aviso de
Facebook: una pila, un contador y un «ver más».

No rompe nada de lo anterior: son **tablas y rutas nuevas** (`com_avisos`, `com_preferencias`).

## Montar

```ts
const notif = crearNotificaciones({
  db,
  cfg: { canales: ["inapp", "email"], preferencias: { email: { bactivo: false } } },
  services: {
    // aviso nuevo (evento WS «notificacion»)
    alAviso: (aviso) => sala.publicar({ tipo: "notificacion", para: [aviso.iusuario], datos: { evento: "nueva", aviso } }),
  },
});
await router.seed();
```

| cfg | qué es |
|---|---|
| `canales` | los canales de la app (por defecto `inapp`, `email`, `sms`, `push`) |
| `preferencias` | la **configuración actual** por canal: lo que el usuario hereda si no guarda nada |
| `limite` | tamaño de página del listado (por defecto 50) |
| `perdidas` | cuántos avisos trae el resumen al conectarse (por defecto 20) |

## Tablas

| tabla | columnas |
|---|---|
| `com_avisos` | `id` (pk, ordenable por llegada), `iusuario`, `iempresa`, `iapp`, `tipo`, `titulo`, `cuerpo`, `enlace`, `icono`, `prioridad` (`baja`/`normal`/`alta`), `leida_en`, `creada_en`, `origen` (`tiquete`/`pago`/`error`/`mensaje`/`sistema`), `datos` (json) |
| `com_preferencias` | `id` (pk), `iusuario`, `iempresa`, `canal`, `origenes` (json: los que acepta; vacío = todos), `bactivo`, `fhcre`, `fhmod` |

El `id` del aviso lleva el reloj en base 36 + una secuencia del proceso: **los más recientes primero** y el cursor
sale de él (un `id` opaco en base64url). `enlace` es libre y el front lo interpreta (puede llevar `?s=…`).

## Rutas (todas `protected`; `crear` además pasa por `permissions`)

| Ruta | Qué hace |
|---|---|
| `GET notificaciones/avisos?cursor=&limite=&noLeidas=1&origen=&tipo=` | la campana: los más recientes primero, con `cursor` para seguir y `noLeidas` (la cuenta) |
| `GET notificaciones/avisos/contador` | `{ noLeidas }`: la cuenta de la campana |
| `GET notificaciones/avisos/resumen?limite=` | `{ noLeidas, perdidas }`: lo que recibe **quien se conecta** |
| `POST notificaciones/avisos/leer` `{ ids }` | marca leídos (sólo los suyos; tope 100 ids) |
| `POST notificaciones/avisos/leer-todas` | marca leídos todos los no leídos |
| `POST notificaciones/avisos` `{ iusuario, titulo, iempresa?, iapp?, tipo?, cuerpo?, enlace?, icono?, prioridad?, origen?, datos? }` | **crea** un aviso (lo usan los servicios internos) |
| `GET notificaciones/preferencias` | las preferencias efectivas del usuario por canal |
| `PUT notificaciones/preferencias/{canal}` `{ origenes?, bactivo? }` | guarda la preferencia de un canal |
| `DELETE notificaciones/preferencias/{canal}` | la borra (vuelve a lo configurado) |

## Verbos de servidor (sin HTTP)

```ts
await notif.crearAviso({ iusuario: "ana", titulo: "Tu pago quedó aprobado", origen: "pago", enlace: "/pagos/7?s=ok" });
const pagina = await notif.avisos("ana", { limite: 20, noLeidas: false });   // { items, cursor, hayMas, noLeidas }
await notif.contadorAvisos("ana");
await notif.leerAvisos("ana", [id]);
await notif.leerTodasAvisos("ana");
const { noLeidas, perdidas } = await notif.resumenAvisos("ana");
await notif.preferencias("ana");
await notif.guardarPreferencia("ana", "inapp", { origenes: ["pago"] });
await notif.borrarPreferencia("ana", "inapp");
```

## Persisten aunque el usuario no esté conectado

El aviso se guarda siempre (lo crea un servicio interno, vaya o no el usuario conectado). Al conectarse, el
consumidor pregunta el resumen y lo manda por el mismo evento:

```ts
// al entrar un socket:
const { noLeidas, perdidas } = await notif.resumenAvisos(usuario);
sala.publicar({ tipo: "notificacion", para: [usuario], datos: { evento: "resumen", noLeidas, perdidas } });
```

## Tiempo real (evento WS «notificacion»)

- `services.alAviso(aviso)` se llama tras crear (si el usuario **no** silenció ese origen en la campana).
- Si **no** das `alAviso`, el plugin publica en `services.sala.publicar({ tipo: "notificacion", para: [iusuario], datos: { evento: "nueva", aviso } })`.
- El evento del WebSocket de DER es `{ tipo, ts, version, para, datos }`; aquí `tipo` es siempre `"notificacion"` y
  `datos.evento` dice si es `"nueva"` o `"resumen"`.
- El push (webpush/fcm) lo sigue haciendo los servicios del consumidor: el plugin guarda la preferencia, no envía.

## Preferencias (la configuración del usuario, sub-recurso)

`GET notificaciones/preferencias` devuelve lo **efectivo**: lo que el usuario guardó (de su empresa o global) manda
sobre lo configurado por la app; si no hay fila, sale la del `cfg` (`id: null` lo delata). El helper decide:

```ts
import { permiteCanal } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";
permiteCanal(prefs.items, "inapp", "pago");   // ¿le pasa este origen por ese canal?
```

La campana (`inapp`) es la única que aplica el plugin: si el usuario silenció ese origen, **no** le llega el evento en
vivo (el aviso queda guardado y lo ve al entrar). Los demás canales (`email`, `sms`, `push`) los entrega el
consumidor: pregúntale por `preferencias` antes de mandar.

## Errores comunes (de la campana)

- `cursor` que no es del plugin → 400 «cursor inválido».
- `leer` con `ids` de otro usuario → `marcadas: 0` (nadie marca lo de otro).
- `POST notificaciones/avisos` por HTTP exige sesión **y** permiso (`permissions` del consumidor): es para servicios
  internos, no para el usuario final.
- Un canal que no está en `cfg.canales` ni en la lista known → 400 «El canal "…" no está configurado».

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `lu.ts` (la lógica)
· `server.ts` (sólo cableado). El plugin **expone MCP**: los procedimientos `bandeja`, `leer`, `notificar`, `suscribir`, `desuscribir`, `avisos`, `contadorAvisos`, `resumenAvisos`, `leerAvisos`, `leerTodasAvisos`, `crearAviso`, `preferencias`, `guardarPreferencia` y `borrarPreferencia` (sus entidades no se publican por CRUD). La seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-notificaciones": false }`.
