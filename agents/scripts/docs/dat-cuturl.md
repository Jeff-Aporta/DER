## Qué resuelve

Enlaces cortos con un código público, por ejemplo para los links de pago.

Plugin transversal (`src/03-plugins/04-datos/dat-cuturl/`): una tabla de enlaces cortos con un **id en base 36** y su
destino. Sirve para los links de pago (y de lo que la app quiera): el enlace público es `sitio.com/x/<id>` y el servidor
lo **redirige** (302).

Es TRANSVERSAL: no sabe de pagos ni de catálogos. El `tipo` (`pago`, `login`…) y el `origin` + `idorigin` los pone
la app; el plugin sólo acorta, redirige, **anula** y (si lo pides) **gasta** el enlace al abrirlo.

## Cuándo usarlo

- Necesitas enlaces cortos con un código público (por ejemplo, los links de pago).
- Quieres anular un enlace o que se gaste al abrirlo (un solo uso).

## Configuración

| Campo | Qué es |
|---|---|
| `basePublica` | la URL con la que se arman los enlaces (`basePublica/x/<id>`) |

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

const urls = createServer(cuturlServer, {
  db,
  cfg: { basePublica: "https://miapp.com" },
  services: { contexto },          // resuelve la empresa activa (opcional)
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [urls] });
await router.seed();
```

### La tabla

| Tabla | Columnas |
|---|---|
| `dat_urls` | `idurl` (pk, **base 36**: la pone el motor), `destino`, `tipo`, `iempresa`, `origin`, `idorigin`, `estado` (`activo`/`anulado`/`usado`), `expira`, `visitas`, `unSoloUso`, `fhcre`, `fhmod` |

### Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/x/{id}` (en el ORIGEN) | el **GATEWAY**: 302 al destino, sin cuerpo (404 si el id no existe; 410 si el enlace ya no sirve) |
| POST | `/url` | crea un enlace corto (destino, tipo, origin/idorigin, expiración, un solo uso) |
| GET | `/url/{id}` | **consulta** el destino (o su estado) en JSON, sin redirigir |
| POST | `/url/{id}/anular` | mata el enlace |
| POST | `/urls/anular` | anula todos los de un `origin`+`idorigin` menos el que se conserva |
| GET | `/urls?origin=&idorigin=&iempresa=&tipo=` | los enlaces del consumidor |

