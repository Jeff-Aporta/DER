/**
 * fns/board.ts (plugin `tks`) — las OPERACIONES del tablero: crear, listar, ver, cambiar, archivar, asignar, adoptar,
 * cambiar de estado, comentar, catalogar, definir tipos, consultar una conversacion y clasificar un reporte.
 *
 * Aqui no hay SQL: la logica habla con la FUENTE que le pasa el server (`FuenteTks`: sus controllers con filas planas).
 * El server decide cuando existe la tabla del catalogo, cuando se avisa al consumidor y cuando el reporte entra en la
 * cola de errores: eso es cableado.
 *
 * - El ALTA es idempotente por `iexterno` (eso lo resuelve el server, en el hook del CRUD).
 * - La BAJA es logica: se archiva (`bactivo` false) y la fila nunca se borra.
 * - El ESTADO va por su propia ruta: la maquina de estados es CONFIGURABLE (`cfg.transiciones`).
 * - La CLASIFICACION decide (determinista) si el reporte es un tiquete o un error del sistema.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ProfileAssigned } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AssignInput, Classification, ClassifyInput, CommentInput, DetailTk, StateChatInput, StateInput, EventTk, SourceTks, ListFilters, PageTks, Tk, TkChange, TkInput, TransitionInput, TksConfig, TipoTkRow, TipoTkInput, ExpiredTk } from "../schemas.ts";
import { COMPANY_GLOBAL_TK, STATES_CLOSING_TK, STATES_TK, TRANSITIONS_TK, TIPO_TK_POR_DEFAULT } from "../schemas.ts";
import { classifyReport } from "./classification.ts";
import { esFinalOf, flujoOf, normalizeFlujo, normalizeStep, stepOf, stepInitialOf, stepsOf, siguientesOf, venceEnOf } from "./flows.ts";
import { allowedStates, closingStates, requireOpenTk, dateOfTk, normalizeState, normalizeTipo, reportTitle, validateTypeData, visibleEnBoard } from "./policy.ts";

/** El tiquete de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
async function readTicket(source: SourceTks, iempresa: string | null, id: string): Promise<Tk> {
  const t = await source.leerTque({ id });
  if (!t) throw new NotFoundError("Ese tiquete no existe");
  if (iempresa && t.iempresa && t.iempresa !== iempresa) throw new NotFoundError("Ese tiquete no existe");
  return t;
}

/** Catalogo vivo de la empresa: los tipos que hay en la base (los declara la app: `cfg.tipos` o `PUT tks/s/catalogo/{tipo}`). */
export async function catalogOfTipos(source: SourceTks, iempresa: string | null): Promise<TipoTkRow[]> {
  const company = iempresa ?? COMPANY_GLOBAL_TK;
  const propias = await source.consultarTipos({ where: { iempresa: company }, pageSize: 200 });
  return propias.filter((t) => t.bactivo !== false).sort((a, b) => a.tipo.localeCompare(b.tipo));
}
/** @deprecated Renombrado a `catalogOfTipos` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoDeTipos = catalogOfTipos;


/** El tipo de la empresa o 400 de validacion si no existe (el tipo por defecto no necesita estar en el catalogo). */
async function tipoOf(source: SourceTks, iempresa: string | null, tipo: string, cfg: TksConfig): Promise<TipoTkRow | null> {
  if (normalizeTipo(tipo) === normalizeTipo(cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFAULT)) return null;
  const t = (await catalogOfTipos(source, iempresa)).find((x) => x.tipo === tipo);
  if (!t) throw new ValidationError("La empresa no tiene el tipo de tiquete «" + tipo + "»");
  return t;
}

/** Valida el tiquete contra el tipo del catalogo: el estado que admite y los campos que exige. */
export async function validateAgainstType(source: SourceTks, cfg: TksConfig, iempresa: string | null, tk: Tk): Promise<void> {
  // si el tiquete tiene flujo, su maquina de estados la manda el flujo (no el catalogo de tipos)
  if (tk.flujo) return;
  const tipo = normalizeTipo(tk.tipo ?? cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFAULT);
  // si la tabla del catalogo todavia no existe (migracion en curso), no hay nada que validar
  if (!(await source.catalogoExiste())) return;
  const def = await tipoOf(source, iempresa, tipo, cfg);
  const state = normalizeState(tk.estado ?? cfg.estados?.[0] ?? "POR_HACER");
  if (!allowedStates(def, cfg).includes(state)) throw new ValidationError("El tipo \"" + tipo + "\" no admite el estado \"" + state + "\"");
  validateTypeData(def?.campos ?? null, tk.datos ?? {});
}

