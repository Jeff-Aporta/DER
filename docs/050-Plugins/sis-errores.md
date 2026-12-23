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

```iswc-figura
{"tipo":"iswc-er","src":"adjuntos/diagramas/sis-errores-01.json","alt":"Diagrama er 1 de sis-errores","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":2095}
```

Versión estática: [SVG](../999-Adjuntos/er/sis-errores.svg) · [PNG](../999-Adjuntos/er/sis-errores.png).

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/sis-errores-02.json","alt":"Diagrama component-diagram 2 de sis-errores","atributos":"diagram-style=paradigm","ancho":934,"alto":378}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### post · `POST /error`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-03.json","alt":"Diagrama flowchart 3 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":645}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-04.json","alt":"Diagrama sequence 4 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":544}
```

---

### list · `GET /errores`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-05.json","alt":"Diagrama flowchart 5 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":595}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-06.json","alt":"Diagrama sequence 6 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":490}
```

---

### reportarError · `POST /errores/reportar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-07.json","alt":"Diagrama flowchart 7 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":639}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-08.json","alt":"Diagrama sequence 8 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":706}
```

---

### adjuntarError · `POST /error/{ierror}/adjuntos`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-09.json","alt":"Diagrama flowchart 9 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":440}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-10.json","alt":"Diagrama sequence 10 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":816}
```

---

### errorListo · `POST /error/{ierror}/listo`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-11.json","alt":"Diagrama flowchart 11 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":472}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-12.json","alt":"Diagrama sequence 12 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":862}
```

---

### seguimientoError · `GET /error/{ierror}/seguimiento`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-13.json","alt":"Diagrama flowchart 13 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":426}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-14.json","alt":"Diagrama sequence 14 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":788}
```

---

### colaErrores · `GET /errores/cola`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-15.json","alt":"Diagrama flowchart 15 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":592}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-16.json","alt":"Diagrama sequence 16 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":726}
```

---

### vigilanteErrores · `GET /errores/vigilante`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-17.json","alt":"Diagrama flowchart 17 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":565}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-18.json","alt":"Diagrama sequence 18 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":726}
```

---

### detalleError · `GET /error/{ierror}/detalle`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-19.json","alt":"Diagrama flowchart 19 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":621}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-20.json","alt":"Diagrama sequence 20 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":726}
```

---

### llaveReportes · `GET /errores/llave`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-21.json","alt":"Diagrama flowchart 21 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":472}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-22.json","alt":"Diagrama sequence 22 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":816}
```

---

### solicitarSolucion · `POST /error/{ierror}/solicitar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-23.json","alt":"Diagrama flowchart 23 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":613}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-24.json","alt":"Diagrama sequence 24 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":726}
```

---

### asignarError · `POST /error/{ierror}/asignar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-25.json","alt":"Diagrama flowchart 25 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":743}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-26.json","alt":"Diagrama sequence 26 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":784}
```

---

### tomarError · `POST /error/{ierror}/tomar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-27.json","alt":"Diagrama flowchart 27 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":754}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-28.json","alt":"Diagrama sequence 28 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":784}
```

---

### avanceError · `POST /error/{ierror}/avance`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-29.json","alt":"Diagrama flowchart 29 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":743}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-30.json","alt":"Diagrama sequence 30 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":784}
```

---

### soltarError · `POST /error/{ierror}/soltar`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-31.json","alt":"Diagrama flowchart 31 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":643}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-32.json","alt":"Diagrama sequence 32 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":784}
```

---

### resolverError · `POST /error/{ierror}/resolver`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-33.json","alt":"Diagrama flowchart 33 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":632}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-34.json","alt":"Diagrama sequence 34 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":784}
```

---

### abrirError · `POST /error/{ierror}/abrir`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-errores-35.json","alt":"Diagrama flowchart 35 de sis-errores","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":655}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-errores-36.json","alt":"Diagrama sequence 36 de sis-errores","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":784}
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
[[sis-disparadores|disparadores]], que mira la entidad de errores, agrupa lo nuevo en **tandas** (ventana de 15 min)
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
- **No agrupan ni programan**: un trigger es un gancho de un evento concreto; el lote y el reloj son de los [[sis-disparadores|disparadores]].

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
