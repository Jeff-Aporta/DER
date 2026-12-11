---
title: "Skill: plugins JSON (createClient / createServer, paths, puertas)"
tags: [der, skills]
aliases: [plugins]
---

# Skill: plugins JSON (createClient / createServer, paths, puertas)

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/010-Seguridad.md` · entidades concretas: [[identity|identity.md]], [[transversales/der/agents/skills/permisos|permisos.md]]

## Anatomía

```
plugin/
  schemas.ts   tipos (uno por línea), Zod y TODAS las constantes
  fns.ts       el catálogo de funciones (la lógica); o fns/ si crece, SIN barrel index.ts
  index.ts     el JSON TRANSVERSAL (PluginDef): entities + irregularPaths, y los alias
  server.ts    Obj.insert(transversal, { particularidades del server }) — SOLO cableado
  client.ts    el cliente (si el plugin lo tiene)
```

`server.ts` e `index.ts` son SÓLO cableado: ninguna función con lógica y ninguna `const` de valor (sólo el
`PluginDef`/`ServerPluginDef`, los imports, los re-exports y los handlers que llaman al catálogo de funciones).

```ts
export const miPlugin: PluginDef = {
  name: "mi",
  entities: {
    cosas: {
      singular: "cosa", plural: "cosas", schema: { columns: { ... } },
      exposed,                 // ¿se publica por API?           (explícito; bandera)
      administrable,           // ¿admite escrituras por CRUD?   (explícito; false = solo lectura)
      security,
      paths: {                  // irregulares DE LA ENTIDAD
        activar:  { method: "POST", path: "activar", prefix: "singular", pks, security: "protected" },   // cosa/{id}/activar
        resumen:  { method: "GET",  path: "resumen" },                                                            // cosas/resumen (prefix plural por defecto)
      },
    },
  },
  irregularPaths: {           // los que NO pertenecen a ninguna entidad
    // una ruta puede declarar su ALIAS (detrás de su path): las demás la usan como "@campana/…"
    campana: { method: "GET", path: "mi/campana", alias: "campana" },
    contador: { method: "GET", path: "@campana/contador" },                    // -> mi/campana/contador
    salud: { method: "GET", path: "mi/salud", ops: { salud(this: ClientPlugin) { return this.call("salud"); } } },
  },
};
export const miPluginServer: ServerPluginDef = Obj.insert(miPlugin, {
  cfg: ZMiConfig,
  entities: { cosas: { hidden: ["secreto"], paths: { activar: { async handler(this: ServerPlugin, { pks }, ctx) { ... } }, resumen: { handler() { ... } } } } },
  irregularPaths: { campana: { handler() { ... } }, contador: { handler() { ... } }, salud: { handler() { return { ok: true }; } } },
  security: { permissions(this: ServerPlugin, info, action, entity, { method }) { ... } },
  async seed(this: ServerPlugin) { ... },
});
```

- `ops` de un path son funciones con `this` = el plugin armado; quedan como métodos (`auth.login(...)`). Pueden ser de cliente (en `index.ts`) o de server (en `server.ts`).
- **MCP**: todo plugin lo expone (activo por defecto): la definición vive en su `server.ts` (`ServerPluginDef.mcp`, con
  la constante `MCP_<PLUGIN>` en su `schemas.ts`), mínima pero personalizada por plugin; el consumidor lo apaga con
  `mcp: false` en `cfg.plugins`. Ver skill `mcp.md`.
- Lo transversal de la entidad va a la `Entity`; lo demás (`hidden`, `actions`, `expose`, `sse`, handlers) a la config del `ServerController`.
- **Las banderas** (`exposed`, `administrable`, `security`, `pks`, `pk`, `unique`, `autoincrement`, `virtual`, `listar`, `nonNullable`, `cors`, `exposeErrors`, `mayus`, `sse`) son constantes `true` (y `autoIndexes`, `itemHooksOnLists`, constantes `false` que apagan su defecto) de
  `src/00-common/banderas.ts`, importadas por su nombre y usadas con la propiedad abreviada (`{ type: "string", pk, listar }`).
- **El listado lo marca cada columna** con `listar` (no hay `listColumns`): el orden es el de declaración de las columnas
  marcadas; con `orden` (posición en la lista, desde 1) una columna se mueve de sitio. Sin ninguna columna marcada se
  listan todas las persistidas.
- **La tabla lleva el prefijo de su dominio**: `id_roles`, `com_mensajes`, `pag_intentos`, `ops_tks`, `dat_archivos`,
  `sis_apps`. La carpeta del plugin también (`id-permisos`, `com-mensajes`…): al ordenar la base, cada dominio cae junto.
- **La tabla se infiere del plural** (`cosas` → `cosas`; `canal/mensajes` → `canal_mensajes`): se escribe `table:`
  cuando el nombre de la tabla NO es el del plural (que es el caso normal: el prefijo de dominio).
- **El CRUD lo da el core**: crear, leer, listar, actualizar y borrar salen de la entidad (rutas singular/plural
  inferidas). Un plugin **no** vuelve a escribir esas acciones: lo que sobra del CRUD se resuelve con ganchos
  `pre*`/`post*` (y `actions`) del controller, y lo que es procedimiento de dominio va en un `path` propio
  (`publicar`, `calificar`, `resumen`…). Ejemplo: el `tks` no repite el alta — el `POST tk` del core ya pone los
  defaults con su `prePost`.



## Las rutas: alias `@` y espacio de nombres

El `PluginDef` declara su **espacio de nombres** (`singular` y `plural` de raíz) y sus **alias** de ruta. Las rutas se
escriben con TOKENS `@…` que se resuelven **dentro del plugin** (herméticos: un plugin nunca ve los alias de otro).

```ts
export const ragPlugin: PluginDef = {
  name: "rag",
  singular: "rag",          // el espacio de nombres del plugin
  plural: "rag",
  // @documento -> rag/documento (el documento, en singular)
  alias: { documento: "@singular/documento" },
  entities: {
    documentos: {
      name: "@name.documento",     // -> "rag.documento"
      singular: "@singular/documento",
      plural: "@plural/documentos",
      ...
    },
  },
  irregularPaths: {
    indexar: { method: "POST", path: "@documento" },   // -> "rag/documento"
  },
};
```

- **Tokens reservados**: `@name` (el nombre del plugin), `@singular` y `@plural` (su espacio de nombres).
- **Alias con nombre**: `@<clave>`, el que declare el plugin en `alias` (su valor puede traer tokens: `"@plural/roles/{irol}"`).
  Cada alias lleva **encima un comentario con la ruta ya resuelta** (`// @rol -> permisos/roles/{irol}`).
