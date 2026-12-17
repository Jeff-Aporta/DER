---
title: Atención omnicanal
tags: [plugin, com-attention, der]
aliases: [com-attention, atencion, 140-Atencion]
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

El plugin vive en `src/03-plugins/03-communication/com-attention/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { attentionPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `atencion.canal` | `com_atencion_canales` | `atencion/canal` · `atencion/s/canales` | no se publica por CRUD | Un número o bot del negocio que atiende (WhatsApp o Telegram); la cuenta pertenece a una sola empresa. |
| `atencion.cliente` | `com_atencion_clientes` | `atencion/cliente` · `atencion/s/clientes` | no se publica por CRUD | Un cliente final que escribe por un canal, identificado por su id externo en ese canal. |
| `atencion.chat` | `com_atencion_chats` | `atencion/chat` · `atencion/s/chats` | no se publica por CRUD | Una conversación entre un cliente y un canal, con su código de 4 dígitos y su modo. |
| `atencion.mensaje` | `com_atencion_mensajes` | `atencion/mensaje` · `atencion/s/mensajes` | no se publica por CRUD | Un mensaje del chat, entrante o saliente, de cualquiera de los tipos que admite el canal. |
| `atencion.borrador` | `com_atencion_borradores` | `atencion/borrador` · `atencion/s/borradores` | no se publica por CRUD | Una respuesta propuesta por el bot que espera decisión humana (modo entrenamiento). |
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
| `fhventana` | datetime |  | sí | — | — | Hasta cuándo está abierta la ventana de servicio de WhatsApp (24 h por defecto, tras el último mensaje del cliente); fuera de ella solo se envían plantillas. |
| `fhultimo` | datetime |  | no | — | — | Fecha y hora del último mensaje del chat. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que se abrió el chat. |

### `com_atencion_mensajes` (atencion.mensaje)

Tabla de mensajes: la conversación completa, con su dirección, origen, tipo y contenido.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del mensaje. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del mensaje. |
| `ichat` | varchar(40) |  | no | — | — | Chat al que pertenece el mensaje. |
| `direccion` | string |  | no | — | `entrante` · `saliente` | Sentido del mensaje: `entrante` (del cliente) o `saliente`. |
| `origen` | string |  | no | — | `cliente` · `usuario` · `bot` | Quién lo originó: `cliente`, `usuario` (humano) o `bot`. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario humano que lo envió, si el origen es `usuario`. |
| `tipo` | string |  | sí | `"texto"` | `texto` · `imagen` · `audio` · `video` · `documento` · `reaccion` · `botones` · `opciones` · `lista` · `encuesta` · `ubicacion` · `contacto` · `plantilla` · `sticker` | Tipo de mensaje (texto, imagen, audio, plantilla, botones y otros que admite el canal); por defecto texto. |
| `texto` | text |  | sí | — | — | Texto del mensaje. |
| `jcontenido` | json |  | sí | — | — | Contenido propio del tipo en JSON (media, botones, ubicación y similares). |
| `ireply` | varchar(40) |  | sí | — | — | Mensaje al que responde, si cita otro. |
| `iexterno` | varchar(200) |  | sí | — | — | Identificador del mensaje en el canal (wamid o message_id); da idempotencia a los entrantes. |
| `estado` | varchar(20) |  | sí | `"recibido"` | — | Estado de entrega del mensaje (por defecto `recibido`). |
| `error` | text |  | sí | — | — | Detalle del error si la entrega falló. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora del mensaje. |

### `com_atencion_borradores` (atencion.borrador)

Tabla de borradores: lo que el bot propuso y cómo se resolvió (enviado, corregido, reportado o descartado).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del borrador. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del borrador. |
| `ichat` | varchar(40) |  | no | — | — | Chat al que iría la respuesta. |
| `tipo` | string |  | sí | `"texto"` | `texto` · `imagen` · `audio` · `video` · `documento` · `reaccion` · `botones` · `opciones` · `lista` · `encuesta` · `ubicacion` · `contacto` · `plantilla` · `sticker` | Tipo de mensaje propuesto; por defecto texto. |
| `texto` | text |  | sí | — | — | Texto propuesto por el bot. |
| `jcontenido` | json |  | sí | — | — | Contenido propio del tipo en JSON. |
| `estado` | string |  | sí | `"pendiente"` | `pendiente` · `enviado` · `corregido` · `reportado` · `descartado` | Estado: `pendiente` (por defecto), `enviado`, `corregido`, `reportado` o `descartado`. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario que resolvió el borrador. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora en que el bot propuso el borrador. |
| `fhresuelto` | datetime |  | sí | — | — | Fecha y hora en que se resolvió. |

### `com_atencion_entrenamientos` (atencion.entrenamiento)

Tabla de entrenamientos: ejemplos guardados al resolver borradores, para mejorar el contrato del bot.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Identificador del entrenamiento. |
| `iempresa` | varchar(40) |  | no | — | — | Empresa dueña del ejemplo. |
| `ichat` | varchar(40) |  | no | — | — | Chat del que salió el ejemplo. |
| `iborrador` | varchar(40) |  | no | — | — | Borrador que originó el ejemplo. |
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
| GET | `/atencion/s/capacidades` | `capacidades` | sesión | Devuelve la matriz canal por tipo de mensaje: qué tipos admite cada canal. |
| GET | `/atencion/s/chats` | `chats` | sesión | Lista los chats de la empresa activa, el más reciente primero (`limite` opcional). |
| GET | `/atencion/s/mensajes` | `mensajes` | sesión | Lista la conversación de un chat (`ichat`) en orden cronológico, con `limite` y `antes` para paginar. |
| POST | `/atencion/s/enviar` | `enviar` | sesión | Un humano envía un mensaje de cualquier tipo que el canal permita; en WhatsApp, con la ventana de 24 h cerrada solo se admite una plantilla. |
| GET | `/atencion/s/borradores` | `borradores` | sesión | Lista los borradores que el bot propuso y esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`). |
| POST | `/atencion/s/borradores/resolver` | `resolver` | sesión | Resuelve un borrador: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`. |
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
| `atencion.borrador` | no | no | ninguna | — |
| `atencion.entrenamiento` | no | no | ninguna | — |
| `atencion.calificacion` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 2: `GET /atencion/calificacion`, `POST /atencion/s/calificar` | ninguna sesión |
| sesión | 8: `GET /atencion/s/capacidades`, `GET /atencion/s/chats`, `GET /atencion/s/mensajes`, `POST /atencion/s/enviar`, `GET /atencion/s/borradores`, `POST /atencion/s/borradores/resolver`, … | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "atencion.canal",
        "name": "atencion/canal",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del canal."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del canal (aislamiento por inquilino)."
          },
          {
            "name": "canal",
            "type": "varchar",
            "description": "Tipo de canal: `whatsapp` o `telegram`."
          },
          {
            "name": "icuenta",
            "type": "varchar(120)",
            "description": "Identificador de la cuenta en el proveedor del canal; con `canal` es único."
          },
          {
            "name": "nombre",
            "type": "varchar(160)",
            "description": "Nombre visible del canal."
          },
          {
            "name": "cuenta",
            "type": "varchar(160)",
            "description": "Número o usuario legible de la cuenta (opcional)."
          },
          {
            "name": "modo",
            "type": "varchar",
            "description": "Modo por defecto de los chats del canal: `auto` o `entrenamiento` (por defecto `entrenamiento`)."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Si el canal está activo (por defecto sí)."
          },
          {
            "name": "jdata",
            "type": "json",
            "description": "Datos propios del canal en JSON."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se registró el canal."
          }
        ],
        "description": "Tabla de canales: una fila por cuenta del negocio; (`canal`, `icuenta`) es único, de modo que una cuenta pertenece a una sola empresa.",
        "group": "g_atencion-omnicanal_comunicacion"
      },
      {
        "id": "atencion.cliente",
        "name": "atencion/cliente",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del cliente."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del cliente."
          },
          {
            "name": "icanal",
            "type": "varchar(40)",
            "description": "Canal por el que escribe el cliente."
          },
          {
            "name": "iexterno",
            "type": "varchar(120)",
            "description": "Identificador del cliente en el canal (número de WhatsApp o id de Telegram)."
          },
          {
            "name": "nombre",
            "type": "varchar(160)",
            "description": "Nombre del cliente, si el canal lo informa."
          },
          {
            "name": "username",
            "type": "varchar(120)",
            "description": "Nombre de usuario del cliente, si el canal lo tiene."
          },
          {
            "name": "idioma",
            "type": "varchar(20)",
            "description": "Idioma del cliente, si el canal lo informa."
          },
          {
            "name": "jetiquetas",
            "type": "json",
            "description": "Lista JSON de etiquetas asignadas al cliente."
          },
          {
            "name": "icontacto",
            "type": "varchar(40)",
            "description": "Contacto del CRM al que se vinculó el cliente."
          },
          {
            "name": "jdata",
            "type": "json",
            "description": "Datos propios del cliente en JSON."
          },
          {
            "name": "fhprimero",
            "type": "datetime",
            "description": "Fecha y hora del primer mensaje del cliente."
          },
          {
            "name": "fhultimo",
            "type": "datetime",
            "description": "Fecha y hora del último mensaje del cliente."
          }
        ],
        "description": "Tabla de clientes finales: una fila por cliente y canal, con su primer y último contacto.",
        "group": "g_atencion-omnicanal_comunicacion"
      },
      {
        "id": "atencion.chat",
        "name": "atencion/chat",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del chat."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del chat."
          },
          {
            "name": "icanal",
            "type": "varchar(40)",
            "description": "Canal en el que ocurre el chat."
          },
          {
            "name": "icliente",
            "type": "varchar(40)",
            "description": "Cliente que conversa."
          },
          {
            "name": "modo",
            "type": "varchar",
            "description": "Modo del chat: `auto` o `entrenamiento`; vacío hereda el del canal."
          },
          {
            "name": "codigo",
            "type": "varchar(4)",
            "description": "Código de 4 dígitos que, con el id del chat, permite al cliente final calificar sin sesión."
          },
          {
            "name": "estado",
            "type": "varchar",
            "description": "Estado del chat: `abierto` (por defecto) o `cerrado`."
          },
          {
            "name": "fhventana",
            "type": "datetime",
            "description": "Hasta cuándo está abierta la ventana de servicio de WhatsApp (24 h por defecto, tras el último mensaje del cliente); fuera de ella solo se envían plantillas."
          },
          {
            "name": "fhultimo",
            "type": "datetime",
            "description": "Fecha y hora del último mensaje del chat."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que se abrió el chat."
          }
        ],
        "description": "Tabla de chats: una fila por cliente y canal, con el estado, el modo y la ventana de servicio de WhatsApp.",
        "group": "g_atencion-omnicanal_comunicacion"
      },
      {
        "id": "atencion.mensaje",
        "name": "atencion/mensaje",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del mensaje."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del mensaje."
          },
          {
            "name": "ichat",
            "type": "varchar(40)",
            "description": "Chat al que pertenece el mensaje."
          },
          {
            "name": "direccion",
            "type": "varchar",
            "description": "Sentido del mensaje: `entrante` (del cliente) o `saliente`."
          },
          {
            "name": "origen",
            "type": "varchar",
            "description": "Quién lo originó: `cliente`, `usuario` (humano) o `bot`."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario humano que lo envió, si el origen es `usuario`."
          },
          {
            "name": "tipo",
            "type": "varchar",
            "description": "Tipo de mensaje (texto, imagen, audio, plantilla, botones y otros que admite el canal); por defecto texto."
          },
          {
            "name": "texto",
            "type": "text",
            "description": "Texto del mensaje."
          },
          {
            "name": "jcontenido",
            "type": "json",
            "description": "Contenido propio del tipo en JSON (media, botones, ubicación y similares)."
          },
          {
            "name": "ireply",
            "type": "varchar(40)",
            "description": "Mensaje al que responde, si cita otro."
          },
          {
            "name": "iexterno",
            "type": "varchar(200)",
            "description": "Identificador del mensaje en el canal (wamid o message_id); da idempotencia a los entrantes."
          },
          {
            "name": "estado",
            "type": "varchar(20)",
            "description": "Estado de entrega del mensaje (por defecto `recibido`)."
          },
          {
            "name": "error",
            "type": "text",
            "description": "Detalle del error si la entrega falló."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora del mensaje."
          }
        ],
        "description": "Tabla de mensajes: la conversación completa, con su dirección, origen, tipo y contenido.",
        "group": "g_atencion-omnicanal_comunicacion"
      },
      {
        "id": "atencion.borrador",
        "name": "atencion/borrador",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del borrador."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del borrador."
          },
          {
            "name": "ichat",
            "type": "varchar(40)",
            "description": "Chat al que iría la respuesta."
          },
          {
            "name": "tipo",
            "type": "varchar",
            "description": "Tipo de mensaje propuesto; por defecto texto."
          },
          {
            "name": "texto",
            "type": "text",
            "description": "Texto propuesto por el bot."
          },
          {
            "name": "jcontenido",
            "type": "json",
            "description": "Contenido propio del tipo en JSON."
          },
          {
            "name": "estado",
            "type": "varchar",
            "description": "Estado: `pendiente` (por defecto), `enviado`, `corregido`, `reportado` o `descartado`."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario que resolvió el borrador."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora en que el bot propuso el borrador."
          },
          {
            "name": "fhresuelto",
            "type": "datetime",
            "description": "Fecha y hora en que se resolvió."
          }
        ],
        "description": "Tabla de borradores: lo que el bot propuso y cómo se resolvió (enviado, corregido, reportado o descartado).",
        "group": "g_atencion-omnicanal_comunicacion"
      },
      {
        "id": "atencion.entrenamiento",
        "name": "atencion/entrenamiento",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del entrenamiento."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del ejemplo."
          },
          {
            "name": "ichat",
            "type": "varchar(40)",
            "description": "Chat del que salió el ejemplo."
          },
          {
            "name": "iborrador",
            "type": "varchar(40)",
            "description": "Borrador que originó el ejemplo."
          },
          {
            "name": "clase",
            "type": "varchar",
            "description": "Clase: `correccion` (se envió el texto corregido) o `error_redaccion` (se reportó el error)."
          },
          {
            "name": "propuesto",
            "type": "text",
            "description": "Texto que había propuesto el bot."
          },
          {
            "name": "corregido",
            "type": "text",
            "description": "Texto corregido por el humano (en las correcciones)."
          },
          {
            "name": "motivo",
            "type": "text",
            "description": "Motivo de la corrección o del error reportado."
          },
          {
            "name": "jcontexto",
            "type": "json",
            "description": "Contexto de la conversación en JSON al momento de resolver."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario que corrigió o reportó."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora del ejemplo."
          }
        ],
        "description": "Tabla de entrenamientos: ejemplos guardados al resolver borradores, para mejorar el contrato del bot.",
        "group": "g_atencion-omnicanal_comunicacion"
      },
      {
        "id": "atencion.calificacion",
        "name": "atencion/calificacion",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador de la calificación."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña de la calificación."
          },
          {
            "name": "ichat",
            "type": "varchar(40)",
            "description": "Chat del mensaje calificado."
          },
          {
            "name": "imensaje",
            "type": "varchar(40)",
            "description": "Mensaje calificado."
          },
          {
            "name": "valor",
            "type": "int",
            "description": "Nota de 1 a 5."
          },
          {
            "name": "jmotivos",
            "type": "json",
            "description": "Lista JSON de motivos de la nota."
          },
          {
            "name": "comentario",
            "type": "text",
            "description": "Comentario libre del cliente."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de la calificación."
          }
        ],
        "description": "Tabla de calificaciones: una fila por mensaje calificado (la nueva reemplaza a la previa).",
        "group": "g_atencion-omnicanal_comunicacion"
      }
    ],
    "relations": [],
    "title": "Atención omnicanal · DER",
    "groups": [
      {
        "id": "g_atencion-omnicanal",
        "name": "Atención omnicanal · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_atencion-omnicanal_comunicacion",
        "name": "comunicación",
        "hue": 190,
        "parent": "g_atencion-omnicanal",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_atencion-omnicanal_comunicacion_conversacion",
        "name": "Conversación",
        "hue": 190,
        "parent": "g_atencion-omnicanal_comunicacion",
        "description": "Canales, clientes, chats y mensajes que componen la atención."
      },
      {
        "id": "g_atencion-omnicanal_comunicacion_entrenamiento",
        "name": "Entrenamiento",
        "hue": 190,
        "parent": "g_atencion-omnicanal_comunicacion",
        "description": "Borradores del bot y ejemplos de corrección con los que se mejora su contrato."
      },
      {
        "id": "g_atencion-omnicanal_comunicacion_calificacion",
        "name": "Calificación",
        "hue": 190,
        "parent": "g_atencion-omnicanal_comunicacion",
        "description": "Calificación del servicio que da el cliente final a cada mensaje."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/com-attention.svg) · [PNG](../999-Adjuntos/er/com-attention.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Atención omnicanal · Componentes",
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
        "name": "Atención omnicanal",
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
          "GET /atencion/s/capacidades",
          "GET /atencion/s/chats",
          "GET /atencion/s/mensajes",
          "POST /atencion/s/enviar",
          "GET /atencion/s/borradores",
          "POST /atencion/s/borradores/resolver",
          "POST /atencion/s/modo",
          "GET /atencion/s/entrenamientos",
          "GET /atencion/calificacion",
          "POST /atencion/s/calificar"
        ],
        "itemDescriptions": {
          "GET /atencion/s/capacidades": "Devuelve la matriz canal por tipo de mensaje: qué tipos admite cada canal.",
          "GET /atencion/s/chats": "Lista los chats de la empresa activa, el más reciente primero (`limite` opcional).",
          "GET /atencion/s/mensajes": "Lista la conversación de un chat (`ichat`) en orden cronológico, con `limite` y `antes` para paginar.",
          "POST /atencion/s/enviar": "Un humano envía un mensaje de cualquier tipo que el canal permita; en WhatsApp, con la ventana de 24 h cerrada solo se admite una plantilla.",
          "GET /atencion/s/borradores": "Lista los borradores que el bot propuso y esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`).",
          "POST /atencion/s/borradores/resolver": "Resuelve un borrador: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`.",
          "POST /atencion/s/modo": "Cambia el modo `auto` o `entrenamiento` de un chat o de un canal; en un chat, `null` hereda el del canal. Devuelve cuántos registros actualizó.",
          "GET /atencion/s/entrenamientos": "Lista las correcciones y errores reportados, para mejorar el contrato del bot (`limite` opcional).",
          "GET /atencion/calificacion": "Ruta pública para el cliente final: dado el `ichat` y el `codigo`, devuelve los mensajes calificables y el plazo para calificar.",
          "POST /atencion/s/calificar": "Ruta pública: el cliente califica un mensaje (1 a 5, con motivos) dentro del plazo; una calificación por mensaje, la nueva reemplaza a la previa."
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

