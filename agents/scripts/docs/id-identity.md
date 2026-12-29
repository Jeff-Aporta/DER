## Qué resuelve

Quién es quién: usuarios, contraseñas, inicio de sesión y sesiones con JWT.

## Cuándo usarlo

- Tu app necesita usuarios, contraseñas, inicio de sesión y sesiones con JWT.
- Quieres endurecer el login (intentos, bloqueos) con una sola configuración.
- Quieres entrar con teléfono y clave corta, con apodo por app, o enlazar personas por invitación.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Las tres puertas (registro global)

[![Las tres puertas](../../../docs/999-Adjuntos/010-Diagramas/tres-puertas.svg)](../../../docs/999-Adjuntos/010-Diagramas/tres-puertas.svg)

La seguridad del Router no depende de ningún plugin: depende de tres puertas de **libre definición** en el registro global (`registry.secure({...})`):

| Puerta | Firma | Qué decide |
|---|---|---|
| `extract(req)` | `Request → SessionInfo \| null` | saca la sesión del request (p. ej. del JWT). Sin esta puerta **no hay seguridad**: toda ruta se sirve (skip). |
| `protected(info)` | `SessionInfo \| null → boolean` | si hay sesión válida (default: `info !== null`). Una ruta `protected` sin sesión válida → 401. |
| `permissions(info, action, entity, { method, route })` | `→ { allowed, value?, reason? }` | si la acción se permite; `value` viaja a los handlers en `ctx.state.permiso`. Sin puerta: permitido. |

`SessionInfo` es `{ id, role?, claims?, ... }`: cualquier sistema que produzca eso sirve. La sesión de cada request viaja en `ctx.session` y `ctx.state.session`; `ctx.state.can(accion, entidad?)` evalúa la puerta de permisos desde un handler; `controller.permissions(accion)` hace lo mismo desde código (fuera de un request usa `registry.session`, el **singleton** de sesión que el cliente deja al hacer login).

Los plugins JSON de identidad y permisos **aportan implementaciones** de esas puertas: entran al registro solo donde el consumidor no definió la suya (y `registry.secure({...})` siempre gana). Así:

| Lo que carga el consumidor | Qué pasa |
|---|---|
| nada (ni plugins ni puertas) | sin seguridad: las rutas `protected` se sirven (skip) |
| `identityServer` | `extract` del JWT: rutas protegidas exigen sesión (401); sin puerta de permisos todo pasa |
| `identityServer` + `permisosServer` | además, matriz rol → acción (403 si se niega) |
| `permisosServer` + un `extract` propio | permisos con el sistema de identidad del consumidor |
| `identityServer` + un `permissions` propio | identidad DER con el sistema de permisos del consumidor |

Los dos plugins son **herméticos**: ninguno importa al otro. La relación `usuario` del DER de permisos apunta a la entidad `identity.usuarios` por nombre y solo resuelve si esa entidad está registrada.

### Clave corta, invitaciones y usuarios de una app

Se activan con `cfg.clave` (`{}` = por defecto) y `cfg.locales`. La clave corta son 4 letras o cifras y la protege el servidor: el tercer fallo espera 30 s, el cuarto 2 min y el quinto la cierra hasta entrar por WhatsApp. Los intentos se apuntan en la base antes de comparar, así que los simultáneos cuentan todos. Desde un equipo nuevo la clave no basta. El detalle está en la [skill de identidad](../../../agents/skills/identity.md).

### Integración

```ts
import { createRouter, createServer, sqliteDatabase } from ".../src/02-controllers/server/sqlite.ts";
import { identityServer, permisosServer } from ".../src/03-plugins/index.ts";

const auth = createServer(identityServer, { db, cfg: { secret: "env:JWT_SECRET", expiresIn: 172800 /* 48 h, el default */, admin: { usuario: "admin", password: "env:ADMIN_PASSWORD" } }, env });
const permisos = createServer(permisosServer, { db, cfg: { admins: ["admin"], denyByDefault: false } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos] });
await router.seed();                   // tablas de todos (incl. plugins) + seed de cada plugin
```

