/**
 * fns/operaciones.ts (plugin `pagos`) — las OPERACIONES del plugin sobre sus dos tablas (intentos y eventos): crear el
 * intento, consultarlo, subir el comprobante, verificarlo, listarlos, moverlo de estado y atender el webhook del proveedor.
 * Trabajan sobre el controller de filas PLANAS que les pasa el server (asi el mismo calculo sirve para cualquier motor y se
 * puede probar solo).
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un pago de otra app es 404 (nunca se distingue).
 * - Cada cambio de estado deja su evento en el historial y avisa al consumidor (`alCambiarEstado`).
 * - `moverEstado` NO lanza si la transicion no vale: la deja registrada y devuelve el error (lo usa la conciliacion).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import type { z } from "zod";
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ComprobantePago, ContextoPagos, ControladorPagos, DetalleIntento, EstadoPago, EstadoVerificacion, EventoPago, FiltrosPagos, IntentoInput, IntentoPago, PaginaPagos, RespuestaWebhook, ResultadoMoverEstado } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
import { CLASE_COMPROBANTE, CLASE_CREADO, CLASE_ESTADO, CLASE_SIMULADO, CLASE_TRANSICION, CLASE_VERIFICADO, CLASE_WEBHOOK, ESTADO_PAGO_EN_VERIFICACION, ESTADO_PAGO_INICIAL, ESTADO_PAGO_PENDIENTE, LIMITE_CONSULTA, LIMITE_HISTORIAL, LIMITE_PAGINA, METODO_TRANSFERENCIA, MONEDA_DEFECTO, PAGINA_PAGOS_DEFECTO, PREFIJO_COMPROBANTE, PREFIJO_INTENTO, PROVEEDOR_SIMULADO, ZIntentoInput } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
import { comprobanteDe, datosDeIntento, diaDe, eventoDe, eventoPagoDe, intentoDe, objetoDe, proveedorDe, transicionValida, vistaDe, whereDePagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/reglas.ts";

/** La fecha de ahora en ISO (las columnas `datetime` se guardan asi en todos los motores). */
function ahora(): string {
  return new Date().toISOString();
}

/** Un texto aleatorio url-safe (el id interno del intento y su token publico). */
function azar(bytes: number): string {
  const datos = crypto.getRandomValues(new Uint8Array(bytes));
  let s = "";
  for (const b of datos) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Un id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
function idEvento(): string {
  return `${Date.now().toString(36).padStart(9, "0")}${azar(6)}`;
}

/** El mensaje de un error de Zod (el primer problema, con su camino). */
function mensajeDe(e: z.ZodError): string {
  const i = e.issues[0];
  if (!i) return "Datos inválidos";
  const path = i.path.length > 1 ? `${i.path.join(".")}: ` : "";
  return path + i.message;
}

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(mensajeDe(r.error));
  return r.data;
}

/** Inserta o cambia por llave (mezcla con lo que habia) y devuelve la fila final. */
async function guarda(ctrl: ControladorPagos, pk: Record<string, unknown>, datos: Record<string, unknown>): Promise<Record<string, unknown>> {
  const previa = await ctrl.get(pk);
  const final = { ...(previa ?? {}), ...datos, ...pk };
  if (previa) await ctrl.put(final);
  else await ctrl.post(final);
  return final;
}

/** El intento por su id interno. */
async function porIpago(ctx: ContextoPagos, ipago: string): Promise<IntentoPago | null> {
  const fila = await ctx.intentos.get({ ipago });
  return fila ? intentoDe(fila) : null;
}

/** El intento por su token publico (la `referencia`). */
async function porReferencia(ctx: ContextoPagos, referencia: string): Promise<IntentoPago | null> {
  const filas = await ctx.intentos.query({ where: { referencia }, pageSize: 1 });
  const primera = filas[0];
  return primera ? intentoDe(primera) : null;
}

/** El intento por su id interno o, si no, por su token publico (lo que manda el cuerpo). */
export function intentoPorRef(ctx: ContextoPagos, ipago: string | null, referencia: string | null): Promise<IntentoPago | null> {
  if (ipago) return porIpago(ctx, ipago);
  if (!referencia) return Promise.resolve(null);
  return porReferencia(ctx, referencia);
}

