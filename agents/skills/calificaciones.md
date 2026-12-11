---
title: "Skill: calificaciones"
tags: [der, skills]
aliases: [calificaciones]
---

# Skill: calificaciones

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/090-Calificaciones-y-reacciones.md`

## Qué es

Toda entidad puede ser calificada con un entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro. Con -10 y 10 se
cubren el dislike y el like. La PK es (espacio, referencia, usuario): un usuario califica una entidad una sola vez.

## Montar

```ts
const calificaciones = createServer(calificacionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [calificaciones] });
await router.seed();
```

## Tabla

| columna | tipo | qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad calificada |
| `iusuario` | string 120 (pk) | quién calibre |
| `valor` | int | de -10 a 10 (0 es neutro) |

## Reglas

- Quien califica es la sesión: el `iusuario` de la fila es el de la sesión.
- No hay borrado: una calificación se cambia (hasta 0, que es neutro) pero nunca se elimina (`DELETE` responde 400).
- Fuera de rango: 400 con el detalle (`La calificación va de -10 a 10`).

## Resumen y calificadores

- `resumen(tdespacio, irefs[], usuario)`: `{ [iref]: { total, promedio, mia } }` de varias entidades a la vez.
- `calificadores(tdespacio, iref, { page, pageSize })`: quién calificó y con cuánto (no es anónimo).
- Sin router: `crearCalificaciones({ db, cfg: {} })` → `calificar(usuario, input)`, `resumen`, `calificadores`.

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST calificaciones/calificar` | califica o recalifica la entidad de la sesión |
| CRUD `calificaciones` | completo (el `iusuario` lo pone la sesión) |

## Las rutas: los comodines `@ # $ %`

Las rutas del plugin se declaran en su JSON (`index.ts`) con los **comodines** de la gramática (cada uno con UN solo
significado):

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@singular` | `calificacion` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@calificaciones#plural` | `calificaciones` (su `plural` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | — | — |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | — | — |

```jsonc
// src/03-plugins/03-comunicacion/com-calificaciones/index.ts
entities: {
  calificaciones: {
    name: "@name.calificacion",   // -> "calificaciones.calificacion"
    singular: "@singular",         // -> "calificacion"
    plural: "@plural",             // -> "calificaciones"
    paths: {
      calificar: { method: "POST", path: "calificar", prefix: "plural", ... },  // = calificaciones/calificar
    },
  },
},
```

- **Las rutas de una entidad son RELATIVAS**: cuelgan de su `plural` (o de su `singular`, con `prefix: "singular"`), así que
  no repiten el prefijo: `calificar` se sirve en `calificaciones/calificar`.
- **Un comodín NO cambia la URL servida**: sólo la compacta.
- **Son HERMÉTICOS**: un comodín sólo vale dentro de este plugin (nunca se ve el de otro).
- **Son OPCIONALES**: un `path` literal y extenso sigue siendo válido y sirve lo mismo.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de
funciones, SIN barrel: `fns/logica.ts` con las reglas y `fns/servidor.ts` con la fábrica) · `server.ts` (sólo cableado). El plugin **expone MCP**: la entidad `calificaciones` (leer y escribir) y el procedimiento `calificar`. La seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-calificaciones": false }`.
