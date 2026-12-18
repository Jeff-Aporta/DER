/**
 * Tipos, Zod y constantes del plugin de pagos: los intentos de pago de una APP (aislados por `iapp`), su historial y el
 * contrato de los adaptadores de proveedor. Metodos: `transferencia` (instrucciones con la cuenta de la app + comprobante +
 * verificacion de un admin), `tarjeta` (la resuelve un proveedor: simulado, wompi, stripe o mercadopago) y `efectivo` (se acuerda
 * por el canal configurado, whatsapp por defecto).
 *
 *   pag_intentos  (ipago, iapp, itiquete, monto, moneda, metodo, banco, proveedor, estado, referencia, url_pago, comprobante, jdatos, fhcre, fhact, medio_pago, txn_id, fh_pago, motivo, numero_comprobante)
 *   pag_eventos   (id, iapp, ipago, clase, estadoAnterior, estado, datos, fhcre)
 *
 * `referencia` es el token publico del intento (el que lleva el cliente); `ipago` es su id interno. Un adaptador sin llave
 * en la configuracion queda DESHABILITADO y lo dice.
 *
 * `medio_pago`, `txn_id`, `fh_pago` y `motivo` son los datos de la TRANSACCION (los trae el proveedor: el medio real, el id
 * de su transaccion, la hora del pago y el motivo del rechazo) y `numero_comprobante` es el numero del COMPROBANTE de pago.
 * El mapa canonico de estados es `MAPA_ESTADO_PAGO` (la palabra del proveedor -> el estado interno): no hay un segundo mapa.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { z } from "zod";

import type { RowCreada, RowEvent, RowDates, RowId, McpPluginDef, TableRename, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ControllerTable } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

// ===================================================================================== constantes

/** Metodos de pago que admite un intento. */
export const METHODS_PAYMENT = ["transferencia", "tarjeta", "efectivo"] as const
/** @deprecated Renombrado a `METHODS_PAYMENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const METODOS_PAGO = METHODS_PAYMENT;
;

/** Proveedores de pago (adaptadores). `manual` es el interno de la transferencia y del efectivo. */
export const PROVIDERS_PAYMENT = ["simulado", "wompi", "stripe", "mercadopago", "manual"] as const
/** @deprecated Renombrado a `PROVIDERS_PAYMENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PROVEEDORES_PAGO = PROVIDERS_PAYMENT;
;

/** Estados de un intento de pago. */
export const STATES_PAYMENT = ["creado", "pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"] as const
/** @deprecated Renombrado a `STATES_PAYMENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_PAGO = STATES_PAYMENT;
;

/** Los dos resultados de una verificacion (la de un admin o la de un webhook). */
export const STATES_VERIFICATION = ["aprobado", "rechazado"] as const
/** @deprecated Renombrado a `STATES_VERIFICATION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_VERIFICACION = STATES_VERIFICATION;
;

/** Reglas del proveedor simulado: que decide al crear el intento. */
export const RULES_SIMULADO = ["pendiente", "aprueba", "rechaza", "monto"] as const
/** @deprecated Renombrado a `RULES_SIMULADO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const REGLAS_SIMULADO = RULES_SIMULADO;
;

/**
 * EL MAPA CANONICO de estados: la palabra del proveedor -> el estado interno del pago. Es la verdad del sistema (la
 * usan el plugin, sus adaptadores y el CRM: no hay un segundo mapa). `null` si la palabra no se conoce.
 *
 * Ojo: `cancelled`/`canceled` es `anulado` (el pago se cancelo, no fue rechazado) y `declined`/`failed` es `rechazado`.
 */
