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
import type { ComprobantePago, ConceptoPago, CuentaPago, EstadoPago, EventoPago, EventoPagoCambio, FiltrosPagos, IntentoInput, IntentoPago, MetodoPago, NombreProveedor, PagosConfig, VistaIntento } from "../schemas.ts";
import { CANAL_EFECTIVO_DEFECTO, ESTADO_PASADELA, MAPA_ESTADO_PAGO, PROVEEDOR_MANUAL, PROVEEDOR_TARJETA_DEFECTO, TRANSICIONES_PAGO } from "../schemas.ts";

/** El estado interno de un pago segun la palabra del proveedor (null si no se conoce). */
export function stateOf(texto: string): EstadoPago | null {
  return MAPA_ESTADO_PAGO[texto.trim().toLowerCase()] ?? null;
}

/** Un objeto JSON de un valor cualquiera (vacio si no es un objeto). */
export function objectOf(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Texto de un valor JSON (vacio si no es texto). */
export function textoDe(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

/** Un numero de un valor JSON (null si no es numero). */
export function numeroDe(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** La fecha de una fila en ISO (el motor puede devolver texto o Date). */
export function fechaIso(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

/** La app de la peticion: la cabecera `x-app` o la claim `iapp` de la sesion (null si no hay ninguna). */
export function appDe(cabecera: string, claim: unknown): string | null {
  const deCabecera = cabecera.trim();
  if (deCabecera) return deCabecera.slice(0, 40);
  const deClaim = textoDe(claim).trim();
  return deClaim ? deClaim.slice(0, 40) : null;
}

/** La cuenta que recibe las transferencias de una app (la de la app o la de defecto). */
export function cuentaDe(cfg: PagosConfig, iapp: string): CuentaPago | null {
  return cfg.cuentas?.[iapp] ?? cfg.cuentaPorDefecto ?? null;
}

/** Las instrucciones de una transferencia: los datos de la cuenta configurada. */
export function instructionsOf(cuenta: CuentaPago): string {
  if (cuenta.instrucciones) return cuenta.instrucciones;
  const datos = [cuenta.banco ? `banco ${cuenta.banco}` : "", cuenta.tipo ?? "", cuenta.numero ?? "", cuenta.titular ? `a nombre de ${cuenta.titular}` : ""].filter((x) => x !== "");
  if (!datos.length) return "Pide al comercio los datos de la cuenta para transferir";
  return `Transfiere a la cuenta ${datos.join(" ")}`;
}

/** El canal de un pago en efectivo, como se le dice al cliente. */
export function paymentChannel(canal: string): string {
  const c = canal.trim().toLowerCase();
  if (c === "whatsapp") return "WhatsApp";
  if (c === "telegram") return "Telegram";
  if (c === "sms") return "SMS";
  return canal.trim();
}

/** El proveedor de un metodo: el que pidio el consumidor o el de defecto del metodo. */
export function proveedorDe(metodo: MetodoPago, pedido: NombreProveedor | undefined, cfg: PagosConfig): NombreProveedor {
  if (pedido) return pedido;
  if (metodo === "tarjeta") return cfg.proveedorTarjeta ?? PROVEEDOR_TARJETA_DEFECTO;
  return PROVEEDOR_MANUAL;
}

/** Los estados a los que se puede pasar desde un estado. */
export function nextStates(estado: EstadoPago): readonly string[] { return TRANSICIONES_PAGO[estado] ?? []; }

/** ¿Se puede pasar de un estado a otro? */
export function validTransition(estado: EstadoPago, nuevo: EstadoPago): boolean {
  return nextStates(estado).includes(nuevo);
}

/** El evento de un cambio de estado (lo que recibe el consumidor con el aviso). */
export function eventOf(clase: string, anterior: EstadoPago | null, estado: EstadoPago, datos?: unknown): EventoPagoCambio {
  return { clase, estadoAnterior: anterior, estado, datos: datos ?? null };
}

/** El intento de una fila plana de `pag_intentos` (la tabla como la ve la logica). */
export function intentoDe(fila: Record<string, unknown>): IntentoPago {
  return {
    ipago: textoDe(fila["ipago"]),
    iapp: textoDe(fila["iapp"]),
    itiquete: textoDe(fila["itiquete"]) || null,
    monto: numeroDe(fila["monto"]) ?? 0,
    moneda: textoDe(fila["moneda"]),
    metodo: textoDe(fila["metodo"]) as MetodoPago,
    banco: textoDe(fila["banco"]) || null,
    proveedor: textoDe(fila["proveedor"]) as NombreProveedor,
    estado: textoDe(fila["estado"]) as EstadoPago,
    referencia: textoDe(fila["referencia"]),
    url_pago: textoDe(fila["url_pago"]) || null,
    comprobante: textoDe(fila["comprobante"]) || null,
    jdatos: fila["jdatos"] ?? null,
    medio_pago: textoDe(fila["medio_pago"]) || null,
    txn_id: textoDe(fila["txn_id"]) || null,
    fh_pago: textoDe(fila["fh_pago"]) || null,
    motivo: textoDe(fila["motivo"]) || null,
    numero_comprobante: textoDe(fila["numero_comprobante"]) || null,
    fhcre: fechaIso(fila["fhcre"]),
    fhact: fechaIso(fila["fhact"]) || null,
  };
}

/** Un evento del historial a partir de su fila plana (la tabla `pag_eventos` como la ve la logica). */
export function paymentEventOf(fila: Record<string, unknown>): EventoPago {
  return {
    id: textoDe(fila["id"]),
    iapp: textoDe(fila["iapp"]),
    ipago: textoDe(fila["ipago"]),
    clase: textoDe(fila["clase"]),
    estadoAnterior: (textoDe(fila["estadoAnterior"]) || null) as EstadoPago | null,
    estado: (textoDe(fila["estado"]) || null) as EstadoPago | null,
    datos: fila["datos"] ?? null,
    fhcre: fechaIso(fila["fhcre"]),
  };
}

/** El intento como lo ve el cliente (sin los datos internos) con las instrucciones del metodo. */
export function viewOf(intento: IntentoPago): VistaIntento {
  const instrucciones = textoDe(objectOf(intento.jdatos)["instrucciones"]);
  return { ipago: intento.ipago, iapp: intento.iapp, itiquete: intento.itiquete, monto: intento.monto, moneda: intento.moneda, metodo: intento.metodo, banco: intento.banco, proveedor: intento.proveedor, estado: intento.estado, referencia: intento.referencia, url_pago: intento.url_pago, comprobante: intento.comprobante, instrucciones: instrucciones || null, medio_pago: intento.medio_pago, fh_pago: intento.fh_pago, motivo: intento.motivo, fhcre: intento.fhcre, fhact: intento.fhact };
}

/** La fecha del dia (sin hora) para el numero del comprobante. */
export function diaDe(fecha: string): string { return fecha.slice(0, 10).replace(/-/g, ""); }

/** Los conceptos del comprobante: los que dio el consumidor o, si no hay, uno con la descripcion y el monto. */
export function conceptosDe(intento: IntentoPago): ConceptoPago[] {
  const datos = objectOf(intento.jdatos);
  const items = datos["items"];
  if (Array.isArray(items) && items.length) return items as ConceptoPago[];
  const descripcion = textoDe(datos["descripcion"]) || `Pago ${intento.referencia}`;
  return [{ nombre: descripcion, cantidad: 1, valor_unitario: intento.monto, valor_total: intento.monto }];
}

/**
 * El COMPROBANTE de pago: numero, fecha, empresa, cliente, conceptos con cantidad y valor, subtotal, comision (y quien la
 * asume), total, neto de la empresa, estado y referencia. No es una factura DIAN (no hay NIT ni direccion: no se inventan)
 * y su texto esta listo para WhatsApp.
 */
export function comprobanteDe(intento: IntentoPago): ComprobantePago {
  const datos = objectOf(intento.jdatos);
  const conceptos = conceptosDe(intento);
  const dinero = objectOf(datos["dinero"]);
  const bruto = numeroDe(dinero["bruto"]) ?? intento.monto;
  const comision = numeroDe(dinero["comision"]) ?? 0;
  const neto = numeroDe(dinero["neto"]) ?? bruto - comision;
  const asume = textoDe(dinero["asume_comision"]);
  const asumeComision = asume === "empresa" ? "empresa" : asume === "cliente" ? "cliente" : null;
  const empresa = { iapp: intento.iapp, nombre: textoDe(objectOf(datos["empresa"])["nombre"]) || null };
  const clienteDatos = objectOf(datos["cliente"]);
  const telefono = textoDe(clienteDatos["telefono"]) || null;
  const nombreCliente = textoDe(clienteDatos["nombre"]) || null;
  const cliente = telefono || nombreCliente ? { telefono, nombre: nombreCliente } : null;
  const subtotal = conceptos.reduce((suma, c) => suma + (numeroDe(c.valor_total) ?? 0), 0);
  const fecha = intento.fh_pago ?? intento.fhcre;
  const lineas = [
    "Comprobante de pago",
    `Numero: ${intento.numero_comprobante || "-"}`,
    `Fecha: ${fecha}`,
    `Empresa: ${empresa.nombre ?? intento.iapp}`,
    cliente ? `Cliente: ${cliente.nombre ?? cliente.telefono}` : "",
    "Conceptos:",
    ...conceptos.map((c) => `- ${c.cantidad} x ${c.nombre} = ${c.valor_total}`),
    `Subtotal: ${subtotal}`,
    `Comision: ${comision}${asumeComision ? ` (la asume el ${asumeComision})` : ""}`,
    `Total: ${bruto}`,
    `Estado: ${ESTADO_PASADELA[intento.estado]}`,
    `Referencia: ${intento.referencia}`,
  ].filter((linea) => linea !== "");
  return {
    numero: intento.numero_comprobante ?? "",
    fecha,
    empresa,
    cliente,
    referencia: intento.referencia,
    estado: intento.estado,
    estado_pago: ESTADO_PASADELA[intento.estado],
    conceptos,
    subtotal,
    comision,
    asume_comision: asumeComision,
    total: bruto,
    neto_empresa: neto,
    medio_pago: intento.medio_pago,
    txn_id: intento.txn_id,
    fh_pago: intento.fh_pago,
    texto: lineas.join("\n"),
  };
}

/** La descripcion del intento (lo que el consumidor puso al crearlo). */
export function descriptionOf(intento: IntentoPago): string {
  const datos = objectOf(intento.jdatos);
  return textoDe(datos["descripcion"]) || `Pago ${intento.referencia}`;
}

/**
 * Los datos del intento nuevo (lo que va en `jdatos`): las instrucciones, la cuenta o el canal y los datos de la factura
 * (conceptos, empresa, cliente y desglose del dinero). Sin cuenta de transferencia, la app no puede cobrar por transferencia.
 */
export function intentData(d: IntentoInput, iapp: string, cfg: PagosConfig): Record<string, unknown> {
  const datos: Record<string, unknown> = { descripcion: d.descripcion ?? null };
  if (d.metodo === "transferencia") {
    const cuenta = cuentaDe(cfg, iapp);
    if (!cuenta) throw new ValidationError(`La app «${iapp}» no tiene cuenta de transferencia configurada`);
    datos["cuenta"] = cuenta;
    datos["instrucciones"] = instructionsOf(cuenta);
  }
  if (d.metodo === "efectivo") {
    const canal = cfg.canalEfectivo ?? CANAL_EFECTIVO_DEFECTO;
    datos["canal"] = canal;
    datos["instrucciones"] = `se acuerda por ${paymentChannel(canal)}`;
  }
  if (d.items?.length) datos["items"] = d.items;
  if (d.empresa) datos["empresa"] = d.empresa;
  if (d.cliente) datos["cliente"] = d.cliente;
  if (d.dinero) datos["dinero"] = d.dinero;
  return datos;
}

/** La fecha de un filtro (solo el dia: se usa todo el dia, de 00:00 a 23:59:59). */
export function fechaDeFiltro(texto: string, fin: boolean): string {
  const t = texto.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t}T${fin ? "23:59:59.999" : "00:00:00.000"}Z`;
  return t;
}

/** Los filtros de la lista a partir de la query HTTP. */
export function filtrosDe(query: URLSearchParams): FiltrosPagos {
  const texto = (k: string): string | undefined => query.get(k) ?? undefined;
  const numero = (k: string): number | undefined => {
    const n = Number(query.get(k));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const estado = texto("estado");
  const metodo = texto("metodo");
  const proveedor = texto("proveedor");
  const itiquete = texto("itiquete");
  const desde = texto("desde");
  const hasta = texto("hasta");
  const page = numero("page");
  const pageSize = numero("pageSize");
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  return { ...(estado === undefined ? {} : { estado: estado as EstadoPago }), ...(metodo === undefined ? {} : { metodo: metodo as MetodoPago }), ...(proveedor === undefined ? {} : { proveedor: proveedor as NombreProveedor }), ...(itiquete === undefined ? {} : { itiquete }), ...(desde === undefined ? {} : { desde }), ...(hasta === undefined ? {} : { hasta }), ...(page === undefined ? {} : { page }), ...(pageSize === undefined ? {} : { pageSize }) };
}

/** El filtro de la lista de pagos de una app (aislada por `iapp`; `desde`/`hasta` filtran por la fecha de creacion). */
export function whereDePagos(filtros: FiltrosPagos, iapp: string): Record<string, unknown> {
  const where: Record<string, unknown> = { iapp };
  if (filtros.estado) where["estado"] = filtros.estado;
  if (filtros.metodo) where["metodo"] = filtros.metodo;
  if (filtros.proveedor) where["proveedor"] = filtros.proveedor;
  if (filtros.itiquete) where["itiquete"] = filtros.itiquete;
  if (filtros.desde || filtros.hasta) {
    const rango: Record<string, unknown> = {};
    if (filtros.desde) rango["gte"] = fechaDeFiltro(filtros.desde, false);
    if (filtros.hasta) rango["lte"] = fechaDeFiltro(filtros.hasta, true);
    where["fhcre"] = rango;
  }
  return where;
}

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
export const canalDePago = paymentChannel;
/** @deprecated Renombrado a `nextStates` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadosSiguientes = nextStates;
/** @deprecated Renombrado a `validTransition` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const transicionValida = validTransition;
/** @deprecated Renombrado a `eventOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventoDe = eventOf;
/** @deprecated Renombrado a `paymentEventOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventoPagoDe = paymentEventOf;
/** @deprecated Renombrado a `viewOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistaDe = viewOf;
/** @deprecated Renombrado a `descriptionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const descripcionDe = descriptionOf;
/** @deprecated Renombrado a `intentData` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const datosDeIntento = intentData;
/** @deprecated Renombrado a `cleanQuery` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const consultaLimpia = cleanQuery;
