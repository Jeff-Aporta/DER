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

> Procedimiento **repetible**: vale para DER y para cualquier otro repo del estudio (otra app, otro repo).
> Vive en el repo de la app (`<repo>/agents/runbooks/`); el perfil que lo usa lo enlaza desde
> `<BAUL>/transversales/dsh-perfiles/perfiles/<perfil>/runbooks/`.

## Rutas por equipo

> `<BAUL>` es la carpeta del baul de trabajo: en el PC, la carpeta `VPS` del disco `D:`; en el VPS, `/root/work`.
> Un proyecto nunca escribe la ruta absoluta de la maquina: se escribe `<BAUL>` (lo vigila `tests/arch/hermeticidad.test.mjs`).

| Cosa | PC | VPS |
|---|---|---|
| Repo de la app | `<BAUL>/transversales/<repo>` | `/root/work/transversales/<repo>` |
| Documentación | `<repo>/docs/` | `<repo>/docs/` |
| Visor único | `<repo>/docs/index.html` | `<repo>/docs/index.html` |
| Generadores | `<repo>/agents/scripts/` | `<repo>/agents/scripts/` |
| Adjuntos (SVG) | `<repo>/docs/999-Adjuntos/` | `<repo>/docs/999-Adjuntos/` |
| Kit de diagramas (iswc) | `<BAUL>/transversales/iswc-full/base/is-webcomponents` + `iswc-diagrams` | `/root/work/transversales/iswc-full/base/is-webcomponents` + `iswc-diagrams` |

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

## To-do fijo (los pasos)

### 1. Inventariar y decidir el destino de cada hoja

```bash
cd <repo>
find src -name "*.html"            # los visores que sobran
find src -path "*/doc/*" -name "*.md"   # las hojas que hay que mover
```

**Verificación**: la lista de visores y de hojas está completa (cada una tiene un destino en `docs/`).
**Si falla**: si hay hojas que no encajan en `docs/`, se parten en secciones dentro de la hoja del módulo.

### 2. Mover las hojas y generar las de cada módulo

```bash
cd <repo>
# Un md por módulo en docs/<carpeta-numerada>/<modulo>.md
deno task docs:plugins        # el generador de las hojas homogéneas (agents/scripts/docs/docs-plugins.ts)
```

**Verificación**: `deno task docs:plugins` sale con «Documentación de plugins generada» y las hojas existen.
**Si falla**: si el generador se queja de una entidad que no existe, mira el `PluginDef` del módulo
(`src/03-plugins/<m>/index.ts`): la hoja se deriva de ahí, no al revés.

### 3. Eliminar los visores del interior del código

```bash
cd <repo>
rm -rf src/03-plugins/*/doc/            # los visores y las hojas viejas
```

**Verificación**: `find src -name "*.html"` → vacío.
**Si falla**: si algún `.html` de `src/` es parte de la app (no un visor), **no se borra**: se copia a `docs/`.

### 4. El visor único

```bash
cd <repo>
# docs/index.html: el vault del kit + la lista de hojas + la traducción de wikilinks y embeds
deno task docs:plugins        # escribe la lista de hojas en el bloque application/json
```

**Verificación**: el visor lista **todas** las hojas de `docs/` (la prueba lo compara) y al abrir una hoja
los `[[...]]` salen como enlaces y los `![[...]]` como imágenes.
**Si falla**: si el visor no encuentra una hoja, es que el wikilink no resuelve: revisa el `aliases` del
frontmatter o el nombre del fichero (el visor resuelve por nombre de fichero, por título o por alias).

### 5. El hueco vertical

```bash
cd <repo>
# En docs/index.html: --iswc-code-min-height: 0 y una hoja inyectada en el shadow del lector
# con block-size: auto para iswc-scroller.md-table-wrap y div.md-table-wrap
```

