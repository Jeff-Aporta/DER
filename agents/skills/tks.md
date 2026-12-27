---
title: "Skill: tiquetes (tks) — EL tiquete transversal"
tags: [der, skills]
aliases: [tks]
---

# Skill: tiquetes (tks) — EL tiquete transversal

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/ops-tks.md`

## Qué es

Un SOLO concepto para el trabajo que resuelve una persona y para el trabajo que pide un negocio:

- el **tablero**: columnas (`estado`), pendientes (`jtodo`), a quién se asigna (`jasignados`, `iusuarioAsignado`) y la
  regla de cierre (`bfinalizado`, `cfg.estadosCierran`);
- el **tiquete de negocio**: el `tipo` del catálogo (pedido, entrega, reserva, solicitud…) y sus campos propios
  (`datos`), declarados por empresa SIN tocar código (`cfg.tipos` o `PUT tks/s/catalogo/{tipo}`);
- la **máquina de estados**: los **flujos** que declara la app (los pasos, en orden: inicio → n intermedios → fin), el
  paso en el que está cada tiquete (`paso`), el **SLA** de cada paso (`fhsla`) y a quién se asigna al entrar en él.

Fusionó los antiguos plugins `tks` (tablero) y `tiquetes` (pedidos/reservas): si venías de `tiquetes`, el CRUD ahora
está publicado (`POST tk`, `GET tks`) y los datos migraron solos al sembrar (ver «Migración»).

## Montar

```ts
const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"], tipoPorDefecto: "GENERAL" } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [tks] });
await router.seed();
```

Cliente:

```ts
const tks = createClient(tksPlugin, { baseUrl: "/api", headers: auth.headers });
const tk = await tks.controllers.tks.post({ titulo: "Arreglar el login", contenido: "#42" });
await tks.mis();
```

## Tablas

| tabla | columnas |
|---|---|
| `ops_tks` | `id` (pk, secuencia base 36 en MAYUSCULAS: `000001`, `00000A`), `iempresa`, `tipo`, `estado`, `flujo`, `paso`, `fhsla`, `titulo`, `contenido`, `jtodo`, `datos`, `prioridad`, `fcha`, `fchaFin`, `bfinalizado`, `fhcre`, `fhact`, `bactivo`, `iusuario`, `iusuarioAsignado`, `jasignados`, `ichat`, `iexterno`, `nrevision`, `qtotalmensajes` (virtual), `qcalificacion` (virtual) |
| `ops_tks_flujos` | `iempresa` + `flujo` (pk), `nombre`, `descripcion`, `pasos` (json), `bactivo`, `fhcre`, `fhact` |
| `ops_tks_tipos` | `iempresa` + `tipo` (pk), `nombre`, `descripcion`, `estados`, `cierran`, `campos`, `bactivo`, `fhcre`, `fhact` |
| `ops_tks_eventos` | `id` (pk), `iempresa`, `itk`, `clase`, `estadoAnterior`, `estado`, `iusuario`, `texto`, `datos`, `adjuntos`, `fhcre` |
| `ops_tks_tableros` | `iempresa` + `tablero` (pk), `nombre`, `icono`, `flujos` (json), `tarjeta` (json), `filtros` (json), `bactivo`, `fhcre`, `fhact` |

## Reglas

- El CRUD lo da el core: `POST tk`, `GET tk/{id}`, `PUT tk/{id}`, `DELETE tk/{id}` (baja LÓGICA: archiva, no borra),
  `GET tks` y `GET tks?q=`. El plugin sólo añade los procedimientos.
- El alta pone `fhcre` (ahora), `iusuario` (la sesión), `estado` (la primera columna), `tipo`, `prioridad` y `bactivo`.
- La LLAVE es el n?mero: `id` es una secuencia en base 36, en MAY?SCULAS, con relleno a 6 d?gitos: el n?mero admite
  letras y un simple sort ordena por n?mero. `GET tk/000001`.
  sort ordena por número.
- `estado` es texto libre (MAYÚSCULAS snake_case por defecto: `POR_HACER`, `ASIGNADO`, `EN_PROCESO`, `EN_ESPERA`,
  `LISTO`, `ENTREGADO`, `FINALIZADO`, `CANCELADO`, `EN_REVISION`). La máquina de estados es CONFIGURABLE
  (`cfg.transiciones`; por defecto la de fábrica).
- Los **FLUJOS** son la máquina de estados genérica: `cfg.flujos` y `PUT tks/s/flujos/{flujo}` declaran, por empresa, los
  pasos en orden (el primero es el inicio y el último el fin). Cada paso declara su `clave`, su `etiqueta`, su `slaMin`
  (los minutos que tiene para resolverse), su `asignacion` (a quién se asigna al entrar) y, si quiere, sus
  `siguientes` (sin ellos, del paso se pasa al siguiente de la lista). Un tiquete con `flujo` entra en el primer paso y
  solo puede pasar a los que el flujo permite: `POST tk/{id}/transicion` valida la transición, renueva el SLA
  (`fhsla`), deja el evento en el historial (con la nota y los adjuntos) y, al llegar al paso final, cierra el tiquete.
  `GET tks/s/vencidos` lista los que han pasado su SLA.
- Un PASO es una COLUMNA: `icono` y `tono` (`neutral`, `brand`, `info`, `success`, `warning`, `danger`) los pinta la
  interfaz; `mueven` son los roles que lo sacan de ahí (vacío = quien tenga `tiquete.mover`) y `ven` los que lo ven
  (vacío = todos los que ven el tablero). `slaMin: "estimado"` usa el estimado del tiquete (`datos.estimado_min`).
- Las CONDICIONES para salir (`requiere`): `items`, `pago`, `asignado`, `nota`, `adjunto`. Las que son del tiquete las
  comprueba el servidor; las que no (como `pago`) las responde el gancho de la app (`services.condiciones`). Si falta una,
  el paso no cambia y el error dice qué falta.
- Las ACCIONES son piezas repetibles: `{ clave, etiqueta, icono?, cuando, controller, datos?, roles?, tono? }`, con
  `cuando` = `entrar`, `salir` o `boton`. Las de `entrar` y `salir` corren una vez por transición; si una falla, el
  paso NO cambia y el error dice cuál fue. Las de `boton` se pulsan en la tarjeta (`POST tk/{id}/accion`).
- El REGISTRO de controllers: DER trae `tiquete.mover`, `tiquete.regresar`, `tiquete.asignar`, `tiquete.item`,
  `tiquete.comentar` y `tiquete.cancelar`; la app añade los suyos con su Zod (`services.controladores`, y su clave en
  `cfg.controladores`). Un controller que no existe se rechaza al guardar el flujo.
- Los TABLEROS son dato: `cfg.tableros` y `PUT tks/s/tableros/{tablero}`. `GET tks/s/tablero/{tablero}` devuelve las
  columnas unidas (las de sus flujos), los tiquetes que ve la sesión y, por tarjeta, lo que puede hacer con ella.
- El CONFLICTO: dos personas mueven el mismo tiquete a la vez. La fila se reclama (comparación y escritura atómicas sobre
  `nrevision`): gana una y las otras reciben 409 con el estado de ahora (`estado`, `paso`, `revision`).
- `cfg.estadosCierran`: los estados que cierran un tiquete; con esa lista, `bfinalizado` lo manda el estado y el valor
  manual no cuenta. Sin lista, el usuario puede marcarlo a mano (`cfg.permitirFinalizadoManual`).
- El CATÁLOGO por empresa es declarativo: `cfg.tipos` y `PUT tks/s/catalogo/{tipo}` definen qué tipos existen, qué
  estados usan, cuáles cierran y qué campos propios lleva `datos` (un restaurante: pedidos con dirección y platos; un
  hotel, reservas con habitación y fechas). Un tipo nuevo no toca código.
- `datos` se valida contra los campos del tipo (los requeridos existen y cada valor respeta su tipo y sus opciones).
- `mis`: lo que la sesión ve (quien lo creó o si está asignado por usuario, rol o grupo; `*` en grupos = todos), con
  paginación (`page`, `pageSize`) y filtros (`estado`, `tipo`, `q`). Responde `{ tks, total, page, pageSize }`: el total
  es de los VISIBLES, no de la tabla.
- Aislamiento: si la sesión trae `iempresa` (del `services.contexto` del consumidor o de la cabecera), las consultas y
  las filas se limitan a esa empresa; un tiquete de otra empresa es 404.
- El historial (alta, asignación, adopción, estado, comentario, cambios y baja) queda en `ops_tks_eventos`.
- `iexterno` hace el alta idempotente (el bot puede repetirla).
- Las columnas de métrica se encienden en `seed` si el consumidor instaló los plugins de mensajes y de calificaciones:
  un plugin no depende de otro.

## Rutas

| Ruta | Qué hace |
|---|---|
| `GET/POST/PUT/DELETE tk?` | CRUD del tiquete (el verbo es el método HTTP; el singular es `tk`) |
| `GET tks` · `GET tks?q=` | lista y consulta |
| `GET tks/s/mis` | los tiquetes que la sesión ve |
| `GET tks/s/flujos` | los flujos de la empresa con sus pasos |
| `PUT tks/s/flujos/{flujo}` | define o cambia un flujo (los pasos, en orden) |
| `POST tk/{id}/transicion` | avanza el tiquete al paso que su flujo permite (comprueba las condiciones, corre las acciones y renueva el SLA) |
| `POST tk/{id}/accion` | corre la acción de botón que se pulsa en la tarjeta |
| `GET tks/s/tableros` | los tableros de la empresa |
| `PUT tks/s/tableros/{tablero}` | define o cambia un tablero (sus flujos y su tarjeta) |
| `GET tks/s/tablero/{tablero}` | el tablero con sus columnas unidas, los tiquetes que ve la sesión y lo que puede hacer con cada uno |
| `GET tks/s/vencidos` | los tiquetes que han pasado el SLA de su paso |
| `GET tks/s/catalogo` | los tipos de la empresa con sus estados y sus campos |
| `PUT tks/s/catalogo/{tipo}` | define o cambia un tipo (declarativo, sin código) |
| `GET tk/{id}/historial` | el tk con su historial, en orden de llegada |
| `POST tk/{id}/asignacion` | le pone responsable (y pasa a `ASIGNADO` si estaba en la primera columna) |
| `POST tk/{id}/adopcion` | el usuario de la sesión toma el tk |
| `POST tk/{id}/estado` | mueve el tk por la máquina de estados (con comentario opcional) |
| `POST tk/{id}/comentario` | agrega un comentario al historial |
| `GET tks/s/chat?ichat=` | los tiquetes de una conversación (el bot) |
| `POST tks/s/clasificar` | decide TIQUETE vs ERROR del sistema y crea lo que corresponda (determinista) |

## Las rutas: los comodines `@ # $ %`