### capacidades · `GET /atencion/s/capacidades`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "capacidades (GET /atencion/s/capacidades)",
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
                "capacidades()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /atencion/s/capacidades"
              ]
            },
            "description": "Devuelve la matriz canal por tipo de mensaje: qué tipos admite cada canal."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta capacidades()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "capacidades()"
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
        "label": "HTTP GET /atencion/s/capacidades"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /atencion/s/capacidades"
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
    "title": "capacidades (GET /atencion/s/capacidades)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /atencion/s/capacidades",
        "kind": "sync",
        "description": "Devuelve la matriz canal por tipo de mensaje: qué tipos admite cada canal."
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
        "label": "Ejecuta capacidades()",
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

### chats · `GET /atencion/s/chats`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "chats (GET /atencion/s/chats)",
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
                "chats()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /atencion/s/chats"
              ]
            },
            "description": "Lista los chats de la empresa activa, el más reciente primero (`limite` opcional)."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta chats()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "chats()"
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
        "label": "HTTP GET /atencion/s/chats"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /atencion/s/chats"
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
    "title": "chats (GET /atencion/s/chats)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /atencion/s/chats",
        "kind": "sync",
        "description": "Lista los chats de la empresa activa, el más reciente primero (`limite` opcional)."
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
        "label": "Ejecuta chats()",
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

