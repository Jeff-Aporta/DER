/**
 * fns/hooks.ts (plugin `tks`) — la LÓGICA de los hooks y de las acciones del CRUD de tiquetes: los valores por defecto del
 * alta (fecha, autor, columna, tipo y prioridad), la regla de cierre, el alta idempotente por `iexterno`, el archivado (la
 * baja es lógica: la fila se conserva) y el aislamiento por empresa en el listado.
 *
 * El `server.ts` solo cablea: llama a estas funciones y nada más.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ServerCtx } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { QuerySpec } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ClaimsTks, Tk } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { CLASE_EVENTO_TK_ASIGNADO, CLASE_EVENTO_TK_CREADO, ESTADO_TK_POR_DEFECTO, PRIORIDAD_TK_POR_DEFECTO, TIPO_TK_POR_DEFECTO } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { completaPasoDeFlujo } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/flujos.ts";
import { configDe, normalizaEstado, normalizaTipo, reglaDeCierre } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/normas.ts";
import { clavesDeTks, empresaDeTks, fuenteTks } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/servidor.ts";
import { validarContraTipo } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/fns/tablero.ts";

/** El alta: fecha, autor de la sesion, columna inicial, tipo, prioridad y regla de cierre. */
export async function preparaAlta(ctrl: ServerController<any>, tk: Tk, ctx: ServerCtx): Promise<null> {
  const cfg = configDe(ctrl.config.plugin?.cfg);
  if (!tk.fhcre) tk.fhcre = new Date().toISOString();
  if (!tk.iusuario && ctx.session?.id) tk.iusuario = String(ctx.session.id);
  const plugin = ctrl.config.plugin;
  // si el tiquete tiene flujo, el flujo le da el paso inicial y su SLA
  if (tk.flujo && plugin) Object.assign(tk, await completaPasoDeFlujo(fuenteTks(plugin), empresaDeTks(ctx), tk));
  if (!tk.estado) tk.estado = normalizaEstado(cfg.estados?.[0] ?? ESTADO_TK_POR_DEFECTO);
  if (!tk.tipo) tk.tipo = normalizaTipo(cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFECTO);
  if (!tk.prioridad) tk.prioridad = (cfg.prioridadPorDefecto ?? PRIORIDAD_TK_POR_DEFECTO).toUpperCase();
  if (tk.bactivo === null || tk.bactivo === undefined) tk.bactivo = true;
  reglaDeCierre(cfg, tk);
  // el tipo manda: su catalogo dice que estados admite y que campos exige
  if (plugin) await validarContraTipo(fuenteTks(plugin), cfg, empresaDeTks(ctx), tk);
  return null;
}

/** El cambio: la regla de cierre mira el estado vigente (el de la fila si el cambio no lo trae). */
export async function preparaCambio(ctrl: ServerController<any>, tk: Tk, ctx: ServerCtx): Promise<null> {
  const cfg = configDe(ctrl.config.plugin?.cfg);
  if (!(cfg.estadosCierran ?? []).length) {
    if (!cfg.permitirFinalizadoManual) tk.bfinalizado = false;
    return null;
  }
  if (tk.estado === undefined || tk.estado === null) {
    const actual = await ctrl.get(ctrl.pojo(clavesDeTks(ctrl, tk)), { ...ctx, include: {} }) as Tk | null;
    if (!actual) return null;
    tk.estado = actual.estado;
  }
  reglaDeCierre(cfg, tk);
  return null;
}

/** El alta es idempotente por `iexterno` (el bot puede repetirla) y deja la anotacion del alta. */
export async function creaTique(ctrl: ServerController<any>, tk: Tk, ctx: ServerCtx, next: (arg?: Tk) => Promise<Tk>): Promise<Tk> {
  const externo = tk.iexterno;
  if (externo) {
    const previos = (await ctrl.query({ where: { iexterno: externo }, pageSize: 1 } as never, { ...ctx, include: {} })) as unknown[];
    const previo = previos[0];
    if (previo) return previo as Tk;
  }
  const creado = await next(tk);
  const iempresa = empresaDeTks(ctx);
  const iusuario = String(ctx.session?.id ?? "").trim();
  const plugin = ctrl.config.plugin;
  if (plugin) {
    const fuente = fuenteTks(plugin);
    await fuente.crearEvento({ iempresa, itk: creado.id, clase: CLASE_EVENTO_TK_CREADO, estado: creado.estado, iusuario, texto: "Alta del tiquete", datos: { tipo: creado.tipo } });
    if (creado.iusuarioAsignado) await fuente.crearEvento({ iempresa, itk: creado.id, clase: CLASE_EVENTO_TK_ASIGNADO, estadoAnterior: creado.estado, estado: creado.estado, iusuario, texto: "Asignado a " + creado.iusuarioAsignado, datos: { iusuarioAsignado: creado.iusuarioAsignado } });
  }
  return creado;
}

/** La baja es logica: el tk se archiva (`bactivo` false) y la fila se conserva. */
export async function archivaTique(ctrl: ServerController<any>, tk: Tk, ctx: ServerCtx): Promise<Tk | null> {
  const claves = clavesDeTks(ctrl, tk);
  const actual = await ctrl.get(ctrl.pojo(claves), { ...ctx, include: {} }) as Tk | null;
  if (!actual) return null;
  return ctrl.put(ctrl.pojo({ ...claves, bactivo: false }), ctx) as Promise<Tk | null>;
}

/** Igual en el borrado en plural: se archivan, no se borran. */
export async function archivaTiques(ctrl: ServerController<any>, tks: Tk[], ctx: ServerCtx): Promise<Tk[]> {
  const out: Tk[] = [];
  for (const tk of tks) {
    const claves = clavesDeTks(ctrl, tk);
    const actual = await ctrl.get(ctrl.pojo(claves), { ...ctx, include: {} }) as Tk | null;
    if (!actual) continue;
    const archivado = await ctrl.put(ctrl.pojo({ ...claves, bactivo: false }), ctx) as Tk | null;
    if (archivado) out.push(archivado);
  }
  return out;
}

/** El listado del CRUD se limita a la empresa de la sesion (si la hay). */
export function limitaPorEmpresa(_ctrl: ServerController<any>, spec: QuerySpec<Tk>, ctx: ServerCtx, next: (arg?: QuerySpec<Tk>) => Promise<Tk[]>): Promise<Tk[]> {
  const claims = (ctx.session?.claims ?? {}) as ClaimsTks;
  const iempresa = String(claims.iempresa ?? "").trim();
  const where = { ...((spec?.where ?? {}) as Record<string, unknown>) };
  if (iempresa && where["iempresa"] === undefined) where["iempresa"] = iempresa;
  return next({ ...spec, where });
}
