---
title: Tiquetes
tags: [plugin, ops-tks, der]
aliases: [ops-tks, tks, 070-Tks, 150-Reportes]
---

# Tiquetes

## Qué resuelve

El tiquete: un trabajo que alguien resuelve, sea una tarea del tablero o una solicitud de un cliente, con sus estados, sus responsables y su historial.

**EL** tiquete de DER: un solo concepto para el trabajo que resuelve una persona y para el trabajo que pide un
negocio. Fusionó los antiguos plugins `tks` (el tablero kanban) y `tiquetes` (pedidos, entregas, reservas y
solicitudes con catálogo por empresa).

- El **tablero**: columnas (`estado`), pendientes (`jtodo`), a quién se asigna (`jasignados`, `iusuarioAsignado`) y la
  regla de cierre (`bfinalizado`).
- El **tiquete de negocio**: el `tipo` del catálogo (pedido, entrega, reserva, solicitud…) y sus campos propios
  (`datos`), declarados por empresa SIN tocar código.
- La **máquina de estados**: los **flujos** que declara la app (los pasos, en orden: inicio → n intermedios → fin), el
  paso en el que está cada tiquete, el **SLA** de cada paso y a quién se asigna al entrar en él.

## Cuándo usarlo

- Necesitas tiquetes: tareas de un tablero o solicitudes de un cliente, con estados, responsables e historial.
- Quieres declarar flujos y tiempos de respuesta (SLA) por empresa sin tocar código.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/05-operations-and-payments/ops-tks/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `tks.tk` | `ops_tks` | `tk` · `tks/s` | completo | El tiquete: un trabajo con estado, prioridad, responsables y, si lo gobierna un flujo, paso y SLA. El CRUD lo da el core; la baja es lógica. |
| `tks.flujo` | `ops_tks_flujos` | `tks/flujo` · `tks/s/flujos` | no se publica por CRUD | Un flujo: la máquina de estados que declara la app para una empresa, con sus pasos en orden (inicio, intermedios, fin). |
| `tks.tipo` | `ops_tks_tipos` | `tks/tipo` · `tks/s/tipos` | no se publica por CRUD | Un tipo de tiquete del catálogo declarativo de la empresa: qué estados usa, cuáles cierran y qué campos propios lleva. |
| `tks.evento` | `ops_tks_eventos` | `tks/evento` · `tks/s/eventos` | no se publica por CRUD | Un evento del historial de un tiquete: alta, asignación, adopción, cambio de estado, comentario, actualización o archivo. |

## Columnas por entidad

### `ops_tks` (tks.tk)

Tabla de tiquetes; el `id` es el número legible (secuencia en base 36, MAYÚSCULAS, 6 dígitos).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Llave del tiquete y su número legible: secuencia base 36 en MAYÚSCULAS con relleno a 6 dígitos (000001, 00000A). |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa dueña del tiquete cuando el consumidor aísla por empresa; limita qué filas ve la sesión. |
| `tipo` | varchar(40) |  | no | `"GENERAL"` | — | Tipo del catálogo de la empresa, en MAYÚSCULAS; `GENERAL` por defecto. |
| `estado` | varchar(40) |  | no | `"POR_HACER"` | — | Columna del tablero donde está el tiquete (MAYÚSCULAS con guion bajo); `POR_HACER` por defecto. |
| `flujo` | varchar(40) |  | sí | — | — | Clave del flujo (máquina de estados) que gobierna el tiquete, si tiene uno. |
| `paso` | varchar(40) |  | sí | — | — | Paso del flujo en el que está ahora el tiquete. |
| `fhsla` | datetime |  | sí | — | — | Fecha y hora en que vence el SLA del paso actual. |
| `titulo` | varchar(300) |  | sí | — | — | Asunto del tiquete. |
| `contenido` | text |  | sí | — | — | Cuerpo del tiquete en texto (html o md). |
| `jtodo` | json |  | sí | — | — | Lista JSON de pendientes del tiquete: cada uno con `hecho`, `contenido` y `jedit`. |
| `datos` | json |  | sí | — | — | Campos propios del tipo en JSON; se validan contra los campos que declara el catálogo. |
| `prioridad` | varchar(40) |  | no | `"MEDIA"` | — | Prioridad: BAJA, MEDIA, ALTA o URGENTE; `MEDIA` por defecto. |
| `fcha` | datetime |  | sí | — | — | Fecha de negocio del tiquete (cuándo ocurre o empieza). |
| `fchaFin` | datetime |  | sí | — | — | Fecha de negocio de fin (hasta cuándo). |
| `bfinalizado` | bool |  | sí | `false` | — | Indica si el tiquete está cerrado; si la configuración declara estados de cierre, lo decide el estado. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora de creación del tiquete. |
| `fhact` | datetime |  | sí | — | — | Fecha y hora del último cambio del tiquete. |
| `bactivo` | bool |  | sí | `true` | — | Baja lógica: false cuando está archivado; la fila nunca se borra. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario de la sesión que creó el tiquete. |
| `iusuarioAsignado` | varchar(120) |  | sí | — | — | Usuario responsable del tiquete. |
| `jasignados` | json |  | sí | — | — | JSON con a quién se asigna: `usuarios`, `roles` y `grupos` (`*` en grupos significa todos); decide quién lo ve. |
| `ichat` | varchar(40) |  | sí | — | — | Conversación del bot a la que pertenece el tiquete. |
| `iexterno` | varchar(200) |  | sí | — | — | Id externo que hace idempotente el alta (el bot puede repetirla sin duplicar). |

### `ops_tks_flujos` (tks.flujo)

Flujos por empresa; cada paso lleva clave, etiqueta, SLA en minutos, asignación y siguientes permitidos.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iempresa` | varchar(40) | PK | no | — | — | Empresa dueña del flujo. |
| `flujo` | varchar(40) | PK | no | — | — | Clave del flujo dentro de la empresa. |
| `nombre` | varchar(160) |  | no | — | — | Nombre legible del flujo. |
| `descripcion` | text |  | sí | — | — | Texto que explica para qué sirve el flujo. |
| `pasos` | json |  | sí | — | — | Lista JSON de pasos en orden: `clave`, `etiqueta`, `slaMin`, `asignacion`, `siguientes` y `final`; el primero es el inicio y el último el fin. |
| `bactivo` | bool |  | sí | `true` | — | Indica si el flujo está activo. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora de creación del flujo. |
| `fhact` | datetime |  | sí | — | — | Fecha y hora del último cambio del flujo. |

### `ops_tks_tipos` (tks.tipo)

Catálogo de tipos por empresa; un tipo nuevo se declara sin tocar código.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iempresa` | varchar(40) | PK | no | — | — | Empresa dueña del tipo. |
| `tipo` | varchar(40) | PK | no | — | — | Clave del tipo dentro de la empresa (la que usa `tks.tipo`). |
| `nombre` | varchar(160) |  | no | — | — | Nombre legible del tipo. |
| `descripcion` | text |  | sí | — | — | Texto que explica para qué sirve el tipo. |
| `estados` | json |  | sí | — | — | Lista JSON de los estados que admite el tipo. |
| `cierran` | json |  | sí | — | — | Lista JSON de los estados del tipo que cierran el tiquete. |
| `campos` | json |  | sí | — | — | Lista JSON de los campos propios del tipo (clave, etiqueta, tipo, requerido, opciones) que validan `datos`. |
| `bactivo` | bool |  | sí | `true` | — | Indica si el tipo está activo. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora de creación del tipo. |
| `fhact` | datetime |  | sí | — | — | Fecha y hora del último cambio del tipo. |

