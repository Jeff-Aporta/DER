/**
 * Plugin de tiquetes (server): el comportamiento de EL tiquete transversal de DER.
 *
 * - El CRUD lo da el core; el plugin pone los valores por defecto que el front no debe inventar: `id`, `fhcre`,
 *   `iusuario` (la sesion), `iempresa` (si el consumidor la da), `estado` (la primera columna del tablero), `tipo`,
 *   `prioridad` y `bfinalizado` (la regla de cierre). El alta es idempotente por `iexterno` (el bot puede repetirla).
 * - La regla de cierre: los estados que el consumidor declara como de cierre (`cfg.estadosCierran`) marcan
 *   `bfinalizado`; si no hay ninguno, el usuario puede marcarlo a mano.
 * - La maquina de estados es CONFIGURABLE (`cfg.transiciones`; por defecto la de fabrica).
 * - El catalogo de tipos es DECLARATIVO por empresa (`cfg.tipos` y `PUT tks/catalogo/{tipo}`): que tipos existen, que
 *   estados usan, cuales cierran y que campos propios lleva `datos`. Un tipo nuevo no toca codigo.
 * - Aislamiento: si la sesion trae `iempresa`, las consultas y las filas se limitan a esa empresa.
 * - El historial (alta, asignacion, adopcion, estado, comentario, cambios y baja) queda en `ops_tks_eventos`.
 * - La baja es logica: `DELETE` archiva (`bactivo` false) y nunca borra la fila.
 *
 * ```ts
 * const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"] } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { mcp } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/mcp.ts";
import { HttpError, NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { QuerySpec } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { findController } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ComputedSql, ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { PerfilAsignado } from "@Jeff-Aporta/DER/src/03-plugins/common/schemas.ts";
import { coincideAsignado } from "@Jeff-Aporta/DER/src/03-plugins/common/social.ts";
import { ahora, ctrl, fila, filas, guardar, idNuevo, porPk, sinIndefinidos, validado } from "@Jeff-Aporta/DER/src/03-plugins/common/tablas.ts";
import { existeTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { clasificarReporte } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/clasificacion.ts";
import { tksPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { type AsignarInput, CATALOGO_TK_POR_DEFECTO, type CampoTk, type ChatTks, type Clasificacion, type ClasificarInput, type ComentarInput, type ContextoTks, type DetalleTk, ESTADOS_CIERRE_TK, ESTADOS_TK, type EstadoChatInput, type EstadoInput, type EventoTk, type ListaFiltros, type PaginaTks, type TksConfig, type TksServicios, type Tk, type TkCambio, type TkInput, TRANSICIONES_TK, type TipoCampoTk, type TipoTkFila, type TipoTkInput, type VerbosTks, ZAsignar, ZClasificar, ZComentar, ZEstado, ZEstadoChat, ZTkCambio, ZTkInput, ZTipoCatalogoTk, ZTksConfig } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";

/** Espacio donde viven los mensajes de un tk (el que el plugin de mensajes usa por convencion). */
export const ESPACIO_TKS = "tks";
/** Empresa global (sin empresa): en el catalogo de tipos, la fila global. */
const EMPRESA_GLOBAL = "*";

/** Configuración por defecto si el consumidor no declaró otra. */
const CFG_DEFECTO: TksConfig = { estados: [...ESTADOS_TK], estadosCierran: [...ESTADOS_CIERRE_TK], transiciones: {}, permitirFinalizadoManual: true, tipoPorDefecto: "GENERAL", prioridadPorDefecto: "MEDIA", tipos: [], registrarEnErrores: true };

/** Plugin dueño de cada controller, para los hooks (de ahí sale la configuración). */
const plugins = new WeakMap<object, ServerPlugin>();

/** Métrica: cuántos mensajes tiene el tk (cuenta los del espacio `tks` con su id como referencia). */
const SQL_MENSAJES = (tabla: string): ComputedSql => `(select count(*) from ${tabla} m where m.tdespacio = 'tks' and m.iref = {id})`;

/** Métrica: la calificación promedio del tk (nulo si nadie lo ha calificado). */
const SQL_CALIFICACION = (tabla: string): ComputedSql => `(select avg(c.valor) from ${tabla} c where c.tdespacio = 'tks' and c.iref = {id})`;

/** Configuracion efectiva del plugin (la del consumidor o la de fabrica). */
function cfgDe(p: ServerPlugin): TksConfig {
  const cfg = (plugins.get(p) ?? { cfg: undefined }) as unknown as { cfg?: TksConfig };
  return { ...CFG_DEFECTO, ...(cfg.cfg ?? {}) };
}

/** Los servicios opcionales del consumidor. */
const servicios = (p: ServerPlugin): TksServicios => (p.services ?? {}) as TksServicios;

/** Texto normalizado del tipo: MAYUSCULAS, sin espacios y con _ (asi "Mi Tipo" y "mi_tipo" son el mismo). */
function normalizaTipo(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}

/** El estado normalizado a MAYUSCULAS (el tablero compara sin distinguir mayusculas). */
function normalizaEstado(v: string): string {
  return v.trim().toUpperCase().slice(0, 40);
}

/** Fecha ISO valida (o null); una fecha invalida es 400 de validacion. */
function fechaISO(v: string | null | undefined, campo: string): string | null {
  if (v === null || v === undefined || v === "") return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new ValidationError("«" + campo + "» no es una fecha valida");
  return new Date(t).toISOString();
}

