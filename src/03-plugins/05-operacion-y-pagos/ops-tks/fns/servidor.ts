/**
 * fns/servidor.ts (plugin `tks`) — el CABLEADO del tablero que la lógica necesita: la fuente de datos (los controllers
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
import { existeTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, fila, idNuevo, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { clavesDeControladores, registroDeControladores } from "./controladores.ts";
import { configDe } from "./normas.ts";
import type { ContextoAcciones, EventoTk, FilaTablero, FlujoFila, FuenteTks, Tk, TipoTkFila, TksServicios } from "../schemas.ts";

/** La fuente de datos de la lógica: el server la arma con sus controllers (la lógica no sabe de SQL). */
export function fuenteTks(p: ServerPlugin): FuenteTks {
  const tks = ctrl(p, "tks");
  const tipos = ctrl(p, "tipos");
  const flujos = ctrl(p, "flujos");
  const tableros = ctrl(p, "tableros");
  const eventos = ctrl(p, "eventos");
  const servicios = (p.services ?? {}) as TksServicios;
  const pagina = (consulta: { pageSize?: number }): Record<string, unknown> => {
    const limite = tks.entity.maxPageSize;
    return { pageSize: Math.min(Number(consulta.pageSize ?? limite), limite) };
  };
  return {
    ahora: () => ahora(),
    consultarTks: async (consulta) => {
      const rs = await tks.query({ ...consulta, ...pagina(consulta) } as never);
      return rs.map((r) => fila(r) as Tk);
    },
    leerTque: async (llave) => {
      const p2 = await tks.get(tks.pojo(llave), { include: {} } as never);
      return p2 ? (fila(p2) as Tk) : null;
    },
    crearTque: async (datos) => fila(await tks.post(tks.pojo(datos))) as Tk,
    actualizarTque: async (llave, cambios) => {
      const previa = await porPk<Record<string, unknown>>(p, "tks", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...cambios, ...llave };
      // cada escritura sube la revision: es lo que permite saber si otro movio el tiquete (el conflicto, 409).
      final["nrevision"] = Number(final["nrevision"] ?? 0) + 1;
      await tks.put(tks.pojo(final));
      return final as Tk;
    },
    actualizarTqueSi: async (llave, cambios, esperado) => {
      const previa = await porPk<Record<string, unknown>>(p, "tks", llave);
      if (!previa) return null;
      const final: Record<string, unknown> = { ...previa, ...cambios, ...llave };
      // la revision que se escribe es la que pide el que llama (o, si no la pide, la siguiente a la que habia).
      final["nrevision"] = cambios["nrevision"] === undefined ? Number(previa["nrevision"] ?? 0) + 1 : Number(cambios["nrevision"]);
      // la comparacion y la escritura son atomicas: si otro ya movio la fila, no se escribe (devuelve null).
      const guardado = await tks.updateOneWhere(tks.pojo(final), esperado);
      return guardado ? (fila(guardado) as Tk) : null;
    },
    consultarTipos: async (consulta) => {
      const rs = await tipos.query({ ...consulta, ...pagina(consulta) } as never);
      return rs.map((r) => fila(r) as TipoTkFila);
    },
    leerTipo: async (llave) => {
      const p2 = await tipos.get(tipos.pojo(llave), { include: {} } as never);
      return p2 ? (fila(p2) as TipoTkFila) : null;
    },
    guardarTipo: async (llave, datos) => {
      const previa = await porPk<Record<string, unknown>>(p, "tipos", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...datos, ...llave };
      if (previa) await tipos.put(tipos.pojo(final));
      else await tipos.post(tipos.pojo(final));
      return final as TipoTkFila;
    },
    consultarFlujos: async (consulta) => {
      const rs = await flujos.query({ ...consulta, ...pagina(consulta) } as never);
      return rs.map((r) => fila(r) as FlujoFila);
    },
    leerFlujo: async (llave) => {
      const p2 = await flujos.get(flujos.pojo(llave), { include: {} } as never);
      return p2 ? (fila(p2) as FlujoFila) : null;
    },
    guardarFlujo: async (llave, datos) => {
      const previa = await porPk<Record<string, unknown>>(p, "flujos", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...datos, ...llave };
      if (previa) await flujos.put(flujos.pojo(final));
      else await flujos.post(flujos.pojo(final));
      return final as FlujoFila;
    },
    consultarTableros: async (consulta) => {
      const rs = await tableros.query({ ...consulta, ...pagina(consulta) } as never);
      return rs.map((r) => fila(r) as FilaTablero);
    },
    leerTablero: async (llave) => {
      const p2 = await tableros.get(tableros.pojo(llave), { include: {} } as never);
      return p2 ? (fila(p2) as FilaTablero) : null;
    },
    guardarTablero: async (llave, datos) => {
      const previa = await porPk<Record<string, unknown>>(p, "tableros", llave);
      const final: Record<string, unknown> = { ...(previa ?? {}), ...datos, ...llave };
      if (previa) await tableros.put(tableros.pojo(final));
      else await tableros.post(tableros.pojo(final));
      return final as FilaTablero;
    },
    consultarEventos: async (consulta) => {
      const rs = await eventos.query({ ...consulta, ...pagina(consulta) } as never);
      return rs.map((r) => fila(r) as EventoTk);
    },
    crearEvento: async (ev) => {
      // si la tabla del historial todavía no existe (migración en curso), no hay nada que anotar
      if (!(await existeTabla(eventos.db.kysely, eventos.table))) return { id: "", fhcre: "", clase: ev.clase, estadoAnterior: ev.estadoAnterior ?? null, estado: ev.estado ?? null, datos: ev.datos ?? null, adjuntos: ev.adjuntos ?? null, iempresa: ev.iempresa ?? "", itk: ev.itk, iusuario: ev.iusuario ?? null, texto: ev.texto ?? null };
      const creado = await eventos.post(eventos.pojo({ id: idNuevo(), iempresa: ev.iempresa, itk: ev.itk, clase: ev.clase, estadoAnterior: ev.estadoAnterior ?? null, estado: ev.estado ?? null, iusuario: ev.iusuario ?? null, texto: ev.texto ?? null, datos: ev.datos ?? null, adjuntos: ev.adjuntos ?? null, fhcre: ahora() }));
      const evento = fila(creado) as EventoTk;
      const t = await porPk<Tk>(p, "tks", { id: ev.itk });
      if (t) await servicios.alEvento?.(evento, t);
      return evento;
    },
    catalogoExiste: () => existeTabla(tipos.db.kysely, tipos.table),
    registrarError: async (reporte) => {
      const c = findController("errores");
      if (!c || c.db !== tks.db) return null;
      const filaError = await c.post(c.pojo({ titulo: reporte.titulo, descripcion: reporte.descripcion, severidad: "alta", estado: "pendiente", ruta: reporte.ruta, contexto: reporte.contexto, avance: [] }));
      return Number(fila(filaError)["ierror"]);
    },
  };
}

