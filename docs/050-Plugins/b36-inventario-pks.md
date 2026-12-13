---
title: b36 · inventario de pk de los plugins (y los labs) de DER
tags: [plugins, b36, pk, ids, base36, urls, migracion]
aliases: [b36-inventario-pks, inventario-pks]
---

# b36 · inventario de pk de los plugins (y los labs) de DER

> Inventario de **qué clave primaria tiene cada entidad** de `src/03-plugins` (y de los labs), **si esa pk sale en una
> URL** y **qué decisión aplica** bajo la regla del 8-dic-2026: todo id que pueda aparecer en una URL debe ser `b36`
> (texto base 36 generado por el motor); sólo los ids puramente internos pueden quedarse en autoincrement base 10.

## La bandera `b36` en el motor

La bandera la pone el motor en el núcleo (la implementa este mismo encargo) y la usan los plugins migrados:

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Bandera | `src/00-common/banderas.ts:43` (`export const b36 = true;`) | La constante que se activa en la columna. |
| Tipo | `src/00-common/schemas.ts:46` (`ColumnDef.b36?: true`) | La columna marcada `b36`. |
| Reglas | `src/01-objects/meta.ts:36-42` (`b36Of`) | Exige columna de **texto**; incompatible con `sequence` y con `autoincrement`; la pk la pone el motor en base 36 (`{ base: 36, as: "string" }`, `meta.ts:20`). |
| Reglas de entidad | `src/01-objects/meta.ts:82-88` | Sólo **la pk** puede ser `b36`; **una sola columna** por entidad; la pk debe ser de **una sola columna**. |
| Motor | `src/02-controllers/server/controller.ts:100-180` | Columna interna `_b36_<campo>` con la secuencia numérica (para ordenar/filtrar por rango, que en texto base 36 no ordena bien) y el id público = `n.toString(36)`. |

**Consecuencia para el inventario:** `b36` **no sirve** para pks compuestas (`tdespacio+iref+iusuario`, `iempresa+flujo`, …),
ni para pks que la entidad genere con su propio formato, ni para una pk que ya tenga `sequence`. Sólo encaja en
**pk numérica autoincrement de una sola columna** que haya que pasar a texto base 36.

`grep -rn "b36" src/03-plugins labs/ tests/` → **cero usos**: hoy no hay ninguna entidad con la bandera puesta.

---

## 1. Tabla de inventario

> `plugin` = carpeta de `src/03-plugins`. `¿la genera el motor?` = quién pone el valor de la pk.
> `¿aparece en una URL?` = con la evidencia (fichero:línea y ruta).

