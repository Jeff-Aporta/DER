---
title: Definiciones: `listar` y banderas (migración)
Estado: vigente
Autor: 
tags: [general, objetos, plugins, migracion]
aliases: [Migracion-definiciones, migracion-definiciones]
---

# Definiciones: `listar` y banderas (migración)

Las definiciones de entidades y de columnas se aplanaron: el listado lo marca **cada columna** y las banderas se
importan **por su nombre**. Esto **no cambia el comportamiento** (mismas columnas, mismo orden, mismos datos), pero
**sí cambia la forma de escribir una entidad**: quien defina entidades contra este DER tiene que migrar.

## Antes y después

| | Antes | Después |
|---|---|---|
| Listado | `listColumns: ["iproducto", "nombre"]` (en la entidad) | `listar` en cada columna: `iproducto: { type: "int", pk, autoincrement, listar }` |
| Orden de la lista | el del array `listColumns` | el **orden de declaración** de las columnas marcadas; `orden` (posición en la lista, desde 1) mueve una columna de sitio |
| Bandera de pk | `pk: true` | `pk` (constante `true` de `src/00-common/banderas.ts`) |
| Bandera de única | `unique: true` | `unique` |
| Identidad | `autoincrement: true` | `autoincrement` |
| Calculada | `virtual: true` | `virtual` |
| Publicada | `exposed: true` | `exposed` |
| Administrable | `administrable: true` | `administrable` |
| Con sesión | `security: true` | `security` |
| Ruta con pks | `pks: true` | `pks` |
| Nulos | `nullable: true` (el defecto, escrito) | se omite (lo normal es que la columna acepte nulos) |
| Obligatoria | `nullable: false` | `nullable: false` (se queda: aquí el defecto es al revés) |
| Fila (tipo) | `type IntentoPago = { …; fhcre: string; fhact: string \| null; … }` | `type IntentoPago = FilaFechas & { … }` |

## Cómo migra una entidad

1. **Quita `listColumns`** y pon `listar` en **exactamente** las columnas que estaban en ese array.
2. **Si el orden viejo no era el de declaración**, fija la posición con `orden` (la posición en la lista, contada
   desde 1): las columnas con `orden` ocupan ese lugar y las demás llenan los huecos que quedan, en su orden de
   declaración.
3. **Sustituye los `true` a mano** por las constantes: `import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";`
4. **Quita los `nullable: true`** (son el defecto) y deja los `nullable: false` como están.
5. **Ojo con las entidades que listaban todo**: si ninguna columna marca `listar`, se listan todas las persistidas
   (igual que antes). En cuanto marcas una, sólo se listan las marcadas.

```ts
// antes
const ProductoEntity = defineEntity({
  schema: ProductoSchema,
  singular: "producto", plural: "productos",
  listColumns: ["iproducto", "nombre"],
});

// después
const ProductoSchema = defineSchema({
  columns: {
    iproducto: { type: "int", pk, autoincrement, listar },
    nombre: { type: "string", length: 100, nullable: false, listar },
    precio: { type: "decimal", nullable: false },
  },
});
const ProductoEntity = defineEntity({ schema: ProductoSchema, singular: "producto", plural: "productos" });
```

## Los tipos base de las filas

Lo que se repetía en los tipos de fila ahora se hereda de los tipos base de `src/00-common/schemas.ts`:

| Tipo base | Qué aporta |
|---|---|
| `FilaId` | `id` |
| `FilaCreada` | `fhcre` |
| `FilaFechas` | `fhcre` + `fhact` |
| `FilaEmpresa` | `iempresa` |
| `FilaAutor` | `iusuario` |
| `FilaOrigen` | `origin` + `idorigin` |
| `FilaEvento<S>` | `id`, `clase`, `estadoAnterior`, `estado`, `datos`, `fhcre` (el estado es genérico) |

```ts
export type EventoPago = FilaEvento<EstadoPago> & { iapp: string; ipago: string };
export type ContextoTiquetes = FilaEmpresa & FilaAutor & { rol?: string | undefined };
```


## Los tipos base de los contratos

Lo que se repite en las FORMAS (no en las filas) se hereda de los tipos base de `src/00-common/schemas.ts`:

