---
title: Los scripts (las herramientas)
description: "El índice de TODOS los scripts de DER: qué hace cada uno, cómo se corre (deno o node), qué entrada toma y qué salida deja. Agrupados en auditoria, codemods, construccion, datos, diagramas, docs, formato y lint."
Estado: vigente
Autor: Jeff Aporta
tags: [agents, scripts]
aliases: [scripts, herramientas]
---

# Los scripts (las herramientas)

Los **scripts** son las herramientas: detectores, codemods, generadores y constructores.
Todos viven aquí (bajo `agents/scripts/`), **nunca en la raíz**: la raíz es para el producto (la librería, sus
documentación y sus pruebas). Los laboratorios (los experimentos que no son producto) viven en `agents/labs/`.

> La regla del autor (16-dic-2026): lo que es de los agentes vive bajo `agents/`; los scripts se agrupan por
> propósito en `agents/scripts/<grupo>/` (un solo nivel de carpeta) y este `.md` los lista TODOS.
> El estándar de esta estructura: `dsh-homogenize/agents/specs/estandar-homogenizacion.md`.

## Cómo se corren

- **Con `deno`**: casi todos. `deno run -A <ruta>` o, si tienen tarea, `deno task <tarea>`.
- **Con `node`**: los de `formato/` y `runbooks/` (y nada más): son las herramientas que el autor corre
  en CUALQUIER repo del ecosistema, incluso sin Deno. Ver «Los que se quedan en su lenguaje» más abajo.
- Todos llevan `--ayuda` o `--help` (salida legible) y **códigos 0/1/2** (0 correcto, 1 fallo, 2 uso incorrecto).
- Los que **escriben** en el repo piden confirmación explícita (`--aplicar`); sin ella sólo informan (dry-run).

## Las carpetas (por grupo)

| Carpeta | Qué hay |
|---|---|
| `agents/scripts/asistente/` | la comprobación del asistente de IA en un equipo |
| `agents/scripts/auditoria/` | los detectores de la auditoría de DER, su informe y el inspector de invariantes |
| `agents/scripts/codemods/` | los codemods (reescriben el código) y los detectores de código |
| `agents/scripts/construccion/` | los que construyen artefactos que se versionan (núcleo, bundle, controllers) |
| `agents/scripts/datos/` | los que tocan datos (las URLs resueltas, los renombres de tabla) |
| `agents/scripts/diagramas/` | los diagramas (ER y general) en SVG y PNG |
| `agents/scripts/docs/` | los generadores de la documentación (hojas de plugin, frontmatter) y el texto humano |
| `agents/scripts/formato/` | las reglas de formato del autor (detector y codemods) |
| `agents/scripts/runbooks/` | los guiones que ejecutan un runbook entero |
| `agents/scripts/lint/` | el plugin de `deno lint` con las reglas de estilo de DER |

## Los scripts

### `auditoria/` — los detectores

