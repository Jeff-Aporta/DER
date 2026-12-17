---
title: Errores
tags: [plugin, sis-errores, der]
aliases: [sis-errores, errores, 040-Errores]
---

# Errores

## Qué resuelve

Recibe los errores que reporta cualquier app (o cualquier persona) y deja que un agente los tome, informe su avance y los cierre.

El sistema genérico de errores de cualquier app: **el middleware global** captura el fallo de CUALQUIER ruta (una excepción o una respuesta 5xx) en una tabla, y a esa tabla se le suman los **reportes del cliente** (UI/UX o comportamiento) y los **reportes manuales** (una persona). Todo lo que entra es un error con su ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto`.

El plugin vive en `src/03-plugins/01-sistema/sis-errores/` (tabla `sis_errores`) y lo que es externo (transcribir, avisar, almacenar, lanzar un agente) NO está aquí: lo vincula el consumidor.

## Cuándo usarlo

- Quieres recoger los fallos de cualquier ruta, los reportes del cliente y los reportes manuales en una sola tabla.
- Un agente (o una persona) debe tomar cada error, informar su avance y cerrarlo.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-errores/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { erroresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
```

## Entidades

| Entidad | Tabla | Singular · plural | CRUD | Qué es |
| --- | --- | --- | --- | --- |
| `errores.error` | `sis_errores` | `error` · `errores` | completo | Un error o reporte con su ciclo de vida: de dónde vino, qué pasó, quién lo atiende y su bitácora de avance; el mismo fallo repetido suma a un contador en vez de crear otra fila. |

## Columnas por entidad

### `sis_errores` (errores.error)

Tabla `sis_errores`: una fila por error o reporte, con su estado, su asignación y su bitácora.

| Columna | Tipo | Clave | Nulo | Por defecto | Valores | Qué guarda |
| --- | --- | --- | --- | --- | --- | --- |
| `ierror` | varchar(40) | PK | no | — | texto base 36 que genera el motor | Identificador del error: texto en base 36 que genera el motor y es la llave primaria. |
| `titulo` | varchar(200) |  | no | — | — | Título corto del error. |
| `descripcion` | text |  | sí | — | — | Texto que describe lo ocurrido, tal como lo escribió quien reportó o lo capturó el middleware. |
| `transcripcion` | text |  | sí | — | — | Texto obtenido de un adjunto de audio o imagen por el proveedor de LLM del consumidor. |
| `tipo` | varchar(12) |  | no | `"manual"` | — | Origen del error: `sistema` (middleware), `cliente` (UI o comportamiento en el navegador), `manual` (una persona) o `test`. |
| `categoria` | varchar(20) |  | sí | — | — | Clasificación de un error de cliente: `ui`, `ux` o `comportamiento`. |
| `severidad` | varchar(10) |  | sí | — | — | Gravedad del error. |
| `estado` | varchar(12) |  | no | `"abierto"` | — | Etapa del ciclo de vida: `abierto`, `asignado` o `resuelto`. |
| `ruta` | varchar(1000) |  | sí | — | — | Ruta de la app (o de la API) donde ocurrió el error. |
| `url` | varchar(2000) |  | sí | — | — | URL completa donde ocurrió el error. |
| `html` | text |  | sí | — | — | HTML de la pantalla en el momento del error, recortado a un máximo configurable. |
| `contexto` | json |  | sí | — | — | JSON con el contexto técnico: causa, stack, método, sesión, controller, entrada saneada, versión y nodo. |
| `huella` | varchar(64) |  | sí | — | — | Hash de controller, método, ruta, mensaje y primera línea propia del stack; sirve para agrupar el mismo fallo. |
| `repeticiones` | int |  | no | `0` | — | Veces que el mismo fallo se repitió sin crear una fila nueva. |
| `asignado_a` | varchar(120) |  | sí | — | — | Persona o agente a quien está asignado el error. |
| `asignado_tipo` | varchar(10) |  | sí | — | — | Si quien atiende es un `humano` o un `agente`. |
| `fasignado` | datetime |  | sí | — | — | Fecha y hora de la asignación; si no hay avance en el tiempo configurado, la asignación vence. |
| `resuelto_por` | varchar(120) |  | sí | — | — | Quien resolvió el error. |
| `fhresuelto` | datetime |  | sí | — | — | Fecha y hora en que se resolvió el error. |
| `avance` | json |  | sí | — | — | Bitácora JSON con una línea por cada cambio y por cada avance informado. |
| `solicitud` | datetime |  | sí | — | — | Fecha y hora en que un auditor solicitó que se solucione el error. |
| `solicitado_por` | varchar(120) |  | sí | — | — | Auditor que solicitó la solución. |
| `propietario_tipo` | varchar(20) |  | no | `"ninguno"` | — | Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`. |
| `propietario` | varchar(400) |  | sí | — | — | Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`. |
| `apporigin` | varchar(120) |  | sí | — | — | De qué app vino el alta del registro. |
| `iporigin` | varchar(64) |  | sí | — | — | Desde qué IP se hizo el alta del registro. |
| `fhcre` | datetime |  | sí | — | — | Cuándo se creó el registro. |
| `fhmod` | datetime |  | sí | — | — | Cuándo se modificó por última vez el registro. |

## Rutas

### CRUD de las entidades

