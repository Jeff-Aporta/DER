## Qué resuelve

El tiquete: un trabajo que alguien resuelve, sea una tarea del tablero o una solicitud de un cliente, con sus estados, sus responsables y su historial.

**EL** tiquete de DER: un solo concepto para el trabajo que resuelve una persona y para el trabajo que pide un
negocio. Fusionó los antiguos plugins `tks` (el tablero kanban) y `tiquetes` (pedidos, entregas, reservas y
solicitudes con catálogo por empresa).

- El **tablero**: columnas (`estado`), pendientes (`jtodo`), a quién se asigna (`jasignados`, `iusuarioAsignado`) y la
  regla de cierre (`bfinalizado`).
- El **tiquete de negocio**: el `tipo` del catálogo (pedido, entrega, reserva, solicitud…) y sus campos propios
  (`datos`), declarados por empresa SIN tocar código.
- La **máquina de estados**: los **flujos** que declara la app (los pasos, en orden: inicio → n intermedios → fin), el
  paso en el que está cada tiquete, el **SLA** de cada paso y a quién se asigna al entrar en él.
- El **tablero por negocio**: una vista que junta uno o varios flujos. Las columnas con la misma clave se **unen** y
  cada una trae su icono, su tono, su SLA, los roles que la ven (`ven`), los que la mueven (`mueven`), las condiciones
  para salir (`requiere`) y sus **acciones**.
- Las **piezas repetibles**: las acciones de un paso son *controllers* del registro (las de DER: `tiquete.mover`,
  `tiquete.regresar`, `tiquete.asignar`, `tiquete.item`, `tiquete.comentar`, `tiquete.cancelar`; las de la app, con su
  Zod). La misma pieza sirve en la columna de un restaurante y en la de un hotel.

## Cuándo usarlo

- Necesitas tiquetes: tareas de un tablero o solicitudes de un cliente, con estados, responsables e historial.
- Quieres declarar flujos y tiempos de respuesta (SLA) por empresa sin tocar código.
- Quieres un tablero por negocio (columnas, roles, condiciones y acciones) declarado en JSON, sin una línea de código.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Entidades

#### `tks` (tabla `ops_tks`)

| Columna | Tipo | Qué es |
|---|---|---|
| `id` | string pk (secuencia) | la llave del tiquete **y** su número legible: base 36 en MAYÚSCULAS con relleno a 6 dígitos (`000001`, `00000A`, `000010`) |
| `iempresa` | string 40 | la empresa (si el consumidor aísla por empresa) |
| `tipo` | string 40 | el tipo del catálogo (`GENERAL` por defecto; en MAYÚSCULAS; el catálogo de la empresa define los suyos) |
| `estado` | string 40 | la columna del tablero (MAYÚSCULAS snake_case por defecto) |
| `flujo` | string 40 | el flujo al que pertenece (la máquina de estados que lo gobierna) |
| `paso` | string 40 | el paso del flujo en el que está ahora |
| `fhsla` | datetime | cuándo vence el SLA del paso en el que está |
| `titulo` | string 300 | el asunto |
| `contenido` | text | el cuerpo (html\|md) |
| `jtodo` | json | los pendientes: `[{ hecho, contenido, jedit }]` |
| `datos` | json | los campos propios del tipo (los declara el catálogo) |
| `prioridad` | string 40 | `BAJA`/`MEDIA`/`ALTA`/`URGENTE` |
| `fcha` / `fchaFin` | datetime | las fechas de negocio (cuándo y hasta cuándo) |
| `bfinalizado` | bool | la regla de cierre |
| `fhcre` / `fhact` | datetime | la alta y el último cambio |
| `bactivo` | bool | la baja lógica (archivar; nunca se borra) |
| `iusuario` | string 120 | quién lo creó |
| `iusuarioAsignado` | string 120 | el responsable |
| `jasignados` | json | `{ usuarios, roles, grupos }` (a quién se asigna; `*` en grupos = todos) |
| `ichat` / `iexterno` | string | la conversación del bot y el id externo (idempotencia) |
| `nrevision` | int | la revisión de la fila (sube en cada cambio: sirve para saber si otra persona movió el tiquete) |
| `qtotalmensajes` / `qcalificacion` | virtual | las métricas (se encienden si están los plugins de mensajes y de calificaciones) |

#### `flujos` (tabla `ops_tks_flujos`)

