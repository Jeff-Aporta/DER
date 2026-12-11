---
title: Atención omnicanal · plugin de DER
tags: [plugin, com-atencion, der]
aliases: [com-atencion, atencion]
---

# Atención omnicanal

Plugin `atencion` del dominio **comunicación**. Su carpeta es `src/03-plugins/03-comunicacion/com-atencion/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: canales, clientes, chats, mensajes, borradores, entrenamientos, calificaciones. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/com-atencion.svg]]

[Diagrama entidad-relación de Atención omnicanal (SVG)](../999-Adjuntos/er/com-atencion.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { atencionServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/server.ts";

const atencion = createServer(atencionServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [atencion] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `com_atencion_canales` | `atencion.canal` | `atencion/canal` | `atencion/canales` | `id`, `iempresa`, `canal`, `icuenta`, `nombre`, `cuenta`, `modo`, `bactivo`, `jdata`, `fhcre` |
| `com_atencion_clientes` | `atencion.cliente` | `atencion/cliente` | `atencion/clientes` | `id`, `iempresa`, `icanal`, `iexterno`, `nombre`, `username`, `idioma`, `jetiquetas`, `icontacto`, `jdata`, `fhprimero`, `fhultimo` |
| `com_atencion_chats` | `atencion.chat` | `atencion/chat` | `atencion/chats` | `id`, `iempresa`, `icanal`, `icliente`, `modo`, `codigo`, `estado`, `fhventana`, `fhultimo`, `fhcre` |
| `com_atencion_mensajes` | `atencion.mensaje` | `atencion/mensaje` | `atencion/mensajes` | `id`, `iempresa`, `ichat`, `direccion`, `origen`, `iusuario`, `tipo`, `texto`, `jcontenido`, `ireply`, `iexterno`, `estado`, `error`, `fhcre` |
| `com_atencion_borradores` | `atencion.borrador` | `atencion/borrador` | `atencion/borradores` | `id`, `iempresa`, `ichat`, `tipo`, `texto`, `jcontenido`, `estado`, `iusuario`, `fhcre`, `fhresuelto` |
| `com_atencion_entrenamientos` | `atencion.entrenamiento` | `atencion/entrenamiento` | `atencion/entrenamientos` | `id`, `iempresa`, `ichat`, `iborrador`, `clase`, `propuesto`, `corregido`, `motivo`, `jcontexto`, `iusuario`, `fhcre` |
| `com_atencion_calificaciones` | `atencion.calificacion` | `atencion/calificacion` | `atencion/calificaciones` | `id`, `iempresa`, `ichat`, `imensaje`, `valor`, `jmotivos`, `comentario`, `fhcre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/atencion/capacidades` | `capacidades` |
| GET | `/atencion/chats` | `chats` |
| GET | `/atencion/mensajes` | `mensajes` |
| POST | `/atencion/enviar` | `enviar` |
| GET | `/atencion/borradores` | `borradores` |
| POST | `/atencion/borradores/resolver` | `resolver` |
| POST | `/atencion/modo` | `modo` |
| GET | `/atencion/entrenamientos` | `entrenamientos` |
| GET | `/atencion/calificacion` | `calificacion` |
| POST | `/atencion/calificar` | `calificar` |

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
import { atencionPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const atencion = createClient(atencionPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## El alias de ruta

Las rutas de este plugin se declaran en el JSON transversal con el **token del espacio de nombres** `@plural`: su `path` se escribe `@plural/…` y el motor lo expande dentro del plugin. **La URL servida no cambia**: `@plural/capacidades` = `atencion/capacidades`.

Es **hermético** (el token sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo de alias. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
