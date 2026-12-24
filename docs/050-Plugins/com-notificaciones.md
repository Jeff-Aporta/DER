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

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/com-notificaciones-01.json","alt":"Diagrama er 1 de com-notificaciones","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":820}
```

Versión estática: [SVG](../999-Adjuntos/er/com-notificaciones.svg) · [PNG](../999-Adjuntos/er/com-notificaciones.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/com-notificaciones-02.json","alt":"Diagrama component-diagram 2 de com-notificaciones","atributos":"diagram-style=paradigm","ancho":934,"alto":303}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### bandeja · `GET /notificaciones/bandeja`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-03.json","alt":"Diagrama flowchart 3 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-04.json","alt":"Diagrama sequence 4 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### leer · `POST /notificaciones/leer`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-05.json","alt":"Diagrama flowchart 5 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":713}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-06.json","alt":"Diagrama sequence 6 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### notificar · `POST /notificaciones/notificar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-07.json","alt":"Diagrama flowchart 7 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":694}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-08.json","alt":"Diagrama sequence 8 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### suscribir · `POST /notificaciones/suscribir`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-09.json","alt":"Diagrama flowchart 9 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":694}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-10.json","alt":"Diagrama sequence 10 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### desuscribir · `POST /notificaciones/desuscribir`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-11.json","alt":"Diagrama flowchart 11 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":685}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-12.json","alt":"Diagrama sequence 12 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### avisos · `GET /notificaciones/avisos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-13.json","alt":"Diagrama flowchart 13 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-14.json","alt":"Diagrama sequence 14 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### contadorAvisos · `GET /notificaciones/avisos/contador`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-15.json","alt":"Diagrama flowchart 15 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":490}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-16.json","alt":"Diagrama sequence 16 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### resumenAvisos · `GET /notificaciones/avisos/resumen`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-17.json","alt":"Diagrama flowchart 17 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":490}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-18.json","alt":"Diagrama sequence 18 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### digestAvisos · `GET /notificaciones/avisos/digest`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-19.json","alt":"Diagrama flowchart 19 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":501}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-20.json","alt":"Diagrama sequence 20 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### leerAvisos · `POST /notificaciones/avisos/leer`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-21.json","alt":"Diagrama flowchart 21 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":685}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-22.json","alt":"Diagrama sequence 22 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### leerTodasAvisos · `POST /notificaciones/avisos/leer-todas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-23.json","alt":"Diagrama flowchart 23 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":479}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-24.json","alt":"Diagrama sequence 24 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### marcarEstado · `POST /notificaciones/avisos/estado`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-25.json","alt":"Diagrama flowchart 25 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":685}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-26.json","alt":"Diagrama sequence 26 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### crearAviso · `POST /notificaciones/avisos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-27.json","alt":"Diagrama flowchart 27 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":704}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-28.json","alt":"Diagrama sequence 28 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### purgar · `POST /notificaciones/purgar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-29.json","alt":"Diagrama flowchart 29 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-30.json","alt":"Diagrama sequence 30 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### preferencias · `GET /notificaciones/preferencias`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-31.json","alt":"Diagrama flowchart 31 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":504}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-32.json","alt":"Diagrama sequence 32 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### guardarPreferencia · `PUT /notificaciones/preferencias/{canal}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-33.json","alt":"Diagrama flowchart 33 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":651}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-34.json","alt":"Diagrama sequence 34 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### borrarPreferencia · `DELETE /notificaciones/preferencias/{canal}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-35.json","alt":"Diagrama flowchart 35 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":466}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-36.json","alt":"Diagrama sequence 36 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### silencios · `GET /notificaciones/silencios`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-37.json","alt":"Diagrama flowchart 37 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":580}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-38.json","alt":"Diagrama sequence 38 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":701}
```

---

### silenciar · `POST /notificaciones/silenciar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-39.json","alt":"Diagrama flowchart 39 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":694}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-40.json","alt":"Diagrama sequence 40 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
```

---

### quitarSilencio · `POST /notificaciones/silenciar/quitar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-notificaciones-41.json","alt":"Diagrama flowchart 41 de com-notificaciones","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":668}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-notificaciones-42.json","alt":"Diagrama sequence 42 de com-notificaciones","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":768}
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
