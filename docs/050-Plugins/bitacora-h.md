---
title: Bitácora del refactor: sección H (RAG compartido, prefijos de tipo y enlaces de un solo uso)
Estado: vigente
Autor: 
tags: [plugins, bitacora, refactor, rag, url]
aliases: [bitacora-h]
---

# Entrada para la Bitácora del plan maestro (sección H)

> **OJO**: esta es la entrada para la «Bitácora» del plan maestro (`agents/specs/der-refactor-plan.md`, en la carpeta de
> especificaciones del VPS). **No se pudo escribir ahí directamente**: el sandbox de esta sesión sólo deja escribir dentro de
> la carpeta de trabajo (este repo) y la ampliación de permisos se rechazó. Quien orchestre pega este bloque bajo
> `## Bitácora` del plan.

> - 30-nov (agente `der-rag`, sección **H**): el plugin **`rag`** (índice compartido de recuperación), los **prefijos de
>   tipo** y los **enlaces de un solo uso** del plugin `url`. **Sin commit.**
>   1. **Plugin `rag`** (`src/03-plugins/04-datos/dat-rag/`): el índice donde una app deja los textos que un asistente recupera
>      para contestar (preferencias, interacciones, fichas). Un documento es un **texto con un tipo con prefijo**
>      (`familia.clase`: `usr.preferencia`, `usr.interaccion`, `cat.producto`…) y un **alcance** (`iusuario`, `iempresa`,
>      `iapp`; lo que no tiene alcance es compartido). Tabla `dat_rag_documentos`.
>      - **Indexar es idempotente** por (tipo, clave): el mismo documento se actualiza, no se duplica.
>      - **La búsqueda devuelve el texto** (el contexto), no sólo una referencia: primero lo que contiene la consulta y
>        después lo que se parece por significado, si el consumidor inyectó el motor de embeddings en
>        `services.embeddings` (el plugin `dat-embeddings`). Sin motor, la búsqueda es literal.
>      - **El alcance aísla** por dimensión (lo del usuario o lo compartido, lo de la empresa, lo de la app).
>      - **Rutas**: en la forma compacta (el token del espacio de nombres `@plural/…` y el alias `@documento/…` que el motor
>        expande dentro del plugin: `@documento` = `rag/documento`; **la URL servida no cambia**): `POST @documento` (indexa),
>        `POST @plural/buscar` (busca), `GET @plural/documentos` (lista), `DELETE @documento/{id}` (olvida). El plugin no decide
>        la base: la trilogy lo monta sobre la **misma base**.
>   2. **Prefijos de tipo**: en `url`, el enlace público pasa a ser `{base}#u-<tipo>-<código>` (por ejemplo
>      `#u-login-000007`): el tipo es el prefijo y el servidor resuelve igual el código pelado (`000007`) y el código con
>      el prefijo (`login-000007`). En `rag`, el tipo de cada documento se escribe `familia.clase` y el filtro por tipo
>      acepta el tipo exacto o el **prefijo de familia** (`tipos: ["usr"]` trae `usr.preferencia` y `usr.interaccion`);
>      un tipo sin familia es un 400.
>   3. **Enlaces de un solo uso** (`url`): `unSoloUso: true` → el enlace se **gasta al abrirlo** (la segunda vez
>      contesta 410 con `estado: "usado"`); preguntar el destino (`GET @codigo?json=1`) **no** lo gasta. Además,
>      `ttlMinutos` (1..10080) para que el enlace caduca (el alta dice cuándo) y el estado nuevo `usado`.
>   4. **Specs y pruebas (orientadas al QUÉ)**: `agents/specs/foundation/50-plugins.md` (los requisitos `[W-PLG-124]`…`[W-PLG-129]`
>      del acortador y los `[W-PLG-130]`…`[W-PLG-136]` del `rag`, y la sección 6 de pruebas);
>      `tests/plugins/rag.test.ts` (idempotencia, prefijo de familia, el texto que vuelve, el aislamiento por alcance, la
>      búsqueda por significado y el olvido) y `tests/plugins/cdn-url.test.ts` (prefijo de tipo, un solo uso, TTL).
>   5. **Documentación y skills**: `docs/050-Plugins/250-RAG.md` (nueva), `docs/050-Plugins/240-URL.md`, `agents/skills/rag.md`
>      (nueva), `agents/skills/url.md`, `agents/skills/README.md`, `docs/README.md`, `docs/050-Plugins/inventario.md`,
>      `docs/050-Plugins/pines.md` y las hojas generadas de cada plugin (`deno task docs:plugins`).
>   - **Pendiente (no es de esta sección)**: los **SVG** de los diagramas hay que regenerarlos con
>     `deno task docs:plugins:svg` (hace falta red); las **apps** de la trilogy (`api-crm`, `muestralo-v2`,
>     `whatsapp-bot`) montan el `rag` y el `url` en sus propios encargos; y el **SHA a pinear** lo pone el orquestador
>     al commitear (aquí no hay commit).