Las rutas del plugin se declaran en su JSON (`index.ts`) con los **comodines** de la gramática (cada uno con UN solo
significado):

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural/mis` | `tks/mis` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@tks#singular` | `tk` (su `singular` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | `$catalogo/{tipo}` | `tks/catalogo/{tipo}` |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | `%tk/transicion` | `tk/{id}/transicion` |

```jsonc
// src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts
alias: { tk: "@tks#singular/{id}" },                        // %tk -> tk/{id}
entities: {
  tks:    { name: "@name.tk", singular: "tk", plural: "@plural", ... },
  flujos: { name: "@name.flujo", singular: "@singular/flujo", plural: "@plural/flujos", ... },
},
irregularPaths: {
  mis:      { method: "GET",  path: "@plural/mis", ... },             // = tks/mis
  catalogo: { method: "GET",  path: "@plural/catalogo", ... },        // = tks/catalogo
  tipo:     { method: "PUT",  path: "$catalogo/{tipo}", ... },         // = tks/catalogo/{tipo}
  flujos:   { method: "GET",  path: "@flujos#plural", ... },           // = tks/flujos
  flujo:    { method: "PUT",  path: "@flujos#plural/{flujo}", ... },   // = tks/flujos/{flujo}
  transicion: { method: "POST", path: "%tk/transicion", ... },        // = tk/{id}/transicion
},
```

- **Un comodín NO cambia la URL servida**: sólo la compacta. `%tk/transicion` se sigue sirviendo en
  `tk/{id}/transicion`.
- **Un prefijo que es el de una entidad se cita con `@<clave>#plural`** (aquí, `@flujos#plural/{flujo}`); el de una
  ruta irregular, con `$<clave>` (aquí, `$catalogo/{tipo}`); el del espacio de nombres del plugin, con `@plural`.
- **Son HERMÉTICOS**: un comodín sólo vale dentro de este plugin (nunca se ve el de otro).
- **Son OPCIONALES**: un `path` literal y extenso (`tks/catalogo/{tipo}`) sigue siendo válido y sirve lo mismo.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).

