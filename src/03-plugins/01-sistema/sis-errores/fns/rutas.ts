/**
 * fns/rutas.ts (plugin `errores`) — la LÓGICA de las rutas del plugin: lo que hace cada `handler` del server.
 *
 * Aquí vive el cuerpo de `reportarError`, `adjuntarError`, `errorListo`, `seguimientoError`, `colaErrores`,
 * `vigilanteErrores`, `detalleError`, `llaveReportes`, `solicitarSolucion`, `asignarError`, `tomarError`,
 * `tomarLoteErrores`, `avanceError`, `soltarError`, `resolverError` y `abrirError`.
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
import { sanea } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ArchivoPublico } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import { MEGA } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import { leerBinario } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/server.ts";
import { selloAlta, selloCambio } from "@Jeff-Aporta/DER/src/03-plugins/00-common/auditoria.ts";
import type { ProveedorLlm } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
import { ipReal, servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
import { ctrl, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { avisaA, avisaSolicitud, bitacora, huellaDeError, tituloDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/contexto.ts";
import { filtrosColaDe, resumenErroresDe, whereColaDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/consulta.ts";
import { cambioApertura, cambioAsignacion, cambioAvance, cambioResolucion, conLinea } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/estado.ts";
import { registraReporte } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/registro.ts";
import { exigeFila } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/fns/tabla.ts";
import type { AdjuntoResultado, DatosReporte, DetalleError, ErrorReporte, ErroresConfig, EnlacesErrores, LineaAvance, ReporteCreado, ResumenErrores, SeguimientoError } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { AMBITO_ERRORES, ASIGNADO_AGENTE, CABECERA_CONTENT_LENGTH, CABECERA_NOMBRE_ARCHIVO, CABECERA_TOKEN_REPORTE, COL_ASIGNADO_A, COL_ASIGNADO_TIPO, COL_ERROR, COL_ESTADO, COL_FASIGNADO, COL_FHMOD, COL_HTML, ESTADO_ABIERTO, ESTADO_ASIGNADO, ESTADO_RESUELTO, HTTP_CONFLICTO, HTTP_NO_DISPONIBLE, HTTP_SIN_PERMISO, HTTP_TAMANO, KB, LIMITE_TOMA_LOTE, MARGEN_ADJUNTO_KB, MAX_FILAS_COLA, MS_MINUTO, PARAM_TODOS, PROPIETARIO_USUARIO, TIPO_MANUAL, TIPO_SISTEMA, ZAsignarInput, ZAvanceInput, ZReportarInput, ZTomarInput, ZTomarLoteInput } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";

/** La configuración ya validada del plugin. */
function cfgDe(p: ServerPlugin): ErroresConfig { return p.cfg as ErroresConfig; }

/** El número del error de la ruta (el `ierror` de los params). */
function ierrorDe(i: ExtraRouteInput): number { return Number(i.params[COL_ERROR]); }

/** La fila del error o 404. */
async function filaDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const fila = await exigeFila(p["tabla"], ierrorDe(i), { ...ctx, include: {} });
  return fila;
}

/** Reporte de sesión confiable o con código válido (o la llave del día). El HTML se recorta al máximo configurado. */
export async function rutaReportarError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReporteCreado> {
  const input = validado(ZReportarInput, i.body);
  const cfg = cfgDe(this);
  const enlaces = (servicioDe<EnlacesErrores>(this, "enlaces") ?? {}) as EnlacesErrores;
  const confiable = enlaces.reportanteConfiable ? await enlaces.reportanteConfiable(ctx) : Boolean(ctx.session);
  if (!confiable) {
    // Anónimo: la llave pública del día (5 por minuto, bloqueo por abuso) o, como antes, el código con penalizaciones.
    const rechazo = input.llave !== undefined || !cfg.codigo ? await this["exigeAnonimo"](input.llave, i.request) : await this["exigeCodigo"](input.codigo, i.request);
    if (rechazo) return rechazo;
  }
  const tipo = input.tipo ?? TIPO_MANUAL;
  const contexto = input.contexto ?? {};
  const stack = typeof contexto["stack"] === "string" ? contexto["stack"] : undefined;
  // Un fallo del sistema se deduplica por huella: si es el mismo, cuenta la repetición en vez de multiplicar filas.
  const huella = tipo === TIPO_SISTEMA ? await huellaDeError(String(contexto["controller"] ?? ""), `${input.ruta ?? ""}|${input.descripcion}`, stack) : null;
  const datos: DatosReporte = {
    titulo: tituloDe(input.titulo, input.descripcion, input.ruta),
    descripcion: input.descripcion || null,
    tipo,
    categoria: input.categoria ?? null,
    severidad: input.severidad ?? null,
    ruta: input.ruta ?? null,
    url: input.url ?? null,
    html: input.html?.slice(0, cfg.maxHtmlKb * KB) ?? null,
    contexto: sanea(contexto) as Record<string, unknown>,
    huella,
    repeticiones: 1,
  };
  const sello = selloAlta(confiable ? ctx : { ...ctx, session: null }, { apporigin: input.apporigin, pagina: input.ruta, ip: ipReal(this, i.request) });
  const r = await registraReporte({
    tabla: this["tabla"],
    enVuelo: this.state["enVuelo"] as Map<string, Promise<ErrorReporte | null>>,
    cuentaRepeticion: (ierror) => this["cuentaRepeticion"](ierror),
    disparaTriggers: (evento, extra) => this["dispararTriggers"](evento, extra),
    disparaUmbral: () => this["disparaUmbral"](),
    datos,
    sello,
  });
  await avisaA(enlaces, r.fila, ctx);
  const ierror = Number(r.fila.ierror);
  const token = await this["firmaToken"](ierror);
  return { ierror, estado: r.fila.estado, token };
}

