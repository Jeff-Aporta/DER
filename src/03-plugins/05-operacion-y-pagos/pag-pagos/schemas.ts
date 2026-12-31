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

import type { FilaCreada, FilaEvento, FilaFechas, FilaId, McpPluginDef, RenombreTabla, SecurityDef, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ControladorTabla } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

// ===================================================================================== constantes

/** Metodos de pago que admite un intento. */
export const METODOS_PAGO = ["transferencia", "tarjeta", "efectivo"] as const;

/** Los metodos de cobro de una pasarela: en linea (lo resuelve un proveedor), por transferencia o en efectivo. */
export const METODOS_PASARELA = ["linea", "transferencia", "efectivo"] as const;

/** Los pesos del reparto van en puntos basicos: 10000 = 100 %. */
export const PESO_TOTAL_BP = 10000;

/** El permiso para VER las pasarelas, sus cuentas, su reparto y los valores de fabrica. */
export const ACCION_VER_PASARELAS = "pasarelas.ver";

/** El permiso para ADMINISTRAR las pasarelas, sus cuentas, su reparto y los valores de fabrica. */
export const ACCION_ADMINISTRAR_PASARELAS = "pasarelas.administrar";

/** Los estados de un intento en los que el enlace sigue VIVO (todavia se puede pagar). */
export const ESTADOS_ENLACE_VIVO = ["creado", "pendiente", "en_verificacion"] as const;

/** La seguridad de las pasarelas, sus cuentas, su reparto y sus valores de fabrica: se VER con `pasarelas.ver` y se ADMINISTRA con `pasarelas.administrar`. */
export const SEGURIDAD_PASARELAS: SecurityDef = {
  actions: {
    list: ACCION_VER_PASARELAS,
    query: ACCION_VER_PASARELAS,
    get: ACCION_VER_PASARELAS,
    post: ACCION_ADMINISTRAR_PASARELAS,
    postList: ACCION_ADMINISTRAR_PASARELAS,
    put: ACCION_ADMINISTRAR_PASARELAS,
    putList: ACCION_ADMINISTRAR_PASARELAS,
    delete: ACCION_ADMINISTRAR_PASARELAS,
    deleteList: ACCION_ADMINISTRAR_PASARELAS,
  },
};

/** Proveedores de pago (adaptadores). `manual` es el interno de la transferencia y del efectivo. */
export const PROVEEDORES_PAGO = ["simulado", "wompi", "stripe", "mercadopago", "manual"] as const;

/** Estados de un intento de pago. */
export const ESTADOS_PAGO = ["creado", "pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"] as const;

/** Los dos resultados de una verificacion (la de un admin o la de un webhook). */
export const ESTADOS_VERIFICACION = ["aprobado", "rechazado"] as const;

/** Reglas del proveedor simulado: que decide al crear el intento. */
export const REGLAS_SIMULADO = ["pendiente", "aprueba", "rechaza", "monto"] as const;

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

/** La moneda por defecto (la del consumidor si no dice otra). */
export const MONEDA_DEFECTO = "COP";

/** El canal por defecto para acordar un pago en efectivo. */
export const CANAL_EFECTIVO_DEFECTO = "whatsapp";

/** El proveedor por defecto del metodo `tarjeta`. */
export const PROVEEDOR_TARJETA_DEFECTO = "wompi";

/** El proveedor interno: el de la transferencia y el del efectivo (no habla con ninguna pasarela). */
export const PROVEEDOR_MANUAL: NombreProveedor = "manual";

/** La cabecera que dice en que app se actua (la app de la peticion). */
export const CABECERA_APP_PAGOS = "x-app";

/** Los hosts de Wompi (produccion y sandbox): `api.wompi.co` no existe. */
export const HOSTS_WOMPI = { produccion: "https://production.wompi.co", sandbox: "https://sandbox.wompi.co" } as const;

/** La URL por defecto de la sesion de pago de Stripe. */
export const URL_STRIPE = "https://api.stripe.com/v1/checkout/sessions";

