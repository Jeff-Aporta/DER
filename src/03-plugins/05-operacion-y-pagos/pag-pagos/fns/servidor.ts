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
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { controladorDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/controladores.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { adaptadoresDe } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/proveedores.ts";
import { intentoPorRef } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/operaciones.ts";
import { appDe } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/reglas.ts";
import type { ContextoPagos, EventoPago, EventoVista, IntentoPago, PagosConfig, PagosServicios } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
import { CABECERA_APP_PAGOS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";

/** El contexto del plugin: lo que la lógica necesita para trabajar (las tablas, la config y el aviso). */
export function contextoPagos(p: ServerPlugin): ContextoPagos {
  const cfg = (p.cfg ?? {}) as PagosConfig;
  const servicios = (p.services ?? {}) as PagosServicios;
  return {
    intentos: controladorDe(ctrl(p, "intentos")),
    eventos: controladorDe(ctrl(p, "eventos")),
    cfg,
    adaptadores: adaptadoresDe(cfg),
    avisar: servicios.alCambiarEstado ?? null,
  };
}

/** La petición tal y como la ve el webhook del proveedor (el cuerpo tal cual y la URL de la ruta). */
export function requestPara(i: ExtraRouteInput): Request {
  const cuerpo = typeof i.body === "string" ? i.body : JSON.stringify(i.body ?? {});
  return new Request(i.request.url, { method: "POST", headers: i.request.headers, body: cuerpo });
}

/** La app de la petición (la cabecera `x-app` o la claim `iapp`); null si no hay ninguna. */
export function appDePeticion(ctx: ServerCtx): string | null {
  return appDe(ctx.request?.headers.get(CABECERA_APP_PAGOS) ?? "", (ctx.session?.claims ?? {})["iapp"]);
}

/** La app de la petición: sin app no hay pagos (es un error de validación). */
export function appObligatoria(ctx: ServerCtx): string {
  const iapp = appDePeticion(ctx);
  if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
  return iapp;
}

/** El evento del historial como lo ve el cliente (sin los datos internos). */
export function eventoVista(e: EventoPago): EventoVista {
  return { id: e.id, clase: e.clase, estadoAnterior: e.estadoAnterior, estado: e.estado, fhcre: e.fhcre };
}

/** El intento que se verifica (por su id o por su referencia); si no existe, 404. */
export async function intentoObligatorio(ctx: ContextoPagos, ipago: string | null, referencia: string | null): Promise<IntentoPago> {
  const intento = await intentoPorRef(ctx, ipago, referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  return intento;
}

/** El nombre del proveedor de la ruta (en minusculas: el que pide el webhook). */
export function proveedorDeRuta(proveedor: string | undefined): string {
  return (proveedor ?? "").trim().toLowerCase();
}

/** La siembra del plugin: crea sus tablas y les suma las columnas nuevas (idem). */
export async function siembraPagos(p: ServerPlugin): Promise<void> {
  for (const c of p.list) {
    await c.seed();
    await c.syncSchema();
  }
}
