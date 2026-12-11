---
title: Briefs: qué absorbe cada app cuando un plugin sale de DER
Estado: vigente
Autor: 
tags: [plugins, briefs, desaturacion, apps]
aliases: [briefs]
---

# Briefs: qué absorbe cada app

Estos son los briefs **exactos** para que cada app absorba lo que salió de DER. No se suben las apps: esto es el
informe para que el orquestador encole el trabajo en cada repo.

> **Regla que cuts de todo**: lo que sale de DER es porque **NO es transversal** (es de un negocio) o porque **ya
> estaba en la app** (no hacía falta en el core). Al absorberlo, la app deja de depender de DER para eso y conserva
> el resto: **DER sigue siendo el core, los permisos, el tiquete, los mensajes, los pagos y los archivos**.

> **El canal de bots también salió de DER** (a un repo propio, no a una app): los plugins `canal` (referencia) y
> `canal-vps` (canónico) viven en el repo público `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`).
> Quien use el canal consume ese repo por CDN con SHA pineado
> (`https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha>/`) y sus tablas quedan `canal_ref_*` y `canal_*`.
> La entrada es `docs/050-Plugins/100-Canal.md`.

## Brief 1 — `crm` → **api-crm**

**Por qué sale**: el CRM es multi-tenant con empresas, roles por empresa, contactos y chat: es el negocio del CRM, no
de DER. Además, sus rutas (`/api/crm/*`) y su tabla (`crm_*`) ya son suyas en la practice.

**Qué hay que absorber** (estaba en `src/03-plugins/crm/`):

| Fichero | Qué contiene |
|---|---|
| `index.ts` | el `PluginDef` (`crmPlugin`): 7 entidades y 19 rutas |
| `schemas.ts` | los tipos y los Zod (`ZLoginCrm`, `ZMiembro`, `ZContacto`, `ZChatPagina`…), `ROLES_CRM` (`lector`, `auditor`, `agente`, `wrkr`, `gerente`, `admin`, `propietario`, `cliente`), `CABECERA_EMPRESA` (`x-empresa`) |
| `server.ts` | `crmServer` (con `Obj.insert`), `crearCrm(runtime)` y los verbos (`login`, `contexto`, `crearEmpresa`, `vincularMiembro`, `contactos`, `crearContacto`, `editarContacto`, `abrirConversacion`, `enviarChat`, `responderBot`, `historial`, `hilos`, `leerChat`, `agregarParticipante`, `quitarParticipante`, `participantes`, `adjunto`…) |
| `empresas.ts` | la empresa activa y su resolución (la cabecera `x-empresa` revalidada contra `crm_miembros`) |
| `chat.ts` | la paginación del chat (`ChatPagina` con `hayMas`, `maxAdjuntos`, `maxBytes`, `lineas`) |
| `util.ts` | utilidades |

**Las 7 entidades (tablas)**:

| Tabla | Columnas |
|---|---|
| `crm_empresas` | `iempresa` (pk), `codigo` (único), `nombre`, `nit`, `bactivo`, `jdata`, `fhcre` |
| `crm_miembros` | `iempresa` + `iusuario` (pk), `rol` (enum `ROLES_CRM`), `bactivo`, `fhcre` |
| `crm_contactos` | `id` (pk), `iempresa`, `nombre`, `email`, `telefono`, `cargo`, `notas`, `jetiquetas`, `iresponsable`, `bactivo`, `fhcre`, `fhmod` |
| `crm_conversaciones` | `id` (pk), `iempresa`, `clave` (el hilo), `titulo`, `tipo` (`bot`/`directa`/`grupo`), `icontacto`, `creador`, `ultimo`, `qmensajes`, `bactivo`, `fhcre`, `factualizado` |
| `crm_participantes` | `iconversacion` + `iparticipante` (pk), `tipo` (`usuario`/`bot`/`contacto`), `iempresa`, `fhlectura`, `fhcre` |
| `crm_mensajes` | `id` (pk), `iempresa`, `iconversacion`, `autor` (`usuario`/`bot`/`contacto`), `iautor`, `texto`, `jwidget`, `jcontexto`, `bactivo`, `fhcre` |
| `crm_adjuntos` | `id` (pk), `iempresa`, `imensaje`, `nombre`, `tipo`, `tamano`, `clave`, `fhcre` |

**Las 19 rutas** (las que se sirven hoy):

