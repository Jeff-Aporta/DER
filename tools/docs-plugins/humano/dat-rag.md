## Qué resuelve

El índice donde una app guarda los textos que su asistente debe recordar para contestar mejor.

Plugin transversal (`src/03-plugins/04-datos/dat-rag/`): el índice donde una app **deja** los textos que un asistente va a
**recuperar** para contestar (las preferencias de un cliente, sus interacciones, la ficha de un producto, las
preguntas frecuentes…).

Cada documento tiene:

| Pieza | Qué es |
|---|---|
| **tipo** | `familia.clase`: la familia es el **prefijo** (`usr.preferencia`, `usr.interaccion`, `cat.producto`…) |
| **clave** | la llave que da la app (una preferencia, un evento): con (tipo, clave) el documento es único |
| **texto** | el contenido: es el **contexto** que se devuelve al recuperar |
| **alcance** | `iusuario`, `iempresa`, `iapp`: de quién es (lo que no tiene alcance es compartido) |

Es TRANSVERSAL: no sabe de usuarios ni de catálogos. Lo particular de cada app son sus tipos y su alcance; lo que la
trilogía comparte es la **misma base**: si el CRM, el front y el agente montan el plugin sobre la misma base, lo que uno
aprende lo saben los otros.

## Cuándo usarlo

- Un asistente necesita recordar textos de la app (preferencias, interacciones, fichas, preguntas frecuentes) para contestar mejor.
- Quieres que cada documento tenga un tipo y una clave únicos para actualizarlo sin duplicarlo.

## Configuración

| Campo | Qué es |
|---|---|
| `limite` | cuántos documentos trae la búsqueda por defecto (por defecto 10) |

El motor de embeddings (el que vectoriza y busca por significado) **no se configura aquí**: se inyecta en
`services.embeddings` (el plugin `dat-embeddings`). Sin él, el índice funciona igual, pero la búsqueda es literal.

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ragServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";
import { embeddingsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";

const emb = createServer(embeddingsServer, { db: dbEmbeddings, cfg: { ruta: "datos/embeddings.sqlite", modelos: { bge: { id: "@cf/baai/bge-m3", dims: 1024, proveedor: "ai" } } }, services: { ai: workersAi(env.AI) } });
const rag = createServer(ragServer, {
  db,                                   // la base COMPARTIDA de la trilogía
  cfg: { limite: 10 },
  services: { embeddings: emb, contexto },   // `embeddings` es opcional (sin él, la búsqueda es literal)
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [emb, rag] });
await router.seed();
```

Cliente:

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { ragPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

const rag = createClient(ragPlugin, { baseUrl: "/api", headers: auth.headers });
await rag.indexar({ tipo: "usr.preferencia", clave: "idioma", texto: "Prefiere que le hablen en español", iusuario: "ana" });
const { resultados } = await rag.buscar({ q: "como le gusta que le hablen", tipos: ["usr"] });
```

### La tabla

| Tabla | Columnas |
|---|---|
| `dat_rag_documentos` | `idrag` (pk, **texto en base 36**), `tipo` (`familia.clase`), `clave`, `titulo`, `texto`, `iusuario`, `iempresa`, `iapp`, `fhcre` |

### Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/rag/documento` | indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave) |
| POST | `/rag/s/buscar` | los documentos que responden a la pregunta, con su texto |
| GET | `/rag/s/documentos?tipo=&iusuario=&iempresa=&iapp=` | los documentos del consumidor |
| DELETE | `/rag/documento/{id}` | olvida un documento (lo saca del índice y del motor de embeddings) |

### El id del documento

`idrag` es una pk **en base 36** (la bandera `b36`): la columna es de TEXTO y el **motor** genera el id (un contador
entero por entidad) guardando `n.toString(36)`:

| Documento | 1 | 2 | … | 9 | 10 | … | 35 | 36 |
|---|---|---|---|---|---|---|---|---|
| `idrag` | `1` | `2` | … | `9` | `a` | … | `z` | `10` |

- El cliente **no manda el id**: al indexar, el motor lo genera y lo devuelve en la respuesta.
- El id es **texto**, no un número: es el que viaja por la URL (`DELETE rag/documento/{id}`) y el que indexa el motor de
  embeddings (la columna `id` de `dat_embeddings_cache` es de texto). Un id que no sea base 36 (`/^[0-9a-z]+$/i`) se
  rechaza con **400**.
- El **orden** (y los filtros de rango) usan la **secuencia numérica** del motor, no el texto: `"10"` va después de `"9"`.
- Migrar una base con la pk numérica antigua (`idrag` entero) la deja en texto: los ids pasan de `17` a `h`.

### Reglas

- **Indexar es idempotente** por (tipo, clave): volver a indexar el mismo documento lo **actualiza**, no lo duplica.
- El **tipo** se escribe `familia.clase`: un tipo sin familia se rechaza (400). El filtro `tipos: ["usr"]` trae **toda
  la familia**; `tipos: ["usr.preferencia"]` trae sólo ese tipo.
- La búsqueda devuelve el **texto** del documento (el contexto), no sólo una referencia: primero lo que contiene la
  consulta y después lo que se parece (si hay motor de embeddings).
- El **alcance** aísla por dimensión: lo del usuario (o lo compartido), lo de la empresa y lo de la app. Un documento
  de otro usuario no sale nunca.
- Sin motor de embeddings la búsqueda es **literal**: el título o el texto tienen que contener la consulta.
- Olvidar un documento lo saca del índice y del motor de embeddings.
- **No es lo mismo que el perfil de usuario del plugin `dat-embeddings`**: aquel guarda el VECTOR del usuario (para
  comparar usuarios entre sí); el `rag` guarda el TEXTO (la preferencia, la interacción) para devolverlo como contexto.

### Pruebas

`tests/plugins/04-datos/rag.test.ts`: la idempotencia por (tipo, clave), el prefijo de familia (y el rechazo de un tipo sin
familia), que la búsqueda devuelve el texto, el aislamiento por alcance, la búsqueda por significado con motor, el id
en base 36 (y el rechazo de un id que no lo es) y la eliminación de un documento.

### Frontera con la app

El plugin no sabe **qué** es un documento: sus tipos (`usr.preferencia`, `cat.producto`…), sus textos y su alcance son
de la app. Lo que sí es de DER: el tipo con prefijo, la idempotencia, la búsqueda con contexto y el aislamiento por
alcance.