### `ops_tks_eventos` (tks.evento)

Historial de eventos de los tiquetes, con actor, fecha, nota y adjuntos.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `id` | varchar(40) | PK | no | — | — | Id del evento. |
| `iempresa` | varchar(40) |  | sí | — | — | Empresa del tiquete al que pertenece el evento. |
| `itk` | varchar(40) |  | no | — | — | Id del tiquete al que pertenece el evento. |
| `clase` | varchar(40) |  | no | — | — | Clase del evento: creado, asignado, adoptado, estado, comentario, actualizado o archivado. |
| `estadoAnterior` | varchar(40) |  | sí | — | — | Estado del tiquete antes del evento, cuando el evento lo cambia. |
| `estado` | varchar(40) |  | sí | — | — | Estado del tiquete después del evento. |
| `iusuario` | varchar(120) |  | sí | — | — | Usuario que provocó el evento. |
| `texto` | text |  | sí | — | — | Nota o comentario del evento. |
| `datos` | json |  | sí | — | — | Datos adicionales del evento en JSON. |
| `adjuntos` | json |  | sí | — | — | Lista JSON de adjuntos (ids) del evento. |
| `fhcre` | datetime |  | no | — | — | Fecha y hora del evento. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `tks.tk` | `/tks/s` | `/tk/{id}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/tks/s/mis` | `mis` | sesión | `GET tks/s/mis`: los tiquetes que la sesión puede ver (los que creó o los asignados a ella por usuario, rol o grupo). |
| GET | `/tks/s/catalogo` | `catalogo` | sesión | `GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos. |
| PUT | `/tks/s/catalogo/{tipo}` | `tipo` | sesión | `PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar código. |
| GET | `/tks/s/flujos` | `flujos` | sesión | `GET tks/s/flujos`: los flujos de la empresa con sus pasos. |
| PUT | `/tks/s/flujos/{flujo}` | `flujo` | sesión | `PUT tks/s/flujos/{flujo}`: define o cambia un flujo con sus pasos en orden. |
| POST | `/tk/{id}/transicion` | `transicion` | sesión | `POST tks/{id}/transicion`: avanza el tiquete a un paso que su flujo permite; renueva el SLA y anota el evento. |
| GET | `/tks/s/vencidos` | `vencidos` | sesión | `GET tks/s/vencidos`: los tiquetes que pasaron el SLA de su paso. |
| GET | `/tk/{id}/historial` | `historial` | sesión | `GET tks/{id}/historial`: el tiquete con sus eventos en orden de llegada. |
| POST | `/tk/{id}/asignacion` | `asignacion` | sesión | `POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`. |
| POST | `/tk/{id}/adopcion` | `adopcion` | sesión | `POST tks/{id}/adopcion`: el usuario de la sesión toma el tiquete (sin responsable o ya suyo). |
| POST | `/tk/{id}/estado` | `estado` | sesión | `POST tks/{id}/estado`: mueve el tiquete por la máquina de estados y deja el comentario en el historial. |
| POST | `/tk/{id}/comentario` | `comentario` | sesión | `POST tks/{id}/comentario`: agrega un comentario al historial del tiquete. |
| GET | `/tks/s/chat` | `chat` | sesión | `GET tks/s/chat?ichat=`: los tiquetes de esa conversación, el más reciente primero. |
| POST | `/tks/s/clasificar` | `clasificar` | sesión | `POST tks/s/clasificar`: decide si el texto es un TIQUETE o un ERROR del sistema y crea lo que corresponda (lo llama el bot). |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `estados` | lista | `["POR_HACER","ASIGNADO","EN_PROCESO","EN_ESPERA","LISTO","ENTREGADO","FINALIZADO","CANCELADO","EN_REVISION"]` |
| `estadosCierran` | lista | `["FINALIZADO","ENTREGADO","CERRADO","CANCELADO"]` |
| `transiciones` | mapa | `{}` |
| `permitirFinalizadoManual` | sí/no | `true` |
| `tipoPorDefecto` | texto | `"GENERAL"` |
| `prioridadPorDefecto` | texto | `"MEDIA"` |
| `tipos` | lista | `[]` |
| `flujos` | lista | `[]` |
| `registrarEnErrores` | sí/no | `true` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `tks.tk` | sí | sí | todas | `prePost` · `prePut` |
| `tks.flujo` | no | no | ninguna | — |
| `tks.tipo` | no | no | ninguna | — |
| `tks.evento` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 14: `GET /tks/s/mis`, `GET /tks/s/catalogo`, `PUT /tks/s/catalogo/{tipo}`, `GET /tks/s/flujos`, `PUT /tks/s/flujos/{flujo}`, `POST /tk/{id}/transicion`, … | una sesión válida |
| sesión y permiso | 6: `GET /tk/{id}`, `POST /tk`, `PUT /tk/{id}`, `DELETE /tk/{id}`, `GET /tks/s`, `GET /tks/s?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permissions]]) |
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
        "id": "tks.tk",
        "name": "tk",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Llave del tiquete y su número legible: secuencia base 36 en MAYÚSCULAS con relleno a 6 dígitos (000001, 00000A)."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa dueña del tiquete cuando el consumidor aísla por empresa; limita qué filas ve la sesión."
          },
          {
            "name": "tipo",
            "type": "varchar(40)",
            "description": "Tipo del catálogo de la empresa, en MAYÚSCULAS; `GENERAL` por defecto."
          },
          {
            "name": "estado",
            "type": "varchar(40)",
            "description": "Columna del tablero donde está el tiquete (MAYÚSCULAS con guion bajo); `POR_HACER` por defecto."
          },
          {
            "name": "flujo",
            "type": "varchar(40)",
            "description": "Clave del flujo (máquina de estados) que gobierna el tiquete, si tiene uno."
          },
          {
            "name": "paso",
            "type": "varchar(40)",
            "description": "Paso del flujo en el que está ahora el tiquete."
          },
          {
            "name": "fhsla",
            "type": "datetime",
            "description": "Fecha y hora en que vence el SLA del paso actual."
          },
          {
            "name": "titulo",
            "type": "varchar(300)",
            "description": "Asunto del tiquete."
          },
          {
            "name": "contenido",
            "type": "text",
            "description": "Cuerpo del tiquete en texto (html o md)."
          },
          {
            "name": "jtodo",
            "type": "json",
            "description": "Lista JSON de pendientes del tiquete: cada uno con `hecho`, `contenido` y `jedit`."
          },
          {
            "name": "datos",
            "type": "json",
            "description": "Campos propios del tipo en JSON; se validan contra los campos que declara el catálogo."
          },
          {
            "name": "prioridad",
            "type": "varchar(40)",
            "description": "Prioridad: BAJA, MEDIA, ALTA o URGENTE; `MEDIA` por defecto."
          },
          {
            "name": "fcha",
            "type": "datetime",
            "description": "Fecha de negocio del tiquete (cuándo ocurre o empieza)."
          },
          {
            "name": "fchaFin",
            "type": "datetime",
            "description": "Fecha de negocio de fin (hasta cuándo)."
          },
          {
            "name": "bfinalizado",
            "type": "bool",
            "description": "Indica si el tiquete está cerrado; si la configuración declara estados de cierre, lo decide el estado."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de creación del tiquete."
          },
          {
            "name": "fhact",
            "type": "datetime",
            "description": "Fecha y hora del último cambio del tiquete."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Baja lógica: false cuando está archivado; la fila nunca se borra."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario de la sesión que creó el tiquete."
          },
          {
            "name": "iusuarioAsignado",
            "type": "varchar(120)",
            "description": "Usuario responsable del tiquete."
          },
          {
            "name": "jasignados",
            "type": "json",
            "description": "JSON con a quién se asigna: `usuarios`, `roles` y `grupos` (`*` en grupos significa todos); decide quién lo ve."
          },
          {
            "name": "ichat",
            "type": "varchar(40)",
            "description": "Conversación del bot a la que pertenece el tiquete."
          },
          {
            "name": "iexterno",
            "type": "varchar(200)",
            "description": "Id externo que hace idempotente el alta (el bot puede repetirla sin duplicar)."
          }
        ],
        "description": "Tabla de tiquetes; el `id` es el número legible (secuencia en base 36, MAYÚSCULAS, 6 dígitos).",
        "group": "g_tiquetes_operacion-y-soporte"
      },
      {
        "id": "tks.flujo",
        "name": "tks/flujo",
        "attributes": [
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Empresa dueña del flujo."
          },
          {
            "name": "flujo",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Clave del flujo dentro de la empresa."
          },
          {
            "name": "nombre",
            "type": "varchar(160)",
            "description": "Nombre legible del flujo."
          },
          {
            "name": "descripcion",
            "type": "text",
            "description": "Texto que explica para qué sirve el flujo."
          },
          {
            "name": "pasos",
            "type": "json",
            "description": "Lista JSON de pasos en orden: `clave`, `etiqueta`, `slaMin`, `asignacion`, `siguientes` y `final`; el primero es el inicio y el último el fin."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Indica si el flujo está activo."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de creación del flujo."
          },
          {
            "name": "fhact",
            "type": "datetime",
            "description": "Fecha y hora del último cambio del flujo."
          }
        ],
        "description": "Flujos por empresa; cada paso lleva clave, etiqueta, SLA en minutos, asignación y siguientes permitidos.",
        "group": "g_tiquetes_operacion-y-soporte"
      },
      {
        "id": "tks.tipo",
        "name": "tks/tipo",
        "attributes": [
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Empresa dueña del tipo."
          },
          {
            "name": "tipo",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Clave del tipo dentro de la empresa (la que usa `tks.tipo`)."
          },
          {
            "name": "nombre",
            "type": "varchar(160)",
            "description": "Nombre legible del tipo."
          },
          {
            "name": "descripcion",
            "type": "text",
            "description": "Texto que explica para qué sirve el tipo."
          },
          {
            "name": "estados",
            "type": "json",
            "description": "Lista JSON de los estados que admite el tipo."
          },
          {
            "name": "cierran",
            "type": "json",
            "description": "Lista JSON de los estados del tipo que cierran el tiquete."
          },
          {
            "name": "campos",
            "type": "json",
            "description": "Lista JSON de los campos propios del tipo (clave, etiqueta, tipo, requerido, opciones) que validan `datos`."
          },
          {
            "name": "bactivo",
            "type": "bool",
            "description": "Indica si el tipo está activo."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora de creación del tipo."
          },
          {
            "name": "fhact",
            "type": "datetime",
            "description": "Fecha y hora del último cambio del tipo."
          }
        ],
        "description": "Catálogo de tipos por empresa; un tipo nuevo se declara sin tocar código.",
        "group": "g_tiquetes_operacion-y-soporte"
      },
      {
        "id": "tks.evento",
        "name": "tks/evento",
        "attributes": [
          {
            "name": "id",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Id del evento."
          },
          {
            "name": "iempresa",
            "type": "varchar(40)",
            "description": "Empresa del tiquete al que pertenece el evento."
          },
          {
            "name": "itk",
            "type": "varchar(40)",
            "description": "Id del tiquete al que pertenece el evento."
          },
          {
            "name": "clase",
            "type": "varchar(40)",
            "description": "Clase del evento: creado, asignado, adoptado, estado, comentario, actualizado o archivado."
          },
          {
            "name": "estadoAnterior",
            "type": "varchar(40)",
            "description": "Estado del tiquete antes del evento, cuando el evento lo cambia."
          },
          {
            "name": "estado",
            "type": "varchar(40)",
            "description": "Estado del tiquete después del evento."
          },
          {
            "name": "iusuario",
            "type": "varchar(120)",
            "description": "Usuario que provocó el evento."
          },
          {
            "name": "texto",
            "type": "text",
            "description": "Nota o comentario del evento."
          },
          {
            "name": "datos",
            "type": "json",
            "description": "Datos adicionales del evento en JSON."
          },
          {
            "name": "adjuntos",
            "type": "json",
            "description": "Lista JSON de adjuntos (ids) del evento."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Fecha y hora del evento."
          }
        ],
        "description": "Historial de eventos de los tiquetes, con actor, fecha, nota y adjuntos.",
        "group": "g_tiquetes_operacion-y-soporte"
      }
    ],
    "relations": [],
    "title": "Tiquetes · DER",
    "groups": [
      {
        "id": "g_tiquetes",
        "name": "Tiquetes · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_tiquetes_operacion-y-soporte",
        "name": "operación y soporte",
        "hue": 190,
        "parent": "g_tiquetes",
        "palette": "#7ACFF4"
      },
      {
        "id": "g_tiquetes_operacion-y-soporte_tablero",
        "name": "Tablero",
        "hue": 190,
        "parent": "g_tiquetes_operacion-y-soporte",
        "description": "Los tiquetes y el historial de eventos de cada uno."
      },
      {
        "id": "g_tiquetes_operacion-y-soporte_catalogo",
        "name": "Catálogo",
        "hue": 190,
        "parent": "g_tiquetes_operacion-y-soporte",
        "description": "Lo declarativo por empresa: los tipos de tiquete y los flujos (máquina de estados)."
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/ops-tks.svg) · [PNG](../999-Adjuntos/er/ops-tks.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Tiquetes · Componentes",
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
        "name": "Tiquetes",
        "stereotype": "DER · operación y soporte",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 340,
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
        "id": "grp-tks-tk",
        "name": "tks/s",
        "stereotype": "ops_tks",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /tk/{id}",
          "POST /tk",
          "PUT /tk/{id}",
          "DELETE /tk/{id}",
          "GET /tks/s",
          "GET /tks/s?q=\u003cQuerySpec>"
        ],
        "itemDescriptions": {}
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 230,
        "w": 420,
        "h": 90,
        "items": [
          "GET /tks/s/mis",
          "GET /tks/s/catalogo",
          "PUT /tks/s/catalogo/{tipo}",
          "GET /tks/s/flujos",
          "PUT /tks/s/flujos/{flujo}",
          "POST /tk/{id}/transicion",
          "GET /tks/s/vencidos",
          "GET /tk/{id}/historial",
          "POST /tk/{id}/asignacion",
          "POST /tk/{id}/adopcion",
          "POST /tk/{id}/estado",
          "POST /tk/{id}/comentario",
          "GET /tks/s/chat",
          "POST /tks/s/clasificar"
        ],
        "itemDescriptions": {
          "GET /tks/s/mis": "`GET tks/s/mis`: los tiquetes que la sesión puede ver (los que creó o los asignados a ella por usuario, rol o grupo).",
          "GET /tks/s/catalogo": "`GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos.",
          "PUT /tks/s/catalogo/{tipo}": "`PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar código.",
          "GET /tks/s/flujos": "`GET tks/s/flujos`: los flujos de la empresa con sus pasos.",
          "PUT /tks/s/flujos/{flujo}": "`PUT tks/s/flujos/{flujo}`: define o cambia un flujo con sus pasos en orden.",
          "POST /tk/{id}/transicion": "`POST tks/{id}/transicion`: avanza el tiquete a un paso que su flujo permite; renueva el SLA y anota el evento.",
          "GET /tks/s/vencidos": "`GET tks/s/vencidos`: los tiquetes que pasaron el SLA de su paso.",
          "GET /tk/{id}/historial": "`GET tks/{id}/historial`: el tiquete con sus eventos en orden de llegada.",
          "POST /tk/{id}/asignacion": "`POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`.",
          "POST /tk/{id}/adopcion": "`POST tks/{id}/adopcion`: el usuario de la sesión toma el tiquete (sin responsable o ya suyo).",
          "POST /tk/{id}/estado": "`POST tks/{id}/estado`: mueve el tiquete por la máquina de estados y deja el comentario en el historial.",
          "POST /tk/{id}/comentario": "`POST tks/{id}/comentario`: agrega un comentario al historial del tiquete.",
          "GET /tks/s/chat": "`GET tks/s/chat?ichat=`: los tiquetes de esa conversación, el más reciente primero.",
          "POST /tks/s/clasificar": "`POST tks/s/clasificar`: decide si el texto es un TIQUETE o un ERROR del sistema y crea lo que corresponda (lo llama el bot)."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-tks-tk",
        "label": "HTTP"
      },
      {
        "from": "grp-tks-tk",
        "to": "db",
        "label": "SQL"
      },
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

