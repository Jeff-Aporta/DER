---
title: "Skill: asistente (el asistente de IA de las apps: dsh + OpenRouter + MCP)"
tags: [der, skills]
aliases: [asistente]
---

# Skill: asistente (el asistente de IA de las apps: dsh + OpenRouter + MCP)

[[transversales/der/agents/skills/README|← temario]] · código: `src/02-controllers/asistente/` · su MCP: [[mcp]]

## Qué es

`AsistenteController`: **un solo controller para todas las apps**, igual en el PC y en el VPS. dsh sigue los pasos, el modelo lo pone el
proveedor y todo lo que lee o hace pasa por el MCP de la app **con el JWT de la persona**. La app solo personaliza.

```ts
import { AsistenteController } from "@Jeff-Aporta/DER/src/02-controllers/asistente/index.ts";
import type { AsistenteCfg, AsistenteIntento, AsistenteMensaje } from "@Jeff-Aporta/DER/src/02-controllers/asistente/index.ts";

const asistente = new AsistenteController({
  nombre: "ventas",
  instrucciones: "Ayudas al equipo de ventas. Contestas en español, en una o dos frases.",
  mcp: (req) => router.fetch(req),                 // el router de DER con sis-mcp, o la URL del MCP
  llaves: [LLAVE_1, LLAVE_2],                      // TODAS las de OpenRouter
});
const r = await asistente.pide({ mensaje, historial, sesion: jwtDeLaPersona });
// r = { texto, modelo, herramientas, propuestas }
```

Los tipos del contrato también son públicos: `AsistenteCfg` (lo que personaliza la app), `AsistenteMensaje` (una línea
del `historial`) y `AsistenteIntento` (lo que recibe `registra` en cada intento).

## Qué personaliza cada app

| Campo | Qué es | Por defecto |
|---|---|---|
| `nombre` | la app (`[a-z0-9-]`) | obligatorio |
| `instrucciones` | quién es y cómo trabaja ahí | obligatorio |
| `mcp` | el `fetch` del router o una URL | obligatorio |
| `llaves` | todas las del proveedor | obligatorio |
| `modelos` | en el orden en que se prueban | los de `openRouter.modelos` |
| `capacidades` | las herramientas que puede usar | todas las que el permiso deje |
| `ms`, `plazo` | espera por modelo y espera total | 120 000, sin límite |
| `maxTokens`, `aLaVez` | largo máximo, peticiones a la vez | 6000, 3 |
| `registra` | recibe cada intento (modelo, llave, ms, fallo) para el registro de la app | nada |
| `proveedor` | quién da los modelos | `openRouter` |
| `carpeta`, `dsh` | dónde guarda dsh lo suyo; otra orden para encenderlo | `~/.cache/asistentes-der/<nombre>`; `dsh` |

## Lo que es igual en todas

- **Permisos**: `sesion` es obligatoria. El MCP la revisa en cada herramienta, así que dsh no puede nada que esa persona no pueda. dsh
  **nunca ve el JWT**: recibe un pase que muere con la petición y la puerta (`puerta.ts`, solo en `127.0.0.1`) lo cambia por el JWT.
- **Escribir**: lo que cambia datos sale como **propuesta** y no se ejecuta hasta que la persona la aprueba (ver [[mcp]]). Vienen en `propuestas`.
- **Solo modelos gratis**: con un modelo que no termine en `:free` el controller no se crea.
- **Llaves**: en cada petición empieza por la que tenga más peticiones gratis libres hoy (lo dice OpenRouter); una caducada o agotada no se usa.
- **Si un modelo falla** sigue el siguiente, y el que falló descansa 90 s. Si ya había escrito algo, no se repite con otro.
- **Comprobar la respuesta**: `vale` en la petición la mira antes de darla por buena (por ejemplo, que las cifras salgan de una herramienta); si
  devuelve un motivo, prueba otro modelo.
- **Sin más herramientas**: ni consola, ni ficheros, ni web. El perfil de dsh lo genera el controller; no se hace uno por app.

## Tareas sin una persona delante

Se pasa una clave de máquina como `sesion` (lee, no escribe) y una `entrega`: el modelo devuelve los datos con esa herramienta, se validan con
Zod y los guarda la app en `recibe`. Con `entrega`, la petición solo termina bien si entregó.

```ts
await asistente.pide({
  mensaje: "Paso 1. Lee la venta con ventas_ver. Paso 2. Entrega el resumen con entregar. Paso 3. Contesta solo: LISTO",
  sesion: claveDeMaquina, capacidades: ["ventas_ver"], fijos: { iventa },
  entrega: { nombre: "entregar", descripcion: "Guarda el resumen.", entrada: ZResumen, recibe: guarda },
});
```

El mensaje va **en pasos numerados**, uno por acción y con el nombre exacto de cada herramienta: así los modelos gratis no se desvían.

## El chat

La pantalla también es una sola: la conversación del CRM en modo suelto, `<crm-chat-conversation modo="cliente">`. Se carga por CDN como
plugin, sin el CRM ni su API: la app le da los mensajes en `mensajes` y recibe lo que escribe la persona en `crm-chat-enviar`. No se hace otro
chat por app. Su guía es `view/chat/components/contact/crm-chat-conversation.md`, en el repo del CRM. Pasos: runbook
[asistente-en-una-app](../runbooks/asistente-en-una-app.md).

## Otro proveedor

Hoy solo OpenRouter. Para sumar otro se declara un `ProveedorIA` (`baseURL`, `modelos`, `permite`, `cupo`) como el de `openrouter.ts` y se pasa en
`proveedor`. Nada más cambia.

## En un servidor: dsh aislado

En un VPS con datos de verdad, dsh se enciende con `dsh: ["/opt/asistentes/dsh-confinado.sh"]` y `carpeta: "/var/cache/asistentes-der/<nombre>"`. Corre con un usuario
desechable, sin ver los ficheros, las bases ni los secretos de los servicios. Se instala una vez, desde DER:
`install -D -m 755 agents/scripts/asistente/dsh-confinado.sh /opt/asistentes/dsh-confinado.sh`.

## Calibrar

El asistente **siempre contesta con OpenRouter gratis**. Claude o MiniMax solo lo calibran: miran dónde falla y mejoran lo que usa, en este orden.

1. **El MCP de la app**, que es la parte más fuerte: descripciones que digan cuándo usar cada herramienta, entradas con pocas opciones cerradas,
   cuentas hechas por el API y errores que digan cómo corregir.
2. Las instrucciones y los pasos del mensaje.
3. El orden de `modelos`, medido con preguntas reales de la app.

## Comprobar un equipo

```sh
OPENROUTER_API_KEY=… OPENROUTER_API_KEY_2=… deno run -A agents/scripts/asistente/probar-asistente.ts
```

| Sale | Qué hacer |
|---|---|
| `"ok":true` | funciona: leyó, propuso sin ejecutar, y sin permiso no pudo nada |
| `"llavesConCupo":0` | PARAR: las llaves caducaron o gastaron el cupo de hoy |
| `El asistente se apagó` | dsh no está instalado o no arranca: `dsh --version` |
| `429` en un modelo | el modelo está lleno: repetir en unos minutos |

## Límites

- Necesita Deno en un equipo con dsh (PC o VPS). En Cloudflare Workers no se puede encender dsh: la app llama a un API que sí lo tenga.
- Cada petición va en una sesión nueva: la conversación la guarda la app y la pasa en `historial`.
