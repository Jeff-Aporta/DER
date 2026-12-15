---
title: AGENTS.md — DER
Estado: vigente
Autor: Jeff Aporta
tags: [agentes, indice]
aliases: [AGENTS, agents]
---

# AGENTS.md — DER

> **Índice exhaustivo de los `.md` de este repo (cero huérfanos).**
> El estándar de esta estructura: `dsh-homogenize/agents/specs/estandar-homogenizacion.md` (repo `Jeff-Aporta/dsh-homogenize`).

DER es la **librería transversal** del estudio (Deno primero, sin build): se define una sola vez, en JSON, el schema de las entidades y su POJO, y de ahí salen los controllers REST que usan el client (fetch) y el server (SQL agnóstico: PostgreSQL, PGlite, SQLite, MySQL, MSSQL). Todo lo que se repite en varias apps (identidad, permisos, mensajes, pagos, errores, CDN, RAG…) vive aquí como **plugin JSON** que el consumidor arma; lo que es de una app concreta (el CRM, el catálogo de productos, el gateway de WhatsApp), en el repo de esa app.

<!-- INICIO ÍNDICE GENERADO POR migrar-agents.mjs -->
## Runbooks

- [README](agents/runbooks/README.md) — Los runbooks (el CÓMO)
- [docs-centralizadas](agents/runbooks/docs-centralizadas.md) — Centralizar la documentación de un repo en docs/ con un único visor HTML, wikilinks, frontmatter Obsidian y diagramas ER por módulo, sin dejar visores ni hojas dentro de src/.
- [diagramas-svg-png](agents/runbooks/diagramas-svg-png.md) — Pintar los diagramas (ER, clases, flujo) en SVG y PNG con Playwright headless (Edge o Chromium) desde el JSON de diagram.ts, y enlazarlos desde la hoja.
- [front-public-controllers](agents/runbooks/front-public-controllers.md) — Un front consume los controllers que sirve su API (sin vendor de DER)
- [tipos-derivados-del-zod](agents/runbooks/tipos-derivados-del-zod.md) — Derivar los tipos del Zod y que el check cubra todo el repo
- [vista-protegida](agents/runbooks/vista-protegida.md) — Registrar una vista protegida en una API sobre DER

## Especificaciones

- [FOUNDATION](agents/specs/FOUNDATION.md) — FOUNDATION — Specs fundación de DER
- [README](agents/specs/README.md) — Las specs (el QUÉ)
- [VISTAS-TEMPLATE-ROLES-JWT](agents/specs/VISTAS-TEMPLATE-ROLES-JWT.md) — Origen: el modal "Administradores" del panel 4399 es demasiado complejo (lista todos los admins). El autor
- [W2H](agents/specs/W2H.md) — W2H — Cómo mantener las specs fundación (What → How)
- [10-objetos](agents/specs/foundation/10-objetos.md) — "10 — Objetos: schemas, POJOs, Zod, registro, entidades, query, diagramas"
- [20-controllers](agents/specs/foundation/20-controllers.md) — "20 — Controllers: base común y client fetch"
- [25-navegador](agents/specs/foundation/25-navegador.md) — "25 — Motor de navegador: datos en el navegador (IndexedDB)"
- [30-servidor](agents/specs/foundation/30-servidor.md) — "30 — Servidor: ServerController, motores, seed, sync, secuencias, índices, propagación"
- [40-router-hosts](agents/specs/foundation/40-router-hosts.md) — 40 — Router, tabla de rutas, seguridad por ruta, documentación servida y hosts
- [50-plugins](agents/specs/foundation/50-plugins.md) — "50 — Plugins JSON: createClient / createServer, identidad, permisos, embeddings, archivos, errores y penalizaciones"
- [60-arquitectura-cdn](agents/specs/foundation/60-arquitectura-cdn.md) — 60 — Arquitectura, consumo por CDN, estilo, guardianes y tests
- [_BRIEF-DESTILACION](agents/specs/foundation/_BRIEF-DESTILACION.md) — Brief de destilación — reconstruir DER desde las specs

## Skills