### post · `POST /tk`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /tk)",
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
            "label": "ClientController(tks/s)",
            "kind": "class",
            "class": {
              "name": "TksSClient",
              "stereotype": "ClientController",
              "methods": [
                "post()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "tks/s",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tk"
              ]
            }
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
        "label": "DER · ServerController(tks/s)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de tk (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "h-prepost",
            "label": "Verificación prePost (texto = 400)",
            "icon": "mdi:filter-check-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en ops_tks",
            "icon": "mdi:database-outline"
          },
          {
            "id": "ok",
            "label": "201 con el registro creado",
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
            "label": "ServerController(tks/s)",
            "kind": "class",
            "class": {
              "name": "TksSController",
              "stereotype": "ServerController",
              "methods": [
                "post()"
              ]
            }
          },
          {
            "id": "ctl-C",
            "label": "post()",
            "shape": "bridge",
            "of": "ctl",
            "op": "C"
          }
        ]
      },
      {
        "id": "P",
        "label": "SQL",
        "tipo": "tablas",
        "groups": [
          {
            "id": "tiquetes-operacion-y-soporte",
            "label": "Tiquetes · operación y soporte"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "ops_tks",
            "kind": "tableder",
            "group": "tiquetes-operacion-y-soporte",
            "table": {
              "name": "ops_tks",
              "attributes": [
                {
                  "name": "id",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Llave del tiquete y su número legible: secuencia base 36 en MAYÚSCULAS con relleno a 6 dígitos (000001, 00000A)."
                },
                {
                  "name": "iempresa",
                  "type": "varchar(40)",
                  "description": "Empresa dueña del tiquete cuando el consumidor aísla por empresa; limita qué filas ve la sesión."
                },
                {
                  "name": "tipo",
                  "type": "varchar(40)",
                  "description": "Tipo del catálogo de la empresa, en MAYÚSCULAS; `GENERAL` por defecto."
                },
                {
                  "name": "estado",
                  "type": "varchar(40)",
                  "description": "Columna del tablero donde está el tiquete (MAYÚSCULAS con guion bajo); `POR_HACER` por defecto."
                },
                {
                  "name": "flujo",
                  "type": "varchar(40)",
                  "description": "Clave del flujo (máquina de estados) que gobierna el tiquete, si tiene uno."
                },
                {
                  "name": "paso",
                  "type": "varchar(40)",
                  "description": "Paso del flujo en el que está ahora el tiquete."
                },
                {
                  "name": "fhsla",
                  "type": "datetime",
                  "description": "Fecha y hora en que vence el SLA del paso actual."
                },
                {
                  "name": "titulo",
                  "type": "varchar(300)",
                  "description": "Asunto del tiquete."
                },
                {
                  "name": "contenido",
                  "type": "text",
                  "description": "Cuerpo del tiquete en texto (html o md)."
                },
                {
                  "name": "jtodo",
                  "type": "json",
                  "description": "Lista JSON de pendientes del tiquete: cada uno con `hecho`, `contenido` y `jedit`."
                },
                {
                  "name": "datos",
                  "type": "json",
                  "description": "Campos propios del tipo en JSON; se validan contra los campos que declara el catálogo."
                },
                {
                  "name": "prioridad",
                  "type": "varchar(40)",
                  "description": "Prioridad: BAJA, MEDIA, ALTA o URGENTE; `MEDIA` por defecto."
                },
                {
                  "name": "fcha",
                  "type": "datetime",
                  "description": "Fecha de negocio del tiquete (cuándo ocurre o empieza)."
                },
                {
                  "name": "fchaFin",
                  "type": "datetime",
                  "description": "Fecha de negocio de fin (hasta cuándo)."
                },
                {
                  "name": "bfinalizado",
                  "type": "bool",
                  "description": "Indica si el tiquete está cerrado; si la configuración declara estados de cierre, lo decide el estado."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Fecha y hora de creación del tiquete."
                },
                {
                  "name": "fhact",
                  "type": "datetime",
                  "description": "Fecha y hora del último cambio del tiquete."
                },
                {
                  "name": "bactivo",
                  "type": "bool",
                  "description": "Baja lógica: false cuando está archivado; la fila nunca se borra."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "description": "Usuario de la sesión que creó el tiquete."
                },
                {
                  "name": "iusuarioAsignado",
                  "type": "varchar(120)",
                  "description": "Usuario responsable del tiquete."
                },
                {
                  "name": "jasignados",
                  "type": "json",
                  "description": "JSON con a quién se asigna: `usuarios`, `roles` y `grupos` (`*` en grupos significa todos); decide quién lo ve."
                },
                {
                  "name": "ichat",
                  "type": "varchar(40)",
                  "description": "Conversación del bot a la que pertenece el tiquete."
                },
                {
                  "name": "iexterno",
                  "type": "varchar(200)",
                  "description": "Id externo que hace idempotente el alta (el bot puede repetirla sin duplicar)."
                }
              ]
            },
            "description": "Tabla de tiquetes; el `id` es el número legible (secuencia en base 36, MAYÚSCULAS, 6 dígitos)."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /tk"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tk"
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
        "to": "h-prepost"
      },
      {
        "from": "h-prepost",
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
      },
      {
        "from": "ctl-C",
        "to": "tabla",
        "kind": "dashed"
      },
      {
        "from": "acc",
        "to": "ctl-C",
        "kind": "dashed",
        "label": "INSERT"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "post (POST /tk)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(tks/s)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(tks/s)",
        "icon": "mdi:server",
        "kind": "participant"
      },
      {
        "id": "P",
        "label": "SQL",
        "icon": "mdi:database",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tk",
        "kind": "sync"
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
        "label": "Valida el cuerpo con el molde Zod de tk (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "S",
        "label": "Verificación prePost (texto = 400)",
        "kind": "self"
      },
      {
        "id": "m5",
        "from": "S",
        "to": "P",
        "label": "INSERT · Inserta en ops_tks",
        "kind": "sync"
      },
      {
        "id": "m6",
        "from": "S",
        "to": "C",
        "label": "201 con el registro creado",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### list · `GET /tks/s`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /tks/s)",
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
            "label": "ClientController(tks/s)",
            "kind": "class",
            "class": {
              "name": "TksSClient",
              "stereotype": "ClientController",
              "methods": [
                "list()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "tks/s",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tks/s"
              ]
            }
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
        "label": "DER · ServerController(tks/s)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en ops_tks",
            "icon": "mdi:database-outline"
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
            "label": "ServerController(tks/s)",
            "kind": "class",
            "class": {
              "name": "TksSController",
              "stereotype": "ServerController",
              "methods": [
                "list()"
              ]
            }
          },
          {
            "id": "ctl-R",
            "label": "list()",
            "shape": "bridge",
            "of": "ctl",
            "op": "R"
          }
        ]
      },
      {
        "id": "P",
        "label": "SQL",
        "tipo": "tablas",
        "groups": [
          {
            "id": "tiquetes-operacion-y-soporte",
            "label": "Tiquetes · operación y soporte"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "ops_tks",
            "kind": "tableder",
            "group": "tiquetes-operacion-y-soporte",
            "table": {
              "name": "ops_tks",
              "attributes": [
                {
                  "name": "id",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Llave del tiquete y su número legible: secuencia base 36 en MAYÚSCULAS con relleno a 6 dígitos (000001, 00000A)."
                },
                {
                  "name": "iempresa",
                  "type": "varchar(40)",
                  "description": "Empresa dueña del tiquete cuando el consumidor aísla por empresa; limita qué filas ve la sesión."
                },
                {
                  "name": "tipo",
                  "type": "varchar(40)",
                  "description": "Tipo del catálogo de la empresa, en MAYÚSCULAS; `GENERAL` por defecto."
                },
                {
                  "name": "estado",
                  "type": "varchar(40)",
                  "description": "Columna del tablero donde está el tiquete (MAYÚSCULAS con guion bajo); `POR_HACER` por defecto."
                },
                {
                  "name": "flujo",
                  "type": "varchar(40)",
                  "description": "Clave del flujo (máquina de estados) que gobierna el tiquete, si tiene uno."
                },
                {
                  "name": "paso",
                  "type": "varchar(40)",
                  "description": "Paso del flujo en el que está ahora el tiquete."
                },
                {
                  "name": "fhsla",
                  "type": "datetime",
                  "description": "Fecha y hora en que vence el SLA del paso actual."
                },
                {
                  "name": "titulo",
                  "type": "varchar(300)",
                  "description": "Asunto del tiquete."
                },
                {
                  "name": "contenido",
                  "type": "text",
                  "description": "Cuerpo del tiquete en texto (html o md)."
                },
                {
                  "name": "jtodo",
                  "type": "json",
                  "description": "Lista JSON de pendientes del tiquete: cada uno con `hecho`, `contenido` y `jedit`."
                },
                {
                  "name": "datos",
                  "type": "json",
                  "description": "Campos propios del tipo en JSON; se validan contra los campos que declara el catálogo."
                },
                {
                  "name": "prioridad",
                  "type": "varchar(40)",
                  "description": "Prioridad: BAJA, MEDIA, ALTA o URGENTE; `MEDIA` por defecto."
                },
                {
                  "name": "fcha",
                  "type": "datetime",
                  "description": "Fecha de negocio del tiquete (cuándo ocurre o empieza)."
                },
                {
                  "name": "fchaFin",
                  "type": "datetime",
                  "description": "Fecha de negocio de fin (hasta cuándo)."
                },
                {
                  "name": "bfinalizado",
                  "type": "bool",
                  "description": "Indica si el tiquete está cerrado; si la configuración declara estados de cierre, lo decide el estado."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Fecha y hora de creación del tiquete."
                },
                {
                  "name": "fhact",
                  "type": "datetime",
                  "description": "Fecha y hora del último cambio del tiquete."
                },
                {
                  "name": "bactivo",
                  "type": "bool",
                  "description": "Baja lógica: false cuando está archivado; la fila nunca se borra."
                },
                {
                  "name": "iusuario",
                  "type": "varchar(120)",
                  "description": "Usuario de la sesión que creó el tiquete."
                },
                {
                  "name": "iusuarioAsignado",
                  "type": "varchar(120)",
                  "description": "Usuario responsable del tiquete."
                },
                {
                  "name": "jasignados",
                  "type": "json",
                  "description": "JSON con a quién se asigna: `usuarios`, `roles` y `grupos` (`*` en grupos significa todos); decide quién lo ve."
                },
                {
                  "name": "ichat",
                  "type": "varchar(40)",
                  "description": "Conversación del bot a la que pertenece el tiquete."
                },
                {
                  "name": "iexterno",
                  "type": "varchar(200)",
                  "description": "Id externo que hace idempotente el alta (el bot puede repetirla sin duplicar)."
                }
              ]
            },
            "description": "Tabla de tiquetes; el `id` es el número legible (secuencia en base 36, MAYÚSCULAS, 6 dígitos)."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /tks/s"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tks/s"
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
      },
      {
        "from": "ctl-R",
        "to": "tabla",
        "kind": "dashed"
      },
      {
        "from": "acc",
        "to": "ctl-R",
        "kind": "dashed",
        "label": "SELECT"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "list (GET /tks/s)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(tks/s)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(tks/s)",
        "icon": "mdi:server",
        "kind": "participant"
      },
      {
        "id": "P",
        "label": "SQL",
        "icon": "mdi:database",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tks/s",
        "kind": "sync"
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
        "to": "P",
        "label": "SELECT · Lee en ops_tks",
        "kind": "sync"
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

### mis · `GET /tks/s/mis`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "mis (GET /tks/s/mis)",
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
                "mis()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tks/s/mis"
              ]
            },
            "description": "`GET tks/s/mis`: los tiquetes que la sesión puede ver (los que creó o los asignados a ella por usuario, rol o grupo)."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta mis()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "mis()"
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
        "label": "HTTP GET /tks/s/mis"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tks/s/mis"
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
    "title": "mis (GET /tks/s/mis)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tks/s/mis",
        "kind": "sync",
        "description": "`GET tks/s/mis`: los tiquetes que la sesión puede ver (los que creó o los asignados a ella por usuario, rol o grupo)."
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
        "label": "Ejecuta mis()",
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

### catalogo · `GET /tks/s/catalogo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "catalogo (GET /tks/s/catalogo)",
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
                "catalogo()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tks/s/catalogo"
              ]
            },
            "description": "`GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta catalogo()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "catalogo()"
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
        "label": "HTTP GET /tks/s/catalogo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tks/s/catalogo"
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
    "title": "catalogo (GET /tks/s/catalogo)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tks/s/catalogo",
        "kind": "sync",
        "description": "`GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos."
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
        "label": "Ejecuta catalogo()",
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