export const MAP_STATE_PAYMENT: Record<string, StatePayment> = {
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
}
/** @deprecated Renombrado a `MAP_STATE_PAYMENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAPA_ESTADO_PAGO = MAP_STATE_PAYMENT;
;

/** Los estados de Wompi (PENDING/APPROVED/DECLINED/VOIDED/ERROR/EXPIRED) en el estado interno. */
export const MAP_STATE_WOMPI: Record<string, StatePayment> = {
  PENDING: "pendiente",
  APPROVED: "aprobado",
  DECLINED: "rechazado",
  VOIDED: "anulado",
  ERROR: "error",
  EXPIRED: "expirado",
}
/** @deprecated Renombrado a `MAP_STATE_WOMPI` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAPA_ESTADO_WOMPI = MAP_STATE_WOMPI;
;

/** El estado interno en la palabra del proveedor (la que ve el cliente: APPROVED, DECLINED, VOIDED…). */
export const STATE_PASADELA: Record<StatePayment, string> = {
  creado: "PENDING",
  pendiente: "PENDING",
  en_verificacion: "PENDING",
  aprobado: "APPROVED",
  rechazado: "DECLINED",
  anulado: "VOIDED",
  error: "ERROR",
  expirado: "EXPIRED",
}
/** @deprecated Renombrado a `STATE_PASADELA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_PASADELA = STATE_PASADELA;
;

/** Transiciones permitidas del estado de un pago (la misma para todos los metodos). */
export const TRANSITIONS_PAYMENT: Record<string, readonly string[]> = {
  creado: ["pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"],
  pendiente: ["en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"],
  en_verificacion: ["aprobado", "rechazado", "pendiente", "anulado", "error", "expirado"],
  aprobado: ["anulado"],
  rechazado: ["pendiente", "anulado"],
  anulado: [],
  error: ["pendiente", "aprobado", "rechazado", "anulado"],
  expirado: ["pendiente", "aprobado", "anulado"],
}
/** @deprecated Renombrado a `TRANSITIONS_PAYMENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TRANSICIONES_PAGO = TRANSITIONS_PAYMENT;
;

/** La moneda por defecto (la del consumidor si no dice otra). */
export const CURRENCY_DEFAULT = "COP"
/** @deprecated Renombrado a `CURRENCY_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MONEDA_DEFECTO = CURRENCY_DEFAULT;
;

/** El canal por defecto para acordar un pago en efectivo. */
export const CHANNEL_EFECTIVO_DEFAULT = "whatsapp"
/** @deprecated Renombrado a `CHANNEL_EFECTIVO_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CANAL_EFECTIVO_DEFECTO = CHANNEL_EFECTIVO_DEFAULT;
;

/** El proveedor por defecto del metodo `tarjeta`. */
export const PROVIDER_CARD_DEFAULT = "wompi"
/** @deprecated Renombrado a `PROVIDER_CARD_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PROVEEDOR_TARJETA_DEFECTO = PROVIDER_CARD_DEFAULT;
;

/** El proveedor interno: el de la transferencia y el del efectivo (no habla con ninguna pasarela). */
export const PROVIDER_MANUAL: NameProvider = "manual"
/** @deprecated Renombrado a `PROVIDER_MANUAL` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PROVEEDOR_MANUAL = PROVIDER_MANUAL;
;

/** La cabecera que dice en que app se actua (la app de la peticion). */
export const HEADER_APP_PAYMENTS = "x-app"
/** @deprecated Renombrado a `HEADER_APP_PAYMENTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_APP_PAGOS = HEADER_APP_PAYMENTS;
;

/** Los hosts de Wompi (produccion y sandbox): `api.wompi.co` no existe. */
export const HOSTS_WOMPI = { produccion: "https://production.wompi.co", sandbox: "https://sandbox.wompi.co" } as const;

/** La URL por defecto de la sesion de pago de Stripe. */
export const URL_STRIPE = "https://api.stripe.com/v1/checkout/sessions";

/** La URL por defecto de la preferencia de pago de MercadoPago. */
export const URL_MERCADOPAGO = "https://api.mercadopago.com/checkout/preferences";

