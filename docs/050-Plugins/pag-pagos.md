---
title: Pagos · plugin de DER
tags: [plugin, pag-pagos, der]
aliases: [pag-pagos, pagos]
---

# Pagos

Plugin `pagos` del dominio **pagos**. Su carpeta es `src/03-plugins/05-operacion-y-pagos/pag-pagos/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: intentos, eventos. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/pag-pagos.svg]]

[Diagrama entidad-relación de Pagos (SVG)](../999-Adjuntos/er/pag-pagos.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { pagosServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/server.ts";

const pagos = createServer(pagosServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [pagos] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `pag_intentos` | `pagos.intento` | `pagos/intento` | `pagos/intentos` | `ipago`, `iapp`, `itiquete`, `monto`, `moneda`, `metodo`, `banco`, `proveedor`, `estado`, `referencia`, `url_pago`, `comprobante`, `jdatos`, `fhcre`, `fhact`, `medio_pago`, `txn_id`, `fh_pago`, `motivo`, `numero_comprobante` |
| `pag_eventos` | `pagos.evento` | `pagos/evento` | `pagos/eventos` | `id`, `iapp`, `ipago`, `clase`, `estadoAnterior`, `estado`, `datos`, `fhcre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/pagos/intento` | `crearIntento` |
| GET | `/pagos/intento/{referencia}` | `consultaIntento` |
| GET | `/pagos/intento/{referencia}/historial` | `historialIntento` |
| GET | `/pagos/intento/{referencia}/comprobante` | `comprobanteIntento` |
| POST | `/pagos/comprobante` | `subirComprobante` |
| POST | `/pagos/verificar` | `verificarPago` |
| POST | `/pagos/webhook/{proveedor}` | `webhookPago` |
| GET | `/pagos` | `listarPagos` |
| POST | `/pagos/simular/{ipago}` | `simularPago` |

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
import { pagosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";

const pagos = createClient(pagosPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## El alias de ruta

Las rutas de este plugin se declaran en el JSON transversal con el **token del espacio de nombres** `@plural`: su `path` se escribe `@plural/…` y el motor lo expande dentro del plugin. **La URL servida no cambia**: `@plural/intento` = `pagos/intento`.

Es **hermético** (el token sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo de alias. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
