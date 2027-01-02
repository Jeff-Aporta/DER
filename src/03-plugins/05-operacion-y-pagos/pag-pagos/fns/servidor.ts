/**
 * fns/servidor.ts (plugin `pagos`) — el CABLEADO que la lógica necesita: el CONTEXTO del plugin (las dos tablas con
 * filas planas, la configuración, los adaptadores del proveedor y el aviso del consumidor) y la fábrica con los verbos
 * tipados.
 *
 * Vive en `fns/` (y no en `server.ts`) porque es LÓGICA de construcción: la lógica del plugin no sabe de SQL ni de
 * controllers; habla con el `ContextoPagos` que aquí se arma.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { controladorDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { adaptadoresDe } from "./proveedores.ts";
import type { ContextoPagos, PagosConfig, PagosServicios } from "../schemas.ts";

/** El contexto del plugin: lo que la lógica necesita para trabajar (las tablas, la config y el aviso). */
export function contextoPagos(p: ServerPlugin): ContextoPagos {
  const cfg = (p.cfg ?? {}) as PagosConfig;
  const servicios = (p.services ?? {}) as PagosServicios;
  return {
    intentos: controladorDe(ctrl(p, "intentos")),
    eventos: controladorDe(ctrl(p, "eventos")),
    pasarelas: controladorDe(ctrl(p, "pasarelas")),
    cuentas: controladorDe(ctrl(p, "cuentas")),
    repartos: controladorDe(ctrl(p, "repartos")),
    valores: controladorDe(ctrl(p, "valores")),
    cfg,
    adaptadores: adaptadoresDe(cfg),
    avisar: servicios.alCambiarEstado ?? null,
  };
}

/** El contexto ya armado del plugin (lo que necesitan las funciones que solo tienen el plugin, como los ganchos del CRUD). */
export function contextoDe(p: ServerPlugin): ContextoPagos {
  return (p["contexto"] ?? contextoPagos(p)) as ContextoPagos;
}

/** La petición tal y como la ve el webhook del proveedor (el cuerpo tal cual y la URL de la ruta). */
export function requestPara(i: ExtraRouteInput): Request {
  const cuerpo = typeof i.body === "string" ? i.body : JSON.stringify(i.body ?? {});
  return new Request(i.request.url, { method: "POST", headers: i.request.headers, body: cuerpo });
}
