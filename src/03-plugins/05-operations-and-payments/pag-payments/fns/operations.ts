/**
 * fns/operations.ts (plugin `pagos`) — las OPERACIONES del plugin sobre sus dos tablas (intentos y eventos): crear el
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
import type { ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ReceiptPayment, ContextPayments, ControllerPayments, DetailIntento, StatePayment, VerificationState, EventPayment, FiltersPayments, IntentoInput, IntentoPayment, PagePayments, RespuestaWebhook, ResultMoveState } from "../schemas.ts";
import { LIMIT_QUERY, LIMIT_PAGE, CURRENCY_DEFAULT, PREFIX_RECEIPT, ZIntentoInput } from "../schemas.ts";
import { receiptOf, intentData, dayOf, eventOf, paymentEventOf, intentoOf, objectOf, providerOf, validTransition, viewOf, whereOfPayments } from "./policy.ts";

/** La fecha de ahora en ISO (las columnas `datetime` se guardan asi en todos los motores). */
function ahora(): string { return new Date().toISOString(); }

/** Un texto aleatorio url-safe (el id interno del intento y su token publico). */
function azar(bytes: number): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  let s = "";
  for (const b of data) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Un id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
function idEvent(): string { return `${Date.now().toString(36).padStart(9, "0")}${azar(6)}`; }

/** El mensaje de un error de Zod (el primer problema, con su camino). */
function messageOf(e: z.ZodError): string {
  const i = e.issues[0];
  if (!i) return "Datos inválidos";
  const path = i.path.length > 1 ? `${i.path.join(".")}: ` : "";
  return path + i.message;
}

/**
 * Valida con un Zod y lanza 400 con el detalle.
 *
 * El schema se declara como `ZodOf<T>`: la SALIDA de Zod lleva `undefined` en las props opcionales (así las produce
 * `.optional()`) y, con `exactOptionalPropertyTypes`, hay que decirlo. El tipo que sale es `T` (el del repo).
 */
function validado<T>(zod: ZodOf<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(messageOf(r.error));
  return r.data as T;
}

/** Inserta o cambia por llave (mezcla con lo que habia) y devuelve la fila final. */
async function guarda(ctrl: ControllerPayments, pk: Record<string, unknown>, data: Record<string, unknown>): Promise<Record<string, unknown>> {
  const previa = await ctrl.get(pk);
  const final = { ...(previa ?? {}), ...data, ...pk };
  if (previa) await ctrl.put(final);
  else await ctrl.post(final);
  return final;
}

/** El intento por su id interno. */
async function porIpago(ctx: ContextPayments, ipago: string): Promise<IntentoPayment | null> {
  const row = await ctx.intentos.get({ ipago });
  return row ? intentoOf(row) : null;
}

/** El intento por su token publico (la `referencia`). */
async function porReference(ctx: ContextPayments, reference: string): Promise<IntentoPayment | null> {
  const rows = await ctx.intentos.query({ where: { referencia: reference }, pageSize: 1 });
  const primera = rows[0];
  return primera ? intentoOf(primera) : null;
}

/** El intento por su id interno o, si no, por su token publico (lo que manda el cuerpo). */
export async function intentoPorRef(ctx: ContextPayments, ipago: string | null, reference: string | null): Promise<IntentoPayment | null> {
  if (ipago) return await porIpago(ctx, ipago);
  if (!reference) return null;
  return await porReference(ctx, reference);
}

/** Los eventos del historial de un pago (en orden de llegada). */
async function historyOf(ctx: ContextPayments, ipago: string): Promise<EventPayment[]> {
  const rows = await ctx.eventos.query({ where: { ipago }, orderBy: "id", pageSize: 500 });
  return rows.map((f) => paymentEventOf(f));
}

/** Un evento del historial del pago. */
async function anota(ctx: ContextPayments, intento: IntentoPayment, clase: string, previous: StatePayment | null, state: StatePayment | null, data?: unknown): Promise<EventPayment> {
  const creado = await ctx.eventos.post({ id: idEvent(), iapp: intento.iapp, ipago: intento.ipago, clase, estadoAnterior: previous, estado: state, datos: data ?? null, fhcre: ahora() });
  return paymentEventOf(creado);
}

