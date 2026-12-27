---
title: Controllers
Estado: vigente
Autor: 
tags: [controllers]
aliases: [Controllers, controllers]
---

# Controllers

## API común (client y server)

```ts
pojo(content?)             → P      (instancia del POJO de la entidad; pojos(list) → P[])
get(pojo, ctx?)            → P | null          post(pojo, ctx?)        → P
put(pojo, ctx?)            → P | null          delete(pojo, ctx?)      → P | null
list(ctx?)                 → P[]   (aplanado, las columnas con `listar`, sin relaciones)
query(spec, ctx?)          → P[]   (siempre arreglo; ver query.md)
postList / putList / deleteList(pojos, ctx?)  → P[]   (en el server, en una transacción)
call(endpoint, arg, ctx?)  → resultado del endpoint especial
stream(acción|endpoint, arg?, ctx?) → AsyncIterable<string>   (SSE)
getCfg(ctx?)               → JSON              putCfg(parcial, ctx?)       → JSON   (config de la entidad, plural/cfg)
doc(ctx?)                  → string (md autogenerado + secciones `doc`; ver doc-endpoint.md)
verify(acción, arg, ctx)   → string | null     (ejecuta las verificaciones sin la acción)
permissions(acción, ctx?)  → AuthDecision      (puerta `permissions()` del registro con la sesión del ctx o la singleton)
assertPermission(acción)   → valor del permiso o lanza HttpError(403)
```

Siempre reciben **pojos**: se aceptan objetos planos, pero se convierten al POJO de la entidad antes de verificar. Los pojos se crean de forma indirecta (`ctrl.pojo(...)`, `registry.pojo(plural, ...)`): no hace falta conocer la clase.

## Flujo de una acción

[![Flujo de una acción](../999-Adjuntos/010-Diagramas/flujo-accion.svg)](../999-Adjuntos/010-Diagramas/flujo-accion.svg)

### Verificación (`pre*`)

Retornar **truthy = mensaje de error** (`return "falta precio"`) y falsy = OK. `true` → "Datos inválidos". Se puede retornar una promesa. El primer error corta y lanza `ValidationError` (HTTP 400). Orden:

1. **Reglas automáticas del schema:** pk presentes; requeridos presentes en `post`; luego el Zod de la acción (`insert`, `update`, `pk`): tipos, enums, longitud, no nulos. `query` se valida con `ZQuerySpec` y además se verifica que los campos y las relaciones existan.
2. **`preConfirm` (regla general)**: entidad y luego controller. Corre en TODAS las acciones (CRUD, list, query, listas, endpoints, `/cfg` y sus `/sse`), antes del pre* específico.
3. **Hooks específicos de la entidad** (compartidos: corren en el client antes del fetch y otra vez en el server).
4. **Hooks específicos del controller** (propios de cada lado; p. ej. el server verifica una FK en la BD).

### `preConfirm`: una regla para todas las acciones

Recibe una entrada tipada como unión discriminada por `action` (`ConfirmInput<P>`): al preguntar por `input.action`, TS sabe la forma exacta de `input.arg`.

```ts
hooks: {
  preConfirm(input, ctx) {
    if (!ctx.session) return "Sesión requerida";                          // aplica a todo
    if (input.action === "post" && input.arg.nombre === "x") return "Nombre inválido"; // arg: Producto
    if (input.action === "putCfg" && "secreto" in input.cambios) return "No editable";
    if (input.action === "endpoint" && input.name === "importar") { /* ... */ }
  },
}
```

Hooks disponibles: `preGet`, `prePost`, `prePut`, `preDelete`, `preList(ctx)`, `preQuery(spec)`, `prePostList(list)`, `prePutList(list)`, `preDeleteList(list)`, `preGetCfg(ctx)`, `prePutCfg(parcial, ctx)`, más `pre` en cada endpoint. En las listas se ejecuta también el pre singular por ítem, con el mensaje prefijado `[i] `.

Efectos posteriores (no verifican: corren DESPUÉS de escribir, con la fila guardada o borrada): `afterPost(saved)`, `afterPut(saved)`, `afterDelete(deleted)`, `afterPostList(list)`, `afterPutList(list)`, `afterDeleteList(list)`. Sirven para indexar, notificar o auditar; no corren si `put`/`delete` no encontraron la fila, y si lanzan el error sube al llamador (la escritura ya quedó hecha).

### Overrides

```ts
actions: {
  async delete(p, ctx, next) {          // this = controller
    if (await tieneMovimientos(p)) throw new ValidationError("Tiene movimientos");
    return next(p);                      // la implementación por defecto
  },
}
```

### Sesión y permisos desde el controller

`ctx.session` es la sesión del request (la pone el Router con `extract()`); fuera de un request (cliente, scripts) se usa `registry.session`, el singleton. `permissions(accion, ctx?, { method })` consulta la puerta `permissions()` del registro con esa sesión, el id de la acción y el nombre de la entidad; sin puerta, permitido.

## ClientController

```ts
new ClientController(ProductoEntity, {
  baseUrl: "https://api.x.com/api",
  fetch,                                       // opcional (tests, interceptores)
  headers: async () => ({ authorization: `Bearer ${token}` }),
  hooks: { /* pre* solo del front */ },
  actions: { /* overrides de fetch */ },
});
```

