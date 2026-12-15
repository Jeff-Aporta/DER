---
title: Tiquetes · plugin de DER
tags: [plugin, ops-tks, der]
aliases: [ops-tks, tks]
---

# Tiquetes

Plugin `tks` del dominio **operación y soporte**. Su carpeta es `src/03-plugins/05-operacion-y-pagos/ops-tks/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: tks, flujos, tipos, eventos. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/ops-tks.svg]]

[Diagrama entidad-relación de Tiquetes (SVG)](../999-Adjuntos/er/ops-tks.svg) · [PNG](../999-Adjuntos/er/ops-tks.png).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

const tks = createServer(tksServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `ops_tks` | `tks.tk` | `tk` | `tks/s` | `id`, `iempresa`, `tipo`, `estado`, `flujo`, `paso`, `fhsla`, `titulo`, `contenido`, `jtodo`, `datos`, `prioridad`, `fcha`, `fchaFin`, `bfinalizado`, `fhcre`, `fhact`, `bactivo`, `iusuario`, `iusuarioAsignado`, `jasignados`, `ichat`, `iexterno` |
| `ops_tks_flujos` | `tks.flujo` | `tks/flujo` | `tks/s/flujos` | `iempresa`, `flujo`, `nombre`, `descripcion`, `pasos`, `bactivo`, `fhcre`, `fhact` |
| `ops_tks_tipos` | `tks.tipo` | `tks/tipo` | `tks/s/tipos` | `iempresa`, `tipo`, `nombre`, `descripcion`, `estados`, `cierran`, `campos`, `bactivo`, `fhcre`, `fhact` |
| `ops_tks_eventos` | `tks.evento` | `tks/evento` | `tks/s/eventos` | `id`, `iempresa`, `itk`, `clase`, `estadoAnterior`, `estado`, `iusuario`, `texto`, `datos`, `adjuntos`, `fhcre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /tks/s | listar (y `?q=` para consultar) |
| GET | /tk/:pk | leer |
| POST | /tk | crear |
| PUT | /tk/:pk | cambiar |
| DELETE | /tk/:pk | borrar |
| GET | `/tks/s/mis` | `mis` |
| GET | `/tks/s/catalogo` | `catalogo` |
| PUT | `/tks/s/catalogo/{tipo}` | `tipo` |
| GET | `/tks/s/flujos` | `flujos` |
| PUT | `/tks/s/flujos/{flujo}` | `flujo` |
| POST | `/tk/{id}/transicion` | `transicion` |
| GET | `/tks/s/vencidos` | `vencidos` |
| GET | `/tk/{id}/historial` | `historial` |
| POST | `/tk/{id}/asignacion` | `asignacion` |
| POST | `/tk/{id}/adopcion` | `adopcion` |
| POST | `/tk/{id}/estado` | `estado` |
| POST | `/tk/{id}/comentario` | `comentario` |
| GET | `/tks/s/chat` | `chat` |
| POST | `/tks/s/clasificar` | `clasificar` |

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
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

const tks = createClient(tksPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/ops-tks/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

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
