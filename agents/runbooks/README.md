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
| [diagramas-svg-png.md](diagramas-svg-png.md) | Pintar los diagramas (ER, clases, flujo) en **SVG y PNG** con Playwright headless (Edge o Chromium) desde el JSON de `diagram.ts`, y enlazarlos desde la hoja de `docs/`. |
| [asistente-en-una-app.md](asistente-en-una-app.md) | Poner el asistente de IA estándar en una app (dsh, OpenRouter gratis, su MCP y, si lleva, el chat), en el PC o en el VPS. |
| [vista-protegida.md](vista-protegida.md) | Registrar una vista protegida (`GET /views/<nombre>`) con roles globales/por app y JWT de 48 h en una API sobre DER. |
| [salida-validada.md](salida-validada.md) | Validar la salida de una entidad (el Zod de sus columnas y sus relaciones): en pruebas y desarrollo falla con el nombre del campo; en producción registra el campo y la fila, sin su contenido. |
| [front-public-controllers.md](front-public-controllers.md) | Un front (o una app derivada) consume los controllers de cliente que sirve su API: el API monta `publicControllersServer` (con `services.nucleo` si importa DER por CDN), el front importa los módulos por su URL con hash (sin vendor, sin `zod` en el bundle, el token lo pone el front) y el detector de vendor va en el gate (con su propio import map). |
| [tipos-derivados-del-zod.md](tipos-derivados-del-zod.md) | Derivar los tipos del Zod (`z.infer`) para que tipo y Zod no diverjan, que cada plugin exponga su `MCP_<PLUGIN>` desde su `schemas.ts` y dejar `deno task check:all` (todos los puntos de entrada, subproyectos de `agents/labs/` incluidos) en el gate. |
| [visor-playwright.md](visor-playwright.md) | Verificar en un navegador el visor de `docs/`: pinta las hojas, sin errores de consola ni respuestas de 400 o más. |
| [invariantes-consistencia.md](invariantes-consistencia.md) | Añadir una invariante y mirar el estado real de una base (detectar, reconfirmar y reportar). |

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
| `agents/skills/` | el temario: una skill corta por plugin o tema, con lo que hay que saber antes de tocarlo |
