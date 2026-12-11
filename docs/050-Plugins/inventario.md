---
title: Inventario de plugins: qué hay, qué se fusió y qué se fue a cada app
Estado: vigente
Autor: 
tags: [plugins, inventario, consolidacion, prefijos]
aliases: [inventario]
---

# Inventario de plugins de DER

Qué hay en `src/03-plugins/` **después** del refactor: el propósito de cada plugin, sus entidades (y sus tablas), sus
verbos, quién lo consume y qué se consolidó o se fue a una app.

## Cómo se lee

- Las **carpetas** llevan el prefijo del dominio: `id-` (identidad y acceso), `com-` (comunicación), `pag-` (pagos),
  `ops-` (operación y soporte), `dat-` (datos), `sis-` (sistema).
- Las **tablas** llevan el MISMO prefijo con `_`: `id_usuarios`, `com_mensajes`, `pag_intentos`, `ops_tks`,
  `dat_archivos`, `sis_apps`. Al ordenar la base, cada dominio cae junto.
- El **CRUD lo da el core**: `GET <plural>`, `GET <singular>/{pk}`, `POST <singular>`, `PUT <singular>/{pk}`,
  `DELETE <singular>/{pk}`, `GET <plural>?q=`. Un plugin **no** vuelve a escribir esas acciones: lo que sobra del CRUD
  son procedimientos (rutas con sustantivo) y ganchos `pre*`/`post*`.
- El **contrato** (el `GET contratos`) y el **WebSocket** viven en el CORE (`src/02-controllers/contratos/` y
  `src/03-plugins/01-sistema/sis-websocket/`): son transversales de todo lo demás, no de un plugin.

## El mapa

| Prefijo | Plugin | Propósito | Entidades (tabla) | Consumidores |
|---|---|---|---|---|
| `id-` | `id-identity` | identidad: usuarios, hash, JWT, sesiones, intentos y auditoría | `usuarios` (`id_usuarios`), `sesiones` (`id_sesiones`), `intentos` (`id_intentos`), `eventos` (`id_eventos`) | todos |
| `id-` | `id-permisos` | **EL** sistema de permisos: catálogo de acciones, roles, matriz y asignaciones; y la puerta del registro | `roles` (`id_roles`), `acciones` (`id_acciones`), `rolAccion` (`id_matriz`), `usuariosRoles` (`id_asignaciones`) | todos |
| `com-` | `com-mensajes` | el hilo que cualquier entidad puede tener (jerárquico, con versiones) | `mensajes` (`com_mensajes`), `adjuntos` (`com_adjuntos`) | todos |
| `com-` | `com-reacciones` | el voto con emoji sobre cualquier entidad | `reacciones` (`com_reacciones`) | todos |
| `com-` | `com-calificaciones` | la calificación (−10..10) de cualquier entidad | `calificaciones` (`com_calificaciones`) | todos |
| `com-` | `com-notificaciones` | la campana: avisos, bandeja, no leídas, preferencias | `notificaciones` (`com_notificaciones`), `lecturas` (`com_lecturas`), `suscripciones` (`com_suscripciones`), `avisos` (`com_avisos`), `preferencias` (`com_preferencias`) | todos |
| `com-` | `com-atencion` | atención omnicanal (WhatsApp/Telegram): canales, clientes, chats, borradores, calificación | 7 (`com_atencion_*`) | las apps con atención |
| `pag-` | `pag-pagos` | los intentos de pago (transferencia, tarjeta, efectivo) y sus eventos | `intentos` (`pag_intentos`), `eventos` (`pag_eventos`) | las apps que cobran |
| `ops-` | `ops-tks` | **EL** tiquete: tablero + tiquete de negocio, catálogo por empresa e historial | `tks` (`ops_tks`), `tipos` (`ops_tks_tipos`), `eventos` (`ops_tks_eventos`) | todos |
| `sis-` | `sis-errores` | el sistema de errores: el middleware global, los reportes y su ciclo de vida | `errores` (`sis_errores`) | todos |
| `ops-` | `ops-tks` | el tiquete transversal: el tablero, los tipos y la máquina de estados (los flujos, con SLA y asignación) | `tks` (`ops_tks`) | todos |
| `ops-` | `ops-penalizaciones` | los vectores de intentos fallidos (por IP y global) | `penalizaciones` (`ops_penalizaciones`) | todos |
| `dat-` | `dat-archivos` | carpetas y archivos con URL firmada (el almacén lo pone el consumidor) | `carpetas` (`dat_carpetas`), `archivos` (`dat_archivos`) | todos |
| `dat-` | `dat-embeddings` | la caché de embeddings, la búsqueda y el perfil del usuario | 5 (`dat_embeddings_*`) | las apps con IA |
| `dat-` | `dat-cdn` | compartir carpetas por HTTP (prefijo, MIME, ETag, caché) | — | los servidores que comparten |
| `dat-` | `dat-cuturl` | el acortador de URLs (base 62) con tipo de prefijo, un solo uso, anulación y expiración | `urls` (`dat_urls`) | las apps con links |
| `dat-` | `dat-rag` | el índice compartido de recuperación (documentos tipados, búsqueda con contexto) | `documentos` (`dat_rag_documentos`) | las apps con IA (la trilogía, sobre la misma base) |
| `sis-` | `sis-apps` | la instancia de negocio (`iapp`): aislamiento, ficha pública, purga | `apps` (`sis_apps`) | las apps multi-negocio |
| `sis-` | `sis-voz` | la configuración de voz de cada app | `voz_app` (`sis_voz_app`) | las apps con voz |
| `sis-` | `sis-websocket` | el contrato en vivo (avisos y consultas de solo lectura) | — | todos |