`createServer(json, { db, cfg, env })` valida `cfg` con el Zod del plugin (`.strict()`), resuelve `"env:NOMBRE"` (de `env` o del proceso; en Workers, el `env` del fetch) y devuelve el plugin armado: `controllers.<clave>` (un `ServerController` por entidad del JSON), `list`, `routes` (irregulares ya resueltas), `security` (puertas enlazadas), `seed()`, `state` y las operaciones como métodos (`auth.login(...)`, `auth.verify(token)`, `permisos.puede(usuario, empresa, accion)`, `permisos.exigir(...)`).

### Qué protege cada registro (por endpoint)

```ts
new ServerController(ProductoEntity, { db, security: { public: ["list", "get", "doc"] } });   // el resto: sesión + permisos
new ServerController(PedidoEntity, { db, security: true });                                   // todo protegido + permisos
new ServerController(NotaEntity,   { db, security: { permissions: false } });                 // sólo sesión
// sin `security` (ni en la entidad ni en el controller): pública
routes: [{ method: "GET", path: "reportes/x", security: "protected", handler }]               // sólo sesión; `true` = sesión + permisos
```

`security` se puede declarar en la **entidad** (compartida con el client) y el controller la sobreescribe. `SecurityDef`: `public` (gana), `protected` (`true` = todas las no públicas, o la lista), `permissions` (default `true`) y `actions` (ids personalizados). En rutas irregulares la seguridad se escribe en su **forma mínima** y se INFIERE (`action ⇒ permissions ⇒ protected`): nada/`false`/`"public"` = pública; `"protected"` = sólo sesión; `true` = sesión + permisos con el id de la ruta; `{ action: "apps.administrar" }` = sesión + permisos con esa acción. Nunca se escriben `protected` ni `permissions` a mano; la forma larga `{ protected, permissions, action }` sigue valiendo (compatibilidad). Lo que contradiga la inferencia (`{ protected: false, permissions: true }`, `{ permissions: false, action }`, `{ protected: false, action }`, una `action` vacía, o una `action` declarada en una acción pública) da **error al registrar la ruta** (nunca al pedirla) con la ruta y la combinación en el mensaje. `/doc` es pública por defecto (contexto para agentes); para protegerla, inclúyela en la lista `protected`. La seguridad se resuelve por ruta (`RouteInfo.security`).

Orden en cada request: `extract` → (ruta protegida) `protected` → (con `permissions`) puerta de permisos → `guard` → `pre*`/`preConfirm` → acción. En una ruta pública la sesión se intenta igual (`ctx.session`), pero un token inválido no la bloquea.

### Plugin de identidad

Las acciones de sesión son **paths de la entidad `usuarios`**: las que aún no conocen al usuario cuelgan del plural (`usuarios/…`); las del usuario de la sesión cuelgan del singular **sin pks** (`usuario/…`: el usuario es el del token). Solo el JWKS es un path irregular del plugin (ruta estándar).

| Path (acción) | Ruta | Seguridad | Qué hace |
|---|---|---|---|
| `login` | `POST usuarios/login` `{ usuario, password }` | pública | `{ token, tipo: "Bearer", expira, usuario }` · 401 «Usuario o contraseña inválidos» · 429 bloqueado |
| `renovar` | `POST usuario/renovar` | sesión | con un token vigente emite otro de la MISMA sesión con la vigencia completa (48 h por defecto, `expiresIn`); vencido o revocado 401; `renovable: false` 403 |
| `logout` | `DELETE usuario/logout` | sesión | revoca la sesión del token (204); el mismo token responde 401 después; con `cookie`, la borra |
| `logoutAll` | `DELETE usuario/logout/all` | sesión | revoca **todas** las sesiones del usuario y devuelve `{ revocadas }` |
| `sessions` | `GET usuario/sessions` | sesión | sesiones vigentes con IP, dispositivo, SO, navegador, último acceso y `actual` |
| `changePassword` | `PUT usuario/password` `{ actual, nueva }` | sesión | exige la actual, aplica la política, revoca las demás sesiones |
| `events` | `GET usuarios/events` | sesión | auditoría filtrable por `iusuario`, `accion`, `desde`, `hasta`, `limit`, `offset` |
| `jwks` (irregular) | `GET /.well-known/jwks.json` | pública | llave pública (solo con `jwt.alg: "ES256"`) |
| CRUD + list `usuario` / `usuarios` | REST | sesión + permisos | `usuarios` es `exposed` y `administrable`; `password` se recibe y nunca se guarda ni devuelve |