/** Lo que indique el proveedor de LLM del consumidor (p. ej. audio → texto); lo que no se pueda procesar se conserva, nada se pierde. */
export async function rutaAdjuntarError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AdjuntoResultado> {
  await this["exigeToken"](i);
  const cfg = cfgDe(this);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  const archivos = servicioDe<ServerPlugin>(this, "archivos");
  const maxBytes = cfg.maxAdjuntoMb * MEGA;
  const largo = Number(i.request.headers.get(CABECERA_CONTENT_LENGTH) ?? 0);
  if (largo > maxBytes + MARGEN_ADJUNTO_KB * KB) throw new HttpError(HTTP_TAMANO, `El adjunto supera ${cfg.maxAdjuntoMb} MB`);
  const cabecera = i.request.headers.get(CABECERA_NOMBRE_ARCHIVO);
  const { bytes, nombre, mime } = await leerBinario(i.request, cabecera ? decodeURIComponent(cabecera) : undefined);
  const llm = servicioDe<ProveedorLlm>(this, "llm");
  const regla = llm?.planPara(mime) ?? null;
  let texto: string | null = null;
  if (llm && regla?.accion && llm.disponible(regla.accion)) {
    try {
      texto = await llm.ejecutar(regla.accion, { bytes, mime, nombre });
    } catch (err) {
      console.error("[errores] acción de adjunto", regla.accion, err instanceof Error ? err.message : String(err));
    }
  }
  if (texto) {
    const previa = fila.transcripcion ? `${fila.transcripcion}\n\n` : "";
    await this["tabla"].put({ ierror, transcripcion: `${previa}[${nombre}] ${texto}`, ...selloCambio() }, ctx);
    if (regla && !regla.conservar) return { texto, archivo: null };
  }
  if (!archivos) throw new HttpError(HTTP_NO_DISPONIBLE, "Gestión de archivos no disponible");
  const previos = await archivos["archivosDe"](AMBITO_ERRORES, [ierror]);
  if (previos.length >= cfg.maxAdjuntos) throw new HttpError(HTTP_TAMANO, `Máximo ${cfg.maxAdjuntos} adjuntos por reporte`);
  const guardado = await archivos["guardar"]({ bytes, nombre, mime, origin: AMBITO_ERRORES, idorigin: String(ierror), apporigin: fila.apporigin, pagina: fila.ruta, ip: fila.iporigin, maxBytes }, { ...ctx, session: fila.propietario_tipo === PROPIETARIO_USUARIO ? ctx.session : null });
  const publico = await archivos["publico"](guardado, ctx);
  return { texto, archivo: publico };
}

