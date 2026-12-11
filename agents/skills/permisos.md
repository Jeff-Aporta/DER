---
title: "Skill: permisos (RBAC: roles, acciones y matriz en la base)"
tags: [der, skills]
aliases: [permisos]
---

# Skill: permisos (RBAC: roles, acciones y matriz en la base)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/180-Permisos.md`

## Que es

El transversal de **roles y permisos**: el codigo NO conoce nombres de rol, solo comprueba **ACCIONES**
(`usuarios.rol`, `tiquetes.ver`…). Los roles, el catalogo de acciones y la matriz (rol x accion) viven **en la base**:
cambiar un permiso es un `PUT` (o un UPDATE), no un despliegue.

Este es **EL** plugin de permisos de DER (fusionó el antiguo `permissions`): el catálogo de acciones del **negocio**
(bandeja, chat, tiquetes, errores, empresa) con su matriz por rol, y además es la **puerta del registro**
(`security.permissions`), así que el servidor decide con la misma matriz que ven los front.

Los tres roles base son **root**, **admin** y **auditor** (más los de trabajo: `gerente`, `agente`, `wrkr`, `lector`,
`cliente`).

## Montar

```ts
const permisos = createServer(permisosServer, { db, cfg: { cabeceraEmpresa: "x-empresa" }, services: { contexto } });
const router = createRouter([], { basePath: "/api", plugins: [auth, permisos] });
await router.seed();
```

Cliente:

```ts
const permisos = createClient(permisosPlugin, { baseUrl: "/api", headers: auth.headers });
const { permisos: mapa } = await permisos.misPermisos();     // accion -> permitido
if (mapa["usuarios.rol"]) { ... }                             // el boton solo si puede
```

## Tablas

| tabla | columnas |
|---|---|
| `id_roles` | `irol` (pk), `iempresa` (null = GLOBAL), `clave`, `nombre`, `descripcion`, `etiqueta`, `nivel`, `sistema`, `bactivo`, `fhcre` |
| `id_acciones` | `clave` (pk), `grupo`, `descripcion`, `orden`, `sistema` |
| `id_matriz` | `irol` + `clave` (pk), `permitido` — la matriz editable |
| `id_asignaciones` | `iusuario` + `iempresa` + `irol` (pk), `fhcre`, `fhasigno` |

- `irol`: la clave si el rol es global (`root`), `empresa:clave` si es de una empresa (`acme:supervisor`).
- `iempresa` null = rol GLOBAL: aplica en cualquier empresa. `empresa` = `*` (o vacia, o "todas") = ambito global.
- `nivel` ordena y desempata (badge, rol principal); **no concede permisos**.

## La semilla (dato de arranque, no logica)

**DER no trae ni un rol ni una accion quemados**: el catalogo es dato de la app, que lo declara en `cfg.acciones`
(acciones) y `cfg.roles` (roles) — y `seed()` inserta **solo lo que falta**: si el rol o la accion ya existe, no se
toca (el dueno manda). Para anadir sin desplegar: `PUT @plural/acciones` (accion nueva) o
`PUT @rol/matriz` (celdas). Cambiar la matriz de un rol de sistema es lo previsto: **los roles de
sistema no se borran, su matriz se edita**.

El catalogo de la base (`muestralo-api`) son **8 roles** (el primero es `root`) y **55 acciones**:

| rol | etiqueta | nivel | que puede |
|---|---|---|---|
| `root` | ROOT | 100 | todo (`*`) |
| `gerente` | GERENTE | 90 | todo menos `permisos.editar` (no edita matrices) |
| `admin` | ADMN | 80 | el administrador: el comodin (`*`), para que tambien pueda lo que la app declare |
| `auditor` | AUDITOR | 70 | vigila: `errores.ver`, `errores.solicitar`, `salud.ver`, `metricas.ver`, `tiquetes.ver`… |
| `agente` | AGENTE | 50 | bandeja, chat, contactos, prospectos y tiquetes |
| `wrkr` | WRKR | 30 | **solo tiquetes**: `ver`, `adoptar`, `estado`, `comentar`, `cerrar` (ni conversaciones, ni errores, ni estadisticas) |
| `lector` | LECTURA | 20 | solo lectura |
| `cliente` | CLIENTE | 10 | cliente final: sin permisos |

- `errores.gestionar` queda **para root y gerente** (los que no llevan el comodin): el resto solo lo ve.

## Rutas

Las rutas de este plugin se declaran en el JSON con el token del espacio de nombres (`@plural/…`) o con su alias de
ruta (`@rol/…`), que el motor expande dentro del plugin: `@plural/mios` = `permisos/mios` y `@rol/matriz` =
`permisos/roles/{irol}/matriz`. **La URL servida no cambia**; solo se compacta el prefijo repetido.

