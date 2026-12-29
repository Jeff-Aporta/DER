---
title: El catálogo de invariantes de DER (detectar, reconfirmar y reportar)
Estado: vigente
Autor: Jeff Aporta
tags: [runbook, invariantes, consistencia, pagos, tiquetes, errores, embeddings]
aliases: [invariantes-der, invariantes, consistencia, catalogo-de-invariantes]
---

# El catálogo de invariantes de DER (detectar, reconfirmar y reportar)

El QUÉ (qué es una invariante, el protocolo y la tabla de casos) está en `agents/specs/invariantes-der.md`. Aquí está el
CÓMO: cómo se añade un caso, cómo se mira el estado real y cómo se enciende (a mano).

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |

Los pasos se corren desde esa carpeta.

## Las tres piezas

| Pieza | Dónde | Qué es |
|---|---|---|
| Los detectores | `src/03-plugins/<grupo>/<plugin>/fns/invariantes.ts` | funciones **puras**: reciben filas y devuelven `ViolacionInvariante[]`. No escriben nada. |
| El inspector | `agents/scripts/auditoria/invariantes.ts` | la CLI que mira una base de datos de **solo lectura** y dice, por caso, `OK` / `roto` / `no evaluable`. |
| La suite | `agents/salud/der.json` | un caso por invariante (cada 30 min, con reconfirmación de 1 + 2 min) y el `admin` de destino. |

El **runner** (el que corre cada 30 min, reconfirma y reporta al sistema de errores de DER) **no es de DER**: es el
sistema de salud del kit ISWC (contexto `consistencia`). DER solo aporta las tres piezas de arriba.

## Pasos

1. Ejecuta: escribe el detector, una función pura que devuelve `ViolacionInvariante[]`, en `src/03-plugins/<grupo>/<plugin>/fns/invariantes.ts` del plugin dueño de la tabla (un tipo por línea, con `type`)
   - Verifica: `deno task check` sale con código 0.
   - Si falla: corrige el tipo que señale; el resultado es el `ViolacionInvariante` de `src/00-common/schemas.ts`.
2. Ejecuta: añade el caso a `checks[]` de `agents/salud/der.json` con `caso`, `descripcion`, `tipo`, `comando` (`deno run -A agents/scripts/auditoria/invariantes.ts --caso <caso>`), `intervaloMin: 30`, `timeoutMs` y `reconfirmacion: { cadaMin: 1, holguraMin: 2 }`, y su fila en `agents/specs/invariantes-der.md`
   - Verifica: `deno test -A tests/invariantes/suite.test.ts` da `0 failed`: la suite y el inspector declaran el mismo catálogo.
   - Si falla: el nombre del caso difiere entre el inspector y la suite: iguálalo.
3. Ejecuta: añade a `tests/invariantes/casos.test.ts` las dos caras del caso, con el estado roto y con el sano, y corre `deno test -A tests/invariantes`
   - Verifica: `0 failed`; el estado roto se detecta y el sano no da nada.
   - Si falla: corrige el detector, no la prueba.
4. Ejecuta: `deno task invariantes --sqlite <ruta de la base> --todos` (sin `--sqlite`, usa la variable `DER_DB`)
   - Verifica: código 0 (todo sano) o 1 (la lista dice qué caso está roto). «No evaluable» quiere decir que esa tabla no existe, no que esté rota.
   - Si falla: con código 2 falta la base o el uso está mal: corrige la ruta. No uses `--marcar` sin permiso del autor: escribe en la base.
5. Ejecuta: `deno task auditar`
   - Verifica: sale con código 0; `undefined-opcional` y `exports-muertos` están a 0.
   - Si falla: quita el `export` que solo usa su archivo, o decláralo con su motivo en `agents/scripts/auditoria/api-publica.json`.
6. Ejecuta: `deno task test:all` (en el VPS, `turno-pesado deno task test:all`)
   - Verifica: termina con `0 failed` y sin pruebas saltadas.
   - Si falla: corrige el código que señale; si la prueba comprueba algo que ya no existe, PARA y repórtalo.

## Encenderlo (a mano, nunca solo)

El sistema de salud corre la suite, reconfirma a 1 y a 2 minutos y, si el rojo persiste, lo reporta al sistema de errores
de DER, que avisa al `admin` declarado. Si el rojo se resuelve antes, se cierra sin ruido.

## Trampas ya encontradas

- **La red del nodo**: el proxy local responde `403 CONNECT tunnel failed` a todo (también a jsDelivr). Para lo que
  necesita CDN (el `git push`, un detector pineado) se reintenta **sin proxy**, quitando las seis variables:
  `https_proxy http_proxy ALL_PROXY HTTPS_PROXY HTTP_PROXY all_proxy` (la `all_proxy` en minúscula es la que usa
  Deno: si solo quitas las mayúsculas, sigue fallando). Sin red, el guardián `vendor-controllers` del front del lab
  sale en rojo: es un fallo **de entorno**, no del código (se demuestra corriéndolo en el checkout canónico).
- **El índice de `.md` puede venir desfasado**: se regenera con `node <dsh-agentes>/herramientas/migrar-agents.mjs
  <repo> --aplicar` y se comprueba con `--verificar-indice` («N .md enlazados, 0 huérfanos»). El diff sale con
  reordenaciones y descripciones nuevas: es lo canónico del generador. **Ojo**: el mismo generador intenta reescribir
  los enlaces relativos `../<carpeta>/…` de una hoja que vive en `agents/<carpeta>/` y los deja ROTOS (los pasa a
  `../agents/<carpeta>/…`): se revisan a mano y se deshacen (el enlace correcto es `../<carpeta>/…`). El índice sí es
  del generador; los enlaces de las hojas, no.
- **`node:sqlite` con `{ readOnly: true }`** bloquea la escritura en un **fichero** (en `:memory:` no).
- Los **exports muertos**: un `export` que solo se usa en su propio fichero pierde la palabra `export`; si es API
  pública (la reexporta la entrada pública), se declara en `agents/scripts/auditoria/api-publica.json` **con su motivo**.

## Informe

```
RUNBOOK: invariantes-consistencia
NODO: <PC|VPS>
PASOS: <n ok>/6
RESULTADO: <OK|FALLO>
DETALLE: <casos OK> · <rotos> · <no evaluables>
```
