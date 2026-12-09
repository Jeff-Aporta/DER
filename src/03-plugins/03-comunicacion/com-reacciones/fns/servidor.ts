/**
 * lu/servidor.ts (plugin de reacciones) — el PUENTE entre el server y la lógica: el controller de la tabla de
 * reacciones (filas planas), el contexto (la configuración y la app activa), el usuario de la sesión y el aviso hacia
 * las notificaciones. Sin reglas de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { CABECERA_APP } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";
import { reaccionDe } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/fns/reacciones.ts";
import type { ControladorReacciones, ContextoReacciones, EventoReaccion, ReaccionesConfig, ResultadoReaccion, ServiciosReacciones, VerbosReacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";
import { ZReaccionesConfig } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";
import { reaccionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/server.ts";

/** El controller de reacciones como lo ve la lógica: filas planas y sin relaciones. */
export function controladorDeReacciones(p: ServerPlugin): ControladorReacciones {
  const c = ctrl(p, "reacciones");
  return {
    get: async (clave, _ctx) => {
      const r = await c.get(c.pojo(clave), { include: {} });
      return r ? reaccionDe(fila(r)) : null;
    },
    post: async (datos) => reaccionDe(fila(await c.post(c.pojo(datos)))),
    delete: async (clave) => {
      const r = await c.delete(c.pojo(clave));
      return r ? reaccionDe(fila(r)) : null;
    },
    query: async (consulta, _ctx) => {
      const limite = c.entity.maxPageSize;
      const q = { ...consulta, pageSize: Math.min(consulta.pageSize ?? limite, limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => reaccionDe(fila(r)));
    },
  };
}

/** La configuración del plugin (la validó `createServer`): el catálogo por app y la política de reacciones. */
function cfgDeReacciones(p: ServerPlugin): ReaccionesConfig {
  return ZReaccionesConfig.parse(p.cfg ?? {});
}

/** La app activa: la que resuelve el consumidor (`services.contexto`), la cabecera de la app o la sesión. */
async function iappDeReacciones(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const servicios = (p.services ?? {}) as ServiciosReacciones;
  if (servicios.contexto) {
    const r = await servicios.contexto(i.request, ctx.session ?? null);
    const delServicio = r?.iapp ? String(r.iapp).trim() : "";
    if (delServicio) return delServicio;
  }
  const deCabecera = (i.request.headers.get(CABECERA_APP) ?? "").trim();
  if (deCabecera) return deCabecera;
  const deSesion = ctx.session?.claims?.["iapp"];
  const claim = deSesion ? String(deSesion).trim() : "";
  return claim || null;
}

/** El contexto de la lógica: la configuración y la app activa. */
export async function contextoDeReacciones(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ContextoReacciones> {
  return { cfg: cfgDeReacciones(p), iapp: await iappDeReacciones(p, i, ctx) };
}

/** El contexto de la lógica sin petición (los verbos del servidor): la configuración y la app que le digan. */
export function contextoDeVerboReacciones(p: ServerPlugin, iapp: string | null): ContextoReacciones {
  return { cfg: cfgDeReacciones(p), iapp: iapp };
}

/** Quien reacciona es la sesión (el front no inventa el `iusuario`). */
export function usuarioDeReacciones(ctx: ServerCtx): string { return ctx.session?.id ? String(ctx.session.id) : ""; }

/** Avisa hacia las notificaciones (el consumidor cablea `services.alReaccionar` con su campana). */
export async function avisarReaccion(p: ServerPlugin, contexto: ContextoReacciones, usuario: string, resultado: ResultadoReaccion, tdespacio: string, iref: string): Promise<void> {
  const hook = ((p.services ?? {}) as ServiciosReacciones).alReaccionar;
  if (!hook) return;
  const evento: EventoReaccion = { tipo: resultado.accion, tdespacio, iref, iusuario: usuario, reaccion: resultado.reaccion ?? "", emoji: resultado.emoji ?? "", anterior: resultado.anterior, iapp: contexto.iapp };
  try {
    await hook(evento);
  } catch {
    // la reacción ya está guardada: que falle el aviso no puede deshacerla (y no se responde con error).
  }
}

/** `createServer(reaccionesServer, runtime)` con los verbos tipados: reaccionar, cambiar, quitar, resumen, votantes y catálogo. */
export function crearReacciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosReacciones { return createServer(reaccionesServer, runtime) as ServerPlugin & VerbosReacciones; }
