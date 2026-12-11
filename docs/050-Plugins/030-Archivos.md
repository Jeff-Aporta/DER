---
title: Gestión de archivos: carpetas, archivos y almacén del consumidor
Estado: vigente
Autor: 
tags: [plugins, archivos, carpetas, almacen, auditoria]
aliases: [Archivos, archivos]
---

# Gestión de archivos

Carpetas y archivos como en un sistema de ficheros, con CRUD, árbol, URLs firmadas y relación libre con cualquier tabla. DER no conoce ningún servicio de almacenamiento: el consumidor vincula un `AlmacenArchivos` con `subir`, `bajar` y `borrar`, y puede cambiarlo sin tocar nada más.

## Entidades

| Entidad | Tabla | Columnas propias | pk |
|---|---|---|---|
| `carpetas` | `dat_carpetas` | `icarpeta`, `ipadre`, `nombre`, `ruta` | `icarpeta`: texto en base 36 (`b36`) |
| `archivos` | `dat_archivos` | `iarchivo`, `icarpeta`, `nombre`, `clave`, `mime`, `bytes`, `ancho`, `alto`, `duracion`, `origin`, `idorigin` | `iarchivo`: texto en base 36 (`b36`) |

Las dos llevan las columnas de auditoría: `propietario_tipo`, `propietario`, `apporigin`, `iporigin`, `fhcre` y `fhmod`.

**Ids en base 36:** las pk `icarpeta` e `iarchivo` son **texto** con la bandera `b36`: las **genera el motor** (un contador
por entidad) y guarda el número en base 36 (`1`, `2`… `9`, `a`… `z`, `10`…), así que el cliente nunca las manda. Son las
que van en la URL (`archivo/{iarchivo}`, `archivos/carpeta/{icarpeta}`) y las que se filtran y ordenan por la **secuencia
numérica** (el texto base 36 no ordena: `"10"` va antes que `"9"`). Las FKs siguen al mismo tipo: `dat_archivos.icarpeta`
(apunta a `dat_carpetas.icarpeta`) y `dat_carpetas.ipadre` (el árbol) son texto.

**Relación libre:** `origin` nombra la tabla u origen y `idorigin` la fila (`errores` / `h`, el id del error en base 36). Índice por `(origin, idorigin)`. No hay FK rígida: cualquier tabla presente o futura se relaciona sin migrar.

**Propiedad:** el dueño puede ser un usuario, una página (`propietario_tipo: "pagina"`, con su ruta) o nadie.

## Flujo de una subida

[![Flujo de una subida](../999-Adjuntos/010-Diagramas/subida-archivo.svg)](../999-Adjuntos/010-Diagramas/subida-archivo.svg)

La clave queda `<prefijo>/<año>/<mes>/<uuid>-<nombre seguro>`.

Las rutas del plugin se escriben en el JSON transversal con los **comodines** de la gramática (`@ # $ %`): el espacio de
nombres del plugin (`@name`, `@singular`, `@plural`) y el de cada entidad (`@<clave>#plural`). Un comodín NO cambia la
URL servida: sólo la compacta, y **todos son opcionales**. La gramática completa está en
[[transversales/der/agents/skills/plugins|plugins.md]].

## Descarga

`publico(fila, ctx)` da una URL `archivos/s/descarga?clave=&exp=&sig=` firmada con HMAC-SHA256 y `ttlSeg` de vida (900 por defecto). Es pública para que sirva en `<img>` y `<audio>`, que no mandan `Authorization`.

## Para un explorador de archivos

`GET archivos/s/arbol[?icarpeta=]` devuelve `{ carpeta, carpetas, archivos }` ya filtrado por lo que la sesión puede ver (el `icarpeta` de la query es el id en base 36 de la carpeta; sin él, la raíz). Con eso, `mover` y el CRUD de carpetas, un web component puede pintar carpetas y archivos sin más endpoints.

## Configuración

| Clave | Default | Qué es |
|---|---|---|
| `secret` | — | firma de las URLs (`env:`) |
| `ttlSeg` | 900 | vida de una URL firmada |
| `maxMb` | 30 | tamaño máximo sin política |

## Como lo usa el CRM (api-crm)

- **Subidas del chat**: origen `atencion`, `idorigin` = id del mensaje o del chat; el mensaje guarda
  `{ iarchivo, url, nombre, mime, bytes, duracion?, transcripcion? }` en su contenido.
- **Avatares**: origen `crm-avatar`, `idorigin` = `iusuario`; la foto anterior se olvida con `olvidarDe` antes de
  guardar la nueva.
- **Vida**: 30 dias en disco (`discoAlmacen` + `purgarDisco`). Por eso el API **renueva la firma** cada vez que abre
  el chat (`GET /api/adjuntos/url`) y guarda el texto de las notas en la base principal (no depende del audio).
- **ZIP**: `POST /api/adjuntos/zip` comprime varios adjuntos ya subidos, opcionalmente cifrado con la clave = el
  telefono E.164 del usuario que lo manda.
