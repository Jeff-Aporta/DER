---
title: "Skill: estilo y reglas para modificar DER"
tags: [der, skills]
aliases: [estilo]
---

# Skill: estilo y reglas para modificar DER

[[transversales/der/agents/skills/README|← temario]] · lo vigila `tests/arch/arch.test.ts`; el WHAT vive en `agents/specs/` (mantenlo con `agents/specs/W2H.md`)

## Antes de tocar código

1. Ubica el WHAT en `agents/specs/FOUNDATION.md` (mapa) y la hoja de `docs/` del tema.
2. Cambia código + tests + docs + specs en el mismo commit.
3. `deno task check:all`, `deno lint`, `deno task test` en verde. Un test rojo se arregla, nunca se salta.
4. **`deno fmt` NO formatea DER** (está excluido en `fmt.exclude` a propósito): su configuración no puede expresar las
   dos reglas de estilo de arriba (parte siempre el cuerpo de una función y reparte un import largo en varias líneas, lo
   que además rompe el guardián «un import por línea»). El formateador de DER es el plugin de estilo: `deno lint` +
   `deno task codemod:estilo -- --aplicar`.

## Reglas de forma (todas con guardián)

- Tipos solo en `schemas.ts`, con `type` (nunca `interface`) y **cada tipo en una línea**. Constantes Zod `Z…` también solo ahí.
- **Un import por línea** para los VALORES; los TIPOS van en su PROPIA línea (`import type { X } from "…"`), nunca `type` suelto dentro de un import de valores. Lo vigila la regla de lint `estilo/import-type-propio` y el guardián BLOQUEANTE `tests/arch/estilo.test.ts` (se arregla con `deno task codemod:estilo -- --aplicar`). Internos por `@Jeff-Aporta/DER/…` con `.ts` (o el alias hermético del plugin: `@Jeff-Aporta/DER/plugins/<plugin>`); iswc por `@Jeff-Aporta/wc-*` fijado a SHA; nunca URLs directas.
- Barrels `index.ts`; carpetas kebab-case; ninguna carpeta de `src/`, `tests/` o `agents/specs/` con menos de dos elementos.
- **Sin ficheros sueltos junto a su carpeta**: un plugin no tiene `fns.ts` junto a `fns/`; la lógica se consolida DENTRO de la carpeta y su entrada es `fns/index.ts` (autor, 11-dic-2026). Lo vigila el detector `estructura-plugin` (`tests/arch/estructura-plugin.test.ts`).
- Miembros privados con `#`; `protected` solo para el contrato abstracto base→hijos.
- **JSDoc en todo lo exportado y en todo método público** (una línea basta, con el "para qué" y el caso borde).
- Cada archivo de `src/` enlaza por CDN la skill general y su skill particular.
- Una sentencia por línea; una función que sólo delega en otra no aporta: se aplana antes que ramificar.
- **Una función de UNA sola sentencia va COMPLETA en una línea** (firma + cuerpo): `export function totalDe(xs: number[]): number { return xs.reduce(sumar, 0); }`, `const doble = (n: number): number => n * 2;`. Lo vigila la regla de lint `estilo/funcion-una-sentencia` y el guardián BLOQUEANTE `tests/arch/estilo.test.ts`. **Excepción**: si la línea resultante pasa del ancho máximo del repo (110), o la sentencia ocupa varias líneas, o el cuerpo tiene un comentario, se deja como está.
- Plugins como JSON (`PluginDef` en `index.ts`, `Obj.insert` en `server.ts`); `irregularPaths` para lo que no es de una entidad, `paths` dentro de la entidad; `exposed` y `administrable` con el `false` explícito (su defecto es `true`).
- **Comodines en las rutas**: en el JSON de un plugin las rutas se citan con `@name`/`@singular`/`@plural` (el espacio de nombres del plugin), `@<entidad>#<attr>` (un atributo de una entidad: `#singular`, `#plural`, `#name`), `$<clave>` (el `path` de un irregular) y `%<clave>` (un alias: la tabla `alias` o el `alias:` de una ruta). Una entidad se cita SIEMPRE con selector. Es HERMÉTICO (un plugin sólo ve lo suyo), NO cambia la URL servida y es OPCIONAL (un `path` literal y extenso sigue siendo válido). El motor FALLA al cargar si un comodín no existe, si una entidad se cita sin selector, si una clave se repite en un espacio o si hay un ciclo. Lo vigila el detector BLOQUEANTE `alias-comodines` (`tests/arch/alias-comodines.test.ts`). Ver la skill `plugins.md`.
- **Banderas por constante**: las propiedades booleanas que se activan se importan de `src/00-common/banderas.ts` (`pk`, `unique`, `autoincrement`, `b36`, `virtual`, `sequence`, `listar`, `exposed`, `administrable`, `security`, `pks`, `requerido`, `cors`, `exposeErrors`, `mayus`, `sse`) y se usan con la propiedad abreviada (`{ type: "string", pk, listar }`). `autoIndexes` e `itemHooksOnLists` son constantes `false` (su defecto es `true`): `{ autoIndexes }` APAGA. Nunca `true` a mano en una definición (ni `false` a mano en esas dos): lo vigila `tests/objects/listado.test.ts` en `src/` y `agents/labs/`.
- **Lo que vale `false` no se escribe** si el defecto del sistema es `false`; sólo si el defecto es `true` (p. ej. `autoIndexes`). Las COLUMNAS son nulas por defecto: la obligatoria se marca con `nonNullable` (la bandera `true`); `nullable: false` ya no se escribe (lo vigila el detector `nullable`).
- **El listado lo marca cada columna** con `listar` (no hay `listColumns`): orden = orden de declaración; `orden` (posición, desde 1) sólo donde haga falta mover una columna.
- **Tipos base**: lo que se repite (id, fechas, empresa, autor, origen, evento) se hereda de los tipos base de `src/00-common/schemas.ts` (`FilaId`, `FilaCreada`, `FilaFechas`, `FilaEmpresa`, `FilaAutor`, `FilaOrigen`, `FilaEvento<S>`) con `type X = Base & { … }` en una línea.
- **Tipos base de las formas**: lo que se repite en los CONTRATOS (`nombre`, `uri`, `title`/`description`, `mime`, `tdespacio`+`iref`, `iapp`+`config`) se hereda igual (`ConNombre`, `ConNombreEn`, `ConUri`, `ConTitulo`, `ConTituloEs`, `ConMime`, `ConMimeArchivo`, `RefDespacio`, `AppConfig<T>`): un tipo que ya existe NO se re-declara.
- **JSON Schema**: el `$schema` sale de la constante `JSON_SCHEMA_DRAFT` y el objeto se arma con `esquemaObjeto(props, requeridos)` de `src/00-common/schemas.ts`: el literal `"https://json-schema.org/draft/2020-12/schema"` no se escribe en ninguna parte.
- POJOs indirectos (`controller.pojo`, `registry.pojo`); nunca exportar clases desde un plugin.
- **Props opcionales sin `| undefined`**: `campo?: Tipo` ya significa "puede no venir"; `campo?: Tipo | undefined` sobra (y abre la puerta a asignar `undefined` explícito). Lo vigila el detector `undefined-opcional`, que es **BLOQUEANTE** (`tests/arch/undefined-opcional.test.ts`): si aparece, se arregla con `deno task codemod:undefined -- --aplicar`.
- **Con `exactOptionalPropertyTypes` (activo desde el 15-dic-2026) una prop opcional NUNCA recibe `undefined` explícito**: si el valor puede faltar, se OMITE la prop (`...(valor === undefined ? {} : { prop: valor })`), nunca `prop: undefined`.
- **Los schemas que comparten su tipo con otro módulo se anotan con `ZodOf<T>`** (no con `z.ZodType<T>`): la salida de Zod lleva `undefined` en las props opcionales (así la produce `.optional()`) y `ZodOf<T>` lo declara sin reescribir el `T` del repo (`ZodOf` vive en `src/00-common/schemas.ts`). Un schema NUEVO cuyo tipo no se comparte con nadie se escribe con `z.infer` (la regla de abajo). OJO: `ZodOf<T>` NO se puede ANIDAR (su salida afloja las props obligatorias): un schema que va dentro de otro deriva su tipo con `z.infer`.
- **El tipo de un contrato se deriva del Zod** (`export type X = z.infer<typeof ZX>`): así el tipo y el Zod no pueden divergir y un campo nuevo no rompe a quien ya lo usaba. Cuando el Zod lleva una función, el `z.custom` va **parametrizado con su firma** (`z.custom<(args: Record<string, unknown>, ctx: McpCtxPlugin) => unknown>(...)`): si no, el `z.infer` la pierde y la función deja de ser invocable con sus argumentos.
- Capas hacia abajo (`00-common ← 01-objects ← 02-controllers ← 03-plugins`), client ⟂ server, dependencias por archivo.