- **Usuarios:** `id_usuarios (iusuario string pk, nombre, email, bactivo, jdata, creado, hash)`. `hash` es una columna `hidden`: no se selecciona, no se retorna y no se puede pedir ni filtrar en `query()` (400). `sesiones`, `intentos` y `eventos` son `exposed: false`: solo se tocan por los paths de arriba.
- **Hash:** PBKDF2-SHA256 (100 000 iteraciones por defecto, el máximo de Workers) sobre `HMAC-SHA256(pepper, contraseña)`; `pepper` separado del `secret` (si falta, se usa el `secret`). Sal aleatoria de 16 bytes. Formato: `pbkdf2-sha256$<iter>$<sal>$<hash>`. Comparación en tiempo constante.
- **JWT HS384** (o **ES256** con `jwt: { alg, kid, privateJwk, publicJwk }` y `trustedIssuers` para aceptar tokens de otros emisores vía JWKS) con `sub` (iusuario), `jti` (sesión), `iat`, `exp`, `iss?` y `nombre?`. La verificación solo acepta el algoritmo configurado (un `alg: none` se rechaza), distingue «Token vencido» de «Token inválido: …» y exige la sesión `id_sesiones` vigente y el usuario activo. **El rol no viaja en el token:** se lee en cada request.
- **`extract`:** `Authorization: Bearer <token>` → `{ id: sub, claims }`; sin cabecera → `null` (anónimo).
- **`seed`:** crea `admin` si está configurado y no existe. La secret key debe tener al menos 32 caracteres y nunca se versiona: va por `env:`.

### Catálogo de roles homogéneo

Todos los plugins y APIs piden roles POR NOMBRE de este catálogo (nadie inventa sinónimos). Un rol es el nombre que se guarda en `id_roles`.

| Rol | Quién es | Alcance |
|---|---|---|
| `root` | desarrollo (la plataforma) | acceso total a todo y a todas las empresas |
| `admin` | administra la empresa o la app | usuarios, roles, configuración, baja de datos de SU ámbito |
| `auditor` | revisa y manda a solucionar | lee todo su ámbito, reporta, crea reportes/observaciones y SOLICITA solución (errores); no escribe datos de negocio |

Cada app puede declarar roles propios además de esos tres (por ejemplo, un CRM con `propietario`, `agente` y `lector`). Reglas: un rol nunca asigna ni toca uno mayor al suyo; `root` > `admin` > resto; `auditor` es transversal (no sube ni baja en la escala). **DER no define ninguno de esos nombres** (no hay constantes de roles en la libreria): cada app declara los suyos y los siembra (`cfg.acciones` y `cfg.roles` de `permisos`).

### El plugin de permisos (uno solo)

El sistema de permisos de DER es el plugin `permisos` (`id-permisos`): el **catálogo de acciones**, los **roles**, la
**matriz** (rol x acción) y las **asignaciones** viven en la base (`id_acciones`, `id_roles`, `id_matriz`,
`id_asignaciones`), y el código sólo comprueba **ACCIONES** (`usuarios.rol`, `tiquetes.ver`…). Ver
[[id-permisos|Permisos]].

Además, ese plugin es la **puerta del registro** (`security.permissions`): la acción de la ruta es su id estable
(`DELETE:/producto/{iproducto}`) y `cfg.aliases` la traduce a una clave del catálogo. Con `cfg.denyByDefault`, una
acción que no esté en el catálogo se NIEGA.

**Los roles base** son `root`, `admin` y `auditor` (más los que declare la app).

