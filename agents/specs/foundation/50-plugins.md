---
title: "50 — Plugins JSON: createClient / createServer, identidad, permisos, embeddings, archivos, errores y penalizaciones"
tags: [der, specs]
aliases: [plugins]
---

# 50 — Plugins JSON: createClient / createServer, identidad, permisos, embeddings, archivos, errores y penalizaciones

Área `PLG`. Un plugin es un JSON transversal; el consumidor arma lo que necesita y nunca recibe clases.

## 1. WHAT

### Plugin JSON

- **[W-PLG-01]** Un plugin transversal es `{ name, entities?, irregularPaths? }`: `entities` (clave → definición de entidad con `schema`, singular/plural, `table`, `security`, hooks, `paths` y, EXPLÍCITOS, `exposed` y `administrable`) e `irregularPaths` (clave → path que no pertenece a ninguna entidad). Un path (`IrregularPath`) es `{ method, path, prefix?, pks?, security?, zod?, returns?, id?, ops? }`; sus `ops` son funciones con `this` = el plugin armado que quedan como métodos del plugin.
- **[W-PLG-02]** El JSON del server es el transversal con un push (`Obj.insert`) de particularidades: por entidad lo de servidor (`hidden`, `actions`, `expose`, `sse`, `computed`, handlers de endpoints y de `paths`…), por path `handler`/`sse` (y `ops` de server), más `cfg` (Zod de la configuración), `security` (implementaciones de puertas), `seed` y `setup`. Lo que define la entidad va a la entidad; lo demás a la config del controller; el server puede sobreescribir `ops`.
- **[W-PLG-03]** `createClient(json, { baseUrl, fetch?, headers?, token?, onToken? })` devuelve `{ name, def, config, controllers (uno por clave), state, token, setToken, headers(), request(), call(path, body?, pks?) }` + las `ops` de todos los paths como métodos. `call` busca el path (irregular del plugin o `paths` de una entidad), resuelve la ruta (prefijo, `{pks}` desde un objeto `{ pk: valor }` o un pojo), valida el body con `zod` antes del fetch (error de validación sin salir), manda GET como query string, y castea según `returns` (`pojo`, `list`, `json`, `void`/204). `headers()` incluye `Authorization: Bearer <token>` cuando hay token y `setToken` avisa a `onToken`.
- **[W-PLG-04]** `createServer(json, { db, cfg?, env?, services? })` (`services`: dependencias vivas que no son JSON, disponibles en `plugin.services`) valida `cfg` con el Zod del plugin (error «Configuración de "x" inválida: …»), resuelve `"env:NOMBRE"` en profundidad (de `env` o del proceso; ausente → error que nombra la variable), crea un `ServerController` por entidad en `db` (una `exposed: false` no publica rutas), resuelve los paths (sin `handler` ni `sse` → error), enlaza las puertas con `this` = plugin, expone las `ops` como métodos, llama `setup` y devuelve el plugin (`controllers`, `list`, `routes`, `security`, `state`, `router`, `seed()`).
- **[W-PLG-05]** Una entidad de plugin se registra una sola vez en el registro global: si el client y el server del mismo proceso arman el mismo JSON, comparten la misma entidad (misma clave de plural y mismo nombre). El nombre default es `<plugin>.<clave>`.
- **[W-PLG-06]** Hermeticidad: un plugin no depende de otro; referencia entidades ajenas solo por nombre (resuelto en diferido) y funciona sin ellas. El consumidor puede usar identidad con un sistema de permisos propio, permisos con un sistema de identidad propio, o ninguno.

### Identidad

- **[W-PLG-07]** Entidades: `usuarios` (`iusuario` pk texto, `nombre`, `email`, `bactivo` default true, `jdata`, `creado`, `hash` oculto, `password` virtual; `exposed` y `administrable`), `sesiones`, `intentos`, `eventos` (`exposed: false`: solo se tocan por los paths de sesión); tablas `id_*` (`id_usuarios`, `id_sesiones`, `id_intentos`, `id_eventos`). `password` llega en POST/PUT (mínimo 8, «La contraseña debe tener al menos 8 caracteres»; obligatoria al crear: «Falta la contraseña»), se guarda solo su hash y nunca se devuelve ni se puede consultar o filtrar (400).
- **[W-PLG-08]** Configuración: `secret` (obligatorio, ≥ 32 caracteres, `env:`), `pepper` (≥ 32; default el secret), `expiresIn` (86400), `issuer`, `iterations` (10000..100000, default 100000), `admin` `{ usuario, password ≥ 8, nombre? }`, `security` (`maxAttempts` 1..100, `windowSeconds`, `lockSeconds`, `blockNewDevice`, `travel { enabled, minMinutes, block }`, `password { minLength ≥ 8 }`), `jwt` (`alg` HS384|ES256, `kid`, `privateJwk`, `publicJwk`), `trustProxy` 0..10, `trustedIssuers`. Claves desconocidas se rechazan.
- **[W-PLG-09]** Las acciones de sesión son `paths` de la entidad `usuarios`: las que aún no conocen al usuario cuelgan del plural (`usuarios/login`, `usuarios/events`); las del usuario de la sesión cuelgan del singular sin pks (`usuario/logout`, `usuario/logout/all`, `usuario/sessions`, `usuario/password`). `POST usuarios/login { usuario, password }` → `{ token, tipo: "Bearer", expira, usuario: { iusuario, nombre } }` y crea una sesión; 400 si falta un campo; 401 «Usuario o contraseña inválidos» ante usuario inexistente, contraseña errada o usuario inactivo; 429 «Demasiados intentos fallidos…» si hay bloqueo (por IP o por usuario, `maxAttempts` fallos en la ventana; expira tras `lockSeconds`, incluso con la contraseña correcta); 403 «Dispositivo no reconocido…» con `blockNewDevice` y huella nueva (el primer login nunca es nuevo); 403 «…ubicación inesperada» con `travel.block` y cambio de IP en menos de `minMinutes` desde el último login correcto. Cada intento se audita (IP real, user-agent, SO, navegador, tipo de equipo, resultado `ok|fallo|bloqueado`, motivo) y cada login/evento de seguridad queda en `eventos`.
- **[W-PLG-10]** Token: JWT HS384 (o ES256 con JWKS en `GET /.well-known/jwks.json`; `trustedIssuers` acepta tokens ES256 de otros emisores) con `sub`, `jti`, `iat`, `exp`, `iss?`, `nombre?`. La puerta `extract` lee `Authorization: Bearer <token>`: sin cabecera → anónimo; cabecera malformada o token no verificable → 401 «Token inválido: …»; vencido → 401 «Token vencido»; sesión revocada/inexistente → 401 «Sesión cerrada o inexistente»; usuario inactivo → 401 «Usuario inactivo». El rol no viaja en el token. El último acceso de la sesión se refresca con throttle.
- **[W-PLG-11]** Paths con sesión: `DELETE usuario/logout` (204; revoca la sesión), `DELETE usuario/logout/all` (`{ revocadas }`), `GET usuario/sessions` (vigentes con ip/dispositivo/so/navegador/último acceso y `actual`), `PUT usuario/password { actual, nueva }` (401 si la actual no coincide; 400 si no cumple la política o es igual; revoca las demás sesiones y devuelve `{ revocadas }`), `GET usuarios/events` (filtros `iusuario`, `accion`, `desde`, `hasta`, `limit` 1..500, `offset`; fecha inválida o límite fuera de rango → 400). Sin sesión → 401. El único path irregular del plugin es `GET /.well-known/jwks.json`.
- **[W-PLG-12]** Cliente: `login` (valida con el mismo Zod; guarda el token y deja la sesión singleton del registro `{ id, nombre, expira }`), `logout`/`logoutAll` (olvidan el token y la sesión aunque falle la petición), `sessions`, `changePassword(actual, nueva)`, `events(query)`; `headers()` sirve para cualquier otro controller.
- **[W-PLG-13]** `seed`: crea el usuario `admin` configurado si no existe.

