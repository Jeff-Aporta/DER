---
title: Registrar una vista protegida en una API sobre DER
Estado: vigente
Autor: Jeff Aporta
tags: [runbook, vistas, roles, jwt]
aliases: [vista-protegida]
---

# Registrar una vista protegida en una API sobre DER

Para servir un panel ISWC (`GET /views/<nombre>`) que sólo ven ciertos usuarios. Referencia:
`docs/050-Plugins/260-Vistas-roles-y-JWT.md`; skills `agents/skills/vistas.md` y `agents/skills/roles.md`.

## 1. La plantilla (en el repo de vistas, no en DER)

1. Crea `views/<nombre>.template.html` con componentes ISWC y variables `{{nombre}}` (texto o atributos).
2. Commit y push; anota el SHA del commit (es el pin).
3. La URL: `https://cdn.jsdelivr.net/gh/<org>/<repo>@main/views/<nombre>.template.html` + `sha: "<sha40>"`.

## 2. Pinear DER en la API

Import map de la API con el SHA de DER que trae `sis-vistas`, `id-roles` y la renovación JWT:
`"@Jeff-Aporta/DER/": "https://raw.githubusercontent.com/Jeff-Aporta/DER/<sha>/"`.

## 3. Montar los plugins

```ts
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/server.ts";
import { politicaPorRoles, rolesServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/server.ts";
import { vistasServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/server.ts";

const auth = createServer(identityServer, { db, env, cfg: { secret: "env:JWT_SECRET", cookie: "der_sesion" } });   // 48 h por defecto
const roles = createServer(rolesServer, { db, env, cfg: {
  catalogo: { globales: ["root"], app: ["admn_main", "usr_cli"] },
  semilla: { globales: [{ iusuario: "env:ROOT_INICIAL", rol: "root" }] },                                       // el root inicial va en la config/env de la app
} });
const vistas = createServer(vistasServer, { db, cfg: { loginEndpoint: "/api/usuarios/login" }, services: {
  enriquecer: (s) => roles["conRoles"](s),
  vistas: [{
    nombre: "admin-agentes",
    template: { url: "https://cdn.jsdelivr.net/gh/<org>/iswc-views@main/views/admin-agentes.template.html", sha: "<sha40>" },
    acceso: "protegido",
    politica: politicaPorRoles({ globales: ["root"], app: ["admn_main"] }),
    vars: ({ app }) => ({ titulo: "Agentes", app_id: app ?? "", app_nombre: nombreDe(app), api_base: "/api" }),
  }],
} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles, vistas] });
await router.seed();
```

## 4. Asignar roles

Desde la lógica de la app (con su propia ruta y su propia política de quién asigna):
`await roles["asignarEnApp"](iusuario, iapp, "admn_main")`.

## 5. Probar

1. `GET /views/admin-agentes?app=7` sin sesión → 401 con la página de login (o 302 si hay `cfg.login`).
2. Login (`POST /api/usuarios/login`) → cookie `der_sesion` (48 h) → la vista responde 200 si es root o `admn_main` de la 7.
3. Un `admn_main` de otra app → 403.
4. Antes de 48 h, el front llama `POST /api/usuario/renovar` para extender la sesión sin volver a pedir login.

## Verificación

Pruebas de la API para los cuatro casos (401, 403, 200, renovación) y, en DER, `tests/plugins/sis-vistas/vistas.test.ts`,
`tests/plugins/02-identidad/roles.test.ts` y `tests/plugins/sis-vistas/jwt-sesion.test.ts` en verde.
