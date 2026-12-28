---
title: Propuesta: que sistemas recurrentes se abstraen en DER
Estado: propuesta
Autor: 
tags: [general, plugins, propuesta, transversal]
aliases: [Propuesta-Plugins-Transversales, propuesta-plugins-transversales]
---

# Propuesta: que sistemas recurrentes se abstraen en DER

> **Esto es una PROPUESTA, no una implementacion.** No se ha escrito codigo: lo que se pide al autor es
> un **si/no por sistema** (y el orden). Cada plugin nuevo se implementa en su propio encargo, con su
> spec (WHAT) y sus pruebas.
>
> **Excepcion (ya implementada)**: el **registro de plugins** (`dat-plugins`, la seccion 5) si lo esta: el
> autor lo pidio y ya vive en `src/03-plugins/04-datos/dat-plugins/`.

## 1. Por que esta hoja

El ecosistema crecio por capas: el CRM (`api-crm`), el cliente (`muestralo-cli`), los bots (`muestralo-tg`,
`muestralo-wpp`) y las apps de cada negocio. Lo que se repitio en dos o mas sitios se quedo **copiado**
en cada app. DER es el sitio donde vive lo transversal: lo que se usa en **2 o mas apps**, o lo que esta
**duplicado** (el mismo codigo, estilo o logica en dos sitios, aunque sea en la misma app).

La regla que decide donde cae cada cosa:

| Que se repite | Donde vive |
|---|---|
| **Datos o API** (entidad, schema, controller, webhook, integracion con un proveedor, logica de negocio) | **DER**, como plugin de proposito general (`src/03-plugins/`) |
| **UI** (componente, paleta, estilo, layout, plugin de front) | **iswc-base**, registrada en `scripts/plugins.json` |

Si tiene las dos caras se parte: el contrato y los datos en DER, el componente que lo pinta en iswc-base.

## 2. Lo que DER YA tiene (no se propone otra vez)

Inventario completo de `src/03-plugins/` (una propuesta no puede repetir lo que ya esta):

| Plugin | Que trae | Skill |
|---|---|---|
| `id-identity` | usuarios, sesiones, JWT | `agents/skills/identity.md` |
| `id-permisos` | RBAC: roles, acciones, matriz | `agents/skills/permisos.md` |
| `com-mensajes` | los mensajes | `agents/skills/mensajes.md` |
| `com-reacciones` | reacciones a un mensaje | `agents/skills/reacciones.md` |
| `com-calificaciones` | calificaciones | `agents/skills/calificaciones.md` |
| `com-notificaciones` | bandeja, avisos, preferencias, suscripciones push | `agents/skills/notificaciones.md` |
| `com-atencion` | atencion omnicanal (WhatsApp y Telegram, modo entrenamiento) | `agents/skills/atencion.md` |
| `pag-pagos` | pagos: intento por app, 3 metodos, 4 adaptadores, webhook firmado | `agents/skills/pagos.md` |
| `ops-tks` | tiquetes (el tablero kanban y el tiquete de negocio) | `agents/skills/tks.md` |
| `sis-errores` | errores: el middleware global, los reportes y su ciclo de vida | `agents/skills/errores.md` |
| `sis-disparadores` | disparadores: las tandas de registros nuevos y la tool «lanzar-agente» | `agents/skills/disparadores.md` |
| `ops-penalizaciones` | penalizaciones | `agents/skills/penalizaciones.md` |
| `dat-archivos` | gestion de archivos (los bytes) | `agents/skills/archivos.md` |
| `dat-embeddings` | cache de embeddings y perfil de usuario | `agents/skills/embeddings.md` |
| `dat-cdn` | compartir carpetas por HTTP | `agents/skills/cdn.md` |
| `dat-cuturl` | acortador de URLs | `agents/skills/cuturl.md` |
| `dat-plugins` | el registro de los plugins que una app adopta (manifiesto, hash, SHA, token de app y permisos) | `agents/skills/dat-plugins.md` |
| `dat-rag` | RAG (indices y busqueda) | `agents/skills/rag.md` |
| `sis-apps` | las apps y sus datos | `agents/skills/apps.md` |
| `sis-mcp` | el API publicado como herramientas de un modelo (MCP) | `agents/skills/mcp.md` |
| `sis-voz` | voz | `agents/skills/voz.md` |
| `sis-historial` | historial de acciones: quién hizo cada cosa, desde dónde y qué cambió | `agents/skills/historial.md` |
| `sis-vistas` | vistas por plantilla (`GET /views/<nombre>`) | `agents/skills/vistas.md` |
| `id-roles` | roles globales y por app | `agents/skills/roles.md` |
| `sis-websocket` | el WebSocket del servidor | `agents/skills/plugins.md` |
| `car-carritos` | el carrito de venta (un carrito por cliente y conversacion, sus lineas, sus totales y su estado) | `agents/skills/plugins.md` |