| plugin | entidad | tabla | pk actual | ¿la genera el motor? | ¿aparece en una URL? (evidencia) | decisión | qué hay que cambiar |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01-sistema/sis-apps | `apps` | `sis_apps` | `iapp` string(40) (`index.ts:45`) | **no**: es el slug normalizado del nombre de la app (`fns/logica.ts:16`, minúsculas y `[a-z0-9._-]`) | **sí**: `GET apps/{iapp}/publica` (`index.ts:62`) y `PUT apps/{iapp}` (`index.ts:99`) | **se queda** (texto, clave de negocio legible) | nada |
| 01-sistema/sis-errores | `errores` | `sis_errores` | `ierror` **int `autoincrement`** (`index.ts:55`) | **sí** (identity del motor) | **sí, y mucho**: `POST error/{ierror}/adjuntos` (`index.ts:97`), `/listo` (`:114`), `GET error/{ierror}/seguimiento` (`:129`), `/detalle` (`:174`), `POST error/{ierror}/solicitar` (`:201`), `/asignar` (`:215`), `/tomar` (`:230`), `/avance` (`:259`), `/soltar` (`:274`), `/resolver` (`:289`), `/abrir` (`:304`); además el CRUD genérico `GET/PUT/DELETE error/{ierror}` (expuesta+administrable → `src/02-controllers/server/routes.ts:78-80`); y el cliente construye la URL a mano en `index.ts:107,122,137` | **b36** | columna a `string` + `b36`; tipos `ierror: number` → `string` (11 acciones en `index.ts:104-312`, `schemas.ts:245,247,282,287`, `fns/servidor.ts:39,85,173,181`, `fns/tabla.ts:44`); `fns/rutas.ts:121` guarda `idorigin: String(ierror)`; tests `tests/plugins/sis-errores/errores.test.ts:49,135-184` y `errores-auditoria.test.ts:95-96` |
| 01-sistema/sis-mcp | — | — | sin entidades (`index.ts:35-74`) | — | — | — | nada |
| 01-sistema/sis-vistas | — | — | sin entidades (`index.ts:98-119`) | — | — | — | nada |
| 01-sistema/sis-voz | `voz_app` | `sis_voz_app` (el `table` del def, en `index.ts`) | `iapp` string(60) (`index.ts:169`) | **no**: es el `iapp` de la app | **sí**: `GET/POST voz/s/config?iapp=` (`index.ts:183,197`) y CRUD `voz/app/{iapp}` (expuesta) | **se queda** (texto) | nada |
| 01-sistema/sis-websocket | — | — | sin entidades (`index.ts:20-22`) | — | — | — | nada |
| 02-identidad/id-identity | `usuarios` | `id_usuarios` | `iusuario` string(120) (`index.ts:47`) | **no**: lo elige el usuario al darse de alta (login) | **sí**: `GET/PUT/DELETE usuario/{iusuario}` (CRUD genérico, expuesta+administrable); además `permisos/s/usuarios/{iusuario}/roles` (id-permisos `index.ts:235`) | **se queda** (texto; es la identidad, no un id de fila) | nada |
| 02-identidad/id-identity | `sesiones` | `id_sesiones` | `jti` string(64) (`index.ts:180`) | **no**: es el `jti` del JWT | no (expuesta:false) | **se queda** (texto; identificador del token) | nada |
| 02-identidad/id-identity | `intentos` | `id_intentos` | `iintento` **int `autoincrement`** (`index.ts:204`) | **sí** | **no**: `exposed:false`, `administrable:false` y ninguna ruta con `pks` (`index.ts:196-217`) | **se queda** (interna: log de intentos de login) | nada |
| 02-identidad/id-identity | `eventos` | `id_eventos` | `ievento` string(64) (`index.ts:226`) | **no**: uuid/id del evento | no (expuesta:false) | **se queda** (texto) | nada |
| 02-identidad/id-permisos | `roles` | `id_roles` | `irol` string(160) (`index.ts:50`) | **no**: clave del rol (global = su clave) | **sí**: `GET/PUT/DELETE permisos/s/roles/{irol}` (`index.ts:164,178,189,200`, alias `@rol` de `index.ts:40`) | **se queda** (texto) | nada |
| 02-identidad/id-permisos | `acciones` | `id_acciones` | `clave` string(120) (`index.ts:73`) | **no**: clave del catálogo (`usuarios.rol`, `tiquetes.ver`…) | **sí**: `GET/PUT permisos/s/acciones` y el CRUD (expuesta) | **se queda** (texto) | nada |
| 02-identidad/id-permisos | `rolAccion` | `id_matriz` | `irol` + `clave` (`index.ts:89-90`) | **no** (compuesta) | sí, como tabla puente (`relaciones` `index.ts:93`) | **se queda** (compuesta: `b36` no admite pk múltiple, `meta.ts:88`) | nada |
| 02-identidad/id-permisos | `usuariosRoles` | `id_asignaciones` | `iusuario` + `iempresa` + `irol` (`index.ts:104-106`) | **no** (compuesta) | tabla puente de asignaciones | **se queda** (compuesta) | nada |
| 02-identidad/id-roles | `globales` | `id_roles_globales` | `iusuario` + `rol` (`index.ts:44-45`) | **no** (compuesta) | no (expuesta:false) | **se queda** (compuesta) | nada |
| 02-identidad/id-roles | `apps` | `id_roles_app` | `iusuario` + `iapp` + `rol` (`index.ts:60-62`) | **no** (compuesta) | no (expuesta:false) | **se queda** (compuesta) | nada |
| 03-comunicacion/com-atencion | `canales` | `com_atencion_canales` | `id` string(40) (`index.ts:55`) | **no**: `idNuevo()` del propio plugin (base36 del reloj + azar, `fns/logica.ts:47-50`) | no (BASE_OCULTA) | **se queda** (texto, formato propio) | nada |
| 03-comunicacion/com-atencion | `clientes` | `com_atencion_clientes` | `id` string(40) (`index.ts:76`) | **no**: `idNuevo()` | no | **se queda** | nada |
| 03-comunicacion/com-atencion | `chats` | `com_atencion_chats` | `id` string(40) (`index.ts:99`) | **no**: `idNuevo()` | **sí**: `GET atencion/calificacion?ichat=&codigo=` — **pública**, la del cliente final (`index.ts:302-306`); `GET atencion/s/mensajes?ichat=` (`:227`); `GET atencion/s/borradores?ichat=` (`:252`) | **se queda** (texto; ya es base36-reloj, `fns/logica.ts:49`) | nada (vigilar: es el id que más sale) |
| 03-comunicacion/com-atencion | `mensajes` | `com_atencion_mensajes` | `id` string(40) (`index.ts:120`) | **no**: `idNuevo()` | no directo (el `ichat` sí) | **se queda** | nada |
| 03-comunicacion/com-atencion | `borradores` | `com_atencion_borradores` | `id` string(40) (`index.ts:145`) | **no**: `idNuevo()` | no | **se queda** | nada |
| 03-comunicacion/com-atencion | `entrenamientos` | `com_atencion_entrenamientos` | `id` string(40) (`index.ts:166`) | **no**: `idNuevo()` | no | **se queda** | nada |
| 03-comunicacion/com-atencion | `calificaciones` | `com_atencion_calificaciones` | `id` string(40) (`index.ts:188`) | **no**: `idNuevo()` | no | **se queda** | nada |
| 03-comunicacion/com-calificaciones | `calificaciones` | `com_calificaciones` | `tdespacio` + `iref` + `iusuario` (`00-common/social.ts:20-27`) | **no** (compuesta) | **sí**: `GET calificacion/{tdespacio}/{iref}/{iusuario}` (CRUD, expuesta+administrable). `iref` es el id de la entidad calificada → **numérico si esa entidad aún no está migrada** | **se queda** (compuesta) | cuando las entidades se migguen a b36, `iref` heredará el id nuevo |
| 03-comunicacion/com-mensajes | `mensajes` | `com_mensajes` | `tdespacio` + `iref` + `imensaje` (`social.ts:39`) | **no** (compuesta); `imensaje` es el índice del hilo (`social.ts:60-62`) | **sí**: `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar` (`index.ts:67-79`) | **se queda** (compuesta) | igual que `iref` |
| 03-comunicacion/com-mensajes | `adjuntos` | `com_adjuntos` | `iadjunto` string(64) (`index.ts:129`) | **no**: `crypto.randomUUID()` (`fns/fuente.ts:44`) | **sí**: `GET adjunto/{iadjunto}` (CRUD, expuesta+administrable) | **se queda** (texto, uuid) | nada |
| 03-comunicacion/com-notificaciones | `notificaciones` | `com_notificaciones` | `id` string(40) (`index.ts:64`) | **no**: `azar(9)` = hex aleatorio (`fns/logica.ts:359`) | no directo; **pero sí por el enlace profundo** `enlace` = `/<espacio>/<ref>` (`fns/logica.ts:296-297,359`), donde `<ref>` es el `iref` de otra entidad | **se queda** (texto) | el id que sale en el enlace profundo es el de la entidad referenciada |
| 03-comunicacion/com-notificaciones | `lecturas` | `com_lecturas` | `inotificacion` + `iusuario` (`index.ts:92-93`) | **no** (compuesta) | no (BASE_OCULTA) | **se queda** (compuesta) | nada |
| 03-comunicacion/com-notificaciones | `suscripciones` | `com_suscripciones` | `id` string(64) (`index.ts:109`) | **no** | no | **se queda** | nada |
| 03-comunicacion/com-notificaciones | `avisos` | `com_avisos` | `id` string(40) (`index.ts:130`) | **no**: `idOrdenable()` (base36-reloj, `fns/logica.ts:160-162,617,654`) | no directo; `enlace` = deep link `/<espacio>/<ref>` (`fns/logica.ts:296-297,693`) | **se queda** (texto) | idem: el `iref` es el que sale |
| 03-comunicacion/com-notificaciones | `preferencias` | `com_preferencias` | `id` string(40) (`index.ts:164`) | **no** | no | **se queda** | nada |
| 03-comunicacion/com-notificaciones | `silencios` | `com_silencios` | `id` string(40) (`index.ts:185`) | **no** | no | **se queda** | nada |
| 03-comunicacion/com-reacciones | `reacciones` | `com_reacciones` | `tdespacio` + `iref` + `iusuario` + `reaccion` (`social.ts:31-35`) | **no** (compuesta) | **sí**: `GET reaccion/{tdespacio}/{iref}/{iusuario}/{reaccion}` (CRUD, expuesta+administrable) | **se queda** (compuesta) | el `iref` numérico migra con su entidad |
| 04-datos/dat-archivos | `carpetas` | `dat_carpetas` | `icarpeta` **int `autoincrement`** (`index.ts:43`) | **sí** | **sí**: `GET archivos/s/arbol?icarpeta=` (`index.ts:146-148`; server `server.ts:110-116`), `POST archivo/{iarchivo}/mover` con `icarpeta` en el cuerpo, y el CRUD genérico `GET/PUT/DELETE archivos/carpeta/{icarpeta}` (expuesta+administrable) | **b36** | `icarpeta` → `string` + `b36`; `ipadre` (FK a `icarpeta`, `index.ts:44,50`) → texto; `server.ts:111-115` (`Number(dato)`) y `server.ts:129`; `schemas.ts:35` (`ZSubirQuery.icarpeta` numérico), `:41` (`ZMoverInput.icarpeta`), `:47,50,53` (tipos `Carpeta`/`Archivo`/`ArchivoPublico`) |
| 04-datos/dat-archivos | `archivos` | `dat_archivos` | `iarchivo` **int `autoincrement`** (`index.ts:64`) | **sí** | **sí**: `GET archivo/{iarchivo}/url` (`index.ts:104-116`), `POST archivo/{iarchivo}/mover` (`:125-137`), CRUD `GET/PUT/DELETE archivo/{iarchivo}` (expuesta+administrable), y `origin`+`idorigin` (p.ej. `errores`/`17`, `index.ts:10`) | **b36** | `iarchivo` → `string` + `b36`; `icarpeta` (FK, `index.ts:65,78`) → texto; `server.ts:71,100-103,168,187` (`Number(i.params["iarchivo"])`, `Number(a.iarchivo)`); `schemas.ts:47,50,53` |
| 04-datos/dat-cdn | — | — | sin entidades (`index.ts:28-51`): sirve archivos por `cdn/{prefijo}/{ruta}` | — | — | — | nada |
| 04-datos/dat-cuturl | `urls` | `dat_urls` | `idurl` **int `autoincrement`** (`index.ts:46`) | **sí** | **no**: el pk **no** sale; lo que sale es el **código** `codigo` (base 62, `fns/cuturl.ts:33-61`), en `GET url/{codigo}` (`index.ts:79`), `POST url/{codigo}/anular` (`:96`) y el fragmento público `sitio.com#u-<tipo>-<codigo>` (`fns/cuturl.ts:66-69`) | **se queda** (interna) **+ nota**: el código público se **deriva** del id (`fns/cuturl.ts:130`: `codigoDe(Number(id["idurl"]), largoMinimo)`), así que migrar `idurl` a b36 cambiaría el formato de los enlaces ya publicados | si se migra: `codigoDe` debe pasar de base 62 a base 36 (`fns/cuturl.ts:33-61,130`) y hay que aceptar los enlaces old |
| 04-datos/dat-embeddings | `cache` | `dat_embeddings_cache` | `icache` **int `autoincrement`** (`index.ts:49`) | **sí** | **parcial**: entidad expuesta **sólo lectura** (`BASE_SOLO_LECTURA`, `schemas.ts:12`), luego el CRUD genérico publica `GET embeddings/entrada/{icache}` (`routes.ts:78`) | **se queda** (interna: caché de vectores) **+ duda**: si se quiere cero ids numéricos en URL, hay que poner `exposed:false` en `cache` | `index.ts:46` (`...BASE_SOLO_LECTURA` → `exposed:false`) |
| 04-datos/dat-embeddings | `proyecciones` | `dat_embeddings_proyecciones` | `iproyeccion` string(40) (`index.ts:74`) | **no** | sí (`GET embeddings/proyeccion/{iproyeccion}`) | **se queda** (texto) | nada |
| 04-datos/dat-embeddings | `contadores` | `dat_embeddings_contadores` | `modelo` + `dims` + `tipo` + `entidad` (`index.ts:95-98`) | **no** (compuesta; `dims` es **int**) | **sí**: `GET embeddings/contador/{modelo}/{dims}/{tipo}/{entidad}` (expuesta sólo lectura) → **`dims` numérico sale en la URL** | **se queda** (contador interno, que la regla exime) **+ duda**: el `exposed` de sólo lectura lo publica | `index.ts:87` (`...BASE_SOLO_LECTURA` → `exposed:false`) o dejar `dims` como texto |
| 04-datos/dat-embeddings | `cursores` | `dat_embeddings_cursors` | `entidad` string(120) (`index.ts:113`) | **no** | sí (`GET embeddings/cursor/{entidad}`) | **se queda** (texto) | nada |
| 04-datos/dat-embeddings | `usuarios` | `dat_embeddings_usuarios` | `iusuario` string(120) (`index.ts:122`) | **no** | sí (`GET embeddings/usuario/{iusuario}`) | **se queda** (texto) | nada |
| 04-datos/dat-rag | `documentos` | `dat_rag_documentos` | `idrag` **int `autoincrement`** (`index.ts:45`) | **sí** | **sí**: `DELETE rag/documento/{id}` (`index.ts:97-107`; server `server.ts:65-66` → `fns/rag.ts:165-176` con `const numero = Number(id)` y `Number.isInteger(numero)`) | **b36** | `idrag` → `string` + `b36`; `fns/rag.ts:73,104,110` (`String(f["idrag"])`), `:167-172` (`ctrl.get({idrag: numero})`, `delete`), `:175` (`motor.olvidar(ctrl.entidad, [numero])`); `orderBy: "-idrag"` (`:135,159`) pasa a ordenar por la secuencia numérica (`controller.ts:174-179`) |
| 05-operacion-y-pagos/ops-penalizaciones | `penalizaciones` | `ops_penalizaciones` | `id` string(200) (`index.ts:34`) | **no**: es la llave del vector (`fns.ts:16-23`: `<ambito>:ip:<ip>` o `<ambito>:global`) | **sí**: `GET penalizacion/{id}` (expuesta, `administrable:false`) | **se queda** (texto, clave compuesta de dominio) | nada |
| 05-operacion-y-pagos/ops-tks | `tks` | `ops_tks` | `id` string(40) con **`sequence`** base 36 (`index.ts:53`) | **sí, pero por `sequence`**: `ops_tks_id`, base 36, `mayus`, patrón `{n:6}` | **sí**: alias `@tk` = `tk/{id}` (`index.ts:41`), `POST tks/{id}/transicion` (`index.ts:213-215`), `GET tk/{id}` (CRUD, expuesta+administrable) | **se queda** — ya es base 36 (equivalente funcional) **+ nota**: `b36` es incompatible con `sequence` (`meta.ts:38`); si se quiere unificar, hay que quitar la `sequence` y poner `b36` (cambia el formato: `mayus` + `{n:6}` → `n.toString(36)` en minúsculas) | opcional: `index.ts:53` → `{ type: "string", pk, b36, length: 40 }` y ajustar el formato esperado por front y tests (`tests/plugins/ops-tks/tks.test.ts`) |
| 05-operacion-y-pagos/ops-tks | `flujos` | `ops_tks_flujos` | `iempresa` + `flujo` (`index.ts:91-92`) | **no** (compuesta) | **sí**: `PUT tks/s/flujos/{flujo}` (`index.ts:200-212`) | **se queda** (compuesta) | nada |
| 05-operacion-y-pagos/ops-tks | `tipos` | `ops_tks_tipos` | `iempresa` + `tipo` (`index.ts:112-113`) | **no** (compuesta) | **sí**: `PUT tks/s/catalogo/{tipo}` (`index.ts:175-187`) | **se queda** (compuesta) | nada |
| 05-operacion-y-pagos/ops-tks | `eventos` | `ops_tks_eventos` | `id` string(40) (`index.ts:135`) | **no**: `idNuevo()` (`fns/servidor.ts:84`) | no (expuesta:false); se ordena por `id` | **se queda** (texto) | nada |
| 05-operacion-y-pagos/pag-pagos | `intentos` | `pag_intentos` | `ipago` string(40) (`index.ts:52`) | **no**: `pg_` + 12 aleatorios (`fns/operaciones.ts:125`) | **no**: lo que sale en la URL es la **`referencia`** (`GET pagos/intento/{referencia}`, `index.ts:113,125`) | **se queda** (texto) | nada |
| 05-operacion-y-pagos/pag-pagos | `eventos` | `pag_eventos` | `id` string(40) (`index.ts:85`) | **no**: `idEvento()` (`fns/operaciones.ts:34`) | no (expuesta:false) | **se queda** | nada |

