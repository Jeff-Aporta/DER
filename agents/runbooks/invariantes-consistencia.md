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

## 1. Las tres piezas

| Pieza | Dónde | Qué es |
|---|---|---|
| Los detectores | `src/03-plugins/<grupo>/<plugin>/fns/invariantes.ts` | funciones **puras**: reciben filas y devuelven `ViolacionInvariante[]`. No escriben nada. |
| El inspector | `agents/scripts/auditoria/invariantes.ts` | la CLI que mira una base de datos de **solo lectura** y dice, por caso, `OK` / `roto` / `no evaluable`. |
| La suite | `agents/salud/der.json` | un caso por invariante (cada 30 min, con reconfirmación de 1 + 2 min) y el `admin` de destino. |

El **runner** (el que corre cada 30 min, reconfirma y reporta al sistema de errores de DER) **no es de DER**: es el
sistema de salud del kit ISWC (contexto `consistencia`). DER solo aporta las tres piezas de arriba.

## 2. Añadir una invariante (en este repo)

1. **Elige el plugin dueño** de la tabla (el que tiene el catálogo de estados o el contrato): su `fns/invariantes.ts`
   recibe una función pura y devuelve las violaciones. Un tipo por línea, `type` (nunca `interface`), el resultado es
   `ViolacionInvariante[]` (`src/00-common/schemas.ts`).
2. **Déjala en la suite**: un `checks[]` en `agents/salud/der.json` con `caso`, `descripcion`, `tipo`, `comando`
   (`deno run -A agents/scripts/auditoria/invariantes.ts --caso <caso>`), `intervaloMin: 30`, `timeoutMs` y
   `reconfirmacion: { cadaMin: 1, holguraMin: 2 }`.
3. **Prueba las dos caras**: con el estado ROTO sembrado el detector lo ve; con el estado SANO no ve nada
   (`tests/invariantes/casos.test.ts`). La suite y el inspector deben declarar **el mismo catálogo**
   (`tests/invariantes/suite.test.ts`): si no, se desincronizan en silencio.
4. **Márcalo en el contrato**: la fila en `agents/specs/invariantes-der.md` (condición exacta, fuente con
   `fichero:línea`, coste, admin y acción segura).

## 3. Mirar el estado real (la evaluación en vivo)

```bash
deno task invariantes --sqlite <base real> --todos
```

- Sale **código 0** si todo está sano, **1** si hay un caso roto (lo usa el runner para reconfirmar) y **2** si el uso
  está mal.
- La base se abre **de solo lectura** (salvo `--marcar`, que solo toca campos derivados: el `fh_pago` de un pago
  abierto y el `bfinalizado` de un tiquete en estado de cierre). Nunca un saldo, una numeración ni un historial.
- Si una tabla no existe, el caso sale **«no evaluable»** (no «roto»): es la diferencia entre «no hay pagos todavía» y
  «los pagos están mal».
- En el nodo, las bases con tablas de invariantes son las de Muéstralo (`ops_tks`, `ops_tks_tipos`, `ops_tks_eventos`,
  `ops_errores`) y las del CRM (`tiquetes_tiquetes`, `errores`, `dat_embeddings_cache`). **Ninguna** tiene
  `pag_intentos` ni `pag_eventos`: los cinco casos de pago son «no evaluables» hasta que el plugin `pag-pagos` tenga
  pagos de verdad.

## 4. Encenderlo (a mano, nunca solo)

El detector **no** se enciende solo: el sistema de salud corre la suite, reconfirma (1 min y 2 min) y, si el rojo
persiste, lo reporta al sistema de errores de DER, que despierta al `admin` declarado. Si el rojo se resuelve solo
antes del reporte, se cierra sin ruido.

## 5. Las trampas (las que ya se encontraron)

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
