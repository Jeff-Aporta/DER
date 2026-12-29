---
title: Un front consume los controllers que sirve su API (sin vendor de DER)
Estado: vigente
Autor: Jeff Aporta
tags: [runbook, public-controllers, front, vendor]
aliases: [front-public-controllers, public-controllers]
---

# Un front consume los controllers que sirve su API (sin vendor de DER)

> Patrón **general** para cualquier front (o app derivada) que hoy trae su copia (vendor) del lado cliente de DER:
> el API monta el plugin `public-controllers` y el front carga **por URL** lo que el API sirve.
> Hoja de DER: [`docs/030-Controllers/070-Public-controllers.md`](../../docs/030-Controllers/070-Public-controllers.md) ·
> Skill: [`agents/skills/public-controllers.md`](../skills/public-controllers.md) ·
> Detector: [`agents/scripts/codemods/detectar-vendor-controllers.ts`](../../agents/scripts/codemods/detectar-vendor-controllers.ts).

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |
| `<BAUL>/transversales/<repo de la API>` | `/root/work/transversales/<repo de la API>` |
| `<BAUL>/transversales/<repo del front>` | `/root/work/transversales/<repo del front>` |

Cada paso dice en qué repo se corre.

## Las reglas que no se rompen

1. **El API es la fuente de verdad**: el front NO lleva copia de DER, ni `zod` del cliente, ni importa
   `@Jeff-Aporta/DER`. Ni el API versiona una copia del núcleo (eso también es vendor).
2. **Un solo core por front**: el núcleo se sirve una vez (`core.<hash>.js`) y cada módulo lo importa por su URL con
   hash. Los pines de `deno.json` son **solo para tipar** (los `.d.ts`); en runtime el front usa la URL del manifiesto.
3. **La URL del módulo ES la versión**: el hash va en el nombre (`immutable` + ETag + 304).
4. **El token lo pone el front** (`crear({ baseUrl, token, headers })`); el módulo no lleva sesión.
5. **El detector va en el gate del front** (script + paso del gate), no en un documento. El mapa de imports que el
   detector necesita va en un `import-map` **propio del detector**, no en el `deno.json` del front.
6. **El gate de los repos en verde**; nada de pruebas en cuarentena.

## Pasos

1. Ejecuta: en DER, `git log -1 --format=%H origin/main -- src/02-controllers/public-controllers`
   - Verifica: da un SHA de 40 caracteres: es `<pin40>`, el mínimo que sirve.
   - Si falla: `git fetch origin` y repite una vez.
2. Ejecuta: en la API, fija DER a `<pin40>` o posterior y monta el plugin como en «En el API»
   - Verifica: `GET {api}/public-controllers` da 200 con `version`, `core.url` y un módulo por plugin.
   - Si falla: un 403 es la lista blanca de rutas; un 500, que falta `services.nucleo`.
3. Ejecuta: en el front, carga lo que sirve la API como en «En el front»
   - Verifica: la app arranca y la red muestra el manifiesto con 200 o 304.
   - Si falla: un 404 de un módulo es un hash viejo: usa la URL del manifiesto, no una fija.
4. Ejecuta: en el front, quita con `git rm` lo duplicado: el bundle de `vendor/`, el cliente escrito a mano, la tarea `vendor`, sus pasos de CI y los `*.schemas.ts` que redeclaran entidades
   - Verifica: `git grep -n "Jeff-Aporta/DER\|vendor/der" -- src deno.json` no da nada (salvo los pines de tipos).
   - Si falla: si algo aún lo importa, pásalo antes a lo que sirve la API.
5. Ejecuta: en el front, el detector de «El detector», y ponlo como paso de su gate
   - Verifica: dice `detectar-vendor-controllers: limpio` y sale con código 0.
   - Si falla: cada línea nombra archivo y regla (`vendor-der`, `vendor-cliente`, `import-der`, `schemas-duplicados`): corrígelo, no lo exceptúes.
6. Ejecuta: el gate completo de los dos repos
   - Verifica: los dos en verde, sin pruebas saltadas.
   - Si falla: corrige el código, no la prueba.
7. Ejecuta: actualiza `README.md` y `AGENTS.md` de los dos repos y publica primero la API y después el front, con el runbook de publicación de cada uno
   - Verifica: los dos SHA están en su `origin/main` y la app desplegada carga el manifiesto.
   - Si falla: PARA y reporta: el front no puede cargar lo que la API todavía no sirve. Desplegar exige el permiso del autor.

## En el API: montar el plugin y servirlo

```ts
// src/app.ts (o el equivalente del API)
import { publicControllersServer } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";

const publico = createServer(publicControllersServer, {
  db,
  cfg: { dominio: "<dominio-de-las-entidades-propias>" },
  services: { nucleo: textoDelNucleo },   // OBLIGATORIO si el API importa DER por CDN
});
// `publico` va en los `plugins` del createRouter
```

