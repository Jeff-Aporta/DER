---
title: Notificaciones
tags: [plugin, com-notificaciones, der]
aliases: [com-notificaciones, notificaciones, 110-Notificaciones]
---

# Notificaciones

## Qué resuelve

La campana: avisos a un usuario o a todos, con el contador de lo que no ha leído y las preferencias de cada uno.

## Cuándo usarlo

- Quieres avisar a un usuario (o a todos) y mostrarle la campana con lo que no ha leído.
- Cada usuario debe poder elegir qué avisos recibe y por qué canal.
- Necesitas registrar los dispositivos para el envío push.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-comunicacion/com-notificaciones/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `notificaciones.notificacion` | `com_notificaciones` | `notificacion` · `notificaciones` | no se publica por CRUD | Notificación difundida por el sistema: una fila por destinatario, o una sola con `*` para todos, con actor, verbo y objeto. |
| `notificaciones.lectura` | `com_lecturas` | `lectura` · `lecturas` | no se publica por CRUD | Estado propio de cada usuario ante una notificación para todos (`*`): vista, leída o archivada. |
| `notificaciones.suscripcion` | `com_suscripciones` | `suscripcion` · `suscripciones` | no se publica por CRUD | Dispositivo de un usuario suscrito al envío push, por navegador (webpush) o móvil (fcm). |
| `notificaciones.aviso` | `com_avisos` | `aviso` · `avisos` | no se publica por CRUD | La campana: un aviso por usuario, con su lectura, prioridad, origen y datos propios; solo lo ve su dueño. |
| `notificaciones.preferencia` | `com_preferencias` | `preferencia` · `preferencias` | no se publica por CRUD | Preferencias de aviso de un usuario por canal: qué orígenes y tipos quiere recibir. |
| `notificaciones.silencio` | `com_silencios` | `silencio` · `silencios` | no se publica por CRUD | Objeto que un usuario silencia: de él ya no llegan avisos. |

## Columnas por entidad

### `com_notificaciones` (notificaciones.notificacion)

Notificaciones dirigidas a un usuario o a todos, con el modelo de una red social (actores, verbo, objeto y estados).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador único de la notificación. |
| `iusuario` | varchar(120) |  | no | — | — | Destinatario de la notificación; `*` significa que es para todos los usuarios (una sola fila). |
| `iactor` | varchar(120) |  | sí | — | — | Identificador de quien provocó la notificación (el actor principal). |
| `actor` | varchar(120) |  | sí | — | — | Nombre visible del actor principal, para mostrarlo sin consultar otra tabla. |
| `actores` | json |  | sí | — | — | Actores agrupados (hasta 5, con su avatar) para armar resúmenes como «Ana y 3 más». |
| `titulo` | varchar(160) |  | no | — | — | Título corto de la notificación que se muestra en la bandeja. |
| `texto` | text |  | sí | — | — | Texto largo opcional con el detalle de la notificación. |
| `tipo` | varchar(40) |  | sí | `"info"` | — | Tipo de notificación, texto libre; `info` por defecto. |
| `verbo` | varchar(40) |  | sí | — | `comentó` · `reaccionó` · `publicó` · `respondió` · `mencionó` · `asignó` · `cambió` · `solicitó` · `invitó` · `añadió` | Lo que hizo el actor sobre el objeto (comentó, reaccionó, publicó, respondió, mencionó, asignó, cambió, solicitó, invitó o añadió). |
| `enlace` | varchar(300) |  | sí | — | — | Enlace profundo hacia el objeto; lo interpreta el front. |
| `tdespacio` | varchar(60) |  | sí | — | — | Tipo de contexto del objeto al que se refiere la notificación (relación abierta, sin FK). |
| `iref` | varchar(120) |  | sí | — | — | Identificador del objeto al que se refiere la notificación dentro de su tipo de contexto. |
| `leida` | datetime |  | sí | — | — | Fecha y hora en que se leyó; sirve de estado de lectura para las notificaciones dirigidas a un usuario. |
| `vista_en` | datetime |  | sí | — | — | Fecha y hora en que el usuario vio la notificación en la bandeja, sin necesariamente abrirla. |
| `archivada_en` | datetime |  | sí | — | — | Fecha y hora en que el usuario la archivó; lo archivado no cuenta como pendiente. |
| `expira_en` | datetime |  | sí | — | — | Fecha y hora a partir de la cual la notificación caduca y puede purgarse. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora de creación de la notificación. |

### `com_lecturas` (notificaciones.lectura)

Una fila por usuario y notificación para todos, con su vista, lectura y archivado propios.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `inotificacion` | varchar(40) | PK | no | — | — | Notificación para todos (`*`) cuyo estado se registra. |
| `iusuario` | varchar(120) | PK | no | — | — | Usuario que tiene su propio estado ante esa notificación. |
| `vista_en` | datetime |  | sí | — | — | Fecha y hora en que ese usuario vio la notificación. |
| `leida_en` | datetime |  | sí | — | — | Fecha y hora en que ese usuario la leyó. |
| `archivada_en` | datetime |  | sí | — | — | Fecha y hora en que ese usuario la archivó. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se creó el registro de lectura. |

### `com_suscripciones` (notificaciones.suscripcion)

