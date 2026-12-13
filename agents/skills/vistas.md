---
title: "Skill: vistas (plantillas por CDN servidas en /views)"
tags: [der, skills]
aliases: [vistas]
---

# Skill: vistas — plantillas HTML por CDN servidas en `GET /views/<nombre>`

[[transversales/der/agents/skills/README|← temario]] · código: `src/03-plugins/01-sistema/sis-vistas/` · spec: `agents/specs/VISTAS-TEMPLATE-ROLES-JWT.md` · relacionadas: [[roles|roles.md]], [[identity|identity.md]]

## La frontera

DER **sólo da el soporte**: cargar la plantilla por CDN (fijada a SHA, con caché), sustituir `{{variables}}`
escapadas, servir el HTML por endpoint y aplicar la política que **inyecta la app**. Las vistas
(`<vista>.template.html`, hechas con componentes ISWC) viven en el repo de vistas; la política (quién entra) y
las variables (qué datos) son de la app. Nunca lógica de negocio ni vistas dentro de DER.

## Plantillas (sin plugin)

```ts
import { cargarTemplate, renderTemplate, esVariableFaltante } from "@Jeff-Aporta/DER/plugins/sis-vistas/client";

const html = await cargarTemplate({ url: "https://cdn.jsdelivr.net/gh/org/vistas@main/views/panel.template.html", sha: "<sha40>" });
const pagina = renderTemplate(html, { titulo: "Panel", app_id: 7 });   // {{titulo}} en texto, app-id="{{app_id}}" en atributos
```

- `cargarTemplate({ url, sha?, cache?, fetch? })`: con `sha`, la ref de jsdelivr (`@main`) se cambia por el SHA (o
  se añade) y un marcador `{sha}` se sustituye. Caché en memoria por URL resuelta (`cache: false` la salta;
  `limpiarCacheTemplates()` la vacía). Un status no 2xx lanza.
- `renderTemplate(html, vars)`: `{{ nombre }}` (letras, dígitos, `_ . -`). Todo valor se escapa (`& < > " ' \``):
  no hay inyección ni en texto ni en atributos. Si falta una variable lanza `VariableFaltanteError`
  (`codigo: "variable_faltante"`, `variable`, `variables`); `esVariableFaltante(e)` es la guarda.

## El plugin (`GET /views/<nombre>`, ruta de raíz)

```ts
import { vistasServer } from "@Jeff-Aporta/DER/plugins/sis-vistas";

const vistas = createServer(vistasServer, {
  db,
  cfg: { login: "/login", loginHtml: "https://…/login.html" },  // opcional: sin sesión → 302 a /login?volver=…
  services: {
    vistas: [{
      nombre: "admin-agentes",
      template: { url: "https://cdn.jsdelivr.net/gh/org/iswc-views@main/views/admin-agentes.template.html", sha: "<sha40>" },
      acceso: "protegido",
      politica: (sesion, app) => tieneRolGlobal(sesion, "root") || (app !== null && tieneRolEnApp(sesion, app, "admn_main")),
      vars: ({ sesion, app }) => ({ titulo: "Agentes", app_id: app ?? "", app_nombre: "…", api_base: "/api" }),
    }],
    enriquecer: (s) => roles["conRoles"](s),    // opcional: añade los roles a la sesión antes de la política
  },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles, vistas] });
vistas["registrar"]({ nombre: "doc", template: { url, sha }, acceso: "publico" });   // también en caliente
```

| Caso | Respuesta |
|---|---|
| vista inexistente | 404 HTML |
| pública | 200 HTML (`cache-control: no-store`) |
| protegida sin sesión | 302 a `cfg.login?volver=<ruta>`; si no hay `cfg.login`, 401 con el HTML de `cfg.loginHtml` (el que trae el consumidor, con `{{status}}`, `{{mensaje}}` y `{{endpoint}}`); si tampoco lo hay, 401 mínimo de texto (`401 Necesitas iniciar sesión`) |
| protegida, la política dice no | 403 HTML |
| falta una variable | 500 con el nombre de la variable |

- El servidor NO escribe HTML: las páginas las trae el CONSUMIDOR por URL (`cfg.loginHtml` y `cfg.errorHtml`); sin
  esas URLs, la respuesta es mínima y sin HTML.
- `app` = `vista.app` (fija) o `?app=` de la query. La política recibe `(sesion, app)`.
- La sesión la pone la puerta `extract` del registro (identidad: JWT por `Authorization: Bearer` o por la cookie
  de sesión, ver [[identity|identity.md]]). La ruta es `public` en el router: el plugin aplica el acceso por vista.
- Ops en proceso: `registrar(vista)`, `vistas()`, `renderizar(vista, ctx)`.
- Pruebas: `tests/plugins/sis-vistas/vistas.test.ts`.

## La ruta: literal y a propósito

La única ruta del plugin (`rootPaths.vista`) se escribe **literal**: `views/{nombre}`. Su primer segmento NO es el
espacio de nombres del plugin (éste es "vistas": `vistas/{nombre}`), porque la URL `/views/<nombre>` es pública y
servida desde la raíz del origen: cambiarla rompería a los.front y a los enlaces ya publicados. Con UNA sola ruta no
hay prefijo compartido que compactar, así que el plugin **no declara alias**.

```ts
// src/03-plugins/01-sistema/sis-vistas/index.ts
rootPaths: { vista: { method: "GET", path: "views/{nombre}", security: "public", ... } }
```

- **Los comodines son OPCIONALES**: un `path` literal y extenso sigue siendo válido y sirve lo mismo (la gramática
  completa está en la skill `plugins.md` y en la spec `50-plugins.md`, W-PLG-148). El detector del gate, por eso, sólo
  señala lo que se puede compactar **sin cambiar la URL servida**.