### mensajes · `GET /atencion/s/mensajes`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "mensajes (GET /atencion/s/mensajes)",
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
                "mensajes()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /atencion/s/mensajes"
              ]
            },
            "description": "Lista la conversación de un chat (`ichat`) en orden cronológico, con `limite` y `antes` para paginar."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta mensajes()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "mensajes()"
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
        "label": "HTTP GET /atencion/s/mensajes"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /atencion/s/mensajes"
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
    "title": "mensajes (GET /atencion/s/mensajes)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /atencion/s/mensajes",
        "kind": "sync",
        "description": "Lista la conversación de un chat (`ichat`) en orden cronológico, con `limite` y `antes` para paginar."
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
        "label": "Ejecuta mensajes()",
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

### enviar · `POST /atencion/s/enviar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "enviar (POST /atencion/s/enviar)",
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
                "enviar()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /atencion/s/enviar"
              ]
            },
            "description": "Un humano envía un mensaje de cualquier tipo que el canal permita; en WhatsApp, con la ventana de 24 h cerrada solo se admite una plantilla."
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
        "label": "DER · Atención omnicanal",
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
            "label": "Ejecuta enviar()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "enviar()"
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
        "label": "HTTP POST /atencion/s/enviar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /atencion/s/enviar"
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
    "title": "enviar (POST /atencion/s/enviar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /atencion/s/enviar",
        "kind": "sync",
        "description": "Un humano envía un mensaje de cualquier tipo que el canal permita; en WhatsApp, con la ventana de 24 h cerrada solo se admite una plantilla."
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
        "label": "Ejecuta enviar()",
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

