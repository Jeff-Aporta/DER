---
title: Bitácora del refactor: sección B (inventario, consolidación, desaturación) + C, E y F
Estado: vigente
Autor: 
tags: [plugins, bitacora, refactor, prefijos, consolidacion]
aliases: [bitacora-b]
---

# Entrada para la Bitácora del plan maestro (secciones B, C, E y F)

> **OJO**: esta es la entrada para la «Bitácora» del plan maestro (`agents/specs/der-refactor-plan.md`, en la carpeta de
> especificaciones del VPS). **No se pudo escribir ahí directamente**: el sandbox de esta sesión sólo deja escribir dentro de la
> carpeta de trabajo (este repo) y la ampliación de permisos se rechazó. Quien orchestre pega este bloque bajo
> `## Bitácora` del plan.

> - 29-nov (agente `der-B`, secciones **B**, **C**, **E** y **F**): inventario, consolidación, desaturación, prefijos de
>   dominio, documentación por plugin, CDN y acortador. **Sin commit.**
>   1. **Inventario** (`docs/050-Plugins/inventario.md`): los 21 plugins con su propósito, sus entidades, sus tablas y
>      sus consumidores; qué se consolidó y qué se fue a cada app; y **la frontera** (qué es transversal y va en DER,
>      qué es particular y va en la app), con los puntos de extensión (`cfg`, `jdata`, ganchos `pre*`/`post*`,
>      `actions`, `services`) y ejemplos.
>   2. **Consolidación**: `tiquetes` + `tks` → **un solo `tks`** (`ops-tks`: `ops_tks`, `ops_tks_tipos`,
>      `ops_tks_eventos`) con el catálogo de tipos por empresa, la máquina de estados y las reglas de cierre
>      configurables (`cfg.transiciones`, `cfg.estadosCierran`, `cfg.tipos[].cierran`). `permissions` + `permisos` →
>      **un solo `permisos`** (`id-permisos`: `id_roles`, `id_acciones`, `id_matriz`, `id_asignaciones`), que además es
>      **la puerta del registro** (`security.permissions`, `cfg.aliases`, `cfg.denyByDefault`, `cfg.admins`,
>      `cfg.rolAdmin`; roles base `root`/`admin`/`auditor`). Sin alias legacy.
>      **Migración de datos idempotente** en el seed (`src/02-controllers/server/migraciones.ts`):
>      `tiquetes_tiquetes`/`tiquetes_tipos`/`tiquetes_eventos`/`tks_tks` → `ops_tks*` y
>      `permisos_roles`/`permisos_acciones`/`permisos_rolesusuario` → `id_*` (las tablas viejas se borran al sembrar).
>   3. **Desaturación**: `crm` → **api-crm**, `catalogo` → **muestralo-v2**, `whatsapp` → **whatsapp-bot** (perfil
>      `dsh-chat-assistant`). Los briefs exactos (ficheros, entidades, rutas, servicios, `cfg` y orden) están en
>      `docs/050-Plugins/briefs.md`; **no se suben las apps** (solo el informe).
>   4. **Prefijos de dominio** en **carpetas** y en **tablas**: `id-`/`id_`, `com-`/`com_`, `pag-`/`pag_`,
>      `ops-`/`ops_`, `dat-`/`dat_`, `sis-`/`sis_` (tablas: `id_usuarios`, `id_roles`, `com_mensajes`,
>      `pag_intentos`, `ops_tks`, `dat_archivos`, `dat_urls`, `sis_apps`…). Herramienta global
>      `agents/scripts/datos/renombrar-tablas.ts` + `src/02-controllers/server/migraciones.ts` (idempotente: `ALTER TABLE … RENAME` sólo si la vieja existe
>      y la nueva no) y **los mismos renombres en el seed** (`router.seed()` los aplica antes de sembrar), para que un
>      consumidor que suba de SHA no pierda datos.
>   5. **Contratos cliente/servidor al CORE**: el `GET contratos` vive en `src/02-controllers/contratos/` (ya no es un
>      plugin) y el WebSocket en `src/03-plugins/01-sistema/sis-websocket/` (el contrato en vivo, con los mismos tipos en el
>      servidor y en el cliente).
>   6. **Documentación centralizada en `docs/` (sección C)**: cada plugin tiene su hoja
>      `docs/050-Plugins/<plugin>.md` (plantilla homogénea: qué es, cuándo usarlo, montar, tablas, rutas,
>      configuración, roles, eventos, consumo por Deno con el SHA, pruebas y la frontera con la app) y su
>      diagrama entidad-relación en `docs/999-Adjuntos/er/<plugin>.svg` (fuente JSON en
>      `docs/999-Adjuntos/er/fuentes/`, pintado con `deno task er:diagramas`). **UN solo visor**:
>      `docs/index.html` (árbol lateral, búsqueda e índice «En esta hoja») que entiende los wikilinks
>      (`[[hoja]]`) y los embeds (`![[adjunto]]`). En `src/` solo queda código (y `src/03-plugins/README.md`
>      con el mapa plugin → hoja). Generadores: `agents/scripts/docs/docs-plugins.ts` (`deno task docs:plugins`),
>      `agents/scripts/diagramas/er-diagramas.ts` (`deno task er:diagramas`) y `agents/scripts/docs/docs-frontmatter.ts`
>      (`deno task docs:frontmatter`, que normaliza el frontmatter Obsidian de todas las hojas).
>      **Prueba de la plantilla**: `tests/arch/docs-plugins.test.ts` (falla si un plugin no cumple la
>      plantilla, si queda documentación en `src/`, si el visor no lista todas las hojas o si le falta su ER).
>      El patrón de **compartir por endpoint** (`/cdn/`) queda documentado en `agents/skills/plugins.md` y en
>      `agents/skills/consumo-cdn.md`.
>   7. **Tabla de pines** (`docs/050-Plugins/pines.md`): `crm/api-crm` (`2b2bae6e…`), `peon/api-peon` (`5f73804f…`),
>      `whatsapp-bot` (`445e10dd…`), `cocontable/api-cocontable` (`2b2bae6e…`), `avatar/api-avatar` (`22eaf81a…`),
>      `avatar/frontend-avatar` (`2b2bae6e…`) y el lab `agents/labs/megaretail` (`dd6d4b73…`), con lo que rompe y qué hay que
>      tocar para subir. **No se sube ninguno**: el SHA nuevo lo pone el orquestador al commitear.
>   8. **Sección E — plugin `cdn`** (`src/03-plugins/04-datos/dat-cdn/`): carpetas expuestas por HTTP con **prefijo por
>      callback** (`services.prefijo`; por defecto, la unión de las dos últimas carpetas), **error al registrar si dos
>      carpetas dan el mismo prefijo**, MIME, **ETag** (sha-256) + `cache-control` + 304 con `If-None-Match`, **sin
>      listar directorios** y **sin path traversal** (la ruta se valida antes de leer), `cfg.token` opcional. Se sirve
>      en `/cdn/<prefijo>/<ruta>` (encaja con el gateway `/<appid>/…`).
>   9. **Sección F — plugin `url`** (`src/03-plugins/04-datos/dat-url/`): tabla `dat_urls` con **id autoincremental codificado en
>      base 62** (`0-9a-zA-Z`, sensible a mayúsculas: se pidió «base 36 case sensitive», pero base 36 no distingue
>      mayúsculas), destino, tipo, `origin`+`idorigin`, `iempresa`, estado `activo`/`anulado`, expiración y contador de
>      visitas; formato público `sitio.com#u-<código>`; `GET url/{codigo}` resuelve (302 / 410 anulado o vencido / 404),
>      `POST url/{codigo}/anular` mata un enlace y `POST urls/anular` mata los de un `origin`+`idorigin` menos el
>      vigente (evita el pago doble). Pruebas: `tests/plugins/04-datos/cdn-url.test.ts`.
>   10. **Documentación y skills al día**: nombres de tabla con prefijo en `docs/050-Plugins/*.md`, `agents/skills/*.md`,
>      `docs/README.md`, `README.md` y `agents/specs/foundation/50-plugins.md` (el bloque de permisos reescrito con el modelo
>      actual y los bloques de WhatsApp y CRM marcados como «salieron de DER»); la frontera transversal/particular, con
>      ejemplos, en `agents/skills/plugins.md`.
>   - **Pendiente (no es de esta sección)**: la sección **H** (`rag` + prefijos de tipo y enlaces de un solo uso en
>     `url`) es del agente `der-rag`; los **SVG** de los diagramas hay que regenerarlos con
>     `deno task docs:plugins:svg` (hace falta red); y las **pruebas no se pudieron correr** en este entorno (sin shell:
>     el workspace no deja conceder permisos de escritura al proceso), así que todo queda **razonado, no ejecutado**.