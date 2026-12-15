---
title: Disparadores · plugin de DER
tags: [plugin, sis-disparadores, der]
aliases: [sis-disparadores, disparadores]
---

# Disparadores

Plugin `disparadores` del dominio **sistema**. Su carpeta es `src/03-plugins/01-sistema/sis-disparadores/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: disparadores. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/sis-disparadores.svg]]

[Diagrama entidad-relación de Disparadores (SVG)](../999-Adjuntos/er/sis-disparadores.svg) · [PNG](../999-Adjuntos/er/sis-disparadores.png).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { disparadoresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";

const disparadores = createServer(disparadoresServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [disparadores] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `sis_disparadores` | `disparadores.disparador` | `disparador` | `disparadores` | `nombre`, `entidad`, `ultimo_id`, `ultima_fecha`, `ultima_entrega`, `entregas`, `fhcre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/disparadores/ejecutar` | `ejecutarDisparadores` |
| GET | `/disparadores/estado` | `estadoDisparadores` |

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
import { disparadoresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/index.ts";

const disparadores = createClient(disparadoresPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/01-sistema/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Hermeticidad

La carpeta del plugin es AUTOCONTENIDA: se puede copiar a un repo aparte sin tocar nada de fuera.

- De este plugin, fuera de su carpeta, sólo se importan sus ENTRADAS PÚBLICAS: `index.ts` (la completa) y `client.ts` (la del cliente). `fns/`, `schemas.ts` y `server.ts` son internos.
- Dentro de la carpeta, sus propios ficheros se importan con ruta RELATIVA; el núcleo, la librería compartida y la entrada de otro plugin, con el alias `@Jeff-Aporta/DER/…`.
- El NÚCLEO no conoce plugins: lo que necesita de este plugin lo lee de su `def` (sus renombres de tablas y las migraciones de datos de sus entidades).

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## Ejemplo de consumo: errores → tanda de 15 min → lanzar-agente → al resolver borra el error

```ts
const disparadores = createServer(disparadoresServer, {
  db,
  cfg: {
    disparadores: [
      {
        nombre: "errores-al-agente",
        entidad: "errores",
        filtro: { estado: "abierto" },
        ventanaMin: 15,
        accion: {
          tipo: "lanzar-agente",
          instrucciones: "Atiende los errores de la tanda y borra los que resuelvas.",
          modelo: "el-modelo-del-consumidor",
          comando: "el-comando-del-consumidor",
          cwd: "D:/trabajo/api",
          tiempoMaximoMs: 600000,
        },
        alResolver: async (lote) => { await borrarErroresResueltos(lote.registros); },
      },
    ],
  },
  services: { agente: miAdaptador },
});
```

| Pieza | Qué decide el consumidor |
|---|---|
| La entidad y el filtro | qué se mira (`errores`, sólo los `abiertos`) |
| La ventana | cada cuánto se agrupa (15 min) |
| La acción | la tool «lanzar-agente» (o una función sua) con sus instrucciones, su modelo, su comando y su tiempo máximo |
| El gancho `alResolver` | qué se hace al terminar (aquí: borrar el error atendido) |
| El adaptador (`services.agente`) | quién lanza el agente: DER no lanza nada |

El plugin `errores` no depende de este: lo mira como cualquier otra entidad.


## La atención de reportes del admin de la API (la receta)

Ésta es **la** forma de atender los reportes de una API: no hay umbrales, ni lotes propios, ni pila de medianoche, ni
temporizadores del consumidor. La ventana y el cursor son de aquí, y el chequeo preventivo (el sistema de salud de ISWC)
entra por la misma puerta (`POST errores/reportar`).

| Pieza | Quién la pone | Para qué |
|---|---|---|
| La entidad y el filtro | la app | qué se mira (los `errores` `abiertos`) |
| La ventana (`ventanaMin`) | la app | cada cuánto se agrupa (15 min por defecto) |
| El cursor | el plugin | qué es «lo nuevo» (sólo lo que llega después) |
| La acción `lanzar-agente` | la app | las instrucciones, el modelo, el comando y el tiempo máximo |
| El adaptador (`services.agente`) | la app | quién lanza el agente (DER no lanza nada) |
| El gancho `alResolver` | la app | qué se hace al terminar (borrar lo atendido) |

**Los ids en base 36** (la pk de los errores) se comparan por su **número**, no por su texto: el texto base 36 no ordena
(«10» va después de «9»). Quien consume la tanda usa el id tal cual (texto).

**Quien atiende toma los errores uno a uno** (`POST error/{id}/tomar`, atómico): el lote lo agrupa la ventana, no el
consumidor.

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
