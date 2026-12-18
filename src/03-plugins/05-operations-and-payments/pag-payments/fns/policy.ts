/**
 * fns/policy.ts (plugin `pagos`) — la LÓGICA pura del plugin: que proveedor va, que instrucciones lleva el pago, como se ve
 * un intento, como se arma su comprobante y que transiciones de estado valen. Sin base de datos y sin red: solo decide,
 * transforma y deriva. Las operaciones sobre las tablas viven en `fns/operations.ts`; los adaptadores, en `fns/providers.ts`.
 *
 * - El AISLAMIENTO: la app sale de la cabecera `x-app` o de la claim `iapp` de la sesion (sin app, no hay pagos).
 * - El PROVEEDOR: el que pidio el consumidor o, si no, el de defecto del metodo (`tarjeta` -> el de `cfg.proveedorTarjeta`).
 * - Las INSTRUCCIONES: las de la cuenta de la app (transferencia) o el canal acordado (efectivo).
 * - La MAQUINA DE ESTADOS: las transiciones validas son las de `TRANSICIONES_PAGO` (las mismas para todos los metodos).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ReceiptPayment, ConceptPayment, AccountPayment, StatePayment, EventPayment, EventPaymentChange, FiltersPayments, IntentoInput, IntentoPayment, MethodPayment, NameProvider, PaymentsConfig, ViewIntento } from "../schemas.ts";
import { CHANNEL_EFECTIVO_DEFAULT, STATE_PASADELA, MAP_STATE_PAYMENT, PROVIDER_MANUAL, PROVIDER_CARD_DEFAULT, TRANSITIONS_PAYMENT } from "../schemas.ts";

/** El estado interno de un pago segun la palabra del proveedor (null si no se conoce). */
export function stateOf(text: string): StatePayment | null {
  return MAP_STATE_PAYMENT[text.trim().toLowerCase()] ?? null;
}