| Tipo base | Qué aporta |
|---|---|
| `ConNombre` | `nombre` |
| `ConNombreEn` | `name` (el contrato del protocolo MCP) |
| `ConUri` | `uri` |
| `ConTitulo` | `title` + `description` |
| `ConTituloEs` | `titulo` + `descripcion` (las declaraciones del consumidor) |
| `ConMime` | `mimeType` |
| `ConMimeArchivo` | `mime` (el fichero y su tipo) |
| `RefDespacio` | `tdespacio` + `iref` (la entidad referenciada) |
| `AppConfig<T>` | `iapp` + `config` (la configuración de una app) |

```ts
export type Calificacion = RefDespacio & { iusuario: string; valor: ValorCalificacion };
export type McpRecurso = ConNombreEn & ConUri & ConTitulo & ConMime;
```

El JSON Schema que publica el API usa una sola constante (`JSON_SCHEMA_DRAFT`) y el helper `esquemaObjeto(props, requeridos)`
de `src/00-common/schemas.ts`: el `$schema` no se escribe a mano en ninguna parte.

## La lista de los cambios (simplificaciones)

> **Rutas en forma compacta**: las rutas de los plugins se escriben con el token de su espacio de nombres (`@plural/…`), que el motor expande dentro del plugin: `@plural/crear` = `tks/crear`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

| Cambio | Antes | Después |
|---|---|---|
| Listado | array `listColumns` en la entidad | bandera `listar` en la columna |
| Banderas | `pk: true`, `unique: true`, … | `pk`, `unique`, … (constantes importadas) |
| Nulos | `nullable: true` en ~150 columnas | omitido (el defecto) |
| Fechas de auditoría | repetidas en cada schema | heredadas (`FilaFechas`) |
| Identificador | repetido en cada fila | heredado (`FilaId`, `FilaEvento`) |
| Empresa y autor | repetidos en cada contexto | heredados (`FilaEmpresa`, `FilaAutor`) |
| Origen | repetido en cada fila | heredado (`FilaOrigen`) |
| Tabla | `table: "pagos_intentos"` repetido en 31 entidades | se infiere del plural (sólo se declara cuando difiere) |
| Nulos en la pk | `nullable: false` en columnas pk | se omite (la pk es obligatoria de serie) |
| CRUD repetido | `POST @plural/crear` reescribía el alta del core | `POST tk` (el CRUD del core, con los defaults en su `prePost`) |

### Tabla: cuándo se declara y cuándo no

La tabla se **infiere del plural** (los `/` se cambian por `_`): `cosas` → `cosas`, `canal/mensajes` → `canal_mensajes`.
Tras el **aplanamiento** se quitó `table:` de toda entidad cuyo nombre de tabla era exactamente el del plural (31
entidades). **Después del refactor de prefijos (sección B)** todos los plugins declaran `table:` otra vez: el nombre de
la tabla lleva el prefijo de dominio (`id_usuarios`, `com_mensajes`, `pag_intentos`, `ops_tks`, `dat_archivos`,
`sis_apps`) y ya nunca coincide con el plural.

**Ojo al renombrar una tabla**: si el nombre nuevo deja de ser el del plural, hay que volver a declarar `table:`.

### Tipos: barrido de todos los plugins

Se revisaron los `schemas.ts` de los plugins (en aquel momento eran 22). Los que tenían `id`, `fhcre`, `fhact`,
`iempresa`, `iusuario`, `origin`/`idorigin` o el rastro de un evento repetidos a mano ahora heredan de
`src/00-common/schemas.ts`: `atencion`, `apps`, `catalogo`, `crm`, `notificaciones`, `pagos`, `penalizaciones`,
`permisos`, `reportes`, `tiquetes`, `whatsapp`. Los que NO encajan (usan `Date` en vez de texto ISO, o no tienen
`id`/`fhcre`) se quedan como estaban: `canal`, `canal-vps`, `embeddings`, `errores`, `archivos`, `identity`, `mensajes`,
`reacciones`, `calificaciones`, `tks`, `voz`, `permissions`, `contratos`, `websocket`, `common`.

