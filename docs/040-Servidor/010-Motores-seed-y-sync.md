---
title: Motores, seed, syncSchema, secuencias e índices
Estado: vigente
Autor: 
tags: [servidor, motores, migraciones]
aliases: [Motores-seed-y-sync, motores-seed-y-sync]
---

# Motores SQL

| Archivo | Fábrica | Driver | Dependencias extra |
|---|---|---|---|
| `server/sqlite.ts` | `sqliteDatabase(path = ":memory:", opts)` | `node:sqlite` (nativo en Deno 2 y Node 22+) | — (varios procesos sobre un archivo: la escritura espera hasta 15 s su turno) |
| `server/sqlite.ts` | `sqliteDatabase(driverSincrono, opts)` | `better-sqlite3` (o cualquier driver con `prepare()`) | el driver |
| `server/sqlite.ts` | `sqliteDatabase(driverAsincrono, opts)` | `sqlite3` (node-sqlite3: `all`/`run` con callback; `asyncSqliteDialect`) | el driver |
| `server/pg.ts` | `pgDatabase(pool, opts)` | pool compatible con `pg`, lo aporta el consumidor | tu pool |
| `server/pglite.ts` | `pgliteDatabase(pglite?, opts)` | PGlite (Postgres WASM embebido) | `@electric-sql/pglite` |
| `server/mysql.ts` | `mysqlDatabase(pool, opts)` | pool `mysql2`, lo aporta el consumidor | `mysql2` |
| `server/mssql.ts` | `mssqlDatabase({ tarn, tedious }, opts)` | `tedious` + `tarn`, los aporta el consumidor | `tedious`, `tarn` |
| `server/d1.ts` | `d1Database(env.DB, opts)` | binding `D1Database` de Cloudflare Workers (motor `sqlite`; transacciones no-op: D1 no las tiene interactivas) | — |
| `server/sqlite-http.ts` | `sqliteHttpDatabase({ endpoint, db, secreto }, opts)` | una SQLite remota por HTTP firmado (motor `sqlite`; transacciones REALES; sin `node:`: corre en Workers) | — |
| `server/sqlite-http-host.ts` | `sqliteHttpHost({ dir, secreto })` | el otro extremo: atiende el protocolo sobre archivos `node:sqlite` (corre en el VPS, nunca en un Worker) | — |

`opts` = `{ identifierCase?, cfg? }`. Cualquier dialecto de Kysely sirve con `new Database({ engine, dialect, identifierCase })`.

## SQLite por HTTP: Worker con los datos en un VPS

Cuando el API corre en un Worker pero los datos deben vivir en una SQLite propia (sin los límites de escritura de D1 y con transacciones de verdad), el Worker usa `sqliteHttpDatabase` y el VPS corre `sqliteHttpHost`. Los controllers no cambian: es el motor `sqlite`.

```ts
// Worker (sin node:)
import { createRouter, sqliteHttpDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite-http.ts";
const db = sqliteHttpDatabase({ endpoint: () => urlDelTunel(env), db: "central", secreto: env.DB_SECRETO });

// VPS (Deno, detrás del túnel; escucha solo en 127.0.0.1)
import { sqliteHttpHost } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite-http-host.ts";
const host = sqliteHttpHost({ dir: "/var/lib/mi-app/db", secreto: Deno.env.get("DB_SECRETO")! });
Deno.serve({ hostname: "127.0.0.1", port: 8098 }, host.fetch);
```

| Tema | Comportamiento |
|---|---|
| Protocolo | `POST` JSON `{ op, db, sql?, params?, stmts?, tx? }` con `op` = `exec`, `batch`, `begin`, `commit`, `rollback` |
| Firma | `x-der-ts` (epoch ms) y `x-der-firma` = HMAC-SHA256 hex de `ts.cuerpo`; fuera de `ventanaMs` (60 s) o sin firma: `401` |
| Bases | `db` es un nombre `[a-z0-9][a-z0-9_-]*` → `<dir>/<db>.sqlite` (WAL). Una base por inquilino es un nombre distinto; `permitir(db)` las filtra |
| Transacciones | `begin` devuelve un `tx`; cada `exec` lo nombra; `commit`/`rollback` la cierran. Abandonada, se revierte sola a los `txTimeoutMs` (15 s) y la siguiente entra |
| Lote | `client.batch([...])`: varias sentencias en una transacción y un solo viaje de red |
| Concurrencia | escrituras y transacciones en fila por una conexión; lecturas sueltas por otra, sin esperar |
| Binarios | viajan como `{ "$b64": "…" }`; `bigint` como número; booleanos como 0/1 |
| Errores | `400` petición · `401` firma · `403` base no permitida · `409` transacción vencida · `500` SQL; el secreto nunca sale en un mensaje |

Cada sentencia es un viaje de red: agrupa las escrituras de un flujo en `db.transaction()` o en un `batch` y evita los bucles de consultas.

## Qué cambia entre motores (todo dentro del `Engine`)

