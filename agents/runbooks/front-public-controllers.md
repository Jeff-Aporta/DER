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

## Las reglas que no se rompen

1. **El API es la fuente de verdad**: el front NO lleva copia de DER, ni `zod` del cliente, ni importa
   `@Jeff-Aporta/DER`. Ni el API versiona una copia del núcleo (eso también es vendor).
2. **Un solo core por front**: el núcleo se sirve una vez (`core.<hash>.js`) y cada módulo lo importa por su URL con
   hash. Los pines de `deno.json` son **solo para tipar** (los `.d.ts`); en runtime el front usa la URL del manifiesto.
3. **La URL del módulo ES la versión**: el hash va en el nombre (`immutable` + ETag + 304).
4. **El token lo pone el front** (`crear({ baseUrl, token, headers })`); el módulo no lleva sesión.
5. **El detector va en el gate del front** (script + paso del gate), no en un documento. El mapa de imports que el
   detector necesita va en un `import-map` **propio del detector**, no en el `deno.json` del front.
6. **El gate de los repos en verde**; nada de pruebas en cuarentena; commits sin `Co-Authored-By`.

## 1. En el API: montar el plugin y servirlo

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

Verificación: `GET {api}/public-controllers` responde el manifiesto (el `version`, el `core.url` y un módulo por plugin).

## 2. En el front: cargar lo servido (sin copia)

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

### 2b. El camino por defecto: sólo el JSON del manifiesto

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

## 3. Quitar lo que se duplicaba

Borrar el bundle de navegador (`vendor/*.js`), el `src/vendor.ts` del API, el cliente escrito a mano
(`/cdn/plugins/cliente.ts`), el `task vendor` y sus pasos en CI, y los `*.schemas.ts` del front que redeclaraban
entidades. **Dejar el núcleo y `zod` fuera del bundle del front**: los sirve el API.

Verificación: `grep -rn "Jeff-Aporta/DER\|vendor/der" <front>/src <front>/deno.json` no devuelve nada.

## 4. El detector en el gate del front

```sh
deno run -A --import-map=scripts/gate/detector-import-map.json \
  https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin40>/agents/scripts/codemods/detectar-vendor-controllers.ts --front src
```

- El `import-map` del detector: `{ "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin40>/",
  "zod": "npm:zod@<version>" }`.
- Con `--contrato <url-del-manifiesto>` se evalúa también la regla de `*.schemas.ts` que redeclaran entidades.
- Debe imprimir `detectar-vendor-controllers: limpio`; sale con **código 1** si hay `vendor-der`, `vendor-cliente`,
  `import-der` o `schemas-duplicados`.
- Va como **paso del gate** del front (`scripts/gate/run-test-all.mjs`) o como prueba de gobernanza en `tests/`.

## 5. Documentar y publicar

- El repo del API: `README.md`, `AGENTS.md` y el runbook de publicación (el artefacto, no el vendor).
- El repo del front: `AGENTS.md` (una regla: «sin vendor de DER; el token lo pone el front») y el paso del detector.
- Publicar: commit selectivo (nunca `git add -A`), push a `main` de cada repo, y `gh run list` en verde.

## 6. Encolar la migración de cada API y su front (el ecosistema entero)

El patrón es **uno por API y uno por front**, y el front **depende de su API** (el front no puede cargar lo que el API
todavía no sirve). Los encargos se siembran en la cola de agentes (`/root/dsh-agentes-trabajo/briefs/<enc>.md`) y se
encolan con el gestor:

```sh
# un API (rw = escribe en el repo)
node gestor.mjs encolar controllers-cdn-<api> <carpeta> <prio> rw <canonica> <depende> ""
# un front (depende de su API)
node gestor.mjs encolar controllers-cdn-<front> <carpeta> <prio> rw <canonica> controllers-cdn-<api> ""
```

- El **brief** es un fichero Markdown en `<trabajo>/briefs/<enc>.md` (el gestor lo lee de ahí; si no existe, el encargo
  se pierde). Lleva `GOAL:` (una frase verificable), `PLAN:` (el plan maestro), el contexto con el **pin SHA de DER**
  (hoja, skill, runbook y detector, todos con ese SHA) y los pasos numerados con su verificación.
- Nombres: `controllers-cdn-<api>` y `controllers-cdn-<front>` (el front **depende** del encargo de su API).
- El pin de DER que se da en el brief es el SHA40 de `main` **con** `public-controllers`
  (`git log -- src/02-controllers/public-controllers`).
- Si el trabajo ya está hecho, el brief lo dice: **verificar y cerrar**, sin rehacer nada.

### El estado del ecosistema (13-dic-2026)

| API | Sirve los módulos ES | Front | Carga los módulos |
|---|---|---|---|
| `api-crm` | sí | `front-crm` | en curso (encargo `controllers-cdn-front-crm`) |
| `api-avatar` | sí | `frontend-avatar` | sí |
| `api-cocontable` | sí | `front-cocontable` | sí |
| `api-peon` | sí | `front-peon` | sí |
| `muestralo-api` | en curso (encargo `controllers-cdn-muestralo-api`) | `muestralo-cli` | en curso (depende de su API) |

## Trampas

0. **El hash del módulo ES la versión**: un pin viejo da 404 y la app se queda a medias en reposo.
0. **Los pines no son el runtime**: el front pide el manifiesto y usa su URL; los pines solo tipan.
0. **El detector casa literales en comentarios**: un `ajuste` en un comentario es un `schemas-duplicados` igual.
0. **Subir el pin de DER rompe imports**: los plugins se movieron a `src/03-plugins/0N-<categoría>/` (fallo real: se
  arregla el código, no la prueba).
0. **La huella de lo montado incluye el código de las acciones**: el artefacto se construye desde el MISMO bundle que se
  despliega; si no, los módulos cambian de hash en cada despliegue.
0. **El Worker no tiene disco**: el artefacto viaja dentro del bundle (base64).
0. **Guard de rutas**: sin la ruta en la lista blanca, 403 (no es un fallo del plugin).
