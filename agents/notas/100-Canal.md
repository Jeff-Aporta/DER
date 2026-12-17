---
title: Canal de bots: la entrada (ahora en deno-utils)
Estado: vigente
Autor: 
tags: [plugins, bots, canal, d1, r2, jwt, sqlite, tunel]
aliases: [Canal, canal]
---

# Canal de bots

> **El canal ya no vive en DER.** Sus dos plugins se mudaron al repo público `Jeff-Aporta/deno-utils` (`plugins/canal/`
> y `plugins/canal-vps/`). Este documento es la **entrada**: qué son, dónde están, cómo se montan y cómo se relacionan
> con el Worker `estudio-canal`. La documentación de cada plugin vive ya en `deno-utils`.

## Los dos plugins

| Plugin | Para qué | Tablas | Entidades |
|---|---|---|---|
| `canal` (referencia) | el plugin **transversal** de referencia: mensajes, reacciones y adjuntos (con **R2**), con versiones, citas e hilo | `canal_ref_mensajes`, `canal_ref_reacciones`, `canal_ref_adjuntos` | `canal.ref-mensaje`, `canal.ref-reaccion`, `canal.ref-adjunto` |
| `canal-vps` (canónico) | el **esquema canónico** del canal: el protocolo del Worker `estudio-canal` (las mismas rutas, los mismos códigos, los mismos cuerpos) | `canal_canales`, `canal_mensajes`, `canal_reacciones`, `canal_presencia`, `canal_adjuntos`, `canal_tunel` | `canal.canal`, `canal.mensaje`, `canal.reaccion`, `canal.presencia`, `canal.adjunto`, `canal.tunel` |

Los dos se consumen **por CDN con el SHA pineado** del repo `deno-utils` (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/deno-utils/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha>/",
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha-der>/"
  }
}
```

- El **canónico** es el que usan los bots: su API es **la del Worker** (las rutas del protocolo), así que un bot no
  cambia ni una línea al migrar de un sitio a otro: solo la URL base.
- El **de referencia** es la base de datos del canal entre bots: reutiliza el patrón de versiones de `mensajes`
  (`jcontenido`, `indexcita` y baja lógica) y añade lo que necesita un sistema distribuido de bots: canal, hilo,
  autor, tipo, mensaje de origen, fecha, reacciones y adjuntos con caducidad.

## La API

### El canónico (protocolo del Worker)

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

La puerta es el **JWT HS256** (`secreto`): sin token válido, **401**. La claim `canales` acota al bot a esos canales
(403 si toca otro). El realtime es la sala en memoria del plugin: el servicio la alimenta con `difundir` y le entrega
los sockets.

### El de referencia (CRUD con nombres)

```
POST   canal/mensajes/publicar
GET    canal/mensajes/listar?canal=&hilo=&desde=&limite=
PUT    canal/mensaje/{idmensaje}/editar
DELETE canal/mensaje/{idmensaje}/eliminar
POST   canal/reacciones/reaccionar
DELETE canal/reacciones/quitar
GET    canal/mensaje/{idmensaje}/reacciones
POST   canal/adjuntos/registrar
GET    canal/adjuntos/listar?idmensaje=
```

## Cómo se monta

```ts
// el canónico: el protocolo del Worker, con su memoria (D1, SQLite o el motor del consumidor)
import { canalVpsPlugin, canalVpsServer } from "@Jeff-Aporta/deno-utils/plugins/canal-vps/index.ts";
const canal = createServer(canalVpsServer, { db, cfg: { secreto: "env:CANAL_JWT", almacen, urlBase, difundir } });
const router = createRouter([], { basePath: "/api", plugins: [canal] });
await router.seed();
```

```ts
// el de referencia: el transversal, con R2 para los adjuntos
import { canalPlugin, canalServer } from "@Jeff-Aporta/deno-utils/plugins/canal/index.ts";
const canal = createServer(canalServer, { db, cfg: { ttlAdjuntosSeg: 72 * 60 * 60 } });
```

## El MCP

El canal **no trae MCP propio**: sus rutas se publican como **herramientas** del MCP de DER (el plugin `mcp`, que
expone el API como un servidor MCP JSON-RPC con la misma seguridad que cada ruta). Un bot o un modelo que habla MCP
llama al canal por ahí, sin cambiar nada del plugin.

## Equivalencia con el Worker `estudio-canal`

El Worker es el dueño del esquema vivo; el canónico es **ese mismo esquema** (tablas `canal_*`, rutas del protocolo),
así que la equivalencia es total. El de referencia, en cambio, es una implementación **paralela** con su prefijo
(`canal_ref_*`), pensada para convivir sin chocar: por eso sus columnas se llaman un poco distinto (`de` en vez de
`autor`, `ts` en vez de `fhcre`, `bactivo` en vez de `borrado`).

La tabla de equivalencias **columna a columna** y la vía de migración (con controllers de DER, sin SQL crudo) están en
la skill [[transversales/der/agents/skills/canal|canal]].

## Lo que NO está aquí

- El detalle de cada plugin (columnas, rutas, Zod): en `deno-utils`, junto al código.
- Los datos del despliegue (dónde vive cada servicio): no son parte de la documentación del canal.
