---
title: Atención omnicanal
tags: [plugin, com-atencion, der]
aliases: [com-atencion, atencion, 140-Atencion]
---

# Atención omnicanal

## Qué resuelve

La bandeja de atención al cliente por WhatsApp y Telegram: canales, clientes, chats, un bot que propone o responde y la calificación de cada respuesta.

Es reutilizable: no depende de ningún CRM ni de ninguna app concreta.

## Cuándo usarlo

- Atiendes clientes por WhatsApp o Telegram y quieres una bandeja con canales, clientes y chats.
- Quieres un bot que proponga o conteste, y calificar cada respuesta.
- No te sirve si necesitas un CRM completo: este plugin no depende de ninguno.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/03-comunicacion/com-atencion/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { atencionPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `atencion.canal` | `com_atencion_canales` | `atencion/canal` · `atencion/s/canales` | no se publica por CRUD | Un número o bot del negocio que atiende (WhatsApp o Telegram); la cuenta pertenece a una sola empresa. |
| `atencion.cliente` | `com_atencion_clientes` | `atencion/cliente` · `atencion/s/clientes` | no se publica por CRUD | Un cliente final que escribe por un canal, identificado por su id externo en ese canal. |
| `atencion.chat` | `com_atencion_chats` | `atencion/chat` · `atencion/s/chats` | no se publica por CRUD | Una conversación entre un cliente y un canal, con su código de 4 dígitos y su modo. |
| `atencion.mensaje` | `com_atencion_mensajes` | `atencion/mensaje` · `atencion/s/mensajes` | no se publica por CRUD | Un mensaje del chat, entrante o saliente, o una propuesta del bot (estado `propuesta`). Lo que lleva está en sus tablas de detalle. |
| `atencion.mensajearchivo` | `com_atencion_mensaje_archivos` | `atencion/mensajearchivo` · `atencion/s/mensajearchivos` | no se publica por CRUD | Un archivo que lleva un mensaje, por su identificador en el almacén. |
| `atencion.mensajeopcion` | `com_atencion_mensaje_opciones` | `atencion/mensajeopcion` · `atencion/s/mensajeopciones` | no se publica por CRUD | Una opción entre las que elige el cliente. |
| `atencion.mensajecobro` | `com_atencion_mensaje_cobro` | `atencion/mensajecobro` · `atencion/s/mensajecobros` | no se publica por CRUD | El cobro que lleva un mensaje; hay uno como mucho. |
| `atencion.mensajeubicacion` | `com_atencion_mensaje_ubicacion` | `atencion/mensajeubicacion` · `atencion/s/mensajeubicaciones` | no se publica por CRUD | La ubicación que comparte un mensaje; hay una como mucho. |
| `atencion.mensajecontacto` | `com_atencion_mensaje_contactos` | `atencion/mensajecontacto` · `atencion/s/mensajecontactos` | no se publica por CRUD | Un contacto que comparte un mensaje. |
| `atencion.mensajereaccion` | `com_atencion_mensaje_reaccion` | `atencion/mensajereaccion` · `atencion/s/mensajereacciones` | no se publica por CRUD | La reacción que es un mensaje: a cuál y con qué emoji. |
| `atencion.mensajeentrega` | `com_atencion_mensaje_entregas` | `atencion/mensajeentrega` · `atencion/s/mensajeentregas` | no se publica por CRUD | Un envío al canal: qué parte, en qué intento, con qué identificador y cómo va. |
| `atencion.mensajepropuesta` | `com_atencion_mensaje_propuesta` | `atencion/mensajepropuesta` · `atencion/s/mensajepropuestas` | no se publica por CRUD | De dónde salió una respuesta del bot y qué se decidió con ella. |
| `atencion.mensajetexto` | `com_atencion_mensaje_textos` | `atencion/mensajetexto` · `atencion/s/mensajetextos` | no se publica por CRUD | Un texto sacado de un mensaje: su transcripción o una traducción. |
| `atencion.mensajefuente` | `com_atencion_mensaje_fuentes` | `atencion/mensajefuente` · `atencion/s/mensajefuentes` | no se publica por CRUD | De dónde sale un dato de una propuesta: tabla y fila, o documento. |
| `atencion.entrenamiento` | `com_atencion_entrenamientos` | `atencion/entrenamiento` · `atencion/s/entrenamientos` | no se publica por CRUD | Un ejemplo de entrenamiento: una corrección o un error de redacción del bot, con su contexto. |
| `atencion.calificacion` | `com_atencion_calificaciones` | `atencion/calificacion` · `atencion/s/calificaciones` | no se publica por CRUD | La calificación que el cliente final da a un mensaje; hay una por mensaje. |

## Columnas por entidad

### `com_atencion_canales` (atencion.canal)

Tabla de canales: una fila por cuenta del negocio; (`canal`, `icuenta`) es único, de modo que una cuenta pertenece a una sola empresa.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del canal. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del canal (aislamiento por inquilino). |
| `canal` | string |  | no | — | `whatsapp` · `telegram` | Tipo de canal: `whatsapp` o `telegram`. |
| `icuenta` | varchar(120) |  | no | — | — | Identificador de la cuenta en el proveedor del canal; con `canal` es único. |
| `nombre` | varchar(160) |  | no | — | — | Nombre visible del canal. |
| `cuenta` | varchar(160) |  | sí | — | — | Número o usuario legible de la cuenta (opcional). |
| `modo` | string |  | sí | `"entrenamiento"` | `auto` · `entrenamiento` | Modo por defecto de los chats del canal: `auto` o `entrenamiento` (por defecto `entrenamiento`). |
| `bactivo` | bool |  | sí | `true` | — | Si el canal está activo (por defecto sí). |
| `jdata` | json |  | sí | — | — | Datos propios del canal en JSON. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se registró el canal. |

### `com_atencion_clientes` (atencion.cliente)

Tabla de clientes finales: una fila por cliente y canal, con su primer y último contacto.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del cliente. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del cliente. |
| `icanal` | varchar(40) |  | no | — | — | Canal por el que escribe el cliente. |
| `iexterno` | varchar(120) |  | no | — | — | Identificador del cliente en el canal (número de WhatsApp o id de Telegram). |
| `nombre` | varchar(160) |  | sí | — | — | Nombre del cliente, si el canal lo informa. |
| `username` | varchar(120) |  | sí | — | — | Nombre de usuario del cliente, si el canal lo tiene. |
| `idioma` | varchar(20) |  | sí | — | — | Idioma del cliente, si el canal lo informa. |
| `jetiquetas` | json |  | sí | — | — | Lista JSON de etiquetas asignadas al cliente. |
| `icontacto` | varchar(40) |  | sí | — | — | Contacto del CRM al que se vinculó el cliente. |
| `jdata` | json |  | sí | — | — | Datos propios del cliente en JSON. |
| `fhprimero` | datetime |  | no | — | — | Fecha y hora del primer mensaje del cliente. |
| `fhultimo` | datetime |  | no | — | — | Fecha y hora del último mensaje del cliente. |

### `com_atencion_chats` (atencion.chat)

Tabla de chats: una fila por cliente y canal, con el estado, el modo y la ventana de servicio de WhatsApp.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del chat. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del chat. |
| `icanal` | varchar(40) |  | no | — | — | Canal en el que ocurre el chat. |
| `icliente` | varchar(40) |  | no | — | — | Cliente que conversa. |
| `modo` | string |  | sí | — | `auto` · `entrenamiento` | Modo del chat: `auto` o `entrenamiento`; vacío hereda el del canal. |
| `codigo` | varchar(4) |  | no | — | — | Código de 4 dígitos que, con el id del chat, permite al cliente final calificar sin sesión. |
| `estado` | string |  | sí | `"abierto"` | `abierto` · `cerrado` | Estado del chat: `abierto` (por defecto) o `cerrado`. |
| `fhventana` | datetime |  | sí | — | — | Hasta cuándo está abierta la ventana de servicio de WhatsApp (24 h por defecto, tras el último mensaje del cliente); fuera de ella no se puede escribir. |
| `fhultimo` | datetime |  | no | — | — | Fecha y hora del último mensaje del chat. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se abrió el chat. |

### `com_atencion_mensajes` (atencion.mensaje)

Cabecera de los mensajes: chat, dirección, origen, texto, estado y horas. Todo lo demás cuelga de ella y se borra con ella.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del mensaje. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña (aislamiento por inquilino). |
| `ichat` | varchar(40) |  | no | — | — | Chat al que pertenece el mensaje. |
| `v` | int |  | no | `1` | — | Versión de la forma del mensaje. |
| `direccion` | string |  | no | — | `entrante` · `saliente` | Sentido del mensaje: `entrante` (del cliente) o `saliente`. |
| `origen` | string |  | no | — | `cliente` · `usuario` · `bot` | Quién lo originó: `cliente`, `usuario` (humano) o `bot`. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario humano que lo envió, si el origen es `usuario`. |
| `tipo` | string |  | no | `"texto"` | `texto` · `imagen` · `audio` · `video` · `documento` · `sticker` · `opciones` · `eleccion` · `cobro` · `ubicacion` · `contacto` · `reaccion` | Qué es el mensaje, según su contenido (texto, imagen, opciones, cobro…). |
| `texto` | text |  | sí | — | — | Texto del mensaje. |
| `ireply` | varchar(40) |  | sí | — | — | Mensaje al que responde, si cita otro. |
| `estado` | string |  | no | `"recibido"` | `propuesta` · `recibido` · `fallido` · `sin_confirmar` · `pendiente` · `enviado` · `entregado` · `leido` | Estado: `propuesta`, `recibido` (entrante) o el menos avanzado de sus entregas (`fallido`, `sin_confirmar`, `pendiente`, `enviado`, `entregado`, `leido`). |
| `intentos` | int |  | sí | — | — | Cuántas veces se ha intentado enviar (vacío en los entrantes). |
| `fhintento` | datetime |  | sí | — | — | Fecha y hora del último intento de envío. |
| `fhenvio` | datetime |  | sí | — | — | Hora en que el canal registró el mensaje; vacía si no llegó a salir. |
| `fhcre` | datetime |  | no | — | — | Hora en que se creó aquí. |
| `jcrudo` | json |  | sí | — | — | Lo que mandó el canal y no tiene columna: se conserva tal cual y nadie lo consulta. |

Relaciones:

- `archivos` (uno a muchos) con `atencion.mensajearchivo` por `id` → `imensaje`.
- `opciones` (uno a muchos) con `atencion.mensajeopcion` por `id` → `imensaje`.
- `cobro` (muchos a uno) con `atencion.mensajecobro` por `id` → `imensaje`.
- `ubicacion` (muchos a uno) con `atencion.mensajeubicacion` por `id` → `imensaje`.
- `contactos` (uno a muchos) con `atencion.mensajecontacto` por `id` → `imensaje`.
- `reaccion` (muchos a uno) con `atencion.mensajereaccion` por `id` → `imensaje`.
- `entregas` (uno a muchos) con `atencion.mensajeentrega` por `id` → `imensaje`.
- `propuesta` (muchos a uno) con `atencion.mensajepropuesta` por `id` → `imensaje`.
- `textos` (uno a muchos) con `atencion.mensajetexto` por `id` → `imensaje`.
- `fuentes` (uno a muchos) con `atencion.mensajefuente` por `id` → `imensaje`.

### `com_atencion_mensaje_archivos` (atencion.mensajearchivo)

Tabla de archivos de un mensaje, en su orden.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `orden` | int | PK | no | — | — | Posición en la lista, desde 1. |
| `iarchivo` | varchar(40) |  | no | — | — | Identificador del archivo en el almacén; nunca una URL. |
| `clase` | string |  | no | — | `imagen` · `audio` · `video` · `documento` · `sticker` | Clase: `imagen`, `audio`, `video`, `documento` o `sticker`. |
| `pie` | text |  | sí | — | — | Texto que acompaña al archivo. |
| `segundos` | int |  | sí | — | — | Duración en segundos (audio y video). |
| `nombre` | varchar(255) |  | sí | — | — | Nombre con el que se envió. |
| `mime` | varchar(120) |  | sí | — | — | Tipo MIME. |
| `bytes` | bigint |  | sí | — | — | Tamaño en bytes. |

### `com_atencion_mensaje_opciones` (atencion.mensajeopcion)

Tabla de opciones de un mensaje, con la que eligió el cliente.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `orden` | int | PK | no | — | — | Posición en la lista, desde 1. |
| `titulo` | varchar(200) |  | no | — | — | Lo que se lee en la opción. |
| `descripcion` | varchar(200) |  | sí | — | — | Detalle bajo el título. |
| `seccion` | varchar(80) |  | sí | — | — | Grupo al que pertenece dentro de una lista. |
| `elegida` | bool |  | no | `false` | — | Si es la que eligió el cliente. |
| `irespuesta` | varchar(40) |  | sí | — | — | Mensaje del cliente que la eligió. |
| `via` | varchar(20) |  | sí | — | — | Cómo la eligió (botón, texto…). |
| `fheleccion` | datetime |  | sí | — | — | Cuándo la eligió. |

### `com_atencion_mensaje_cobro` (atencion.mensajecobro)

Tabla de cobros: pedido, valor, quién asume la comisión y su estado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `ipedido` | varchar(60) |  | no | — | — | Pedido que se cobra. |
| `valor` | decimal |  | no | — | — | Valor que paga el cliente. |
| `moneda` | varchar(3) |  | no | — | — | Moneda (ISO 4217). |
| `asume` | string |  | no | — | `empresa` · `cliente` | Quién asume la comisión: `empresa` o `cliente`. |
| `estado` | string |  | no | `"pendiente"` | `pendiente` · `pagado` · `rechazado` · `vencido` · `anulado` | Estado del cobro. |
| `enlace` | varchar(500) |  | sí | — | — | Enlace de pago, cuando ya se creó. |

### `com_atencion_mensaje_ubicacion` (atencion.mensajeubicacion)

Tabla de ubicaciones compartidas.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `lat` | float |  | no | — | — | Latitud. |
| `lng` | float |  | no | — | — | Longitud. |
| `nombre` | varchar(200) |  | sí | — | — | Nombre del lugar. |
| `direccion` | varchar(300) |  | sí | — | — | Dirección del lugar. |

### `com_atencion_mensaje_contactos` (atencion.mensajecontacto)

Tabla de contactos compartidos, en su orden.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `orden` | int | PK | no | — | — | Posición en la lista, desde 1. |
| `nombre` | varchar(160) |  | no | — | — | Nombre del contacto. |
| `telefono` | varchar(40) |  | no | — | — | Teléfono del contacto. |

### `com_atencion_mensaje_reaccion` (atencion.mensajereaccion)

Tabla de reacciones: una fila por mensaje que reacciona a otro.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `idestino` | varchar(40) |  | no | — | — | Mensaje al que se reacciona. |
| `emoji` | varchar(40) |  | no | — | — | Emoji de la reacción. |

### `com_atencion_mensaje_entregas` (atencion.mensajeentrega)

Tabla de entregas: una fila por envío; el estado del mensaje es el del menos avanzado.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `orden` | int | PK | no | — | — | Qué parte del mensaje es, desde 1 (un mensaje puede salir en varios envíos). |
| `intento` | int | PK | no | — | — | En qué intento se mandó, desde 1. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña (aislamiento por inquilino). |
| `iexterno` | varchar(200) |  | sí | — | — | Identificador en el canal (wamid o message_id). |
| `estado` | string |  | no | — | `propuesta` · `recibido` · `fallido` · `sin_confirmar` · `pendiente` · `enviado` · `entregado` · `leido` | Estado de este envío. |
| `motivo` | varchar(30) |  | sí | — | `rechazado` · `ventana_cerrada` · `destinatario_invalido` · `conexion` · `interrumpido` | Por qué no salió. |
| `error` | text |  | sí | — | — | Detalle del error. |
| `fhenviado` | datetime |  | sí | — | — | Hora del canal en que salió. |
| `fhentregado` | datetime |  | sí | — | — | Hora del canal en que llegó. |
| `fhleido` | datetime |  | sí | — | — | Hora del canal en que se leyó. |

### `com_atencion_mensaje_propuesta` (atencion.mensajepropuesta)

Tabla de propuestas: motivo, modelo, tiempo y desenlace.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `motivo` | text |  | sí | — | — | Por qué se propone. |
| `modelo` | varchar(120) |  | sí | — | — | Modelo que la redactó. |
| `ms` | int |  | sí | — | — | Cuánto tardó, en milisegundos. |
| `desenlace` | string |  | no | `"pendiente"` | `pendiente` · `enviado` · `corregido` · `reportado` · `descartado` | Qué pasó con ella: `pendiente`, `enviado`, `corregido`, `reportado` o `descartado`. |
| `iusuario` | varchar(120) |  | sí | — | — | Quién la usó o la descartó. |
| `ienviado` | varchar(40) |  | sí | — | — | Mensaje que se envió a partir de ella. |
| `fhresuelto` | datetime |  | sí | — | — | Cuándo se resolvió. |

### `com_atencion_mensaje_textos` (atencion.mensajetexto)

Tabla de textos derivados; cada fila es también su sitio en la cola de trabajo.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(100) | PK | no | — | — | Identificador: el mensaje y la clase. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña (aislamiento por inquilino). |
| `ichat` | varchar(60) |  | no | — | — | Chat del mensaje. |
| `imensaje` | varchar(60) |  | no | — | — | Mensaje al que pertenece; se borra con él. |
| `clase` | varchar(20) |  | no | — | `transcripcion` · `traduccion` | Clase: `transcripcion` o `traduccion`. |
| `idioma` | varchar(40) |  | sí | — | — | Idioma del texto. |
| `texto` | text |  | sí | — | — | El texto. |
| `motor` | varchar(160) |  | sí | — | — | Quién lo sacó. |
| `estado` | varchar(20) |  | no | `"pendiente"` | — | Estado del trabajo que lo produce. |
| `error` | text |  | sí | — | — | Detalle del último fallo. |
| `ms` | int |  | sí | `0` | — | Cuánto tardó, en milisegundos. |
| `intentos` | int |  | sí | `0` | — | Cuántas veces se ha intentado. |
| `proximo` | datetime |  | sí | — | — | Cuándo se vuelve a intentar; vacío si ya no toca. |
| `fhcre` | datetime |  | no | — | — | Cuándo se creó. |
| `fhact` | datetime |  | no | — | — | Último cambio. |

### `com_atencion_mensaje_fuentes` (atencion.mensajefuente)

Tabla de fuentes de una propuesta, en su orden.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `imensaje` | varchar(40) | PK | no | — | — | Mensaje al que pertenece; se borra con él. |
| `orden` | int | PK | no | — | — | Posición en la lista, desde 1. |
| `dato` | varchar(300) |  | no | — | — | Dato que respalda. |
| `origen` | varchar(80) |  | no | — | — | Tabla o documento del que sale. |
| `iorigen` | varchar(200) |  | sí | — | — | Fila o parte del documento. |

### `com_atencion_entrenamientos` (atencion.entrenamiento)

Tabla de entrenamientos: ejemplos guardados al resolver propuestas, para mejorar el contrato del bot.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del entrenamiento. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del ejemplo. |
| `ichat` | varchar(40) |  | no | — | — | Chat del que salió el ejemplo. |
| `iborrador` | varchar(40) |  | no | — | — | Propuesta (mensaje) que originó el ejemplo. |
| `clase` | string |  | no | — | `correccion` · `error_redaccion` | Clase: `correccion` (se envió el texto corregido) o `error_redaccion` (se reportó el error). |
| `propuesto` | text |  | sí | — | — | Texto que había propuesto el bot. |
| `corregido` | text |  | sí | — | — | Texto corregido por el humano (en las correcciones). |
| `motivo` | text |  | sí | — | — | Motivo de la corrección o del error reportado. |
| `jcontexto` | json |  | sí | — | — | Contexto de la conversación en JSON al momento de resolver. |
| `iusuario` | varchar(120) |  | no | — | — | Usuario que corrigió o reportó. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora del ejemplo. |

### `com_atencion_calificaciones` (atencion.calificacion)

Tabla de calificaciones: una fila por mensaje calificado (la nueva reemplaza a la previa).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador de la calificación. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña de la calificación. |
| `ichat` | varchar(40) |  | no | — | — | Chat del mensaje calificado. |
| `imensaje` | varchar(40) |  | no | — | — | Mensaje calificado. |
| `valor` | int |  | no | — | — | Nota de 1 a 5. |
| `jmotivos` | json |  | sí | — | — | Lista JSON de motivos de la nota. |
| `comentario` | text |  | sí | — | — | Comentario libre del cliente. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora de la calificación. |

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/atencion/s/capacidades` | `capacidades` | sesión | Devuelve lo que admite cada canal y sus topes: largo del texto, archivos por clase, opciones y lo demás. |
| GET | `/atencion/s/chats` | `chats` | sesión | Lista los chats de la empresa activa, el más reciente primero (`limite` opcional). |
| GET | `/atencion/s/mensajes` | `mensajes` | sesión | Lista la conversación de un chat (`ichat`) en orden cronológico (la hora del canal y, a igualdad, el id), con `limite` y `antes` (id de un mensaje) para paginar. No trae propuestas. |
| POST | `/atencion/s/enviar` | `enviar` | sesión | Un humano envía un mensaje: texto, archivos, opciones, cobro, ubicación, contactos o reacción, si caben en el canal y la ventana de 24 h de WhatsApp está abierta. |
| GET | `/atencion/s/chats/ventanas` | `ventanas` | sesión | Hasta cuándo se le puede contestar a cada chat (`ichats` separados por comas): `fhcliente`, `fhvence` y `vencida`. La ventana son 24 h desde lo último que escribió el cliente. |
| POST | `/atencion/s/mensajes/reintentar` | `reintentar` | sesión | Vuelve a mandar un mensaje `fallido` o `sin_confirmar` sin crear otro: suma `intentos` y actualiza `fhintento`. Dos reintentos a la vez producen un solo envío; si no puede salir, responde el motivo. |
| GET | `/atencion/s/propuestas` | `propuestas` | sesión | Lista las propuestas del bot que esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`). Cada una es un mensaje con estado `propuesta`. |
| POST | `/atencion/s/propuestas/resolver` | `resolver` | sesión | Resuelve una propuesta: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`. |
| POST | `/atencion/s/modo` | `modo` | sesión | Cambia el modo `auto` o `entrenamiento` de un chat o de un canal; en un chat, `null` hereda el del canal. Devuelve cuántos registros actualizó. |
| GET | `/atencion/s/entrenamientos` | `entrenamientos` | sesión | Lista las correcciones y errores reportados, para mejorar el contrato del bot (`limite` opcional). |
| GET | `/atencion/calificacion` | `calificacion` | pública | Ruta pública para el cliente final: dado el `ichat` y el `codigo`, devuelve los mensajes calificables y el plazo para calificar. |
| POST | `/atencion/s/calificar` | `calificar` | pública | Ruta pública: el cliente califica un mensaje (1 a 5, con motivos) dentro del plazo; una calificación por mensaje, la nueva reemplaza a la previa. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `plazoCalificacionDias` | número | — |
| `ventanaHoras` | número | — |
| `maxIntentosCodigo` | número | — |
| `canales` | lista | — |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `atencion.canal` | no | no | ninguna | — |
| `atencion.cliente` | no | no | ninguna | — |
| `atencion.chat` | no | no | ninguna | — |
| `atencion.mensaje` | no | no | ninguna | — |
| `atencion.mensajearchivo` | no | no | ninguna | — |
| `atencion.mensajeopcion` | no | no | ninguna | — |
| `atencion.mensajecobro` | no | no | ninguna | — |
| `atencion.mensajeubicacion` | no | no | ninguna | — |
| `atencion.mensajecontacto` | no | no | ninguna | — |
| `atencion.mensajereaccion` | no | no | ninguna | — |
| `atencion.mensajeentrega` | no | no | ninguna | — |
| `atencion.mensajepropuesta` | no | no | ninguna | — |
| `atencion.mensajetexto` | no | no | ninguna | — |
| `atencion.mensajefuente` | no | no | ninguna | — |
| `atencion.entrenamiento` | no | no | ninguna | — |
| `atencion.calificacion` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 2: `GET /atencion/calificacion`, `POST /atencion/s/calificar` | ninguna sesión |
| sesión | 10: `GET /atencion/s/capacidades`, `GET /atencion/s/chats`, `GET /atencion/s/mensajes`, `POST /atencion/s/enviar`, `GET /atencion/s/chats/ventanas`, `POST /atencion/s/mensajes/reintentar`, … | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/com-atencion-01.json","alt":"Diagrama er 1 de com-atencion","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":2895}
```