### borradores · `GET /atencion/s/borradores`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "borradores (GET /atencion/s/borradores)",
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
                "borradores()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /atencion/s/borradores"
              ]
            },
            "description": "Lista los borradores que el bot propuso y esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`)."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta borradores()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "borradores()"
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
        "label": "HTTP GET /atencion/s/borradores"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /atencion/s/borradores"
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
    "title": "borradores (GET /atencion/s/borradores)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /atencion/s/borradores",
        "kind": "sync",
        "description": "Lista los borradores que el bot propuso y esperan decisión (modo entrenamiento), de todos los chats o de uno (`ichat`)."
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
        "label": "Ejecuta borradores()",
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

### resolver · `POST /atencion/s/borradores/resolver`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "resolver (POST /atencion/s/borradores/resolver)",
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
                "resolver()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /atencion/s/borradores/resolver"
              ]
            },
            "description": "Resuelve un borrador: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`."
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
        "label": "DER · Atención omnicanal",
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
            "label": "Ejecuta resolver()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "resolver()"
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
        "label": "HTTP POST /atencion/s/borradores/resolver"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /atencion/s/borradores/resolver"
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
    "title": "resolver (POST /atencion/s/borradores/resolver)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /atencion/s/borradores/resolver",
        "kind": "sync",
        "description": "Resuelve un borrador: `enviar` tal cual, `corregir` (envía el texto corregido y guarda el ejemplo), `reportar` (error de redacción con contexto) o `descartar`."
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
        "label": "Ejecuta resolver()",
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

