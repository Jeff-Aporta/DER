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

## El inspector de las invariantes

| Script | Para qué sirve |
|---|---|
| [invariantes.ts](invariantes.ts) | El INSPECTOR del catálogo de invariantes de DER: mira los casos base (pagos, tiquetes, errores y embeddings) contra una base de datos y dice cuáles están OK y cuáles están ROTOS, con su detalle y su evidencia. No repara (salvo `--marcar`, que solo toca campos derivados). Es el comando de la suite de salud (`agents/salud/der.json`). Se corre con `deno task invariantes --sqlite <ruta>` (o con `DER_DB`). |

## Las reglas de formato del autor

Los tres scripts de aquí son Node puro (sin dependencias): comprueban y arreglan las TRES reglas
de formato del autor (11-dic-2026), y la regla **falla sola** (la prueba
`tests/arch/formato.test.ts` llama a `analizarRepo()` y falla si hay una sola violación).

| Script | Para qué sirve |
|---|---|
| [check-formato.mjs](check-formato.mjs) | El DETECTOR: informa de cada violación (`archivo:línea` con la regla) y sale con código 1 si hay alguna. Se corre con `node agents/scripts/check-formato.mjs --repo .` (o `--raiz <carpeta>` para todo el ecosistema). Como librería: `import { analizarRepo } from "./agents/scripts/check-formato.mjs"`. |
| [codemod-formato.mjs](codemod-formato.mjs) | Codemod de la REGLA 1 (una sentencia por línea): parte las líneas con dos sentencias, sin tocar la lógica. `node agents/scripts/codemod-formato.mjs --repo . --aplicar` (sin `--aplicar` es un dry-run). |
| [codemod-tipos.mjs](codemod-tipos.mjs) | Codemod de las REGLAS 2 y 3 (un type por línea y `type` en vez de `interface`): deja cada type en una línea y convierte los `interface` en `type`. `node agents/scripts/codemod-tipos.mjs --repo . --aplicar` (dry-run sin `--aplicar`). |

Las reglas salen de `ESTANDARES-FORMATO.md` (repo `dsh-agentes`).

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
| `agents/skills/` | el temario: una skill corta por plugin o tema, con lo que hay que saber antes de tocarlo |
