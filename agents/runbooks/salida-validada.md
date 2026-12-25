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

## 1. Qué hay (no se escribe otro mecanismo)

1. El Zod de la salida: `zodSalida(schema)` en `src/01-objects/zod.ts` (una clave por columna y una por relación; estricto).
2. La normalización y el contraste: `src/02-controllers/server/salida.ts` (`normalizaFila`, `problemasDeSalida`, `modoSalidaPorDefecto`).
3. El enganche: `ServerController.#lee` (lee, valida y recién entonces arma los POJOs).
4. El modo: `validarSalida` y `onSalidaInvalida` en la config del controller; `SalidaInvalidaError` en `src/00-common/base.ts`.

## 2. Cambiar el comportamiento

1. **Un tipo de columna**: se toca `normalizaValor` (en `salida.ts`): ahí se convierte lo que devolvió el motor (booleano, número, fecha ISO) al tipo que declara la columna.
2. **Una regla del Zod**: se toca `zodSalida` (en `01-objects/zod.ts`): es el único sitio donde sale el Zod de la salida.
3. **El modo por defecto**: `modoSalidaPorDefecto` (en `salida.ts`): `aviso` en producción, `estricto` en pruebas y desarrollo; `DER_VALIDAR_SALIDA` lo fija a mano.
4. **El aviso**: la config del controller (`validarSalida`, `onSalidaInvalida`); el aviso lleva `entidad`, `campo`, `ruta`, `mensaje` y `fila` (las pks), NUNCA el contenido de la fila.

Verifica: `deno test -A tests/server/salida.test.ts` en verde (una prueba por regla).

## 3. Medir el coste

1. `deno task medir:salida` → 1000 filas con tres relaciones (1:1 + 1:n + 1:n), con la validación puesta y quitada.
2. El número va anotado en `docs/030-Controllers/010-Controllers.md` (§ «La salida se valida»).
3. Si el coste crece, `validarSalida: "off"` (o "aviso" en producción) lo deja pasar sin romper el API.

## 4. Cerrar

1. `deno task auditar` (los detectores BLOQUEANTES `undefined-opcional` y `exports-muertos` a 0).
2. `turno-pesado deno task test:all` en verde.
3. Documenta el cambio en la hoja (`docs/030-Controllers/`), la skill (`agents/skills/servidor.md`) y este runbook.