### Permisos (un solo sistema: `id-permisos`)

> Consolidado (sección B del plan): el plugin viejo `permissions` (grupos/roles con vector de acciones por verbo) y el
> `permisos` (catálogo + matriz booleana) son **uno solo**. Este bloque describe el modelo **actual**.

- **[W-PLG-14]** Entidades (nombres `permisos.*`, todas `exposed: false` y `administrable: false`: las sirve por sus rutas, no por CRUD): `roles` (`irol` pk, `iempresa` null = GLOBAL, `grupo`, `clave`, `nombre`, `descripcion`, `etiqueta`, `nivel`, `sistema`, `bactivo`, `fhcre`; tabla `id_roles`), `acciones` (`clave` pk, `grupo`, `descripcion`, `orden`, `sistema`; tabla `id_acciones`: el catálogo), `rolAccion` (`irol` + `clave` pk, `permitido` booleano; tabla `id_matriz`: la matriz editable) y `usuariosRoles` (`iusuario` + `iempresa` + `irol` pk, `fhcre`, `fhasigno`, `finicial`, `ffinal`, `bprincipal`; tabla `id_asignaciones`). El `irol` de un rol global es su clave (`root`); el de un rol de empresa es `empresa:clave`. No hay entidad de grupos: el grupo es la columna `grupo` del rol.
- **[W-PLG-15]** Configuración: `cabeceraEmpresa` (`x-empresa`), `empresaGlobal` (`*`), `accionesExtra` (acciones del consumidor que se añaden al catálogo), `aliases` (id estable de ruta → clave del catálogo), `denyByDefault` (false), `admins` (los que reciben el rol de administrador al sembrar), `rolAdmin` (`admin`) y `asignaciones` (`{ iusuario, iempresa?, roles[] }` para sembrar). Claves desconocidas se rechazan.
- **[W-PLG-16]** Matriz booleana: el permiso se resuelve por **ACCIÓN**, nunca por nombre de rol ni por verbo. Para cada rol vigente del usuario (asignado a esa empresa o global), la celda explícita gana sobre el comodín `*` del mismo rol; los roles se **suman** (unión: el permiso de cualquiera vale). `nivel` ordena y desempata (badge, rol principal) pero **no concede permisos**. Sin sesión → negado «Sin sesion» / «Requiere autenticacion». El comodín `*` de un rol concede todo, también lo que no está en el catálogo.
- **[W-PLG-17]** Paths irregulares: `GET permisos/mios` (sesión) → `{ iusuario, iempresa, rol, roles, permisos, permitidas }` (el mapa COMPLETO acción → permitido); `GET permisos/puede?clave=` → `{ permitido }`; `GET permisos/roles` → el catálogo de roles visibles en la empresa (exige `permisos.ver`); `POST permisos/roles` → crea un rol (y su matriz inicial); `PUT permisos/roles/{irol}` → nombre, descripción, etiqueta, nivel o baja; `DELETE permisos/roles/{irol}` → borra un rol de empresa (los de sistema no se borran) y su matriz y sus asignaciones; `GET|PUT permisos/roles/{irol}/matriz` → la matriz del rol contra todo el catálogo y su cambio (`{ acciones: [{ clave, permitido }], reemplazar? }`); `GET|PUT permisos/acciones` → el catálogo de acciones y su alta/edición; `GET|PUT permisos/usuarios/{iusuario}/roles` → los roles del usuario en la empresa y su reemplazo. Toda escritura exige `permisos.editar` (o `permisos.asignar` para asignar roles).
- **[W-PLG-18]** La puerta del registro (`security.permissions`) usa la **misma matriz** que ve el front: la acción de la ruta es su id estable (`GET:/permisos/roles`) y `cfg.aliases` la traduce a una clave del catálogo; si la clave no está en el catálogo se permite (o se **NIEGA** si `denyByDefault`). `security.actions` del controller vincula acciones a ids propios; `/cfg` es una sola acción `CFG:/<plural>`.
- **[W-PLG-19]** Cliente: `misPermisos()`, `puede(clave)`, `roles()`, `crearRol(input)`, `editarRol(irol, input)`, `borrarRol(irol)`, `matriz(irol)`, `ponerMatriz(irol, input)`, `acciones()`, `crearAccion(input)`, `rolesUsuario(iusuario)` y `asignarRoles(iusuario, input)`.
- **[W-PLG-20]** `seed`: inserta **solo lo que falta** el catálogo de acciones y los roles base (`root`, `gerente`, `admin`, `auditor`, `agente`, `wrkr`, `lector`, `cliente`) con su matriz, y asigna `rolAdmin` a `admins`. Un rol o una acción ya existentes no se tocan: el dueño manda.

### Embeddings