/** El secreto por defecto del proveedor simulado (solo pruebas: no hay pasarela detras). */
export const SECRET_SIMULADO = "simulado"
/** @deprecated Renombrado a `SECRET_SIMULADO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SECRETO_SIMULADO = SECRET_SIMULADO;
;

/** La ventana anti-replay de las firmas (5 minutos, como Stripe). */
export const WINDOW_FIRMA_SECONDS = 300
/** @deprecated Renombrado a `WINDOW_FIRMA_SECONDS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VENTANA_FIRMA_SEGUNDOS = WINDOW_FIRMA_SECONDS;
;

/** El tamano maximo de la pagina de pagos. */
export const LIMIT_PAGE = 200
/** @deprecated Renombrado a `LIMIT_PAGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LIMITE_PAGINA = LIMIT_PAGE;
;

/** El limite de filas de una consulta (el maximo del motor). */
export const LIMIT_QUERY = 1000
/** @deprecated Renombrado a `LIMIT_QUERY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LIMITE_CONSULTA = LIMIT_QUERY;
;

/** El prefijo del numero de comprobante de pago (`COM-{fecha}-{secuencia}`). */
export const PREFIX_RECEIPT = "COM-"
/** @deprecated Renombrado a `PREFIX_RECEIPT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PREFIJO_COMPROBANTE = PREFIX_RECEIPT;
;

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): consulta y verificacion de pagos. */
export const MCP_PAYMENTS: McpPluginDef = {
  entidades: ["intentos", "eventos"],
  acciones: [],
  procedimientos: ["queryIntent", "historialIntento", "listPayments", "verificarPago"],
  descripciones: {
    queryIntent: "El pago del cliente con su token (estado, instrucciones e historial).",
    historialIntento: "La bitacora de estados del pago (la misma que devuelve el detalle).",
    listPayments: "La pagina de pagos de la app (por estado, metodo, proveedor o tiquete).",
    verificarPago: "Aprueba o rechaza el comprobante recibido (permiso `pagos.verificar`).",
  },
}
/** @deprecated Renombrado a `MCP_PAYMENTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PAGOS = MCP_PAYMENTS;
;

// ===================================================================================== tipos

/** Metodo de pago. */
export type MethodPayment = (typeof METHODS_PAYMENT)[number];
/** @deprecated Renombrado a `MethodPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MetodoPago = MethodPayment;


/** Banco o billetera de una transferencia (lo declara la app: DER no quema el catalogo de bancos). */
export type BankPayment = string;
/** @deprecated Renombrado a `BankPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type BancoPago = BankPayment;


/** Nombre de un proveedor de pagos (adaptador). */
export type NameProvider = (typeof PROVIDERS_PAYMENT)[number];
/** @deprecated Renombrado a `NameProvider` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NombreProveedor = NameProvider;


/** Estado de un intento de pago. */
export type StatePayment = (typeof STATES_PAYMENT)[number];
/** @deprecated Renombrado a `StatePayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoPago = StatePayment;


/** Resultado de una verificacion: aprobado o rechazado. */
export type VerificationState = (typeof STATES_VERIFICATION)[number];

/** Regla del proveedor simulado. */
export type RuleSimulado = (typeof RULES_SIMULADO)[number];
/** @deprecated Renombrado a `RuleSimulado` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReglaSimulado = RuleSimulado;


/** Un intento de pago (fila de `pag_intentos`): `ipago` es su id y `referencia` su token publico. */
export type IntentoPayment = RowDates & { ipago: string; iapp: string; itiquete: string | null; monto: number; moneda: string; metodo: MethodPayment; banco: BankPayment | null; proveedor: NameProvider; estado: StatePayment; referencia: string; url_pago: string | null; comprobante: string | null; jdatos: unknown; medio_pago: string | null; txn_id: string | null; fh_pago: string | null; motivo: string | null; numero_comprobante: string | null };
/** @deprecated Renombrado a `IntentoPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type IntentoPago = IntentoPayment;


/** Un evento del historial de un pago. */
export type EventPayment = RowEvent<StatePayment> & { iapp: string; ipago: string };
/** @deprecated Renombrado a `EventPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoPago = EventPayment;


/** Lo que ve el cliente con su token: el intento sin los datos internos y las instrucciones del metodo. */
export type ViewIntento = RowDates & { ipago: string; iapp: string; itiquete: string | null; monto: number; moneda: string; metodo: MethodPayment; banco: BankPayment | null; proveedor: NameProvider; estado: StatePayment; referencia: string; url_pago: string | null; comprobante: string | null; instrucciones: string | null; medio_pago: string | null; fh_pago: string | null; motivo: string | null };
/** @deprecated Renombrado a `ViewIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VistaIntento = ViewIntento;


/** Un evento del historial visto por el cliente (sin los datos internos). */
export type EventView = RowId & RowCreada & { clase: string; estadoAnterior: StatePayment | null; estado: StatePayment | null };
/** @deprecated Renombrado a `EventView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoVista = EventView;


/** Detalle de un pago: el intento y su historial (en orden de llegada). */
export type DetailIntento = { intento: ViewIntento; eventos: EventView[] };
/** @deprecated Renombrado a `DetailIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DetalleIntento = DetailIntento;


/** Un concepto del comprobante (lo que se cobra: que es, cuantas unidades y a que precio). */
export type ConceptPayment = { nombre: string; cantidad: number; valor_unitario: number; valor_total: number };
/** @deprecated Renombrado a `ConceptPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConceptoPago = ConceptPayment;


/** El desglose del dinero de un pago: lo que paga el cliente, lo que se lleva la pasarela y lo que recibe la empresa. */
export type DineroPayment = { bruto: number; comision: number; neto: number; asume_comision: "cliente" | "empresa" | null };
/** @deprecated Renombrado a `DineroPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DineroPago = DineroPayment;


/** La empresa que cobra (lo que el consumidor pone al crear el intento: no se inventa nada). */
export type CompanyPayment = { nombre: string | null };
/** @deprecated Renombrado a `CompanyPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EmpresaPago = CompanyPayment;


/** El cliente que paga (lo que el consumidor pone al crear el intento: telefono y nombre, si los hay). */
export type ClientPayment = { telefono: string | null; nombre: string | null };
/** @deprecated Renombrado a `ClientPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClientePago = ClientPayment;


/**
 * El COMPROBANTE de pago (lo que se le manda al cliente y lo que se guarda): numero, fecha, empresa, cliente, conceptos con
 * cantidad y valor, subtotal, comision (y quien la asume), total, neto de la empresa, estado y referencia. No es una factura
 * DIAN: es un comprobante interno y su texto lo dice.
 */
