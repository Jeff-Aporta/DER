---
title: "Skill: reacciones"
tags: [der, skills]
aliases: [reacciones]
---

# Skill: reacciones

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/090-Calificaciones-y-reacciones.md`

## Qué es

Toda entidad puede recibir reacciones (publicaciones, comentarios, tiquetes, mensajes). El modelo es el de una red social
(Facebook/Teams): la reacción es un **tipo del catálogo** que declara cada app (su código y su emoji), una persona puede
dejar **una o varias** según la configuración, y de la tabla salen los conteos por tipo y las reacciones de cada persona.

## Montar

```ts
const reacciones = createServer(reaccionesServer, { db, cfg: { catalogo: { app1: { tipos: [{ codigo: "like", emoji: "👍" }] } } } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [reacciones] });
await router.seed();
```

## Tabla

| columna | tipo | qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad |
| `iusuario` | string 120 (pk) | quién reaccionó |
| `reaccion` | string 64 (pk) | el TIPO (el código del catálogo) |

## Reglas

- Quien reacciona es la sesión: el `iusuario` de la fila es el de la sesión.
- El catálogo es de la app (`cfg.catalogo[iapp]`): sus tipos (código + emoji) y cuántas reacciones admite cada persona
  (`maxPorUsuario`; el general es 1). Sin catálogo, el código es el propio emoji.
- **Conmutar**: reaccionar con el mismo tipo lo quita; con otro lo pone (si la app admite una sola, cambia la que
  hubiera). `cambiar` deja exactamente el tipo que se pide.
- A diferencia de la calificación, la reacción se puede retirar (se borra la fila).
- La reacción avisa hacia las notificaciones: el consumidor da `services.alReaccionar(evento)`.

## Configuración

| clave | qué es | defecto |
|---|---|---|
| `catalogo` | los tipos y el máximo POR APP (`{ iapp: { tipos, maxPorUsuario } }`) | `{}` |
| `maxPorUsuario` | cuántas reacciones admite cada persona | `1` |
| `permitirCodigoLibre` | si se admite un código fuera del catálogo | `true` |

La app activa sale de `services.contexto`, de la cabecera `X-App` o de la sesión.

## Resumen, votantes y catálogo (no anónimo)

- `resumen(tdespacio, irefs[], usuario)` · `GET reacciones/resumen?tdespacio=&irefs=a,b`: de varias entidades en UNA
  consulta: `{ [iref]: { total, porTipo: { like: 3 }, mias: [...] } }`. Las que no tienen reacciones también vienen.
- `votantes(tdespacio, iref, { reaccion, page, pageSize })` · `GET reacciones/votantes?…`: quién reaccionó y con qué
  (para el modal de votantes; se puede filtrar por un tipo).
- `catalogo(iapp?)` · `GET reacciones/catalogo?iapp=`: los tipos de la app y cuántas reacciones admite cada persona.
- Sin router: `crearReacciones({ db, cfg: {} })` → `reaccionar(usuario, input, iapp?)`, `cambiar`, `quitar`, `resumen`,
  `votantes`, `catalogo`.

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST reacciones/reaccionar` | conmuta la reacción de la sesión (la misma la quita) |
| `POST reacciones/cambiar` | la reacción de la sesión es exactamente la que se pide |
| `POST reacciones/quitar` | retira la reacción de la sesión (la de un tipo o todas) |
| `GET reacciones/resumen` | el total, los conteos por tipo y las reacciones de la sesión |
| `GET reacciones/votantes` | quién reaccionó (paginado) |
| `GET reacciones/catalogo` | los tipos de la app |
| CRUD `reacciones` | completo |

## Las rutas: los comodines `@ # $ %`

Las rutas del plugin se declaran en su JSON (`index.ts`) con los **comodines** de la gramática (cada uno con UN solo
significado):

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural` | `reacciones` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@reacciones#plural` | `reacciones` (su `plural` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | — | — |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | — | — |

```jsonc
// src/03-plugins/03-comunicacion/com-reacciones/index.ts
entities: {
  reacciones: {
    name: "@name.reaccion",   // -> "reacciones.reaccion"
    singular: "@singular",    // -> "reaccion"
    plural: "@plural",        // -> "reacciones"
    paths: {
      reaccionar: { method: "POST", path: "reaccionar", prefix: "plural", ... },  // = reacciones/reaccionar
    },
  },
},
```

- **Las rutas de una entidad son RELATIVAS**: cuelgan de su `plural` (o de su `singular`, con `prefix: "singular"`), así que
  no repiten el prefijo: `reaccionar` se sirve en `reacciones/reaccionar`.
- **Un comodín NO cambia la URL servida**: sólo la compacta.
- **Son HERMÉTICOS**: un comodín sólo vale dentro de este plugin (nunca se ve el de otro).
- **Son OPCIONALES**: un `path` literal y extenso sigue siendo válido y sirve lo mismo.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).

## Estructura y MCP

`index.ts` (el JSON transversal) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de funciones,
SIN barrel: `fns/reacciones.ts` con las reglas, `fns/migracion.ts` con la migración y `fns/servidor.ts` con el puente y
la fábrica) · `server.ts` (sólo cableado y el MCP). El plugin **expone MCP**:
la entidad `reacciones` (leer y escribir) y los procedimientos `reaccionar`, `cambiar`, `quitar`, `resumen`, `votantes` y
`catalogo`. La seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-reacciones": false }`.