### Acciones de seguridad personalizadas

Por defecto cada ruta se evalúa con su id autogenerado (`DELETE:/producto/{iproducto}`). En el registro se puede vincular a una acción propia, que además puede compartirse entre rutas:

```ts
new ServerController(ProductoEntity, {
  db,
  security: {
    public: ["list", "get"],
    actions: {
      delete: "productos.eliminar",
      put: "productos.editar", putList: "productos.editar",       // dos rutas, una acción
      getCfg: "productos.config", putCfg: "productos.config",     // un id para leer y escribir (como CFG:/ de ISS)
    },
  },
  routes: [{ method: "GET", path: "reportes/ventas", security: { action: "reportes.ver" },
    async handler(_i, ctx) { const ok = await (ctx.state.can as CanFn)("auditoria"); /* ... */ } }],
});
createServer(permisosServer, { db, cfg: { accionesExtra: [{ clave: "auditoria.ver", grupo: "auditoria" }] } });   // capacidades sólo de código
```

- Una acción compartida por varios verbos admite un valor partido: `{ "GET": true, "PUT": false }`.
- **`ctx.state.can(accion, entidad?)`** evalúa la puerta de permisos desde el handler o los hooks. Sin puertas responde permitido (skip); con sesión anónima, el plugin de permisos niega.
- **Catálogo** (`GET /permisos?catalogo=1`): `[{ id, routes: [{ id, method, path }] }]`. Las capacidades solo de código aparecen con `routes: []`.
- **Perfil** (`GET /permisos/s/mios`): el mapa completo accion -> permitido (lo que pinta el front).
- **Matriz** (`PUT /permisos/s/roles/{irol}/matriz`): cambia celdas de un rol; una acción que no esté en el catálogo no concede nada.

### Anatomía de un plugin JSON

[![Anatomía de un plugin](../../../docs/999-Adjuntos/010-Diagramas/anatomia-plugin.svg)](../../../docs/999-Adjuntos/010-Diagramas/anatomia-plugin.svg)

- **El client y el server hablan el mismo idioma:** el server no es otro JSON, es el transversal con un push encima. Lo que el JSON define de la entidad (`EntityDef`) va a la entidad; lo demás (`hidden`, `actions`, `expose`, `sse`, `handler`/`sse` de endpoints y paths…) a la config del `ServerController`.
- **`exposed` y `administrable` explícitos por entidad:** `exposed: false` no publica ninguna ruta de la entidad; `administrable: false` publica solo lecturas (list, get, query, doc, getCfg): así el consumidor decide qué entidades del plugin se administran por CRUD (y el DER de permisos puede dar permisos sobre ellas).
- **Pojos indirectos:** `plugin.controllers.usuarios.pojo({ iusuario: "ana" })` o `registry.pojo("usuarios", ...)`; el plugin nunca exporta clases.
- **Paths irregulares** (`IrregularPath`: `{ method, path, prefix?, pks?, security?, zod?, returns?, action?, variant?, cfgVariants? }`): dentro de una entidad (`paths`) cuelgan de su `plural` (default) o `singular`, y con `pks` llevan las pks (`usuario/{iusuario}/sufijo`, el handler las recibe en `input.pks`); a nivel de plugin (`irregularPaths`) no pertenecen a ninguna entidad. El client los llama con `plugin.call("path", body?, pks?)` (valida `zod` antes del fetch); el server les pone `handler(input, ctx)` / `sse(input, send, ctx)` con `this` = el plugin armado.
- **Las operaciones de cada path:** la acción PRINCIPAL (`action: { fn, nombre? }`) y, si la misma url tiene otras formas, las variantes (`variant: { nombre: fn }`) con sus ajustes (`cfgVariants: { nombre: { zod?, returns? } }`). La `fn` (y las de las variantes) son funciones con `this` = el plugin armado (`ClientPlugin` o `ServerPlugin`) que quedan como métodos (`auth.login()`); las del `index.ts` son de cliente, las del `server.ts` de server, y el server puede sobreescribir las del cliente.
- **El nombre público de la acción** es, por defecto, la clave de la ruta (`action: { fn }` en `crear` → `plugin.crear`); si la operación conserva otro nombre histórico se declara (`action: { fn, nombre: "misPermisos" }` → `plugin.misPermisos`): el nombre público NUNCA cambia.
- **`cfgVariants` es PARALELO a `variant`** (las mismas claves): lo que no aparece se hereda de la acción principal (el zod de la ruta y su `returns`); sólo se puede sobrescribir el zod de entrada y el `returns` (path, método y seguridad son de la url: si cambian, es otra ruta). Una clave de `cfgVariants` que no exista en `variant` no compila y el Zod la rechaza en runtime.
- **Las operaciones del server que NO cuelgan de una url** se declaran en `ServerPluginDef.enProceso` (un objeto `{ nombre: fn }`) y quedan como métodos del plugin (p. ej. `asignarGlobal` de id-roles, `verify` de id-identity).
- Un guardián vigila la estructura y que ninguna entrada de cliente alcance nada del servidor (ni por `import type`).

