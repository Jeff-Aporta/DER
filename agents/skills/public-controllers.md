---
title: "Skill: public-controllers (los controllers de cliente los sirve el servidor)"
tags: [der, skills]
aliases: [public-controllers]
---

# Skill: public-controllers

[[README|← temario]] · hoja: [[270-Public-controllers]] · lo prueban `tests/public-controllers/`

## Qué es

UN único endpoint, `GET {base}/public-controllers`, que sirve **exactamente los client controllers que DER genera** del
estado montado: el manifiesto (el contrato del servidor + el núcleo + los módulos), el núcleo `core.<hash>.js` (el lado
cliente de DER + zod: una sola copia, un solo `registry`) y un módulo `<modulo>.<hash>.js` por plugin y por las
entidades del consumidor. Así los fronts **no tienen copias (vendor)** de los controllers de cliente.

## Montarlo en un API

```ts
import { publicControllersServer } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";
const publico = createServer(publicControllersServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", cors: true, plugins: [catalogo, publico] });
```

Sin código a mano. `cfg.dominio` nombra el módulo de las entidades del consumidor; `services.nucleo` inyecta el texto de
`core.js` donde no hay disco (un Worker). El núcleo se reconstruye con `deno task public-controllers:core` y se versiona.

## Consumirlo desde un front

```ts
const m = await (await fetch(`${api}/public-controllers`)).json();          // ETag: se revalida en cada arranque
const { crear } = await import(`${api}/${m.modulos.find((x) => x.nombre === "catalogo").url}`);
const catalogo = crear({ baseUrl: api, token, onToken, onFail });             // = createClient(json, config)
await catalogo.controllers["items"].list();
await catalogo.call("importar", { archivo });
```

Lo que devuelve `crear()` es lo de `createClient`: `controllers`, `call`, `request`, `token`, `setToken`, `headers()`
y las acciones como métodos. El token lo pone el front; el módulo no lleva sesión.

El front los carga con `<script type="module" src="{api}/{modulo.url}">` (cuando ya conoce el hash) o con
`import()` dinámico (el camino general: la URL sale del manifiesto). Nunca con una copia en el repo.

## Las ops (cada ruta, con su entrada y su salida)

El manifiesto publica además `ops`: **cada ruta montada**, con su `entrada` y su `salida` (los JSON Schema que salen del
Zod del servidor) y su clase (`crud`, `ruta`, `extra`, `archivo`, `evento`). Una op sin salida **no se publica** (queda en
`call()`), así que toda op del manifiesto se puede usar: `verificarManifiesto(manifiesto)` devuelve los problemas (una op sin
salia, una op que no se puede emitir, un nombre repetido) y una op que no se puede emitir **rompe la prueba** del API.

```ts
import { crearControllers } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/src/02-controllers/public-controllers/cliente.ts";
const cliente = crearControllers(m, { baseUrl: api, token });       // el cliente COMPLETO con SÓLO el JSON
await cliente.ops["catalogo.items.post"]({ nombre: "limonada" });   // la entrada y la salida, tipadas
await cliente.ops["catalogo.items.get"](undefined, { id: "7" });     // sin entrada, las llaves de la ruta van en segundo lugar
await cliente.ops["extra.subir"].subir(archivo, { params: { id: "7" } });                     // la subida, con progreso y cancelación
for await (const e of cliente.ops["extra.vivo.evento"].eventos()) { /* el evento en vivo */ }
await cliente.ops["extra.bytes"].bajar(undefined, { id: "7" });       // una op de clase archivo con GET baja los bytes (Blob)
await cliente.ops["extra.extra"](datos, {}, { signal, headers });    // cancelación y cabeceras solo de esa petición
```

`crearControllers(manifiesto, config)` es el camino por defecto (el front sólo necesita la URL del API): arma los
controllers de cada entidad, las ops tipadas, `call`, el token y las cabeceras. El módulo ES hace lo mismo (`crear(config)`
devuelve el mismo cliente) y `fusionarClientes` junta varios módulos en uno.

Para que una ruta se publique como op, su Zod declara la entrada (`zod`) y la salida (`salida`); `clase` dice cómo se
consume (`archivo` = una subida, `evento` = un flujo en vivo). El `.d.ts` que sirve el endpoint declara la **firma exacta**
de cada op: si el front manda una entrada que no cumple el contrato, su `deno check` falla.

## Qué NO sale

Columnas `hidden`, hooks, `zod` de columnas y de paths, `cfg` del plugin (con `env:`), puertas, seed, entidades sin
rutas publicadas y fuentes `doc`. Es público como `GET contratos`: el front lo carga antes de tener sesión.

## Acciones

Las acciones viajan **como código** si se bastan solas (`this`, globales y lo que exporta el núcleo). Las de los plugins de
DER quedan siempre (el núcleo trae su JSON de cliente). Una acción del consumidor que use auxiliares de su módulo no se
emite: queda el `call()` y el manifiesto lo dice en `modulos[].acciones[].emitido: false` con `falta`.

## Si vas a tocarlo

- Tipos y Zod en `src/02-controllers/public-controllers/schemas.ts`; el JSON transversal en `index.ts`; el server en
  `server.ts`; el lado cliente (lo que va en el núcleo) en `cliente.ts`; la entrada del bundle y el constructor en `agents/scripts/construccion/`.
- El núcleo es un artefacto versionado: si cambia el barrel de cliente o los plugins, `deno task public-controllers:core`
  (lo detecta `tests/public-controllers/modulos.test.ts`).
- Lee [[estilo|estilo.md]] antes de tocar nada.

## Build por defecto, runtime «si-falta» y tipos (`generar.ts`)

- **Una sola función**: `generarControllersCliente(router, cfg, servicios)` (`src/02-controllers/public-controllers/generar.ts`) produce el artefacto (manifiesto canónico, núcleo, un módulo `.js` por plugin y su `.d.ts`, `contrato` = huella de lo montado, `sha256` de integridad). La usan igual el build y el runtime: **mismos bytes** (lo prueba `tests/public-controllers/artefacto.test.ts`).
- **Build (defecto)**: `deno task controllers:build --app ./src/app.ts --salida ./public-controllers.gen.json` (`agents/scripts/construccion/controllers-build.ts`); el módulo de la app exporta `routerParaControllers()` o `router`. El artefacto va con la API (Workers/Azure: `services.artefacto: () => texto`; Deno: `cfg.artefacto: "ruta"`).
- **Runtime** (`cfg.runtime`): `"si-falta"` (defecto) sirve el artefacto si está íntegro y su huella coincide con lo montado; si falta o no coincide, regenera, cachea por versión (memoria + `services.guardar(texto, version)` o reescribe `cfg.artefacto`). `"siempre"` genera sin mirar el artefacto; `"nunca"` exige el artefacto (500 si falta o está viejo). La cabecera `x-der-origen` dice `artefacto` o `generado`.
- **Tipos**: cada módulo se sirve con `x-typescript-types: ./<modulo>.d.ts` (filas por entidad, `controllers`, acciones emitidas, `crear(config)`): `deno check` del front tipa contra la API sin vendor.
- **Detector**: `agents/scripts/codemods/detectar-vendor-controllers.ts --front <dir> [--contrato <manifiesto>]` falla (código 1) con `vendor/der/**`, cliente de DER vendorizado, import directo de `@Jeff-Aporta/DER` en el front o `*.schemas.ts` que redeclaran entidades del contrato.