/** Crea un tiquete: valida el tipo y los datos, pone defaults y deja el alta (y la asignacion) en el historial. */
export async function createTicket(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, input: TkInput): Promise<Tk> {
  const tipo = input.tipo ? normalizeTipo(input.tipo) : normalizeTipo(cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFAULT);
  const def = await tipoOf(source, iempresa, tipo, cfg);
  const flujo = input.flujo ? normalizeFlujo(input.flujo) : null;
  let step: string | null = null;
  let fhsla: string | null = null;
  let assigned = input.iusuarioAsignado ?? null;
  if (flujo) {
    const definition = await flujoOf(source, iempresa, flujo);
    if (!definition) throw new ValidationError("La empresa no tiene el flujo «" + flujo + "»");
    const steps = stepsOf(definition);
    const initial = stepInitialOf(steps);
    if (!initial) throw new ValidationError("El flujo «" + flujo + "» no tiene pasos");
    const elegido = input.paso ? stepOf(definition, input.paso) : initial;
    if (!elegido) throw new ValidationError("El flujo «" + flujo + "» no tiene el paso «" + (input.paso ?? "") + "»");
    step = normalizeStep(elegido.clave);
    fhsla = venceEnOf(elegido, source.ahora());
    if (!assigned && elegido.asignacion) assigned = elegido.asignacion;
  }
  const state = step ? step : normalizeState(input.estado ?? cfg.estados?.[0] ?? "POR_HACER");
  if (!step && !allowedStates(def, cfg).includes(state)) throw new ValidationError("El tipo «" + tipo + "» no admite el estado «" + state + "»");
  const data = validateTypeData(def?.campos ?? null, input.datos ?? {});
  const fcha = dateOfTk(input.fcha, "fcha") ?? source.ahora();
  const fchaEnd = dateOfTk(input.fchaFin, "fchaFin");
  if (fchaEnd && Date.parse(fchaEnd) < Date.parse(fcha)) throw new ValidationError("fchaFin no puede ser anterior a fcha");
  const priority = (input.prioridad ?? cfg.prioridadPorDefecto ?? "MEDIA").toUpperCase();
  const t = await source.crearTque({ iempresa, tipo, estado: state, flujo, paso: step, fhsla, titulo: input.titulo ?? null, contenido: input.contenido ?? null, jtodo: input.jtodo ?? null, datos: data, prioridad: priority, fcha, fchaFin: fchaEnd, bfinalizado: false, iusuario: iusuario || null, iusuarioAsignado: assigned, jasignados: input.jasignados ?? null, ichat: input.ichat ?? null, iexterno: input.iexterno ?? null, fhcre: source.ahora(), fhact: null, bactivo: true });
  await source.crearEvento({ iempresa, itk: t.id, clase: "creado", estado: t.estado, iusuario, texto: "Alta del tiquete", datos: { tipo: t.tipo, flujo, paso: step } });
  if (t.iusuarioAsignado) await source.crearEvento({ iempresa, itk: t.id, clase: "asignado", estadoAnterior: t.estado, estado: t.estado, iusuario, texto: "Asignado a " + t.iusuarioAsignado, datos: { iusuarioAsignado: t.iusuarioAsignado } });
  return t;
}

