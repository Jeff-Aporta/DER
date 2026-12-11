---
title: Acortador de URLs · plugin de DER
tags: [plugin, dat-cuturl, der]
aliases: [dat-cuturl, cuturl]
---

# Acortador de URLs

Plugin `cuturl` del dominio **datos**. Su carpeta es `src/03-plugins/04-datos/dat-cuturl/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: urls. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/dat-cuturl.svg]]

[Diagrama entidad-relación de Acortador de URLs (SVG)](../999-Adjuntos/er/dat-cuturl.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/server.ts";

const cuturl = createServer(cuturlServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [cuturl] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `dat_urls` | `cuturl.urlcorta` | `cuturl` | `cuturls` | `idurl`, `codigo`, `destino`, `tipo`, `iempresa`, `origin`, `idorigin`, `estado`, `expira`, `visitas`, `unSoloUso`, `fhcre`, `fhmod` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/url` | `crear` |
| GET | `/url/{codigo}` | `resolver` |
| POST | `/url/{codigo}/anular` | `anular` |
| POST | `/urls/anular` | `anularVarios` |
| GET | `/urls` | `listar` |

## Configuración

La configuración se valida con Zod al crear el server (lo que no declares, toma su valor por defecto).

## Roles

Los permisos se resuelven con el plugin `id-permisos` (roles `root`, `admin` y `auditor`, y la matriz rol × acción). Este plugin no tiene su propio sistema de roles: si necesita uno, es que lo que necesita es particular de la app.

## Eventos

Los eventos en vivo (WebSocket) los publica el plugin `sis-websocket` con el MISMO contrato en el servidor y en el cliente: `aviso` (servidor → cliente) y `peticion` (cliente → servidor).

## Consumo

```ts
// import map del consumidor (el SHA es fijo: no hay alias)
// "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

const cuturl = createClient(cuturlPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## El alias de ruta

Las rutas de este plugin que se repiten se declaran en el JSON transversal con un **alias de ruta** (`alias: "codigo"` detrás de su `path`): las demás escriben su `path` como `@codigo/…` y el motor lo expande al `path` de quien lo declara. **La URL servida no cambia**: `@codigo/anular` = `url/{codigo}/anular`.

El alias es **hermético** (sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
