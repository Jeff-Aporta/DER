---
title: "Public-controllers: los controllers de cliente que sirve el servidor"
Estado: vigente
Autor: 
tags: [plugins, public-controllers, cliente, vendor, modulos, nucleo, version, cors]
aliases: [Public-controllers, public-controllers, 270-Public-controllers]
---

# Public-controllers (los controllers de cliente los sirve el servidor)

Un **único endpoint**, `GET {base}/public-controllers`, sirve **exactamente los client controllers que DER genera**
del estado montado en el servidor: el mismo `createClient` con el JSON de cada plugin y las entidades del consumidor.
Así ningún front vuelve a tener su propia copia (vendor) del lado cliente de DER: **siempre consume del API**.

Es [[220-Contratos|contratos]] (el catálogo serializado de lo que el servidor publica) **más los módulos**: el contrato
dice qué hay; los módulos son el código de cliente que lo usa.

## Las tres rutas

| Ruta | Tipo | Qué es |
|---|---|---|
| `GET {base}/public-controllers` | `application/json` | el **manifiesto**: el contrato del servidor + el núcleo + los módulos |
| `GET {base}/public-controllers/core.<hash>.js` | `text/javascript` | el **núcleo**: el lado cliente de DER + zod + los JSON de cliente de los plugins de DER. UNA sola copia |
| `GET {base}/public-controllers/<modulo>.<hash>.js` | `text/javascript` | un **módulo ESM** por cada plugin montado y por las entidades del consumidor |

Todo es **público** (como `GET contratos`): el front lo carga antes de tener sesión (el login es una acción de un módulo).

## Montar el endpoint (server)

Como cualquier plugin JSON: se arma con `createServer` y se pasa al router. **No hay que escribir código a mano**.

```ts
import { createServer, createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { publicControllersServer } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";

const publico = createServer(publicControllersServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", cors: true, plugins: [catalogo, pagos, publico] });
await router.seed();
// GET /api/public-controllers · GET /api/public-controllers/core.<hash>.js · GET /api/public-controllers/catalogo.<hash>.js
```

- `cfg.dominio` (opcional, por defecto `"dominio"`): cómo se llama el módulo de las entidades que el consumidor pasa
  al router sin plugin.
- `services.nucleo` (opcional): una función que devuelve el texto de `core.js`, para quien no puede leerlo del disco
  (un Worker). Por defecto se lee el `core.js` que acompaña al plugin.
- El `cors` del Router no hace falta para esto: la respuesta trae `access-control-allow-origin: *` (es pública y sin
  credenciales). Si el Router tiene `cors` activo, su origen manda.

## El manifiesto

```json
{
  "version": "9f2c…",
  "generado": "2026-12-06T18:00:00.000Z",
  "basePath": "/api",
  "core": { "url": "public-controllers/core.baf7903031dcf03a.js", "etag": "\"baf7…\"", "bytes": 630770, "der": "1da2edd…", "zod": "4.6.7" },
  "modulos": [
    {
      "nombre": "catalogo",
      "url": "public-controllers/catalogo.5d25f84eb67bc478.js",
      "etag": "\"5d25…\"",
      "bytes": 1840,
      "entidades": ["catalogo.item"],
      "rutas": [{ "metodo": "POST", "path": "catalogo/items/importar", "publica": false }],
      "acciones": [{ "nombre": "importar", "path": "catalogo/items/importar", "emitido": true }]
    }
  ],
  "entidades": [/* las de GET contratos: nombre, singular, plural, pk, iapp, publica, esquema y rutas */],
  "rutasExtra": [/* las de GET contratos */],
  "ops": [
    { "nombre": "catalogo.items.post", "metodo": "POST", "path": "catalogo/item", "clase": "crud", "entidad": "items", "publica": false, "entrada": { "type": "object" }, "salida": { "type": "object" }, "emitido": true, "modulo": "catalogo" }
  ]
}
```

