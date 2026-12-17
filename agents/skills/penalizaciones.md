---
title: "Skill: penalizaciones"
tags: [der, skills]
aliases: [penalizaciones]
---

# Skill: penalizaciones

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/ops-penalizaciones.md` · la usa: [[transversales/der/agents/skills/errores|errores.md]]

Frena la fuerza bruta contra cualquier secreto (hoy, el código de los reportes). Una tabla: `id` + `intentos` (JSON con los últimos fallos).

## Vectores

Por ámbito hay dos: `<ambito>:ip:<ip>` y `<ambito>:global`. Cada fallo se anota en los dos.

- **Decide el de la IP** mientras se conozca.
- **Decide el global** si no hay IP, o si entre todos llegan `umbralGlobal` fallos (10) en `ventanaGlobalMin` (60): señal de ataque, se ignora la IP y se frena a todos.

## Escala

`escalaMin` da los minutos tras el fallo número n: por defecto `[0, 0, 5, 10, 15, 20, 25, 30]`; desde el último se repite. Los fallos más viejos que `ventanaMin` (1440) ya no cuentan. Se configura: `cfg: { escalaMin: [...] }`.

## Uso

```ts
const multas = createServer(penalizacionesServer, { db, cfg: {} });
const intento = { ambito: "errores", ip };
const v = await multas.verificar(intento);       // { penalizado, restanteMs, vector, fallidos }
if (v.penalizado) return 429;                    // este rechazo NO cuenta como fallo
if (!correcto) await multas.fallo(intento);
else await multas.acierto(intento);              // limpia la IP; el global se vacía solo con su ventana
```

Verifica **antes** de comparar el secreto: durante la penalización ni el secreto correcto pasa. La IP debe ser la real del host (`ipReal` / servicio `ipDe`): una IP falsificable anula el vector.

Lectura y escritura no son atómicas: en una ráfaga concurrente se pueden colar unos pocos intentos de más. El vector global acota el daño.

## Las rutas: los comodines `@ # $ %`

Este plugin no declara rutas propias: su entidad `penalizaciones` publica el CRUD (`GET/POST/PUT/DELETE
penalizaciones`) y el resto del espacio de nombres (`penalizacion`) sale del **core**. Aun así, el JSON declara su
espacio de nombres con los **comodines** de la gramática (cada uno con UN solo significado):

| Comodín | Cita a | Ejemplo (este plugin) | Se expande a |
|---|---|---|---|
| `@name` `@singular` `@plural` | el espacio de nombres del PLUGIN | `@singular` | `penalizacion` |
| `@<clave>#<attr>` | una ENTIDAD del plugin (su clave en `entities`) | `@penalizaciones#plural` | `penalizaciones` (su `plural` RESUELTO) |
| `$<clave>` | el `path` de un PATH IRREGULAR del plugin | — | — |
| `%<clave>` | un ALIAS del plugin (la tabla `alias` o el `alias:` de una ruta) | — | — |

```jsonc
// src/03-plugins/05-operations-and-payments/ops-penalizaciones/index.ts
entities: {
  penalizaciones: {
    name: "@name.penalizacion",   // -> "penalizaciones.penalizacion"
    singular: "@singular",         // -> "penalizacion"
    plural: "@plural",             // -> "penalizaciones"
    ...
  },
},
```

- **Un comodín NO cambia la URL servida**: sólo la compacta.
- **Son HERMÉTICOS**: un comodín sólo vale dentro de este plugin (nunca se ve el de otro).
- **Son OPCIONALES**: un `path` literal y extenso sigue siendo válido y sirve lo mismo.
- El motor **FALLA al cargar** el plugin si un comodín no existe, si una entidad se cita sin selector, si una clave se
  repite en un espacio o si hay un **ciclo** (`$a` → `$b` → `$a`).
- La gramática completa está en la skill `plugins.md` y en la spec `50-plugins.md` (W-PLG-148).
