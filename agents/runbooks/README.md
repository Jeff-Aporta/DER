---
title: Los runbooks (el CÓMO)
Estado: vigente
Autor: Jeff Aporta
tags: [agents, runbooks]
aliases: [runbooks]
---

# Los runbooks (el CÓMO)

Los **runbooks** describen el CÓMO: los encargos repetibles ya resueltos, con pasos numerados y atómicos,
verificación por paso, qué hacer si falla, rutas duales (PC/VPS) e informe final con formato fijo.

> El estándar de esta carpeta: `dsh-homogenize/agents/specs/estandar-homogenizacion.md` (repo `Jeff-Aporta/dsh-homogenize`).

## Qué va en esta carpeta

- Un runbook por **encargo repetible** (algo que ya se sabe hacer y que otro agente tiene que poder repetir).
- Pasos numerados, con **un comando exacto por acción** (el agente no redacta SQL ni arma peticiones a mano).
- **Verificación explícita por paso** y **manejo de errores exacto** por paso (o la orden de PARAR y reportar).
- Rutas en dos columnas: PC / VPS.
- Informe final con plantilla fija.

## Lo que ya hay en el repo

Los runbooks de DER vivían en `runbooks/` (raíz); con el estándar `agents/` (3-dic-2026) viven **aquí**.

| Documento | Para qué sirve |
|---|---|
| [docs-centralizadas.md](docs-centralizadas.md) | Centralizar la documentación de un repo en `docs/` con un único visor HTML, wikilinks, frontmatter Obsidian y diagramas ER por módulo, sin dejar visores ni hojas dentro de `src/`. |
| [vista-protegida.md](vista-protegida.md) | Registrar una vista protegida (`GET /views/<nombre>`) con roles globales/por app y JWT de 48 h en una API sobre DER. |
| [tipos-derivados-del-zod.md](tipos-derivados-del-zod.md) | Derivar los tipos del Zod (`z.infer`) para que tipo y Zod no diverjan, que cada plugin exponga su `MCP_<PLUGIN>` desde su `schemas.ts` y dejar `deno task check:all` (todos los puntos de entrada, subproyectos de `labs/` incluidos) en el gate. |

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
| `agents/skills/` | el temario: una skill corta por plugin o tema, con lo que hay que saber antes de tocarlo |
