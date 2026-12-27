---
title: Entidades y rutas REST
Estado: vigente
Autor: 
tags: [objetos, rutas, rest, registro]
aliases: [Entidades-y-rutas, entidades-y-rutas]
---

# Entidades y rutas REST

```ts
export const ProductoEntity = defineEntity({
  pojo: Producto,                   // clase; o `schema: ProductoSchema` y el POJO se genera (pojos indirectos: ctrl.pojo())
  singular: "producto",
  plural: "productos",
  name: "producto",                 // opcional (default singular): nombre para `target` en relaciones
  table: "productos",               // opcional: default el plural (`permisos/s/roles` → `permisos_roles`), luego el singular
  singularSuffix: undefined,        // segmento extra tras el singular
  pluralSuffix: undefined,          // segmento extra tras el plural (lo declara el autor; el motor NUNCA lo añade solo)
  getInclude: { categoria: true },  // include por defecto de get()
  pageSize: 50, maxPageSize: 1000,
  hooks: { prePost(p) { if (p.precio! < 0) return "El precio no puede ser negativo"; } },
  endpoints: {
    ajustarStock: { method: "POST", scope: "one", returns: "pojo" },
    importar:     { method: "POST", scope: "many", returns: "list" },
  },
  cfg: { zod: ZProductosCfg },      // configuración de la entidad: habilita plural/cfg (si el server define la tabla de cfg)
  security: { public: ["list", "get", "doc"] },   // compartida con el client; el server puede sobreescribirla
  itemHooksOnLists,                 // constante false de banderas.ts: APAGA el pre singular por ítem en las listas (defecto: corre)
});
```

## El listado: lo marca cada columna

`list()` devuelve **las columnas que marcan `listar`**, en el **orden de declaración** de las columnas. La bandera vive en
la columna, no en una lista aparte de la entidad:

```ts
const ProductoSchema = defineSchema({
  columns: {
    iproducto: { type: "int", pk, autoincrement, listar },   // sale en list()
    nombre: { type: "string", length: 100, nullable: false, listar },
    precio: { type: "decimal", nullable: false },              // no sale
    fhcre: { type: "datetime", nullable: false, listar, orden: 3 },  // sale, pero al final de la lista
  },
});
```

- Si **ninguna** columna marca `listar`, se listan todas las persistidas.
- `orden` (número, desde 1) es la **posición en la lista**: las columnas que lo declaran ocupan ese lugar y las demás
  llenan los huecos que quedan, en su orden de declaración. Sólo se usa donde el orden de declaración no es el que se
  quiere.
- El `list()` del server aplana (`select` de esas columnas, sin relaciones ni calculadas).

## Antes y después

| | Antes | Después |
|---|---|---|
| Listado | `listColumns: ["iproducto", "nombre"]` en la entidad | `listar` en cada columna: `iproducto: { type: "int", pk, autoincrement, listar }` |
| Banderas | `pk: true, autoincrement: true` | `pk, autoincrement` (constantes `true` de `src/00-common/banderas.ts`) |
| Nulos | `nullable: true` (el defecto, escrito) | se omite (lo normal es que la columna acepte nulos); `nullable: false` sólo cuando hace falta |
| Orden de la lista | el del array `listColumns` | el de declaración de las columnas marcadas; `orden` mueve una columna de sitio |
| Tipos de fila | `type IntentoPago = { …; fhcre: string; fhact: string | null; … }` | `type IntentoPago = FilaFechas & { … }` (tipos base de `src/00-common/schemas.ts`) |

## Registro global

## El singular y el plural no pueden ser la misma ruta

El **singular** es el espacio de las acciones sobre **UNO** y el **plural** el de las acciones **en LOTE**. En las URLs
no hay verbos (`/list`, `/one` están prohibidos), así que si fueran la misma ruta, el `POST` de uno y el `POST` de un
lote chocarían. El motor **aborta**: la entidad dice que la ruta singular y plural no pueden ser iguales y el autor
declara el plural con el comodín **`/s`** (el único admitido): `plural: "crisis/s"` → el lote cuelga de `crisis/s` y el
uno de `crisis`. El motor **nunca** añade el `/s` por su cuenta (mínima verbosidad) y nunca corrige en silencio.