export type ReceiptPayment = { numero: string; fecha: string; empresa: { iapp: string; nombre: string | null }; cliente: { telefono: string | null; nombre: string | null } | null; referencia: string; estado: StatePayment; estado_pago: string; conceptos: ConceptPayment[]; subtotal: number; comision: number; asume_comision: "cliente" | "empresa" | null; total: number; neto_empresa: number; medio_pago: string | null; txn_id: string | null; fh_pago: string | null; texto: string };
/** @deprecated Renombrado a `ReceiptPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ComprobantePago = ReceiptPayment;


/** Lo que devuelve `createIntent` de un adaptador. */
export type ResultCreateIntento = { referencia: string; url_pago?: string; instrucciones?: string; txn_id?: string; medio?: string };
/** @deprecated Renombrado a `ResultCreateIntento` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoCrearIntento = ResultCreateIntento;


/** Lo que devuelve `webhook` de un adaptador (null = la peticion no venia firmada por el proveedor). */
export type ResultWebhook = { referencia: string; estado: StatePayment; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string };
/** @deprecated Renombrado a `ResultWebhook` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoWebhook = ResultWebhook;


/** Lo que devuelve `verificar` (o `detalle`) de un adaptador: el estado y los datos de la transaccion, si los da. */
export type ResultVerify = { estado: StatePayment; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string };
/** @deprecated Renombrado a `ResultVerify` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoVerificar = ResultVerify;


/** El adaptador de un proveedor: crea el intento, consulta el estado y lee su webhook (con firma verificada). */
export type ProviderPayment = { nombre: NameProvider; habilitado: boolean; createIntent(intento: IntentoPayment): Promise<ResultCreateIntento>; verificar(referencia: string, txn_id?: string | null): Promise<StatePayment>; detalle?(referencia: string, txn_id?: string | null): Promise<ResultVerify>; webhook(request: Request): Promise<ResultWebhook | null>; simular?(referencia: string, estado: StatePayment): boolean };
/** @deprecated Renombrado a `ProviderPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProveedorPago = ProviderPayment;


/** Los adaptadores de proveedor, por su nombre (los que arman la configuracion del plugin). */
export type AdaptersPayments = Record<string, ProviderPayment>;
/** @deprecated Renombrado a `AdaptersPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AdaptadoresPagos = AdaptersPayments;


/** Los datos de la cuenta que recibe las transferencias (se configuran por app). */
export type AccountPayment = { banco?: string; numero?: string; tipo?: string; titular?: string; instrucciones?: string };
/** @deprecated Renombrado a `AccountPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CuentaPago = AccountPayment;


/**
 * Configuracion de un proveedor: su llave (sin llave no hay firma y el adaptador queda deshabilitado) y su URL.
 * `entorno` (produccion/sandbox), `centavos` (el monto que da el consumidor ya viene en centavos) y `habilitado: false`
 * (apagar un adaptador que si tiene llave) son de los proveedores que hablan con una pasarela.
 */