/** Los eventos del historial de un pago (en orden de llegada). */
async function historialDe(ctx: ContextoPagos, ipago: string): Promise<EventoPago[]> {
  const filas = await ctx.eventos.query({ where: { ipago }, orderBy: "id", pageSize: LIMITE_HISTORIAL });
  return filas.map((f) => eventoPagoDe(f));
}

/** Un evento del historial del pago. */
async function anota(ctx: ContextoPagos, intento: IntentoPago, clase: string, anterior: EstadoPago | null, estado: EstadoPago | null, datos?: unknown): Promise<EventoPago> {
  const creado = await ctx.eventos.post({ id: idEvento(), iapp: intento.iapp, ipago: intento.ipago, clase, estadoAnterior: anterior, estado, datos: datos ?? null, fhcre: ahora() });
  return eventoPagoDe(creado);
}

/** Escribe el estado nuevo del pago y deja su evento en el historial. */
async function fijaEstado(ctx: ContextoPagos, intento: IntentoPago, nuevo: EstadoPago, clase: string, anterior: EstadoPago | null, datos?: unknown): Promise<IntentoPago> {
  const guardado = intentoDe(await guarda(ctx.intentos, { ipago: intento.ipago }, { estado: nuevo, fhact: ahora() }));
  await anota(ctx, guardado, clase, anterior, nuevo, datos);
  return guardado;
}

/** Mueve el pago de estado (valida la transicion), deja el evento y avisa al consumidor. */
async function cambiaEstado(ctx: ContextoPagos, intento: IntentoPago, nuevo: EstadoPago, clase: string, datos?: unknown): Promise<IntentoPago> {
  if (intento.estado === nuevo) return intento;
  if (!transicionValida(intento.estado, nuevo)) throw new ValidationError(`No se puede pasar de «${intento.estado}» a «${nuevo}»`);
  const guardado = await fijaEstado(ctx, intento, nuevo, clase, intento.estado, datos);
  await ctx.avisar?.(guardado, intento.estado, eventoDe(clase, intento.estado, nuevo, datos));
  return guardado;
}

/** El numero de comprobante de pago de la app (`COM-{fecha}-{secuencia}`): la secuencia es de esa app y ese dia. */
async function numeroComprobante(ctx: ContextoPagos, iapp: string, fecha: string): Promise<string> {
  const prefijo = `${PREFIJO_COMPROBANTE}${fecha}-`;
  const filas = await ctx.intentos.query({ select: ["numero_comprobante"], where: { iapp, numero_comprobante: { like: `${prefijo}%` } }, pageSize: LIMITE_CONSULTA });
  return `${prefijo}${filas.length + 1}`;
}

/** Crea el intento de pago de una app: las instrucciones del metodo, el proveedor si toca y el primer estado. */
export async function crearIntento(ctx: ContextoPagos, iapp: string, input: IntentoInput): Promise<IntentoPago> {
  const d = validado(ZIntentoInput, input);
  const cfg = ctx.cfg;
  const metodo = d.metodo;
  const proveedor = proveedorDe(metodo, d.proveedor, cfg);
  const adaptador = ctx.adaptadores[proveedor];
  if (adaptador && !adaptador.habilitado) throw new ValidationError(`El proveedor «${proveedor}» no esta habilitado: falta la llave en la configuracion`);
  const datos = datosDeIntento(d, iapp, cfg);
  const ipago = `${PREFIJO_INTENTO}${azar(12)}`;
  const referencia = azar(16);
  const numero = await numeroComprobante(ctx, iapp, diaDe(ahora()));
  const creado = await ctx.intentos.post({ ipago, iapp, itiquete: d.itiquete ?? null, monto: d.monto, moneda: d.moneda ?? cfg.moneda ?? MONEDA_DEFECTO, metodo, banco: d.banco ?? null, proveedor, estado: ESTADO_PAGO_INICIAL, referencia, url_pago: null, comprobante: null, jdatos: datos, fhcre: ahora(), fhact: null, medio_pago: null, txn_id: null, fh_pago: null, motivo: null, numero_comprobante: numero });
  let intento = intentoDe(creado);
  let destino: EstadoPago = ESTADO_PAGO_PENDIENTE;
  if (adaptador) {
    const r = await adaptador.crearIntento(intento);
    const jdatos = { ...datos, ...(r.instrucciones ? { instrucciones: r.instrucciones } : {}) };
    const cambios: Record<string, unknown> = { url_pago: r.url_pago ?? null, jdatos, fhact: ahora() };
    if (r.txn_id) cambios["txn_id"] = r.txn_id;
    if (r.medio) cambios["medio_pago"] = r.medio;
    intento = intentoDe(await guarda(ctx.intentos, { ipago }, cambios));
    // El proveedor puede devolver el estado con los datos de la transaccion (`detalle`); si no, solo el estado.
    const detalle = adaptador.detalle ? await adaptador.detalle(r.referencia, r.txn_id ?? null) : null;
    const estado = detalle ? detalle.estado : await adaptador.verificar(r.referencia);
    if (detalle) {
      const mas: Record<string, unknown> = {};
      if (detalle.txn_id) mas["txn_id"] = detalle.txn_id;
      if (detalle.medio) mas["medio_pago"] = detalle.medio;
      if (detalle.fh_pago) mas["fh_pago"] = detalle.fh_pago;
      if (detalle.motivo) mas["motivo"] = detalle.motivo;
      if (Object.keys(mas).length) intento = intentoDe(await guarda(ctx.intentos, { ipago }, mas));
    }
    if (estado === "aprobado" || estado === "rechazado") destino = estado;
  }
  const movido = await fijaEstado(ctx, intento, destino, CLASE_CREADO, null, { metodo, proveedor, monto: intento.monto });
  await ctx.avisar?.(movido, null, eventoDe(CLASE_CREADO, null, destino, { metodo, proveedor, monto: intento.monto }));
  return movido;
}

