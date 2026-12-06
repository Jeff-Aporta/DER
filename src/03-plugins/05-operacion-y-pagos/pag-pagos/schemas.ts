/**
 * Tipos y Zod del plugin de pagos: los intentos de pago de una APP (aislados por `iapp`), su historial y el contrato de
 * los adaptadores de proveedor. Metodos: `transferencia` (instrucciones con la cuenta de la app + comprobante + verificacion
 * de un admin), `tarjeta` (la resuelve un proveedor: simulado, wompi, stripe o mercadopago) y `efectivo` (se acuerda por el
 * canal configurado, whatsapp por defecto).
 *
 *   pagos_intentos  (ipago, iapp, itiquete, monto, moneda, metodo, banco, proveedor, estado, referencia, url_pago, comprobante, jdatos, fhcre, fhact, medio_pago, txn_id, fh_pago, motivo, numero_comprobante)
 *   pagos_eventos   (id, iapp, ipago, clase, estadoAnterior, estado, datos, fhcre)
 *
 * `referencia` es el token publico del intento (el que lleva el cliente); `ipago` es su id interno. Un adaptador sin llave
 * en la configuracion queda DESHABILITADO y lo dice.
 *
 * `medio_pago`, `txn_id`, `fh_pago` y `motivo` son los datos de la TRANSACCION (los trae el proveedor: el medio real, el id
 * de su transaccion, la hora del pago y el motivo del rechazo) y `numero_comprobante` es el numero del COMPROBANTE de pago.
 * El mapa canonico de estados es `MAPA_ESTADO_PAGO` (la palabra del proveedor -> el estado interno): no hay un segundo mapa.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { z } from "zod";
import type { FilaCreada, FilaEvento, FilaFechas, FilaId } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Metodos de pago que admite un intento. */
export const METODOS_PAGO = ["transferencia", "tarjeta", "efectivo"] as const;

/** Bancos y billeteras que el cliente puede marcar en una transferencia. */
export const BANCOS_PAGO = ["nequi", "breb", "bancolombia", "daviplata", "otro"] as const;

/** Proveedores de pago (adaptadores). `manual` es el interno de la transferencia y del efectivo. */
export const PROVEEDORES_PAGO = ["simulado", "wompi", "stripe", "mercadopago", "manual"] as const;

/** Estados de un intento de pago. */
export const ESTADOS_PAGO = ["creado", "pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"] as const;

/**
 * EL MAPA CANONICO de estados: la palabra del proveedor -> el estado interno del pago. Es la verdad del sistema (la
 * usan el plugin, sus adaptadores y el CRM: no hay un segundo mapa). `null` si la palabra no se conoce.
 *
 * Ojo: `cancelled`/`canceled` es `anulado` (el pago se cancelo, no fue rechazado) y `declined`/`failed` es `rechazado`.
 */
export const MAPA_ESTADO_PAGO: Record<string, EstadoPago> = {
  creado: "creado",
  pendiente: "pendiente",
  en_verificacion: "en_verificacion",
  aprobado: "aprobado",
  pagado: "aprobado",
  paid: "aprobado",
  approved: "aprobado",
  rechazado: "rechazado",
  rejected: "rechazado",
  declined: "rechazado",
  failed: "rechazado",
  anulado: "anulado",
  voided: "anulado",
  void: "anulado",
  cancelled: "anulado",
  canceled: "anulado",
  error: "error",
  expirado: "expirado",
  expired: "expirado",
};

/** El estado interno de un pago segun la palabra del proveedor (null si no se conoce). */
export function estadoDe(texto: string): EstadoPago | null {
  return MAPA_ESTADO_PAGO[texto.trim().toLowerCase()] ?? null;
}

/** Los estados de Wompi (PENDING/APPROVED/DECLINED/VOIDED/ERROR/EXPIRED) en el estado interno. */
export const MAPA_ESTADO_WOMPI: Record<string, EstadoPago> = {
  PENDING: "pendiente",
  APPROVED: "aprobado",
  DECLINED: "rechazado",
  VOIDED: "anulado",
  ERROR: "error",
  EXPIRED: "expirado",
};

