---
title: Schemas, POJOs y Zod
Estado: vigente
Autor: 
tags: [objetos, pojo, zod]
aliases: [Schemas-y-POJOs, schemas-y-pojos]
---

# Schemas, POJOs y Zod

## Schema JSON

```ts
import { autoincrement, pk, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";

export const ProductoSchema = defineSchema({
  columns: {
    iproducto: { type: "int", pk, autoincrement },
    nombre:    { type: "string", length: 100, nullable: false },
    precio:    { type: "decimal", precision: 12, scale: 2, nullable: false },
    tipo:      { type: "string", enum: ["fisico", "digital"], default: "fisico" },
    creado:    { type: "datetime", default: { sql: "CURRENT_TIMESTAMP" } },
    jconfig:   { type: "json", zod: ZProductoCfg },   // json con molde Zod
    meta:      { type: "json" },                     // json libre
    total:     { type: "float", virtual },           // la calcula el server
  },
  relations: {
    categoria: { kind: "one",  target: "categoria", on: { icategoria: "icategoria" } },
    lineas:    { kind: "many", target: "pedido/linea", on: { iproducto: "iproducto" } },
  },
  primaryKey: ["iproducto"], // opcional: orden explícito; si no, las columnas con pk en orden
  put: "insert",             // opcional: cómo aplica el PUT singular el cuerpo (insert | insertIgnore | update | replace)
});
```

`put` elige la operación con la que el `PUT singular/pks...` aplica el cuerpo sobre el registro actual; por defecto
`insert` (ajustes parciales, fusión profunda en los json con molde).

`defineSchema` es la identidad tipada: conserva los literales para inferir los tipos TS de cada campo.

### Columnas (`ColumnDef`)

| type | TS | PG | SQLite | casteo del setter |
|---|---|---|---|---|
| `string` | string | `varchar(n)` / `text` | text | `toStr` |
| `text`, `uuid` | string | text / uuid | text | `toStr` |
| `int`, `bigint` | number | integer / bigint | integer | `toInt` (trunca) |
| `float`, `decimal` | number | double / numeric(p,s) | real / numeric | `toFloat` |
| `bool` | boolean | boolean | integer 0/1 | `toBool` (`1`, `"true"`, `"si"`…) |
| `date` | `"YYYY-MM-DD"` | date (se lee `::text`) | text | `toDate` |
| `datetime` | `Date` (JSON: ISO 8601 UTC `2024-02-29T10:00:00.000Z`) | timestamptz (se lee como ISO UTC) | text ISO UTC | `toDateTime` (solo ISO 8601; sin zona = UTC) |
| `time` | `"HH:MM:SS"` | time | text | `toTime` |
| `json` | inferido de `zod` o `any` | jsonb | text | identidad |

**Fechas siempre ISO 8601.** Una `datetime` entra como `Date`, epoch o texto ISO (`2024-02-29T05:00:00-05:00`, `2024-02-29 10:00`, `2024-02-29`); cualquier otro formato (`29/02/2024`, `Feb 29`) es `null` y Zod lo rechaza. Un texto **sin zona se lee como UTC**, nunca con la zona del proceso. Se almacena y se transporta en UTC (`…Z`; en MySQL/MSSQL como `datetime` naive en UTC, y al leer se devuelve con la `Z`), así cambiar el país o la zona horaria del servidor o del cliente nunca corre los datos: la zona se aplica solo al mostrar (`toLocaleString`, `Intl`). `date` (`YYYY-MM-DD`) y `time` (`HH:MM:SS`) no llevan zona por diseño.

Opciones: `pk`, `autoincrement` (solo pk entera; en SQLite exige pk única), `b36` (pk en base 36: texto que genera el motor), `sequence`, `nullable` (default `true`, salvo las pk), `requerido` (la columna es obligatoria: el schema lo TRADUCE a `nullable: false`; junto a `nullable: true` es error), `length`, `precision`/`scale`, `unique`, `default` (literal o `{ sql }`), `enum`, `virtual`, `zod` (refina el tipo; en `json` es su molde), `listar` (la columna sale en `list()`) y `orden` (su posición en esa lista, contada desde 1).

Las que se activan (`pk`, `unique`, `autoincrement`, `b36`, `virtual`, `sequence`, `listar`, `requerido`) se escriben con la constante `true` de `src/00-common/banderas.ts` y la **propiedad abreviada**: `{ type: "int", pk, autoincrement }`. El detector de `tests/objects/listado.test.ts` falla si en `src/` o `agents/labs/` queda un `true` a mano en una bandera.

### Pk en base 36 (`b36`)

La bandera `b36` marca la pk de una entidad cuyo id **viaja por una URL** (rutas REST con `:id`, enlaces, QR, cuturl,
compartir, deep links, query params): es el **defecto** para esos ids.

```ts
import { b36, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";

const DocumentoSchema = defineSchema({
  columns: {
    iddoc: { type: "string", pk, b36, length: 40, listar },   // el id lo pone el motor
    nombre: { type: "string", length: 60, nullable: false, listar },
  },
});
```