**Totales:** 46 entidades con pk en `src/03-plugins` (de las que 3 plugins — `sis-mcp`, `sis-vistas`, `sis-websocket`, `dat-cdn` — no tienen ninguna) + 16 en `labs/` = **62 entidades analizadas**.

---

## 2. Entidades con pk numérica expuesta en URL (las que hay que migrar a `b36`)

Son **cuatro** (y una quinta con matiz). Todas cumplen los requisitos de `b36`: pk de **una sola columna**, numérica
`autoincrement`, sin `sequence`.

### 2.1 `sis-errores` · `errores` · `sis_errores` · pk `ierror` (int)

- **Rutas/URLs que la muestran**
  - `POST error/{ierror}/adjuntos` — `index.ts:97-109` (el cliente arma la URL a mano: `conToken(this, \`error/${ierror}/adjuntos\`, …)`, `index.ts:107`).
  - `POST error/{ierror}/listo` — `index.ts:114-124` (URL a mano, `index.ts:122`).
  - `GET error/{ierror}/seguimiento` — `index.ts:129-139` (URL a mano, `index.ts:137`).
  - `GET error/{ierror}/detalle` — `index.ts:174-183`.
  - `POST error/{ierror}/solicitar` — `index.ts:201-210`.
  - `POST error/{ierror}/asignar` — `index.ts:215-225`.
  - `POST error/{ierror}/tomar` — `index.ts:230-240`.
  - `POST error/{ierror}/avance` — `index.ts:259-269`.
  - `POST error/{ierror}/soltar` — `index.ts:274-284`.
  - `POST error/{ierror}/resolver` — `index.ts:289-299`.
  - `POST error/{ierror}/abrir` — `index.ts:304-314`.
  - CRUD genérico (entidad `exposed` + `administrable`): `GET/PUT/DELETE error/{ierror}` — `src/02-controllers/server/routes.ts:78-80`.
