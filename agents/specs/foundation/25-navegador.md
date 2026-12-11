---
title: "25 — Motor de navegador: datos en el navegador (IndexedDB)"
tags: [der, specs]
aliases: [navegador]
---

# 25 — Motor de navegador: datos en el navegador (IndexedDB)

Área `NAV`. El motor de datos del frente: las MISMAS entidades y schemas que el servidor, pero guardados en el
navegador (IndexedDB, con `localStorage` como respaldo). Un frente puede trabajar con datos sin API.

## 1. WHAT

### Definición y aislamiento

- **[W-NAV-01]** El motor se construye con un nombre de base (`base`): es el namespace de la app. Dos bases distintas
  no comparten datos (ni tablas, ni secuencias, ni caducidades).
- **[W-NAV-02]** Las entidades se definen con el MISMO schema y el mismo plural que el servidor (la definición de DER
  sirve tal cual): el motor resuelve las columnas persistidas, las virtuales, las pks y las columnas de `list()` con las
  mismas reglas del servidor.
- **[W-NAV-03]** Al abrir, el motor crea lo que falte (los stores de cada entidad y los internos) y **migra** si el
  schema cambió: cada fila gana las columnas nuevas (a `null`) y conserva las suyas. La migración se decide por la
  versión y por la huella del schema (cambia si cambia una columna, su tipo o sus banderas).

### CRUD y consulta

- **[W-NAV-04]** El motor ofrece `insertar`, `insertarVarios`, `obtener`, `actualizar`, `eliminar`, `limpiar`, `listar`,
  `consultar` y `purgar` por entidad (su plural). `obtener` y `actualizar` y `eliminar` reciben los valores de la pk
  (uno por pk, en el orden del schema). `actualizar` no cambia la pk. `limpiar` vacía la tabla y dice cuántas quitó.
- **[W-NAV-05]** `listar` devuelve las columnas que marcan `listar` (en su orden; si ninguna marca, todas las
  persistidas): lo mismo que el `list()` del servidor.
- **[W-NAV-06]** `consultar` acepta la consulta de DER: `where` (los operadores `eq ne gt gte lt lte in nin between
  like ilike contains startsWith endsWith isNull` y los lógicos `$and $or $not`), `select`, `orderBy` (`"campo"`,
  `"-campo"`, `{ field, dir }`) y `page`/`pageSize` (1-based; el tamaño por defecto es el de la entidad y el tope su
  `maxPageSize`). Una consulta inválida (columna que no existe, operador desconocido, `page` menor que 1) es un error.
- **[W-NAV-07]** Cada operación es atómica: si algo falla, no queda nada a medias (la fila, su secuencia y su
  caducidad).

### Secuencias

- **[W-NAV-08]** Las columnas con `sequence` se rellenan al insertar si el valor no viene (un valor explícito manda).
  El formato es el del servidor: misma base (2..36, 10 por defecto), mismo `pattern` (`"FAC-{n:5}"` → `FAC-00001`),
  mismo `mayus`, mismo `start` e `increment`.
- **[W-NAV-09]** El contador es persistente: vive en el almacén (no se recalcula desde las filas), así que sobrevive a
  una recarga y un consecutivo no se repite aunque su fila se purgue.
- **[W-NAV-10]** Con `scope`, el consecutivo es por grupo: el siguiente es el mayor número ya quemado en ese grupo más
  el `increment` (si el grupo está vacío, el `start`), leído en la base de la secuencia. El contador de cada grupo es
  independiente.

### Caducidad

- **[W-NAV-11]** La caducidad es opcional: por tabla (los milisegundos que vive una fila) y por fila (la fila decide
  cuándo caduca; manda sobre la de la tabla). Una fila caducada no sale en las lecturas.
- **[W-NAV-12]** `purgar` borra las filas caducadas (y sus anotaciones) y dice cuántas quitó. El motor purga al abrir.

## 2. HOW débil

- **[HW-NAV-01]** El almacén es un puerto (abrir, transacción, cerrar): IndexedDB y `localStorage` son dos
  implementaciones del mismo contrato.
- **[HW-NAV-02]** El motor no depende de nada de Node: el IndexedDB es el nativo del navegador.

## 3. HOW fuerte

- **[HS-NAV-01]** Archivos: `src/02-controllers/navegador/{schemas,almacen,almacen-indexeddb,consulta,secuencias,motor,index}.ts`.
  Exportes (los que tienen consumidor; el repo no admite exports muertos): `crearMotorNavegador`, `MotorNavegador`,
  `huellaDe`, `crearAlmacen`, `crearAlmacenIndexedDb`, `siguienteSecuencia`, `normalizarOrden`, `validaWhere`,
  `cumpleWhere`, `ordenaFilas`, `paginaFilas`, `seleccionaCampos`, los tipos de `schemas.ts` y las tablas internas
  (`TABLA_SECUENCIAS`, `TABLA_CADUCIDAD`, `TABLA_META`).
- **[HS-NAV-02]** El FORMATO de la secuencia (base, `pattern`, `mayus`) tiene UNA sola implementación: la del módulo
  común `src/00-common/secuencias.ts`, que usan el servidor y el navegador.
- **[HS-NAV-03]** El bundle ESM del navegador se publica versionado, como el de `public-controllers`:
  `src/02-controllers/navegador/navegador.js` (lo construye `deno task navegador:bundle`) y se consume por CDN con el
  SHA de DER.
- **[HS-NAV-04]** Las tablas internas del motor son `__secuencias` (los contadores), `__caducidad` (las caducidades) y
  `__meta` (la versión y la huella del schema).

## 6. Pruebas

- CRUD completo por entidad (alta con secuencia, lectura por pk, cambio, borrado y el borrado de una fila que no está).
- Consulta: filtros (los operadores y los lógicos), orden ascendente y descendente, paginación y `select`.
- Secuencias: los casos del servidor (`tests/server/sequences.test.ts`): global con inicio, con patrón, por ámbito
  (numérica y con patrón), el valor explícito que manda y la secuencia que sigue su curso; y las bases 2..36 (pk en
  base 36, ámbito en base 16 con patrón, quemada como texto).
- El contador sobrevive a una recarga (no se repite un consecutivo).
- Caducidad por tabla y por fila, y la purga.
- Aislamiento: dos bases no se pisan.
- Migración: al cambiar el schema, las filas viejas ganan las columnas nuevas.
- Respaldo: sin IndexedDB el motor funciona con `localStorage`.
- E2E en Edge headless: una página crea registros, recarga y comprueba que persisten y que los consecutivos base 36
  siguen.

## 7. Notas

- El navegador toma el MÁXIMO NUMÉRICO del ámbito (el servidor toma el máximo del texto): con valores de ancho fijo
  (los del `pattern`) los dos coinciden; con anchos variables el navegador acierta y el servidor puede repetir un número.
- El navegador NO resuelve las relaciones (`include`): no hay `EXISTS` ni POJOs relacionados. Es un motor de datos de
  una tabla, no un API.
- El motor no aplica los `pre*` de la entidad ni las puertas de seguridad: es el dato del frente, no el del servidor.
