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
- El **tablero por negocio**: una vista que junta uno o varios flujos. Las columnas con la misma clave se **unen** y
  cada una trae su icono, su tono, su SLA, los roles que la ven (`ven`), los que la mueven (`mueven`), las condiciones
  para salir (`requiere`) y sus **acciones**.
- Las **piezas repetibles**: las acciones de un paso son *controllers* del registro (las de DER: `tiquete.mover`,
  `tiquete.regresar`, `tiquete.asignar`, `tiquete.item`, `tiquete.comentar`, `tiquete.cancelar`; las de la app, con su
  Zod). La misma pieza sirve en la columna de un restaurante y en la de un hotel.

## Cuándo usarlo

- Necesitas tiquetes: tareas de un tablero o solicitudes de un cliente, con estados, responsables e historial.
- Quieres declarar flujos y tiempos de respuesta (SLA) por empresa sin tocar código.
- Quieres un tablero por negocio (columnas, roles, condiciones y acciones) declarado en JSON, sin una línea de código.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/05-operacion-y-pagos/ops-tks/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `tks.tk` | `ops_tks` | `tk` · `tks/s` | completo | El tiquete: un trabajo con estado, prioridad, responsables y, si lo gobierna un flujo, paso y SLA. El CRUD lo da el core; la baja es lógica. |
| `tks.flujo` | `ops_tks_flujos` | `tks/flujo` · `tks/s/flujos` | no se publica por CRUD | Un flujo: la máquina de estados que declara la app para una empresa, con sus pasos en orden (inicio, intermedios, fin). |
| `tks.tipo` | `ops_tks_tipos` | `tks/tipo` · `tks/s/tipos` | no se publica por CRUD | Un tipo de tiquete del catálogo declarativo de la empresa: qué estados usa, cuáles cierran y qué campos propios lleva. |
| `tks.tablero` | `ops_tks_tableros` | `tks/tablero` · `tks/s/tableros` | no se publica por CRUD | Un tablero: la vista que junta uno o varios flujos (las columnas con la misma clave se unen), con lo que se ve en la tarjeta y sus filtros. |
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
| `nrevision` | int |  | sí | `1` | — | Revisión de la fila: sube en cada cambio y sirve para saber si otra persona movió el tiquete (el conflicto responde 409). |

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

### `ops_tks_tableros` (tks.tablero)

Tableros por empresa; cada uno junta sus flujos (de ahí salen sus columnas).

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `iempresa` | varchar(40) | PK | no | — | — | Empresa dueña del tablero. |
| `tablero` | varchar(40) | PK | no | — | — | Clave del tablero dentro de la empresa. |
| `nombre` | varchar(160) |  | no | — | — | Nombre legible del tablero. |
| `icono` | varchar(80) |  | sí | — | — | Icono del tablero (el del kit: `mdi:...`). |
| `flujos` | json |  | sí | — | — | Lista JSON de los flujos que forman el tablero (de sus pasos salen las columnas). |
| `tarjeta` | json |  | sí | — | — | JSON de la tarjeta: qué se ve del tiquete (titulo, subtitulo, datos, items, pago y reloj). |
| `filtros` | json |  | sí | — | — | Lista JSON de los filtros del tablero. |
| `bactivo` | bool |  | sí | `true` | — | Indica si el tablero está activo. |
| `fhcre` | datetime |  | sí | — | — | Fecha y hora de creación del tablero. |
| `fhact` | datetime |  | sí | — | — | Fecha y hora del último cambio del tablero. |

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
| POST | `/tk/{id}/accion` | `accion` | sesión | `POST tks/{id}/accion`: corre la acción de botón que se pulsa en la tarjeta (la pieza repetible del paso). |
| GET | `/tks/s/tableros` | `tableros` | sesión | `GET tks/s/tableros`: los tableros de la empresa (los que junta sus flujos). |
| GET | `/tks/s/tablero/{tablero}` | `tablero` | sesión | `GET tks/s/tablero/{tablero}`: el tablero con sus columnas unidas, los tiquetes que ve la sesión y lo que puede hacer con cada uno. |
| PUT | `/tks/s/tableros/{tablero}` | `definirTablero` | sesión | `PUT tks/s/tableros/{tablero}`: define o cambia un tablero (sus flujos y su tarjeta) sin tocar código. |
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
| `tableros` | lista | `[]` |
| `controladores` | lista | `[]` |
| `registrarEnErrores` | sí/no | `true` |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `tks.tk` | sí | sí | todas | `prePost` · `prePut` |
| `tks.flujo` | no | no | ninguna | — |
| `tks.tipo` | no | no | ninguna | — |
| `tks.tablero` | no | no | ninguna | — |
| `tks.evento` | no | no | ninguna | — |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | ninguna | ninguna sesión |
| sesión | 18: `GET /tks/s/mis`, `GET /tks/s/catalogo`, `PUT /tks/s/catalogo/{tipo}`, `GET /tks/s/flujos`, `PUT /tks/s/flujos/{flujo}`, `POST /tk/{id}/transicion`, … | una sesión válida |
| sesión y permiso | 6: `GET /tk/{id}`, `POST /tk`, `PUT /tk/{id}`, `DELETE /tk/{id}`, `GET /tks/s`, `GET /tks/s?q=<QuerySpec>` | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/ops-tks-01.json","alt":"Diagrama er 1 de ops-tks","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":853}
```

Versión estática: [SVG](../999-Adjuntos/er/ops-tks.svg) · [PNG](../999-Adjuntos/er/ops-tks.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/ops-tks-02.json","alt":"Diagrama component-diagram 2 de ops-tks","atributos":"diagram-style=paradigm","ancho":934,"alto":413}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /tk`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-03.json","alt":"Diagrama flowchart 3 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":671}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-04.json","alt":"Diagrama sequence 4 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":601}
```

---

### list · `GET /tks/s`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-05.json","alt":"Diagrama flowchart 5 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":489}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-06.json","alt":"Diagrama sequence 6 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":492}
```