/** El estado interno en la palabra del proveedor (la que ve el cliente: APPROVED, DECLINED, VOIDED…). */
export const ESTADO_PASADELA: Record<EstadoPago, string> = {
  creado: "PENDING",
  pendiente: "PENDING",
  en_verificacion: "PENDING",
  aprobado: "APPROVED",
  rechazado: "DECLINED",
  anulado: "VOIDED",
  error: "ERROR",
  expirado: "EXPIRED",
};

/** Los dos resultados de una verificacion (la de un admin o la de un webhook). */
export const ESTADOS_VERIFICACION = ["aprobado", "rechazado"] as const;

/** Reglas del proveedor simulado: que decide al crear el intento. */
export const REGLAS_SIMULADO = ["pendiente", "aprueba", "rechaza", "monto"] as const;

/** Transiciones permitidas del estado de un pago (la misma para todos los metodos). */
export const TRANSICIONES_PAGO: Record<string, readonly string[]> = {
  creado: ["pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"],
  pendiente: ["en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"],
  en_verificacion: ["aprobado", "rechazado", "pendiente", "anulado", "error", "expirado"],
  aprobado: ["anulado"],
  rechazado: ["pendiente", "anulado"],
  anulado: [],
  error: ["pendiente", "aprobado", "rechazado", "anulado"],
  expirado: ["pendiente", "aprobado", "anulado"],
};

/** Metodo de pago. */
export type MetodoPago = (typeof METODOS_PAGO)[number];

/** Banco o billetera de una transferencia. */
export type BancoPago = (typeof BANCOS_PAGO)[number];

/** Nombre de un proveedor de pagos (adaptador). */
export type NombreProveedor = (typeof PROVEEDORES_PAGO)[number];

/** Estado de un intento de pago. */
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

/** Resultado de una verificacion: aprobado o rechazado. */
export type EstadoVerificacion = (typeof ESTADOS_VERIFICACION)[number];

/** Regla del proveedor simulado. */
export type ReglaSimulado = (typeof REGLAS_SIMULADO)[number];

/** Un intento de pago (fila de `pagos_intentos`): `ipago` es su id y `referencia` su token publico. */
export type IntentoPago = FilaFechas & { ipago: string; iapp: string; itiquete: string | null; monto: number; moneda: string; metodo: MetodoPago; banco: BancoPago | null; proveedor: NombreProveedor; estado: EstadoPago; referencia: string; url_pago: string | null; comprobante: string | null; jdatos: unknown; medio_pago: string | null; txn_id: string | null; fh_pago: string | null; motivo: string | null; numero_comprobante: string | null };

/** Un evento del historial de un pago. */
export type EventoPago = FilaEvento<EstadoPago> & { iapp: string; ipago: string };

/** Lo que ve el cliente con su token: el intento sin los datos internos y las instrucciones del metodo. */
export type VistaIntento = FilaFechas & { ipago: string; iapp: string; itiquete: string | null; monto: number; moneda: string; metodo: MetodoPago; banco: BancoPago | null; proveedor: NombreProveedor; estado: EstadoPago; referencia: string; url_pago: string | null; comprobante: string | null; instrucciones: string | null; medio_pago: string | null; fh_pago: string | null; motivo: string | null };

/** Un evento del historial visto por el cliente (sin los datos internos). */
export type EventoVista = FilaId & FilaCreada & { clase: string; estadoAnterior: EstadoPago | null; estado: EstadoPago | null };

/** Detalle de un pago: el intento y su historial (en orden de llegada). */
export type DetalleIntento = { intento: VistaIntento; eventos: EventoVista[] };

/** Un concepto del comprobante (lo que se cobra: que es, cuantas unidades y a que precio). */
export type ConceptoPago = { nombre: string; cantidad: number; valor_unitario: number; valor_total: number };

/** El desglose del dinero de un pago: lo que paga el cliente, lo que se lleva la pasarela y lo que recibe la empresa. */
export type DineroPago = { bruto: number; comision: number; neto: number; asume_comision: "cliente" | "empresa" | null };