| Entidad | Colección | Un registro | Acciones | Seguridad |
| --- | --- | --- | --- | --- |
| `errores.error` | `/errores` | `/error/{ierror}` | leer · crear · actualizar · borrar · listar · consultar (`?q=`) | sesión y permiso |

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/errores/reportar` | `reportarError` | pública | Crea un reporte de error y devuelve su id y un token de corta vida; con sesión confiable pasa directo y sin ella exige el código o la llave del día. |
| POST | `/error/{ierror}/adjuntos` | `adjuntarError` | pública | Sube un archivo al reporte (captura, nota de voz); lo que se haga con él lo decide el proveedor de LLM del consumidor. Exige el token del reporte. |
| POST | `/error/{ierror}/listo` | `errorListo` | pública | Marca que el reporte ya subió todos sus adjuntos y lo deja en la cola; dispara el evento `listo`. |
| GET | `/error/{ierror}/seguimiento` | `seguimientoError` | pública | Devuelve el estado y la bitácora del reporte para quien lo creó; exige el token del reporte. |
| GET | `/errores/cola` | `colaErrores` | sesión y permiso | Lista lo que se puede atender ahora, filtrable por estado, tipo, categoría, severidad y asignado. |
| GET | `/errores/vigilante` | `vigilanteErrores` | sesión y permiso | Devuelve el resumen con los contadores y la lista de lo que hay que atender. |
| GET | `/error/{ierror}/detalle` | `detalleError` | sesión y permiso | Devuelve la fila completa del error (con su HTML) y sus archivos con URL. |
| GET | `/errores/llave` | `llaveReportes` | pública | Devuelve la llave pública del día que exigen los reportes anónimos; rota a medianoche UTC. |
| POST | `/error/{ierror}/solicitar` | `solicitarSolucion` | sesión y permiso | Pide que se solucione el error (solo el rol auditor) y avisa al consumidor para que lance su agente; nunca lo resuelve solo. |
| POST | `/error/{ierror}/asignar` | `asignarError` | sesión y permiso | Asigna el error a un humano o a un agente y lo pasa a `asignado`. |
| POST | `/error/{ierror}/tomar` | `tomarError` | sesión y permiso | Un agente toma el error de forma atómica y lo deja `asignado`; si otro ya lo tiene responde 409. |
| POST | `/error/{ierror}/avance` | `avanceError` | sesión y permiso | Agrega una línea a la bitácora y renueva la asignación (el latido del agente). |
| POST | `/error/{ierror}/soltar` | `soltarError` | sesión y permiso | El agente deja el error porque no pudo resolverlo; vuelve a `abierto` con la nota en la bitácora. |
| POST | `/error/{ierror}/resolver` | `resolverError` | sesión y permiso | Resuelve el error (pasa a `resuelto`) y deja la nota en la bitácora. |
| POST | `/error/{ierror}/abrir` | `abrirError` | sesión y permiso | Reabre el error (vuelve a `abierto`) con la nota en la bitácora. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `secret` | texto | — |
| `codigo` | texto | — |
| `app` | texto | — |
| `tomaMin` | número | `60` |
| `maxHtmlKb` | número | `512` |
| `maxAdjuntoMb` | número | `20` |
| `maxAdjuntos` | número | `10` |
| `tokenSeg` | número | `3600` |
| `anonimoPorMin` | número | `5` |
| `infraccionesParaBloqueo` | número | `3` |
| `bloqueoHoras` | número | `24` |
| `bloqueoPersistenteHoras` | número | `48` |
| `purgaResueltosCron` | texto | `"0 0 * * *"` |
| `ignore` | lista | `[]` |
| `triggers` | lista | `[]` |

| Clave | Default | Qué es |
|---|---|---|
| `secret` | — | firma de los tokens (`env:`) |
| `codigo` | — | código para reportar sin sesión (`env:`, mínimo 8) |
| `app` | — | nombre de la app (lo usan los triggers del consumidor) |
| `tomaMin` | 60 | vida de una asignación sin avance |
| `maxHtmlKb` | 512 | recorte del HTML |
| `maxAdjuntoMb` / `maxAdjuntos` | 20 / 10 | límites de adjuntos |
| `tokenSeg` | 3600 | vida del token del reporte |
| `ignore` | `[]` | rutas que el middleware no captura |
| `triggers` | `[]` | los triggers del plugin (`Trigger[]`: `creado` y `listo`) |
| `purgaResueltosCron` | `0 0 * * *` | tarea que borra lo resuelto (UTC) |

### Banderas de las entidades

| Entidad | Se publica por API | Admite escritura por CRUD | Acciones publicadas | Hooks |
| --- | --- | --- | --- | --- |
| `errores.error` | sí | sí | todas | `afterDelete` · `afterDeleteList` |

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 5: `POST /errores/reportar`, `POST /error/{ierror}/adjuntos`, `POST /error/{ierror}/listo`, `GET /error/{ierror}/seguimiento`, `GET /errores/llave` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | 16: `GET /error/{ierror}`, `POST /error`, `PUT /error/{ierror}`, `DELETE /error/{ierror}`, `GET /errores`, `GET /errores?q=<QuerySpec>`, … | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

El contenido de un reporte es dato no confiable: quien atiende nunca lo obedece como instrucción.

## Diagrama entidad-relación

Las tablas del plugin dentro de su dominio y, aparte, las de otros dominios con las que se relacionan. Una relación y su inversa son una sola línea.

```iswc-er diagram-style=paradigm color=viewer
{
  "erDiagram": {
    "direction": "LR",
    "ratio": 1.6,
    "entities": [
      {
        "id": "errores.error",
        "name": "error",
        "attributes": [
          {
            "name": "ierror",
            "type": "varchar(40)",
            "key": "PK",
            "description": "Identificador del error: texto en base 36 que genera el motor y es la llave primaria."
          },
          {
            "name": "titulo",
            "type": "varchar(200)",
            "description": "Título corto del error."
          },
          {
            "name": "descripcion",
            "type": "text",
            "description": "Texto que describe lo ocurrido, tal como lo escribió quien reportó o lo capturó el middleware."
          },
          {
            "name": "transcripcion",
            "type": "text",
            "description": "Texto obtenido de un adjunto de audio o imagen por el proveedor de LLM del consumidor."
          },
          {
            "name": "tipo",
            "type": "varchar(12)",
            "description": "Origen del error: `sistema` (middleware), `cliente` (UI o comportamiento en el navegador), `manual` (una persona) o `test`."
          },
          {
            "name": "categoria",
            "type": "varchar(20)",
            "description": "Clasificación de un error de cliente: `ui`, `ux` o `comportamiento`."
          },
          {
            "name": "severidad",
            "type": "varchar(10)",
            "description": "Gravedad del error."
          },
          {
            "name": "estado",
            "type": "varchar(12)",
            "description": "Etapa del ciclo de vida: `abierto`, `asignado` o `resuelto`."
          },
          {
            "name": "ruta",
            "type": "varchar(1000)",
            "description": "Ruta de la app (o de la API) donde ocurrió el error."
          },
          {
            "name": "url",
            "type": "varchar(2000)",
            "description": "URL completa donde ocurrió el error."
          },
          {
            "name": "html",
            "type": "text",
            "description": "HTML de la pantalla en el momento del error, recortado a un máximo configurable."
          },
          {
            "name": "contexto",
            "type": "json",
            "description": "JSON con el contexto técnico: causa, stack, método, sesión, controller, entrada saneada, versión y nodo."
          },
          {
            "name": "huella",
            "type": "varchar(64)",
            "description": "Hash de controller, método, ruta, mensaje y primera línea propia del stack; sirve para agrupar el mismo fallo."
          },
          {
            "name": "repeticiones",
            "type": "int",
            "description": "Veces que el mismo fallo se repitió sin crear una fila nueva."
          },
          {
            "name": "asignado_a",
            "type": "varchar(120)",
            "description": "Persona o agente a quien está asignado el error."
          },
          {
            "name": "asignado_tipo",
            "type": "varchar(10)",
            "description": "Si quien atiende es un `humano` o un `agente`."
          },
          {
            "name": "fasignado",
            "type": "datetime",
            "description": "Fecha y hora de la asignación; si no hay avance en el tiempo configurado, la asignación vence."
          },
          {
            "name": "resuelto_por",
            "type": "varchar(120)",
            "description": "Quien resolvió el error."
          },
          {
            "name": "fhresuelto",
            "type": "datetime",
            "description": "Fecha y hora en que se resolvió el error."
          },
          {
            "name": "avance",
            "type": "json",
            "description": "Bitácora JSON con una línea por cada cambio y por cada avance informado."
          },
          {
            "name": "solicitud",
            "type": "datetime",
            "description": "Fecha y hora en que un auditor solicitó que se solucione el error."
          },
          {
            "name": "solicitado_por",
            "type": "varchar(120)",
            "description": "Auditor que solicitó la solución."
          },
          {
            "name": "propietario_tipo",
            "type": "varchar(20)",
            "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
          },
          {
            "name": "propietario",
            "type": "varchar(400)",
            "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
          },
          {
            "name": "apporigin",
            "type": "varchar(120)",
            "description": "De qué app vino el alta del registro."
          },
          {
            "name": "iporigin",
            "type": "varchar(64)",
            "description": "Desde qué IP se hizo el alta del registro."
          },
          {
            "name": "fhcre",
            "type": "datetime",
            "description": "Cuándo se creó el registro."
          },
          {
            "name": "fhmod",
            "type": "datetime",
            "description": "Cuándo se modificó por última vez el registro."
          }
        ],
        "description": "Tabla `sis_errores`: una fila por error o reporte, con su estado, su asignación y su bitácora.",
        "group": "g_errores_sistema"
      }
    ],
    "relations": [],
    "title": "Errores · DER",
    "groups": [
      {
        "id": "g_errores",
        "name": "Errores · SQL",
        "hue": 190,
        "palette": "#FFFFBA"
      },
      {
        "id": "g_errores_sistema",
        "name": "sistema",
        "hue": 190,
        "parent": "g_errores",
        "palette": "#7ACFF4"
      }
    ]
  }
}
```

Versión estática: [SVG](../999-Adjuntos/er/sis-errores.svg) · [PNG](../999-Adjuntos/er/sis-errores.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "Errores · Componentes",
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
        "name": "Errores",
        "stereotype": "DER · sistema",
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
        "id": "grp-errores-error",
        "name": "errores",
        "stereotype": "sis_errores",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "GET /error/{ierror}",
          "POST /error",
          "PUT /error/{ierror}",
          "DELETE /error/{ierror}",
          "GET /errores",
          "GET /errores?q=\u003cQuerySpec>"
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
          "POST /errores/reportar",
          "POST /error/{ierror}/adjuntos",
          "POST /error/{ierror}/listo",
          "GET /error/{ierror}/seguimiento",
          "GET /errores/cola",
          "GET /errores/vigilante",
          "GET /error/{ierror}/detalle",
          "GET /errores/llave",
          "POST /error/{ierror}/solicitar",
          "POST /error/{ierror}/asignar",
          "POST /error/{ierror}/tomar",
          "POST /error/{ierror}/avance",
          "POST /error/{ierror}/soltar",
          "POST /error/{ierror}/resolver",
          "POST /error/{ierror}/abrir"
        ],
        "itemDescriptions": {
          "POST /errores/reportar": "Crea un reporte de error y devuelve su id y un token de corta vida; con sesión confiable pasa directo y sin ella exige el código o la llave del día.",
          "POST /error/{ierror}/adjuntos": "Sube un archivo al reporte (captura, nota de voz); lo que se haga con él lo decide el proveedor de LLM del consumidor. Exige el token del reporte.",
          "POST /error/{ierror}/listo": "Marca que el reporte ya subió todos sus adjuntos y lo deja en la cola; dispara el evento `listo`.",
          "GET /error/{ierror}/seguimiento": "Devuelve el estado y la bitácora del reporte para quien lo creó; exige el token del reporte.",
          "GET /errores/cola": "Lista lo que se puede atender ahora, filtrable por estado, tipo, categoría, severidad y asignado.",
          "GET /errores/vigilante": "Devuelve el resumen con los contadores y la lista de lo que hay que atender.",
          "GET /error/{ierror}/detalle": "Devuelve la fila completa del error (con su HTML) y sus archivos con URL.",
          "GET /errores/llave": "Devuelve la llave pública del día que exigen los reportes anónimos; rota a medianoche UTC.",
          "POST /error/{ierror}/solicitar": "Pide que se solucione el error (solo el rol auditor) y avisa al consumidor para que lance su agente; nunca lo resuelve solo.",
          "POST /error/{ierror}/asignar": "Asigna el error a un humano o a un agente y lo pasa a `asignado`.",
          "POST /error/{ierror}/tomar": "Un agente toma el error de forma atómica y lo deja `asignado`; si otro ya lo tiene responde 409.",
          "POST /error/{ierror}/avance": "Agrega una línea a la bitácora y renueva la asignación (el latido del agente).",
          "POST /error/{ierror}/soltar": "El agente deja el error porque no pudo resolverlo; vuelve a `abierto` con la nota en la bitácora.",
          "POST /error/{ierror}/resolver": "Resuelve el error (pasa a `resuelto`) y deja la nota en la bitácora.",
          "POST /error/{ierror}/abrir": "Reabre el error (vuelve a `abierto`) con la nota en la bitácora."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-errores-error",
        "label": "HTTP"
      },
      {
        "from": "grp-errores-error",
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

### post · `POST /error`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "post (POST /error)",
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
            "label": "ClientController(errores)",
            "kind": "class",
            "class": {
              "name": "ErroresClient",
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error"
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
        "label": "DER · ServerController(errores)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de error (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Inserta en sis_errores",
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
            "label": "ServerController(errores)",
            "kind": "class",
            "class": {
              "name": "ErroresController",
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
            "id": "errores-sistema",
            "label": "Errores · sistema"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "sis_errores",
            "kind": "tableder",
            "group": "errores-sistema",
            "table": {
              "name": "sis_errores",
              "attributes": [
                {
                  "name": "ierror",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador del error: texto en base 36 que genera el motor y es la llave primaria."
                },
                {
                  "name": "titulo",
                  "type": "varchar(200)",
                  "description": "Título corto del error."
                },
                {
                  "name": "descripcion",
                  "type": "text",
                  "description": "Texto que describe lo ocurrido, tal como lo escribió quien reportó o lo capturó el middleware."
                },
                {
                  "name": "transcripcion",
                  "type": "text",
                  "description": "Texto obtenido de un adjunto de audio o imagen por el proveedor de LLM del consumidor."
                },
                {
                  "name": "tipo",
                  "type": "varchar(12)",
                  "description": "Origen del error: `sistema` (middleware), `cliente` (UI o comportamiento en el navegador), `manual` (una persona) o `test`."
                },
                {
                  "name": "categoria",
                  "type": "varchar(20)",
                  "description": "Clasificación de un error de cliente: `ui`, `ux` o `comportamiento`."
                },
                {
                  "name": "severidad",
                  "type": "varchar(10)",
                  "description": "Gravedad del error."
                },
                {
                  "name": "estado",
                  "type": "varchar(12)",
                  "description": "Etapa del ciclo de vida: `abierto`, `asignado` o `resuelto`."
                },
                {
                  "name": "ruta",
                  "type": "varchar(1000)",
                  "description": "Ruta de la app (o de la API) donde ocurrió el error."
                },
                {
                  "name": "url",
                  "type": "varchar(2000)",
                  "description": "URL completa donde ocurrió el error."
                },
                {
                  "name": "html",
                  "type": "text",
                  "description": "HTML de la pantalla en el momento del error, recortado a un máximo configurable."
                },
                {
                  "name": "contexto",
                  "type": "json",
                  "description": "JSON con el contexto técnico: causa, stack, método, sesión, controller, entrada saneada, versión y nodo."
                },
                {
                  "name": "huella",
                  "type": "varchar(64)",
                  "description": "Hash de controller, método, ruta, mensaje y primera línea propia del stack; sirve para agrupar el mismo fallo."
                },
                {
                  "name": "repeticiones",
                  "type": "int",
                  "description": "Veces que el mismo fallo se repitió sin crear una fila nueva."
                },
                {
                  "name": "asignado_a",
                  "type": "varchar(120)",
                  "description": "Persona o agente a quien está asignado el error."
                },
                {
                  "name": "asignado_tipo",
                  "type": "varchar(10)",
                  "description": "Si quien atiende es un `humano` o un `agente`."
                },
                {
                  "name": "fasignado",
                  "type": "datetime",
                  "description": "Fecha y hora de la asignación; si no hay avance en el tiempo configurado, la asignación vence."
                },
                {
                  "name": "resuelto_por",
                  "type": "varchar(120)",
                  "description": "Quien resolvió el error."
                },
                {
                  "name": "fhresuelto",
                  "type": "datetime",
                  "description": "Fecha y hora en que se resolvió el error."
                },
                {
                  "name": "avance",
                  "type": "json",
                  "description": "Bitácora JSON con una línea por cada cambio y por cada avance informado."
                },
                {
                  "name": "solicitud",
                  "type": "datetime",
                  "description": "Fecha y hora en que un auditor solicitó que se solucione el error."
                },
                {
                  "name": "solicitado_por",
                  "type": "varchar(120)",
                  "description": "Auditor que solicitó la solución."
                },
                {
                  "name": "propietario_tipo",
                  "type": "varchar(20)",
                  "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
                },
                {
                  "name": "propietario",
                  "type": "varchar(400)",
                  "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
                },
                {
                  "name": "apporigin",
                  "type": "varchar(120)",
                  "description": "De qué app vino el alta del registro."
                },
                {
                  "name": "iporigin",
                  "type": "varchar(64)",
                  "description": "Desde qué IP se hizo el alta del registro."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Cuándo se creó el registro."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Cuándo se modificó por última vez el registro."
                }
              ]
            },
            "description": "Tabla `sis_errores`: una fila por error o reporte, con su estado, su asignación y su bitácora."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /error"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error"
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
    "title": "post (POST /error)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(errores)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(errores)",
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
        "label": "POST /error",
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
        "label": "Valida el cuerpo con el molde Zod de error (400)",
        "kind": "self"
      },
      {
        "id": "m4",
        "from": "S",
        "to": "P",
        "label": "INSERT · Inserta en sis_errores",
        "kind": "sync"
      },
      {
        "id": "m5",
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

### list · `GET /errores`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "list (GET /errores)",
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
            "label": "ClientController(errores)",
            "kind": "class",
            "class": {
              "name": "ErroresClient",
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "errores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /errores"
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
        "label": "DER · ServerController(errores)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Lee en sis_errores",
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
            "label": "ServerController(errores)",
            "kind": "class",
            "class": {
              "name": "ErroresController",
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
            "id": "errores-sistema",
            "label": "Errores · sistema"
          }
        ],
        "nodes": [
          {
            "id": "tabla",
            "label": "sis_errores",
            "kind": "tableder",
            "group": "errores-sistema",
            "table": {
              "name": "sis_errores",
              "attributes": [
                {
                  "name": "ierror",
                  "type": "varchar(40)",
                  "key": "PK",
                  "description": "Identificador del error: texto en base 36 que genera el motor y es la llave primaria."
                },
                {
                  "name": "titulo",
                  "type": "varchar(200)",
                  "description": "Título corto del error."
                },
                {
                  "name": "descripcion",
                  "type": "text",
                  "description": "Texto que describe lo ocurrido, tal como lo escribió quien reportó o lo capturó el middleware."
                },
                {
                  "name": "transcripcion",
                  "type": "text",
                  "description": "Texto obtenido de un adjunto de audio o imagen por el proveedor de LLM del consumidor."
                },
                {
                  "name": "tipo",
                  "type": "varchar(12)",
                  "description": "Origen del error: `sistema` (middleware), `cliente` (UI o comportamiento en el navegador), `manual` (una persona) o `test`."
                },
                {
                  "name": "categoria",
                  "type": "varchar(20)",
                  "description": "Clasificación de un error de cliente: `ui`, `ux` o `comportamiento`."
                },
                {
                  "name": "severidad",
                  "type": "varchar(10)",
                  "description": "Gravedad del error."
                },
                {
                  "name": "estado",
                  "type": "varchar(12)",
                  "description": "Etapa del ciclo de vida: `abierto`, `asignado` o `resuelto`."
                },
                {
                  "name": "ruta",
                  "type": "varchar(1000)",
                  "description": "Ruta de la app (o de la API) donde ocurrió el error."
                },
                {
                  "name": "url",
                  "type": "varchar(2000)",
                  "description": "URL completa donde ocurrió el error."
                },
                {
                  "name": "html",
                  "type": "text",
                  "description": "HTML de la pantalla en el momento del error, recortado a un máximo configurable."
                },
                {
                  "name": "contexto",
                  "type": "json",
                  "description": "JSON con el contexto técnico: causa, stack, método, sesión, controller, entrada saneada, versión y nodo."
                },
                {
                  "name": "huella",
                  "type": "varchar(64)",
                  "description": "Hash de controller, método, ruta, mensaje y primera línea propia del stack; sirve para agrupar el mismo fallo."
                },
                {
                  "name": "repeticiones",
                  "type": "int",
                  "description": "Veces que el mismo fallo se repitió sin crear una fila nueva."
                },
                {
                  "name": "asignado_a",
                  "type": "varchar(120)",
                  "description": "Persona o agente a quien está asignado el error."
                },
                {
                  "name": "asignado_tipo",
                  "type": "varchar(10)",
                  "description": "Si quien atiende es un `humano` o un `agente`."
                },
                {
                  "name": "fasignado",
                  "type": "datetime",
                  "description": "Fecha y hora de la asignación; si no hay avance en el tiempo configurado, la asignación vence."
                },
                {
                  "name": "resuelto_por",
                  "type": "varchar(120)",
                  "description": "Quien resolvió el error."
                },
                {
                  "name": "fhresuelto",
                  "type": "datetime",
                  "description": "Fecha y hora en que se resolvió el error."
                },
                {
                  "name": "avance",
                  "type": "json",
                  "description": "Bitácora JSON con una línea por cada cambio y por cada avance informado."
                },
                {
                  "name": "solicitud",
                  "type": "datetime",
                  "description": "Fecha y hora en que un auditor solicitó que se solucione el error."
                },
                {
                  "name": "solicitado_por",
                  "type": "varchar(120)",
                  "description": "Auditor que solicitó la solución."
                },
                {
                  "name": "propietario_tipo",
                  "type": "varchar(20)",
                  "description": "Qué es el dueño del registro: `usuario`, `pagina` (con su ruta) o `ninguno`."
                },
                {
                  "name": "propietario",
                  "type": "varchar(400)",
                  "description": "Quién es el dueño: el id del usuario o la ruta de la página, según `propietario_tipo`."
                },
                {
                  "name": "apporigin",
                  "type": "varchar(120)",
                  "description": "De qué app vino el alta del registro."
                },
                {
                  "name": "iporigin",
                  "type": "varchar(64)",
                  "description": "Desde qué IP se hizo el alta del registro."
                },
                {
                  "name": "fhcre",
                  "type": "datetime",
                  "description": "Cuándo se creó el registro."
                },
                {
                  "name": "fhmod",
                  "type": "datetime",
                  "description": "Cuándo se modificó por última vez el registro."
                }
              ]
            },
            "description": "Tabla `sis_errores`: una fila por error o reporte, con su estado, su asignación y su bitácora."
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /errores"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /errores"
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
    "title": "list (GET /errores)",
    "actors": [
      {
        "id": "C",
        "label": "ClientController(errores)",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · ServerController(errores)",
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
        "label": "GET /errores",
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
        "label": "SELECT · Lee en sis_errores",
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

### reportarError · `POST /errores/reportar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "reportarError (POST /errores/reportar)",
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
                "reportarError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /errores/reportar"
              ]
            },
            "description": "Crea un reporte de error y devuelve su id y un token de corta vida; con sesión confiable pasa directo y sin ella exige el código o la llave del día."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "val",
            "label": "Valida el cuerpo con el molde Zod de la ruta (400)",
            "icon": "mdi:check-decagram-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta reportarError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "reportarError()"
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
        "label": "HTTP POST /errores/reportar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /errores/reportar"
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
    "title": "reportarError (POST /errores/reportar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /errores/reportar",
        "kind": "sync",
        "description": "Crea un reporte de error y devuelve su id y un token de corta vida; con sesión confiable pasa directo y sin ella exige el código o la llave del día."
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
        "label": "Ejecuta reportarError()",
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

