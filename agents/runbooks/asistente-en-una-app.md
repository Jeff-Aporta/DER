---
title: Poner el asistente de IA en una app
Estado: vigente
Autor: Jeff Aporta
tags: [agents, runbooks]
aliases: [asistente-en-una-app]
---

# Runbook: poner el asistente de IA en una app

Objetivo: que una app sobre DER tenga el asistente estándar (`AsistenteController`: dsh con un modelo gratis + su MCP). Qué es y qué se
personaliza: [asistente](../skills/asistente.md). Estrenado en la mesa de videos (1-ene-2027), que no tiene personas ni chat: ahí el
permiso es una clave de máquina. El JWT de una persona lo prueba el paso 1; el paso 5, el chat, está sin estrenar.

## Rutas

| Recurso | PC | VPS |
|---|---|---|
| DER | `D:/Dev/der-plugins-apps` | `/root/work/transversales/der` |
| Comprobación | `agents/scripts/asistente/probar-asistente.ts` | igual |
| Ejemplo | `D:/VPS/wt/mesa-videos/revisor-shorts/prototipo/der/redactor.ts` | (solo en el PC) |

Las llaves las pone el entorno de la app. No se imprimen, no se escriben en un fichero del repo.

## Pasos

1. Comprueba el equipo. En la carpeta de DER, con las llaves en el entorno: `deno run -A agents/scripts/asistente/probar-asistente.ts`
   - Verifica: sale `"ok":true`.
   - Si falla: la tabla «Comprobar un equipo» de la skill. Con `"llavesConCupo":0`, PARAR y reportar.
2. Fija DER en el `deno.json` de la app a un SHA que tenga el asistente (`2d76825` o posterior) y ejecuta `deno cache <entrada>`.
   - Verifica: `deno check <entrada>` termina sin errores.
   - Si falla: corrige solo lo que cambió entre los dos SHA. Si es de otro módulo, PARAR y reportar.
3. Revisa el MCP de la app. Cada `POST` que solo lee necesita su ficha con `lectura: true`; cada acción que cambia datos, su ficha con `resumen`.
   - Verifica: `GET /mcp/catalogo`, con sesión, enseña lo que el asistente debe usar y nada más; `sinFicha` no tiene nada que haga falta.
   - Si falla: añade la ficha. No escribas una herramienta aparte.
4. Crea el `AsistenteController` una sola vez, con las instrucciones, las capacidades y todas las llaves. En `sesion` va el JWT de quien pide.
   - Verifica: una pregunta real contesta con un dato de la app, y con una persona sin permiso para ese dato no lo da.
   - Si falla: el error dice qué pasó con cada modelo. Si la persona sin permiso ve el dato, PARAR: falta la seguridad en esa ruta.
5. Solo si la app lleva chat: carga `crm-chat-conversation` del CRM con `modo="cliente"` y pásale los mensajes. En `crm-chat-enviar` llama a
   una ruta protegida de la app, que llama a `pide` con el JWT de la petición y los mensajes anteriores en `historial`.
   - Verifica: lo que se escribe se contesta en el mismo hilo, y un cambio de datos sale como propuesta con «Aprobar» y «Descartar».
   - Si falla: PARAR y reportar qué le falta al componente. Se arregla en el CRM, no con una copia en la app.

## Informe

```
RUNBOOK: asistente-en-una-app
APP: <nombre>
NODO: <PC|VPS>
PASOS: <n ok>/<4 o 5>
RESULTADO: <OK|FALLO>
DETALLE: <modelo que contestó; qué se comprobó con y sin permiso>
```
