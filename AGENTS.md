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
- [asistente-en-una-app](agents/runbooks/asistente-en-una-app.md) — Poner el asistente de IA en una app
- [diagramas-svg-png](agents/runbooks/diagramas-svg-png.md) — Pintar los diagramas (ER, clases, flujo) en SVG y PNG con Playwright headless (Edge o Chromium) a partir del JSON de diagram.ts, y dejarlos en docs/999-Adjuntos con el enlace en la hoja.
- [docs-centralizadas](agents/runbooks/docs-centralizadas.md) — Centralizar la documentación de un repo en docs/ con un único visor HTML, wikilinks, frontmatter Obsidian y diagramas ER por módulo, sin dejar visores ni hojas dentro de src/.
- [front-public-controllers](agents/runbooks/front-public-controllers.md) — Un front consume los controllers que sirve su API (sin vendor de DER)
- [salida-validada](agents/runbooks/salida-validada.md) — Validar la salida de una entidad (el Zod de sus columnas y sus relaciones)
- [invariantes-consistencia](agents/runbooks/invariantes-consistencia.md) — El catálogo de invariantes de DER (detectar, reconfirmar y reportar)
- [tipos-derivados-del-zod](agents/runbooks/tipos-derivados-del-zod.md) — Derivar los tipos del Zod y que el check cubra todo el repo
- [vista-protegida](agents/runbooks/vista-protegida.md) — Registrar una vista protegida en una API sobre DER
- [visor-playwright](agents/runbooks/visor-playwright.md) — Verificar con Playwright el visor de docs/ (el custom element docs-book del kit iswc-docs-kit): servir las hojas por HTTP en un puerto libre, abrir el visor, esperar a que pinten la hoja principal y una hoja de plugin, y exigir cero errores de consola y cero respuestas 400 o más.

## Especificaciones

- [FOUNDATION](agents/specs/FOUNDATION.md) — FOUNDATION — Specs fundación de DER
- [README](agents/specs/README.md) — Las specs (el QUÉ)
- [VISTAS-TEMPLATE-ROLES-JWT](agents/specs/VISTAS-TEMPLATE-ROLES-JWT.md) — Origen: el modal "Administradores" del panel 4399 es demasiado complejo (lista todos los admins). El autor
- [W2H](agents/specs/W2H.md) — W2H — Cómo mantener las specs fundación (What → How)
- [carrito](agents/specs/carrito.md) — "Spec: el carrito de venta (plugin `car-carritos`)"
- [10-objetos](agents/specs/foundation/10-objetos.md) — "10 — Objetos: schemas, POJOs, Zod, registro, entidades, query, diagramas"
- [20-controllers](agents/specs/foundation/20-controllers.md) — "20 — Controllers: base común y client fetch"
- [25-navegador](agents/specs/foundation/25-navegador.md) — "25 — Motor de navegador: datos en el navegador (IndexedDB)"
- [30-servidor](agents/specs/foundation/30-servidor.md) — "30 — Servidor: ServerController, motores, seed, sync, secuencias, índices, propagación"
- [40-router-hosts](agents/specs/foundation/40-router-hosts.md) — 40 — Router, tabla de rutas, seguridad por ruta, documentación servida y hosts
- [50-plugins](agents/specs/foundation/50-plugins.md) — "50 — Plugins JSON: createClient / createServer, identidad, permisos, embeddings, archivos, errores y penalizaciones"
- [60-arquitectura-cdn](agents/specs/foundation/60-arquitectura-cdn.md) — 60 — Arquitectura, consumo por CDN, estilo, guardianes y tests
- [_BRIEF-DESTILACION](agents/specs/foundation/_BRIEF-DESTILACION.md) — Brief de destilación — reconstruir DER desde las specs
- [invariantes-der](agents/specs/invariantes-der.md) — "Invariantes de DER — el catálogo de casos base y el protocolo de consistencia"

## Skills