El detector `undefined-opcional` (y el `alias-comodines`) son **BLOQUEANTES**: los vigilan pruebas del gate
(`tests/arch/`). Los demás sólo **informan**. El contexto que comparten lo arma `escanearRepo()` (de `lib.ts`).

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`auditar.ts`](auditoria/auditar.ts) | Lanza **todos** los detectores e informa (no falla por los que sólo informan). | `deno task auditar` | el repo (raíz) | el informe por consola y, con `--json`, en JSON |
| [`informe.ts`](auditoria/informe.ts) | Da forma al informe de la auditoría (texto para humanos, con las excepciones explícitas). | lo llama `auditar.ts` | los hallazgos | el informe (texto o JSON) |
| [`lib.ts`](auditoria/lib.ts) | Las utilidades compartidas: listar ficheros, leer, relativizar, descubrir plugins, cargar definiciones, buscar en un plugin. | módulo (lo importan los detectores) | rutas del repo | datos (textos, plugins, hallazgos) |
| [`ayuda-prueba.ts`](auditoria/ayuda-prueba.ts) | Plugins **falsos** (en memoria) para probar los detectores sin tocar el disco. | módulo (lo importan las pruebas) | — | definiciones de plugin de mentira |
| [`invariantes.ts`](auditoria/invariantes.ts) | El **inspector** del catálogo de invariantes: mira los casos base (pagos, tiquetes, errores, embeddings) contra una base y dice cuáles están OK y cuáles ROTOS. No repara (salvo `--marcar`). | `deno task invariantes -- --sqlite <ruta>` (o `DER_DB`) | la base de datos (sólo lectura) | el estado de cada caso (código 0/1) y, con `--json`, el JSON |
| [`detector-alias-comodines.ts`](auditoria/detector-alias-comodines.ts) | Avisa de los prefijos de ruta que se escriben a mano cuando hay un **comodín** que los compacta. **BLOQUEANTE**. | `deno run -A agents/scripts/auditoria/detector-alias-comodines.ts` | los plugins del repo | hallazgos |
| [`detector-alias-rutas.ts`](auditoria/detector-alias-rutas.ts) | Avisa de los prefijos de ruta **repetidos** que no usan comodín. | `deno run -A agents/scripts/auditoria/detector-alias-rutas.ts` | los plugins del repo | hallazgos |
| [`detector-cableado-plugin.ts`](auditoria/detector-cableado-plugin.ts) | El `server.ts` y el `index.ts` de un plugin son **sólo cableado** (nada de lógica ni constantes ahí). | `deno run -A agents/scripts/auditoria/detector-cableado-plugin.ts` | los plugins del repo | hallazgos |
| [`detector-constantes-fuera-de-schemas.ts`](auditoria/detector-constantes-fuera-de-schemas.ts) | Las constantes de **valor** de un plugin viven en su `schemas.ts`. | `deno run -A agents/scripts/auditoria/detector-constantes-fuera-de-schemas.ts` | los plugins del repo | hallazgos |
| [`detector-estructura-plugin.ts`](auditoria/detector-estructura-plugin.ts) | La estructura de la carpeta del plugin (`index.ts`, `schemas.ts`, `fns.ts`/`fns/`, `server.ts`, `client.ts`). | `deno run -A agents/scripts/auditoria/detector-estructura-plugin.ts` | los plugins del repo | hallazgos |
| [`detector-exports-muertos.ts`](auditoria/detector-exports-muertos.ts) | Un `export` que nadie importa es **código muerto**. | `deno run -A agents/scripts/auditoria/detector-exports-muertos.ts` | el repo | hallazgos |
| [`detector-hermeticidad-plugins.ts`](auditoria/detector-hermeticidad-plugins.ts) | Cada plugin es **hermético** (copiable a un repo aparte sin tocar nada de fuera). | `deno run -A agents/scripts/auditoria/detector-hermeticidad-plugins.ts` | los plugins del repo | hallazgos |
| [`detector-html-quemado.ts`](auditoria/detector-html-quemado.ts) | En DER no hay **HTML quemado** (`<!DOCTYPE`, `<html>`) en el `server.ts` de los plugins. | `deno run -A agents/scripts/auditoria/detector-html-quemado.ts` | el repo | hallazgos |
| [`detector-mcp-faltante.ts`](auditoria/detector-mcp-faltante.ts) | **Todos** los plugins exponen MCP (activo por defecto). | `deno run -A agents/scripts/auditoria/detector-mcp-faltante.ts` | los plugins del repo | hallazgos |
| [`detector-nullable.ts`](auditoria/detector-nullable.ts) | Las columnas son nulas por defecto: la forma vieja es `nonNullable: true`. | `deno run -A agents/scripts/auditoria/detector-nullable.ts` | los plugins del repo | hallazgos |
| [`detector-pk-b36.ts`](auditoria/detector-pk-b36.ts) | Una pk **numérica** no puede viajar por una URL: el id va en `b36` (base 36) o es clave de negocio. | `deno run -A agents/scripts/auditoria/detector-pk-b36.ts` | los plugins del repo | hallazgos |
| [`detector-plural-s-redundante.ts`](auditoria/detector-plural-s-redundante.ts) | Avisa del comodín `/s` del plural que **sobra**. | `deno run -A agents/scripts/auditoria/detector-plural-s-redundante.ts` | los plugins del repo | hallazgos |
| [`detector-prefijo-der.ts`](auditoria/detector-prefijo-der.ts) | Nada en DER lleva el prefijo `der_`. | `deno run -A agents/scripts/auditoria/detector-prefijo-der.ts` | los plugins del repo | hallazgos |
| [`detector-snake-kebab.ts`](auditoria/detector-snake-kebab.ts) | El singular y el plural no llevan `_` ni `-` (son palabras). | `deno run -A agents/scripts/auditoria/detector-snake-kebab.ts` | los plugins del repo | hallazgos |
| [`detector-sql-crudo.ts`](auditoria/detector-sql-crudo.ts) | En los plugins no hay **SQL CRUDO** (texto que se inyecta sin pasar por Kysely). **BLOQUEANTE**. | `deno run -A agents/scripts/auditoria/detector-sql-crudo.ts` | los plugins del repo | hallazgos |
| [`detector-undefined-opcional.ts`](auditoria/detector-undefined-opcional.ts) | Las props opcionales se escriben `campo?: Tipo`, nunca `campo?: Tipo \| undefined`. **BLOQUEANTE**. | `deno run -A agents/scripts/auditoria/detector-undefined-opcional.ts` | el repo | hallazgos |
| [`detector-unicidad-nombres.ts`](auditoria/detector-unicidad-nombres.ts) | El singular y el plural son **únicos** entre todos los plugins. | `deno run -A agents/scripts/auditoria/detector-unicidad-nombres.ts` | los plugins del repo | hallazgos |
| [`schemas.ts`](auditoria/schemas.ts) | Los tipos compartidos de este grupo. | módulo | — | (es un fichero de tipos) |
| [`api-publica.json`](auditoria/api-publica.json) | Las **excepciones** de la API pública (lo que sí puede quedar exportado sin consumidor). | lo lee `auditar.ts` | — | (es un fichero de datos) |