---

### mis · `GET /tks/s/mis`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-07.json","alt":"Diagrama flowchart 7 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":569}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-08.json","alt":"Diagrama sequence 8 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### catalogo · `GET /tks/s/catalogo`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-09.json","alt":"Diagrama flowchart 9 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":551}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-10.json","alt":"Diagrama sequence 10 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### tipo · `PUT /tks/s/catalogo/{tipo}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-11.json","alt":"Diagrama flowchart 11 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":733}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-12.json","alt":"Diagrama sequence 12 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### flujos · `GET /tks/s/flujos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-13.json","alt":"Diagrama flowchart 13 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":621}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-14.json","alt":"Diagrama sequence 14 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### flujo · `PUT /tks/s/flujos/{flujo}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-15.json","alt":"Diagrama flowchart 15 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":651}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-16.json","alt":"Diagrama sequence 16 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### transicion · `POST /tk/{id}/transicion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-17.json","alt":"Diagrama flowchart 17 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":651}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-18.json","alt":"Diagrama sequence 18 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### vencidos · `GET /tks/s/vencidos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-19.json","alt":"Diagrama flowchart 19 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":555}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-20.json","alt":"Diagrama sequence 20 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### historial · `GET /tk/{id}/historial`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-21.json","alt":"Diagrama flowchart 21 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":551}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-22.json","alt":"Diagrama sequence 22 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### asignacion · `POST /tk/{id}/asignacion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-23.json","alt":"Diagrama flowchart 23 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":743}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-24.json","alt":"Diagrama sequence 24 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### adopcion · `POST /tk/{id}/adopcion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-25.json","alt":"Diagrama flowchart 25 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":621}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-26.json","alt":"Diagrama sequence 26 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### estado · `POST /tk/{id}/estado`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-27.json","alt":"Diagrama flowchart 27 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":660}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-28.json","alt":"Diagrama sequence 28 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### comentario · `POST /tk/{id}/comentario`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-29.json","alt":"Diagrama flowchart 29 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":743}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-30.json","alt":"Diagrama sequence 30 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### chat · `GET /tks/s/chat`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-31.json","alt":"Diagrama flowchart 31 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":621}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-32.json","alt":"Diagrama sequence 32 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### accion · `POST /tk/{id}/accion`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-33.json","alt":"Diagrama flowchart 33 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":660}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-34.json","alt":"Diagrama sequence 34 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### tableros · `GET /tks/s/tableros`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-35.json","alt":"Diagrama flowchart 35 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":555}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-36.json","alt":"Diagrama sequence 36 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### tablero · `GET /tks/s/tablero/{tablero}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-37.json","alt":"Diagrama flowchart 37 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":604}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-38.json","alt":"Diagrama sequence 38 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":720}
```

---

### definirTablero · `PUT /tks/s/tableros/{tablero}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-39.json","alt":"Diagrama flowchart 39 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":723}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-40.json","alt":"Diagrama sequence 40 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":779}
```

---

### clasificar · `POST /tks/s/clasificar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/ops-tks-41.json","alt":"Diagrama flowchart 41 de ops-tks","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":655}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/ops-tks-42.json","alt":"Diagrama sequence 42 de ops-tks","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":790}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

