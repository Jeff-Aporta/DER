---
title: MegaRetail Global S.A. — laboratorio DER
tags: [der, labs]
aliases: [README, readme]
---

# MegaRetail Global S.A. — laboratorio DER

Primer laboratorio de DER: una app completa (API + front) para una cadena de sedes, construida **consumiendo DER
únicamente por CDN** (jsDelivr fijado a un SHA) y el kit de web components `iswc` también por CDN. Hermético: no hay
rutas locales hacia `src/` de DER ni hacia el kit; se puede copiar la carpeta a cualquier sitio y funciona igual.

```
agents/labs/megaretail/
├── api/         Deno + DER server + SQLite (node:sqlite) · dueño del DER del lab (src/domain/) · flujos · reportes ·
│                sirve el front en /app · sirve los controllers de cliente (public-controllers.gen.json)
└── front/       web components mr-* (estándar iswc-foundation) · todo generado desde JSON · consume los controllers
                 que sirve el API por HTTP (sin vendor de DER)
```

## Levantar

Requisitos: Deno 2.x (probado con 2.9). Nada que instalar: DER, zod, kysely y el kit llegan por CDN/npm al primer arranque.

```bash
cd agents/labs/megaretail/front && deno task build     # dist/ del front (sass + deno bundle). Ya viene construido en el repo.
cd ../api && deno task dev                      # http://localhost:8787/app  (front)  ·  http://localhost:8787/api (REST)
```

- `deno task dev` crea `megaretail.db` (SQLite) con tablas, permisos, usuarios y datos de muestra la primera vez.
  `DB=:memory: deno task dev` para una base efímera; `PORT=9000` cambia el puerto.
- `deno task controllers:build` (en `api/`) regenera `public-controllers.gen.json` (el manifiesto y los módulos que el
  front consume); `deno task front` (en `api/`) reconstruye el front; `deno task dev` (en `front/`) lo reconstruye al guardar.
- `deno task gate` (en `front/`) = `check` + `test` + `vendor:detect`: el detector de DER pineado falla si vuelve el
  vendor de DER o un import directo de `@Jeff-Aporta/DER`.
- Documentación del API generada por DER: `http://localhost:8787/api/doc?v=1`.

## Probar

| Dónde | Comando | Qué cubre |
|---|---|---|
| `api/` | `deno task check` · `deno task test` | flujos transaccionales (compra, venta con rollback, transferencia, anulación, ajuste de precios, limpieza), reportes, seguridad por rol y el servido del front, todo con SQLite en memoria |
| `front/` | `deno task gate` (`check` + `test` + `vendor:detect`) | generador de formularios (schema → controles, JSON de UI con `Obj.insert`, valores y Zod), columnas del grid, indicadores, coherencia de los JSON de UI con el DER |

Prueba manual end to end (con `deno task dev` arriba): abrir `http://localhost:8787/app`, elegir usuario en la barra,
**Catálogo → Productos → Nuevo** (formulario generado, modal de categoría), **Operaciones → Registrar venta** (carrito;
pide una cantidad absurda y verás el 400 de stock sin que quede nada escrito), **Reportes → Cubo**.

## El DER (`api/src/domain/domain.ts`)

Once entidades definidas una sola vez con `defineSchema`/`defineEntity`: `sede`, `proveedor`, `categoria`, `producto`,
`producto_proveedor` (N:M con `costo_compra`), `inventario_sede`, `vendedor`, `cliente`, `venta`, `detalle_venta` y
`movimiento_inventario`. Relaciones `one`/`many`, enums (`estado`, `tipo_movimiento`), autoincrement en todas las pks,
secuencia con patrón en `venta.consecutivo` (`VTA-000001`), columna calculada `inventario.critico`
(`stock_actual < stock_minimo`) y `security: true` en todas (sesión + permisos). `venta`, `detalle_venta` y
`movimiento_inventario` son `administrable: false`: sólo se escriben por los flujos.

Los flujos y reportes son **`paths` de las entidades** (JSON transversal con su Zod); el server pone el handler y el front
los llama con el `call()` del módulo del dominio que sirve el API (`GET /api/public-controllers`):

