---
title: "Skill: cuturl (el acortador de URLs)"
tags: [der, skills]
aliases: [cuturl, url]
---

# Skill: cuturl (el acortador de URLs)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/240-Cuturl.md`

## Qué es

El acortador de URLs de DER: una tabla de enlaces cortos con un **código público** y su destino. Sirve para los links de
pago (y de lo que la app quiera): el enlace público es `sitio.com#u-<tipo>-<codigo>` (el **tipo va de prefijo**) y el
servidor lo resuelve.

Es TRANSVERSAL: no sabe de pagos ni de catálogos. El `tipo` (`pago`, `login`…) y el `origin`+`idorigin` los pone
la app; el plugin sólo acorta, resuelve y **anula**.

## Montar

```ts
const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" }, services: { contexto } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [urls] });
await router.seed();
```

Cliente:

```ts
const urls = createClient(cuturlPlugin, { baseUrl: "/api", headers: auth.headers });
const { codigo, url } = await urls.crear({ destino: "https://wompi.co/l/pago/123", tipo: "pago" });
// url === "https://miapp.com#u-pago-000007"
```

## Tabla

| tabla | columnas |
|---|---|
| `dat_urls` | `idurl` (pk, autoincremental), `codigo` (único), `destino`, `tipo`, `iempresa`, `origin`, `idorigin`, `estado` (`activo`/`anulado`/`usado`), `expira`, `visitas`, `unSoloUso`, `fhcre`, `fhmod` |

## Reglas

- El **código** es el id autoincremental en **base 62** (`0-9a-zA-Z`), con relleno al largo mínimo (`cfg.largoMinimo`,
  6 por defecto): `000007`, `00000A`, `00000Z`, `000010`.
- **Base 62 y no base 36**: el autor pidió «base 36 case sensitive», pero base 36 NO distingue mayúsculas (`a` y `A` son
  el mismo dígito). Base 62 sí (`a` = 10, `A` = 36): por eso el código es sensible a mayúsculas.
- El **tipo va de prefijo** en el enlace público: `#u-<tipo>-<codigo>` (por ejemplo `#u-login-000007`). El servidor
  resuelve igual el código pelado (`000007`) y el código con el prefijo (`login-000007`).
- Resolver (`GET url/{codigo}`) **redirige (302)** al destino si el enlace está activo y no ha vencido; si está
  **anulado**, **usado** o **vencido**, contesta **410** con el estado; si no existe, 404. Cada visita suma al contador.
- Un enlace de **un solo uso** (`unSoloUso: true`) se **consume al abrirlo**: la segunda vez contesta 410 `usado`.
  Preguntar el destino (`GET url/{codigo}?json=1`) **no** lo consume: sólo lo gasta abrirlo.
- Un enlace **caduca** con `expira` (fecha) o con `ttlMinutos` (minutos desde ahora): el que se crea dice cuándo.
- **Anular** es parte del contrato: `POST url/{codigo}/anular` mata un enlace, y `POST urls/anular` mata TODOS los de un
  `origin`+`idorigin` menos el que se conserva: es lo que evita pagar dos veces el mismo pago.
- El destino tiene que ser una URL `http(s)`: si no, 400.
- Aislamiento: la empresa sale del `services.contexto` del consumidor (o de la cabecera `x-empresa`); sin ella, no se
  filtra.

## Estructura

- `index.ts`: el JSON transversal (la entidad `urls`, sus rutas y su MCP), el alias `cuturlPlugin`.
- `schemas.ts`: los tipos, los Zod y las constantes (`DIGITOS_BASE62`, `ESTADOS_URL`, `PREFIJO_FRAGMENTO`).
- `fns/`: el catálogo de funciones (`cuturl.ts`: el código en base 62, el fragmento público, el alta, la resolución y la anulación; `servidor.ts`: la configuración, el controller de enlaces y la empresa activa).
- `server.ts`: sólo el cableado (los handlers de las rutas y los verbos).

El plugin expone MCP (`cfg.plugins: { cuturl: true }`): con los procedimientos `crear`, `resolver`, `anular`,
`anularVarios` y `listar`.

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST url` | crea un enlace corto (destino, tipo, origin/idorigin, expiración, un solo uso) |
| `GET url/{codigo}` | resuelve (redirige) o dice el estado (anulado / usado / vencido) |
| `POST url/{codigo}/anular` | mata el enlace |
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
  // %url -> url/{codigo} (el enlace corto, con su codigo)
  alias: { url: "url/{codigo}" },
  entities: { urls: { name: "@name.urlcorta", singular: "@singular", plural: "@plural", ... } },
  irregularPaths: {
    crear:        { method: "POST", path: "url" },            // -> url
    resolver:     { method: "GET",  path: "%url" },            // -> url/{codigo}
    anular:       { method: "POST", path: "%url/anular" },     // -> url/{codigo}/anular
    listar:       { method: "GET",  path: "urls" },            // -> urls
    anularVarios: { method: "POST", path: "$listar/anular" },  // -> urls/anular
  },
};
```

- `%url` es el ALIAS del fragmento con parámetro (`url/{codigo}`); `$listar` repite la URL que define `listar` (`urls`).
- Un comodín NO cambia la URL servida: sólo la compacta. **TODOS SON OPCIONALES**: un `path: "urls/anular"` literal
  sigue siendo válido y sirve lo mismo.

## Errores comunes

- 410 al abrir el enlace: está anulado (otro enlace del mismo pago lo sustituyó), ya se usó (era de un solo uso) o
  venció.
- El enlace no resuelve (404): el código no existe o la base del servidor no es la misma.
- El listado no sale filtrado por empresa: falta el `services.contexto` (o la cabecera `x-empresa`).