- **Las rutas son palabras**: el singular y el plural NO llevan `_` ni `-` (`permisos/rol`, no `permisos_rol`).
- **La unicidad es del repo**: el singular y el plural son ÚNICOS entre plugins; al registrar uno que repite el de otro,
  el registro **aborta** (el error nombra a los dos plugins y a la ruta). Lo vigilan los detectores `unicidad-nombres` y
  `snake-kebab` (tools/auditar-der/) y la prueba `tests/plugins/alias.test.ts`.
- **EL ESTÁNDAR**: toda ruta de plugin cuyo prefijo se repite se escribe en la **forma compacta** — el token del espacio de
  nombres (`@plural/…`, `@singular/…`) o el alias que declara la ruta que abre el prefijo (`@avisos/…`, `@rol/…`, `@tk/…`).
  **La URL servida no cambia**: `@plural/mios` se sigue sirviendo en `permisos/mios`.

### El alias de ruta (`alias:` detrás del `path`)

Una ruta puede declarar **su alias**, detrás de su `path`. Las demás rutas del **MISMO** plugin escriben su path como
`@<alias>/…` y el motor lo expande al `path` de la ruta que lo declara:

```ts
export const notificacionesPlugin: PluginDef = {
  name: "notificaciones",
  singular: "notificacion",
  plural: "notificaciones",
  irregularPaths: {
    avisos:  { method: "GET",  path: "notificaciones/avisos", alias: "avisos" },   // declara el alias
    contador:{ method: "GET",  path: "@avisos/contador" },                        // -> notificaciones/avisos/contador
    resumen: { method: "GET",  path: "@avisos/resumen" },                         // -> notificaciones/avisos/resumen
  },
};
```

- **No cambia la URL servida**: sólo compacta el prefijo repetido (`notificaciones/avisos/contador` sigue siendo ésa).
- **Es HERMÉTICO**: el alias sólo vale dentro de su plugin; el de otro plugin no existe (y el motor lo dice).
- **El motor ABORTA al cargar** si un alias se **repite** en el plugin (el error dice dónde está cada `alias:`), si un
  `@x/` **no existe** o si hay un **ciclo** de alias (`@a` → `@b` → `@a`).
- **Es opcional**: un path literal y extenso sigue siendo válido; el alias es para escribirlo compacto.
- Cuando el prefijo repetido es el del **espacio de nombres** del plugin, se usa `@plural/…` (o `@singular/…`); cuando es
  un grupo de rutas propio (la campana, los roles…), se declara un **alias de ruta**.
