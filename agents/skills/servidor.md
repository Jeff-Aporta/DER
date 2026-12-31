---
title: "Skill: servidor (motores, seed, propagación, router, hosts)"
tags: [der, skills]
aliases: [servidor]
---

# Skill: servidor (motores, seed, propagación, router, hosts)

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/040-Servidor/` y `docs/030-Controllers/020-…`

## Motores

```ts
sqliteDatabase("app.db")                                   // node:sqlite (nada que instalar)
sqliteDatabase(new BetterSqlite3("app.db"))                // driver síncrono
sqliteDatabase(new sqlite3.Database("app.db"))             // driver asíncrono (sqlite3)
pgDatabase(new pg.Pool({ connectionString }))              // PostgreSQL (o Neon…)
pgliteDatabase()                                           // PostgreSQL embebido (tests)
mysqlDatabase(mysql2.createPool({ uri }))                  // MySQL / MariaDB
mssqlDatabase({ tarn: { ...Tarn, options }, tedious: { ...Tedious, connectionFactory } })   // SQL Server
```

Todos con `{ identifierCase?: "preserve" | "lower" | "upper", cfg? }`. El resultado observable es el mismo en todos; lo que cambia (tipos, JSON, LIKE, paginación, `returning`/`output`/relectura) vive en `engines.ts`.

## Cloudflare D1

El binding del Worker es la opción normal dentro de Cloudflare:

```ts
import { d1Database } from "@Jeff-Aporta/DER/src/02-controllers/server/d1.ts";
const db = d1Database(env.DB);
```

El binding expone `prepare(sql).bind(...params)`; `all()` y `run()` devuelven `{ results, meta }` y `first()` devuelve la primera fila. DER usa `all()` para que una escritura también aporte `meta.changes` y `meta.last_row_id`. D1 no tiene transacciones interactivas: `BEGIN/COMMIT/ROLLBACK` se tratan como no-op y una lista de escrituras no es atómica.

Para una base remota por HTTP (fuera del Worker, o para pruebas), el mismo contrato se emula sobre la API REST:

```ts
import { d1HttpDatabase, d1HttpEndpoint } from "@Jeff-Aporta/DER/src/02-controllers/server/d1.ts";
const endpoint = d1HttpEndpoint(env.CF_ACCOUNT_ID, env.CF_DATABASE_ID);
const db = d1HttpDatabase({ endpoint, token: env.CF_API_TOKEN });
// o: d1HttpDatabaseFromEnv({ D1_HTTP_ENDPOINT: endpoint, D1_HTTP_TOKEN: token })
```

La API real es `POST /accounts/{account}/d1/database/{database}/query` con `Authorization: Bearer` y cuerpo `{ sql, params }`; el adaptador lo presenta como `prepare/bind/all/run/first`. El token nunca se imprime ni se incluye en los errores. El binding evita saltos de red y es la opción recomendada dentro de un Worker.

## SQLite por HTTP (Worker con los datos en el VPS)

Para un API en Workers cuyos datos viven en una SQLite propia: sin los límites de escritura de D1 y con transacciones reales.

```ts
// Worker
import { sqliteHttpDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite-http.ts";
const db = sqliteHttpDatabase({ endpoint: env.DB_URL, db: "central", secreto: env.DB_SECRETO });
// VPS
import { sqliteHttpHost } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite-http-host.ts";
Deno.serve({ hostname: "127.0.0.1", port: 8098 }, sqliteHttpHost({ dir: "/var/lib/app/db", secreto }).fetch);
```

- `db` es un nombre lógico (`central`, `empresa-12`): cada uno es un archivo aparte. `endpoint` y `token` pueden ser funciones (un túnel cuyo hostname cambia).
- Cada petición va firmada con HMAC (`secreto` ≥ 32, el mismo en los dos lados) y vence a los 60 s.
- `db.transaction()` es atómico de verdad; una transacción abandonada se revierte sola a los 15 s. `new SqliteHttpClient(opts).batch([...])` manda un lote atómico en un viaje.
- Cada sentencia es un viaje de red: nada de consultas en bucle.
- El anfitrión importa `node:sqlite`: nunca se importa desde el Worker.

## Seed y migraciones

- `db.seed()` / `router.seed()`: `CREATE TABLE IF NOT EXISTS` + secuencias + índices + tabla de cfg, en cascada por la propagación (cada controller en su base).
- `ctrl.syncSchema({ dryRun })` planea; sin `dryRun` agrega columnas y migra filas con `migrate(anterior)`. Por DEFECTO conserva las columnas que el POJO ya no tiene: sólo `keepExtra: false` las elimina.
- **Pk en base 36 (`b36`)**: la pk de una entidad cuyo id viaja por una URL es texto base 36 y lo genera el motor (un
  contador por entidad): `iddoc: { type: "string", pk, b36, length: 40 }` → `"1"`, `"2"`… `"9"`, `"a"`… `"z"`, `"10"`.
  El índice lo infiere el motor; el orden y los filtros de rango usan la secuencia NUMÉRICA (columna interna
  `_b36_<campo>`), no el texto. `migrarPkAB36(ctrl)` migra una pk numérica a base 36 sin pérdida (`n` → `n.toString(36)`),
  migra las FKs que la apuntan y deja la secuencia desde el máximo (idempotente).

## Propagación y multi-db

```ts
new ServerController(PedidoEntity, { db, getPropagation: () => ({ lineas: { producto: true } }), setPropagation: () => ({ lineas: true }) });
await pedidos.post({ cliente: "Ana", lineas: [{ ilinea: 1, iproducto: 1, cantidad: 2 }] });   // padre + detalles, transacción
```

Las relaciones de la misma base van en el mismo SQL; las de otra base (otro motor incluso) se resuelven por POJOs en lote. Filtros por relación cross-db también funcionan.

## La salida se valida

La fila que armó el SQL se contrasta con el Zod derivado de sus columnas y sus relaciones (`zodSalida`): 1:1 → objeto, 1:n → lista, y lo que no está en el schema es un fallo. Los tipos salen correctos desde SQL (booleanos, números, fechas ISO y las listas vacías como `[]`).

- `validarSalida: "estricto" | "aviso" | "off"` en el controller. Por defecto: `aviso` en producción (`DENO_ENV=production`), `estricto` en pruebas y desarrollo.
- `estricto` falla con `SalidaInvalidaError` (HTTP 500) nombrando el campo; `aviso` registra el campo y la fila (sin su contenido) y sigue; `off` no valida.
+- `onSalidaInvalida: (aviso) => …` recibe el aviso (`entidad`, `campo`, `ruta`, `mensaje`, `fila`).
- Una consulta con relaciones hace UNA lectura SQL (subconsultas correlacionadas): nunca una por fila.
- `deno task medir:salida` mide el coste (1000 filas y tres relaciones).

## Router

```ts
const router = createRouter(controllers, {
  basePath: "/api", cors: true, exposeErrors: false,
  context: async (req) => ({ state: { tenant: "x" } }),
  guard: (route, req) => route.id === "DELETE:/producto/{iproducto}" && req.headers.get("x-rol") !== "admin" ? new Response("no", { status: 403 }) : undefined,
  routes: [{ method: "GET", path: "salud", handler: () => ({ ok: true }) }],      // irregulares del API
  plugins: [auth, permisos],
});
Deno.serve(router.fetch);                 // o (await router.handle(req)) ?? siguiente()
```

Tabla de rutas: una por acción, id `METHOD:/ruta` (`GET:/producto/{iproducto}`); `/sse` solo si hay handler; `/cfg` solo si hay tabla; `/doc` siempre (pública por defecto). Una entidad `exposed: false` no publica nada; `administrable: false` publica solo lecturas. Rutas duplicadas o ambiguas fallan al construir.

## Seguridad por ruta

`security` en la entidad o el controller: `true` (todo protegido + permisos), `{ public, protected, permissions, actions }`. En rutas irregulares se escribe la FORMA MÍNIMA y se infiere (`action ⇒ permissions ⇒ protected`): nada/`false`/`"public"` = pública, `"protected"` = sólo sesión, `true` = sesión + permisos con el id de la ruta, `{ action: "apps.administrar" }` = sesión + permisos con esa acción (la forma larga `{ protected, permissions, action }` sigue valiendo). Lo contradictorio da error al registrar la ruta. Las puertas son las del registro (ver plugins.md). `ctx.state.session`, `ctx.state.permiso`, `ctx.state.can(accion)`.

## Hosts

```ts
registerAzure(app, router, { stream: true });        // una función por ruta; OPTIONS si hay CORS
export default defineWorker((env) => createRouter(buildControllers(pgDatabase(pool(env))), { basePath: "/api" }));
```

## El canal en vivo (`vivo`)

Una entidad avisa de sus cambios solo declarándolo en su JSON: en `vivo` dice qué acción avisa, qué lleva el aviso y a quién le interesa. Sin `vivo` la entidad no cambia en nada.

```ts
vivo: {
  avisa: {
    guarda: { lleva: ["nombre"], si: ["estado"], permiso: "productos.ver" },
  },
}
```

- `lleva`: los campos que viaja en el aviso; si alguno no existe en la entidad, el arranque falla con un error claro.
- `si`: el aviso sale solo si alguno de esos campos cambió (se compara antes y después, sin una lectura de más cuando no hace falta).
- `permiso`: la acción que el destinatario debe poder hacer; sin permiso el arranque falla.
- El aviso se publica después de guardar, también en lotes (uno por lote, con sus ids) y dentro de transacciones (si se deshace, no avisa).
- El filtro de filas de la entidad también filtra el aviso: solo avisa de lo que el destinatario puede ver.
- La documentación servida de cada entidad enseña qué avisa y a quién.

El reparto por socket es cosa del canal (`sis-websocket`): DER publica el aviso ya filtrado.