`iempresa` + `flujo` (pk), `nombre`, `descripcion`, `pasos` (json), `bactivo`, `fhcre`, `fhact`. Cada paso es
`{ clave, etiqueta, icono?, tono?, slaMin?, asignacion?, siguientes?, final?, mueven?, ven?, requiere?, acciones? }`: el
primero es el inicio y el último el fin. Todo lo nuevo es **opcional**: un flujo guardado hoy sigue valiendo (no hay que
migrarlo).

#### `tableros` (tabla `ops_tks_tableros`)

`iempresa` + `tablero` (pk), `nombre`, `icono`, `flujos` (json), `tarjeta` (json), `filtros` (json), `bactivo`, `fhcre`,
`fhact`. El **tablero** es dato: qué flujos lo forman (de sus pasos salen sus columnas) y qué se ve en la tarjeta
(`titulo`, `subtitulo`, `datos`, `items`, `pago`, `reloj`).

#### `tipos` (tabla `ops_tks_tipos`)

`iempresa` + `tipo` (pk), `nombre`, `descripcion`, `estados` (json), `cierran` (json), `campos` (json), `bactivo`,
`fhcre`, `fhact`. El **catálogo declarativo**: qué tipos existen, qué estados usan, cuáles cierran y qué campos
propios lleva `datos`.

#### `eventos` (tabla `ops_tks_eventos`)

`id` (pk), `iempresa`, `itk`, `clase` (`creado`, `asignado`, `adoptado`, `estado`, `comentario`, `actualizado`,
`archivado`), `estadoAnterior`, `estado`, `iusuario`, `texto`, `datos`, `adjuntos`, `fhcre`. El historial completo
(cada transición queda con su actor, su fecha, su nota y sus adjuntos).

### Reglas

- **El CRUD lo da el core**: `POST tk`, `GET tk/{id}`, `PUT tk/{id}`, `DELETE tk/{id}` (baja LÓGICA: archiva),
  `GET tks` y `GET tks?q=`. El plugin sólo añade los procedimientos.
- **El alta pone los defaults**: `fhcre` (ahora), `iusuario` (la sesión), `estado` (la primera columna), `tipo`,
  `prioridad` y `bactivo`.
- **La llave ES el número**: la secuencia la quema en base 36, en MAYÚSCULAS, con relleno a 6 dígitos: el número admite
  letras y un simple sort ordena por número. El `id` del tiquete es ese número (`tk/000001`).
- **El estado es texto libre**: el plugin trae las columnas por defecto (`POR_HACER`, `ASIGNADO`, `EN_PROCESO`,
  `EN_ESPERA`, `LISTO`, `ENTREGADO`, `FINALIZADO`, `CANCELADO`, `EN_REVISION`) y la máquina de estados es
  **configurable** (`cfg.transiciones`).
- **La regla de cierre**: `cfg.estadosCierran` declara qué estados cierran un tiquete. Con esa lista, `bfinalizado` lo
  manda el estado y el valor manual no cuenta; sin lista, el usuario puede marcarlo a mano
  (`cfg.permitirFinalizadoManual`, por defecto true).
- **Los flujos son la máquina de estados genérica**: `cfg.flujos` y `PUT tks/s/flujos/{flujo}` declaran, por empresa, los
  pasos en orden. Un paso declara su `clave`, su `etiqueta`, su `slaMin` (los minutos que tiene para resolverse), su
  `asignacion` (a quién se asigna al entrar) y, si quiere, sus `siguientes` (sin ellos, del paso se pasa al siguiente de
  la lista). Un tiquete con `flujo` entra en el primer paso y solo puede pasar a los que el flujo permite:
  `POST tk/{id}/transicion` valida la transición, renueva el SLA (`fhsla`), deja el evento en el historial (con la nota y
  los adjuntos) y, al llegar al paso final, cierra el tiquete. `GET tks/s/vencidos` lista los que han pasado su SLA.
- **Un paso es una columna**: `icono` y `tono` (`neutral`, `brand`, `info`, `success`, `warning`, `danger`) lo pinta la
  interfaz; `mueven` son los roles que lo pueden sacar de ahí (vacío = quien tenga el permiso `tiquete.mover`) y `ven`
  son los roles que lo ven (vacío = todos los que ven el tablero).
- **El SLA estimado**: `slaMin: "estimado"` usa el estimado del tiquete (`datos.estimado_min`, el que calculó la app).
- **Las condiciones para salir** (`requiere`): `items`, `pago`, `asignado`, `nota` o `adjunto`. Las que son del tiquete las
  comprueba el servidor; las que no (como `pago`) las responde el gancho de la app (`services.condiciones`). Si falta
  una, el paso no cambia y el error dice qué falta.