> **Ojo**: esos nombres son los de **antes** del refactor de prefijos. Hoy las carpetas se llaman `com-atencion`,
> `sis-apps`, `pag-pagos`, `ops-penalizaciones`, `id-permisos`, `com-notificaciones`,
> `dat-embeddings`, `dat-archivos`, `id-identity`, `com-mensajes`, `com-reacciones`, `com-calificaciones`, `ops-tks`,
> `sis-voz`, `sis-errores`, y el contrato y el websocket viven en el CORE
> (`src/02-controllers/contratos/` y `src/03-plugins/01-sistema/sis-websocket/`).
> **El canal ya no está en DER**: `com-canal` y `com-canal-vps` se mudaron al repo público `Jeff-Aporta/deno-utils`
> (`plugins/canal/` y `plugins/canal-vps/`); sus tablas quedaron `canal_ref_*` (la de referencia) y `canal_*` (la canónica).

## Bitácora del refactor

> **Rutas en forma compacta**: las rutas de los plugins se escriben con el token de su espacio de nombres (`@plural/…`), que el motor expande dentro del plugin: `@plural/crear` = `tks/crear`. **La URL servida no cambia**; sólo se compacta el prefijo repetido.

- `listColumns` desaparece de `EntityDef` (breaking): los consumidores con SHA fijo siguen en verde (usan el DER
  viejo); al subir el pin hay que migrar a `listar`.
- El core expone la lista calculada como `entity.listFields` (antes `entity.listColumns`): el nombre viejo no queda
  en el código (tampoco en `src/`), sólo en la documentación de esta migración.
- Pruebas: `tests/objects/listado.test.ts` (orden del listado, bandera, `orden` y un guardián que recorre `src/` y
  `labs/examples/` y comprueba que no queda ni `listColumns` ni un `true` a mano en las banderas).
- **El listado no cambia** en ninguna entidad: se comprobó una por una que la lista calculada (banderas `listar` en
  orden de declaración, con `orden` donde el orden viejo no era el de declaración) es EXACTAMENTE el `listColumns`
  anterior. La única diferencia es `pagos.intentos`, que creció con las columnas nuevas del cambio de pagos
  (`medio_pago`, `txn_id`, `fh_pago`, `numero_comprobante`): la entidad es `exposed: false` y su lista la sirve el
  plugin con `query` (no con `list()`), así que no se ve por API.
- **El CRUD no se repite** (A4): el alta de `tks` (`POST @plural/crear`) reescribía lo que el core ya hace
  (`ctrl.post` + el `prePost` de los defaults) → se borra; ahora se crea con `POST tk` (el CRUD del core). Ningún
  consumidor lo usaba. El resto de los `paths` de los plugins (`publicar`, `calificar`, `reaccionar`, `reportar`,
  `asignar`, `catalogo`…) NO son CRUD: son procedimientos de dominio, y se quedan.
- Consumidores con `listColumns` en sus propias entidades (migran al subir el pin): `api-crm` (varios `src/*.ts` y el
  helper `tabla()` de `apps-datos.ts`), `api-avatar` (`src/domain/entidades.ts`), `estudio-videos/canal`
  (`src/dominio/entidades.ts`) y el lab `labs/megaretail` (`api/src/domain/domain.ts`).
- Consumidores SIN `listColumns` en su código (no hay nada que migrar): `whatsapp-bot`, `api-cocontable` y `api-peon`
  (sólo lo menciona en un ejemplo de su `PROMPT-CLAUDE.md`).
- El import map de `deno.json` resuelve el alias dentro del repo: `"@Jeff-Aporta/DER/"` → `"./"` (subrutas),
  `"@Jeff-Aporta/DER"` → `"./index.ts"` (el specular) y `exports["./src/*"]` (el paquete por su propio nombre). El
  consumo por CDN de los consumidores no cambia: ellos fijan su propio SHA.

### Entrada para la Bitácora del plan maestro (el plan `der-refactor-plan.md`)

> **OJO**: esta es la entrada para la «Bitácora» del plan maestro (`agents/specs/der-refactor-plan.md`, en la carpeta de
> especificaciones del VPS, **fuera de la carpeta de trabajo** de este agente). No se pudo escribir ahí directamente:
> el sandbox no deja escribir fuera de la carpeta de trabajo (la ampliación de permisos se rechazó). Quien orchestre
> pega este bloque bajo `## Bitácora` del plan.

