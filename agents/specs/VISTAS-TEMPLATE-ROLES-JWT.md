# Vistas ISWC por template, roles globales/por app y JWT 48 h (encargo del autor, 6-dic-2026)

Origen: el modal "Administradores" del panel 4399 es demasiado complejo (lista todos los admins). El autor
pide un sistema GENERAL y TRANSVERSAL para servir paneles front (vistas ISWC) desde endpoints de una API,
públicos o protegidos, con roles globales y por app, y JWT de 48 h. Primer caso: el panel del agente
administrador de UNA app. Futuros: swagger, documentación.

## Principios (no negociables)

1. **DER solo añade SOPORTE** (carga de templates por CDN, sustitución de variables, servir HTML por EP,
   política de acceso enchufable, JWT, roles). **Nunca lógica de negocio en DER** ni vistas dentro de DER.
2. **Las vistas ISWC viven en otros repos** (repo de vistas ISWC, servido por CDN con SHA pineado), cada
   una como `<viewname>.template.html`, construida SOLO con componentes ISWC.
3. **Sustitución**: `{{var_name}}` en texto y en atributos de componentes. Valores escapados para HTML
   por defecto (sin inyección). La vista se envía como string HTML completo.
4. **Público o protegido**: cada vista declara `acceso: 'publico' | 'protegido'`. Si es protegida, la
   POLÍTICA de acceso la define cada app (función/config inyectada), no DER.
5. **Tipado fuerte**: tipos en `schemas.ts`, Zod para los contratos, sin `any`/`as unknown`
   (`dsh-agentes/agents/specs/TIPADO-FUERTE.md`).

## Contrato DER (lo implementa el encargo DER)

- `cargarTemplate({ url, sha?, cache? }) -> Promise<string>`: trae `<view>.template.html` por CDN (jsdelivr
  con SHA) con caché en memoria.
- `renderTemplate(html, vars: Record<string, string | number | boolean>) -> string`: sustituye `{{nombre}}`
  (texto y atributos), escapa, y falla con error tipado si falta una variable requerida.
- Ruta/plugin transversal para servir vistas: la app registra vistas
  `{ nombre, template: { url, sha }, acceso, vars: (ctx) => Promise<Record<…>>, politica?: (sesion, app) => boolean }`
  y DER expone `GET /views/<nombre>` (HTML) con la política aplicada (401 sin sesión, 403 sin permiso; login
  redirige o devuelve la página de login genérica).
- **Roles**: dos sistemas separados y transversales:
  - **Globales** (del sistema): p.ej. `root`. Viven en la sesión/usuario global.
  - **Por app**: p.ej. `admn_main`, `usr_cli` — un usuario puede ser `admn_main` en una app y `usr_cli`
    en otra. DER ofrece el modelo (usuario ↔ app ↔ rol) y helpers `tieneRolGlobal`, `tieneRolEnApp`; los
    nombres concretos de roles los define cada app.
- **JWT**: login emite JWT con vigencia 48 h (configurable), renovable; durante 48 h no se vuelve a pedir
  login. Debe servir a cualquier API sobre DER.
- **Folderización de `src/03-plugins`**: subcarpetas NUMERADAS por categoría (p.ej. `01-sistema/`,
  `02-comunicacion/`, `03-datos/`, `04-integraciones/`…, definidas según los prefijos actuales `sis-`,
  `com-`…), con imports, exports de `deno.json`, docs y tests actualizados. Legible para humanos.

## Contrato de la vista (lo implementa el encargo ISWC)

- Repo de vistas ISWC (nuevo `iswc-views` como plugin en `iswc-full/base/`, o el que dicten los docs de
  iswc-full): `views/admin-agentes.template.html`.
- Layout: ocupa el viewport completo, organizado con el **split panel de ISWC** (redimensionable). Muestra
  SOLO el administrador de la app indicada (`{{app_nombre}}`), NUNCA otros admins. Paneles: estado del
  admin y del vigilante (con cuenta atrás), chat del admin (48 h), chat del vigilante, errores sin atender.
- Datos en vivo: la vista consulta por fetch/WebSocket un EP JSON de la misma app (`{{api_base}}`,
  `{{app_id}}`) con el JWT de la sesión.
- Variables mínimas: `{{app_nombre}}`, `{{app_id}}`, `{{api_base}}`, `{{titulo}}`.

## Aplicación (encargo posterior, tras DER + vista)

- muestralo-api expone `GET /views/admin-agentes` protegido: entran los **root** globales y los
  **admn_main** de esa app. Usuario root inicial: `3107257814` (seed/config, nunca en código de DER).
- Se empaqueta como componente consumible en muestralo-api / muestralo-api-utils para el resto de APIs.
- El panel 4399 sustituye su modal "Administradores" por este panel (una app a la vez).
