---
title: "Skill: rag (el índice compartido de recuperación)"
tags: [der, skills]
aliases: [rag]
---

# Skill: rag (el índice compartido de recuperación)

[[transversales/der/agents/skills/README|← temario]] · general: [[transversales/der/agents/skills/plugins|plugins.md]] · referencia: `docs/050-Plugins/250-RAG.md`

## Qué es

El índice **compartido** de DER: los textos que un asistente recupera para contestar. Cada documento tiene un **tipo con
prefijo** (`familia.clase`: `usr.preferencia`, `usr.interaccion`, `cat.producto`…), un **alcance** (`iusuario`,
`iempresa`, `iapp`) y su **texto**, que es el contexto que se devuelve.

Es TRANSVERSAL: no sabe de usuarios ni de catálogos. Lo particular de cada app son sus tipos y su alcance; lo que la
trilogía comparte es la **misma base**: si el CRM, el front y el agente montan el plugin sobre la misma base, lo que uno
aprende lo saben los otros.

## Montar

```ts
const rag = createServer(ragServer, { db, cfg: { limite: 10 }, services: { embeddings: emb, contexto } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [rag] });
await router.seed();
```

Cliente:

```ts
const rag = createClient(ragPlugin, { baseUrl: "/api", headers: auth.headers });
await rag.indexar({ tipo: "usr.preferencia", clave: "idioma", texto: "Prefiere que le hablen en español", iusuario: "ana" });
const { resultados } = await rag.buscar({ q: "como le gusta que le hablen", tipos: ["usr"] });
```

## Tabla

| tabla | columnas |
|---|---|
| `dat_rag_documentos` | `idrag` (pk, autoincremental), `tipo` (`familia.clase`), `clave` (la llave que da la app), `titulo`, `texto`, `iusuario`, `iempresa`, `iapp`, `fhcre` |

## Estructura

- `index.ts`: el JSON transversal (la entidad `documentos` y sus rutas) y el alias `ragPlugin`.
- `schemas.ts`: los tipos, los Zod y las constantes (`ENTIDAD_RAG`, `PUERTA_RAG`, `LIMITE_RAG_DEFECTO`).
- `fns/`: el catálogo de funciones — `fns/logica.ts` (el tipo con familia, los filtros de alcance y las operaciones) y
  `fns/servidor.ts` (la configuración, el controller, el motor de embeddings y la empresa activa).
- `server.ts`: sólo el cableado (los handlers de las rutas y los verbos) y el MCP del plugin.

## Reglas

- **Indexar es idempotente** por (tipo, clave): volver a indexar el mismo documento lo **actualiza**, no lo duplica. La
  app nombra el documento con su `clave` (una preferencia, un evento).
- El **tipo** se escribe `familia.clase`: la familia es el **prefijo** y el filtro por familia (`tipos: ["usr"]`) trae
  toda la familia (`usr.preferencia`, `usr.interaccion`…). Un tipo sin familia se rechaza (400).
- La búsqueda devuelve el **texto** del documento (el contexto), no sólo una referencia: primero lo que contiene la
  consulta y después lo que se parece (si hay motor de embeddings).
- El **alcance** aísla: un documento con `iusuario` sólo sale para ese usuario y uno sin alcance es compartido. El
  filtro es por dimensión: lo del usuario (o lo compartido), lo de la empresa y lo de la app.
- **Sin motor de embeddings** el índice funciona igual, pero la búsqueda es literal (el título o el texto contienen la
  consulta). Con motor (el plugin `dat-embeddings` inyectado en `services.embeddings`), la búsqueda es por significado.
- **Olvidar** saca el documento del índice (y del motor de embeddings): `DELETE rag/documento/{id}`.
- **No es lo mismo que el perfil de usuario del plugin `dat-embeddings`**: aquel guarda el VECTOR del usuario (para
  comparar usuarios entre sí); el `rag` guarda el TEXTO (la preferencia, la interacción) para devolverlo como contexto.

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST rag/documento` | indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave) |
| `POST rag/buscar` | los documentos que responden a la pregunta, con su texto |
| `GET rag/documentos?tipo=&iusuario=&iempresa=&iapp=` | los documentos del consumidor |
| `DELETE rag/documento/{id}` | olvida un documento |

## Errores comunes

- 400 al indexar: el tipo no trae familia (`preferencia` en vez de `usr.preferencia`) o falta el texto.
- La búsqueda no trae nada: el filtro de alcance no deja pasar lo que buscas (lo de otro usuario no sale) o el tipo no
  es el que pensabas (mira `GET rag/documentos` para ver los tipos que hay).
- La búsqueda es literal y no encuentra nada: no hay motor de embeddings inyectado (sin él, el texto tiene que
  CONTAIN la consulta).