/** Titulo corto a partir de un texto libre (para el clasificador). */
function tituloDe(texto: string): string {
  const primera = texto.trim().split(/\r?\n/)[0]?.trim() ?? "";
  return (primera || "Reporte del cliente").slice(0, 200);
}

/** Perfil de la sesión (usuario, roles y grupos) para evaluar las asignaciones. */
function perfilDe(ctx: ServerCtx): PerfilAsignado {
  const claims = (ctx.session?.claims ?? {}) as { roles?: unknown; grupos?: unknown };
  const roles = Array.isArray(claims.roles) ? claims.roles.map(String) : ctx.session?.role ? [String(ctx.session.role)] : [];
  const grupos = Array.isArray(claims.grupos) ? claims.grupos.map(String) : [];
  return { usuario: String(ctx.session?.id ?? ""), roles, grupos };
}

/** ¿La sesión ve este tk? El creador siempre; los demás, si están asignados por usuario, rol o grupo (`*` = todos). */
function visible(tk: Tk, perfil: PerfilAsignado): boolean {
  if (tk.iusuario && tk.iusuario === perfil.usuario) return true;
  if (tk.iusuarioAsignado && tk.iusuarioAsignado === perfil.usuario) return true;
  return coincideAsignado(tk.jasignados, perfil);
}

/** La regla de cierre: un estado de cierre marca `bfinalizado`; sin estado de cierre, manda lo que ponga el usuario. */
function reglaFinalizado(cfg: TksConfig, tk: Tk): void {
  const estados = cfg.estadosCierran ?? [];
  if (estados.length) {
    const actual = normalizaEstado(String(tk.estado ?? ""));
    tk.bfinalizado = estados.some((e) => normalizaEstado(String(e)) === actual);
  } else if (!cfg.permitirFinalizadoManual) tk.bfinalizado = false;
}

/** Las llaves primarias de un tk, como objeto plano. */
function clavesDe(ctrl_: ServerController<any>, tk: Tk): Record<string, unknown> {
  const self = tk as unknown as Record<string, unknown>;
  return Object.fromEntries(ctrl_.entity.meta.pks.map((k) => [k, self[k]]));
}

/** Sesion de la peticion: el servicio contexto del consumidor; si no esta, la sesion y la cabecera X-Empresa. */
async function contextoHttp(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string | null }> {
  const f = servicios(p).contexto;
  if (f) {
    const c: ContextoTks = await f(i.request, ctx.session);
    return { iusuario: String(c.iusuario ?? ""), iempresa: c.iempresa ? String(c.iempresa) : null };
  }
  const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
  const iempresa = (i.request.headers.get("x-empresa") ?? String(claims.iempresa ?? "")).trim().slice(0, 40) || null;
  const iusuario = String(ctx.session?.id ?? "").trim().slice(0, 120);
  return { iusuario, iempresa };
}

/** La empresa desde el ctx (los hooks del CRUD no tienen la peticion del router: usan el ctx). */
function empresaDeCtx(ctx: ServerCtx): string | null {
  const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
  const cab = ctx.request?.headers.get("x-empresa") ?? "";
  return (cab || String(claims.iempresa ?? "")).trim().slice(0, 40) || null;
}

/** Valida el tk contra el tipo del catalogo: el estado que admite y los campos que exige. */
async function validarContraTipo(p: ServerPlugin, iempresa: string | null, tk: Tk): Promise<void> {
  const cfg = cfgDe(p);
  const tipo = normalizaTipo(tk.tipo ?? cfg.tipoPorDefecto ?? "GENERAL");
  // si la tabla del catalogo todavia no existe (migracion en curso), no hay nada que validar
  const tipos = ctrl(p, "tipos");
  if (!(await existeTabla(tipos.db.kysely, tipos.table))) return;
  const def = await tipoDe(p, iempresa, tipo, cfg);
  const estado = normalizaEstado(tk.estado ?? cfg.estados?.[0] ?? "POR_HACER");
  if (!estadosDe(def, cfg).includes(estado)) throw new ValidationError("El tipo \"" + tipo + "\" no admite el estado \"" + estado + "\"");
  validarDatos(def?.campos ?? null, tk.datos ?? {});
}

/** Los estados que admite un tipo (los suyos o, si no declaro, los de fabrica). */
function estadosDe(t: TipoTkFila | null, cfg: TksConfig): string[] {
  if (t && Array.isArray(t.estados) && t.estados.length) return t.estados.map(normalizaEstado);
  return (cfg.estados ?? [...ESTADOS_TK]).map(normalizaEstado);
}

/** Los estados que cierran un tipo (los suyos o los de fabrica). */
function cierranDe(t: TipoTkFila | null, cfg: TksConfig): string[] {
  if (t && Array.isArray(t.cierran) && t.cierran.length) return t.cierran.map(normalizaEstado);
  return (cfg.estadosCierran ?? [...ESTADOS_CIERRE_TK]).map(normalizaEstado);
}

/** Catalogo vivo de la empresa: lo declarado en la base + los tipos de fabrica que no haya sobrescrito. */
async function catalogoDe(p: ServerPlugin, iempresa: string | null): Promise<TipoTkFila[]> {
  const empresa = iempresa ?? EMPRESA_GLOBAL;
  const propias = await filas<TipoTkFila>(p, "tipos", { where: { iempresa: empresa }, pageSize: 200 });
  const porTipo = new Map(propias.map((t) => [t.tipo, t]));
  const fabrica: TipoTkFila[] = CATALOGO_TK_POR_DEFECTO.filter((b) => !porTipo.has(b.tipo)).map((b) => ({ iempresa: empresa, tipo: b.tipo, nombre: b.nombre, descripcion: b.descripcion, estados: b.estados, cierran: b.cierran, campos: b.campos, bactivo: true, fhcre: ahora(), fhact: null }));
  return [...propias, ...fabrica].filter((t) => t.bactivo !== false).sort((a, b) => a.tipo.localeCompare(b.tipo));
}