- [README](agents/skills/README.md) — Skills de DER — temario para agentes
- [apps](agents/skills/apps.md) — "Skill: apps (la instancia de negocio)"
- [archivos](agents/skills/archivos.md) — "Skill: gestión de archivos"
- [asistente](agents/skills/asistente.md) — "Skill: asistente (el asistente de IA de las apps: dsh + OpenRouter + MCP)"
- [atencion](agents/skills/atencion.md) — "Skill: atencion"
- [calificaciones](agents/skills/calificaciones.md) — "Skill: calificaciones"
- [canal](agents/skills/canal.md) — "Skill: canal de bots"
- [capacidades](agents/skills/capacidades.md) — Catálogo (`ZCapacidad`, `src/00-common/schemas.ts`): `sesion`, `permisos`, `contexto`, `identidad`, `almacen`, `notificar`, `auditoria`. El tipo de cada proveed
- [cdn](agents/skills/cdn.md) — "Skill: cdn (compartir carpetas por HTTP)"
- [consumo-cdn](agents/skills/consumo-cdn.md) — "Skill: consumir DER por CDN con Deno"
- [contratos](agents/skills/contratos.md) — "Skill: contratos (el contrato homogéneo que sirve el servidor)"
- [controllers](agents/skills/controllers.md) — "Skill: controllers (client fetch y server SQL)"
- [cuturl](agents/skills/cuturl.md) — "Skill: cuturl (el acortador de URLs)"
- [dat-plugins](agents/skills/dat-plugins.md) — "Skill: dat-plugins (el registro de plugins)"
- [disparadores](agents/skills/disparadores.md) — "Skill: disparadores (tandas de registros nuevos y tool «lanzar-agente»)"
- [embeddings](agents/skills/embeddings.md) — "Skill: caché de embeddings (plugin de embeddings)"
- [errores](agents/skills/errores.md) — "Skill: errores (el sistema genérico de errores)"
- [estilo](agents/skills/estilo.md) — "Skill: estilo y reglas para modificar DER"
- [historial](agents/skills/historial.md) — "Skill: historial"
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