/** La empresa que cobra (lo que el consumidor pone al crear el intento: no se inventa nada). */
export type EmpresaPago = { nombre: string | null };

/** El cliente que paga (lo que el consumidor pone al crear el intento: telefono y nombre, si los hay). */
export type ClientePago = { telefono: string | null; nombre: string | null };

/**
 * El COMPROBANTE de pago (lo que se le manda al cliente y lo que se guarda): numero, fecha, empresa, cliente, conceptos con
 * cantidad y valor, subtotal, comision (y quien la asume), total, neto de la empresa, estado y referencia. No es una factura
 * DIAN: es un comprobante interno y su texto lo dice.
 */
export type ComprobantePago = { numero: string; fecha: string; empresa: { iapp: string; nombre: string | null }; cliente: { telefono: string | null; nombre: string | null } | null; referencia: string; estado: EstadoPago; estado_pago: string; conceptos: ConceptoPago[]; subtotal: number; comision: number; asume_comision: "cliente" | "empresa" | null; total: number; neto_empresa: number; medio_pago: string | null; txn_id: string | null; fh_pago: string | null; texto: string };

/** Lo que devuelve `crearIntento` de un adaptador. */
export type ResultadoCrearIntento = { referencia: string; url_pago?: string | undefined; instrucciones?: string | undefined; txn_id?: string | undefined; medio?: string | undefined };

/** Lo que devuelve `webhook` de un adaptador (null = la peticion no venia firmada por el proveedor). */
export type ResultadoWebhook = { referencia: string; estado: EstadoPago; txn_id?: string | undefined; medio?: string | undefined; fh_pago?: string | undefined; motivo?: string | undefined };

/** Lo que devuelve `verificar` (o `detalle`) de un adaptador: el estado y los datos de la transaccion, si los da. */
export type ResultadoVerificar = { estado: EstadoPago; txn_id?: string | undefined; medio?: string | undefined; fh_pago?: string | undefined; motivo?: string | undefined };

/** El adaptador de un proveedor: crea el intento, consulta el estado y lee su webhook (con firma verificada). */
export type ProveedorPago = { nombre: NombreProveedor; habilitado: boolean; crearIntento(intento: IntentoPago): Promise<ResultadoCrearIntento>; verificar(referencia: string, txn_id?: string | null): Promise<EstadoPago>; detalle?(referencia: string, txn_id?: string | null): Promise<ResultadoVerificar>; webhook(request: Request): Promise<ResultadoWebhook | null>; simular?(referencia: string, estado: EstadoPago): boolean };

/** Los datos de la cuenta que recibe las transferencias (se configuran por app). */
export type CuentaPago = { banco?: string | undefined; numero?: string | undefined; tipo?: string | undefined; titular?: string | undefined; instrucciones?: string | undefined };

/**
 * Configuracion de un proveedor: su llave (sin llave no hay firma y el adaptador queda deshabilitado) y su URL.
 * `entorno` (produccion/sandbox), `centavos` (el monto que da el consumidor ya viene en centavos) y `habilitado: false`
 * (apagar un adaptador que si tiene llave) son de los proveedores que hablan con una pasarela.
 */
export type ConfigProveedor = { llave?: string | undefined; publica?: string | undefined; url?: string | undefined; regla?: ReglaSimulado | undefined; montoMaximo?: number | undefined; entorno?: "produccion" | "sandbox" | undefined; centavos?: boolean | undefined; habilitado?: boolean | undefined };

/** Configuracion del plugin: moneda, cuentas por app, canal del efectivo y proveedores. */
export type PagosConfig = { moneda?: string | undefined; cuentas?: Record<string, CuentaPago> | undefined; cuentaPorDefecto?: CuentaPago | undefined; canalEfectivo?: string | undefined; proveedores?: Partial<Record<NombreProveedor, ConfigProveedor>> | undefined; proveedorTarjeta?: NombreProveedor | undefined };

