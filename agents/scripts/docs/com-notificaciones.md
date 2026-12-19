## Qué resuelve

La campana: avisos a un usuario o a todos, con el contador de lo que no ha leído y las preferencias de cada uno.

## Cuándo usarlo

- Quieres avisar a un usuario (o a todos) y mostrarle la campana con lo que no ha leído.
- Cada usuario debe poder elegir qué avisos recibe y por qué canal.
- Necesitas registrar los dispositivos para el envío push.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Modelo

- `com_notificaciones`: una fila por destinatario. `iusuario = "*"` = para todos (una sola fila).
- `com_lecturas`: quién leyó cada notificación `*` (PK `inotificacion + iusuario`).
- Relación libre con la entidad de origen: `tdespacio` + `iref` (como mensajes y reacciones). `enlace` lo
  interpreta el front.
- Ninguna de las dos tablas se publica por CRUD (`exposed: false`): solo las rutas irregulares, que usan la sesión.

### Rutas irregulares

`GET notificaciones/bandeja`, `POST notificaciones/leer`, `POST notificaciones/notificar` (todas `protected`).

### Servidor sin puertas

Para APIs con rutas y sesión propias, `crearNotificaciones({ db, services })` devuelve el plugin con los verbos
`notificar`, `bandeja`, `leer` y `noLeidas` como métodos, y `seed()` crea las tablas.

### Tiempo real

`services.alNotificar(filas)` tras cada creación; el transporte (SSE, WebSocket) lo pone el consumidor.

### Actor y push

`iactor`/`actor` = quién lo hizo (avatar y nombre; nadie se notifica a sí mismo). `com_suscripciones`
guarda los dispositivos (`webpush` con VAPID, `fcm` con Capacitor); `services.enviarPush` hace el envío real y una
respuesta «caducada» desactiva la suscripción. Detalle en la skill.

### La campana (notificación por usuario)

Lo de arriba difunde a todos. La **campana** es lo contrario: una fila por usuario (`com_avisos`), con su
lectura propia (`leida_en`), su empresa/app, su origen (`tiquete`/`pago`/`error`/`mensaje`/`sistema`), su prioridad y
sus datos libres; las preferencias van en `com_preferencias` (por usuario y canal).

- **Listado por cursor**: `GET notificaciones/avisos` (los más recientes primero; `cursor` opaco, `limite`,
  `noLeidas=1`, `origen`, `tipo`), `GET notificaciones/avisos/contador` y `GET notificaciones/avisos/resumen`
  (el conteo y las perdidas de quien se conecta).
- **Lectura**: `POST notificaciones/avisos/leer` (`ids`) y `POST notificaciones/avisos/leer-todas`: sólo los avisos del
  propio usuario.
- **Creación**: `POST notificaciones/avisos` (sesión + `permissions`): lo usan los servicios internos; el
  aviso se guarda aunque el usuario no esté conectado.
- **Preferencias**: `GET/PUT/DELETE notificaciones/preferencias[/{canal}]` — la configuración del usuario por canal;
  lo guardado manda sobre lo configurado por la app (`cfg.preferencias`).
- **En vivo**: `services.alAviso(aviso)` (o `services.sala.publicar({ tipo: "notificacion", … })` si no se da el
  servicio) con el evento WS «notificacion»; si el usuario silenció ese origen, no hay evento en vivo.

#### Los comodines de la campana

Las rutas de la campana se declaran en el JSON del plugin con los comodines de la gramática: la ruta que las anuncia se
escribe en el espacio de nombres del plugin (`path: "@plural/avisos"`) y las demás la reutilizan (`path: "$avisos/contador"`,
`"$avisos/leer"`…). El motor expande el comodín al `path` de quien lo declara, así que **la URL servida no cambia**:
`$avisos/contador` = `notificaciones/avisos/contador`.

Los comodines son **herméticos**: sólo valen dentro de este plugin (nunca se ve lo de otro). Y el motor **falla al
cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se repite en un espacio o
si hay un ciclo. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Los comodines de
las rutas») y en la spec `50-plugins.md` (W-PLG-148).

### Pruebas

`tests/plugins/com-notificaciones/notificaciones.test.ts`: bandeja por sesión, lecturas por usuario de las `*`, contador, nadie marca
las de otro, verbos sin router, actor que no se notifica a sí mismo, suscripciones sin duplicados y caducadas.

`tests/plugins/com-notificaciones/notificaciones-usuario.test.ts`: la campana de caja negra — orden y cursor, filtro de no leídas y
contador, marcado de leídos, aislamiento entre usuarios, preferencias por usuario y canal (y que lo silenciado no
llega en vivo), persistencia sin conexión con el resumen al conectar, el evento en vivo «notificacion» y la ruta de
creación por HTTP.

`tests/plugins/com-notificaciones/notificaciones-modelo.test.ts`: el modelo tipo Facebook — los actores agrupados con su resumen, el
verbo con el objeto y su enlace profundo, los estados (ver/leer/archivar), las preferencias por tipo y canal, el
silencio de un objeto, el digest y la expiración.

### El modelo tipo Facebook (auditoría F8)

Qué había: las notificaciones para todos (`*`) con su contador, las suscripciones de push y la campana por usuario
con preferencias por canal, cursor, lectura y evento en vivo. Qué se añadió:

- **Actores agrupados**: `actores` (hasta 5, con avatar) y `resumen` («Ana y 3 más»).
- **Verbo** (`verbo`): lo que hizo el actor; **objeto** (`tdespacio` + `iref`, el `RefDespacio` del aviso) y
  **enlace profundo**: si no viene `enlace`, se arma con el objeto (`/<espacio>/<ref>`).
- **Estados**: `vista_en`, `leida_en` y `archivada_en`; `POST notificaciones/avisos/estado` (`ver`, `leer`,
  `archivar`). Lo archivado no sale en la campana ni cuenta.
- **Preferencias por tipo y canal**: `com_preferencias.tipos` (los tipos que el usuario quiere) además de
  `origenes` y `bactivo`; `permiteAviso(prefs, canal, origen, tipo)` decide qué pasa.
- **Silenciar un objeto**: `com_silencios` (`iusuario`, `tdespacio`, `iref`): de ese objeto no llegan avisos (el
  aviso se guarda marcado `silenciada`, pero no se ve, no cuenta y no se avisa en vivo).
- **Digest**: `GET notificaciones/avisos/digest` (o `notif.digestAvisos`): lo acumulado en el periodo, agrupado por
  tipo y origen; el consumidor lo manda en vez de N avisos sueltos.
- **Tiempo real**: el evento «notificacion» de `sis-websocket` (o `services.alAviso` / `services.sala.publicar`),
  ya filtrado por canal, tipo y silencio.
- **Expiración**: `expira_en` (según `cfg.expiracion.dias`) y `POST notificaciones/purgar`: lo caducado no se ve, no
  cuenta y se borra.