```
POST   crm/login                          GET    crm/yo
GET    crm/empresas                       POST   crm/empresas
GET    crm/miembros                       POST   crm/miembros
GET    crm/contactos                      POST   crm/contactos
PUT    crm/contactos/{id}
GET    crm/chat                           POST   crm/chat
GET    crm/chat/hilos                     POST   crm/chat/leer
GET    crm/chat/adjuntos/{id}
POST   crm/conversaciones                 GET    crm/conversaciones/participantes
POST   crm/conversaciones/participantes   POST   crm/conversaciones/participantes/quitar
POST   crm/chat/respuesta
```

**Los servicios** (`services` del plugin): `login` (el del plugin de identidad), `almacen` (los bytes de los adjuntos),
`canal` (la entrega al bot), `alMensaje`, `notificar`.

**La configuración** (`cfg`): `canalToken` (el Bearer del bot, ≥16), `superadmins[]`, `bot` (el nombre del bot, por
defecto `vps`), `empresas[]` (la semilla con sus miembros y contactos).

**Lo que sigue en DER** (el CRM lo sigue usando): `id-identity`, `id-permisos`, `com-mensajes`, `ops-tks`, `sis-errores`,
`pag-pagos`, `dat-archivos`, `dat-embeddings`, `sis-apps`.

**El orden**:

1. Copiar los 5 ficheros al repo de `api-crm` (por ejemplo `src/crm/`).
2. Cambiar los imports: `@Jeff-Aporta/DER/src/03-plugins/index.ts` → el barrel propio; las rutas de `03-plugins/` que
   se renombraron (`pagos` → `pag-pagos`, `archivos` → `dat-archivos`, `embeddings` → `dat-embeddings`,
   `apps` → `sis-apps`, `contratos` → `src/02-controllers/contratos`, `websocket` → `sis-websocket`).
3. Registrar el plugin en su router: `createRouter(ctrls, { basePath: "/api", plugins: [auth, rbac, crm, …] })`.
4. `src/tiquetes.ts` (el que envuelve `tiquetesServer`): pasa a `ops-tks`. Las rutas `/api/tiquetes…` → `/api/tks…`
   y los verbos (`crearTiquete`, `detalleTiquete`, `comentarTiquete`…) → los del `tks` (`crearTk`, `detalleTk`,
   `comentarTk`…). La tabla `tiquetes` → `ops_tks`.
5. La variable `rbac`: el rol `propietario` pasa a **`root`**; y `GET /permisos` (el perfil) → `GET @plural/mios` (la forma
   compacta: `@plural/mios` = `permisos/mios`, el token del espacio de nombres que el motor expande dentro del plugin; la
   URL servida no cambia).
6. Sembrar: los datos de `tiquetes_tiquetes` migran solos a `ops_tks` (idempotente).

## Brief 2 — `catalogo` → **muestralo-v2** (su API)

**Por qué sale**: el catálogo (categorías, productos/servicios, precios, disponibilidad) es el negocio de cada app: sus
campos, su moneda, sus reglas de disponibilidad y su importador son de cada una. DER no debe saber de "mesas de 20
minutos" ni de "precio en COP".

**Qué hay que absorber** (estaba en `src/03-plugins/catalogo/`): `index.ts` (el `PluginDef` `catalogoPlugin` con 3
entidades y 12 rutas), `schemas.ts` (los tipos y Zod), `server.ts` (`catalogoServer`, `crearCatalogo(runtime)` y los
verbos `categorias`, `items`, `item`, `disponibilidad`, `crearCategoria`, `editarCategoria`, `borrarCategoria`,
`crearItem`, `editarItem`, `borrarItem`, `guardarDisponibilidad`, `borrarDisponibilidad`, `importarCatalogo`).

**Las 3 entidades (tablas)**:

| Tabla | Columnas |
|---|---|
| `catalogo_categorias` | `iapp` + `icategoria` (pk), `nombre`, `orden`, `bactivo`, `fhcre`, `fhmod` |
| `catalogo_items` | `iapp` + `iitem` (pk), `icategoria`, `tipo` (`producto`/`servicio`), `codigo`, `nombre`, `descripcion`, `precio`, `moneda`, `imagen`, `imagen_mini`, `bactivo`, `bdestacado`, `duracion_min`, `jextras`, `fhcre`, `fhmod` |
| `catalogo_disponibilidad` | `iapp` + `iitem` + `dia_semana` + `desde` (pk), `hasta`, `cupos`, `fhcre` |