### `auditoria/` — las pruebas de los detectores

Cada detector tiene su prueba (`prueba-<detector>_test.ts`), y todas las pruebas se corren con:

```sh
deno test -A agents/scripts/auditoria/
```

| Prueba | Qué prueba |
|---|---|
| [`prueba-alias-comodines_test.ts`](auditoria/prueba-alias-comodines_test.ts) | el detector de los comodines de ruta |
| [`prueba-alias-rutas_test.ts`](auditoria/prueba-alias-rutas_test.ts) | el detector de los prefijos repetidos |
| [`prueba-cableado-plugin_test.ts`](auditoria/prueba-cableado-plugin_test.ts) | el detector del cableado de los plugins |
| [`prueba-constantes-fuera-de-schemas_test.ts`](auditoria/prueba-constantes-fuera-de-schemas_test.ts) | el detector de las constantes fuera del `schemas.ts` |
| [`prueba-estructura-plugin_test.ts`](auditoria/prueba-estructura-plugin_test.ts) | el detector de la estructura del plugin |
| [`prueba-exports-muertos_test.ts`](auditoria/prueba-exports-muertos_test.ts) | el detector de los exports muertos |
| [`prueba-html-quemado_test.ts`](auditoria/prueba-html-quemado_test.ts) | el detector del HTML quemado |
| [`prueba-informe_test.ts`](auditoria/prueba-informe_test.ts) | el informe de la auditoría |
| [`prueba-mcp-faltante_test.ts`](auditoria/prueba-mcp-faltante_test.ts) | el detector del MCP que falta |
| [`prueba-nullable_test.ts`](auditoria/prueba-nullable_test.ts) | el detector de `nullable:` |
| [`prueba-pk-b36_test.ts`](auditoria/prueba-pk-b36_test.ts) | el detector de las pk en base 36 |
| [`prueba-plural-s-redundante_test.ts`](auditoria/prueba-plural-s-redundante_test.ts) | el detector del `/s` de sobra |
| [`prueba-prefijo-der_test.ts`](auditoria/prueba-prefijo-der_test.ts) | el detector del prefijo `der_` |
| [`prueba-snake-kebab_test.ts`](auditoria/prueba-snake-kebab_test.ts) | el detector de `_` y `-` en los nombres |
| [`prueba-sql-crudo_test.ts`](auditoria/prueba-sql-crudo_test.ts) | el detector del SQL crudo |
| [`prueba-undefined-opcional_test.ts`](auditoria/prueba-undefined-opcional_test.ts) | el detector de `?: Tipo \| undefined` |
| [`prueba-unicidad-nombres_test.ts`](auditoria/prueba-unicidad-nombres_test.ts) | el detector de los nombres repetidos |