### tipo · `PUT /tks/s/catalogo/{tipo}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "tipo (PUT /tks/s/catalogo/{tipo})",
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
                "tipo()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "PUT /tks/s/catalogo/{tipo}"
              ]
            },
            "description": "`PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar código."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta tipo()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "tipo()"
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
        "label": "HTTP PUT /tks/s/catalogo/{tipo}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /tks/s/catalogo/{tipo}"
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
    "title": "tipo (PUT /tks/s/catalogo/{tipo})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /tks/s/catalogo/{tipo}",
        "kind": "sync",
        "description": "`PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar código."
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
        "label": "Ejecuta tipo()",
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

### flujos · `GET /tks/s/flujos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "flujos (GET /tks/s/flujos)",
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
                "flujos()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tks/s/flujos"
              ]
            },
            "description": "`GET tks/s/flujos`: los flujos de la empresa con sus pasos."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta flujos()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "flujos()"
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
        "label": "HTTP GET /tks/s/flujos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tks/s/flujos"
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
    "title": "flujos (GET /tks/s/flujos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tks/s/flujos",
        "kind": "sync",
        "description": "`GET tks/s/flujos`: los flujos de la empresa con sus pasos."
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
        "label": "Ejecuta flujos()",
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

### flujo · `PUT /tks/s/flujos/{flujo}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "flujo (PUT /tks/s/flujos/{flujo})",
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
                "flujo()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "PUT /tks/s/flujos/{flujo}"
              ]
            },
            "description": "`PUT tks/s/flujos/{flujo}`: define o cambia un flujo con sus pasos en orden."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta flujo()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "flujo()"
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
        "label": "HTTP PUT /tks/s/flujos/{flujo}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "PUT /tks/s/flujos/{flujo}"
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
    "title": "flujo (PUT /tks/s/flujos/{flujo})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "PUT /tks/s/flujos/{flujo}",
        "kind": "sync",
        "description": "`PUT tks/s/flujos/{flujo}`: define o cambia un flujo con sus pasos en orden."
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
        "label": "Ejecuta flujo()",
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