- La columna es de **texto** y el **motor** genera el id: lleva un contador entero por entidad (una secuencia, como las
  de `sequence`) y guarda el número convertido (`n.toString(36)`: `"1"`, `"2"`… `"9"`, `"a"`… `"z"`, `"10"`…). El cliente
  no manda el id: el `insert` Zod no lo exige.
- El **índice lo infiere el motor** (la pk es la llave primaria).
- El **orden** (el `orderBy` y el orden por defecto) y los **filtros de rango** (`gt`, `gte`, `lt`, `lte`, `between`)
  usan la **secuencia numérica**, no el texto: el texto base 36 no ordena (`"10"` va antes que `"9"`). Para eso la tabla
  lleva una columna interna `_b36_<campo>` (la gestiona el motor; no sale nunca).
- Sólo puede marcar la **pk**, y la pk debe ser de **una columna**: es incompatible con `autoincrement` y con `sequence`.
- Las **FKs** que apuntan a una pk `b36` son de texto.
- **Migración** (`migrarPkAB36`, idempotente): una pk numérica `n` pasa a `n.toString(36)` (el mismo número, otra base:
  sin pérdida), se migran las FKs que la apuntan y la secuencia continúa desde el máximo. En PostgreSQL/MySQL/MSSQL
  cambia el tipo de la columna; en SQLite/D1 rehace la tabla (los tipos son dinámicos).

### Relaciones (`RelationDef`)

- `kind: "one"` → objeto o `null`; `kind: "many"` → arreglo.
- `target`: nombre de la entidad destino (JSON puro, se resuelve en diferido, porque `defineEntity` registra su POJO con `name ?? singular`) o un thunk anotado `(): PojoClass => TX`.
- `on`: `{ columnaLocal: columnaDelDetalle }`. El controller arma la correlación SQL.

## POJOs

```ts
export class Producto extends pojoOf(ProductoSchema) {
  declare categoria: Categoria | null;     // relaciones: solo el tipo (`declare`, nunca un campo de clase)
  get etiqueta() { return `${this.nombre} ($${this.precio})`; }  // getters propios: no se serializan
}
```

- `pojoOf(schema)` genera un getter/setter casteado por columna y relación. Los datos viven en `this.f`.
- También se puede escribir a mano (`class X extends Pojo { static override schema = S; get/set ... }`), con los casteos de `base.ts` (`toStr`, `toInt`, `toBool`…).
- `undefined` significa "no definido": `toJSON()` lo omite y un PUT no lo toca. `null` es un valor.
- API: `fromJSON`, `fromList`, `assign`, `toJSON`, `pkValues`, `pkOnly`, más las acciones JSON: `insert`, `insertIgnore`, `update`, `delete`, `get`, `replace`.
- Nombres reservados (no pueden ser columnas): `f`, `assign`, `toJSON`, `pkValues`, `pkOnly`, `insert`, `insertIgnore`, `update`, `delete`, `get`, `replace`.

## Zod generado

`zodOf(Producto)` o `ProductoEntity.zod` devuelven:

| schema | uso |
|---|---|
| `row` | lectura, formularios y validación del resultado de las acciones parciales (todo opcional) |
| `insert` | POST: requeridos = no nullable, sin default y no autoincrement |
| `update` | PUT: pk requeridas, el resto opcional |
| `pk` | GET y DELETE |
| `molde` | molde de `Obj.insert`: `null` → null si la columna admite null; si no, se quita |

Los mensajes de error salen en español (`Falta el campo requerido "x"`, `"x" no puede ser nulo`, `"x" debe ser uno de: …`, `"x" supera N caracteres`). `ZQuerySpec`, `ZInclude`, `ZConsulta`, `ZJson`, `ZAccionObj` y `ZRefObj` se exportan junto a los tipos. `z` se reexporta para que la app use la misma instancia.

## Descripciones documentales (`description`)

Todo lo que se define en JSON puede llevar `description` (md o html): el schema (la tabla), cada columna, cada relación, la entidad, cada endpoint, cada ruta del plugin y el plugin. Los grupos son etiquetas: la entidad declara `groups: ["apuntes"]` y el plugin define `groups: { apuntes: { name, description, palette?, parent? } }`.

| dónde | para qué sirve |
| --- | --- |
| seed | el motor guarda la descripción si admite comentarios: PostgreSQL (y PGlite) en tabla y columnas, MySQL en la tabla. El md o el html se reduce a texto plano de una línea. SQLite, D1 y SQL Server no guardan comentarios. |
| doc servida | la de la tabla abre la sección de columnas y la de cada columna va en su fila. |
| diagramas | viajan en el payload (`description` en entidades, atributos, grupos, rutas y tablas): el tooltip y, en pantallas táctiles, el modal de pulsación larga las muestran. |

```ts
schema: {
  description: "Una **nota** por fila.",
  columns: { texto: { type: "string", length: 200, description: "El contenido de la nota." } },
}
```
