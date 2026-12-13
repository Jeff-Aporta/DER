---
title: Acortador de URLs
Estado: vigente
Autor: 
tags: [plugins, cuturl, url, acortador, pagos]
aliases: [Cuturl, cuturl, URL, url]
---

# Acortador de URLs

Plugin transversal (`src/03-plugins/04-datos/dat-cuturl/`): una tabla de enlaces cortos con un **código público** y su destino.
Sirve para los links de pago (y de lo que la app quiera): el enlace público es `sitio.com#u-<tipo>-<codigo>` (el **tipo
va de prefijo**) y el servidor lo resuelve.

Es TRANSVERSAL: no sabe de pagos ni de catálogos. El `tipo` (`pago`, `login`…) y el `origin` + `idorigin` los pone
la app; el plugin sólo acorta, resuelve, **anula** y (si lo pides) **gasta** el enlace al abrirlo.

## Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/server.ts";

const urls = createServer(cuturlServer, {
  db,
  cfg: { basePublica: "https://miapp.com" },
  services: { contexto },          // resuelve la empresa activa (opcional)
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [urls] });
await router.seed();
```

## Configuración

| Campo | Qué es |
|---|---|
| `basePublica` | la URL con la que se arman los enlaces (`basePublica#u-<tipo>-<codigo>`) |
| `largoMinimo` | el largo mínimo del código (por defecto 6, con relleno de ceros) |

## La tabla

| Tabla | Columnas |
|---|---|
| `dat_urls` | `idurl` (pk, autoincremental), `codigo` (único), `destino`, `tipo`, `iempresa`, `origin`, `idorigin`, `estado` (`activo`/`anulado`/`usado`), `expira`, `visitas`, `unSoloUso`, `fhcre`, `fhmod` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/url` | crea un enlace corto (destino, tipo, origin/idorigin, expiración, un solo uso) |
| GET | `/url/{codigo}` | resuelve (redirige, 302) o dice el estado (410: anulado, usado o vencido; 404: no existe) |
| POST | `/url/{codigo}/anular` | mata el enlace |
| POST | `/urls/anular` | anula todos los de un `origin`+`idorigin` menos el que se conserva |
| GET | `/urls?origin=&idorigin=&iempresa=&tipo=` | los enlaces del consumidor |

En el JSON transversal estas rutas se escriben con los **comodines** de la gramática (`@ # $ %`): `alias: { url: "url/{codigo}" }`
(`%url`), `path: "$listar/anular"` (`$listar` → `urls`) y el espacio de nombres del plugin (`@name`, `@singular`, `@plural`).
Un comodín NO cambia la URL servida: sólo la compacta, y **todos son opcionales** (un `path` literal y extenso sigue
valiendo). La gramática completa está en [[transversales/der/agents/skills/plugins|plugins.md]].

## Reglas

- El **código** es el id autoincremental en **base 62** (`0-9a-zA-Z`), con relleno al largo mínimo: `000007`, `00000A`,
  `00000Z`, `000010`.
- **Base 62 y no base 36**: el autor pidió «base 36 case sensitive», pero base 36 NO distingue mayúsculas (`a` y `A` son
  el mismo dígito). Base 62 sí (`a` = 10, `A` = 36): por eso el código es sensible a mayúsculas.
- El **tipo va de prefijo** en el enlace público (`#u-<tipo>-<codigo>`): el servidor resuelve igual el código pelado
  (`000007`) y el código con el prefijo (`login-000007`).
- Cada visita suma el contador (`visitas`).
- Un enlace de **un solo uso** (`unSoloUso: true`) se **consume al abrirlo**: la segunda vez contesta 410 `usado`.
  Preguntar el destino (`GET url/{codigo}?json=1`) **no** lo consume: sólo lo gasta abrirlo.
- Un enlace **caduca** con `expira` (fecha) o con `ttlMinutos` (minutos desde ahora); el alta devuelve cuándo caduca.
- El destino tiene que ser una URL `http(s)`: si no, 400.
- El aislamiento es por empresa (del `services.contexto` del consumidor o de la cabecera `x-empresa`): sin ella, no se
  filtra.

## Anular (el caso de los pagos)

Al generar el link de un pago se **anulan los anteriores del mismo pago** (menos el vigente): así nadie paga dos veces
con un link viejo.

```ts
await urls.anularVarios({ origin: "pago", idorigin: "p1", conservar: codigoVigente });
```

Un link anulado responde **410** con su estado: la app que lo abre puede avisar («este link ya no sirve») en vez de
redirigir a un pago que ya se hizo.

## Un enlace de un solo uso (el caso del acceso por WhatsApp)

Un enlace que se usa una vez (un acceso, un login) se crea con `unSoloUso: true` y, si hace falta, con `ttlMinutos`:

```ts
const { codigo, url, expira } = await urls.crear({
  destino: "https://miapp.com/entrar?token=...",
  tipo: "login",
  unSoloUso: true,
  ttlMinutos: 15,
});
// url === "https://miapp.com#u-login-000007" · expira === (dentro de 15 minutos)
```

Al abrirlo, redirige y lo **gasta**: la segunda vez contesta **410** con `estado: "usado"`. Preguntar el destino
(`GET url/{codigo}?json=1`) no lo gasta, así el front puede preguntar el destino antes de redirigir.

## Pruebas

`tests/plugins/04-datos/cdn-url.test.ts`: la codificación y decodificación en base 62 (y que `a` ≠ `A`), el alta y la
resolución, el prefijo de tipo en el enlace público, el enlace de un solo uso (se consume al abrirlo, no al preguntarlo),
la caducidad con TTL, la anulación (individual y en bloque), la expiración y el aislamiento por empresa.

## El renombrado (7-dic-2026)

El plugin se llamaba `dat-url` (alias `urlPlugin`/`urlServer`, carpeta `dat-url/`). Ahora es **`dat-cuturl`**
(alias `cuturlPlugin`/`cuturlServer`, carpeta `dat-cuturl/`, skill `agents/skills/cuturl.md`). Las **rutas no cambian**
(`/url`, `/urls`): lo que cambia es el nombre del import y de la carpeta. La tabla sigue siendo `dat_urls`.

## Frontera con la app

El plugin no sabe **qué** es un enlace: sus tipos (`pago`, `login`…), su expiración y sus textos son de la app. Lo
que sí es de DER: el código, el prefijo de tipo, la resolución, la anulación, el consumo de un solo uso y el aislamiento.
