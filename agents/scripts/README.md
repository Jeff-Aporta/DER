---
title: Los scripts (las herramientas)
Estado: vigente
Autor: Jeff Aporta
tags: [agents, scripts]
aliases: [scripts]
---

# Los scripts (las herramientas)

Los **scripts** son las herramientas: escaneos, verificadores, pins y generadores.
Un script que no se puede reejecutar no sirve: todos llevan `--ayuda`, salida legible y **códigos 0/1/2**
(0 correcto, 1 fallo, 2 uso incorrecto).

> El estándar de esta carpeta: `dsh-homogenize/agents/specs/estandar-homogenizacion.md` (repo `Jeff-Aporta/dsh-homogenize`).

## Qué va en esta carpeta

- Herramientas **reutilizables** de los agentes: lo que se repite, con su `--ayuda` y su salida.
- Nada que se ejecute **una sola vez**: eso es un script suelto en `tools/` o un comando del runbook.
- Todo script nuevo se añade a la tabla de abajo y al `AGENTS.md` (el índice maestro).

## Lo que ya hay en el repo (se indexa aquí, no se mueve)

Los scripts de DER ya vivían en `tools/` (raíz). **No se mueven**: se enlazan desde aquí.

| Documento | Para qué sirve |
|---|---|
| [tools/docs-frontmatter.ts](../../tools/docs-frontmatter.ts) | Normaliza todas las hojas de `docs/` al formato Obsidian (frontmatter con `title`, `tags` y `aliases`, y enlaces internos como wikilinks). Se corre con `deno task docs:frontmatter`. |
| [tools/docs-plugins.ts](../../tools/docs-plugins.ts) | Genera la hoja de cada plugin en `docs/050-Plugins/`, las fuentes JSON de los diagramas ER y el índice del visor. Se corre con `deno task docs:plugins`. |
| [tools/er-diagramas.ts](../../tools/er-diagramas.ts) | Escribe las fuentes y renderiza los SVG del diagrama entidad-relación de cada plugin y del modelo general, con el kit de diagramas de `iswc-base`. Se corre con `deno task er:diagramas`. |
| [tools/renombrar-tablas.ts](../../tools/renombrar-tablas.ts) | Aplica los renombres de tabla de DER (por prefijo de dominio: `id_`, `com_`, `pag_`, `ops_`, `dat_`, `sis_`) sobre una base que ya existe. Es idempotente. Se corre con `deno task tablas:renombrar`. |

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
| `agents/skills/` | el temario: una skill corta por plugin o tema, con lo que hay que saber antes de tocarlo |
