## Qué resuelve

Comparte carpetas por HTTP sin publicar el repositorio: tú decides qué se sirve y desde dónde.

Plugin transversal (`src/03-plugins/04-datos/dat-cdn/`) para que un server **comparta carpetas por HTTP** sin hacer público su
repo: los bytes los pone el consumidor (`services.almacen`), el plugin decide el **prefijo** con el que se sirven,
valida la ruta y responde con su tipo MIME, su ETag y su caché.

Pensado para que otras apps **importen dinámicamente módulos por URL** con Deno (controladores de cliente, plugins de
reuso) contra APIs privadas.

## Cuándo usarlo

- Un servidor debe compartir carpetas por HTTP sin publicar su repositorio.
- Otras apps van a importar módulos por URL contra tu API privada.

## Configuración

| Campo | Qué es |
|---|---|
| `carpetas[]` | las carpetas a exponer: `{ ruta, prefijo?, nombre? }` (`ruta` es la ruta en el disco del consumidor) |
| `ttlSeg` | el `max-age` del `cache-control` (por defecto 3600) |
| `basePublica` | la URL pública base (informativa) |
| `token` | si está, las peticiones lo exigen (`?token=`) |

## Permisos y seguridad

## Rutas

## Ejemplos

### Consumo (otra app)

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { cdnPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

const cdn = createClient(cdnPlugin, { baseUrl: "https://api.miapp.com/api" });
const mod = await cdn.importar("iswc-diagrams", "index.ts");   // import() por URL
const url = cdn.url("iswc-diagrams", "index.ts");               // la URL pública
```

## Detalle y reglas

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cdnServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/index.ts";

const cdn = createServer(cdnServer, {
  db,
  cfg: { carpetas: [{ ruta: "dist/cdn/iswc-diagrams" }, { ruta: "dist/cdn/mi-app" }] },
  services: { almacen: miAlmacen },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [cdn] });
await router.seed();
```

### Servicios

| Servicio | Para qué |
|---|---|
| `almacen` | `leer(ruta)` → los bytes (`{ bytes, mime? }`) o `null` si no está. El plugin **no toca el disco** |
| `prefijo` | `(carpeta) => string`: la regla del prefijo. Por defecto, la unión de las DOS últimas carpetas |

### Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/cdn/{prefijo}/{*ruta}` | sirve el archivo (con su MIME, su ETag y su caché) |

La ruta del plugin es `cdn/<prefijo>/<ruta>`; en el JSON transversal se escribe con el comodín del espacio de nombres
(`path: "@plural/{prefijo}/{*ruta}"`): un comodín NO cambia la URL servida, sólo la compacta, y **todos son opcionales**.
La gramática completa está en [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

Con el `basePath` del router (`/api`) queda `/api/cdn/<prefijo>/<ruta>`, y
con el **gateway único del VPS** (`/<appid>/<resto>`) se sirve en `/<appid>/api/cdn/<prefijo>/<ruta>` (o
`/<appid>/cdn/<prefijo>/<ruta>` si la app sirve su API sin prefijo).

### Reglas

- El **prefijo** sale de la regla del consumidor; por defecto es la unión de las dos últimas carpetas
  (`dist/cdn/iswc-diagrams` → `cdn-iswc-diagrams`). Una carpeta puede fijar el suyo (`carpeta.prefijo`).
- Si **dos carpetas dan el mismo prefijo**, el registro falla: es un error de configuración.
- La ruta relativa se valida ANTES de leer: no puede ser absoluta, no puede llevar `..` y no puede salir de la carpeta
  (**path traversal**). Un directorio no se lista (no hay índice): lo que no es un archivo es un 404.
- Cada respuesta lleva su **ETag** (sha-256 del contenido) y `cache-control`; con `If-None-Match` se contesta **304**.
- `x-content-type-options: nosniff` siempre.

### Pruebas

`tests/plugins/04-datos/cdn-url.test.ts`: el prefijo por defecto y por callback, la colisión de prefijos, el path traversal, el
ETag (304) y la validación de la ruta.

### Frontera con la app

El plugin no sabe **qué** hay en la carpeta (una app, una biblioteca, un diagrama): sólo cómo servirla. Las carpetas que
sirve, sus nombres y su política de caché son de la app.