> **El canal ya no esta en DER**: los plugins `canal` (referencia) y `canal-vps` (canonico) se mudaron al repo publico
> `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`). La entrada: `agents/skills/canal.md`.

De lo que hay aqui, lo que **no** esta resuelto (y por eso sale en la seccion 3):

| Sistema | En DER | Que falta |
|---|---|---|
| **pagos** | `pag-pagos` | el link de pago como entidad, la conciliacion, las llaves BYOK cifradas, la anulacion, la comision y las suscripciones (fila 3.1) |
| **notificaciones** | `com-notificaciones` | el **envio** de web-push (fila 3.5) |
| **embeddings** | `dat-embeddings` | migrar las copias de `api-crm` y `api-avatar` |
| **whatsapp** | el canal (que ya vive en el repo `deno-utils`) | que las apps lo **usen** y borren su copia (fila 3.3) |

## 3. Lo que se repite de verdad hoy (propuesta, por orden)

### 3.1 Pagos: la cola que se ha quedado en las apps

| | |
|---|---|
| **Apps** | `api-crm` (el CRM) y `muestralo-cli` (el cliente) |
| **Evidencia** | `api-crm/src/`: `pagos-wompi.ts`, `wompi-cliente.ts`, `pagos-llaves.ts`, `pagos-anulacion.ts`, `pagos-secretos.ts`, `pagos-asistente.ts`, `pagos-vista.ts`, `rutas-pagos.ts`, `suscripciones.ts`, `rutas-suscripciones.ts` · el cliente lleva su propia parte en `src/js/dominio/pago.ts`, `src/js/components/m2/m2-pago.ts` y `m2-checkout.ts` |
| **Lo que hay en DER** | `pag-pagos`: el **intento** de pago (por app), 3 metodos, 4 adaptadores y el webhook firmado |
| **Lo que NO esta y se repite** | (a) el **link de pago** como entidad (hoy es solo la columna `url_pago` del intento); (b) la **conciliacion** (cruzar lo que dice el proveedor con lo que dice la app); (c) las **llaves BYOK cifradas** (hoy van en `cfg` en claro, con `"env:NOMBRE"`); (d) la **anulacion**; (e) la **comision** (`comision(estrategia, monto, cfg)`, hoy en `00-common` y repetida en las dos apps); (f) las **suscripciones** (planes + cron + cobro por link) |
| **Propuesta** | un plugin `pag-cobro` (o ampliar `pag-pagos`) con: `link de pago` como entidad, `conciliacion` como verbo, `comision` como funcion transversal, `suscripciones` como plugin propio, y las **llaves cifradas** como una utilidad de `00-common` |
| **Coste** | alto: toca `api-crm` (que hoy tiene la logica de Wompi, ~4.000 lineas) y el cliente; exige mover la logica a un sitio y **borrar la copia** de la app |
| **Fuera de alcance** | la UI del checkout (es de `iswc-base`/la app), el negocio de cada app (queAPP, que precio), las llaves de la app |

### 3.2 QR: el mismo generador en dos sitios

| | |
|---|---|
| **Apps** | `api-crm` (`src/qr.ts`, `src/qr-png.ts`) y el cliente (7 ficheros con `qr`) |
| **Evidencia** | `api-crm/src/qr.ts` + `api-crm/src/qr-png.ts`; en el cliente, el mismo patron en `src/js/` |
| **Lo que hay en DER** | nada |
| **Propuesta** | un plugin `dat-qr` (payload + PNG/SVG) en DER, con **una** implementacion; las apps lo consumen por CDN con SHA pinneado |
| **Coste** | bajo: son dos ficheros y un contrato de payload |
| **Fuera de alcance** | el componente que lo dibuja (UI, `iswc-base`) |