## Qué se consolidó (y por qué)

### `tiquetes` + `tks` → **`tks`** (un solo tiquete)

Eran **el mismo concepto con dos modelos**: `tks` era el tablero kanban (con CRUD del core, numeración legible,
pendientes y asignaciones por usuario/rol/grupo) y `tiquetes` era el ticket de negocio (pedidos, entregas, reservas) con
catálogo declarativo por empresa, máquina de estados, aislamiento por empresa e historial.

Ahora hay **un** plugin `tks` con las dos caras:

| Lo que traía | Dónde está ahora |
|---|---|
| `tks.tks` (CRUD, `itk` base 36, `jtodo`, `jasignados`, `bfinalizado`) | `ops_tks` (el `id` ES el n?mero: `itk` pasa a `id`) |
| `tiquetes.tiquetes` (`tipo`, `datos`, `prioridad`, `fcha`, `fchaFin`, `iempresa`, `ichat`, `iexterno`) | las mismas columnas en `ops_tks` |
| `tiquetes.tipos` (catálogo por empresa) | `ops_tks_tipos` |
| `tiquetes.eventos` (historial) | `ops_tks_eventos` |
| la máquina de estados `TRANSICIONES_TIQUETE` | `cfg.transiciones` (configurable; la de fábrica por defecto) |
| los estados de cierre por tipo | `cfg.estadosCierran` + `cfg.tipos[].cierran` |
| `clasificarReporte` (TIQUETE vs ERROR) | igual, en `ops-tks/fns/clasificacion.ts` |
| `POST tiquetes/desde-chat` | el CRUD (`POST tk` con `iexterno` es idempotente) |

**Migración de datos** (en el seed, idempotente): `tiquetes_tiquetes` → `ops_tks` (traduciendo `estado` a MAYÚSCULAS y
`iusuarioCreador` → `iusuario`), `tiquetes_tipos` → `ops_tks_tipos`, `tiquetes_eventos` → `ops_tks_eventos`; las tablas
viejas se borran. La tabla vieja del tablero (`tks_tks`) se **renombra** a `ops_tks`.

> **Rutas en forma compacta**: las rutas de `tks` se declaran con el token de su espacio de nombres (`@plural/…`) o con el alias de su tabla (`@tk` = `tk/{id}`): `@plural/catalogo` = `tks/catalogo`, `@tk/estado` = `tk/{id}/estado`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

**Qué debe cambiar el consumidor**: las rutas de `tiquetes` (`/api/tiquetes`, `/api/tiquetes/{id}/estado`,
`/api/tiquetes/catalogo`…) ahora son `/api/tks`, `@tk/estado`, `@plural/catalogo`; el alta y el cambio van
por el CRUD (`POST /api/tk`, `PUT /api/tk/{id}`) y la lista por `GET /api/tks`. El verbo `archivarTiquete` sigue siendo
`DELETE /api/tk/{id}` (baja lógica).

