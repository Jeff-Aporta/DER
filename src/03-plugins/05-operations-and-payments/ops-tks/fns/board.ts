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
import type { PerfilAsignado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AsignarInput, Classification, ClasificarInput, ComentarInput, DetalleTk, EstadoChatInput, EstadoInput, EventoTk, FuenteTks, ListaFiltros, PaginaTks, Tk, TkCambio, TkInput, TransitionInput, TksConfig, TipoTkFila, TipoTkInput, VencidoTk } from "../schemas.ts";
import { EMPRESA_GLOBAL_TK, ESTADOS_CIERRE_TK, ESTADOS_TK, TRANSICIONES_TK, TIPO_TK_POR_DEFECTO } from "../schemas.ts";
import { clasificarReporte } from "./classification.ts";
import { esFinalDe, flujoDe, normalizaFlujo, normalizaPaso, pasoDe, pasoInicialDe, pasosDe, siguientesDe, venceEnDe } from "./flows.ts";
import { allowedStates, closingStates, exigirAbiertoTk, fechaDeTk, normalizaEstado, normalizaTipo, reportTitle, validateTypeData, visibleEnTablero } from "./policy.ts";

/** El tiquete de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
async function leerTique(fuente: FuenteTks, iempresa: string | null, id: string): Promise<Tk> {
  const t = await fuente.leerTque({ id });
  if (!t) throw new NotFoundError("Ese tiquete no existe");
  if (iempresa && t.iempresa && t.iempresa !== iempresa) throw new NotFoundError("Ese tiquete no existe");
  return t;
}

/** Catalogo vivo de la empresa: los tipos que hay en la base (los declara la app: `cfg.tipos` o `PUT tks/s/catalogo/{tipo}`). */
export async function catalogoDeTipos(fuente: FuenteTks, iempresa: string | null): Promise<TipoTkFila[]> {
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const propias = await fuente.consultarTipos({ where: { iempresa: empresa }, pageSize: 200 });
  return propias.filter((t) => t.bactivo !== false).sort((a, b) => a.tipo.localeCompare(b.tipo));
}

/** El tipo de la empresa o 400 de validacion si no existe (el tipo por defecto no necesita estar en el catalogo). */
async function tipoDe(fuente: FuenteTks, iempresa: string | null, tipo: string, cfg: TksConfig): Promise<TipoTkFila | null> {
  if (normalizaTipo(tipo) === normalizaTipo(cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFECTO)) return null;
  const t = (await catalogoDeTipos(fuente, iempresa)).find((x) => x.tipo === tipo);
  if (!t) throw new ValidationError("La empresa no tiene el tipo de tiquete «" + tipo + "»");
  return t;
}

/** Valida el tiquete contra el tipo del catalogo: el estado que admite y los campos que exige. */
export async function validateAgainstType(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, tk: Tk): Promise<void> {
  // si el tiquete tiene flujo, su maquina de estados la manda el flujo (no el catalogo de tipos)
  if (tk.flujo) return;
  const tipo = normalizaTipo(tk.tipo ?? cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFECTO);
  // si la tabla del catalogo todavia no existe (migracion en curso), no hay nada que validar
  if (!(await fuente.catalogoExiste())) return;
  const def = await tipoDe(fuente, iempresa, tipo, cfg);
  const estado = normalizaEstado(tk.estado ?? cfg.estados?.[0] ?? "POR_HACER");
  if (!allowedStates(def, cfg).includes(estado)) throw new ValidationError("El tipo \"" + tipo + "\" no admite el estado \"" + estado + "\"");
  validateTypeData(def?.campos ?? null, tk.datos ?? {});
}