**Las 12 rutas**: 4 de lectura **públicas** (`GET catalogo/categorias`, `GET catalogo/items`, `GET catalogo/item/{iitem}`,
`GET catalogo/disponibilidad`) y 8 de escritura con el permiso `catalogo.editar` (`POST/PUT/DELETE catalogo/categorias…`,
`POST/PUT/DELETE catalogo/items…`, `POST catalogo/disponibilidad`, `DELETE catalogo/disponibilidad/{iitem}` y
`POST catalogo/importar`).

**La configuración**: `cabecera` (la cabecera de la app, por defecto `x-app`) y `appPorDefecto`.

**El filtro por `iapp`**: toda entidad del catálogo se filtra por la cabecera `X-App` (o por la sesión).

**Lo que se queda en DER**: `sis-apps` (la ficha de la app y su `iapp`), `dat-archivos` (las imágenes), `id-identity`,
`id-permisos` (el permiso `catalogo.editar`).

**El orden**: copiar los 3 ficheros al repo de la API de la app; renombrar las tablas a las suyas (o dejarlas con el
prefijo `cat_` de la app); mantener las rutas (`/api/catalogo/…`) para no romper los fronts; y apuntar el permiso
`catalogo.editar` en el catálogo de acciones de `id-permisos`.

## Brief 3 — `whatsapp` → **whatsapp-bot** / perfil `dsh-chat-assistant`

**Por qué sale**: el gateway de la Cloud API de Meta (números, cuentas de empresa, webhooks con firma) es la
**infraestructura de una app concreta**, no de DER. (Lo que sí es transversal — la conversación, la calificación, el
hilo — ya está en `com-mensajes`, `com-calificaciones` y `com-atencion`.)

**Qué hay que absorber** (estaba en `src/03-plugins/whatsapp/`): `index.ts` (el `PluginDef` `whatsappPlugin` con 6
entidades y 3 rutas), `schemas.ts` (los tipos y Zod), `server.ts` (`whatsappServer` y los verbos `vincularApp`,
`vincularNumero`, `numeros`, `appDeNumero`, `registrarEntrante`, `abrirConversacion`, `guardarSaliente`,
`actualizarEstado`, `historial`, `ventanaAbierta`, `registrarEvento`, `procesarWebhook`, `conversaciones`).

**Las 6 entidades (tablas)**:

| Tabla | Columnas |
|---|---|
| `whatsapp_apps` | `slug` (pk), `nombre`, `perfil`, `contrato`, `jconfig`, `bautorespuesta`, `bactivo`, `fhcre` |
| `whatsapp_numeros` | `iphone` (pk), `app`, `display`, `nombre`, `tipo` (`prueba`/`produccion`), `bactivo`, `fhcre` |
| `whatsapp_contactos` | `id` (pk), `waid` (único), `nombre`, `fhcre`, `fhult` |
| `whatsapp_conversaciones` | `id` (pk), `icontacto`, `iphone`, `app`, `estado` (`abierta`/`cerrada`), `fhventana`, `fhabierta`, `fhult` |
| `whatsapp_mensajes` | `id` (pk), `wamid` (único), `iconversacion`, `direccion` (`entrante`/`saliente`), `tipo`, `texto`, `estado` (`recibido`/`pendiente`/`enviado`/`entregado`/`leido`/`fallido`), `error`, `jpayload`, `fhcre`, `fhestado` |
| `whatsapp_eventos` | `id` (pk), `iphone`, `campo`, `jpayload`, `fhcre` |

**Las 3 rutas**: `GET whatsapp/conversaciones`, `GET whatsapp/historial`, `POST whatsapp/vincular`.

**El webhook NO es una ruta del plugin**: la firma de Meta se verifica sobre el cuerpo crudo y lo atiende el gateway
(que llama `procesarWebhook(payload)`). Quien lo absorba debe mantener esa propiedad (el cuerpo crudo, no el JSON
parseado).

**La configuración**: `ventanaHoras` (la ventana de 24 h de la Cloud API), `historial` (cuántos mensajes se guardan),
`apps[]` y `numeros[]` (la semilla).

**Lo que se queda en DER**: `com-atencion` (la atención omnicanal, que ya tiene su propio modelo de cliente, chat y
modo), `com-mensajes`, `com-calificaciones`, `id-identity`, `id-permisos`, `ops-tks` (el bot abre tiquetes).

**El orden**: copiar los 3 ficheros al repo del bot; renombrar las tablas (`whatsapp_*` → las suyas); y si la app usa
`com-atencion` para el WhatsApp, dejar de duplicar: la atención omnicanal ya cubre el contacto, el chat, la ventana y
la calificación.