Versión estática: [SVG](../999-Adjuntos/er/com-atencion.svg) · [PNG](../999-Adjuntos/er/com-atencion.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/com-atencion-02.json","alt":"Diagrama component-diagram 2 de com-atencion","atributos":"diagram-style=paradigm","ancho":960,"alto":239}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### capacidades · `GET /atencion/s/capacidades`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-03.json","alt":"Diagrama flowchart 3 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":580}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-04.json","alt":"Diagrama sequence 4 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":683}
```

---

### chats · `GET /atencion/s/chats`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-05.json","alt":"Diagrama flowchart 5 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":531}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-06.json","alt":"Diagrama sequence 6 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":683}
```

---

### mensajes · `GET /atencion/s/mensajes`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-07.json","alt":"Diagrama flowchart 7 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-08.json","alt":"Diagrama sequence 8 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":683}
```

---

### enviar · `POST /atencion/s/enviar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-09.json","alt":"Diagrama flowchart 9 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":713}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-10.json","alt":"Diagrama sequence 10 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":749}
```

---

### ventanas · `GET /atencion/s/chats/ventanas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-11.json","alt":"Diagrama flowchart 11 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":573}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-12.json","alt":"Diagrama sequence 12 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":683}
```

---

### reintentar · `POST /atencion/s/mensajes/reintentar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-13.json","alt":"Diagrama flowchart 13 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":668}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-14.json","alt":"Diagrama sequence 14 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":749}
```

---

### propuestas · `GET /atencion/s/propuestas`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-15.json","alt":"Diagrama flowchart 15 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":580}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-16.json","alt":"Diagrama sequence 16 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":683}
```

