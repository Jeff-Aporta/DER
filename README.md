---
title: DER
tags: [der, raiz]
aliases: [README, readme]
---

# DER

Schemas JSON → POJOs tipados (Zod) → controllers REST compartidos entre el client (fetch) y el server
(SQL agnóstico: PostgreSQL / PGlite / SQLite / MySQL / MSSQL), con plugins de seguridad como JSON. Deno primero, sin build, consumible por CDN.

**Documentación (punto de entrada, también para agentes LLM): [[transversales/der/docs/README|docs/README.md]]**
**Visor único de toda la documentación (árbol, búsqueda e índice de cada hoja): [docs/index.html](docs/index.html)**
**Specs fundación (el WHAT desde el que se reconstruye `src/`): [[transversales/der/agents/specs/FOUNDATION|agents/specs/FOUNDATION.md]]**

Toda la documentación vive centralizada en `docs/` (hojas `.md` en carpetas numeradas, frontmatter Obsidian y
wikilinks). En `src/` solo hay código: la hoja de cada plugin está en `docs/050-Plugins/<plugin>.md` y su
diagrama entidad-relación en `docs/999-Adjuntos/er/`.

```bash
deno task check     # tipos de las entradas públicas, examples, tests y herramientas
deno task check:all # check de todo el repo (incluye los labs, p. ej. MegaRetail)
deno task test      # unit + SQLite + PostgreSQL (PGlite) + SQL de MySQL/MSSQL + HTTP + plugins + guardianes de arquitectura
deno task test:all  # el gate: check:all + lint + test
deno task auditar   # los detectores de arquitectura (estado actual: 0 hallazgos; ver agents/notas/auditoria-cierre.md)
deno task example   # servidor de ejemplo (agents/labs/examples/server.ts)
deno task docs:plugins        # regenera las hojas de los plugins (docs/050-Plugins/)
deno task er:diagramas        # regenera los ER (docs/999-Adjuntos/er/)
deno task docs:frontmatter    # normaliza el frontmatter Obsidian de todas las hojas
deno task controllers:build   # genera el artefacto de public-controllers
```

## Estructura

| Carpeta | Qué hay |
|---|---|
| `src/00-common/` | tipos base, Zod de las formas (`schemas.ts`), banderas de columna, saneo, SSE |
| `src/01-objects/` | schema → POJO / Zod, entidades, registro global, query, diagramas |
| `src/02-controllers/` | controller base, `alias.ts` (alias de ruta), `client/`, `server/` (motores y hosts), `contratos/`, `public-controllers/` |
| `src/03-plugins/` | los plugins JSON, agrupados por dominio (abajo); `00-common/` trae lo compartido (JWT, cripto, tablas, servicios…) |
| `docs/` · `agents/` · `tests/` | documentación, skills/specs/runbooks para agentes y pruebas |
| `agents/scripts/` · `agents/labs/` | las herramientas de los agentes (por grupo, indexadas en [`agents/scripts/README.md`](agents/scripts/README.md)) y los laboratorios (los experimentos que no son producto: `agents/labs/examples`, `agents/labs/megaretail`) |

Mapa de capas y dependencias: [[transversales/der/docs/README|docs/README.md]] · specs: [[transversales/der/agents/specs/FOUNDATION|FOUNDATION]].

## Plugins por dominio

Cada plugin se consume por subpath (`@jeff-aporta/der/plugins/<nombre>` para el server y `…/<nombre>/client` para el client; ver `exports` en `deno.json`). La hoja de cada uno está en `docs/050-Plugins/<plugin>.md` y su skill en `agents/skills/`.