### modo · `POST /atencion/s/modo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "modo (POST /atencion/s/modo)",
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
                "modo()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /atencion/s/modo"
              ]
            },
            "description": "Cambia el modo `auto` o `entrenamiento` de un chat o de un canal; en un chat, `null` hereda el del canal. Devuelve cuántos registros actualizó."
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
        "label": "DER · Atención omnicanal",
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
            "label": "Ejecuta modo()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "modo()"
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
        "label": "HTTP POST /atencion/s/modo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /atencion/s/modo"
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
    "title": "modo (POST /atencion/s/modo)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /atencion/s/modo",
        "kind": "sync",
        "description": "Cambia el modo `auto` o `entrenamiento` de un chat o de un canal; en un chat, `null` hereda el del canal. Devuelve cuántos registros actualizó."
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
        "label": "Ejecuta modo()",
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

### entrenamientos · `GET /atencion/s/entrenamientos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "entrenamientos (GET /atencion/s/entrenamientos)",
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
                "entrenamientos()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /atencion/s/entrenamientos"
              ]
            },
            "description": "Lista las correcciones y errores reportados, para mejorar el contrato del bot (`limite` opcional)."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta entrenamientos()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "entrenamientos()"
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
        "label": "HTTP GET /atencion/s/entrenamientos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /atencion/s/entrenamientos"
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
    "title": "entrenamientos (GET /atencion/s/entrenamientos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /atencion/s/entrenamientos",
        "kind": "sync",
        "description": "Lista las correcciones y errores reportados, para mejorar el contrato del bot (`limite` opcional)."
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
        "label": "Ejecuta entrenamientos()",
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