/** Escribe el estado nuevo del pago y deja su evento en el historial. */
async function fijaState(ctx: ContextPayments, intento: IntentoPayment, nuevo: StatePayment, clase: string, previous: StatePayment | null, data?: unknown): Promise<IntentoPayment> {
  const save = intentoOf(await guarda(ctx.intentos, { ipago: intento.ipago }, { estado: nuevo, fhact: ahora() }));
  await anota(ctx, save, clase, previous, nuevo, data);
  return save;
}

/** Mueve el pago de estado (valida la transicion), deja el evento y avisa al consumidor. */
async function cambiaState(ctx: ContextPayments, intento: IntentoPayment, nuevo: StatePayment, clase: string, data?: unknown): Promise<IntentoPayment> {
  if (intento.estado === nuevo) return intento;
  if (!validTransition(intento.estado, nuevo)) throw new ValidationError(`No se puede pasar de «${intento.estado}» a «${nuevo}»`);
  const save = await fijaState(ctx, intento, nuevo, clase, intento.estado, data);
  await ctx.avisar?.(save, intento.estado, eventOf(clase, intento.estado, nuevo, data));
  return save;
}

/** El numero de comprobante de pago de la app (`COM-{fecha}-{secuencia}`): la secuencia es de esa app y ese dia. */
async function numberReceipt(ctx: ContextPayments, iapp: string, date: string): Promise<string> {
  const prefix = `${PREFIX_RECEIPT}${date}-`;
  const rows = await ctx.intentos.query({ select: ["numero_comprobante"], where: { iapp, numero_comprobante: { like: `${prefix}%` } }, pageSize: LIMIT_QUERY });
  return `${prefix}${rows.length + 1}`;
}

/** Crea el intento de pago de una app: las instrucciones del metodo, el proveedor si toca y el primer estado. */
export async function createIntent(ctx: ContextPayments, iapp: string, input: IntentoInput): Promise<IntentoPayment> {
  const d = validado<IntentoInput>(ZIntentoInput, input);
  const cfg = ctx.cfg;
  const method = d.metodo;
  const provider = providerOf(method, d.proveedor, cfg);
  const adapter = ctx.adaptadores[provider];
  if (adapter && !adapter.habilitado) throw new ValidationError(`El proveedor «${provider}» no esta habilitado: falta la llave en la configuracion`);
  const data = intentData(d, iapp, cfg);
  const ipago = `pg_${azar(12)}`;
  const reference = azar(16);
  const number = await numberReceipt(ctx, iapp, dayOf(ahora()));
  const creado = await ctx.intentos.post({ ipago, iapp, itiquete: d.itiquete ?? null, monto: d.monto, moneda: d.moneda ?? cfg.moneda ?? CURRENCY_DEFAULT, metodo: method, banco: d.banco ?? null, proveedor: provider, estado: "creado", referencia: reference, url_pago: null, comprobante: null, jdatos: data, fhcre: ahora(), fhact: null, medio_pago: null, txn_id: null, fh_pago: null, motivo: null, numero_comprobante: number });
  let intento = intentoOf(creado);
  let target: StatePayment = "pendiente";
  if (adapter) {
    const r = await adapter.createIntent(intento);
    const jdatos = { ...data, ...(r.instrucciones ? { instrucciones: r.instrucciones } : {}) };
    const changes: Record<string, unknown> = { url_pago: r.url_pago ?? null, jdatos, fhact: ahora() };
    if (r.txn_id) changes["txn_id"] = r.txn_id;
    if (r.medio) changes["medio_pago"] = r.medio;
    intento = intentoOf(await guarda(ctx.intentos, { ipago }, changes));
    // El proveedor puede devolver el estado con los datos de la transaccion (`detalle`); si no, solo el estado.
    const detail = adapter.detalle ? await adapter.detalle(r.referencia, r.txn_id ?? null) : null;
    const state = detail ? detail.estado : await adapter.verificar(r.referencia);
    if (detail) {
      const mas: Record<string, unknown> = {};
      if (detail.txn_id) mas["txn_id"] = detail.txn_id;
      if (detail.medio) mas["medio_pago"] = detail.medio;
      if (detail.fh_pago) mas["fh_pago"] = detail.fh_pago;
      if (detail.motivo) mas["motivo"] = detail.motivo;
      if (Object.keys(mas).length) intento = intentoOf(await guarda(ctx.intentos, { ipago }, mas));
    }
    if (state === "aprobado" || state === "rechazado") target = state;
  }
  const movido = await fijaState(ctx, intento, target, "creado", null, { metodo: method, proveedor: provider, monto: intento.monto });
  await ctx.avisar?.(movido, null, eventOf("creado", null, target, { metodo: method, proveedor: provider, monto: intento.monto }));
  return movido;
}

