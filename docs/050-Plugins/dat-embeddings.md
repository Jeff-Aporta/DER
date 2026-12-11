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

[Diagrama entidad-relación de Embeddings (SVG)](../999-Adjuntos/er/dat-embeddings.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/server.ts";

const embeddings = createServer(embeddingsServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [embeddings] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `dat_embeddings_cache` | `embeddings.cache` | `embeddings/entrada` | `embeddings/entradas` | `icache`, `huella`, `modelo`, `dims`, `iproyeccion`, `tipo`, `entidad`, `id`, `vector`, `bytes`, `hits`, `fultimohit`, `fcreado` |
| `dat_embeddings_proyecciones` | `embeddings.proyeccion` | `embeddings/proyeccion` | `embeddings/proyecciones` | `iproyeccion`, `modelo`, `dimsorigen`, `dims`, `decimales`, `metodo`, `semilla`, `version`, `fcreado` |
| `dat_embeddings_contadores` | `embeddings.contador` | `embeddings/contador` | `embeddings/contadores` | `modelo`, `dims`, `tipo`, `entidad`, `hits`, `misses`, `purgadas`, `factualizado` |
| `dat_embeddings_cursores` | `embeddings.cursor` | `embeddings/cursor` | `embeddings/cursores` | `entidad`, `cursor`, `factualizado` |
| `dat_embeddings_usuarios` | `embeddings.usuario` | `embeddings/usuario` | `embeddings/usuarios` | `iusuario`, `vector`, `dims`, `modelo`, `preferencias`, `fhactualizado`, `fhinteraccion` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /embeddings/entradas | listar (y `?q=` para consultar) |
| GET | /embeddings/entrada/:pk | leer |
| POST | /embeddings/entrada | crear |
| PUT | /embeddings/entrada/:pk | cambiar |
| DELETE | /embeddings/entrada/:pk | borrar |
| GET | /embeddings/proyecciones | listar (y `?q=` para consultar) |
| GET | /embeddings/proyeccion/:pk | leer |
| POST | /embeddings/proyeccion | crear |
| PUT | /embeddings/proyeccion/:pk | cambiar |
| DELETE | /embeddings/proyeccion/:pk | borrar |
| GET | /embeddings/contadores | listar (y `?q=` para consultar) |
| GET | /embeddings/contador/:pk | leer |
| POST | /embeddings/contador | crear |
| PUT | /embeddings/contador/:pk | cambiar |
| DELETE | /embeddings/contador/:pk | borrar |
| GET | /embeddings/cursores | listar (y `?q=` para consultar) |
| GET | /embeddings/cursor/:pk | leer |
| POST | /embeddings/cursor | crear |
| PUT | /embeddings/cursor/:pk | cambiar |
| DELETE | /embeddings/cursor/:pk | borrar |
| GET | /embeddings/usuarios | listar (y `?q=` para consultar) |
| GET | /embeddings/usuario/:pk | leer |
| POST | /embeddings/usuario | crear |
| PUT | /embeddings/usuario/:pk | cambiar |
| DELETE | /embeddings/usuario/:pk | borrar |
| POST | `/embeddings/embeber` | `embeber` |
| POST | `/embeddings/buscar` | `buscar` |
| GET | `/embeddings/estadisticas` | `estadisticas` |
| POST | `/embeddings/purgar` | `purgar` |
| GET | `/embeddings/reglas` | `reglas` |
| POST | `/embeddings/alimentar` | `alimentar` |
| POST | `/embeddings/usuarios/perfil` | `perfil` |
| POST | `/embeddings/usuarios/similares` | `similares` |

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

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## El alias de ruta

Las rutas de este plugin se declaran en el JSON transversal con el **token del espacio de nombres** `@plural`: su `path` se escribe `@plural/…` y el motor lo expande dentro del plugin. **La URL servida no cambia**: `@plural/embeber` = `embeddings/embeber`.

Es **hermético** (el token sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo de alias. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
