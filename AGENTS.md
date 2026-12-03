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

## Documentos

### Raíz

| Documento | Para qué sirve |
|---|---|
| [README.md](README.md) | Schemas JSON → POJOs tipados (Zod) → controllers REST compartidos entre el client (fetch) y el server (SQL agnóstico: PostgreSQL / PGlite / SQLite / MySQL / MSSQL), con plugins de seguridad como JS… |

### `docs/` (documentación)

| Documento | Para qué sirve |
|---|---|
| [docs/README.md](docs/README.md) | Schemas JSON → POJOs tipados (Zod) → controllers REST compartidos entre el client (fetch) y el server (SQL agnóstico: PostgreSQL / PGlite / SQLite / MySQL / MSSQL), con plugins de seguridad como JS… |
| [docs/010-General/010-Arquitectura.md](docs/010-General/010-Arquitectura.md) | Arquitectura y decisiones: una definición, dos lados (el schema JSON, el POJO, la entidad, los `pre*` y los contratos Zod son los mismos en el client y en el server). |
| [docs/010-General/020-Consumo-por-CDN.md](docs/010-General/020-Consumo-por-CDN.md) | El paquete es TypeScript sin build. Cada archivo importa sus dependencias con especificadores desnudos (`"zod"`, `"kysely"`, `"@electric-sql/pglite"`), que **resuelve el import map del consumidor**… |
| [docs/010-General/030-Migracion-definiciones.md](docs/010-General/030-Migracion-definiciones.md) | Las definiciones de entidades y de columnas se aplanaron: el listado lo marca **cada columna** y las banderas se importan **por su nombre**. Esto **no cambia el comportamiento** (mismas columnas, m… |
| [docs/010-General/040-Propuesta-Plugins-Transversales.md](docs/010-General/040-Propuesta-Plugins-Transversales.md) | El ecosistema crecio por capas: el CRM (`api-crm`), el cliente (`muestralo-cli`), los bots (`muestralo-tg`, `muestralo-wpp`) y las apps de cada negocio. Lo que se repitio en dos o mas sitios se que… |
| [docs/020-Objetos/010-Schemas-y-POJOs.md](docs/020-Objetos/010-Schemas-y-POJOs.md) | Schemas, POJOs y Zod: del schema JSON al POJO tipado, y el `put` que elige con que operación el `PUT singular/pks...` aplica el cuerpo sobre el registro actual. |
| [docs/020-Objetos/020-Obj-y-acciones-JSON.md](docs/020-Objetos/020-Obj-y-acciones-JSON.md) | `Obj` reúne las operaciones **virtuales**: transforman JSON **en memoria**, sin leer archivos ni la red. Las **físicas** (`RefObj`: referencias `{ path, query, actions }` que leen otros JSON) viven… |
| [docs/020-Objetos/030-Entidades-y-rutas.md](docs/020-Objetos/030-Entidades-y-rutas.md) | Entidades y rutas REST: `list()` devuelve las columnas que marcan `listar`, en el orden de declaración, y la bandera vive en la columna. |
| [docs/020-Objetos/040-Query.md](docs/020-Objetos/040-Query.md) | Query: filtros, orden y paginación; siempre retorna un arreglo de POJOs y, sin `orderBy`, se ordena por las pk para que la paginación sea estable. |
| [docs/030-Controllers/010-Controllers.md](docs/030-Controllers/010-Controllers.md) | Controllers: las acciones reciben siempre pojos (se aceptan objetos planos, pero se convierten al POJO de la entidad antes de verificar). |
| [docs/030-Controllers/020-Propagacion-y-multi-db.md](docs/030-Controllers/020-Propagacion-y-multi-db.md) | Las relaciones del schema (`kind: "one" | "many"`, `on`) definen la **cardinalidad**. El consumidor decide qué detalles se **leen** y cuáles se **escriben** junto al padre, que pueden ser distintos: |
| [docs/030-Controllers/030-SSE-y-cfg.md](docs/030-Controllers/030-SSE-y-cfg.md) | Cualquier acción o endpoint tiene su variante SSE agregando `/sse` a la ruta, con el **mismo método** (`POST producto/sse`, `GET productos/sse`, `POST producto/1/ajustarStock/sse`). Sirve para feed… |
| [docs/030-Controllers/040-Documentacion-servida.md](docs/030-Controllers/040-Documentacion-servida.md) | Cada controller expone su documentación para que humanos y agentes LLM se contextualicen. La base es **siempre el md autogenerado** (una utilidad de la librería). El controller solo agrega secciones. |
| [docs/040-Servidor/010-Motores-seed-y-sync.md](docs/040-Servidor/010-Motores-seed-y-sync.md) | `opts` = `{ identifierCase?, cfg? }`. Cualquier dialecto de Kysely sirve con `new Database({ engine, dialect, identifierCase })`. |
| [docs/040-Servidor/020-Hosts.md](docs/040-Servidor/020-Hosts.md) | Mismo modelo que `registrarEntidad` de ISS: **cada acción definida en el controller es una ruta propia**, con parámetros `{pk}`, id estable `METHOD:/ruta` (para seguridad por ruta), sin duplicados… |
| [docs/050-Plugins/010-Seguridad.md](docs/050-Plugins/010-Seguridad.md) | Seguridad: identidad y permisos; la seguridad del Router depende de tres puertas de libre definición en el registro global (`registry.secure({...})`). |
| [docs/050-Plugins/020-Embeddings.md](docs/050-Plugins/020-Embeddings.md) | La búsqueda por embeddings es estándar en DER. En el server los embeddings son una **caché simple**: si la huella del texto ya está, se incrementa y se devuelve sin llamar al modelo. Es un plugin J… |
| [docs/050-Plugins/030-Archivos.md](docs/050-Plugins/030-Archivos.md) | Carpetas y archivos como en un sistema de ficheros, con CRUD, árbol, URLs firmadas y relación libre con cualquier tabla. DER no conoce ningún servicio de almacenamiento: el consumidor vincula un `A… |
| [docs/050-Plugins/040-Errores.md](docs/050-Plugins/040-Errores.md) | Una entidad CRUD y las rutas para que cualquier persona reporte un error y un agente lo tome, informe su avance y lo cierre. La lógica externa (transcribir, avisar, almacenar) no está aquí: la vinc… |
| [docs/050-Plugins/050-Penalizaciones.md](docs/050-Plugins/050-Penalizaciones.md) | Tabla `ops_penalizaciones (id, intentos, fhmod)`: un id de vector y los últimos intentos fallidos en JSON. Solo lectura por API; se usa desde el server con `verificar`, `fallo` y `acierto`. |
| [docs/050-Plugins/060-Modelo-de-datos.md](docs/050-Plugins/060-Modelo-de-datos.md) | - `dat_archivos.icarpeta` → `dat_carpetas.icarpeta`; `dat_carpetas.ipadre` → `dat_carpetas.icarpeta` (árbol). - **Relación libre:** `dat_archivos.origin` + `dat_archivos.idorigin` apuntan a una fil… |
| [docs/050-Plugins/070-Tks.md](docs/050-Plugins/070-Tks.md) | **EL** tiquete de DER: un solo concepto para el trabajo que resuelve una persona y para el trabajo que pide un negocio. Fusionó los antiguos plugins `tks` (el tablero kanban) y `tiquetes` (pedidos,… |
| [docs/050-Plugins/080-Mensajes.md](docs/050-Plugins/080-Mensajes.md) | El sistema de conversación transversal: comentarios, mensajes privados, reseñas o el detalle de un tiquete usan el mismo DER. Solo cambian el componente y las reglas del controlador; el modelo es uno. |
| [docs/050-Plugins/090-Calificaciones-y-reacciones.md](docs/050-Plugins/090-Calificaciones-y-reacciones.md) | Dos plugins hermanos, con el mismo DER: toda entidad puede ser calificada o reaccionar. Son la base de las métricas de calidad (promedios, reacciones más y menos usadas) y de los "likes" sin invent… |
| [docs/050-Plugins/100-Canal.md](docs/050-Plugins/100-Canal.md) | Hay **dos** plugins de canal, con propositos distintos: |
| [docs/050-Plugins/110-Notificaciones.md](docs/050-Plugins/110-Notificaciones.md) | Plugin para avisar a un usuario (o a todos) y llevar la cuenta de lo que no ha leído. Guía corta y ejemplos en la skill [[notificaciones|skills/notificaciones.md]]. |
| [docs/050-Plugins/140-Atencion.md](docs/050-Plugins/140-Atencion.md) | Bandeja conversacional reutilizable (no depende del CRM). Guía corta en la skill [[atencion|skills/atencion.md]]. |
| [docs/050-Plugins/150-Reportes.md](docs/050-Plugins/150-Reportes.md) | Plugin hermano de [[040-Errores|errores]] para marcar y atender errores sobre **cualquier entidad** del sistema. Guía corta en la skill [`reportes`](../../skills/reportes.md). |
| [docs/050-Plugins/160-Voz.md](docs/050-Plugins/160-Voz.md) | La voz con la que habla cada app y la sintesis de las notas de voz. |
| [docs/050-Plugins/180-Permisos.md](docs/050-Plugins/180-Permisos.md) | El transversal de **roles y permisos**: el codigo no conoce nombres de rol, solo comprueba **ACCIONES** (`usuarios.rol`, `tiquetes.ver`). Los roles, el catalogo de acciones y la matriz (rol x accio… |
| [docs/050-Plugins/190-Apps.md](docs/050-Plugins/190-Apps.md) | Una **app** es el clon que se **aísla** del resto: su `iapp` (el identificador de la instancia) viaja en la cabecera `X-App` —o en la sesión— y **toda** entidad de su ámbito lo filtra. Una empresa… |
| [docs/050-Plugins/210-Pagos.md](docs/050-Plugins/210-Pagos.md) | Los **intentos de pago** de una app: cuanto se debe, como se paga y en que estado queda. Todo esta **aislado por `iapp`** (la instancia de negocio: `riogo24`, un hotel, una tienda): una app nunca v… |
| [docs/050-Plugins/220-Contratos.md](docs/050-Plugins/220-Contratos.md) | Los **contratos** son la respuesta del servidor a la pregunta «¿qué hay aquí y cómo se llama?». El servidor publica **un solo contrato para todo el API** (`GET contratos`): las entidades montadas,… |
| [docs/050-Plugins/230-CDN.md](docs/050-Plugins/230-CDN.md) | Plugin transversal (`src/03-plugins/dat-cdn/`) para que un server **comparta carpetas por HTTP** sin hacer público su repo: los bytes los pone el consumidor (`services.almacen`), el plugin decide e… |
| [docs/050-Plugins/240-URL.md](docs/050-Plugins/240-URL.md) | Plugin transversal (`src/03-plugins/dat-url/`): una tabla de enlaces cortos con un **código público** y su destino. Sirve para los links de pago (y de lo que la app quiera): el enlace público es `s… |
| [docs/050-Plugins/250-RAG.md](docs/050-Plugins/250-RAG.md) | Plugin transversal (`src/03-plugins/dat-rag/`): el índice donde una app **deja** los textos que un asistente va a **recuperar** para contestar (las preferencias de un cliente, sus interacciones, la… |
| [docs/050-Plugins/bitacora-b.md](docs/050-Plugins/bitacora-b.md) | Bitácora del refactor: sección B (inventario, consolidación, desaturación) + C, E y F |
| [docs/050-Plugins/bitacora-h.md](docs/050-Plugins/bitacora-h.md) | Bitácora del refactor: sección H (RAG compartido, prefijos de tipo y enlaces de un solo uso) |
| [docs/050-Plugins/briefs.md](docs/050-Plugins/briefs.md) | Estos son los briefs **exactos** para que cada app absorba lo que salió de DER. No se suben las apps: esto es el informe para que el orquestador encole el trabajo en cada repo. |
| [docs/050-Plugins/com-atencion.md](docs/050-Plugins/com-atencion.md) | Plugin `atencion` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-atencion/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/com-calificaciones.md](docs/050-Plugins/com-calificaciones.md) | Plugin `calificaciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-calificaciones/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/com-canal-vps.md](docs/050-Plugins/com-canal-vps.md) | Plugin `canal-vps` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-canal-vps/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/com-canal.md](docs/050-Plugins/com-canal.md) | Plugin `canal` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-canal/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/com-mensajes.md](docs/050-Plugins/com-mensajes.md) | Plugin `mensajes` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-mensajes/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/com-notificaciones.md](docs/050-Plugins/com-notificaciones.md) | Plugin `notificaciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-notificaciones/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/com-reacciones.md](docs/050-Plugins/com-reacciones.md) | Plugin `reacciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-reacciones/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/dat-archivos.md](docs/050-Plugins/dat-archivos.md) | Plugin `archivos` del dominio **datos**. Su carpeta es `src/03-plugins/dat-archivos/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/dat-cdn.md](docs/050-Plugins/dat-cdn.md) | Plugin `cdn` del dominio **datos**. Su carpeta es `src/03-plugins/dat-cdn/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/dat-embeddings.md](docs/050-Plugins/dat-embeddings.md) | Plugin `embeddings` del dominio **datos**. Su carpeta es `src/03-plugins/dat-embeddings/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/dat-rag.md](docs/050-Plugins/dat-rag.md) | Plugin `rag` del dominio **datos**. Su carpeta es `src/03-plugins/dat-rag/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/dat-url.md](docs/050-Plugins/dat-url.md) | Plugin `url` del dominio **datos**. Su carpeta es `src/03-plugins/dat-url/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/id-identity.md](docs/050-Plugins/id-identity.md) | Plugin `identity` del dominio **identidad y acceso**. Su carpeta es `src/03-plugins/id-identity/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/id-permisos.md](docs/050-Plugins/id-permisos.md) | Plugin `permisos` del dominio **identidad y acceso**. Su carpeta es `src/03-plugins/id-permisos/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/inventario.md](docs/050-Plugins/inventario.md) | Qué hay en `src/03-plugins/` **después** del refactor: el propósito de cada plugin, sus entidades (y sus tablas), sus verbos, quién lo consume y qué se consolidó o se fue a una app. |
| [docs/050-Plugins/ops-errores.md](docs/050-Plugins/ops-errores.md) | Plugin `errores` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-errores/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/ops-penalizaciones.md](docs/050-Plugins/ops-penalizaciones.md) | Plugin `penalizaciones` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-penalizaciones/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/ops-reportes.md](docs/050-Plugins/ops-reportes.md) | Plugin `reportes` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-reportes/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/ops-tks.md](docs/050-Plugins/ops-tks.md) | Plugin `tks` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-tks/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/pag-pagos.md](docs/050-Plugins/pag-pagos.md) | Plugin `pagos` del dominio **pagos**. Su carpeta es `src/03-plugins/pag-pagos/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/pines.md](docs/050-Plugins/pines.md) | Los consumidores **fijan el SHA** de DER en su import map (no hay alias): subir de SHA es una **decisión**, no un efecto secundario. Este documento es el informe de esa decisión: qué SHA tiene cada… |
| [docs/050-Plugins/sis-apps.md](docs/050-Plugins/sis-apps.md) | Plugin `apps` del dominio **sistema**. Su carpeta es `src/03-plugins/sis-apps/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/sis-voz.md](docs/050-Plugins/sis-voz.md) | Plugin `voz` del dominio **sistema**. Su carpeta es `src/03-plugins/sis-voz/` y sus tablas llevan el prefijo del dominio. |
| [docs/050-Plugins/sis-websocket.md](docs/050-Plugins/sis-websocket.md) | Plugin `websocket` del dominio **sistema**. Su carpeta es `src/03-plugins/sis-websocket/` y sus tablas llevan el prefijo del dominio. |