- **[W-PLG-21]** Caché por huella: `embeber` calcula la huella del texto canónico (Unicode NFKC, espacios colapsados, recorte, minúsculas por defecto) y, si existe para ese modelo y proyección, incrementa `hits`, fija `fultimohit` y devuelve sin llamar al modelo. Un hit y un miss devuelven el mismo vector. El texto no se guarda. Texto vacío → 400; miss sin proveedor → 503; número de vectores o dimensiones inesperadas → 502.
- **[W-PLG-22]** Una fila por referencia (`tipo`, `entidad`, `id`): otro registro con el mismo texto copia el vector sin llamar al modelo y cuenta como hit. Un documento con otro texto pierde su fila anterior. `modelo` y `dims` son columnas.
- **[W-PLG-23]** Entidades `cache`, `proyecciones`, `contadores` y `cursores`: expuestas, no administrables y con seguridad; el vector nunca sale por CRUD. Depuración por el JSON de consulta de DER.
- **[W-PLG-24]** Reducción por modelo (`metodo`, `dims`, `decimales`, `semilla`): la proyección se guarda con un id derivado de sus parámetros, se lee de la tabla y se aplica igual a documentos y consultas, en cualquier isolate. Otra proyección es otro espacio: sus filas no sirven como hit.
- **[W-PLG-25]** Reglas de purga como datos validados: forma con Zod (claves desconocidas, identificadores mal formados, regla sin criterio sin `todo: true`, nombres reservados y más de 90 parámetros se rechazan al armar) y contra la entidad (desconocida, en otra base, pk compuesta, columna inexistente, virtual, oculta o json, operador o valor incompatible con el tipo) en `seed`, `purgar` y `reglas`. Nunca aceptan SQL.
- **[W-PLG-26]** Criterios en AND: alcance (`entidad`, `tipo`, `modelo`), `sinHitsDias` (último hit o, si nunca hubo, creación), `edadDias`, `hitsMenorQue`, `donde` sobre columnas de la entidad referida y `huerfanos`; junto a `donde`, `huerfanos` es O. `donde` y `huerfanos` aplican solo a documentos.
- **[W-PLG-27]** Corrida: `obsoletas`, reglas por prioridad, `general` (salvo alcances `excluirDeGeneral`) y, si se supera `maxFilas` o `maxBytes`, reglas `soloPresion` por `orden` y `lru` hasta `objetivoPct`, lo menos usado primero. `lote` × `maxLotes` acota la corrida y `pendiente` avisa que falta otra.
- **[W-PLG-28]** Simulación: mismo plan sin borrar, con lo que cada paso tomaría sin contar lo de los anteriores y una muestra sin vector; en pasos normales coincide con la corrida real, y bajo presión la parte de un paso se marca `estimado`.
- **[W-PLG-29]** Búsqueda: `exacta` (columna igual sin mayúsculas, o misma huella del documento) > `contiene` > `embedding` (índice inyectado o coseno sobre la caché, con `minScore`); un registro queda con su mejor origen. `filtros` por entidad aplica a todas las fuentes. Sin proveedor degrada a texto con `semantica: false`. Un índice con otras dimensiones que la proyección → error.
- **[W-PLG-30]** Estadísticas: filas, bytes, hits, misses, purgadas y tasa, total, por modelo y por referencia; hits, misses y purgadas sobreviven a la purga.
- **[W-PLG-31]** Alimentación: `alimentar` lee de cada entidad configurada una tanda con pk mayor que su cursor guardado, arma el texto con `columnas` y `etiquetas`, y embebe; lo que ya estaba es hit. `reiniciar` vuelve al principio.

### Servicios del consumidor, auditoría y LLM

- **[W-PLG-40]** DER no ejecuta servicios externos: define datos, rutas y helpers. Lo externo lo vincula el consumidor en `services` del plugin o en el singleton `servicios`, en ese orden.
- **[W-PLG-41]** El singleton guarda credenciales con `env:` resuelto; un `env:` sin definir deja el campo fuera sin tumbar el arranque (el servicio es opcional).
- **[W-PLG-42]** Las entidades con dueño comparten `COLUMNAS_AUDITORIA`: `propietario_tipo` (`usuario`, `pagina`, `ninguno`), `propietario`, `apporigin`, `iporigin`, `fhcre`, `fhmod`.
- **[W-PLG-43]** `proveedorLlm` no llama a ningún modelo: ejecuta acciones del consumidor con su credencial y responde qué regla aplica a un mime. Sin credencial, la acción no está disponible.

### Gestión de archivos

- **[W-PLG-50]** Carpetas y archivos con CRUD; la `ruta` de una carpeta la deriva el server y `(ipadre, nombre)` es único.
- **[W-PLG-51]** Un archivo se relaciona con cualquier tabla por `origin` + `idorigin`, sin FK rígida.
- **[W-PLG-52]** Los bytes los mueve un almacén del consumidor; sin él, las rutas que lo necesitan responden 503.
- **[W-PLG-53]** Subida: rechaza vacíos, excesos y ejecutables; objeto primero y fila después, con compensación si falla la fila.
- **[W-PLG-54]** Descarga pública pero firmada con vida corta; una firma vencida o alterada responde 403.
- **[W-PLG-55]** Borrar una fila, también en plural, borra su objeto.
- **[W-PLG-56]** `archivos/arbol` da subcarpetas y archivos visibles de una carpeta.

### Errores

- **[W-PLG-60]** Con sesión confiable el reporte pasa directo; sin ella exige el código (mínimo 8) y aplica penalizaciones; sin código configurado exige sesión.
- **[W-PLG-61]** Un reporte con adjuntos espera en `recibiendo` hasta `listo` o `recibiendoMin`; solo entonces entra a la cola y se avisa al consumidor. Si el aviso falla, el reporte queda.
- **[W-PLG-62]** Adjuntos con un token firmado de corta vida del reporte.
- **[W-PLG-63]** Cada adjunto sigue la regla del proveedor de LLM; con `conservar: false` y acción exitosa el original no se guarda. Sin regla, credencial o si la acción falla, se conserva: nada se pierde.
- **[W-PLG-64]** Tomar es atómico: entre dos agentes solo uno gana, el otro recibe 409. Una toma vencida se puede retomar.
- **[W-PLG-65]** Solo quien tiene la toma registra avance o suelta. Cada avance renueva la toma y queda en la bitácora que ve quien reportó.
- **[W-PLG-66]** `DELETE errores` cierra varios atendidos y se lleva sus archivos; el seguimiento de una fila borrada responde `atendido`.
- **[W-PLG-67]** Cada error tiene `tipo` (`sistema` lo capturó un controller, `reportado` una persona, `test` una prueba). El autorreporte de los controllers (server y client) lo registra como `sistema` con el contexto máximo y saneado (nunca secretos ni contraseñas) y lo deduplica por huella, contando las repeticiones en vez de multiplicar filas. Una tabla de una versión anterior recibe las columnas nuevas al sembrar, sin perder las filas.
- **[W-PLG-68]** `cfg.triggers` recibe triggers (`nombre`, `en`: `creado`/`listo`/`umbral`/`medianoche`, `cuando?`, `ejecutar`). Un trigger que falla nunca rompe el reporte: se registra y el reporte sigue su curso.
- **[W-PLG-69]** El trigger por defecto `dshTrigger` (umbral 5, tipos `sistema` y `reportado`) toma el lote de forma atómica al llegar al umbral, genera el contexto con la plantilla (la amplía el consumidor con `personalizar`) y lanza `dsh-trigger`; si el lanzador devuelve 75 (sin MiniMax) suelta el lote con la nota de que espera a medianoche. `GET errores/cola?todos=1` da todo lo que sigue abierto para la pila de medianoche.