/** El tipo de la empresa o 400 de validacion si no existe. */
async function tipoDe(p: ServerPlugin, iempresa: string | null, tipo: string, cfg: TksConfig): Promise<TipoTkFila | null> {
  if (normalizaTipo(tipo) === normalizaTipo(cfg.tipoPorDefecto ?? "GENERAL")) return null;
  const t = (await catalogoDe(p, iempresa)).find((x) => x.tipo === tipo);
  if (!t) throw new ValidationError("La empresa no tiene el tipo de tiquete «" + tipo + "»");
  return t;
}

/** Un valor encaja con el tipo declarado del campo. */
function cumpleTipo(tipo: TipoCampoTk, v: unknown): boolean {
  switch (tipo) {
    case "texto":
      return typeof v === "string";
    case "numero":
      return typeof v === "number" && Number.isFinite(v);
    case "booleano":
      return typeof v === "boolean";
    case "fecha":
    case "fechaHora":
      return typeof v === "string" && !Number.isNaN(Date.parse(v));
    case "lista":
      return Array.isArray(v);
    case "json":
      return typeof v === "object" && v !== null;
    default:
      return false;
  }
}

/** Valida datos contra los campos del tipo: los requeridos existen y cada valor respeta el tipo (y sus opciones). */
function validarDatos(campos: CampoTk[] | null, datos: unknown): Record<string, unknown> {
  const d = datos ?? {};
  if (typeof d !== "object" || d === null || Array.isArray(d)) throw new ValidationError("datos debe ser un objeto JSON");
  const props = d as Record<string, unknown>;
  for (const campo of campos ?? []) {
    const v = props[campo.clave];
    if (campo.requerido && (v === undefined || v === null || v === "")) throw new ValidationError("Falta «" + campo.clave + "» (" + campo.etiqueta + ")");
    if (v === undefined || v === null) continue;
    if (!cumpleTipo(campo.tipo, v)) throw new ValidationError("«" + campo.clave + "» debe ser " + campo.tipo);
    const opciones = campo.opciones ?? [];
    if (opciones.length && campo.tipo === "texto" && !opciones.includes(String(v))) throw new ValidationError("«" + campo.clave + "» solo admite: " + opciones.join(", "));
    if (opciones.length && campo.tipo === "lista" && !(v as unknown[]).every((x) => opciones.includes(String(x)))) throw new ValidationError("«" + campo.clave + "» solo admite: " + opciones.join(", "));
  }
  return props;
}

/** Un evento del historial (tambien los comentarios) y el aviso al consumidor. */
async function anotar(p: ServerPlugin, ev: { iempresa: string | null; itk: string; clase: string; estadoAnterior?: string | null | undefined; estado?: string | null | undefined; iusuario?: string | null | undefined; texto?: string | null | undefined; datos?: unknown }): Promise<EventoTk> {
  const c = ctrl(p, "eventos");
  // si la tabla del historial todavia no existe (migracion en curso), no hay nada que anotar
  if (!(await existeTabla(c.db.kysely, c.table))) return { ...ev } as unknown as EventoTk;
  const creado = await c.post(c.pojo({ id: idNuevo(), iempresa: ev.iempresa, itk: ev.itk, clase: ev.clase, estadoAnterior: ev.estadoAnterior ?? null, estado: ev.estado ?? null, iusuario: ev.iusuario ?? null, texto: ev.texto ?? null, datos: ev.datos ?? null, fhcre: ahora() }));
  const evento = fila(creado) as EventoTk;
  const t = await porPk<Tk>(p, "tks", { id: ev.itk });
  if (t) await servicios(p).alEvento?.(evento, t);
  return evento;
}

