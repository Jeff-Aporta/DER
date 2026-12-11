---
title: "Permisos: roles, acciones y matriz (RBAC en la base)"
Estado: vigente
Autor: 
tags: [plugins, permisos, rbac, roles, acciones, matriz, multiempresa]
aliases: [Permisos, permisos]
---

# Permisos (RBAC)

El transversal de **roles y permisos**: el codigo no conoce nombres de rol, solo comprueba **ACCIONES**
(`usuarios.rol`, `tiquetes.ver`). Los roles, el catalogo de acciones y la matriz (rol x accion) viven **en la base**:
cambiar un permiso es un `PUT`, no un despliegue.

Este es **EL** plugin de permisos de DER (fusiono el antiguo `permissions`, que traia grupos, roles y un vector de
acciones por verbo): trae el catalogo de acciones del **negocio** (bandeja, chat, tiquetes, errores, empresa) con su
matriz por rol, y ademas es la **puerta del registro** (`security.permissions`), de modo que el servidor decide con la
misma matriz que ven los front.

Los tres roles base son **root**, **admin** y **auditor** (mas los de trabajo: `gerente`, `agente`, `wrkr`, `lector`,
`cliente`).

## Entidades

| Tabla | Columnas |
|---|---|
| `id_roles` | `irol` (pk), `iempresa` (null = GLOBAL), `clave`, `nombre`, `descripcion`, `etiqueta`, `nivel`, `sistema`, `bactivo`, `fhcre` |
| `id_acciones` | `clave` (pk), `grupo`, `descripcion`, `orden`, `sistema` |
| `id_matriz` | `irol` + `clave` (pk), `permitido` — la matriz editable |
| `id_asignaciones` | `iusuario` + `iempresa` + `irol` (pk), `fhcre`, `fhasigno` |

- `irol`: la clave si el rol es global (`root`), `empresa:clave` si es de una empresa (`acme:supervisor`).
- `iempresa` null = rol GLOBAL: aplica en cualquier empresa. La empresa global se escribe `*` (tambien valen "" y "todas").
- `nivel` ordena y desempata (badge, rol principal); **no concede permisos**.
- `sistema: true` = rol o accion de fabrica: no se borra, pero **su matriz se edita**.

## La semilla

**DER no trae ni un rol ni una accion quemados**: el catalogo de permisos es DATO de la app. Lo siembra el
CONSUMIDOR, y `seed()` inserta **solo lo que falta** (si el rol o la accion ya existe, no se toca: el dueno manda).
Para anadir sin desplegar: `PUT @plural/acciones` (accion nueva) o `PUT @rol/matriz` (celdas).

- `cfg.acciones`: el catalogo de acciones que declara la app (`{ clave, grupo, descripcion }`).
- `cfg.roles`: los roles que declara la app (`{ clave, nombre, descripcion, etiqueta, nivel, grupo, permisos }`, donde
  `permisos` es `"*"` —el comodin— o la lista de acciones permitidas).
- `cfg.accionesExtra`: acciones propias de la app que se suman al catalogo (las de un plugin, por ejemplo).
- `cfg.asignaciones`: a quien se le asigna que rol al sembrar.

El catalogo de la base (`muestralo-api`) son **8 roles** (`root`, `gerente`, `admin`, `auditor`, `agente`, `wrkr`,
`lector`, `cliente`) y **55 acciones**; cada app declara los suyos encima. En DER no vive ninguno: vive en la app.

## Rutas

> Las rutas de este plugin se declaran en el JSON con el token del espacio de nombres (`@plural/…`), que el motor expande
> dentro del plugin: `@plural/mios` = `permisos/mios` (`@rol` = `permisos/roles/{irol}`). **La URL servida no cambia**;
> sólo se compacta el prefijo repetido.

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

## Verbos (server)

