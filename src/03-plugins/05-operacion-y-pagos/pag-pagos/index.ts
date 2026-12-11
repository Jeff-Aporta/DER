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
 * const pg = createClient(pagosPlugin, { baseUrl: "/api", headers: auth.headers });
 * const intento = await pg.crearIntento({ metodo: "transferencia", monto: 25000, banco: "nequi" });
 * await pg.subirComprobante({ referencia: intento.referencia, comprobante: "arch_1" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { listar, nonNullable, pk, security, unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { consultaLimpia } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/reglas.ts";
import type { ComprobanteInput, ComprobantePago, DetalleIntento, EventoVista, IntentoInput, IntentoPago, PaginaPagos, RespuestaWebhook, SimularInput, VerificarInput } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
import { ZComprobanteInput, ZIntentoInput, ZSimularInput, ZVerificarInput } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/operaciones.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/proveedores.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/reglas.ts";

/** JSON transversal de pagos: los intentos de una app, su historial y las rutas del flujo de pago. */
export const pagosPlugin: PluginDef = {
  name: "pagos",
  singular: "pagos",
  plural: "pagos/s",
  // %intento -> pagos/intento/{referencia} (el pago de un cliente, con su token)
  alias: { intento: "@intentos#singular/{referencia}" },
  entities: {
    intentos: {
      name: "@name.intento",
      singular: "@singular/intento",
      plural: "@plural/intentos",
      table: "pag_intentos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          ipago: { type: "string", pk, length: 40, listar },
          iapp: { type: "string", length: 40, nonNullable, listar },
          itiquete: { type: "string", length: 40, listar },
          monto: { type: "int", nonNullable, listar },
          moneda: { type: "string", length: 8, nonNullable, default: "COP", listar },
          metodo: { type: "string", enum: ["transferencia", "tarjeta", "efectivo"], nonNullable, listar },
          banco: { type: "string", length: 60, listar },
          proveedor: { type: "string", enum: ["simulado", "wompi", "stripe", "mercadopago", "manual"], nonNullable, listar },
          estado: { type: "string", enum: ["creado", "pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"], nonNullable, default: "creado", listar },
          referencia: { type: "string", length: 64, nonNullable, unique, listar },
          url_pago: { type: "string", length: 500 },
          comprobante: { type: "string", length: 200 },
          jdatos: { type: "json" },
          fhcre: { type: "datetime", nonNullable, listar, orden: 15 },
          fhact: { type: "datetime" },
          medio_pago: { type: "string", length: 40, listar },
          txn_id: { type: "string", length: 80, listar },
          fh_pago: { type: "datetime", listar },
          motivo: { type: "string", length: 500 },
          numero_comprobante: { type: "string", length: 64, listar },
        },
      },
    },
    eventos: {
      name: "@name.evento",
      singular: "@singular/evento",
      plural: "@plural/eventos",
      table: "pag_eventos",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          id: { type: "string", pk, length: 40, listar },
          iapp: { type: "string", length: 40, nonNullable, listar },
          ipago: { type: "string", length: 40, nonNullable, listar },
          clase: { type: "string", length: 40, nonNullable, listar },
          estadoAnterior: { type: "string", length: 40 },
          estado: { type: "string", length: 40, listar },
          datos: { type: "json" },
          fhcre: { type: "datetime", nonNullable, listar },
        },
      },
    },
  },
  irregularPaths: {
    crearIntento: {
      method: "POST",
      path: "@intentos#singular",
      security: "protected",
      zod: ZIntentoInput,
      returns: "json",
      action: {
        /** `POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesion). */
        fn: function crearIntento(this: ClientPlugin, input: IntentoInput): Promise<IntentoPago> {
          return this.call<IntentoPago>("crearIntento", input);
        },
      },
    },
    consultaIntento: {
      method: "GET",
      path: "%intento",
      security: "public",
      returns: "json",
      action: {
        /** `GET pagos/intento/{referencia}`: el pago del cliente con su token (estado, instrucciones e historial). */
        fn: function consultaIntento(this: ClientPlugin, referencia: string): Promise<DetalleIntento> {
          return this.call<DetalleIntento>("consultaIntento", undefined, { referencia });
        },
      },
    },
    historialIntento: {
      method: "GET",
      path: "%intento/historial",
      security: "public",
      returns: "json",
      action: {
        /** `GET pagos/intento/{referencia}/historial`: la bitacora de estados del pago (la misma que devuelve el detalle). */
        fn: function historialIntento(this: ClientPlugin, referencia: string): Promise<EventoVista[]> {
          return this.call<EventoVista[]>("historialIntento", undefined, { referencia });
        },
      },
    },
    comprobanteIntento: {
      method: "GET",
      path: "%intento/comprobante",
      security: "public",
      returns: "json",
      action: {
        /** `GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (numero, fecha, empresa, cliente, conceptos, subtotal, comision, total, estado, referencia y el texto). */
        fn: function comprobanteIntento(this: ClientPlugin, referencia: string): Promise<ComprobantePago> {
          return this.call<ComprobantePago>("comprobanteIntento", undefined, { referencia });
        },
      },
    },
    subirComprobante: {
      method: "POST",
      path: "@plural/comprobante",
      security: "public",
      zod: ZComprobanteInput,
      returns: "json",
      action: {
        /** `POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia (pasa a `en_verificacion`). */
        fn: function subirComprobante(this: ClientPlugin, input: ComprobanteInput): Promise<IntentoPago> {
          return this.call<IntentoPago>("subirComprobante", input);
        },
      },
    },
    verificarPago: {
      method: "POST",
      path: "@plural/verificar",
      security: { action: "pagos.verificar" },
      zod: ZVerificarInput,
      returns: "json",
      action: {
        /** `POST pagos/s/verificar`: un admin (permiso `pagos.verificar`) aprueba o rechaza el comprobante recibido. */
        fn: function verificarPago(this: ClientPlugin, input: VerificarInput): Promise<IntentoPago> {
          return this.call<IntentoPago>("verificarPago", input);
        },
      },
    },
    webhookPago: {
      method: "POST",
      path: "@plural/webhook/{proveedor}",
      security: "public",
      returns: "json",
      action: {
        /** `POST pagos/s/webhook/{proveedor}`: el aviso del proveedor (solo con la firma valida de su llave). */
        fn: function webhookPago(this: ClientPlugin, proveedor: string, cuerpo: unknown): Promise<RespuestaWebhook> {
          return this.call<RespuestaWebhook>("webhookPago", cuerpo, { proveedor });
        },
      },
    },
    listarPagos: {
      method: "GET",
      path: "@plural",
      security: { action: "pagos.ver" },
      returns: "json",
      action: {
        /** `GET pagos?estado=&metodo=&proveedor=&itiquete=&page=&pageSize=`: la pagina de pagos de la app. */
        fn: function listarPagos(this: ClientPlugin, filtros?: Record<string, string | number | undefined>): Promise<PaginaPagos> {
          return this.call<PaginaPagos>("listarPagos", consultaLimpia(filtros));
        },
      },
    },
    simularPago: {
      method: "POST",
      path: "@plural/simular/{ipago}",
      security: "protected",
      zod: ZSimularInput,
      returns: "json",
      action: {
        /** `POST pagos/s/simular/{ipago}`: endpoint de pruebas: fuerza el resultado del proveedor simulado. */
        fn: function simularPago(this: ClientPlugin, ipago: string, input: SimularInput): Promise<IntentoPago> {
          return this.call<IntentoPago>("simularPago", input, { ipago });
        },
      },
    },
  },
};