| Dominio (`src/03-plugins/`) | Plugins |
|---|---|
| `01-sistema` | `sis-apps`, `sis-errores`, `sis-historial`, `sis-mcp`, `sis-vistas`, `sis-voz`, `sis-websocket` |
| `02-identidad` | `id-identity`, `id-permisos`, `id-roles` |
| `03-comunicacion` | `com-atencion`, `com-calificaciones`, `com-mensajes`, `com-notificaciones`, `com-reacciones` |
| `04-datos` | `dat-archivos`, `dat-cdn`, `dat-cuturl`, `dat-embeddings`, `dat-rag` |
| `05-operacion-y-pagos` | `ops-penalizaciones`, `ops-tks`, `pag-pagos` |

Mapa completo: [src/03-plugins/README.md](src/03-plugins/README.md). El canal de bots ya no vive aquí: está en el repo `Jeff-Aporta/deno-utils`. DER no trae filas, roles ni catálogos quemados: el consumidor siembra lo suyo.

### Anatomía de un plugin

```
plugin/
  schemas.ts   tipos, Zod y todas las constantes
  fns.ts       el catálogo de funciones (la lógica); o fns/ si crece (su index.ts es la entrada): nunca los dos
  index.ts     el JSON transversal (PluginDef): entities + irregularPaths + alias (la tabla de alias del plugin y el `alias:` de cada ruta) (client y server)
  server.ts    Obj.insert(transversal, { particularidades }) — solo cableado; aquí vive también el MCP del plugin
  client.ts    el cliente, si el plugin lo tiene
```

Los detectores de `deno task auditar` vigilan esta estructura. Detalle en la skill [[transversales/der/agents/skills/plugins|plugins]] y en [[mcp|mcp]]; las capacidades declarativas (`requiere` / `usa` / `ofrece`) entre plugins, en [[capacidades|capacidades]].

### Alias de ruta

Las rutas de un plugin se escriben con **COMODINES** que se resuelven dentro del plugin (herméticos: nunca ven los de otro). La gramática completa (`@ # $ %`) está en [[transversales/der/docs/020-Objetos/030-Entidades-y-rutas|Entidades y rutas REST]] y en la spec `50-plugins.md` (W-PLG-148):

| Comodín | Cita a | Ejemplo | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural/mios` | `roles/s/mios` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@roles#plural` | `permisos/s/roles` (su atributo RESUELTO) |
| `$<clave>` | un PATH IRREGULAR del plugin (su clave en `irregularPaths` o `rootPaths`) | `$roles` | `permisos/s/roles` (su `path` RESUELTO) |
| `%<clave>` | un ALIAS del plugin (la tabla `alias`, o el `alias:` de una ruta) | `%rol` | `permisos/s/roles/{irol}` |

Ejemplo real (`id-permisos`): `alias: { rol: "@roles#plural/{irol}" }` (`%rol` = `permisos/s/roles/{irol}`), `roles.path: "@roles#plural"`, `crearRol.path: "$roles"` (la misma URL, otro método) y `matriz.path: "%rol/matriz"`. Además, una RUTA puede declarar su propio alias detrás de su `path` (`{ path: "notificaciones/avisos", alias: "avisos" }`): las demás rutas del MISMO plugin escriben su path como `%avisos/…`. Todos los comodines son **OPCIONALES**: un path literal y extenso (`permisos/s/roles`) sigue siendo válido y sirve lo mismo (sólo se compactan los mappings de los plugins de DER). El motor **aborta al cargar** si un comodín no existe, si una entidad se cita sin selector (`@roles` a secas), si una clave se repite en un espacio o si hay un ciclo (`$a` → `$b` → `$a`). La resolución está en `src/02-controllers/fns/alias.ts` y `src/02-controllers/fns/comodines.ts`; lo vigilan los detectores `alias-rutas` y `alias-comodines` (`agents/scripts/auditoria/`) y las pruebas `tests/arch/alias-comodines.test.ts` (bloqueante) y `tests/plugins/nucleo/urls.test.ts` (las URLs no cambian).

### El singular y el plural no pueden ser lo mismo