### Penalizaciones

- **[W-PLG-70]** Una tabla: `id` del vector e `intentos` en JSON. Dos vectores por ámbito: IP y global; cada fallo se anota en los dos.
- **[W-PLG-71]** Decide la IP; sin IP, o con `umbralGlobal` fallos en `ventanaGlobalMin`, decide el global.
- **[W-PLG-72]** Escala configurable, por defecto 0, 0, 5, 10, 15, 20, 25 y 30 minutos, repitiendo el último.
- **[W-PLG-73]** Un intento rechazado por estar penalizado no cuenta, y durante la penalización ni el secreto correcto pasa.

### Tiquetes, mensajes, calificaciones y reacciones

> Consolidado (sección B del plan): el tablero `tks` y el tiquete de negocio `tiquetes` son **un solo** plugin
> (`ops-tks`): la entidad `tks` con las dos caras, el catálogo de tipos por empresa y el historial. La migración de
> datos la hace el seed (idempotente).

- **[W-PLG-80]** Tiquetes: entidad `tks` (tabla `ops_tks`) con `id`, `iempresa`, `tipo`, `estado` (MAYÚSCULAS: `POR_HACER`, `ASIGNADO`, `EN_PROCESO`, `EN_ESPERA`, `LISTO`, `ENTREGADO`, `FINALIZADO`, `CANCELADO`), `titulo`, `contenido`, `jtodo`, `datos` (JSON: los campos del tipo), `prioridad`, `fcha`, `fchaFin`, `bfinalizado`, `fhcre`, `fhact`, `bactivo`, `iusuario`, `iusuarioAsignado`, `jasignados` (`{usuarios, roles, grupos}`), `ichat` e `iexterno` (idempotencia). CRUD completo y `POST tk` como alta. Catálogo de tipos por empresa (`ops_tks_tipos`: `iempresa`, `tipo`, `nombre`, `descripcion`, `estados`, `cierran`, `campos`) e historial (`ops_tks_eventos`).
- **[W-PLG-81]** El alta de un tiquete pone `fhcre` (ahora), `iusuario` (la sesión), `estado` (`POR_HACER`) y `bfinalizado` (la regla); `cfg.transiciones` declara la máquina de estados y `cfg.estadosCierran` (más `cfg.tipos[].cierran`) los estados que cierran un tiquete.
- **[W-PLG-82]** La baja de un tiquete es lógica: `DELETE` (y el borrado en plural) archiva (`bactivo` false) y la fila no se borra.
- **[W-PLG-83]** `GET tks/mis` devuelve los tiquetes que la sesión ve (quien lo creó, o si está asignado por usuario, rol o grupo; `*` = todos), con la paginación de DER (`page`, `pageSize`) y los filtros `estado` y `q`.
- **[W-PLG-84]** Mensajes: entidad `mensajes` (tabla `com_mensajes`) con la PK (`tdespacio`, `iref`, `imensaje`), `jcontenido` (historial de versiones: la última es la vigente), `indexcita`, `bactivo`, `iusuario` y la virtual `qtotalrespuestas`. El índice es `x`, `x.y`, `x.y.z`… sin límite de niveles.
- **[W-PLG-85]** `POST mensajes/publicar` calcula el índice siguiente del hilo (el hijo libre de la cita) y guarda la primera versión; `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar` agrega una versión sin perder lo anterior; `GET mensajes/hilo` devuelve el árbol.
- **[W-PLG-86]** Adjuntos: entidad `adjuntos` (tabla `com_adjuntos`) con la ficha del archivo (`clave` en el almacén del consumidor, `url`, `mime`, `bytes`); los bytes los mueve el consumidor.
- **[W-PLG-87]** Calificaciones: entidad `calificaciones` (tabla `com_calificaciones`) con la PK (`tdespacio`, `iref`, `iusuario`) y `valor` entero de -10 a 10 (0 neutro); fuera de rango es 400; no hay borrado (se cambia, incluso a 0).
- **[W-PLG-88]** Reacciones: entidad `reacciones` (tabla `com_reacciones`) con la PK (`tdespacio`, `iref`, `iusuario`) y `reaccion` (emoji o clave corta); una por usuario y entidad, cambiable y retirable.
- **[W-PLG-89]** Las referencias (espacio, id de la entidad, usuario) son definiciones abiertas: sin FK. La coherencia la mantiene el sistema, no el motor.

### WhatsApp (gateway multi-número) — **salió de DER**

> Desaturado (sección B del plan): el gateway de la Cloud API de Meta **no es transversal**: es la infraestructura de
> una app concreta. Vive en el repo de `whatsapp-bot` (o del perfil `dsh-chat-assistant`) y se absorbe con el brief de
> `docs/050-Plugins/briefs.md`. Este bloque queda como referencia de lo que se va; **no está en `src/03-plugins/`**.