400 → `ValidationError`, otros ≥ 400 → `HttpError`, 404 en get/put/delete → `null` (en `/cfg` → `NotFoundError`: el server no la expone). `request()` es la utilidad de bajo nivel para fetch personalizados (la misma `clientRequest` que usan los plugins).

## ServerController

```ts
new ServerController(ProductoEntity, {
  db,                               // Database (de server/sqlite, pg, pglite, mysql o mssql)
  table: "productos",               // opcional: default la de la entidad (plural)
  identifierCase: "lower",          // "preserve" | "lower" | "upper" para tabla y columnas (default: el del db)
  columnNames: { nombre: "nom_prod" },
  computed: { total: "{precio} * {stock}" },  // SQL a mano solo para columnas virtuales
  relations: { categoria: { controller: () => otroCtrl } }, // opcional
  defaultOrder: "-creado",
  hooks, actions, sse, endpoints,
  security: { public: ["list"] },   // opcional: sobreescribe la de la entidad
  cfg: { table: "productos_cfg", columns: { pk: "id", json: "jcfg", fecha: "fhultact" } }, // opcional: sobreescribe la de la base (ver sse-y-cfg.md)
});
```

- **Relaciones:** las resuelve el controller registrado para el POJO destino (`db.controllerFor(pojo | plural)`). Cada controller se registra en su `db` al construirse.
- **Columnas calculadas:** un string con `{campo}` se convierte en la referencia correcta según el motor, el alias y el caso. También aceptan `{ pg, sqlite, mysql, mssql }` por motor o una función `({ col, alias, engine }) => sql`.
- **Transacciones:** las listas abren una transacción. Para compartir una entre controllers: `db.transaction(async (tx) => { await a.post(x, tx); await b.postList(ys, tx); })`.
- **Escrituras según el motor:** `returning` (PG, SQLite), `output inserted/deleted` (MSSQL) o insertar/actualizar y releer por pk (MySQL). El resultado es idéntico.
- **Utilidades públicas** para acciones a medida: `buildSelect`, `buildWhere`, `pkWhere`, `col`, `dbCol`, `fieldExpr`, `toDb`, `rows`, `select`, `selectOne`, `insertOne`, `updateOne`, `updateOneWhere`, `deleteOne`, `insertDeep`, `updateDeep`, `deleteDeep`, `inTransaction`, `loadCfg`, `saveCfg`, `cfgTable`, `hasCfg`, `hasStream`, `seed`, `seedTable`, `syncSchema`, `nextSequence`. Lo demás es `#` privado.

## La salida se valida

El controller contrasta la fila que armó el SQL con el Zod derivado de SUS columnas y SUS relaciones (`zodSalida`): una clave por columna y una por relación (1:1 → objeto, 1:n → lista). Lo que no está en el schema es un fallo y una columna que no admite nulos no puede llegar nula.

- **Los tipos salen correctos desde SQL**: booleanos (`0`/`1` → `false`/`true`), números, fechas ISO (`2026-01-02T03:04:05.000Z`) y las listas vacías como `[]` (nunca `null`).
- **El modo decide qué pasa**: `estricto` (pruebas y desarrollo) falla con `SalidaInvalidaError` (HTTP 500) nombrando el campo (`lineas[2].precio`); `aviso` (producción) registra el campo y la fila —sin su contenido— y la respuesta sigue; `off` no valida.
- **Por defecto**: `aviso` si `DENO_ENV` (o `NODE_ENV`) es `production`, `estricto` en cualquier otro caso. `DER_VALIDAR_SALIDA=estricto|aviso|off` lo fija a mano.
- **Se declara por controller**: `validarSalida` (el modo) y `onSalidaInvalida` (el aviso: `entidad`, `campo`, `ruta`, `mensaje` y `fila`, nunca el contenido de la fila).

```ts
new ServerController(ProductoEntity, {
  db,
  validarSalida: "aviso",
  onSalidaInvalida: (aviso) => colaDeErrores.reportar(aviso),
});
```

**Una consulta con relaciones hace UNA lectura SQL**: las relaciones 1:1 y 1:n se arman con subconsultas correlacionadas (`jsonOne`/`jsonMany`), así que no hay una consulta por fila. Las relaciones de OTRA base se anexan después, en un `IN` en lote (una consulta por relación, no por fila).

**El coste**: 1000 filas con tres relaciones (1:1 + 1:n + 1:n) en SQLite en memoria → 67 ms con la validación y 26 ms sin ella (el Zod, ~0,04 ms por fila). Se mide con `deno task medir:salida`.

## Router

Los detalles anidados en lectura y escritura se declaran con `getPropagation` / `setPropagation`, y la seguridad por endpoint con `security`, sobre las puertas del registro y los plugins JSON.

El Router arma la **tabla de rutas** (una por acción, con id `METHOD:/ruta`) que registran los hosts (Deno/Bun/Node, Azure Functions, Cloudflare Workers), con `expose`, rutas irregulares (`routes`), `guard` y `cors`.

```ts
const router = createRouter([productos, categorias], {
  basePath: "/api",
  context: async (req) => ({ state: { tenant: await tenantDe(req) } }),
  plugins: [auth, permisos],                 // createServer(...)
  exposeErrors: false,
});
Deno.serve(router.fetch);                    // o: (await router.handle(req)) ?? next()
```