### transicion · `POST /tk/{id}/transicion`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "transicion (POST /tk/{id}/transicion)",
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
                "transicion()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tk/{id}/transicion"
              ]
            },
            "description": "`POST tks/{id}/transicion`: avanza el tiquete a un paso que su flujo permite; renueva el SLA y anota el evento."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta transicion()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "transicion()"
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
        "label": "HTTP POST /tk/{id}/transicion"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tk/{id}/transicion"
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
    "title": "transicion (POST /tk/{id}/transicion)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tk/{id}/transicion",
        "kind": "sync",
        "description": "`POST tks/{id}/transicion`: avanza el tiquete a un paso que su flujo permite; renueva el SLA y anota el evento."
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
        "label": "Ejecuta transicion()",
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

### vencidos · `GET /tks/s/vencidos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "vencidos (GET /tks/s/vencidos)",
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
                "vencidos()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tks/s/vencidos"
              ]
            },
            "description": "`GET tks/s/vencidos`: los tiquetes que pasaron el SLA de su paso."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta vencidos()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "vencidos()"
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
        "label": "HTTP GET /tks/s/vencidos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tks/s/vencidos"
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
    "title": "vencidos (GET /tks/s/vencidos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tks/s/vencidos",
        "kind": "sync",
        "description": "`GET tks/s/vencidos`: los tiquetes que pasaron el SLA de su paso."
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
        "label": "Ejecuta vencidos()",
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