/** La URL por defecto de la preferencia de pago de MercadoPago. */
export const URL_MERCADOPAGO = "https://api.mercadopago.com/checkout/preferences";

/** El secreto por defecto del proveedor simulado (solo pruebas: no hay pasarela detras). */
export const SECRETO_SIMULADO = "simulado";

/** La ventana anti-replay de las firmas (5 minutos, como Stripe). */
export const VENTANA_FIRMA_SEGUNDOS = 300;

/** El tamano maximo de la pagina de pagos. */
export const LIMITE_PAGINA = 200;

/** El limite de filas de una consulta (el maximo del motor). */
export const LIMITE_CONSULTA = 1000;

/** El prefijo del numero de comprobante de pago (`COM-{fecha}-{secuencia}`). */
export const PREFIJO_COMPROBANTE = "COM-";

/** Las horas que un intento de pago puede quedar abierto (sin moverse) antes de que se reporte como obsoleto. */
export const HORAS_VIGENCIA_PAGO = 72;

/** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): consulta y verificacion de pagos. */
export const MCP_PAGOS: McpPluginDef = {
  entidades: ["intentos", "eventos", "pasarelas", "cuentas", "repartos", "valores"],
  acciones: [],
  procedimientos: ["consultaIntento", "historialIntento", "listarPagos", "verificarPago", "guardarReparto", "resumen"],
  descripciones: {
    consultaIntento: "El pago del cliente con su token (estado, instrucciones e historial).",
    historialIntento: "La bitacora de estados del pago (la misma que devuelve el detalle).",
    listarPagos: "La pagina de pagos de la app (por estado, metodo, proveedor o tiquete).",
    verificarPago: "Aprueba o rechaza el comprobante recibido (permiso `pagos.verificar`).",
    guardarReparto: "Guarda el reparto entero de una empresa (los pesos de sus pasarelas, que suman 100 %).",
    resumen: "El total cobrado y, por cuenta, lo recibido, los cobros y los porcentajes (real y pedido).",
  },
  fichas: {
    verificarPago: { resumen: "Dejar el pago {ipago} como {estado}", delicada: true },
    guardarReparto: { resumen: "Guardar el reparto de la empresa {iempresa}", delicada: true },
  },
};

// ===================================================================================== tipos

/** Metodo de cobro de una pasarela. */
export type MetodoPasarela = (typeof METODOS_PASARELA)[number];

/** Una pasarela de cobro (fila de `pag_pasarelas`): es de la APP, no de una empresa. */
export type FilaPasarela = { ipasarela: string; iapp: string; metodo: MetodoPasarela; proveedor: NombreProveedor; nombre: string; mascara: string | null; pct_bp: number | null; fijo: number | null; iva_bp: number | null; bactiva: boolean; fhcre: string | null };

/** Una cuenta de cobro (fila de `pag_cuentas`): la fila de una pasarela de transferencia (o de linea) que recibe el dinero. */
export type FilaCuenta = { icuenta: string; iapp: string; ipasarela: string; metodo: MetodoPasarela; banco: string | null; tipo: string | null; numero: string | null; titular: string | null; documento: string | null; breb_tipo: string | null; breb_valor: string | null; bactiva: boolean };

/** El reparto de una empresa (fila de `pag_repartos`): el peso (en puntos basicos) de una pasarela en esa empresa. */
export type FilaReparto = { id: string; iapp: string; iempresa: string; ipasarela: string; metodo: MetodoPasarela; peso_bp: number; bactiva: boolean; fhcre: string | null };

/** Los valores de FABRICA de un proveedor (fila de `pag_valores`): la comision, el IVA y el enlace a su documentacion. */
export type FilaValorFabrica = { ivalor: string; proveedor: NombreProveedor; pct_bp: number; iva_bp: number; fijo: number; url_doc: string | null; fhactual: string | null };

