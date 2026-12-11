---
title: Plugins de DER · mapa de la documentación
tags: [plugins, der, mapa]
aliases: [plugins, mapa-de-plugins]
---

# Plugins de DER

En `src/` solo hay código. La documentación de cada plugin vive en `docs/050-Plugins/<plugin>.md` y se lee en el visor único (`docs/index.html`).

## Regla de la anatomía: un plugin tiene `fns.ts` O `fns/`, nunca los dos

El catálogo de funciones de un plugin tiene **una sola forma**:

- **`fns.ts`**: un único archivo con toda la lógica del plugin (el caso pequeño).
- **`fns/`**: una carpeta con los archivos sueltos, repartidos por tema y con nombre claro en kebab
  (`fns/sesion.ts`, `fns/token.ts`, `fns/consultas.ts`…), **sin barrel** (no hay `fns/index.ts`: cada import va
  directo al archivo que necesita) y sin subcarpetas.

**Nunca conviven las dos.** Si hay carpeta, todo el catálogo queda dentro de ella (y `fns.ts` se borra); si no hay
carpeta, todo está en un único `fns.ts`. Un plugin con las dos formas es un **hallazgo** del detector
`estructura-plugin` (`tools/auditar-der/detector-estructura-plugin.mjs`): `deno task auditar` lo reporta y el gate
falla (`tests/arch/estructura-plugin.test.ts` es bloqueante).

> **El canal de bots ya no está en DER**: los plugins `canal` (referencia) y `canal-vps` (canónico) se mudaron al repo
> público `Jeff-Aporta/deno-utils` (`plugins/canal/` y `plugins/canal-vps/`). La entrada es [[transversales/der/docs/050-Plugins/100-Canal|100-Canal]].

| Carpeta | Título | Dominio | Hoja |
|---|---|---|---|
| `02-identidad/id-identity/` | Identidad | identidad y acceso | [[id-identity]] |
| `02-identidad/id-permisos/` | Permisos (RBAC) | identidad y acceso | [[id-permisos]] |
| `02-identidad/id-roles/` | Roles globales y por app | identidad y acceso | [[id-roles]] |
| `03-comunicacion/com-mensajes/` | Mensajes | comunicación | [[com-mensajes]] |
| `03-comunicacion/com-reacciones/` | Reacciones | comunicación | [[com-reacciones]] |
| `03-comunicacion/com-calificaciones/` | Calificaciones | comunicación | [[com-calificaciones]] |
| `03-comunicacion/com-notificaciones/` | Notificaciones | comunicación | [[com-notificaciones]] |
| `03-comunicacion/com-atencion/` | Atención omnicanal | comunicación | [[com-atencion]] |
| `05-operacion-y-pagos/pag-pagos/` | Pagos | pagos | [[pag-pagos]] |
| `05-operacion-y-pagos/ops-tks/` | Tiquetes | operación y soporte | [[ops-tks]] |
| `01-sistema/sis-errores/` | Errores | sistema | [[sis-errores]] |
| `05-operacion-y-pagos/ops-penalizaciones/` | Penalizaciones | operación y soporte | [[ops-penalizaciones]] |
| `04-datos/dat-archivos/` | Archivos | datos | [[dat-archivos]] |
| `04-datos/dat-embeddings/` | Embeddings | datos | [[dat-embeddings]] |
| `04-datos/dat-cdn/` | CDN | datos | [[dat-cdn]] |
| `04-datos/dat-cuturl/` | Acortador de URLs | datos | [[dat-cuturl]] |
| `04-datos/dat-rag/` | RAG (índice compartido) | datos | [[dat-rag]] |
| `01-sistema/sis-vistas/` | Vistas por plantilla | sistema | [[sis-vistas]] |
| `01-sistema/sis-apps/` | Apps | sistema | [[sis-apps]] |
| `01-sistema/sis-mcp/` | MCP (Model Context Protocol) | sistema | [[sis-mcp]] |
| `01-sistema/sis-voz/` | Voz | sistema | [[sis-voz]] |
| `01-sistema/sis-websocket/` | WebSocket | sistema | [[sis-websocket]] |
