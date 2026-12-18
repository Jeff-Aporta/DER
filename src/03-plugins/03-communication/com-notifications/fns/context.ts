/**
 * fns/context.ts (plugin de notificaciones) — el PUENTE entre el server y la lógica: los controllers de las tablas
 * del plugin (filas planas y las mismas consultas que el API), el contexto con la configuración y los servicios, y
 * la empresa activa de una petición. Sin reglas de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import type { QuerySpecShape, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, row } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ZNotificationsConfig } from "../schemas.ts";
import type { NotificationsController, NotificationsContext, NotificationServices } from "../schemas.ts";

/**
 * El controller de una tabla del plugin como lo necesita la lógica: filas planas (el `fila` común) y las mismas
 * consultas que el API. Es el cableado entre el server y la lógica.
 */
function tableOf(plugin: ServerPlugin, name: string): NotificationsController {
  const c = ctrl(plugin, name);
  return {
    async get(key: Record<string, unknown>): Promise<Record<string, unknown> | null> {
      const p = await c.get(key, { include: {} });
      return p ? row(p) : null;
    },
    async post(data: Record<string, unknown>): Promise<Record<string, unknown>> {
      return row(await c.post(data));
    },
    async put(data: Record<string, unknown>): Promise<Record<string, unknown> | null> {
      const p = await c.put(data);
      return p ? row(p) : null;
    },
    async delete(key: Record<string, unknown>): Promise<Record<string, unknown> | null> {
      const p = await c.delete(key);
      return p ? row(p) : null;
    },
    async query(query: QuerySpecShape): Promise<Record<string, unknown>[]> {
      const { where, ...rest } = query;
      const q = { ...rest, ...(where === undefined ? {} : { where }) };
      return (await c.query(q)).map((f) => row(f));
    },
  };
}

/** El contexto de la lógica: los controllers del plugin, su configuración y sus servicios (se guarda en el `state`). */
export function contextOf(plugin: ServerPlugin): NotificationsContext {
  const save = plugin.state["notificaciones"] as NotificationsContext | undefined;
  if (save) return save;
  const ctx: NotificationsContext = {
    controllers: {
      notificaciones: tableOf(plugin, "notificaciones"),
      lecturas: tableOf(plugin, "lecturas"),
      suscripciones: tableOf(plugin, "suscripciones"),
      avisos: tableOf(plugin, "avisos"),
      preferencias: tableOf(plugin, "preferencias"),
      silencios: tableOf(plugin, "silencios"),
    },
    cfg: ZNotificationsConfig.parse(plugin.cfg ?? {}),
    servicios: (plugin.services ?? {}) as NotificationServices,
  };
  plugin.state["notificaciones"] = ctx;
  return ctx;
}
/** @deprecated Renombrado a `contextOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDe = contextOf;


/** La empresa activa: la que resuelve el consumidor (`services.contexto`) o la cabecera `X-Empresa`. */
export async function companyActivaOf(plugin: ServerPlugin, request: Request, session: SessionInfo | null): Promise<string | null> {
  const svc = contextOf(plugin).servicios.contexto;
  if (typeof svc === "function") {
    const r = await svc(request, session);
    const e = r?.iempresa ? String(r.iempresa).trim() : "";
    if (e) return e;
    return null;
  }
  const cab = (request.headers.get("x-empresa") ?? "").trim();
  return cab || null;
}
/** @deprecated Renombrado a `companyActivaOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const empresaActivaDe = companyActivaOf;

