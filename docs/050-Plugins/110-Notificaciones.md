---
Titulo: Notificaciones: la campana con contador
Estado: vigente
Autor:
tags: [plugins, notificaciones, campana, tiempo-real]
---
# Notificaciones

Plugin para avisar a un usuario (o a todos) y llevar la cuenta de lo que no ha leído. Guía corta y ejemplos en la
skill [`skills/notificaciones.md`](../../skills/notificaciones.md).

## Modelo

- `notificaciones_notificaciones`: una fila por destinatario. `iusuario = "*"` = para todos (una sola fila).
- `notificaciones_lecturas`: quién leyó cada notificación `*` (PK `inotificacion + iusuario`).
- Relación libre con la entidad de origen: `tdespacio` + `iref` (como mensajes y reacciones). `enlace` lo
  interpreta el front.
- Ninguna de las dos tablas se publica por CRUD (`exposed: false`): solo las rutas irregulares, que usan la sesión.

## Rutas irregulares

`GET notificaciones/bandeja`, `POST notificaciones/leer`, `POST notificaciones/notificar` (todas `protected`).

## Servidor sin puertas

Para APIs con rutas y sesión propias, `crearNotificaciones({ db, services })` devuelve el plugin con los verbos
`notificar`, `bandeja`, `leer` y `noLeidas` como métodos, y `seed()` crea las tablas.

## Tiempo real

`services.alNotificar(filas)` tras cada creación; el transporte (SSE, WebSocket) lo pone el consumidor.

## Actor y push

`iactor`/`actor` = quién lo hizo (avatar y nombre; nadie se notifica a sí mismo). `notificaciones_suscripciones`
guarda los dispositivos (`webpush` con VAPID, `fcm` con Capacitor); `services.enviarPush` hace el envío real y una
respuesta «caducada» desactiva la suscripción. Detalle en la skill.

## La campana (notificación por usuario)

Lo de arriba difunde a todos. La **campana** es lo contrario: una fila por usuario (`notificaciones_avisos`), con su
lectura propia (`leida_en`), su empresa/app, su origen (`tiquete`/`pago`/`error`/`mensaje`/`sistema`), su prioridad y
sus datos libres; las preferencias van en `notificaciones_preferencias` (por usuario y canal).

- **Listado por cursor**: `GET notificaciones/avisos` (los más recientes primero; `cursor` opaco, `limite`,
  `noLeidas=1`, `origen`, `tipo`), `GET notificaciones/avisos/contador` y `GET notificaciones/avisos/resumen`
  (el conteo y las perdidas de quien se conecta).
- **Lectura**: `POST notificaciones/avisos/leer` (`ids`) y `POST notificaciones/avisos/leer-todas`: sólo los avisos
  del propio usuario.
- **Creación**: `POST notificaciones/avisos` (sesión + `permissions`): lo usan los servicios internos; el aviso se
  guarda aunque el usuario no esté conectado.
- **Preferencias**: `GET/PUT/DELETE notificaciones/preferencias[/{canal}]` — la configuración del usuario por canal;
  lo guardado manda sobre lo configurado por la app (`cfg.preferencias`).
- **En vivo**: `services.alAviso(aviso)` (o `services.sala.publicar({ tipo: "notificacion", … })` si no se da el
  servicio) con el evento WS «notificacion»; si el usuario silenció ese origen, no hay evento en vivo.

## Pruebas

`tests/plugins/notificaciones.test.ts`: bandeja por sesión, lecturas por usuario de las `*`, contador, nadie marca
las de otro, verbos sin router, actor que no se notifica a sí mismo, suscripciones sin duplicados y caducadas.

`tests/plugins/notificaciones-usuario.test.ts`: la campana de caja negra — orden y cursor, filtro de no leídas y
contador, marcado de leídos, aislamiento entre usuarios, preferencias por usuario y canal (y que lo silenciado no
llega en vivo), persistencia sin conexión con el resumen al conectar, el evento en vivo «notificacion» y la ruta de
creación por HTTP.