### `codemods/` — los que reescriben el código

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`codemod-agregado-a-plugins.ts`](codemods/codemod-agregado-a-plugins.ts) | Los imports del **agregado** de plugins pasan al plugin que los tiene (el agregado es un catálogo, no un rodeo). | `deno run -A agents/scripts/codemods/codemod-agregado-a-plugins.ts` | el repo | los ficheros reescritos (informa del diff) |
| [`codemod-alias-comodines.ts`](codemods/codemod-alias-comodines.ts) | Aplica lo que avisa el detector `alias-comodines`: compacta los prefijos con comodines **sin cambiar ninguna URL**. | `deno task alias:codemod` (informa) · `deno task alias:codemod -- --aplicar` | el repo | los plugins reescritos |
| [`codemod-estilo.ts`](codemods/codemod-estilo.ts) | Deja el repo con las dos reglas de estilo: los tipos en su propia línea y las funciones de una sentencia en una línea. | `deno task codemod:estilo` (informa) · `deno task codemod:estilo -- --aplicar` | el repo (o las rutas dadas) | los ficheros reescritos |
| [`codemod-exports-muertos.ts`](codemods/codemod-exports-muertos.ts) | Deja el repo sin **exports muertos** (quita el `export` o marca la API pública). | `deno task codemod:exports` (informa) · `deno task codemod:exports -- --aplicar` | el repo | los ficheros reescritos |
| [`codemod-hermeticizar-plugins.ts`](codemods/codemod-hermeticizar-plugins.ts) | Deja cada plugin **hermético**: dos entradas públicas (`client.ts`, `server.ts`) y el catálogo de funciones. | `deno run -A agents/scripts/codemods/codemod-hermeticizar-plugins.ts [--fase estructura\|imports]` | los plugins | los plugins reescritos |
| [`codemod-ops-a-action.ts`](codemods/codemod-ops-a-action.ts) | `ops: { … }` → `action` (+ `variant`): la gramática nueva de las rutas. | `deno run -A agents/scripts/codemods/codemod-ops-a-action.ts [--dry-run] [fichero…]` | los ficheros con `ops` | los ficheros reescritos |
| [`codemod-undefined-opcional.ts`](codemods/codemod-undefined-opcional.ts) | Quita el `\| undefined` de las props y los parámetros opcionales. | `deno task codemod:undefined` (informa) · `deno task codemod:undefined -- --aplicar` | el repo | los ficheros reescritos |
| [`comprobar-nombres-publicos.ts`](codemods/comprobar-nombres-publicos.ts) | Comprueba que la migración `ops` → `action` **no cambió** el conjunto de nombres públicos. | `deno run -A agents/scripts/codemods/comprobar-nombres-publicos.ts [--json]` | el HEAD y el árbol de trabajo | el informe (código 1 si cambia un nombre) |
| [`detectar-ops.ts`](codemods/detectar-ops.ts) | Detecta las rutas que **todavía** declaran `ops` (o que no declaren su `action`). | `deno run -A agents/scripts/codemods/detectar-ops.ts [--json] [carpeta…]` | el repo | los hallazgos |
| [`detectar-vendor-controllers.ts`](codemods/detectar-vendor-controllers.ts) | Detecta los **controllers vendorizados** en un front (con `public-controllers` el front importa los módulos de su API). | `deno run -A https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@<pin>/agents/scripts/codemods/detectar-vendor-controllers.ts --front ./front/src` | la carpeta del front | los hallazgos (código 1 si hay vendor) |
| [`hermeticizar-entradas.ts`](codemods/hermeticizar-entradas.ts) | Regenera las **entradas públicas** de los plugins (`index.ts`) y los catálogos (`fns/index.ts`) con la cabecera que el repo exige. | `deno run -A agents/scripts/codemods/hermeticizar-entradas.ts` | los plugins | las entradas reescritas |
| [`schemas.ts`](codemods/schemas.ts) | Los tipos compartidos de este grupo. | módulo | — | (es un fichero de tipos) |
| [`codemod-exports-muertos_test.ts`](codemods/codemod-exports-muertos_test.ts) | La prueba del codemod de exports muertos. | `deno test -A agents/scripts/codemods/` | — | el veredicto |
| [`codemod-undefined-opcional_test.ts`](codemods/codemod-undefined-opcional_test.ts) | La prueba del codemod de `undefined` opcional. | `deno test -A agents/scripts/codemods/` | — | el veredicto |