### historial · `GET /tk/{id}/historial`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "historial (GET /tk/{id}/historial)",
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
                "historial()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tk/{id}/historial"
              ]
            },
            "description": "`GET tks/{id}/historial`: el tiquete con sus eventos en orden de llegada."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta historial()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "historial()"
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
        "label": "HTTP GET /tk/{id}/historial"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tk/{id}/historial"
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
    "title": "historial (GET /tk/{id}/historial)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tk/{id}/historial",
        "kind": "sync",
        "description": "`GET tks/{id}/historial`: el tiquete con sus eventos en orden de llegada."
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
        "label": "Ejecuta historial()",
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

### asignacion · `POST /tk/{id}/asignacion`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "asignacion (POST /tk/{id}/asignacion)",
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
                "asignacion()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tk/{id}/asignacion"
              ]
            },
            "description": "`POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta asignacion()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "asignacion()"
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
        "label": "HTTP POST /tk/{id}/asignacion"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tk/{id}/asignacion"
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
    "title": "asignacion (POST /tk/{id}/asignacion)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tk/{id}/asignacion",
        "kind": "sync",
        "description": "`POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`."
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
        "label": "Ejecuta asignacion()",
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

### adopcion · `POST /tk/{id}/adopcion`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "adopcion (POST /tk/{id}/adopcion)",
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
                "adopcion()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tk/{id}/adopcion"
              ]
            },
            "description": "`POST tks/{id}/adopcion`: el usuario de la sesión toma el tiquete (sin responsable o ya suyo)."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta adopcion()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "adopcion()"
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
        "label": "HTTP POST /tk/{id}/adopcion"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tk/{id}/adopcion"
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
    "title": "adopcion (POST /tk/{id}/adopcion)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tk/{id}/adopcion",
        "kind": "sync",
        "description": "`POST tks/{id}/adopcion`: el usuario de la sesión toma el tiquete (sin responsable o ya suyo)."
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
        "label": "Ejecuta adopcion()",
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