`defineEntity` registra la entidad en el **registro global** (`registry`, singleton) por su plural (la ruta plural completa: `productos`, `permisos/s/roles`, `crisis/s`). Dos entidades con el mismo plural es un error: el consumidor define otro plural. También registra el POJO por `name` (lo que resuelve `target: "nombre"` en las relaciones); dos entidades con el mismo `name` es un error.

```ts
registry.entity("productos")              // la Entity
registry.pojo("productos", { nombre: "A" }) // instancia del POJO (indirecta: nunca la clase)
registry.entities()                       // [{ key, entity }]
registry.has("productos")
```

Ahí mismo viven las **puertas de seguridad** (`registry.secure({ extract, protected, permissions })`) y la **sesión singleton** (`registry.session`).

## Tabla de rutas

`basePath` (router) / `baseUrl` (client) va delante. Las pks se codifican con `encodeURIComponent`.

| acción | método | ruta | parámetro |
|---|---|---|---|
| `get` | GET | `singular/pk1/pk2/...` (`?include=<json>`) | pojo (pks) |
| `post` | POST | `singular` | pojo en el body |
| `put` | PUT | `singular/pk1/pk2/...` | pojo en el body (parcial: lo `undefined` no se toca) |
| `delete` | DELETE | `singular/pk1/pk2/...` | pojo (pks) |
| `list` | GET | `plural` | — |
| `query` | GET | `plural?q=<QuerySpec en base64url>` | `QuerySpec` (la misma ruta de `list`: sin `q` es `list`) |
| `postList` | POST | `plural` | pojo[] |
| `putList` | PUT | `plural` | pojo[] |
| `deleteList` | DELETE | `plural` | pojo[] (pks) |
| endpoint `scope:"one"` | `def.method` | `singular/pks.../nombre` | pojo |
| endpoint `scope:"many"` | `def.method` | `plural/nombre` | pojo[] (GET: `?q=<base64url>`) |
| `getCfg` | GET | `plural/cfg` | → JSON de la entidad (con los defaults del molde) |
| `putCfg` | PUT | `plural/cfg` | JSON parcial (`Obj.update`) → JSON completo |
| `doc` | GET | `plural/doc` | → markdown (autogenerado + secciones) |
| `docView` | GET | `plural/doc?v=1` | → HTML (la misma doc en la vista iswc) |
| variante SSE | mismo método | ruta + `/sse` | igual a la acción |

- **`/cfg` y `/doc` existen SOLO en el plural**: los singulares no los tienen.
- **singular === plural**: el plural usa el sufijo `s` (`crisis/s`, `crisis/s?q=…`). Con `pluralSuffix`/`singularSuffix` se personaliza (`crisis/todas`, `crisis/una/x`).
  - **Límite de diseño:** una pk cuyo valor es literalmente `"s"` (`GET /crisis/s` → list, no get) colisiona con el plural por defecto. Para no chocar: o el plural usa otro sufijo (`pluralSuffix`), o la pk nunca vale `"s"` (p. ej. UUID).
- Una ruta puede tener varios segmentos (`singular: "pedido/linea"` → `pedido/linea/1/2`).
- Al resolver una ruta, el plural tiene prioridad sobre el singular.
- Segmentos reservados para endpoints: `sse`, `cfg`, `doc`. Un endpoint tampoco puede llamarse como una acción CRUD.
- **`query` no es una ruta aparte**: es `GET plural?q=`. Comparte el id `GET:/plural` con `list` para permisos, pero su seguridad (`public`/`protected`) se decide por la acción `query`.
- Respuestas: `post`/`postList` → 201; `null` en get/put/delete → 404; `/cfg` sin tabla de cfg en el server → 404; un `pre*` → 400 `{ error }`; sin sesión en ruta protegida → 401; permiso negado → 403; error interno → 500 (con el mensaje solo si `exposeErrors`).
- Un error `HttpError` puede llevar **datos** (`new HttpError(409, "…", { estado, paso })`): el Router los pone en el cuerpo de la respuesta, junto al `error` (así el cliente sabe el estado de ahora).

## Rutas irregulares

