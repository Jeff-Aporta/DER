---
title: Documentación servida (/doc)
Estado: vigente
Autor: 
tags: [controllers, doc]
aliases: [Documentacion-servida, documentacion-servida]
---

# Documentación servida (`/doc` y `/doc?v=1`)

Un controller puede publicar su documentación para que humanos y agentes LLM se contextualicen. La base es **siempre el md autogenerado** (una utilidad de la librería). El controller solo agrega secciones.

## Publicarla es explícito: `exposeDoc`

La doc de una entidad **no** se publica por defecto. Se pide con la bandera `exposeDoc: true`, en la definición de la entidad o en la config del controller (la del controller manda):

```ts
defineEntity({ pojo: Producto, singular: "producto", plural: "productos", exposeDoc: true });
new ServerController(CategoriaEntity, { db, table: "categorias", exposeDoc: true });
```

Sin la bandera no existe `plural/doc` (404) y la entidad tampoco sale en el índice ni en el libro del API. El `{base}/doc` general existe siempre y lista solo las entidades que publican su doc.

| Ruta | Respuesta |
|---|---|
| `GET plural/doc` | `text/markdown`: contrato autogenerado de la entidad + las fuentes `doc` concatenadas como secciones |
| `GET plural/doc?v=1` | `text/html`: esa misma doc en `<docs-book>` (el visor del libro de DER) |
| `GET {base}/doc` | índice autogenerado del API + las fuentes de `RouterOptions.doc` como secciones |
| `GET {base}/doc?v=1` | el libro del API: el índice y una hoja por entidad (`productos.md`, `pedido-lineas.md`…) |

## Md autogenerado

Se genera desde la definición compartida de la entidad: rutas (con `basePath`), columnas (tipo, pk, nulos, default, enum, molde Zod), relaciones, **diagrama entidad-relación**, endpoints especiales, `plural/cfg` (si el server lo expone), el modo del PUT singular, consulta y verificaciones.

Cada hoja de entidad trae tres diagramas, que la vista dibuja con el plugin de diagramas del kit:

| Sección | Fence | Qué cuenta |
| --- | --- | --- |
| Diagrama entidad-relación | ` ```iswc-er ` | La entidad **y las tablas con las que se relaciona en los dos sentidos** (las que apunta y las que la apuntan), aunque esas no publiquen su doc. Los colores dicen de quién es cada tabla: un cajón para **esta entidad**, otro para **su dominio** (el plugin que la sirve, o la app) y uno por cada **dominio ajeno** que consume o la consume. Una relación y su inversa se dibujan una sola vez. |
| Diagrama de componentes | ` ```iswc-component-diagram ` | Quién la llama (`ClientController`), quién la sirve (router y `ServerController`) y dónde se guarda (la tabla), más los dominios ajenos con los que se relaciona. |
| Rutas ilustradas | ` ```iswc-flowchart diagram-style=iswc ` | El diagrama enriquecido: **carriles en columna** (Cliente · API · Controller · Base de datos), cada uno con su pieza real: los métodos del cliente, las rutas, los métodos del controller y la tabla con sus operaciones SQL. |

El dominio de una entidad lo da `dominioDe(entity)`: el plugin que registró su ruta, o `app`. En el markdown crudo cada diagrama queda como JSON legible.

## La hoja de cada plugin (una sola plantilla)

Las hojas de `docs/050-Plugins/<plugin>.md` no se escriben a mano: las genera `deno task docs:plugins` (`tools/docs-plugins.ts`) desde la definición del plugin, con **las mismas secciones, en el mismo orden y con la misma profundidad**. Una sección que no aplica no se omite: dice en una línea que no aplica («Este plugin no expone SSE.»).

| # | Sección | De dónde sale |
| --- | --- | --- |
| 1 | Qué resuelve | texto humano (`tools/docs-plugins/human/<plugin>.md`) |
| 2 | Cuándo usarlo | texto humano |
| 3 | Consumo por CDN | import map con el SHA fijo de DER |
| 4 | Entidades | las entidades del plugin: tabla, rutas, CRUD y su `description` |
| 5 | Columnas por entidad | tipo, clave, nulo, valor por defecto, valores y la `description` de cada columna; relaciones |
| 6 | Rutas | CRUD de las entidades · rutas del plugin (con su seguridad y `description`) · rutas SSE |
| 7 | Configuración y banderas | las claves de `cfg` (de su Zod) y las banderas de cada entidad |
| 8 | Permisos y seguridad | las rutas por nivel (pública, sesión, sesión y permiso) |
| 9 | Diagrama entidad-relación | `iswc-er`: ER por dominios (base → plugin → grupos `groups` declarados) |
| 10 | Diagrama de componentes | `iswc-component-diagram` |
| 11 | Rutas ilustradas | por ruta, el enriquecido (`iswc-flowchart`) y su secuencia (`iswc-sequence`) entre dos `---` (pestañas); de cada entidad, `list` y `post` |
| 12 | Ejemplos | montarlo, consumirlo y los ejemplos humanos |
| 13 | Detalle y reglas | texto humano |
| 14 | Guías y skill relacionada | la skill de los agentes y las hojas hermanas |
| 15 | Código | los ficheros del plugin |

Todos los diagramas salen de `src/01-objects/diagram-rich.ts` (`erDomainPayload`, `componentsPayload`, `routeVectorPayload`, `routeSequencePayload`) a partir de un `RichSource` por plugin. Las pruebas `tests/arch/plugins/docs-plugins.test.ts` (plantilla, diagramas, texto humano) y `tests/arch/plugins/descripciones-plugins.test.ts` (toda columna, entidad, tabla, endpoint y path lleva `description`) lo vigilan.

## Secciones: rutas `.md` para concatenar

```ts
new ServerController(ProductoEntity, {
  db, table: "productos",
  doc: [new URL("./docs/productos.md", import.meta.url).href, "docs/productos-faq.md"],
  docBase: new URL("./", import.meta.url),   // base de las rutas relativas (default: cwd)
});
// también en la entidad (compartido): defineEntity({ ..., doc: ["https://.../productos.md"] })
// o calculado: doc() { return [...]; }
createRouter(ctrls, { basePath: "/api", doc: ["docs/README.md"], docView: { title: "Mi API" } });
```

- Cada fuente puede ser una ruta local (relativa a `docBase` o al cwd), un `file:` o una URL http(s); es indistinto: el server lee el archivo o hace el fetch.
- Se concatenan **en orden** al final del md autogenerado. Sus encabezados bajan un nivel (`#` → `##`) para quedar como secciones; los bloques de código no se tocan. Utilidades: `composeDoc` y `demoteHeadings`.