| Campo | Qué es |
|---|---|
| `version` | sha256 del contenido (todo menos `generado`): cambia si cambia una definición, un módulo o el núcleo |
| `basePath` | el del router (`"/api"` o `""`); las `url` y las `rutas` son relativas a él |
| `core` | la URL con hash del núcleo, su ETag, sus bytes y de qué DER (`der`) y qué zod salió |
| `modulos[].entidades` | los nombres de las entidades del módulo (sólo las que el servidor publica) |
| `modulos[].rutas` | las rutas irregulares del módulo (las que expone `call()`), con su método y si son públicas |
| `modulos[].acciones` | las acciones del módulo (`{ nombre, path, emitido, falta? }`): `emitido` = quedó como método del plugin; `falta` = los auxiliares que le impidieron emitirse |
| `ops` | **cada ruta montada**, con su `entrada` y su `salida` (los JSON Schema que salen del Zod del servidor) y su clase (`crud`, `ruta`, `extra`, `archivo`, `evento`) |

El `def` de cada módulo lleva el `schema` de sus entidades: ahí viaja la **declaración de cada columna** (su `filtra`, el
control con que se filtra, y su `ordena`), así la pantalla se arma sola con los filtros y el orden que declara la
definición. Ver [[040-Query|Filtros y orden declarados]].

## Las ops (cada ruta, con su entrada y su salida)

Una **op** es una ruta del API con su entrada y su salida tipadas: el CRUD de cada entidad publicada, las rutas de cada
módulo (las irregulares y las de sus entidades) y **las rutas extra del consumidor** (las `ExtraRoute` suyas). El manifiesto
publica su JSON Schema y el `.d.ts` del módulo declara su **firma exacta**.

- Para que una ruta se publique como op, su Zod declara la entrada (`zod`) y la salida (`salida`); `clase` dice cómo se
  consume (`archivo` = una subida, `evento` = un flujo en vivo). Una ruta cuya salida no se sabe **no se publica como op**:
  queda en `call()`.
- Una op que **no se puede emitir** no se publica: `verificarManifiesto(manifiesto)` devuelve los problemas (una op sin
  salida, una op que no se puede emitir, un nombre repetido) y el API que publica una de ellas tiene el gate en rojo.

```ts
// el cliente COMPLETO con SÓLO el JSON del manifiesto (el camino por defecto)
import { crearControllers } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/src/02-controllers/public-controllers/cliente.ts";
const cliente = crearControllers(manifiesto, { baseUrl: api, token });
await cliente.ops["catalogo.items.post"]({ nombre: "limonada" });    // la entrada y la salida, tipadas
await cliente.ops["catalogo.items.get"](undefined, { id: "7" });      // sin entrada, las llaves de la ruta van en segundo lugar
await cliente.ops["extra.subir"].subir(archivo, { params: { id: "7" } });                      // la subida (con progreso y cancelación)
for await (const e of cliente.ops["extra.vivo.evento"].eventos()) { /* el evento en vivo */ }
await cliente.ops["extra.bytes"].bajar(undefined, { id: "7" });       // una op de clase archivo con GET baja los bytes (Blob)
await cliente.ops["extra.extra"](datos, {}, { signal, headers });    // cancelación y cabeceras solo de esa petición
```

El módulo ES hace lo mismo (`crear(config)` devuelve el mismo cliente, con sus ops embebidas) y `fusionarClientes` junta
varios módulos en uno.

## Consumirlo (front)

```ts
const api = "https://api.ejemplo.com/api";
const manifiesto = await (await fetch(`${api}/public-controllers`)).json();      // se revalida en cada arranque (ETag)
const modulo = manifiesto.modulos.find((m) => m.nombre === "catalogo");
const { crear } = await import(`${api}/${modulo.url}`);

const catalogo = crear({ baseUrl: api, token, onToken, onFail });
const items = await catalogo.controllers["items"].query({ where: { nombre: { contains: "limonada" } } });
const uno = await catalogo.call("importar", { archivo });
```

El front los carga de **dos maneras** (ninguna implica vendor ni copia de DER):

```html
<!-- 1) el módulo ES que sirve el API: el hash va en el nombre (la URL ES la versión) -->
<script type="module" src="https://api.ejemplo.com/api/public-controllers/catalogo.5d25f84eb67bc478.js"></script>
```