/** El reparto que se guarda de una empresa: el conjunto ENTERO (sus pasarelas y el peso de cada una). */
export type EntradaReparto = { iempresa: string; repartos: { ipasarela: string; peso_bp: number }[] };

/** Lo que devuelve `guardarReparto`: el reparto ya guardado (con su id y su metodo). */
export type RepartoGuardado = { iempresa: string; repartos: FilaReparto[] };

/** La cuenta de un resumen: lo recibido, los cobros y los porcentajes (real y pedido). */
export type ResumenCuenta = { ipasarela: string; nombre: string; metodo: MetodoPasarela; proveedor: NombreProveedor; iempresa: string | null; recibido: number; cobros: number; pct_real: number; pct_pedido: number };

/** El resumen de los cobros de una empresa (o de la app entera): el total y el detalle por cuenta. */
export type ResumenPagos = { iempresa: string | null; total: number; cobros: number; cuentas: ResumenCuenta[] };

/** Una cuenta candidata a recibir un cobro (lo que ve el elector: el peso, lo recibido, si esta activa y si tiene datos). */
export type CandidatoCuenta = { id: string; peso_bp: number; recibido: number; habilitada: boolean; con_datos?: boolean };

/** Por que no se puede elegir una cuenta (lo que dice el fallo del cobro). */
export type FaltasCuenta = { motivo: "sin_cuentras" | "todas_inactivas" | "sin_llaves"; detalle: string };

/** Metodo de pago. */
export type MetodoPago = (typeof METODOS_PAGO)[number];

/** Banco o billetera de una transferencia (lo declara la app: DER no quema el catalogo de bancos). */
export type BancoPago = string;

/** Nombre de un proveedor de pagos (adaptador). */
export type NombreProveedor = (typeof PROVEEDORES_PAGO)[number];

/** Estado de un intento de pago. */
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

/** Resultado de una verificacion: aprobado o rechazado. */
export type EstadoVerificacion = (typeof ESTADOS_VERIFICACION)[number];

/** Regla del proveedor simulado. */
export type ReglaSimulado = (typeof REGLAS_SIMULADO)[number];

/** Un intento de pago (fila de `pag_intentos`): `ipago` es su id y `referencia` su token publico. */
export type IntentoPago = FilaFechas & { ipago: string; iapp: string; itiquete: string | null; iempresa: string | null; ipasarela: string | null; monto: number; moneda: string; metodo: MetodoPago; banco: BancoPago | null; proveedor: NombreProveedor; estado: EstadoPago; referencia: string; url_pago: string | null; comprobante: string | null; jdatos: unknown; medio_pago: string | null; txn_id: string | null; fh_pago: string | null; motivo: string | null; numero_comprobante: string | null };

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
export type ResultadoCrearIntento = { referencia: string; url_pago?: string; instrucciones?: string; txn_id?: string; medio?: string };

/** Lo que devuelve `webhook` de un adaptador (null = la peticion no venia firmada por el proveedor). */
export type ResultadoWebhook = { referencia: string; estado: EstadoPago; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string };

/** Lo que devuelve `verificar` (o `detalle`) de un adaptador: el estado y los datos de la transaccion, si los da. */
export type ResultadoVerificar = { estado: EstadoPago; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string };

/** El adaptador de un proveedor: crea el intento, consulta el estado y lee su webhook (con firma verificada). */
export type ProveedorPago = { nombre: NombreProveedor; habilitado: boolean; crearIntento(intento: IntentoPago): Promise<ResultadoCrearIntento>; verificar(referencia: string, txn_id?: string | null): Promise<EstadoPago>; detalle?(referencia: string, txn_id?: string | null): Promise<ResultadoVerificar>; webhook(request: Request): Promise<ResultadoWebhook | null>; simular?(referencia: string, estado: EstadoPago): boolean };

/** Los adaptadores de proveedor, por su nombre (los que arman la configuracion del plugin). */
export type AdaptadoresPagos = Record<string, ProveedorPago>;