Los paths que no siguen REST (`IrregularPath`) se declaran en JSON. **Dentro de la entidad** (`paths`) cuelgan de su `plural` (default) o `singular`, y con `pks` llevan las pks (`usuario/{iusuario}/sufijo`; el handler las recibe en `input.pks`): `paths: { resumen: { method: "GET", path: "resumen" } }` → `productos/resumen`. En el server se implementan en `config.paths` (`this` = el controller) y en el client se llaman con `plugin.call("resumen", body?, pks?)` o con `fetch`. Los que no pertenecen a ninguna entidad (`irregularPaths` de un plugin, `routes` del router) van con su ruta completa.

`exposed: false` no publica ninguna ruta de la entidad; `administrable: false` publica solo lecturas (list, get, query, doc, getCfg). Ambos son explícitos en las entidades de los plugins.

## Los comodines de las rutas (`@ # $ %`)

Las rutas de un plugin JSON se escriben con **comodines** que el motor expande **dentro del plugin** (herméticos): es una
forma compacta de escribir el prefijo repetido y **no cambia la URL servida** (`$avisos/contador` sigue sirviendo
`notificaciones/avisos/contador`).

| Comodín | Cita a | Ejemplo | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural/avisos` | `notificaciones/avisos` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@usuarios#plural` | su `plural` resuelto |
| `$<clave>` | un PATH IRREGULAR del plugin (su clave en `irregularPaths` o `rootPaths`) | `$avisos` | su `path` resuelto |
| `%<clave>` | un ALIAS del plugin (la tabla `alias`, o el `alias:` de una ruta) | `%rol` | su valor resuelto |

```json
{
  "alias": { "rol": "@roles#plural/{irol}" },
  "irregularPaths": {
    "avisos": { "method": "GET", "path": "@plural/avisos" },
    "contadorAvisos": { "method": "GET", "path": "$avisos/contador" }
  }
}
```

- **Dónde se declara un alias**: en `irregularPaths`, en `rootPaths` y en las rutas de las entidades (`entities.<entidad>.paths` y `entities.<entidad>.endpoints`); el `alias:` va detrás de su `path`.
- **Cómo se llama**: sólo letras, números y `_`, empezando por letra; no puede ser un token reservado (`name`, `singular`, `plural`).
- **Una entidad se cita SIEMPRE con selector** (`@usuarios#plural`): `@usuarios` a secas es un error de carga, y un selector desconocido también.
- **Hermético**: un comodín sólo vale dentro de su plugin. Al interpretar un plugin sólo se ven los suyos, nunca los de otro.
- **El motor falla al cargar** (no en la primera llamada): si un comodín no existe, si una entidad se cita sin selector, si una clave se repite en un espacio (la clave de una entidad igual a un alias) o si hay un ciclo (`$a` → `$b` → `$a`).
- **Los comodines son OPCIONALES**: un `path` literal y extenso sigue siendo válido; sirven para compactar los mappings de los plugins de DER. Lo vigila el detector `alias-comodines` (`tests/arch/alias-comodines.test.ts`), que sólo mira los plugins de este repo.

La tabla `alias` del plugin (`alias: { rol: "@roles#plural/{irol}" }`) es lo mismo pero con sus parámetros: un alias por ruta y uno de la tabla no pueden llamarse igual. La resolución está en `src/02-controllers/fns/alias.ts` (el ámbito) y en `src/02-controllers/fns/comodines.ts` (la expansión).

## Endpoints especiales

La entidad declara el **contrato** (método, scope, retorno y `pre` compartido). El server da la implementación y el client la llama:

```ts
// server
new ServerController(ProductoEntity, { db, endpoints: {
  ajustarStock: {
    async handler(p, ctx) { const a = await this.get(p.pkOnly(), ctx); a!.stock! += p.stock!; return this.put(a!, ctx); },
    async sse(p, send) { send("ajustando"); /* ... */ send("listo"); },
  },
}});
// client
const r = await productos.call<Producto>("ajustarStock", { iproducto: 1, stock: 5 });
for await (const t of productos.stream("ajustarStock", { iproducto: 1, stock: 5 })) console.log(t);
```

`this` es el controller y `ctx` trae `request`, `exec` (transacción), `state`, `session`, `include` y `signal`.