## Las reglas del autor sobre los plugins (8-dic-2026)

1. **NADA QUEMADO SI YA EXISTE SU CONSTANTE**: si un valor ya tiene su `const` (p. ej. `CANALES_AVISO` en
   `com-notificaciones/schemas.ts`), se REUSA (`z.enum(CANALES_AVISO)`, `.default([...CANALES_AVISO])`). Nunca se
   reescribe la lista a mano.
2. **TODA LA LÓGICA EN EL CATÁLOGO DE FUNCIONES**: `fns.ts` (o `fns/` si crece: la entrada de la carpeta es `fns/index.ts`; cada import va
   DIRECTO al archivo que necesita y nunca hay un fichero suelto junto a la carpeta). `server.ts` e `index.ts` son SOLO cableado: ninguna función con lógica y ninguna
   `const` de valor (sólo el `PluginDef`/`ServerPluginDef`, imports, re-exports y handlers que llaman al catálogo).
3. **TODAS LAS CONSTANTES EN `schemas.ts`**: tipos, Zod y constantes (listas, números, cabeceras, rutas).
4. **EL MCP EN `server.ts`**: no existe ningún `mcp.ts`; la definición MCP vive en el `ServerPluginDef` de `server.ts`,
   mínima pero personalizada por plugin (acciones reales, descripciones propias, rutas extra como herramientas).
   `index.ts` queda con el JSON y los alias.