El **singular** de un plugin es el espacio de las acciones sobre **UNO** y el **plural** el de las acciones **en LOTE**: en las URLs del API no hay verbos (`/list`, `/one` están prohibidos), así que si los dos espacios fueran el mismo, la ruta de uno y la de un lote colisionarían. El generador de paths lo **detecta al cargar el plugin y aborta** (el error dice el plugin, la entidad, las dos rutas en choque y la corrección); nunca corrige en silencio. El autor lo resuelve en el **JSON del plugin** con el comodín `/s` (el único que admite el `plural`):

```ts
export const embeddings: PluginDef = {
  name: "embeddings",
  singular: "embeddings",      // las acciones sobre uno: /embeddings/entrada…
  plural: "embeddings/s",      // las acciones en lote: /embeddings/s/entradas…
};
```

Sin colisión el plural va **sin** `/s` (el motor no lo añade nunca por su cuenta); un `/s` de más lo acepta el motor y lo avisa el detector `plural-s-redundante` (`agents/scripts/auditoria/`). Detalle en [[transversales/der/agents/skills/plugins|plugins]] y en la spec `50-plugins.md` (W-PLG-150).

### Front sin vendor de DER

`public-controllers` (`GET {base}/public-controllers`) sirve los client controllers que genera el propio servidor, así que un front los consume por URL sin traer DER. Hoja: [[270-Public-controllers]] · skill: [[public-controllers|public-controllers]] · runbook: `agents/runbooks/front-public-controllers.md`.

Subir el SHA de DER en un consumidor es una decisión: la lista de qué cambiar está en `agents/notas/pines.md` y el cierre del refactor F0–F11 (`lu.ts` → `fns.ts`, MCP en `server.ts`, columnas con `nonNullable`, detectores en 0) en [agents/notas/auditoria-cierre.md](agents/notas/auditoria-cierre.md).

## Plugins de archivos, errores y penalizaciones

Reportes de error de cualquier app atendidos por agentes, gestión de carpetas y archivos, y freno a la fuerza bruta. DER define datos, rutas y helpers: el almacén, la transcripción y el aviso al agente los vincula cada API.

```ts
const multas = createServer(penalizacionesServer, { db, cfg: {} });
const archivos = createServer(archivosServer, { db, cfg: { secret: "env:JWT_SECRET" }, services: { almacen: miAlmacen } });
const errores = createServer(erroresServer, { db, cfg: { secret: "env:JWT_SECRET", codigo: "env:ERRORES_CODIGO" }, services: { archivos, penalizaciones: multas, llm, enlaces } });
```

Detalle en `docs/050-Plugins/` y en las skills [[transversales/der/agents/skills/errores|errores]], [[archivos|archivos]] y [[penalizaciones|penalizaciones]].

## Plugin de embeddings

Caché declarativa de embeddings (`dat-embeddings`): el estándar de DER para buscar por significado. Optimiza todo el sistema (un texto conocido no vuelve a llamar al modelo) y se depura con los mismos JSON de DER, sin SQL. Referencia completa: [[020-Embeddings|docs/050-Plugins/dat-embeddings.md]] · skill: [[embeddings|agents/skills/embeddings.md]].

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { embeddingsServer, workersAi } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/server.ts";

const emb = createServer(embeddingsServer, { db, cfg, services: { ai: workersAi(env.AI) } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos, emb] });
await router.seed();

