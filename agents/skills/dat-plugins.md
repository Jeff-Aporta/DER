---
title: "Skill: dat-plugins (el registro de plugins)"
tags: [der, skills]
aliases: [dat-plugins, registro-plugins]
---

# Skill: dat-plugins (el registro de plugins)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/dat-plugins.md`

## Qué es

El registro de los **plugins transversales que una app adopta**. Cada plugin entra por su **manifiesto** (qué es, de
dónde sale, qué hash tiene su contenido y a qué apps se concede) y el servidor **verifica la integridad** de lo que
llega antes de admitirlo:

- **Público**: necesita su `url` y su `sha` (40 hex: el commit exacto) y su `hash` (sha-256 del contenido).
- **Privado**: lo expone una app (`api` o `url`) y **exige el token de esa app** (un JWT HS256 con `tipo: "app"`).
- El contenido se **verifica** contra el hash ANTES de registrarlo: si no coincide, no se carga (400).

Es TRANSVERSAL: no sabe qué plugins existen ni de qué son; sólo sabe que un plugin se identifica por su manifiesto y
que su contenido no puede cambiar por debajo de la mesa.

## Montar

```ts
const plugins = createServer(pluginsServer, {
  db,
  cfg: { secreto: "env:PLUGINS_SECRET", apps: { "mi-app": ["wompi"] } },
  services: { auditoria },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [plugins] });
await router.seed();
```

Cliente:

```ts
const plugins = createClient(pluginsPlugin, { baseUrl: "/api", headers: { authorization: `Bearer ${tokenDeApp}` } });
await plugins.cargar({ nombre: "wompi", origen: "publico", url: "https://cdn…/plugin.json", sha: "…", hash: "…", contenido: "…" });
```

## Tabla

| tabla | columnas |
|---|---|
| `dat_plugins` | `nombre` (pk), `origen` (`publico`/`privado`), `url`, `api`, `sha`, `hash`, `ruta`, `apps` (JSON), `expuesto`, `protegido`, `fhcre`, `fhmod` |

La tabla **no** se publica por CRUD: se toca por las rutas del plugin (`plugins/cargar`, `plugins/consultar`,
`plugins/listar`).

## Reglas

- El **manifiesto** es lo único que se acepta: `{ nombre, origen, url | api, sha, hash, ruta, apps, expuesto, protegido }`.
- Lo **público** necesita `url` y `sha` (40 hex): sin pin no se carga (lo que se carga podría cambiar sin que nadie lo note).
- Lo **privado** necesita `url` o `api`, y **siempre** queda protegido: un usuario humano no carga un plugin privado (401).
- Los **permisos** están cerrados por defecto: `cfg.apps` dice qué app puede cargar qué plugin (lo que no está, no se puede).
  El manifiesto dice a qué apps se concede ese plugin (si su lista está vacía, no se restringe).
- El **token de una app** es un JWT HS256 con `tipo: "app"` y `app`; lo emite el **consumidor** (con su propia puerta)
  con el verbo `emitirTokenApp`. El usuario nunca lo obtiene.
- La **ruta** del plugin (dentro de su carpeta) se valida con la regla del núcleo (`rutaSegura`, la del CDN): no puede
  ser absoluta ni llevar `..`.
- Cada carga queda **auditada** (si el consumidor ofrece el servicio `auditoria`): la acción, la app y el plugin.

## Cómo lo adopta una app (el caso `muestralo-wompi-api`)

`muestralo-wompi-api` publica el plugin `wompi` y su **manifiesto** (el mismo patrón que `scripts/plugins.json` del
kit):

```json
{ "plugins": [{ "app": "muestralo-wompi-api", "repo": "Jeff-Aporta/muestralo-wompi", "rama": "main", "prefijo": "wompi", "privado": true, "sha": "<40 hex>", "tags": ["pagos"], "manifiesto": "plugin.json", "ruta": "dist/plugin.js", "loader": "dist/loader.js" }] }
```

La app que lo consume (el CRM, por ejemplo) lo **carga por el manifiesto**, no por un `import` suelto:

1. pide el manifiesto a `muestralo-wompi-api` (o lo tiene en su configuración);
2. llama a `POST plugins/cargar` con `{ nombre, origen, url | api, sha, hash, … }` y **su token de app**;
3. el servidor verifica el hash, mira los permisos (`cfg.apps`) y registra el plugin;
4. a partir de ahí, `GET plugins/consultar?nombre=wompi` dice de dónde salió, con qué hash y quién lo autorizó.

Ventaja: el plugin deja de ser un `import` clavado en el código y pasa a ser una **decisión verificable** (hash, SHA y
permiso), auditable y revocable (basta con quitar el plugin de `cfg.apps`).

## Ver también

- [[transversales/der/agents/skills/plugins|plugins.md]] (la anatomía de un plugin JSON).
- [[transversales/der/agents/skills/cdn|cdn.md]] (servir por HTTP las carpetas de un plugin: la `rutaSegura` es la misma).
- `docs/050-Plugins/dat-plugins.md` (la hoja completa).