- **[W-PLG-90]** Entidades `apps`, `numeros`, `contactos`, `conversaciones`, `mensajes` y `eventos` (tablas `whatsapp_*`), ninguna publicada por CRUD. Un número (`phone_number_id`) se vincula a una sola app y solo a una app que existe; moverlo de app es cambiar esa fila.
- **[W-PLG-91]** Un entrante se guarda una sola vez por `wamid`: el reintento devuelve `nuevo: false` y no crea contacto, conversación ni mensaje. Un número sin vincular no pierde el mensaje (queda con app nula).
- **[W-PLG-92]** Cada contacto tiene una conversación por número. Un entrante reusa la conversación abierta si su ventana sigue vigente (o aún no tenía) y la extiende `ventanaHoras` (24 por defecto) desde su hora; vencida, la cierra y abre otra. Un saliente nunca abre ni extiende la ventana.
- **[W-PLG-93]** Los estados de Meta se traducen (`sent`→enviado, `delivered`→entregado, `read`→leido, `failed` o desconocido→fallido) y nunca retroceden; un `wamid` ajeno se ignora.
- **[W-PLG-94]** El historial para el modelo son los últimos N mensajes con texto en orden de llegada, entrante = `user` y saliente = `assistant`. El saliente sin `wamid` queda `pendiente` (o `fallido` con su error) y es idempotente por `wamid`.
- **[W-PLG-95]** El seed crea las tablas en cualquier motor soportado y deja creadas las apps y números de la configuración; repetirlo no duplica nada. El webhook HTTP (firma sobre el cuerpo crudo) no es ruta del plugin.

### CRM (multi-tenant) — **salió de DER**

> Desaturado (sección B del plan): el CRM es el negocio del CRM, no de DER. Vive en el repo de `api-crm` y se absorbe
> con el brief de `docs/050-Plugins/briefs.md`. Este bloque queda como referencia de lo que se va; **no está en
> `src/03-plugins/`**.

- **[W-PLG-96]** Entidades `empresas`, `miembros`, `contactos`, `conversaciones`, `participantes`, `mensajes` y `adjuntos` (tablas `crm_*`), ninguna publicada por CRUD: todo va por rutas `protected` que filtran por la empresa activa. `miembros` es la relación N:M usuario↔empresa con un rol por empresa (lector, auditor, agente, admin, propietario).
- **[W-PLG-97]** Login por `empresa` (código o id) + `usuario` + `password`: la contraseña la verifica el servicio `login` (identidad) SIEMPRE; empresa inexistente, usuario ajeno a la empresa o contraseña mala dan el mismo 401. La empresa no viaja en el token.
- **[W-PLG-98]** La empresa activa de cada petición sale de `X-Empresa` y se revalida contra `crm_miembros` (403 si no pertenece o está de baja; con una sola empresa se deduce; con varias y sin cabecera, 400). Contactos, conversaciones y adjuntos de otra empresa responden 404.
- **[W-PLG-99]** Roles: el lector lee, el agente escribe contactos y chats de grupo, el admin administra miembros y da de baja contactos; nadie asigna ni toca un rol mayor al suyo, la empresa conserva un propietario activo y solo `cfg.superadmins` crea empresas por HTTP.
- **[W-PLG-100]** Chat como el de peon: hilo por `clave` creado al escribir, texto guardado = cita + texto + transcripción, vacío rechazado, adjuntos máx. 4 × 8 MB al almacén, historial paginado con `antes`/`q` y `hayMas`, lista de chats con no leídas y respuesta del bot por canal con token; sin canal el bot avisa y el mensaje queda guardado.
- **[W-PLG-101]** Conversaciones `directa` (reusada entre los dos) y `grupo` (agregar/quitar por creador o admin; uno sale solo); solo los participantes leen o escriben, solo miembros activos de la empresa participan.
- **[W-PLG-102]** El seed crea las tablas en cualquier motor soportado y deja creadas las empresas, miembros y contactos de la configuración; repetirlo no duplica nada.

### Atención omnicanal

- **[W-PLG-103]** Entidades `canales`, `clientes`, `chats`, `mensajes`, `borradores`, `entrenamientos` y `calificaciones` (tablas `com_atencion_*`), ninguna publicada por CRUD. Una cuenta de canal (`canal` + `icuenta`) pertenece a una sola empresa y decide a cuál cae cada entrante.
- **[W-PLG-104]** El entrante es idempotente por id externo y arma cliente, chat (con código de 4 dígitos) y la ventana de 24 h de WhatsApp; una cuenta sin vincular no guarda nada.
- **[W-PLG-105]** Cada canal solo admite los tipos de su matriz de capacidades; en WhatsApp, fuera de la ventana de 24 h solo se envía plantilla. Cada mensaje guarda su origen (cliente, usuario interno o bot) y su cita.
- **[W-PLG-106]** Modo `auto` envía lo que propone el bot; `entrenamiento` lo deja como borrador que el humano envía, corrige (queda el ejemplo), reporta como error de redacción con el contexto o descarta. El modo del chat hereda el del canal si es null.
- **[W-PLG-107]** Calificación del cliente final por id de chat + código de 4 dígitos (comparación en tiempo constante, bloqueo tras los intentos configurados), 1 a 5 con motivos, dentro del plazo configurable (10 días por defecto); recalificar reemplaza.
- **[W-PLG-108]** Aislamiento por empresa en todo verbo y ruta: chats, mensajes, borradores y ejemplos de otra empresa responden 404; la sesión la resuelve el consumidor con `services.contexto`.

### Reportes (observaciones y auditoría)

- **[W-PLG-109]** Entidad `reportes` (tabla `ops_reportes`, no publicada por CRUD): un reporte apunta a CUALQUIER cosa con `origin` + `idorigin` (sin FK), con `ambito` (bot, canal, módulo), `tipo`, motivo, corrección sugerida, autor y contexto; nace `pendiente`.
- **[W-PLG-110]** Ciclo como el de `errores`: `tomar` es un UPDATE condicional (un solo agente gana, 409 al otro; la toma vencida se retoma), `avance` es bitácora y latido, `soltar` vuelve a pendiente con nota y `cerrar` deja `aplicada` o `descartada` conservando la fila con quién la cerró y la nota.
- **[W-PLG-111]** Cualquier miembro reporta y ve lo suyo; solo los roles de `cfg.rolesAuditor` (auditor, admin y propietario por defecto) ven la cola completa y atienden. Todo se filtra por `iempresa`: un reporte de otra empresa es 404 y la cola no cruza empresas ni ámbitos.

### CDN (compartir carpetas por HTTP) — `dat-cdn`

