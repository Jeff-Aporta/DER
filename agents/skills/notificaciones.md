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
| `com_notificaciones` | `id` (pk), `iusuario`, `iactor`, `actor`, `actores` (json), `titulo`, `texto`, `tipo`, `verbo`, `enlace`, `tdespacio`, `iref`, `leida`, `vista_en`, `archivada_en`, `expira_en`, `fhcre` | una fila por destinatario; `iusuario = "*"` es para todos |
| `com_lecturas` | `inotificacion` + `iusuario` (pk), `vista_en`, `leida_en`, `archivada_en`, `fhcre` | el estado del usuario ante cada notificación para todos (una fila general sirve a todos) |
| `com_avisos` | `id` (pk), `iusuario`, `iempresa`, `iapp`, `tipo`, `verbo`, `titulo`, `cuerpo`, `enlace`, `icono`, `actores` (json), `tdespacio`, `iref`, `prioridad`, `leida_en`, `vista_en`, `archivada_en`, `creada_en`, `origen`, `datos`, `silenciada`, `expira_en` | **la campana**: un aviso por usuario (lo ve sólo él) |
| `com_preferencias` | `id` (pk), `iusuario`, `iempresa`, `canal`, `origenes` (json), `tipos` (json), `bactivo`, `fhcre`, `fhmod` | la configuración del usuario por canal y por tipo |
| `com_silencios` | `id` (pk), `iusuario`, `tdespacio`, `iref`, `fhcre` | los objetos que el usuario silencia (de ellos no hay avisos) |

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

## El modelo (tipo Facebook)

La notificación no es sólo un texto: es **quién lo hizo, qué hizo, sobre qué y cómo lo vio el usuario**.

| Pieza | Campo | Qué es |
|---|---|---|
| Destinatario | `iusuario` | quién lo recibe (`*` = todos) |
| Actores agrupados | `actores` + `resumen` | hasta 5 actores con su avatar y el resumen «Ana y 3 más» |
| Verbo | `verbo` | lo que hizo el actor (comentó, reaccionó, publicó…) |
| Objeto | `tdespacio` + `iref` | el `RefDespacio` del aviso (la entidad y su fila) |
| Enlace profundo | `enlace` | si no viene, se arma con el objeto: `/<espacio>/<ref>` |
| Estado del usuario | `vista_en`, `leida_en`, `archivada_en` | lo que el usuario hizo con el aviso (ver / leer / archivar) |
| Silencio | `com_silencios` | los objetos que el usuario calla (de ellos no llega nada) |
| Expiración | `expira_en` | cuándo caduca (lo caducado no se ve, no cuenta y `purgar` lo borra) |

```ts
await notif.crearAviso({
  iusuario: "ana",
  titulo: "te comentó en tu foto",
  verbo: "comentó",
  tipo: "comentario",
  actores: [{ iusuario: "beto", nombre: "Beto", avatar: "/a/beto.png" }],
  tdespacio: "foto",
  iref: "f7",
});
// → { resumen: "Beto", enlace: "/foto/f7", ... }
```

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
| `expiracion` | `{ activo, dias }`: cuándo caduca un aviso (por defecto activo, 30 días) |
| `digest` | `{ activo, periodo, max }`: el resumen agrupado (por defecto `diario`, 5 avisos por grupo) |

## Tablas

| tabla | columnas |
|---|---|
| `com_avisos` | `id` (pk, ordenable por llegada), `iusuario`, `iempresa`, `iapp`, `tipo`, `verbo`, `titulo`, `cuerpo`, `enlace`, `icono`, `actores` (json), `tdespacio`, `iref`, `prioridad` (`baja`/`normal`/`alta`), `leida_en`, `vista_en`, `archivada_en`, `creada_en`, `origen` (`tiquete`/`pago`/`error`/`mensaje`/`sistema`), `datos` (json), `silenciada`, `expira_en` |
| `com_preferencias` | `id` (pk), `iusuario`, `iempresa`, `canal`, `origenes` (json: los que acepta; vacío = todos), `tipos` (json: los tipos que quiere; vacío = todos), `bactivo`, `fhcre`, `fhmod` |
| `com_silencios` | `id` (pk), `iusuario`, `tdespacio`, `iref`, `fhcre` |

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
| `POST notificaciones/avisos/estado` `{ ids, accion }` | el estado del usuario: `ver`, `leer` o `archivar` (sólo los suyos) |
| `GET notificaciones/avisos/digest?periodo=diario\|semanal` | lo acumulado, agrupado por tipo y origen (lo que se envía en vez de N avisos) |
| `POST notificaciones/purgar` | borra lo que ya caducó (la expiración) |
| `GET notificaciones/silencios` | los objetos que la sesión ha silenciado |
| `POST notificaciones/silenciar` `{ tdespacio, iref }` | silencia un objeto: de él no llegan avisos |
| `POST notificaciones/silenciar/quitar` `{ tdespacio, iref }` | quita el silencio de un objeto |
| `POST notificaciones/avisos` `{ iusuario, titulo, iempresa?, iapp?, tipo?, verbo?, cuerpo?, enlace?, icono?, actores?, tdespacio?, iref?, prioridad?, origen?, datos?, expiraEn? }` | **crea** un aviso (lo usan los servicios internos) |
| `GET notificaciones/preferencias` | las preferencias efectivas del usuario por canal |
| `PUT notificaciones/preferencias/{canal}` `{ origenes?, tipos?, bactivo? }` | guarda la preferencia de un canal (qué orígenes y qué tipos quiere) |
| `DELETE notificaciones/preferencias/{canal}` | la borra (vuelve a lo configurado) |

