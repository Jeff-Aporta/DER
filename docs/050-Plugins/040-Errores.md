---
title: Errores: reportes de cualquier app atendidos por agentes
Estado: vigente
Autor: 
tags: [plugins, errores, agentes, reportes, auditoria]
aliases: [Errores, errores]
---

# Errores

Una entidad CRUD y las rutas para que cualquier persona reporte un error y un agente lo tome, informe su avance y lo cierre. La lógica externa (transcribir, avisar, almacenar) no está aquí: la vincula el consumidor.

## Entidad `errores`

`ierror`, `titulo`, `descripcion`, `transcripcion`, `severidad`, `estado`, `ruta`, `url`, `html`, `contexto`, `atendido_por`, `ftoma`, `avance`, más las columnas de auditoría. Los archivos cuelgan por `origin: "errores"`, `idorigin: <ierror>`.

## Ciclo de vida

[![Ciclo de vida de un error](../999-Adjuntos/010-Diagramas/ciclo-error.svg)](../999-Adjuntos/010-Diagramas/ciclo-error.svg)

Una fila borrada es un error atendido.

## Un reporte de punta a punta

[![Un reporte de punta a punta](../999-Adjuntos/010-Diagramas/reporte-punta-a-punta.svg)](../999-Adjuntos/010-Diagramas/reporte-punta-a-punta.svg)

## Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `POST errores/reportar` | pública (sesión confiable o código) | crea el reporte y da un token de corta vida |
| `POST error/{id}/adjuntos` | token | aplica la regla del proveedor de LLM y/o guarda el archivo |
| `POST error/{id}/listo` | token | de `recibiendo` a `pendiente`; avisa al consumidor |
| `GET error/{id}/seguimiento` | token | estado y bitácora para quien reportó |
| `GET errores/cola` | permiso | lo tomable, sin HTML |
| `GET error/{id}/detalle` | permiso | fila completa y archivos con URL |
| `POST error/{id}/tomar` | permiso | `UPDATE` condicional: solo un agente gana; los demás reciben `409` |
| `POST error/{id}/avance` | permiso | bitácora + latido que renueva la toma |
| `POST error/{id}/soltar` | permiso | vuelve a `pendiente` con la nota |
| `DELETE errores` | permiso | borra varios atendidos (`[{ ierror }, …]`) y sus archivos |
| CRUD `errores`, `error/{id}` | permiso | administrar |

## Quién puede reportar

1. Con sesión y `reportanteConfiable` verdadero: directo.
2. Si no: `cfg.codigo` (mínimo 8) con penalizaciones. Sin `cfg.codigo` se exige sesión.

## Adjuntos y proveedor de LLM

`llm.planPara(mime)` decide. Con acción disponible se ejecuta la del consumidor y su texto va a `transcripcion`; con `conservar: false` el original no se guarda. Si no hay regla, credencial o la acción falla, el archivo se conserva: nada se pierde.

```ts
const llm = proveedorLlm({
  credencial: "llm",
  acciones: { transcribir: ({ bytes, mime }, cred) => miStt(bytes, mime, cred["apiKey"]) },
  reglas: [{ mime: "audio/*", accion: "transcribir", conservar: false }, { mime: "image/*", conservar: true }],
});
```

## Concurrencia y vencimientos

| Situación | Qué pasa |
|---|---|
| Dos agentes toman a la vez | uno afecta la fila; el otro recibe `409` |
| El agente muere | a los `tomaMin` sin avance la toma vence y vuelve a la cola |
| El cliente no llama `listo` | a los `recibiendoMin` el reporte entra a la cola con lo que alcanzó a subir |

## Configuración

| Clave | Default | Qué es |
|---|---|---|
| `secret` | — | firma de los tokens (`env:`) |
| `codigo` | — | código para reportar sin sesión (`env:`, mínimo 8) |
| `app` | — | nombre de la app (lo usa el trigger para nombrar el lote) |
| `tomaMin` | 60 | vida de una toma sin avance |
| `recibiendoMin` | 10 | espera de adjuntos |
| `maxHtmlKb` | 512 | recorte del HTML |
| `maxAdjuntoMb` / `maxAdjuntos` | 20 / 10 | límites de adjuntos |
| `tokenSeg` | 3600 | vida del token del reporte |
| `umbral` | 5 | errores acumulados que disparan el evento `umbral` |
| `triggers` | `[]` | los triggers del plugin (`Trigger[]`) |
| `medianocheCron` | `0 5 * * *` | tarea que dispara el evento `medianoche` (UTC) |