- **FKs que apuntan a ella**
  - Ninguna FK declarada en `relations`.
  - **Pero sí una referencia por texto**: `dat-archivos` guarda el error como `origin: "errores"` + `idorigin: String(ierror)` (`src/03-plugins/01-sistema/sis-errores/fns/rutas.ts:121`; columnas en `dat-archivos/index.ts:73-74`). Es una referencia *suelta* (sin `relations`), por lo que al migrar hay que migrar también ese `idorigin` (ya es texto: no hay problema de tipo, sí de **valor**: los ids viejos quedarían colgados).
  - Además `huella`/`repeticiones` agrupan errores por huella (`index.ts:67-68`), no por id: no se rompen.
- **Seed / datos que siembran esa pk**
  - Ningún seed con ids literales: `ierror` lo pone el motor. El "seed" del plugin son las `COLUMNAS_AUDITORIA` (`index.ts:77`) y el registro en caliente (middleware 5xx, `reportarError`, `reportarCliente`).
  - Tests que fijan el tipo: `tests/plugins/sis-errores/errores.test.ts:49` (`(e: { ierror: number })`), `:119,135-184`; `tests/plugins/sis-errores/errores-auditoria.test.ts:22,95-96`; `tests/plugins/sis-errores/sis-errores.test.ts:108-134`.