### `construccion/` — los artefactos que se versionan

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`controllers-build.ts`](construccion/controllers-build.ts) | Escribe en la API el artefacto de los **controllers de cliente** (manifiesto, núcleo, un módulo ESM por plugin y sus `.d.ts`), con la misma función que usa el runtime. | `deno task controllers:build` | los plugins del repo | `public-controllers.gen.json` y los módulos del front |
| [`navegador-construir.ts`](construccion/navegador-construir.ts) | Construye el **bundle ESM** del motor de navegador (`src/02-controllers/navegador/navegador.js`). | `deno task navegador:bundle` | `navegador-entrada.ts` y el motor | `navegador.js` (versionado) |
| [`navegador-entrada.ts`](construccion/navegador-entrada.ts) | La **entrada** del bundle del motor de navegador (lo que se empaqueta). | lo usa `navegador-construir.ts` | el motor | el módulo ESM |
| [`public-controllers-construir.ts`](construccion/public-controllers-construir.ts) | Construye el **núcleo** de public-controllers (`core.js`): el lado cliente de DER + zod + los JSON de cliente. | `deno task public-controllers:core` | `public-controllers-nucleo.ts` | `core.js` (versionado) |
| [`public-controllers-nucleo.ts`](construccion/public-controllers-nucleo.ts) | La **entrada** del núcleo de public-controllers. | lo usa `public-controllers-construir.ts` | el cliente de DER y los plugins | el módulo ESM |
| [`schemas.ts`](construccion/schemas.ts) | Los tipos compartidos de este grupo. | módulo | — | (es un fichero de tipos) |

### `datos/` — los que tocan datos

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`medir-salida.ts`](datos/medir-salida.ts) | Mide el **coste de validar la salida**: 1000 filas con tres relaciones, con la validación puesta y quitada. | `deno task medir:salida` | nada (SQLite en memoria) | los tiempos por consola |
| [`renombrar-tablas.ts`](datos/renombrar-tablas.ts) | Aplica los **renombres de tabla** de DER (por prefijo de dominio) sobre una base que ya existe. Idempotente. | `deno task tablas:renombrar` | la base (SQLite o Postgres) | la base con las tablas renombradas |
| [`volcar-urls.ts`](datos/volcar-urls.ts) | Vuelca las **URLs resueltas** de todos los plugins (la foto de sus rutas): la prueba de que un refactor de comodines no cambia ninguna URL. | `deno task urls:volcar` (escribe) · `deno task urls:comprobar` (compara) | los plugins del repo | `tests/plugins/nucleo/urls-doradas.json` |