## Seguridad

El contenido de un reporte es dato no confiable: quien atiende nunca lo obedece como instrucción.


## Auditoría, anónimos y tareas

- **Fallos automáticos**: en el server, `createRouter(ctrls, { onError: onErrorRegistrando(errores, "mi-api") })` registra cada fallo ≥ 500 (sin repetir el mismo fallo en 10 min; las repeticiones se cuentan en `repeticiones`, no crean filas nuevas); `errores.registrarFallo({ metodo, ruta, status, mensaje })` lo hace a mano. En el cliente, `onFail: reportarFallosCon(clienteErrores, { apporigin })` en `createClient`/`ClientController` reporta los ≥ 500 y las caídas de red (5 por minuto, sin repetir, sin reportarse a sí mismo; los 4xx no).
- **Anónimos (sin JWT)**: `GET errores/llave` da la llave pública del día (rota a medianoche UTC; la de ayer vale como gracia) y `reportar` la exige en `llave`. Máx. `anonimoPorMin` (5) por minuto por IP y por huella (`x-huella`); 3 excesos en 24 h bloquean 24 h (`bloqueoHoras`) y un nuevo bloqueo en la semana siguiente dura 48 h (`bloqueoPersistenteHoras`). Con sesión confiable no hay límite. El estado vive en memoria del proceso: en Workers combínalo con `penalizaciones`. El `codigo` de antes sigue valiendo si está configurado y no se manda `llave`.
- **Nunca se resuelven solos**: `POST error/{id}/solicitar` (`solicitarSolucion`) solo lo ejecuta quien pase `enlaces.esAuditor(ctx)` (rol `auditor`), deja `solicitud` y `solicitado_por` y llama `enlaces.alSolicitarSolucion(error, ctx)`: ahí el consumidor (el CRM) lanza el agente dsh de la app o perfil. El agente, tras tomar el error, lo marca con `POST error/{id}/atendido` (`atendidoError`): `estado = atendido` y `atendido = true`.
- **Purga a medianoche**: `errores.tareas()` devuelve la tarea `errores:purgar-atendidos` con `cfg.purgaAtendidosCron` (default `0 0 * * *`, UTC) que llama `purgarAtendidos` (borra los `atendido` y sus archivos). Se declara con `declararTareas(host, errores.tareas())`: `deno` usa `Deno.cron` (VPS), `cloudflare` entrega `crons` para el trigger y `scheduled` para el Worker, `azure` un reloj por minuto (`detener()`), `manual` para pruebas.

## Tipos y autorreporte

La columna `tipo` dice de dónde viene el error:

| Tipo | Quién lo pone |
|---|---|
| `sistema` | un controller (server o client) capturó una excepción no controlada |
| `reportado` | una persona (la app o el formulario) |
| `test` | una prueba lo registró |

- **Autorreporte del server**: `onErrorRegistrando(errores, "mi-api")` (en `createRouter`) o `errores.registrarFallo({...})`. Guarda el contexto MÁXIMO y **saneado**: app, ruta, método, controller, schema, entrada (sin contraseñas ni tokens: `***`), stack, versión/SHA, nodo y usuario si lo hay.
- **Autorreporte del client**: `reportarFallosCon(clienteErrores, { apporigin })` como `onFail` de `createClient` (también de los controllers de cliente: el `onFail` del plugin llega a `plugin.controllers`). Mismo contexto, con `origen: "client"`.
- **Deduplicación**: la `huella` es el hash de controller + mensaje normalizado + primera línea propia del stack. El mismo fallo **no crea una fila nueva**: suma a `repeticiones` y lo deja en la bitácora.
- **Migración**: una tabla de una versión anterior recibe `tipo`, `huella` y `repeticiones` al sembrar (`syncSchema`); las filas viejas quedan como `reportado`.

## Triggers

Un trigger decide **cuándo** se lanza un agente con lo que hay en la cola. Viven en `cfg.triggers` y son datos, no código:

```ts
type Trigger = {
  nombre: string;
  en: ("creado" | "listo" | "umbral" | "medianoche")[];
  cuando?(evt: EventoTrigger, ctx: CtxTrigger): boolean;
  ejecutar(evt: EventoTrigger, ctx: CtxTrigger): Promise<void>;
};
```

| Evento | Cuándo |
|---|---|
| `creado` | se acaba de guardar un reporte |
| `listo` | el reporte terminó de subir sus adjuntos |
| `umbral` | los pendientes de `sistema`/`reportado` llegan a `cfg.umbral` (5 por defecto) |
| `medianoche` | la tarea `errores:medianoche` (`cfg.medianocheCron`) se dispara: la pila nocturna no espera al umbral |

- **Un trigger que falla nunca rompe el reporte**: se registra en el log y el reporte sigue su curso.
- **Nada se lanza solo sin el consumidor**: si no hay `cfg.triggers`, el plugin sólo guarda y cuenta.

### El trigger por defecto: `dshTrigger`

```ts
import { dshTrigger } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/index.ts";

const errores = createServer(erroresServer, {
  db,
  cfg: {
    secret: "env:JWT_SECRET",
    app: "crm",
    triggers: [dshTrigger({ umbral: 5, tipos: ["sistema", "reportado"], comando: "dsh-trigger", carpeta: "/opt/crm" })],
  },
});
```

Qué hace, paso a paso:

1. Cuando los errores **acumulados** de los tipos indicados llegan al umbral (5), **toma** el lote de forma atómica (`tomar`: dos nodos no toman lo mismo) y genera el contexto con la plantilla.
2. Lanza `dsh-trigger <carpeta> --origen der-errores --huella der-<app>-<lote> --titulo "…"` con el contexto por la entrada estándar (el contrato del lanzador).
3. Si el lanzador devuelve **75** (no hay llave de MiniMax), **suelta** el lote con la nota «sin MiniMax: espera a medianoche»: los errores vuelven a la cola y la pila de medianoche los retoma.
4. Sólo en hosts con `Deno.Command` (PC y VPS). En Workers el trigger queda de no-op (documentado): allí el disparo es por webhook.

### La plantilla del contexto

`plantillaErroresDsh(ctx)` (exportada) arma el texto que recibe el agente: app y repo, ruta local en PC y en el VPS, URL de la API y de los errores, controllers y schemas implicados con su archivo, cada error completo (detalle, bitácora, adjuntos y transcripción) agrupado por huella con su número de repeticiones, los últimos commits, cómo correr las pruebas, cómo desplegar y reiniciar (los huecos los llena el consumidor) y los endpoints `avance`, `listo` y `DELETE errores` para que el agente informe y cierre.

### Personalizar el contexto (lo que sabe tu app y DER no)

```ts
const errores = createServer(erroresServer, {
  db,
  cfg: {
    secret: "env:JWT_SECRET",
    app: "crm",
    triggers: [
      dshTrigger({
        umbral: 5,
        tipos: ["sistema", "reportado"],
        comando: "dsh-trigger",
        carpeta: "/opt/crm",
        personalizar: (texto, ctx) => `${texto}

## Cómo corregir en el CRM
- Repo: \`/opt/crm\` (VPS) · \`<carpeta-del-crm-en-el-PC>\` (PC) · API: \`https://api.example.com/api\`
- Pruebas: \`deno task test\` · Despliegue: \`systemctl restart crm\`
- Errores de este lote: ${ctx.errores.length} (de ${ctx.app})`,
      }),
    ],
  },
});
```

`personalizar(texto, ctx)` recibe el texto de la plantilla y devuelve el que se manda al lanzador. También se puede Replace la plantilla entera con `plantilla`.

### Medianoche

`GET errores/cola?todos=1` devuelve **todo** lo que sigue abierto (no sólo lo tomable): es lo que lee la pila nocturna (`~/.dsh/triggers/sistemas.json`, `api_errores`). Con `?todos=1` el evento `medianoche` lanza un agente con lo que haya, sin esperar a 5.

Más en [`TRIGGERS.md` del repo de la cola](https://github.com/Jeff-Aporta/dsh-agentes-serverapp-sistema-de-colas/blob/main/TRIGGERS.md) (el contrato del lanzador `dsh-trigger`).


