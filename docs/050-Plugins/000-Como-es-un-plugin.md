---
title: Cómo es un plugin
tags: [plugins, der]
aliases: [plugins, como-es-un-plugin]
---

# Cómo es un plugin

Un plugin de DER es una capacidad que se repite en muchas apps (los usuarios, los permisos, los mensajes, los pagos…) escrita **una sola vez**, como un JSON que dice qué entidades tiene, qué rutas publica y qué configuración acepta. La app lo monta con una línea y obtiene las tablas, el API y el cliente tipado.

## Los dominios

Cada plugin pertenece a un dominio, y el prefijo del dominio está en su carpeta y en sus tablas: al ordenar la base, todo lo de un dominio queda junto.

| Prefijo | Dominio | Plugins |
|---|---|---|
| `id-` | identidad y acceso | [[id-identity]], [[id-permisos]], [[id-roles]] |
| `com-` | comunicación | [[com-mensajes]], [[com-reacciones]], [[com-calificaciones]], [[com-notificaciones]], [[com-atencion]] |
| `pag-` | pagos | [[pag-pagos]] |
| `ops-` | operación y soporte | [[ops-tks]], [[ops-penalizaciones]] |
| `dat-` | datos | [[dat-archivos]], [[dat-embeddings]], [[dat-cdn]], [[dat-cuturl]], [[dat-rag]] |
| `sis-` | sistema | [[sis-apps]], [[sis-errores]], [[sis-disparadores]], [[sis-historial]], [[sis-voz]], [[sis-vistas]], [[sis-mcp]], [[sis-websocket]] |

## Montarlo

El mismo JSON sirve en los dos lados:

```ts
// En el servidor: las tablas, las rutas y la lógica
const mensajes = createServer(mensajesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();   // crea o actualiza las tablas

// En el cliente: los mismos nombres, tipados y validados antes de salir a la red
const mensajes = createClient(mensajesPlugin, { baseUrl: "/api", headers: auth.headers });
```

La configuración se valida al crear el servidor: lo que no declares toma su valor por defecto y una clave desconocida es un error.

## Lo que comparten todos

- **Rutas.** El CRUD de cada entidad lo da el núcleo; el plugin solo añade sus procedimientos propios. Las rutas se escriben con comodines que no cambian la URL servida, solo la compactan: ver [[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].
- **Permisos.** Ningún plugin trae su propio sistema de roles: todos piden acciones y las resuelve [[id-permisos]] (con los roles base `root`, `admin` y `auditor` más los que declare la app).
- **Eventos en vivo.** Los avisos al navegador viajan por [[sis-websocket]], con el mismo contrato en el servidor y en el cliente.

## Herméticos

La carpeta de un plugin se puede copiar a otro repositorio sin tocar nada de fuera:

- desde fuera solo se importan sus entradas públicas: `index.ts` (todo) y `client.ts` (lo del navegador);
- un plugin no usa las clases de otro: lo referencia por el nombre de su entidad y sigue funcionando si ese otro no está;
- el núcleo no conoce los plugins: lo que necesita de cada uno lo lee de su JSON.

## Qué va en un plugin y qué no

Va aquí lo **transversal**: el modelo, las rutas y el contrato que sirven a cualquier negocio. Lo **particular** de una app (sus campos, sus estados, sus reglas, sus textos) se queda en la app, con la configuración (`cfg`) y los ganchos `pre*`/`post*` del CRUD. Si algo solo lo necesita una app, no es un plugin.