/** Pagina filtrada de tiquetes de la empresa (el total es de lo que cumple los filtros). */
export async function listTickets(source: SourceTks, iempresa: string | null, iusuario: string, filters: ListFilters = {}): Promise<PageTks> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(filters.pageSize ?? 50)));
  const where: Record<string, unknown> = {};
  if (iempresa) where["iempresa"] = iempresa;
  if (!filters.incluirArchivados) where["bactivo"] = true;
  if (filters.estado) where["estado"] = normalizeState(filters.estado);
  if (filters.tipo) where["tipo"] = normalizeTipo(filters.tipo);
  if (filters.flujo) where["flujo"] = normalizeFlujo(filters.flujo);
  if (filters.paso) where["paso"] = normalizeStep(filters.paso);
  if (filters.prioridad) where["prioridad"] = filters.prioridad.toUpperCase();
  if (filters.sinAsignar) where["iusuarioAsignado"] = null;
  else if (filters.asignado) where["iusuarioAsignado"] = filters.asignado === "mi" ? iusuario : filters.asignado;
  if (filters.vencidos) where["fhsla"] = { lt: source.ahora() };
  const desde = dateOfTk(filters.desde, "desde");
  const hasta = dateOfTk(filters.hasta, "hasta");
  if (desde || hasta) where["fcha"] = { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) };
  const q = filters.q?.trim();
  if (q) where["$or"] = [{ titulo: { contains: q } }, { contenido: { contains: q } }, { id: { contains: q } }];
  const todos = await source.consultarTks({ select: ["id"], where });
  const pagina = await source.consultarTks({ where, orderBy: ["-fhcre"], page, pageSize });
  return { tks: pagina, total: todos.length, page, pageSize };
}

/** Los tiquetes que la sesion puede ver (creador, asignados por usuario, rol o grupo), paginados. */
export async function ticketsVisible(source: SourceTks, iempresa: string | null, profile: ProfileAssigned, filters: ListFilters): Promise<PageTks> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(filters.pageSize ?? 50)));
  const where: Record<string, unknown> = { bactivo: true };
  if (iempresa) where["iempresa"] = iempresa;
  if (filters.estado) where["estado"] = normalizeState(filters.estado);
  if (filters.tipo) where["tipo"] = normalizeTipo(filters.tipo);
  const rows = await source.consultarTks({ where, orderBy: "-fhcre" });
  const visible = rows.filter((t) => visibleEnBoard(t, profile));
  return { tks: visible.slice((page - 1) * pageSize, page * pageSize), total: visible.length, page, pageSize };
}
/** @deprecated Renombrado a `ticketsVisible` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tiquesVisibles = ticketsVisible;


/** El tiquete con su historial completo, en orden de llegada. */
export async function ticketDetail(source: SourceTks, iempresa: string | null, id: string): Promise<DetailTk> {
  const t = await readTicket(source, iempresa, id);
  const events = await source.consultarEventos({ where: { itk: id }, orderBy: "id", pageSize: 1000 });
  return { tk: t, eventos: events };
}

