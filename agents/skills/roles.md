---
title: "Skill: roles (globales y por app)"
tags: [der, skills]
aliases: [roles]
---

# Skill: roles — roles GLOBALES y POR APP

[[transversales/der/agents/skills/README|← temario]] · código: `src/03-plugins/02-identity/id-roles/` · relacionadas: [[vistas|vistas.md]], [[identity|identity.md]], [[transversales/der/agents/skills/permisos|permisos.md]]

## Dos sistemas separados

| Sistema | Tabla | Ejemplo | Quién define el nombre |
|---|---|---|---|
| Global (del usuario en todo el sistema) | `id_roles_globales (iusuario, rol, fhcre)` | `root` | la app (catálogo opcional en `cfg`) |
| Por app (usuario ↔ app ↔ rol) | `id_roles_app (iusuario, iapp, rol, fhcre)` | `admn_main` en la app 7, `usr_cli` en la 8 | la app |

DER **no quema** ningún nombre de rol. Es hermético: no depende de identidad ni de `id-permissions` (el RBAC por
empresa con matriz de acciones), que sigue igual. Usa `id-roles` para "¿quién entra a este panel/app?"; usa
`id-permissions` para "¿qué acciones puede hacer?".

## Helpers puros (cliente y servidor)

```ts
import { tieneRolGlobal, tieneRolEnApp, politicaPorRoles, rolesDeSesion } from "@Jeff-Aporta/DER/plugins/id-roles/client";

tieneRolGlobal(sesion, "root");
tieneRolEnApp(sesion, "7", "admn_main");     // admn_main en la 8 NO cuenta para la 7
const politica = politicaPorRoles({ globales: ["root"], app: ["admn_main"] });   // (sesion, app) => boolean
```

Leen `sesion.roles` (lo pone `conRoles`) o `sesion.claims.roles` (un JWT que ya los trae), validados con Zod
(`ZRolesUsuario`); mal formados o ausentes = sin roles.

## El plugin

```ts
import { rolesServer } from "@Jeff-Aporta/DER/plugins/id-roles";

const roles = createServer(rolesServer, {
  db,
  cfg: {
    catalogo: { globales: ["root"], app: ["admn_main", "usr_cli"] },               // opcional: fuera del catálogo falla
    semilla: { globales: [{ iusuario: "env:ROOT_INICIAL", rol: "root" }] },          // el root inicial viene de la config de la app
  },
  env,
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles, vistas] });
await router.seed();                                    // tablas + semilla (idempotente)

await roles["asignarEnApp"]("ana", "7", "admn_main");   // idempotente
await roles["quitarEnApp"]("ana", "7", "admn_main");
await roles["asignarGlobal"]("3107…", "root");
await roles["rolesDe"]("ana");                           // { globales: [], apps: { "7": ["admn_main"] } }
await roles["usuariosConRolEnApp"]("7", "admn_main");    // sólo los de ESA app
const sesion = await roles["conRoles"](ctx.session);     // la sesión con `roles`
```

- `GET roles/s/mios` (protegida): los roles del usuario de la sesión. Cliente: `createClient(rolesPlugin, …).misRoles()`.
- Con vistas: `services.enriquecer: (s) => roles["conRoles"](s)` y `politica: politicaPorRoles({...})`.
- No hay CRUD publicado de las tablas: la app decide quién asigna (con sus propias rutas y su política) y llama a las operaciones del plugin (las `action` y las variantes).
- Pruebas: `tests/plugins/02-identity/roles.test.ts`.

## Como proveedor de la capacidad `permisos`

`cfg.politicas` (acción → `{ globales?, app? }`) hace que id-roles ofrezca `permisos`: una ruta con `security: { action }` se decide por roles (global O en la app del ámbito que da la capacidad `contexto`, p. ej. `contextoDesdePeticion({ app: { query: "app" } })`). Ver `capacidades.md`.

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de
funciones: `index.ts` es la entrada y trae la lógica pura —quién tiene qué rol—; `catalog.ts` y `assignments.ts` son lo
que lee y escribe la base; nunca hay un fichero suelto junto a la carpeta) · `server.ts` (sólo cableado). El plugin **expone MCP**: sus entidades y sus procedimientos salen como
herramientas (la seguridad es la de su ruta). El consumidor lo apaga con `cfg.plugins: { "id-roles": false }`.