export type ConfigProvider = { llave?: string; publica?: string; url?: string; regla?: RuleSimulado; montoMaximo?: number; entorno?: "produccion" | "sandbox"; centavos?: boolean; habilitado?: boolean };
/** @deprecated Renombrado a `ConfigProvider` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConfigProveedor = ConfigProvider;


/** Configuracion del plugin: moneda, cuentas por app, canal del efectivo y proveedores. */
export type PaymentsConfig = { moneda?: string; cuentas?: Record<string, AccountPayment>; cuentaPorDefecto?: AccountPayment; canalEfectivo?: string; proveedores?: Partial<Record<NameProvider, ConfigProvider>>; proveedorTarjeta?: NameProvider };
/** @deprecated Renombrado a `PaymentsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PagosConfig = PaymentsConfig;


/** El evento de un cambio de estado (lo que el consumidor recibe con el aviso). */
export type EventPaymentChange = { clase: string; estadoAnterior: StatePayment | null; estado: StatePayment; datos: unknown };
/** @deprecated Renombrado a `EventPaymentChange` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoPagoCambio = EventPaymentChange;


/** El aviso de cambio de estado (lo que el consumidor recibe: `services.alCambiarEstado`). */
export type NoticePayments = (intento: IntentoPayment, anterior: StatePayment | null, evento: EventPaymentChange) => Promise<void> | void;
/** @deprecated Renombrado a `NoticePayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AvisoPagos = NoticePayments;


/** Servicios del consumidor: `alCambiarEstado` avisa cada cambio (para notificar y mover el tiquete). */
export type PaymentsServices = { alCambiarEstado?: ((intento: IntentoPayment, anterior: StatePayment | null, evento?: EventPaymentChange) => Promise<void> | void) };
/** @deprecated Renombrado a `PaymentsServices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PagosServicios = PaymentsServices;


/** Alta de un intento de pago. `iapp` no viaja en el cuerpo: sale de la cabecera `x-app` o de la sesion. */
export type IntentoInput = { itiquete?: string | null; monto: number; moneda?: string; metodo: MethodPayment; banco?: BankPayment | null; proveedor?: NameProvider; descripcion?: string; items?: ConceptPayment[]; empresa?: CompanyPayment; cliente?: ClientPayment; dinero?: DineroPayment };

/** Subida del comprobante de una transferencia (`comprobante` es el id del archivo). */
export type ReceiptInput = { referencia: string; comprobante: string };
/** @deprecated Renombrado a `ReceiptInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ComprobanteInput = ReceiptInput;


/** Verificacion de un admin: aprueba o rechaza el pago que esta en verificacion. */
export type VerifyInput = { ipago?: string; referencia?: string; estado: VerificationState; nota?: string | null };
/** @deprecated Renombrado a `VerifyInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerificarInput = VerifyInput;


/** Forzado del resultado en el proveedor simulado (endpoint de pruebas). */
export type SimulateInput = { resultado: VerificationState };
/** @deprecated Renombrado a `SimulateInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SimularInput = SimulateInput;


/** Filtros de la lista de pagos de una app. */
export type FiltersPayments = { estado?: StatePayment; metodo?: MethodPayment; proveedor?: NameProvider; itiquete?: string; desde?: string; hasta?: string; page?: number; pageSize?: number };
/** @deprecated Renombrado a `FiltersPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FiltrosPagos = FiltersPayments;


/** Pagina de pagos (el total es de lo que cumple los filtros, no de la pagina). */
export type PagePayments = { pagos: IntentoPayment[]; total: number; page: number; pageSize: number };
/** @deprecated Renombrado a `PagePayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaPagos = PagePayments;


/** Lo que responde el webhook de un proveedor (con los datos de la transaccion, si el proveedor los dio). */
export type RespuestaWebhook = { referencia: string; estado: StatePayment; ipago: string; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string };