/** Los datos de la cuenta que recibe las transferencias (se configuran por app). */
export type CuentaPago = { banco?: string; numero?: string; tipo?: string; titular?: string; instrucciones?: string };

/**
 * Configuracion de un proveedor: su llave (sin llave no hay firma y el adaptador queda deshabilitado) y su URL.
 * `entorno` (produccion/sandbox), `centavos` (el monto que da el consumidor ya viene en centavos) y `habilitado: false`
 * (apagar un adaptador que si tiene llave) son de los proveedores que hablan con una pasarela.
 */
export type ConfigProveedor = { llave?: string; publica?: string; url?: string; regla?: ReglaSimulado; montoMaximo?: number; entorno?: "produccion" | "sandbox"; centavos?: boolean; habilitado?: boolean };

/** Configuracion del plugin: moneda, cuentas por app, canal del efectivo, proveedores y el secreto de cifrado. */
export type PagosConfig = { moneda?: string; cuentas?: Record<string, CuentaPago>; cuentaPorDefecto?: CuentaPago; canalEfectivo?: string; proveedores?: Partial<Record<NombreProveedor, ConfigProveedor>>; proveedorTarjeta?: NombreProveedor; cifrado?: { secreto?: string } };

/** El evento de un cambio de estado (lo que el consumidor recibe con el aviso). */
export type EventoPagoCambio = { clase: string; estadoAnterior: EstadoPago | null; estado: EstadoPago; datos: unknown };

/** El aviso de cambio de estado (lo que el consumidor recibe: `services.alCambiarEstado`). */
export type AvisoPagos = (intento: IntentoPago, anterior: EstadoPago | null, evento: EventoPagoCambio) => Promise<void> | void;

/** Servicios del consumidor: `alCambiarEstado` avisa cada cambio (para notificar y mover el tiquete). */
export type PagosServicios = { alCambiarEstado?: ((intento: IntentoPago, anterior: EstadoPago | null, evento?: EventoPagoCambio) => Promise<void> | void) };

/** Alta de un intento de pago. `iapp` no viaja en el cuerpo: sale de la cabecera `x-app` o de la sesion. */
export type IntentoInput = { itiquete?: string | null; iempresa?: string | null; ipasarela?: string | null; monto: number; moneda?: string; metodo: MetodoPago; banco?: BancoPago | null; proveedor?: NombreProveedor; descripcion?: string; items?: ConceptoPago[]; empresa?: EmpresaPago; cliente?: ClientePago; dinero?: DineroPago };

/** Subida del comprobante de una transferencia (`comprobante` es el id del archivo). */
export type ComprobanteInput = { referencia: string; comprobante: string };

/** Verificacion de un admin: aprueba o rechaza el pago que esta en verificacion. */
export type VerificarInput = { ipago?: string; referencia?: string; estado: EstadoVerificacion; nota?: string | null };

/** Forzado del resultado en el proveedor simulado (endpoint de pruebas). */
export type SimularInput = { resultado: EstadoVerificacion };

/** Filtros de la lista de pagos de una app. */
export type FiltrosPagos = { estado?: EstadoPago; metodo?: MetodoPago; proveedor?: NombreProveedor; itiquete?: string; desde?: string; hasta?: string; page?: number; pageSize?: number };

/** Pagina de pagos (el total es de lo que cumple los filtros, no de la pagina). */
export type PaginaPagos = { pagos: IntentoPago[]; total: number; page: number; pageSize: number };

/** Lo que responde el webhook de un proveedor (con los datos de la transaccion, si el proveedor los dio). */
export type RespuestaWebhook = { referencia: string; estado: EstadoPago; ipago: string; txn_id?: string; medio?: string; fh_pago?: string; motivo?: string };

/** El resultado de mover un pago de estado: `ok: false` si la transicion no era valida (queda registrado en el historial). */
export type ResultadoMoverEstado = { ok: boolean; intento: IntentoPago; anterior: EstadoPago | null; error: string | null };

