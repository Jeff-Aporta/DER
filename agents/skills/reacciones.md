---
title: "Skill: reacciones"
tags: [der, skills]
aliases: [reacciones]
---

# Skill: reacciones

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/090-Calificaciones-y-reacciones.md`

## Qué es

Toda entidad puede recibir reacciones (publicaciones, comentarios, tiquetes, mensajes). La reacción es un emoji (o clave
corta) que un usuario pone sobre una entidad. Con esta tabla salen las métricas: reacciones más usadas, menos usadas y
las de cada usuario.

## Montar

```ts
const reacciones = createServer(reaccionesServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [reacciones] });
await router.seed();
```

## Tabla

| columna | tipo | qué es |
|---|---|---|
| `tdespacio` | string 60 (pk) | el tipo de contexto |
| `iref` | string 120 (pk) | la entidad |
| `iusuario` | string 120 (pk) | quién reaccionó |
| `reaccion` | string 64 | el emoji (o clave corta) |

## Reglas

- Quien reacciona es la sesión: el `iusuario` de la fila es el de la sesión.
- Una reacción por usuario y entidad: cambiarla es un `PUT`.
- A diferencia de la calificación, la reacción se puede retirar (se borra la fila).

## Resumen y votantes (no anónimo)

- `resumen(tdespacio, irefs[], usuario)` · `GET reacciones/resumen?tdespacio=&irefs=a,b`: de varias entidades en UNA
  consulta: `{ [iref]: { total, porReaccion: { "👍": 3 }, mia } }`. Las que no tienen reacciones también vienen.
- `votantes(tdespacio, iref, { reaccion, page, pageSize })` · `GET reacciones/votantes?…`: quién reaccionó y con qué
  (para el modal de votantes; se puede filtrar por una reacción).
- Sin router: `crearReacciones({ db, cfg: {} })` → `reaccionar(usuario, input)`, `quitar(usuario, tdespacio, iref)`,
  `resumen`, `votantes`.

## Rutas

| Ruta | Qué hace |
|---|---|
| `POST reacciones/reaccionar` | reacciona o cambia la reacción de la sesión |
| CRUD `reacciones` | completo |

## Estructura y MCP

`index.ts` (el JSON transversal y su `mcp`) · `schemas.ts` (los tipos, el Zod y las constantes) · `lu.ts` (la lógica)
· `server.ts` (sólo cableado). El plugin **expone MCP**: la entidad `reacciones` (leer y escribir) y los procedimientos `reaccionar`, `resumen` y `votantes`. La seguridad de cada herramienta es la de su ruta.
El consumidor lo apaga con `cfg.plugins: { "com-reacciones": false }`.