| Path | Ruta | Qué hace |
|---|---|---|
| `compra` | `POST /api/inventarios/compra` | Entrada en movimientos + suma en inventario (crea la fila con stock 0) |
| `registrar` | `POST /api/ventas/registrar` | Cabecera + validación de stock por ítem + detalles + descuento + Salidas; **rollback total** si falta stock |
| `transferencia` | `POST /api/inventarios/transferencia` | Resta en origen, suma en destino, dos movimientos; atómico |
| `anular` | `POST /api/venta/{id_venta}/anular` | Estado `Anulada`, reintegro de stock y movimientos inversos |
| `ajustePrecios` | `POST /api/productos/ajuste-precios` | +5 % (configurable) en Tecnología cuando el proveedor principal subió su costo |
| `limpieza` | `POST /api/productos/limpieza` | Borra productos sin ventas ni movimientos en 2 años con sus dependientes (`dryRun` opcional) |
| `ranking` | `GET /api/vendedores/ranking` | Top 3 por sede del último trimestre con % del total de la sede |
| `alertas` | `GET /api/inventarios/alertas` | Stock crítico (columna calculada) con el proveedor de menor costo |
| `fieles` | `GET /api/clientes/fieles` | Top 10 clientes: gasto, compras, ticket promedio, sede frecuente |
| `cubo` | `GET /api/ventas/cubo` | Sede × categoría con subtotales y gran total (ROLLUP calculado en el endpoint) |

Interpretación de "el proveedor subió su costo": `producto_proveedor.costo_anterior` guarda el costo previo (lo deja el
server al cambiar `costo_compra` por PUT; la semilla lo trae simulado). Se ajusta cuando `costo_compra > costo_anterior`
y luego se iguala para no repetir el aumento.

## Seguridad: usuarios y permisos sin contraseña

El lab usa los plugins **identidad** (`usuarios`) y **permisos** (acciones, roles y matriz de permisos) de DER tal cual.
La puerta `extract` la define el lab (`api/src/security.ts`) y lee la cabecera `x-usuario` que pone el selector de usuario
del front. No hay login ni contraseña (el hook de `usuarios` exige una, así que el JSON de UI envía la ficticia
`sin-clave-laboratorio`). Los roles del lab son **globales** (el ámbito `*` de DER): no hay empresas.

Usuarios de muestra y lo que puede cada rol (el rol base sólo lee y ve los reportes; `ADMIN` todo):

| Usuario | Rol | Puede |
|---|---|---|
| `admin` | ADMIN | todo (`*`) |
| `ana` | VENDEDOR | `ventas.registrar`, `ventas.anular` |
| `beto` | BODEGA | `inventario.comprar`, `inventario.transferir` |
| `carla` | GERENTE | `catalogo.escribir` (CRUD del catálogo), `productos.ajustar-precios`, `productos.limpiar` |
| `dario` | BASE | sólo lectura y reportes (`reportes.*`) |

Las acciones usan alias legibles (`cfg.aliases` del plugin: la ruta real → la clave del catálogo) y la matriz de cada rol
guarda un booleano por acción (no un vector por verbo). El botón de la llave en la barra muestra el perfil de
`GET /api/permisos/s/mios`: rol efectivo, roles vigentes y el valor de cada acción. Cambiar el usuario repinta la vista: los
botones se deshabilitan y, si se fuerza una llamada, el API responde 401/403.

El catálogo y los roles son **dato del lab**: DER no trae ninguna acción ni ningún rol quemados, así que el lab los
declara en `cfg.acciones` (las del plugin de permisos), `cfg.accionesExtra` (las del lab) y `cfg.roles` (sus cinco
roles, con su matriz). El plugin los siembra al arrancar y no vuelve a tocarlos.

## Front: todo nace de JSON

Componentes `mr-*` (prefijo del lab) sobre el kit `iswc` (`src/js/components/mr/`, cada uno con `.ts` + `.scss` + `.md`
+ `.json`). Ninguno sabe de una entidad concreta: todo lo leen de DER (el registro y el schema que publica el API) y de
los JSON de `ui/`.

| JSON | Define |
|---|---|
| `ui/app.json` | título, API, navegación (secciones con entidades, flujos o reportes), títulos e íconos por entidad |
| `ui/entidades/<plural>.json` | personalización de una entidad: etiqueta de fila, permiso de escritura, columnas del grid, `campos` del formulario |
| `ui/flujos.json` | cada flujo: `schema` tipo DER (relaciones → selectores modales, `lista` → carrito), `campos`, `path`, `permiso` |
| `ui/reportes.json` | cada reporte: `params` (formulario), `columnas`, `stats` (consultas `Obj.getValue`), `groupBy`, `filtro` |

- **Generador de formularios** (`core/form-model.ts`): del schema JSON sale el modelo base (tipo → control, enum →
  select, fechas ISO, pks/secuencias ocultas, relaciones `one` → `<mr-relation-field>`), y el JSON de UI se aplica con
  `Obj.insert` (upsert profundo del kit): convertir a `radio`, ocultar con `valor` por defecto, agregar campos extra,
  cambiar etiquetas, orden… La validación de los datos la hace el API (el Zod de columnas no viaja en los módulos
  públicos): el front marca el campo que nombra el mensaje del 400.
