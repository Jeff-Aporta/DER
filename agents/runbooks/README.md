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

## Lo que ya hay en el repo (se indexa aquí, no se mueve)

Los runbooks de DER ya vivían en `runbooks/` (raíz). **No se mueven**: se enlazan desde aquí.

| Documento | Para qué sirve |
|---|---|
| [runbooks/docs-centralizadas.md](../../runbooks/docs-centralizadas.md) | Centralizar la documentación de un repo en `docs/` con un único visor HTML, wikilinks, frontmatter Obsidian y diagramas ER por módulo, sin dejar visores ni hojas dentro de `src/`. |

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
