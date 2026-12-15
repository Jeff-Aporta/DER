---
title: Notificaciones · plugin de DER
tags: [plugin, com-notificaciones, der]
aliases: [com-notificaciones, notificaciones]
---

# Notificaciones

Plugin `notificaciones` del dominio **comunicación**. Su carpeta es `src/03-plugins/03-comunicacion/com-notificaciones/` y sus tablas llevan el prefijo del dominio.

## Qué es

Entidades: notificaciones, lecturas, suscripciones, avisos, preferencias, silencios. Las rutas del CRUD las da el core; el plugin sólo añade los procedimientos que son suyos.

## Cuándo usarlo

- Cuando la app necesita esta capacidad en más de un negocio (es transversal).
- Si es sólo de tu app, NO la metas aquí: usa los puntos de extensión (config, campos extra, ganchos `pre*`/`post*`).

## Diagrama

![[er/com-notificaciones.svg]]

[Diagrama entidad-relación de Notificaciones (SVG)](../999-Adjuntos/er/com-notificaciones.svg) · [PNG](../999-Adjuntos/er/com-notificaciones.png).

## Montar

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { notificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";

const notificaciones = createServer(notificacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [notificaciones] });
await router.seed();
```

## Tablas

| Tabla | Entidad | Ruta singular | Ruta plural | Columnas |
|---|---|---|---|---|
| `com_notificaciones` | `notificaciones.notificacion` | `notificacion` | `notificaciones` | `id`, `iusuario`, `iactor`, `actor`, `actores`, `titulo`, `texto`, `tipo`, `verbo`, `enlace`, `tdespacio`, `iref`, `leida`, `vista_en`, `archivada_en`, `expira_en`, `fhcre` |
| `com_lecturas` | `notificaciones.lectura` | `lectura` | `lecturas` | `inotificacion`, `iusuario`, `vista_en`, `leida_en`, `archivada_en`, `fhcre` |
| `com_suscripciones` | `notificaciones.suscripcion` | `suscripcion` | `suscripciones` | `id`, `iusuario`, `canal`, `endpoint`, `claves`, `agente`, `activa`, `fhcre` |
| `com_avisos` | `notificaciones.aviso` | `aviso` | `avisos` | `id`, `iusuario`, `iempresa`, `iapp`, `tipo`, `verbo`, `titulo`, `cuerpo`, `enlace`, `icono`, `actores`, `tdespacio`, `iref`, `prioridad`, `leida_en`, `vista_en`, `archivada_en`, `creada_en`, `origen`, `datos`, `silenciada`, `expira_en` |
| `com_preferencias` | `notificaciones.preferencia` | `preferencia` | `preferencias` | `id`, `iusuario`, `iempresa`, `canal`, `origenes`, `tipos`, `bactivo`, `fhcre`, `fhmod` |
| `com_silencios` | `notificaciones.silencio` | `silencio` | `silencios` | `id`, `iusuario`, `tdespacio`, `iref`, `fhcre` |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/notificaciones/bandeja` | `bandeja` |
| POST | `/notificaciones/leer` | `leer` |
| POST | `/notificaciones/notificar` | `notificar` |
| POST | `/notificaciones/suscribir` | `suscribir` |
| POST | `/notificaciones/desuscribir` | `desuscribir` |
| GET | `/notificaciones/avisos` | `avisos` |
| GET | `/notificaciones/avisos/contador` | `contadorAvisos` |
| GET | `/notificaciones/avisos/resumen` | `resumenAvisos` |
| GET | `/notificaciones/avisos/digest` | `digestAvisos` |
| POST | `/notificaciones/avisos/leer` | `leerAvisos` |
| POST | `/notificaciones/avisos/leer-todas` | `leerTodasAvisos` |
| POST | `/notificaciones/avisos/estado` | `marcarEstado` |
| POST | `/notificaciones/avisos` | `crearAviso` |
| POST | `/notificaciones/purgar` | `purgar` |
| GET | `/notificaciones/preferencias` | `preferencias` |
| PUT | `/notificaciones/preferencias/{canal}` | `guardarPreferencia` |
| DELETE | `/notificaciones/preferencias/{canal}` | `borrarPreferencia` |
| GET | `/notificaciones/silencios` | `silencios` |
| POST | `/notificaciones/silenciar` | `silenciar` |
| POST | `/notificaciones/silenciar/quitar` | `quitarSilencio` |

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
import { notificacionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";

const notificaciones = createClient(notificacionesPlugin, { baseUrl: "/api", headers: auth.headers });
```

## Pruebas

Las pruebas del plugin están en `tests/plugins/com-notificaciones/` y las de la plantilla de esta hoja en `tests/arch/docs-plugins.test.ts`.

## Hermeticidad

La carpeta del plugin es AUTOCONTENIDA: se puede copiar a un repo aparte sin tocar nada de fuera.

- De este plugin, fuera de su carpeta, sólo se importan sus ENTRADAS PÚBLICAS: `index.ts` (la completa) y `client.ts` (la del cliente). `fns/`, `schemas.ts` y `server.ts` son internos.
- Dentro de la carpeta, sus propios ficheros se importan con ruta RELATIVA; el núcleo, la librería compartida y la entrada de otro plugin, con el alias `@Jeff-Aporta/DER/…`.
- El NÚCLEO no conoce plugins: lo que necesita de este plugin lo lee de su `def` (sus renombres de tablas y las migraciones de datos de sus entidades).

## Frontera con la app

Lo TRANSVERSAL va aquí (el modelo, las rutas, el contrato). Lo PARTICULAR de tu app no: sus campos, sus estados, sus reglas y sus textos van en el repo de la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD.

## El modelo y su auditoría

**Qué había** (antes de la auditoría): las notificaciones para todos (`*`) con su contador de no leídas y su bandeja;
las suscripciones de push (`webpush`/`fcm`) con `services.enviarPush`; y la campana por usuario (`com_avisos`) con sus
preferencias por canal y por origen, el contador, la paginación por cursor, la marca de leída y el aviso en vivo
(el evento «notificacion», el de `sis-websocket`).

**Qué se añadió** (el modelo tipo Facebook):

| Pieza | Antes | Ahora |
|---|---|---|
| Destinatario | `iusuario` (o `*` = todos) | igual, y el aviso es por usuario: lo ve sólo él |
| Actores agrupados | un solo `iactor`/`actor` (el nombre) | `actores` (hasta 5, con avatar) y `resumen`: «Ana y 3 más» |
| Verbo | — | `verbo`: lo que hizo el actor (comentó, reaccionó, publicó…) |
| Objeto | `tdespacio`/`iref` sólo en las notificaciones | también en los avisos: el `RefDespacio` del aviso |
| Enlace profundo | `enlace` libre | si no viene, se arma con el objeto: `/<espacio>/<ref>` |
| Estados | `leida` / `leida_en` | vista, leída y archivada (`marcarEstado`: ver, leer, archivar) |
| Contador de no leídas | lo no leído | lo no leído, sin lo archivado, lo silenciado ni lo caducado |
| Preferencias | por canal y por origen | también por tipo (`tipos`): los tipos que el usuario quiere |
| Silenciar | — | `com_silencios`: de un objeto silenciado no llega nada (se guarda, pero no se ve ni cuenta) |
| Digest | — | `digestAvisos`: lo acumulado, agrupado por tipo y origen (lo que se envía en vez de N avisos) |
| Tiempo real | `services.alAviso` o `services.sala.publicar` | igual (el evento «notificacion»), con el filtro de canal, tipo y silencio |
| Expiración | — | `expira_en` y `cfg.expiracion` (días): lo caducado no se ve, no cuenta y `purgar` lo borra |

El MCP del plugin se declara en su `server.ts` (el `ServerPluginDef`), con sus entidades y sus procedimientos reales.

### Los comodines de la campana

Las rutas de la campana se declaran en el JSON transversal con los **comodines** de la gramática: la ruta que las
anuncia se escribe en el espacio de nombres del plugin (`path: "@plural/avisos"`) y las demás la reutilizan
(`path: "$avisos/contador"`, `"$avisos/leer"`, `"$avisos/digest"…`). El motor expande el comodín al `path` de
quien lo declara, así que **la URL servida no cambia**: `$avisos/contador` = `/notificaciones/avisos/contador`.

Los comodines son **herméticos**: sólo valen dentro de este plugin (nunca se ve lo de otro). Y el motor **falla al
cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se repite en un espacio o
si hay un ciclo. El estándar completo está en [[030-Entidades-y-rutas|Entidades y rutas REST]] (sección «Los comodines de
las rutas») y en la spec `50-plugins.md` (W-PLG-148).


## Ver también

- Roles y permisos: [[id-permisos]] · identidad: [[id-identity]] · eventos en vivo: [[sis-websocket]].
- Modelo de datos de todos los plugins: [[060-Modelo-de-datos]] · índice de plugins: [[inventario]].