/** Crea un tiquete: valida el tipo y los datos, pone defaults y deja el alta (y la asignacion) en el historial. */
export async function createTicket(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, input: TkInput): Promise<Tk> {
  const tipo = input.tipo ? normalizaTipo(input.tipo) : normalizaTipo(cfg.tipoPorDefecto ?? TIPO_TK_POR_DEFECTO);
  const def = await tipoDe(fuente, iempresa, tipo, cfg);
  const flujo = input.flujo ? normalizaFlujo(input.flujo) : null;
  let paso: string | null = null;
  let fhsla: string | null = null;
  let asignado = input.iusuarioAsignado ?? null;
  if (flujo) {
    const definicion = await flujoDe(fuente, iempresa, flujo);
    if (!definicion) throw new ValidationError("La empresa no tiene el flujo «" + flujo + "»");
    const pasos = pasosDe(definicion);
    const inicial = pasoInicialDe(pasos);
    if (!inicial) throw new ValidationError("El flujo «" + flujo + "» no tiene pasos");
    const elegido = input.paso ? pasoDe(definicion, input.paso) : inicial;
    if (!elegido) throw new ValidationError("El flujo «" + flujo + "» no tiene el paso «" + (input.paso ?? "") + "»");
    paso = normalizaPaso(elegido.clave);
    fhsla = venceEnDe(elegido, fuente.ahora());
    if (!asignado && elegido.asignacion) asignado = elegido.asignacion;
  }
  const estado = paso ? paso : normalizaEstado(input.estado ?? cfg.estados?.[0] ?? "POR_HACER");
  if (!paso && !allowedStates(def, cfg).includes(estado)) throw new ValidationError("El tipo «" + tipo + "» no admite el estado «" + estado + "»");
  const datos = validateTypeData(def?.campos ?? null, input.datos ?? {});
  const fcha = fechaDeTk(input.fcha, "fcha") ?? fuente.ahora();
  const fchaFin = fechaDeTk(input.fchaFin, "fchaFin");
  if (fchaFin && Date.parse(fchaFin) < Date.parse(fcha)) throw new ValidationError("fchaFin no puede ser anterior a fcha");
  const prioridad = (input.prioridad ?? cfg.prioridadPorDefecto ?? "MEDIA").toUpperCase();
  const t = await fuente.crearTque({ iempresa, tipo, estado, flujo, paso, fhsla, titulo: input.titulo ?? null, contenido: input.contenido ?? null, jtodo: input.jtodo ?? null, datos, prioridad, fcha, fchaFin, bfinalizado: false, iusuario: iusuario || null, iusuarioAsignado: asignado, jasignados: input.jasignados ?? null, ichat: input.ichat ?? null, iexterno: input.iexterno ?? null, fhcre: fuente.ahora(), fhact: null, bactivo: true });
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "creado", estado: t.estado, iusuario, texto: "Alta del tiquete", datos: { tipo: t.tipo, flujo, paso } });
  if (t.iusuarioAsignado) await fuente.crearEvento({ iempresa, itk: t.id, clase: "asignado", estadoAnterior: t.estado, estado: t.estado, iusuario, texto: "Asignado a " + t.iusuarioAsignado, datos: { iusuarioAsignado: t.iusuarioAsignado } });
  return t;
}