- **[W-PLG-120]** Configuración: `carpetas` (lista de `{ ruta, prefijo?, nombre? }`), `ttlSeg` (3600), `basePublica` y `token` (opcional: si está, la petición debe traerlo en `?token=`). El **prefijo** con el que se sirve cada carpeta sale de la regla del consumidor (`services.prefijo(carpeta)`); por defecto, la unión de las DOS últimas carpetas. Una carpeta puede fijar el suyo (`carpeta.prefijo`).
- **[W-PLG-121]** Si **dos carpetas dan el mismo prefijo**, el plugin **no se registra**: es un error de configuración (dos carpetas en la misma ruta pública), no algo que se resuelva en runtime.
- **[W-PLG-122]** Ruta `GET cdn/{prefijo}/{*ruta}` (bajo el `basePath` del router: encaja con el gateway `/<appid>/…`): la ruta relativa se valida **antes** de leer (no puede ser absoluta, no puede llevar `..`, no puede ir fuera de la carpeta), los directorios **no se listan** (lo que no es un archivo es un 404) y los bytes los pone el consumidor (`services.almacen.leer(ruta)`; sin él, 503).
- **[W-PLG-123]** Cada respuesta lleva su **tipo MIME** (por extensión), su **ETag** (sha-256 del contenido, entre comillas) y su `cache-control` (`max-age` = `ttlSeg`); con `If-None-Match` se contesta **304**. Sin token o con un token que no coincide, 403.

### Acortador de URLs — `dat-url`

- **[W-PLG-124]** Tabla `dat_urls`: `idurl` (pk autoincremental), `codigo` (único), `destino`, `tipo` (`pago` por defecto), `iempresa`, `origin` + `idorigin`, `estado` (`activo`/`anulado`/`usado`), `expira`, `visitas` (contador), `unSoloUso` (si el enlace se gasta al abrirlo), `fhcre` y `fhmod`. El **código** es el id en **base 62** (`0-9a-zA-Z`, sensible a mayúsculas) con el relleno del largo mínimo (`cfg.largoMinimo`, 6 por defecto): base 36 no distinguiría mayúsculas.
- **[W-PLG-125]** `POST url` crea el enlace: el destino tiene que ser una URL `http(s)` (si no, 400); devuelve `{ codigo, url, destino, tipo, estado, expira, unSoloUso }` y la URL pública es `{cfg.basePublica}#u-{tipo}-{codigo}`: el **tipo va de prefijo** en el enlace público.
- **[W-PLG-126]** `GET url/{codigo}` **resuelve**: 302 al destino si el enlace está activo y no ha vencido (y suma una visita); **410** con el estado si está anulado, usado o vencido; 404 si no existe. El código que no sea base 62 es un 400. Se resuelve igual el **código pelado** (`000007`) y el **código con el prefijo de tipo** (`login-000007`): el tipo del enlace es el de la fila, no el del fragmento.
- **[W-PLG-127]** **Anular** es parte del contrato: `POST url/{codigo}/anular` mata un enlace, y `POST urls/anular` mata TODOS los de un `origin` + `idorigin` menos el que se conserva (`conservar`): es lo que evita pagar dos veces el mismo pago. `GET urls?origin=&idorigin=&iempresa=&tipo=` lista los del consumidor.
- **[W-PLG-128]** Un enlace de **un solo uso** (`unSoloUso`) se **gasta al abrirlo**: la primera resolución redirige (302) y la segunda contesta **410** con `estado: "usado"`. Preguntar el destino (`GET url/{codigo}?json=1`) NO lo gasta: sólo lo gasta abrirlo (así el front puede preguntar el destino antes de redirigir).
- **[W-PLG-129]** Un enlace **caduca**: con `expira` (fecha) o con `ttlMinutos` (minutos desde ahora, 1..10080). El alta devuelve cuándo caduca; un TTL que no sea un entero entre 1 y 10080 es un 400.

### RAG (índice compartido de recuperación) — `dat-rag`

- **[W-PLG-130]** Tabla `dat_rag_documentos`: `idrag` (pk autoincremental), `tipo`, `clave`, `titulo`, `texto` (el contexto), `iusuario`, `iempresa`, `iapp` y `fhcre`. Un documento es un texto con un **tipo con prefijo** (`familia.clase`: `usr.preferencia`, `usr.interaccion`, `cat.producto`…) y un **alcance** (de quién es: lo que no tiene alcance es compartido).
- **[W-PLG-131]** El **tipo** se escribe `familia.clase`: un tipo sin familia es un **400**. El filtro por tipo acepta el tipo exacto (`usr.preferencia`) o el **prefijo de familia** (`usr`, que trae `usr.preferencia` y `usr.interaccion`).
- **[W-PLG-132]** **Indexar es idempotente** por (tipo, clave): `POST rag/documento` con un tipo y una clave que ya existen **actualiza** el documento (no lo duplica) y lo dice (`creado: false`).
- **[W-PLG-133]** La búsqueda devuelve el **texto** del documento (el contexto), no sólo una referencia: primero lo que contiene la consulta y después lo que se parece por significado (si el consumidor inyectó el motor de embeddings). Sin motor, la búsqueda es literal (el título o el texto contienen la consulta).
- **[W-PLG-134]** El **alcance aísla por dimensión**: filtrar por `iusuario` trae los documentos de ese usuario y los compartidos (los que no tienen `iusuario`), y NUNCA los de otro usuario; lo mismo con `iempresa` e `iapp`.
- **[W-PLG-135]** `DELETE rag/documento/{id}` **olvida** el documento: sale de la búsqueda y del motor de embeddings; un id que no existe (o que no está a la vista del consumidor) es un 404.
- **[W-PLG-136]** El índice es **compartido**: el plugin no decide la base (la monta el consumidor); para que la trilogía comparta lo que aprende, las apps montan el plugin sobre la **misma base**.

### MCP (el API como herramientas de un modelo) — `sis-mcp`

