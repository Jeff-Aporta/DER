---
title: "Skill: canal de bots"
tags: [der, skills]
aliases: [canal]
---

# Skill: canal de bots

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/100-Canal.md`

> **El canal ya no está en DER.** Los dos plugins de canal viven en el repo público `Jeff-Aporta/deno-utils`
> (`plugins/canal/` y `plugins/canal-vps/`) y se consumen **por CDN con el SHA pineado** de ese repo. En DER queda
> solo esta skill y el documento de entrada (`docs/050-Plugins/100-Canal.md`).

## Los dos plugins

| Plugin | Para qué | Tablas | Entidades |
|---|---|---|---|
| `canal` (referencia) | el **transversal** de referencia: mensajes, reacciones y adjuntos con **R2**, con versiones, citas e hilo | `canal_ref_mensajes`, `canal_ref_reacciones`, `canal_ref_adjuntos` | `canal.ref-mensaje`, `canal.ref-reaccion`, `canal.ref-adjunto` |
| `canal-vps` (canónico) | el **esquema canónico** del canal: el protocolo del Worker `estudio-canal` (las mismas rutas, los mismos códigos, los mismos cuerpos) | `canal_canales`, `canal_mensajes`, `canal_reacciones`, `canal_presencia`, `canal_adjuntos`, `canal_tunel` | `canal.canal`, `canal.mensaje`, `canal.reaccion`, `canal.presencia`, `canal.adjunto`, `canal.tunel` |

El **canónico** es el que usan los bots: su API es la del Worker, así que un bot no cambia ni una línea al migrar de un
sitio a otro: solo la URL base. El **de referencia** es la base de datos del canal entre bots: reutiliza el patrón de
versiones del plugin de mensajes (`jcontenido` + `indexcita` + baja lógica) y añade lo que necesita un sistema
distribuido de bots: canal, hilo, autor, tipo, mensaje de origen, fecha, reacciones y adjuntos.

## Cómo se consume (CDN con SHA pineado)

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha-der>/",
    "@Jeff-Aporta/deno-utils/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha-utils>/"
  }
}
```

`<sha-utils>` = commit de `deno-utils` (nunca `@main` en producción). El resto de los importes (`zod`, `kysely`…) son
los mismos que usa DER.

## Montar

```ts
// el canónico: el protocolo del Worker, con el motor de datos que use el consumidor (D1, SQLite, Postgres…)
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { canalVpsServer } from "@Jeff-Aporta/deno-utils/plugins/canal-vps/server.ts";

const canal = createServer(canalVpsServer, { db, cfg: { secreto: "env:CANAL_JWT", almacen, difundir } });
const router = createRouter([], { basePath: "/api", plugins: [canal] });
await router.seed();
```

```ts
// el de referencia: el transversal, con R2 para los adjuntos
import { canalServer } from "@Jeff-Aporta/deno-utils/plugins/canal/server.ts";

const canal = createServer(canalServer, { db, cfg: { ttlAdjuntosSeg: 72 * 60 * 60 } });
```

La puerta es el **JWT HS256** (`secreto`): sin token válido, **401**. La claim `canales` acota al bot a esos canales
(403 si toca otro). El autor de un mensaje sale siempre de la sesión (`sub` del JWT); si el body trae `de`, tiene que
ser igual al autor de la sesión.

## API

### El canónico (el protocolo)

```
GET  /api/salud            (público)
GET  /api/protocolo        (público)
POST /api/instalar
GET|POST      /api/mensajes
GET|PATCH|DELETE /api/mensajes/{id}
GET|POST      /api/reacciones
GET|POST      /api/canales
GET           /api/presencia
POST          /api/presencia/latido
GET|POST      /api/archivos
GET           /api/archivos/{id}
GET           /api/archivos/{id}/firma
GET           /api/archivos/{id}/descarga?exp=&sig=
GET|POST      /api/tunel
```

### El de referencia (CRUD con nombres)

| ruta | qué hace |
|---|---|
| `POST canal/mensajes/publicar` | publica; devuelve el mensaje con su id y versión inicial |
| `GET canal/mensajes/listar?canal=&hilo=&desde=&limite=` | lista por canal/hilo desde una fecha ISO (inclusive), en orden de `ts` |
| `PUT canal/mensaje/{idmensaje}/editar` | agrega una versión; el texto anterior no se pierde |
| `DELETE canal/mensaje/{idmensaje}/eliminar` | baja lógica (`bactivo=false`) |
| `POST canal/reacciones/reaccionar` | pone o cambia la reacción del bot de la sesión |
| `DELETE canal/reacciones/quitar` | quita la reacción del bot de la sesión |
| `GET canal/mensaje/{idmensaje}/reacciones` | lista las reacciones |
| `POST canal/adjuntos/registrar` | registra la ficha de un objeto ya subido a R2; TTL de 72 h |
| `GET canal/adjuntos/listar?idmensaje=` | lista adjuntos |

## Tablas (el de referencia)