/** Cambia los datos editables (el tipo no cambia y el estado va por su ruta). */
export async function changeTicket(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string, change: TkChange): Promise<Tk> {
  const t = await readTicket(source, iempresa, id);
  const def = await tipoOf(source, iempresa, t.tipo, cfg);
  const data = change.datos === undefined ? undefined : validateTypeData(def?.campos ?? null, change.datos);
  const fcha = change.fcha === undefined ? undefined : dateOfTk(change.fcha, "fcha");
  const fchaEnd = change.fchaFin === undefined ? undefined : dateOfTk(change.fchaFin, "fchaFin");
  const nuevaFcha = fcha ?? t.fcha;
  const nuevaEnd = fchaEnd === undefined ? t.fchaFin : fchaEnd;
  if (nuevaEnd && nuevaFcha && Date.parse(nuevaEnd) < Date.parse(nuevaFcha)) throw new ValidationError("fchaFin no puede ser anterior a fcha");
  const changes: Partial<Tk> = { fhact: source.ahora() };
  if (change.titulo !== undefined) changes.titulo = change.titulo;
  if (change.contenido !== undefined) changes.contenido = change.contenido;
  if (change.jtodo !== undefined) changes.jtodo = change.jtodo;
  if (data !== undefined) changes.datos = data;
  if (fcha !== undefined) changes.fcha = fcha;
  if (fchaEnd !== undefined) changes.fchaFin = fchaEnd;
  if (change.prioridad !== undefined) changes.prioridad = change.prioridad;
  if (change.iusuarioAsignado !== undefined) changes.iusuarioAsignado = change.iusuarioAsignado;
  if (change.jasignados !== undefined) changes.jasignados = change.jasignados;
  const save = await source.actualizarTque({ id: t.id }, changes);
  await source.crearEvento({ iempresa, itk: t.id, clase: "actualizado", estado: t.estado, iusuario, texto: "Cambio de datos", datos: Object.keys(changes) });
  return save;
}
/** @deprecated Renombrado a `changeTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambiarTique = changeTicket;


/** Baja logica: archiva el tiquete (la fila y su historial se conservan). */
export async function archiveTicket(source: SourceTks, iempresa: string | null, iusuario: string, id: string): Promise<Tk> {
  const t = await readTicket(source, iempresa, id);
  const archivado = await source.actualizarTque({ id: t.id }, { bactivo: false, fhact: source.ahora() });
  await source.crearEvento({ iempresa, itk: t.id, clase: "archivado", estado: t.estado, iusuario, texto: "Baja logica del tiquete" });
  return archivado;
}
/** @deprecated Renombrado a `archiveTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const archivarTique = archiveTicket;


/** Asigna el tiquete a un usuario (si estaba en la primera columna, pasa a ASIGNADO). */
export async function assignTicket(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string, input: AssignInput): Promise<Tk> {
  const t = await readTicket(source, iempresa, id);
  requireOpenTk(t, cfg);
  const initial = normalizeState(cfg.estados?.[0] ?? "POR_HACER");
  const state = normalizeState(String(t.estado ?? "")) === initial ? "ASIGNADO" : t.estado;
  const save = await source.actualizarTque({ id: t.id }, { iusuarioAsignado: input.iusuarioAsignado, estado: state, fhact: source.ahora() });
  await source.crearEvento({ iempresa, itk: t.id, clase: "asignado", estadoAnterior: t.estado, estado: state, iusuario, texto: input.nota ?? "Asignado a " + input.iusuarioAsignado, datos: { iusuarioAsignado: input.iusuarioAsignado } });
  return save;
}
/** @deprecated Renombrado a `assignTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const asignarTique = assignTicket;


/** El usuario de la sesion toma el tiquete (si no tiene responsable o ya es suyo). */
export async function adoptTicket(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string): Promise<Tk> {
  const t = await readTicket(source, iempresa, id);
  requireOpenTk(t, cfg);
  if (t.iusuarioAsignado && t.iusuarioAsignado !== iusuario) throw new HttpError(409, "Ese tiquete ya lo tiene " + t.iusuarioAsignado);
  const initial = normalizeState(cfg.estados?.[0] ?? "POR_HACER");
  const state = normalizeState(String(t.estado ?? "")) === initial ? "ASIGNADO" : t.estado;
  const save = await source.actualizarTque({ id: t.id }, { iusuarioAsignado: iusuario, estado: state, fhact: source.ahora() });
  await source.crearEvento({ iempresa, itk: t.id, clase: "adoptado", estadoAnterior: t.estado, estado: state, iusuario, texto: "Tomado por " + iusuario });
  return save;
}
/** @deprecated Renombrado a `adoptTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adoptarTique = adoptTicket;


/** Mueve el tiquete por la maquina de estados; el comentario (si viene) queda en el historial. */
export async function changeStateTicket(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string, input: StateInput, ichat?: string | null): Promise<Tk> {
  const t = await readTicket(source, iempresa, id);
  if (ichat && t.ichat !== ichat) throw new NotFoundError("Ese tiquete no pertenece a la conversacion");
  const state = normalizeState(input.estado);
  if (normalizeState(String(t.estado ?? "")) === state) return t;
  if (t.flujo) return await applyStep(source, iempresa, iusuario, id, { paso: state, comentario: input.comentario ?? null });
  const def = await tipoOf(source, iempresa, t.tipo, cfg);
  if (!allowedStates(def, cfg).includes(state)) throw new ValidationError("El estado «" + state + "» no pertenece al tipo «" + t.tipo + "»");
  const maquina = Object.keys(cfg.transiciones ?? {}).length ? (cfg.transiciones ?? {}) : TRANSITIONS_TK;
  const permitidos = (maquina[normalizeState(String(t.estado ?? ""))] ?? []).map(normalizeState);
  if (permitidos.length && !permitidos.includes(state)) throw new ValidationError("No se puede pasar de «" + t.estado + "» a «" + state + "»");
  const save = await source.actualizarTque({ id: t.id }, { estado: state, fhact: source.ahora() });
  const cierra = closingStates(def, cfg).includes(state);
  await source.crearEvento({ iempresa, itk: t.id, clase: "estado", estadoAnterior: t.estado, estado: state, iusuario, texto: input.comentario ?? (cierra ? "Cierre del tiquete" : "Cambio de estado"), datos: { cierra } });
  return save;
}
/** @deprecated Renombrado a `changeStateTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambiarEstadoTique = changeStateTicket;


/** Transicion por el FLUJO: valida el paso destino contra los pasos del flujo, renueva el SLA y deja el evento (con la nota y los adjuntos). */
export async function applyStep(source: SourceTks, iempresa: string | null, iusuario: string, id: string, input: TransitionInput): Promise<Tk> {
  const t = await readTicket(source, iempresa, id);
  if (!t.flujo) throw new ValidationError("Ese tiquete no tiene flujo: su estado lo manda el tablero, no un flujo");
  const definition = await flujoOf(source, iempresa, t.flujo);
  if (!definition) throw new ValidationError("El tiquete pertenece a un flujo que ya no existe: «" + t.flujo + "»");
  const steps = stepsOf(definition);
  const actual = normalizeStep(t.paso ?? "");
  if (!actual) throw new ValidationError("El tiquete no tiene paso: no se puede transicionar");
  const target = normalizeStep(input.paso);
  if (actual === target) return t;
  const permitidos = siguientesOf(steps, actual);
  if (!permitidos.includes(target)) throw new ValidationError("No se puede pasar de «" + actual + "» a «" + target + "»");
  const step = stepOf(definition, target);
  if (!step) throw new ValidationError("El flujo «" + definition.flujo + "» no tiene el paso «" + target + "»");
  const ahora = source.ahora();
  const changes: Partial<Tk> = { paso: target, estado: target, fhsla: venceEnOf(step, ahora), fhact: ahora };
  if (step.asignacion) changes.iusuarioAsignado = step.asignacion;
  if (esFinalOf(steps, target)) changes.bfinalizado = true;
  const save = await source.actualizarTque({ id: t.id }, changes);
  await source.crearEvento({ iempresa, itk: t.id, clase: "estado", estadoAnterior: actual, estado: target, iusuario, texto: input.comentario ?? "Cambio de paso", datos: { flujo: definition.flujo, paso: target }, adjuntos: input.adjuntos ?? null });
  return save;
}
/** @deprecated Renombrado a `applyStep` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const aplicarPaso = applyStep;


/** Agrega un comentario al historial (con los adjuntos que lo acompanan). */
export async function commentTicket(source: SourceTks, iempresa: string | null, iusuario: string, id: string, input: CommentInput): Promise<EventTk> {
  const t = await readTicket(source, iempresa, id);
  return source.crearEvento({ iempresa, itk: t.id, clase: "comentario", estado: t.estado, iusuario, texto: input.texto, adjuntos: input.adjuntos ?? null });
}
/** @deprecated Renombrado a `commentTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const comentarTique = commentTicket;


/** Los tiquetes que han pasado el SLA de su paso (los que hay que mirar primero). */
export async function tksExpired(source: SourceTks, iempresa: string | null): Promise<ExpiredTk[]> {
  const where: Record<string, unknown> = { bactivo: true, bfinalizado: false, fhsla: { lt: source.ahora() } };
  if (iempresa) where["iempresa"] = iempresa;
  const rows = await source.consultarTks({ where, orderBy: ["fhsla"], pageSize: 200 });
  return rows.map((t) => ({ id: t.id, titulo: t.titulo, flujo: t.flujo, paso: t.paso, fhsla: String(t.fhsla ?? ""), iusuarioAsignado: t.iusuarioAsignado }));
}
/** @deprecated Renombrado a `tksExpired` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tksVencidos = tksExpired;


/** Define o cambia un tipo del catalogo de la empresa (declarativo, sin codigo). */
export async function defineTipo(source: SourceTks, cfg: TksConfig, iempresa: string | null, tipo: string, input: TipoTkInput): Promise<TipoTkRow> {
  const key = normalizeTipo(tipo);
  const company = iempresa ?? COMPANY_GLOBAL_TK;
  const previo = await source.leerTipo({ iempresa: company, tipo: key });
  const states = input.estados ?? previo?.estados ?? (cfg.estados ?? [...STATES_TK]);
  const cierran = input.cierran ?? previo?.cierran ?? (cfg.estadosCierran ?? [...STATES_CLOSING_TK]).filter((e) => states.includes(e));
  const fuera = cierran.filter((e) => !states.includes(e));
  if (fuera.length) throw new ValidationError("Los estados de cierre no pertenecen al tipo: " + fuera.join(", "));
  const fields = input.campos ?? previo?.campos ?? [];
  return source.guardarTipo({ iempresa: company, tipo: key }, { nombre: input.nombre, descripcion: input.descripcion ?? previo?.descripcion ?? null, estados: states, cierran, campos: fields, bactivo: input.bactivo ?? previo?.bactivo ?? true, fhcre: previo?.fhcre ?? source.ahora(), fhact: previo ? source.ahora() : null });
}
/** @deprecated Renombrado a `defineTipo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const definirTipo = defineTipo;


/** Tiquetes de una conversacion (lo que el bot consulta), el mas reciente primero. */
export function ticketsOfChat(source: SourceTks, iempresa: string | null, ichat: string): Promise<Tk[]> {
  const where: Record<string, unknown> = { ichat, bactivo: true };
  if (iempresa) where["iempresa"] = iempresa;
  return source.consultarTks({ where, orderBy: ["-fhcre"], pageSize: 200 });
}
/** @deprecated Renombrado a `ticketsOfChat` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tiquesDeChat = ticketsOfChat;


/** Un reporte del sistema entra a la cola del plugin errores si esta instalado en la misma base (lo cablea el server). */
function registerEnErrors(source: SourceTks, cfg: TksConfig, iempresa: string | null, d: ClassifyInput, classification: Classification): Promise<number | null> {
  if (cfg.registrarEnErrores === false) return Promise.resolve(null);
  return source.registrarError({ titulo: reportTitle(d.titulo ?? d.texto).slice(0, 200), descripcion: d.texto.slice(0, 20000), ruta: d.contexto?.ruta ?? null, contexto: { origen: "tks", iempresa, ichat: d.ichat ?? null, clasificacion: { motivo: classification.motivo, senales: classification.senales } } });
}