## Vista (`/doc?v=1`)

- Es el **mismo visor** que el libro de DER y los demos: `<docs-book>` del kit de docs, con su índice de hojas y buscador, el índice de la hoja, el pager, el tema y la paleta.
- Carga el loader del kit **pineado por SHA de 40** (default `ISWC_PIN`) y los plugins de `DOC_PLUGINS` (ui, docs y diagramas), también pineados; solo se bajan los tags que usa la vista.
- Las hojas van en un `<script type="application/json">` con `<`, U+2028 y U+2029 escapados: un `</script>` dentro de un markdown no rompe la página. El script las pone en el libro como `script type="text/markdown"` con `data-ruta`.
- `docView: { pin, title, theme, palette }` en `RouterOptions` personaliza la vista.

## Client

`await ctrl.doc()` hace `GET plural/doc` y devuelve el texto.

## Diagramas del DER (payload para ISWC)

Cada `/doc` incluye el diagrama como un bloque ` ```iswc-er ` (y el índice, además, ` ```iswc-class `) con el
payload derivado de la definición compartida (columnas, relaciones, cardinalidades y propagación). DER no
dibuja: produce el JSON y el visor del kit lo pinta (`md-render` monta el diagrama del plugin de diagramas).

| Función | Salida |
| --- | --- |
| `erDiagramPayload(entities, opts)` | `{ "erDiagram": { entities, relations } }` |
| `classDiagramPayload(entities, opts)` | `{ "classDiagram": { classes, relations } }` |
| `diagramPayloads(entities, opts)` | `{ er, class }` (los dos) |

Reglas de la traducción:

| Definición DER | Payload |
| --- | --- |
| `kind: "one"` (N:1) | `fromCard: "many"`, `toCard: "one"` |
| `kind: "many"` (1:N) | `fromCard: "one"`, `toCard: "many"` |
| columna `pk` | atributo con `key: "PK"` |
| columna local de `on` | atributo con `key: "FK"` |
| relación en `propagations` | `dashStyle: "dashed"` (ER) y `kind: "dependency"` (clases), etiqueta «propaga» |
| `nullableCards: true` + FK nullable | `zeroOrOne` / `zeroOrMany` |

```ts
import { diagramPayloads } from "@Jeff-Aporta/DER/src/01-objects/diagram.ts";
const { er, class: cls } = diagramPayloads([ProductoEntity, PedidoEntity, LineaEntity], {
  title: "Dominio",
  propagations: { pedido: ["lineas"] },
});
```

Los tipos del payload (`ErSpec`, `ClassSpec`, `ErSpecEntity`, `ErSpecRelation`…) son **los del kit** is-webcomponents, importados por CDN (`@Jeff-Aporta/wc-diagrams/diagram-types.schemas.ts`): lo que DER genera es exactamente lo que el componente lee, ya normalizado (`direction`, `ratio`, ids de relación, `identifying`, `methods`).

En el markdown de `/doc` va como bloque `json` (para agentes); en `/doc?v=1` se puede incrustar
dentro de `<script type="application/json">` del componente. `entityContractMd` incluye el subgrafo
de la entidad (ella y sus destinos directos); `apiIndexMd` incluye los dos diagramas completos.
Se desactivan con `{ diagram: false }`.
