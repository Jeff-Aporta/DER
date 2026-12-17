## Qué resuelve

Páginas protegidas servidas desde plantillas en el CDN, según el rol de quien las pide.

Tres piezas transversales que juntas permiten que **cualquier API sobre DER** sirva paneles front (vistas ISWC)
desde un endpoint, públicos o protegidos, con roles del sistema y de cada app, y con una sesión que dura 48 h.
El encargo está en `agents/specs/VISTAS-TEMPLATE-ROLES-JWT.md`; las skills son [[vistas]], [[roles]] e
[[identity]].

**DER sólo da el soporte.** Las vistas (`<vista>.template.html`, hechas con componentes ISWC) viven en el repo de
vistas y se sirven por CDN fijadas a SHA; quién entra (la política) y qué datos ve (las variables) los decide la app.

## Cuándo usarlo

- Quieres servir paneles front desde un endpoint, públicos o protegidos por rol.
- La sesión debe durar 48 h y los roles ser los del sistema y los de cada app.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### 1. Plantillas (`src/03-plugins/01-sistema/sis-vistas/fns/logica.ts`)

| Función | Qué hace |
|---|---|
| `cargarTemplate({ url, sha?, cache?, fetch? })` | trae la plantilla; con `sha` fija la ref de jsdelivr (`@main` → `@<sha>`, o la añade; `{sha}` se sustituye); caché en memoria por URL resuelta; status no 2xx lanza |
| `renderTemplate(html, vars)` | sustituye `{{nombre}}` en texto y atributos; escapa `& < > " ' \``; si falta una variable lanza `VariableFaltanteError` (`codigo`, `variable`, `variables`) |
| `esVariableFaltante(e)` | guarda de tipo del error |
| `variablesTemplate(html)` | las variables que pide una plantilla |
| `limpiarCacheTemplates(url?)` | vacía la caché |

### 2. El endpoint `GET /views/<nombre>` (plugin `sis-vistas`)

Ruta de **raíz** (fuera del `basePath` del API). La app registra cada vista:

```ts
{ nombre, template: { url, sha }, acceso: "publico" | "protegido", vars?: (ctx) => Record<string, string | number | boolean>, politica?: (sesion, app) => boolean, app? }
```

| Caso | Respuesta |
|---|---|
| no registrada | 404 |
| pública | 200 `text/html` |
| protegida sin sesión | 302 a `cfg.login?volver=…`, o 401 con el HTML de `cfg.loginHtml` |
| protegida, la política dice no | 403 (con el HTML de `cfg.errorHtml`) |
| falta una variable | 500 (nombra la variable) |

**El HTML no está en DER.** Las páginas de error y de login se sirven desde la URL que declara el consumidor
(`cfg.errorHtml` y `cfg.loginHtml`): el server la obtiene (con `services.fetch` y caché) y la sirve. Sin URL
declarada, la respuesta es mínima y **sin HTML** (nunca HTML quemado en el servidor). La página admite
`{{status}}`, `{{mensaje}}` y (la de login) `{{endpoint}}`.

La sesión es la que extrae la puerta del registro (identidad). `services.enriquecer` la completa (p. ej. con los
roles) antes de la política. `app` es la fija de la vista o `?app=` de la query.

### 3. Roles (plugin `id-roles`)

| Sistema | Tabla | Ejemplo |
|---|---|---|
| global | `id_roles_globales (iusuario, rol, fhcre)` | `root` |
| por app | `id_roles_app (iusuario, iapp, rol, fhcre)` | `admn_main` en la app 7, `usr_cli` en la 8 |

Helpers puros: `tieneRolGlobal(sesion, rol)`, `tieneRolEnApp(sesion, app, rol)`, `rolesDeSesion(sesion)`,
`politicaPorRoles({ globales, app })`. Leen `sesion.roles` (lo pone la acción `conRoles`) o `sesion.claims.roles`.
Operaciones en proceso del server (`ServerPluginDef.enProceso`): `asignarGlobal`, `quitarGlobal`, `asignarEnApp`, `quitarEnApp`, `rolesDe`, `usuariosConRolEnApp`,
`conRoles`. `GET roles/s/mios` (protegida). `cfg.catalogo` (opcional) limita los nombres; `cfg.semilla` siembra
(el root inicial viene de la config de la app, p. ej. `"env:ROOT_INICIAL"`, nunca del código de DER).

Convive con `id-permisos` (RBAC por empresa con matriz de acciones): `id-roles` responde "¿quién entra?",
`id-permisos` "¿qué acción puede hacer?".

### 4. JWT de sesión (plugin `id-identity`, extendido)

- **Vigencia**: `expiresIn` (segundos), por defecto `VIGENCIA_JWT_DEFECTO` = 172800 (48 h). Durante ese tiempo no
  se vuelve a pedir login.
- **Renovación**: `POST usuario/renovar` (protegida) con un token vigente → token nuevo de la MISMA sesión (`jti`)
  con la vigencia completa; la sesión en `id_sesiones` extiende su `expira`. Vencido o revocado 401;
  `renovable: false` 403. Cliente: `auth.renovar()`.
- **Verificación**: la puerta `extract` (firma HS384/ES256, vigencia, sesión no revocada, usuario activo) protege
  las rutas `security` y las vistas protegidas. Firma alterada → 401.
- **Cookie** (opcional, `cfg.cookie`): el login deja una cookie `HttpOnly; SameSite=Lax` (`Secure` fuera de
  localhost) con el mismo token y `extract` la acepta cuando no hay `Authorization`; así una vista abierta en el
  navegador viaja con la sesión. El logout la borra.
- El helper HS256 para bots (`common/jwt.ts`) sigue igual (1 h por defecto); su `jwtSession` deja los `roles`
  del token en `claims.roles`, que los helpers de roles también leen.

### Pruebas

`tests/plugins/sis-vistas/vistas.test.ts` (sustitución, escape, variable faltante, caché, 401/403/200/302/404),
`tests/plugins/02-identidad/roles.test.ts` (helpers, acciones, semilla, integración con identidad y vistas) y
`tests/plugins/sis-vistas/jwt-sesion.test.ts` (48 h, configurable, renovación, firma inválida, cookie).