| Ruta | Que hace |
|---|---|
| `GET @plural/mios` | el rol de la sesion y el mapa COMPLETO accion -> permitido (lo que pinta el front) |
| `GET @plural/puede?clave=usuarios.rol` | decision para la sesion en la empresa activa |
| `GET @plural/roles` | catalogo de roles (globales + los de la empresa) — exige `permisos.ver` |
| `POST @plural/roles` | crea un rol (de empresa o global) y opcionalmente su matriz |
| `PUT @rol` | nombre, descripcion, etiqueta, nivel o baja del rol |
| `DELETE @rol` | borra un rol de empresa (los de sistema no se borran) |
| `GET @rol/matriz` | la matriz del rol contra TODO el catalogo |
| `PUT @rol/matriz` | cambia celdas (`{ acciones: [{ clave, permitido }], reemplazar? }`) |
| `GET @plural/acciones` | el catalogo completo de acciones |
| `PUT @plural/acciones` | alta/edicion de una accion (sin desplegar) |
| `GET @plural/usuarios/{iusuario}/roles` | roles del usuario en la empresa activa |
| `PUT @plural/usuarios/{iusuario}/roles` | reemplaza los roles del usuario en la empresa activa |

## Verbos (desde codigo)

```ts
await permisos["exigir"](usuario, empresa, "usuarios.rol");   // 403 si no puede
const ok = await permisos["puede"](usuario, empresa, "usuarios.rol");
const mapa = await permisos["permisosDe"](usuario, empresa);  // accion -> permitido
const mio = await permisos["misPermisos"](usuario, empresa);  // rol, roles y mapa completo
await permisos["exigirPermiso"](ctx, "tiquetes.cerrar");     // en un handler: lee la sesion y la empresa
const puede = await permisos["tienePermiso"](ctx, "tiquetes.cerrar");
```

## Reglas

- El permiso se resuelve por **ACCION**: para cada rol vigente del usuario, la celda explicita gana sobre el
  comodin `*` del mismo rol; los roles se **suman** (union: el permiso de cualquiera vale).
- La empresa sale de `services.contexto` (el que la resuelve y valida) o, si no hay, de la cabecera `x-empresa`.
- Un rol global solo lo edita quien tenga comodin; nadie asigna ni edita un rol de nivel igual o superior al suyo
  (no hay escalada de privilegios).
- Los roles de una empresa **no aplican** en otra (salvo los globales).
- Alias de compatibilidad: si el usuario no tiene filas en `id_asignaciones`, el servidor puede derivar su
  rol del `servicios.rolesDerivados` (en el CRM, `crm_miembros.rol`).
- La **puerta del registro** usa la MISMA matriz: la acción de la ruta es su id estable (`GET:/permisos/roles`) y
  `cfg.aliases` la traduce a una clave del catálogo. Si la clave no está en el catálogo, se permite (o se NIEGA si
  `cfg.denyByDefault`): así la puerta sólo empieza a negar cuando el consumidor lo configura.
- `cfg.admins` + `cfg.rolAdmin` (por defecto `admin`): los usuarios que reciben el rol de administrador al sembrar
  (la semilla NO pisa lo que el dueño ya haya cambiado).

## Migración (del plugin `permissions` viejo)

Al sembrar, los datos del plugin antiguo se copian al esquema nuevo (`permisos_roles` → `id_roles`,
`permisos_acciones` → `id_matriz`, `permisos_rolesusuario` → `id_asignaciones`) y las tablas viejas se borran. Las
tablas `rbac_*` se renombran (idempotente) a `id_*`.

## Errores comunes

- Cambiar la semilla no cambia nada: la semilla es de arranque. Edita la **matriz** (`PUT .../matriz`) o la fila.
- `403` en una ruta: al usuario le falta la accion en la **empresa activa**; revisa `x-empresa` y la asignacion.
- Asignar un rol de otra empresa da 403: los roles de empresa no se comparten.
- Anadir una accion a la matriz que no esta en el catalogo da 400: primero `PUT @plural/acciones`.

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns.ts` (la lógica
pura: las reglas del RBAC) · `fns/` (lo que lee y escribe la base: `consultas.ts` y `operaciones.ts`; sin barrel: cada
import va directo a su archivo) · `server.ts` (sólo cableado). El plugin **expone MCP**: sus entidades y sus procedimientos salen como
herramientas (la seguridad es la de su ruta). El consumidor lo apaga con `cfg.plugins: { "id-permisos": false }`.
