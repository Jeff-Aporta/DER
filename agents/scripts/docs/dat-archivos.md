## Qué resuelve

Guarda archivos y carpetas como un disco, con URLs firmadas para descargar y la posibilidad de colgar un archivo de cualquier registro de la app.

Carpetas y archivos como en un sistema de ficheros, con CRUD, árbol, URLs firmadas y relación libre con cualquier tabla. DER no conoce ningún servicio de almacenamiento: el consumidor vincula un `AlmacenArchivos` con `subir`, `bajar` y `borrar`, y puede cambiarlo sin tocar nada más.

## Cuándo usarlo

- Tu app guarda archivos y carpetas como en un disco, con URLs firmadas para descargar.
- Quieres colgar un archivo de cualquier registro de la app.
- Piensas cambiar de servicio de almacenamiento sin tocar el resto.

## Configuración

| Clave | Default | Qué es |
|---|---|---|
| `secret` | — | firma de las URLs (`env:`) |
| `ttlSeg` | 900 | vida de una URL firmada |
| `maxMb` | 30 | tamaño máximo sin política |

## Permisos y seguridad

## Rutas

## Ejemplos

### Ejemplos de uso

- **Adjuntos de un chat**: `origin` = el plugin del chat e `idorigin` = el id del mensaje; el mensaje guarda el `iarchivo` y la URL.
- **Foto de perfil**: `origin` = la app e `idorigin` = el usuario; la foto anterior se borra con `olvidarDe` antes de guardar la nueva.
- **Archivos con caducidad**: con el almacén en disco (`discoAlmacen`) y su purga (`purgarDisco`), los objetos viejos se borran solos; la app renueva la URL firmada cada vez que la muestra.

## Detalle y reglas

### Entidades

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

### Flujo de una subida

[![Flujo de una subida](../../../docs/999-Adjuntos/010-Diagramas/subida-archivo.svg)](../../../docs/999-Adjuntos/010-Diagramas/subida-archivo.svg)

La clave queda `<prefijo>/<año>/<mes>/<uuid>-<nombre seguro>`.

Las rutas del plugin se escriben en el JSON transversal con los **comodines** de la gramática (`@ # $ %`): el espacio de
nombres del plugin (`@name`, `@singular`, `@plural`) y el de cada entidad (`@<clave>#plural`). Un comodín NO cambia la
URL servida: sólo la compacta, y **todos son opcionales**. La gramática completa está en
[[030-Entidades-y-rutas#los-comodines-de-las-rutas|Los comodines de las rutas]].

### Descarga

`publico(fila, ctx)` da una URL `archivos/s/descarga?clave=&exp=&sig=` firmada con HMAC-SHA256 y `ttlSeg` de vida (900 por defecto). Es pública para que sirva en `<img>` y `<audio>`, que no mandan `Authorization`.

### Para un explorador de archivos

`GET archivos/s/arbol[?icarpeta=]` devuelve `{ carpeta, carpetas, archivos }` ya filtrado por lo que la sesión puede ver (el `icarpeta` de la query es el id en base 36 de la carpeta; sin él, la raíz). Con eso, `mover` y el CRUD de carpetas, un web component puede pintar carpetas y archivos sin más endpoints.