/** El resultado de mover un pago de estado: `ok: false` si la transicion no era valida (queda registrado en el historial). */
export type ResultMoveState = { ok: boolean; intento: IntentoPayment; anterior: StatePayment | null; error: string | null };
/** @deprecated Renombrado a `ResultMoveState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoMoverEstado = ResultMoveState;


/**
 * El controller de filas PLANAS con el que trabaja la logica del plugin (lo que ve `fns/`): sin POJOs y sin relaciones.
 * Es el contrato compartido `ControladorTabla` de `03-plugins/00-common/schemas.ts`.
 */
export type ControllerPayments = ControllerTable;
/** @deprecated Renombrado a `ControllerPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorPagos = ControllerPayments;


/** Lo que la logica del plugin necesita del server: las dos tablas, la configuracion, los adaptadores y el aviso. */
export type ContextPayments = { intentos: ControllerPayments; eventos: ControllerPayments; cfg: PaymentsConfig; adaptadores: AdaptersPayments; avisar: NoticePayments | null };
/** @deprecated Renombrado a `ContextPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoPagos = ContextPayments;


/** Verbos de servidor del plugin armado (sin HTTP: las mismas funciones que usan los handlers). */
export type VerbsPayments = { createIntent(iapp: string, input: IntentoInput): Promise<IntentoPayment>; queryIntent(referencia: string): Promise<DetailIntento>; subirComprobante(referencia: string, receipt: string, iapp?: string | null): Promise<IntentoPayment>; verificarPago(ipago: string, estado: VerificationState, note?: string | null, iapp?: string | null): Promise<IntentoPayment>; listPayments(iapp: string, filters?: FiltersPayments): Promise<PagePayments>; webhookPago(provider: string, request: Request): Promise<RespuestaWebhook>; simular(ipago: string, result: VerificationState, iapp?: string | null): Promise<IntentoPayment>; historial(ipago: string): Promise<EventPayment[]>; historialIntento(referencia: string): Promise<EventPayment[]>; moverEstado(ipago: string, nuevo: StatePayment, clase?: string, data?: unknown): Promise<ResultMoveState>; comprobante(referencia: string): Promise<ReceiptPayment> };
/** @deprecated Renombrado a `VerbsPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosPagos = VerbsPayments;


// ===================================================================================== zod

/** Zod de los datos de la cuenta que recibe las transferencias. */
export const ZAccountPayment = z.strictObject({ banco: z.string().trim().min(1).max(60).optional(), numero: z.string().trim().min(1).max(60).optional(), tipo: z.string().trim().min(1).max(40).optional(), titular: z.string().trim().min(1).max(160).optional(), instrucciones: z.string().trim().min(1).max(1000).optional() })
/** @deprecated Renombrado a `ZAccountPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCuentaPago = ZAccountPayment;
;

/** Zod de la configuracion de un proveedor. */
export const ZConfigProvider = z.strictObject({ llave: z.string().trim().min(1).max(400).optional(), publica: z.string().trim().min(1).max(200).optional(), url: z.string().trim().min(1).max(500).optional(), regla: z.enum(RULES_SIMULADO).optional(), montoMaximo: z.number().int().min(0).optional(), entorno: z.enum(["produccion", "sandbox"]).optional(), centavos: z.boolean().optional(), habilitado: z.boolean().optional() })
/** @deprecated Renombrado a `ZConfigProvider` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZConfigProveedor = ZConfigProvider;
;

/** Zod de la configuracion del plugin. */
export const ZPaymentsConfig = z.strictObject({ moneda: z.string().trim().min(1).max(8).default(CURRENCY_DEFAULT), cuentas: z.record(z.string(), ZAccountPayment).default({}), cuentaPorDefecto: ZAccountPayment.optional(), canalEfectivo: z.string().trim().min(1).max(40).default(CHANNEL_EFECTIVO_DEFAULT), proveedores: z.strictObject({ simulado: ZConfigProvider.optional(), wompi: ZConfigProvider.optional(), stripe: ZConfigProvider.optional(), mercadopago: ZConfigProvider.optional(), manual: ZConfigProvider.optional() }).default({}), proveedorTarjeta: z.enum(PROVIDERS_PAYMENT).default(PROVIDER_CARD_DEFAULT) })
/** @deprecated Renombrado a `ZPaymentsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPagosConfig = ZPaymentsConfig;
;

/** Zod de un concepto del comprobante. */
export const ZConceptPayment = z.strictObject({ nombre: z.string().trim().min(1).max(200), cantidad: z.number().int().min(1).max(100000), valor_unitario: z.number().int().min(0).max(1000000000), valor_total: z.number().int().min(0).max(1000000000) })
/** @deprecated Renombrado a `ZConceptPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZConceptoPago = ZConceptPayment;
;

/** Zod del desglose del dinero de un pago. */
export const ZDineroPayment = z.strictObject({ bruto: z.number().int().min(0).max(1000000000), comision: z.number().int().min(0).max(1000000000), neto: z.number().int().min(0).max(1000000000), asume_comision: z.enum(["cliente", "empresa"]).nullable().default(null) })
/** @deprecated Renombrado a `ZDineroPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZDineroPago = ZDineroPayment;
;

/** Zod de la empresa que cobra. */
export const ZCompanyPayment = z.strictObject({ nombre: z.string().trim().max(160).nullable().default(null) })
/** @deprecated Renombrado a `ZCompanyPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEmpresaPago = ZCompanyPayment;
;

/** Zod del cliente que paga. */
export const ZClientPayment = z.strictObject({ telefono: z.string().trim().max(40).nullable().default(null), nombre: z.string().trim().max(160).nullable().default(null) })
/** @deprecated Renombrado a `ZClientPayment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZClientePago = ZClientPayment;
;

/** Zod del alta de un intento de pago. */
export const ZIntentoInput: ZodOf<IntentoInput> = z.strictObject({ itiquete: z.string().trim().min(1).max(40).nullish(), monto: z.number().int().min(0).max(1000000000), moneda: z.string().trim().min(1).max(8).optional(), metodo: z.enum(METHODS_PAYMENT), banco: z.string().trim().min(1).max(60).nullish(), proveedor: z.enum(PROVIDERS_PAYMENT).optional(), descripcion: z.string().trim().max(500).optional(), items: z.array(ZConceptPayment).max(50).optional(), empresa: ZCompanyPayment.optional(), cliente: ZClientPayment.optional(), dinero: ZDineroPayment.optional() });