> - 30-nov (agente `der-A`, sección A): definiciones aplanadas **sin cambiar el comportamiento** (mismas columnas,
>   mismo orden de listado, mismos datos). Hecho: (1) `listColumns` fuera de `EntityDef` y de todos los plugins: cada
>   columna marca `listar` y el listado se infiere del **orden de
>   declaración** (`orden` numérico, sólo donde el orden viejo no era el de declaración: tks, tiquetes, pagos,
>   notificaciones, catálogo); el core expone la lista calculada como `entity.listFields`; el listado se comprobó
>   entidad por entidad y es **exactamente** el `listColumns` anterior (lo único que crece es `pagos.intentos`, con
>   las columnas del cambio de pagos, y no se ve por API: la entidad es `exposed: false`); (2) banderas importadas
>   por nombre desde `src/00-common/banderas.ts`
>   (`pk`, `unique`, `autoincrement`, `virtual`, `sequence`, `listar`, `exposed`, `administrable`, `security`, `pks`)
>   usadas con la propiedad abreviada — no queda un `true` a mano ni un `nullable: true` en `src/`, `labs/examples/` ni en
>   las pruebas; (3) tipos con herencia: `FilaId`, `FilaCreada`, `FilaFechas`, `FilaEmpresa`, `FilaAutor`, `FilaOrigen` y
>   `FilaEvento<S>` en `src/00-common/schemas.ts`, aplicados a los 12 plugins que los repetían a mano;
>   (4) tabla inferida del plural (31 `table:` redundantes fuera; se conservan los que difieren: `rbac_*`,
>   `identity_*`, `whatsapp_*`, `canal_ref_*`, `notificaciones_*`, `tks_tks`, `mensajes_*`, …) y
>   `nullable: false` fuera de las pks (la pk es obligatoria de serie);
>   (5) skills (`objetos.md`, `plugins.md`, `estilo.md`), docs y ejemplos al día, con el antes/después en
>   `docs/010-General/030-Migracion-definiciones.md`; (6) pruebas nuevas en `tests/objects/listado.test.ts`
>   (orden del listado, bandera, `orden` y guardián de que no quede `listColumns` ni un `true` a mano);
>   (7) **A4**: el CRUD no se reescribe en los plugins — fuera `POST @plural/crear` (repetía el `post` del core): ahora
>   se crea con `POST tk`. Los `paths` que quedan son procedimientos de dominio, no CRUD.
>   Las 2 pruebas rojas que traía el encargo (hermeticidad y pagos P1) quedan verdes. **Sin commit.**
>   Consumidores: todos tienen el SHA de DER quemado (ninguno usa `@main` ni una rama): `whatsapp-bot`
>   `445e10dd…`, `api-peon` `5f73804f…`, `api-cocontable` `2b2bae6…`, `api-crm` `2b2bae6…`, `api-avatar` `22eaf81a…`,
>   `estudio-videos/canal` `63a744d2…`/`0e549c41…`. `listColumns` es breaking para los que definen entidades
>   (`api-crm`, `api-avatar`, `estudio-videos/canal`, `labs/megaretail`): al subir el pin hay que migrar a `listar`.
>   **Breaking también**: `entity.listColumns` → `entity.listFields` y `POST @plural/crear` desaparece (usar `POST tk`).
>   **SHA a pinear**: el del commit de DER que traiga este cambio (40 hex, **nunca** `@main`); este trabajo está
>   **sin commitear**, así que su SHA aún no existe: se escribe cuando el orquestador lo commitee
>   (`git rev-parse HEAD` en la raíz de DER) y luego se suben los pines de los consumidores y se rehace el lock.
>   Pendiente (no tocado aquí): A5/A6 (paths sin verbos y sub-lenguaje `@singular`/`@plural`), A7 (ops de cliente
>   generadas) y A8 (el seed sincroniza el esquema) — cambian contratos HTTP que aquí no se pueden probar.


## Prefijos de dominio: carpetas y tablas (migración)

Los plugins de `src/03-plugins/` llevan el **prefijo de su dominio** en la carpeta y en el nombre de sus tablas, para
que al ordenar la base cada dominio caiga junto.

