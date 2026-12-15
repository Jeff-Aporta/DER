---
title: Embeddings · plugin de DER
tags: [plugin, dat-embeddings, der]
aliases: [dat-embeddings, embeddings]
---

# Embeddings

Plugin `embeddings` del dominio **datos**. Su carpeta es `src/03-plugins/04-datos/dat-embeddings/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: cache, proyecciones, contadores, cursores, usuarios. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/dat-embeddings.svg]]

[Diagrama entidad-relación de Embeddings (SVG)](../999-Adjuntos/er/dat-embeddings.svg) · [PNG](../999-Adjuntos/er/dat-embeddings.png).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const embeddings = createServer(embeddingsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [embeddings] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `dat_embeddings_cache` | `embeddings.cache` | `embeddings/entrada` | `embeddings/s/entradas` | `icache`, `huella`, `modelo`, `dims`, `iproyeccion`, `tipo`, `entidad`, `id`, `vector`, `bytes`, `hits`, `fultimohit`, `fcreado` |
| `dat_embeddings_proyecciones` | `embeddings.proyeccion` | `embeddings/proyeccion` | `embeddings/s/proyecciones` | `iproyeccion`, `modelo`, `dimsorigen`, `dims`, `decimales`, `metodo`, `semilla`, `version`, `fcreado` |
| `dat_embeddings_contadores` | `embeddings.contador` | `embeddings/contador` | `embeddings/s/contadores` | `modelo`, `dims`, `tipo`, `entidad`, `hits`, `misses`, `purgadas`, `factualizado` |
| `dat_embeddings_cursores` | `embeddings.cursor` | `embeddings/cursor` | `embeddings/s/cursores` | `entidad`, `cursor`, `factualizado` |
| `dat_embeddings_usuarios` | `embeddings.usuario` | `embeddings/usuario` | `embeddings/s/usuarios` | `iusuario`, `vector`, `dims`, `modelo`, `preferencias`, `fhactualizado`, `fhinteraccion` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /embeddings/s/entradas | listar (y `?q=` para consultar) |
| GET | /embeddings/entrada/:pk | leer |
| POST | /embeddings/entrada | crear |
| PUT | /embeddings/entrada/:pk | cambiar |
| DELETE | /embeddings/entrada/:pk | borrar |
| GET | /embeddings/s/proyecciones | listar (y `?q=` para consultar) |
| GET | /embeddings/proyeccion/:pk | leer |
| POST | /embeddings/proyeccion | crear |
| PUT | /embeddings/proyeccion/:pk | cambiar |
| DELETE | /embeddings/proyeccion/:pk | borrar |
| GET | /embeddings/s/contadores | listar (y `?q=` para consultar) |
| GET | /embeddings/contador/:pk | leer |
| POST | /embeddings/contador | crear |
| PUT | /embeddings/contador/:pk | cambiar |
| DELETE | /embeddings/contador/:pk | borrar |
| GET | /embeddings/s/cursores | listar (y `?q=` para consultar) |
| GET | /embeddings/cursor/:pk | leer |
| POST | /embeddings/cursor | crear |
| PUT | /embeddings/cursor/:pk | cambiar |
| DELETE | /embeddings/cursor/:pk | borrar |
| GET | /embeddings/s/usuarios | listar (y `?q=` para consultar) |
| GET | /embeddings/usuario/:pk | leer |
| POST | /embeddings/usuario | crear |
| PUT | /embeddings/usuario/:pk | cambiar |
| DELETE | /embeddings/usuario/:pk | borrar |
| POST | `/embeddings/s/embeber` | `embeber` |
| POST | `/embeddings/s/buscar` | `buscar` |
| GET | `/embeddings/s/estadisticas` | `estadisticas` |
| POST | `/embeddings/s/purgar` | `purgar` |
| GET | `/embeddings/s/reglas` | `reglas` |
| POST | `/embeddings/s/alimentar` | `alimentar` |
| POST | `/embeddings/s/usuarios/perfil` | `perfil` |
| POST | `/embeddings/s/usuarios/similares` | `similares` |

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
import { embeddings as embeddingsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const embeddings = createClient(embeddingsPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/dat-embeddings/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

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
