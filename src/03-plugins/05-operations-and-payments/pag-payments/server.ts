/**
 * Plugin de pagos (server): los intentos de pago de una app (transferencia, tarjeta y efectivo) y su historial.
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un pago de otra app es 404 (nunca se distingue).
 * - Cada cambio de estado deja su evento en el historial y avisa al consumidor (`alCambiarEstado`).
 * - Los PROVEEDORES (simulado, wompi, stripe, mercadopago y manual) son adaptadores: el server los arma con la
 *   configuración y la lógica llama al que toca.
 *
 * Aquí NO hay lógica: la lógica vive en `fns/` (las reglas del pago, las operaciones sobre las tablas, los adaptadores y la fábrica);
 * este fichero CABLEA (los handlers de las rutas, el MCP, los verbos y la semilla).
 *
 * ```ts
 * const pagos = createServer(paymentsServer, { db, cfg: { proveedores: { wompi: { llave: "env:WOMPI_LLAVE" } } } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { paymentsPlugin } from "./client.ts";
import { appOf, filtersOf } from "./fns/policy.ts";
import { comprobante, queryIntent, createIntent, history, historyIntento, intentoPorRef, listPayments, moveState, simulate, uploadReceipt, verifyPayment, webhookPayment } from "./fns/operations.ts";
import { contextPayments, requestPara } from "./fns/server.ts";
import { RENAMES_PAYMENTS } from "./schemas.ts";
import { MCP_PAYMENTS, ZReceiptInput, ZPaymentsConfig, ZSimulateInput, ZVerifyInput } from "./schemas.ts";
import type { ReceiptInput, ReceiptPayment, DetailIntento, EventView, IntentoInput, IntentoPayment, PagePayments, RespuestaWebhook, SimulateInput, VerifyInput, VerbsPayments } from "./schemas.ts";

export * from "./client.ts";
export { createPayments } from "./fns/factory.ts";

/** JSON del server de pagos: `paymentsPlugin` + handlers + MCP + verbos + seed. */
export const paymentsServer: ServerPluginDef = Obj.insert(paymentsPlugin, {
  renombres: RENAMES_PAYMENTS,
  acciones: [{ clave: "pagos.ver", grupo: "pagos", descripcion: "Ver los pagos" }, { clave: "pagos.verificar", grupo: "pagos", descripcion: "Verificar un pago" }],
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): el pago por su token y su historial. */
  mcp: MCP_PAYMENTS,
  cfg: ZPaymentsConfig,
  entities: {
    intentos: { indexes: [{ columns: ["iapp", "estado", "fhcre"], name: "ix_pag_estado" }, { columns: ["iapp", "fhcre"], name: "ix_pag_app" }, { columns: ["itiquete"], name: "ix_pag_tiquete" }] },
    eventos: { indexes: [{ columns: ["ipago", "id"], name: "ix_pag_eventos_pago" }] },
  },
  irregularPaths: {
    createIntent: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPayment> {
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await createIntent(this["contexto"], iapp, i.body as IntentoInput);
      },
    },
    queryIntent: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetailIntento> {
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await queryIntent(this["contexto"], i.params["referencia"] ?? "", iapp);
      },
    },
    historialIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<EventView[]> {
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        const events = await historyIntento(this["contexto"], i.params["referencia"] ?? "", iapp);
        return events.map((e) => ({ id: e.id, clase: e.clase, estadoAnterior: e.estadoAnterior, estado: e.estado, fhcre: e.fhcre }));
      },
    },
    comprobanteIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReceiptPayment> {
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await comprobante(this["contexto"], i.params["referencia"] ?? "", iapp);
      },
    },
    subirComprobante: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPayment> {
        const d = validado<ReceiptInput>(ZReceiptInput, i.body);
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await uploadReceipt(this["contexto"], d.referencia, d.comprobante, iapp);
      },
    },
    verificarPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPayment> {
        const d = validado<VerifyInput>(ZVerifyInput, i.body);
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        const intento = await intentoPorRef(this["contexto"], d.ipago ?? null, d.referencia ?? null);
        if (!intento) throw new NotFoundError("Ese pago no existe");
        return await verifyPayment(this["contexto"], intento.ipago, d.estado, d.nota ?? null, iapp);
      },
    },
    webhookPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<RespuestaWebhook> {
        return await webhookPayment(this["contexto"], (i.params["proveedor"] ?? "").trim().toLowerCase(), requestPara(i));
      },
    },
    listPayments: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PagePayments> {
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await listPayments(this["contexto"], iapp, filtersOf(i.query));
      },
    },
    simularPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPayment> {
        const d = validado<SimulateInput>(ZSimulateInput, i.body);
        const iapp = appOf(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await simulate(this["contexto"], i.params["ipago"] ?? "", d.resultado, iapp);
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const ctx = contextPayments(this);
    /** El contexto del plugin (las tablas, la configuración, los adaptadores y el aviso). */
    this["contexto"] = ctx;
    const v: VerbsPayments = {
      createIntent: (iapp, input) => createIntent(ctx, iapp, input),
      queryIntent: (reference) => queryIntent(ctx, reference, null),
      subirComprobante: (reference, comprobante, iapp) => uploadReceipt(ctx, reference, comprobante, iapp ?? null),
      verificarPago: (ipago, state, note, iapp) => verifyPayment(ctx, ipago, state, note ?? null, iapp ?? null),
      listPayments: (iapp, filters) => listPayments(ctx, iapp, filters),
      webhookPago: (provider, request) => webhookPayment(ctx, provider, request),
      simular: (ipago, result, iapp) => simulate(ctx, ipago, result, iapp ?? null),
      historial: (ipago) => history(ctx, ipago),
      historialIntento: (reference) => historyIntento(ctx, reference, null),
      moverEstado: (ipago, nuevo, clase, data) => moveState(ctx, ipago, nuevo, clase ?? "estado", data),
      comprobante: (reference) => comprobante(ctx, reference, null),
    };
    Object.assign(this, v);
  },
  /**
   * Crea sus tablas y les SUME las columnas nuevas (idem): `medio_pago`, `txn_id`, `fh_pago`, `motivo` y
   * `numero_comprobante` se agregan solas la primera vez que corre el seed (no se borra ni se cambia nada viejo).
   */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `paymentsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pagosServer = paymentsServer;