### estado · `POST /tk/{id}/estado`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "estado (POST /tk/{id}/estado)",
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
                "estado()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tk/{id}/estado"
              ]
            },
            "description": "`POST tks/{id}/estado`: mueve el tiquete por la máquina de estados y deja el comentario en el historial."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta estado()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "estado()"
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
        "label": "HTTP POST /tk/{id}/estado"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tk/{id}/estado"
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
    "title": "estado (POST /tk/{id}/estado)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tk/{id}/estado",
        "kind": "sync",
        "description": "`POST tks/{id}/estado`: mueve el tiquete por la máquina de estados y deja el comentario en el historial."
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
        "label": "Ejecuta estado()",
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

### comentario · `POST /tk/{id}/comentario`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "comentario (POST /tk/{id}/comentario)",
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
                "comentario()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tk/{id}/comentario"
              ]
            },
            "description": "`POST tks/{id}/comentario`: agrega un comentario al historial del tiquete."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta comentario()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "comentario()"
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
        "label": "HTTP POST /tk/{id}/comentario"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tk/{id}/comentario"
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
    "title": "comentario (POST /tk/{id}/comentario)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tk/{id}/comentario",
        "kind": "sync",
        "description": "`POST tks/{id}/comentario`: agrega un comentario al historial del tiquete."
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
        "label": "Ejecuta comentario()",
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

### chat · `GET /tks/s/chat`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "chat (GET /tks/s/chat)",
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
                "chat()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "GET /tks/s/chat"
              ]
            },
            "description": "`GET tks/s/chat?ichat=`: los tiquetes de esa conversación, el más reciente primero."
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
        "label": "DER · Tiquetes",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta chat()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "chat()"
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
        "label": "HTTP GET /tks/s/chat"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /tks/s/chat"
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
    "title": "chat (GET /tks/s/chat)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /tks/s/chat",
        "kind": "sync",
        "description": "`GET tks/s/chat?ichat=`: los tiquetes de esa conversación, el más reciente primero."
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
        "label": "Ejecuta chat()",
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