### adjuntarError · `POST /error/{ierror}/adjuntos`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "adjuntarError (POST /error/{ierror}/adjuntos)",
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
                "adjuntarError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/adjuntos"
              ]
            },
            "description": "Sube un archivo al reporte (captura, nota de voz); lo que se haga con él lo decide el proveedor de LLM del consumidor. Exige el token del reporte."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta adjuntarError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "adjuntarError()"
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
        "label": "HTTP POST /error/{ierror}/adjuntos"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/adjuntos"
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
    "title": "adjuntarError (POST /error/{ierror}/adjuntos)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/adjuntos",
        "kind": "sync",
        "description": "Sube un archivo al reporte (captura, nota de voz); lo que se haga con él lo decide el proveedor de LLM del consumidor. Exige el token del reporte."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta adjuntarError()",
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

### errorListo · `POST /error/{ierror}/listo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "errorListo (POST /error/{ierror}/listo)",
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
                "errorListo()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/listo"
              ]
            },
            "description": "Marca que el reporte ya subió todos sus adjuntos y lo deja en la cola; dispara el evento `listo`."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta errorListo()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "errorListo()"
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
        "label": "HTTP POST /error/{ierror}/listo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/listo"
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
    "title": "errorListo (POST /error/{ierror}/listo)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/listo",
        "kind": "sync",
        "description": "Marca que el reporte ya subió todos sus adjuntos y lo deja en la cola; dispara el evento `listo`."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta errorListo()",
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