- **Data view de relaciones** (`<mr-relation-picker>`): modal con el `<mr-entity-grid>` de la otra entidad; `one` elige
  exactamente una fila, `many` (1:N / N:M) permite selección múltiple.
- **Listados** (`<mr-entity-grid>`): `<iswc-ag-grid>` del kit con columnas derivadas, datos por `query` (`GET
  plural?q=<base64url>`) y paginación en el server (`<mr-pager>`); las relaciones `one` se incluyen para mostrar su
  etiqueta en vez de la FK.
- **Flujos y reportes** (`<mr-flow>`, `<mr-report>`, `<mr-stats>`): formulario generado + `call(path)` del módulo del
  dominio (el API valida con el Zod del path) y tabla/indicadores desde JSON.

Pines: DER `ccefc107221667dfe3c3588281cfb81ca9b490cd` (sólo el API: el front ya no importa DER); `wc-base`/`wc-diagrams`
(raw) `de72fa69…` (el que trae el `deno.json` de DER); kit en el navegador (`dist/cdn` + íconos)
`a1df39adb9e421de874dd624901b72daa9e25e5c`.

## Los controllers de DER los sirve el API (public-controllers)

El front **no tiene vendor de DER**: el API monta el plugin `public-controllers` de DER y sirve, en un único endpoint,
el manifiesto y los módulos de cliente (núcleo + un módulo por plugin y por las entidades del lab):

- `GET /api/public-controllers` → el manifiesto (versión, núcleo y sus módulos con su URL y su `.d.ts`).
- `GET /api/public-controllers/core.<hash>.js` → el núcleo (el lado cliente de DER + zod: un solo `registry`).
- `GET /api/public-controllers/<módulo>.<hash>.js` → un módulo ESM con `crear(config)`.

El API construye esos módulos con el **artefacto** `api/public-controllers.gen.json` (`deno task controllers:build`, que
usa `generarControllersCliente` de DER: los mismos bytes que el runtime). El núcleo se pide al CDN pineado del DER
(`services.nucleo`) porque el API consume DER por CDN y no tiene `core.js` en el disco; en Workers/Azure, en vez de
disco, se pasa `services.artefacto: () => texto` y `cfg.runtime: "nunca"`.

El front (`front/src/js/core/controllers.ts`) implementa el equivalente local de `cargarControllers(api)` del kit ISWC
(el pin del kit de este front no lo trae todavía): pide el manifiesto (con `if-none-match` de la versión cacheada),
importa el núcleo y los módulos por HTTP y arma los clientes con `crear({ baseUrl, headers })`. Los tipos del front son
estructurales (`front/src/js/consts/schemas.ts`): lo que la UI lee del schema y de la entidad.

Al cambiar el dominio (o los plugins): `deno task controllers:build` en `api/`, commit y push del artefacto, y
reconstruir el front.

## Hallazgos sobre DER (no se parchó la librería)

- El kit no se puede importar como TS en el navegador: el front se **bundlea** (`deno bundle --platform browser`). DER ya no
  entra en el bundle: llega por HTTP (`public-controllers`), y el `import()` con URL variable lo deja el bundler como
  import dinámico (una sola URL del núcleo ⇒ un solo `registry`).
- El `cargarControllers(api)` del kit ISWC no está en el pin del kit de este front: el front trae su equivalente local
  (`front/src/js/core/controllers.ts`). Cuando se suba el pin del kit, ese fichero puede delegar en el del kit.
- El pin `f4356a41…` del kit (el de `docView` de DER) no trae `iswc-app-shell`/`iswc-app-nav` y su tarball excede el
  límite de jsDelivr (503 intermitentes): el front usa `a1df39ad…`, que lo corrige.
- `query()` no devuelve el total de filas: el paginador del front no muestra "de N" (desactiva "siguiente" cuando la
  página viene incompleta). Un `count` opcional en `QuerySpec` lo resolvería.
- No hay agregaciones (GROUP BY/ROLLUP) en `query()`: los reportes agregan en el handler sobre `query` paginada.
- El `ClientController` no tiene `call()` para los `paths` de la entidad: se usa `createClient(plugin).call(...)`
  (el dominio se expone también como `PluginDef` en `api/src/domain/domain.ts` para eso).
- Las rutas irregulares del router cuelgan del `basePath` (`/api/app`); `main.ts` añade el alias `/app` en la raíz.
- Las relaciones `many` del formulario (selección múltiple) viajan en el cuerpo pero el server no propaga la escritura
  salvo con `setPropagation`; en el lab se muestran como demostración del selector.