### 2.2 `dat-archivos` · `archivos` · `dat_archivos` · pk `iarchivo` (int)

- **Rutas/URLs que la muestran**
  - `GET archivo/{iarchivo}/url` — `index.ts:104-116`; server `server.ts:71-72` (`Number(i.params["iarchivo"])`).
  - `POST archivo/{iarchivo}/mover` — `index.ts:125-137`; server `server.ts:100-103`.
  - CRUD genérico: `GET/PUT/DELETE archivo/{iarchivo}` (expuesta + administrable).
  - La URL **firmada** de descarga no lleva el id: `GET archivos/s/descarga?clave=&exp=&sig=` (`fns/archivos.ts:50-53`, `server.ts:77-78`).
- **FKs que apuntan a ella**
  - Ninguna en `relations` (es la raíz).
  - Referencia inversa: `dat-archivos.archivos.idorigin` apunta a la fila de cualquier otra tabla por texto (`index.ts:73-74`); por eso `origin: "errores", idorigin: "17"` es **el caso de uso documentado** (`index.ts:10,12`).
- **Seed / datos que siembran esa pk**: ninguno (autoincrement); el `origin`/`idorigin` de los adjuntos de error sí se siembran en `sis-errores/fns/rutas.ts:121`.

### 2.3 `dat-archivos` · `carpetas` · `dat_carpetas` · pk `icarpeta` (int)

- **Rutas/URLs que la muestran**
  - `GET archivos/s/arbol?icarpeta=` — `index.ts:146-148`; server `server.ts:110-113` (`Number(dato)`).
  - `POST archivos/s/subir?icarpeta=` — `index.ts:82-102` (query, `schemas.ts:35`).
  - `POST archivo/{iarchivo}/mover` con `icarpeta` en el **cuerpo** (`index.ts:125-137`, `schemas.ts:41`) — no es URL, pero el mismo tipo.
  - CRUD genérico: `GET/PUT/DELETE archivos/carpeta/{icarpeta}` (expuesta + administrable).
- **FKs que apuntan a ella**
  - `dat_archivos.icarpeta` → `dat_carpetas.icarpeta` (`index.ts:65`, `relations.carpeta`, `index.ts:78`).
  - `dat_carpetas.ipadre` → `dat_carpetas.icarpeta` (auto-relación, `index.ts:44`, `relations.padre`, `index.ts:50`).
- **Seed / datos que siembran esa pk**: ninguno (autoincrement).

### 2.4 `dat-rag` · `documentos` · `dat_rag_documentos` · pk `idrag` (int)

- **Rutas/URLs que la muestran**
  - `DELETE rag/documento/{id}` — `index.ts:97-107`; server `server.ts:65-66` → `fns/rag.ts:165-176`, donde `const numero = Number(id)` y `if (!Number.isInteger(numero)) throw new ValidationError("El id del documento no es valido")` (`fns/rag.ts:167-168`).
  - El `id` que devuelve `POST rag/documento` (`index.ts:59-70`) es el `idrag` en texto (`fns/rag.ts:104,110`) y el motor de embeddings lo indexa con ese id (`fns/rag.ts:112`, `motor.olvidar(ctrl.entidad, [numero])`, `fns/rag.ts:175`).
- **FKs que apuntan a ella**: ninguna en `relations`; `dat_embeddings_cache.entidad` + `cache.id` guardan el id del documento como texto (`dat-embeddings/index.ts:55-56`) — al migrar, ese `id` cambia de "17" a "h".
- **Seed / datos que siembran esa pk**: ninguno (autoincrement); el índice de embeddings (`dat_embeddings_cache`) sí guarda el id.

### 2.5 (matiz) `dat-cuturl` · `urls` · `dat_urls` · pk `idurl` (int)

**No se migra** (la pk no sale), pero es el caso donde el **id público es una proyección del id interno**, así que hay que
decidirlo a propósito: el código público es **base 62** del `idurl` (`fns/cuturl.ts:130`: `codigoDe(Number(id["idurl"] ?? 0), largoMinimo)`;
base62 en `fns/cuturl.ts:33-61`) y sale en `GET url/{codigo}` (`index.ts:79`), `POST url/{codigo}/anular` (`:96`) y en el
fragmento `sitio.com#u-<tipo>-<codigo>` (`fns/cuturl.ts:66-69`). Si `idurl` pasara a `b36`, el código público cambiaría a
base 36 y **los enlaces ya publicados dejarían de resolver**. Recomendación: **`idurl` se queda numérico** (es interno) y
el código público sigue siendo base 62 — ya es opaco y no numérico para quien lo ve.

---

## 3. Entidades con pk numérica interna (pueden quedarse en autoincrement base 10)