/** El tk de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
async function leer(p: ServerPlugin, iempresa: string | null, id: string): Promise<Tk> {
  const t = await porPk<Tk>(p, "tks", { id });
  if (!t) throw new NotFoundError("Ese tiquete no existe");
  if (iempresa && t.iempresa && t.iempresa !== iempresa) throw new NotFoundError("Ese tiquete no existe");
  return t;
}

/** Crea un tk: valida el tipo y los datos, pone defaults y deja el alta (y la asignacion) en el historial. */
async function crearTk(p: ServerPlugin, iempresa: string | null, iusuario: string, input: TkInput): Promise<Tk> {
  const cfg = cfgDe(p);
  const d = validado<TkInput>(ZTkInput, input);
  const tipo = d.tipo ? normalizaTipo(d.tipo) : normalizaTipo(cfg.tipoPorDefecto ?? "GENERAL");
  const def = await tipoDe(p, iempresa, tipo, cfg);
  const estado = normalizaEstado(d.estado ?? cfg.estados?.[0] ?? "POR_HACER");
  if (!estadosDe(def, cfg).includes(estado)) throw new ValidationError("El tipo «" + tipo + "» no admite el estado «" + estado + "»");
  const datos = validarDatos(def?.campos ?? null, d.datos ?? {});
  const fcha = fechaISO(d.fcha, "fcha") ?? ahora();
  const fchaFin = fechaISO(d.fchaFin, "fchaFin");
  if (fchaFin && Date.parse(fchaFin) < Date.parse(fcha)) throw new ValidationError("fchaFin no puede ser anterior a fcha");
  const prioridad = (d.prioridad ?? cfg.prioridadPorDefecto ?? "MEDIA").toUpperCase();
  const c = ctrl(p, "tks");
  const creado = await c.post(c.pojo({ iempresa, tipo, estado, titulo: d.titulo ?? null, contenido: d.contenido ?? null, jtodo: d.jtodo ?? null, datos, prioridad, fcha, fchaFin, bfinalizado: false, iusuario: iusuario || null, iusuarioAsignado: d.iusuarioAsignado ?? null, jasignados: d.jasignados ?? null, ichat: d.ichat ?? null, iexterno: d.iexterno ?? null, fhcre: ahora(), fhact: null, bactivo: true }));
  const t = fila(creado) as Tk;
  await anotar(p, { iempresa, itk: t.id, clase: "creado", estado: t.estado, iusuario, texto: "Alta del tiquete", datos: { tipo: t.tipo } });
  if (t.iusuarioAsignado) await anotar(p, { iempresa, itk: t.id, clase: "asignado", estadoAnterior: t.estado, estado: t.estado, iusuario, texto: "Asignado a " + t.iusuarioAsignado, datos: { iusuarioAsignado: t.iusuarioAsignado } });
  return t;
}

/** Pagina filtrada de tks de la empresa (el total es de lo que cumple los filtros). */
async function listarTks(p: ServerPlugin, iempresa: string | null, iusuario: string, filtros: ListaFiltros = {}): Promise<PaginaTks> {
  const page = Math.max(1, Math.floor(filtros.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(filtros.pageSize ?? 50)));
  const where: Record<string, unknown> = {};
  if (iempresa) where["iempresa"] = iempresa;
  if (!filtros.incluirArchivados) where["bactivo"] = true;
  if (filtros.estado) where["estado"] = normalizaEstado(filtros.estado);
  if (filtros.tipo) where["tipo"] = normalizaTipo(filtros.tipo);
  if (filtros.prioridad) where["prioridad"] = filtros.prioridad.toUpperCase();
  if (filtros.sinAsignar) where["iusuarioAsignado"] = null;
  else if (filtros.asignado) where["iusuarioAsignado"] = filtros.asignado === "mi" ? iusuario : filtros.asignado;
  const desde = fechaISO(filtros.desde, "desde");
  const hasta = fechaISO(filtros.hasta, "hasta");
  if (desde || hasta) where["fcha"] = { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) };
  const q = filtros.q?.trim();
  if (q) where["$or"] = [{ titulo: { contains: q } }, { contenido: { contains: q } }, { id: { contains: q } }];
  const c = ctrl(p, "tks");
  const todos = await c.query({ select: ["id"], where, pageSize: c.entity.maxPageSize } as never);
  const pagina = await c.query({ where, orderBy: ["-fhcre"], page, pageSize } as never);
  return { tks: pagina.map((x: unknown) => fila(x) as Tk), total: todos.length, page, pageSize };
}

/** El tk con su historial completo, en orden de llegada. */
async function detalleTk(p: ServerPlugin, iempresa: string | null, id: string): Promise<DetalleTk> {
  const t = await leer(p, iempresa, id);
  const eventos = await filas<EventoTk>(p, "eventos", { where: { itk: id }, orderBy: "id", pageSize: 1000 });
  return { tk: t, eventos };
}

/** Cambia los datos editables (el tipo no cambia y el estado va por su ruta). */
async function cambiarTk(p: ServerPlugin, iempresa: string | null, iusuario: string, id: string, cambio: TkCambio): Promise<Tk> {
  const cfg = cfgDe(p);
  const d = validado<TkCambio>(ZTkCambio, cambio);
  const t = await leer(p, iempresa, id);
  const def = await tipoDe(p, iempresa, t.tipo, cfg);
  const datos = d.datos === undefined ? undefined : validarDatos(def?.campos ?? null, d.datos);
  const fcha = d.fcha === undefined ? undefined : fechaISO(d.fcha, "fcha");
  const fchaFin = d.fchaFin === undefined ? undefined : fechaISO(d.fchaFin, "fchaFin");
  const nuevaFcha = fcha ?? t.fcha;
  const nuevaFin = fchaFin === undefined ? t.fchaFin : fchaFin;
  if (nuevaFin && nuevaFcha && Date.parse(nuevaFin) < Date.parse(nuevaFcha)) throw new ValidationError("fchaFin no puede ser anterior a fcha");
  const cambios = sinIndefinidos({ titulo: d.titulo, contenido: d.contenido, jtodo: d.jtodo, datos, fcha, fchaFin, prioridad: d.prioridad, iusuarioAsignado: d.iusuarioAsignado, jasignados: d.jasignados, fhact: ahora() });
  const guardado = await guardar<Tk>(p, "tks", { id: t.id }, cambios);
  await anotar(p, { iempresa, itk: t.id, clase: "actualizado", estado: t.estado, iusuario, texto: "Cambio de datos", datos: Object.keys(cambios) });
  return guardado;
}