/** Todo subido: el reporte entra en la cola y se avisa al consumidor. */
export async function rutaErrorListo(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReporteCreado> {
  await this["exigeToken"](i);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  await this["dispararTriggers"]("listo", { error: fila, app: fila.apporigin ?? undefined });
  await this["disparaUmbral"]();
  return { ierror, estado: fila.estado, token: i.request.headers.get(CABECERA_TOKEN_REPORTE) ?? "" };
}

/** Estado y bitácora; sin fila, ya se resolvió. */
export async function rutaSeguimientoError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<SeguimientoError> {
  await this["exigeToken"](i);
  const fila = await this["tabla"].get({ ierror: ierrorDe(i) }, { ...ctx, include: {} });
  return fila ? { estado: fila.estado, avance: bitacora(fila.avance) } : { estado: ESTADO_RESUELTO, avance: [] };
}

/** Lo tomable: lo que está `abierto` (con filtros: `estado`, `tipo`, `categoria`, `severidad`, `asignado_a`). Con `?todos=1`: todo lo que sigue abierto. */
export async function rutaColaErrores(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte[]> {
  const todos = i.query.get("todos") === PARAM_TODOS;
  const filtros = filtrosColaDe(i.query);
  const crud = ctrl(this, "errores");
  const columnas = Object.keys(crud.entity.meta.columns).filter((c) => c !== COL_HTML);
  const where = todos ? { ...whereColaDe(filtros), estado: { ne: ESTADO_RESUELTO } } : whereColaDe({ ...filtros, estado: filtros.estado ?? ESTADO_ABIERTO });
  const filas = await this["tabla"].query({ select: columnas, where, orderBy: "fhcre", pageSize: MAX_FILAS_COLA }, { ...ctx, include: {} });
  return filas;
}

/** Lo que mira el vigilante: el resumen con los contadores y la lista de lo que hay que atender. */
export async function rutaVigilanteErrores(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ resumen: ResumenErrores; errores: ErrorReporte[] }> {
  const filtros = filtrosColaDe(i.query);
  const where = Object.keys(filtros).length ? whereColaDe(filtros) : { estado: { ne: ESTADO_RESUELTO } };
  const errores = await this["tabla"].query({ where, orderBy: "fhcre", pageSize: filtros.limite ?? MAX_FILAS_COLA }, { ...ctx, include: {} });
  return { resumen: resumenErroresDe(errores), errores };
}

/** Fila completa y archivos con URL. */
export async function rutaDetalleError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleError> {
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  const archivos = servicioDe<ServerPlugin>(this, "archivos");
  let publicados: ArchivoPublico[] = [];
  if (archivos) {
    const filas = await archivos["archivosDe"](AMBITO_ERRORES, [ierror]);
    const lista = Array.isArray(filas) ? filas : [];
    publicados = await Promise.all(lista.map((f: Record<string, unknown>) => archivos["publico"](f, ctx)));
  }
  return { ...fila, avance: bitacora(fila.avance), archivos: publicados };
}

/** La llave pública del día (rota a medianoche UTC) que exigen los reportes anónimos. */
export async function rutaLlaveReportes(this: ServerPlugin): Promise<{ llave: string; dia: string; expira: string }> {
  const llave = await this["llaveDelDia"]();
  return llave;
}

/** Solo el rol auditor (`enlaces.esAuditor`): deja constancia y avisa al consumidor, que lanza el agente. Nada se resuelve solo. */
export async function rutaSolicitarSolucion(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const enlaces = (servicioDe<EnlacesErrores>(this, "enlaces") ?? {}) as EnlacesErrores;
  if (!enlaces.esAuditor || !(await enlaces.esAuditor(ctx))) throw new HttpError(HTTP_SIN_PERMISO, "Solo el rol auditor puede solicitar la solución");
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  if (fila.estado === ESTADO_RESUELTO) throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} ya está resuelto`);
  const nueva = await this["tabla"].put({ ierror, solicitud: new Date(), solicitado_por: String(ctx.session?.id ?? ""), ...selloCambio() }, ctx);
  await avisaSolicitud(enlaces, nueva, ctx);
  return nueva;
}

/** Asigna el error a un humano o a un agente: pasa a `asignado` y lo deja en la bitácora. */
export async function rutaAsignarError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const input = validado(ZAsignarInput, i.body);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  if (fila.estado === ESTADO_RESUELTO) throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} ya está resuelto`);
  const cambio = cambioAsignacion(fila, input.asignado_a, input.tipo, input.texto, ctx.session?.id);
  const actualizada = await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
  return actualizada;
}