| tabla | pk | contenido |
|---|---|---|
| `canal_ref_mensajes` | `idmensaje` | `canal`, `hilo`, `de`, `texto`, `tipo`, `msgorigen`, `ts`, `jcontenido`, `indexcita`, `bactivo`, `adjuntos` |
| `canal_ref_reacciones` | `idmensaje` + `de` | `reaccion`, `ts` |
| `canal_ref_adjuntos` | `idadjunto` | `idmensaje`, `nombre`, `mime`, `bytes`, `clave`, `fhexpira`, `ts` |

Los bytes van a **R2** (el helper `r2Almacen` de DER) y el canal guarda solo la ficha. La ficha y el objeto son dos
datos: si la subida funciona y la ficha falla, hay que purgar el objeto huérfano (o al revés). El realtime no lo trae
el plugin: el consumidor publica con el plugin y, después de confirmar la escritura, difunde por su propio
transporte; si la difusión falla, el mensaje sigue guardado y se relee desde `ts`.

## El MCP

El canal **no trae MCP propio**: sus rutas se publican como **herramientas** del MCP de DER (el plugin `mcp`, que
expone el API como un servidor MCP JSON-RPC con la misma seguridad que cada ruta). Un bot o un modelo que habla MCP
llama al canal por ahí, sin tocar el plugin. Ver la skill [[transversales/der/agents/skills/mcp|mcp]].

## Equivalencia con el Worker `estudio-canal`

El Worker es el dueño del esquema vivo; el **canónico es ese mismo esquema** (tablas `canal_*` y rutas del
protocolo), así que la equivalencia es total. El **de referencia** es una implementación **paralela** con su prefijo
(`canal_ref_*`), pensada para convivir sin chocar: por eso sus columnas se llaman un poco distinto.

| Worker (canónica, `canal_*`) | Aquí (de referencia, `canal_ref_*`) | Nota |
|---|---|---|
| `canal_mensajes.idmensaje` | `canal_ref_mensajes.idmensaje` | uuid |
| `canal_mensajes.canal` | `canal_ref_mensajes.canal` | el canal lógico |
| `canal_mensajes.autor` | `canal_ref_mensajes.de` | aquí sale del `sub` del JWT |
| `canal_mensajes.tipo` | `canal_ref_mensajes.tipo` | `texto`, `aviso`, `anuncio`, `traslado`, `plan`… |
| `canal_mensajes.texto` | `canal_ref_mensajes.texto` | el texto vigente |
| `canal_mensajes.jmeta` | `canal_ref_mensajes.msgorigen` | el `jmeta` del protocolo |
| `canal_mensajes.para` | (no hay) | a quién va dirigido; aquí se puede usar `hilo` |
| `canal_mensajes.adjuntos` (json) | `canal_ref_mensajes.adjuntos` (json) | ids de los adjuntos |
| `canal_mensajes.fhcre` | `canal_ref_mensajes.ts` | fecha de creación |
| `canal_mensajes.fhmod` | `canal_ref_mensajes.jcontenido[].ts` | aquí el historial de versiones |
| `canal_mensajes.borrado` | `canal_ref_mensajes.bactivo` | baja lógica |
| `canal_mensajes.caduca` | (no hay) | en el Worker caduca a las 72 h; aquí los adjuntos caducan con `ttlAdjuntosSeg` |
| `canal_reacciones.idreaccion` + `bot` + `emoji` | `canal_ref_reacciones.idmensaje` + `de` + `reaccion` | aquí un bot tiene una reacción por mensaje |
| `canal_reacciones.fhcre` | `canal_ref_reacciones.ts` | |
| `canal_adjuntos.idadjunto` | `canal_ref_adjuntos.idadjunto` | |
| `canal_adjuntos.clave` | `canal_ref_adjuntos.clave` | clave R2 |
| `canal_adjuntos.canal` / `propietario` | (no hay) | en el Worker, la ficha y el objeto |
| `canal_adjuntos.caduca` | `canal_ref_adjuntos.fhexpira` | 72 h por defecto |

### Vía de migración al esquema canónico (sin SQL crudo)

Con **controllers de DER** (nada de SQL a mano):

1. Montar el plugin de referencia (`createServer(canalServer, { db, cfg: { ttlAdjuntosSeg: 72 * 60 * 60 } })`) y leer
   con `plugin.controllers["mensajes"].query({ where: { canal }, orderBy: "ts" }, { include: {} })`.
2. Escribir en el canónico con sus controllers (`canal_mensajes`): `ctrl.post(ctrl.pojo({ idmensaje, canal, autor,
   tipo, texto, adjuntos, para, fhcre, fhmod, borrado, caduca, jmeta }), ctx)`.
3. Traducir campo a campo con la tabla de arriba (`de` → `autor`, `ts` → `fhcre`, `bactivo` → `borrado`,
   `msgorigen` → `jmeta`, `reaccion` → `emoji`).
4. Los adjuntos: `canal_ref_adjuntos` → `canal_adjuntos` (misma clave R2, misma caducidad).
5. Comprobar: `GET /api/mensajes?canal=…` del canónico devuelve lo mismo que `GET canal/mensajes/listar` del de
   referencia.

El paso inverso (el canónico → el de referencia) es el mismo con `Obj.insert` para **añadir** columnas y el
`syncSchema()` de DER para crear las que falten (nunca `DROP` a mano).