#### Clientes

```ts
import { createClient, identity, permissions } from ".../src/03-plugins/client.ts";

const auth = createClient(identity, { baseUrl: "/api", onToken: (t) => guardar(t) });
await auth.login({ usuario: "ana", password: "..." });        // valida con el mismo Zod que el server; deja registry.session
const productos = new ClientController(ProductoEntity, { baseUrl: "/api", headers: auth.headers });  // manda el token
const permisos = createClient(permissions, { baseUrl: "/api", headers: auth.headers });
const { perms } = await permisos.profile();                     // GET /permisos
await permisos.load({ roles: [...], acciones: [...] });         // PUT /permisos
await permisos.catalog();                                       // GET /permisos?catalogo=1
await permisos.controllers.roles.query({ include: { acciones: true } });    // CRUD/list del DER
await auth.controllers.usuarios.post({ iusuario: "beto", password: "..." });
await auth.logout();                                            // DELETE usuario/logout, olvida el token y la sesión singleton
```

### Escribir un plugin propio

```ts
export const auditoria: PluginDef = {
  name: "auditoria",
  entities: {
    registros: {
      singular: "auditoria/registro", plural: "auditoria/registros", schema: {...}, security: true,
      exposed, administrable: false,                                     // solo lectura por CRUD
      paths: { resumen: { method: "GET", path: "resumen", security: "protected", action: { fn: function resumen(this: ClientPlugin) { return this.call("resumen"); } } } },   // auditoria/registros/resumen
    },
  },
  irregularPaths: {
    campana: { method: "GET", path: "@plural/campana" },                      // el espacio de nombres del plugin
    contador: { method: "GET", path: "$campana/contador" },                    // -> auditoria/campana/contador
    salud: { method: "GET", path: "@plural/salud" },                           // no pertenece a una entidad
  },
};
export const auditoriaServer: ServerPluginDef = Obj.insert(auditoria, {
  entities: { registros: { paths: { resumen: { async handler(this: ServerPlugin) { return this.controllers.registros.query({ pageSize: 10 }); } } } } },
  irregularPaths: { campana: { handler: () => ({ ok: true }) }, contador: { handler: () => ({ ok: true }) }, salud: { handler: () => ({ ok: true }) } },
  security: { permissions(this: ServerPlugin, info, action) { /* otra capa más */ return { allowed: true }; } },
  async seed(this: ServerPlugin) { /* datos iniciales */ },
});
```