/**
 * El controller de filas PLANAS con el que trabaja la logica del plugin (lo que ve `fns/`): sin POJOs y sin relaciones.
 * Es el contrato compartido `ControladorTabla` de `03-plugins/00-common/schemas.ts`.
 */
export type ControladorPagos = ControladorTabla;

/** Lo que la logica del plugin necesita del server: sus tablas, la configuracion, los adaptadores y el aviso. */
export type ContextoPagos = { intentos: ControladorPagos; eventos: ControladorPagos; pasarelas: ControladorPagos; cuentas: ControladorPagos; repartos: ControladorPagos; valores: ControladorPagos; cfg: PagosConfig; adaptadores: AdaptadoresPagos; avisar: AvisoPagos | null };

/** Verbos de servidor del plugin armado (sin HTTP: las mismas funciones que usan los handlers). */
export type VerbosPagos = { crearIntento(iapp: string, input: IntentoInput): Promise<IntentoPago>; consultaIntento(referencia: string): Promise<DetalleIntento>; subirComprobante(referencia: string, comprobante: string, iapp?: string | null): Promise<IntentoPago>; verificarPago(ipago: string, estado: EstadoVerificacion, nota?: string | null, iapp?: string | null): Promise<IntentoPago>; listarPagos(iapp: string, filtros?: FiltrosPagos): Promise<PaginaPagos>; webhookPago(proveedor: string, request: Request): Promise<RespuestaWebhook>; simular(ipago: string, resultado: EstadoVerificacion, iapp?: string | null): Promise<IntentoPago>; historial(ipago: string): Promise<EventoPago[]>; historialIntento(referencia: string): Promise<EventoPago[]>; moverEstado(ipago: string, nuevo: EstadoPago, clase?: string, datos?: unknown): Promise<ResultadoMoverEstado>; comprobante(referencia: string): Promise<ComprobantePago>; guardarReparto(iapp: string, entrada: EntradaReparto): Promise<RepartoGuardado>; resumen(iapp: string, iempresa: string | null, desde?: string | null, hasta?: string | null): Promise<ResumenPagos> };

// ===================================================================================== zod

/** Zod de los datos de la cuenta que recibe las transferencias. */
export const ZCuentaPago = z.strictObject({ banco: z.string().trim().min(1).max(60).optional(), numero: z.string().trim().min(1).max(60).optional(), tipo: z.string().trim().min(1).max(40).optional(), titular: z.string().trim().min(1).max(160).optional(), instrucciones: z.string().trim().min(1).max(1000).optional() });

/** Zod de la configuracion de un proveedor. */
export const ZConfigProveedor = z.strictObject({ llave: z.string().trim().min(1).max(400).optional(), publica: z.string().trim().min(1).max(200).optional(), url: z.string().trim().min(1).max(500).optional(), regla: z.enum(REGLAS_SIMULADO).optional(), montoMaximo: z.number().int().min(0).optional(), entorno: z.enum(["produccion", "sandbox"]).optional(), centavos: z.boolean().optional(), habilitado: z.boolean().optional() });

/** Zod de la configuracion del plugin. */
export const ZPagosConfig = z.strictObject({ moneda: z.string().trim().min(1).max(8).default(MONEDA_DEFECTO), cuentas: z.record(z.string(), ZCuentaPago).default({}), cuentaPorDefecto: ZCuentaPago.optional(), canalEfectivo: z.string().trim().min(1).max(40).default(CANAL_EFECTIVO_DEFECTO), proveedores: z.strictObject({ simulado: ZConfigProveedor.optional(), wompi: ZConfigProveedor.optional(), stripe: ZConfigProveedor.optional(), mercadopago: ZConfigProveedor.optional(), manual: ZConfigProveedor.optional() }).default({}), proveedorTarjeta: z.enum(PROVEEDORES_PAGO).default(PROVEEDOR_TARJETA_DEFECTO), cifrado: z.strictObject({ secreto: z.string().trim().min(8).max(400).optional() }).optional() });