- **Las acciones son piezas repetibles**: cada paso puede declarar `{ clave, etiqueta, icono?, cuando, controller,
  datos?, roles?, tono? }`, con `cuando` = `entrar`, `salir` o `boton`. Las de `entrar` y `salir` corren **una vez por
  transición**; si una falla, el paso **no cambia** y el error dice cuál fue. Las de `boton` se pulsan en la tarjeta
  (`POST tk/{id}/accion`).
- **El registro de controllers**: DER trae `tiquete.mover`, `tiquete.regresar`, `tiquete.asignar`, `tiquete.item`,
  `tiquete.comentar` y `tiquete.cancelar`; la app **añade los suyos con su Zod** (en `services.controladores`, y su clave
  en `cfg.controladores`). Un controller que **no existe se rechaza al guardar el flujo**: no queda un flujo que no se
  pueda ejecutar.
- **El tablero** es dato: `cfg.tableros` y `PUT tks/s/tableros/{tablero}` lo declaran. `GET tks/s/tablero/{tablero}`
  devuelve las **columnas unidas** (las de sus flujos), los **tiquetes que ve la sesión** (los que creó, los que tiene
  asignados y los de su rol o grupo, y solo de las columnas que su rol puede ver) y, **por tarjeta**, lo que puede hacer
  con ella (la interfaz solo lo refleja: el permiso se comprueba en la ruta y en el controller).
- **El conflicto**: dos personas mueven el mismo tiquete a la vez. La fila se **reclama** (comparación y escritura
  atómicas sobre `nrevision`): gana una y las otras reciben **409 con el estado de ahora** (`estado`, `paso` y
  `revision`). Quien mueve con la revisión vieja recibe el mismo 409.
- **El catálogo es declarativo**: `cfg.tipos` y `PUT tks/s/catalogo/{tipo}`; `datos` se valida contra los campos del tipo
  (los requeridos existen y cada valor respeta su tipo y sus opciones). Un tipo nuevo no toca código.
- **La asignación decide quién ve qué**: `jasignados` con usuarios, roles y grupos; `*` en grupos significa "todos".
- **El aislamiento es por empresa**: si la sesión trae `iempresa` (del `services.contexto` o de la cabecera), las
  consultas y las filas se limitan a esa empresa; un tiquete de otra empresa es 404.
- **La baja es lógica**: `DELETE` archiva (`bactivo` false) y la fila nunca se borra.
- **`iexterno` hace el alta idempotente** (el bot puede repetirla).
- **La clasificación de reportes es de DER y la usa cualquier app**: `clasificarReporte` (`ops-tks/fns/clasificacion.ts`) decide,
  sin modelo ni red, si un reporte es un TIQUETE (lo resuelve una persona) o un ERROR del sistema, y devuelve el motivo,
  las señales y el criterio. Una app que necesite lo mismo importa la función (y `fechaDeTk` para validar fechas) en vez
  de copiarla: el CRM borró su copia y consume esta. Lo propio de cada empresa se pasa como configuración o como
  contexto de la petición, nunca dentro de la función.

### Rutas

| Ruta | Seguridad | Qué hace |
|---|---|---|
| `GET/POST/PUT/DELETE tk?` | sesión | el CRUD del tiquete (el verbo es el método HTTP) |
| `GET tks` · `GET tks?q=` | sesión | la lista y la consulta |
| `GET tks/s/mis` | sesión | los tiquetes que la sesión ve (creador o asignado por usuario, rol o grupo) |
| `GET tks/s/flujos` | sesión | los flujos de la empresa con sus pasos |
| `PUT tks/s/flujos/{flujo}` | sesión | define o cambia un flujo (los pasos, en orden) |
| `POST tk/{id}/transicion` | sesión | avanza el tiquete al paso que su flujo permite (comprueba las condiciones, corre las acciones y renueva el SLA) |
| `POST tk/{id}/accion` | sesión | corre la acción de botón que se pulsa en la tarjeta (la pieza repetible del paso) |
| `GET tks/s/tableros` | sesión | los tableros de la empresa |
| `PUT tks/s/tableros/{tablero}` | sesión | define o cambia un tablero (sus flujos y su tarjeta) |
| `GET tks/s/tablero/{tablero}` | sesión | el tablero con sus columnas unidas, los tiquetes que ve la sesión y lo que puede hacer con cada uno |
| `GET tks/s/vencidos` | sesión | los tiquetes que han pasado el SLA de su paso |
| `GET tks/s/catalogo` | sesión | los tipos de la empresa con sus estados y sus campos |
| `PUT tks/s/catalogo/{tipo}` | sesión | define o cambia un tipo (declarativo, sin código) |
| `GET tk/{id}/historial` | sesión | el tiquete con su historial, en orden de llegada |
| `POST tk/{id}/asignacion` | sesión | le pone responsable (y pasa a `ASIGNADO` si estaba en la primera columna) |
| `POST tk/{id}/adopcion` | sesión | el usuario de la sesión toma el tiquete |
| `POST tk/{id}/estado` | sesión | mueve el tiquete por la máquina de estados (con comentario opcional) |
| `POST tk/{id}/comentario` | sesión | agrega un comentario al historial |
| `GET tks/s/chat?ichat=` | sesión | los tiquetes de una conversación (el bot) |
| `POST tks/s/clasificar` | sesión | decide TIQUETE vs ERROR del sistema y crea lo que corresponda (determinista) |

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"] } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