await emb.embeber({ items: [{ texto: "Café de origen", entidad: "productos", id: 7 }] }); // miss: llama al modelo
await emb.buscar({ q: "café", entidades: ["productos"] });                               // exacta primero, luego embeddings
await emb.purgar({ simular: true });                                                      // qué borraría
await emb.purgar();                                                                       // cron o bajo demanda
```

`cfg` completo (lo valida Zod; las columnas de `donde` se validan además contra la definición de cada entidad):

```json
{
  "modelos": {
    "bge-m3": {
      "id": "@cf/baai/bge-m3",
      "dims": 1024,
      "proveedor": "ai",
      "lote": 32,
      "maxTexto": 4000,
      "reduccion": { "metodo": "aleatoria", "dims": 256, "decimales": 3, "semilla": 20261031 }
    }
  },
  "normalizacion": { "minusculas": true },
  "alimentacion": {
    "productos": { "columnas": ["nombre", "sku", "categoria"], "etiquetas": { "nombre": "Producto", "sku": "SKU" }, "lote": 50 },
    "mensajes": { "columnas": ["contenido"], "donde": { "bactivo": true }, "lote": 20 }
  },
  "busqueda": {
    "exactas": { "productos": ["nombre", "sku"], "usuarios": ["iusuario", "nombre"] },
    "limite": 10,
    "minScore": 0.35,
    "maxCandidatos": 2000
  },
  "purga": {
    "general": { "sinHitsDias": 90 },
    "obsoletas": true,
    "lote": 500,
    "maxLotes": 20,
    "reglas": [
      {
        "nombre": "mensajes-inactivos",
        "descripcion": "limpiar el cache de todos los mensajes bactivo false con más de 3 dias de que no hay hits",
        "prioridad": 10,
        "alcance": { "entidad": "mensajes" },
        "sinHitsDias": 3,
        "donde": [{ "columna": "bactivo", "op": "eq", "valor": false }]
      },
      { "nombre": "mensajes-huerfanos", "prioridad": 20, "alcance": { "entidad": "mensajes" }, "huerfanos": true },
      { "nombre": "busquedas-productos", "prioridad": 30, "alcance": { "entidad": "productos", "tipo": "consulta" }, "sinHitsDias": 14 },
      { "nombre": "usuarios-largo", "prioridad": 40, "alcance": { "entidad": "usuarios", "tipo": "documento" }, "sinHitsDias": 365, "excluirDeGeneral": true },
      { "nombre": "presion-consultas", "soloPresion": true, "alcance": { "tipo": "consulta" } },
      { "nombre": "presion-mensajes-frios", "soloPresion": true, "alcance": { "entidad": "mensajes" }, "hitsMenorQue": 2 }
    ],
    "presion": {
      "maxFilas": 200000,
      "maxBytes": 200000000,
      "objetivoPct": 80,
      "orden": ["presion-consultas", "presion-mensajes-frios"],
      "ultimoRecurso": "lru"
    }
  }
}
```

- **Dónde vive:** la caché usa su propio archivo SQLite (`cfg.db` o `cfg.ruta`; sin él, memoria); el perfil embebido de cada usuario (`dat_embeddings_usuarios`, rutas `embeddings/s/usuarios/perfil` y `…/similares`) vive en la base principal.
- **Tablas:** `dat_embeddings_cache` (referencia `tipo` + `entidad` + `id`, `huella` SHA-256 del texto, `modelo` y `dims` como columnas, `iproyeccion`, `vector`, `bytes`, `hits`, `fultimohit`, `fcreado`), `dat_embeddings_proyecciones`, `dat_embeddings_contadores` y `dat_embeddings_cursores`. El texto nunca se guarda.
- **Reducción sugerida:** `{ "metodo": "aleatoria", "dims": 256, "decimales": 3 }` guarda 1024 float32 (5462 caracteres) en 683: 12.5 %. La proyección queda en la tabla y se aplica igual a documentos y consultas. Mídela con tus datos antes de activarla en producción.
- **Depuración:** `GET embeddings/s/entradas?q=<base64url>` con el JSON de consulta de DER (o `emb.controllers.cache.query(...)`), `GET embeddings/s/estadisticas`, `GET embeddings/s/reglas` y `POST embeddings/s/purgar { "simular": true }`.

## Norma

[ESTANDAR — ecosistema VPS](https://github.com/Jeff-Aporta/dsh-dev-vps/blob/main/ESTANDAR.md): norma única; gana sobre este repo si hay conflicto.