/** Baja logica: archiva el tk (la fila y su historial se conservan). */
async function archivarTk(p: ServerPlugin, iempresa: string | null, iusuario: string, id: string): Promise<Tk> {
  const t = await leer(p, iempresa, id);
  const archivado = await guardar<Tk>(p, "tks", { id: t.id }, { bactivo: false, fhact: ahora() });
  await anotar(p, { iempresa, itk: t.id, clase: "archivado", estado: t.estado, iusuario, texto: "Baja logica del tiquete" });
  return archivado;
}

/** Los estados terminales no admiten asignacion ni adopcion. */
function exigirAbierto(t: Tk, cfg: TksConfig): void {
  if (cierranDe(null, cfg).includes(normalizaEstado(String(t.estado ?? "")))) throw new HttpError(409, "El tiquete esta cerrado o cancelado");
}

/** Asigna el tk a un usuario (si estaba en la primera columna, pasa a ASIGNADO). */
async function asignarTk(p: ServerPlugin, iempresa: string | null, iusuario: string, id: string, input: AsignarInput): Promise<Tk> {
  const cfg = cfgDe(p);
  const d = validado<AsignarInput>(ZAsignar, input);
  const t = await leer(p, iempresa, id);
  exigirAbierto(t, cfg);
  const inicial = normalizaEstado(cfg.estados?.[0] ?? "POR_HACER");
  const estado = normalizaEstado(String(t.estado ?? "")) === inicial ? "ASIGNADO" : t.estado;
  const guardado = await guardar<Tk>(p, "tks", { id: t.id }, { iusuarioAsignado: d.iusuarioAsignado, estado, fhact: ahora() });
  await anotar(p, { iempresa, itk: t.id, clase: "asignado", estadoAnterior: t.estado, estado, iusuario, texto: d.nota ?? "Asignado a " + d.iusuarioAsignado, datos: { iusuarioAsignado: d.iusuarioAsignado } });
  return guardado;
}

/** El usuario de la sesion toma el tk (si no tiene responsable o ya es suyo). */
async function adoptarTk(p: ServerPlugin, iempresa: string | null, iusuario: string, id: string): Promise<Tk> {
  const cfg = cfgDe(p);
  const t = await leer(p, iempresa, id);
  exigirAbierto(t, cfg);
  if (t.iusuarioAsignado && t.iusuarioAsignado !== iusuario) throw new HttpError(409, "Ese tiquete ya lo tiene " + t.iusuarioAsignado);
  const inicial = normalizaEstado(cfg.estados?.[0] ?? "POR_HACER");
  const estado = normalizaEstado(String(t.estado ?? "")) === inicial ? "ASIGNADO" : t.estado;
  const guardado = await guardar<Tk>(p, "tks", { id: t.id }, { iusuarioAsignado: iusuario, estado, fhact: ahora() });
  await anotar(p, { iempresa, itk: t.id, clase: "adoptado", estadoAnterior: t.estado, estado, iusuario, texto: "Tomado por " + iusuario });
  return guardado;
}

/** Mueve el tk por la maquina de estados; el comentario (si viene) queda en el historial. */
async function cambiarEstadoTk(p: ServerPlugin, iempresa: string | null, iusuario: string, id: string, input: EstadoInput, ichat?: string | null): Promise<Tk> {
  const cfg = cfgDe(p);
  const d = validado<EstadoInput>(ZEstado, input);
  const t = await leer(p, iempresa, id);
  if (ichat && t.ichat !== ichat) throw new NotFoundError("Ese tiquete no pertenece a la conversacion");
  const estado = normalizaEstado(d.estado);
  if (normalizaEstado(String(t.estado ?? "")) === estado) return t;
  const def = await tipoDe(p, iempresa, t.tipo, cfg);
  if (!estadosDe(def, cfg).includes(estado)) throw new ValidationError("El estado «" + estado + "» no pertenece al tipo «" + t.tipo + "»");
  const maquina = Object.keys(cfg.transiciones ?? {}).length ? (cfg.transiciones ?? {}) : TRANSICIONES_TK;
  const permitidos = (maquina[normalizaEstado(String(t.estado ?? ""))] ?? []).map(normalizaEstado);
  if (permitidos.length && !permitidos.includes(estado)) throw new ValidationError("No se puede pasar de «" + t.estado + "» a «" + estado + "»");
  const guardado = await guardar<Tk>(p, "tks", { id: t.id }, { estado, fhact: ahora() });
  const cierra = cierranDe(def, cfg).includes(estado);
  await anotar(p, { iempresa, itk: t.id, clase: "estado", estadoAnterior: t.estado, estado, iusuario, texto: d.comentario ?? (cierra ? "Cierre del tiquete" : "Cambio de estado"), datos: { cierra } });
  return guardado;
}

/** Agrega un comentario al historial. */
async function comentarTk(p: ServerPlugin, iempresa: string | null, iusuario: string, id: string, input: ComentarInput): Promise<EventoTk> {
  const d = validado<ComentarInput>(ZComentar, input);
  const t = await leer(p, iempresa, id);
  return await anotar(p, { iempresa, itk: t.id, clase: "comentario", estado: t.estado, iusuario, texto: d.texto });
}