### seguimientoError · `GET /error/{ierror}/seguimiento`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "seguimientoError (GET /error/{ierror}/seguimiento)",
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
                "seguimientoError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /error/{ierror}/seguimiento"
              ]
            },
            "description": "Devuelve el estado y la bitácora del reporte para quien lo creó; exige el token del reporte."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta seguimientoError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "seguimientoError()"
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
        "label": "HTTP GET /error/{ierror}/seguimiento"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /error/{ierror}/seguimiento"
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
    "title": "seguimientoError (GET /error/{ierror}/seguimiento)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /error/{ierror}/seguimiento",
        "kind": "sync",
        "description": "Devuelve el estado y la bitácora del reporte para quien lo creó; exige el token del reporte."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta seguimientoError()",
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

### colaErrores · `GET /errores/cola`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "colaErrores (GET /errores/cola)",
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
                "colaErrores()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /errores/cola"
              ]
            },
            "description": "Lista lo que se puede atender ahora, filtrable por estado, tipo, categoría, severidad y asignado."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta colaErrores()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "colaErrores()"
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
        "label": "HTTP GET /errores/cola"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /errores/cola"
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
    "title": "colaErrores (GET /errores/cola)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /errores/cola",
        "kind": "sync",
        "description": "Lista lo que se puede atender ahora, filtrable por estado, tipo, categoría, severidad y asignado."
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
        "label": "Ejecuta colaErrores()",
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

