/**
 * fns/contexto.ts (plugin de atención) — el PUENTE con el server: los controllers reales, el almacén que usa la
 * lógica, la sesión (quién es y en qué empresa) y el límite de la query. La lógica vive en `fns/logica.ts`; el
 * `server.ts` sólo cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { sql } from "kysely";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AlmacenAtencion, AtencionServicios, ControladorAtencion } from "../schemas.ts";
import { LIMITE_ATENCION_POR_DEFECTO, SIN_INCLUDE_ATENCION } from "../schemas.ts";

/**
 * Cambia `sets` en las filas que cumplen `where` (una lista = cualquiera de ellos) y dice cuántas fueron. Es UN update: la
 * comparación y la escritura van juntas, así que dos a la vez no pisan lo mismo.
 */
export async function changeRows(c: ReturnType<typeof ctrl>, where: Record<string, unknown>, sets: Record<string, unknown>, exec = c.db.kysely): Promise<number> {
  const assign = Object.entries(sets).map(([k, v]) => sql`${sql.ref(k)} = ${c.toDb(k, v)}`);
  const guard = Object.entries(where).map(([k, v]) => Array.isArray(v) ? sql`${sql.ref(k)} in (${sql.join(v.map((x) => c.toDb(k, x)))})` : v === null ? sql`${sql.ref(k)} is null` : sql`${sql.ref(k)} = ${c.toDb(k, v)}`);
  const r = await sql`update ${sql.table(c.table)} set ${sql.join(assign, sql`, `)} where ${sql.join(guard, sql` and `)}`.execute(exec);
  return Number(r.numAffectedRows ?? 0);
}

/** El controlador de una entidad con el CONTRATO que usa la lógica (filas planas, sin relaciones). */
function controladorDeAtencion(p: ServerPlugin, entidad: string): ControladorAtencion {
  const c = ctrl(p, entidad);
  return {
    get: async (clave) => {
      const r = await c.get(c.pojo(clave), SIN_INCLUDE_ATENCION);
      return r ? fila(r) : null;
    },
    post: async (f) => fila(await c.post(c.pojo(f))),
    put: async (f) => {
      const r = await c.put(c.pojo(f));
      return r ? fila(r) : null;
    },
    delete: async (clave) => {
      const r = await c.delete(c.pojo(clave));
      return r ? fila(r) : null;
    },
    query: async (consulta) => {
      const { where, ...resto } = consulta;
      const q = { ...resto, ...(where === undefined ? {} : { where }) };
      return (await c.query(q, SIN_INCLUDE_ATENCION)).map((f) => fila(f));
    },
    change: (where, sets) => changeRows(c, where, sets),
  };
}

/** El almacén que la lógica usa: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
export function almacenDeAtencion(p: ServerPlugin): AlmacenAtencion {
  const controllers: Record<string, ControladorAtencion> = {};
  for (const entidad of Object.keys(p.controllers)) controllers[entidad] = controladorDeAtencion(p, entidad);
  return { controllers, state: p.state, cfg: p.cfg, services: p.services as AtencionServicios | undefined };
}

/** La sesión HTTP resuelta por el consumidor; sin `services.contexto` las rutas protegidas no pueden decidir la empresa. */
export function contextoDeAtencion(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string }> {
  const f = (p.services as AtencionServicios | undefined)?.contexto;
  if (!f) throw new Error("El plugin atencion necesita el servicio `contexto` (sesión → { iusuario, iempresa })");
  return Promise.resolve(f(i.request, ctx.session)).then((c) => ({ iusuario: String(c.iusuario ?? ""), iempresa: String(c.iempresa ?? "") }));
}

/** El límite de la query (`limite`), con su valor por defecto. */
export function limiteDeAtencion(i: ExtraRouteInput, def = LIMITE_ATENCION_POR_DEFECTO): number { return Number(i.query.get("limite") ?? def) || def; }