### clasificar · `POST /tks/s/clasificar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "clasificar (POST /tks/s/clasificar)",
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
                "clasificar()"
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
            "label": "Propios (Tiquetes)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Tiquetes",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Tiquetes",
              "stereotype": "DER · operación y soporte",
              "items": [
                "POST /tks/s/clasificar"
              ]
            },
            "description": "`POST tks/s/clasificar`: decide si el texto es un TIQUETE o un ERROR del sistema y crea lo que corresponda (lo llama el bot)."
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
        "label": "DER · Tiquetes",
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
            "label": "Ejecuta clasificar()",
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
            "label": "Tiquetes",
            "kind": "class",
            "class": {
              "name": "TiquetesController",
              "stereotype": "ServerController",
              "methods": [
                "clasificar()"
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
        "label": "HTTP POST /tks/s/clasificar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /tks/s/clasificar"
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
    "title": "clasificar (POST /tks/s/clasificar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Tiquetes",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /tks/s/clasificar",
        "kind": "sync",
        "description": "`POST tks/s/clasificar`: decide si el texto es un TIQUETE o un ERROR del sistema y crea lo que corresponda (lo llama el bot)."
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
        "label": "Ejecuta clasificar()",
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
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";

const tks = createServer(tksServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";

const tks = createClient(tksPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidades

#### `tks` (tabla `ops_tks`)

| Columna | Tipo | Qué es |
|---|---|---|
| `id` | string pk (secuencia) | la llave del tiquete **y** su número legible: base 36 en MAYÚSCULAS con relleno a 6 dígitos (`000001`, `00000A`, `000010`) |
| `iempresa` | string 40 | la empresa (si el consumidor aísla por empresa) |
| `tipo` | string 40 | el tipo del catálogo (`GENERAL` por defecto; en MAYÚSCULAS; el catálogo de la empresa define los suyos) |
| `estado` | string 40 | la columna del tablero (MAYÚSCULAS snake_case por defecto) |
| `flujo` | string 40 | el flujo al que pertenece (la máquina de estados que lo gobierna) |
| `paso` | string 40 | el paso del flujo en el que está ahora |
| `fhsla` | datetime | cuándo vence el SLA del paso en el que está |
| `titulo` | string 300 | el asunto |
| `contenido` | text | el cuerpo (html\|md) |
| `jtodo` | json | los pendientes: `[{ hecho, contenido, jedit }]` |
| `datos` | json | los campos propios del tipo (los declara el catálogo) |
| `prioridad` | string 40 | `BAJA`/`MEDIA`/`ALTA`/`URGENTE` |
| `fcha` / `fchaFin` | datetime | las fechas de negocio (cuándo y hasta cuándo) |
| `bfinalizado` | bool | la regla de cierre |
| `fhcre` / `fhact` | datetime | la alta y el último cambio |
| `bactivo` | bool | la baja lógica (archivar; nunca se borra) |
| `iusuario` | string 120 | quién lo creó |
| `iusuarioAsignado` | string 120 | el responsable |
| `jasignados` | json | `{ usuarios, roles, grupos }` (a quién se asigna; `*` en grupos = todos) |
| `ichat` / `iexterno` | string | la conversación del bot y el id externo (idempotencia) |
| `qtotalmensajes` / `qcalificacion` | virtual | las métricas (se encienden si están los plugins de mensajes y de calificaciones) |

#### `flujos` (tabla `ops_tks_flujos`)

`iempresa` + `flujo` (pk), `nombre`, `descripcion`, `pasos` (json), `bactivo`, `fhcre`, `fhact`. Cada paso es
`{ clave, etiqueta, slaMin?, asignacion?, siguientes?, final? }`: el primero es el inicio y el último el fin.

#### `tipos` (tabla `ops_tks_tipos`)

`iempresa` + `tipo` (pk), `nombre`, `descripcion`, `estados` (json), `cierran` (json), `campos` (json), `bactivo`,
`fhcre`, `fhact`. El **catálogo declarativo**: qué tipos existen, qué estados usan, cuáles cierran y qué campos
propios lleva `datos`.

#### `eventos` (tabla `ops_tks_eventos`)

`id` (pk), `iempresa`, `itk`, `clase` (`creado`, `asignado`, `adoptado`, `estado`, `comentario`, `actualizado`,
`archivado`), `estadoAnterior`, `estado`, `iusuario`, `texto`, `datos`, `adjuntos`, `fhcre`. El historial completo
(cada transición queda con su actor, su fecha, su nota y sus adjuntos).

### Reglas

- **El CRUD lo da el core**: `POST tk`, `GET tk/{id}`, `PUT tk/{id}`, `DELETE tk/{id}` (baja LÓGICA: archiva),
  `GET tks` y `GET tks?q=`. El plugin sólo añade los procedimientos.
- **El alta pone los defaults**: `fhcre` (ahora), `iusuario` (la sesión), `estado` (la primera columna), `tipo`,
  `prioridad` y `bactivo`.
- **La llave ES el número**: la secuencia la quema en base 36, en MAYÚSCULAS, con relleno a 6 dígitos: el número admite
  letras y un simple sort ordena por número. El `id` del tiquete es ese número (`tk/000001`).
- **El estado es texto libre**: el plugin trae las columnas por defecto (`POR_HACER`, `ASIGNADO`, `EN_PROCESO`,
  `EN_ESPERA`, `LISTO`, `ENTREGADO`, `FINALIZADO`, `CANCELADO`, `EN_REVISION`) y la máquina de estados es
  **configurable** (`cfg.transiciones`).
- **La regla de cierre**: `cfg.estadosCierran` declara qué estados cierran un tiquete. Con esa lista, `bfinalizado` lo
  manda el estado y el valor manual no cuenta; sin lista, el usuario puede marcarlo a mano
  (`cfg.permitirFinalizadoManual`, por defecto true).
- **Los flujos son la máquina de estados genérica**: `cfg.flujos` y `PUT tks/s/flujos/{flujo}` declaran, por empresa, los
  pasos en orden. Un paso declara su `clave`, su `etiqueta`, su `slaMin` (los minutos que tiene para resolverse), su
  `asignacion` (a quién se asigna al entrar) y, si quiere, sus `siguientes` (sin ellos, del paso se pasa al siguiente de
  la lista). Un tiquete con `flujo` entra en el primer paso y solo puede pasar a los que el flujo permite:
  `POST tk/{id}/transicion` valida la transición, renueva el SLA (`fhsla`), deja el evento en el historial (con la nota y
  los adjuntos) y, al llegar al paso final, cierra el tiquete. `GET tks/s/vencidos` lista los que han pasado su SLA.
- **El catálogo es declarativo**: `cfg.tipos` y `PUT tks/s/catalogo/{tipo}`; `datos` se valida contra los campos del tipo
  (los requeridos existen y cada valor respeta su tipo y sus opciones). Un tipo nuevo no toca código.
- **La asignación decide quién ve qué**: `jasignados` con usuarios, roles y grupos; `*` en grupos significa "todos".
- **El aislamiento es por empresa**: si la sesión trae `iempresa` (del `services.contexto` o de la cabecera), las
  consultas y las filas se limitan a esa empresa; un tiquete de otra empresa es 404.
- **La baja es lógica**: `DELETE` archiva (`bactivo` false) y la fila nunca se borra.
- **`iexterno` hace el alta idempotente** (el bot puede repetirla).

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `GET/POST/PUT/DELETE tk?` | sesión | el CRUD del tiquete (el verbo es el método HTTP) |
| `GET tks` · `GET tks?q=` | sesión | la lista y la consulta |
| `GET tks/s/mis` | sesión | los tiquetes que la sesión ve (creador o asignado por usuario, rol o grupo) |
| `GET tks/s/flujos` | sesión | los flujos de la empresa con sus pasos |
| `PUT tks/s/flujos/{flujo}` | sesión | define o cambia un flujo (los pasos, en orden) |
| `POST tk/{id}/transicion` | sesión | avanza el tiquete al paso que su flujo permite (renueva el SLA y anota el evento) |
| `GET tks/s/vencidos` | sesión | los tiquetes que han pasado el SLA de su paso |
| `GET tks/s/catalogo` | sesión | los tipos de la empresa con sus estados y sus campos |
| `PUT tks/s/catalogo/{tipo}` | sesión | define o cambia un tipo (declarativo, sin código) |
| `GET tk/{id}/historial` | sesión | el tiquete con su historial, en orden de llegada |
| `POST tk/{id}/asignacion` | sesión | le pone responsable (y pasa a `ASIGNADO` si estaba en la primera columna) |
| `POST tk/{id}/adopcion` | sesión | el usuario de la sesión toma el tiquete |
| `POST tk/{id}/estado` | sesión | mueve el tiquete por la máquina de estados (con comentario opcional) |
| `POST tk/{id}/comentario` | sesión | agrega un comentario al historial |
| `GET tks/s/chat?ichat=` | sesión | los tiquetes de una conversación (el bot) |
| `POST tks/s/clasificar` | sesión | decide TIQUETE vs ERROR del sistema y crea lo que corresponda (determinista) |

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";

const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"] } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

Cliente:

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";

const tks = createClient(tksPlugin, { baseUrl: "/api", headers: auth.headers });
const tk = await tks.controllers.tks.post({ titulo: "Arreglar el login", contenido: "#42" });
await tks.mis();
```

### Migración (del `tks` viejo y del plugin `tiquetes`)

- `tiquetes_tiquetes` → `ops_tks` (traduciendo `estado` a MAYÚSCULAS, `tipo` a MAYÚSCULAS e `iusuarioCreador` →
  `iusuario`), `tiquetes_tipos` → `ops_tks_tipos` y `tiquetes_eventos` → `ops_tks_eventos`. Las tablas viejas se borran.
- `tks_tks` → `ops_tks` (el `itk` viejo pasa a ser el `id`: el número). La secuencia avanza al máximo migrado, para
  que la primera alta nueva no repita un número.
- El plugin `ops-reportes` (las observaciones sobre cualquier entidad) **ya no existe**: el seed copia sus filas
  (`ops_reportes`, o `reportes_reportes` en las bases más antiguas) a tiquetes y borra la tabla vieja. Lo del sistema
  vive en el plugin `errores` y lo humano (PQRS, solicitudes) aquí: ver [[150-Reportes]].
- Todo eso lo hace el **seed** (`await router.seed()`), sin tocar una línea de la app.

### Pruebas

`tests/plugins/ops-tks/tks.test.ts`: el alta con sus defaults, la numeración, la regla de cierre, la baja lógica, la visibilidad
por asignación, el catálogo de tipos y la validación de `datos`, y el historial.

`tests/plugins/ops-tks/tks-flows.test.ts`: los flujos declarados por la app (dos: uno de entrega y otro distinto), el paso
inicial, la transición validada contra el flujo, el SLA que vence, la asignación al entrar en un paso y el historial con
actor, nota y adjuntos.

`tests/plugins/ops-tks/tks-migration.test.ts`: los reportes del plugin eliminado se copian a tiquetes y su tabla se borra.

### Frontera con la app

El **catálogo por empresa** (los tipos, sus estados y sus campos) y los **flujos** (los pasos, su SLA y su asignación)
son lo que hace que el plugin sirva para un hotel y para una pizzería sin cambiar una línea. Lo que es de tu app: el tipo de tiquete que necesitas, sus estados y sus
campos (se declaran en JSON, en `cfg.tipos` o por API), y las reglas de tu negocio (el precio, el cobro, el despacho).

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permissions]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `070-Tks`, `150-Reportes`.

## Código

La carpeta del plugin es `src/03-plugins/05-operations-and-payments/ops-tks/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