**Los comodines de las rutas**: las rutas de un plugin se escriben con comodines que el motor expande **dentro del
plugin**: `@name`/`@singular`/`@plural` (su espacio de nombres), `@<entidad>#<attr>` (un atributo de una entidad),
`$<clave>` (el `path` de un irregular) y `%<clave>` (un alias). Una entidad se cita **siempre** con selector. Es
**hermético** (lo de un plugin no se ve en otro), **no cambia la URL servida** (sólo compacta el prefijo repetido) y el
motor **aborta al cargar** si un comodín no existe, si una entidad se cita sin selector, si una clave se repite en un
espacio o si hay un ciclo. Ver [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

### Endurecimiento del login (`cfg.security` de identidad)

Configuración opcional, validada con `ZIdentitySecurityConfig` (`.strict()`). Sin ella el plugin se comporta como antes (sólo sesión y revocación), salvo que la auditoría de intentos y eventos **siempre** se escribe.

```ts
createServer(identityServer, { db, cfg: {
  secret: "env:JWT_SECRET",
  security: {
    maxAttempts: 5,        // fallos por IP o usuario antes de bloquear (1..100)
    windowSeconds: 900,    // ventana de conteo
    lockSeconds: 900,      // duración del bloqueo
    blockNewDevice: false, // true: rechaza un equipo no visto antes
    travel: { enabled: true, minMinutes: 5, block: false }, // cambio de IP en ventana corta
    password: { minLength: 12 }, // mínimo real: 8
  },
}});
```

#### Tablas de auditoría

| Tabla | Contenido |
|---|---|
| `identity_intentos` | un renglón por intento: `ip`, `user_agent`, `dispositivo`, `so`, `navegador`, `resultado` (`ok`/`fallo`/`bloqueado`), `motivo`, `creado` |
| `identity_eventos` | `login`, `logout_all`, `password`, `bloqueo`, `dispositivo_nuevo`, `viaje_imposible` con `ip`, `user_agent`, `dispositivo` y `jdata` libre |
| `identity_sesiones` | `jti`, `iusuario`, `emitido`, `expira`, `brevocado` + `ip`, `user_agent`, `dispositivo`, `so`, `navegador`, `huella` y `ultimo_acceso` (throttle de 60 s) |

#### Decisiones

1. **IP real:** con `trustProxy: N`, el salto N desde el final de `X-Forwarded-For`; con 0 (default), el primero; luego `X-Real-IP`.
2. **Dispositivo:** se deriva del `user-agent` (sin dependencias) y se identifica con `huella` = SHA-256 del UA.
3. **Bloqueo:** cuenta fallos por **IP o usuario** dentro de `max(windowSeconds, lockSeconds)`; al alcanzar `maxAttempts` responde **429** «Demasiados intentos fallidos» incluso con la contraseña correcta, y expira solo.
4. **Dispositivo nuevo:** el primer login de un usuario nunca es «nuevo»; se compara la `huella` contra sus sesiones.
5. **Viaje imposible (básico):** sin geolocalización; cambia la IP y pasan menos de `travel.minMinutes` desde el último login correcto. Con `block: true` responde 403; si no, sólo se audita.
6. **Cambio de contraseña:** exige la actual, aplica `password.minLength`, prohíbe reutilizar la misma y revoca todas las demás sesiones (la actual sigue viva). Registra el evento `password`.

### Capacidades: permisos compuestos y ámbito desde la petición

Una ruta declara sólo `security: { action }`. Quién decide lo resuelven las **capacidades** del Router:

- `permisos` se compone: los proveedores del consumidor y de los plugins (p. ej. **id-roles** con `cfg.politicas`) deciden primero; si ninguno opina, decide la puerta clásica del registro (id-permisos).
- `contexto` da el ámbito (`{ app, empresa }`) de la petición: `contextoDesdePeticion({ app: { query: "app" } })`, `{ param: "iapp" }`, `{ cabecera: "x-empresa" }` o `{ sesion: "iempresa" }`. Queda en `ctx.state.ambito`.

Ejemplo (vista admin-agentes: «rol global `root` O `admn_main` en la app de `?app=`»):

```ts
const roles = createServer(rolesServer, { db, cfg: { politicas: { "agentes.admin": { globales: ["root"], app: ["admn_main"] } } } });
createRouter(ctrls, { plugins: [agentes, roles], capacidades: { sesion, contexto: contextoDesdePeticion({ app: { query: "app" } }) } });
// en el plugin: admin: { method: "GET", path: "agentes/admin", security: { action: "agentes.admin" }, handler }
```