- Lo avisa el detector `alias-rutas` (`tools/auditar-der/`): los prefijos repetidos que no usan alias y los alias
  declarados y sin usar. Lo comprueba `tests/plugins/alias-rutas.test.ts` (expansión, hermeticidad y los tres fallos).

### El estándar: las rutas de cada plugin, en forma compacta

Los plugins repiten su prefijo, así que sus rutas se declaran (y se documentan) en la forma **compacta**: el token del
espacio de nombres (`@plural/…`) o el alias del plugin (`@avisos/…`, `@rol/…`, `@tk/…`, `@codigo/…`). El motor lo expande
**dentro del plugin**; **la URL servida no cambia** (la URL real se dice una vez, aquí).

| Plugin | Forma compacta (así se escribe) | URL servida (la misma) |
|---|---|---|
| `id-permisos` | `@plural/mios`, `@plural/puede`, `@plural/roles`, `@plural/acciones`, `@plural/usuarios/{iusuario}/roles` | `permisos/mios`, `permisos/puede`, `permisos/roles`, `permisos/acciones`, `permisos/usuarios/{iusuario}/roles` |
| `id-permisos` (los roles) | `@rol`, `@rol/matriz` | `permisos/roles/{irol}`, `permisos/roles/{irol}/matriz` |
| `sis-voz` | `@plural/config`, `@plural/sintetizar`, `@plural/voces` | `voz/config`, `voz/sintetizar`, `voz/voces` |
| `com-atencion` | `@plural/capacidades`, `@plural/chats`, `@plural/mensajes`, `@plural/enviar`, `@plural/borradores`, `@plural/borradores/resolver`, `@plural/modo`, `@plural/entrenamientos`, `@plural/calificacion`, `@plural/calificar` | `atencion/…` |
| `com-notificaciones` | `@plural/bandeja`, `@plural/leer`, `@plural/notificar`, `@plural/suscribir`, `@plural/desuscribir`, `@plural/purgar`, `@plural/preferencias`, `@plural/preferencias/{canal}`, `@plural/silencios`, `@plural/silenciar`, `@plural/silenciar/quitar` | `notificaciones/…` |
| `com-notificaciones` (la campana) | `@avisos`, `@avisos/contador`, `@avisos/resumen`, `@avisos/digest`, `@avisos/leer`, `@avisos/leer-todas`, `@avisos/estado` | `notificaciones/avisos…` (SIN cambios: ya estaba) |
| `dat-embeddings` | `@plural/embeber`, `@plural/buscar`, `@plural/estadisticas`, `@plural/purgar`, `@plural/reglas`, `@plural/alimentar`, `@plural/usuarios/perfil`, `@plural/usuarios/similares` | `embeddings/…` |
| `dat-rag` | `@plural/buscar`, `@plural/documentos` | `rag/buscar`, `rag/documentos` |
| `dat-rag` (el documento) | `@documento`, `@documento/{id}` | `rag/documento`, `rag/documento/{id}` (SIN cambios) |
| `ops-tks` | `@plural/mis`, `@plural/catalogo`, `@plural/catalogo/{tipo}`, `@plural/flujos`, `@plural/flujos/{flujo}`, `@plural/vencidos`, `@plural/chat`, `@plural/clasificar` | `tks/…` |
| `ops-tks` (el tiquete) | `@tk`, `@tk/transicion`, `@tk/historial`… | `tk/{id}…` (SIN cambios) |
| `pag-pagos` | `@plural/intento`, `@plural/intento/{referencia}`, `@plural/intento/{referencia}/historial`, `@plural/intento/{referencia}/comprobante`, `@plural/comprobante`, `@plural/verificar`, `@plural/webhook/{proveedor}`, `@plural/simular/{ipago}` | `pagos/…` |
| `sis-apps` | `@app/publica` | `apps/{iapp}/publica` |
| `dat-cuturl` | `@codigo`, `@codigo/anular` | `url/{codigo}`, `url/{codigo}/anular` |

Los **ids de acción estables** (`GET:/permisos/roles`, `POST:/tks/mis`…) NO cambian: son el id RESUELTO de la ruta, no su
declaración. Lo vigila el detector `alias-rutas` sobre los `.md` del repo: una línea que muestre una ruta con el prefijo
repetido y sin el token avisa.

## Armar

