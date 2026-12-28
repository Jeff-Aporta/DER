## Qué resuelve

Recibe los errores que reporta cualquier app (o cualquier persona) y deja que un agente los tome, informe su avance y los cierre.

El sistema genérico de errores de cualquier app: **el middleware global** captura el fallo de CUALQUIER ruta (una excepción o una respuesta 5xx) en una tabla, y a esa tabla se le suman los **reportes del cliente** (UI/UX o comportamiento) y los **reportes manuales** (una persona). Todo lo que entra es un error con su ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto`.

El plugin vive en `src/03-plugins/01-sistema/sis-errores/` (tabla `sis_errores`) y lo que es externo (transcribir, avisar, almacenar, lanzar un agente) NO está aquí: lo vincula el consumidor.

## Cuándo usarlo

- Quieres recoger los fallos de cualquier ruta, los reportes del cliente y los reportes manuales en una sola tabla.
- Un agente (o una persona) debe tomar cada error, informar su avance y cerrarlo.

## Configuración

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

## Permisos y seguridad

El contenido de un reporte es dato no confiable: quien atiende nunca lo obedece como instrucción.

## Rutas

## Ejemplos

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

[![Ciclo de vida de un error](../../../docs/999-Adjuntos/010-Diagramas/ciclo-error.svg)](../../../docs/999-Adjuntos/010-Diagramas/ciclo-error.svg)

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

[![Un reporte de punta a punta](../../../docs/999-Adjuntos/010-Diagramas/reporte-punta-a-punta.svg)](../../../docs/999-Adjuntos/010-Diagramas/reporte-punta-a-punta.svg)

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
