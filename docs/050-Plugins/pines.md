---
title: Tabla de pines: cada consumidor, su SHA de DER y qué necesitaría para subir
Estado: vigente
Autor: 
tags: [plugins, pines, consumidores, migracion]
aliases: [pines]
---

# Tabla de pines de DER

Los consumidores **fijan el SHA** de DER en su import map (no hay alias): subir de SHA es una **decisión**, no un
efecto secundario. Este documento es el informe de esa decisión: qué SHA tiene cada uno ahora, qué usa de DER y qué
refactor necesita para subir al SHA nuevo.

> **El SHA nuevo** (el de este refactor) todavía no está publicado: cuando se commitee, será el que reporte `git rev-parse
> HEAD` en el repo de DER. Este documento dice «SHA nuevo» en todas las filas.

> **`sis-mcp` y las rutas de raíz son aditivos**: `PluginDef.rootPaths`, `RouterOptions.raiz`, `ClientPluginConfig.cfg` y el plugin `sis-mcp` son opcionales y no cambian nada existente, así que **ningún consumidor necesita refactor** para subir al SHA que los trae. Quien quiera el MCP sube al SHA nuevo y monta `mcpServer` (ver `050-Plugins/sis-mcp.md`).

## La tabla

> **El canal ya no está en DER**: los plugins `canal` (referencia) y `canal-vps` (canónico) se mudaron al repo público
> `Jeff-Aporta/deno-utils`. El consumidor del canal fija **además** el SHA de ese repo en su import map
> (`https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha>/`) y sus tablas quedan `canal_ref_*` y `canal_*`.

> **Rutas en forma compacta**: las rutas de los plugins se declaran con el token de su espacio de nombres (`@plural/…`) o
> con el alias de su tabla (`@rol` = `permisos/roles/{irol}`): `@plural/mios` = `permisos/mios`,
> `@plural/acciones` = `permisos/acciones`, `@rol/matriz` = `permisos/roles/{irol}/matriz`. **La URL servida no cambia**;
> sólo se compacta el prefijo repetido.

| Consumidor | SHA de DER que tiene quemado | Qué usa de DER | Qué refactor necesita para subir |
|---|---|---|---|
| `crm/api-crm` | `2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1` | `src/03-plugins/index.ts` (152 imports), `src/03-plugins/common/` (66), `pag-pagos` (6), `contratos` (3), `websocket` (3), `dat-archivos` (1), `dat-embeddings` (1), `sis-apps` (1) | **el más grande**: (a) absorber el plugin `crm` (que salió de DER) en su repo; (b) `src/tiquetes.ts` (el que envuelve `tiquetesServer`) pasa a `ops-tks`: las rutas `/api/tiquetes…` → `/api/tks…`, `crearTiquete` → `crearTk`, `detalleTiquete` → `detalleTk`, `comentarTiquete` → `comentarTk`, y la tabla `tiquetes` → `ops_tks`; (c) el `POST tiquetes/{id}/comentar` (que el front espera con `{evento}`) ahora devuelve `{evento}` en `POST @tk/comentario`; (d) `permisos` (la variable `rbac`) gana la puerta del registro: `rbac["puede"]`, `rbac["ponerRoles"]`, `rbac["rolesDe"]`, `rbac["matriz"]` siguen, pero el rol `propietario` pasa a **`root`**; (e) imports por las carpetas nuevas (`03-plugins/common` no cambia, pero `pagos` → `pag-pagos`, `contratos` → `02-controllers/contratos`, `websocket` → `sis-websocket`, `apps` → `sis-apps`, `archivos` → `dat-archivos`, `embeddings` → `dat-embeddings`); (f) `contratos` ahora sale del barrel de plugins: `import { clienteContratos } from "@Jeff-Aporta/DER/src/02-controllers/contratos/index.ts"` |
| `peon/api-peon` | `5f73804f37ff92a8b3610df8c8326c7d78dc864d` (13 commits atrás) | `src/03-plugins/index.ts` (27), `common/` (13), `com-notificaciones` (5), `com-mensajes` (3), `com-reacciones` (2), `com-calificaciones` (2), `sis-websocket` (2) | imports por las carpetas nuevas (`notificaciones` → `com-notificaciones`, `mensajes` → `com-mensajes`, `reacciones` → `com-reacciones`, `calificaciones` → `com-calificaciones`, `websocket` → `sis-websocket`); y revisar las rutas de permisos: `GET /permisos` (el perfil) → `GET @plural/mios`, `PUT /permisos` (la carga) → `GET/PUT @plural/acciones` + `PUT @rol/matriz` |
| `whatsapp-bot` | `445e10dd18d60308500817ce4de3d259e5d29557` | `src/03-plugins/whatsapp/` (13), `src/03-plugins/` (13), `src/02-controllers/server` (8) | **absorber el gateway de WhatsApp** (que salió de DER) en su repo: las 6 tablas (`whatsapp_*` → las suyas), el webhook, la ventana de 24 h y los estados. El bot sigue usando el core (`createServer`, `createRouter`) igual |
| `cocontable/api-cocontable` | `2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1` | `src/02-controllers/server` (29), `src/03-plugins/index.ts` (7) | sólo imports: si usa plugins por su nombre, `apps` → `sis-apps`, `pagos` → `pag-pagos`, etc.; y `GET /permisos` → `GET @plural/mios` si lo usaba |
| `avatar/api-avatar` | `22eaf81a711394008e53ec97c3b9af3c525ff625` | `src/02-controllers/server` (31), `src/03-plugins/index.ts` (6), `dat-embeddings` (3) | imports: `embeddings` → `dat-embeddings`; y las rutas de permisos si las usaba |
| `avatar/frontend-avatar` | `2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1` | sólo el core por CDN | si usa `clienteContratos`, ahora sale de `src/02-controllers/contratos/index.ts` (antes `src/03-plugins/contratos/index.ts`) |
| `labs/megaretail` (api + front, dentro de DER) | `66caa75281b8a268adc352b2d497fa8b52afc90b` (el front ya no vendoriza DER: consume los módulos que sirve el API en `GET /api/public-controllers`) | el plugin viejo `permissions` (grupos/roles con vector de acciones), `identity`, el dominio | **el que más cambia**: (a) el `permissions` viejo → `permisos` actual (matriz booleana, sin grupos, `GET @plural/mios`, `PUT @plural/acciones` + `PUT @rol/matriz`); el `load(der)` y el `profile()` desaparecen; (b) las carpetas con prefijo (`identity` → `id-identity`, `permissions` → `id-permisos`); (c) las rutas de permisos del front (`perfil()` → `misPermisos()`); (d) el modelo del vector por verbo (`{ GET: true, POST: false }`) → booleano por acción |