/** UPDATE condicional: entre dos agentes sólo uno afecta la fila; una asignación vencida se puede retomar. */
export async function rutaTomarError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const { agente } = validado(ZTomarInput, i.body);
  const cfg = cfgDe(this);
  const crud = ctrl(this, "errores");
  const ierror = ierrorDe(i);
  const ahora = Date.now();
  const col = (f: string) => crud.col(null, f);
  const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
  const r = await sql`update ${sql.table(crud.table)} set ${col(COL_ESTADO)} = ${ESTADO_ASIGNADO}, ${col(COL_ASIGNADO_A)} = ${agente}, ${col(COL_ASIGNADO_TIPO)} = ${ASIGNADO_AGENTE}, ${col(COL_FASIGNADO)} = ${fecha(COL_FASIGNADO, ahora)}, ${col(COL_FHMOD)} = ${fecha(COL_FHMOD, ahora)} where ${col(COL_ERROR)} = ${ierror} and (${col(COL_ESTADO)} = ${ESTADO_ABIERTO} or (${col(COL_ESTADO)} = ${ESTADO_ASIGNADO} and ${col(COL_FASIGNADO)} < ${fecha(COL_FASIGNADO, ahora - cfg.tomaMin * MS_MINUTO)}))`.execute(crud.db.kysely);
  if (Number(r.numAffectedRows ?? 0) === 0) {
    const fila = await filaDe(this, i, ctx);
    throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} ya lo atiende ${fila.asignado_a ?? "otro agente"}`);
  }
  const fila = await filaDe(this, i, ctx);
  const linea: LineaAvance = { fh: new Date().toISOString(), agente, texto: `Tomado por ${agente}` };
  const actualizada = await this["tabla"].put({ ierror, avance: conLinea(fila, linea), ...selloCambio() }, ctx);
  return actualizada;
}

/** Toma ATÓMICA de un lote: de cada error sólo uno gana (UPDATE condicional por fila). */
export async function rutaTomarLoteErrores(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte[]> {
  const { agente, tipos, limite } = validado(ZTomarLoteInput, i.body);
  const crud = ctrl(this, "errores");
  const ahora = Date.now();
  const where = { estado: ESTADO_ABIERTO, ...(tipos && tipos.length ? { tipo: { in: tipos } } : {}) };
  const candidatos = await this["tabla"].query({ where, orderBy: "fhcre", pageSize: limite ?? LIMITE_TOMA_LOTE }, { ...ctx, include: {} });
  const col = (f: string) => crud.col(null, f);
  const fecha = (campo: string, ms: number) => crud.toDb(campo, new Date(ms));
  const tomados: ErrorReporte[] = [];
  for (const c of candidatos) {
    const ierror = Number(c.ierror);
    const r = await sql`update ${sql.table(crud.table)} set ${col(COL_ESTADO)} = ${ESTADO_ASIGNADO}, ${col(COL_ASIGNADO_A)} = ${agente}, ${col(COL_ASIGNADO_TIPO)} = ${ASIGNADO_AGENTE}, ${col(COL_FASIGNADO)} = ${fecha(COL_FASIGNADO, ahora)}, ${col(COL_FHMOD)} = ${fecha(COL_FHMOD, ahora)} where ${col(COL_ERROR)} = ${ierror} and ${col(COL_ESTADO)} = ${ESTADO_ABIERTO}`.execute(crud.db.kysely);
    if (Number(r.numAffectedRows ?? 0) > 0) tomados.push({ ...c, estado: ESTADO_ASIGNADO, asignado_a: agente, asignado_tipo: ASIGNADO_AGENTE, fasignado: new Date(ahora) });
  }
  return tomados;
}

/** Bitácora + latido: renueva la asignación. Sólo quien la tiene. */
export async function rutaAvanceError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const { agente, texto } = validado(ZAvanceInput, i.body);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  if (fila.estado !== ESTADO_ASIGNADO || fila.asignado_a !== agente) throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} no está asignado a ${agente}`);
  const cambio = cambioAvance(fila, texto, agente);
  const actualizada = await this["tabla"].put({ ierror, ...cambio.cambios, fasignado: new Date(), ...selloCambio() }, ctx);
  return actualizada;
}

/** Vuelve a `abierto` con la nota. Sólo quien lo tiene. */
export async function rutaSoltarError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const { agente, texto } = validado(ZAvanceInput, i.body);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  if (fila.estado !== ESTADO_ASIGNADO || fila.asignado_a !== agente) throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} no está asignado a ${agente}`);
  const cambio = cambioApertura(fila, `Soltado: ${texto}`, agente);
  const actualizada = await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
  return actualizada;
}

/** Resuelve el error: pasa a `resuelto` y deja la nota en la bitácora. */
export async function rutaResolverError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const { agente, texto } = validado(ZAvanceInput, i.body);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  if (fila.estado === ESTADO_RESUELTO) throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} ya está resuelto`);
  if (fila.estado === ESTADO_ASIGNADO && fila.asignado_a !== agente) throw new HttpError(HTTP_CONFLICTO, `El error ${ierror} no está asignado a ${agente}`);
  const cambio = cambioResolucion(fila, texto, agente);
  const actualizada = await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
  return actualizada;
}

/** Reabre el error: vuelve a `abierto` con la nota en la bitácora. */
export async function rutaAbrirError(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ErrorReporte> {
  const { agente, texto } = validado(ZAvanceInput, i.body);
  const ierror = ierrorDe(i);
  const fila = await filaDe(this, i, ctx);
  const cambio = cambioApertura(fila, texto, agente);
  const actualizada = await this["tabla"].put({ ierror, ...cambio.cambios, ...selloCambio() }, ctx);
  return actualizada;
}