| | PG / PGlite | SQLite | MySQL | MSSQL |
|---|---|---|---|---|
| tipos DDL | varchar/numeric/boolean/timestamptz/jsonb | text/integer/real/numeric | varchar/decimal(18,6)/tinyint(1)/datetime(3)/json | nvarchar/decimal(18,6)/bit/datetime2/nvarchar(max) |
| `datetime` | `to_char(… at time zone 'UTC')` → ISO `Z` | texto ISO `Z` tal cual | se escribe UTC sin zona, se lee `date_format(…'%Y-%m-%dT%H:%i:%s.%fZ')` | se escribe UTC sin zona, se lee `convert(varchar(23), …, 126) + 'Z'` |
| bool | boolean | 0/1 | 0/1 | bit |
| date / time | `::text` | texto | `date_format` / `time_format` | `convert(varchar, …, 23/108)` |
| json | jsonb | texto + `JSON.parse` | json | texto + `JSON.parse` |
| relación 1:1 | `row_to_json` | `json_object` | `json_object` | `for json path, without_array_wrapper` |
| relación 1:N | `coalesce(json_agg, '[]')` | `json_group_array(json_object)` | `coalesce(json_arrayagg(json_object), json_array())` | `isnull((… for json path), '[]')` |
| `ilike` | `ilike` | `lower(x) like lower(?)` | `lower(x) like lower(?)` (sin `escape`: backslash por defecto) | `lower(x) like lower(?)` |
| paginación | `limit/offset` | `limit/offset` | `limit/offset` | `offset … rows fetch next … rows only` (siempre, también como subconsulta) |
| escrituras | `returning` | `returning` | insertar y releer por pk (`insertId` para autoincrement) | `output inserted.* / deleted.*` |
| autoincrement | `generated by default as identity` | `integer primary key autoincrement` | `auto_increment` | `identity` |
| `if not exists` | sí | sí | sí | no: se consulta `sys.tables` / `sys.indexes` antes de crear |

Los POJOs normalizan lo que llega (casteos), así el resultado es idéntico en todos los motores. Los mismos casos corren en SQLite y PostgreSQL (PGlite); el SQL de MySQL y MSSQL se compila sin conexión y se prueba el driver SQLite asíncrono.

## `seed()`

`ctrl.seed()` o `db.seed()` (todos los registrados, en orden): `CREATE TABLE IF NOT EXISTS` a partir de las columnas persistidas del POJO: tipos, `NOT NULL`, `UNIQUE`, `DEFAULT`, pk simple o compuesta y autoincrement. **Crea también las secuencias (`createSequence`/`nextValue`) y los índices (`ensureIndexes`).** No crea FKs (la integridad la vigila el DER por código). También crea la tabla de configuración de las entidades (`plural/cfg`) si el server la define. El nombre de la tabla sale de `config.table` o, por defecto, de la entidad (el plural).

## Caso de identificadores

`identifierCase: "preserve" | "lower" | "upper"` en el `Database` (default) o en cada controller. Se aplica al nombre de tabla y de columnas, y los resultados siempre vuelven con los nombres de campo del POJO (alias). Todas las referencias van entre comillas, así que el caso es literal en todos los motores.

## Agregar un motor

1. Una constante más que implemente `Engine` (`columnType`, `selectExpr`, `toDb`, `readJson`, `jsonOne`, `jsonMany`, `ilike`, `page`, `returning`, `ifNotExists`, `escape`, `defaultValues`, `autoincrement`, `createSequence`, `nextValue`, `createIndex`).
2. Una fábrica con el dialecto de Kysely que reexporte el server core.
3. Registrar su dependencia permitida y probarlo: compilando su SQL o, si hay cómo levantarlo, con los casos comunes de los motores.

## `syncSchema()`: sincronizar la tabla con el POJO (migraciones)

Opcional, para cuando el POJO cambia y la tabla ya tiene datos:

```ts
const plan = await productos.syncSchema({ dryRun: true });   // { added, dropped, created, ... } sin tocar nada
await productos.syncSchema({
  migrate: (anterior) => (anterior["viejo"] ? { meta: { origen: anterior["viejo"] } } : undefined),
  keepExtra: false,   // default true: se CONSERVAN las columnas que el POJO ya no tiene; con false se eliminan
});
```

1. **Inventario** de los getters/setters del POJO (`pojoAccessors()`): toda columna persistida del schema debe tener su accessor (si no, error).
2. **Introspección** de la tabla (Kysely, cualquier motor). Si no existe, se crea (`seedTable`).
3. **Agrega** las columnas que faltan (con su default) y **conserva** los valores de las que coinciden.
4. **Migra:** `migrate(anterior)` recibe cada fila con las columnas viejas todavía presentes y retorna los valores a escribir (o `undefined` para no tocarla).
5. **Conserva** las columnas que el POJO ya no tiene (default); sólo `keepExtra: false` las **elimina**.

Todo va en una transacción. No migra la pk: si cambió, se recrea la tabla. Las columnas nuevas quedan nullables, salvo que tengan default.

## Secuencias

Se declaran en la columna, en la definición compartida (JSON), así el cliente ya no exige el valor en el POST. El servidor lo genera al insertar si no viene; si viene, lo respeta.

