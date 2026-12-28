/**
 * fns/contexto.ts (plugin `historial`) — el PUENTE con el server: guarda una acción (con la escritura que la causó, en la
 * misma transacción) y lee una página con el alcance de quien pregunta. El `server.ts` sólo cablea.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Ambito, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, idNuevo, ipReal, servicioDe, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AccionHistorial, AlcanceHistorial, FiltrosHistorial, HistorialConfig, PaginaHistorial } from "../schemas.ts";
import { ZAccionHistorial, ZFiltrosHistorial, ZHistorialConfig } from "../schemas.ts";
import { cambioDe, camposVetados, filaPublica, registroLimpio, whereDeHistorial } from "./logica.ts";

/** El nombre de la entidad del plugin. */
const ENTIDAD = "historial";

/** La configuración validada del plugin. */
function configDe(p: ServerPlugin): HistorialConfig { return validado<HistorialConfig>(ZHistorialConfig as never, p.cfg ?? {}); }

/**
 * Guarda una acción y devuelve su id. Con el `ctx` de la escritura entra en su misma transacción (si se deshace, no queda
 * historial de algo que no pasó) y toma de la petición la IP y, si no se dicen, la app y la empresa.
 */
export async function registraAccion(p: ServerPlugin, entrada: AccionHistorial, ctx?: Partial<ServerCtx>): Promise<string> {
  const leida = ZAccionHistorial.safeParse(entrada);
  if (!leida.success) throw new ValidationError(leida.error.issues[0]?.message ?? "Acción inválida");
  const a = leida.data;
  const vetados = camposVetados(configDe(p), a.entidad);
  const cambio = cambioDe(a.antes, a.despues, vetados);
  const ambito = ctx?.state?.["ambito"] as Ambito | undefined;
  const c = ctrl(p, ENTIDAD);
  const ihistorial = idNuevo();
  const fila = {
    ihistorial,
    fecha: new Date(),
    accion: a.accion,
    iusuario: a.actor?.id ?? null,
    actor_nombre: a.actor?.nombre ?? null,
    actor_apodo: a.actor?.apodo ?? null,
    actor_telefono: a.actor?.telefono ?? null,
    iapp: a.app ?? ambito?.app ?? null,
    iempresa: a.empresa ?? ambito?.empresa ?? null,
    entidad: a.entidad ?? null,
    entidad_id: a.entidadId ?? null,
    ip: ipReal(p, ctx?.request),
    ...cambio,
    detalle: a.detalle ? registroLimpio(a.detalle, vetados) : null,
  };
  await c.post(c.pojo(fila), ctx?.exec ? { exec: ctx.exec, ...(ctx.inTransaction === undefined ? {} : { inTransaction: ctx.inTransaction }) } : {});
  return ihistorial;
}

/** Una página del historial. Pide una fila de más para saber si hay otra página, sin contar la tabla. */
export async function leeHistorial(p: ServerPlugin, f: FiltrosHistorial, alcance: AlcanceHistorial, app: string | null): Promise<PaginaHistorial> {
  if (alcance.empresas?.length === 0) return { filas: [], siguiente: null };
  const filas = await ctrl(p, ENTIDAD).select({ where: whereDeHistorial(f, alcance, app), orderBy: ["-ihistorial"], limit: f.limite + 1 });
  const pagina = filas.slice(0, f.limite).map((x) => filaPublica(x as unknown as Record<string, unknown>));
  return { filas: pagina, siguiente: filas.length > f.limite ? pagina.at(-1)?.id ?? null : null };
}

/** Lo que puede ver esta petición: lo que diga la app (`services.alcance`) y, encima, la empresa del ámbito si la hay. */
async function alcanceDe(p: ServerPlugin, sesion: SessionInfo, ambito: Ambito): Promise<AlcanceHistorial> {
  const dice = servicioDe<(s: SessionInfo, a: Ambito) => AlcanceHistorial | Promise<AlcanceHistorial>>(p, "alcance");
  const { empresas } = dice ? await dice(sesion, ambito) : { empresas: null };
  if (ambito.empresa === null) return { empresas };
  return { empresas: empresas === null || empresas.includes(ambito.empresa) ? [ambito.empresa] : [] };
}

/** `GET historial`: filtros por la query. Sin sesión no se lee aunque el router no tenga puertas. */
export async function rutaHistorial(this: ServerPlugin, { query }: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaHistorial> {
  if (!ctx.session) throw new HttpError(401, "Necesitas iniciar sesión");
  const leidos = ZFiltrosHistorial.safeParse(Object.fromEntries([...query].filter(([, v]) => v !== "")));
  if (!leidos.success) throw new ValidationError(leidos.error.issues[0]?.message ?? "Filtro inválido");
  const ambito = (ctx.state["ambito"] as Ambito | undefined) ?? { app: null, empresa: null };
  return await leeHistorial(this, leidos.data, await alcanceDe(this, ctx.session, ambito), ambito.app);
}
