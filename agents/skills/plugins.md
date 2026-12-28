---
title: "Skill: plugins JSON (createClient / createServer, paths, puertas)"
tags: [der, skills]
aliases: [plugins]
---

# Skill: plugins JSON (createClient / createServer, paths, puertas)

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/id-identity.md` · entidades concretas: [[identity|identity.md]], [[transversales/der/agents/skills/permisos|permisos.md]]

## Anatomía

```
plugin/
  schemas.ts   tipos (uno por línea), Zod y TODAS las constantes
  fns.ts       el catálogo de funciones (la lógica); o fns/ si crece (su index.ts es la entrada): nunca los dos
  client.ts    el JSON TRANSVERSAL (PluginDef): entities + irregularPaths, y los alias — sólo `zod`
  index.ts     la ENTRADA PÚBLICA: el transversal + los tipos + el catálogo + el JSON del server
  server.ts    Obj.insert(transversal, { particularidades del server }) — SOLO cableado
```

`server.ts` e `index.ts` son SÓLO cableado: ninguna función con lógica y ninguna `const` de valor (sólo el
`PluginDef`/`ServerPluginDef`, los imports, los re-exports y los handlers que llaman al catálogo de funciones).

```ts
export const miPlugin: PluginDef = {
  name: "mi",
  singular: "mi",             // el espacio de nombres del plugin (sus rutas raíz): las acciones sobre UNO
  plural: "mi/s",             // el de las acciones en LOTE: si fuese igual al singular, las rutas colisionan (ver abajo)
  entities: {
    cosas: {
      name: "@name.cosa",      // -> "mi.cosa"
      singular: "@singular/cosa", plural: "@plural/cosas", schema: { columns: { ... } },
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
    // las rutas del espacio de nombres del plugin se citan con "@plural/…" (o "@singular/…")
    campana:  { method: "GET", path: "@plural/campana" },                   // -> mi/s/campana
    contador: { method: "GET", path: "$campana/contador" },                 // -> mi/s/campana/contador (misma URL)
    salud:    { method: "GET", path: "@plural/salud", action: { fn: function salud(this: ClientPlugin) { return this.call("salud"); } } },
    // las que cuelgan de una entidad se citan con su alias y su selector: "@<clave>#plural/…"
    perfil:   { method: "GET", path: "@cosas#plural/perfil" },              // -> mi/s/cosas/perfil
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

- **Las operaciones de un path**: la acción PRINCIPAL (`action: { fn, nombre? }`) y, si la misma url tiene otras formas, las variantes (`variant: { nombre: fn }`) con sus ajustes (`cfgVariants: { nombre: { zod?, returns? } }`). La `fn` (y las de las variantes) son funciones con `this` = el plugin armado; quedan como métodos (`auth.login(...)`). El nombre público es, por defecto, la CLAVE de la ruta (`action: { fn }` en `crear` → `plugin.crear`); si la operación conserva otro nombre histórico, se declara (`action: { fn, nombre: "misPermisos" }` → `plugin.misPermisos`): el nombre público NUNCA cambia.
- **`cfgVariants` es PARALELO a `variant`**: mismas claves. Lo que no aparece se HEREDA de la acción principal (el zod de la ruta y su `returns`); sólo se puede sobrescribir el zod de entrada y el `returns` (path, método y seguridad son de la url: si cambian, es otra ruta). Una clave de `cfgVariants` que no exista en `variant` NO compila y el Zod la rechaza en runtime.
- Las operaciones pueden ser de cliente (en `index.ts`) o de server (en `server.ts`); el server puede sobreescribir las de cliente.
- **Ejemplo de una variante** (otra forma de la MISMA url):

  ```ts
  colaErrores: {
    method: "GET", path: "@plural/errores", returns: "pojo",
    action: { fn: function colaErrores(this: ClientPlugin) { return this.call("colaErrores"); } },
    variant: { listarTodos(this: ClientPlugin) { return this.call("listar", { todos: true }); } },
    cfgVariants: { listarTodos: { zod: ZLote, returns: "list" } },
  },
  ```

  `plugin.listar` y `plugin.listarTodos` son los dos métodos; la variante hereda el zod de la ruta y su `returns` salvo que `cfgVariants` los cambie.
- Las operaciones del SERVER que NO cuelgan de ninguna url (p. ej. `asignarGlobal` de id-roles, `verify` de id-identity) se declaran en `ServerPluginDef.enProceso` (un objeto `{ nombre: fn }`) y quedan como métodos del plugin.
- **MCP**: todo plugin lo expone (activo por defecto): la definición vive en su `server.ts` (`ServerPluginDef.mcp`, con
  la constante `MCP_<PLUGIN>` en su `schemas.ts`), mínima pero personalizada por plugin; el consumidor lo apaga con
  `mcp: false` en `cfg.plugins`. Ver skill `mcp.md`.
- Lo transversal de la entidad va a la `Entity`; lo demás (`hidden`, `actions`, `expose`, `sse`, handlers) a la config del `ServerController`.
- **Las banderas** (`exposed`, `administrable`, `security`, `pks`, `pk`, `unique`, `autoincrement`, `b36`, `virtual`, `listar`, `nonNullable`, `cors`, `exposeErrors`, `mayus`, `sse`) son constantes `true` (y `autoIndexes`, `itemHooksOnLists`, constantes `false` que apagan su defecto) de
  `src/00-common/banderas.ts`, importadas por su nombre y usadas con la propiedad abreviada (`{ type: "string", pk, listar }`).
- **La pk de una entidad expuesta es `b36`** (texto base 36 que genera el motor) cuando la genera el motor: es el
  defecto para los ids que viajan por una URL (rutas con `:id`, enlaces, QR, cuturl, compartir, deep links). Las pks de
  texto que pone la entidad (el slug de la app, el id del usuario, la clave del rol) NO se tocan; las numéricas que
  nunca salen (tablas puente, logs, contadores) pueden quedarse en `autoincrement`. Lo vigila el detector `pk-b36`.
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



## La hermeticidad del plugin (la carpeta se copia a un repo aparte)

Un plugin de DER es **autocontenido**: su carpeta se puede copiar tal cual a otro repo (como `iswc-ui-kit` deja
`is-webcomponents` atrás) sin tocar nada de fuera. Las reglas (las vigila `tests/arch/plugins-hermeticos.test.ts`):

- **Entradas públicas**: de un plugin, fuera de su carpeta, sólo se importan `index.ts` (la entrada completa) y
  `client.ts` (la del cliente). `fns/`, `schemas.ts` y `server.ts` son **internos**: nadie fuera de la carpeta los
  importa (ni otro plugin, ni una prueba, ni una herramienta).
- **Imports relativos**: dentro de la carpeta, un plugin importa SUS PROPIOS ficheros con ruta relativa (`./schemas.ts`,
  `../fns/index.ts`); con el alias `@Jeff-Aporta/DER/…` sólo se importa el NÚCLEO (`src/00-common`,
  `src/01-objects`, `src/02-controllers`), la librería compartida (`src/03-plugins/00-common/index.ts`) y la ENTRADA
  de otro plugin.
- **El núcleo no conoce plugins**: `src/00-common`, `src/01-objects` y `src/02-controllers` no importan nada de
  `src/03-plugins` ni nombran (en código) las tablas de un plugin concreto. Lo que el núcleo necesita de un plugin lo
  **lee de su `def`**: los renombres de sus tablas (`def.renombres`) y las migraciones de datos de sus entidades
  (`def.entities.<clave>.migraciones`). El motor (`aplicarRenombres`, `migrarDatos`) es genérico: sólo ejecuta lo que
  el plugin le dice.
- **Las pruebas del plugin** viven en `tests/plugins/<plugin>/` (la carpeta PROPIA del plugin). Si el plugin trae una
  sola prueba, su fichero se agrupa en la carpeta de su dominio (`tests/plugins/01-sistema/`, `02-identidad/`,
  `03-comunicacion/`, `04-datos/`, `05-operacion-y-pagos/`), con la MISMA agrupación que `src/03-plugins/`. El núcleo de
  la librería tiene las suyas en `tests/plugins/nucleo/`. Ninguna carpeta tiene un solo fichero (lo vigila la prueba
  `tests/arch/estructura-pruebas.test.ts`). No dependen de otro plugin.

```ts
// el plugin declara lo suyo (en su schemas.ts): los renombres de sus tablas
export const RENOMBRES_IDENTITY: readonly RenombreTabla[] = [{ de: "identity_usuarios", a: "id_usuarios" }];
// y su server los declara en el def (el router los aplica al sembrar)
export const identityServer: ServerPluginDef = Obj.insert(identity, { renombres: RENOMBRES_IDENTITY, ... });
```

## La nomenclatura vive en el def (y sólo ahí)

El `name`, el `singular`, el `plural` (del plugin y de cada entidad) y la `table` se declaran **como literales dentro del
propio `index.ts` del plugin**: nunca como constantes de `schemas.ts` ni de ningún otro archivo. Quien los necesita (las
`fns/`, el `server.ts`, el middleware) los **lee del def** (`miPlugin.name`, `miPlugin.plural`,
`miPlugin.entities.cosas.table`) o cita los comodines `@name`/`@singular`/`@plural`. Lo vigila el guardián
`tests/arch/nomenclatura-def.test.ts`.

## Las rutas: los COMODINES `@ # $ %` y el espacio de nombres

## El singular y el plural NO pueden ser lo mismo (el comodín `/s`)

El **singular** es el espacio de las acciones sobre **UNO** y el **plural** el de las acciones **en LOTE**. En las URLs
del API no hay verbos (`/list`, `/one` están prohibidos), así que si los dos espacios fueran el mismo, la ruta de uno y
la de un lote chocarían (el mismo método y el mismo path). El **generador de paths** lo detecta al cargar el plugin y
**aborta**: el error dice el plugin, la entidad, las dos rutas en choque y la corrección (`plural: "<x>/s"`). Nunca
corrige en silencio.

El **autor** lo resuelve en el JSON del plugin con el comodín **`/s`** (el único que admite el `plural`):

```ts
export const embeddings: PluginDef = {
  name: "embeddings",
  singular: "embeddings",      // las acciones sobre uno: /embeddings/entrada, /embeddings/usuario…
  plural: "embeddings/s",      // las acciones en lote: /embeddings/s/entradas, /embeddings/s/embeber…
};
```

- **Sin colisión, el plural va SIN `/s`** (el motor no lo añade nunca por su cuenta: mínima verbosidad).
- Si el autor pone `/s` donde no hace falta, el motor lo acepta y el detector del gate (`plural-s-redundante`) lo avisa.
- Lo vigilan `tests/plugins/nucleo/colisiones.test.ts` y el detector `plural-s-redundante` de `agents/scripts/auditoria/`.

El `PluginDef` declara su **espacio de nombres** (`singular` y `plural` de raíz) y sus **alias** de ruta. Las rutas se
escriben con COMODINES que se resuelven **dentro del plugin** (herméticos: un plugin nunca ve lo de otro). Cada
comodín tiene UN solo significado:

| Comodín | Cita a | Ejemplo | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural/embeber` | `embeddings/s/embeber` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@usuarios#plural` | `embeddings/s/usuarios` (su `plural` RESUELTO) |
| `$<clave>` | un PATH IRREGULAR del plugin (su clave en `irregularPaths` o `rootPaths`) | `$roles` | `permisos/s/roles` (su `path` RESUELTO) |
| `%<clave>` | un ALIAS del plugin (la tabla `alias`, o el `alias:` de una ruta) | `%rol` | `permisos/s/roles/{irol}` |

```ts
export const ragPlugin: PluginDef = {
  name: "rag",
  singular: "rag",          // el espacio de nombres del plugin
  plural: "rag",
  // %documento -> rag/documento (el documento, en singular)
  alias: { documento: "@documentos#singular" },
  entities: {
    documentos: {
      name: "@name.documento",     // -> "rag.documento"
      singular: "@singular/documento",
      plural: "@plural/documentos",
      ...
    },
  },
  irregularPaths: {
    indexar: { method: "POST", path: "%documento" },        // -> "rag/documento"
    listar:  { method: "GET",  path: "@documentos#plural" }, // -> "rag/s/documentos"
    buscar:  { method: "POST", path: "@plural/buscar" },     // -> "rag/s/buscar"
  },
};
```

- **Una entidad se cita SIEMPRE con selector**: `@usuarios` a secas es un ERROR de carga (el mensaje nombra el plugin,
  la ruta y el token); `@usuarios#otro` (un selector que no existe) también. Los atributos son `#singular`, `#plural`
  y `#name`.
- **Los alias se citan con `%`** (antes con `@`, que ya no vale): la tabla `alias` del plugin y el `alias:` de una ruta.
  Cada alias lleva **encima un comentario con la ruta ya resuelta** (`// %rol -> permisos/s/roles/{irol}`).
- **`$` es para repetir una URL ENTERA**: dos o más paths del mismo plugin que sirven lo mismo → todos menos uno usan
  `$<clave>` (el mismo path, otro método, SIEMPRE se reutiliza con `$`).
- **`%` es para el fragmento con PARÁMETROS**: `%rol/matriz` = `permisos/s/roles/{irol}/matriz`.
- **Las rutas son palabras**: el singular y el plural NO llevan `_` ni `-` (`permisos/rol`, no `permisos_rol`).
- **La unicidad es del repo**: el singular y el plural son ÚNICOS entre plugins; al registrar uno que repite el de otro,
  el registro **aborta** (el error nombra a los dos plugins y a la ruta). Lo vigilan los detectores `unicidad-nombres` y
  `snake-kebab` (agents/scripts/auditoria/) y la prueba `tests/plugins/nucleo/alias.test.ts`.
- **TODOS LOS COMODINES SON OPCIONALES**: un path literal y extenso (`permisos/s/roles`) sigue siendo válido y sirve lo
  mismo; los comodines sólo COMPACTAN los mappings de los plugins de DER. El detector del gate, por eso, se limita a
  los plugins de ESTE repo (`src/03-plugins`): nunca rechaza un plugin externo con literales.
- **HERMÉTICOS y con fallo al cargar**: el motor ABORTA con un comodín inexistente, con una entidad sin selector, con
  una clave repetida en un espacio (la clave de una entidad igual a un alias, o a `name`/`singular`/`plural`) o con un
  ciclo (`$a` → `$b` → `$a`).

### El caso real: `id-permisos` (los cuatro comodines)

```ts
export const permisosPlugin: PluginDef = {
  name: "permisos",
  singular: "permisos",
  plural: "permisos",
  // %rol -> permisos/s/roles/{irol} (la ruta de un rol, con su llave)
  alias: { rol: "@roles#plural/{irol}" },
  entities: {
    roles: { name: "@name.rol", singular: "@singular/rol", plural: "@plural/roles", ... },
    acciones: { name: "@name.accion", singular: "@singular/accion", plural: "@plural/acciones", ... },
  },
  irregularPaths: {
    roles:        { method: "GET",  path: "@roles#plural" },        // -> permisos/s/roles
    crearRol:     { method: "POST", path: "$roles" },               // -> permisos/s/roles (la misma URL)
    editarRol:    { method: "PUT",  path: "%rol" },                  // -> permisos/s/roles/{irol}
    matriz:       { method: "GET",  path: "%rol/matriz" },           // -> permisos/s/roles/{irol}/matriz
    ponerMatriz:  { method: "PUT",  path: "$matriz" },               // -> la misma URL, otro método
    acciones:     { method: "GET",  path: "@acciones#plural" },      // -> permisos/s/acciones
    crearAccion:  { method: "PUT",  path: "$acciones" },             // -> la misma URL
    rolesUsuario: { method: "GET",  path: "@plural/usuarios/{iusuario}/roles" },
    asignarRoles: { method: "PUT",  path: "$rolesUsuario" },         // -> la misma URL
  },
};
```

### Las reglas de compactación (las vigila el detector `alias-comodines`)

1. Un prefijo que coincide con el **singular/plural del plugin** → `@plural/…` o `@singular/…`.
2. Un prefijo que coincide con el **singular/plural de una entidad** → `@<clave>#plural/…` o `@<clave>#singular/…`.
3. Dos o más paths del mismo plugin con la **MISMA URL resuelta** → todos menos uno usan `$<clave>`.
4. Un prefijo repetido **sin entidad** → entrada en la tabla de alias y `%…`.

El detector (`agents/scripts/auditoria/detector-alias-comodines.mjs`) BLOQUEA el gate (`tests/arch/alias-comodines.test.ts`)
y el codemod (`agents/scripts/codemods/codemod-alias-comodines.mjs`, `--aplicar`) aplica los cambios sin tocar ninguna URL (lo
comprueba `tests/plugins/nucleo/urls.test.ts`, con la foto de la línea base en `tests/plugins/nucleo/urls-doradas.json`).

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
prefijo → categoría es `CATEGORIAS_PLUGINS` de `agents/scripts/docs/docs-plugins.ts` (lo usan el generador y los guardianes).
`src/03-plugins/00-common/` (lo compartido) y los barrels `index.ts`/`client.ts` quedan en la raíz.

| Prefijo | Dominio | Carpeta | Plugins |
|---|---|---|---|
| `sis-` | sistema | `01-sistema/` | `sis-apps`, `sis-mcp`, `sis-voz`, `sis-vistas`, `sis-historial`, `sis-websocket` |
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