- **[W-PLG-137]** El plugin `mcp` es un **JSON transversal** como los demás (`mcpPlugin`: `rootPaths.mcp` con las `ops` del cliente `peticion`, `inicializar`, `herramientas`, `llamar`, `recursos`) y su lado servidor (`mcpServer`) le inyecta el handler. Se configura con `cfg` validada con Zod: `ruta` (por defecto `mcp`), `requiereSesion` (por defecto `true`), `versiones`, `origenes`, `claves`, `oauth`, `herramientas`, `recursos`, `prompts`. Una `cfg` inválida (claves extra) falla al crear el server.
- **[W-PLG-138]** **Rutas de raíz**: `PluginDef.rootPaths` (y `ServerPluginDef.rootPaths`) montan rutas en la RAÍZ del origen, **fuera del `basePath`** del API. `createServer` las arma en `plugin.rootRoutes`; el `Router` las guarda en `router.rootRoutes`; `RouterOptions.raiz` deja al consumidor montar las suyas sin plugin. En `match()` **el API tiene prioridad**: primero se prueba lo que cuelga del `basePath`; sólo si nada casa se prueban las de raíz. Una ruta de raíz duplicada falla al crear el router. El cliente (`createClient`) también las ve (`findPath` las busca primero) y las `ops` hablan con el ORIGEN. Los hosts registran `rootRoutes` igual que `routes` (Cloudflare y Deno por `router.fetch`; Azure en `registerAzure`, que las cuelga del `routePrefix` de `host.json`: con `""` quedan en la raíz).
- **[W-PLG-139]** El **catálogo de herramientas se genera solo** de lo que el router publica: por entidad expuesta `<plural>_listar|consultar|ver|crear|editar|borrar`, por cada `path` `<plural>_<procedimiento>`, por cada `irregularPaths` de un plugin `<plugin>_<procedimiento>`, más las propias de la app (`cfg.herramientas`, con su código en `services["mcp.herramientas"]`; una sin código responde error, no 500). El `inputSchema` es el JSON Schema de la entidad. **Cada herramienta hereda la seguridad de su ruta REST** (`requiereSesion`, permisos): `exigePermiso` consulta el registro ANTES de ejecutar y el rechazo es un `403` con el motivo. Los recursos son `der://<plural>` más los de `cfg.recursos` (`services["mcp.recursos"]`); un recurso propio sin código es 404.
- **[W-PLG-140]** **Autenticación y decisión sobre el listado**: la sesión es la de DER (`Authorization: Bearer` por la puerta `extract` del registro) o una **clave de máquina** de `cfg.claves` (comparación en tiempo constante; sesión sintética `clave:<nombre>` con el claim `acciones` que la acota). Sin ninguna de las dos, el endpoint responde **401 con `WWW-Authenticate: Bearer realm="mcp"`** en todo método **salvo el apretón de manos** (`initialize`, `server/discover`, `ping`, `notifications/initialized`). **Decisión (opción A, la más segura y alineada con REST):** `tools/list`, `resources/list`, `prompts/list`, `tools/call` y `resources/read` EXIGEN sesión o clave; el catálogo NO se sirve público porque revela el modelo de datos y los procedimientos del API (igual que `/doc` y `/cfg`, que REST protege). Un cliente OAuth descubre el servidor por el apretón de manos y por `GET /.well-known/oauth-protected-resource/<ruta>` (RFC 9728, desde `cfg.oauth`), obtiene el token y luego lista; los clientes que listan antes de autenticar (Inspector) deben darle una clave de máquina. Sólo `cfg.requiereSesion: false` abre todo (apps públicas, decisión explícita del consumidor). `cfg.origenes` rechaza con 403 un `Origin` no permitido.
- **[W-PLG-141]** **Métodos JSON-RPC** (MCP 2026-07-28, sin estado; una petición por POST, 202 sin cuerpo a las notificaciones): `initialize`, `server/discover`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`. Validación previa: `jsonrpc` y `method` obligatorios (`-32600`, 400); versión no soportada en `cfg.versiones` (por defecto `2026-07-28` y `2025-11-25`) es 400; `Mcp-Method` y `Mcp-Name` que no coinciden con el cuerpo son 400 con `data.reason: "HeaderMismatch"`; método desconocido `-32601` (404); herramienta o parámetros inválidos `-32602`; error interno `-32603` sin filtrar el mensaje.
- **[W-PLG-142]** **El MCP de un plugin es OPCIONAL**: `PluginDef.mcp` (`true` o `McpPluginDef` con `herramientas` y `recursos`) lo activa; sin él el plugin NO publica nada en `/mcp/<plugin>` (404 `-32601`) y sus rutas siguen entrando en el catálogo global de `/mcp` como siempre. `POST /mcp/<plugin>` (ruta de raíz con comodín `mcp/{*ruta}`, que `cfg.ruta` renombra) sirve **sólo** el catálogo de ese plugin: sus entidades, sus `paths`, sus `irregularPaths` y sus herramientas propias `<plugin>_<nombre>` (más el global si `cfg.todo`). La herramienta propia lleva la misma seguridad que una ruta: sin `accion` es pública; con `accion` exige sesión y ese permiso. Su código vive en el `mcp.ts` del plugin (`ServerPluginDef.mcpServidor`: `herramientas[nombre]` y `recursos[uri]`, con `ctx` = request, sesión, `router` y `plugin`). `cfg.plugins` limita qué plugins publican su MCP.
- **[W-PLG-143]** **Registrar entidades desde el MCP**: la herramienta `entidades_registrar` (sólo en `/mcp`; `cfg.registro: false` la quita) define entidades nuevas en caliente: JSON → `defineEntity` + `ServerController` + `seed()`, y `Router.registrar(ctrl)` **reconstruye** la tabla de rutas (si la tabla nueva choca, el controller se descarta y el router queda como estaba). Exige sesión y el permiso propio **`MCP:/entidades`**; un plural que ya existe es un error, no un 500. Lo registrado usa el sistema de DER (registro, entidades y controllers); quien quiera otro sistema lo monta por su cuenta con `router.registrar()`. Las rutas nuevas sólo las ve el matcher genérico (`router.fetch`): los hosts que registran la tabla al arrancar no las recogen.


- **[HW-PLG-01]** Las operaciones en proceso (`login`, `verify`, `logout`, `can`, `profile`, `load`…) son las mismas funciones que usan los handlers HTTP: una sola implementación.
- **[HW-PLG-02]** La IP real: con `trustProxy: N`, el salto N desde el final de `X-Forwarded-For`; con 0, el primero; luego `X-Real-IP`. El dispositivo se deduce del user-agent sin dependencias y la huella es un hash estable del user-agent.

- **[HW-PLG-03]** Embeddings en D1: ninguna sentencia supera 100 parámetros, nada depende de transacciones y el borrado va por tandas de select + delete por `icache`. Un conflicto de inserción entre dos requests no falla.

## 3. HOW fuerte

- **[HS-PLG-01]** Archivos: `src/03-plugins/common/{crypto,device}.ts`, `src/03-plugins/02-identidad/id-identity/{schemas,index,server}.ts`, `src/03-plugins/02-identidad/id-permisos/{schemas,index,server,rules,seed}.ts`, entradas `src/03-plugins/index.ts` (server) y `src/03-plugins/client.ts` (client). Exportes: `identity`, `identityServer`, `permisosPlugin`, `permisosServer`, `decide`, `effectiveValue`, `createClient`, `createServer`, `resolveEnv`, `clientIp`, `deviceInfo`, `huellaOf`, `hashPassword`, `verifyPassword`, `signJwt`, `verifyJwt`, `signJwtEs256`, `verifyJwtEs256`, `generateEs256KeyPair`, `importEs256PrivateKey`, `importEs256PublicKey`, `b64urlEncode`, `b64urlDecode`, `randomId`, `timingSafeEqual`.
- **[HS-PLG-02]** Hash: `pbkdf2-sha256$<iteraciones>$<sal b64url>$<hash b64url>` sobre HMAC-SHA256(pepper, contraseña), sal de 16 bytes, comparación en tiempo constante.

- **[HS-PLG-03]** Embeddings: `src/03-plugins/04-datos/dat-embeddings/{schemas,index,server,cache,purga,rules,vectores,proveedores}.ts`; exportes `embeddings`, `embeddingsServer`, `workersAi`, `vectorizeIndice`; tablas `dat_embeddings_cache`, `dat_embeddings_proyecciones`, `dat_embeddings_contadores`, `dat_embeddings_cursores`; rutas `embeddings/{embeber,buscar,estadisticas,purgar,reglas,alimentar}`.
- **[HS-PLG-04]** Vector: L2, proyección, L2, redondeo; texto base64url de int8 (1-2 decimales), int16 (3-4) o float32 little-endian. Proyección aleatoria: Achlioptas con mulberry32; cambiarla exige subir `VERSION_PROYECCION`.
- **[HS-PLG-05]** MCP: `src/03-plugins/01-sistema/sis-mcp/{schemas,index,protocolo,server}.ts`; exportes `mcpPlugin` (cliente, alias `mcp`), `mcpServer`; núcleo: `PluginDef.rootPaths`, `ServerPlugin.rootRoutes`, `Router.rootRoutes`, `RouterOptions.raiz`, `ClientPlugin.cfg`. El `server.ts` termina en `as ServerPluginDef` (el cast es obligatorio como en todo plugin) y los `type` viven sólo en `schemas.ts`.

## 6. Pruebas

- Sin plugins ni puertas nada aplica; login/logout; públicas vs protegidas; códigos distintos para vencido, firma ajena y `alg: none`; hash nunca expuesto ni consultable, sal aleatoria, cambio de contraseña por PUT; pojos indirectos y tabla `id_usuarios`.
- Carga del DER, vector por rol, comodín admin, vigencia, perfil, CRUD del DER, catálogo y su permiso, acción no declarada; `denyByDefault`; solo identidad.
- Hermeticidad: permisos con `extract` propio del consumidor; identidad con `permissions` propio.
- Configuración inválida (claves extra, env ausente, secret corto, `security` fuera de rango), `resolveEnv`, `env` del runtime.
- Endurecimiento: auditoría de intentos y eventos, bloqueo que expira, dispositivo nuevo (bloqueo y solo auditoría), viaje imposible, `sessions`, `logout/all`, `password` con política y revocación, `events` con filtros; el cliente JSON con sesión singleton.
- Reglas puras del vector; por verbo vía HTTP; roles inactivos/futuros/de otro grupo; valor al handler; `permissions()` desde código; usuario inactivo pierde sus tokens.
- Clientes: token en otros controllers, validación local sin salir, logout revoca; perfil, carga, catálogo, DER con `include` del usuario (sin hash).
- ES256: firma/verificación, kid, manipulación, JWK, login + JWKS; utilidades de IP y dispositivo.
- Embeddings sobre D1 simulado con el límite de parámetros y sobre PGlite: hit sin llamar al modelo, referencias, texto editado, proyección entre isolates, obsoletas, estadísticas, regla combinada del pedido, operadores, huérfanos, general con exclusiones, simulación igual a la corrida real, presión por filas y por bytes, tandas con pendiente, prioridad de búsqueda, filtros por inquilino, adaptadores, alimentación, HTTP sin vector, y el JSON del README válido.
- CRM en dos motores (SQLite y PGlite) con identidad real: seed idempotente, login por empresa, empresa activa por cabecera y aislamiento, roles, chat de peon (hilos, paginado, búsqueda, no leídas, bot por canal), adjuntos, directas y grupos, superadmin.
- Atención en dos motores: canales por seed y cuenta única por empresa, entrante idempotente, matriz de capacidades y ventana de 24 h, modo auto y entrenamiento (enviar, corregir, reportar, descartar, herencia del modo), calificación con plazo y bloqueo, rutas con la sesión del CRM.
- Reportes en dos motores: reportar sobre cualquier origen, toma atómica con carrera, bitácora, soltar, cerrar, roles auditor, aislamiento por empresa y filtros por ámbito.
- WhatsApp en dos motores con el mismo seed: números vinculados e idempotencia del seed, reintento por wamid, número → app y desconocido, ventana que se extiende y vence, estados sin retroceso, historial cronológico, vincular a una app inexistente, rutas `protected`.
- Acortador: base 62 sensible a mayúsculas, alta y resolución, el **tipo de prefijo** en el enlace público (y que resuelve con y sin prefijo), el enlace de **un solo uso** (se gasta al abrirlo; preguntarlo con `?json=1` no lo gasta), la caducidad con TTL, la anulación individual y en bloque, el vencido y el aislamiento por empresa.
- RAG: indexación idempotente por (tipo, clave), el tipo con prefijo de familia (y el 400 del tipo sin familia), que la búsqueda devuelve el texto, el aislamiento por alcance (lo compartido sí sale), la búsqueda por significado con motor (y la literal sin él) y el olvido de un documento.
- MCP: el endpoint en la raíz (fuera del `basePath`) y la ruta personalizada; catálogo generado y `tools/call`; 401 con `WWW-Authenticate`, clave de máquina válida e inválida, metadatos OAuth; y que `tools/list`, `resources/list`, `prompts/list`, `tools/call` y `resources/read` exigen sesión mientras el apretón de manos es público; recursos y herramientas propios (con y sin código), `origenes` (403), `versiones` propias, `HeaderMismatch`, `RouterOptions.raiz` con prioridad del API, el cliente del plugin y el registro de las rutas de raíz en Azure.

## 7. Notas

- Embeddings: el vector es texto base64url porque DER no tiene tipo binario. La proyección de consultas solo existe en TypeScript. El coseno local está acotado por `maxCandidatos`.
- `registry.secure(null)` limpia las puertas: imprescindible entre pruebas porque el registro es un singleton del proceso.
