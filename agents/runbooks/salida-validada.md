---
title: Validar la salida de una entidad (el Zod de sus columnas y sus relaciones)
Estado: vigente
Autor: Jeff Aporta
tags: [runbook, salida, zod, server, sql]
aliases: [salida-validada, validar-salida]
---

# Validar la salida de una entidad (el Zod de sus columnas y sus relaciones)

Que la fila que arma el SQL se contraste con el Zod derivado de sus columnas y sus relaciones ANTES de entregarla: en
pruebas y desarrollo falla (con el nombre del campo); en producción registra el campo y la fila, sin su contenido.

Referencia: `docs/030-Controllers/010-Controllers.md` (la hoja) y `agents/skills/servidor.md` (el temario).

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |

Los pasos se corren desde esa carpeta.

## Qué hay (no se escribe otro mecanismo)

1. El Zod de la salida: `zodSalida(schema)` en `src/01-objects/zod.ts` (una clave por columna y una por relación; estricto).
2. La normalización y el contraste: `src/02-controllers/server/salida.ts` (`normalizaFila`, `problemasDeSalida`, `modoSalidaPorDefecto`).
3. El enganche: `ServerController.#lee` (lee, valida y recién entonces arma los POJOs).
4. El modo: `validarSalida` y `onSalidaInvalida` en la config del controller; `SalidaInvalidaError` en `src/00-common/base.ts`.

## Qué se toca según el cambio

| Cambio | Dónde |
| --- | --- |
| Un tipo de columna | `normalizaValor`, en `src/02-controllers/server/salida.ts` |
| Una regla del Zod de la salida | `zodSalida`, en `src/01-objects/zod.ts` (el único sitio) |
| El modo por defecto | `modoSalidaPorDefecto`, en `salida.ts`: `aviso` en producción y `estricto` en pruebas y desarrollo; `DER_VALIDAR_SALIDA` lo fija a mano |
| El aviso | `validarSalida` y `onSalidaInvalida`, en la config del controller; lleva `entidad`, `campo`, `ruta`, `mensaje` y las pks, NUNCA el contenido de la fila |

## Pasos

1. Ejecuta: escribe en `tests/server/salida.test.ts` la prueba de la regla nueva y corre `deno test -A tests/server/salida.test.ts`
   - Verifica: falla SOLO la prueba nueva.
   - Si falla: si ya pasa, la regla ya existía o la prueba no la comprueba: revísala antes de seguir.
2. Ejecuta: haz el cambio en el sitio que dice la tabla y repite `deno test -A tests/server/salida.test.ts`
   - Verifica: `0 failed`.
   - Si falla: corrige el código, no la prueba.
3. Ejecuta: `deno task medir:salida`
   - Verifica: imprime «con validación», «sin validación» y «coste del Zod» para 1000 filas con tres relaciones.
   - Si falla: si el coste sube claramente respecto a lo anotado en `docs/030-Controllers/010-Controllers.md`, busca la causa antes de seguir; medir con el equipo cargado engaña: repite una vez.
4. Ejecuta: anota la medida y el cambio en `docs/030-Controllers/010-Controllers.md` («La salida se valida») y en `agents/skills/servidor.md`
   - Verifica: `git diff --stat` muestra los dos archivos.
   - Si falla: PARA y reporta cuál no se pudo actualizar.
5. Ejecuta: `deno task auditar`
   - Verifica: sale con código 0; `undefined-opcional` y `exports-muertos` están a 0.
   - Si falla: quita el `export` que solo usa su archivo, o decláralo con su motivo en `agents/scripts/auditoria/api-publica.json`.
6. Ejecuta: `deno task test:all` (en el VPS, `turno-pesado deno task test:all`)
   - Verifica: termina con `0 failed` y sin pruebas saltadas.
   - Si falla: corrige el código que señale; si la prueba comprueba algo que ya no existe, PARA y repórtalo.

## Informe

```
RUNBOOK: salida-validada
NODO: <PC|VPS>
PASOS: <n ok>/6
RESULTADO: <OK|FALLO>
DETALLE: <regla> · <ms con> / <ms sin> · <pruebas>
```