```ts
columns: {
  ifactura:    { type: "int", pk, sequence: { name: "seq_factura", start: 1000 } }, // global, nombrada
  numero:      { type: "string", sequence: { name: "seq_numero", pattern: "FAC-{n:5}" } }, // FAC-00001
  consecutivo: { type: "int", sequence: { scope: ["iempresa"] } },                         // 1, 2… por empresa
  ilinea:      { type: "int", pk, sequence: { scope: ["ipedido"] } },                     // línea dentro del pedido
  codigo:      { type: "string", pk, sequence: { base: 36 } },                            // "1", "2", … "z", "10": autoincrement quemado en base 36
  folio:       { type: "string", sequence: { scope: ["iempresa"], base: 16, pattern: "F-{n:3}" } }, // F-001 … F-00f, F-010
  ticket:      { type: "string", sequence },                                              // base 10 como texto: "1", "2"…
}
```

| Tipo | PG / MSSQL | SQLite / MySQL |
|---|---|---|
| global (`name`, `start`, `increment`) | `CREATE SEQUENCE` + `nextval` / `next value for` | tabla `_sequences` + `UPDATE … RETURNING` / `last_insert_id(expr)` (atómicos) |
| por ámbito (`scope`) | máximo del grupo + incremento, dentro de la transacción del insert | igual |
| `pattern` (`{n}`, `{n:ancho}`) | número formateado para columnas string | igual |

- **Base (`base`, 2..36, default 10):** el número se quema en esa base. Base > 10 exige una columna `string`/`text` (`as: "string"`, el default en columnas de texto); en una columna numérica solo cabe base 10 (`as: "number"`). Cualquier otra combinación es un error al definir el schema. En las secuencias por ámbito, el máximo se lee en esa base del último tramo alfanumérico del valor guardado (lo que deja el patrón al final).
- Las secuencias globales se crean en `seed()` / `syncSchema()`. Si `name` se repite, la secuencia se comparte entre columnas o tablas.

## Pk en base 36 (`b36`)

La pk de una entidad cuyo id viaja por una URL es, por defecto, **texto en base 36**: la genera el motor (un contador
entero por entidad, como las secuencias) y guarda el número convertido (`n.toString(36)`).

```ts
columns: {
  iddoc: { type: "string", pk, b36, length: 40 },   // "1", "2"… "9", "a"… "z", "10": el motor lo pone
}
```

- El **índice lo infiere el motor**: la pk es la llave primaria.
- El **orden** (el `orderBy` y el orden por defecto) y los **filtros de rango** (`gt`, `gte`, `lt`, `lte`, `between`)
  usan la **secuencia numérica**, no el texto (el texto base 36 no ordena: `"10"` va antes que `"9"`). Para eso la tabla
  lleva una columna interna `_b36_<campo>` (la gestiona el motor; nunca sale en las respuestas).
- Es incompatible con `autoincrement` y con `sequence`, y sólo puede marcar la pk (de una columna).
- **Migración** (`migrarPkAB36`, idempotente): `n` → `n.toString(36)` (biyectivo: el mismo número, otra base, sin
  pérdida), las FKs que la apuntan se migran también y la secuencia continúa desde el máximo. En PostgreSQL/MySQL/MSSQL
  cambia el tipo de la columna; en SQLite/D1 rehace la tabla (los tipos son dinámicos: una columna `integer` guardaría
  `"10"` como número).
- Como en todo motor, una secuencia global no retrocede si la transacción falla (puede dejar huecos).
- La secuencia por ámbito calcula el máximo dentro de la transacción del POST. Con alta concurrencia sobre el mismo grupo, conviene respaldarla con un índice único (ver abajo): un choque falla en lugar de duplicar.

## Índices

```ts
new ServerController(FacturaEntity, {
  db, table: "facturas",
  indexes: [{ columns: ["iempresa", "consecutivo"], unique }],   // ux_facturas_iempresa_consecutivo
  autoIndexes,                                                         // constante false de banderas.ts: APAGA los automáticos (defecto: activos)
});
```

- **Automáticos (`autoIndexes`, default activo):**
  - la FK local de cada relación 1:1 (`productos.icategoria`, `pedido_lineas.iproducto`);
  - las llaves remotas de cada detalle 1:N de la misma base, en la tabla del detalle.

  Se omiten las columnas que ya son prefijo de la pk (`pedido_lineas.ipedido`) y la FK de una sola columna `unique`.
- **Explícitos:** `indexes: [{ columns, unique?, name? }]`, con nombres por defecto `ix_<tabla>_<columnas>` o `ux_…` si es único.
- Se crean con `CREATE [UNIQUE] INDEX IF NOT EXISTS` (o su equivalente en MSSQL) en `seed()` y `syncSchema()`. Los índices que una relación 1:N pide sobre la tabla del detalle los crea esa tabla al sembrarse, así no importa el orden del seed.
- Utilidades: `resolvedIndexes()`, `detailIndexes()`, `requestedIndexes()` y `ensureIndexes()`.