/** El evento de un cambio de estado (lo que el consumidor recibe con el aviso). */
export type EventoPagoCambio = { clase: string; estadoAnterior: EstadoPago | null; estado: EstadoPago; datos: unknown };

/** Servicios del consumidor: `alCambiarEstado` avisa cada cambio (para notificar y mover el tiquete). */
export type PagosServicios = { alCambiarEstado?: ((intento: IntentoPago, anterior: EstadoPago | null, evento?: EventoPagoCambio) => Promise<void> | void) | undefined };

/** Alta de un intento de pago. `iapp` no viaja en el cuerpo: sale de la cabecera `x-app` o de la sesion. */
export type IntentoInput = { itiquete?: string | null | undefined; monto: number; moneda?: string | undefined; metodo: MetodoPago; banco?: BancoPago | null | undefined; proveedor?: NombreProveedor | undefined; descripcion?: string | undefined; items?: ConceptoPago[] | undefined; empresa?: EmpresaPago | undefined; cliente?: ClientePago | undefined; dinero?: DineroPago | undefined };

/** Subida del comprobante de una transferencia (`comprobante` es el id del archivo). */
export type ComprobanteInput = { referencia: string; comprobante: string };

/** Verificacion de un admin: aprueba o rechaza el pago que esta en verificacion. */
export type VerificarInput = { ipago?: string | undefined; referencia?: string | undefined; estado: EstadoVerificacion; nota?: string | null | undefined };

/** Forzado del resultado en el proveedor simulado (endpoint de pruebas). */
export type SimularInput = { resultado: EstadoVerificacion };

/** Filtros de la lista de pagos de una app. */
export type FiltrosPagos = { estado?: EstadoPago | undefined; metodo?: MetodoPago | undefined; proveedor?: NombreProveedor | undefined; itiquete?: string | undefined; desde?: string | undefined; hasta?: string | undefined; page?: number | undefined; pageSize?: number | undefined };

/** Pagina de pagos (el total es de lo que cumple los filtros, no de la pagina). */
export type PaginaPagos = { pagos: IntentoPago[]; total: number; page: number; pageSize: number };

/** Lo que responde el webhook de un proveedor (con los datos de la transaccion, si el proveedor los dio). */
export type RespuestaWebhook = { referencia: string; estado: EstadoPago; ipago: string; txn_id?: string | undefined; medio?: string | undefined; fh_pago?: string | undefined; motivo?: string | undefined };

/** El resultado de mover un pago de estado: `ok: false` si la transicion no era valida (queda registrado en el historial). */
export type ResultadoMoverEstado = { ok: boolean; intento: IntentoPago; anterior: EstadoPago | null; error: string | null };

/** Verbos de servidor del plugin armado (sin HTTP: las mismas funciones que usan los handlers). */
export type VerbosPagos = { crearIntento(iapp: string, input: IntentoInput): Promise<IntentoPago>; consultaIntento(referencia: string): Promise<DetalleIntento>; subirComprobante(referencia: string, comprobante: string, iapp?: string | null): Promise<IntentoPago>; verificarPago(ipago: string, estado: EstadoVerificacion, nota?: string | null, iapp?: string | null): Promise<IntentoPago>; listarPagos(iapp: string, filtros?: FiltrosPagos): Promise<PaginaPagos>; webhookPago(proveedor: string, request: Request): Promise<RespuestaWebhook>; simular(ipago: string, resultado: EstadoVerificacion, iapp?: string | null): Promise<IntentoPago>; historial(ipago: string): Promise<EventoPago[]>; historialIntento(referencia: string): Promise<EventoPago[]>; moverEstado(ipago: string, nuevo: EstadoPago, clase?: string, datos?: unknown): Promise<ResultadoMoverEstado>; comprobante(referencia: string): Promise<ComprobantePago> };

/** Zod de los datos de la cuenta que recibe las transferencias. */
export const ZCuentaPago = z.strictObject({ banco: z.string().trim().min(1).max(60).optional(), numero: z.string().trim().min(1).max(60).optional(), tipo: z.string().trim().min(1).max(40).optional(), titular: z.string().trim().min(1).max(160).optional(), instrucciones: z.string().trim().min(1).max(1000).optional() });