```ts
// 2) import dinámico, cuando la URL sale del manifiesto (es el camino general: el hash cambia con cada versión)
const { crear } = await import(`${api}/${modulo.url}`);
```

El `<script type="module" src>` con la URL con hash es para cuando el front ya conoce el hash (lo tiene del manifiesto,
cacheado con su ETag); el import dinámico es el camino general. El token de sesión lo pone el front en los dos casos.

`crear({ baseUrl, headers, fetch, token, onToken, onFail })` devuelve **lo mismo que `createClient`** con el JSON del
plugin: `controllers.<clave>` (un `ClientController` por entidad), `call(path, body?, keys?)`, `request`, `token`,
`setToken`, `headers()`, `state`, `cfg` y las **acciones como métodos**. No exporta ninguna clase: los pojos salen de
`plugin.controllers.x.pojo(content?)`. El token de sesión **no** va en el módulo: lo pone el front.

Cada módulo importa el núcleo por su URL con hash (`./core.<hash>.js`): como es **una sola URL**, el navegador lo carga
una vez y hay **un solo `registry`**. Crear dos veces el mismo plugin no choca: `pluginEntity` reusa la entidad ya
registrada (mismo plural y mismo nombre).

## Qué NO sale

Lo mismo que en [[220-Contratos|contratos]] y nada más: **nada de lo que el servidor no publica**.

- Columnas `hidden`: no salen del schema del módulo ni del manifiesto.
- Hooks (`pre*`/`after*`) y `endpoints[*].pre`: no se emiten. En el cliente no hay verificación previa; la hace el
  servidor y su 400 llega como `ValidationError` (el mismo error, con el mensaje del servidor).
- El `zod` de las columnas y de los paths: no se emite (son reglas de negocio). El `cfg` de una entidad viaja sólo como
  `cfg: true` (el servidor publica su `/cfg`); el molde de `putCfg` lo valida el servidor.
- El `cfg` del plugin (con sus `env:`), las puertas de seguridad, el `seed` y las entidades sin rutas publicadas.
- Las fuentes `doc` (rutas de ficheros `.md` del servidor): no se emiten (el cliente no las usa). El `table` sí viaja: es
  transversal y ya sale en el `/doc` de la entidad.

## Las acciones

Las acciones de cada path (la `action` principal y sus `variant`) son **código de cliente** (hoy viajan en el vendor). El
servidor las emite **como código** en el módulo cuando se bastan solas: sólo usan `this`, globales y lo que exporta el
núcleo (`registry`, `encodeQuery`, `ValidationError`, `zodMessage`…).

Una acción que usa un **auxiliar del propio plugin** (`cerrarSesion`, `limpio`, `aQuery`…) no se puede emitir: su código
no viaja con el closure. Entonces:

- si el núcleo trae ese plugin de cliente (los 25 de DER), el módulo usa **su** acción: queda como método, idéntica;
- si es un plugin del consumidor, la acción **no** queda como método: el path sigue disponible con `plugin.call(nombre, body, keys)`
  y el manifiesto lo dice (`modulos[].acciones[].emitido: false`, `falta: ["auxiliar"]`).

Para que una acción del consumidor viaje, tiene que ser autocontenida (o usar sólo lo que exporta el núcleo).

## El núcleo (`core.js`)

- Se **construye** con `deno task public-controllers:core` (`agents/scripts/construccion/public-controllers-construir.ts`): un bundle ESM de
  navegador, minificado, de `agents/scripts/construccion/public-controllers-nucleo.ts` (el barrel de cliente + `z` + los JSON de cliente de los
  plugins de DER). **Se versiona en git** junto al plugin: es el artefacto que el servidor sirve.
- Su primera línea declara de qué DER y de qué zod salió y qué plugins trae; el servidor la lee para el manifiesto.
  `der` es el SHA de HEAD en el momento de construirlo (con `-sucio` si el árbol tenía cambios).
- `tests/public-controllers/modulos.test.ts` detecta un núcleo viejo (si el barrel o los plugins cambian, hay que
  reconstruirlo).