### `diagramas/` — los diagramas

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`diagramas.ts`](diagramas/diagramas.ts) | Pinta el diagrama de DER (entidad-relación y de clases) en **SVG y PNG**, con el kit de diagramas. | `deno task diagramas:render` | las fuentes JSON del diagrama | los SVG y los PNG en `docs/999-Adjuntos/010-Diagramas/` |
| [`er-diagramas.ts`](diagramas/er-diagramas.ts) | Escribe las fuentes y renderiza el **ER de cada plugin** (y el general) con el kit. | `deno task er:diagramas` | los plugins del repo | las fuentes JSON y los SVG |

### `asistente/` — el asistente de IA

| Script | Qué hace | Cómo se corre | Lee | Produce |
|---|---|---|---|---|
| [`probar-asistente.ts`](asistente/probar-asistente.ts) | Comprueba en un equipo el asistente de las apps de punta a punta (dsh, OpenRouter, MCP y permisos), con un API en memoria. | `deno run -A agents/scripts/asistente/probar-asistente.ts` | `OPENROUTER_API_KEY` y `OPENROUTER_API_KEY_2` del entorno | una línea JSON; 0 bien, 1 fallo |
| [`dsh-confinado.sh`](asistente/dsh-confinado.sh) | Enciende dsh aislado en un servidor Linux: usuario desechable, sin ver datos ni secretos. | lo lanza `AsistenteController` (`dsh: ["/opt/asistentes/dsh-confinado.sh"]`) | `DSH_HOME` y `ASISTENTE_LLAVE_*` del entorno | el dsh, por stdio |

### `docs/` — la documentación

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`docs-plugins.ts`](docs/docs-plugins.ts) | Genera la hoja de **cada plugin** en `docs/050-Plugins/`, las fuentes JSON de los diagramas ER y el índice del visor (la lista de hojas agrupada por carpeta, una línea por carpeta). | `deno task docs:plugins` | los plugins del repo | las hojas, las fuentes y `docs/index.html` |
| [`docs-frontmatter.ts`](docs/docs-frontmatter.ts) | Normaliza **todas** las hojas de `docs/` al formato Obsidian (frontmatter y wikilinks). | `deno task docs:frontmatter` | las hojas de `docs/` | las hojas normalizadas |
| [`fuente.ts`](docs/fuente.ts) | La **fuente** de la hoja de un plugin: todo lo que la plantilla necesita, inferido de su definición. | módulo (lo llama `docs-plugins.ts`) | la definición del plugin | el contexto de la hoja |
| [`humano.ts`](docs/humano.ts) | El **texto humano** de cada plugin (lo que resuelve, cuándo usarlo): lo escribe una persona, nunca se genera. | módulo (lo llama `docs-plugins.ts`) | `agents/scripts/docs/<plugin>.md` | el texto por clave |
| [`secciones.ts`](docs/secciones.ts) | Las **secciones** de la hoja de un plugin (una función por sección, con la misma forma). | módulo (lo llama `docs-plugins.ts`) | el contexto de la hoja | las líneas del markdown |
| [`com-atencion.md`](docs/com-atencion.md) · [`com-calificaciones.md`](docs/com-calificaciones.md) · [`com-mensajes.md`](docs/com-mensajes.md) · [`com-notificaciones.md`](docs/com-notificaciones.md) · [`com-reacciones.md`](docs/com-reacciones.md) · [`dat-archivos.md`](docs/dat-archivos.md) · [`dat-cdn.md`](docs/dat-cdn.md) · [`dat-cuturl.md`](docs/dat-cuturl.md) · [`dat-embeddings.md`](docs/dat-embeddings.md) · [`dat-rag.md`](docs/dat-rag.md) · [`id-identity.md`](docs/id-identity.md) · [`id-permisos.md`](docs/id-permisos.md) · [`id-roles.md`](docs/id-roles.md) · [`ops-penalizaciones.md`](docs/ops-penalizaciones.md) · [`ops-tks.md`](docs/ops-tks.md) · [`pag-pagos.md`](docs/pag-pagos.md) · [`sis-apps.md`](docs/sis-apps.md) · [`sis-disparadores.md`](docs/sis-disparadores.md) · [`sis-errores.md`](docs/sis-errores.md) · [`sis-historial.md`](docs/sis-historial.md) · [`sis-mcp.md`](docs/sis-mcp.md) · [`sis-vistas.md`](docs/sis-vistas.md) · [`sis-voz.md`](docs/sis-voz.md) · [`sis-websocket.md`](docs/sis-websocket.md) | El texto humano de cada plugin (23 hojas): lo que resuelve, cuándo usarlo. | (no se ejecutan: los lee `humano.ts`) | — | (son las fuentes del texto) |

