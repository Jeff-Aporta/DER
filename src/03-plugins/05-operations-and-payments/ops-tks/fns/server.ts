/**
 * fns/server.ts (plugin `tks`) — el CABLEADO del tablero que la lógica necesita: la fuente de datos (los controllers
 * con filas planas), el contexto de la petición (usuario y empresa) y las llaves primarias de un tiquete.
 *
 * Vive en `fns/` (y no en `server.ts`) porque es LÓGICA de construcción: la lógica del tablero no sabe de SQL ni de
 * controllers; habla con la `FuenteTks` que aquí se arma.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { findController } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { existsTable } from "@Jeff-Aporta/DER/src/02-controllers/server/migrations.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, row, idNew, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { EventTk, FlujoRow, SourceTks, Tk, TipoTkRow, TksServices } from "../schemas.ts";

/** La fuente de datos de la lógica: el server la arma con sus controllers (la lógica no sabe de SQL). */
export function sourceTks(p: ServerPlugin): SourceTks {
  const tks = ctrl(p, "tks");
  const tipos = ctrl(p, "tipos");
  const flujos = ctrl(p, "flujos");
  const events = ctrl(p, "eventos");
  const services = (p.services ?? {}) as TksServices;
  const page = (query: { pageSize?: number }): Record<string, unknown> => {
    const limit = tks.entity.maxPageSize;
    return { pageSize: Math.min(Number(query.pageSize ?? limit), limit) };
  };
  return {
    ahora: () => ahora(),
    consultarTks: async (query) => {
      const rs = await tks.query({ ...query, ...page(query) } as never);
      return rs.map((r) => row(r) as Tk);
    },
    leerTque: async (llave) => {
      const p2 = await tks.get(tks.pojo(llave), { include: {} } as never);
      return p2 ? (row(p2) as Tk) : null;
    },
    crearTque: async (data) => row(await tks.post(tks.pojo(data))) as Tk,
    actualizarTque: async (llave, changes) => {
      const previa = await porPk<Record<string, unknown>>(p, "tks", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...changes, ...llave };
      await tks.put(tks.pojo(final));
      return final as Tk;
    },
    consultarTipos: async (query) => {
      const rs = await tipos.query({ ...query, ...page(query) } as never);
      return rs.map((r) => row(r) as TipoTkRow);
    },
    leerTipo: async (llave) => {
      const p2 = await tipos.get(tipos.pojo(llave), { include: {} } as never);
      return p2 ? (row(p2) as TipoTkRow) : null;
    },
    guardarTipo: async (llave, data) => {
      const previa = await porPk<Record<string, unknown>>(p, "tipos", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...data, ...llave };
      if (previa) await tipos.put(tipos.pojo(final));
      else await tipos.post(tipos.pojo(final));
      return final as TipoTkRow;
    },
    consultarFlujos: async (query) => {
      const rs = await flujos.query({ ...query, ...page(query) } as never);
      return rs.map((r) => row(r) as FlujoRow);
    },
    leerFlujo: async (llave) => {
      const p2 = await flujos.get(flujos.pojo(llave), { include: {} } as never);
      return p2 ? (row(p2) as FlujoRow) : null;
    },
    guardarFlujo: async (llave, data) => {
      const previa = await porPk<Record<string, unknown>>(p, "flujos", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...data, ...llave };
      if (previa) await flujos.put(flujos.pojo(final));
      else await flujos.post(flujos.pojo(final));
      return final as FlujoRow;
    },
    consultarEventos: async (query) => {
      const rs = await events.query({ ...query, ...page(query) } as never);
      return rs.map((r) => row(r) as EventTk);
    },
    crearEvento: async (ev) => {
      // si la tabla del historial todavía no existe (migración en curso), no hay nada que anotar
      if (!(await existsTable(events.db.kysely, events.table))) return { id: "", fhcre: "", clase: ev.clase, estadoAnterior: ev.estadoAnterior ?? null, estado: ev.estado ?? null, datos: ev.datos ?? null, adjuntos: ev.adjuntos ?? null, iempresa: ev.iempresa ?? "", itk: ev.itk, iusuario: ev.iusuario ?? null, texto: ev.texto ?? null };
      const creado = await events.post(events.pojo({ id: idNew(), iempresa: ev.iempresa, itk: ev.itk, clase: ev.clase, estadoAnterior: ev.estadoAnterior ?? null, estado: ev.estado ?? null, iusuario: ev.iusuario ?? null, texto: ev.texto ?? null, datos: ev.datos ?? null, adjuntos: ev.adjuntos ?? null, fhcre: ahora() }));
      const event = row(creado) as EventTk;
      const t = await porPk<Tk>(p, "tks", { id: ev.itk });
      if (t) await services.alEvento?.(event, t);
      return event;
    },
    catalogoExiste: () => existsTable(tipos.db.kysely, tipos.table),
    registrarError: async (report) => {
      const c = findController("errores");
      if (!c || c.db !== tks.db) return null;
      const rowError = await c.post(c.pojo({ titulo: report.titulo, descripcion: report.descripcion, severidad: "alta", estado: "pendiente", ruta: report.ruta, contexto: report.contexto, avance: [] }));
      return Number(row(rowError)["ierror"]);
    },
  };
}
/** @deprecated Renombrado a `sourceTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fuenteTks = sourceTks;


/** Sesión de la petición: el servicio contexto del consumidor; si no está, la sesión y la cabecera X-Empresa. */
export async function contextTks(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string | null }> {
  const f = (p.services ?? {}) as TksServices;
  if (f.contexto) {
    const c = await f.contexto(i.request, ctx.session);
    return { iusuario: String(c.iusuario ?? ""), iempresa: c.iempresa ? String(c.iempresa) : null };
  }
  const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
  const iempresa = (i.request.headers.get("x-empresa") ?? String(claims.iempresa ?? "")).trim().slice(0, 40) || null;
  const iusuario = String(ctx.session?.id ?? "").trim().slice(0, 120);
  return { iusuario, iempresa };
}
/** @deprecated Renombrado a `contextTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoTks = contextTks;


/** La empresa desde el ctx (los hooks del CRUD no tienen la petición del router: usan el ctx). */
export function companyOfTks(ctx: ServerCtx): string | null {
  const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
  const cab = ctx.request?.headers.get("x-empresa") ?? "";
  return (cab || String(claims.iempresa ?? "")).trim().slice(0, 40) || null;
}
/** @deprecated Renombrado a `companyOfTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const empresaDeTks = companyOfTks;


/** Las llaves primarias de un tiquete, como objeto plano. */
export function ticketKeys(ctrl_: ServerController<any>, tk: Tk): Record<string, unknown> {
  const self = tk as Record<string, unknown>;
  return Object.fromEntries(ctrl_.entity.meta.pks.map((k) => [k, self[k]]));
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ticketKeys` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const keysOfTks = ticketKeys
/** @deprecated Renombrado a `keysOfTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clavesDeTks = keysOfTks;
;