| plugin | entidad | tabla | pk | Por qué se queda |
| --- | --- | --- | --- | --- |
| 02-identidad/id-identity | `intentos` | `id_intentos` | `iintento` int autoincrement (`index.ts:204`) | Log de intentos de login: `exposed:false`, `administrable:false` y **ninguna ruta** con `pks` (`index.ts:196-217`). No sale de la base. |
| 04-datos/dat-embeddings | `cache` | `dat_embeddings_cache` | `icache` int autoincrement (`index.ts:49`) | Caché de vectores: se purga por TTL (`schemas.ts:15`) y **nunca se referencia desde fuera**. Matiz: al ser `exposed` (sólo lectura, `BASE_SOLO_LECTURA` en `schemas.ts:12`) el CRUD genérico publica `GET embeddings/entrada/{icache}` → **duda**: si la regla es "cero ids numéricos en URL", hay que poner `exposed:false` (`index.ts:46`). |
| 04-datos/dat-embeddings | `contadores` | `dat_embeddings_contadores` | `modelo`+`dims`+`tipo`+`entidad` (`index.ts:95-98`) | Contadores: la regla los exime explícitamente. Matiz: `dims` es `int` y **sale en la URL** (`GET embeddings/contador/{modelo}/{dims}/{tipo}/{entidad}`) por el `exposed` de sólo lectura → **duda**: `exposed:false` o `dims` en texto. |
| 04-datos/dat-cuturl | `urls` | `dat_urls` | `idurl` int autoincrement (`index.ts:46`) | La pk no sale; sale el `codigo` derivado (§2.5). |
| 04-datos/dat-embeddings | `cursores` | `dat_embeddings_cursors` | `entidad` string | Ya es texto; es el cursor opaco del indexado. |

Los **contadores y logs** que la regla menciona como ejemplos son justo `id_intentos` y `dat_embeddings_cache` /
`dat_embeddings_contadores`.

---

## 4. Entidades con pk de texto (ya son texto: ni `autoincrement` ni generadas por el motor)

Todas estas **ya cumplen el spirit de la regla** (el id no es un entero autoincremental) y **no se deben tocar** con la
bandera `b36`, porque `b36` exige que **la marca la ponga el motor** (`meta.ts:36-42`): aquí la pone la entidad, con un
formato propio que depende del dominio.

| Formato de id | Entidades | Quién lo pone y por qué NO se toca |
| --- | --- | --- |
| **Slug de negocio** (`iapp`) | `sis-apps.apps` (`index.ts:45`), `sis-voz.voz_app` (`:169`) | El `iapp` es la clave legible de la app (`fns/logica.ts:16` la normaliza); travels en la cabecera `X-App` y en las URLs (`apps/{iapp}/publica`). Es un identificador **humano**, no un id de fila: pasarlo a base 36 rompería el `X-App` y los `seed` de cada consumidor. |
| **Identidad del usuario** (`iusuario`) | `id-identity.usuarios` (`index.ts:47`), `id-permisos.usuariosRoles` (`:104`) | El usuario **elige** su id al darse de alta (login). Es la clave de acceso; base 36 no aporta nada y rompería las credenciales. |
| **JWT / uuid** | `id-identity.sesiones.jti` (`index.ts:180`), `id-identity.eventos.ievento` (`:226`), `com-mensajes.adjuntos.iadjunto` (`index.ts:129`, `crypto.randomUUID()` en `fns/fuente.ts:44`) | Identificadores opacos de sesión/archivo. Ya no son numéricos: cumplen la regla tal cual. |
| **Base 36 de reloj (propio)** | `com-atencion.*.id` (7 entidades, `index.ts:55,76,99,120,145,166,188`; generador `fns/logica.ts:47-50`), `com-notificaciones.avisos.id` (`index.ts:130`; `idOrdenable()` en `fns/logica.ts:160-162`) | Ya son **texto base 36 ordenable por reloj**, generados por el plugin: funcionalmente equivalente a lo que quiere la bandera. Migrarlos a `b36` cambiaría el formato de ids que ya viven en URLs públicas (`atencion/calificacion?ichat=`) sin ganar nada. |
| **Hex aleatorio** | `com-notificaciones.notificaciones.id` (`index.ts:64`; `azar(9)` en `fns/logica.ts:359`) | Id opaco; no numérico. |
| **Prefijo de dominio** | `pag-pagos.intentos.ipago` (`index.ts:52`; `pg_`+azar en `fns/operaciones.ts:125`), `ops-penalizaciones.penalizaciones.id` (`index.ts:34`; vector en `fns.ts:16-23`), `com-notificaciones.suscripciones.id` (`index.ts:109`) | El id **forma parte del contrato** (`pg_…`, `<ambito>:ip:<ip>`): el prefijo dice qué es. |
| **Clave del catálogo / clave de rol** | `id-permisos.acciones.clave` (`index.ts:73`), `id-permisos.roles.irol` (`:50`), `ops-tks.tipos`/`flujos` (`:91-92,112-113`) | Claves de negocio (`usuarios.rol`, `tiquetes.ver`, `GENERAL`); se comparan por código, no son ids de fila. |
| **Índice del hilo** | `com-mensajes.mensajes.imensaje` (`00-common/social.ts:39,60-62`) | Es el índice jerárquico del hilo (`10.0.1`), no un id. |
| **Referencia genérica** | `com-calificaciones.calificaciones.iref`, `com-reacciones.reacciones.iref`, `com-mensajes.mensajes.iref` (`social.ts:20-35`) | Apuntan a la entidad referenciada; heredan el formato de esa entidad. Si esa entidad migra a `b36`, el `iref` pasa a ser base 36 sin tocar nada aquí (ya es texto). |
| **Secuencia base 36 del motor (equivalente a `b36`)** | `ops-tks.tks.id` (`index.ts:53`) | Ya es base 36 y la pone el motor (`sequence` con `base: 36`). **No** se puede marcar `b36` (incompatible con `sequence`, `meta.ts:38`), pero el efecto es el mismo. Única diferencia: el formato (`mayus` + `{n:6}`) ≠ `n.toString(36)`. Si se unifica, hay que tocar front y tests. |
| **Pk compuesta** | `id-permisos.rolAccion` (`:89-90`), `id-permisos.usuariosRoles` (`:104-106`), `id-roles.globales` (`:44-45`), `id-roles.apps` (`:60-62`), `com-atencion` (ninguna), `dat-embeddings.contadores` (`:95-98`) | `b36` exige pk de **una sola columna** (`meta.ts:88`): imposible. |