Cliente:

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

const tks = createClient(tksPlugin, { baseUrl: "/api", headers: auth.headers });
const tk = await tks.controllers.tks.post({ titulo: "Arreglar el login", contenido: "#42" });
await tks.mis();
```

### Migración (del `tks` viejo y del plugin `tiquetes`)

- `tiquetes_tiquetes` → `ops_tks` (traduciendo `estado` a MAYÚSCULAS, `tipo` a MAYÚSCULAS e `iusuarioCreador` →
  `iusuario`), `tiquetes_tipos` → `ops_tks_tipos` y `tiquetes_eventos` → `ops_tks_eventos`. Las tablas viejas se borran.
- `tks_tks` → `ops_tks` (el `itk` viejo pasa a ser el `id`: el número). La secuencia avanza al máximo migrado, para
  que la primera alta nueva no repita un número.
- El plugin `ops-reportes` (las observaciones sobre cualquier entidad) **ya no existe**: el seed copia sus filas
  (`ops_reportes`, o `reportes_reportes` en las bases más antiguas) a tiquetes y borra la tabla vieja. Lo del sistema
  vive en el plugin `errores` y lo humano (PQRS, solicitudes) aquí: ver [[150-Reportes]].
- Todo eso lo hace el **seed** (`await router.seed()`), sin tocar una línea de la app.

### Pruebas

`tests/plugins/ops-tks/tks.test.ts`: el alta con sus defaults, la numeración, la regla de cierre, la baja lógica, la visibilidad
por asignación, el catálogo de tipos y la validación de `datos`, y el historial.

`tests/plugins/ops-tks/tks-flujos.test.ts`: los flujos declarados por la app (dos: uno de entrega y otro distinto), el paso
inicial, la transición validada contra el flujo, el SLA que vence, la asignación al entrar en un paso y el historial con
actor, nota y adjuntos.

`tests/plugins/ops-tks/tks-migracion.test.ts`: los reportes del plugin eliminado se copian a tiquetes y su tabla se borra.

`tests/plugins/ops-tks/tks-tableros.test.ts`: el mismo código mueve un flujo de cocina y otro de limpieza (los dos
definidos solo como JSON), el tablero junta las columnas y dice qué puede hacer la sesión, un controller que no existe
se rechaza al guardar el flujo, las acciones de entrar y de salir corren una vez (y si una falla el paso no cambia), las
condiciones se comprueban (las de la app las responde su gancho), cincuenta movimientos a la vez dan una transición y
cuarenta y nueve rechazos limpios, y un flujo guardado sin las columnas nuevas sigue valiendo.

`tests/plugins/ops-tks/tks-clasificacion.test.ts`: textos variados dan el mismo veredicto, con su motivo y sus señales,
dos veces seguidas; la telemetría con HTTP 5xx o con traza manda; sin crear no se crea nada; y lo que resuelve una
persona deja un tiquete mientras que un fallo del sistema no.

### Frontera con la app

El **catálogo por empresa** (los tipos, sus estados y sus campos), los **flujos** (los pasos, su SLA, sus roles y sus
condiciones) y los **tableros** (las columnas que juntan) son lo que hace que el plugin sirva para un hotel y para una
pizzería sin cambiar una línea. Lo que es de tu app: el tipo de tiquete que necesitas, sus estados y sus campos (se
declaran en JSON, en `cfg.tipos` o por API), las **piezas propias** (tus controllers, con tu Zod, en
`services.controladores`) y las **condiciones que no son del tiquete** (tu gancho `services.condiciones`, para el
`pago`), y las reglas de tu negocio (el precio, el cobro, el despacho).