| Prefijo | Dominio | Plugins |
|---|---|---|
| `id-` | identidad y acceso | `id-identity`, `id-permisos` |
| `com-` | comunicación | `com-mensajes`, `com-reacciones`, `com-calificaciones`, `com-notificaciones`, `com-atencion` |
| `pag-` | pagos | `pag-pagos` |
| `ops-` | operación y soporte | `ops-tks`, `ops-penalizaciones` |
| `sis-` | sistema | `sis-apps`, `sis-mcp`, `sis-errores`, `sis-vistas`, `sis-voz` |
| `dat-` | datos | `dat-archivos`, `dat-embeddings`, `dat-cdn`, `dat-cuturl` |
| `sis-` | sistema | `sis-apps`, `sis-voz`, `sis-websocket` |

Y las tablas llevan el MISMO prefijo con `_`: `id_usuarios`, `id_roles`, `id_matriz`, `id_asignaciones`,
`com_mensajes`, `com_adjuntos`, `pag_intentos`, `ops_tks`, `ops_errores`, `dat_archivos`, `dat_urls`, `sis_apps`.

**Cómo migra la base** (automático, al sembrar):

1. `router.seed()` aplica los **renombres** (`ALTER TABLE vieja RENAME TO nueva`), sólo si la vieja existe y la nueva no:
   es **idempotente** y nunca pisa una tabla que ya existe.
2. Después, cada controller **migra los datos** de los plugins que se consolidaron (el esquema nuevo es distinto) y
   borra la tabla vieja.

El mapa de renombres vive en `src/02-controllers/server/migraciones.ts` (y en `tools/renombres.json`). Para una base que
no se siembra (un script suelto, una copia de seguridad), la herramienta global lo aplica:

```bash
deno task tablas:renombrar -- --sqlite=datos/api.sqlite
deno task tablas:renombrar -- --pg=postgres://user:pass@host:5432/mi_base --simular
```

**Los plugins que se consolidaron** (el esquema cambió, así que los datos se COPIAN, no se renombran):

| Antes | Ahora |
|---|---|
| `tiquetes` (pedidos, reservas) + `tks` (tablero) | `tks` (uno solo): `ops_tks`, `ops_tks_tipos`, `ops_tks_eventos` |
| `permissions` (grupos/roles/vector) + `permisos` (RBAC) | `permisos` (uno solo): `id_roles`, `id_acciones`, `id_matriz`, `id_asignaciones` |

**Lo que se fue a las apps** (ya no está en DER): `crm` → api-crm, `catalogo` → muestralo-v2, `whatsapp` → whatsapp-bot.
Los briefs están en `docs/050-Plugins/briefs.md`.

**Lo que cambió en las rutas** (para el consumidor):

> **Rutas en forma compacta**: las rutas de los plugins se declaran con el token de su espacio de nombres (`@plural/…`) o con el alias de su tabla (`@rol`, `@tk`); el motor los expande dentro del plugin (`@plural/catalogo` = `tks/catalogo`, `@tk/estado` = `tk/{id}/estado`, `@plural/mios` = `permisos/mios`). **La URL servida no cambia**; sólo se compacta el prefijo repetido.

| Antes | Ahora |
|---|---|
| `POST /api/tiquetes` · `GET/PUT/DELETE /api/tiquetes/{id}` | `POST /api/tk` · `GET/PUT/DELETE /api/tk/{id}` (el CRUD del core) |
| `GET /api/tiquetes` | `GET /api/tks` |
| `GET /api/tiquetes/catalogo` · `PUT /api/tiquetes/catalogo/{tipo}` | `GET @plural/catalogo` · `PUT @plural/catalogo/{tipo}` |
| `POST /api/tiquetes/{id}/estado` · `.../comentar` · `.../asignar` · `.../adoptar` | `POST @tk/estado` · `.../comentario` · `.../asignacion` · `.../adopcion` |
| `GET /api/permisos` (el perfil) | `GET @plural/mios` |
| `PUT /api/permisos` (la carga del DER) | `PUT @plural/acciones` + `PUT @rol/matriz` |

El detalle por consumidor está en `docs/050-Plugins/pines.md`.