- [README](agents/skills/README.md) — Skills de DER — temario para agentes
- [apps](agents/skills/apps.md) — "Skill: apps (la instancia de negocio)"
- [archivos](agents/skills/archivos.md) — "Skill: gestión de archivos"
- [atencion](agents/skills/atencion.md) — "Skill: atencion"
- [calificaciones](agents/skills/calificaciones.md) — "Skill: calificaciones"
- [canal](agents/skills/canal.md) — "Skill: canal de bots"
- [capacidades](agents/skills/capacidades.md) — Catálogo (`ZCapacidad`, `src/00-common/schemas.ts`): `sesion`, `permisos`, `contexto`, `identidad`, `almacen`, `notificar`, `auditoria`. El tipo de cada proveed
- [cdn](agents/skills/cdn.md) — "Skill: cdn (compartir carpetas por HTTP)"
- [consumo-cdn](agents/skills/consumo-cdn.md) — "Skill: consumir DER por CDN con Deno"
- [contratos](agents/skills/contratos.md) — "Skill: contratos (el contrato homogéneo que sirve el servidor)"
- [controllers](agents/skills/controllers.md) — "Skill: controllers (client fetch y server SQL)"
- [cuturl](agents/skills/cuturl.md) — "Skill: cuturl (el acortador de URLs)"
- [disparadores](agents/skills/disparadores.md) — "Skill: disparadores (tandas de registros nuevos y la tool «lanzar-agente»)"
- [embeddings](agents/skills/embeddings.md) — "Skill: caché de embeddings (plugin de embeddings)"
- [errores](agents/skills/errores.md) — "Skill: errores (el sistema genérico de errores)"
- [estilo](agents/skills/estilo.md) — "Skill: estilo y reglas para modificar DER"
- [identity](agents/skills/identity.md) — "Skill: entidad usuarios (plugin de identidad)"
- [mcp](agents/skills/mcp.md) — "Skill: MCP (Model Context Protocol)"
- [mensajes](agents/skills/mensajes.md) — "Skill: mensajes"
- [navegador](agents/skills/navegador.md) — "Skill: motor de navegador (los datos en el frente)"
- [notificaciones](agents/skills/notificaciones.md) — "Skill: notificaciones"
- [objetos](agents/skills/objetos.md) — "Skill: objetos (schemas, POJOs, registro, secuencias, query)"
- [pagos](agents/skills/pagos.md) — "Skill: pagos (intentos por app)"
- [penalizaciones](agents/skills/penalizaciones.md) — "Skill: penalizaciones"
- [permisos](agents/skills/permisos.md) — "Skill: permisos (RBAC: roles, acciones y matriz en la base)"
- [plugins](agents/skills/plugins.md) — "Skill: plugins JSON (createClient / createServer, paths, puertas)"
- [public-controllers](agents/skills/public-controllers.md) — "Skill: public-controllers (los controllers de cliente los sirve el servidor)"
- [rag](agents/skills/rag.md) — "Skill: rag (el índice compartido de recuperación)"
- [reacciones](agents/skills/reacciones.md) — "Skill: reacciones"
- [roles](agents/skills/roles.md) — "Skill: roles (globales y por app)"
- [servidor](agents/skills/servidor.md) — "Skill: servidor (motores, seed, propagación, router, hosts)"
- [tks](agents/skills/tks.md) — "Skill: tiquetes (tks) — EL tiquete transversal"
- [vistas](agents/skills/vistas.md) — "Skill: vistas (plantillas por CDN servidas en /views)"
- [voz](agents/skills/voz.md) — "Skill: voz"

## Herramientas y scripts

- [README](agents/scripts/README.md) — Los scripts (las herramientas)

## Subproyectos

