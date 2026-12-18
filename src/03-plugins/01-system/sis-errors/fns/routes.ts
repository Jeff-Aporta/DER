/**
 * fns/routes.ts (plugin `errores`) — la LÓGICA de las rutas del plugin: lo que hace cada `handler` del server.
 *
 * Aquí vive el cuerpo de `reportarError`, `attachError`, `errorListo`, `seguimientoError`, `colaErrores`,
 * `vigilanteErrores`, `detalleError`, `llaveReportes`, `solicitarSolucion`, `asignarError`, `tomarError`,
 * `avanceError`, `soltarError`, `resolverError` y `openError`.
 *
 * El `server.ts` sólo los CABLEA: cada `path` apunta a una función de aquí (`this` = el plugin armado).
 * Los estados, los tipos y los números salen de `schemas.ts` (nada quemado).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { sql } from "kysely";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { sanitize } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { FilePublic } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { MEGA } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { readBinary } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { stampSignup, stampChange } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ProviderLlm } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ipReal, serviceOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ctrl, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { avisaA, avisaRequest, bitacora, huellaOfError, titleOf } from "./context.ts";
import { filtersQueueOf, summaryErrorsOf, whereQueueOf } from "./query.ts";
import { changeOpening, assignmentChange, changeProgress, resolutionChange, conLine } from "./state.ts";
import { registerReport } from "./log.ts";
import { requiresRow } from "./table.ts";
import type { AttachmentResult, DataReport, DetailError, ErrorReport, ErrorsConfig, EnlacesErrors, LineProgress, ReportCreado, SummaryErrors, SeguimientoError } from "../schemas.ts";
import { ASSIGNED_AGENTE, HEADER_CONTENT_LENGTH, HEADER_NAME_FILE, HEADER_TOKEN_REPORT, COL_ASSIGNED_A, COL_ASSIGNED_TIPO, COL_ERROR, COL_STATE, COL_FASIGNADO, COL_FHMOD, COL_HTML, STATE_OPEN, STATE_ASSIGNED, STATE_RESOLVED, HTTP_CONFLICT, HTTP_NO_AVAILABLE, HTTP_WITHOUT_PERMISSION, HTTP_SIZE, KB, MARGIN_ATTACHMENT_KB, MAX_ROWS_QUEUE, MS_MINUTE, OWNER_USUARIO, TIPO_MANUAL, TIPO_SYSTEM, ZAssignInput, ZProgressInput, ZReportInput, ZTakeInput } from "../schemas.ts";

/** La configuración ya validada del plugin. */
function cfgOf(p: ServerPlugin): ErrorsConfig { return p.cfg as ErrorsConfig; }

/** El id del error de la ruta (el `ierror` de los params; en base 36). */
function ierrorOf(i: ExtraRouteInput): string { return i.params[COL_ERROR] ?? ""; }

/** La fila del error o 404. */
async function rowOf(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const row = await requiresRow(p["tabla"], ierrorOf(i), { ...ctx, include: {} });
  return row;
}

