---
title: DER · Punto de entrada
Estado: vigente
Autor: 
tags: [indice, agentes]
aliases: [README, readme]
---

# DER: punto de entrada

> **Para agentes LLM:** lee primero esta página y después solo la hoja del tema que necesites. Las reglas de la sección «Reglas para agentes» son obligatorias.
>
> El listado completo de las 63 hojas está al final, en [Índice de las hojas](#índice-de-las-hojas). El visor (`docs/index.html`) las abre todas.

Librería TypeScript (Deno primero, sin build) para definir **una sola vez**, en JSON, los schemas de las entidades y sus POJOs, y reusarlos para:

- **Client:** controllers `fetch` que validan (Zod + `pre*`) antes de llamar a la API.
- **Server:** controllers SQL agnósticos del motor (PostgreSQL, PGlite, SQLite, MySQL, MSSQL), con relaciones anidadas, filtros, paginación, `seed()`, SSE, configuración de la entidad (`plural/cfg`) y documentación servida (`plural/doc`).
- **Plugins JSON:** identidad, permisos (roles, catálogo de acciones y matriz en la base), tiquetes (un solo concepto: el tablero kanban y el tiquete de negocio con catálogo declarativo por empresa), mensajes, calificaciones, reacciones, notificaciones, atención omnicanal (WhatsApp y Telegram con modo entrenamiento y calificación), reportes de auditoría sobre cualquier entidad, canal de bots, CDN (compartir carpetas por HTTP), acortador de URLs, pagos, caché de embeddings, gestión de archivos, errores y penalizaciones: todo eso como un JSON transversal que el consumidor arma con `createClient` / `createServer`; herméticos y reemplazables por un sistema propio. Lo que **no** es transversal (el CRM, el catálogo de productos y el gateway de WhatsApp) vive en el repo de cada app: los briefs están en [[briefs]].

## Mapa del paquete

| Capa | Carpeta | Entrada | Dependencias |
|---|---|---|---|
| Transversal: tipos, Zod, `Obj` + errores + casteos (`base.ts`), SSE | `src/00-common/` | `src/00-common/index.ts` | `zod` |
| Objetos: schema → POJO / Zod, entidades, registro global, query, diagramas | `src/01-objects/` | `src/01-objects/index.ts` | `zod` |
| Controller base (CRUD, query, list, listas, pre*, SSE, cfg, permisos, `pojo()`) y lo común de los plugins | `src/02-controllers/` | `src/02-controllers/index.ts` | `zod` |
| Client (fetch) + `createClient` | `src/02-controllers/client/` | `.../client/index.ts` | `zod` |
| Server core (agnóstico de motor) + `createServer` | `src/02-controllers/server/` | `.../server/index.ts` | `zod`, `kysely` |
| Motor SQLite (`node:sqlite`, better-sqlite3 o sqlite3) | `.../server/sqlite.ts` | `.../server/sqlite.ts` | `zod`, `kysely` |
| Motor PostgreSQL (pool `pg` del consumidor) | `.../server/pg.ts` | `.../server/pg.ts` | `zod`, `kysely` |
| PostgreSQL embebido (PGlite, WASM) | `.../server/pglite.ts` | `.../server/pglite.ts` | `zod`, `kysely`, `@electric-sql/pglite` |
| Cloudflare D1 (binding `D1Database` del Worker; motor SQLite) | `.../server/d1.ts` | `.../server/d1.ts` | `zod`, `kysely` |
| SQLite remota por HTTP (Worker → VPS; transacciones reales) | `.../server/sqlite-http.ts` | `.../server/sqlite-http.ts` | `zod`, `kysely` |
| Anfitrión de esa SQLite (lado VPS) | `.../server/sqlite-http-host.ts` | `.../server/sqlite-http-host.ts` | `node:sqlite` |
| Motor MySQL / MariaDB (pool `mysql2` del consumidor) | `.../server/mysql.ts` | `.../server/mysql.ts` | `zod`, `kysely` |
| Motor Microsoft SQL Server (`tedious` + `tarn` del consumidor) | `.../server/mssql.ts` | `.../server/mssql.ts` | `zod`, `kysely` |
| Host Azure Functions (una función por ruta) | `.../server/hosts/azure.ts` | `.../server/hosts/azure.ts` | — (el `app` lo pasa el consumidor) |
| Host Cloudflare Workers | `.../server/hosts/cloudflare.ts` | `.../server/hosts/cloudflare.ts` | — |
| Contratos (el `GET contratos` que sirve el server y consume el front) | `src/02-controllers/contratos/` | `.../contratos/index.ts` | `zod` |
| Plugins (server): todo lo transversal, por dominio (`id-`, `com-`, `pag-`, `ops-`, `dat-`, `sis-`) | `src/03-plugins/` | `src/03-plugins/index.ts` | `zod`, `kysely` |
| Plugins (client): los JSON transversales | `src/03-plugins/` | `src/03-plugins/client.ts` | `zod` |

Los plugins van por DOMINIO, y el prefijo está en la carpeta y en las tablas (`id_usuarios`, `com_mensajes`,
`pag_intentos`, `ops_tks`, `dat_archivos`, `sis_apps`): al ordenar la base, cada dominio cae junto.

| Prefijo | Dominio | Plugins |
|---|---|---|
| `id-` | identidad y acceso | `id-identity`, `id-permisos` |
| `com-` | comunicación | `com-mensajes`, `com-reacciones`, `com-calificaciones`, `com-notificaciones`, `com-atencion`, `com-canal`, `com-canal-vps` |
| `pag-` | pagos | `pag-pagos` |
| `ops-` | operación y soporte | `ops-tks`, `ops-errores`, `ops-reportes`, `ops-penalizaciones` |
| `dat-` | datos | `dat-archivos`, `dat-embeddings`, `dat-cdn`, `dat-url`, `dat-rag` |
| `sis-` | sistema | `sis-apps`, `sis-voz`, `sis-websocket` |

`index.ts` en la raíz equivale a `src/02-controllers/index.ts` (el núcleo compartido, solo `zod`). Cada `index.ts` reexporta todo lo de la capa anterior: con importar **una** entrada basta. Lo de is-webcomponents (`Obj`, sus contratos y los tipos de los diagramas) llega por CDN con los alias `@Jeff-Aporta/wc-base/` y `@Jeff-Aporta/wc-diagrams/` fijados a un SHA en `deno.json`.

## Ejemplo mínimo

```ts
// shared/domain.ts: lo importan front y back
import { defineEntity, defineSchema, pojoOf } from "<base>/index.ts";
import { autoincrement, pk } from "<base>/src/00-common/banderas.ts";

export const ProductoSchema = defineSchema({
  columns: {
    iproducto: { type: "int", pk, autoincrement },
    nombre: { type: "string", length: 100, nullable: false },
    precio: { type: "decimal", nullable: false },
    icategoria: { type: "int" },
  },
  relations: { categoria: { kind: "one", target: "categoria", on: { icategoria: "icategoria" } } },
});
export class Producto extends pojoOf(ProductoSchema) {
  declare categoria: Categoria | null;
}
export const ProductoEntity = defineEntity({
  pojo: Producto, singular: "producto", plural: "productos",   // tabla por defecto: "productos"
  hooks: { prePost: (p) => p.precio! < 0 && "El precio no puede ser negativo" },
});
// o sin clase: defineEntity({ schema: ProductoSchema, singular, plural }) y los pojos con controller.pojo(content)
```

```ts
// back
import { createRouter, ServerController, sqliteDatabase } from "<base>/src/02-controllers/server/sqlite.ts";
const db = sqliteDatabase("app.db");
const productos = new ServerController(ProductoEntity, { db });
await db.seed();
Deno.serve(createRouter([productos], { basePath: "/api" }).fetch);
```

```ts
// front
import { ClientController } from "<base>/src/02-controllers/client/index.ts";
const productos = new ClientController(ProductoEntity, { baseUrl: "/api" });
const caros = await productos.query({ where: { precio: { gt: 10 } }, include: { categoria: true } });
```

## Reglas para agentes

1. **Tipos y schemas Zod solo en `schemas.ts`**, siempre con `type` (nunca `interface`) y **cada tipo en una línea**. Todo lo común va en `src/00-common/schemas.ts`; lo del server que depende de Kysely en `src/02-controllers/server/schemas.ts`; lo de cada plugin en su `schemas.ts`. Lo vigila `tests/arch/arch.test.ts`.
2. **Capas:** `00-common ← 01-objects ← 02-controllers ← 03-plugins`, y `client ⟂ server`. Solo se importa hacia abajo. La excepción es `import type`, que se borra al compilar.
3. **Dependencias por dimensión:** el client y el núcleo solo usan `zod`; el server agrega `kysely`; cada motor agrega lo suyo (y los pools/drivers los aporta el consumidor). Una dependencia nueva va en el archivo más específico posible.
4. **Imports internos por el alias `@Jeff-Aporta/DER/…` (nunca relativos), siempre con `.ts` y UN import por línea**; especificadores desnudos (`"zod"`, `"kysely"`) para las dependencias; lo de iswc por `@Jeff-Aporta/wc-*` (nunca una URL directa). Los barrels se llaman `index.ts`.
5. **Estilo plano:** una sentencia por línea; sin funciones de una línea que solo deleguen; sin carpetas de menos de dos elementos; carpetas en kebab-case (sin espacios: así la URL del CDN es legible). Los miembros privados usan `#` (no `private`/`protected` con nombre; `protected abstract` solo para el contrato base→hijos).
6. **Las acciones reciben siempre el POJO** (o `QuerySpec` en `query()`), nunca datos sueltos. Los pojos se instancian de forma indirecta: `controller.pojo(content?)` o `registry.pojo(plural, content?)`.
7. **`pre*` retorna truthy = mensaje de error** y falsy = OK. Las reglas generales van en `preConfirm`.
8. **El SQL lo arma el controller** con las primitivas del `Engine`. El SQL escrito a mano se admite solo en columnas calculadas (`computed`), nunca en relaciones.
9. **Registro global único:** toda entidad se registra por su plural (dos entidades con el mismo plural es un error); la tabla por defecto es el plural; las puertas de seguridad (`extract`, `protected`, `permissions`) y la sesión singleton viven ahí.
10. **Tipado fuerte y sin advertencias:** `deno.json` es estricto (`noImplicitAny`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noUnused*`, `noImplicitReturns`). Nada de `any` implícito.
11. **Strings multilínea = arreglo de líneas** unido con `join("\n")` (nunca un template literal de varias líneas).
12. **Una sola norma de rutas para todos los hosts**: la tabla del Router. Un host nuevo es un archivo `server/hosts/<host>.ts` que registra `router.routes`. `/cfg` y `/doc` existen solo en el plural.
13. **La seguridad es por plugins JSON** (`createServer(identityServer, …)`, `createServer(permisosServer, …)`) o por puertas propias del consumidor en el registro. Sin `extract` se omite; se declara por endpoint (`security` en la entidad o el controller; `"protected"` / `true` en paths irregulares). Un plugin declara `irregularPaths` (sin entidad) y `paths` dentro de cada entidad (con prefijo singular/plural y pks opcionales), y cada entidad dice si es `exposed` y `administrable`. `/cfg` es una sola acción `CFG:/plural`. Los secretos van siempre por `env:`.
14. **Documentación modular:** cada hoja `.md` vive en su carpeta numerada, lleva frontmatter con `Titulo` y se lista en `docs/index.html`. Un párrafo es una sola línea.
15. **Tests:** `tests/<tema>/<nombre>.test.ts`, en carpetas de dos o más archivos; helpers sin sufijo (`tests/_util.ts`). Un test rojo se arregla, nunca se salta.
16. **Nomenclatura:** schema JSON `UsuarioSchema`, POJO `Usuario`, entidad REST `UsuarioEntity`, instancia de controller en plural `usuarios`; tablas con el prefijo de su dominio (`id_roles`, `com_mensajes`, `pag_intentos`, `ops_tks`, `dat_archivos`, `sis_apps`) y la carpeta del plugin con el mismo (`id-permisos`, `com-mensajes`…), nombres de entidad `dominio.entidad` (`permisos.rol`). Un plugin no reusa clases de otro: referencia su entidad por nombre y sigue funcionando sin ella.
17. **Antes de cerrar:** `deno task check`, `deno lint` y `deno task test` en verde (solo Deno: no hay package.json ni node_modules).

## Índice de las hojas

> Todas las hojas de `docs/`, por sección y en orden de lectura. El visor (`docs/index.html`) las abre todas.

### `docs/` (esta carpeta)

| Documento | Para qué sirve |
|---|---|
| [README.md](README.md) | Este índice: el punto de entrada de la documentación de DER y el listado de sus 63 hojas. |

### `010-General/`

| Documento | Para qué sirve |
|---|---|
| [Arquitectura y decisiones](010-General/010-Arquitectura.md) | Arquitectura y decisiones: una definición, dos lados (el schema JSON, el POJO, la entidad, los `pre*` y los contratos Zod son los mismos en el client y en el server). |
| [Consumo por CDN](010-General/020-Consumo-por-CDN.md) | El paquete es TypeScript sin build. Cada archivo importa sus dependencias con especificadores desnudos (`"zod"`, `"kysely"`, `"@electric-sql/pglite"`), que **resuelve el import… |
| [Definiciones: `listar` y banderas (migración)](010-General/030-Migracion-definiciones.md) | Las definiciones de entidades y de columnas se aplanaron: el listado lo marca **cada columna** y las banderas se importan **por su nombre**. Esto **no cambia el comportamiento**… |
| [Propuesta: que sistemas recurrentes se abstraen en DER](010-General/040-Propuesta-Plugins-Transversales.md) | El ecosistema crecio por capas: el CRM (`api-crm`), el cliente (`muestralo-cli`), los bots (`muestralo-tg`, `muestralo-wpp`) y las apps de cada negocio. Lo que se repitio en dos… |

### `020-Objetos/`

| Documento | Para qué sirve |
|---|---|
| [Schemas, POJOs y Zod](020-Objetos/010-Schemas-y-POJOs.md) | Schemas, POJOs y Zod: del schema JSON al POJO tipado, y el `put` que elige con que operación el `PUT singular/pks...` aplica el cuerpo sobre el registro actual. |
| [Obj y acciones JSON](020-Objetos/020-Obj-y-acciones-JSON.md) | `Obj` reúne las operaciones **virtuales**: transforman JSON **en memoria**, sin leer archivos ni la red. Las **físicas** (`RefObj`: referencias `{ path, query, actions }` que le… |
| [Entidades y rutas REST](020-Objetos/030-Entidades-y-rutas.md) | Entidades y rutas REST: `list()` devuelve las columnas que marcan `listar`, en el orden de declaración, y la bandera vive en la columna. |
| [Query: filtros, orden, paginación](020-Objetos/040-Query.md) | Query: filtros, orden y paginación; siempre retorna un arreglo de POJOs y, sin `orderBy`, se ordena por las pk para que la paginación sea estable. |

### `030-Controllers/`

| Documento | Para qué sirve |
|---|---|
| [Controllers](030-Controllers/010-Controllers.md) | Controllers: las acciones reciben siempre pojos (se aceptan objetos planos, pero se convierten al POJO de la entidad antes de verificar). |
| [Propagación de detalles y multi-db](030-Controllers/020-Propagacion-y-multi-db.md) | Las relaciones del schema (`kind: "one" | "many"`, `on`) definen la **cardinalidad**. El consumidor decide qué detalles se **leen** y cuáles se **escriben** junto al padre, que… |
| [SSE y configuración JSON](030-Controllers/030-SSE-y-cfg.md) | Cualquier acción o endpoint tiene su variante SSE agregando `/sse` a la ruta, con el **mismo método** (`POST producto/sse`, `GET productos/sse`, `POST producto/1/ajustarStock/ss… |
| [Documentación servida (/doc)](030-Controllers/040-Documentacion-servida.md) | Cada controller expone su documentación para que humanos y agentes LLM se contextualicen. La base es **siempre el md autogenerado** (una utilidad de la librería). El controller… |

### `040-Servidor/`

| Documento | Para qué sirve |
|---|---|
| [Motores, seed, syncSchema, secuencias e índices](040-Servidor/010-Motores-seed-y-sync.md) | `opts` = `{ identifierCase?, cfg? }`. Cualquier dialecto de Kysely sirve con `new Database({ engine, dialect, identifierCase })`. |
| [Hosts: Azure, Workers, Deno](040-Servidor/020-Hosts.md) | Mismo modelo que `registrarEntidad` de ISS: **cada acción definida en el controller es una ruta propia**, con parámetros `{pk}`, id estable `METHOD:/ruta` (para seguridad por ru… |

### `050-Plugins/`

| Documento | Para qué sirve |
|---|---|
| [Seguridad: identidad y permisos](050-Plugins/010-Seguridad.md) | Seguridad: identidad y permisos; la seguridad del Router depende de tres puertas de libre definición en el registro global (`registry.secure({...})`). |
| [Embeddings: caché, búsqueda, perfiles de usuario y purga declarativa](050-Plugins/020-Embeddings.md) | La búsqueda por embeddings es estándar en DER. En el server los embeddings son una **caché simple**: si la huella del texto ya está, se incrementa y se devuelve sin llamar al mo… |
| [Gestión de archivos: carpetas, archivos y almacén del consumidor](050-Plugins/030-Archivos.md) | Carpetas y archivos como en un sistema de ficheros, con CRUD, árbol, URLs firmadas y relación libre con cualquier tabla. DER no conoce ningún servicio de almacenamiento: el cons… |
| [Errores: reportes de cualquier app atendidos por agentes](050-Plugins/040-Errores.md) | Una entidad CRUD y las rutas para que cualquier persona reporte un error y un agente lo tome, informe su avance y lo cierre. La lógica externa (transcribir, avisar, almacenar) n… |
| [Penalizaciones: vectores de intentos fallidos](050-Plugins/050-Penalizaciones.md) | Tabla `ops_penalizaciones (id, intentos, fhmod)`: un id de vector y los últimos intentos fallidos en JSON. Solo lectura por API; se usa desde el server con `verificar`, `fallo`… |
| [Modelo de datos de los plugins](050-Plugins/060-Modelo-de-datos.md) | - `dat_archivos.icarpeta` → `dat_carpetas.icarpeta`; `dat_carpetas.ipadre` → `dat_carpetas.icarpeta` (árbol). - **Relación libre:** `dat_archivos.origin` + `dat_archivos.idorigi… |
| [Tiquetes: EL tiquete transversal (tablero + negocio)](050-Plugins/070-Tks.md) | **EL** tiquete de DER: un solo concepto para el trabajo que resuelve una persona y para el trabajo que pide un negocio. Fusionó los antiguos plugins `tks` (el tablero kanban) y… |
| [Mensajes: el hilo que cualquier entidad puede tener](050-Plugins/080-Mensajes.md) | El sistema de conversación transversal: comentarios, mensajes privados, reseñas o el detalle de un tiquete usan el mismo DER. Solo cambian el componente y las reglas del control… |
| [Calificaciones y reacciones: el voto sobre cualquier entidad](050-Plugins/090-Calificaciones-y-reacciones.md) | Dos plugins hermanos, con el mismo DER: toda entidad puede ser calificada o reaccionar. Son la base de las métricas de calidad (promedios, reacciones más y menos usadas) y de lo… |
| [Canal de bots: mensajes, reacciones y adjuntos](050-Plugins/100-Canal.md) | Hay **dos** plugins de canal, con propositos distintos: |
| [Notificaciones: la campana con contador](050-Plugins/110-Notificaciones.md) | Plugin para avisar a un usuario (o a todos) y llevar la cuenta de lo que no ha leído. Guía corta y ejemplos en la skill [[notificaciones|skills/notificaciones.md]]. |
| [Atención omnicanal: WhatsApp y Telegram con modo entrenamiento y calificación](050-Plugins/140-Atencion.md) | Bandeja conversacional reutilizable (no depende del CRM). Guía corta en la skill [[atencion|skills/atencion.md]]. |
| [Reportes: observaciones de auditoría sobre cualquier entidad](050-Plugins/150-Reportes.md) | Plugin hermano de [[040-Errores|errores]] para marcar y atender errores sobre **cualquier entidad** del sistema. Guía corta en la skill [`reportes`](../../skills/reportes.md). |
| [Voz: la voz de cada app y la sintesis de notas de voz](050-Plugins/160-Voz.md) | La voz con la que habla cada app y la sintesis de las notas de voz. |
| [Permisos: roles, acciones y matriz (RBAC en la base)](050-Plugins/180-Permisos.md) | El transversal de **roles y permisos**: el codigo no conoce nombres de rol, solo comprueba **ACCIONES** (`usuarios.rol`, `tiquetes.ver`). Los roles, el catalogo de acciones y la… |
| [Apps: la instancia de negocio (iapp) con su marca, su modo y su purga](050-Plugins/190-Apps.md) | Una **app** es el clon que se **aísla** del resto: su `iapp` (el identificador de la instancia) viaja en la cabecera `X-App` —o en la sesión— y **toda** entidad de su ámbito lo… |
| [Pagos: intentos de pago por app (transferencia, tarjeta y efectivo)](050-Plugins/210-Pagos.md) | Los **intentos de pago** de una app: cuanto se debe, como se paga y en que estado queda. Todo esta **aislado por `iapp`** (la instancia de negocio: `riogo24`, un hotel, una tien… |
| [Contratos: el contrato homogéneo que sirve el servidor y consume el front](050-Plugins/220-Contratos.md) | Los **contratos** son la respuesta del servidor a la pregunta «¿qué hay aquí y cómo se llama?». El servidor publica **un solo contrato para todo el API** (`GET contratos`): las… |
| [CDN: compartir carpetas por HTTP](050-Plugins/230-CDN.md) | Plugin transversal (`src/03-plugins/dat-cdn/`) para que un server **comparta carpetas por HTTP** sin hacer público su repo: los bytes los pone el consumidor (`services.almacen`)… |
| [Acortador de URLs](050-Plugins/240-URL.md) | Plugin transversal (`src/03-plugins/dat-url/`): una tabla de enlaces cortos con un **código público** y su destino. Sirve para los links de pago (y de lo que la app quiera): el… |
| [RAG (índice compartido de recuperación)](050-Plugins/250-RAG.md) | Plugin transversal (`src/03-plugins/dat-rag/`): el índice donde una app **deja** los textos que un asistente va a **recuperar** para contestar (las preferencias de un cliente, s… |
| [Bitácora del refactor: sección B (inventario, consolidación, desaturación) + C, E y F](050-Plugins/bitacora-b.md) | Bitácora del refactor: sección B (inventario, consolidación, desaturación) + C, E y F |
| [Bitácora del refactor: sección H (RAG compartido, prefijos de tipo y enlaces de un solo uso)](050-Plugins/bitacora-h.md) | Bitácora del refactor: sección H (RAG compartido, prefijos de tipo y enlaces de un solo uso) |
| [Briefs: qué absorbe cada app cuando un plugin sale de DER](050-Plugins/briefs.md) | Estos son los briefs **exactos** para que cada app absorba lo que salió de DER. No se suben las apps: esto es el informe para que el orquestador encole el trabajo en cada repo. |
| [Atención omnicanal · plugin de DER](050-Plugins/com-atencion.md) | Plugin `atencion` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-atencion/` y sus tablas llevan el prefijo del dominio. |
| [Calificaciones · plugin de DER](050-Plugins/com-calificaciones.md) | Plugin `calificaciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-calificaciones/` y sus tablas llevan el prefijo del dominio. |
| [Canal del VPS · plugin de DER](050-Plugins/com-canal-vps.md) | Plugin `canal-vps` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-canal-vps/` y sus tablas llevan el prefijo del dominio. |
| [Canal de bots · plugin de DER](050-Plugins/com-canal.md) | Plugin `canal` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-canal/` y sus tablas llevan el prefijo del dominio. |
| [Mensajes · plugin de DER](050-Plugins/com-mensajes.md) | Plugin `mensajes` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-mensajes/` y sus tablas llevan el prefijo del dominio. |
| [Notificaciones · plugin de DER](050-Plugins/com-notificaciones.md) | Plugin `notificaciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-notificaciones/` y sus tablas llevan el prefijo del dominio. |
| [Reacciones · plugin de DER](050-Plugins/com-reacciones.md) | Plugin `reacciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/com-reacciones/` y sus tablas llevan el prefijo del dominio. |
| [Archivos · plugin de DER](050-Plugins/dat-archivos.md) | Plugin `archivos` del dominio **datos**. Su carpeta es `src/03-plugins/dat-archivos/` y sus tablas llevan el prefijo del dominio. |
| [CDN · plugin de DER](050-Plugins/dat-cdn.md) | Plugin `cdn` del dominio **datos**. Su carpeta es `src/03-plugins/dat-cdn/` y sus tablas llevan el prefijo del dominio. |
| [Embeddings · plugin de DER](050-Plugins/dat-embeddings.md) | Plugin `embeddings` del dominio **datos**. Su carpeta es `src/03-plugins/dat-embeddings/` y sus tablas llevan el prefijo del dominio. |
| [RAG (índice compartido) · plugin de DER](050-Plugins/dat-rag.md) | Plugin `rag` del dominio **datos**. Su carpeta es `src/03-plugins/dat-rag/` y sus tablas llevan el prefijo del dominio. |
| [Acortador de URLs · plugin de DER](050-Plugins/dat-url.md) | Plugin `url` del dominio **datos**. Su carpeta es `src/03-plugins/dat-url/` y sus tablas llevan el prefijo del dominio. |
| [Identidad · plugin de DER](050-Plugins/id-identity.md) | Plugin `identity` del dominio **identidad y acceso**. Su carpeta es `src/03-plugins/id-identity/` y sus tablas llevan el prefijo del dominio. |
| [Permisos (RBAC) · plugin de DER](050-Plugins/id-permisos.md) | Plugin `permisos` del dominio **identidad y acceso**. Su carpeta es `src/03-plugins/id-permisos/` y sus tablas llevan el prefijo del dominio. |
| [Inventario de plugins: qué hay, qué se fusió y qué se fue a cada app](050-Plugins/inventario.md) | Qué hay en `src/03-plugins/` **después** del refactor: el propósito de cada plugin, sus entidades (y sus tablas), sus verbos, quién lo consume y qué se consolidó o se fue a una… |
| [Errores · plugin de DER](050-Plugins/ops-errores.md) | Plugin `errores` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-errores/` y sus tablas llevan el prefijo del dominio. |
| [Penalizaciones · plugin de DER](050-Plugins/ops-penalizaciones.md) | Plugin `penalizaciones` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-penalizaciones/` y sus tablas llevan el prefijo del dominio. |
| [Reportes · plugin de DER](050-Plugins/ops-reportes.md) | Plugin `reportes` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-reportes/` y sus tablas llevan el prefijo del dominio. |
| [Tiquetes · plugin de DER](050-Plugins/ops-tks.md) | Plugin `tks` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/ops-tks/` y sus tablas llevan el prefijo del dominio. |
| [Pagos · plugin de DER](050-Plugins/pag-pagos.md) | Plugin `pagos` del dominio **pagos**. Su carpeta es `src/03-plugins/pag-pagos/` y sus tablas llevan el prefijo del dominio. |
| [Tabla de pines: cada consumidor, su SHA de DER y qué necesitaría para subir](050-Plugins/pines.md) | Los consumidores **fijan el SHA** de DER en su import map (no hay alias): subir de SHA es una **decisión**, no un efecto secundario. Este documento es el informe de esa decisión… |
| [Apps · plugin de DER](050-Plugins/sis-apps.md) | Plugin `apps` del dominio **sistema**. Su carpeta es `src/03-plugins/sis-apps/` y sus tablas llevan el prefijo del dominio. |
| [Voz · plugin de DER](050-Plugins/sis-voz.md) | Plugin `voz` del dominio **sistema**. Su carpeta es `src/03-plugins/sis-voz/` y sus tablas llevan el prefijo del dominio. |
| [WebSocket · plugin de DER](050-Plugins/sis-websocket.md) | Plugin `websocket` del dominio **sistema**. Su carpeta es `src/03-plugins/sis-websocket/` y sus tablas llevan el prefijo del dominio. |

Total: 63 hojas (esta README incluida).