---

### resolver · `POST /atencion/s/propuestas/resolver`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-17.json","alt":"Diagrama flowchart 17 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":668}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-18.json","alt":"Diagrama sequence 18 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":749}
```

---

### modo · `POST /atencion/s/modo`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-19.json","alt":"Diagrama flowchart 19 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":723}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-20.json","alt":"Diagrama sequence 20 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":749}
```

---

### entrenamientos · `GET /atencion/s/entrenamientos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-21.json","alt":"Diagrama flowchart 21 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":504}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-22.json","alt":"Diagrama sequence 22 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":683}
```

---

### calificacion · `GET /atencion/calificacion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-23.json","alt":"Diagrama flowchart 23 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":429}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-24.json","alt":"Diagrama sequence 24 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":782}
```

---

### calificar · `POST /atencion/s/calificar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/com-atencion-25.json","alt":"Diagrama flowchart 25 de com-atencion","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":588}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/com-atencion-26.json","alt":"Diagrama sequence 26 de com-atencion","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":674}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { atencionServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const atencion = createServer(atencionServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [atencion] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { atencionPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const atencion = createClient(atencionPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Modelo

`com_atencion_canales` (cuenta del negocio, única por canal+cuenta → una empresa), `com_atencion_clientes` (todo lo mapeable del
cliente final), `com_atencion_chats` (id + código de 4 dígitos, modo, ventana de 24 h), `com_atencion_mensajes` (la
cabecera: origen cliente/usuario/bot, texto, cita, estado y hora) con una tabla `com_atencion_mensaje_*` por cada cosa que puede
llevar (archivos, opciones, cobro, ubicación, contactos, reacción, envíos, propuesta, textos y fuentes), `com_atencion_entrenamientos` y
`com_atencion_calificaciones`. Referencias abiertas, sin FK; ids de texto ordenables por llegada.

### Reglas

- **Aislamiento**: toda fila lleva `iempresa` y todo verbo la recibe; lo de otra empresa es 404. En HTTP la empresa y el
  usuario salen de `services.contexto` (el consumidor, p. ej. el CRM).
- **Un solo contrato**: `ZMensaje` y sus partes definen el mensaje para el front, el API y el agente; un campo desconocido es un
  fallo. Lo que no cabe en el canal se dice antes de enviar, con su ruta y su motivo. WhatsApp no deja escribir fuera de las 24 h.
- **Propuesta = mensaje**: lo que propone el bot es un mensaje con estado `propuesta`; no aparece en la conversación, en la
  calificación ni en la limpieza, y al aprobarlo se envía exactamente lo que se vio.
- **Varios envíos**: un mensaje puede salir en varias partes; su estado es el de la menos avanzada, y reintentar manda solo las que faltan.
- **Orden**: por la hora del canal y, a igualdad, por id.
- **Borrado**: el mensaje se va con todo lo que cuelga de él, también si lo borra un SQL directo.
- **Modo**: `auto` (el bot responde solo) o `entrenamiento` (el bot propone; el humano envía, corrige, reporta error de
  redacción con contexto o descarta). Las correcciones y reportes quedan como ejemplos de entrenamiento.
- **Calificación**: enlace con id de chat + código de 4 dígitos (tiempo constante, bloqueo por intentos), por mensaje
  saliente, 1 a 5 con motivos, dentro de `plazoCalificacionDias` (10).
- Entrantes idempotentes por id externo (wamid, message_id).
- **Mensajes que no salieron**: un rechazo queda `fallido` y un corte de conexión, `sin_confirmar` (pudo haber llegado).
  Reintentar reusa el mismo mensaje, y dos personas a la vez producen un solo envío.
- **Limpieza**: un `fallido` se queda mientras se pueda reintentar. A las 24 h de lo último que escribió el cliente se borra,
  solo si el registro real del canal confirma que no salió; si salió se corrige y, sin prueba, se queda.

### Servidor y seed

`crearAtencion({ db, cfg, services })` con los verbos de la skill. `seed()` crea las tablas en cualquier motor
(SQLite, PostgreSQL, PGlite, D1…) y vincula los canales de `cfg.canales`; repetirlo no duplica nada.

### Lo que pone la app

El plugin guarda y ordena la conversación; lo que depende de cómo trabaja cada negocio lo pone la app que lo consume. Por ejemplo, un CRM puede:

- llamar «Manual» al modo `entrenamiento` y apagarlo solo tras un rato sin actividad del equipo;
- dejar que el bot proponga solo si alguien del equipo tiene el chat abierto;
- guardar el borrador de cada agente y avisar «X está escribiendo…» por WebSocket;
- transcribir las notas de voz antes de enviarlas, porque el audio caduca y el texto no.

Esas reglas viven en el API de la app, no aquí.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `140-Atencion`.

## Código

La carpeta del plugin es `src/03-plugins/03-comunicacion/com-atencion/`:

- `client.ts`
- `contrato/`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
