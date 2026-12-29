---
title: Registrar una vista protegida en una API sobre DER
Estado: vigente
Autor: Jeff Aporta
tags: [runbook, vistas, roles, jwt]
aliases: [vista-protegida]
---

# Registrar una vista protegida en una API sobre DER

Para servir un panel ISWC (`GET /views/<nombre>`) que sólo ven ciertos usuarios. Referencia:
`docs/050-Plugins/sis-vistas.md`; skills `agents/skills/vistas.md` y `agents/skills/roles.md`.

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |
| `<BAUL>/transversales/<repo de la API>` | `/root/work/transversales/<repo de la API>` |

Los pasos 1 a 5 se corren en la carpeta de la API (la plantilla, en su repo de vistas); el 6, en la de DER.

## Pasos

1. Ejecuta: crea `views/<nombre>.template.html` en el repo de vistas, con componentes ISWC y variables `{{nombre}}` (texto o atributos), confírmala y súbela
   - Verifica: `git rev-parse origin/main` da el SHA de 40 caracteres que lleva la plantilla: es el pin.
   - Si falla: si el push se rechaza, une la rama remota y repite; nunca lo fuerces.
2. Ejecuta: en el import map de la API pon `"@Jeff-Aporta/DER/": "https://raw.githubusercontent.com/Jeff-Aporta/DER/<sha40>/"`, con un SHA que traiga `sis-vistas` e `id-roles`
   - Verifica: `deno check` de la entrada de la API sale con código 0.
   - Si falla: si un import no resuelve, ese SHA no trae el plugin: usa el de `main`.
3. Ejecuta: monta `identityServer`, `rolesServer` y `vistasServer` como en «El montaje»
   - Verifica: la API arranca y `GET /views/<nombre>` ya no da 404.
   - Si falla: comprueba que los tres van en `plugins` de `createRouter`; si da 403 antes de llegar, falta la ruta en la lista blanca de la API.
4. Ejecuta: asigna el rol desde la lógica de la app: `await roles["asignarEnApp"](iusuario, iapp, "<rol>")`
   - Verifica: la vista responde 200 con ese usuario en esa app.
   - Si falla: el rol no está en `catalogo.app`: añádelo a la configuración.
5. Ejecuta: escribe en la API las cuatro pruebas de acceso: sin sesión, 401 (o 302 si hay `cfg.login`); con el rol, 200; con el rol de otra app, 403; y `POST /api/usuario/renovar` alarga la sesión
   - Verifica: las cuatro en verde.
   - Si falla: PARA si una vista protegida responde 200 sin sesión: es un fallo de seguridad, repórtalo.
6. Ejecuta: en DER, `deno test -A tests/plugins/sis-vistas/vistas.test.ts tests/plugins/02-identidad/roles.test.ts tests/plugins/sis-vistas/jwt-sesion.test.ts`
   - Verifica: `0 failed`.
   - Si falla: el fallo es de DER, no de la API: repórtalo con la salida.

## El montaje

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
    nombre: "<nombre>",
    template: { url: "https://cdn.jsdelivr.net/gh/<org>/iswc-views@main/views/<nombre>.template.html", sha: "<sha40>" },
    acceso: "protegido",
    politica: politicaPorRoles({ globales: ["root"], app: ["admn_main"] }),
    vars: ({ app }) => ({ titulo: "<título>", app_id: app ?? "", app_nombre: nombreDe(app), api_base: "/api" }),
  }],
} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles, vistas] });
await router.seed();
```

## Informe

```
RUNBOOK: vista-protegida
NODO: <PC|VPS>
PASOS: <n ok>/6
RESULTADO: <OK|FALLO>
DETALLE: <vista> · <401|302> · <200> · <403> · <renovación>
```
