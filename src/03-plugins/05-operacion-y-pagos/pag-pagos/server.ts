/**
 * Plugin de pagos (server): los intentos de pago de una app (transferencia, tarjeta y efectivo) y su historial.
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un pago de otra app es 404 (nunca se distingue).
 * - Cada cambio de estado deja su evento en el historial y avisa al consumidor (`alCambiarEstado`).
 * - Los PROVEEDORES (simulado, wompi, stripe, mercadopago y manual) son adaptadores: el server los arma con la
 *   configuración y la lógica llama al que toca.
 *
 * Aquí NO hay lógica: la lógica vive en `fns/` (las reglas del pago, las operaciones sobre las tablas y los adaptadores);
 * este fichero CABLEA (los handlers de las rutas, el MCP, los verbos y la semilla).
 *
 * ```ts
 * const pagos = createServer(pagosServer, { db, cfg: { proveedores: { wompi: { llave: "env:WOMPI_LLAVE" } } } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { pagosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import { filtrosDe } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/reglas.ts";
import { comprobante, consultaIntento, crearIntento, historial, historialIntento, listarPagos, moverEstado, simular, subirComprobante, verificarPago, webhookPago } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/operaciones.ts";
import { appDePeticion, appObligatoria, contextoPagos, eventoVista, intentoObligatorio, proveedorDeRuta, requestPara, siembraPagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/servidor.ts";
import type { ComprobanteInput, ComprobantePago, DetalleIntento, EventoVista, IntentoInput, IntentoPago, PaginaPagos, RespuestaWebhook, SimularInput, VerificarInput, VerbosPagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";
import { MCP_PAGOS, ZComprobanteInput, ZPagosConfig, ZSimularInput, ZVerificarInput } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
export { crearPagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/fns/fabrica.ts";

/** JSON del server de pagos: `pagosPlugin` + handlers + MCP + verbos + seed. */
export const pagosServer: ServerPluginDef = Obj.insert(pagosPlugin, {
  acciones: [{ clave: "pagos.ver", grupo: "pagos", descripcion: "Ver los pagos" }, { clave: "pagos.verificar", grupo: "pagos", descripcion: "Verificar un pago" }],
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): el pago por su token y su historial. */
  mcp: MCP_PAGOS,
  cfg: ZPagosConfig,
  entities: {
    intentos: { indexes: [{ columns: ["iapp", "estado", "fhcre"], name: "ix_pag_estado" }, { columns: ["iapp", "fhcre"], name: "ix_pag_app" }, { columns: ["itiquete"], name: "ix_pag_tiquete" }] },
    eventos: { indexes: [{ columns: ["ipago", "id"], name: "ix_pag_eventos_pago" }] },
  },
  irregularPaths: {
    crearIntento: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        return crearIntento(this["contexto"], appObligatoria(ctx), i.body as IntentoInput);
      },
    },
    consultaIntento: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleIntento> {
        return consultaIntento(this["contexto"], i.params["referencia"] ?? "", appDePeticion(ctx));
      },
    },
    historialIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<EventoVista[]> {
        const eventos = await historialIntento(this["contexto"], i.params["referencia"] ?? "", appDePeticion(ctx));
        return eventos.map(eventoVista);
      },
    },
    comprobanteIntento: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ComprobantePago> {
        return comprobante(this["contexto"], i.params["referencia"] ?? "", appDePeticion(ctx));
      },
    },
    subirComprobante: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<ComprobanteInput>(ZComprobanteInput, i.body);
        return subirComprobante(this["contexto"], d.referencia, d.comprobante, appDePeticion(ctx));
      },
    },
    verificarPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<VerificarInput>(ZVerificarInput, i.body);
        const intento = await intentoObligatorio(this["contexto"], d.ipago ?? null, d.referencia ?? null);
        return verificarPago(this["contexto"], intento.ipago, d.estado, d.nota ?? null, appDePeticion(ctx));
      },
    },
    webhookPago: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<RespuestaWebhook> {
        return webhookPago(this["contexto"], proveedorDeRuta(i.params["proveedor"]), requestPara(i));
      },
    },
    listarPagos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaPagos> {
        return listarPagos(this["contexto"], appObligatoria(ctx), filtrosDe(i.query));
      },
    },
    simularPago: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<SimularInput>(ZSimularInput, i.body);
        return simular(this["contexto"], i.params["ipago"] ?? "", d.resultado, appDePeticion(ctx));
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const ctx = contextoPagos(this);
    /** El contexto del plugin (las tablas, la configuración, los adaptadores y el aviso). */
    this["contexto"] = ctx;
    const v: VerbosPagos = {
      crearIntento: (iapp, input) => crearIntento(ctx, iapp, input),
      consultaIntento: (referencia) => consultaIntento(ctx, referencia, null),
      subirComprobante: (referencia, comprobante, iapp) => subirComprobante(ctx, referencia, comprobante, iapp ?? null),
      verificarPago: (ipago, estado, nota, iapp) => verificarPago(ctx, ipago, estado, nota ?? null, iapp ?? null),
      listarPagos: (iapp, filtros) => listarPagos(ctx, iapp, filtros),
      webhookPago: (proveedor, request) => webhookPago(ctx, proveedor, request),
      simular: (ipago, resultado, iapp) => simular(ctx, ipago, resultado, iapp ?? null),
      historial: (ipago) => historial(ctx, ipago),
      historialIntento: (referencia) => historialIntento(ctx, referencia, null),
      moverEstado: (ipago, nuevo, clase, datos) => moverEstado(ctx, ipago, nuevo, clase ?? "estado", datos),
      comprobante: (referencia) => comprobante(ctx, referencia, null),
    };
    Object.assign(this, v);
  },
  /**
   * Crea sus tablas y les SUME las columnas nuevas (idem): `medio_pago`, `txn_id`, `fh_pago`, `motivo` y
   * `numero_comprobante` se agregan solas la primera vez que corre el seed (no se borra ni se cambia nada viejo).
   */
  async seed(this: ServerPlugin) {
    await siembraPagos(this);
  },
}) as ServerPluginDef;