En el JSON transversal estas rutas se escriben con los **comodines** de la gramática (`@ # $ %`): `alias: { url: "url/{id}" }`
(`%url`), `path: "$listar/anular"` (`$listar` → `urls`), `rootPaths: { gateway: { path: "x/{id}" } }` y el espacio de
nombres del plugin (`@name`, `@singular`, `@plural`).
Un comodín NO cambia la URL servida: sólo la compacta, y **todos son opcionales** (un `path` literal y extenso sigue
valiendo). La gramática completa está en [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

### El GATEWAY (`GET /x/<id>`)

Es el camino PRINCIPAL: el enlace corto lleva al destino **de inmediato**.

- **302** con la cabecera `Location` y **sin cuerpo** (tampoco JSON): un navegador, un `<a>`, un QR o un `fetch`
  (`redirect: "follow"`) llegan directo a lo que apunta el enlace (un sitio, un video, un archivo: lo que sea).
- **302** y no 301: los destinos pueden cambiar y el 301 se cachea para siempre.
- **404** si el id no existe o no es válido; **410** (texto plano) si el enlace está anulado, usado o vencido.
- El prefijo `/x/` es el prefijo COMODÍN de acortamiento (una letra: corto a propósito) y está **RESERVADO** a este
  plugin: si otro plugin (o la app) declara una ruta de raíz que empieza por `/x/`, el motor **aborta al montar el
  router** (nadie más lo pisa).
- **Sin redirecciones abiertas**: sólo redirige al destino **REGISTRADO** (el de la fila) y sólo si es `http(s)`
  (nunca `javascript:`, `data:` ni `file:`). Un parámetro del request no cambia el destino.

### Reglas

- El **id** es el autoincremental del motor en **base 36** (`1`, `2`… `z`, `10`…): es también el código público
  (no hay columna `codigo`). El código en base 62 quedó **eliminado** (8-dic-2026).
- Los ids se **normalizan**: espacios fuera y MAYÚSCULAS dentro (`/x/1A` → el enlace `1a`).
- Los **códigos legados** (base 62, con relleno: `00000A`) siguen redirigiendo: la tabla de equivalencias los traduce
  a su id en base 36 (`00000A` → `10`). Los enlaces viejos con `#` NO: ahora el enlace es `/x/<id>`.
- Cada visita suma el contador (`visitas`).
- Un enlace de **un solo uso** (`unSoloUso: true`) se **consume al abrirlo** por el GATEWAY: la segunda vez contesta
  410 `usado`. Consultarlo por JSON (`GET url/{id}`) **no** lo consume.
- Un enlace **caduca** con `expira` (fecha) o con `ttlMinutos` (minutos desde ahora); el alta devuelve cuándo caduca.
- El destino tiene que ser una URL `http(s)`: si no, 400.
- El aislamiento es por empresa (del `services.contexto` del consumidor o de la cabecera `x-empresa`): sin ella, no se
  filtra.

### Anular (el caso de los pagos)

Al generar el link de un pago se **anulan los anteriores del mismo pago** (menos el vigente): así nadie paga dos veces
con un link viejo.

```ts
await urls.anularVarios({ origin: "pago", idorigin: "p1", conservar: idVigente });
```

Un link anulado responde **410** con su estado: la app que lo abre puede avisar («este link ya no sirve») en vez de
redirigir a un pago que ya se hizo.

### Un enlace de un solo uso (el caso del acceso por WhatsApp)

Un enlace que se usa una vez (un acceso, un login) se crea con `unSoloUso: true` y, si hace falta, con `ttlMinutos`:

```ts
const { id, url, expira } = await urls.crear({
  destino: "https://miapp.com/entrar?token=...",
  tipo: "login",
  unSoloUso: true,
  ttlMinutos: 15,
});
// url === "https://miapp.com/x/7" · expira === (dentro de 15 minutos)
```

Al abrirlo, redirige y lo **gasta**: la segunda vez contesta **410**. Preguntar el destino (`GET url/{id}`) no lo
gasta, así el front puede preguntar el destino antes de redirigir.

### Pruebas

`tests/plugins/04-datos/cuturl-gateway.test.ts`: el alta (id en base 36 y URL del GATEWAY), el 302 sin cuerpo, el `fetch` que
sigue la redirección hasta el destino, el 404 (id inexistente o inválido), la normalización (mayúsculas), los códigos
legados, el enlace de un solo uso, el 410 (vencido y anulado), el contador de visitas, la consulta en JSON, la ausencia
de redirección abierta, el rechazo de los destinos que no son `http(s)`, el prefijo `/x/` reservado y la anulación
(individual y en bloque), la caducidad con TTL y el aislamiento por empresa.

### El renombrado (7-dic-2026)

El plugin se llamaba `dat-url` (alias `urlPlugin`/`urlServer`, carpeta `dat-url/`). Ahora es **`dat-cuturl`**
(alias `cuturlPlugin`/`cuturlServer`, carpeta `dat-cuturl/`). Las **rutas no cambian**
(`/url`, `/urls`): lo que cambia es el nombre del import y de la carpeta. La tabla sigue siendo `dat_urls`.

### El cambio del 8-dic-2026 (el GATEWAY)

Antes el enlace público era `sitio.com#u-<tipo>-<codigo>` (con `#` y el **código** en base 62) y `GET url/{codigo}`
redirigía. Ahora:

- El **id** es el autoincremental en **base 36** (la pk `b36`) y el **GATEWAY** `GET /x/<id>` redirige (302, sin cuerpo).
- `GET url/{id}` queda como la **consulta** en JSON (para quien necesita el destino sin ir).
- Los códigos en base 62 que hubieran salido publicados siguen redirigiendo (tabla de equivalencias).

### Frontera con la app

El plugin no sabe **qué** es un enlace: sus tipos (`pago`, `login`…), su expiración y sus textos son de la app. Lo
que sí es de DER: el id, el GATEWAY, la consulta, la anulación, el consumo de un solo uso y el aislamiento.