/** Reporte de sesión confiable o con código válido (o la llave del día). El HTML se recorta al máximo configurado. */
export async function routeReportError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReportCreado> {
  const input = validado(ZReportInput, i.body);
  const cfg = cfgOf(this);
  const enlaces = (serviceOf<EnlacesErrors>(this, "enlaces") ?? {}) as EnlacesErrors;
  const confiable = enlaces.reportanteConfiable ? await enlaces.reportanteConfiable(ctx) : Boolean(ctx.session);
  if (!confiable) {
    // Anónimo: la llave pública del día (5 por minuto, bloqueo por abuso) o, como antes, el código con penalizaciones.
    const rejection = input.llave !== undefined || !cfg.codigo ? await this["exigeAnonimo"](input.llave, i.request) : await this["exigeCodigo"](input.codigo, i.request);
    if (rejection) return rejection;
  }
  const tipo = input.tipo ?? TIPO_MANUAL;
  const context = input.contexto ?? {};
  const stack = typeof context["stack"] === "string" ? context["stack"] : undefined;
  // Un fallo del sistema se deduplica por huella: si es el mismo, cuenta la repetición en vez de multiplicar filas.
  const huella = tipo === TIPO_SYSTEM ? await huellaOfError(String(context["controller"] ?? ""), `${input.ruta ?? ""}|${input.descripcion}`, stack) : null;
  const data: DataReport = {
    titulo: titleOf(input.titulo, input.descripcion, input.ruta),
    descripcion: input.descripcion || null,
    tipo,
    categoria: input.categoria ?? null,
    severidad: input.severidad ?? null,
    ruta: input.ruta ?? null,
    url: input.url ?? null,
    html: input.html?.slice(0, cfg.maxHtmlKb * KB) ?? null,
    contexto: sanitize(context) as Record<string, unknown>,
    huella,
    repeticiones: 1,
  };
  const stamp = stampSignup(confiable ? ctx : { ...ctx, session: null }, { apporigin: input.apporigin ?? null, pagina: input.ruta ?? null, ip: ipReal(this, i.request) });
  const r = await registerReport({
    tabla: this["tabla"],
    enVuelo: this.state["enVuelo"] as Map<string, Promise<ErrorReport | null>>,
    cuentaRepeticion: (ierror) => this["cuentaRepeticion"](ierror),
    disparaTriggers: (event, extra) => this["dispararTriggers"](event, extra),
    datos: data,
    sello: stamp,
  });
  await avisaA(enlaces, r.fila, ctx);
  const ierror = r.fila.ierror;
  const token = await this["firmaToken"](ierror);
  return { ierror, estado: r.fila.estado, token };
}
/** @deprecated Renombrado a `routeReportError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaReportarError = routeReportError;


/** Lo que indique el proveedor de LLM del consumidor (p. ej. audio → texto); lo que no se pueda procesar se conserva, nada se pierde. */
export async function routeAttachError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AttachmentResult> {
  await this["exigeToken"](i);
  const cfg = cfgOf(this);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  const files = serviceOf<ServerPlugin>(this, "archivos");
  const maxBytes = cfg.maxAdjuntoMb * MEGA;
  const long = Number(i.request.headers.get(HEADER_CONTENT_LENGTH) ?? 0);
  if (long > maxBytes + MARGIN_ATTACHMENT_KB * KB) throw new HttpError(HTTP_SIZE, `El adjunto supera ${cfg.maxAdjuntoMb} MB`);
  const header = i.request.headers.get(HEADER_NAME_FILE);
  const { bytes, nombre: name, mime } = await readBinary(i.request, header ? decodeURIComponent(header) : undefined);
  const llm = serviceOf<ProviderLlm>(this, "llm");
  const rule = llm?.planPara(mime) ?? null;
  let text: string | null = null;
  if (llm && rule?.accion && llm.disponible(rule.accion)) {
    try {
      text = await llm.ejecutar(rule.accion, { bytes, mime, nombre: name });
    } catch (err) {
      console.error("[errores] acción de adjunto", rule.accion, err instanceof Error ? err.message : String(err));
    }
  }
  if (text) {
    const previa = row.transcripcion ? `${row.transcripcion}\n\n` : "";
    await this["tabla"].put({ ierror, transcripcion: `${previa}[${name}] ${text}`, ...stampChange() }, ctx);
    if (rule && !rule.conservar) return { texto: text, archivo: null };
  }
  if (!files) throw new HttpError(HTTP_NO_AVAILABLE, "Gestión de archivos no disponible");
  const previos = await files["archivosDe"](this.name, [ierror]);
  if (previos.length >= cfg.maxAdjuntos) throw new HttpError(HTTP_SIZE, `Máximo ${cfg.maxAdjuntos} adjuntos por reporte`);
  const save = await files["guardar"]({ bytes, nombre: name, mime, origin: this.name, idorigin: ierror, apporigin: row.apporigin, pagina: row.ruta, ip: row.iporigin, maxBytes }, { ...ctx, session: row.propietario_tipo === OWNER_USUARIO ? ctx.session : null });
  const publico = await files["publico"](save, ctx);
  return { texto: text, archivo: publico };
}
/** @deprecated Renombrado a `routeAttachError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaAdjuntarError = routeAttachError;


/** Todo subido: el reporte entra en la cola y se avisa al consumidor. */
export async function routeErrorReady(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReportCreado> {
  await this["exigeToken"](i);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  await this["dispararTriggers"]("listo", { error: row, app: row.apporigin ?? undefined });
  return { ierror, estado: row.estado, token: i.request.headers.get(HEADER_TOKEN_REPORT) ?? "" };
}
/** @deprecated Renombrado a `routeErrorReady` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaErrorListo = routeErrorReady;


/** Estado y bitácora; sin fila, ya se resolvió. */
export async function routeSeguimientoError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SeguimientoError> {
  await this["exigeToken"](i);
  const row = await this["tabla"].get({ ierror: ierrorOf(i) }, { ...ctx, include: {} });
  return row ? { estado: row.estado, avance: bitacora(row.avance) } : { estado: STATE_RESOLVED, avance: [] };
}
/** @deprecated Renombrado a `routeSeguimientoError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaSeguimientoError = routeSeguimientoError;


/** Lo tomable: lo que está `abierto` (con filtros: `estado`, `tipo`, `categoria`, `severidad`, `asignado_a`). */
export async function routeQueueErrors(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport[]> {
  const filters = filtersQueueOf(i.query);
  const crud = ctrl(this, "errores");
  const columns = Object.keys(crud.entity.meta.columns).filter((c) => c !== COL_HTML);
  const where = whereQueueOf({ ...filters, estado: filters.estado ?? STATE_OPEN });
  const rows = await this["tabla"].query({ select: columns, where, orderBy: "fhcre", pageSize: MAX_ROWS_QUEUE }, { ...ctx, include: {} });
  return rows;
}
/** @deprecated Renombrado a `routeQueueErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaColaErrores = routeQueueErrors;


/** Lo que mira el vigilante: el resumen con los contadores y la lista de lo que hay que atender. */
export async function routeWatchdogErrors(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ resumen: SummaryErrors; errores: ErrorReport[] }> {
  const filters = filtersQueueOf(i.query);
  const where = Object.keys(filters).length ? whereQueueOf(filters) : { estado: { ne: STATE_RESOLVED } };
  const errors = await this["tabla"].query({ where, orderBy: "fhcre", pageSize: filters.limite ?? MAX_ROWS_QUEUE }, { ...ctx, include: {} });
  return { resumen: summaryErrorsOf(errors), errores: errors };
}
/** @deprecated Renombrado a `routeWatchdogErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaVigilanteErrores = routeWatchdogErrors;


/** Fila completa y archivos con URL. */
export async function routeDetailError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetailError> {
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  const files = serviceOf<ServerPlugin>(this, "archivos");
  let publicados: FilePublic[] = [];
  if (files) {
    const rows = await files["archivosDe"](this.name, [ierror]);
    const list = Array.isArray(rows) ? rows : [];
    publicados = await Promise.all(list.map((f: Record<string, unknown>) => files["publico"](f, ctx)));
  }
  return { ...row, avance: bitacora(row.avance), archivos: publicados };
}
/** @deprecated Renombrado a `routeDetailError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaDetalleError = routeDetailError;


/** La llave pública del día (rota a medianoche UTC) que exigen los reportes anónimos. */
export async function routeLlaveReports(this: ServerPlugin): Promise<{ llave: string; dia: string; expira: string }> {
  const llave = await this["llaveDelDia"]();
  return llave;
}
/** @deprecated Renombrado a `routeLlaveReports` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaLlaveReportes = routeLlaveReports;


/** Solo el rol auditor (`enlaces.esAuditor`): deja constancia y avisa al consumidor, que lanza el agente. Nada se resuelve solo. */
export async function routeRequestSolution(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const enlaces = (serviceOf<EnlacesErrors>(this, "enlaces") ?? {}) as EnlacesErrors;
  if (!enlaces.esAuditor || !(await enlaces.esAuditor(ctx))) throw new HttpError(HTTP_WITHOUT_PERMISSION, "Solo el rol auditor puede solicitar la solución");
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  if (row.estado === STATE_RESOLVED) throw new HttpError(HTTP_CONFLICT, `El error ${ierror} ya está resuelto`);
  const nueva = await this["tabla"].put({ ierror, solicitud: new Date(), solicitado_por: String(ctx.session?.id ?? ""), ...stampChange() }, ctx);
  await avisaRequest(enlaces, nueva, ctx);
  return nueva;
}

/** Asigna el error a un humano o a un agente: pasa a `asignado` y lo deja en la bitácora. */
export async function routeAssignError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const input = validado(ZAssignInput, i.body);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  if (row.estado === STATE_RESOLVED) throw new HttpError(HTTP_CONFLICT, `El error ${ierror} ya está resuelto`);
  const change = assignmentChange(row, input.asignado_a, input.tipo, input.texto, ctx.session?.id);
  const actualizada = await this["tabla"].put({ ierror, ...change.cambios, ...stampChange() }, ctx);
  return actualizada;
}
/** @deprecated Renombrado a `routeAssignError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaAsignarError = routeAssignError;


/** UPDATE condicional: entre dos agentes sólo uno afecta la fila; una asignación vencida se puede retomar. */
export async function routeTakeError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const { agente } = validado(ZTakeInput, i.body);
  const cfg = cfgOf(this);
  const crud = ctrl(this, "errores");
  const ierror = ierrorOf(i);
  const ahora = Date.now();
  const col = (f: string) => crud.col(null, f);
  const date = (field: string, ms: number) => crud.toDb(field, new Date(ms));
  const r = await sql`update ${sql.table(crud.table)} set ${col(COL_STATE)} = ${STATE_ASSIGNED}, ${col(COL_ASSIGNED_A)} = ${agente}, ${col(COL_ASSIGNED_TIPO)} = ${ASSIGNED_AGENTE}, ${col(COL_FASIGNADO)} = ${date(COL_FASIGNADO, ahora)}, ${col(COL_FHMOD)} = ${date(COL_FHMOD, ahora)} where ${col(COL_ERROR)} = ${ierror} and (${col(COL_STATE)} = ${STATE_OPEN} or (${col(COL_STATE)} = ${STATE_ASSIGNED} and ${col(COL_FASIGNADO)} < ${date(COL_FASIGNADO, ahora - cfg.tomaMin * MS_MINUTE)}))`.execute(crud.db.kysely);
  if (Number(r.numAffectedRows ?? 0) === 0) {
    const fila = await rowOf(this, i, ctx);
    throw new HttpError(HTTP_CONFLICT, `El error ${ierror} ya lo atiende ${fila.asignado_a ?? "otro agente"}`);
  }
  const fila = await rowOf(this, i, ctx);
  const line: LineProgress = { fh: new Date().toISOString(), agente, texto: `Tomado por ${agente}` };
  const actualizada = await this["tabla"].put({ ierror, avance: conLine(fila, line), ...stampChange() }, ctx);
  return actualizada;
}
/** @deprecated Renombrado a `routeTakeError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaTomarError = routeTakeError;


/** Bitácora + latido: renueva la asignación. Sólo quien la tiene. */
export async function routeProgressError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const { agente, texto: text } = validado(ZProgressInput, i.body);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  if (row.estado !== STATE_ASSIGNED || row.asignado_a !== agente) throw new HttpError(HTTP_CONFLICT, `El error ${ierror} no está asignado a ${agente}`);
  const change = changeProgress(row, text, agente);
  const actualizada = await this["tabla"].put({ ierror, ...change.cambios, fasignado: new Date(), ...stampChange() }, ctx);
  return actualizada;
}
/** @deprecated Renombrado a `routeProgressError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaAvanceError = routeProgressError;


/** Vuelve a `abierto` con la nota. Sólo quien lo tiene. */
export async function routeSoltarError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const { agente, texto: text } = validado(ZProgressInput, i.body);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  if (row.estado !== STATE_ASSIGNED || row.asignado_a !== agente) throw new HttpError(HTTP_CONFLICT, `El error ${ierror} no está asignado a ${agente}`);
  const change = changeOpening(row, `Soltado: ${text}`, agente);
  const actualizada = await this["tabla"].put({ ierror, ...change.cambios, ...stampChange() }, ctx);
  return actualizada;
}
/** @deprecated Renombrado a `routeSoltarError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaSoltarError = routeSoltarError;


/** Resuelve el error: pasa a `resuelto` y deja la nota en la bitácora. */
export async function routeResolveError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const { agente, texto: text } = validado(ZProgressInput, i.body);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  if (row.estado === STATE_RESOLVED) throw new HttpError(HTTP_CONFLICT, `El error ${ierror} ya está resuelto`);
  if (row.estado === STATE_ASSIGNED && row.asignado_a !== agente) throw new HttpError(HTTP_CONFLICT, `El error ${ierror} no está asignado a ${agente}`);
  const change = resolutionChange(row, text, agente);
  const actualizada = await this["tabla"].put({ ierror, ...change.cambios, ...stampChange() }, ctx);
  return actualizada;
}
/** @deprecated Renombrado a `routeResolveError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaResolverError = routeResolveError;


/** Reabre el error: vuelve a `abierto` con la nota en la bitácora. */
export async function routeOpenError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReport> {
  const { agente, texto: text } = validado(ZProgressInput, i.body);
  const ierror = ierrorOf(i);
  const row = await rowOf(this, i, ctx);
  const change = changeOpening(row, text, agente);
  const actualizada = await this["tabla"].put({ ierror, ...change.cambios, ...stampChange() }, ctx);
  return actualizada;
}
/** @deprecated Renombrado a `routeOpenError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaAbrirError = routeOpenError;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `routeRequestSolution` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const routeSolicitarSolution = routeRequestSolution
/** @deprecated Renombrado a `routeSolicitarSolution` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaSolicitarSolucion = routeSolicitarSolution;
;