/** Define o cambia un tipo del catalogo de la empresa (declarativo, sin codigo). */
async function definirTipoTk(p: ServerPlugin, iempresa: string | null, tipo: string, input: TipoTkInput): Promise<TipoTkFila> {
  const cfg = cfgDe(p);
  const d = validado<TipoTkInput>(ZTipoCatalogoTk, input);
  const clave = normalizaTipo(tipo);
  const empresa = iempresa ?? EMPRESA_GLOBAL;
  const previo = await porPk<TipoTkFila>(p, "tipos", { iempresa: empresa, tipo: clave });
  const estados = d.estados ?? previo?.estados ?? (cfg.estados ?? [...ESTADOS_TK]);
  const cierran = d.cierran ?? previo?.cierran ?? (cfg.estadosCierran ?? [...ESTADOS_CIERRE_TK]).filter((e) => estados.includes(e));
  const fuera = cierran.filter((e) => !estados.includes(e));
  if (fuera.length) throw new ValidationError("Los estados de cierre no pertenecen al tipo: " + fuera.join(", "));
  const campos = d.campos ?? previo?.campos ?? [];
  return await guardar<TipoTkFila>(p, "tipos", { iempresa: empresa, tipo: clave }, { nombre: d.nombre, descripcion: d.descripcion ?? previo?.descripcion ?? null, estados, cierran, campos, bactivo: d.bactivo ?? previo?.bactivo ?? true, fhcre: previo?.fhcre ?? ahora(), fhact: previo ? ahora() : null });
}

/** Tks de una conversacion (lo que el bot consulta), el mas reciente primero. */
async function tksDeChat(p: ServerPlugin, iempresa: string | null, ichat: string): Promise<Tk[]> {
  const where: Record<string, unknown> = { ichat, bactivo: true };
  if (iempresa) where["iempresa"] = iempresa;
  return await filas<Tk>(p, "tks", { where, orderBy: ["-fhcre"], pageSize: 200 });
}

/** Un reporte del sistema entra a la cola del plugin errores si esta instalado en la misma base. */
async function registrarEnErrores(p: ServerPlugin, iempresa: string | null, _iusuario: string, texto: string, d: ClasificarInput, clasificacion: Clasificacion): Promise<number | null> {
  if (cfgDe(p).registrarEnErrores === false) return null;
  const c = findController("errores");
  if (!c || c.db !== ctrl(p, "tks").db) return null;
  const filaError = await c.post(c.pojo({ titulo: tituloDe(d.titulo ?? texto).slice(0, 200), descripcion: texto.slice(0, 20000), severidad: "alta", estado: "pendiente", ruta: d.contexto?.ruta ?? null, contexto: { origen: "tks", iempresa, ichat: d.ichat ?? null, clasificacion: { motivo: clasificacion.motivo, senales: clasificacion.senales } }, avance: [] }));
  return Number(fila(filaError)["ierror"]);
}

/** Clasifica un reporte y crea lo que corresponda: un tk o un reporte en la cola de errores. */
async function clasificarTk(p: ServerPlugin, iempresa: string | null, iusuario: string, input: ClasificarInput): Promise<Clasificacion> {
  const d = validado<ClasificarInput>(ZClasificar, input);
  const veredicto = clasificarReporte(d.texto, d.contexto ?? {});
  const salida: Clasificacion = { ...veredicto, tk: null, ierror: null };
  if (d.crear === false) return salida;
  if (veredicto.destino === "error") {
    salida.ierror = await registrarEnErrores(p, iempresa, iusuario, d.texto, d, salida);
    return salida;
  }
  salida.tk = await crearTk(p, iempresa, iusuario, { tipo: d.tipo ?? "solicitud", titulo: d.titulo ?? tituloDe(d.texto), contenido: d.texto, datos: { reporte: d.texto, clasificacion: { motivo: veredicto.motivo, senales: veredicto.senales } }, ichat: d.ichat ?? null });
  return salida;
}