## Los cambios de contrato que Rompen al consumidor

Estos son los que **no** son un simple renombrado de import (hay que tocar la lógica o las URLs):

> **Rutas en forma compacta**: las rutas de los plugins se declaran con el token de su espacio de nombres (`@plural/…`) o con el alias de su tabla (`@rol` = `permisos/roles/{irol}`): `@plural/mios` = `permisos/mios`, `@plural/acciones` = `permisos/acciones`, `@rol/matriz` = `permisos/roles/{irol}/matriz`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

| Cambio | Qué se rompe | Qué hacer |
|---|---|---|
| `tiquetes` → `tks` (un solo plugin) | las rutas `/api/tiquetes…`, los verbos (`crearTiquete`, `detalleTiquete`, `comentarTiquete`, `asignarTiquete`, `adoptarTiquete`, `cambiarEstado`, `catalogo`, `definirTipo`) y la tabla `tiquetes` | renombrar las rutas a `/api/tks…`, los verbos a los del `tks` y la tabla a `ops_tks`. Los datos **migran solos** al sembrar (el seed copia `tiquetes_tiquetes` → `ops_tks`) |
| `permissions` + `permisos` → `permisos` | `GET /permisos` (perfil) y `PUT /permisos` (carga del DER) ya no existen | `GET @plural/mios` (el perfil) y, para cargar, `PUT @plural/acciones` + `PUT @rol/matriz`. La acción de la ruta se traduce con `cfg.aliases` |
| El rol `propietario` → `root` | las filas de `id_roles` con `clave = "propietario"` | migrar la clave (o dejar que la app lo haga al leer: `cfg.aliases` no aplica a roles, es a acciones) |
| Las tablas cambian de nombre | las consultas SQL a mano, los `purgarApp([...])`, los backups | el seed **renombra** las tablas viejas (idempotente) antes de sembrar; si la app lista tablas a mano, actualizar la lista |
| El contrato sale del barrel de plugins | `import { clienteContratos } from "@Jeff-Aporta/DER/src/03-plugins/contratos/index.ts"` | `.../src/02-controllers/contratos/index.ts` |
| `crm`, `catalogo` y `whatsapp` salen de DER | los imports y las rutas de esos plugins | absorberlos en la app (los briefs están en `docs/050-Plugins/briefs/`) |
| La URL de las skills (estándar `agents/`, 4-dic-2026) | los enlaces a `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/skills/…` de los comentarios y de la documentación (no el código: los imports siguen igual) | apuntarlos a `…/DER@main/agents/skills/…`. Los pines por SHA viejo siguen sirviendo el path viejo |

> **Comprobado el 4-dic-2026**: la URL vieja da **404** y la nueva da **200** (`…/DER@main/agents/skills/README.md`). No hay
> redirección: la ruta vieja solo la siguen sirviendo los pines por SHA anterior. **Quién la tiene todavía**: `crm/api-crm`
> (22 referencias, todas de comentarios y documentación; ningún import de código, así que el motor no se rompe: se rompen
> los enlaces de los agentes). Cada consumidor cambia su enlace en su repo.

## Los plugins nuevos (suman, no rompen)