---

## 5. Labs y ejemplos

### 5.1 `labs/examples` (5 entidades, `labs/examples/domain.ts`)

| entidad | tabla | pk actual | ¿la genera el motor? | ¿aparece en una URL? | decisión | qué hay que cambiar |
| --- | --- | --- | --- | --- | --- | --- |
| `Categoria` | `categorias` (`backend.ts:15`) | `icategoria` int autoincrement (`domain.ts:32`) | sí | **sí**: `GET categoria/{icategoria}` (CRUD genérico, entidad expuesta) | **b36** | `domain.ts:32` → `{ type: "string", pk, b36, length: 40 }`; `backend.ts:26` (`categorias.get({ icategoria: p.icategoria })`); `server.ts:18-21` (el seed crea la categoría y la usa como FK) |
| `Producto` | `productos` (`backend.ts:17`) | `iproducto` int autoincrement (`domain.ts:55`) | sí | **sí**: `GET producto/{iproducto}`, `POST producto/{iproducto}/ajustarStock` (endpoint `scope:"one"`, `domain.ts:97`) | **b36** | `domain.ts:55`; `backend.ts:33-42` (`p.pkOnly()`, `send(\`ajustando ${p.iproducto}\`)`), `:55`; `labs/examples/docs/productos.md` |
| `Pedido` | `pedidos` (`backend.ts:64`) | `ipedido` int autoincrement (`domain.ts:106`) | sí | **sí**: `GET pedido/{ipedido}` | **b36** | `domain.ts:106`; FK `lineas.ipedido` (`domain.ts:123`) |
| `Linea` | `pedido_lineas` (`backend.ts:65`) | `ipedido` + `ilinea` int (`domain.ts:123-124`) | **no**: la genera la entidad (compuesta) | **sí**: `GET pedido/linea/{ipedido}/{ilinea}` | **se queda** (compuesta) pero **sus FKs** (`ipedido`) pasan a texto al migrar `Pedido` | `domain.ts:123-124`: `ipedido` → texto |
| `Crisis` | `crisis` (`backend.ts:66`) | `codigo` string(20) (`domain.ts:154`) | no | sí (`GET crisis/{codigo}`) | **se queda** (texto) | nada |

**Nota:** el seed de `labs/examples/server.ts:17-22` **no fija ids literales** (los crea el motor y luego los usa como FK:
`beb.icategoria`), así que migrar a `b36` no obliga a cambiar el seed; el `backend.ts:26` sí cambia de tipo.

### 5.2 `labs/megaretail` (11 entidades, `labs/megaretail/api/src/domain/domain.ts`)

Todas las entidades son **`exposed`** (`domain.ts:36,52,66,89,126,159,199,228,266,299,333`) y todas las pk son
**int `autoincrement`**, salvo la venta, que además lleva un `consecutivo` por `sequence` (`domain.ts:40`).

| entidad | tabla | pk | ¿aparece en una URL? | decisión |
| --- | --- | --- | --- | --- |
| `sede` | `sedes` | `id_sede` int autoincrement (`domain.ts:23`) | **sí**: `GET sede/{id_sede}`; además `id_sede` va en el **cuerpo** de `POST inventarios/compra` y `POST ventas/registrar` (`schemas.ts:9,13,17`) | **b36** |
| `proveedor` | `proveedores` | `id_proveedor` int autoincrement (`:42`) | sí (`GET proveedor/{id_proveedor}`) | **b36** |
| `categoria` | `categorias` | `id_categoria` int autoincrement (`:58`) | sí (`GET categoria/{id_categoria}`) | **b36** |
| `producto` | `productos` | `id_producto` int autoincrement (`:72`) | sí (`GET producto/{id_producto}`) | **b36** |
| `producto_proveedor` | `producto_proveedores` | `id_producto` + `id_proveedor` int (`:114-115`) | sí (`GET producto-proveedor/{id_producto}/{id_proveedor}`) | **se queda** (compuesta) — sus dos FKs pasan a texto |
| `inventario` | `inventarios` | `id_sede` + `id_producto` int (`:146-147`) | sí (`GET inventario/{id_sede}/{id_producto}`) | **se queda** (compuesta) |
| `vendedor` | `vendedores` | `id_vendedor` int autoincrement (`:187`) | sí (`GET vendedor/{id_vendedor}`) | **b36** |
| `cliente` | `clientes` | `id_cliente` int autoincrement (`:217`) | sí (`GET cliente/{id_cliente}`) | **b36** |
| `venta` | `ventas` | `id_venta` int autoincrement (`:248`) | sí: `GET venta/{id_venta}` y **`POST venta/{id_venta}/anular`** (`domain.ts:274`, `pks`) | **b36** (el `consecutivo` `VTA-{n:6}` es aparte, `domain.ts:40`) |
| `detalle` | `detalles` | `id_detalle` int autoincrement (`:286`) | sí (`GET detalle/{id_detalle}`) | **b36** |
| `movimiento` | `movimientos` | `id_movimiento` int autoincrement (`:318`) | sí (`GET movimiento/{id_movimiento}`) | **b36** |

**Evidencia de que el id sale en la URL desde el front**: el front usa el controller genérico
`controller(e.plural).get({ [remoto]: v })` (`labs/megaretail/front/src/js/components/mr/mr-relation-field.ts:19`), y el
cliente DER construye `GET /api/<plural>/<pk>`; lo mismo en el flujo de negocio con `pks`
(`labs/megaretail/front/src/js/components/mr/mr-flow.ts:69`).

**Seed** (`labs/megaretail/api/src/seed.ts`): **no fija ids literales**; toma los ids generados por el motor y los
encadena como FK (`cat("Tecnología")` → `id_categoria`, `prov(0)` → `id_proveedor`, `prod("TEC-001")` → `id_producto`,
líneas 54-95). Al migrar a `b36` los tipos de esas variables pasan de `number` a `string` (el seed ya usa `!` y
`id_x!`, así que el ajuste es de tipos, no de valores). Los contratos Zod del API y del front (`api/src/domain/schemas.ts:9,13,17,29,35,37,41,45`) llevan `z.number().int().positive()`: **hay que pasarlos a `z.string()`**.

