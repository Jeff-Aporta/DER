/**
 * fns/contexto.ts (plugin de notificaciones) — el PUENTE entre el server y la lógica: los controllers de las tablas
 * del plugin (filas planas y las mismas consultas que el API), el contexto con la configuración y los servicios, y
 * la empresa activa de una petición. Sin reglas de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import type { QuerySpecShape, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { ZCfgNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";
import type { ControladorNotificaciones, ContextoNotificaciones, ServiciosNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";

/**
 * El controller de una tabla del plugin como lo necesita la lógica: filas planas (el `fila` común) y las mismas
 * consultas que el API. Es el cableado entre el server y la lógica.
 */
function tablaDe(plugin: ServerPlugin, nombre: string): ControladorNotificaciones {
  const c = ctrl(plugin, nombre);
  return {
    async get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null> {
      const p = await c.get(clave, { include: {} });
      return p ? fila(p) : null;
    },
    async post(datos: Record<string, unknown>): Promise<Record<string, unknown>> {
      return fila(await c.post(datos));
    },
    async put(datos: Record<string, unknown>): Promise<Record<string, unknown> | null> {
      const p = await c.put(datos);
      return p ? fila(p) : null;
    },
    async delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null> {
      const p = await c.delete(clave);
      return p ? fila(p) : null;
    },
    async query(consulta: QuerySpecShape): Promise<Record<string, unknown>[]> {
      return (await c.query(consulta)).map((f) => fila(f));
    },
  };
}

/** El contexto de la lógica: los controllers del plugin, su configuración y sus servicios (se guarda en el `state`). */
export function contextoDe(plugin: ServerPlugin): ContextoNotificaciones {
  const guardado = plugin.state["notificaciones"] as ContextoNotificaciones | undefined;
  if (guardado) return guardado;
  const ctx: ContextoNotificaciones = {
    controllers: {
      notificaciones: tablaDe(plugin, "notificaciones"),
      lecturas: tablaDe(plugin, "lecturas"),
      suscripciones: tablaDe(plugin, "suscripciones"),
      avisos: tablaDe(plugin, "avisos"),
      preferencias: tablaDe(plugin, "preferencias"),
      silencios: tablaDe(plugin, "silencios"),
    },
    cfg: ZCfgNotificaciones.parse(plugin.cfg ?? {}),
    servicios: (plugin.services ?? {}) as ServiciosNotificaciones,
  };
  plugin.state["notificaciones"] = ctx;
  return ctx;
}

/** La empresa activa: la que resuelve el consumidor (`services.contexto`) o la cabecera `X-Empresa`. */
export async function empresaActivaDe(plugin: ServerPlugin, request: Request, sesion: SessionInfo | null): Promise<string | null> {
  const svc = contextoDe(plugin).servicios.contexto;
  if (typeof svc === "function") {
    const r = await svc(request, sesion);
    const e = r?.iempresa ? String(r.iempresa).trim() : "";
    if (e) return e;
    return null;
  }
  const cab = (request.headers.get("x-empresa") ?? "").trim();
  return cab || null;
}