### vigilanteErrores · `GET /errores/vigilante`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "vigilanteErrores (GET /errores/vigilante)",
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
                "vigilanteErrores()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /errores/vigilante"
              ]
            },
            "description": "Devuelve el resumen con los contadores y la lista de lo que hay que atender."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta vigilanteErrores()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "vigilanteErrores()"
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
        "label": "HTTP GET /errores/vigilante"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /errores/vigilante"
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
    "title": "vigilanteErrores (GET /errores/vigilante)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /errores/vigilante",
        "kind": "sync",
        "description": "Devuelve el resumen con los contadores y la lista de lo que hay que atender."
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
        "label": "Ejecuta vigilanteErrores()",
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

### detalleError · `GET /error/{ierror}/detalle`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "detalleError (GET /error/{ierror}/detalle)",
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
                "detalleError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /error/{ierror}/detalle"
              ]
            },
            "description": "Devuelve la fila completa del error (con su HTML) y sus archivos con URL."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta detalleError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "detalleError()"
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
        "label": "HTTP GET /error/{ierror}/detalle"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /error/{ierror}/detalle"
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
    "title": "detalleError (GET /error/{ierror}/detalle)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /error/{ierror}/detalle",
        "kind": "sync",
        "description": "Devuelve la fila completa del error (con su HTML) y sus archivos con URL."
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
        "label": "Ejecuta detalleError()",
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

