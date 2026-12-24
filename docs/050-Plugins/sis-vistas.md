---
title: Vistas por plantilla
tags: [plugin, sis-vistas, der]
aliases: [sis-vistas, vistas, 260-Vistas-roles-y-JWT]
---

# Vistas por plantilla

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

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-vistas/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { vistasPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";
```

## Entidades

Este plugin no guarda datos: no tiene entidades ni tablas.

## Columnas por entidad

Este plugin no guarda datos: no tiene columnas.

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| GET | `/views/{nombre}` (raíz del origen) | `vista` | pública | Devuelve el HTML de la vista `nombre`, con sus variables resueltas (`app` opcional en la query). Responde 401, 403 o 404 según la política de la vista. |

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `login` | texto | — |
| `loginEndpoint` | texto | — |
| `errorHtml` | texto | — |
| `loginHtml` | texto | — |
| `cache` | sí/no | — |

### Banderas de las entidades

Este plugin no guarda datos: no tiene banderas de entidad.

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 1: `GET /views/{nombre}` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-figura
{"tipo":"iswc-component-diagram","src":"adjuntos/diagramas/sis-vistas-01.json","alt":"Diagrama component-diagram 1 de sis-vistas","atributos":"diagram-style=paradigm","ancho":934,"alto":192}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### vista · `GET /views/{nombre}`

---

```iswc-figura
{"tipo":"iswc-flowchart","src":"adjuntos/diagramas/sis-vistas-02.json","alt":"Diagrama flowchart 2 de sis-vistas","tab":"Enriquecido","atributos":"diagram-style=paradigm animation=flow color=viewer","ancho":960,"alto":463}
```

```iswc-figura
{"tipo":"iswc-sequence","src":"adjuntos/diagramas/sis-vistas-03.json","alt":"Diagrama sequence 3 de sis-vistas","tab":"Secuencia","atributos":"diagram-style=paradigm color=viewer","ancho":960,"alto":788}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { vistasServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";

const vistas = createServer(vistasServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [vistas] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { vistasPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";

const vistas = createClient(vistasPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
```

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

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.
- Nombres anteriores de esta hoja (siguen valiendo como enlaces): `260-Vistas-roles-y-JWT`.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-vistas/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