### `permissions` + `permisos` → **`permisos`** (un solo sistema de permisos)

`permissions` traía grupos/roles/acciones con un **vector de acciones por verbo** (`DELETE:/producto/{id}`) y una puerta
del registro; `permisos` traía el catálogo de acciones del **negocio** con su **matriz booleana** rol × acción y el
aislamiento por empresa. Los dos coexistían y hasta chocaban (ambos declaraban la entidad `permisos.rol`).

Ahora `permisos` es **el** sistema de permisos y **también** es la puerta del registro (`security.permissions`), así que
el servidor decide con la misma matriz que ve el front:

- `cfg.aliases` traduce el id estable de la ruta (`GET:/permisos/roles`) a una clave del catálogo.
- Si la clave no está en el catálogo, se permite (o se **niega** si `cfg.denyByDefault`).
- `cfg.admins` + `cfg.rolAdmin` (por defecto `admin`): quién recibe el rol de administrador al sembrar.
- Los roles base son **root**, **admin** y **auditor** (más los de trabajo: `gerente`, `agente`, `wrkr`, `lector`,
  `cliente`).

**Migración de datos** (idempotente): `permisos_roles` → `id_roles`, `permisos_acciones` → `id_matriz`,
`permisos_rolesusuario` → `id_asignaciones` (las tablas viejas se borran). Las `rbac_*` se renombran a `id_*`.

> **Rutas en forma compacta**: las rutas de `permisos` se declaran con el token de su espacio de nombres (`@plural/…`) o con el alias de su tabla (`@rol` = `permisos/roles/{irol}`): `@plural/mios` = `permisos/mios`, `@rol/matriz` = `permisos/roles/{irol}/matriz`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

**Qué debe cambiar el consumidor**: `GET /permisos` (perfil) y `PUT /permisos` (carga del DER) ya no existen: ahora son
`GET @plural/mios` y `GET @plural/puede?clave=`. Se elimina el `load` (el catálogo y la matriz se editan con
`PUT @plural/acciones` y `PUT @rol/matriz`).

### Lo demás que se consolidó

| Antes | Ahora | Por qué |
|---|---|---|
| `contratos` (plugin) | `src/02-controllers/contratos/` (core) | el contrato homogéneo es transversal de TODO, no de un plugin |
| `websocket` (plugin de datos, sin entidades) | `sis-websocket` (transporte en vivo, sin entidades) | no es un plugin de datos: es el contrato en vivo |
| `com-canal` + `com-canal-vps` (los dos canales) | el repo público `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`) | el canal ya NO es transversal de DER: sale a su propio repo y se consume por CDN con SHA pineado. Sus tablas quedan `canal_ref_*` (el de referencia) y `canal_*` (el canónico) |
| `atencion` vs `whatsapp` | `com-atencion` (omnicanal) | `whatsapp` es un gateway de UN canal: es particular de la app que lo use, no transversal |

## Qué se fue a cada app (desaturación)

Lo que **no** es transversal sale de `03-plugins` y vive en el repo de la app. Cada brief está en
`docs/050-Plugins/briefs.md` (uno por app) con lo que hay que copiar, qué tabla pasa a tener y qué rutas quedan.

| Plugin que salió | Va a | Qué hay que absorber |
|---|---|---|
| `crm` | **api-crm** | empresas, miembros (con rol), contactos, conversaciones, participantes, mensajes y adjuntos; el login por empresa; la cabecera `x-empresa`; los roles del CRM |
| `catalogo` | **muestralo-v2** (su API) | categorías, items (producto/servicio), disponibilidad (día, desde, hasta, cupos), el importador idempotente y el filtro por `iapp` |
| `whatsapp` | **whatsapp-bot** / perfil `dsh-chat-assistant` | el gateway de la Cloud API: apps, números, contactos, conversaciones, mensajes (por `wamid`), eventos y la ventana de 24 h |