**Ojo con el flujo**: `POST inventarios/compra` y `POST ventas/registrar` llevan los ids **en el cuerpo**, no en la URL;
el `id_venta` sí sale en `POST venta/{id_venta}/anular`.

---

## 6. Estado final (8-dic-2026): pk antes → después

Lo aplicado en este encargo (motor + plugins + labs):

| plugin | entidad | tabla | pk ANTES | pk DESPUÉS | por qué |
| --- | --- | --- | --- | --- | --- |
| 01-sistema/sis-errores | `errores` | `sis_errores` | `ierror` int `autoincrement` | `ierror` **string `b36`** | sale en 11 rutas `error/{ierror}/…` y en el CRUD genérico |
| 04-datos/dat-archivos | `archivos` | `dat_archivos` | `iarchivo` int `autoincrement` | `iarchivo` **string `b36`** | sale en `archivo/{iarchivo}/url`, `/mover` y en el CRUD |
| 04-datos/dat-archivos | `carpetas` | `dat_carpetas` | `icarpeta` int `autoincrement` | `icarpeta` **string `b36`** | sale en `archivos/carpeta/{icarpeta}` y en `?icarpeta=` |
| 04-datos/dat-rag | `documentos` | `dat_rag_documentos` | `idrag` int `autoincrement` | `idrag` **string `b36`** | sale en `DELETE rag/documento/{id}` |
| labs/examples | `Categoria` | `categorias` | `icategoria` int `autoincrement` | `icategoria` **string `b36`** | CRUD `categoria/{icategoria}` |
| labs/examples | `Producto` | `productos` | `iproducto` int `autoincrement` | `iproducto` **string `b36`** | CRUD `producto/{iproducto}` y `producto/{iproducto}/ajustarStock` |
| labs/examples | `Pedido` | `pedidos` | `ipedido` int `autoincrement` | `ipedido` **string `b36`** | CRUD `pedido/{ipedido}` |

Las **FKs** que apuntan a esas pks pasaron de `int` a `string`: `dat_archivos.icarpeta`, `dat_carpetas.ipadre`,
`labs/examples` `productos.icategoria` y `lineas.ipedido`.

### Lo que se queda (y por qué)

| Entidad | pk | por qué se queda |
| --- | --- | --- |
| `id-identity.intentos` | `iintento` int | interna: `exposed: false`, sin rutas con pks (log de intentos de login) |
| `dat-embeddings.cache` | `icache` int | caché INTERNA: se declara `expose: ["list", "query", "doc"]` → sus rutas de pk **no** se publican, así que el id numérico no sale en ninguna URL (el listado y el `query` siguen) |
| `dat-embeddings.contadores` | compuesta (`modelo`,`dims`,`tipo`,`entidad`) | clave de negocio (no es un id de fila); `dims` es el número de dimensiones del modelo |
| `dat-cuturl.urls` | `idurl` int | interna: lo que sale en la URL es el **código** en base 62 (`GET url/{codigo}`), que se deriva del id |
| `ops-tks.tks` | `id` string (`sequence` base 36, `mayus`, `{n:6}`) | ya es base 36 y lo pone el motor (equivalente funcional); el formato `A000001` es el NÚMERO del tiquete: no se toca |
| pks de texto que pone la entidad | `iusuario`, `iapp`, `irol`, `clave`, `id` (atencion/notificaciones), `ipago`… | son claves de negocio o identificadores externos (el id del usuario, el slug de la app, un uuid): no los genera el motor y base 36 no les aporta nada |

### Pendiente

- **`labs/megaretail`** (9 entidades con pk simple: `id_sede`, `id_proveedor`, `id_categoria`, `id_producto`,
  `id_vendedor`, `id_cliente`, `id_venta`, `id_detalle`, `id_movimiento`): **NO migrada**. Su API consume DER por CDN
  al SHA `66caa752…`, que aún no tiene la bandera `b36` (este trabajo no lleva commit: lo publica el sistema). Al
  republicar el núcleo hay que repinear el lab y migrar sus pks (y sus FKs `id_*` a texto).
- **Caché de embeddings**: sus filas guardan el id del documento RAG como texto (`"17"` → `"h"`). No se migran: es una
  caché con TTL (180 días) y se puede purgar.

## 7. El motor (resumen de lo implementado)

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Bandera | `src/00-common/banderas.ts` (`export const b36 = true;`) | la constante que se activa en la columna. |
| Tipo | `src/00-common/schemas.ts` (`ColumnDef.b36?: true`) | la columna marcada `b36`. |
| Reglas | `src/01-objects/meta.ts` (`b36Of`) | exige columna de texto; incompatible con `sequence` y con `autoincrement`; sólo la pk, y de una columna. |
| Motor | `src/02-controllers/server/controller.ts` (`b36Field`, `b36Value`, `b36Col`, `orderExpr`) | contador por entidad, id = `n.toString(36)`, columna interna `_b36_<campo>` con la secuencia numérica (orden y rango). |
| Secuencia | `src/02-controllers/server/engines.ts` (`setValue`) | la secuencia sólo avanza (un id explícito no puede repetir al siguiente). |
| Migración | `src/02-controllers/server/migraciones.ts` (`migrarPkAB36`) | idempotente, por motor: `n` → `n.toString(36)`, FKs, secuencia desde el máximo; la llama el `seed()`. |
| Detector | `tools/auditar-der/detector-pk-b36.mjs` + `tests/arch/pk-b36.test.ts` | bloquea una pk NUMÉRICA expuesta en una URL. |
| Pruebas | `tests/server/b36.test.ts` | generación, unicidad bajo concurrencia, orden por la secuencia, ida y vuelta y migración con datos (SQLite y PGlite). |