## Los comodines de las rutas (`$avisos/…`, `@plural/…`)

Las rutas de la campana se declaran en el JSON del plugin (`index.ts`) con los **comodines** de la gramática: la ruta
que abre el prefijo se cita con su espacio de nombres y las demás la reutilizan con `$<clave>` (la misma URL).

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural/avisos` | `notificaciones/avisos` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@notificaciones#plural` | `notificaciones` (su `plural` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | `$avisos/contador` | `notificaciones/avisos/contador` |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | — | — |

```jsonc
// src/03-plugins/03-comunicacion/com-notificaciones/index.ts
avisos:       { method: "GET",  path: "@plural/avisos", ... },      // = notificaciones/avisos
contadorAvisos:{ method: "GET",  path: "$avisos/contador", ... },   // = notificaciones/avisos/contador
leerAvisos:   { method: "POST", path: "$avisos/leer", ... },         // = notificaciones/avisos/leer
crearAviso:   { method: "POST", path: "$avisos", ... },              // = notificaciones/avisos
preferencias: { method: "GET",  path: "@plural/preferencias", ... },// = notificaciones/preferencias
guardarPreferencia: { method: "PUT", path: "$preferencias/{canal}", ... }, // = notificaciones/preferencias/{canal}
silenciar:    { method: "POST", path: "@plural/silenciar", ... },    // = notificaciones/silenciar
quitarSilencio:{ method: "POST", path: "$silenciar/quitar", ... },  // = notificaciones/silenciar/quitar
```

- **Los comodines NO cambian la URL servida**: `$avisos/contador` se sigue sirviendo en `notificaciones/avisos/contador`.
  Son sólo la forma compacta de escribir el prefijo repetido.
- **`$` también reutiliza un PREFIXO**: si una ruta cuelga del `path` de otra ruta del plugin (una URL más larga), la que
  cuelga se cita con `$<clave>/<resto>` (`$preferencias/{canal}`, `$silenciar/quitar`). Si el prefijo repetido es el de
  una entidad, se cita con `@<clave>#plural/…`; si es el espacio de nombres del plugin, con `@plural/…`.
- **Son HERMÉTICOS**: `$avisos` vale sólo dentro de este plugin. Otro plugin que declare `avisos` no lo ve, y aquí no
  vale el alias de ningún otro plugin.
- **Los comodines son OPCIONALES**: un `path` literal y extenso (`notificaciones/avisos/contador`) sigue siendo válido.
  Los comodines son la forma recomendada cuando el prefijo se repite.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).

## Verbos de servidor (sin HTTP)

```ts
await notif.crearAviso({ iusuario: "ana", titulo: "Tu pago quedó aprobado", origen: "pago", enlace: "/pagos/7?s=ok" });
const pagina = await notif.avisos("ana", { limite: 20, noLeidas: false });   // { items, cursor, hayMas, noLeidas }
await notif.contadorAvisos("ana");
await notif.leerAvisos("ana", [id]);
await notif.leerTodasAvisos("ana");
const { noLeidas, perdidas } = await notif.resumenAvisos("ana");
await notif.marcarEstado("ana", { ids: [id], accion: "archivar" });
const digest = await notif.digestAvisos("ana", "diario");   // { periodo, desde, hasta, total, noLeidas, grupos }
await notif.silenciar("ana", { tdespacio: "foto", iref: "f7" });
await notif.quitarSilencio("ana", { tdespacio: "foto", iref: "f7" });
await notif.silencios("ana");
await notif.purgarExpirados();
await notif.preferencias("ana");
await notif.guardarPreferencia("ana", "inapp", { origenes: ["pago"], tipos: ["comentario"] });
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
- El evento del WebSocket de DER es `{ tipo, ts, version, para, datos }`; aquí `tipo` es siempre `"notificacion"` (uno
  de los `TIPOS_AVISO`, la lista cerrada de `sis-websocket`) y `datos.evento` dice si es `"nueva"` o `"resumen"`.
- El push (webpush/fcm) lo sigue haciendo los servicios del consumidor: el plugin guarda la preferencia, no envía.

## Preferencias (la configuración del usuario, sub-recurso)

`GET notificaciones/preferencias` devuelve lo **efectivo**: lo que el usuario guardó (de su empresa o global) manda
sobre lo configurado por la app; si no hay fila, sale la del `cfg` (`id: null` lo delata). El helper decide:

```ts
import { permiteAviso } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/fns/logica.ts";
permiteAviso(prefs.items, "inapp", "pago", "comentario");   // ¿le pasa este origen y este tipo por ese canal?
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

`index.ts` (el JSON transversal y sus rutas) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de
funciones, SIN barrel: `fns/logica.ts` con las reglas, `fns/contexto.ts` con el puente con el server y `fns/servidor.ts`
con la fábrica) · `server.ts` (sólo cableado **y su `mcp`**). El plugin **expone MCP** (declarado en su `server.ts`): sus entidades
(`notificaciones`, `lecturas`, `suscripciones`, `avisos`, `preferencias`, `silencios`) y sus procedimientos `bandeja`,
`leer`, `notificar`, `suscribir`, `desuscribir`, `avisos`, `contadorAvisos`, `resumenAvisos`, `digestAvisos`,
`leerAvisos`, `leerTodasAvisos`, `marcarEstado`, `crearAviso`, `purgar`, `preferencias`, `guardarPreferencia`,
`borrarPreferencia`, `silencios`, `silenciar` y `quitarSilencio` (sus entidades no se publican por CRUD). La
seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-notificaciones": false }`.