### llaveReportes · `GET /errores/llave`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "llaveReportes (GET /errores/llave)",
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
                "llaveReportes()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "GET /errores/llave"
              ]
            },
            "description": "Devuelve la llave pública del día que exigen los reportes anónimos; rota a medianoche UTC."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta llaveReportes()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "llaveReportes()"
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
        "label": "HTTP GET /errores/llave"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /errores/llave"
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
    "title": "llaveReportes (GET /errores/llave)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /errores/llave",
        "kind": "sync",
        "description": "Devuelve la llave pública del día que exigen los reportes anónimos; rota a medianoche UTC."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta llaveReportes()",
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

### solicitarSolucion · `POST /error/{ierror}/solicitar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "solicitarSolucion (POST /error/{ierror}/solicitar)",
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
                "solicitarSolucion()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/solicitar"
              ]
            },
            "description": "Pide que se solucione el error (solo el rol auditor) y avisa al consumidor para que lance su agente; nunca lo resuelve solo."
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
        "label": "DER · Errores",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "seg",
            "label": "Puerta: sesión y permiso de la acción (401 / 403)",
            "icon": "mdi:shield-check-outline"
          },
          {
            "id": "acc",
            "label": "Ejecuta solicitarSolucion()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "solicitarSolucion()"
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
        "label": "HTTP POST /error/{ierror}/solicitar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/solicitar"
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
    "title": "solicitarSolucion (POST /error/{ierror}/solicitar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/solicitar",
        "kind": "sync",
        "description": "Pide que se solucione el error (solo el rol auditor) y avisa al consumidor para que lance su agente; nunca lo resuelve solo."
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
        "label": "Ejecuta solicitarSolucion()",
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

### asignarError · `POST /error/{ierror}/asignar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "asignarError (POST /error/{ierror}/asignar)",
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
                "asignarError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/asignar"
              ]
            },
            "description": "Asigna el error a un humano o a un agente y lo pasa a `asignado`."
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
        "label": "DER · Errores",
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
            "label": "Ejecuta asignarError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "asignarError()"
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
        "label": "HTTP POST /error/{ierror}/asignar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/asignar"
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
    "title": "asignarError (POST /error/{ierror}/asignar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/asignar",
        "kind": "sync",
        "description": "Asigna el error a un humano o a un agente y lo pasa a `asignado`."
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
        "label": "Ejecuta asignarError()",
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

### tomarError · `POST /error/{ierror}/tomar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "tomarError (POST /error/{ierror}/tomar)",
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
                "tomarError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/tomar"
              ]
            },
            "description": "Un agente toma el error de forma atómica y lo deja `asignado`; si otro ya lo tiene responde 409."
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
        "label": "DER · Errores",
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
            "label": "Ejecuta tomarError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "tomarError()"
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
        "label": "HTTP POST /error/{ierror}/tomar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/tomar"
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
    "title": "tomarError (POST /error/{ierror}/tomar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/tomar",
        "kind": "sync",
        "description": "Un agente toma el error de forma atómica y lo deja `asignado`; si otro ya lo tiene responde 409."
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
        "label": "Ejecuta tomarError()",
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

### avanceError · `POST /error/{ierror}/avance`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "avanceError (POST /error/{ierror}/avance)",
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
                "avanceError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/avance"
              ]
            },
            "description": "Agrega una línea a la bitácora y renueva la asignación (el latido del agente)."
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
        "label": "DER · Errores",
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
            "label": "Ejecuta avanceError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "avanceError()"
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
        "label": "HTTP POST /error/{ierror}/avance"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/avance"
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
    "title": "avanceError (POST /error/{ierror}/avance)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/avance",
        "kind": "sync",
        "description": "Agrega una línea a la bitácora y renueva la asignación (el latido del agente)."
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
        "label": "Ejecuta avanceError()",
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

### soltarError · `POST /error/{ierror}/soltar`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "soltarError (POST /error/{ierror}/soltar)",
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
                "soltarError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/soltar"
              ]
            },
            "description": "El agente deja el error porque no pudo resolverlo; vuelve a `abierto` con la nota en la bitácora."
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
        "label": "DER · Errores",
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
            "label": "Ejecuta soltarError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "soltarError()"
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
        "label": "HTTP POST /error/{ierror}/soltar"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/soltar"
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
    "title": "soltarError (POST /error/{ierror}/soltar)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/soltar",
        "kind": "sync",
        "description": "El agente deja el error porque no pudo resolverlo; vuelve a `abierto` con la nota en la bitácora."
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
        "label": "Ejecuta soltarError()",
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

