---
title: "Skill: cuturl (el acortador de URLs)"
tags: [der, skills]
aliases: [cuturl, url]
---

# Skill: cuturl (el acortador de URLs)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/dat-cuturl.md`

## Qué es

El acortador de URLs de DER: una tabla de enlaces cortos con un **id en base 36** y su destino. Sirve para los links de
pago (y de lo que la app quiera): el enlace público es `sitio.com/x/<id>` y el servidor lo **redirige** (302).

Es TRANSVERSAL: no sabe de pagos ni de catálogos. El `tipo` (`pago`, `login`…) y el `origin`+`idorigin` los pone
la app; el plugin sólo acorta, redirige y **anula**.

## Montar

```ts
const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" }, services: { contexto } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [urls] });
await router.seed();
```

Cliente:

```ts
const urls = createClient(cuturlPlugin, { baseUrl: "/api", headers: auth.headers });
const { id, url } = await urls.crear({ destino: "https://wompi.co/l/pago/123", tipo: "pago" });
// url === "https://miapp.com/x/7"
```

## Tabla

| tabla | columnas |
|---|---|
| `dat_urls` | `idurl` (pk, **base 36**: la pone el motor), `destino`, `tipo`, `iempresa`, `origin`, `idorigin`, `estado` (`activo`/`anulado`/`usado`), `expira`, `visitas`, `unSoloUso`, `fhcre`, `fhmod` |

## Reglas

- El **id** es el autoincremental del motor en **base 36** (la pk `b36`): `1`, `2`… `z`, `10`… Es también el código
  público: **no hay columna `codigo`** (el código en base 62 quedó eliminado el 8-dic-2026).
- El **GATEWAY** `GET /x/<id>` **redirige de inmediato**: **302** con la cabecera `Location` y **sin cuerpo** (tampoco
  JSON). Así un navegador, un `<a>`, un QR o un `fetch` (`redirect: "follow"`) llegan directo al destino (un sitio, un
  video, un archivo: lo que sea). Es **302** y no 301: los destinos pueden cambiar y el 301 se cachea para siempre.
- `/x/` es el prefijo COMODÍN de acortamiento (una letra: corto a propósito) y está **RESERVADO** a este plugin: si
  otro plugin (o la app) declara una ruta de raíz que empieza por `/x/`, el motor **aborta al montar el router**.
- **Consultar sin ir**: `GET url/{id}` devuelve el destino (o su estado) en **JSON** y NO redirige (la variante para
  quien necesita el destino sin ir: una vista previa).
- Los ids se **normalizan**: espacios fuera y MAYÚSCULAS dentro (`/x/1A` → el enlace `1a`).
- Los **códigos legados** (base 62, con relleno: `00000A`) siguen redirigiendo: la tabla de equivalencias los traduce a
  su id en base 36 (`00000A` → `10`). Los enlaces viejos con `#` NO: ahora el enlace es `/x/<id>`.
- **Sin redirecciones abiertas**: el GATEWAY sólo redirige al destino **REGISTRADO** (el de la fila) y sólo si es
  `http(s)` (nunca `javascript:`, `data:` ni `file:`). Un parámetro del request no cambia el destino.
- Estados: **404** si el id no existe o no es válido; **410** (texto plano) si el enlace está anulado, usado o vencido.
- Cada visita suma al contador (`visitas`). Un enlace de **un solo uso** (`unSoloUso: true`) se **consume al abrirlo**
  por el GATEWAY: la segunda vez contesta 410 `usado`; consultarlo por JSON no lo gasta.
- Un enlace **caduca** con `expira` (fecha) o con `ttlMinutos` (minutos desde ahora): el que se crea dice cuándo.
- **Anular** es parte del contrato: `POST url/{id}/anular` mata un enlace, y `POST urls/anular` mata TODOS los de un
  `origin`+`idorigin` menos el que se conserva: es lo que evita pagar dos veces el mismo pago.
- El destino tiene que ser una URL `http(s)`: si no, 400.
- Aislamiento: la empresa sale del `services.contexto` del consumidor (o de la cabecera `x-empresa`); sin ella, no se
  filtra.

## Estructura

- `index.ts`: el JSON transversal (la entidad `urls`, sus rutas y su MCP), el alias `cuturlPlugin`.
- `schemas.ts`: los tipos, los Zod y las constantes (`ESTADOS_URL`, `PREFIJO_GATEWAY`, `CODIGOS_LEGADOS`).
- `fns/`: el catálogo de funciones (`cuturl.ts`: el id en base 36, el enlace público, el GATEWAY, el alta y la anulación;
  `servidor.ts`: la configuración, el controller de enlaces y la empresa activa).
- `server.ts`: sólo el cableado (los handlers de las rutas y los verbos).

El plugin expone MCP (`cfg.plugins: { cuturl: true }`): con los procedimientos `crear`, `resolver`, `anular`,
`anularVarios` y `listar`.

## Rutas

| Ruta | Qué hace |
|---|---|
| `GET /x/{id}` (raíz) | el GATEWAY: 302 al destino (o 404/410) |
| `POST url` | crea un enlace corto (destino, tipo, origin/idorigin, expiración, un solo uso) |
| `GET url/{id}` | consulta el destino (o su estado) en JSON, sin redirigir |
| `POST url/{id}/anular` | mata el enlace |
| `POST urls/anular` | anula todos los de un origen menos el vigente |
| `GET urls?origin=&idorigin=&iempresa=&tipo=` | los enlaces del consumidor |

## Las rutas: los comodines `@ # $ %`

El JSON transversal escribe sus rutas con COMODINES (la gramática completa, con la tabla, en
[[transversales/der/agents/skills/plugins|plugins.md]]):

```ts
export const cuturlPlugin: PluginDef = {
  name: "cuturl",
  singular: "cuturl",
  plural: "cuturls",
  // %url -> url/{id} (el enlace corto, con su id)
  alias: { url: "url/{id}" },
  entities: { urls: { name: "@name.urlcorta", singular: "@singular", plural: "@plural", ... } },
  irregularPaths: {
    crear:        { method: "POST", path: "url" },            // -> url
    resolver:     { method: "GET",  path: "%url" },            // -> url/{id}
    anular:       { method: "POST", path: "%url/anular" },     // -> url/{id}/anular
    listar:       { method: "GET",  path: "urls" },            // -> urls
    anularVarios: { method: "POST", path: "$listar/anular" },  // -> urls/anular
  },
  rootPaths: {
    gateway:      { method: "GET",  path: "x/{id}" },          // -> x/{id} (en el ORIGEN)
  },
};
```

- `%url` es el ALIAS del fragmento con parámetro (`url/{id}`); `$listar` repite la URL que define `listar` (`urls`).
- Un comodín NO cambia la URL servida: sólo la compacta. **TODOS SON OPCIONALES**: un `path: "urls/anular"` literal
  sigue siendo válido y sirve lo mismo.

## Errores comunes

- 410 al abrir el enlace: está anulado (otro enlace del mismo pago lo sustituyó), ya se usó (era de un solo uso) o
  venció.
- El enlace no redirige (404): el id no existe, no es válido (un id es `0-9a-z` en base 36) o la base del servidor no es
  la misma.
- El enlace sale en JSON y no redirige: se está usando `GET url/{id}` (la consulta), no el GATEWAY `GET /x/<id>`.
- El listado no sale filtrado por empresa: falta el `services.contexto` (o la cabecera `x-empresa`).
