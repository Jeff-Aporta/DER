---
title: "Skill: mensajes"
tags: [der, skills]
aliases: [mensajes]
---

# Skill: mensajes

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/080-Mensajes.md`

## Qué es

El sistema de conversación transversal: cualquier entidad puede ser comentada, mensajada o reseñada con el mismo DER.
Solo cambian el componente y las reglas del controlador. El hilo se apoya en un espacio (`tdespacio`) y una referencia
(`iref`).

## Montar

```ts
const mensajes = createServer(mensajesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mensajes] });
await router.seed();
```

## Tabla

| columna | tipo | qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto (`tks`, `privado`, `video`…) |
| `iref` | string 120 (pk) | el id de la entidad comentada |
| `imensaje` | string 300 (pk) | el índice en el hilo: `0`, `1`, `10.0`, `10.0.1`… |
| `jcontenido` | json | el historial de versiones: `[{ contenido, fhcre, adjuntos }]` (la última es la vigente) |
| `indexcita` | string 300 | el índice del mensaje citado |
| `bactivo` | bool | baja lógica |
| `iusuario` | string 120 | quién lo escribió |
| `qtotalrespuestas` | virtual | cuántas respuestas anidadas tiene |

## El índice

- El primer nivel se numera `0`, `1`, `2`… en el orden de publicación.
- La respuesta a `10` es `10.0`, `10.1`…; la respuesta a `10.0` es `10.0.0`.
- El índice no tiene límite de niveles: el controlador decide hasta dónde se anida.
- `indexcita` guarda el índice del mensaje citado (el padre), así se sabe a qué responde sin recorrer el árbol.
- Las llaves son abiertas (sin FK): el sistema mantiene la coherencia.

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST mensajes/publicar` | publica y calcula el índice siguiente del hilo |
| `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar` | agrega una versión (lo anterior no se pierde) |
| `GET mensajes/hilo?tdespacio=&iref=` | el hilo en árbol (primer nivel y respuestas) |
| CRUD `mensajes` | completo (el `imensaje` lo pone quien llama) |
| CRUD `adjuntos` | fichas de los adjuntos (los bytes los mueve el almacén del consumidor) |

## El autor y la fecha

- `publicar` acepta dos campos opcionales: `iusuario` (quién escribe) y `fhcre` (la fecha de esa versión, ISO).
- Si no se dan, manda la sesión (el `iusuario`) y la hora de ahora (el `fhcre`).
- `editar` acepta `fhcre`: la fecha de la versión nueva (la anterior no se toca).
- Sirve para lo que viene de otro sitio (un chat, un correo, un formulario): así el mensaje conserva su hora
  original y el sistema puede ordenarlo por ella.

## Por niveles (comentarios estilo red social)

Para muros y comentarios, no se pide el árbol entero: cada nivel se pide aparte y paginado.

| Ruta / verbo | Qué trae |
|---|---|
| `GET mensajes/raices?tdespacio=&iref=&page=&pageSize=` · `raices(tdespacio, iref, { page, pageSize })` | el primer nivel, lo más reciente primero, cada uno con `respuestas` (cuántas directas tiene) |
| `GET mensajes/respuestas?tdespacio=&iref=&padre=&page=&pageSize=` · `respuestas(…, padre, …)` | solo las respuestas directas de `padre`, en orden de llegada, con su propio conteo |

La consulta lee primero los índices del nivel (columna liviana), luego solo las filas de la página y el conteo de sus
respuestas. Lo retirado (`bactivo: false`) no se lista pero queda en la base (auditable).

Sin router, con verbos: `const m = crearMensajes({ db, cfg: {} }); await m.seed();` y luego `m.publicar({ …, iusuario })`,
`m.raices`, `m.respuestas`, `m.mensaje`, `m.retirar`. El consumidor pone su propia sesión delante (el autor va en
`iusuario`).

## Errores comunes

- El `POST` del CRUD exige el `imensaje`: para que lo calcule el servidor, use `mensajes/publicar`.
- Editar por `PUT` con `jcontenido` como texto agrega una versión; con arreglo, reemplaza el historial.
- La baja es lógica: `DELETE` marca `bactivo` false y la fila se conserva.

## Las rutas: los comodines `@ # $ %`

Las rutas del plugin se declaran en su JSON (`index.ts`) con los **comodines** de la gramática (cada uno con UN solo
significado):

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@plural` | `mensajes` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@mensajes#plural` | `mensajes` (su `plural` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | — | — |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | — | — |

```jsonc
// src/03-plugins/03-comunicacion/com-mensajes/index.ts
entities: {
  mensajes: {
    name: "@name.mensaje",   // -> "mensajes.mensaje"
    singular: "@singular",   // -> "mensaje"
    plural: "@plural",       // -> "mensajes"
    paths: {
      publicar: { method: "POST", path: "publicar", prefix: "plural", ... },  // = mensajes/publicar
      editar:   { method: "PUT",  path: "editar", prefix: "singular", pks, ... }, // = mensaje/{tdespacio}/{iref}/{imensaje}/editar
    },
  },
},
```

- **Las rutas de una entidad son RELATIVAS**: cuelgan de su `plural` (o de su `singular`, con `prefix: "singular"`), así que
  no repiten el prefijo: `publicar` se sirve en `mensajes/publicar`.
- **Un comodín NO cambia la URL servida**: sólo la compacta.
- **Son HERMÉTICOS**: un comodín sólo vale dentro de este plugin (nunca se ve el de otro).
- **Son OPCIONALES**: un `path` literal y extenso sigue siendo válido y sirve lo mismo.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `fns/` (el catálogo de
funciones, SIN barrel: `fns/mensajes.ts` con las reglas, `fns/fuente.ts` con el puente con el server, `fns/metricas.ts`
con la columna virtual y `fns/servidor.ts` con la fábrica) · `server.ts` (sólo cableado). El plugin **expone MCP**: las entidades `mensajes` y `adjuntos` (leer y crear) y los procedimientos `publicar`, `raices`, `respuestas`, `hilo` y `registrarAdjunto`. La seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-mensajes": false }`.