```ts
// client (solo zod)
const mi = createClient(miPlugin, { baseUrl: "/api", headers: auth.headers });
await mi.call("activar", { motivo: "x" }, { id: "7" });    // o un pojo como tercer argumento
mi.controllers.cosas.query({ ... });  mi.salud();  mi.token;  mi.setToken(t);

// server
const mi = createServer(miPluginServer, { db, cfg: { secret: "env:X" }, env });
const router = createRouter(ctrls, { plugins: [mi] });   // registra sus controllers y rutas; sus puertas entran si no hay otras
await router.seed();
```

`createServer` valida `cfg` con Zod, resuelve `"env:NOMBRE"`, y falla si un path no tiene `handler` ni `sse`. Lo que no es JSON (bindings, proveedores) va en `services` y queda en `plugin.services`; `cfg` lo nombra por clave.

## Las tres puertas del registro

```ts
registry.secure({
  extract: (req) => sesionDesde(req),                        // sin esta, NO hay seguridad (todo se sirve)
  protected: (info) => info !== null,                        // default
  permissions: (info, action, entity, { method, route }) => ({ allowed: true, value: true }),
});
```

El consumidor puede definir cualquiera; los plugins solo aportan implementaciones (identidad → `extract`; permisos → `permissions`) y nunca pisan las del consumidor. Son herméticos: identidad sin permisos y al revés funcionan.

## Servicios del consumidor

DER define datos, rutas y helpers; **no ejecuta servicios externos**. Lo externo lo vincula cada API. El orden de búsqueda es `services` del plugin y luego el singleton:

```ts
servicios.configurar({ credenciales: { llm: { apiKey: "env:LLM_KEY" }, agente: { url: "env:AGENTE_URL", apiKey: "env:AGENTE_KEY" } } }, env);
servicios.vincular("almacen", miAlmacen);
servicios.credencial("agente")?.["url"];   // un env: sin definir queda fuera: el servicio es opcional
```

## JWT HS256 para bots

El helper es independiente de la base de datos y del plugin de identidad:

```ts
import { jwtAuthMiddlewareFromEnv, jwtSecurityHooks, signJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/jwt.ts";

const token = await signJwtHs256({ sub: "bot:ana", canales: ["general"] }, env.JWT_SECRET, { expiresIn: 3600, issuer: "bots" });
registry.secure(jwtSecurityHooks({ secret: env.JWT_SECRET, issuer: "bots" }));
// o, sin tocar el registro: const auth = jwtAuthMiddlewareFromEnv(env, { issuer: "bots" });
```

`verifyJwtHs256` acepta sólo `HS256`, exige `sub` y `exp`, y puede comprobar `iss` y `aud`. `signJwtHs256` añade `iat` y `exp` (una hora por defecto). `jwtAuthMiddleware` lee `Authorization: Bearer`; sin cabecera devuelve `null` y un token inválido produce 401. El secreto debe tener al menos 32 caracteres.

## Cloudflare R2

`r2Almacen(bucket)` implementa el contrato `AlmacenArchivos` del plugin de archivos y añade una caducidad por objeto:

```ts
const almacen = r2Almacen(env.FILES);                    // TTL: 72 horas
const ficha = await almacen.subirConCaducidad(clave, bytes, { mime: "image/png", nombre: "a.png" });
export const scheduled = r2CronHandler(env.FILES);       // purga los vencidos
```

La caducidad se guarda en el metadato `der-expira` (epoch en segundos). Al bajar, un objeto vencido se borra y no se entrega. Para el borrado automático real, el Worker debe ejecutar `r2CronHandler` con un trigger Cron y, como red de seguridad, el bucket R2 debe tener una regla de lifecycle que elimine objetos a los 3 días. R2 no ofrece una caducidad nativa por objeto: el helper aplica esa política en lectura y purga.

## Proveedor de LLM

`proveedorLlm({ credencial, acciones, reglas })` no llama a ningún modelo: el consumidor escribe cada acción con su API y su credencial, y las reglas dicen qué hacer por mime. `dataUrl` y `entradaConImagenes` arman la entrada multimodal de un modelo tipo «responses».

## Auditoría

Entidad con dueño: `...COLUMNAS_AUDITORIA` en sus columnas (`propietario_tipo`, `propietario`, `apporigin`, `iporigin`, `fhcre`, `fhmod`), `selloAlta(ctx, { apporigin, pagina, ip })` al crear y `selloCambio()` al modificar. La IP real sale de `ipReal(plugin, req)`.


## La frontera: qué es transversal y qué es de la app

**DER = solo lo transversal.** Un plugin va en DER si lo usan **más de un negocio** y es **igual en todos** (el modelo,
las rutas, el contrato). Lo que es de tu app (sus campos, sus estados, sus reglas, sus textos, sus datos) **no va en
DER**: vive en el repo de la app.

