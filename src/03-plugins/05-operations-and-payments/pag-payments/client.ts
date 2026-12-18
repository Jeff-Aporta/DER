/**
 * Plugin de pagos: el JSON TRANSVERSAL de los intentos de pago de una APP (aislados por `iapp`). Tres metodos:
 * `transferencia` (instrucciones con la cuenta de la app, el cliente sube el comprobante y un admin lo verifica),
 * `tarjeta` (la resuelve un proveedor: simulado, wompi, stripe o mercadopago) y `efectivo` (se acuerda por el canal
 * configurado, whatsapp por defecto). Todo cambio de estado avisa al consumidor con `alCambiarEstado`.
 *
 *   pag_intentos  (ipago, iapp, itiquete, monto, moneda, metodo, banco, proveedor, estado, referencia, url_pago, comprobante, jdatos, fhcre, fhact, medio_pago, txn_id, fh_pago, motivo, numero_comprobante)
 *   pag_eventos   (id, iapp, ipago, clase, estadoAnterior, estado, datos, fhcre)
 *
 * `referencia` es el token publico del intento: con el, el cliente consulta su pago y sube su comprobante. El webhook de
 * cada proveedor es publico, pero solo con la firma valida de su llave.
 *
 * Ademas del detalle del pago, el plugin expone la bitacora (`GET pagos/intento/{referencia}/historial`) y el comprobante
 * de pago (`GET pagos/intento/{referencia}/comprobante`): numero, fecha, empresa, cliente, conceptos, subtotal, comision,
 * total, estado, referencia y el texto para WhatsApp.
 *
 * ```ts
 * const pg = createClient(paymentsPlugin, { baseUrl: "/api", headers: auth.headers });
 * const intento = await pg.createIntent({ metodo: "transferencia", monto: 25000, banco: "nequi" });
 * await pg.subirComprobante({ referencia: intento.referencia, comprobante: "arch_1" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { list, nonNullable, pk, security, unique } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { cleanQuery } from "./fns/policy.ts";
import type { ReceiptInput, ReceiptPayment, DetailIntento, EventView, IntentoInput, IntentoPayment, PagePayments, RespuestaWebhook, SimulateInput, VerifyInput } from "./schemas.ts";
import { ZReceiptInput, ZIntentoInput, ZSimulateInput, ZVerifyInput } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/operations.ts";
export * from "./fns/providers.ts";
export * from "./fns/policy.ts";

/** JSON transversal de pagos: los intentos de una app, su historial y las rutas del flujo de pago. */
export const paymentsPlugin: PluginDef = {
  name: "pagos",
  description: "Los intentos de pago de una app, aislados por `iapp`: transferencia (con comprobante que verifica un admin), tarjeta (la resuelve un proveedor) y efectivo (se acuerda por un canal). Cada cambio de estado queda en el historial y avisa al consumidor.",
  singular: "pagos",
  plural: "pagos/s",
  // %intento -> pagos/intento/{referencia} (el pago de un cliente, con su token)
  alias: { intento: "@intentos#singular/{referencia}" },
  entities: {
    intentos: {
      name: "@name.intento",
      description: "Un intento de pago de una app: cuánto se debe, por qué método y proveedor, y en qué estado va. Su `referencia` es el token público con el que el cliente lo consulta.",
      singular: "@singular/intento",
      plural: "@plural/intentos",
      table: "pag_intentos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Intentos de pago por app, con el método, el proveedor, el estado y los datos de la transacción.",
        columns: {
          ipago: { type: "string", pk, length: 40, listar: list, description: "Id interno del intento de pago (`pg_...`)." },
          iapp: { type: "string", length: 40, nonNullable, listar: list, description: "App (instancia de negocio) dueña del intento; una app nunca ve los pagos de otra." },
          itiquete: { type: "string", length: 40, listar: list, description: "Id del tiquete al que se asocia el pago, si lo hay." },
          monto: { type: "int", nonNullable, listar: list, description: "Monto a pagar, en entero, en la moneda del intento." },
          moneda: { type: "string", length: 8, nonNullable, default: "COP", listar: list, description: "Código de la moneda del pago; `COP` por defecto." },
          metodo: { type: "string", enum: ["transferencia", "tarjeta", "efectivo"], nonNullable, listar: list, description: "Método de pago: `transferencia`, `tarjeta` o `efectivo`." },
          banco: { type: "string", length: 60, listar: list, description: "Banco o medio de la transferencia (texto libre que declara la app, como `nequi`)." },
          proveedor: { type: "string", enum: ["simulado", "wompi", "stripe", "mercadopago", "manual"], nonNullable, listar: list, description: "Quién procesa el pago: `simulado`, `wompi`, `stripe`, `mercadopago` o `manual` (transferencia y efectivo, sin pasarela)." },
          estado: { type: "string", enum: ["creado", "pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"], nonNullable, default: "creado", listar: list, description: "Estado del pago: creado, pendiente, en_verificacion, aprobado, rechazado, anulado, error o expirado." },
          referencia: { type: "string", length: 64, nonNullable, unique, listar: list, description: "Token público e irrepetible del intento: con él el cliente consulta su pago y sube su comprobante." },
          url_pago: { type: "string", length: 500, description: "Dirección del checkout del proveedor donde el cliente paga con tarjeta." },
          comprobante: { type: "string", length: 200, description: "Id del archivo del comprobante de transferencia subido por el cliente." },
          jdatos: { type: "json", description: "JSON con lo propio del método (instrucciones, cuenta, canal, descripción) y de la factura (items, empresa, cliente y dinero)." },
          fhcre: { type: "datetime", nonNullable, listar: list, orden: 15, description: "Fecha y hora de creación del intento." },
          fhact: { type: "datetime", description: "Fecha y hora del último cambio del intento." },
          medio_pago: { type: "string", length: 40, listar: list, description: "Medio real con que se pagó, según el proveedor (CARD, PSE, NEQUI, DAVIPLATA, BANCOLOMBIA_QR)." },
          txn_id: { type: "string", length: 80, listar: list, description: "Id de la transacción en el proveedor." },
          fh_pago: { type: "datetime", listar: list, description: "Fecha y hora en que el proveedor registró el pago." },
          motivo: { type: "string", length: 500, description: "Motivo del rechazo o del error del pago, cuando el proveedor lo informa." },
          numero_comprobante: { type: "string", length: 64, listar: list, description: "Número del comprobante de pago con el formato `COM-{fecha}-{secuencia}`; la secuencia es por app y por día." },
        },
      },
    },
    eventos: {
      name: "@name.evento",
      description: "Un evento del historial de un intento de pago: alta, comprobante, cambio de estado, webhook, verificación o transición rechazada.",
      singular: "@singular/evento",
      plural: "@plural/eventos",
      table: "pag_eventos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Bitácora de eventos de los intentos de pago, aislada por app.",
        columns: {
          id: { type: "string", pk, length: 40, listar: list, description: "Id del evento." },
          iapp: { type: "string", length: 40, nonNullable, listar: list, description: "App dueña del evento." },
          ipago: { type: "string", length: 40, nonNullable, listar: list, description: "Id del intento de pago al que pertenece el evento." },
          clase: { type: "string", length: 40, nonNullable, listar: list, description: "Clase del evento (alta, comprobante, estado, webhook, verificación o transición)." },
          estadoAnterior: { type: "string", length: 40, description: "Estado del pago antes del evento; vacío en el alta." },
          estado: { type: "string", length: 40, listar: list, description: "Estado del pago después del evento." },
          datos: { type: "json", description: "Datos adicionales del evento en JSON." },
          fhcre: { type: "datetime", nonNullable, listar: list, description: "Fecha y hora del evento." },
        },
      },
    },
  },
  irregularPaths: {
    createIntent: {
      description: "`POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`.",
      method: "POST",
      path: "@intentos#singular",
      security: "protected",
      zod: ZIntentoInput,
      returns: "json",
      action: {
        /** `POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesion). */
        fn: function createIntent(this: ClientPlugin, input: IntentoInput): Promise<IntentoPayment> {
          return this.call<IntentoPayment>("createIntent", input);
        },
      },
    },
    queryIntent: {
      description: "`GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial.",
      method: "GET",
      path: "%intento",
      security: "public",
      returns: "json",
      action: {
        /** `GET pagos/intento/{referencia}`: el pago del cliente con su token (estado, instrucciones e historial). */
        fn: function queryIntent(this: ClientPlugin, reference: string): Promise<DetailIntento> {
          return this.call<DetailIntento>("queryIntent", undefined, { referencia: reference });
        },
      },
    },
    historialIntento: {
      description: "`GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago.",
      method: "GET",
      path: "%intento/historial",
      security: "public",
      returns: "json",
      action: {
        /** `GET pagos/intento/{referencia}/historial`: la bitacora de estados del pago (la misma que devuelve el detalle). */
        fn: function historialIntento(this: ClientPlugin, reference: string): Promise<EventView[]> {
          return this.call<EventView[]>("historialIntento", undefined, { referencia: reference });
        },
      },
    },
    comprobanteIntento: {
      description: "`GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp).",
      method: "GET",
      path: "%intento/comprobante",
      security: "public",
      returns: "json",
      action: {
        /** `GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (numero, fecha, empresa, cliente, conceptos, subtotal, comision, total, estado, referencia y el texto). */
        fn: function comprobanteIntento(this: ClientPlugin, reference: string): Promise<ReceiptPayment> {
          return this.call<ReceiptPayment>("comprobanteIntento", undefined, { referencia: reference });
        },
      },
    },
    subirComprobante: {
      description: "`POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`.",
      method: "POST",
      path: "@plural/comprobante",
      security: "public",
      zod: ZReceiptInput,
      returns: "json",
      action: {
        /** `POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia (pasa a `en_verificacion`). */
        fn: function subirComprobante(this: ClientPlugin, input: ReceiptInput): Promise<IntentoPayment> {
          return this.call<IntentoPayment>("subirComprobante", input);
        },
      },
    },
    verificarPago: {
      description: "`POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido.",
      method: "POST",
      path: "@plural/verificar",
      security: { action: "pagos.verificar" },
      zod: ZVerifyInput,
      returns: "json",
      action: {
        /** `POST pagos/s/verificar`: un admin (permiso `pagos.verificar`) aprueba o rechaza el comprobante recibido. */
        fn: function verificarPago(this: ClientPlugin, input: VerifyInput): Promise<IntentoPayment> {
          return this.call<IntentoPayment>("verificarPago", input);
        },
      },
    },
    webhookPago: {
      description: "`POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago.",
      method: "POST",
      path: "@plural/webhook/{proveedor}",
      security: "public",
      returns: "json",
      action: {
        /** `POST pagos/s/webhook/{proveedor}`: el aviso del proveedor (solo con la firma valida de su llave). */
        fn: function webhookPago(this: ClientPlugin, provider: string, body: unknown): Promise<RespuestaWebhook> {
          return this.call<RespuestaWebhook>("webhookPago", body, { proveedor: provider });
        },
      },
    },
    listPayments: {
      description: "`GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`.",
      method: "GET",
      path: "@plural",
      security: { action: "pagos.ver" },
      returns: "json",
      action: {
        /** `GET pagos?estado=&metodo=&proveedor=&itiquete=&page=&pageSize=`: la pagina de pagos de la app. */
        fn: function listPayments(this: ClientPlugin, filters?: Record<string, string | number | undefined>): Promise<PagePayments> {
          return this.call<PagePayments>("listPayments", cleanQuery(filters));
        },
      },
    },
    simularPago: {
      description: "`POST pagos/s/simular/{ipago}`: endpoint de pruebas que fuerza el resultado del proveedor simulado.",
      method: "POST",
      path: "@plural/simular/{ipago}",
      security: "protected",
      zod: ZSimulateInput,
      returns: "json",
      action: {
        /** `POST pagos/s/simular/{ipago}`: endpoint de pruebas: fuerza el resultado del proveedor simulado. */
        fn: function simularPago(this: ClientPlugin, ipago: string, input: SimulateInput): Promise<IntentoPayment> {
          return this.call<IntentoPayment>("simularPago", input, { ipago });
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `paymentsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pagosPlugin = paymentsPlugin;
