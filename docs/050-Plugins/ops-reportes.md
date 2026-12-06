---
title: Reportes · plugin de DER
tags: [plugin, ops-reportes, der]
aliases: [ops-reportes, reportes]
---

# Reportes

Plugin `reportes` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/05-operacion-y-pagos/ops-reportes/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: reportes. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/ops-reportes.svg]]

[Diagrama entidad-relación de Reportes (SVG)](../999-Adjuntos/er/ops-reportes.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { reportesServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-reportes/server.ts";

const reportes = createServer(reportesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [reportes] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `ops_reportes` | `reportes.reporte` | `reportes_reporte` | `reportes_reportes` | `id`, `iempresa`, `origin`, `idorigin`, `ambito`, `tipo`, `motivo`, `correccion`, `severidad`, `jcontexto`, `autor`, `estado`, `atendido_por`, `ftoma`, `javance`, `iaplicador`, `resultado`, `fhcre`, `fhcierre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/reportes/reportar` | `reportar` |
| GET | `/reportes/cola` | `cola` |
| GET | `/reportes/de` | `de` |
| POST | `/reportes/tomar` | `tomar` |
| POST | `/reportes/avance` | `avance` |
| POST | `/reportes/soltar` | `soltar` |
| POST | `/reportes/cerrar` | `cerrar` |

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
import { reportesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-reportes/index.ts";

const reportes = createClient(reportesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