/** El pago del cliente con su token publico y su historial. */
export async function queryIntent(ctx: ContextPayments, reference: string, iapp: string | null): Promise<DetailIntento> {
  const intento = await porReference(ctx, reference);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  const events = await historyOf(ctx, intento.ipago);
  return { intento: viewOf(intento), eventos: events.map((e) => ({ id: e.id, clase: e.clase, estadoAnterior: e.estadoAnterior, estado: e.estado, fhcre: e.fhcre })) };
}

/** El comprobante del cliente: el pago pasa a `en_verificacion` (lo verifica un admin). */
export async function uploadReceipt(ctx: ContextPayments, reference: string, comprobante: string, iapp: string | null): Promise<IntentoPayment> {
  const intento = await porReference(ctx, reference);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  if (intento.metodo !== "transferencia") throw new ValidationError("Solo un pago por transferencia lleva comprobante");
  if (intento.estado !== "pendiente") throw new HttpError(409, "El pago no esta pendiente de comprobante");
  const save = intentoOf(await guarda(ctx.intentos, { ipago: intento.ipago }, { comprobante, fhact: ahora() }));
  await anota(ctx, save, "comprobante", null, save.estado, { comprobante });
  return await cambiaState(ctx, save, "en_verificacion", "estado", { comprobante });
}
/** @deprecated Renombrado a `uploadReceipt` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const subirComprobante = uploadReceipt;


/** La verificacion de un admin: aprueba o rechaza el comprobante recibido. */
export async function verifyPayment(ctx: ContextPayments, ipago: string, state: VerificationState, note: string | null, iapp: string | null): Promise<IntentoPayment> {
  const intento = await porIpago(ctx, ipago);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  if (intento.estado !== "en_verificacion") throw new HttpError(409, "El pago no esta en verificacion");
  return await cambiaState(ctx, intento, state, "verificado", { nota: note });
}
/** @deprecated Renombrado a `verifyPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const verificarPago = verifyPayment;


/** La pagina de pagos de una app (filtrada). */
export async function listPayments(ctx: ContextPayments, iapp: string, filters: FiltersPayments = {}): Promise<PagePayments> {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(LIMIT_PAGE, Math.max(1, Math.floor(filters.pageSize ?? 50)));
  const where = whereOfPayments(filters, iapp);
  const todos = await ctx.intentos.query({ select: ["ipago"], where, pageSize: LIMIT_QUERY });
  const pagina = await ctx.intentos.query({ where, orderBy: ["-fhcre"], page, pageSize });
  return { pagos: pagina.map((f) => intentoOf(f)), total: todos.length, page, pageSize };
}