**Verificación**: en el navegador, un bloque de código de 2 líneas y una tabla de 3 filas ocupan lo que su
contenido (mide con el inspector: la altura del bloque = la de su contenido).
**Si falla**: el contenedor estirado está dentro del shadow del kit; se corrige inyectando la hoja en ese
shadow (no se puede con CSS de fuera).

### 6. Los diagramas entidad-relación

```bash
cd <repo>
deno task er:diagramas          # fuentes JSON + SVG + PNG (kit por CDN o checkout local)
deno task er:diagramas --sin-render   # solo las fuentes (para revisarlas)
```

**Verificación**: hay un SVG **y** un PNG por módulo con datos y el general; cada hoja lo incrusta con
`![[er/<modulo>.svg]]` y un enlace markdown normal al SVG y al PNG.
**Si falla**:
- *no pinta nada* → falta el navegador del kit (Playwright). Con checkout local: `--kit=<ruta>` (el kit) y
  `--plugin=<ruta>` (el plugin de diagramas `iswd-*`), y un `node_modules` con Playwright junto al kit.
- *sale en negro o vacío* → el estilo no lo reconoce el kit: usa el alias `insoft` (mismo tema).
- *no encuentra el módulo* → el `script` del componente: `js/components/iswd/vistas/iswd-er-diagram.min.mjs`
  (el plugin de diagramas) o `diagrams/er-diagram.min.js` (el módulo legacy del kit).
- *la hoja pierde lo que se escribió a mano* → `deno task docs:plugins` reescribe las hojas: lo que no sale
  del `PluginDef` va en `EXTRAS` (en `agents/scripts/docs/docs-plugins.ts`).

### 7. Normalizar el frontmatter y los wikilinks

```bash
cd <repo>
deno task docs:frontmatter      # agents/scripts/docs/docs-frontmatter.ts (idempotente)
```

**Verificación**: todas las hojas tienen `title`, `tags` y `aliases`; los enlaces a hojas hermanas son
wikilinks; lo que sale de `docs/` (skills, otros repos) sigue siendo un enlace normal.
**Si falla**: si una hoja pierde los corchetes de los alias, se quitan a mano (`aliases: [a, b]`, no `[[a, b]]`).

### 8. Actualizar las referencias y las pruebas

```bash
cd <repo>
grep -rn "doc/README.md\|doc/index.html" README.md agents/skills/ agents/specs/ src/ tests/
```

**Verificación**: no queda ninguna referencia a las rutas viejas; las specs describen el QUÉ nuevo.
**Si falla**: si una prueba comprueba la estructura vieja (rutas, nombres, ficheros), **se borra** y se
siembra la mínima del QUÉ nuevo (no se adapta una por una).

### 9. El gate en verde

```bash
cd <repo>
deno task test:all              # check + lint + test
```

**Verificación**: `ok | N passed | 0 failed`.
**Si falla**: `TS6133`/`TS2554` → son errores reales del código nuevo (parámetro sin usar, argumentos de más):
se corrigen en el código. Fallos de pruebas sobre rutas viejas → pruebas obsoletas: se borran y se siembran
las mínimas.

### 10. Limpieza

```bash
cd <repo>
rm -rf .tmp/            # temporales del render
git status --short      # solo los ficheros del encargo
```

**Verificación**: no quedan temporales ni ficheros de depuración; el diff solo toca lo del encargo.

## Informe (formato fijo)

```
INFORME docs-centralizadas
- Repo: <repo>
- Visores eliminados: <n> (lista)
- Hojas movidas a docs/: <n> (carpeta)
- Visor único: docs/index.html (hojas listadas: <n>)
- Hueco vertical: corregido (código y tablas miden su contenido)
- ER: <n> SVG en docs/999-Adjuntos/er/ (estilo paradigm) + general
- Frontmatter: <n> hojas normalizadas (title/tags/aliases)
- Referencias actualizadas: <ficheros>
- Pruebas borradas por refactor: <lista> · sembradas: <lista>
- Gate: deno task test:all → <N> passed, 0 failed
[[ENCARGO TERMINADO]]
```
