/**
 * 00-common/controllers.ts: los CONTRATOS de los controllers (las tablas) que usa la lógica de los plugins.
 *
 * La lógica de un plugin (el catálogo de funciones: `fns.ts` o `fns/`) no habla con el motor: habla con un controller de filas PLANAS. El server se lo
 * pasa (lo arma aquí, sin POJOs) y así el mismo cálculo sirve para cualquier motor y se puede probar solo.
 *
 * - `ControladorServidor`: el controller que trae el motor (POJOs y contexto de servidor).
 * - `ControladorTabla`: el mismo controller con filas planas (lo que ve la lógica).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */

import type { ControladorServidor, ControladorTabla } from "./schemas.ts";

/** El controller de una tabla a partir del del servidor: filas planas (la lógica no ve POJOs). */
export function controllerOf(c: ControladorServidor): ControladorTabla {
  return {
    get: async (pk, ctx) => {
      const f = await c.get(c.pojo(pk), ctx);
      return f ? f.toJSON() : null;
    },
    post: async (datos, ctx) => (await c.post(c.pojo(datos), ctx)).toJSON(),
    put: async (datos, ctx) => {
      const f = await c.put(c.pojo(datos), ctx);
      return f ? f.toJSON() : {};
    },
    delete: async (pk, ctx) => { await c.delete(c.pojo(pk), ctx); },
    deleteList: async (lista, ctx) => { await c.deleteList(lista, ctx); },
    query: async (consulta, ctx) => (await c.query(consulta, ctx)).map((f) => f.toJSON()),
  };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `controllerOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorDe = controllerOf;