### `formato/` — las reglas de formato del autor

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`check-formato.mjs`](formato/check-formato.mjs) | El **detector** de las tres reglas de formato (una sentencia por línea, un type por línea, `type` en vez de `interface`). | `node agents/scripts/formato/check-formato.mjs --repo .` | el repo (o `--raiz <carpeta>`) | las violaciones (`archivo:línea`), código 1 si hay alguna |
| [`codemod-formato.mjs`](formato/codemod-formato.mjs) | Parte las líneas con dos sentencias (no toca la lógica). | `node agents/scripts/formato/codemod-formato.mjs --repo . [--aplicar]` | el repo | los ficheros reescritos |
| [`codemod-tipos.mjs`](formato/codemod-tipos.mjs) | Deja cada type en una línea y convierte `interface` en `type`. | `node agents/scripts/formato/codemod-tipos.mjs --repo . [--aplicar]` | el repo | los ficheros reescritos |

### `lint/` — el linter

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`estilo.ts`](lint/estilo.ts) | El **plugin de `deno lint`** con las dos reglas de estilo de DER (los tipos en su propia línea; una función de una sentencia, en una línea). | lo carga `deno lint` (está en `lint.plugins` de `deno.json`) | los ficheros que se lintean | los avisos de `deno lint` |
| [`schemas.ts`](lint/schemas.ts) | Los tipos del linter. | módulo | — | (es un fichero de tipos) |

### `runbooks/` — los guiones de los runbooks

| Script | Qué hace | Cómo se corre | Entradas | Salidas |
|---|---|---|---|---|
| [`visor-playwright.mjs`](runbooks/visor-playwright.mjs) | Comprueba en un navegador el visor de `docs/`: pinta la hoja principal y otra del índice, sin errores de consola ni respuestas de 400 o más. | `node agents/scripts/runbooks/visor-playwright.mjs --kit=<checkout del kit>` | `docs/` del repo (`--repo`) y el Playwright del kit | el informe por consola; 0 bien, 1 fallo, 2 uso |

## Los que se quedan en su lenguaje

Sólo cuatro: los tres de `formato/` y el de `runbooks/`. **Se quedan en `.mjs` a propósito**, porque son las herramientas de
formato que el autor corre con **node plano** en cualquier repo del ecosistema (muchos no tienen Deno) y su
invocación por ruta (`node agents/scripts/formato/check-formato.mjs --repo .`) es contrato con esos repos.
Pasarlos a TypeScript obligaría a un node ≥ 22.18 (con el stripping de tipos) y rompería esas invocaciones.
El resto de los scripts (los que estaban en `tools/`) han pasado a TypeScript.

## Qué NO va aquí

- La **librería** (el producto): `src/`.
- Las **pruebas** del producto: `tests/`.
- La **documentación** del producto: `docs/`.
- Los **laboratorios** (los experimentos que no son producto): `agents/labs/`.