### calificacion · `GET /atencion/calificacion`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "calificacion (GET /atencion/calificacion)",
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
                "calificacion()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "GET /atencion/calificacion"
              ]
            },
            "description": "Ruta pública para el cliente final: dado el `ichat` y el `codigo`, devuelve los mensajes calificables y el plazo para calificar."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta calificacion()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "calificacion()"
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
        "label": "HTTP GET /atencion/calificacion"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /atencion/calificacion"
      },
      {
        "from": "ctl",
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
    "title": "calificacion (GET /atencion/calificacion)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /atencion/calificacion",
        "kind": "sync",
        "description": "Ruta pública para el cliente final: dado el `ichat` y el `codigo`, devuelve los mensajes calificables y el plazo para calificar."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta calificacion()",
        "kind": "self"
      },
      {
        "id": "m3",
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

### calificar · `POST /atencion/s/calificar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "calificar (POST /atencion/s/calificar)",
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
                "calificar()"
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
            "label": "Propios (Atención omnicanal)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Atención omnicanal",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Atención omnicanal",
              "stereotype": "DER · comunicación",
              "items": [
                "POST /atencion/s/calificar"
              ]
            },
            "description": "Ruta pública: el cliente califica un mensaje (1 a 5, con motivos) dentro del plazo; una calificación por mensaje, la nueva reemplaza a la previa."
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
        "label": "DER · Atención omnicanal",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta calificar()",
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
            "label": "Atención omnicanal",
            "kind": "class",
            "class": {
              "name": "AtencionOmnicanalController",
              "stereotype": "ServerController",
              "methods": [
                "calificar()"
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
        "label": "HTTP POST /atencion/s/calificar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /atencion/s/calificar"
      },
      {
        "from": "ctl",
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
    "title": "calificar (POST /atencion/s/calificar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Atención omnicanal",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /atencion/s/calificar",
        "kind": "sync",
        "description": "Ruta pública: el cliente califica un mensaje (1 a 5, con motivos) dentro del plazo; una calificación por mensaje, la nueva reemplaza a la previa."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "S",
        "label": "Ejecuta calificar()",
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

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { attentionServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/index.ts";

const atencion = createServer(attentionServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [atencion] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { attentionPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/index.ts";

const atencion = createClient(attentionPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Modelo

`com_atencion_canales` (cuenta del negocio, única por canal+cuenta → una empresa), `com_atencion_clientes` (todo lo mapeable del
cliente final), `com_atencion_chats` (id + código de 4 dígitos, modo, ventana de 24 h), `com_atencion_mensajes` (todos los tipos,
con origen cliente/usuario/bot, cita y estado), `com_atencion_borradores`, `com_atencion_entrenamientos` y
`com_atencion_calificaciones`. Referencias abiertas, sin FK; ids de texto ordenables por llegada.

### Reglas

- **Aislamiento**: toda fila lleva `iempresa` y todo verbo la recibe; lo de otra empresa es 404. En HTTP la empresa y el
  usuario salen de `services.contexto` (el consumidor, p. ej. el CRM).
- **Matriz canal × capacidad**: cada canal solo admite sus tipos; WhatsApp exige plantilla fuera de la ventana de 24 h.
- **Modo**: `auto` (el bot responde solo) o `entrenamiento` (el bot propone; el humano envía, corrige, reporta error de
  redacción con contexto o descarta). Las correcciones y reportes quedan como ejemplos de entrenamiento.
- **Calificación**: enlace con id de chat + código de 4 dígitos (tiempo constante, bloqueo por intentos), por mensaje
  saliente, 1 a 5 con motivos, dentro de `plazoCalificacionDias` (10).
- Entrantes idempotentes por id externo (wamid, message_id).

### Servidor y seed

`createAttention({ db, cfg, services })` con los verbos de la skill. `seed()` crea las tablas en cualquier motor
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
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `140-Atencion`.

## Código

La carpeta del plugin es `src/03-plugins/03-communication/com-attention/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