- [010-Arquitectura](docs/010-General/010-Arquitectura.md) — Arquitectura y decisiones
- [020-Consumo-por-CDN](docs/010-General/020-Consumo-por-CDN.md) — Consumo por CDN
- [030-Migracion-definiciones](docs/010-General/030-Migracion-definiciones.md) — Definiciones: `listar` y banderas (migración)
- [040-Propuesta-Plugins-Transversales](docs/010-General/040-Propuesta-Plugins-Transversales.md) — Propuesta: que sistemas recurrentes se abstraen en DER
- [010-Schemas-y-POJOs](docs/020-Objetos/010-Schemas-y-POJOs.md) — Schemas, POJOs y Zod
- [020-Obj-y-acciones-JSON](docs/020-Objetos/020-Obj-y-acciones-JSON.md) — Obj y acciones JSON
- [030-Entidades-y-rutas](docs/020-Objetos/030-Entidades-y-rutas.md) — Entidades y rutas REST
- [040-Query](docs/020-Objetos/040-Query.md) — Query: filtros, orden, paginación
- [010-Controllers](docs/030-Controllers/010-Controllers.md) — Controllers
- [020-Propagacion-y-multi-db](docs/030-Controllers/020-Propagacion-y-multi-db.md) — Propagación de detalles y multi-db
- [030-SSE-y-cfg](docs/030-Controllers/030-SSE-y-cfg.md) — SSE y configuración JSON
- [040-Documentacion-servida](docs/030-Controllers/040-Documentacion-servida.md) — Documentación servida (/doc)
- [050-Motor-navegador](docs/030-Controllers/050-Motor-navegador.md) — Motor de navegador (los datos en el frente)
- [010-Motores-seed-y-sync](docs/040-Servidor/010-Motores-seed-y-sync.md) — Motores, seed, syncSchema, secuencias e índices
- [020-Hosts](docs/040-Servidor/020-Hosts.md) — Hosts: Azure, Workers, Deno
- [010-Seguridad](docs/050-Plugins/010-Seguridad.md) — Seguridad: identidad y permisos
- [020-Embeddings](docs/050-Plugins/020-Embeddings.md) — Embeddings: caché, búsqueda, perfiles de usuario y purga declarativa
- [030-Archivos](docs/050-Plugins/030-Archivos.md) — Gestión de archivos: carpetas, archivos y almacén del consumidor
- [040-Errores](docs/050-Plugins/040-Errores.md) — Errores: el sistema genérico de errores (middleware, reportes y ciclo de vida)
- [050-Penalizaciones](docs/050-Plugins/050-Penalizaciones.md) — Penalizaciones: vectores de intentos fallidos
- [060-Modelo-de-datos](docs/050-Plugins/060-Modelo-de-datos.md) — Modelo de datos de los plugins
- [070-Tks](docs/050-Plugins/070-Tks.md) — Tiquetes: EL tiquete transversal (tablero + negocio)
- [080-Mensajes](docs/050-Plugins/080-Mensajes.md) — Mensajes: el hilo que cualquier entidad puede tener
- [090-Calificaciones-y-reacciones](docs/050-Plugins/090-Calificaciones-y-reacciones.md) — Calificaciones y reacciones: el voto sobre cualquier entidad
- [100-Canal](docs/050-Plugins/100-Canal.md) — Canal de bots: la entrada (ahora en deno-utils)
- [110-Notificaciones](docs/050-Plugins/110-Notificaciones.md) — Notificaciones: la campana con contador
- [140-Atencion](docs/050-Plugins/140-Atencion.md) — Atención omnicanal: WhatsApp y Telegram con modo entrenamiento y calificación
- [150-Reportes](docs/050-Plugins/150-Reportes.md) — "Reportes: el plugin eliminado y dónde viven ahora"
- [160-Voz](docs/050-Plugins/160-Voz.md) — Voz: la voz de cada app y la sintesis de notas de voz
- [180-Permisos](docs/050-Plugins/180-Permisos.md) — "Permisos: roles, acciones y matriz (RBAC en la base)"
- [190-Apps](docs/050-Plugins/190-Apps.md) — "Apps: la instancia de negocio (iapp) con su marca, su modo y su purga"
- [210-Pagos](docs/050-Plugins/210-Pagos.md) — "Pagos: intentos de pago por app (transferencia, tarjeta y efectivo)"
- [220-Contratos](docs/050-Plugins/220-Contratos.md) — "Contratos: el contrato homogéneo que sirve el servidor y consume el front"
- [230-CDN](docs/050-Plugins/230-CDN.md) — CDN: compartir carpetas por HTTP
- [240-Cuturl](docs/050-Plugins/240-Cuturl.md) — Acortador de URLs
- [250-RAG](docs/050-Plugins/250-RAG.md) — RAG (índice compartido de recuperación)
- [260-Vistas-roles-y-JWT](docs/050-Plugins/260-Vistas-roles-y-JWT.md) — Vistas por plantilla, roles globales y por app, y JWT de 48 h
- [270-Public-controllers](docs/050-Plugins/270-Public-controllers.md) — "Public-controllers: los controllers de cliente que sirve el servidor"
- [b36-inventario-pks](docs/050-Plugins/b36-inventario-pks.md) — b36 · inventario de pk de los plugins (y los labs) de DER
- [bitacora-b](docs/050-Plugins/bitacora-b.md) — Bitácora del refactor: sección B (inventario, consolidación, desaturación) + C, E y F
- [bitacora-h](docs/050-Plugins/bitacora-h.md) — Bitácora del refactor: sección H (RAG compartido, prefijos de tipo y enlaces de un solo uso)
- [briefs](docs/050-Plugins/briefs.md) — Briefs: qué absorbe cada app cuando un plugin sale de DER
- [com-atencion](docs/050-Plugins/com-atencion.md) — Atención omnicanal · plugin de DER
- [com-calificaciones](docs/050-Plugins/com-calificaciones.md) — Calificaciones · plugin de DER
- [com-mensajes](docs/050-Plugins/com-mensajes.md) — Mensajes · plugin de DER
- [com-notificaciones](docs/050-Plugins/com-notificaciones.md) — Notificaciones · plugin de DER
- [com-reacciones](docs/050-Plugins/com-reacciones.md) — Reacciones · plugin de DER
- [dat-archivos](docs/050-Plugins/dat-archivos.md) — Archivos · plugin de DER
- [dat-cdn](docs/050-Plugins/dat-cdn.md) — CDN · plugin de DER
- [dat-cuturl](docs/050-Plugins/dat-cuturl.md) — Acortador de URLs · plugin de DER
- [dat-embeddings](docs/050-Plugins/dat-embeddings.md) — Embeddings · plugin de DER
- [dat-rag](docs/050-Plugins/dat-rag.md) — RAG (índice compartido) · plugin de DER
- [id-identity](docs/050-Plugins/id-identity.md) — Identidad · plugin de DER
- [id-permisos](docs/050-Plugins/id-permisos.md) — Permisos (RBAC) · plugin de DER
- [id-roles](docs/050-Plugins/id-roles.md) — Roles globales y por app · plugin de DER
- [inventario](docs/050-Plugins/inventario.md) — Inventario de plugins: qué hay, qué se fusió y qué se fue a cada app
- [ops-penalizaciones](docs/050-Plugins/ops-penalizaciones.md) — Penalizaciones · plugin de DER
- [ops-tks](docs/050-Plugins/ops-tks.md) — Tiquetes · plugin de DER
- [pag-pagos](docs/050-Plugins/pag-pagos.md) — Pagos · plugin de DER
- [pines](docs/050-Plugins/pines.md) — Tabla de pines: cada consumidor, su SHA de DER y qué necesitaría para subir
- [sis-apps](docs/050-Plugins/sis-apps.md) — Apps · plugin de DER
- [sis-disparadores](docs/050-Plugins/sis-disparadores.md) — Disparadores (tandas de registros nuevos y la tool «lanzar-agente») · plugin de DER
- [sis-errores](docs/050-Plugins/sis-errores.md) — Errores · plugin de DER
- [sis-mcp](docs/050-Plugins/sis-mcp.md) — MCP (Model Context Protocol) · plugin de DER
- [sis-vistas](docs/050-Plugins/sis-vistas.md) — Vistas por plantilla · plugin de DER
- [sis-voz](docs/050-Plugins/sis-voz.md) — Voz · plugin de DER
- [sis-websocket](docs/050-Plugins/sis-websocket.md) — WebSocket · plugin de DER
- [README](docs/README.md) — DER · Punto de entrada
- [auditoria-cierre](docs/auditoria-cierre.md) — Auditoría DER · cierre del refactor (comparado con la línea base)
- [auditoria-linea-base](docs/auditoria-linea-base.md) — Auditoría DER · línea base
- [productos-faq](labs/examples/docs/productos-faq.md) — - **¿Por qué `list()` no trae la categoría?** `list()` es aplanado; usa `query({ include: { categoria: true } })`.
- [productos](labs/examples/docs/productos.md) — Catálogo de productos vendibles. Cada producto pertenece (opcionalmente) a una categoría.
- [README](labs/megaretail/README.md) — MegaRetail Global S.A. — laboratorio DER
- [mr-app](labs/megaretail/front/src/js/components/mr/mr-app.md) — Shell de MegaRetail: barra (iswc-app-shell), navegación de ui/app.json, selector de usuario y la vista activa.
- [mr-entity-grid](labs/megaretail/front/src/js/components/mr/mr-entity-grid.md) — Listado de una entidad con iswc-ag-grid: columnas del schema + JSON, datos por query (?q= base64url) paginados en el server.
- [mr-entity-view](labs/megaretail/front/src/js/components/mr/mr-entity-view.md) — Catálogo de una entidad: cabecera con acciones, grilla y editor modal con el formulario generado.
- [mr-flow](labs/megaretail/front/src/js/components/mr/mr-flow.md) — Pantalla de un flujo de negocio de ui/flujos.json: formulario generado del schema del flujo y llamada al path del plugin DER.
- [mr-form-lista](labs/megaretail/front/src/js/components/mr/mr-form-lista.md) — Campo de lista (carrito): filas con un mr-form compacto generado del schema del campo, agregar y quitar.
- [mr-form](labs/megaretail/front/src/js/components/mr/mr-form.md) — Formulario generado desde un FormModel (schema DER + JSON de UI): cada campo elige su control del kit.
- [mr-pager](labs/megaretail/front/src/js/components/mr/mr-pager.md) — Paginador de consultas DER: anterior/siguiente, página y tamaño. Sin total (DER no lo devuelve).
- [mr-relation-field](labs/megaretail/front/src/js/components/mr/mr-relation-field.md) — Campo de relación: etiqueta de la fila elegida (o varias) y botón que abre el selector modal.
- [mr-relation-picker](labs/megaretail/front/src/js/components/mr/mr-relation-picker.md) — Data view de una relación: modal con el grid de la otra entidad; one = exactamente una fila, many = varias.
- [mr-report](labs/megaretail/front/src/js/components/mr/mr-report.md) — Reporte de ui/reportes.json: parámetros (formulario), indicadores (mr-stats) y tabla (iswc-ag-grid) con columnas JSON.
- [mr-session](labs/megaretail/front/src/js/components/mr/mr-session.md) — Sesión del lab sin contraseña: select de usuarios, rol efectivo y modal con lo que ese rol puede hacer.
- [mr-stats](labs/megaretail/front/src/js/components/mr/mr-stats.md) — Fila de iswc-stat definidos en JSON: valor por consulta Obj.getValue sobre el resultado y formato.
- [README](src/03-plugins/README.md) — Plugins de DER · mapa de la documentación