5. **FUNCIÓN DE UNA SENTENCIA**: si el cuerpo de una función es UNA sola sentencia, la función completa va en UNA
   línea (firma + cuerpo).
6. **IMPORT TYPE**: los tipos se importan en su PROPIA línea (`import type { X } from "…"`); los valores, en otra.
   Nunca `type` suelto dentro de un import de valores.
7. **DETECTORES**: `deno task auditar` informa de 12 reglas; dos son **BLOQUEANTES** (`undefined-opcional` y
   `exports-muertos`: las vigilan `tests/arch/`). Los demás avisan: `nullable`, `html-quemado`, `prefijo-der`,
   `snake-kebab`, `unicidad-nombres`, `mcp-faltante` (todo plugin con `PluginDef` lo expone), `constantes-fuera-de-schemas`
   (sólo las constantes de VALOR: el `PluginDef`/`ServerPluginDef` y las funciones no lo son), `estructura-plugin`,
   `sql-crudo` y `cableado-plugin`.
8. **LAS DOS REGLAS DE ESTILO SON REGLAS DE LINT** (no del `auditar`): viven en el plugin `agents/scripts/lint/estilo.ts`, que
   `deno.json` registra en `lint.plugins`. `deno lint` (parte del gate) las hace fallar sobre `src/`, `tests/`, `agents/scripts/` y
   `agents/`; el guardián BLOQUEANTE `tests/arch/estilo.test.ts` las repite sobre TODO el repo, incluidos los `agents/labs/`
   (que `deno lint` no cubre). Las dos: `estilo/import-type-propio` y `estilo/funcion-una-sentencia`.
   El codemod que las arregla es `agents/scripts/codemods/codemod-estilo.mjs` (`deno task codemod:estilo -- --aplicar`).

