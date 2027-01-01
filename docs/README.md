---
title: DER · Punto de entrada
Estado: vigente
Autor: 
tags: [indice]
aliases: [README, readme]
---

# DER: punto de entrada

Librería TypeScript (Deno primero, sin build) para definir **una sola vez**, en JSON, los schemas de las entidades y sus POJOs, y reusarlos para:

- **Client:** controllers `fetch` que validan (Zod + `pre*`) antes de llamar a la API.
- **Server:** controllers SQL agnósticos del motor (PostgreSQL, PGlite, SQLite, MySQL, MSSQL), con relaciones anidadas, filtros, paginación, `seed()`, SSE, configuración de la entidad (`plural/cfg`) y documentación servida (`plural/doc`).
- **Plugins JSON:** identidad, permisos (roles, catálogo de acciones y matriz en la base), tiquetes (un solo concepto: el tablero kanban y el tiquete de negocio con catálogo declarativo por empresa), mensajes, calificaciones, reacciones, notificaciones, atención omnicanal (WhatsApp y Telegram con modo entrenamiento y calificación), CDN (compartir carpetas por HTTP), acortador de URLs, pagos, caché de embeddings, gestión de archivos, errores y penalizaciones: todo eso como un JSON transversal que el consumidor arma con `createClient` / `createServer`; herméticos y reemplazables por un sistema propio. Lo que **no** es transversal (el CRM, el catálogo de productos, el gateway de WhatsApp o el canal de bots) vive en el repo de cada app.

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
| Asistente de IA de las apps (dsh + OpenRouter + MCP; solo servidor) | `src/02-controllers/asistente/` | `.../asistente/index.ts` | `zod`, dsh instalado |
| Plugins (server): todo lo transversal, por dominio (`id-`, `com-`, `pag-`, `ops-`, `dat-`, `sis-`) | `src/03-plugins/` | `src/03-plugins/index.ts` | `zod`, `kysely` |
| Plugins (client): los JSON transversales | `src/03-plugins/` | `src/03-plugins/client.ts` | `zod` |

Los plugins van por DOMINIO, y el prefijo está en la carpeta y en las tablas (`id_usuarios`, `com_mensajes`,
`pag_intentos`, `ops_tks`, `dat_archivos`, `sis_apps`): al ordenar la base, cada dominio cae junto.

| Prefijo | Dominio | Plugins |
|---|---|---|
| `id-` | identidad y acceso | `id-identity`, `id-permisos` |
| `com-` | comunicación | `com-mensajes`, `com-reacciones`, `com-calificaciones`, `com-notificaciones`, `com-atencion` |
| `pag-` | pagos | `pag-pagos` |
| `ops-` | operación y soporte | `ops-tks`, `ops-penalizaciones` |
| `dat-` | datos | `dat-archivos`, `dat-embeddings`, `dat-cdn`, `dat-cuturl`, `dat-rag` |
| `sis-` | sistema | `sis-apps`, `sis-errores`, `sis-disparadores`, `sis-historial`, `sis-voz`, `sis-websocket` |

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

## Por dónde empezar

1. [[010-Arquitectura|Arquitectura]]: la idea de una sola definición para el cliente y el servidor.
2. [[010-Schemas-y-POJOs|Schemas y POJOs]] y [[030-Entidades-y-rutas|Entidades y rutas]]: cómo se define una entidad y qué API sale de ella.
3. [[040-Query|Consultas]]: filtros, orden, paginación y relaciones.
4. [[010-Controllers|Controllers]] y [[010-Motores-seed-y-sync|Motores]]: dónde corre y contra qué base.
5. [[000-Como-es-un-plugin|Plugins]]: las capacidades listas para montar (usuarios, permisos, mensajes, pagos…).
