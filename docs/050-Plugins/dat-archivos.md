---
title: Archivos · plugin de DER
tags: [plugin, dat-archivos, der]
aliases: [dat-archivos, archivos]
---

# Archivos

Plugin `archivos` del dominio **datos**. Su carpeta es `src/03-plugins/04-datos/dat-archivos/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: carpetas, archivos. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/dat-archivos.svg]]

[Diagrama entidad-relación de Archivos (SVG)](../999-Adjuntos/er/dat-archivos.svg) · [PNG](../999-Adjuntos/er/dat-archivos.png).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { archivosServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";

const archivos = createServer(archivosServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [archivos] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `dat_carpetas` | `archivos.carpeta` | `archivos/carpeta` | `archivos/s/carpetas` | `icarpeta`, `ipadre`, `nombre`, `ruta`, `propietario_tipo`, `propietario`, `apporigin`, `iporigin`, `fhcre`, `fhmod` |
| `dat_archivos` | `archivos.archivo` | `archivo` | `archivos/s` | `iarchivo`, `icarpeta`, `nombre`, `clave`, `mime`, `bytes`, `ancho`, `alto`, `duracion`, `origin`, `idorigin`, `propietario_tipo`, `propietario`, `apporigin`, `iporigin`, `fhcre`, `fhmod` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /archivos/s/carpetas | listar (y `?q=` para consultar) |
| GET | /archivos/carpeta/:pk | leer |
| POST | /archivos/carpeta | crear |
| PUT | /archivos/carpeta/:pk | cambiar |
| DELETE | /archivos/carpeta/:pk | borrar |
| GET | /archivos/s | listar (y `?q=` para consultar) |
| GET | /archivo/:pk | leer |
| POST | /archivo | crear |
| PUT | /archivo/:pk | cambiar |
| DELETE | /archivo/:pk | borrar |

Las rutas de este plugin se escriben con los **comodines** de la gramática (`@ # $ %`): `@name`/`@singular`/`@plural` (el espacio de nombres del plugin), `@<entidad>#<attr>` (un atributo de una entidad: `#singular`, `#plural`, `#name`), `$<clave>` (el `path` de un irregular) y `%<clave>` (un alias). Un comodín NO cambia la URL servida: sólo la compacta (y todos son opcionales). La gramática completa está en [[030-Entidades-y-rutas|Entidades y rutas REST]] y en la spec `50-plugins.md` (W-PLG-148).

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
import { archivosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";

const archivos = createClient(archivosPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/dat-archivos/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Hermeticidad

La carpeta del plugin es AUTOCONTENIDA: se puede copiar a un repo aparte sin tocar nada de fuera.

- De este plugin, fuera de su carpeta, sólo se importan sus ENTRADAS PÚBLICAS: `index.ts` (la completa) y `client.ts` (la del cliente). `fns/`, `schemas.ts` y `server.ts` son internos.
- Dentro de la carpeta, sus propios ficheros se importan con ruta RELATIVA; el núcleo, la librería compartida y la entrada de otro plugin, con el alias `@Jeff-Aporta/DER/…`.
- El NÚCLEO no conoce plugins: lo que necesita de este plugin lo lee de su `def` (sus renombres de tablas y las migraciones de datos de sus entidades).

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
