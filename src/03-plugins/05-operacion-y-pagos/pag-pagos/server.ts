/**
 * Plugin de pagos (server): los intentos de pago de una app (transferencia, tarjeta y efectivo) y su historial.
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un pago de otra app es 404 (nunca se distingue).
 * - Cada cambio de estado deja su evento en el historial y avisa al consumidor (`alCambiarEstado`).
 * - Los PROVEEDORES (simulado, wompi, stripe, mercadopago y manual) son adaptadores: el server los arma con la
 *   configuración y la lógica llama al que toca.
 *
 * Aquí NO hay lógica: la lógica vive en `lu/` (las reglas del pago, las operaciones sobre las tablas y los adaptadores);
 * este fichero CABLEA (los handlers de las rutas, el MCP, los verbos y la semilla).
 *
 * ```ts
 * const pagos = createServer(pagosServer, { db, cfg: { proveedores: { wompi: { llave: "env:WOMPI_LLAVE" } } } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { pagosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import { appDe, filtrosDe } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/lu/reglas.ts";
import { comprobante, consultaIntento, crearIntento, historial, historialIntento, intentoPorRef, listarPagos, moverEstado, simular, subirComprobante, verificarPago, webhookPago } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/lu/operaciones.ts";
import { contextoPagos, requestPara } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/lu/servidor.ts";
import { type ComprobanteInput, type ComprobantePago, type DetalleIntento, type EventoVista, type IntentoInput, type IntentoPago, type PaginaPagos, type RespuestaWebhook, type SimularInput, type VerificarInput, type VerbosPagos, MCP_PAGOS, ZComprobanteInput, ZPagosConfig, ZSimularInput, ZVerificarInput } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";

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
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await crearIntento(this["contexto"], iapp, i.body as IntentoInput);
      },
    },
    consultaIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleIntento> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await consultaIntento(this["contexto"], i.params["referencia"] ?? "", iapp);
      },
    },
    historialIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<EventoVista[]> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        const eventos = await historialIntento(this["contexto"], i.params["referencia"] ?? "", iapp);
        return eventos.map((e) => ({ id: e.id, clase: e.clase, estadoAnterior: e.estadoAnterior, estado: e.estado, fhcre: e.fhcre }));
      },
    },
    comprobanteIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ComprobantePago> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await comprobante(this["contexto"], i.params["referencia"] ?? "", iapp);
      },
    },
    subirComprobante: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<ComprobanteInput>(ZComprobanteInput, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await subirComprobante(this["contexto"], d.referencia, d.comprobante, iapp);
      },
    },
    verificarPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<VerificarInput>(ZVerificarInput, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        const intento = await intentoPorRef(this["contexto"], d.ipago ?? null, d.referencia ?? null);
        if (!intento) throw new NotFoundError("Ese pago no existe");
        return await verificarPago(this["contexto"], intento.ipago, d.estado, d.nota ?? null, iapp);
      },
    },
    webhookPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<RespuestaWebhook> {
        return await webhookPago(this["contexto"], (i.params["proveedor"] ?? "").trim().toLowerCase(), requestPara(i));
      },
    },
    listarPagos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaPagos> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await listarPagos(this["contexto"], iapp, filtrosDe(i.query));
      },
    },
    simularPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<SimularInput>(ZSimularInput, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await simular(this["contexto"], i.params["ipago"] ?? "", d.resultado, iapp);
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
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/** createServer(pagosServer, runtime) con los verbos tipados (services: alCambiarEstado). */
export function crearPagos(runtime: ServerPluginRuntime): ServerPlugin & VerbosPagos {
  return createServer(pagosServer, runtime) as ServerPlugin & VerbosPagos;
}