### `agents/` (material de los agentes)

| Documento | Para qué sirve |
|---|---|
| [agents/runbooks/README.md](agents/runbooks/README.md) | Los **runbooks** describen el CÓMO: los encargos repetibles ya resueltos, con pasos numerados, verificación por paso y qué hacer si falla. |
| [agents/scripts/README.md](agents/scripts/README.md) | Los **scripts** son las herramientas: escaneos, verificadores y pins. Con `--ayuda`, salida JSON y códigos 0/1/2. |
| [agents/specs/README.md](agents/specs/README.md) | Las **specs** describen el QUÉ: el comportamiento observable, los contratos y los criterios de aceptación. Sobreviven a los refactors. |

### `specs/` (specs WHAT)

| Documento | Para qué sirve |
|---|---|
| [specs/FOUNDATION.md](specs/FOUNDATION.md) | - **[W-T-01]** Una sola definición (schema JSON, POJO, entidad, hooks compartidos, contratos Zod) sirve al client y al server; lo propio de cada lado se agrega encima sin duplicar la definición. -… |
| [specs/W2H.md](specs/W2H.md) | Antes de cerrar CUALQUIER cambio que altere algo observable: una ruta, un payload, una regla de negocio, una columna o tabla, una clave de configuración, un motor, una puerta de seguridad, un mensa… |
| [specs/foundation/10-objetos.md](specs/foundation/10-objetos.md) | Área `OBJ`. Lo reusable tal cual en front y back: solo depende de `zod` (y de `Obj` del kit iswc por CDN). |
| [specs/foundation/20-controllers.md](specs/foundation/20-controllers.md) | Área `CTL`. El flujo de toda acción, igual en client y server; el client lo implementa con fetch. |
| [specs/foundation/30-servidor.md](specs/foundation/30-servidor.md) | Área `SRV`. Depende de `zod` + `kysely`; pools y drivers los aporta el consumidor. |
| [specs/foundation/40-router-hosts.md](specs/foundation/40-router-hosts.md) | Área `RTR`. Una sola norma de rutas para todos los hosts. |
| [specs/foundation/50-plugins.md](specs/foundation/50-plugins.md) | Área `PLG`. Un plugin es un JSON transversal; el consumidor arma lo que necesita y nunca recibe clases. |
| [specs/foundation/60-arquitectura-cdn.md](specs/foundation/60-arquitectura-cdn.md) | Área `ARQ`. Lo que hace a DER hermético, consumible por URL y mantenible por agentes. |
| [specs/foundation/_BRIEF-DESTILACION.md](specs/foundation/_BRIEF-DESTILACION.md) | Eres el agente HOW. Reconstruyes `src/` de DER a partir de `specs/foundation/` sin mirar el código anterior. |

