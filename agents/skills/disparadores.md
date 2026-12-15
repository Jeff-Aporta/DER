---
title: "Skill: disparadores (tandas de registros nuevos y tool «lanzar-agente»)"
tags: [der, skills]
aliases: [disparadores]
---

# Skill: disparadores (tandas de registros nuevos y tool «lanzar-agente»)

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/sis-disparadores.md` · relacionadas: [[errores|errores.md]], [[plugins|plugins.md]]

Herramienta **transversal y opcional**: sobre **cualquier entidad** (la de errores, la de tiquetes, la que sea), el consumidor arma un disparador «cuando lleguen registros nuevos → ejecuta una acción». Lo nuevo se agrupa en **tandas** (ventana configurable, 15 min por defecto) y el estado (hasta dónde se atendió) se guarda, así que **sólo cuentan los nuevos**.

DER **sólo define**: el modelo, el contrato y los helpers. **No lanza nada**: el agente lo lanza un **adaptador que inyecta el consumidor**, con sus tiempos, sus instrucciones y su modelo. Aquí no hay ningún modelo ni ningún comando por defecto.

## Las cuatro piezas

| Pieza | Qué es | Dónde |
|---|---|---|
| **Disparador** | entidad origen + filtro + acción | `cfg.disparadores` |
| **Tanda/ventana** | agrupa lo nuevo y entrega como máximo uno cada N minutos | `ventanaMin` |
| **Tool «lanzar-agente»** | el contrato de lo que se le pide a un agente | `accion: { tipo: "lanzar-agente" }` |
| **Al resolver** | el gancho del consumidor (p. ej. borrar el registro atendido) | `alResolver` |

## Si vas a montarlo en una API

```ts
const disparadores = createServer(disparadoresServer, {
  db,
  cfg: {
    disparadores: [
      {
        nombre: "errores-al-agente",
        entidad: "errores",                                   // el plural de la entidad origen
        filtro: { estado: "abierto" },                        // el filtro de la consulta (operadores del query)
        ventanaMin: 15,                                       // la ventana de la tanda
        accion: {
          tipo: "lanzar-agente",
          instrucciones: "Atiende los errores de la tanda y borra los que resuelvas.",
          modelo: "el-modelo-que-quieras",                    // hueco del consumidor
          comando: "el-comando-que-quieras",                  // hueco del consumidor
          cwd: "D:/trabajo/api",                              // hueco del consumidor
          tiempoMaximoMs: 600000,                             // hueco del consumidor
        },
        alResolver: async (lote) => { await borrarErrores(lote.registros); },
      },
    ],
  },
  services: { agente: miAdaptador },                          // el que lanza el agente (lo inyecta el consumidor)
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [errores, disparadores] });
await router.seed();

// La tarea programada (el host decide cuándo la llama):
const tareas = declararTareas("deno", disparadores.tareas());   // cron por defecto: cada minuto
```

## El adaptador del agente

Es **una función**: recibe la petición y devuelve el resultado. DER no sabe de modelos ni de comandos.

```ts
const miAdaptador: AdaptadorLanzarAgente = async (p) => {
  const salida = await lanzarMiAgente({ modelo: p.modelo, comando: p.comando, cwd: p.cwd, limite: p.tiempoMaximoMs, texto: p.instrucciones, datos: p.contexto });
  return { ok: salida.ok, salida: salida.texto, codigo: salida.codigo };
};
```

| Enlace | Para qué | Sin él |
|---|---|---|
| `services.agente` | el adaptador que lanza el agente | la tool «lanzar-agente» falla con un mensaje claro (no hay modelo ni comando por defecto) |
| `cfg.disparadores[].accion` | la acción: la tool o una función del consumidor | — |
| `cfg.disparadores[].alResolver` | el gancho de después (p. ej. borrar el registro atendido) | el registro queda como estaba |

## Cómo se comporta

1. El disparador se **arma** la primera vez que se ejecuta: su cursor empieza en el **final** de la entidad (sólo cuentan los registros que llegan después). Con `incluirActuales: true` se entrega también lo que ya había.
2. Cada ejecución mira la entidad, se queda con lo que hay **después del cursor** y lo filtra con `filtro`.
3. **Sin nuevos no se entrega nada** (`sin-nuevos`).
4. Con nuevos pero **ventana sin cumplir** → `en-espera` (no se entrega nada; lo nuevo sigue pendiente).
5. Ventana cumplida → se entrega la **tanda** (todos los nuevos de golpe): `entregado`.
6. Si la acción falla → `error` y **el cursor no avanza** (se reintenta la próxima vez).
7. Tras entregar, el cursor avanza y se llama al gancho `alResolver`.

| Estado | Qué pasó |
|---|---|
| `entregado` | la tanda se entregó (y el cursor avançó) |
| `sin-nuevos` | no había registros nuevos |
| `en-espera` | hay nuevos, pero la ventana aún no se ha cumplido |
| `error` | la acción falló (se reintenta) |

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/disparadores/ejecutar` | ejecuta los disparadores ahora (`{ resultados: [...] }`) |
| GET | `/disparadores/estado` | el cursor de cada disparador |

## La atención de reportes del admin de la API

Es la forma de atender los reportes de una API: **una sola** implementación del lote y del reloj. La app declara el
disparador sobre la entidad de errores (`ventanaMin` 15 por defecto), el plugin agrupa lo nuevo, entrega la tanda al
agente (la tool «lanzar-agente», con el adaptador que inyecta la app) y llama al gancho `alResolver` (borrar lo
atendido). Los chequeos preventivos (el sistema de salud de ISWC) entran por la misma puerta: reportan la inconsistencia
confirmada con `POST errores/reportar` y la atiende el mismo disparador.

Dos avisos:

- **Ids en base 36**: la pk de los errores es texto en base 36 (`b36`); el cursor compara por su **número**, no por su
  texto (el texto no ordena: «10» va después de «9»). Quien consume la tanda usa el id tal cual (texto).
- **Toma uno a uno**: no hay «tomar un lote» en el plugin de errores; quien atiende toma cada error con
  `POST error/{id}/tomar` (atómico).

## Si vas a cambiar el plugin

Código + tests + `docs/050-Plugins/sis-disparadores.md` + `agents/specs/foundation/50-plugins.md` + esta skill en el mismo commit. El plugin `errores` **no** depende de este: el disparador lo mira como cualquier otra entidad.