### 3.3 WhatsApp: el cliente en vez del plugin

| | |
|---|---|
| **Apps** | `api-crm` (48 ficheros con `whatsapp`), el cliente (15), el bot `muestralo-tg` (2) |
| **Evidencia** | `api-crm/src/` tiene su propio cliente de WhatsApp en vez de usar el plugin de canal |
| **Lo que hay** | el plugin de canal, que salio de DER al repo publico `Jeff-Aporta/deno-utils` |
| **Propuesta** | **no crear nada**: que `api-crm` **consuma** el plugin de canal (desde `deno-utils`) y borre su copia (la regla: "un solo sitio donde vive la logica: la app no deja una copia") |
| **Coste** | medio: es una migracion, no un plugin nuevo |
| **Fuera de alcance** | la logica de cada app (que se responde en cada numero) |

### 3.4 Telegram: el cliente en vez del plugin

| | |
|---|---|
| **Apps** | `api-crm` (9 ficheros) y el bot `muestralo-tg` (12) |
| **Propuesta** | igual que 3.3: un solo adaptador en el canal (el de `deno-utils`); el bot de Telegram lo consume |
| **Coste** | medio |
| **Fuera de alcance** | la bandeja de administracion del bot (es del bot) |

### 3.5 web-push: el envio, no la suscripcion

| | |
|---|---|
| **Apps** | `api-peon` tiene su propio envio (esta en el PC, no en este nodo) |
| **Lo que hay en DER** | `com-notificaciones` guarda la **suscripcion** (`canal: webpush\|fcm`, `endpoint`, `claves`), pero **no envia** |
| **Propuesta** | un `enviarWebpush` en `com-notificaciones` (o en `dat-`), con el **envio** como parte del plugin de notificaciones |
| **Coste** | bajo-medio |
| **Fuera de alcance** | los mensajes de la app |

### 3.6 Adaptadores comunes: R2 y Telegram

| | |
|---|---|
| **Evidencia** | el cliente de R2 y el de Telegram estan en las apps, no en DER (`tests/plugins/dat-archivos/r2.test.ts` cubre lo que DER ya tiene de R2) |
| **Propuesta** | un solo sitio por adaptador, con el mismo patron que `dat-cdn` y el plugin de canal |
| **Coste** | bajo por adaptador |

## 4. Lo que NO se propone (y por que)

| Sistema | Por que no |
|---|---|
| **comision** como entidad | no es un dato que se guarde: es una funcion del importe. Va en `00-common` (ya esta ahi) y la app la usa, no la copia |
| **conciliacion** | se propone **dentro** de 3.1, no aparte: son dos filas de la misma tabla de pagos |
| **idempotencia de webhook por clave** | hoy el webhook deduplica **por estado**; la idempotencia por clave existe en WhatsApp, atencion, tiquetes y catalogo, pero es **por dominio**: no es transversal todavia |
| **envio de web-push** | se propone en 3.5 |
| **suscripciones de pago** | las "suscripciones" que hay hoy son el push del usuario: no es lo mismo que una suscripcion de pago (se propone en 3.1) |

## 5. Plugins entre apps: el registro de plugins (`dat-plugins`, YA IMPLEMENTADO)

| | |
|---|---|
| **El problema** | un plugin que consume mas de una app (por ejemplo el de pagos, `wompi`) llega como un `import` clavado en el codigo: nadie sabe de que commit salio, nadie verifica que el contenido sea el que se espera y "esta app puede usar este plugin" no esta en ningun sitio |
| **Lo que hay en DER** | antes nada: cada app traia su copia (o su `import` a pelo) |
| **Lo que se implemento** | el plugin `dat-plugins` (`src/03-plugins/04-datos/dat-plugins/`): el **manifiesto** de un plugin (que es, de donde sale, su SHA, su hash y a que apps se concede), la **verificacion de integridad** (el hash sha-256 del contenido se comprueba ANTES de admitirlo), la **identidad de las apps** (un JWT HS256 con `tipo: "app"`) y los **permisos cerrados por defecto** (`cfg.apps`: lo que no esta concedido, no se carga), con **auditoria** de cada carga |
| **Lo que NO hace** | no descarga ni ejecuta el plugin (eso es del consumidor), no decide que plugins existen (el manifiesto lo dice quien los publica) y no reemplaza al `import` del codigo propio de cada app |
| **Coste** | bajo: es un plugin mas (una tabla, tres rutas y un MCP) |
| **Fuera de alcance** | el contenido del plugin (es del repo que lo publica) y el pin por SHA de DER (lo pone el consumidor) |