/** El aviso del proveedor: se acepta solo con la firma valida y mueve el pago. */
export async function webhookPayment(ctx: ContextPayments, name: string, request: Request): Promise<RespuestaWebhook> {
  const adapter = ctx.adaptadores[name];
  if (!adapter) throw new NotFoundError("Ese proveedor no existe");
  if (!adapter.habilitado) throw new HttpError(400, `El proveedor «${name}» no esta habilitado: falta la llave en la configuracion`);
  const r = await adapter.webhook(request);
  if (!r) throw new HttpError(401, "Firma invalida");
  const intento = await porReference(ctx, r.referencia);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (intento.estado === r.estado) return { referencia: intento.referencia, estado: intento.estado, ipago: intento.ipago };
  if (!validTransition(intento.estado, r.estado)) {
    if (r.estado === "pendiente") return { referencia: intento.referencia, estado: intento.estado, ipago: intento.ipago };
    throw new ValidationError(`No se puede pasar de «${intento.estado}» a «${r.estado}»`);
  }
  // Los datos de la transaccion que dio el proveedor (medio real, id de transaccion, hora del pago y motivo) se guardan
  // en el intento y quedan tambien en el evento del historial.
  const changes: Record<string, unknown> = {};
  if (r.medio) changes["medio_pago"] = r.medio;
  if (r.txn_id) changes["txn_id"] = r.txn_id;
  if (r.fh_pago) changes["fh_pago"] = r.fh_pago;
  if (r.motivo) changes["motivo"] = r.motivo;
  const conData = Object.keys(changes).length ? intentoOf(await guarda(ctx.intentos, { ipago: intento.ipago }, changes)) : intento;
  const movido = await cambiaState(ctx, conData, r.estado, "webhook", { proveedor: name, ...(changes) });
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  return { referencia: movido.referencia, estado: movido.estado, ipago: movido.ipago, ...(r.txn_id === undefined ? {} : { txn_id: r.txn_id }), ...(r.medio === undefined ? {} : { medio: r.medio }), ...(r.fh_pago === undefined ? {} : { fh_pago: r.fh_pago }), ...(r.motivo === undefined ? {} : { motivo: r.motivo }) };
}
/** @deprecated Renombrado a `webhookPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const webhookPago = webhookPayment;


/** El endpoint de pruebas: fuerza el resultado (el del proveedor simulado o el que diga el consumidor). */
export async function simulate(ctx: ContextPayments, ipago: string, result: VerificationState, iapp: string | null): Promise<IntentoPayment> {
  const intento = await porIpago(ctx, ipago);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  ctx.adaptadores["simulado"]?.simular?.(intento.referencia, result);
  return await cambiaState(ctx, intento, result, "simulado", { resultado: result });
}
/** @deprecated Renombrado a `simulate` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const simular = simulate;


/** El historial de un pago. */
export async function history(ctx: ContextPayments, ipago: string): Promise<EventPayment[]> {
  return await historyOf(ctx, ipago);
}
/** @deprecated Renombrado a `history` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const historial = history;


/** El historial de un pago por su token publico (con el aislamiento de la app). */
export async function historyIntento(ctx: ContextPayments, reference: string, iapp: string | null): Promise<EventPayment[]> {
  const intento = await porReference(ctx, reference);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  return await historyOf(ctx, intento.ipago);
}
/** @deprecated Renombrado a `historyIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const historialIntento = historyIntento;


/**
 * Mueve el pago de estado SIN LANZAR: si la transicion no es valida, la deja registrada en el historial y devuelve
 * `ok: false` con el motivo (para la conciliacion, que no debe caerse por un pago que ya estaba cerrado).
 */
export async function moveState(ctx: ContextPayments, ipago: string, nuevo: StatePayment, clase: string, data?: unknown): Promise<ResultMoveState> {
  const intento = await porIpago(ctx, ipago);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (intento.estado === nuevo) return { ok: true, intento, anterior: intento.estado, error: null };
  if (!validTransition(intento.estado, nuevo)) {
    const error = `No se puede pasar de «${intento.estado}» a «${nuevo}»`;
    await anota(ctx, intento, "transicion", intento.estado, nuevo, { error, ...(objectOf(data)) });
    return { ok: false, intento, anterior: intento.estado, error };
  }
  const save = await fijaState(ctx, intento, nuevo, clase, intento.estado, data);
  await ctx.avisar?.(save, intento.estado, eventOf(clase, intento.estado, nuevo, data));
  return { ok: true, intento: save, anterior: intento.estado, error: null };
}
/** @deprecated Renombrado a `moveState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const moverEstado = moveState;


/** El comprobante de un pago por su token publico (con el aislamiento de la app). */
export async function comprobante(ctx: ContextPayments, reference: string, iapp: string | null): Promise<ReceiptPayment> {
  const intento = await porReference(ctx, reference);
  if (!intento) throw new NotFoundError("Ese pago no existe");
  if (iapp && iapp !== intento.iapp) throw new NotFoundError("Ese pago no existe");
  return receiptOf(intento);
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createIntent` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const createIntento = createIntent
/** @deprecated Renombrado a `createIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearIntento = createIntento;
;
/** @deprecated Renombrado a `queryIntent` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const queryIntento = queryIntent
/** @deprecated Renombrado a `queryIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const consultaIntento = queryIntento;
;
/** @deprecated Renombrado a `listPayments` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarPagos = listPayments;