| Va en DER | Va en la app |
|---|---|
| el modelo de datos y sus rutas (con el mismo nombre, la misma forma de respuesta y de error) | los campos, estados, textos y reglas **de tu negocio** |
| el contrato (`GET contratos`) y el WebSocket (los mismos eventos en los dos lados) | la lógica de tu negocio (el precio, el cobro, el despacho) |
| los permisos: el catálogo de acciones, la matriz y la puerta | los datos de tu negocio (tus clientes, tus pedidos) |
| las reglas que son de todos (la regla de cierre del tiquete, la expiración de un enlace) | el **qué** de tu negocio (un tipo de tiquete, un estado de factura) |

**Cómo extiende un plugin lo que es tuyo** (para que lo particular calce sin tocar DER):

| Punto de extensión | Para qué |
|---|---|
| `cfg` (validado con Zod) | los parámetros que cambian por negocio (los estados de cierre, los tipos, los canales, la TTL) |
| `jdata` / `datos` (columna JSON) | los campos extra de tu entidad, sin tocar el esquema |
| `hooks.pre*` / `post*` del controller | lo que pasa antes o después de un `post`/`put`/`delete` |
| `actions` del controller | cambiar el comportamiento de una acción del CRUD (por ejemplo, la baja lógica) |
| `services` | lo que el plugin NO puede hacer solo: el almacén de bytes, el contexto de la empresa, el LLM, el login |
| `paths` propios del plugin | los procedimientos que son de todos (asignar, adoptar, cambiar estado, clasificar) |

**Ejemplo**: el tiquete trae `tipo` + `datos` (los campos del tipo los declara el catálogo de la empresa, en JSON) y
`cfg.tipos`; un restaurante NO necesita un plugin propio: declara su tipo `pedido` con `direccion` y `platos` y lo usa.
En cambio, "el precio de un pedido se calcula con el IVA del producto" es de la app: va en su propio controller, con un
`pre*` del tiquete si hace falta.

**Cero redundancia**: si dos plugins hacen lo mismo, se fusionan en la forma más general (un solo tiquete, un solo
sistema de permisos). Si un plugin es de una sola app, sale de DER a la app (con su brief).

## Los prefijos de dominio

Cada plugin vive en la subcarpeta NUMERADA de su dominio (`src/03-plugins/<categoría>/<plugin>/`); el mapa
prefijo → categoría es `CATEGORIAS_PLUGINS` de `tools/docs-plugins.ts` (lo usan el generador y los guardianes).
`src/03-plugins/00-common/` (lo compartido) y los barrels `index.ts`/`client.ts` quedan en la raíz.

| Prefijo | Dominio | Carpeta | Plugins |
|---|---|---|---|
| `sis-` | sistema | `01-sistema/` | `sis-apps`, `sis-mcp`, `sis-voz`, `sis-vistas`, `sis-websocket` |
| `id-` | identidad y acceso | `02-identidad/` | `id-identity`, `id-permisos`, `id-roles` |
| `com-` | comunicación | `03-comunicacion/` | `com-mensajes`, `com-reacciones`, `com-calificaciones`, `com-notificaciones`, `com-atencion` |
| `dat-` | datos | `04-datos/` | `dat-archivos`, `dat-embeddings`, `dat-cdn`, `dat-cuturl`, `dat-rag` |
| `ops-` | operación y soporte | `05-operacion-y-pagos/` | `ops-tks`, `ops-penalizaciones` |
| `pag-` | pagos | `05-operacion-y-pagos/` | `pag-pagos` (comparte carpeta: una categoría con un solo plugin rompería la regla de «al menos dos elementos») |

Las tablas llevan el mismo prefijo con `_`. Los nombres viejos se renombran solos al sembrar (idempotente); para una base
que no se siembra: `deno task tablas:renombrar -- --sqlite=...`.

> **El canal de bots ya no es un plugin de DER**: `canal` (referencia) y `canal-vps` (canónico) viven en el repo público
> `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`) y se consumen por CDN con SHA pineado. Skill:
> [[transversales/der/agents/skills/canal|canal]].

## Compartir por endpoint (`/cdn/`)

Un server que comparte expone `/cdn/<prefijo>/<ruta>` con el plugin `dat-cdn`: otras apps importan sus módulos por URL
(`await import(...)`) sin que el repo tenga que ser público. Ver [[transversales/der/agents/skills/cdn|cdn.md]].

```ts
const cdn = createServer(cdnServer, { db, cfg: { carpetas: [{ ruta: "dist/cdn/mi-app" }] }, services: { almacen } });
```
