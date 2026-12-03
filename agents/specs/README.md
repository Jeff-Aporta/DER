---
title: Las specs (el QUÉ)
Estado: vigente
Autor: Jeff Aporta
tags: [agents, specs]
aliases: [specs]
---

# Las specs (el QUÉ)

Las **specs** describen el QUÉ: el comportamiento observable, los contratos y los criterios de aceptación.
Sobreviven a los refactors: si cambia el CÓMO pero no el comportamiento, la spec sigue siendo válida.

> El estándar de esta carpeta: `dsh-homogenize/agents/specs/estandar-homogenizacion.md` (repo `Jeff-Aporta/dsh-homogenize`).

## Qué va en esta carpeta

- Una spec por comportamiento, contrato o criterio de aceptación.
- Se escribe sobre lo **observable** (lo que se ve desde fuera), nunca sobre la implementación interna.
- Cuando el comportamiento cambia, la spec se actualiza **en el mismo commit** que el código.

## Lo que ya hay en el repo (se indexa aquí, no se mueve)

Las specs de DER ya vivían en `specs/` (raíz) y en `specs/foundation/`. **No se mueven**: se enlazan desde aquí.

| Documento | Para qué sirve |
|---|---|
| [specs/FOUNDATION.md](../../specs/FOUNDATION.md) | La spec madre: una sola definición (schema JSON, POJO, entidad, hooks compartidos, contratos Zod) sirve al client y al server. |
| [specs/W2H.md](../../specs/W2H.md) | El checklist antes de cerrar cualquier cambio que altere algo observable: ruta, payload, regla de negocio, columna, configuración, motor, puerta de seguridad o mensaje. |
| [specs/foundation/10-objetos.md](../../specs/foundation/10-objetos.md) | Área `OBJ`: lo reusable tal cual en front y back (solo depende de `zod`). |
| [specs/foundation/20-controllers.md](../../specs/foundation/20-controllers.md) | Área `CTL`: el flujo de toda acción, igual en client y server. |
| [specs/foundation/30-servidor.md](../../specs/foundation/30-servidor.md) | Área `SRV`: el server (depende de `zod` + `kysely`; los drivers los aporta el consumidor). |
| [specs/foundation/40-router-hosts.md](../../specs/foundation/40-router-hosts.md) | Área `RTR`: una sola norma de rutas para todos los hosts. |
| [specs/foundation/50-plugins.md](../../specs/foundation/50-plugins.md) | Área `PLG`: qué es un plugin JSON y qué monta el consumidor. |
| [specs/foundation/60-arquitectura-cdn.md](../../specs/foundation/60-arquitectura-cdn.md) | Área `ARQ`: lo que hace a DER hermético, consumible por URL y mantenible por agentes. |
| [specs/foundation/_BRIEF-DESTILACION.md](../../specs/foundation/_BRIEF-DESTILACION.md) | El brief de destinilación: reconstruir `src/` a partir de `specs/foundation/` sin mirar el código anterior. |

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
