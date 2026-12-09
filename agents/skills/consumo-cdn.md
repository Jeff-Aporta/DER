---
title: "Skill: consumir DER por CDN con Deno"
tags: [der, skills]
aliases: [consumo-cdn]
---

# Skill: consumir DER por CDN con Deno

[[transversales/der/agents/skills/README|← temario]]

## Import map del consumidor

```json
{
  "imports": {
    "zod": "npm:zod@^4.6",
    "kysely": "npm:kysely@^0.28",
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha>/",
    "@Jeff-Aporta/wc-base/": "https://raw.githubusercontent.com/Jeff-Aporta/is-webcomponents/<sha-iswc>/src/vendor-distributions/shared/",
    "@Jeff-Aporta/wc-diagrams/": "https://raw.githubusercontent.com/Jeff-Aporta/is-webcomponents/<sha-iswc>/src/components/diagrams/schemas/"
  }
}
```

- `<sha>` = commit de DER (nunca `@main` en producción). `<sha-iswc>` = el que trae el `deno.json` de DER (`de72fa69…`); el `main` del kit no es importable por Deno.
- Una app solo cliente no mapea `kysely`. Una app server agrega su pool/driver (`pg`, `mysql2`, `tedious`+`tarn`, `better-sqlite3`, `sqlite3`) o nada si usa `node:sqlite`/PGlite.
- Solo Deno: DER no tiene `package.json` ni `node_modules`; `deno check` y `deno test` bastan.

## Qué entrada importar

| Quiero | Entrada |
|---|---|
| definir entidades/POJOs (front o back) | `@Jeff-Aporta/DER/index.ts` |
| client fetch + `createClient` | `@Jeff-Aporta/DER/src/02-controllers/client/index.ts` |
| server + un motor | `@Jeff-Aporta/DER/src/02-controllers/server/{sqlite,pg,pglite,mysql,mssql}.ts` (cada uno reexporta todo el server) |
| host Azure / Cloudflare | `@Jeff-Aporta/DER/src/02-controllers/server/hosts/{azure,cloudflare}.ts` |
| plugins (server) | `@Jeff-Aporta/DER/src/03-plugins/index.ts` |
| plugins (client) | `@Jeff-Aporta/DER/src/03-plugins/client.ts` |
| el contrato (`GET contratos`) | `@Jeff-Aporta/DER/src/02-controllers/contratos/index.ts` |
| un plugin suelto | `@Jeff-Aporta/DER/src/03-plugins/<dominio>-<plugin>/index.ts` (p. ej. `ops-tks/index.ts`, `dat-cuturl/index.ts`) |

## Ejemplo mínimo completo (Deno)

```ts
import { defineEntity, defineSchema } from "@Jeff-Aporta/DER/index.ts";
import { autoincrement, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { createRouter, createServer, ServerController, sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer, permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/index.ts";

const Producto = defineEntity({ schema: defineSchema({ columns: { id: { type: "int", pk, autoincrement }, nombre: { type: "string", nonNullable: true } } }), singular: "producto", plural: "productos", security: { public: ["list", "get"] } });
const db = sqliteDatabase("app.db");
const productos = new ServerController(Producto, { db });
const auth = createServer(identityServer, { db, cfg: { secret: "env:JWT_SECRET", admin: { usuario: "admin", password: "env:ADMIN_PASSWORD" } } });
const permisos = createServer(permisosServer, { db, cfg: { admins: ["admin"] } });
const router = createRouter([productos], { basePath: "/api", cors: true, plugins: [auth, permisos] });
await router.seed();
Deno.serve(router.fetch);
```

## Verificar que el consumo funciona

```bash
deno check main.ts     # resuelve todo por URL
deno run -A main.ts
```

Si falla con `Module not found …/schemas.js`, el pin de iswc apunta a un commit con imports `.js`: usa el SHA que trae DER.


## Los plugins por dominio

Cada plugin de `src/03-plugins/` lleva el prefijo de su dominio en la carpeta (y en el nombre de sus tablas): `id-`
(identidad y acceso), `com-` (comunicación), `pag-` (pagos), `ops-` (operación y soporte), `dat-` (datos), `sis-`
(sistema). Ver [[transversales/der/agents/skills/plugins|plugins.md]].

```ts
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";
```

## Compartir por endpoint: el patrón `/cdn/`

Un server que comparte **no** hace público su repo: expone sus carpetas por HTTP con el plugin `dat-cdn` y las otras
apps las importan dinámicamente por URL con Deno.

```ts
// el server que comparte
const cdn = createServer(cdnServer, {
  db,
  cfg: { carpetas: [{ ruta: "dist/cdn/mi-app" }] },
  services: { almacen: miAlmacen },
});
await router.seed();
// GET /api/cdn/mi-app/index.ts

// la app que consume (con su SHA fijo)
const cdn = createClient(cdnPlugin, { baseUrl: "https://api.otro.com/api" });
await cdn.importar("mi-app", "index.ts");
```

Con el gateway único del VPS delante, la ruta pública es `/<appid>/cdn/<prefijo>/<ruta>`.

Ver [[transversales/der/agents/skills/cdn|cdn.md]].

## Subir de SHA

El SHA es fijo: subir es una **decisión**, no un efecto secundario. Antes de cambiar el import map, lee
`docs/050-Plugins/pines.md` (que consumidor usa qué y qué refactor necesita) y `docs/010-General/030-Migracion-definiciones.md`
(qué cambió y cómo se migra la base: los nombres de tabla se renombran solos al sembrar).