/** Pagina filtrada de tiquetes de la empresa (el total es de lo que cumple los filtros). */
export async function listTickets(fuente: FuenteTks, iempresa: string | null, iusuario: string, filtros: ListaFiltros = {}): Promise<PaginaTks> {
  const page = Math.max(1, Math.floor(filtros.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(filtros.pageSize ?? 50)));
  const where: Record<string, unknown> = {};
  if (iempresa) where["iempresa"] = iempresa;
  if (!filtros.incluirArchivados) where["bactivo"] = true;
  if (filtros.estado) where["estado"] = normalizaEstado(filtros.estado);
  if (filtros.tipo) where["tipo"] = normalizaTipo(filtros.tipo);
  if (filtros.flujo) where["flujo"] = normalizaFlujo(filtros.flujo);
  if (filtros.paso) where["paso"] = normalizaPaso(filtros.paso);
  if (filtros.prioridad) where["prioridad"] = filtros.prioridad.toUpperCase();
  if (filtros.sinAsignar) where["iusuarioAsignado"] = null;
  else if (filtros.asignado) where["iusuarioAsignado"] = filtros.asignado === "mi" ? iusuario : filtros.asignado;
  if (filtros.vencidos) where["fhsla"] = { lt: fuente.ahora() };
  const desde = fechaDeTk(filtros.desde, "desde");
  const hasta = fechaDeTk(filtros.hasta, "hasta");
  if (desde || hasta) where["fcha"] = { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) };
  const q = filtros.q?.trim();
  if (q) where["$or"] = [{ titulo: { contains: q } }, { contenido: { contains: q } }, { id: { contains: q } }];
  const todos = await fuente.consultarTks({ select: ["id"], where });
  const pagina = await fuente.consultarTks({ where, orderBy: ["-fhcre"], page, pageSize });
  return { tks: pagina, total: todos.length, page, pageSize };
}

/** Los tiquetes que la sesion puede ver (creador, asignados por usuario, rol o grupo), paginados. */
export async function tiquesVisibles(fuente: FuenteTks, iempresa: string | null, perfil: PerfilAsignado, filtros: ListaFiltros): Promise<PaginaTks> {
  const page = Math.max(1, Math.floor(filtros.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(filtros.pageSize ?? 50)));
  const where: Record<string, unknown> = { bactivo: true };
  if (iempresa) where["iempresa"] = iempresa;
  if (filtros.estado) where["estado"] = normalizaEstado(filtros.estado);
  if (filtros.tipo) where["tipo"] = normalizaTipo(filtros.tipo);
  const filas = await fuente.consultarTks({ where, orderBy: "-fhcre" });
  const visibles = filas.filter((t) => visibleEnTablero(t, perfil));
  return { tks: visibles.slice((page - 1) * pageSize, page * pageSize), total: visibles.length, page, pageSize };
}

/** El tiquete con su historial completo, en orden de llegada. */
export async function ticketDetail(fuente: FuenteTks, iempresa: string | null, id: string): Promise<DetalleTk> {
  const t = await leerTique(fuente, iempresa, id);
  const eventos = await fuente.consultarEventos({ where: { itk: id }, orderBy: "id", pageSize: 1000 });
  return { tk: t, eventos };
}

/** Cambia los datos editables (el tipo no cambia y el estado va por su ruta). */
export async function cambiarTique(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string, cambio: TkCambio): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  const def = await tipoDe(fuente, iempresa, t.tipo, cfg);
  const datos = cambio.datos === undefined ? undefined : validateTypeData(def?.campos ?? null, cambio.datos);
  const fcha = cambio.fcha === undefined ? undefined : fechaDeTk(cambio.fcha, "fcha");
  const fchaFin = cambio.fchaFin === undefined ? undefined : fechaDeTk(cambio.fchaFin, "fchaFin");
  const nuevaFcha = fcha ?? t.fcha;
  const nuevaFin = fchaFin === undefined ? t.fchaFin : fchaFin;
  if (nuevaFin && nuevaFcha && Date.parse(nuevaFin) < Date.parse(nuevaFcha)) throw new ValidationError("fchaFin no puede ser anterior a fcha");
  const cambios: Partial<Tk> = { fhact: fuente.ahora() };
  if (cambio.titulo !== undefined) cambios.titulo = cambio.titulo;
  if (cambio.contenido !== undefined) cambios.contenido = cambio.contenido;
  if (cambio.jtodo !== undefined) cambios.jtodo = cambio.jtodo;
  if (datos !== undefined) cambios.datos = datos;
  if (fcha !== undefined) cambios.fcha = fcha;
  if (fchaFin !== undefined) cambios.fchaFin = fchaFin;
  if (cambio.prioridad !== undefined) cambios.prioridad = cambio.prioridad;
  if (cambio.iusuarioAsignado !== undefined) cambios.iusuarioAsignado = cambio.iusuarioAsignado;
  if (cambio.jasignados !== undefined) cambios.jasignados = cambio.jasignados;
  const guardado = await fuente.actualizarTque({ id: t.id }, cambios);
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "actualizado", estado: t.estado, iusuario, texto: "Cambio de datos", datos: Object.keys(cambios) });
  return guardado;
}