/** Filtros de la lista a partir de la query HTTP. */
function filtrosDeQuery(i: ExtraRouteInput): ListaFiltros {
  const texto = (k: string): string | undefined => i.query.get(k) ?? undefined;
  const numero = (k: string): number | undefined => {
    const n = Number(i.query.get(k));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const bandera = (k: string): boolean => i.query.get(k) === "true" || i.query.get(k) === "1";
  return { estado: texto("estado"), tipo: texto("tipo"), prioridad: texto("prioridad"), asignado: texto("asignado"), sinAsignar: bandera("sinAsignar"), desde: texto("desde"), hasta: texto("hasta"), q: texto("q"), incluirArchivados: bandera("incluirArchivados"), page: numero("page"), pageSize: numero("pageSize") };
}

/** JSON del server de tiquetes: `tksPlugin` + handlers + verbos + seed. */
export const tksServer: ServerPluginDef = Obj.insert(tksPlugin, {
  mcp,
  cfg: ZTksConfig,
  entities: {
    tks: {
      indexes: [{ columns: ["estado", "fhcre"], name: "ix_ops_tks_estado" }, { columns: ["iempresa", "estado", "fhcre"], name: "ix_ops_tks_empresa_estado" }, { columns: ["iempresa", "iusuarioAsignado"], name: "ix_ops_tks_asignado" }, { columns: ["iempresa", "tipo"], name: "ix_ops_tks_tipo" }, { columns: ["iexterno"], name: "ix_ops_tks_externo" }],
      hooks: {
        /** Alta: fecha, autor de la sesion, columna inicial, tipo, prioridad y regla de cierre. */
        async prePost(this: ServerController<any>, tk: Tk, ctx: ServerCtx) {
          const p = (this.config.plugin ?? this) as unknown as ServerPlugin;
          const cfg = cfgDe(p);
          if (!tk.fhcre) tk.fhcre = new Date().toISOString();
          if (!tk.iusuario && ctx.session?.id) tk.iusuario = String(ctx.session.id);
          if (!tk.estado) tk.estado = normalizaEstado(cfg.estados?.[0] ?? "POR_HACER");
          if (!tk.tipo) tk.tipo = normalizaTipo(cfg.tipoPorDefecto ?? "GENERAL");
          if (!tk.prioridad) tk.prioridad = (cfg.prioridadPorDefecto ?? "MEDIA").toUpperCase();
          if (tk.bactivo === null || tk.bactivo === undefined) tk.bactivo = true;
          reglaFinalizado(cfg, tk);
          // el tipo manda: su catalogo dice que estados admite y que campos exige
          await validarContraTipo(p, empresaDeCtx(ctx), tk);
          return null;
        },
        /** Cambio: la regla de cierre mira el estado vigente (el de la fila si el cambio no lo trae). */
        async prePut(this: ServerController<any>, tk: Tk, ctx: ServerCtx) {
          const cfg = cfgDe(this as unknown as ServerPlugin);
          if (!(cfg.estadosCierran ?? []).length) {
            if (!cfg.permitirFinalizadoManual) tk.bfinalizado = false;
            return null;
          }
          if (tk.estado === undefined || tk.estado === null) {
            const actual = await this.get(this.pojo(clavesDe(this, tk)), { ...ctx, include: {} }) as Tk | null;
            if (!actual) return null;
            tk.estado = actual.estado;
          }
          reglaFinalizado(cfg, tk);
          return null;
        },
      },
      actions: {
        /** El alta es idempotente por `iexterno` (el bot puede repetirla) y deja la anotacion del alta. */
        async post(this: ServerController<any>, tk: Tk, ctx: ServerCtx, next: (arg?: Tk) => Promise<Tk>) {
          const p = (this.config.plugin ?? this) as unknown as ServerPlugin;
          const externo = tk.iexterno;
          if (externo) {
            const previos = (await this.query({ where: { iexterno: externo }, pageSize: 1 } as never, { ...ctx, include: {} })) as unknown[];
            const previo = previos[0];
            if (previo) return previo as Tk;
          }
          const creado = await next(tk);
          const iempresa = empresaDeCtx(ctx);
          const iusuario = String(ctx.session?.id ?? "").trim();
          await anotar(p, { iempresa, itk: creado.id, clase: "creado", estado: creado.estado, iusuario, texto: "Alta del tiquete", datos: { tipo: creado.tipo } });
          if (creado.iusuarioAsignado) await anotar(p, { iempresa, itk: creado.id, clase: "asignado", estadoAnterior: creado.estado, estado: creado.estado, iusuario, texto: "Asignado a " + creado.iusuarioAsignado, datos: { iusuarioAsignado: creado.iusuarioAsignado } });
          return creado;
        },
        /** La baja es lógica: el tk se archiva (`bactivo` false) y la fila se conserva. */
        async delete(this: ServerController<any>, tk: Tk, ctx: ServerCtx) {
          const claves = clavesDe(this, tk);
          const actual = await this.get(this.pojo(claves), { ...ctx, include: {} }) as Tk | null;
          if (!actual) return null;
          return await this.put(this.pojo({ ...claves, bactivo: false }), ctx) as Tk | null;
        },
        /** Igual en el borrado en plural: se archivan, no se borran. */
        async deleteList(this: ServerController<any>, tks: Tk[], ctx: ServerCtx) {
          const out: Tk[] = [];
          for (const tk of tks) {
            const claves = clavesDe(this, tk);
            const actual = await this.get(this.pojo(claves), { ...ctx, include: {} }) as Tk | null;
            if (!actual) continue;
            const archivado = await this.put(this.pojo({ ...claves, bactivo: false }), ctx) as Tk | null;
            if (archivado) out.push(archivado);
          }
          return out;
        },
        /** El listado del CRUD se limita a la empresa de la sesion (si la hay). */
        async query(this: ServerController<any>, spec: QuerySpec<Tk>, ctx: ServerCtx, next: (arg?: QuerySpec<Tk>) => Promise<Tk[]>) {
          const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
          const iempresa = String(claims.iempresa ?? "").trim();
          const where = { ...((spec?.where ?? {}) as Record<string, unknown>) };
          if (iempresa && where["iempresa"] === undefined) where["iempresa"] = iempresa;
          return await next({ ...spec, where });
        },
      },
    },
    eventos: { indexes: [{ columns: ["itk", "id"], name: "ix_ops_tks_eventos_tk" }] },
  },
  irregularPaths: {
    mis: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaTks> {
        const c = await contextoHttp(this, i, ctx);
        const filtros = filtrosDeQuery(i);
        const pagina = Math.max(1, Number(i.query.get("page") ?? 1) || 1);
        const tamano = Math.min(200, Math.max(1, Number(i.query.get("pageSize") ?? 50) || 50));
        const control = this.controllers["tks"]!;
        const where: Record<string, unknown> = { bactivo: true };
        if (c.iempresa) where["iempresa"] = c.iempresa;
        if (filtros.estado) where["estado"] = normalizaEstado(filtros.estado);
        if (filtros.tipo) where["tipo"] = normalizaTipo(filtros.tipo);
        const filas = await control.query({ where, orderBy: "-fhcre", pageSize: control.entity.maxPageSize } as never);
        const perfil = perfilDe(ctx);
        const visibles = filas.map((x: unknown) => fila(x) as Tk).filter((t) => visible(t, perfil));
        return { tks: visibles.slice((pagina - 1) * tamano, pagina * tamano), total: visibles.length, page: pagina, pageSize: tamano };
      },
    },
    catalogo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<TipoTkFila[]> {
        const c = await contextoHttp(this, i, ctx);
        return await catalogoDe(this, c.iempresa);
      },
    },
    tipo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<TipoTkFila> {
        const c = await contextoHttp(this, i, ctx);
        return await definirTipoTk(this, c.iempresa, i.params["tipo"] ?? "", i.body as TipoTkInput);
      },
    },
    historial: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleTk> {
        const c = await contextoHttp(this, i, ctx);
        return await detalleTk(this, c.iempresa, i.params["id"] ?? "");
      },
    },
    asignacion: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextoHttp(this, i, ctx);
        return await asignarTk(this, c.iempresa, c.iusuario, i.params["id"] ?? "", i.body as AsignarInput);
      },
    },
    adopcion: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextoHttp(this, i, ctx);
        return await adoptarTk(this, c.iempresa, c.iusuario, i.params["id"] ?? "");
      },
    },
    estado: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextoHttp(this, i, ctx);
        const chat = (i.body as { ichat?: string | null } | null)?.ichat ?? null;
        return await cambiarEstadoTk(this, c.iempresa, c.iusuario, i.params["id"] ?? "", i.body as EstadoInput, chat);
      },
    },
    comentario: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ evento: EventoTk }> {
        const c = await contextoHttp(this, i, ctx);
        return { evento: await comentarTk(this, c.iempresa, c.iusuario, i.params["id"] ?? "", i.body as ComentarInput) };
      },
    },
    chat: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ChatTks> {
        const c = await contextoHttp(this, i, ctx);
        const ichat = i.query.get("ichat") ?? "";
        if (!ichat) throw new ValidationError("Falta ichat");
        return { ichat, tks: await tksDeChat(this, c.iempresa, ichat) };
      },
    },
    clasificar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Clasificacion> {
        const c = await contextoHttp(this, i, ctx);
        return await clasificarTk(this, c.iempresa, c.iusuario, i.body as ClasificarInput);
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    for (const c of this.list) plugins.set(c, this);
    const v: VerbosTks = {
      crearTk: (iempresa, iusuario, input) => crearTk(this, iempresa, iusuario, input),
      listarTks: (iempresa, filtros) => listarTks(this, iempresa, "", filtros),
      detalleTk: (iempresa, id) => detalleTk(this, iempresa, id),
      cambiarTk: (iempresa, id, cambio) => cambiarTk(this, iempresa, "", id, cambio),
      archivarTk: (iempresa, id) => archivarTk(this, iempresa, "", id),
      asignarTk: (iempresa, id, input) => asignarTk(this, iempresa, "", id, input),
      adoptarTk: (iempresa, iusuario, id) => adoptarTk(this, iempresa, iusuario, id),
      cambiarEstadoTk: (iempresa, iusuario, id, input) => cambiarEstadoTk(this, iempresa, iusuario, id, input),
      comentarTk: (iempresa, iusuario, id, input) => comentarTk(this, iempresa, iusuario, id, input),
      catalogoTk: (iempresa) => catalogoDe(this, iempresa),
      definirTipoTk: (iempresa, tipo, input) => definirTipoTk(this, iempresa, tipo, input),
      tksDeChat: (iempresa, ichat) => tksDeChat(this, iempresa, ichat),
      estadoDesdeChat: (iempresa, iusuario, input) => estadoDesdeChat(this, iempresa, iusuario, input),
      clasificarTk: (iempresa, iusuario, input) => clasificarTk(this, iempresa, iusuario, input),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas) y siembra los tipos declarados en cfg.tipos. */
  async seed(this: ServerPlugin) {
    const ctrl = this.controllers["tks"]!;
    const computed: Record<string, ComputedSql> = { ...(ctrl.config.computed ?? {}) };
    const mensajes = findController("mensajes");
    if (mensajes && mensajes.db === ctrl.db) computed["qtotalmensajes"] = SQL_MENSAJES(mensajes.entity.table);
    const calificaciones = findController("calificaciones");
    if (calificaciones && calificaciones.db === ctrl.db) computed["qcalificacion"] = SQL_CALIFICACION(calificaciones.entity.table);
    ctrl.config.computed = computed;
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
    for (const t of cfgDe(this).tipos ?? []) await definirTipoTk(this, t.iempresa, t.tipo, { nombre: t.nombre, descripcion: t.descripcion, estados: t.estados, cierran: t.cierran, campos: t.campos, bactivo: t.bactivo });
  },
}) as ServerPluginDef;

/** Cambio de estado pedido desde la conversacion: el tk tiene que ser de ese ichat. */
async function estadoDesdeChat(p: ServerPlugin, iempresa: string | null, iusuario: string, input: EstadoChatInput): Promise<Tk> {
  const d = validado<EstadoChatInput>(ZEstadoChat, input);
  const t = await leer(p, iempresa, d.id);
  if (t.ichat !== d.ichat) throw new NotFoundError("Ese tiquete no pertenece a la conversacion");
  return await cambiarEstadoTk(p, iempresa, iusuario, t.id, { estado: d.estado, comentario: d.comentario ?? null });
}

/** createServer(tksServer, runtime) con los verbos tipados (services: contexto, alEvento). */
export function crearTks(runtime: ServerPluginRuntime): ServerPlugin & VerbosTks {
  return createServer(tksServer, runtime) as ServerPlugin & VerbosTks;
}