/** El pago del cliente con su token publico y su historial. */
export async function consultaIntento(ctx: ContextoPagos, referencia: string, iapp: string | null): Promise<DetalleIntento> {
  const intento = await porReferencia(ctx, referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  const eventos = await historialDe(ctx, intento.ipago);
  return { intento: vistaDe(intento), eventos: eventos.map((e) => ({ id: e.id, clase: e.clase, estadoAnterior: e.estadoAnterior, estado: e.estado, fhcre: e.fhcre })) };
}

/** El comprobante del cliente: el pago pasa a `en_verificacion` (lo verifica un admin). */
export async function subirComprobante(ctx: ContextoPagos, referencia: string, comprobante: string, iapp: string | null): Promise<IntentoPago> {
  const intento = await porReferencia(ctx, referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  if (intento.metodo !== METODO_TRANSFERENCIA) throw new ValidationError("Solo un pago por transferencia lleva comprobante");
  if (intento.estado !== "pendiente") throw new HttpError(409, "El pago no esta pendiente de comprobante");
  const guardado = intentoDe(await guarda(ctx.intentos, { ipago: intento.ipago }, { comprobante, fhact: ahora() }));
  await anota(ctx, guardado, CLASE_COMPROBANTE, null, guardado.estado, { comprobante });
  return cambiaEstado(ctx, guardado, ESTADO_PAGO_EN_VERIFICACION, CLASE_ESTADO, { comprobante });
}

/** La verificacion de un admin: aprueba o rechaza el comprobante recibido. */
export async function verificarPago(ctx: ContextoPagos, ipago: string, estado: EstadoVerificacion, nota: string | null, iapp: string | null): Promise<IntentoPago> {
  const intento = await porIpago(ctx, ipago);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  if (intento.estado !== ESTADO_PAGO_EN_VERIFICACION) throw new HttpError(409, "El pago no esta en verificacion");
  return cambiaEstado(ctx, intento, estado, CLASE_VERIFICADO, { nota });
}

/** La pagina de pagos de una app (filtrada). */
export async function listarPagos(ctx: ContextoPagos, iapp: string, filtros: FiltrosPagos = {}): Promise<PaginaPagos> {
  const page = Math.max(1, Math.floor(filtros.page ?? 1));
  const pageSize = Math.min(LIMITE_PAGINA, Math.max(1, Math.floor(filtros.pageSize ?? PAGINA_PAGOS_DEFECTO)));
  const where = whereDePagos(filtros, iapp);
  const todos = await ctx.intentos.query({ select: ["ipago"], where, pageSize: LIMITE_CONSULTA });
  const pagina = await ctx.intentos.query({ where, orderBy: ["-fhcre"], page, pageSize });
  return { pagos: pagina.map((f) => intentoDe(f)), total: todos.length, page, pageSize };
}

/** El aviso del proveedor: se acepta solo con la firma valida y mueve el pago. */
export async function webhookPago(ctx: ContextoPagos, nombre: string, request: Request): Promise<RespuestaWebhook> {
  const adaptador = ctx.adaptadores[nombre];
  if (!adaptador) throw new NotFoundError("Ese proveedor no existe");
  if (!adaptador.habilitado) throw new HttpError(400, `El proveedor «${nombre}» no esta habilitado: falta la llave en la configuracion`);
  const r = await adaptador.webhook(request);
  if (!r) throw new HttpError(401, "Firma invalida");
  const intento = await porReferencia(ctx, r.referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (intento.estado === r.estado) return { referencia: intento.referencia, estado: intento.estado, ipago: intento.ipago };
  if (!transicionValida(intento.estado, r.estado)) {
    if (r.estado === "pendiente") return { referencia: intento.referencia, estado: intento.estado, ipago: intento.ipago };
    throw new ValidationError(`No se puede pasar de «${intento.estado}» a «${r.estado}»`);
  }
  // Los datos de la transaccion que dio el proveedor (medio real, id de transaccion, hora del pago y motivo) se guardan
  // en el intento y quedan tambien en el evento del historial.
  const cambios: Record<string, unknown> = {};
  if (r.medio) cambios["medio_pago"] = r.medio;
  if (r.txn_id) cambios["txn_id"] = r.txn_id;
  if (r.fh_pago) cambios["fh_pago"] = r.fh_pago;
  if (r.motivo) cambios["motivo"] = r.motivo;
  const conDatos = Object.keys(cambios).length ? intentoDe(await guarda(ctx.intentos, { ipago: intento.ipago }, cambios)) : intento;
  const movido = await cambiaEstado(ctx, conDatos, r.estado, CLASE_WEBHOOK, { proveedor: nombre, ...(cambios) });
  return { referencia: movido.referencia, estado: movido.estado, ipago: movido.ipago, txn_id: r.txn_id, medio: r.medio, fh_pago: r.fh_pago, motivo: r.motivo };
}

/** El endpoint de pruebas: fuerza el resultado (el del proveedor simulado o el que diga el consumidor). */
export async function simular(ctx: ContextoPagos, ipago: string, resultado: EstadoVerificacion, iapp: string | null): Promise<IntentoPago> {
  const intento = await porIpago(ctx, ipago);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  ctx.adaptadores[PROVEEDOR_SIMULADO]?.simular?.(intento.referencia, resultado);
  return cambiaEstado(ctx, intento, resultado, CLASE_SIMULADO, { resultado });
}

/** El historial de un pago. */
export function historial(ctx: ContextoPagos, ipago: string): Promise<EventoPago[]> {
  return historialDe(ctx, ipago);
}

/** El historial de un pago por su token publico (con el aislamiento de la app). */
export async function historialIntento(ctx: ContextoPagos, referencia: string, iapp: string | null): Promise<EventoPago[]> {
  const intento = await porReferencia(ctx, referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  return historialDe(ctx, intento.ipago);
}

/**
 * Mueve el pago de estado SIN LANZAR: si la transicion no es valida, la deja registrada en el historial y devuelve
 * `ok: false` con el motivo (para la conciliacion, que no debe caerse por un pago que ya estaba cerrado).
 */
export async function moverEstado(ctx: ContextoPagos, ipago: string, nuevo: EstadoPago, clase: string, datos?: unknown): Promise<ResultadoMoverEstado> {
  const intento = await porIpago(ctx, ipago);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (intento.estado === nuevo) return { ok: true, intento, anterior: intento.estado, error: null };
  if (!transicionValida(intento.estado, nuevo)) {
    const error = `No se puede pasar de «${intento.estado}» a «${nuevo}»`;
    await anota(ctx, intento, CLASE_TRANSICION, intento.estado, nuevo, { error, ...(objetoDe(datos)) });
    return { ok: false, intento, anterior: intento.estado, error };
  }
  const guardado = await fijaEstado(ctx, intento, nuevo, clase, intento.estado, datos);
  await ctx.avisar?.(guardado, intento.estado, eventoDe(clase, intento.estado, nuevo, datos));
  return { ok: true, intento: guardado, anterior: intento.estado, error: null };
}

/** El comprobante de un pago por su token publico (con el aislamiento de la app). */
export async function comprobante(ctx: ContextoPagos, referencia: string, iapp: string | null): Promise<ComprobantePago> {
  const intento = await porReferencia(ctx, referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  return comprobanteDe(intento);
}