| Verbo | Que hace |
|---|---|
| `puede(usuario, empresa, clave)` | decision (true/false) |
| `exigir(usuario, empresa, clave)` | lanza 403 si no puede |
| `permisosDe(usuario, empresa)` | mapa accion -> permitido |
| `rolesDe(usuario, empresa)` | los roles vigentes del usuario en esa empresa |
| `misPermisos(usuario, empresa)` | rol principal, roles y mapa completo |
| `catalogo()` | el catalogo de acciones |
| `roles(empresa)` | los roles visibles en esa empresa |
| `matriz(irol)` | la matriz del rol contra el catalogo |
| `crearRol` / `editarRol` / `borrarRol` / `ponerMatriz` / `crearAccion` | administracion (exigen actor y nivel) |
| `rolesUsuario` / `asignarRoles` / `quitarRol` / `ponerRoles` | asignacion de roles a usuarios |
| `exigirPermiso(ctx, clave)` / `tienePermiso(ctx, clave)` | en un handler: leen la sesion y la empresa activa |

## La puerta del registro

Este plugin tambien es la puerta de permisos del router (`security.permissions`):

- La **accion** de la ruta es su id estable (`GET:/permisos/roles`, `DELETE:/producto/{iproducto}`).
- `cfg.aliases` la traduce a una clave del catalogo (`{ "DELETE:/producto/{iproducto}": "productos.borrar" }`).
- Si la clave **no esta en el catalogo**, se permite (o se **niega** si `cfg.denyByDefault`): la puerta solo empieza a
  negar cuando el consumidor lo configura.
- `cfg.admins` + `cfg.rolAdmin` (la app lo declara; DER no presume ningun nombre de rol): los usuarios que reciben ese
  rol al sembrar (la semilla NO pisa lo que el dueno ya haya cambiado).

## Migracion (del plugin `permissions` viejo)

Al sembrar, los datos del plugin antiguo se copian al esquema nuevo (`permisos_roles` → `id_roles`,
`permisos_acciones` → `id_matriz`, `permisos_rolesusuario` → `id_asignaciones`) y las tablas viejas se borran. Las
tablas `rbac_*` se renombran (idempotente) a `id_*`. Los ids de ruta viejos (`GET /permisos` para el perfil y
`PUT /permisos` para la carga) ya no existen: ahora son `GET @plural/mios` y `GET/PUT @plural/acciones` +
`PUT @rol/matriz`.

## Reglas

- El permiso se resuelve por **ACCION**: para cada rol vigente del usuario, la celda explicita gana sobre el comodin
  `*` del mismo rol; los roles se **suman** (union: el permiso de cualquiera vale).
- La empresa sale de `services.contexto` (el que la resuelve y valida) o, si no hay, de la cabecera `x-empresa`.
- Un rol global solo lo edita quien tenga comodin; nadie asigna ni edita un rol de nivel igual o superior al suyo.
- Los roles de una empresa **no aplican** en otra (salvo los globales).
- Alias de compatibilidad: si el usuario no tiene filas en `id_asignaciones`, el servidor puede derivar su rol
  del servicio `rolesDerivados` (en el CRM, `crm_miembros.rol`).

## Configuracion

```ts
createServer(permisosServer, {
  db,
  cfg: { cabeceraEmpresa: "x-empresa", empresaGlobal: "*", accionesExtra: [{ clave: "miapp.facturar", grupo: "miapp" }], asignaciones: [{ iusuario: "u1", iempresa: "acme", roles: ["propietario"] }] },
  services: { contexto },
});
```

## Errores comunes

- Cambiar la semilla no cambia nada: la semilla es de arranque. Edita la **matriz** (`PUT .../matriz`) o la fila.
- `403` en una ruta: al usuario le falta la accion en la **empresa activa**; revisa `x-empresa` y la asignacion.
- Asignar un rol de otra empresa da 403: los roles de empresa no se comparten.
- Poner en la matriz una accion que no esta en el catalogo da 400: primero `PUT @plural/acciones`.