/** Zod de la configuracion de un proveedor. */
export const ZConfigProveedor = z.strictObject({ llave: z.string().trim().min(1).max(400).optional(), publica: z.string().trim().min(1).max(200).optional(), url: z.string().trim().min(1).max(500).optional(), regla: z.enum(REGLAS_SIMULADO).optional(), montoMaximo: z.number().int().min(0).optional(), entorno: z.enum(["produccion", "sandbox"]).optional(), centavos: z.boolean().optional(), habilitado: z.boolean().optional() });

/** Zod de la configuracion del plugin. */
export const ZPagosConfig = z.strictObject({ moneda: z.string().trim().min(1).max(8).default("COP"), cuentas: z.record(z.string(), ZCuentaPago).default({}), cuentaPorDefecto: ZCuentaPago.optional(), canalEfectivo: z.string().trim().min(1).max(40).default("whatsapp"), proveedores: z.strictObject({ simulado: ZConfigProveedor.optional(), wompi: ZConfigProveedor.optional(), stripe: ZConfigProveedor.optional(), mercadopago: ZConfigProveedor.optional(), manual: ZConfigProveedor.optional() }).default({}), proveedorTarjeta: z.enum(PROVEEDORES_PAGO).default("wompi") });

/** Zod de un concepto del comprobante. */
export const ZConceptoPago = z.strictObject({ nombre: z.string().trim().min(1).max(200), cantidad: z.number().int().min(1).max(100000), valor_unitario: z.number().int().min(0).max(1000000000), valor_total: z.number().int().min(0).max(1000000000) });

/** Zod del desglose del dinero de un pago. */
export const ZDineroPago = z.strictObject({ bruto: z.number().int().min(0).max(1000000000), comision: z.number().int().min(0).max(1000000000), neto: z.number().int().min(0).max(1000000000), asume_comision: z.enum(["cliente", "empresa"]).nullable().default(null) });

/** Zod de la empresa que cobra. */
export const ZEmpresaPago = z.strictObject({ nombre: z.string().trim().max(160).nullable().default(null) });

/** Zod del cliente que paga. */
export const ZClientePago = z.strictObject({ telefono: z.string().trim().max(40).nullable().default(null), nombre: z.string().trim().max(160).nullable().default(null) });

/** Zod del alta de un intento de pago. */
export const ZIntentoInput = z.strictObject({ itiquete: z.string().trim().min(1).max(40).nullish(), monto: z.number().int().min(0).max(1000000000), moneda: z.string().trim().min(1).max(8).optional(), metodo: z.enum(METODOS_PAGO), banco: z.enum(BANCOS_PAGO).nullish(), proveedor: z.enum(PROVEEDORES_PAGO).optional(), descripcion: z.string().trim().max(500).optional(), items: z.array(ZConceptoPago).max(50).optional(), empresa: ZEmpresaPago.optional(), cliente: ZClientePago.optional(), dinero: ZDineroPago.optional() });

/** Zod de la subida del comprobante. */
export const ZComprobanteInput = z.strictObject({ referencia: z.string().trim().min(1).max(64), comprobante: z.string().trim().min(1).max(200) });

/** Zod de la verificacion de un admin (hace falta `ipago` o `referencia`: sin ninguno no se sabe que pago es). */
export const ZVerificarInput: z.ZodType<VerificarInput> = z.strictObject({ ipago: z.string().trim().min(1).max(40).optional(), referencia: z.string().trim().min(1).max(64).optional(), estado: z.enum(ESTADOS_VERIFICACION), nota: z.string().trim().max(1000).nullish() }).superRefine((d, ctx) => {
  if (d.ipago || d.referencia) return;
  ctx.addIssue({ code: "custom", message: "Falta «ipago» o «referencia»: no se sabe que pago verificar", path: ["ipago"] });
});

/** Zod del forzado del resultado del proveedor simulado. */
export const ZSimularInput = z.strictObject({ resultado: z.enum(ESTADOS_VERIFICACION) });