Estructura de un plugin: `schemas.ts` (tipos, Zod, constantes y `MCP_<PLUGIN>`) · `index.ts` (el `PluginDef` y los
alias) · `server.ts` (sólo cableado + el MCP) · `fns.ts`/`fns/` (el catálogo de funciones; si es carpeta, su entrada es
`fns/index.ts`) · `client.ts` cuando el plugin tiene cliente. La fábrica (`crear<Plugin>`) vive en `fns/servidor.ts` y el `server.ts` la re-exporta.

## Dónde va cada cosa

| Cambio | Archivos |
|---|---|
| tipo nuevo transversal | `src/00-common/schemas.ts` |
| tipo que depende de Kysely | `src/02-controllers/server/schemas.ts` |
| motor nuevo | constante en `server/engines.ts` + fábrica `server/<motor>.ts` + `ALLOWED` del guardián + `tests/server/engines.test.ts` |
| plugin nuevo | `src/03-plugins/<categoría>/<plugin>/{schemas,index,server}.ts` (categoría numerada por prefijo: `CATEGORIAS_PLUGINS` en `agents/scripts/docs/docs-plugins.ts`) + exportes en `03-plugins/index.ts` y `client.ts` + skill `agents/skills/<plugin>.md`. Las rutas del `PluginDef` se escriben con los **comodines** de la gramática (`@ # $ %`: `@plural/…` para el espacio de nombres del plugin, `@<entidad>#plural/…` para las que cuelgan de una entidad, `$<clave>` para repetir una URL y `%<clave>` para un alias): el patrón está en la skill `plugins.md` (W-PLG-148) |
|ER de un plugin | `agents/scripts/diagramas/er-diagramas.ts` (`deno task er:diagramas`): fuente en `docs/999-Adjuntos/er/fuentes/<plugin>.json` (con `attrs: { "diagram-style": "paradigm" }`) y **SVG + PNG** en `docs/999-Adjuntos/er/<plugin>.svg` y `.png` (los pinta `agents/scripts/diagramas/diagramas.ts` con Playwright headless: Edge o, si no hay, Chromium); la hoja lo incrusta con `![[er/<plugin>.svg]]` y enlaza los dos formatos |
| hoja de un plugin | `docs/050-Plugins/<plugin>.md` (frontmatter Obsidian `title`/`tags`/`aliases`, wikilinks `[[hoja]]`); se GENERA con `deno task docs:plugins` desde UNA plantilla (`agents/scripts/docs/secciones.ts`; texto humano en `agents/scripts/docs/<plugin>.md`; diagramas de `diagram-rich.ts`; detalle en `docs/030-Controllers/040-Documentacion-servida.md`) y el frontmatter de todas las hojas se normaliza con `deno task docs:frontmatter`. En `src/` NO hay documentación: solo el mapa `src/03-plugins/README.md` |
| diagrama de los docs | fuente en `docs/999-Adjuntos/010-Diagramas/fuentes/<slug>.json` (con `attrs: { "diagram-style": "paradigm" }` y sin título interno: la leyenda de la figura lo nombra), `deno task diagramas:svg` y en la hoja `[![Alt](../999-Adjuntos/010-Diagramas/<slug>.svg)](../999-Adjuntos/010-Diagramas/<slug>.svg)`. `iswc-state-diagram` no admite ese estilo y sale negro en SVG: usa flowchart |
| regla de negocio | spec `[W-*]` nuevo + test que la describe |

## Nomenclatura

`UsuarioSchema` / `Usuario` / `UsuarioEntity` / `usuarios` (controller). Tablas con prefijo de dominio (`id_*`, `com_*`, `pag_*`, `ops_*`, `dat_*`, `sis_*`) y la carpeta del plugin con el mismo (`id-identity`, `com-mensajes`…). Nombres de entidad `dominio.entidad`. Mensajes de error en español.