/** Baja logica: archiva el tiquete (la fila y su historial se conservan). */
export async function archivarTique(fuente: FuenteTks, iempresa: string | null, iusuario: string, id: string): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  const archivado = await fuente.actualizarTque({ id: t.id }, { bactivo: false, fhact: fuente.ahora() });
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "archivado", estado: t.estado, iusuario, texto: "Baja logica del tiquete" });
  return archivado;
}

/** Asigna el tiquete a un usuario (si estaba en la primera columna, pasa a ASIGNADO). */
export async function asignarTique(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string, input: AsignarInput): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  exigirAbiertoTk(t, cfg);
  const inicial = normalizaEstado(cfg.estados?.[0] ?? "POR_HACER");
  const estado = normalizaEstado(String(t.estado ?? "")) === inicial ? "ASIGNADO" : t.estado;
  const guardado = await fuente.actualizarTque({ id: t.id }, { iusuarioAsignado: input.iusuarioAsignado, estado, fhact: fuente.ahora() });
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "asignado", estadoAnterior: t.estado, estado, iusuario, texto: input.nota ?? "Asignado a " + input.iusuarioAsignado, datos: { iusuarioAsignado: input.iusuarioAsignado } });
  return guardado;
}

/** El usuario de la sesion toma el tiquete (si no tiene responsable o ya es suyo). */
export async function adoptarTique(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  exigirAbiertoTk(t, cfg);
  if (t.iusuarioAsignado && t.iusuarioAsignado !== iusuario) throw new HttpError(409, "Ese tiquete ya lo tiene " + t.iusuarioAsignado);
  const inicial = normalizaEstado(cfg.estados?.[0] ?? "POR_HACER");
  const estado = normalizaEstado(String(t.estado ?? "")) === inicial ? "ASIGNADO" : t.estado;
  const guardado = await fuente.actualizarTque({ id: t.id }, { iusuarioAsignado: iusuario, estado, fhact: fuente.ahora() });
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "adoptado", estadoAnterior: t.estado, estado, iusuario, texto: "Tomado por " + iusuario });
  return guardado;
}

/** Mueve el tiquete por la maquina de estados; el comentario (si viene) queda en el historial. */
export async function cambiarEstadoTique(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, id: string, input: EstadoInput, ichat?: string | null): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  if (ichat && t.ichat !== ichat) throw new NotFoundError("Ese tiquete no pertenece a la conversacion");
  const estado = normalizaEstado(input.estado);
  if (normalizaEstado(String(t.estado ?? "")) === estado) return t;
  if (t.flujo) return await aplicarPaso(fuente, iempresa, iusuario, id, { paso: estado, comentario: input.comentario ?? null });
  const def = await tipoDe(fuente, iempresa, t.tipo, cfg);
  if (!allowedStates(def, cfg).includes(estado)) throw new ValidationError("El estado «" + estado + "» no pertenece al tipo «" + t.tipo + "»");
  const maquina = Object.keys(cfg.transiciones ?? {}).length ? (cfg.transiciones ?? {}) : TRANSICIONES_TK;
  const permitidos = (maquina[normalizaEstado(String(t.estado ?? ""))] ?? []).map(normalizaEstado);
  if (permitidos.length && !permitidos.includes(estado)) throw new ValidationError("No se puede pasar de «" + t.estado + "» a «" + estado + "»");
  const guardado = await fuente.actualizarTque({ id: t.id }, { estado, fhact: fuente.ahora() });
  const cierra = closingStates(def, cfg).includes(estado);
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "estado", estadoAnterior: t.estado, estado, iusuario, texto: input.comentario ?? (cierra ? "Cierre del tiquete" : "Cambio de estado"), datos: { cierra } });
  return guardado;
}

