---
title: "Skill: objetos (schemas, POJOs, registro, secuencias, query)"
tags: [der, skills]
aliases: [objetos]
---

# Skill: objetos (schemas, POJOs, registro, secuencias, query)

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/020-Objetos/`

## Banderas: constantes `true`, no `true` a mano

Las propiedades booleanas que se activan se importan como constantes `true` de `src/00-common/banderas.ts` y se usan
con la **propiedad abreviada** del objeto (sin función helper, sin repetir el `true`):

```ts
import { autoincrement, listar, pk, unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";

const ProductoSchema = defineSchema({
  columns: {
    iproducto: { type: "int", pk, autoincrement, listar },
    nombre: { type: "string", length: 100, nonNullable, listar },
    codigo: { type: "string", length: 40, unique, listar },
  },
});
```

- **Las columnas son NULAS por defecto**: la que tiene que estar siempre se marca con `nonNullable` (la bandera `true`
  de `src/00-common/banderas.ts`); `nullable: false` queda sólo para el motor (nunca se escribe a mano). El detector
  `nullable` (agents/scripts/auditoria/) avisa si aparece.
- Banderas: `pk`, `unique`, `autoincrement`, `b36`, `virtual`, `sequence`, `listar`, `ordena` (la columna se puede ordenar en los listados), `exposed`, `administrable`, `security`, `pks`, `nonNullable` (la columna es OBLIGATORIA: las columnas son nulas por defecto), `cors`, `exposeErrors`, `mayus`, `sse`. Las que apagan (constantes `false`, su defecto es `true`): `autoIndexes`, `itemHooksOnLists` (`{ autoIndexes }` = sin índices automáticos).
- **Lo que vale `false` no se escribe** si el defecto del sistema es `false` (lo que no está, no está). Sólo se escribe
  `false` cuando el defecto es `true`: `autoIndexes` e `itemHooksOnLists` (los apagados). Las columnas son NULAS por
  defecto: la obligatoria se marca con `nonNullable` (la bandera `true`); `nullable: false` ya no se escribe.
- `default: true` NO es una bandera: es el valor por defecto de la columna.

## Definir una entidad (lo único que comparten client y server)

```ts
import { administrable, autoincrement, exposed, listar, pk, unique, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";

const ProductoSchema = defineSchema({
  columns: {
    iproducto: { type: "int", pk, autoincrement, listar },
    nombre: { type: "string", length: 100, nonNullable, listar },
    precio: { type: "decimal", nonNullable },
    tipo: { type: "string", enum: ["fisico", "digital"], default: "fisico" },
    codigo: { type: "string", sequence: { base: 36 } },                 // "1".."z","10"… quemado en base 36
    jconfig: { type: "json", zod: ZProductoCfg },                        // json con molde: push parcial
    total: { type: "float", virtual },                                   // la calcula el server (computed)
  },
  relations: { categoria: { kind: "one", target: "categoria", on: { icategoria: "icategoria" } } },
});
export const ProductoEntity = defineEntity({
  schema: ProductoSchema,            // o `pojo: Producto` si quieres una clase propia
  singular: "producto", plural: "productos",   // tabla por defecto: "productos" (se infiere del plural)
  getInclude: { categoria: true },
  hooks: { prePost: (p) => p.precio! < 0 && "El precio no puede ser negativo" },
  endpoints: { ajustarStock: { method: "POST", scope: "one", returns: "pojo" } },
  paths: { resumen: { method: "GET", path: "resumen" } },               // irregular de la entidad: productos/resumen
  security: { public: ["list", "get", "doc"] },
  exposed, administrable,                                           // se publica por API y admite escrituras
});
```

- `exposed` y `administrable` tienen el defecto en `true`: para ocultarla o dejarla en solo lectura se escribe el
  `false` (`exposed: false`, `administrable: false`); el `true` no hace falta escribirlo, pero sí se puede dejar
  explícito con la bandera.
- Tipos: `string text int bigint float decimal bool date datetime time json uuid`. Pks compuestas: varias `pk` (o `primaryKey`).
- Fechas: `datetime` SOLO ISO 8601 (`2024-02-29T10:00:00Z`, con offset, o sin zona = UTC); se transporta y guarda en UTC con `Z` (`toIso`). `date` es `YYYY-MM-DD`, `time` es `HH:MM:SS`. Nunca formatos locales.
- Query por HTTP: `GET plural?q=<encodeQuery(spec)>` (base64url; sin `q` es `list`). No existe `POST plural/query`.
- Secuencias: `sequence` (shorthand) o `sequence: { name, start, increment, scope, pattern, base (2..36), as }`. Base > 10 exige columna de texto. Con `scope` es un consecutivo por grupo.
- **Pk en base 36 (`b36`)**: es el DEFECTO para los ids que viajan por una URL (rutas con `:id`, enlaces, QR, cuturl,
  compartir, deep links): la columna es de TEXTO y el MOTOR genera el id (un contador por entidad) como `n.toString(36)`
  (`"1"`, `"2"`… `"9"`, `"a"`… `"z"`, `"10"`…). El cliente no manda el id. El orden y los filtros de rango usan la
  SECUENCIA numérica (el texto base 36 no ordena). Sólo puede marcar la pk, de una columna, y es incompatible con
  `autoincrement` y con `sequence`:
  ```ts
  import { b36, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";

  const DocumentoSchema = defineSchema({
    columns: {
      iddoc: { type: "string", pk, b36, length: 40, listar },   // el id lo pone el motor
      nombre: { type: "string", length: 60, nonNullable, listar },
    },
  });
  ```
  Las FKs que apuntan a una pk `b36` son de texto. Si la tabla ya tenía la pk numérica, la migración
  (`migrarPkAB36`) pasa `n` a `n.toString(36)` (sin pérdida), migra las FKs y la secuencia continúa desde el máximo.
- Nunca dos entidades con el mismo plural ni el mismo `name` (error al definir).

### Las relaciones se declaran, no se arman a mano

- Si una tabla guarda la llave de otra, las dos lo dicen: `one` en la que tiene la llave y `many` en la otra.
- Muchos a muchos: una entidad intermedia con sus dos `one`; cada extremo llega a ella con un `many`.
- Se lee con la relación en la consulta. Ni cruces en SQL, ni una consulta por fila, ni listas de llaves metidas en un texto.

```ts
// pedido: { ipedido, icliente }            cliente: { icliente }
relations: { cliente: { kind: "one",  target: "cliente", on: { icliente: "icliente" } } }   // en pedido
relations: { pedidos: { kind: "many", target: "pedido",  on: { icliente: "icliente" } } }   // en cliente
```

## Tipos base de las filas

Lo que se repite en los tipos de fila se hereda de los tipos base de `src/00-common/schemas.ts` (una línea por tipo):

```ts
import type { FilaEmpresa, FilaEvento, FilaFechas } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

export type IntentoPago = FilaFechas & { ipago: string; iapp: string; monto: number };
export type EventoPago = FilaEvento<EstadoPago> & { iapp: string; ipago: string };
export type Contexto = FilaEmpresa & { rol?: string | undefined };
```

| Tipo base | Qué aporta |
|---|---|
| `FilaId` | `id` |
| `FilaCreada` | `fhcre` |
| `FilaFechas` | `fhcre` + `fhact` |
| `FilaEmpresa` | `iempresa` |
| `FilaAutor` | `iusuario` |
| `FilaOrigen` | `origin` + `idorigin` |
| `FilaEvento<S>` | `id`, `clase`, `estadoAnterior`, `estado`, `datos`, `fhcre` |


## Los tipos base de los contratos

Lo que se repite en las FORMAS (no en las filas) se hereda de los tipos base de `src/00-common/schemas.ts`:

| Tipo base | Qué aporta |
|---|---|
| `ConNombre` | `nombre` |
| `ConNombreEn` | `name` (el contrato del protocolo MCP) |
| `ConUri` | `uri` |
| `ConTitulo` | `title` + `description` |
| `ConTituloEs` | `titulo` + `descripcion` (las declaraciones del consumidor) |
| `ConMime` | `mimeType` |
| `ConMimeArchivo` | `mime` (el fichero y su tipo) |
| `RefDespacio` | `tdespacio` + `iref` (la entidad referenciada) |
| `AppConfig<T>` | `iapp` + `config` (la configuración de una app) |

```ts
export type Calificacion = RefDespacio & { iusuario: string; valor: ValorCalificacion };
export type McpRecurso = ConNombreEn & ConUri & ConTitulo & ConMime;
```

El JSON Schema que publica el API usa una sola constante (`JSON_SCHEMA_DRAFT`) y el helper `esquemaObjeto(props, requeridos)`
de `src/00-common/schemas.ts`: el `$schema` no se escribe a mano en ninguna parte.

## El listado: la bandera `listar` de cada columna

`list()` devuelve **las columnas que marcan `listar`**, en el **orden de declaración** de las columnas. No hay lista aparte
en la entidad: la bandera vive en la columna.

- Si **ninguna** columna marca `listar`, se listan todas las persistidas (lo de siempre).
- Para mover una columna de sitio se le da `orden` (su posición en la lista, contada desde 1): las columnas con `orden`
  ocupan ese lugar y las demás llenan los huecos que quedan, en su orden de declaración.

```ts
columns: {
  ipago: { type: "string", pk, length: 40, listar },
  iapp: { type: "string", length: 40, nonNullable, listar },
  fhcre: { type: "datetime", nonNullable, listar, orden: 15 },   // esta va al final de la lista
}
```

## Filtros y orden declarados (el contrato de los listados)

Cada columna declara **si se filtra y con qué control** (`filtra`) y **si se ordena** (`ordena`). Con eso, cualquier
listado acepta filtros y orden declarados y el servidor los aplica en la consulta (con parámetros):

```ts
import { nonNullable, ordena, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";

columns: {
  id: { type: "int", pk },
  nombre: { type: "string", length: 100, nonNullable, filtra: "texto", ordena },
  categoria: { type: "string", length: 40, filtra: "select", ordena },
  precio: { type: "int", filtra: "rango", ordena },
  fecha: { type: "date", filtra: "fecha" },
  activo: { type: "bool", filtra: "si-no", ordena },
}
```

- Controles: `select` (un valor de una lista), `texto` (búsqueda parcial), `rango` (entre dos números), `fecha` (entre
  dos fechas) y `si-no` (verdadero o falso). Operadores: `select` → `eq ne in`; `texto` → `eq ne contains startsWith`;
  `rango`/`fecha` → `eq ne gt gte lt lte between`; `si-no` → `eq ne`.
- El cliente manda `filtros: [{ columna, operador, valor, activo }]` y `orden: [{ columna, dir }]`; `activo: false` = el
  filtro no se aplica. El servidor los traduce a la consulta y **rechaza con 400** una columna que no declara `filtra`
  (o `ordena`) y un operador que su control no admite.
- La declaración viaja en el **manifiesto** (el `filtra`/`ordena` de cada columna del `schema` de la entidad): la
  pantalla se arma sola con los controles que declara la definición.
- Sin filtros ni orden, la consulta es la de siempre.

## POJOs: siempre indirectos

```ts
const p = productos.pojo({ nombre: "Café", precio: "3.5" });   // castea: precio → 3.5
registry.pojo("productos", { iproducto: 1 });                   // desde cualquier lado, por el plural
p.insert({ jconfig: { ui: { color: "rojo" } } });               // push parcial validado por el molde
p.toJSON(); p.pkValues(); p.pkOnly();
```

## Registro global

```ts
registry.entity("productos")      // Entity (lanza si no existe)
registry.entities()               // [{ key, entity }]
registry.secure({ extract, protected, permissions })   // puertas (ver plugins.md)
registry.session                  // sesión singleton (la deja el login del cliente)
```

## Query

```ts
await productos.query({
  select: ["iproducto", "nombre"],
  where: { precio: { gte: 10 }, nombre: { contains: "cafe" }, categoria: { nombre: "Bebidas" }, $or: [{ stock: 0 }, { tipo: "digital" }] },
  orderBy: ["-precio", "nombre"], page: 1, pageSize: 20,
  include: { categoria: true },
});
```

Operadores: `eq ne gt gte lt lte in nin between like ilike contains startsWith endsWith isNull`; `null` = IS NULL; arreglo = IN; relación = EXISTS; `$and $or $not`.

## Zod generado

`zodOf(Producto)` o `entity.zod` → `row`, `insert`, `update`, `pk`, `molde`: úsalos en formularios y validaciones del front.

## Diagramas para is-webcomponents

`erDiagramPayload(entities)` / `classDiagramPayload(entities)` devuelven exactamente el `ErSpec` / `ClassSpec` del kit (tipos por CDN): se incrustan tal cual en `<iswc-er-diagram>` / `<iswc-class-diagram>`.

## Descripciones (`description`, md o html)

Ponle `description` a todo lo que defines: schema (tabla), columnas, relaciones, entidad, endpoints, rutas del plugin y plugin. Los grupos de los diagramas son etiquetas: la entidad declara `groups: ["x"]` y el plugin define `groups: { x: { name, description } }`. El seed las vuelve comentarios del motor si lo admite (PostgreSQL en tabla y columnas, MySQL en la tabla); la doc y los diagramas (tooltip y modal táctil) las muestran siempre. Guía: `docs/020-Objetos/010-Schemas-y-POJOs.md`.

## Utilidades comunes: `src/00-common/utiles.ts`

Se escriben una vez y las usan el núcleo, los plugins y las apps. Una copia dentro de `src/` hace fallar `tests/objects/utiles.test.ts`.

| Función | Qué hace |
|---|---|
| `sameSignature(a, b)` | compara firmas, claves o códigos en tiempo constante |
| `objectOf(v)` | el objeto JSON, o `{}` si no lo es |
| `cleanQuery(q)` | quita las claves vacías de una query y pasa el resto a texto |
| `cosine(a, b)` | coseno de dos vectores; 0 si falta uno o no miden lo mismo |

```ts
import { cleanQuery, sameSignature } from "@Jeff-Aporta/DER/src/00-common/utiles.ts";
```