- [productos-faq](agents/labs/examples/docs/productos-faq.md) — - **¿Por qué `list()` no trae la categoría?** `list()` es aplanado; usa `query({ include: { categoria: true } })`.
- [productos](agents/labs/examples/docs/productos.md) — Catálogo de productos vendibles. Cada producto pertenece (opcionalmente) a una categoría.
- [README](agents/labs/megaretail/README.md) — MegaRetail Global S.A. — laboratorio DER
- [mr-app](agents/labs/megaretail/front/src/js/components/mr/mr-app.md) — Shell de MegaRetail: barra (iswc-app-shell), navegación de ui/app.json, selector de usuario y la vista activa.
- [mr-entity-grid](agents/labs/megaretail/front/src/js/components/mr/mr-entity-grid.md) — Listado de una entidad con iswc-ag-grid: columnas del schema + JSON, datos por query (?q= base64url) paginados en el server.
- [mr-entity-view](agents/labs/megaretail/front/src/js/components/mr/mr-entity-view.md) — Catálogo de una entidad: cabecera con acciones, grilla y editor modal con el formulario generado.
- [mr-flow](agents/labs/megaretail/front/src/js/components/mr/mr-flow.md) — Pantalla de un flujo de negocio de ui/flujos.json: formulario generado del schema del flujo y llamada al path del plugin DER.
- [mr-form-lista](agents/labs/megaretail/front/src/js/components/mr/mr-form-lista.md) — Campo de lista (carrito): filas con un mr-form compacto generado del schema del campo, agregar y quitar.
- [mr-form](agents/labs/megaretail/front/src/js/components/mr/mr-form.md) — Formulario generado desde un FormModel (schema DER + JSON de UI): cada campo elige su control del kit.
- [mr-pager](agents/labs/megaretail/front/src/js/components/mr/mr-pager.md) — Paginador de consultas DER: anterior/siguiente, página y tamaño. Sin total (DER no lo devuelve).
- [mr-relation-field](agents/labs/megaretail/front/src/js/components/mr/mr-relation-field.md) — Campo de relación: etiqueta de la fila elegida (o varias) y botón que abre el selector modal.
- [mr-relation-picker](agents/labs/megaretail/front/src/js/components/mr/mr-relation-picker.md) — Data view de una relación: modal con el grid de la otra entidad; one = exactamente una fila, many = varias.
- [mr-report](agents/labs/megaretail/front/src/js/components/mr/mr-report.md) — Reporte de ui/reportes.json: parámetros (formulario), indicadores (mr-stats) y tabla (iswc-ag-grid) con columnas JSON.
- [mr-session](agents/labs/megaretail/front/src/js/components/mr/mr-session.md) — Sesión del lab sin contraseña: select de usuarios, rol efectivo y modal con lo que ese rol puede hacer.
- [mr-stats](agents/labs/megaretail/front/src/js/components/mr/mr-stats.md) — Fila de iswc-stat definidos en JSON: valor por consulta Obj.getValue sobre el resultado y formato.
- [030-Migracion-definiciones](agents/notas/030-Migracion-definiciones.md) — Definiciones: `listar` y banderas (migración)
- [040-Propuesta-Plugins-Transversales](agents/notas/040-Propuesta-Plugins-Transversales.md) — Propuesta: que sistemas recurrentes se abstraen en DER
- [100-Canal](agents/notas/100-Canal.md) — Canal de bots: la entrada (ahora en deno-utils)
- [auditoria-cierre](agents/notas/auditoria-cierre.md) — Auditoría DER · cierre del refactor (comparado con la línea base)
- [auditoria-linea-base](agents/notas/auditoria-linea-base.md) — Auditoría DER · línea base
- [b36-inventario-pks](agents/notas/b36-inventario-pks.md) — b36 · inventario de pk de los plugins (y los labs) de DER
- [bitacora-b](agents/notas/bitacora-b.md) — Bitácora del refactor: sección B (inventario, consolidación, desaturación) + C, E y F
- [bitacora-h](agents/notas/bitacora-h.md) — Bitácora del refactor: sección H (RAG compartido, prefijos de tipo y enlaces de un solo uso)
- [briefs](agents/notas/briefs.md) — Briefs: qué absorbe cada app cuando un plugin sale de DER
- [inventario](agents/notas/inventario.md) — Inventario de plugins: qué hay, qué se fusió y qué se fue a cada app
- [pines](agents/notas/pines.md) — Tabla de pines: cada consumidor, su SHA de DER y qué necesitaría para subir
- [README](agents/salud/README.md) — Esta carpeta es el **semillero de los chequeos de salud** de DER: el contexto `consistencia` del sistema de pruebas
- [README](agents/scripts/README.md) — El índice de TODOS los scripts de DER: qué hace cada uno, cómo se corre (deno o node), qué entrada toma y qué salida deja. Agrupados en auditoria, codemods, construccion, datos, diagramas, docs, formato y lint.
- [com-atencion](agents/scripts/docs/com-atencion.md) — La bandeja de atención al cliente por WhatsApp y Telegram: canales, clientes, chats, un bot que propone o responde y la calificación de cada respuesta.
- [com-calificaciones](agents/scripts/docs/com-calificaciones.md) — Calificar cualquier registro (un tiquete, un producto, una respuesta) con un número de -10 a 10.
- [com-mensajes](agents/scripts/docs/com-mensajes.md) — El hilo de conversación que cualquier registro puede tener: comentarios, mensajes privados o reseñas, con respuestas anidadas.
- [com-notificaciones](agents/scripts/docs/com-notificaciones.md) — La campana: avisos a un usuario o a todos, con el contador de lo que no ha leído y las preferencias de cada uno.
- [com-reacciones](agents/scripts/docs/com-reacciones.md) — Reacciones con emoji sobre cualquier registro (un mensaje, un producto, una publicación).
- [dat-archivos](agents/scripts/docs/dat-archivos.md) — Guarda archivos y carpetas como un disco, con URLs firmadas para descargar y la posibilidad de colgar un archivo de cualquier registro de la app.
- [dat-cdn](agents/scripts/docs/dat-cdn.md) — Comparte carpetas por HTTP sin publicar el repositorio: tú decides qué se sirve y desde dónde.
- [dat-cuturl](agents/scripts/docs/dat-cuturl.md) — Enlaces cortos con un código público, por ejemplo para los links de pago.
- [dat-embeddings](agents/scripts/docs/dat-embeddings.md) — Busca por significado y no solo por palabras: guarda los embeddings de los textos (sin repetir llamadas al modelo) y los compara.
- [dat-plugins](agents/scripts/docs/dat-plugins.md) — El registro de los **plugins transversales que una app adopta**: cada plugin entra por su **manifiesto** (qué es, de dónde sale, qué hash tiene su contenido y a
- [dat-rag](agents/scripts/docs/dat-rag.md) — El índice donde una app guarda los textos que su asistente debe recordar para contestar mejor.
- [id-identity](agents/scripts/docs/id-identity.md) — Quién es quién: usuarios, contraseñas, inicio de sesión y sesiones con JWT.
- [id-permisos](agents/scripts/docs/id-permisos.md) — Qué puede hacer cada quien: roles, el catálogo de acciones y la matriz rol × acción guardada en la base.
- [id-roles](agents/scripts/docs/id-roles.md) — Los roles de cada usuario, en dos niveles: los que tiene en todo el sistema (por ejemplo `root`) y los que tiene dentro de una app concreta (por ejemplo, admini
- [ops-penalizaciones](agents/scripts/docs/ops-penalizaciones.md) — Frena los ataques de fuerza bruta: cuenta los intentos fallidos (por IP y en total) y hace esperar cada vez más a quien sigue fallando.
- [ops-tks](agents/scripts/docs/ops-tks.md) — El tiquete: un trabajo que alguien resuelve, sea una tarea del tablero o una solicitud de un cliente, con sus estados, sus responsables y su historial.
- [pag-pagos](agents/scripts/docs/pag-pagos.md) — Los intentos de pago de una app: cuánto se debe, cómo se paga (transferencia, tarjeta o efectivo) y en qué estado está.
- [sis-apps](agents/scripts/docs/sis-apps.md) — Cada negocio como una app aislada: su identificador, su marca, su modo y la limpieza de sus datos.
- [sis-disparadores](agents/scripts/docs/sis-disparadores.md) — Vigila una tabla y, cada cierto tiempo, agrupa lo nuevo y lanza una acción con ello (por ejemplo, pasarle a un agente los errores de la última tanda).
- [sis-errores](agents/scripts/docs/sis-errores.md) — Recibe los errores que reporta cualquier app (o cualquier persona) y deja que un agente los tome, informe su avance y los cierre.
- [sis-historial](agents/scripts/docs/sis-historial.md) — Saber quién hizo cada cosa, desde dónde y qué cambió, en cualquier API y sin guardar secretos.
- [sis-mcp](agents/scripts/docs/sis-mcp.md) — Publica el API de DER como un **servidor MCP**: un endpoint JSON-RPC 2.0 en la **raíz del origen** (`POST /mcp`) donde
- [sis-vistas](agents/scripts/docs/sis-vistas.md) — Páginas protegidas servidas desde plantillas en el CDN, según el rol de quien las pide.
- [sis-voz](agents/scripts/docs/sis-voz.md) — La voz con la que habla cada app: qué motor, qué voz y con qué tono convierte el texto en audio.
- [sis-websocket](agents/scripts/docs/sis-websocket.md) — Avisos en vivo del servidor al navegador y consultas de solo lectura, con un contrato único para los dos lados.

## Subproyectos

- [010-Arquitectura](docs/010-General/010-Arquitectura.md) — Arquitectura y decisiones
- [020-Consumo-por-CDN](docs/010-General/020-Consumo-por-CDN.md) — Consumo por CDN
- [010-Schemas-y-POJOs](docs/020-Objetos/010-Schemas-y-POJOs.md) — Schemas, POJOs y Zod
- [020-Obj-y-acciones-JSON](docs/020-Objetos/020-Obj-y-acciones-JSON.md) — Obj y acciones JSON
- [030-Entidades-y-rutas](docs/020-Objetos/030-Entidades-y-rutas.md) — Entidades y rutas REST
- [040-Query](docs/020-Objetos/040-Query.md) — Query: filtros, orden, paginación
- [050-Vivo-y-avisos](docs/020-Objetos/050-Vivo-y-avisos.md) — Vivo: los avisos en vivo de una entidad
- [010-Controllers](docs/030-Controllers/010-Controllers.md) — Controllers
- [020-Propagacion-y-multi-db](docs/030-Controllers/020-Propagacion-y-multi-db.md) — Propagación de detalles y multi-db
- [030-SSE-y-cfg](docs/030-Controllers/030-SSE-y-cfg.md) — SSE y configuración JSON
- [040-Documentacion-servida](docs/030-Controllers/040-Documentacion-servida.md) — Documentación servida (/doc)
- [050-Motor-navegador](docs/030-Controllers/050-Motor-navegador.md) — Motor de navegador (los datos en el frente)
- [060-Contratos](docs/030-Controllers/060-Contratos.md) — "Contratos: el contrato homogéneo que sirve el servidor y consume el front"
- [070-Public-controllers](docs/030-Controllers/070-Public-controllers.md) — "Public-controllers: los controllers de cliente que sirve el servidor"
- [010-Motores-seed-y-sync](docs/040-Servidor/010-Motores-seed-y-sync.md) — Motores, seed, syncSchema, secuencias e índices
- [020-Hosts](docs/040-Servidor/020-Hosts.md) — Hosts: Azure, Workers, Deno
- [000-Como-es-un-plugin](docs/050-Plugins/000-Como-es-un-plugin.md) — Cómo es un plugin
- [060-Modelo-de-datos](docs/050-Plugins/060-Modelo-de-datos.md) — Modelo de datos de los plugins
- [com-atencion](docs/050-Plugins/com-atencion.md) — Atención omnicanal
- [com-calificaciones](docs/050-Plugins/com-calificaciones.md) — Calificaciones
- [com-mensajes](docs/050-Plugins/com-mensajes.md) — Mensajes
- [com-notificaciones](docs/050-Plugins/com-notificaciones.md) — Notificaciones
- [com-reacciones](docs/050-Plugins/com-reacciones.md) — Reacciones
- [dat-archivos](docs/050-Plugins/dat-archivos.md) — Archivos
- [dat-cdn](docs/050-Plugins/dat-cdn.md) — CDN
- [dat-cuturl](docs/050-Plugins/dat-cuturl.md) — Acortador de URLs
- [dat-embeddings](docs/050-Plugins/dat-embeddings.md) — Embeddings
- [dat-plugins](docs/050-Plugins/dat-plugins.md) — Registro de plugins
- [dat-rag](docs/050-Plugins/dat-rag.md) — RAG (índice compartido)
- [id-identity](docs/050-Plugins/id-identity.md) — Identidad
- [id-permisos](docs/050-Plugins/id-permisos.md) — Permisos (RBAC)
- [id-roles](docs/050-Plugins/id-roles.md) — Roles globales y por app
- [ops-penalizaciones](docs/050-Plugins/ops-penalizaciones.md) — Penalizaciones
- [ops-tks](docs/050-Plugins/ops-tks.md) — Tiquetes
- [pag-pagos](docs/050-Plugins/pag-pagos.md) — Pagos
- [sis-apps](docs/050-Plugins/sis-apps.md) — Apps
- [sis-disparadores](docs/050-Plugins/sis-disparadores.md) — Disparadores
- [sis-errores](docs/050-Plugins/sis-errores.md) — Errores
- [sis-historial](docs/050-Plugins/sis-historial.md) — Historial de acciones
- [sis-mcp](docs/050-Plugins/sis-mcp.md) — MCP (Model Context Protocol)
- [sis-vistas](docs/050-Plugins/sis-vistas.md) — Vistas por plantilla
- [sis-voz](docs/050-Plugins/sis-voz.md) — Voz
- [sis-websocket](docs/050-Plugins/sis-websocket.md) — WebSocket
- [README](docs/README.md) — DER · Punto de entrada
- [README](src/03-plugins/README.md) — Plugins de DER · mapa de la documentación

## Documentación

- [README](README.md) — DER

<!-- FIN ÍNDICE GENERADO POR migrar-agents.mjs -->

## Estructura

```
DER/
  agents/       (7 entradas) el material de los agentes: specs (el QUÉ), runbooks (el CÓMO), skills (el temario), scripts (las herramientas), labs (los laboratorios), notas y salud
  docs/         (8 entradas) la documentación: README.md (el índice), index.html (el visor) y las secciones numeradas
  src/          (4 entradas) el código: 00-common, 01-objects, 02-controllers, 03-plugins
  tests/        (11 entradas) las pruebas, por tema (tests/arch vigila la arquitectura)
```

> Ni `tools/` ni `labs/` en la raíz: las herramientas viven en `agents/scripts/<grupo>/` y los laboratorios en
> `agents/labs/` (regla del autor, 16-dic-2026). El índice de las herramientas está en
> [`agents/scripts/README.md`](agents/scripts/README.md).

## Reglas y comandos

1. **El gate manda**: `deno task test:all` (= `deno task check:all` + `deno lint` + `deno task test`). Nada en rojo; no se salta, desactiva ni pone en cuarentena ninguna prueba. **El cooldown se aplica SIEMPRE**: `deno task test` corre `agents/scripts/pruebas/probar.ts` (archivos o carpetas como argumento); nadie lanza `deno test` a mano y no existe opción para saltarlo.
2. **Las reglas del repo** están abajo, en «Reglas del repo (las que mandan)», y **mandan**.
3. **Los `.md` de contexto al día**: todo cambio relevante se refleja en la documentación, las specs y los runbooks, en el mismo commit.
4. **Generar la documentación**: `deno task docs:plugins` (hojas de plugin y índice del visor), `deno task docs:frontmatter` (frontmatter y wikilinks), `deno task er:diagramas` (los SVG del diagrama entidad-relación).
5. **Commit selectivo**: `git add <rutas>` (nunca `git add -A`), mensaje en español, **sin** trailers `Co-Authored-By`.
6. **Nada se borra**: lo publicado se archiva; los datos reales y los secretos no se tocan.
7. **La estructura manda:** `docs/` con índice y visor, `agents/` con `specs/`, `runbooks/`, `skills/`, `scripts/`, `agents/labs/`, `notas/` y `salud/`, y este `AGENTS.md` sin huérfanos. Lo que es de los agentes vive bajo `agents/`: las herramientas en `agents/scripts/<grupo>/` (indexadas en [`agents/scripts/README.md`](agents/scripts/README.md)) y los laboratorios en `agents/labs/`. Ni `tools/` ni `labs/` en la raíz (regla del autor, 16-dic-2026).
8. **Las skills se sirven por CDN** desde `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/` (con el estándar `agents/`, 3-dic-2026). Los consumidores que enlazaban `DER@main/skills/` tienen que actualizar su enlace; los pines por SHA antiguo siguen sirviendo el path viejo.

## Reglas del repo (las que mandan)

1. **Tipos y schemas Zod solo en `schemas.ts`**, siempre con `type` (nunca `interface`) y **cada tipo en una línea**. Todo lo común va en `src/00-common/schemas.ts`; lo del server que depende de Kysely en `src/02-controllers/server/schemas.ts`; lo de cada plugin en su `schemas.ts`. **No hay carpetas `schemas/`**: los tipos de un módulo viven en un único `schemas.ts` al lado de los módulos que los usan. Lo vigila `tests/arch/arch.test.ts` y el detector de formato `agents/scripts/formato/check-formato.mjs` (la prueba `tests/arch/formato.test.ts`).
2. **Capas:** `00-common ← 01-objects ← 02-controllers ← 03-plugins`, y `client ⟂ server`. Solo se importa hacia abajo. La excepción es `import type`, que se borra al compilar.
3. **Dependencias por dimensión:** el client y el núcleo solo usan `zod`; el server agrega `kysely`; cada motor agrega lo suyo (y los pools/drivers los aporta el consumidor). Una dependencia nueva va en el archivo más específico posible.
4. **Imports internos por el alias `@Jeff-Aporta/DER/…` (nunca relativos), siempre con `.ts` y UN import por línea**; especificadores desnudos (`"zod"`, `"kysely"`) para las dependencias; lo de iswc por `@Jeff-Aporta/wc-*` (nunca una URL directa). Los barrels se llaman `index.ts`.
5. **Estilo plano:** una sentencia por línea (lo vigila el detector `agents/scripts/formato/check-formato.mjs`); sin funciones de una línea que solo deleguen; sin carpetas de menos de dos elementos; carpetas en kebab-case (sin espacios: así la URL del CDN es legible). Los miembros privados usan `#` (no `private`/`protected` con nombre; `protected abstract` solo para el contrato base→hijos).
6. **Las acciones reciben siempre el POJO** (o `QuerySpec` en `query()`), nunca datos sueltos. Los pojos se instancian de forma indirecta: `controller.pojo(content?)` o `registry.pojo(plural, content?)`.
7. **`pre*` retorna truthy = mensaje de error** y falsy = OK. Las reglas generales van en `preConfirm`.
8. **El SQL lo arma el controller** con las primitivas del `Engine`. El SQL escrito a mano se admite solo en columnas calculadas (`computed`), nunca en relaciones.
9. **Registro global único:** toda entidad se registra por su plural (dos entidades con el mismo plural es un error); la tabla por defecto es el plural; las puertas de seguridad (`extract`, `protected`, `permissions`) y la sesión singleton viven ahí.
10. **Tipado fuerte y sin advertencias:** `deno.json` es estricto (`noImplicitAny`, `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`, `noUnused*`, `noImplicitReturns`, `exactOptionalPropertyTypes`). Nada de `any` implícito. Con `exactOptionalPropertyTypes` **una prop opcional (`campo?: Tipo`) NUNCA recibe `undefined` explícito**: si el valor puede faltar, se OMITE la prop (nunca `campo: undefined`). La salida de Zod para una clave `.optional()` sí lleva `| undefined`: por eso los schemas se anotan con `ZodOf<T>` (el tipo del schema, que lo declara el `T` del repo) y no con `z.ZodType<T>`. La regla "las props opcionales se escriben `campo?: Tipo`, nunca `campo?: Tipo | undefined`" la vigila el detector `undefined-opcional` (bloqueante).
11. **Strings multilínea = arreglo de líneas** unido con `join("\n")` (nunca un template literal de varias líneas).
12. **Una sola norma de rutas para todos los hosts**: la tabla del Router. Un host nuevo es un archivo `server/hosts/<host>.ts` que registra `router.routes`. `/cfg` y `/doc` existen solo en el plural.
13. **La seguridad es por plugins JSON** (`createServer(identityServer, …)`, `createServer(permisosServer, …)`) o por puertas propias del consumidor en el registro. Sin `extract` se omite; se declara por endpoint (`security` en la entidad o el controller; `"protected"` / `true` en paths irregulares). Un plugin declara `irregularPaths` (sin entidad) y `paths` dentro de cada entidad (con prefijo singular/plural y pks opcionales), y cada entidad dice si es `exposed` y `administrable`. `/cfg` es una sola acción `CFG:/plural`. Los secretos van siempre por `env:`. Las rutas de un plugin se escriben con **comodines** que el motor expande dentro del plugin (hermético): `@name`/`@singular`/`@plural` (su espacio de nombres), `@<entidad>#<attr>` (un atributo de una entidad: `#singular`, `#plural`, `#name`), `$<clave>` (el `path` de un irregular) y `%<clave>` (un alias; un `path` puede declarar su propio `alias` detrás de sí). Una entidad se cita siempre con selector. Ver [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].
14. **Documentación modular:** cada hoja `.md` vive en su carpeta numerada, lleva frontmatter con `Titulo` y se lista en `docs/index.html` (la lista la escribe `deno task docs:plugins`). Un párrafo es una sola línea.
15. **Tests:** `tests/<tema>/<nombre>.test.ts`, en carpetas de dos o más archivos; helpers sin sufijo (`tests/_util.ts`). Un test rojo se arregla, nunca se salta.
16. **Nomenclatura:** schema JSON `UsuarioSchema`, POJO `Usuario`, entidad REST `UsuarioEntity`, instancia de controller en plural `usuarios`; tablas con el prefijo de su dominio (`id_roles`, `com_mensajes`, `pag_intentos`, `ops_tks`, `dat_archivos`, `sis_apps`) y la carpeta del plugin con el mismo (`id-permisos`, `com-mensajes`…), nombres de entidad `dominio.entidad` (`permisos.rol`). Un plugin no reusa clases de otro: referencia su entidad por nombre y sigue funcionando sin ella.
17. **Antes de cerrar:** `deno task check:all` (el `deno check` de TODOS los puntos de entrada: `index.ts src tests agents/scripts agents/labs/examples` y los subproyectos de `agents/labs/` con su propia config), `deno lint` y `deno task test` en verde (solo Deno: no hay package.json ni node_modules). `deno task test:all` es el gate y ya encadena el `check:all`.
18. **Auditoría por script:** `deno task auditar` lanza los detectores de `agents/scripts/auditoria/`: exports muertos, HTML quemado, `nullable:` (debe ser `nonNullable: true`), prefijos `der_`, singular/plural con `_` o `-`, singular/plural repetidos entre plugins, plugins sin MCP, constantes fuera de `schemas.ts` y estructura de la carpeta del plugin (informan). El detector `undefined-opcional` (props opcionales con `| undefined`) es **BLOQUEANTE**: lo vigila `tests/arch/undefined-opcional.test.ts` y se arregla con `deno task codemod:undefined -- --aplicar`. La línea base está en [[auditoria-linea-base|Auditoría DER · línea base]] y el cierre del refactor (línea base → cierre, qué se afinó y qué tienen que cambiar los consumidores) en [[auditoria-cierre|Auditoría DER · cierre del refactor]].