const tks = createServer(tksServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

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
| `nrevision` | int | la revisión de la fila (sube en cada cambio: sirve para saber si otra persona movió el tiquete) |
| `qtotalmensajes` / `qcalificacion` | virtual | las métricas (se encienden si están los plugins de mensajes y de calificaciones) |

#### `flujos` (tabla `ops_tks_flujos`)

`iempresa` + `flujo` (pk), `nombre`, `descripcion`, `pasos` (json), `bactivo`, `fhcre`, `fhact`. Cada paso es
`{ clave, etiqueta, icono?, tono?, slaMin?, asignacion?, siguientes?, final?, mueven?, ven?, requiere?, acciones? }`: el
primero es el inicio y el último el fin. Todo lo nuevo es **opcional**: un flujo guardado hoy sigue valiendo (no hay que
migrarlo).

#### `tableros` (tabla `ops_tks_tableros`)

`iempresa` + `tablero` (pk), `nombre`, `icono`, `flujos` (json), `tarjeta` (json), `filtros` (json), `bactivo`, `fhcre`,
`fhact`. El **tablero** es dato: qué flujos lo forman (de sus pasos salen sus columnas) y qué se ve en la tarjeta
(`titulo`, `subtitulo`, `datos`, `items`, `pago`, `reloj`).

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
- **Un paso es una columna**: `icono` y `tono` (`neutral`, `brand`, `info`, `success`, `warning`, `danger`) lo pinta la
  interfaz; `mueven` son los roles que lo pueden sacar de ahí (vacío = quien tenga el permiso `tiquete.mover`) y `ven`
  son los roles que lo ven (vacío = todos los que ven el tablero).
- **El SLA estimado**: `slaMin: "estimado"` usa el estimado del tiquete (`datos.estimado_min`, el que calculó la app).
- **Las condiciones para salir** (`requiere`): `items`, `pago`, `asignado`, `nota` o `adjunto`. Las que son del tiquete las
  comprueba el servidor; las que no (como `pago`) las responde el gancho de la app (`services.condiciones`). Si falta
  una, el paso no cambia y el error dice qué falta.
- **Las acciones son piezas repetibles**: cada paso puede declarar `{ clave, etiqueta, icono?, cuando, controller,
  datos?, roles?, tono? }`, con `cuando` = `entrar`, `salir` o `boton`. Las de `entrar` y `salir` corren **una vez por
  transición**; si una falla, el paso **no cambia** y el error dice cuál fue. Las de `boton` se pulsan en la tarjeta
  (`POST tk/{id}/accion`).
- **El registro de controllers**: DER trae `tiquete.mover`, `tiquete.regresar`, `tiquete.asignar`, `tiquete.item`,
  `tiquete.comentar` y `tiquete.cancelar`; la app **añade los suyos con su Zod** (en `services.controladores`, y su clave
  en `cfg.controladores`). Un controller que **no existe se rechaza al guardar el flujo**: no queda un flujo que no se
  pueda ejecutar.
- **El tablero** es dato: `cfg.tableros` y `PUT tks/s/tableros/{tablero}` lo declaran. `GET tks/s/tablero/{tablero}`
  devuelve las **columnas unidas** (las de sus flujos), los **tiquetes que ve la sesión** (los que creó, los que tiene
  asignados y los de su rol o grupo, y solo de las columnas que su rol puede ver) y, **por tarjeta**, lo que puede hacer
  con ella (la interfaz solo lo refleja: el permiso se comprueba en la ruta y en el controller).
- **El conflicto**: dos personas mueven el mismo tiquete a la vez. La fila se **reclama** (comparación y escritura
  atómicas sobre `nrevision`): gana una y las otras reciben **409 con el estado de ahora** (`estado`, `paso` y
  `revision`). Quien mueve con la revisión vieja recibe el mismo 409.
- **El catálogo es declarativo**: `cfg.tipos` y `PUT tks/s/catalogo/{tipo}`; `datos` se valida contra los campos del tipo
  (los requeridos existen y cada valor respeta su tipo y sus opciones). Un tipo nuevo no toca código.
- **La asignación decide quién ve qué**: `jasignados` con usuarios, roles y grupos; `*` en grupos significa "todos".
- **El aislamiento es por empresa**: si la sesión trae `iempresa` (del `services.contexto` o de la cabecera), las
  consultas y las filas se limitan a esa empresa; un tiquete de otra empresa es 404.
- **La baja es lógica**: `DELETE` archiva (`bactivo` false) y la fila nunca se borra.
- **`iexterno` hace el alta idempotente** (el bot puede repetirla).
- **La clasificación de reportes es de DER y la usa cualquier app**: `clasificarReporte` (`ops-tks/fns/clasificacion.ts`) decide,
  sin modelo ni red, si un reporte es un TIQUETE (lo resuelve una persona) o un ERROR del sistema, y devuelve el motivo,
  las señales y el criterio. Una app que necesite lo mismo importa la función (y `fechaDeTk` para validar fechas) en vez
  de copiarla: el CRM borró su copia y consume esta. Lo propio de cada empresa se pasa como configuración o como
  contexto de la petición, nunca dentro de la función.

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `GET/POST/PUT/DELETE tk?` | sesión | el CRUD del tiquete (el verbo es el método HTTP) |
| `GET tks` · `GET tks?q=` | sesión | la lista y la consulta |
| `GET tks/s/mis` | sesión | los tiquetes que la sesión ve (creador o asignado por usuario, rol o grupo) |
| `GET tks/s/flujos` | sesión | los flujos de la empresa con sus pasos |
| `PUT tks/s/flujos/{flujo}` | sesión | define o cambia un flujo (los pasos, en orden) |
| `POST tk/{id}/transicion` | sesión | avanza el tiquete al paso que su flujo permite (comprueba las condiciones, corre las acciones y renueva el SLA) |
| `POST tk/{id}/accion` | sesión | corre la acción de botón que se pulsa en la tarjeta (la pieza repetible del paso) |
| `GET tks/s/tableros` | sesión | los tableros de la empresa |
| `PUT tks/s/tableros/{tablero}` | sesión | define o cambia un tablero (sus flujos y su tarjeta) |
| `GET tks/s/tablero/{tablero}` | sesión | el tablero con sus columnas unidas, los tiquetes que ve la sesión y lo que puede hacer con cada uno |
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
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"] } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

Cliente:

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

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

`tests/plugins/ops-tks/tks-flujos.test.ts`: los flujos declarados por la app (dos: uno de entrega y otro distinto), el paso
inicial, la transición validada contra el flujo, el SLA que vence, la asignación al entrar en un paso y el historial con
actor, nota y adjuntos.

`tests/plugins/ops-tks/tks-migracion.test.ts`: los reportes del plugin eliminado se copian a tiquetes y su tabla se borra.

`tests/plugins/ops-tks/tks-tableros.test.ts`: el mismo código mueve un flujo de cocina y otro de limpieza (los dos
definidos solo como JSON), el tablero junta las columnas y dice qué puede hacer la sesión, un controller que no existe
se rechaza al guardar el flujo, las acciones de entrar y de salir corren una vez (y si una falla el paso no cambia), las
condiciones se comprueban (las de la app las responde su gancho), cincuenta movimientos a la vez dan una transición y
cuarenta y nueve rechazos limpios, y un flujo guardado sin las columnas nuevas sigue valiendo.

`tests/plugins/ops-tks/tks-clasificacion.test.ts`: textos variados dan el mismo veredicto, con su motivo y sus señales,
dos veces seguidas; la telemetría con HTTP 5xx o con traza manda; sin crear no se crea nada; y lo que resuelve una
persona deja un tiquete mientras que un fallo del sistema no.

### Frontera con la app

El **catálogo por empresa** (los tipos, sus estados y sus campos), los **flujos** (los pasos, su SLA, sus roles y sus
condiciones) y los **tableros** (las columnas que juntan) son lo que hace que el plugin sirva para un hotel y para una
pizzería sin cambiar una línea. Lo que es de tu app: el tipo de tiquete que necesitas, sus estados y sus campos (se
declaran en JSON, en `cfg.tipos` o por API), las **piezas propias** (tus controllers, con tu Zod, en
`services.controladores`) y las **condiciones que no son del tiquete** (tu gancho `services.condiciones`, para el
`pago`), y las reglas de tu negocio (el precio, el cobro, el despacho).

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `070-Tks`, `150-Reportes`.

## Código

La carpeta del plugin es `src/03-plugins/05-operacion-y-pagos/ops-tks/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
