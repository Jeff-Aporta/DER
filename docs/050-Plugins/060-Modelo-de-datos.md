---
title: Modelo de datos de los plugins
Estado: vigente
Autor: 
tags: [plugins, diagramas, der, auditoria, seguridad, embeddings]
aliases: [Modelo-de-datos, modelo-de-datos]
---

# Modelo de datos de los plugins

## Relaciones

- `dat_archivos.icarpeta` → `dat_carpetas.icarpeta`; `dat_carpetas.ipadre` → `dat_carpetas.icarpeta` (árbol).
- **Relación libre:** `dat_archivos.origin` + `dat_archivos.idorigin` apuntan a una fila de cualquier tabla (`ops_errores` / `<ierror>`). No se dibuja como FK porque no lo es.
- **Propiedad:** `propietario_tipo` + `propietario`: un usuario, una página con su ruta o nadie. Tampoco es FK.
- `ops_penalizaciones` no se relaciona con nada: su `id` es el vector (`errores:ip:<ip>`, `errores:global`).

## Auditoría común

`dat_archivos`, `dat_carpetas` y `ops_errores` esparcen `COLUMNAS_AUDITORIA`: `propietario_tipo`, `propietario`, `apporigin`, `iporigin`, `fhcre`, `fhmod`.

## Modelo completo (todos los plugins)

![[er/der.svg]]

[Diagrama entidad-relación de todo el modelo de los plugins (SVG)](../999-Adjuntos/er/der.svg).

## Archivos, errores y penalizaciones

[![Archivos, errores y penalizaciones](../999-Adjuntos/010-Diagramas/er-reportes.svg)](../999-Adjuntos/010-Diagramas/er-reportes.svg)

## Identidad y permisos

[![Identidad y permisos](../999-Adjuntos/010-Diagramas/er-seguridad.svg)](../999-Adjuntos/010-Diagramas/er-seguridad.svg)

## Embeddings

[![Embeddings](../999-Adjuntos/010-Diagramas/er-embeddings.svg)](../999-Adjuntos/010-Diagramas/er-embeddings.svg)
