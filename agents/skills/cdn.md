---
title: "Skill: cdn (compartir carpetas por HTTP)"
tags: [der, skills]
aliases: [cdn]
---

# Skill: cdn (compartir carpetas por HTTP)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/230-CDN.md`

## Qué es

Un plugin transversal para que un server **comparta carpetas por HTTP** sin hacer público su repo: los bytes los pone
el consumidor (`services.almacen`), el plugin sólo decide el **prefijo** con el que se sirven, valida la ruta y
responde con su tipo MIME, su ETag y su caché.

Pensado para que otras apps importen dinámicamente módulos por URL con Deno (controladores de cliente, plugins de
reuso) contra APIs privadas.

## Montar

```ts
const cdn = createServer(cdnServer, {
  db,
  cfg: { carpetas: [{ ruta: "dist/cdn/iswc-diagrams" }, { ruta: "dist/cdn/mi-app" }] },
  services: { almacen: miAlmacen, prefijo: (c) => c.ruta.split("/").slice(-1)[0] ?? "cdn" },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [cdn] });
await router.seed();
```

Cliente (otra app, con el SHA fijo):

```ts
const cdn = createClient(cdnPlugin, { baseUrl: "https://api.miapp.com/api" });
await cdn.importar("iswc-diagrams", "index.ts");   // import() por URL
const url = cdn.url("iswc-diagrams", "index.ts");  // la URL pública
```

## Reglas

- El **prefijo** sale de la regla del consumidor (`services.prefijo`); por defecto es la unión de las DOS últimas
  carpetas (`dist/cdn/iswc-diagrams` → `cdn-iswc-diagrams`). Una carpeta puede fijar el suyo (`carpeta.prefijo`).
- Si **dos carpetas dan el mismo prefijo**, el registro falla: es un error de configuración (dos carpetas en la misma
  ruta pública), no algo que se resuelva en runtime.
- La ruta relativa se valida ANTES de leer: no puede ser absoluta, no puede llevar `..` y no puede salir de la carpeta
  (**path traversal**). Un directorio no se lista (no hay índice): lo que no es un archivo es un 404.
- Cada respuesta lleva su **ETag** (sha-256 del contenido) y `cache-control`; con `If-None-Match` se contesta **304**.
- `cfg.token` (opcional) exige el token en la query (`?token=`): el CDN puede ser privado.
- El plugin **no toca el disco**: los bytes salen de `services.almacen.leer(ruta)`.

## Estructura

- `index.ts`: el JSON transversal (la ruta de lectura del archivo) y el alias `cdnPlugin`.
- `schemas.ts`: los tipos, los Zod y las constantes (`TIPOS_MIME`, `MIME_GENERICO`, `CONTENT_TYPE_JSON`,
  `TTL_CDN_DEFECTO`).
- `fns/`: el catálogo de funciones — `fns/logica.ts` (el prefijo, la ruta segura y el ETag), `fns/servidor.ts` (la
  configuración, los servicios y la respuesta del archivo) y `fns/cliente.ts` (la URL pública y la importación por URL).
- `server.ts`: sólo el cableado (el handler de la ruta y el `setup`) y el MCP del plugin.

## Rutas

| Ruta | Qué hace |
|---|---|
| `GET cdn/{prefijo}/{*ruta}` | sirve el archivo (con su MIME, su ETag y su caché) |

## Errores comunes

- 404 con el prefijo bien escrito: la carpeta no está en `cfg.carpetas` (o el prefijo no es el que creías).
- 400 en la ruta: intentaste salir de la carpeta (`..`) o la ruta está vacía.
- 503: el plugin se montó sin `services.almacen`.
- 304 en vez de 200: el navegador ya tenía el archivo (envió `If-None-Match`).
