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

# Runbook: diagramas en SVG y PNG (kit ISWC por CDN, Playwright headless)

> Procedimiento **repetible**: vale para DER y para cualquier API o front del estudio (el que tenga el
> modelo en `defineEntity`/`defineSchema` de DER, o vistas que dibujar).
> La herramienta vive en DER (`agents/scripts/diagramas/diagramas.ts`) y se consume **por CDN con pin SHA**.

## Rutas por equipo

> `<BAUL>` es la carpeta del baul de trabajo: en el PC, la carpeta `VPS` del disco `D:`; en el VPS, `/root/work`.

| Cosa | PC | VPS |
|---|---|---|
| La herramienta (DER) | `<BAUL>/transversales/der/agents/scripts/diagramas/diagramas.ts` | `/root/work/transversales/der/agents/scripts/diagramas/diagramas.ts` |
| El checkout del kit | `<BAUL>/transversales/iswc-full/base/is-webcomponents` | `/root/work/transversales/iswc-full/base/is-webcomponents` |
| El checkout del plugin de diagramas (`iswd-*`) | `<BAUL>/transversales/iswc-full/base/iswc-data-kit` | `/root/work/transversales/iswc-full/base/iswc-data-kit` |
| Los adjuntos | `<repo>/docs/999-Adjuntos/<carpeta>/` | `<repo>/docs/999-Adjuntos/<carpeta>/` |
| Las fuentes (el JSON que se pinta) | `<repo>/docs/999-Adjuntos/<carpeta>/fuentes/` | `<repo>/docs/999-Adjuntos/<carpeta>/fuentes/` |

## Qué hace la herramienta

1. Mete las **fuentes** (el JSON del diagrama: `slug`, `tag`, `script`, `attrs`, `payload`) en una **raíz
   servida** única: el núcleo del kit (`core/`, `lib/`, `_chunks/`) y el plugin de diagramas (`js/`) juntos.
2. Llama a la **herramienta de lote del kit** (`render-lote.mjs`, fijada a un SHA) para pintar cada
   diagrama: **SVG** y **PNG** (el PNG, con el doble de escala).
3. El navegador es **Playwright en headless**: primero **Edge** (canal `msedge`) y, si no está, el
   **Chromium** de Playwright.

**El diagrama lo pinta el kit, nunca a mano.** El JSON de entrada sale de `src/01-objects/diagram.ts`
(`erDiagramPayload` / `classDiagramPayload`), que devuelve el `ErSpec` o el `ClassSpec` del kit.

## To-do fijo (los pasos)

### 1. Escribir el script de la app (una vez)

El script de la app arma la fuente desde SUS entidades y llama a la herramienta de DER por CDN (con pin SHA):

```ts
import { erDiagramPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
import { escribirFuentes, fuenteDe, renderizar } from "@Jeff-Aporta/DER/agents/scripts/diagramas/diagramas.ts";
import { EmpresaEntity } from "../src/domain/index.ts";

const payload = erDiagramPayload([EmpresaEntity], { title: "api-avatar · modelo de datos" });
const fuentes = [fuenteDe("er-api-avatar", payload, { module: "api-avatar" })];
escribirFuentes("docs/999-Adjuntos/er/fuentes", fuentes);
const resultado = await renderizar({ carpeta: "docs/999-Adjuntos/er/fuentes", salida: "docs/999-Adjuntos/er" });
console.log(`${resultado.renderizados.length} pintados · ${resultado.fallidos.length} fallidos`);
```

**Verificación**: el `deno.json` de la app tiene la tarea (`"diagramas": "deno run -A scripts/diagramas.ts"`)
y el import de DER apunta a un SHA (`"@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<sha40>/"`).

**Si falla**: si el import de DER no resuelve, el SHA del pin está mal o la app usa otra ruta; si la entidad
no existe, el `defineEntity` de la app cambió de nombre (el diagrama sale del código, no al revés).

### 2. Pintar (SVG y PNG)

```bash
cd <repo>
ISWC_KIT=<BAUL>/transversales/iswc-full/base/is-webcomponents \
ISWC_PLUGIN=<BAUL>/transversales/iswc-full/base/iswc-data-kit \
deno task diagramas
```

**Verificación**: en `docs/999-Adjuntos/<carpeta>/` hay un `<slug>.svg` **y** un `<slug>.png` por fuente; el
PNG es una imagen real (`file <slug>.png` dice `PNG image data`).

**Si falla**:
- *`no hay Playwright`* → falta el `node_modules` del checkout del kit (o el del proyecto): se instala en el kit.
- *`Failed to fetch dynamically imported module`* → a la raíz servida le falta algo: el núcleo del kit (`core/`,
  `lib/`, `_chunks/`) o el plugin (`js/`, `_chunks/`). Se comprueba que los dos checkouts existen y que el
  plugin trae `dist/cdn/js/components/iswd/vistas/iswd-*.min.mjs`.
- *`sale en negro o vacío`* → el estilo no lo reconoce el kit: se usa el alias `insoft` (mismo tema).
- *`no encuentra el módulo`* → el `script` del componente: `js/components/iswd/vistas/iswd-er-diagram.min.mjs`.

### 3. Enlazar los adjuntos desde la hoja

La hoja del `docs/` lleva el diagrama incrustado y el enlace a los dos formatos:

```md
![[er/mi-modelo.svg]]

[Diagrama entidad-relación de Mi modelo (SVG)](../999-Adjuntos/er/mi-modelo.svg) · [PNG](../999-Adjuntos/er/mi-modelo.png).
```

**Verificación**: la hoja enlaza el `.svg` y el `.png`, y los dos archivos existen.

**Si falla**: la ruta del enlace es relativa a la hoja (`../999-Adjuntos/...`); si la hoja está en otra
sección, cambia el número de `..`.

### 4. El gate en verde

```bash
cd <repo>
deno task test:all
```

**Verificación**: `ok | N passed | 0 failed`.

**Si falla**: `TS6133`/`TS2554` → son errores reales del código nuevo: se corrigen en el código.

### 5. Limpieza

```bash
cd <repo>
rm -rf .tmp/
git status --short
```

**Verificación**: no quedan temporales ni ficheros de depuración; el diff solo toca lo del encargo.

## Informe (formato fijo)

```
INFORME diagramas-svg-png
- Repo: <repo>
- Fuentes: <n> (en docs/999-Adjuntos/<carpeta>/fuentes/)
- Pintados: <n> SVG + <n> PNG (en docs/999-Adjuntos/<carpeta>/)
- Hojas enlazadas: <ficheros>
- Gate: deno task test:all → <N> passed, 0 failed
[[ENCARGO TERMINADO]]
```