Suscripciones push por usuario y dispositivo; una respuesta de caducada las desactiva.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(64) | PK | no | — | — | Identificador de la suscripción de este dispositivo. |
| `iusuario` | varchar(120) |  | no | — | — | Usuario dueño del dispositivo suscrito. |
| `canal` | string |  | sí | `"webpush"` | `webpush` · `fcm` | Canal de envío push: `webpush` (navegador con VAPID) o `fcm` (móvil con Capacitor). |
| `endpoint` | varchar(1000) |  | no | — | — | Dirección del servicio push del dispositivo; identifica la suscripción y evita duplicados. |
| `claves` | json |  | sí | — | — | Claves de cifrado de la suscripción push, tal como las entrega el navegador. |
| `agente` | varchar(200) |  | sí | — | — | Descripción del navegador o dispositivo que se suscribió (user agent). |
| `activa` | bool |  | sí | `true` | — | Si la suscripción sigue vigente; se desactiva cuando el servicio push responde que caducó. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se registró la suscripción. |

### `com_avisos` (notificaciones.aviso)

Avisos de la campana, una fila por usuario y aviso, con estados de vista, lectura y archivado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador único del aviso. |
| `iusuario` | varchar(120) |  | no | — | — | Usuario al que pertenece el aviso; solo él lo ve en su campana. |
| `iempresa` | varchar(120) |  | sí | — | — | Empresa (inquilino) en cuyo contexto se generó el aviso. |
| `iapp` | varchar(120) |  | sí | — | — | Aplicación en cuyo contexto se generó el aviso. |
| `tipo` | varchar(40) |  | sí | `"info"` | — | Tipo del aviso, texto libre usado por las preferencias; `info` por defecto. |
| `verbo` | varchar(40) |  | sí | — | `comentó` · `reaccionó` · `publicó` · `respondió` · `mencionó` · `asignó` · `cambió` · `solicitó` · `invitó` · `añadió` | Lo que hizo el actor sobre el objeto (comentó, reaccionó, publicó, respondió, mencionó, asignó, cambió, solicitó, invitó o añadió). |
| `titulo` | varchar(160) |  | no | — | — | Título corto del aviso que se muestra en la campana. |
| `cuerpo` | text |  | sí | — | — | Texto largo opcional con el detalle del aviso. |
| `enlace` | varchar(500) |  | sí | — | — | Enlace profundo hacia el objeto; si no viene, se arma con el objeto (`/<espacio>/<ref>`). |
| `icono` | varchar(120) |  | sí | — | — | Nombre del icono con que el front pinta el aviso. |
| `actores` | json |  | sí | — | — | Actores agrupados (hasta 5, con su avatar) para armar resúmenes como «Ana y 3 más». |
| `tdespacio` | varchar(60) |  | sí | — | — | Tipo de contexto del objeto al que se refiere el aviso (relación abierta, sin FK). |
| `iref` | varchar(120) |  | sí | — | — | Identificador del objeto al que se refiere el aviso dentro de su tipo de contexto. |
| `prioridad` | string |  | sí | `"normal"` | `baja` · `normal` · `alta` | Prioridad del aviso: `baja`, `normal` (por defecto) o `alta`. |
| `leida_en` | datetime |  | sí | — | — | Fecha y hora en que el usuario leyó el aviso; vacío significa que está sin leer. |
| `vista_en` | datetime |  | sí | — | — | Fecha y hora en que el usuario vio el aviso en la campana. |
| `archivada_en` | datetime |  | sí | — | — | Fecha y hora en que el usuario archivó el aviso; lo archivado no sale ni cuenta. |
| `creada_en` | datetime |  | no | — | — | Fecha y hora de creación del aviso; ordena la campana (lo más reciente primero). |
| `origen` | string |  | sí | `"sistema"` | `tiquete` · `pago` · `error` · `mensaje` · `sistema` | Módulo que generó el aviso: `tiquete`, `pago`, `error`, `mensaje` o `sistema` (por defecto). |
| `datos` | json |  | sí | — | — | Datos libres en JSON que el origen adjunta al aviso. |
| `silenciada` | bool |  | sí | `false` | — | Si el aviso se guardó marcado como silenciado porque el usuario silenció su objeto; no se ve, no cuenta ni se avisa en vivo. |
| `expira_en` | datetime |  | sí | — | — | Fecha y hora a partir de la cual el aviso caduca y se purga. |

### `com_preferencias` (notificaciones.preferencia)

Configuración de la campana por usuario y canal, con los orígenes y tipos permitidos.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador de la preferencia. |
| `iusuario` | varchar(120) |  | no | — | — | Usuario al que pertenece la preferencia. |
| `iempresa` | varchar(120) |  | sí | — | — | Empresa (inquilino) a la que aplica la preferencia. |
| `canal` | varchar(40) |  | no | — | — | Canal de entrega al que aplica la preferencia (por ejemplo el de la campana o un push). |
| `origenes` | json |  | sí | — | — | Lista JSON de los orígenes de aviso que el usuario quiere recibir por este canal. |
| `tipos` | json |  | sí | — | — | Lista JSON de los tipos de aviso que el usuario quiere recibir por este canal. |
| `bactivo` | bool |  | sí | `true` | — | Si el canal está activo para el usuario; verdadero por defecto. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora de creación de la preferencia. |
| `fhmod` | datetime |  | sí | — | — | Fecha y hora de la última modificación de la preferencia. |

### `com_silencios` (notificaciones.silencio)