- **`services.nucleo`**: el plugin lee `core.js` con `Deno.readTextFile(new URL("./core.js", import.meta.url))`, que
  falla con una URL https (el endpoint contestaría 500). Si el API importa DER por CDN, el núcleo se baja **del pin de
  DER por HTTP** (una vez, en memoria) y se valida por su cabecera `/* der=… zod=… plugins=… */`. **No** se versiona
  una copia en el repo.
- **Guard de lista blanca**: si el API tiene una lista de rutas públicas (`permitida()`), la ruta `public-controllers`
  tiene que estar: si no, el router responde 403 antes de llegar al plugin.
- **Pin de DER**: tiene que ser un SHA40 **con** `public-controllers` (`git log -- src/02-controllers/public-controllers`).

## En el front: cargar lo servido (sin copia)

```ts
const api = "https://api.example.com/api";
const m = await (await fetch(`${api}/public-controllers`)).json();      // ETag: se revalida en cada arranque
const { crear } = await import(`${api}/${m.modulos.find((x) => x.nombre === "crm").url}`);
const crm = crear({ baseUrl: api, token, headers: { "x-empresa": empresa } });
```

`crear({ baseUrl, headers, fetch, token, onToken, onFail })` devuelve **lo mismo que `createClient`**: `controllers`,
`call(path, body, keys)`, `request`, `token`, `setToken`, `headers()`, `state`, `cfg` y las acciones como métodos.

- Tipado: los pines de `deno.json` son las URLs de los `.d.ts` que publica el API (`@<app>/<módulo>`).
- Si el API tiene artefacto (Worker sin disco), el artefacto va **dentro del bundle** en base64.

### El camino por defecto: sólo el JSON del manifiesto

El front puede **no cargar ningún módulo**: con el manifiesto basta.

```ts
import { crearControllers } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin40>/src/02-controllers/public-controllers/cliente.ts";
const m = await (await fetch(`${api}/public-controllers`)).json();
const cliente = crearControllers(m, { baseUrl: api, token, headers: { "x-empresa": empresa } });
```

`crearControllers(manifiesto, config)` arma **el cliente completo** (los controllers de cada entidad, las `ops` tipadas,
`call`, el token y las cabeceras) con SÓLO el JSON que sirve el API. Las `ops` son cada ruta montada con su entrada y su
salida (los JSON Schema que salen del Zod del API): `cliente.ops["<módulo>.<entidad>.post"](entrada)`,
`cliente.ops["extra.subir"].subir(archivo)` (con progreso y cancelación) y `cliente.ops["extra.vivo.evento"].eventos()`
(el flujo en vivo). Si el front carga varios módulos ES, `fusionarClientes([...])` los junta en el mismo cliente.

- Para que una ruta sea una `op`, su Zod declara la entrada (`zod`) y la salida (`salida`); `clase` dice cómo se consume
  (`archivo`, `evento`).
- El `.d.ts` que sirve el API declara la **firma exacta** de cada op: si el front manda una entrada que no cumple el
  contrato, su `deno check` falla (eso es la prueba: `tests/public-controllers/ops.test.ts`).
- Una op sin salida **no se publica**: el API que publica una op sin salida o que no se puede emitir tiene el gate en rojo
  (`verificarManifiesto`).

## El detector

```sh
deno run -A --import-map=scripts/gate/detector-import-map.json \
  https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin40>/agents/scripts/codemods/detectar-vendor-controllers.ts --front src
```

- Su `import-map`: `{ "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin40>/", "zod": "npm:zod@<version>" }`.
- Con `--contrato <url del manifiesto>` mira también los `*.schemas.ts` que redeclaran entidades.

## Repartir la migración entre varios repos

Un encargo por API (`controllers-cdn-<api>`) y uno por front (`controllers-cdn-<front>`), que depende del de su API. El brief
lleva `<pin40>`, esta guía y los pasos. Se encolan como dice el runbook del gestor de agentes, no desde aquí.

## Trampas

- **El hash del módulo ES la versión**: un pin viejo da 404 y la app se queda a medias en reposo.
- **Los pines no son el runtime**: el front pide el manifiesto y usa su URL; los pines solo tipan.
- **El detector casa literales en comentarios**: un `ajuste` en un comentario es un `schemas-duplicados` igual.
- **Subir el pin de DER rompe imports**: los plugins se movieron a `src/03-plugins/0N-<categoría>/` (fallo real: se
  arregla el código, no la prueba).
- **La huella de lo montado incluye el código de las acciones**: el artefacto se construye desde el MISMO bundle que se
  despliega; si no, los módulos cambian de hash en cada despliegue.
- **El Worker no tiene disco**: el artefacto viaja dentro del bundle (base64).
- **Guard de rutas**: sin la ruta en la lista blanca, 403 (no es un fallo del plugin).

## Informe

```
RUNBOOK: front-public-controllers
NODO: <PC|VPS>
PASOS: <n ok>/7
RESULTADO: <OK|FALLO>
DETALLE: <API y SHA> · <front y SHA> · <pin40> · <detector>
```