/** Transicion por el FLUJO: valida el paso destino contra los pasos del flujo, renueva el SLA y deja el evento (con la nota y los adjuntos). */
export async function aplicarPaso(fuente: FuenteTks, iempresa: string | null, iusuario: string, id: string, input: TransitionInput): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, id);
  if (!t.flujo) throw new ValidationError("Ese tiquete no tiene flujo: su estado lo manda el tablero, no un flujo");
  const definicion = await flujoDe(fuente, iempresa, t.flujo);
  if (!definicion) throw new ValidationError("El tiquete pertenece a un flujo que ya no existe: «" + t.flujo + "»");
  const pasos = pasosDe(definicion);
  const actual = normalizaPaso(t.paso ?? "");
  if (!actual) throw new ValidationError("El tiquete no tiene paso: no se puede transicionar");
  const destino = normalizaPaso(input.paso);
  if (actual === destino) return t;
  const permitidos = siguientesDe(pasos, actual);
  if (!permitidos.includes(destino)) throw new ValidationError("No se puede pasar de «" + actual + "» a «" + destino + "»");
  const paso = pasoDe(definicion, destino);
  if (!paso) throw new ValidationError("El flujo «" + definicion.flujo + "» no tiene el paso «" + destino + "»");
  const ahora = fuente.ahora();
  const cambios: Partial<Tk> = { paso: destino, estado: destino, fhsla: venceEnDe(paso, ahora), fhact: ahora };
  if (paso.asignacion) cambios.iusuarioAsignado = paso.asignacion;
  if (esFinalDe(pasos, destino)) cambios.bfinalizado = true;
  const guardado = await fuente.actualizarTque({ id: t.id }, cambios);
  await fuente.crearEvento({ iempresa, itk: t.id, clase: "estado", estadoAnterior: actual, estado: destino, iusuario, texto: input.comentario ?? "Cambio de paso", datos: { flujo: definicion.flujo, paso: destino }, adjuntos: input.adjuntos ?? null });
  return guardado;
}

/** Agrega un comentario al historial (con los adjuntos que lo acompanan). */
export async function comentarTique(fuente: FuenteTks, iempresa: string | null, iusuario: string, id: string, input: ComentarInput): Promise<EventoTk> {
  const t = await leerTique(fuente, iempresa, id);
  return fuente.crearEvento({ iempresa, itk: t.id, clase: "comentario", estado: t.estado, iusuario, texto: input.texto, adjuntos: input.adjuntos ?? null });
}

/** Los tiquetes que han pasado el SLA de su paso (los que hay que mirar primero). */
export async function tksVencidos(fuente: FuenteTks, iempresa: string | null): Promise<VencidoTk[]> {
  const where: Record<string, unknown> = { bactivo: true, bfinalizado: false, fhsla: { lt: fuente.ahora() } };
  if (iempresa) where["iempresa"] = iempresa;
  const filas = await fuente.consultarTks({ where, orderBy: ["fhsla"], pageSize: 200 });
  return filas.map((t) => ({ id: t.id, titulo: t.titulo, flujo: t.flujo, paso: t.paso, fhsla: String(t.fhsla ?? ""), iusuarioAsignado: t.iusuarioAsignado }));
}

