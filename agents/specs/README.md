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

## Lo que ya hay en el repo

Las specs de DER vivían en la raíz del repo (carpeta `specs` y su subcarpeta `foundation`); con el estándar `agents/` (3-dic-2026) viven **aquí**.

| Documento | Para qué sirve |
|---|---|
| [FOUNDATION.md](FOUNDATION.md) | La spec madre: una sola definición (schema JSON, POJO, entidad, hooks compartidos, contratos Zod) sirve al client y al server. |
| [W2H.md](W2H.md) | El checklist antes de cerrar cualquier cambio que altere algo observable: ruta, payload, regla de negocio, columna, configuración, motor, puerta de seguridad o mensaje. |
| [foundation/10-objetos.md](foundation/10-objetos.md) | Área `OBJ`: lo reusable tal cual en front y back (solo depende de `zod`). |
| [foundation/20-controllers.md](foundation/20-controllers.md) | Área `CTL`: el flujo de toda acción, igual en client y server; el client lo implementa con fetch. |
| [foundation/30-servidor.md](foundation/30-servidor.md) | Área `SRV`: el server (depende de `zod` + `kysely`; los drivers lo aporta el consumidor). |
| [foundation/40-router-hosts.md](foundation/40-router-hosts.md) | Área `RTR`: una sola norma de rutas para todos los hosts. |
| [foundation/50-plugins.md](foundation/50-plugins.md) | Área `PLG`: un plugin es un JSON transversal; el consumidor arma lo que necesita y nunca recibe clases. |
| [foundation/60-arquitectura-cdn.md](foundation/60-arquitectura-cdn.md) | Área `ARQ`: lo que hace a DER hermético, consumible por URL y mantenible por agentes. |
| [foundation/_BRIEF-DESTILACION.md](foundation/_BRIEF-DESTILACION.md) | El brief de destilación: reconstruir `src/` a partir de `agents/specs/foundation/` sin mirar el código anterior. |
| [carrito.md](carrito.md) | La spec del plugin de carrito: un carrito por cliente y conversación, con sus líneas, sus totales (los calcula el servidor) y su estado (`abierto` → `confirmado` → `cobrado`). |
| [invariantes-der.md](invariantes-der.md) | El catálogo de invariantes de DER (los casos base de inconsistencia) y el protocolo de consistencia: detectar → reconfirmar 1 min → reconfirmar 2 min → reportar al admin de la API. |

## Las otras carpetas

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
| `agents/skills/` | el temario: una skill corta por plugin o tema, con lo que hay que saber antes de tocarlo |
