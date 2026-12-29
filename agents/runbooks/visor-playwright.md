---
name: visor-playwright
description: Verificar con Playwright el visor de docs/ (el custom element docs-book del kit iswc-docs-kit): servir las hojas por HTTP en un puerto libre, abrir el visor, esperar a que pinten la hoja principal y una hoja de plugin, y exigir cero errores de consola y cero respuestas 400 o más.
disparadores:
  - "verificar el visor con Playwright"
  - "el visor no pinta la hoja"
  - "comprobar docs/index.html en el navegador"
  - "errores de consola en el visor"
  - "auditar el visor de documentación"
---

# Runbook: verificar el visor de `docs/` con Playwright

Procedimiento repetible: vale para DER y para cualquier repo con el mismo visor (el custom element `docs-book` del plugin
`iswc-docs-kit`). El guion es [`visor-playwright.mjs`](../scripts/runbooks/visor-playwright.mjs).

## Qué verifica

1. La hoja principal (`README.md`) **se pinta**: el visor carga su `.md` y lo renderiza.
2. Una hoja de plugin **se pinta** al abrirla desde el índice (el índice es una lista de botones).
3. **Cero errores de consola** y **cero respuestas `>= 400`** en todo el recorrido (el visor no puede
   pedir una hoja, un adjunto o un script que no exista).

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |
| `<BAUL>/transversales/iswc-full/base/is-webcomponents` | `/root/work/transversales/iswc-full/base/is-webcomponents` |

La segunda ruta es la del kit (`<kit>` en los pasos): de su `node_modules` sale Playwright. Los pasos se corren desde la primera.
Para otro repo, añade `--repo=<ruta>`.

## Pasos

1. Ejecuta: `ls <kit>/node_modules/playwright/package.json`
   - Verifica: la ruta existe.
   - Si falla: faltan las dependencias del kit: instálalas en el kit, no aquí.
2. Ejecuta: `node agents/scripts/runbooks/visor-playwright.mjs --kit=<kit>`
   - Verifica: sale con código 0 y dice `RESULTADO: OK`, con 0 errores de consola y 0 respuestas de 400 o más.
   - Si falla: con código 2 falta el kit o el navegador (pon su ruta en `CHROME_BIN`); con código 1, cada línea con `-` es un fallo: búscalo en «Síntomas conocidos».
3. Ejecuta: en otro repo, repite con sus textos: `--principal=<encabezado> --boton=<entrada del índice> --hoja=<encabezado>`
   - Verifica: `RESULTADO: OK`.
   - Si falla: el texto se busca exacto y como encabezado: cópialo de la hoja.

## Reglas que no se rompen

1. El visor se sirve por HTTP, nunca con `file://`: pide las hojas con `fetch`.
2. El puerto lo elige el sistema (el guion abre el 0): nunca se fija uno.
3. Se espera por roles y textos exactos, no por milisegundos.
4. El texto de la hoja se busca como ENCABEZADO: el mismo texto está también, oculto, en el índice.
5. El servidor solo entrega `docs/`: ni secretos ni datos reales.

## Síntomas conocidos

| Síntoma | Causa | Arreglo |
|---|---|---|
| La hoja no se ve y la consola dice que falta un custom element | el visor se abrió con `file://` o el CDN no respondió | servir por HTTP; comprobar que la red del nodo llega al CDN del kit |
| `getByText` no encuentra el texto | se agarró el enlace oculto del índice | usar `getByRole('heading', …)` |
| Un `404` en la consola | el visor pide una hoja que no está en la lista | la lista del visor la escribe el generador (`deno task docs:plugins`): se regenera |
| El visor pide un `.json` de adjuntos y da `404` | falta el fichero generado en `docs/**/adjuntos/` | se regenera con el script de diagramas del repo |

## Informe

```
RUNBOOK: visor-playwright
NODO: <PC|VPS>
PASOS: <n ok>/3
RESULTADO: <OK|FALLO>
DETALLE: <hojas> · <errores de consola> · <respuestas de 400 o más>
```