Objetos silenciados por cada usuario, identificados por su tipo de contexto y referencia.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del silencio. |
| `iusuario` | varchar(120) |  | no | — | — | Usuario que silenció el objeto. |
| `tdespacio` | varchar(60) |  | no | — | — | Tipo de contexto del objeto silenciado. |
| `iref` | varchar(120) |  | no | — | — | Identificador del objeto silenciado dentro de su tipo de contexto. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se silenció el objeto. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/notificaciones/bandeja` | `bandeja` | sesión | Devuelve las últimas notificaciones de la sesión (propias y para todos) y cuántas no ha leído. |
| POST | `/notificaciones/leer` | `leer` | sesión | Marca como leídas unas notificaciones por sus `ids` o todas con `todas: true`. |
| POST | `/notificaciones/notificar` | `notificar` | sesión | Crea una notificación por destinatario (`*` para todos); quién puede hacerlo lo decide la puerta `permissions` del consumidor. |
| POST | `/notificaciones/suscribir` | `suscribir` | sesión | Guarda la suscripción de envío push de este navegador o dispositivo, sin duplicar el `endpoint`. |
| POST | `/notificaciones/desuscribir` | `desuscribir` | sesión | Da de baja la suscripción push identificada por su `endpoint`. |
| GET | `/notificaciones/avisos` | `avisos` | sesión | Lista la campana de la sesión por cursor, lo más reciente primero, con filtros de no leídas, origen y tipo. |
| GET | `/notificaciones/avisos/contador` | `contadorAvisos` | sesión | Devuelve cuántos avisos sin leer tiene la sesión. |
| GET | `/notificaciones/avisos/resumen` | `resumenAvisos` | sesión | Devuelve el conteo de no leídos y los avisos perdidos, para quien se acaba de conectar. |
| GET | `/notificaciones/avisos/digest` | `digestAvisos` | sesión | Devuelve lo acumulado en un periodo, agrupado por tipo y origen, para mandarlo en vez de avisos sueltos. |
| POST | `/notificaciones/avisos/leer` | `leerAvisos` | sesión | Marca como leídos los avisos indicados en `ids`; solo los de la propia sesión. |
| POST | `/notificaciones/avisos/leer-todas` | `leerTodasAvisos` | sesión | Marca como leídos todos los avisos de la sesión. |
| POST | `/notificaciones/avisos/estado` | `marcarEstado` | sesión | Marca unos avisos como vistos, leídos o archivados. |
| POST | `/notificaciones/avisos` | `crearAviso` | sesión y permiso | Crea un aviso para un usuario; lo usan los servicios internos y se guarda aunque el usuario no esté conectado. |
| POST | `/notificaciones/purgar` | `purgar` | sesión | Borra las notificaciones y avisos que ya caducaron por su fecha de expiración. |
| GET | `/notificaciones/preferencias` | `preferencias` | sesión | Devuelve las preferencias de aviso de la sesión por canal; lo guardado manda sobre lo configurado por la app. |
| PUT | `/notificaciones/preferencias/{canal}` | `guardarPreferencia` | sesión | Guarda la preferencia de un canal con sus orígenes y tipos permitidos. |
| DELETE | `/notificaciones/preferencias/{canal}` | `borrarPreferencia` | sesión | Borra la preferencia de un canal para volver a lo configurado por la app. |
| GET | `/notificaciones/silencios` | `silencios` | sesión | Lista los objetos que la sesión ha silenciado. |
| POST | `/notificaciones/silenciar` | `silenciar` | sesión | Silencia un objeto: de él ya no llegan avisos visibles ni en vivo. |
| POST | `/notificaciones/silenciar/quitar` | `quitarSilencio` | sesión | Quita el silencio de un objeto para volver a recibir sus avisos. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `canales` | lista | `["inapp","email","sms","push"]` |
| `preferencias` | mapa | `{}` |
| `limite` | número | `50` |
| `perdidas` | número | `20` |
| `expiracion` | objeto | `{"activo":true,"dias":30}` |
| `digest` | objeto | `{"activo":true,"periodo":"diario","max":5}` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `notificaciones.notificacion` | no | no | ninguna | — |
| `notificaciones.lectura` | no | no | ninguna | — |
| `notificaciones.suscripcion` | no | no | ninguna | — |
| `notificaciones.aviso` | no | no | ninguna | — |
| `notificaciones.preferencia` | no | no | ninguna | — |
| `notificaciones.silencio` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 19: `GET /notificaciones/bandeja`, `POST /notificaciones/leer`, `POST /notificaciones/notificar`, `POST /notificaciones/suscribir`, `POST /notificaciones/desuscribir`, `GET /notificaciones/avisos`, … | una sesión válida |
| sesión y permiso | 1: `POST /notificaciones/avisos` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-er diagram-style=paradigm color=viewer
{
  "erDiagram": {
    "direction": "LR",
    "ratio": 1.6,
    "entities": [
      {
        "id": "notificaciones.notificacion",
        "name": "notificacion",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador único de la notificación."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Destinatario de la notificación; `*` significa que es para todos los usuarios (una sola fila)."
          },
          {
            "name": "iactor",
            "type": "varchar(120)",
            "description": "Identificador de quien provocó la notificación (el actor principal)."
          },
          {
            "name": "actor",
            "type": "varchar(120)",
            "description": "Nombre visible del actor principal, para mostrarlo sin consultar otra tabla."
          },
          {
            "name": "actores",
            "type": "json",
            "description": "Actores agrupados (hasta 5, con su avatar) para armar resúmenes como «Ana y 3 más»."
          },
          {
            "name": "titulo",
            "type": "varchar(160)",
            "description": "Título corto de la notificación que se muestra en la bandeja."
          },
          {
            "name": "texto",
            "type": "text",
            "description": "Texto largo opcional con el detalle de la notificación."
          },
          {
            "name": "tipo",
            "type": "varchar(40)",
            "description": "Tipo de notificación, texto libre; `info` por defecto."
          },
          {
            "name": "verbo",
            "type": "varchar(40)",
            "description": "Lo que hizo el actor sobre el objeto (comentó, reaccionó, publicó, respondió, mencionó, asignó, cambió, solicitó, invitó o añadió)."
          },
          {
            "name": "enlace",
            "type": "varchar(300)",
            "description": "Enlace profundo hacia el objeto; lo interpreta el front."
          },
          {
            "name": "tdespacio",
            "type": "varchar(60)",
            "description": "Tipo de contexto del objeto al que se refiere la notificación (relación abierta, sin FK)."
          },
          {
            "name": "iref",
            "type": "varchar(120)",
            "description": "Identificador del objeto al que se refiere la notificación dentro de su tipo de contexto."
          },
          {
            "name": "leida",
            "type": "datetime",
            "description": "Fecha y hora en que se leyó; sirve de estado de lectura para las notificaciones dirigidas a un usuario."
          },
          {
            "name": "vista_en",
            "type": "datetime",
            "description": "Fecha y hora en que el usuario vio la notificación en la bandeja, sin necesariamente abrirla."
          },
          {
            "name": "archivada_en",
            "type": "datetime",
            "description": "Fecha y hora en que el usuario la archivó; lo archivado no cuenta como pendiente."
          },
          {
            "name": "expira_en",
            "type": "datetime",
            "description": "Fecha y hora a partir de la cual la notificación caduca y puede purgarse."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de creación de la notificación."
          }
        ],
        "description": "Notificaciones dirigidas a un usuario o a todos, con el modelo de una red social (actores, verbo, objeto y estados).",
        "group": "g_notificaciones_comunicacion"
      },
      {
        "id": "notificaciones.lectura",
        "name": "lectura",
        "attributes": [
          {
            "name": "inotificacion",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Notificación para todos (`*`) cuyo estado se registra."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "key": "PK",
            "description": "Usuario que tiene su propio estado ante esa notificación."
          },
          {
            "name": "vista_en",
            "type": "datetime",
            "description": "Fecha y hora en que ese usuario vio la notificación."
          },
          {
            "name": "leida_en",
            "type": "datetime",
            "description": "Fecha y hora en que ese usuario la leyó."
          },
          {
            "name": "archivada_en",
            "type": "datetime",
            "description": "Fecha y hora en que ese usuario la archivó."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se creó el registro de lectura."
          }
        ],
        "description": "Una fila por usuario y notificación para todos, con su vista, lectura y archivado propios.",
        "group": "g_notificaciones_comunicacion"
      },
      {
        "id": "notificaciones.suscripcion",
        "name": "suscripcion",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(64)",
            "key": "PK",
            "description": "Identificador de la suscripción de este dispositivo."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario dueño del dispositivo suscrito."
          },
          {
            "name": "canal",
            "type": "varchar",
            "description": "Canal de envío push: `webpush` (navegador con VAPID) o `fcm` (móvil con Capacitor)."
          },
          {
            "name": "endpoint",
            "type": "varchar(1000)",
            "description": "Dirección del servicio push del dispositivo; identifica la suscripción y evita duplicados."
          },
          {
            "name": "claves",
            "type": "json",
            "description": "Claves de cifrado de la suscripción push, tal como las entrega el navegador."
          },
          {
            "name": "agente",
            "type": "varchar(200)",
            "description": "Descripción del navegador o dispositivo que se suscribió (user agent)."
          },
          {
            "name": "activa",
            "type": "bool",
            "description": "Si la suscripción sigue vigente; se desactiva cuando el servicio push responde que caducó."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se registró la suscripción."
          }
        ],
        "description": "Suscripciones push por usuario y dispositivo; una respuesta de caducada las desactiva.",
        "group": "g_notificaciones_comunicacion"
      },
      {
        "id": "notificaciones.aviso",
        "name": "aviso",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador único del aviso."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario al que pertenece el aviso; solo él lo ve en su campana."
          },
          {
            "name": "iempresa",
            "type": "varchar(120)",
            "description": "Empresa (inquilino) en cuyo contexto se generó el aviso."
          },
          {
            "name": "iapp",
            "type": "varchar(120)",
            "description": "Aplicación en cuyo contexto se generó el aviso."
          },
          {
            "name": "tipo",
            "type": "varchar(40)",
            "description": "Tipo del aviso, texto libre usado por las preferencias; `info` por defecto."
          },
          {
            "name": "verbo",
            "type": "varchar(40)",
            "description": "Lo que hizo el actor sobre el objeto (comentó, reaccionó, publicó, respondió, mencionó, asignó, cambió, solicitó, invitó o añadió)."
          },
          {
            "name": "titulo",
            "type": "varchar(160)",
            "description": "Título corto del aviso que se muestra en la campana."
          },
          {
            "name": "cuerpo",
            "type": "text",
            "description": "Texto largo opcional con el detalle del aviso."
          },
          {
            "name": "enlace",
            "type": "varchar(500)",
            "description": "Enlace profundo hacia el objeto; si no viene, se arma con el objeto (`/\u003cespacio>/\u003cref>`)."
          },
          {
            "name": "icono",
            "type": "varchar(120)",
            "description": "Nombre del icono con que el front pinta el aviso."
          },
          {
            "name": "actores",
            "type": "json",
            "description": "Actores agrupados (hasta 5, con su avatar) para armar resúmenes como «Ana y 3 más»."
          },
          {
            "name": "tdespacio",
            "type": "varchar(60)",
            "description": "Tipo de contexto del objeto al que se refiere el aviso (relación abierta, sin FK)."
          },
          {
            "name": "iref",
            "type": "varchar(120)",
            "description": "Identificador del objeto al que se refiere el aviso dentro de su tipo de contexto."
          },
          {
            "name": "prioridad",
            "type": "varchar",
            "description": "Prioridad del aviso: `baja`, `normal` (por defecto) o `alta`."
          },
          {
            "name": "leida_en",
            "type": "datetime",
            "description": "Fecha y hora en que el usuario leyó el aviso; vacío significa que está sin leer."
          },
          {
            "name": "vista_en",
            "type": "datetime",
            "description": "Fecha y hora en que el usuario vio el aviso en la campana."
          },
          {
            "name": "archivada_en",
            "type": "datetime",
            "description": "Fecha y hora en que el usuario archivó el aviso; lo archivado no sale ni cuenta."
          },
          {
            "name": "creada_en",
            "type": "datetime",
            "description": "Fecha y hora de creación del aviso; ordena la campana (lo más reciente primero)."
          },
          {
            "name": "origen",
            "type": "varchar",
            "description": "Módulo que generó el aviso: `tiquete`, `pago`, `error`, `mensaje` o `sistema` (por defecto)."
          },
          {
            "name": "datos",
            "type": "json",
            "description": "Datos libres en JSON que el origen adjunta al aviso."
          },
          {
            "name": "silenciada",
            "type": "bool",
            "description": "Si el aviso se guardó marcado como silenciado porque el usuario silenció su objeto; no se ve, no cuenta ni se avisa en vivo."
          },
          {
            "name": "expira_en",
            "type": "datetime",
            "description": "Fecha y hora a partir de la cual el aviso caduca y se purga."
          }
        ],
        "description": "Avisos de la campana, una fila por usuario y aviso, con estados de vista, lectura y archivado.",
        "group": "g_notificaciones_comunicacion"
      },
      {
        "id": "notificaciones.preferencia",
        "name": "preferencia",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador de la preferencia."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario al que pertenece la preferencia."
          },
          {
            "name": "iempresa",
            "type": "varchar(120)",
            "description": "Empresa (inquilino) a la que aplica la preferencia."
          },
          {
            "name": "canal",
            "type": "varchar(40)",
            "description": "Canal de entrega al que aplica la preferencia (por ejemplo el de la campana o un push)."
          },
          {
            "name": "origenes",
            "type": "json",
            "description": "Lista JSON de los orígenes de aviso que el usuario quiere recibir por este canal."
          },
          {
            "name": "tipos",
            "type": "json",
            "description": "Lista JSON de los tipos de aviso que el usuario quiere recibir por este canal."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Si el canal está activo para el usuario; verdadero por defecto."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de creación de la preferencia."
          },
          {
            "name": "fhmod",
            "type": "datetime",
            "description": "Fecha y hora de la última modificación de la preferencia."
          }
        ],
        "description": "Configuración de la campana por usuario y canal, con los orígenes y tipos permitidos.",
        "group": "g_notificaciones_comunicacion"
      },
      {
        "id": "notificaciones.silencio",
        "name": "silencio",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del silencio."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario que silenció el objeto."
          },
          {
            "name": "tdespacio",
            "type": "varchar(60)",
            "description": "Tipo de contexto del objeto silenciado."
          },
          {
            "name": "iref",
            "type": "varchar(120)",
            "description": "Identificador del objeto silenciado dentro de su tipo de contexto."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se silenció el objeto."
          }
        ],
        "description": "Objetos silenciados por cada usuario, identificados por su tipo de contexto y referencia.",
        "group": "g_notificaciones_comunicacion"
      }
    ],
    "relations": [],
    "title": "Notificaciones · DER",
    "groups": [
      {
        "id": "g_notificaciones",
        "name": "Notificaciones · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_notificaciones_comunicacion",
        "name": "comunicación",
        "hue": 190,
        "parent": "g_notificaciones",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_notificaciones_comunicacion_difusion",
        "name": "Difusión",
        "hue": 190,
        "parent": "g_notificaciones_comunicacion",
        "description": "Notificaciones para uno o para todos los usuarios y el estado de lectura de cada quien."
      },
      {
        "id": "g_notificaciones_comunicacion_campana",
        "name": "Campana",
        "hue": 190,
        "parent": "g_notificaciones_comunicacion",
        "description": "Avisos por usuario que alimentan la campana, con contador y estados."
      },
      {
        "id": "g_notificaciones_comunicacion_preferencias",
        "name": "Preferencias y entrega",
        "hue": 190,
        "parent": "g_notificaciones_comunicacion",
        "description": "Lo que cada usuario decide recibir (preferencias, silencios) y los dispositivos push donde se entrega."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/com-notificaciones.svg) · [PNG](../999-Adjuntos/er/com-notificaciones.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Notificaciones · Componentes",
    "layout": {
      "mode": "pack",
      "minGap": 72,
      "rowGap": 160,
      "colGutter": 120,
      "pkgCorridor": 360,
      "lanePitch": 32,
      "allowDiagonal": false
    },
    "packages": [
      {
        "id": "pkg-apps",
        "name": "Aplicaciones",
        "stereotype": "consumidores",
        "x": 40,
        "y": 80,
        "w": 240,
        "h": 200,
        "icon": "mdi:monitor-cellphone"
      },
      {
        "id": "pkg-api",
        "name": "Notificaciones",
        "stereotype": "DER · comunicación",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 230,
        "icon": "mdi:api"
      },
      {
        "id": "pkg-db",
        "name": "Base de datos",
        "stereotype": "SQL",
        "x": 900,
        "y": 80,
        "w": 240,
        "h": 160,
        "prohibido": true,
        "icon": "mdi:database"
      }
    ],
    "components": [
      {
        "id": "app",
        "name": "App consumidora",
        "stereotype": "createClient",
        "package": "pkg-apps",
        "x": 60,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "db",
        "name": "SQL",
        "stereotype": "tablas",
        "package": "pkg-db",
        "x": 920,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /notificaciones/bandeja",
          "POST /notificaciones/leer",
          "POST /notificaciones/notificar",
          "POST /notificaciones/suscribir",
          "POST /notificaciones/desuscribir",
          "GET /notificaciones/avisos",
          "GET /notificaciones/avisos/contador",
          "GET /notificaciones/avisos/resumen",
          "GET /notificaciones/avisos/digest",
          "POST /notificaciones/avisos/leer",
          "POST /notificaciones/avisos/leer-todas",
          "POST /notificaciones/avisos/estado",
          "POST /notificaciones/avisos",
          "POST /notificaciones/purgar",
          "GET /notificaciones/preferencias",
          "PUT /notificaciones/preferencias/{canal}",
          "DELETE /notificaciones/preferencias/{canal}",
          "GET /notificaciones/silencios",
          "POST /notificaciones/silenciar",
          "POST /notificaciones/silenciar/quitar"
        ],
        "itemDescriptions": {
          "GET /notificaciones/bandeja": "Devuelve las últimas notificaciones de la sesión (propias y para todos) y cuántas no ha leído.",
          "POST /notificaciones/leer": "Marca como leídas unas notificaciones por sus `ids` o todas con `todas: true`.",
          "POST /notificaciones/notificar": "Crea una notificación por destinatario (`*` para todos); quién puede hacerlo lo decide la puerta `permissions` del consumidor.",
          "POST /notificaciones/suscribir": "Guarda la suscripción de envío push de este navegador o dispositivo, sin duplicar el `endpoint`.",
          "POST /notificaciones/desuscribir": "Da de baja la suscripción push identificada por su `endpoint`.",
          "GET /notificaciones/avisos": "Lista la campana de la sesión por cursor, lo más reciente primero, con filtros de no leídas, origen y tipo.",
          "GET /notificaciones/avisos/contador": "Devuelve cuántos avisos sin leer tiene la sesión.",
          "GET /notificaciones/avisos/resumen": "Devuelve el conteo de no leídos y los avisos perdidos, para quien se acaba de conectar.",
          "GET /notificaciones/avisos/digest": "Devuelve lo acumulado en un periodo, agrupado por tipo y origen, para mandarlo en vez de avisos sueltos.",
          "POST /notificaciones/avisos/leer": "Marca como leídos los avisos indicados en `ids`; solo los de la propia sesión.",
          "POST /notificaciones/avisos/leer-todas": "Marca como leídos todos los avisos de la sesión.",
          "POST /notificaciones/avisos/estado": "Marca unos avisos como vistos, leídos o archivados.",
          "POST /notificaciones/avisos": "Crea un aviso para un usuario; lo usan los servicios internos y se guarda aunque el usuario no esté conectado.",
          "POST /notificaciones/purgar": "Borra las notificaciones y avisos que ya caducaron por su fecha de expiración.",
          "GET /notificaciones/preferencias": "Devuelve las preferencias de aviso de la sesión por canal; lo guardado manda sobre lo configurado por la app.",
          "PUT /notificaciones/preferencias/{canal}": "Guarda la preferencia de un canal con sus orígenes y tipos permitidos.",
          "DELETE /notificaciones/preferencias/{canal}": "Borra la preferencia de un canal para volver a lo configurado por la app.",
          "GET /notificaciones/silencios": "Lista los objetos que la sesión ha silenciado.",
          "POST /notificaciones/silenciar": "Silencia un objeto: de él ya no llegan avisos visibles ni en vivo.",
          "POST /notificaciones/silenciar/quitar": "Quita el silencio de un objeto para volver a recibir sus avisos."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-sin",
        "label": "HTTP"
      }
    ]
  }
}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### bandeja · `GET /notificaciones/bandeja`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "bandeja (GET /notificaciones/bandeja)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "bandeja()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/bandeja"
              ]
            },
            "description": "Devuelve las últimas notificaciones de la sesión (propias y para todos) y cuántas no ha leído."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta bandeja()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "bandeja()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/bandeja"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/bandeja"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "bandeja (GET /notificaciones/bandeja)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/bandeja",
        "kind": "sync",
        "description": "Devuelve las últimas notificaciones de la sesión (propias y para todos) y cuántas no ha leído."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta bandeja()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### leer · `POST /notificaciones/leer`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "leer (POST /notificaciones/leer)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "leer()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/leer"
              ]
            },
            "description": "Marca como leídas unas notificaciones por sus `ids` o todas con `todas: true`."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta leer()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "leer()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/leer"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/leer"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "leer (POST /notificaciones/leer)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/leer",
        "kind": "sync",
        "description": "Marca como leídas unas notificaciones por sus `ids` o todas con `todas: true`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta leer()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### notificar · `POST /notificaciones/notificar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "notificar (POST /notificaciones/notificar)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "notificar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/notificar"
              ]
            },
            "description": "Crea una notificación por destinatario (`*` para todos); quién puede hacerlo lo decide la puerta `permissions` del consumidor."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta notificar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "notificar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/notificar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/notificar"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "notificar (POST /notificaciones/notificar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/notificar",
        "kind": "sync",
        "description": "Crea una notificación por destinatario (`*` para todos); quién puede hacerlo lo decide la puerta `permissions` del consumidor."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta notificar()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### suscribir · `POST /notificaciones/suscribir`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "suscribir (POST /notificaciones/suscribir)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "suscribir()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/suscribir"
              ]
            },
            "description": "Guarda la suscripción de envío push de este navegador o dispositivo, sin duplicar el `endpoint`."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta suscribir()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "suscribir()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/suscribir"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/suscribir"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "suscribir (POST /notificaciones/suscribir)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/suscribir",
        "kind": "sync",
        "description": "Guarda la suscripción de envío push de este navegador o dispositivo, sin duplicar el `endpoint`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta suscribir()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### desuscribir · `POST /notificaciones/desuscribir`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "desuscribir (POST /notificaciones/desuscribir)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "desuscribir()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/desuscribir"
              ]
            },
            "description": "Da de baja la suscripción push identificada por su `endpoint`."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta desuscribir()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "desuscribir()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/desuscribir"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/desuscribir"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "desuscribir (POST /notificaciones/desuscribir)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/desuscribir",
        "kind": "sync",
        "description": "Da de baja la suscripción push identificada por su `endpoint`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta desuscribir()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### avisos · `GET /notificaciones/avisos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "avisos (GET /notificaciones/avisos)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "avisos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/avisos"
              ]
            },
            "description": "Lista la campana de la sesión por cursor, lo más reciente primero, con filtros de no leídas, origen y tipo."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta avisos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "avisos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/avisos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/avisos"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "avisos (GET /notificaciones/avisos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/avisos",
        "kind": "sync",
        "description": "Lista la campana de la sesión por cursor, lo más reciente primero, con filtros de no leídas, origen y tipo."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta avisos()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### contadorAvisos · `GET /notificaciones/avisos/contador`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "contadorAvisos (GET /notificaciones/avisos/contador)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "contadorAvisos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/avisos/contador"
              ]
            },
            "description": "Devuelve cuántos avisos sin leer tiene la sesión."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta contadorAvisos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "contadorAvisos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/avisos/contador"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/avisos/contador"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "contadorAvisos (GET /notificaciones/avisos/contador)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/avisos/contador",
        "kind": "sync",
        "description": "Devuelve cuántos avisos sin leer tiene la sesión."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta contadorAvisos()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### resumenAvisos · `GET /notificaciones/avisos/resumen`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "resumenAvisos (GET /notificaciones/avisos/resumen)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "resumenAvisos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/avisos/resumen"
              ]
            },
            "description": "Devuelve el conteo de no leídos y los avisos perdidos, para quien se acaba de conectar."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta resumenAvisos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "resumenAvisos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/avisos/resumen"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/avisos/resumen"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "resumenAvisos (GET /notificaciones/avisos/resumen)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/avisos/resumen",
        "kind": "sync",
        "description": "Devuelve el conteo de no leídos y los avisos perdidos, para quien se acaba de conectar."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta resumenAvisos()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### digestAvisos · `GET /notificaciones/avisos/digest`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "digestAvisos (GET /notificaciones/avisos/digest)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "digestAvisos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/avisos/digest"
              ]
            },
            "description": "Devuelve lo acumulado en un periodo, agrupado por tipo y origen, para mandarlo en vez de avisos sueltos."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta digestAvisos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "digestAvisos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/avisos/digest"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/avisos/digest"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "digestAvisos (GET /notificaciones/avisos/digest)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/avisos/digest",
        "kind": "sync",
        "description": "Devuelve lo acumulado en un periodo, agrupado por tipo y origen, para mandarlo en vez de avisos sueltos."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta digestAvisos()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### leerAvisos · `POST /notificaciones/avisos/leer`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "leerAvisos (POST /notificaciones/avisos/leer)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "leerAvisos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/avisos/leer"
              ]
            },
            "description": "Marca como leídos los avisos indicados en `ids`; solo los de la propia sesión."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta leerAvisos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "leerAvisos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/avisos/leer"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/avisos/leer"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "leerAvisos (POST /notificaciones/avisos/leer)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/avisos/leer",
        "kind": "sync",
        "description": "Marca como leídos los avisos indicados en `ids`; solo los de la propia sesión."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta leerAvisos()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### leerTodasAvisos · `POST /notificaciones/avisos/leer-todas`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "leerTodasAvisos (POST /notificaciones/avisos/leer-todas)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "leerTodasAvisos()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/avisos/leer-todas"
              ]
            },
            "description": "Marca como leídos todos los avisos de la sesión."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta leerTodasAvisos()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "leerTodasAvisos()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/avisos/leer-todas"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/avisos/leer-todas"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "leerTodasAvisos (POST /notificaciones/avisos/leer-todas)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/avisos/leer-todas",
        "kind": "sync",
        "description": "Marca como leídos todos los avisos de la sesión."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta leerTodasAvisos()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### marcarEstado · `POST /notificaciones/avisos/estado`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "marcarEstado (POST /notificaciones/avisos/estado)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "marcarEstado()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/avisos/estado"
              ]
            },
            "description": "Marca unos avisos como vistos, leídos o archivados."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta marcarEstado()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "marcarEstado()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/avisos/estado"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/avisos/estado"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "marcarEstado (POST /notificaciones/avisos/estado)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/avisos/estado",
        "kind": "sync",
        "description": "Marca unos avisos como vistos, leídos o archivados."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta marcarEstado()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### crearAviso · `POST /notificaciones/avisos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "crearAviso (POST /notificaciones/avisos)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "crearAviso()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/avisos"
              ]
            },
            "description": "Crea un aviso para un usuario; lo usan los servicios internos y se guarda aunque el usuario no esté conectado."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta crearAviso()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "crearAviso()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/avisos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/avisos"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "crearAviso (POST /notificaciones/avisos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/avisos",
        "kind": "sync",
        "description": "Crea un aviso para un usuario; lo usan los servicios internos y se guarda aunque el usuario no esté conectado."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta crearAviso()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### purgar · `POST /notificaciones/purgar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "purgar (POST /notificaciones/purgar)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "purgar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/purgar"
              ]
            },
            "description": "Borra las notificaciones y avisos que ya caducaron por su fecha de expiración."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta purgar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "purgar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/purgar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/purgar"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "purgar (POST /notificaciones/purgar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/purgar",
        "kind": "sync",
        "description": "Borra las notificaciones y avisos que ya caducaron por su fecha de expiración."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta purgar()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### preferencias · `GET /notificaciones/preferencias`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "preferencias (GET /notificaciones/preferencias)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "preferencias()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/preferencias"
              ]
            },
            "description": "Devuelve las preferencias de aviso de la sesión por canal; lo guardado manda sobre lo configurado por la app."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta preferencias()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "preferencias()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/preferencias"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/preferencias"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "preferencias (GET /notificaciones/preferencias)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/preferencias",
        "kind": "sync",
        "description": "Devuelve las preferencias de aviso de la sesión por canal; lo guardado manda sobre lo configurado por la app."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta preferencias()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### guardarPreferencia · `PUT /notificaciones/preferencias/{canal}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "guardarPreferencia (PUT /notificaciones/preferencias/{canal})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "guardarPreferencia()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "PUT /notificaciones/preferencias/{canal}"
              ]
            },
            "description": "Guarda la preferencia de un canal con sus orígenes y tipos permitidos."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta guardarPreferencia()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "guardarPreferencia()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP PUT /notificaciones/preferencias/{canal}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /notificaciones/preferencias/{canal}"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "guardarPreferencia (PUT /notificaciones/preferencias/{canal})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /notificaciones/preferencias/{canal}",
        "kind": "sync",
        "description": "Guarda la preferencia de un canal con sus orígenes y tipos permitidos."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta guardarPreferencia()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### borrarPreferencia · `DELETE /notificaciones/preferencias/{canal}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "borrarPreferencia (DELETE /notificaciones/preferencias/{canal})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "borrarPreferencia()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "DELETE /notificaciones/preferencias/{canal}"
              ]
            },
            "description": "Borra la preferencia de un canal para volver a lo configurado por la app."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta borrarPreferencia()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "borrarPreferencia()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP DELETE /notificaciones/preferencias/{canal}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "DELETE /notificaciones/preferencias/{canal}"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "borrarPreferencia (DELETE /notificaciones/preferencias/{canal})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "DELETE /notificaciones/preferencias/{canal}",
        "kind": "sync",
        "description": "Borra la preferencia de un canal para volver a lo configurado por la app."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta borrarPreferencia()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### silencios · `GET /notificaciones/silencios`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "silencios (GET /notificaciones/silencios)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "silencios()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /notificaciones/silencios"
              ]
            },
            "description": "Lista los objetos que la sesión ha silenciado."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta silencios()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "silencios()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /notificaciones/silencios"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /notificaciones/silencios"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "silencios (GET /notificaciones/silencios)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /notificaciones/silencios",
        "kind": "sync",
        "description": "Lista los objetos que la sesión ha silenciado."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta silencios()",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### silenciar · `POST /notificaciones/silenciar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "silenciar (POST /notificaciones/silenciar)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "silenciar()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/silenciar"
              ]
            },
            "description": "Silencia un objeto: de él ya no llegan avisos visibles ni en vivo."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta silenciar()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "silenciar()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/silenciar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/silenciar"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "silenciar (POST /notificaciones/silenciar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/silenciar",
        "kind": "sync",
        "description": "Silencia un objeto: de él ya no llegan avisos visibles ni en vivo."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta silenciar()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### quitarSilencio · `POST /notificaciones/silenciar/quitar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "quitarSilencio (POST /notificaciones/silenciar/quitar)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "quitarSilencio()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (Notificaciones)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Notificaciones",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Notificaciones",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /notificaciones/silenciar/quitar"
              ]
            },
            "description": "Quita el silencio de un objeto para volver a recibir sus avisos."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · Notificaciones",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta quitarSilencio()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "Notificaciones",
            "kind": "class",
            "class": {
              "name": "NotificacionesController",
              "stereotype": "ServerController",
              "methods": [
                "quitarSilencio()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /notificaciones/silenciar/quitar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /notificaciones/silenciar/quitar"
      },
      {
        "from": "ctl",
        "to": "seg"
      },
      {
        "from": "seg",
        "to": "val"
      },
      {
        "from": "val",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "quitarSilencio (POST /notificaciones/silenciar/quitar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Notificaciones",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /notificaciones/silenciar/quitar",
        "kind": "sync",
        "description": "Quita el silencio de un objeto para volver a recibir sus avisos."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Puerta: sesión y permiso de la acción (401 / 403)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Ejecuta quitarSilencio()",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { notificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";

const notificaciones = createServer(notificacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [notificaciones] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";

const notificaciones = createClient(notificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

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

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `110-Notificaciones`.

## Código

La carpeta del plugin es `src/03-plugins/03-comunicacion/com-notificaciones/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
