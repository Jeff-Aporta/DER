/**
 * Catálogo (plugin `plugins`) — el lado SERVIDOR: la configuración, el controller de los plugins registrados (filas
 * planas), el contenido que se verifica y la auditoría de la carga. El server cablea y aquí queda lo que decide.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ProveedorAuditoria } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ConfigPlugins, ControladorPlugins, ManifiestoPlugin } from "../schemas.ts";

/** La configuración del plugin (la que el consumidor arma al montarlo). */
export function cfg(p: ServerPlugin): ConfigPlugins { return (p.cfg ?? {}) as ConfigPlugins; }

/** El controller de los plugins registrados, como lo ve la lógica (filas planas y sin relaciones). */
export function controladorDe(p: ServerPlugin): ControladorPlugins {
  const c = ctrl(p, "plugins");
  return {
    get: async (pk) => {
      const r = await c.get(c.pojo(pk), { include: {} });
      return r ? fila(r) : null;
    },
    post: async (datos) => fila(await c.post(c.pojo(datos))),
    put: async (datos) => fila(await c.put(c.pojo(datos))),
    query: async (consulta) => {
      const limite = c.entity.maxPageSize;
      const q = { ...consulta, pageSize: Math.min(Number(consulta["pageSize"] ?? limite), limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => fila(r));
    },
  };
}

/**
 * El contenido del plugin que se verifica: el que trae la petición (para no salir a la red) o el que se descarga de
 * su `url` (con el servicio `descargar` del consumidor, si lo hay).
 */
export async function contenidoDe(p: ServerPlugin, i: ExtraRouteInput, manifiesto: ManifiestoPlugin): Promise<string> {
  const cuerpo = i.body as { contenido?: unknown } | null;
  if (cuerpo && typeof cuerpo.contenido === "string") return cuerpo.contenido;
  if (!manifiesto.url) {
    throw new HttpError(400, "El manifiesto no trae contenido ni `url`: no se puede verificar el hash del plugin");
  }
  const servicio = p.services?.["descargar"] as ((url: string) => Promise<string>) | undefined;
  if (servicio) return await servicio(manifiesto.url);
  const res = await fetch(manifiesto.url);
  if (!res.ok) throw new HttpError(400, `No se pudo descargar el plugin (${res.status})`);
  return await res.text();
}

/** La auditoría de la carga (si el consumidor la ofrece): nunca rompe la carga. */
export async function audita(p: ServerPlugin, accion: string, actor: string | null, detalle: Record<string, unknown>): Promise<void> {
  const svc = p.services?.["auditoria"] as ProveedorAuditoria | undefined;
  if (!svc) return;
  try {
    await svc.registrar({ accion, actor, detalle });
  } catch (e) {
    console.warn("[plugins] la auditoría de la carga falló:", e instanceof Error ? e.message : String(e));
  }
}