## Caché y versión

- Los módulos y el núcleo llevan el **hash de su contenido en el nombre**: `cache-control: public, max-age=31536000, immutable`
  y ETag (sha256); con `If-None-Match` contestan 304.
- El manifiesto se **revalida en cada arranque** (`cache-control: no-cache` + ETag = `version`): si la versión no cambió,
  el front sigue con los módulos que ya tiene. Un módulo cacheado nunca se mezcla con rutas nuevas: el módulo cambia de
  nombre cuando cambia la definición.
- La versión es la del **servidor**: el manifiesto se arma del estado montado (`router.controllers` y `router.plugins`),
  así que cliente y servidor quedan sincronizados por construcción en cada deploy.

## De vendor a endpoint

Lo que cambia en un front que hoy vendoriza `DER + plugins + dominio`:

| Hoy (vendor) | Con el endpoint |
|---|---|
| `src/vendor.ts` + `scripts/vendor.ts` + `vendor/*.js` en git | nada: se borran (el servidor sirve el núcleo y los módulos) |
| `import { createClient, identity, permisos } from "@app/vendor"` | `const { crear } = await import(`${api}/public-controllers/<modulo>.<hash>.js`)` |
| `createClient(identity, { baseUrl })` | `crear({ baseUrl, token })` (lo que devuelve es lo mismo) |
| `createClient(dominio, { baseUrl })` | el módulo `dominio.<hash>.js` (las entidades del consumidor, por su `name`) |
| el `registry` del vendor | el `registry` del núcleo servido (uno solo) |
| pines por SHA del repo del front | `core.der` del manifiesto + el hash en el nombre de cada archivo |

## Límites conocidos

- Una acción del consumidor que use auxiliares de su módulo no viaja (ver «Las acciones»).
- Los hooks y los `zod` del consumidor no viajan: la validación previa la hace el servidor.
- Una entidad del consumidor definida con `pojo` (clase) viaja por su `schema`: los métodos propios de la clase no.
- Una relación cuyo `target` es una clase sin entidad registrada no viaja.
- `services.nucleo` es necesario donde no se puede leer el disco (Workers).

## Build por defecto, runtime «si-falta» y tipos (`generar.ts`)

- **Una sola función**: `generarControllersCliente(router, cfg, servicios)` (`src/02-controllers/public-controllers/generar.ts`) produce el artefacto (manifiesto canónico, núcleo, un módulo `.js` por plugin y su `.d.ts`, `contrato` = huella de lo montado, `sha256` de integridad). La usan igual el build y el runtime: **mismos bytes** (lo prueba `tests/public-controllers/artefacto.test.ts`).
- **Build (defecto)**: `deno task controllers:build --app ./src/app.ts --salida ./public-controllers.gen.json` (`agents/scripts/construccion/controllers-build.ts`); el módulo de la app exporta `routerParaControllers()` o `router`. El artefacto va con la API (Workers/Azure: `services.artefacto: () => texto`; Deno: `cfg.artefacto: "ruta"`).
- **Runtime** (`cfg.runtime`): `"si-falta"` (defecto) sirve el artefacto si está íntegro y su huella coincide con lo montado; si falta o no coincide, regenera, cachea por versión (memoria + `services.guardar(texto, version)` o reescribe `cfg.artefacto`). `"siempre"` genera sin mirar el artefacto; `"nunca"` exige el artefacto (500 si falta o está viejo). La cabecera `x-der-origen` dice `artefacto` o `generado`.
- **Tipos**: cada módulo se sirve con `x-typescript-types: ./<modulo>.d.ts` (filas por entidad, `controllers`, acciones emitidas, `crear(config)`): `deno check` del front tipa contra la API sin vendor.
- **Detector**: `agents/scripts/codemods/detectar-vendor-controllers.ts --front <dir> [--contrato <manifiesto>]` falla (código 1) con `vendor/der/**`, cliente de DER vendorizado, import directo de `@Jeff-Aporta/DER` en el front o `*.schemas.ts` que redeclaran entidades del contrato.