/** Un objeto JSON de un valor cualquiera (vacio si no es un objeto). */
export function objectOf(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Texto de un valor JSON (vacio si no es texto). */
export function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}
/** @deprecated Renombrado a `textOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const textoDe = textOf;


/** Un numero de un valor JSON (null si no es numero). */
export function numberOf(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
/** @deprecated Renombrado a `numberOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const numeroDe = numberOf;


/** La fecha de una fila en ISO (el motor puede devolver texto o Date). */
export function dateIso(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  return String(v);
}
/** @deprecated Renombrado a `dateIso` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fechaIso = dateIso;


/** La app de la peticion: la cabecera `x-app` o la claim `iapp` de la sesion (null si no hay ninguna). */
export function appOf(header: string, claim: unknown): string | null {
  const ofHeader = header.trim();
  if (ofHeader) return ofHeader.slice(0, 40);
  const ofClaim = textOf(claim).trim();
  return ofClaim ? ofClaim.slice(0, 40) : null;
}
/** @deprecated Renombrado a `appOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const appDe = appOf;


/** La cuenta que recibe las transferencias de una app (la de la app o la de defecto). */
export function accountOf(cfg: PaymentsConfig, iapp: string): AccountPayment | null {
  return cfg.cuentas?.[iapp] ?? cfg.cuentaPorDefecto ?? null;
}
/** @deprecated Renombrado a `accountOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cuentaDe = accountOf;


/** Las instrucciones de una transferencia: los datos de la cuenta configurada. */
export function instructionsOf(account: AccountPayment): string {
  if (account.instrucciones) return account.instrucciones;
  const data = [account.banco ? `banco ${account.banco}` : "", account.tipo ?? "", account.numero ?? "", account.titular ? `a nombre de ${account.titular}` : ""].filter((x) => x !== "");
  if (!data.length) return "Pide al comercio los datos de la cuenta para transferir";
  return `Transfiere a la cuenta ${data.join(" ")}`;
}

/** El canal de un pago en efectivo, como se le dice al cliente. */
export function paymentChannel(channel: string): string {
  const c = channel.trim().toLowerCase();
  if (c === "whatsapp") return "WhatsApp";
  if (c === "telegram") return "Telegram";
  if (c === "sms") return "SMS";
  return channel.trim();
}

/** El proveedor de un metodo: el que pidio el consumidor o el de defecto del metodo. */
export function providerOf(method: MethodPayment, pedido: NameProvider | undefined, cfg: PaymentsConfig): NameProvider {
  if (pedido) return pedido;
  if (method === "tarjeta") return cfg.proveedorTarjeta ?? PROVIDER_CARD_DEFAULT;
  return PROVIDER_MANUAL;
}
/** @deprecated Renombrado a `providerOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const proveedorDe = providerOf;


/** Los estados a los que se puede pasar desde un estado. */
export function nextStates(state: StatePayment): readonly string[] { return TRANSITIONS_PAYMENT[state] ?? []; }

/** ¿Se puede pasar de un estado a otro? */
export function validTransition(state: StatePayment, nuevo: StatePayment): boolean {
  return nextStates(state).includes(nuevo);
}

/** El evento de un cambio de estado (lo que recibe el consumidor con el aviso). */
export function eventOf(clase: string, previous: StatePayment | null, state: StatePayment, data?: unknown): EventPaymentChange {
  return { clase, estadoAnterior: previous, estado: state, datos: data ?? null };
}

/** El intento de una fila plana de `pag_intentos` (la tabla como la ve la logica). */
export function intentoOf(row: Record<string, unknown>): IntentoPayment {
  return {
    ipago: textOf(row["ipago"]),
    iapp: textOf(row["iapp"]),
    itiquete: textOf(row["itiquete"]) || null,
    monto: numberOf(row["monto"]) ?? 0,
    moneda: textOf(row["moneda"]),
    metodo: textOf(row["metodo"]) as MethodPayment,
    banco: textOf(row["banco"]) || null,
    proveedor: textOf(row["proveedor"]) as NameProvider,
    estado: textOf(row["estado"]) as StatePayment,
    referencia: textOf(row["referencia"]),
    url_pago: textOf(row["url_pago"]) || null,
    comprobante: textOf(row["comprobante"]) || null,
    jdatos: row["jdatos"] ?? null,
    medio_pago: textOf(row["medio_pago"]) || null,
    txn_id: textOf(row["txn_id"]) || null,
    fh_pago: textOf(row["fh_pago"]) || null,
    motivo: textOf(row["motivo"]) || null,
    numero_comprobante: textOf(row["numero_comprobante"]) || null,
    fhcre: dateIso(row["fhcre"]),
    fhact: dateIso(row["fhact"]) || null,
  };
}
/** @deprecated Renombrado a `intentoOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const intentoDe = intentoOf;


/** Un evento del historial a partir de su fila plana (la tabla `pag_eventos` como la ve la logica). */
export function paymentEventOf(row: Record<string, unknown>): EventPayment {
  return {
    id: textOf(row["id"]),
    iapp: textOf(row["iapp"]),
    ipago: textOf(row["ipago"]),
    clase: textOf(row["clase"]),
    estadoAnterior: (textOf(row["estadoAnterior"]) || null) as StatePayment | null,
    estado: (textOf(row["estado"]) || null) as StatePayment | null,
    datos: row["datos"] ?? null,
    fhcre: dateIso(row["fhcre"]),
  };
}

/** El intento como lo ve el cliente (sin los datos internos) con las instrucciones del metodo. */
export function viewOf(intento: IntentoPayment): ViewIntento {
  const instructions = textOf(objectOf(intento.jdatos)["instrucciones"]);
  return { ipago: intento.ipago, iapp: intento.iapp, itiquete: intento.itiquete, monto: intento.monto, moneda: intento.moneda, metodo: intento.metodo, banco: intento.banco, proveedor: intento.proveedor, estado: intento.estado, referencia: intento.referencia, url_pago: intento.url_pago, comprobante: intento.comprobante, instrucciones: instructions || null, medio_pago: intento.medio_pago, fh_pago: intento.fh_pago, motivo: intento.motivo, fhcre: intento.fhcre, fhact: intento.fhact };
}

/** La fecha del dia (sin hora) para el numero del comprobante. */
export function dayOf(date: string): string { return date.slice(0, 10).replace(/-/g, ""); }
/** @deprecated Renombrado a `dayOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const diaDe = dayOf;


/** Los conceptos del comprobante: los que dio el consumidor o, si no hay, uno con la descripcion y el monto. */
export function conceptsOf(intento: IntentoPayment): ConceptPayment[] {
  const data = objectOf(intento.jdatos);
  const items = data["items"];
  if (Array.isArray(items) && items.length) return items as ConceptPayment[];
  const description = textOf(data["descripcion"]) || `Pago ${intento.referencia}`;
  return [{ nombre: description, cantidad: 1, valor_unitario: intento.monto, valor_total: intento.monto }];
}
/** @deprecated Renombrado a `conceptsOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const conceptosDe = conceptsOf;


/**
 * El COMPROBANTE de pago: numero, fecha, empresa, cliente, conceptos con cantidad y valor, subtotal, comision (y quien la
 * asume), total, neto de la empresa, estado y referencia. No es una factura DIAN (no hay NIT ni direccion: no se inventan)
 * y su texto esta listo para WhatsApp.
 */
export function receiptOf(intento: IntentoPayment): ReceiptPayment {
  const data = objectOf(intento.jdatos);
  const concepts = conceptsOf(intento);
  const dinero = objectOf(data["dinero"]);
  const bruto = numberOf(dinero["bruto"]) ?? intento.monto;
  const comision = numberOf(dinero["comision"]) ?? 0;
  const neto = numberOf(dinero["neto"]) ?? bruto - comision;
  const asume = textOf(dinero["asume_comision"]);
  const asumeComision = asume === "empresa" ? "empresa" : asume === "cliente" ? "cliente" : null;
  const company = { iapp: intento.iapp, nombre: textOf(objectOf(data["empresa"])["nombre"]) || null };
  const clientData = objectOf(data["cliente"]);
  const phone = textOf(clientData["telefono"]) || null;
  const nameClient = textOf(clientData["nombre"]) || null;
  const client = phone || nameClient ? { telefono: phone, nombre: nameClient } : null;
  const subtotal = concepts.reduce((suma, c) => suma + (numberOf(c.valor_total) ?? 0), 0);
  const date = intento.fh_pago ?? intento.fhcre;
  const lines = [
    "Comprobante de pago",
    `Numero: ${intento.numero_comprobante || "-"}`,
    `Fecha: ${date}`,
    `Empresa: ${company.nombre ?? intento.iapp}`,
    client ? `Cliente: ${client.nombre ?? client.telefono}` : "",
    "Conceptos:",
    ...concepts.map((c) => `- ${c.cantidad} x ${c.nombre} = ${c.valor_total}`),
    `Subtotal: ${subtotal}`,
    `Comision: ${comision}${asumeComision ? ` (la asume el ${asumeComision})` : ""}`,
    `Total: ${bruto}`,
    `Estado: ${STATE_PASADELA[intento.estado]}`,
    `Referencia: ${intento.referencia}`,
  ].filter((line) => line !== "");
  return {
    numero: intento.numero_comprobante ?? "",
    fecha: date,
    empresa: company,
    cliente: client,
    referencia: intento.referencia,
    estado: intento.estado,
    estado_pago: STATE_PASADELA[intento.estado],
    conceptos: concepts,
    subtotal,
    comision,
    asume_comision: asumeComision,
    total: bruto,
    neto_empresa: neto,
    medio_pago: intento.medio_pago,
    txn_id: intento.txn_id,
    fh_pago: intento.fh_pago,
    texto: lines.join("\n"),
  };
}
/** @deprecated Renombrado a `receiptOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const comprobanteDe = receiptOf;


/** La descripcion del intento (lo que el consumidor puso al crearlo). */
export function descriptionOf(intento: IntentoPayment): string {
  const data = objectOf(intento.jdatos);
  return textOf(data["descripcion"]) || `Pago ${intento.referencia}`;
}

/**
 * Los datos del intento nuevo (lo que va en `jdatos`): las instrucciones, la cuenta o el canal y los datos de la factura
 * (conceptos, empresa, cliente y desglose del dinero). Sin cuenta de transferencia, la app no puede cobrar por transferencia.
 */
export function intentData(d: IntentoInput, iapp: string, cfg: PaymentsConfig): Record<string, unknown> {
  const data: Record<string, unknown> = { descripcion: d.descripcion ?? null };
  if (d.metodo === "transferencia") {
    const account = accountOf(cfg, iapp);
    if (!account) throw new ValidationError(`La app «${iapp}» no tiene cuenta de transferencia configurada`);
    data["cuenta"] = account;
    data["instrucciones"] = instructionsOf(account);
  }
  if (d.metodo === "efectivo") {
    const channel = cfg.canalEfectivo ?? CHANNEL_EFECTIVO_DEFAULT;
    data["canal"] = channel;
    data["instrucciones"] = `se acuerda por ${paymentChannel(channel)}`;
  }
  if (d.items?.length) data["items"] = d.items;
  if (d.empresa) data["empresa"] = d.empresa;
  if (d.cliente) data["cliente"] = d.cliente;
  if (d.dinero) data["dinero"] = d.dinero;
  return data;
}

/** La fecha de un filtro (solo el dia: se usa todo el dia, de 00:00 a 23:59:59). */
export function dateOfFilter(text: string, end: boolean): string {
  const t = text.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t}T${end ? "23:59:59.999" : "00:00:00.000"}Z`;
  return t;
}
/** @deprecated Renombrado a `dateOfFilter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fechaDeFiltro = dateOfFilter;


/** Los filtros de la lista a partir de la query HTTP. */
export function filtersOf(query: URLSearchParams): FiltersPayments {
  const text = (k: string): string | undefined => query.get(k) ?? undefined;
  const number = (k: string): number | undefined => {
    const n = Number(query.get(k));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const state = text("estado");
  const method = text("metodo");
  const provider = text("proveedor");
  const itiquete = text("itiquete");
  const desde = text("desde");
  const hasta = text("hasta");
  const page = number("page");
  const pageSize = number("pageSize");
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  return { ...(state === undefined ? {} : { estado: state as StatePayment }), ...(method === undefined ? {} : { metodo: method as MethodPayment }), ...(provider === undefined ? {} : { proveedor: provider as NameProvider }), ...(itiquete === undefined ? {} : { itiquete }), ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }), ...(page === undefined ? {} : { page }), ...(pageSize === undefined ? {} : { pageSize }) };
}
/** @deprecated Renombrado a `filtersOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtrosDe = filtersOf;


/** El filtro de la lista de pagos de una app (aislada por `iapp`; `desde`/`hasta` filtran por la fecha de creacion). */
export function whereOfPayments(filters: FiltersPayments, iapp: string): Record<string, unknown> {
  const where: Record<string, unknown> = { iapp };
  if (filters.estado) where["estado"] = filters.estado;
  if (filters.metodo) where["metodo"] = filters.metodo;
  if (filters.proveedor) where["proveedor"] = filters.proveedor;
  if (filters.itiquete) where["itiquete"] = filters.itiquete;
  if (filters.desde || filters.hasta) {
    const rango: Record<string, unknown> = {};
    if (filters.desde) rango["gte"] = dateOfFilter(filters.desde, false);
    if (filters.hasta) rango["lte"] = dateOfFilter(filters.hasta, true);
    where["fhcre"] = rango;
  }
  return where;
}
/** @deprecated Renombrado a `whereOfPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const whereDePagos = whereOfPayments;


/** Quita las claves vacias (una query `?x=undefined` romperia el filtro) y vuelve texto el resto. */
export function cleanQuery(q: Record<string, string | number | undefined> | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `stateOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadoDe = stateOf;
/** @deprecated Renombrado a `objectOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const objetoDe = objectOf;
/** @deprecated Renombrado a `instructionsOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const instruccionesDe = instructionsOf;
/** @deprecated Renombrado a `paymentChannel` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const channelOfPayment = paymentChannel
/** @deprecated Renombrado a `channelOfPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const canalDePago = channelOfPayment;
;
/** @deprecated Renombrado a `nextStates` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const statesSiguientes = nextStates
/** @deprecated Renombrado a `statesSiguientes` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadosSiguientes = statesSiguientes;
;
/** @deprecated Renombrado a `validTransition` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const transitionValida = validTransition
/** @deprecated Renombrado a `transitionValida` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const transicionValida = transitionValida;
;
/** @deprecated Renombrado a `eventOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventoDe = eventOf;
/** @deprecated Renombrado a `paymentEventOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventPaymentOf = paymentEventOf
/** @deprecated Renombrado a `eventPaymentOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventoPagoDe = eventPaymentOf;
;
/** @deprecated Renombrado a `viewOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistaDe = viewOf;
/** @deprecated Renombrado a `descriptionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const descripcionDe = descriptionOf;
/** @deprecated Renombrado a `intentData` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const dataOfIntento = intentData
/** @deprecated Renombrado a `dataOfIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const datosDeIntento = dataOfIntento;
;
/** @deprecated Renombrado a `cleanQuery` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const queryClean = cleanQuery
/** @deprecated Renombrado a `queryClean` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const consultaLimpia = queryClean;
;