/** Define o cambia un tipo del catalogo de la empresa (declarativo, sin codigo). */
export async function definirTipo(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, tipo: string, input: TipoTkInput): Promise<TipoTkFila> {
  const clave = normalizaTipo(tipo);
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const previo = await fuente.leerTipo({ iempresa: empresa, tipo: clave });
  const estados = input.estados ?? previo?.estados ?? (cfg.estados ?? [...ESTADOS_TK]);
  const cierran = input.cierran ?? previo?.cierran ?? (cfg.estadosCierran ?? [...ESTADOS_CIERRE_TK]).filter((e) => estados.includes(e));
  const fuera = cierran.filter((e) => !estados.includes(e));
  if (fuera.length) throw new ValidationError("Los estados de cierre no pertenecen al tipo: " + fuera.join(", "));
  const campos = input.campos ?? previo?.campos ?? [];
  return fuente.guardarTipo({ iempresa: empresa, tipo: clave }, { nombre: input.nombre, descripcion: input.descripcion ?? previo?.descripcion ?? null, estados, cierran, campos, bactivo: input.bactivo ?? previo?.bactivo ?? true, fhcre: previo?.fhcre ?? fuente.ahora(), fhact: previo ? fuente.ahora() : null });
}

/** Tiquetes de una conversacion (lo que el bot consulta), el mas reciente primero. */
export function tiquesDeChat(fuente: FuenteTks, iempresa: string | null, ichat: string): Promise<Tk[]> {
  const where: Record<string, unknown> = { ichat, bactivo: true };
  if (iempresa) where["iempresa"] = iempresa;
  return fuente.consultarTks({ where, orderBy: ["-fhcre"], pageSize: 200 });
}

/** Un reporte del sistema entra a la cola del plugin errores si esta instalado en la misma base (lo cablea el server). */
function registrarEnErrores(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, d: ClasificarInput, clasificacion: Classification): Promise<number | null> {
  if (cfg.registrarEnErrores === false) return Promise.resolve(null);
  return fuente.registrarError({ titulo: reportTitle(d.titulo ?? d.texto).slice(0, 200), descripcion: d.texto.slice(0, 20000), ruta: d.contexto?.ruta ?? null, contexto: { origen: "tks", iempresa, ichat: d.ichat ?? null, clasificacion: { motivo: clasificacion.motivo, senales: clasificacion.senales } } });
}

/** Clasifica un reporte y crea lo que corresponda: un tiquete o un reporte en la cola de errores. */
export async function clasificarTique(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, input: ClasificarInput): Promise<Classification> {
  const veredicto = clasificarReporte(input.texto, input.contexto ?? {});
  const salida: Classification = { ...veredicto, tk: null, ierror: null };
  if (input.crear === false) return salida;
  if (veredicto.destino === "error") {
    salida.ierror = await registrarEnErrores(fuente, cfg, iempresa, input, salida);
    return salida;
  }
  salida.tk = await createTicket(fuente, cfg, iempresa, iusuario, { tipo: input.tipo ?? "solicitud", titulo: input.titulo ?? reportTitle(input.texto), contenido: input.texto, datos: { reporte: input.texto, clasificacion: { motivo: veredicto.motivo, senales: veredicto.senales } }, ichat: input.ichat ?? null });
  return salida;
}

/** Cambio de estado pedido desde la conversacion: el tiquete tiene que ser de ese ichat. */
export async function stateFromChat(fuente: FuenteTks, cfg: TksConfig, iempresa: string | null, iusuario: string, input: EstadoChatInput): Promise<Tk> {
  const t = await leerTique(fuente, iempresa, input.id);
  if (t.ichat !== input.ichat) throw new NotFoundError("Ese tiquete no pertenece a la conversacion");
  return cambiarEstadoTique(fuente, cfg, iempresa, iusuario, t.id, { estado: input.estado, comentario: input.comentario ?? null });
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `validateAgainstType` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarContraTipo = validateAgainstType;
/** @deprecated Renombrado a `createTicket` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearTique = createTicket;
/** @deprecated Renombrado a `listTickets` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarTiques = listTickets;
/** @deprecated Renombrado a `ticketDetail` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const detalleDeTique = ticketDetail;
/** @deprecated Renombrado a `stateFromChat` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadoDesdeChat = stateFromChat;