## Documentación

- [README](README.md) — DER

<!-- FIN ÍNDICE GENERADO POR migrar-agents.mjs -->

## Estructura

```
DER/
  agents/       (4 entradas) el material de los agentes: specs (el QUÉ), runbooks (el CÓMO), skills (el temario) y scripts (las herramientas)
  docs/         (8 entradas) la documentación: README.md (el índice), index.html (el visor) y las secciones numeradas
  labs/examples/ (5 entradas) los ejemplos que se ejecutan (deno task example)
  labs/         (1 entrada) los laboratorios: pruebas sueltas de ideas, no código de la librería
  src/          (4 entradas) el código: 00-common, 01-objects, 02-controllers, 03-plugins
  tests/        (11 entradas) las pruebas, por tema (tests/arch vigila la arquitectura)
  tools/        (5 entradas) los generadores de docs y diagramas (son del producto: se quedan en la raíz)
```

## Reglas y comandos

1. **El gate manda**: `deno task test:all` (= `deno task check:all` + `deno lint` + `deno task test`). Nada en rojo; no se salta, desactiva ni pone en cuarentena ninguna prueba.
2. **Las reglas del repo** (capas `00-common ← 01-objects ← 02-controllers ← 03-plugins`, imports por el alias `@Jeff-Aporta/DER/…`, tipos solo en `schemas.ts`) están en [docs/README.md](docs/README.md) («Reglas para agentes») y **mandan**.
3. **Los `.md` de contexto al día**: todo cambio relevante se refleja en la documentación, las specs y los runbooks, en el mismo commit.
4. **Generar la documentación**: `deno task docs:plugins` (hojas de plugin y índice del visor), `deno task docs:frontmatter` (frontmatter y wikilinks), `deno task er:diagramas` (los SVG del diagrama entidad-relación).
5. **Commit selectivo**: `git add <rutas>` (nunca `git add -A`), mensaje en español, **sin** trailers `Co-Authored-By`.
6. **Nada se borra**: lo publicado se archiva; los datos reales y los secretos no se tocan.
7. **La estructura manda**: `docs/` con índice y visor, `agents/` con `specs/`, `runbooks/`, `skills/` y `scripts/`, y este `AGENTS.md` sin huérfanos. Lo que es de los agentes vive bajo `agents/`; el código y las herramientas del producto se quedan en la raíz.
8. **Las skills se sirven por CDN** desde `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/` (con el estándar `agents/`, 3-dic-2026). Los consumidores que enlazaban `DER@main/skills/` tienen que actualizar su enlace; los pines por SHA antiguo siguen sirviendo el path viejo.