## Migración (de `tiquetes` y del `tks` viejo)

- El **seed** copia los datos de `tiquetes_tiquetes` → `ops_tks` (traduciendo `estado` a MAYÚSCULAS y
  `iusuarioCreador` → `iusuario`), los de `tiquetes_tipos` → `ops_tks_tipos` y los de `tiquetes_eventos` →
  `ops_tks_eventos`; luego borra las tablas viejas. Es idempotente.
- La tabla vieja del `tks` (`tks_tks`) se **renombra** a `ops_tks` (`ALTER TABLE … RENAME`, idempotente) si la nueva no
  existe todavía.
- El resto de tablas viejas (`identity_*`, `rbac_*`, `errores`, `mensajes_mensajes`…) se renombran solas al sembrar
  (ver la skill `servidor` y `deno task tablas:renombrar`).
- El plugin `ops-reportes` (las observaciones sobre cualquier entidad) **ya no existe**: el seed copia sus filas
  (`ops_reportes`, o `reportes_reportes` en las bases más antiguas) a tiquetes y borra la tabla vieja; lo del sistema
  vive en el plugin `errores` y lo humano, aquí. Ver `docs/050-Plugins/ops-tks.md`.

## Errores comunes

- `POST` va al singular (`/api/tk`), no al plural: en el plural es `postList`.
- Sin `extract` no hay seguridad: sin sesión, las rutas protegidas responden 401.
- `jasignados` con `*` solo en `grupos`: es el comodín de "todos".
- `PUT tks/s/catalogo/{tipo}` con un estado de cierre que no es del tipo → 400.
- Un `tipo` que la empresa no declara → 400 (el catálogo manda).
- Saltar un paso del flujo → 400 (la transición la valida el flujo, no el tablero).