/** Sesión de la petición: el servicio contexto del consumidor; si no está, la sesión y la cabecera X-Empresa. */
export async function contextoTks(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string | null }> {
  const f = (p.services ?? {}) as TksServicios;
  if (f.contexto) {
    const c = await f.contexto(i.request, ctx.session);
    return { iusuario: String(c.iusuario ?? ""), iempresa: c.iempresa ? String(c.iempresa) : null };
  }
  const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
  const iempresa = (i.request.headers.get("x-empresa") ?? String(claims.iempresa ?? "")).trim().slice(0, 40) || null;
  const iusuario = String(ctx.session?.id ?? "").trim().slice(0, 120);
  return { iusuario, iempresa };
}

/** La empresa desde el ctx (los hooks del CRUD no tienen la petición del router: usan el ctx). */
export function empresaDeTks(ctx: ServerCtx): string | null {
  const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
  const cab = ctx.request?.headers.get("x-empresa") ?? "";
  return (cab || String(claims.iempresa ?? "")).trim().slice(0, 40) || null;
}

/** Las llaves primarias de un tiquete, como objeto plano. */
export function clavesDeTks(ctrl_: ServerController<any>, tk: Tk): Record<string, unknown> {
  const self = tk as Record<string, unknown>;
  return Object.fromEntries(ctrl_.entity.meta.pks.map((k) => [k, self[k]]));
}

/** El contexto de las transiciones: el registro de controllers (las de DER y las de la app) y el gancho de condiciones. */
export function opcionesDe(p: ServerPlugin): ContextoAcciones {
  const servicios = (p.services ?? {}) as TksServicios;
  return { registro: registroDeControladores(servicios.controladores), ...(servicios.condiciones ? { condiciones: servicios.condiciones } : {}) };
}

/** Los controllers que el flujo puede usar: las de DER, las que registra la app y las que declara la configuracion. */
export function conocidosDe(p: ServerPlugin): string[] {
  const servicios = (p.services ?? {}) as TksServicios;
  const cfg = configDe(p.cfg);
  return [...new Set([...clavesDeControladores(servicios.controladores), ...(cfg.controladores ?? [])])];
}
