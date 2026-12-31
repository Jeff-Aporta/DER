---
title: Query: filtros, orden, paginación
Estado: vigente
Autor: 
tags: [objetos, query]
aliases: [Query, query]
---

# `query()`

```ts
await productos.query({
  select: ["iproducto", "nombre", "precio"],      // columnas (incluidas las calculadas); default: todas
  where: {
    precio: { gte: 10, lt: 100 },
    nombre: { contains: "cafe" },                 // ILIKE '%cafe%' con % y _ escapados
    icategoria: null,                             // IS NULL
    tipo: ["fisico", "digital"],                  // IN
    categoria: { bactivo: true },                 // filtro por relación → EXISTS (subconsulta correlacionada)
    total: { gt: 40 },                            // columna calculada
    $or: [{ stock: 0 }, { tipo: "digital" }],
    $not: { nombre: "Ebook" },
  },
  orderBy: ["-precio", "nombre"],                 // "-" = desc; también { field, dir }
  page: 1, pageSize: 20,                          // 1-based; default pageSize de la entidad, tope maxPageSize
  include: { categoria: true, lineas: { producto: true } },
});
```

- **Siempre retorna un arreglo** de POJOs.
- Sin `orderBy` se ordena por las pk, así la paginación es estable.
- Operadores: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `nin`, `between`, `like`, `ilike`, `contains`, `startsWith`, `endsWith` (sin distinguir mayúsculas y con comodines escapados) e `isNull`. Los valores se castean con el tipo de la columna.
- `in: []` → ningún resultado. `nin: []` → no filtra.

## Filtros y orden declarados (el contrato de los listados)

Además del `where` libre, cualquier listado acepta **filtros y orden declarados**: cada columna dice en su definición si
se filtra (`filtra`, con qué control) y si se ordena (`ordena`). El cliente manda `filtros` y `orden`; el servidor los
traduce a la consulta (con parámetros) y rechaza lo que no está declarado.

```ts
await productos.query({
  filtros: [
    { columna: "nombre", operador: "contains", valor: "cafe" },
    { columna: "categoria", operador: "eq", valor: "Bebidas" },
    { columna: "precio", operador: "between", valor: [10, 100] },
    { columna: "activo", operador: "eq", valor: true },
    { columna: "fecha", operador: "gte", valor: "2024-01-01", activo: false },  // inactivo: no filtra
  ],
  orden: [{ columna: "precio", dir: "desc" }],
});
```

- **Controles** (`filtra`): `select` (un valor de una lista), `texto` (búsqueda parcial), `rango` (entre dos números),
  `fecha` (entre dos fechas) y `si-no` (verdadero o falso).
- **Operadores**: `select` → `eq` `ne` `in`; `texto` → `eq` `ne` `contains` `startsWith`; `rango` y `fecha` → `eq` `ne`
  `gt` `gte` `lt` `lte` `between`; `si-no` → `eq` `ne`.
- `activo: false` = el filtro no se aplica (la pantalla lo manda apagado cuando el usuario lo limpia).
- **Lo que no está declarado se rechaza con 400**: una columna que no declara `filtra` (o `ordena`), un operador que su
  control no admite o una columna que no existe.
- El valor viaja como **parámetro** de la consulta: un texto con comillas o con SQL dentro se trata como texto.
- La **declaración viaja en el manifiesto** (el `filtra`/`ordena` de cada columna del `schema` de la entidad): la pantalla
  se arma sola con los controles que declara la definición.
- Sin filtros ni orden, la consulta es la de siempre.

## Include (JData de relaciones)

Es una consulta al estilo `Obj`: `true` incluye el detalle, un objeto incluye además sus detalles anidados, y `"*": true` incluye todas las relaciones de ese nivel. El SQL lo arma el controller con una sola consulta, usando subconsultas JSON correlacionadas por motor:

- 1:1 (`kind: "one"`) → objeto o `null`.
- 1:N (`kind: "many"`) → arreglo (vacío si no hay).

`get()` acepta `ctx.include` (y por HTTP `?include=<json>`). Si no se pasa, usa `getInclude` de la entidad.

## Por HTTP: `GET plural?q=<base64url>`

No hay `POST /query`. La consulta viaja en la URL, así se puede pegar en la barra del navegador, guardar como marcador o compartir:

```
GET /api/productos?q=eyJ3aGVyZSI6eyJwcmVjaW8iOnsiZ3QiOjF9fX0
```

- `q` es el `QuerySpec` en JSON codificado en **base64url** (`encodeQuery(spec)` lo produce; `decodeQuery(q)` lo lee). Por comodidad también se acepta el JSON plano URL-encoded (`?q=%7B%22where%22…%7D`).
- Sin `q`, la misma ruta es `list`. Un `q` que no es JSON → 400 `{ error: "q: debe ser JSON en base64url" }`.
- Si la acción `query` es pública, el navegador muestra el resultado; si exige sesión o permisos, muestra el JSON del motivo (`401 { error: "Requiere autenticación: GET:/productos" }`, `403 { error: "Sin permiso: …" }`).
- `?include=` usa la misma codificación.
- El `ClientController` hace esto solo: `productos.query(spec)` → `GET plural?q=`.
- Funciona igual en Deno, Azure Functions y Cloudflare Workers: es la misma función/ruta de `list`.

## `list()` frente a `query()`

`list()` trae toda la colección, aplanada, con las columnas que marcan `listar` (y sin relaciones ni filtros, para combos y catálogos). `query()` es la herramienta completa.
