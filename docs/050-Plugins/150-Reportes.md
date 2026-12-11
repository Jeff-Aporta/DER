---
title: "Reportes: el plugin eliminado y dónde viven ahora"
Estado: vigente
Autor: 
tags: [plugins, reportes, auditoria, agentes, multi-tenant]
aliases: [Reportes, reportes, PQRS]
---

# Reportes: el plugin eliminado y dónde viven ahora

El plugin `ops-reportes` (las observaciones que alguien hacía sobre **cualquier entidad** y que un auditor atendía con
toma, bitácora y cierre) **ya no existe**. Sus dos mitades tienen casa:

| Lo que es | Dónde vive | Por qué |
|---|---|---|
| El **fallo del sistema** (el middleware, los 5xx, el error de la app) | [[040-Errores|errores]] (`sis-errores`) | Es el sistema genérico de errores: cola, toma, avance, resolución y purga. |
| El **trabajo de una persona** (una queja, una petición, un PQRS, un seguimiento) | [[ops-tks|tiquetes]] (`ops-tks`) | Es un tiquete: con **flujo** (los pasos que declara la app), **historial** (`tk_evento`), **SLA por paso** y **asignación**. |

La clasificación ya era automática: `POST @plural/clasificar` decide (de forma determinista) si lo que escribe el cliente es
un **tiquete** (lo resuelve un humano) o un **error del sistema** (lo lleva `sis-errores`).

## Qué pasó con los datos

El `seed()` del plugin `tks` copia las filas de la tabla vieja (`ops_reportes`, o `reportes_reportes` en las bases más
antiguas) a tiquetes y borra la tabla vieja: el detalle del reporte queda en `datos` (`origin`, `idorigin`, `ambito`,
`tipo`, `severidad`, `correccion`, `resultado` y la bitácora) y el estado se traduce al del tablero
(`pendiente` → `POR_HACER`, `en_proceso` → `EN_PROCESO`, `aplicada` → `FINALIZADO`, `descartada` → `CANCELADO`).
La copia es idempotente: si la tabla vieja no existe, no hace nada, y la tabla nueva nunca se pisa.

## Qué replaces a los consumidores

> Las rutas del plugin `tks` se escriben en la forma compacta, con el token del espacio de nombres (`@plural/…`) y el alias
> que declara el plugin (`@tk/…`), que el motor expande dentro del plugin: `@plural/mis` = `tks/mis` (`@tk/adopcion` =
> `tk/{id}/adopcion`). **La URL servida no cambia**; sólo se compacta el prefijo repetido.

- `crearReportes(...)` → `createServer(tksServer, { db, cfg })`.
- `POST reportes/reportar` → `POST tk` (o `POST @plural/clasificar`, si quien reporta es el cliente final).
- `GET reportes/cola` → `GET @plural/mis` (o `GET @plural?q=`).
- `POST reportes/tomar` → `POST @tk/adopcion` (la toma atómica la hace la máquina de estados y la asignación).
- `POST reportes/avance` → `POST @tk/comentario` (queda en el historial, con adjuntos).
- `POST reportes/cerrar` → `POST @tk/transicion` (al paso final del flujo).

La puerta de "solo el auditor atiende" ya no la impone el plugin: la decide la app, con sus **flujos** (qué roles
asignan cada paso) y con el sistema de permisos de DER.

Guía corta: las skills [`errores`](../../agents/skills/errores.md) y [`tks`](../../agents/skills/tks.md).