**Lo que se queda en DER** (lo que esas apps siguen usando): `id-identity`, `id-permisos`, `com-mensajes`,
`com-reacciones`, `com-calificaciones`, `com-notificaciones`, `pag-pagos`, `ops-tks`, `sis-errores`,
`ops-penalizaciones`, `dat-archivos`, `dat-cdn`, `dat-cuturl`, `dat-rag`, `sis-apps`.

## La frontera: qué es transversal y qué es de la app

**Va en DER** (es transversal: lo usa más de un negocio y es igual en todos):

- El **modelo de datos** y sus rutas (con el mismo nombre, la misma forma de respuesta y de error).
- El **contrato** (el `GET contratos`) y el **WebSocket**: los mismos eventos en el servidor y en el cliente.
- Los **permisos**: el catálogo de acciones, la matriz y la puerta (nunca "los roles de mi app" en el plugin).
- Las **reglas** que son de todos: la regla de cierre del tiquete, la máquina de estados, la expiración de un enlace.

**NO va en DER** (es particular: lo decide tu negocio):

- Campos, estados, textos, plantillas y reglas **de tu negocio** (los tipos de tiquete de un hotel, los estados de un
  pedido de una pizzería, los estados de una factura).
- La lógica de **tu** negocio (el cálculo del precio, el cobro, el despacho).
- Los **datos** de tu negocio (tus clientes, tus pedidos): viven en las tablas de tu app.

**Cómo se extiende el plugin** (para que lo particular calce sin tocar DER):

| Punto de extensión | Para qué |
|---|---|
| `cfg` (configuración validada con Zod) | los parámetros que cambian por negocio (los estados de cierre, los tipos, los canales, la TTL) |
| `jdata` / `datos` (columna JSON) | los campos extra de tu entidad, sin tocar el esquema |
| `hooks.pre*` / `post*` del controller | lo que pasa antes o después de un `post`/`put`/`delete` (sellar, avisar, propagar) |
| `actions` del controller | cambiar el comportamiento de una acción del CRUD (por ejemplo, la baja lógica) |
| `services` | lo que el plugin NO puede hacer solo: el almacén de bytes, el contexto de la empresa, el LLM, el login |
| `paths` propios del plugin | los procedimientos que son de todos (asignar, adoptar, cambiar estado, clasificar) |

**Ejemplo**: el tiquete trae `tipo` + `datos` (los campos del tipo los declara el catálogo de la empresa, en JSON) y
`cfg.tipos`; un restaurante NO necesita un plugin propio: declara su tipo `pedido` con `direccion` y `platos` y lo usa.
En cambio, "el precio de un pedido se calcula con el IVA del producto" es de la app: va en su propio controller, con un
`pre*` del tiquete si hace falta.

## Los consumidores y su SHA

Los consumidores **fijan el SHA** de DER (no hay alias): subir de SHA es una decisión, no un efecto secundario.

> **Rutas en forma compacta**: las rutas de los plugins se declaran con el token de su espacio de nombres (`@plural/…`): `@plural/mios` = `permisos/mios`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

| Consumidor | Qué usa de DER | Qué necesitaría para subir |
|---|---|---|
| `crm/api-crm` | identidad, permisos, mensajes, tiquetes, pagos, errores, archivos | el CRM usaba el plugin `crm` (que salió de DER) y `tiquetes`: hay que absorber el CRM en su propio repo, migrar sus rutas a `ops-tks` y ajustar el login por empresa |
| `peon/api-peon` | identidad, permisos, canal, websocket | renombrar imports (carpetas con prefijo) y los ids de ruta de los permisos (`GET:/permisos` → `GET:/permisos/mios`) |
| `whatsapp-bot` | el gateway de WhatsApp (que salió de DER), identidad, tiquetes | absorber el gateway en su repo y migrar sus rutas a `ops-tks` |
| `cocontable` | identidad, permisos, pagos, archivos | renombrar imports y las rutas de permisos |
| `avatar` | identidad, permisos, canal | renombrar imports y las rutas de permisos |
| `labs/megaretail` (el lab del repo) | identidad, permisos (el plugin viejo `permissions`), el dominio | está pineado a un DER viejo (`dd6d4b73…`): para subir hay que migrarlo al `permisos` actual (matriz booleana, `GET @plural/mios`) y a las carpetas con prefijo |

El detalle (SHA actual, ficheros que toca y orden) está en `docs/050-Plugins/pines.md`.
