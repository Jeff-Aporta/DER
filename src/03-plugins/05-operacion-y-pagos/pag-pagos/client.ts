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
import { cleanQuery } from "@Jeff-Aporta/DER/src/00-common/utiles.ts";
import { administrable, b36, exposed, listar, nonNullable, pk, security, unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ComprobanteInput, ComprobantePago, DetalleIntento, EntradaReparto, EventoVista, IntentoInput, IntentoPago, PaginaPagos, RepartoGuardado, ResumenPagos, RespuestaWebhook, SimularInput, VerificarInput } from "./schemas.ts";
import { ACCION_ADMINISTRAR_PASARELAS, ACCION_VER_PASARELAS, METODOS_PASARELA, PROVEEDORES_PAGO, SEGURIDAD_PASARELAS, ZComprobanteInput, ZEntradaReparto, ZIntentoInput, ZSimularInput, ZVerificarInput } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/operaciones.ts";
export * from "./fns/proveedores.ts";
export * from "./fns/reglas.ts";

/** JSON transversal de pagos: los intentos de una app, su historial y las rutas del flujo de pago. */
export const pagosPlugin: PluginDef = {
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
          ipago: { type: "string", pk, length: 40, listar, description: "Id interno del intento de pago (`pg_...`)." },
          iapp: { type: "string", length: 40, nonNullable, listar, description: "App (instancia de negocio) dueña del intento; una app nunca ve los pagos de otra." },
          itiquete: { type: "string", length: 40, listar, description: "Id del tiquete al que se asocia el pago, si lo hay." },
          iempresa: { type: "string", length: 40, listar, description: "Empresa que cobra (la que tiene el reparto de sus cuentas)." },
          ipasarela: { type: "string", length: 40, listar, description: "Pasarela por la que se cobra (la cuenta que quedo elegida en el reparto)." },
          monto: { type: "int", nonNullable, listar, description: "Monto a pagar, en entero, en la moneda del intento." },
          moneda: { type: "string", length: 8, nonNullable, default: "COP", listar, description: "Código de la moneda del pago; `COP` por defecto." },
          metodo: { type: "string", enum: ["transferencia", "tarjeta", "efectivo"], nonNullable, listar, description: "Método de pago: `transferencia`, `tarjeta` o `efectivo`." },
          banco: { type: "string", length: 60, listar, description: "Banco o medio de la transferencia (texto libre que declara la app, como `nequi`)." },
          proveedor: { type: "string", enum: ["simulado", "wompi", "stripe", "mercadopago", "manual"], nonNullable, listar, description: "Quién procesa el pago: `simulado`, `wompi`, `stripe`, `mercadopago` o `manual` (transferencia y efectivo, sin pasarela)." },
          estado: { type: "string", enum: ["creado", "pendiente", "en_verificacion", "aprobado", "rechazado", "anulado", "error", "expirado"], nonNullable, default: "creado", listar, description: "Estado del pago: creado, pendiente, en_verificacion, aprobado, rechazado, anulado, error o expirado." },
          referencia: { type: "string", length: 64, nonNullable, unique, listar, description: "Token público e irrepetible del intento: con él el cliente consulta su pago y sube su comprobante." },
          url_pago: { type: "string", length: 500, description: "Dirección del checkout del proveedor donde el cliente paga con tarjeta." },
          comprobante: { type: "string", length: 200, description: "Id del archivo del comprobante de transferencia subido por el cliente." },
          jdatos: { type: "json", description: "JSON con lo propio del método (instrucciones, cuenta, canal, descripción) y de la factura (items, empresa, cliente y dinero)." },
          fhcre: { type: "datetime", nonNullable, listar, orden: 15, description: "Fecha y hora de creación del intento." },
          fhact: { type: "datetime", description: "Fecha y hora del último cambio del intento." },
          medio_pago: { type: "string", length: 40, listar, description: "Medio real con que se pagó, según el proveedor (CARD, PSE, NEQUI, DAVIPLATA, BANCOLOMBIA_QR)." },
          txn_id: { type: "string", length: 80, listar, description: "Id de la transacción en el proveedor." },
          fh_pago: { type: "datetime", listar, description: "Fecha y hora en que el proveedor registró el pago." },
          motivo: { type: "string", length: 500, description: "Motivo del rechazo o del error del pago, cuando el proveedor lo informa." },
          numero_comprobante: { type: "string", length: 64, listar, description: "Número del comprobante de pago con el formato `COM-{fecha}-{secuencia}`; la secuencia es por app y por día." },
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
          id: { type: "string", pk, length: 40, listar, description: "Id del evento." },
          iapp: { type: "string", length: 40, nonNullable, listar, description: "App dueña del evento." },
          ipago: { type: "string", length: 40, nonNullable, listar, description: "Id del intento de pago al que pertenece el evento." },
          clase: { type: "string", length: 40, nonNullable, listar, description: "Clase del evento (alta, comprobante, estado, webhook, verificación o transición)." },
          estadoAnterior: { type: "string", length: 40, description: "Estado del pago antes del evento; vacío en el alta." },
          estado: { type: "string", length: 40, listar, description: "Estado del pago después del evento." },
          datos: { type: "json", description: "Datos adicionales del evento en JSON." },
          fhcre: { type: "datetime", nonNullable, listar, description: "Fecha y hora del evento." },
        },
      },
    },
    pasarelas: {
      name: "@name.pasarela",
      description: "Una pasarela de cobro de la app: por que metodo cobra, con que proveedor, sus llaves (cifradas) y la comision que aplica. Las empresas se reparten entre las pasarelas con un peso.",
      singular: "@singular/pasarela",
      plural: "@plural/pasarelas",
      table: "pag_pasarelas",
      exposed,
      administrable,
      security: SEGURIDAD_PASARELAS,
      schema: {
        description: "Tabla `pag_pasarelas`: una fila por pasarela de cobro de la app (no es de una empresa).",
        columns: {
          ipasarela: { type: "string", pk, b36, length: 40, listar, description: "Identificador de la pasarela: texto en base 36 que genera el motor." },
          iapp: { type: "string", length: 40, listar, description: "App (instancia de negocio) duena de la pasarela (la pone el servidor: la de la peticion)." },
          metodo: { type: "string", enum: METODOS_PASARELA, nonNullable, listar, description: "Como cobra: `linea` (lo resuelve un proveedor), `transferencia` (a una cuenta) o `efectivo`." },
          proveedor: { type: "string", enum: PROVEEDORES_PAGO, nonNullable, listar, description: "Quien procesa el cobro: `simulado`, `wompi`, `stripe`, `mercadopago` o `manual`." },
          nombre: { type: "string", length: 120, nonNullable, listar, description: "Nombre de la pasarela (lo ve la gente)." },
          llaves: { type: "json", description: "Las llaves del proveedor, CIFRADAS: nunca se devuelven (solo sale la mascara)." },
          mascara: { type: "string", length: 40, listar, description: "La mascara de las llaves (los ultimos caracteres): es lo unico que se ve." },
          pct_bp: { type: "int", description: "Comision propia en puntos basicos (10000 = 100 %); nula = la de fabrica del proveedor." },
          fijo: { type: "int", description: "Comision fija (en la unidad menor del dinero); nula = la de fabrica." },
          iva_bp: { type: "int", description: "IVA de la comision en puntos basicos; nulo = el de fabrica." },
          bactiva: { type: "bool", default: true, nonNullable, listar, description: "Si la pasarela se puede usar en el reparto." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora de alta de la pasarela." },
        },
      },
    },
    cuentas: {
      name: "@name.cuenta",
      description: "Una cuenta de cobro: los datos con los que la empresa recibe (banco, numero, titular y la llave Bre-B). Es la fila que el reparto pesa.",
      singular: "@singular/cuenta",
      plural: "@plural/cuentas",
      table: "pag_cuentas",
      exposed,
      administrable,
      security: SEGURIDAD_PASARELAS,
      schema: {
        description: "Tabla `pag_cuentas`: una fila por cuenta de cobro (de una pasarela de transferencia o de linea).",
        columns: {
          icuenta: { type: "string", pk, b36, length: 40, listar, description: "Identificador de la cuenta: texto en base 36 que genera el motor." },
          iapp: { type: "string", length: 40, listar, description: "App duena de la cuenta (la pone el servidor)." },
          ipasarela: { type: "string", length: 40, nonNullable, listar, description: "Pasarela a la que pertenece la cuenta." },
          metodo: { type: "string", enum: METODOS_PASARELA, listar, description: "Metodo de la pasarela a la que pertenece la cuenta (lo pone el servidor)." },
          banco: { type: "string", length: 60, listar, description: "Banco de la cuenta." },
          tipo: { type: "string", length: 40, listar, description: "Tipo de cuenta (ahorro, corriente…)." },
          numero: { type: "string", length: 60, listar, description: "Numero de la cuenta." },
          titular: { type: "string", length: 160, listar, description: "Titular de la cuenta." },
          documento: { type: "string", length: 40, listar, description: "Documento del titular." },
          breb_tipo: { type: "string", length: 20, listar, description: "Tipo de la llave Bre-B (si la hay)." },
          breb_valor: { type: "string", length: 200, listar, description: "La llave Bre-B (si la hay)." },
          bactiva: { type: "bool", default: true, nonNullable, listar, description: "Si la cuenta se puede elegir en un cobro." },
        },
      },
    },
    repartos: {
      name: "@name.reparto",
      description: "El reparto de una empresa: el peso (en puntos basicos) de cada una de sus pasarelas. Los pesos de un metodo suman 100 %.",
      singular: "@singular/reparto",
      plural: "@plural/repartos",
      table: "pag_repartos",
      exposed,
      administrable,
      security: SEGURIDAD_PASARELAS,
      schema: {
        description: "Tabla `pag_repartos`: una fila por pasarela en el reparto de una empresa.",
        columns: {
          id: { type: "string", pk, b36, length: 40, listar, description: "Identificador del reparto: texto en base 36 que genera el motor." },
          iapp: { type: "string", length: 40, listar, description: "App duena del reparto (la pone el servidor)." },
          iempresa: { type: "string", length: 40, nonNullable, listar, description: "Empresa a la que pertenece el reparto." },
          ipasarela: { type: "string", length: 40, nonNullable, listar, description: "Pasarela que recibe esta parte." },
          metodo: { type: "string", enum: METODOS_PASARELA, listar, description: "Metodo de la pasarela (los pesos se suman dentro de cada metodo; lo pone el servidor)." },
          peso_bp: { type: "int", nonNullable, listar, description: "Peso de la pasarela en puntos basicos (10000 = 100 %)." },
          bactiva: { type: "bool", default: true, nonNullable, listar, description: "Si la empresa sigue usando esta pasarela." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora del reparto (desde aqui empieza a contar el reparto)." },
        },
      },
    },
    valores: {
      name: "@name.valor",
      description: "Los valores de FABRICA de un proveedor: su comision, su IVA y el enlace a su documentacion. Los datos, no el codigo.",
      singular: "@singular/valor",
      plural: "@plural/valores",
      table: "pag_valores",
      exposed,
      administrable,
      security: SEGURIDAD_PASARELAS,
      schema: {
        description: "Tabla `pag_valores`: una fila por proveedor con sus valores de fabrica.",
        columns: {
          ivalor: { type: "string", pk, b36, length: 40, listar, description: "Identificador del valor: texto en base 36 que genera el motor." },
          proveedor: { type: "string", enum: PROVEEDORES_PAGO, nonNullable, unique, listar, description: "Proveedor al que pertenece este valor de fabrica." },
          pct_bp: { type: "int", nonNullable, listar, description: "Comision de fabrica en puntos basicos (10000 = 100 %)." },
          iva_bp: { type: "int", nonNullable, listar, description: "IVA de fabrica de la comision, en puntos basicos." },
          fijo: { type: "int", nonNullable, listar, description: "Comision fija de fabrica (en la unidad menor del dinero)." },
          url_doc: { type: "string", length: 500, listar, description: "Enlace a la documentacion del proveedor." },
          fhactual: { type: "datetime", listar, description: "Fecha del valor de fabrica (cuando se actualizo)." },
        },
      },
    },
  },
  irregularPaths: {
    guardarReparto: {
      description: "`POST pagos/s/reparto`: guarda el reparto ENTERO de una empresa (el peso de cada una de sus pasarelas; dentro de cada metodo los pesos suman 100 %).",
      method: "POST",
      path: "@plural/reparto",
      security: { action: ACCION_ADMINISTRAR_PASARELAS },
      zod: ZEntradaReparto,
      returns: "json",
      action: {
        /** `POST pagos/s/reparto`: guarda el reparto entero de una empresa (los pesos que suman 100 %). */
        fn: function guardarReparto(this: ClientPlugin, entrada: EntradaReparto): Promise<RepartoGuardado> {
          return this.call<RepartoGuardado>("guardarReparto", entrada);
        },
      },
    },
    resumen: {
      description: "`GET pagos/s/resumen?iempresa=&desde=&hasta=`: el total cobrado y, por cuenta, lo recibido, los cobros y los porcentajes (real y pedido).",
      method: "GET",
      path: "@plural/resumen",
      security: { action: ACCION_VER_PASARELAS },
      returns: "json",
      action: {
        /** `GET pagos/s/resumen?iempresa=&desde=&hasta=`: el total y el detalle por cuenta. */
        fn: function resumen(this: ClientPlugin, filtros?: Record<string, string | undefined>): Promise<ResumenPagos> {
          return this.call<ResumenPagos>("resumen", cleanQuery(filtros));
        },
      },
    },
    crearIntento: {
      description: "`POST pagos/intento`: crea el intento de pago de la app (la app sale de la cabecera `x-app` o de la sesión) y devuelve su `referencia`.",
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
      description: "`GET pagos/intento/{referencia}`: el pago del cliente con su token, con su estado, instrucciones e historial.",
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
      description: "`GET pagos/intento/{referencia}/historial`: la bitácora de estados del pago.",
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
      description: "`GET pagos/intento/{referencia}/comprobante`: el comprobante de pago (número, fecha, empresa, cliente, conceptos, subtotal, comisión, total, estado y texto para WhatsApp).",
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
      description: "`POST pagos/s/comprobante`: el cliente sube el comprobante de su transferencia y el pago pasa a `en_verificacion`.",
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
      description: "`POST pagos/s/verificar`: un admin con el permiso `pagos.verificar` aprueba o rechaza el comprobante recibido.",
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
      description: "`POST pagos/s/webhook/{proveedor}`: el aviso del proveedor, aceptado solo con la firma válida de su llave; mueve el estado del pago.",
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
      description: "`GET pagos`: la página de pagos de la app, filtrable por estado, método, proveedor y tiquete; exige el permiso `pagos.ver`.",
      method: "GET",
      path: "@plural",
      security: { action: "pagos.ver" },
      returns: "json",
      action: {
        /** `GET pagos?estado=&metodo=&proveedor=&itiquete=&page=&pageSize=`: la pagina de pagos de la app. */
        fn: function listarPagos(this: ClientPlugin, filtros?: Record<string, string | number | undefined>): Promise<PaginaPagos> {
          return this.call<PaginaPagos>("listarPagos", cleanQuery(filtros));
        },
      },
    },
    simularPago: {
      description: "`POST pagos/s/simular/{ipago}`: endpoint de pruebas que fuerza el resultado del proveedor simulado.",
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