### Como lo adopta `muestralo-wompi-api`

`muestralo-wompi-api` publica el plugin `wompi` y su **manifiesto** (el mismo patron que el `scripts/plugins.json`
del kit: `app`, `repo`, `rama`, `prefijo`, `privado`, `sha`, `tags`, `manifiesto`, `ruta`, `loader`):

```json
{ "plugins": [{ "app": "muestralo-wompi-api", "repo": "Jeff-Aporta/muestralo-wompi", "rama": "main", "prefijo": "wompi", "privado": true, "sha": "<40 hex>", "tags": ["pagos"], "manifiesto": "plugin.json", "ruta": "dist/plugin.js", "loader": "dist/loader.js" }] }
```

La app que lo consume (el CRM, por ejemplo) **no lo importa a pelo**: lo carga por el manifiesto.

1. pide el manifiesto a `muestralo-wompi-api` (o lo tiene en su configuracion);
2. llama a `POST plugins/cargar` con `{ nombre, origen, url | api, sha, hash, … }` y **su token de app** (lo emite
   `muestralo-wompi-api` con el verbo `emitirTokenApp`, o el mismo consumidor, con su propia puerta);
3. el servidor verifica el hash del contenido, comprueba los permisos (`cfg.apps`: que app puede cargar que plugin) y
   registra el plugin en `dat_plugins`;
4. a partir de ahi, `GET plugins/consultar?nombre=wompi` dice de donde salio, con que hash y quien lo autorizo.

Lo que gana la app: el plugin deja de ser un `import` y pasa a ser una **decision verificable** (hash, SHA y
permiso), auditable y revocable (basta con quitar el plugin de `cfg.apps`).

## 6. Como se implementaria uno (cuando el autor diga que si)

Un plugin de DER es **un solo sitio** con la logica:

```
src/03-plugins/<plugin>/
  schemas.ts   los tipos (uno por linea) y los Zod compartidos (solo zod)
  index.ts     el JSON TRANSVERSAL (PluginDef): entities + irregularPaths
  server.ts    Obj.insert(transversal, { particularidades del server }) + crear<Plugin>()
```

- El `PluginDef` es `{ name, entities?, irregularPaths? }`: no hay `id`, ni `version`, ni `dependencias`, ni `manifest`.
- Hay que exportarlo en los **dos barrels**: `src/03-plugins/index.ts` (server) y `src/03-plugins/client.ts` (client).
- Y tiene su **skill**: `agents/skills/<plugin>.md`.
- El **consumo es por CDN con SHA pinneado**, en el campo `imports` del `deno.json` del consumidor
  (`https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha40>/`), **nunca `@main`**.
- Convenciones: tipos solo en `schemas.ts` y con `type` (nunca `interface`); **un import por linea**;
  barrels `index.ts`; carpetas kebab-case; miembros privados con `#`; JSDoc en todo lo exportado; una
  sentencia por linea; tablas con prefijo de dominio (`pagos_intentos`); entidad `dominio.entidad`;
  mensajes de error en espanol.

El guardián que lo comprueba: `tests/plugins/nucleo/contrato-plugin.test.ts` (que cada plugin tenga sus tres
ficheros, este en los dos barrels y tenga su skill).

## 7. Lo que decide el autor

1. **Cual de los sistemas de la seccion 3 se abstraen** (uno, varios o ninguno).
2. **En que orden** (por coste: 3.2, 3.5 y 3.6 son los baratos; 3.1 es el caro).
3. Si las apps **borran su copia** cuando el plugin existe (la regla dice que si: "la app no deja una copia").

> Mientras no haya respuesta, **no se implementa nada**: esta hoja es la propuesta.