/** Zod de un concepto del comprobante. */
export const ZConceptoPago = z.strictObject({ nombre: z.string().trim().min(1).max(200), cantidad: z.number().int().min(1).max(100000), valor_unitario: z.number().int().min(0).max(1000000000), valor_total: z.number().int().min(0).max(1000000000) });

/** Zod del desglose del dinero de un pago. */
export const ZDineroPago = z.strictObject({ bruto: z.number().int().min(0).max(1000000000), comision: z.number().int().min(0).max(1000000000), neto: z.number().int().min(0).max(1000000000), asume_comision: z.enum(["cliente", "empresa"]).nullable().default(null) });

/** Zod de la empresa que cobra. */
export const ZEmpresaPago = z.strictObject({ nombre: z.string().trim().max(160).nullable().default(null) });

/** Zod del cliente que paga. */
export const ZClientePago = z.strictObject({ telefono: z.string().trim().max(40).nullable().default(null), nombre: z.string().trim().max(160).nullable().default(null) });

/** Zod del alta de un intento de pago. */
export const ZIntentoInput: ZodOf<IntentoInput> = z.strictObject({ itiquete: z.string().trim().min(1).max(40).nullish(), iempresa: z.string().trim().min(1).max(40).nullish(), ipasarela: z.string().trim().min(1).max(40).nullish(), monto: z.number().int().min(0).max(1000000000), moneda: z.string().trim().min(1).max(8).optional(), metodo: z.enum(METODOS_PAGO), banco: z.string().trim().min(1).max(60).nullish(), proveedor: z.enum(PROVEEDORES_PAGO).optional(), descripcion: z.string().trim().max(500).optional(), items: z.array(ZConceptoPago).max(50).optional(), empresa: ZEmpresaPago.optional(), cliente: ZClientePago.optional(), dinero: ZDineroPago.optional() });

/** Zod del reparto de una empresa: el conjunto entero de sus pasarelas con el peso de cada una. */
export const ZEntradaReparto: ZodOf<EntradaReparto> = z.strictObject({ iempresa: z.string().trim().min(1).max(40), repartos: z.array(z.strictObject({ ipasarela: z.string().trim().min(1).max(40), peso_bp: z.number().int().min(0).max(PESO_TOTAL_BP) })).max(50) });

/** Zod de la subida del comprobante. */
export const ZComprobanteInput = z.strictObject({ referencia: z.string().trim().min(1).max(64), comprobante: z.string().trim().min(1).max(200) });

/** Zod de la verificacion de un admin (hace falta `ipago` o `referencia`: sin ninguno no se sabe que pago es). */
export const ZVerificarInput: ZodOf<VerificarInput> = z.strictObject({ ipago: z.string().trim().min(1).max(40).optional(), referencia: z.string().trim().min(1).max(64).optional(), estado: z.enum(ESTADOS_VERIFICACION), nota: z.string().trim().max(1000).nullish() }).superRefine((d, ctx) => {
  if (d.ipago || d.referencia) return;
  ctx.addIssue({ code: "custom", message: "Falta «ipago» o «referencia»: no se sabe que pago verificar", path: ["ipago"] });
});

/** Zod del forzado del resultado del proveedor simulado. */
export const ZSimularInput = z.strictObject({ resultado: z.enum(ESTADOS_VERIFICACION) });

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_PAGOS: readonly RenombreTabla[] = [
  { de: "pagos_intentos", a: "pag_intentos" },
  { de: "pagos_eventos", a: "pag_eventos" },
];

/** Una pasarela con el peso que tiene en el reparto de una empresa (lo que ve la validacion). */
export type GrupoReparto = { metodo: MetodoPasarela; ipasarela: string; peso_bp: number };

/** El descuadre de un metodo: lo que falta (o sobra) para que los pesos sumen el 100 %. */
export type DescuadreReparto = { metodo: MetodoPasarela; faltan: number; sobran: number };