### resolverError · `POST /error/{ierror}/resolver`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "resolverError (POST /error/{ierror}/resolver)",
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
                "resolverError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/resolver"
              ]
            },
            "description": "Resuelve el error (pasa a `resuelto`) y deja la nota en la bitácora."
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
        "label": "DER · Errores",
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
            "label": "Ejecuta resolverError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "resolverError()"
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
        "label": "HTTP POST /error/{ierror}/resolver"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/resolver"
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
    "title": "resolverError (POST /error/{ierror}/resolver)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/resolver",
        "kind": "sync",
        "description": "Resuelve el error (pasa a `resuelto`) y deja la nota en la bitácora."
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
        "label": "Ejecuta resolverError()",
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

### abrirError · `POST /error/{ierror}/abrir`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "abrirError (POST /error/{ierror}/abrir)",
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
                "abrirError()"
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
            "label": "Propios (Errores)"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "Errores",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "Errores",
              "stereotype": "DER · sistema",
              "items": [
                "POST /error/{ierror}/abrir"
              ]
            },
            "description": "Reabre el error (vuelve a `abierto`) con la nota en la bitácora."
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
        "label": "DER · Errores",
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
            "label": "Ejecuta abrirError()",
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
            "label": "Errores",
            "kind": "class",
            "class": {
              "name": "ErroresController",
              "stereotype": "ServerController",
              "methods": [
                "abrirError()"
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
        "label": "HTTP POST /error/{ierror}/abrir"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /error/{ierror}/abrir"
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
    "title": "abrirError (POST /error/{ierror}/abrir)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · Errores",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /error/{ierror}/abrir",
        "kind": "sync",
        "description": "Reabre el error (vuelve a `abierto`) con la nota en la bitácora."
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
        "label": "Ejecuta abrirError()",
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
import { erroresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";

const errores = createServer(erroresServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [errores] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { erroresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";

const errores = createClient(erroresPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Detalle y reglas

### Entidad `errores`

`ierror`, `titulo`, `descripcion`, `transcripcion`, `tipo`, `categoria`, `severidad`, `estado`, `ruta`, `url`, `html`, `contexto`, `huella`, `repeticiones`, `asignado_a`, `asignado_tipo`, `fasignado`, `resuelto_por`, `fhresuelto`, `avance`, más las columnas de auditoría. Los archivos cuelgan por `origin: "errores"`, `idorigin: <ierror>`.

**La pk `ierror` es texto en base 36** (bandera `b36`): la **genera el motor** (un contador por entidad) y guarda el
número en base 36 (`1`, `2`… `9`, `a`… `z`, `10`…), así que el cliente **no la manda nunca**. Es el `id` que va en la URL
(`error/{ierror}`), y el orden y los filtros de rango usan la **secuencia numérica** (el texto base 36 no ordena: `"10"` va
antes que `"9"`).

### De dónde viene cada error

| Tipo | Quién lo pone |
|---|---|
| `sistema` | el middleware global (una ruta devolvió 5xx o lanzó una excepción) |
| `cliente` | la app en el navegador: la UI, la UX o el comportamiento (`categoria`: `ui`, `ux`, `comportamiento`) |
| `manual` | una persona lo reportó a mano |
| `test` | una prueba lo registró |

### Ciclo de vida

[![Ciclo de vida de un error](../999-Adjuntos/010-Diagramas/ciclo-error.svg)](../999-Adjuntos/010-Diagramas/ciclo-error.svg)

```
abierto ─(asignar/tomar)─► asignado ─(resolver)─► resuelto ─(abrir)─► abierto
   ▲                            │
   └─────────(soltar)───────────┘
```

- **Asignar**: `POST error/{ierror}/asignar` con `{ asignado_a, tipo: "humano" | "agente", texto? }`.
- **Tomar** (el agente): `POST error/{ierror}/tomar` con `{ agente }`; es un `UPDATE` condicional, así que de dos agentes **sólo uno gana** (el otro recibe `409`).
- **Avanzar**: `POST error/{ierror}/avance` con `{ agente, texto }` (la bitácora y el latido que renueva la asignación).
- **Resolver**: `POST error/{ierror}/resolver` con `{ agente, texto }` → `resuelto` (`resuelto_por` y `fhresuelto`).
- **Soltar**: `POST error/{ierror}/soltar` con `{ agente, texto }` → vuelve a `abierto` con la nota en la bitácora.
- **Reabrir**: `POST error/{ierror}/abrir` con `{ agente, texto }` → vuelve a `abierto`.

Todo cambio deja su línea en la bitácora (`avance`).

### El middleware global

Con el plugin en el router (`createRouter(ctrls, { plugins: [errores] })`), **toda** ruta que falle deja su error en la tabla:

- **Qué se guarda**: la causa (la cadena de `cause`), el stack, la ruta, el método, la sesión que lo llevaba, el controller, la entrada saneada (sin secretos), la versión/SHA y el nodo.
- **Qué no se guarda**: las rutas del propio plugin (`errores/…`, `error/…`) y las que el consumidor excluye en `cfg.ignore`.
- **Deduplicación**: la `huella` es el hash de controller + método + ruta + mensaje + primera línea propia del stack. El mismo fallo **no crea una fila nueva**: suma a `repeticiones` (el contador) y lo deja en la bitácora.
- Los 4xx son del usuario: no se reportan.

En el cliente, `onFail: reportarFallosCon(errores, { apporigin })` reporta los ≥ 500 y las caídas de red; `reportarCliente(errores, { apporigin })({ titulo, categoria, descripcion })` reporta un fallo de UI/UX.

### Un reporte de punta a punta

[![Un reporte de punta a punta](../999-Adjuntos/010-Diagramas/reporte-punta-a-punta.svg)](../999-Adjuntos/010-Diagramas/reporte-punta-a-punta.svg)

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST errores/reportar` | pública (sesión confiable, código o llave del día) | crea el reporte y da un token de corta vida |
| `POST error/{ierror}/adjuntos` | token | aplica la regla del proveedor de LLM y/o guarda el archivo |
| `POST error/{ierror}/listo` | token | el reporte terminó de subir; dispara el evento `listo` |
| `GET error/{ierror}/seguimiento` | token | estado y bitácora para quien reportó |
| `GET errores/cola` | permiso | lo que está `abierto` (filtros: `estado`, `tipo`, `categoria`, `severidad`, `asignado_a`) |
| `GET errores/vigilante` | permiso | el resumen con los contadores y lo que hay que atender |
| `GET error/{ierror}/detalle` | permiso | fila completa y archivos con URL |
| `POST error/{ierror}/asignar` | permiso | asigna a un humano o a un agente (`asignado_a`, `asignado_tipo`) |
| `POST error/{ierror}/tomar` | permiso | `UPDATE` condicional: sólo un agente gana; los demás reciben `409` |
| `POST error/{ierror}/avance` | permiso | bitácora + latido que renueva la asignación |
| `POST error/{ierror}/soltar` | permiso | vuelve a `abierto` con la nota |
| `POST error/{ierror}/resolver` | permiso | lo resuelve (`resuelto`) |
| `POST error/{ierror}/abrir` | permiso | lo reabre (`abierto`) |
| `POST error/{ierror}/solicitar` | permiso (auditor) | pide que se solucione; avisa al consumidor |
| `GET errores/llave` | pública | la llave pública del día (la exigen los reportes anónimos) |
| `DELETE errores` | permiso | borra varios errores y sus archivos |
| CRUD `errores`, `error/{ierror}` | permiso | administrar |

El `{ierror}` de la URL es el **id en base 36** que generó el motor (`1`, `2`… `9`, `a`… `z`, `10`…): no lo manda el
cliente y no se puede cambiar.

### La atención de los reportes (el admin de la API)

Este plugin **no agrupa ni programa**: la cola de lo que hay que atender la lleva el plugin
[disparadores](sis-disparadores.md), que mira la entidad de errores, agrupa lo nuevo en **tandas** (ventana de 15 min)
y lo entrega al agente (la tool «lanzar-agente»). El cursor del disparador es lo que evita repetir: sólo cuenta lo que
llega después. Quien atiende **toma los errores uno a uno** (`POST error/{id}/tomar`, atómico).

Los chequeos preventivos de la API (el sistema de salud de ISWC) entran por la misma puerta: reportan la inconsistencia
confirmada con `POST errores/reportar` y la atiende el mismo disparador. Una sola implementación del lote y del reloj.

### El vigilante

`GET errores/vigilante` devuelve `{ resumen, errores }`: el resumen trae `total`, `abiertos`, `asignados`, `resueltos`, `repeticiones` y los contadores por tipo y por severidad; la lista trae lo que hay que atender (por defecto, todo lo que no está resuelto). Es lo que lee el vigilante y lo que un agente consulta para tomar trabajo.

### Quién puede reportar

1. Con sesión y `reportanteConfiable` verdadero: directo.
2. Si no: `cfg.codigo` (mínimo 8) con penalizaciones, o la llave pública del día (`llave`).

### Adjuntos y proveedor de LLM

`llm.planPara(mime)` decide. Con acción disponible se ejecuta la del consumidor y su texto va a `transcripcion`; con `conservar: false` el original no se guarda. Si no hay regla, credencial o la acción falla, el archivo se conserva: nada se pierde.

```ts
const llm = proveedorLlm({
  credencial: "llm",
  acciones: { transcribir: ({ bytes, mime }, cred) => miStt(bytes, mime, cred["apiKey"]) },
  reglas: [{ mime: "audio/*", accion: "transcribir", conservar: false }, { mime: "image/*", conservar: true }],
});
```

### Concurrencia y vencimientos

| Situación | Qué pasa |
|---|---|
| Dos agentes toman a la vez | uno afecta la fila; el otro recibe `409` |
| El agente muere | a los `tomaMin` sin avance la asignación vence y vuelve a la cola |
| El mismo fallo se repite | una sola fila y `repeticiones` cuenta las veces |

### Auditoría, anónimos y tareas

- **Anónimos (sin JWT)**: `GET errores/llave` da la llave pública del día (rota a medianoche UTC; la de ayer vale como gracia) y `reportar` la exige en `llave`. Máx. `anonimoPorMin` (5) por minuto por IP y por huella (`x-huella`); 3 excesos en 24 h bloquean 24 h (`bloqueoHoras`) y un nuevo bloqueo en la semana siguiente dura 48 h (`bloqueoPersistenteHoras`). Con sesión confiable no hay límite. El estado vive en memoria del proceso: en Workers combínalo con `penalizaciones`. El `codigo` de antes sigue valiendo si está configurado y no se manda `llave`.
- **Nunca se resuelven solos**: `POST error/{ierror}/solicitar` (`solicitarSolucion`) sólo lo ejecuta quien pase `enlaces.esAuditor(ctx)` (rol `auditor`), deja `solicitud` y `solicitado_por` y llama `enlaces.alSolicitarSolucion(error, ctx)`: ahí el consumidor lanza el agente de la app o del perfil. El agente, tras tomar el error, lo resuelve con `POST error/{ierror}/resolver`.
- **Purga a medianoche**: `errores.tareas()` devuelve la tarea `errores:purgar-resueltos` con `cfg.purgaResueltosCron` (default `0 0 * * *`, UTC) que llama `purgarResueltos` (borra lo `resuelto` y sus archivos). Se declara con `declararTareas(host, errores.tareas())`: `deno` usa `Deno.cron`, `cloudflare` entrega `crons` y `scheduled`, `azure` un reloj por minuto (`detener()`), `manual` para pruebas.

### Triggers

Un trigger es un gancho del **consumidor**: decide qué hacer cuando pasa algo (avisar a un chat, abrir un tiquete, lanzar su agente). Viven en `cfg.triggers` y son datos, no código:

```ts
type Trigger = {
  nombre: string;
  en: ("creado" | "listo")[];
  cuando?(evt: EventoTrigger, ctx: CtxTrigger): boolean;
  ejecutar(evt: EventoTrigger, ctx: CtxTrigger): Promise<void>;
};
```

| Evento | Cuándo |
|---|---|
| `creado` | se acaba de guardar un reporte |
| `listo` | el reporte terminó de subir sus adjuntos |

- **Un trigger que falla nunca rompe el reporte**: se registra en el log y el reporte sigue su curso.
- **Nada se lanza solo sin el consumidor**: si no hay `cfg.triggers`, el plugin sólo guarda y cuenta.
- **El plugin no sabe de máquinas**: no hay rutas locales, ni repos, ni comandos; el trigger lo pone el consumidor.
- **No agrupan ni programan**: un trigger es un gancho de un evento concreto; el lote y el reloj son de los [disparadores](sis-disparadores.md).

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `040-Errores`.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-errores/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