/** Zod de la subida del comprobante. */
export const ZReceiptInput = z.strictObject({ referencia: z.string().trim().min(1).max(64), comprobante: z.string().trim().min(1).max(200) })
/** @deprecated Renombrado a `ZReceiptInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZComprobanteInput = ZReceiptInput;
;

/** Zod de la verificacion de un admin (hace falta `ipago` o `referencia`: sin ninguno no se sabe que pago es). */
export const ZVerifyInput: ZodOf<VerifyInput> = z.strictObject({ ipago: z.string().trim().min(1).max(40).optional(), referencia: z.string().trim().min(1).max(64).optional(), estado: z.enum(STATES_VERIFICATION), nota: z.string().trim().max(1000).nullish() }).superRefine((d, ctx) => {
  if (d.ipago || d.referencia) return;
  ctx.addIssue({ code: "custom", message: "Falta «ipago» o «referencia»: no se sabe que pago verificar", path: ["ipago"] });
})
/** @deprecated Renombrado a `ZVerifyInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZVerificarInput = ZVerifyInput;
;

/** Zod del forzado del resultado del proveedor simulado. */
export const ZSimulateInput = z.strictObject({ resultado: z.enum(STATES_VERIFICATION) })
/** @deprecated Renombrado a `ZSimulateInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSimularInput = ZSimulateInput;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_PAYMENTS: readonly TableRename[] = [
  { de: "pagos_intentos", a: "pag_intentos" },
  { de: "pagos_eventos", a: "pag_eventos" },
]
/** @deprecated Renombrado a `RENAMES_PAYMENTS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_PAGOS = RENAMES_PAYMENTS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `VerificationState` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type StateVerification = VerificationState;
/** @deprecated Renombrado a `StateVerification` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoVerificacion = StateVerification;