/** Clasifica un reporte y crea lo que corresponda: un tiquete o un reporte en la cola de errores. */
export async function classifyTicket(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, input: ClassifyInput): Promise<Classification> {
  const verdict = classifyReport(input.texto, input.contexto ?? {});
  const salida: Classification = { ...verdict, tk: null, ierror: null };
  if (input.crear === false) return salida;
  if (verdict.destino === "error") {
    salida.ierror = await registerEnErrors(source, cfg, iempresa, input, salida);
    return salida;
  }
  salida.tk = await createTicket(source, cfg, iempresa, iusuario, { tipo: input.tipo ?? "solicitud", titulo: input.titulo ?? reportTitle(input.texto), contenido: input.texto, datos: { reporte: input.texto, clasificacion: { motivo: verdict.motivo, senales: verdict.senales } }, ichat: input.ichat ?? null });
  return salida;
}
/** @deprecated Renombrado a `classifyTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clasificarTique = classifyTicket;


/** Cambio de estado pedido desde la conversacion: el tiquete tiene que ser de ese ichat. */
export async function stateFromChat(source: SourceTks, cfg: TksConfig, iempresa: string | null, iusuario: string, input: StateChatInput): Promise<Tk> {
  const t = await readTicket(source, iempresa, input.id);
  if (t.ichat !== input.ichat) throw new NotFoundError("Ese tiquete no pertenece a la conversacion");
  return changeStateTicket(source, cfg, iempresa, iusuario, t.id, { estado: input.estado, comentario: input.comentario ?? null });
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `validateAgainstType` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarAgainstTipo = validateAgainstType
/** @deprecated Renombrado a `validarAgainstTipo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarContraTipo = validarAgainstTipo;
;
/** @deprecated Renombrado a `createTicket` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearTique = createTicket;
/** @deprecated Renombrado a `listTickets` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarTiques = listTickets;
/** @deprecated Renombrado a `ticketDetail` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const detailOfTicket = ticketDetail
/** @deprecated Renombrado a `detailOfTicket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const detalleDeTique = detailOfTicket;
;
/** @deprecated Renombrado a `stateFromChat` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const stateDesdeChat = stateFromChat
/** @deprecated Renombrado a `stateDesdeChat` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadoDesdeChat = stateDesdeChat;
;
