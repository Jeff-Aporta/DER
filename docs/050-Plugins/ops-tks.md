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

[Diagrama entidad-relación de Tiquetes (SVG)](../999-Adjuntos/er/ops-tks.svg).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/server.ts";

const tks = createServer(tksServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `ops_tks` | `tks.tk` | `tk` | `tks` | `id`, `iempresa`, `tipo`, `estado`, `flujo`, `paso`, `fhsla`, `titulo`, `contenido`, `jtodo`, `datos`, `prioridad`, `fcha`, `fchaFin`, `bfinalizado`, `fhcre`, `fhact`, `bactivo`, `iusuario`, `iusuarioAsignado`, `jasignados`, `ichat`, `iexterno` |
| `ops_tks_flujos` | `tks.flujo` | `tks/flujo` | `tks/flujos` | `iempresa`, `flujo`, `nombre`, `descripcion`, `pasos`, `bactivo`, `fhcre`, `fhact` |
| `ops_tks_tipos` | `tks.tipo` | `tks/tipo` | `tks/tipos` | `iempresa`, `tipo`, `nombre`, `descripcion`, `estados`, `cierran`, `campos`, `bactivo`, `fhcre`, `fhact` |
| `ops_tks_eventos` | `tks.evento` | `tks/evento` | `tks/eventos` | `id`, `iempresa`, `itk`, `clase`, `estadoAnterior`, `estado`, `iusuario`, `texto`, `datos`, `adjuntos`, `fhcre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | /tks | listar (y `?q=` para consultar) |
| GET | /tk/:pk | leer |
| POST | /tk | crear |
| PUT | /tk/:pk | cambiar |
| DELETE | /tk/:pk | borrar |
| GET | `/tks/mis` | `mis` |
| GET | `/tks/catalogo` | `catalogo` |
| PUT | `/tks/catalogo/{tipo}` | `tipo` |
| GET | `/tks/flujos` | `flujos` |
| PUT | `/tks/flujos/{flujo}` | `flujo` |
| POST | `/tk/{id}/transicion` | `transicion` |
| GET | `/tks/vencidos` | `vencidos` |
| GET | `/tk/{id}/historial` | `historial` |
| POST | `/tk/{id}/asignacion` | `asignacion` |
| POST | `/tk/{id}/adopcion` | `adopcion` |
| POST | `/tk/{id}/estado` | `estado` |
| POST | `/tk/{id}/comentario` | `comentario` |
| GET | `/tks/chat` | `chat` |
| POST | `/tks/clasificar` | `clasificar` |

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

Las pruebas del plugin están en `tests/plugins/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## El alias de ruta

Las rutas de este plugin se declaran en el JSON transversal con el **token del espacio de nombres** `@plural`: su `path` se escribe `@plural/…` y el motor lo expande dentro del plugin. **La URL servida no cambia**: `@plural/mis` = `tks/mis`.

Es **hermético** (el token sólo vale dentro de este plugin) y el motor **falla al cargar** el plugin si un alias se repite, si un `@x/` no existe o si hay un ciclo de alias. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Alias de ruta»).

## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