| Plugin | Qué es | Qué tiene que hacer el consumidor |
|---|---|---|
| `dat-cdn` | comparte carpetas por HTTP (prefijo, MIME, ETag y caché) | nada: es aditivo |
| `dat-cuturl` | el acortador (antes `dat-url`): el enlace público lleva el **tipo de prefijo** (`#u-<tipo>-<código>`), puede ser de **un solo uso** (se gasta al abrirlo) y caducar con `ttlMinutos` | si ya usaba el plugin `url` (ahora `dat-cuturl`): cambia el import (`urlServer` → `cuturlServer`) y el enlace público cambió de forma (guarda el `codigo` pelado, que también resuelve) |
| `dat-rag` | el índice **compartido** de recuperación: documentos con **tipo con prefijo** (`familia.clase`) y alcance, y la búsqueda devuelve su texto | montar el plugin sobre la **misma base** que las demás apps de la trilogía y, si quieres búsqueda por significado, inyectar el motor de embeddings en `services.embeddings` |

## Lo que NO cambia (para que subir sea barato)

- El **core** (`src/00-common`, `src/01-objects`, `src/02-controllers`): los verbos del CRUD, las rutas del CRUD, la
  forma de la respuesta (`{ error: "..." }` en los 4xx) y la del `list`/`query`.
- El **formato de la sesión** y del token.
- El **`GET contratos`** (el JSON Schema y las rutas que sirve): el cliente sigue validando igual.
- El **WebSocket**: los mismos tipos de aviso y petición.
- Los **nombres de las acciones** del catálogo de permisos (`usuarios.rol`, `tiquetes.ver`…): no cambian; lo que cambia
  es la puerta que los aplica.

## El refactor de estructura (F1–F10): lo que hay que tocar para subir

El SHA nuevo (el del refactor) **cambia rutas de ficheros** y **el comportamiento de dos cosas**. Con el SHA viejo
todo sigue sirviendo (los pines por SHA no se mueven); para subir, esto es lo que hay que cambiar:

### Los imports (renombrados de carpeta o de fichero)

| El import viejo | El nuevo | Afecta a |
|---|---|---|
| `src/03-plugins/common/tablas.ts` | `src/03-plugins/00-common/tablas.ts` | `muestralo-api`, `muestralo-api-utils` |
| `src/03-plugins/common/tareas.ts` | `src/03-plugins/00-common/tareas.ts` | `muestralo-api` |
| `src/03-plugins/common/almacen-disco.ts` | `src/03-plugins/00-common/almacen-disco.ts` | `muestralo-api` |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/schemas.ts` | `src/03-plugins/01-sistema/sis-errores/schemas.ts` | `muestralo-api` |
| `src/03-plugins/05-operacion-y-pagos/ops-errores/server.ts` | `src/03-plugins/01-sistema/sis-errores/fns/on-error.ts` | `muestralo-api` |
| `src/03-plugins/02-identidad/id-roles/roles.ts` | `src/03-plugins/02-identidad/id-roles/fns.ts` | `muestralo-api-utils` |
| `urlServer` / `urlPlugin` (el plugin `url`) | `cuturlServer` / `cuturlPlugin` (el plugin `cuturl`) | `muestralo-api` |

Los ficheros de **lógica** que estaban sueltos (`lu.ts`, `lu/`, `mcp.ts`) ya no existen: la lógica vive en el catálogo de
funciones (`fns.ts` o `fns/`, sin barrel) y el MCP de cada plugin en su `server.ts`. Quien importaba de dentro del
plugin (por ejemplo `…/id-roles/roles.ts`) importa ahora del catálogo o del `index.ts` del plugin.

### El comportamiento (no son imports)

| Cambio | Qué se ve | Qué hacer |
|---|---|---|
| `sis-vistas` no escribe HTML | vista protegida sin sesión y sin `cfg.login`: 401 de texto (`401 Necesitas iniciar sesión`), no la página de login genérica | declarar `cfg.loginHtml` (o `cfg.login`); las pruebas que esperaban `/api/usuarios/login` en el 401 quedan obsoletas |
| `sis-errores`: el fallo sale `abierto` | la fila de la bandeja de errores tiene `estado: "abierto"` | actualizar la expectativa de la prueba |
| `TemplateRef.sha` sin `| undefined` | con `exactOptionalPropertyTypes`, `{ sha: undefined }` ya no es un `TemplateRef` | armar la plantilla omitiendo `sha` si no viene |

El detalle y la verificación están en [[auditoria-cierre|auditoria-cierre.md]].

## Cómo se sube (el orden)

> **Rutas en forma compacta**: las rutas de los plugins se declaran con el token de su espacio de nombres (`@plural/…`): `@plural/mios` = `permisos/mios`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

1. Publicar el SHA nuevo de DER (commit + push).
2. En la app: cambiar el import map al SHA nuevo.
3. `deno task check` (los imports rotos salen todos juntos: son renombrados de carpeta).
4. Migrar los **nombres de ruta** de los plugins que se movieron (`tiquetes` → `tks`, `permisos` → `@plural/mios`).
5. Sembrar (`await router.seed()`): los datos migran solos (los nombres de tabla y las tablas consolidadas).
6. `deno task test` y las pruebas e2e de la app.
7. Desplegar.