### `runbooks/` (encargos repetibles)

| Documento | Para qué sirve |
|---|---|
| [runbooks/docs-centralizadas.md](runbooks/docs-centralizadas.md) | Centralizar la documentación de un repo en `docs/` con un único visor HTML, wikilinks, frontmatter Obsidian y diagramas ER por módulo, sin dejar visores ni hojas dentro de `src/`. |

## Estructura

```
DER/
  agents/       (3 entradas) el material de los agentes: specs (el QUÉ), runbooks (el CÓMO) y scripts (las herramientas)
  docs/         (8 entradas) la documentación: README.md (el índice), index.html (el visor) y las secciones numeradas
  examples/     (5 entradas) los ejemplos que se ejecutan (deno task example)
  labs/         (1 entrada) los laboratorios: pruebas sueltas de ideas, no código de la librería
  runbooks/     (1 entrada) los runbooks ya resueltos del repo (se indexan en agents/runbooks/)
  skills/       (28 entradas) las skills: una por plugin o tema, con su propio índice
  specs/        (3 entradas) las specs (el QUÉ): FOUNDATION.md, W2H.md y foundation/
  src/          (4 entradas) el código: 00-common, 01-objects, 02-controllers, 03-plugins
  tests/        (11 entradas) las pruebas, por tema (tests/arch vigila la arquitectura)
  tools/        (5 entradas) los generadores de docs y diagramas (se indexan en agents/scripts/)
```

## Reglas y comandos

1. **El gate manda**: `deno task test:all` (= `deno task check` + `deno lint` + `deno task test`). Nada en rojo; no se salta, desactiva ni pone en cuarentena ninguna prueba.
2. **Las reglas del repo** (capas `00-common ← 01-objects ← 02-controllers ← 03-plugins`, imports por el alias `@Jeff-Aporta/DER/…`, tipos solo en `schemas.ts`) están en [docs/README.md](docs/README.md) («Reglas para agentes») y **mandan**.
3. **Los `.md` de contexto al día**: todo cambio relevante se refleja en la documentación, las specs y los runbooks, en el mismo commit.
4. **Generar la documentación**: `deno task docs:plugins` (hojas de plugin y índice del visor), `deno task docs:frontmatter` (frontmatter y wikilinks), `deno task er:diagramas` (los SVG del diagrama entidad-relación).
5. **Commit selectivo**: `git add <rutas>` (nunca `git add -A`), mensaje en español, **sin** trailers `Co-Authored-By`.
6. **Nada se borra**: lo publicado se archiva; los datos reales y los secretos no se tocan.
7. **La estructura manda**: `docs/` con índice y visor, `agents/` con specs/runbooks/scripts y este `AGENTS.md` sin huérfanos.
