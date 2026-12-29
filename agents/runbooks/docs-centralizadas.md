---
name: docs-centralizadas
description: Centralizar la documentación de un repo en docs/ con un único visor HTML, wikilinks, frontmatter Obsidian y diagramas ER por módulo, sin dejar visores ni hojas dentro de src/.
disparadores:
  - centralizar la documentación
  - un único visor de documentación
  - mover las hojas de doc a docs
  - documentar en formato Obsidian
  - diagramas entidad relación de los plugins
  - quitar los visores duplicados
  - el hueco vertical de las tablas
---

# Runbook: centralizar la documentación en `docs/` con un visor único

Procedimiento repetible: vale para DER y para cualquier otro repo del estudio.

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/<repo>` | `/root/work/transversales/<repo>` |
| `<BAUL>/transversales/iswc-full/base/is-webcomponents` | `/root/work/transversales/iswc-full/base/is-webcomponents` |
| `<BAUL>/transversales/iswc-full/base/iswc-data-kit` | `/root/work/transversales/iswc-full/base/iswc-data-kit` |

Los pasos se corren desde `<repo>`; las otras dos rutas son el kit y el plugin de diagramas. Los generadores están en
`agents/scripts/docs/` y los adjuntos en `docs/999-Adjuntos/`.

## Reglas que no se rompen

1. **En `src/` solo hay código.** Ni visores HTML ni hojas de plugin. Si hace falta un mapa, es un `README.md`
   corto que **enlaza** a la hoja de `docs/` (no la copia).
2. **Un único visor**: `docs/index.html`. Los visores por módulo se **eliminan** (no se redirigen: `docs/index.html`
   ya es el punto de entrada, con su lista de hojas).
3. **Frontmatter Obsidian** en todas las hojas: `title`, `tags`, `aliases`. Los enlaces internos son wikilinks
   (`[[hoja]]`); los adjuntos van en `docs/999-Adjuntos/`.
4. **El visor entiende el formato**: traduce `[[...]]` y `![[...]]` al leer (no se reescriben los ficheros).
5. **Los diagramas los pinta el kit**, nunca a mano: `agents/scripts/diagramas/<x>-diagramas.ts` escribe la fuente JSON y la
   herramienta de lote del kit (`render-lote.mjs`, fijada a un SHA) pinta el SVG. Estilo `paradigm`
   (el alias `insoft` es el mismo tema).
6. **El hueco vertical**: los bloques (código, tablas) miden lo que su contenido. Se arregla con
   `--iswc-code-min-height: 0` y `block-size: auto` en los contenedores estirados (se inyecta en el shadow
   del lector del kit).
7. **Ningún dato del repo sale de su carpeta**: ni rutas absolutas, ni `file:`/`link:`, ni symlinks
   (lo vigila `tests/arch/hermeticidad.test.mjs`).
8. **Las pruebas son al QUÉ**: si cambia la estructura, se BORRA la prueba obsoleta y se siembra la mínima
   nueva (no se adapta una por una).

## Pasos

1. Ejecuta: `git status --short`, y luego `git ls-files "src/*.html" "src/*/doc/*.md"`
   - Verifica: el primero sale vacío; el segundo da la lista de visores y hojas por mover (vacía: el repo ya está centralizado, sigue en el paso 4).
   - Si falla: con cambios sin confirmar, PARA: no son tuyos.
2. Ejecuta: mueve cada hoja con `git mv <hoja> docs/<carpeta>/<modulo>.md`
   - Verifica: `git status --short` marca cada una con `R`.
   - Si falla: si una hoja no encaja, pártela en secciones dentro de la del módulo.
3. Ejecuta: quita con `git rm <archivo>` cada visor de la lista, uno por uno
   - Verifica: `git ls-files "src/*.html"` sale vacío.
   - Si falla: si un `.html` es de la app y no un visor, no lo borres: déjalo y repórtalo.
4. Ejecuta: `deno task docs:plugins`: escribe las hojas de los módulos y la lista del visor
   - Verifica: dice «Documentación de plugins generada».
   - Si falla: la hoja sale del `PluginDef` (`src/03-plugins/<grupo>/<m>/index.ts`): corrige ahí. Lo escrito a mano va en `EXTRAS`, en `agents/scripts/docs/docs-plugins.ts`.
5. Ejecuta: `deno task docs:frontmatter`
   - Verifica: repetirlo no cambia nada: `git diff --stat` es igual las dos veces.
   - Si falla: los alias van sin corchetes dobles: `aliases: [a, b]`.
6. Ejecuta: pinta los diagramas con el runbook [diagramas-svg-png](diagramas-svg-png.md)
   - Verifica: cada hoja con datos incrusta su `![[er/<modulo>.svg]]`.
   - Si falla: lo que diga ese runbook.
7. Ejecuta: `git grep -n "doc/README.md\|doc/index.html"`
   - Verifica: no quedan referencias a las rutas viejas.
   - Si falla: cámbialas por la hoja de `docs/`; si una prueba comprueba la estructura vieja, sustitúyela por la mínima de la nueva.
8. Ejecuta: el runbook [visor-playwright](visor-playwright.md)
   - Verifica: `RESULTADO: OK`, y un bloque de código de 2 líneas mide lo que su contenido.
   - Si falla: el visor busca por nombre de archivo, título o alias: revisa el `aliases`. El hueco vertical se arregla dentro del shadow del kit (regla 6).
9. Ejecuta: `deno task test:all` (en el VPS, `turno-pesado deno task test:all`)
   - Verifica: termina con `0 failed` y sin pruebas saltadas.
   - Si falla: corrige el código que señale; si la prueba comprueba algo que ya no existe, PARA y repórtalo.
10. Ejecuta: `git status --short`
   - Verifica: solo salen los archivos del encargo.
   - Si falla: restaura con `git checkout -- <archivo>` las hojas que reescribió el generador y no son tuyas.

## Informe

```
RUNBOOK: docs-centralizadas
NODO: <PC|VPS>
PASOS: <n ok>/10
RESULTADO: <OK|FALLO>
DETALLE: <hojas movidas> · <visores quitados> · <diagramas> · <pruebas>
```
