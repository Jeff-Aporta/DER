---
name: diagramas-svg-png
description: Pintar los diagramas (ER, clases, flujo) en SVG y PNG con Playwright headless (Edge o Chromium) a partir del JSON de diagram.ts, y dejarlos en docs/999-Adjuntos con el enlace en la hoja.
disparadores:
  - pintar los diagramas en SVG y PNG
  - los diagramas de una API o de un front
  - el ER de un modelo de datos
  - el PNG de un diagrama
  - renderizar diagramas sin red
---

# Runbook: diagramas en SVG y PNG (kit ISWC por CDN, Playwright)

> Procedimiento **repetible**: vale para DER y para cualquier API o front del estudio (el que tenga el
> modelo en `defineEntity`/`defineSchema` de DER, o vistas que dibujar).
> La herramienta vive en DER (`agents/scripts/diagramas/diagramas.ts`) y se consume **por CDN con pin SHA**.

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |
| `<BAUL>/transversales/iswc-full/base/is-webcomponents` | `/root/work/transversales/iswc-full/base/is-webcomponents` |
| `<BAUL>/transversales/iswc-full/base/iswc-data-kit` | `/root/work/transversales/iswc-full/base/iswc-data-kit` |

La herramienta es `agents/scripts/diagramas/diagramas.ts`, en DER; las otras dos rutas son el kit y el plugin que pinta los
diagramas (`iswd-*`). Los pasos se corren desde la carpeta del repo que tiene el modelo.

## Qué hace la herramienta

1. Mete las **fuentes** (el JSON del diagrama: `slug`, `tag`, `script`, `attrs`, `payload`) en una **raíz
   servida** única: el núcleo del kit (`core/`, `lib/`, `_chunks/`) y el plugin de diagramas (`js/`) juntos.
2. Llama a la **herramienta de lote del kit** (`render-lote.mjs`, fijada a un SHA) para pintar cada
   diagrama: **SVG** y **PNG** (el PNG, con el doble de escala).
3. El navegador es **Playwright en headless**: primero **Edge** (canal `msedge`) y, si no está, el
   **Chromium** de Playwright.

**El diagrama lo pinta el kit, nunca a mano.** El JSON de entrada sale de `src/01-objects/diagram.ts`
(`erDiagramPayload` / `classDiagramPayload`), que devuelve el `ErSpec` o el `ClassSpec` del kit.

## Pasos

1. Ejecuta: escribe las fuentes en `docs/999-Adjuntos/<carpeta>/fuentes/` con el guion de «El guion de la app» (en DER ya están en `docs/999-Adjuntos/er/fuentes/`)
   - Verifica: hay un `.json` por diagrama en esa carpeta.
   - Si falla: si el import de DER no resuelve, el SHA del pin está mal; si no existe la entidad, cambió de nombre en el código: el diagrama sale del código, no al revés.
2. Ejecuta: la orden de «Pintar»; para ensayarla, copia una fuente a `.tmp/` y usa esa carpeta
   - Verifica: termina con `0 fallidos` y hay un `.svg` y un `.png` por fuente.
   - Si falla: busca el mensaje en «Síntomas conocidos».
3. Ejecuta: enlaza los dos formatos desde la hoja: `![[er/<slug>.svg]]` y `[PNG](../999-Adjuntos/er/<slug>.png)`
   - Verifica: los archivos enlazados existen.
   - Si falla: la ruta es relativa a la hoja: cambia el número de `..`.
4. Ejecuta: `deno task test:all` (en el VPS, `turno-pesado deno task test:all`)
   - Verifica: termina con `0 failed` y sin pruebas saltadas.
   - Si falla: corrige el código que señale; si la prueba comprueba algo que ya no existe, PARA y repórtalo.
5. Ejecuta: borra solo la carpeta de ensayo que creaste en `.tmp/` y corre `git status --short`
   - Verifica: solo salen los archivos del encargo.
   - Si falla: restaura con `git checkout -- <archivo>` los que tocó la herramienta y no son tuyos.

## Pintar

```bash
ISWC=<BAUL>/transversales/iswc-full/base   # en el VPS, /root/work/transversales/iswc-full/base
deno task diagramas:render -- --carpeta=docs/999-Adjuntos/<carpeta>/fuentes --salida=docs/999-Adjuntos/<carpeta> \
  --kit=$ISWC/is-webcomponents --plugin=$ISWC/iswc-data-kit
```

En otra app, la tarea llama a la misma herramienta por CDN, con el SHA de DER fijado.

## El guion de la app

```ts
import { erDiagramPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import { escribirFuentes, fuenteDe, renderizar } from "@Jeff-Aporta/DER/agents/scripts/diagramas/diagramas.ts";
import { MiEntidad } from "../src/domain/index.ts";

const payload = erDiagramPayload([MiEntidad], { title: "<app> · modelo de datos" });
const fuentes = [fuenteDe("er-<app>", payload, { module: "<app>" })];
escribirFuentes("docs/999-Adjuntos/er/fuentes", fuentes);
const resultado = await renderizar({ carpeta: "docs/999-Adjuntos/er/fuentes", salida: "docs/999-Adjuntos/er" });
console.log(`${resultado.renderizados.length} pintados · ${resultado.fallidos.length} fallidos`);
```

## Síntomas conocidos

| Mensaje | Arreglo |
| --- | --- |
| `no hay Playwright` | falta el `node_modules` del kit: instálalo allí |
| `Failed to fetch dynamically imported module` | falta el kit (`core/`, `lib/`, `_chunks/`) o el plugin (`dist/cdn/js/components/iswd/vistas/`): comprueba las dos rutas |
| sale en negro o vacío | el kit no reconoce el estilo: usa el alias `insoft` |
| `no encuentra el módulo` | el `script` es `js/components/iswd/vistas/iswd-er-diagram.min.mjs` |

## Informe

```
RUNBOOK: diagramas-svg-png
NODO: <PC|VPS>
PASOS: <n ok>/5
RESULTADO: <OK|FALLO>
DETALLE: <fuentes> · <SVG> · <PNG> · <hojas enlazadas>
```
